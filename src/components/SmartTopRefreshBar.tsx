/**
 * @author Hemza Harigui
 * @fingerprint HH-CVSU-2026
 */
import React, { useCallback, useEffect, useState } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  Cloud,
  Download,
  FileCode2,
  KeyRound,
  Loader2,
  Package,
  RefreshCw,
  ShieldCheck,
  Sparkles,
  WifiOff,
  X,
} from 'lucide-react';
import { useLanguage } from '../i18n/LanguageContext.tsx';
import type { SupportedLanguage } from '../i18n/translations.ts';
import { useFirebase } from '../firebase/FirebaseContext.tsx';
import { auth, getFirebaseIdToken } from '../firebase/firebaseApp.ts';
import { fetchCloudMatchSnapshot } from '../firebase/cloudMatchmakingService.ts';
import {
  localStockfishEngine,
  type LocalEngineVerificationResult,
} from '../engine/localStockfishEngine.ts';
import {
  checkRemoteServerHealth,
  hasExplicitExternalBackendUrl,
  invalidateClientTokenCache,
  isCapacitorNativeRuntime,
  issueAndVerifySessionHandshake,
  probeFirebaseHttps,
  repairClientStorageConflicts,
  runServerSmartAudit,
  runStandaloneLibraryAudit,
  type BackendArchitectureMode,
  type RemoteServerStatus,
  type SessionHandshakeMethod,
  type SmartLibraryAuditItem,
  type SmartSystemAuditResponse,
} from '../utils/networkAndServer.ts';

interface SmartTopRefreshBarProps {
  isOnline: boolean;
  isLiveMatchLocked: boolean;
  externalServerUrl: string;
  externalServerId: string;
  remoteServerStatus: RemoteServerStatus;
  vaultAdminToken: string;
  onServerHealthSynced?: () => void;
  onEngineVerified?: (result: LocalEngineVerificationResult) => void;
  onEngineUpdated?: () => void;
  onOpenDeveloperPortal: () => void;
}

type StageState = 'pass' | 'repaired' | 'warn';

interface SmartRefreshReport {
  completedAt: number;
  durationMs: number;
  cloud: {
    status: StageState;
    firestoreReachable: boolean;
    firestoreLatencyMs: number | null;
    backendReachable: boolean;
    backendMode: BackendArchitectureMode;
    backendLatencyMs: number | null;
    provider: string;
    region: string;
  };
  session: {
    status: StageState;
    firebaseSignedIn: boolean;
    firebaseTokenRefreshed: boolean;
    ed25519Issued: boolean;
    handshakeMethod: SessionHandshakeMethod;
    handshakeReason: string;
    staleMatchKeysCleaned: number;
    adminUnlocked: boolean;
  };
  conflicts: {
    status: StageState;
    repairedCount: number;
    details: string[];
    swUpdated: boolean;
    swStatus: 'updated' | 'current' | 'native-apk' | 'unsupported';
    routesUnique: boolean;
    stockfishHealthy: boolean;
  };
  libraries: {
    status: StageState;
    checkedCount: number;
    outdatedCount: number;
    items: SmartLibraryAuditItem[];
    stockfish: SmartSystemAuditResponse['stockfish'] | null;
    serverAuditError: string | null;
    standaloneMode: boolean;
    registryReachable: boolean;
  };
}

interface CopyPack {
  smartRefreshBtn: string;
  refreshingBtn: string;
  lastReportBtn: string;
  cloudConnected: string;
  cloudDegraded: string;
  offlineLabel: string;
  modalTitle: string;
  modalSubtitle: string;
  closeLabel: string;
  rerunLabel: string;
  durationLabel: (ms: number) => string;
  stageCloudTitle: string;
  stageSessionTitle: string;
  stageConflictsTitle: string;
  stageLibrariesTitle: string;
  statusPass: string;
  statusRepaired: string;
  statusWarn: string;
  firestoreLabel: string;
  backendApiLabel: string;
  reachableLabel: string;
  unreachableLabel: string;
  serverlessLabel: string;
  firebaseAuthLabel: string;
  signedInValid: string;
  guestSession: string;
  ed25519Label: string;
  issuedLabel: string;
  issuedServerEd25519: string;
  issuedWebCryptoEd25519: string;
  issuedNobleEd25519: string;
  issuedEcdsaFallback: string;
  unverifiedLabel: string;
  cleanedMatchesLabel: (n: number) => string;
  repairedCountLabel: (n: number) => string;
  noConflictsLabel: string;
  stockfishCoreLabel: string;
  swLabel: string;
  swRefreshed: string;
  swCurrent: string;
  swNativeApk: string;
  libsSummary: (checked: number, outdated: number) => string;
  libUpToDate: string;
  libOutdated: string;
  stockfishUpdateAvail: (latest: string) => string;
  stockfishUpdatedNow: string;
  stockfishUpToDate: string;
  unlockToUpdateBtn: string;
  updateStockfishNowBtn: string;
  serverUnavailableHint: string;
  standaloneModeNote: string;
  standaloneOfflineRegistryNote: string;
}

const COPY: Record<SupportedLanguage, CopyPack> = {
  ar: {
    smartRefreshBtn: 'تحديث ذكي',
    refreshingBtn: 'جاري الفحص...',
    lastReportBtn: 'تقرير الفحص',
    cloudConnected: 'السحابة متصلة',
    cloudDegraded: 'اتصال سحابي محدود',
    offlineLabel: 'غير متصل بالإنترنت',
    modalTitle: 'التحديث الذكي وفحص سلامة النظام',
    modalSubtitle: 'فحص الاتصال السحابي، سلامة الجلسات، حل التعارضات، وتحديث المكتبات',
    closeLabel: 'إغلاق',
    rerunLabel: 'إعادة الفحص الآن',
    durationLabel: (ms) => `اكتمل خلال ${ms} مللي ثانية`,
    stageCloudTitle: '1. الاتصال بالموقع السحابي',
    stageSessionTitle: '2. سلامة الجلسات والتفويض',
    stageConflictsTitle: '3. حل التعارضات البرمجية والذاكرة',
    stageLibrariesTitle: '4. فحص وتحديث المكتبات',
    statusPass: 'سليم',
    statusRepaired: 'تم الإصلاح',
    statusWarn: 'يتطلب انتباهاً',
    firestoreLabel: 'قاعدة بيانات Firebase السحابية',
    backendApiLabel: 'خادم API الخلفي',
    reachableLabel: 'متصل',
    unreachableLabel: 'غير متاح',
    serverlessLabel: 'وضع مستقل (Firebase + Stockfish)',
    firebaseAuthLabel: 'جلسة Firebase Auth',
    signedInValid: 'نشطة ومحدّثة',
    guestSession: 'وضع الضيف',
    ed25519Label: 'توقيع الجلسة Ed25519',
    issuedLabel: 'مصدّق ومجدّد',
    issuedServerEd25519: 'مصدّق (خادم Ed25519)',
    issuedWebCryptoEd25519: 'مصدّق محلياً (WebCrypto Ed25519)',
    issuedNobleEd25519: 'مصدّق محلياً (Ed25519 WebView)',
    issuedEcdsaFallback: 'مصدّق محلياً (ECDSA P-256)',
    unverifiedLabel: 'تعذر الإصدار',
    cleanedMatchesLabel: (n) => `روابط غرف قديمة منظّفة: ${n}`,
    repairedCountLabel: (n) => `تعارضات/ملفات مؤقتة مُعالجة: ${n}`,
    noConflictsLabel: 'لا توجد تعارضات مسارات أو ذاكرة مؤقتة (ملفات Stockfish محمية).',
    stockfishCoreLabel: 'نواة Stockfish WASM',
    swLabel: 'عامل الخدمة (PWA)',
    swRefreshed: 'تم تحديث النسخة',
    swCurrent: 'أحدث نسخة',
    swNativeApk: 'مضمّن محلياً (APK)',
    libsSummary: (checked, outdated) =>
      outdated > 0
        ? `تم فحص ${checked} مكتبة — يوجد ${outdated} مكتبة بإصدار أحدث متاح`
        : `جميع المكتبات المفحوصة (${checked}) محدثة بالكامل`,
    libUpToDate: 'محدّث',
    libOutdated: 'يتوفر تحديث',
    stockfishUpdateAvail: (latest) => `يتوفر تحديث لمحرك Stockfish (${latest})`,
    stockfishUpdatedNow: 'تم تحديث محرك Stockfish تلقائياً إلى أحدث إصدار',
    stockfishUpToDate: 'محرك Stockfish على أحدث إصدار متاح',
    unlockToUpdateBtn: 'فتح بوابة AI_CHESS لتحديث Stockfish',
    updateStockfishNowBtn: 'تحديث Stockfish الآن',
    serverUnavailableHint: 'تعذر الوصول إلى خادم API الخارجي المُعد حالياً.',
    standaloneModeNote: 'وضع الإنتاج المستقل (Firebase + Stockfish) — فحص مباشر من سجل npm العام.',
    standaloneOfflineRegistryNote: 'سجل npm غير متاح حالياً؛ تم التحقق من النسخ المضمّنة محلياً.',
  },
  en: {
    smartRefreshBtn: 'Smart Refresh',
    refreshingBtn: 'Auditing...',
    lastReportBtn: 'Last Report',
    cloudConnected: 'Cloud Online',
    cloudDegraded: 'Cloud Degraded',
    offlineLabel: 'Offline',
    modalTitle: 'Smart Refresh & System Integrity Audit',
    modalSubtitle: 'Cloud connectivity, session verification, conflict resolution & package checks',
    closeLabel: 'Close',
    rerunLabel: 'Run Audit Again',
    durationLabel: (ms) => `Completed in ${ms} ms`,
    stageCloudTitle: '1. Cloud Connection Check',
    stageSessionTitle: '2. Session & Auth Integrity',
    stageConflictsTitle: '3. Code, Route & Cache Conflicts',
    stageLibrariesTitle: '4. Library & Engine Version Check',
    statusPass: 'Healthy',
    statusRepaired: 'Repaired',
    statusWarn: 'Attention',
    firestoreLabel: 'Firebase Cloud Firestore',
    backendApiLabel: 'Backend API Server',
    reachableLabel: 'Connected',
    unreachableLabel: 'Unreachable',
    serverlessLabel: 'Standalone (Firebase + Stockfish)',
    firebaseAuthLabel: 'Firebase Auth Session',
    signedInValid: 'Active & refreshed',
    guestSession: 'Guest mode',
    ed25519Label: 'Ed25519 Session Handshake',
    issuedLabel: 'Verified & renewed',
    issuedServerEd25519: 'Verified (Server Ed25519)',
    issuedWebCryptoEd25519: 'Verified Locally (WebCrypto Ed25519)',
    issuedNobleEd25519: 'Verified Locally (Ed25519 WebView)',
    issuedEcdsaFallback: 'Verified Locally (ECDSA P-256)',
    unverifiedLabel: 'Unavailable',
    cleanedMatchesLabel: (n) => `Stale room pointers cleaned: ${n}`,
    repairedCountLabel: (n) => `Conflicts / temp entries resolved: ${n}`,
    noConflictsLabel: 'Zero route or storage conflicts (Stockfish core files preserved).',
    stockfishCoreLabel: 'Stockfish WASM Core',
    swLabel: 'Service Worker',
    swRefreshed: 'Update applied',
    swCurrent: 'Up to date',
    swNativeApk: 'Bundled (APK)',
    libsSummary: (checked, outdated) =>
      outdated > 0
        ? `Checked ${checked} libraries — ${outdated} newer release(s) detected`
        : `All ${checked} checked libraries are up to date`,
    libUpToDate: 'Current',
    libOutdated: 'Update available',
    stockfishUpdateAvail: (latest) => `Stockfish update available (${latest})`,
    stockfishUpdatedNow: 'Stockfish auto-updated cleanly to the latest build',
    stockfishUpToDate: 'Stockfish engine is up to date',
    unlockToUpdateBtn: 'Open AI_CHESS to update Stockfish',
    updateStockfishNowBtn: 'Update Stockfish Now',
    serverUnavailableHint: 'Configured external backend API server is currently unreachable.',
    standaloneModeNote: 'Standalone production mode (Firebase + Stockfish) — direct public npm check.',
    standaloneOfflineRegistryNote: 'Public npm registry unreachable right now; bundled versions verified locally.',
  },
  fr: {
    smartRefreshBtn: 'Actualisation intelligente',
    refreshingBtn: 'Audit en cours...',
    lastReportBtn: 'Rapport',
    cloudConnected: 'Cloud connecté',
    cloudDegraded: 'Cloud limité',
    offlineLabel: 'Hors ligne',
    modalTitle: 'Actualisation intelligente et diagnostic',
    modalSubtitle: 'Connexion cloud, intégrité des sessions, conflits de code et mises à jour',
    closeLabel: 'Fermer',
    rerunLabel: 'Relancer',
    durationLabel: (ms) => `Terminé en ${ms} ms`,
    stageCloudTitle: '1. Connexion Cloud',
    stageSessionTitle: '2. Intégrité des sessions',
    stageConflictsTitle: '3. Résolution des conflits',
    stageLibrariesTitle: '4. Bibliothèques et moteur',
    statusPass: 'Sain',
    statusRepaired: 'Réparé',
    statusWarn: 'Attention',
    firestoreLabel: 'Firebase Cloud Firestore',
    backendApiLabel: 'Serveur API',
    reachableLabel: 'Connecté',
    unreachableLabel: 'Inaccessible',
    serverlessLabel: 'Autonome (Firebase + Stockfish)',
    firebaseAuthLabel: 'Session Firebase Auth',
    signedInValid: 'Active et rafraîchie',
    guestSession: 'Mode invité',
    ed25519Label: 'Jeton Ed25519',
    issuedLabel: 'Vérifié et renouvelé',
    issuedServerEd25519: 'Vérifié (Serveur Ed25519)',
    issuedWebCryptoEd25519: 'Vérifié localement (WebCrypto Ed25519)',
    issuedNobleEd25519: 'Vérifié localement (Ed25519 WebView)',
    issuedEcdsaFallback: 'Vérifié localement (ECDSA P-256)',
    unverifiedLabel: 'Indisponible',
    cleanedMatchesLabel: (n) => `Anciens liens de salle nettoyés : ${n}`,
    repairedCountLabel: (n) => `Conflits / caches temporaires résolus : ${n}`,
    noConflictsLabel: 'Aucun conflit de route (fichiers Stockfish préservés).',
    stockfishCoreLabel: 'Noyau Stockfish WASM',
    swLabel: 'Service Worker',
    swRefreshed: 'Mis à jour',
    swCurrent: 'À jour',
    swNativeApk: 'Intégré (APK)',
    libsSummary: (checked, outdated) =>
      outdated > 0
        ? `${checked} bibliothèques vérifiées — ${outdated} mise(s) à jour disponible(s)`
        : `Toutes les ${checked} bibliothèques sont à jour`,
    libUpToDate: 'À jour',
    libOutdated: 'Mise à jour dispo',
    stockfishUpdateAvail: (latest) => `Mise à jour Stockfish disponible (${latest})`,
    stockfishUpToDate: 'Stockfish est à jour',
    stockfishUpdatedNow: 'Stockfish mis à jour automatiquement',
    unlockToUpdateBtn: 'Ouvrir AI_CHESS pour mettre à jour',
    updateStockfishNowBtn: 'Mettre à jour Stockfish',
    serverUnavailableHint: 'Le serveur API externe configuré est inaccessible.',
    standaloneModeNote: 'Mode autonome (Firebase + Stockfish) — vérification directe via npm.',
    standaloneOfflineRegistryNote: 'Registre npm inaccessible ; versions locales vérifiées.',
  },
  ru: {
    smartRefreshBtn: 'Умное обновление',
    refreshingBtn: 'Проверка...',
    lastReportBtn: 'Отчёт',
    cloudConnected: 'Облако в сети',
    cloudDegraded: 'Слабая связь',
    offlineLabel: 'Офлайн',
    modalTitle: 'Умное обновление и диагностика системы',
    modalSubtitle: 'Связь с облаком, сессии, устранение конфликтов и проверка библиотек',
    closeLabel: 'Закрыть',
    rerunLabel: 'Повторить проверку',
    durationLabel: (ms) => `Завершено за ${ms} мс`,
    stageCloudTitle: '1. Подключение к облаку',
    stageSessionTitle: '2. Целостность сессий',
    stageConflictsTitle: '3. Устранение конфликтов',
    stageLibrariesTitle: '4. Библиотеки и движок',
    statusPass: 'Норма',
    statusRepaired: 'Исправлено',
    statusWarn: 'Внимание',
    firestoreLabel: 'Firebase Cloud Firestore',
    backendApiLabel: 'Сервер API',
    reachableLabel: 'Подключено',
    unreachableLabel: 'Недоступен',
    serverlessLabel: 'Автономно (Firebase + Stockfish)',
    firebaseAuthLabel: 'Сессия Firebase Auth',
    signedInValid: 'Активна и обновлена',
    guestSession: 'Гостевой режим',
    ed25519Label: 'Токен Ed25519',
    issuedLabel: 'Подтверждён',
    issuedServerEd25519: 'Подтверждён (Сервер Ed25519)',
    issuedWebCryptoEd25519: 'Локально (WebCrypto Ed25519)',
    issuedNobleEd25519: 'Локально (Ed25519 WebView)',
    issuedEcdsaFallback: 'Локально (ECDSA P-256)',
    unverifiedLabel: 'Недоступен',
    cleanedMatchesLabel: (n) => `Очищено старых комнат: ${n}`,
    repairedCountLabel: (n) => `Устранено конфликтов/кэша: ${n}`,
    noConflictsLabel: 'Конфликтов маршрутов нет (файлы Stockfish сохранены).',
    stockfishCoreLabel: 'Ядро Stockfish WASM',
    swLabel: 'Service Worker',
    swRefreshed: 'Обновлён',
    swCurrent: 'Актуален',
    swNativeApk: 'Встроен (APK)',
    libsSummary: (checked, outdated) =>
      outdated > 0
        ? `Проверено ${checked} библиотек — доступно обновлений: ${outdated}`
        : `Все ${checked} проверенных библиотек актуальны`,
    libUpToDate: 'Актуальна',
    libOutdated: 'Есть новая версия',
    stockfishUpdateAvail: (latest) => `Доступно обновление Stockfish (${latest})`,
    stockfishUpdatedNow: 'Движок Stockfish успешно обновлён',
    stockfishUpToDate: 'Stockfish актуален',
    unlockToUpdateBtn: 'Открыть AI_CHESS для обновления',
    updateStockfishNowBtn: 'Обновить Stockfish',
    serverUnavailableHint: 'Указанный внешний сервер API сейчас недоступен.',
    standaloneModeNote: 'Автономный режим (Firebase + Stockfish) — прямая проверка через npm.',
    standaloneOfflineRegistryNote: 'Реестр npm сейчас недоступен; локальные версии проверены.',
  },
  zh: {
    smartRefreshBtn: '智能刷新',
    refreshingBtn: '检测中...',
    lastReportBtn: '诊断报告',
    cloudConnected: '云端已连接',
    cloudDegraded: '云端连接受限',
    offlineLabel: '离线',
    modalTitle: '智能刷新与系统健康检查',
    modalSubtitle: '云连接检测、会话完整性校验、代码冲突修复与依赖库更新检查',
    closeLabel: '关闭',
    rerunLabel: '重新检查',
    durationLabel: (ms) => `耗时 ${ms} 毫秒`,
    stageCloudTitle: '1. 云端连接检查',
    stageSessionTitle: '2. 会话完整性校验',
    stageConflictsTitle: '3. 冲突修复与缓存清理',
    stageLibrariesTitle: '4. 依赖库与引擎版本检查',
    statusPass: '正常',
    statusRepaired: '已修复',
    statusWarn: '需关注',
    firestoreLabel: 'Firebase 云数据库',
    backendApiLabel: '后端 API 服务',
    reachableLabel: '已连接',
    unreachableLabel: '不可达',
    serverlessLabel: '独立运行 (Firebase + Stockfish)',
    firebaseAuthLabel: 'Firebase 登录会话',
    signedInValid: '已刷新且有效',
    guestSession: '访客模式',
    ed25519Label: 'Ed25519 会话握手',
    issuedLabel: '已验证并续签',
    issuedServerEd25519: '已验证 (服务器 Ed25519)',
    issuedWebCryptoEd25519: '本地已验证 (WebCrypto Ed25519)',
    issuedNobleEd25519: '本地已验证 (Ed25519 WebView)',
    issuedEcdsaFallback: '本地已验证 (ECDSA P-256)',
    unverifiedLabel: '未连接',
    cleanedMatchesLabel: (n) => `已清理过期房间指针: ${n}`,
    repairedCountLabel: (n) => `已修复冲突/临时项: ${n}`,
    noConflictsLabel: '无路由或存储冲突（Stockfish 核心文件完整保留）。',
    stockfishCoreLabel: 'Stockfish WASM 核心',
    swLabel: 'Service Worker',
    swRefreshed: '已更新',
    swCurrent: '最新版本',
    swNativeApk: '本地内置 (APK)',
    libsSummary: (checked, outdated) =>
      outdated > 0
        ? `已检查 ${checked} 个库 — 发现 ${outdated} 个可更新版本`
        : `全部 ${checked} 个核心库均为最新版本`,
    libUpToDate: '最新',
    libOutdated: '可更新',
    stockfishUpdateAvail: (latest) => `Stockfish 有新版本 (${latest})`,
    stockfishUpdatedNow: 'Stockfish 已自动更新至最新版本',
    stockfishUpToDate: 'Stockfish 已是最新版本',
    unlockToUpdateBtn: '打开 AI_CHESS 解锁更新',
    updateStockfishNowBtn: '立即更新 Stockfish',
    serverUnavailableHint: '当前无法连接到已配置的外部后端 API 服务。',
    standaloneModeNote: '独立生产模式 (Firebase + Stockfish) — 直接校验公共 npm 版本。',
    standaloneOfflineRegistryNote: '暂无法访问 npm 注册表，已校验本地内置版本。',
  },
  pt: {
    smartRefreshBtn: 'Atualização Inteligente',
    refreshingBtn: 'Verificando...',
    lastReportBtn: 'Último Relatório',
    cloudConnected: 'Nuvem Online',
    cloudDegraded: 'Nuvem Limitada',
    offlineLabel: 'Sem conexão',
    modalTitle: 'Atualização Inteligente e Auditoria do Sistema',
    modalSubtitle: 'Conectividade na nuvem, integridade de sessão, resolução de conflitos e pacotes',
    closeLabel: 'Fechar',
    rerunLabel: 'Executar Auditoria Novamente',
    durationLabel: (ms) => `Concluído em ${ms} ms`,
    stageCloudTitle: '1. Verificação de Conexão na Nuvem',
    stageSessionTitle: '2. Integridade de Sessão e Autenticação',
    stageConflictsTitle: '3. Conflitos de Código, Rotas e Cache',
    stageLibrariesTitle: '4. Verificação de Bibliotecas e Motor',
    statusPass: 'Saudável',
    statusRepaired: 'Reparado',
    statusWarn: 'Atenção',
    firestoreLabel: 'Firebase Cloud Firestore',
    backendApiLabel: 'Servidor API Backend',
    reachableLabel: 'Conectado',
    unreachableLabel: 'Inacessível',
    serverlessLabel: 'Autônomo (Firebase + Stockfish)',
    firebaseAuthLabel: 'Sessão Firebase Auth',
    signedInValid: 'Ativa e atualizada',
    guestSession: 'Modo convidado',
    ed25519Label: 'Handshake de Sessão Ed25519',
    issuedLabel: 'Verificado e renovado',
    issuedServerEd25519: 'Verificado (Servidor Ed25519)',
    issuedWebCryptoEd25519: 'Verificado Localmente (WebCrypto Ed25519)',
    issuedNobleEd25519: 'Verificado Localmente (Ed25519 WebView)',
    issuedEcdsaFallback: 'Verificado Localmente (ECDSA P-256)',
    unverifiedLabel: 'Indisponível',
    cleanedMatchesLabel: (n) => `Ponteiros de salas antigas limpos: ${n}`,
    repairedCountLabel: (n) => `Conflitos / entradas temporárias resolvidos: ${n}`,
    noConflictsLabel: 'Zero conflitos de rota ou armazenamento (arquivos Stockfish preservados).',
    stockfishCoreLabel: 'Núcleo Stockfish WASM',
    swLabel: 'Service Worker',
    swRefreshed: 'Atualização aplicada',
    swCurrent: 'Atualizado',
    swNativeApk: 'Integrado (APK)',
    libsSummary: (checked, outdated) =>
      outdated > 0
        ? `${checked} bibliotecas verificadas — ${outdated} atualização(ões) disponível(is)`
        : `Todas as ${checked} bibliotecas verificadas estão atualizadas`,
    libUpToDate: 'Atual',
    libOutdated: 'Atualização disponível',
    stockfishUpdateAvail: (latest) => `Atualização do Stockfish disponível (${latest})`,
    stockfishUpdatedNow: 'Stockfish atualizado automaticamente para a versão mais recente',
    stockfishUpToDate: 'O motor Stockfish está atualizado',
    unlockToUpdateBtn: 'Abrir AI_CHESS para atualizar Stockfish',
    updateStockfishNowBtn: 'Atualizar Stockfish Agora',
    serverUnavailableHint: 'O servidor API externo configurado está inacessível no momento.',
    standaloneModeNote: 'Modo de produção autônomo (Firebase + Stockfish) — verificação direta no npm.',
    standaloneOfflineRegistryNote: 'Registro npm inacessível no momento; versões locais verificadas.',
  },
  hi: {
    smartRefreshBtn: 'स्मार्ट रिफ्रेश',
    refreshingBtn: 'जाँच हो रही है...',
    lastReportBtn: 'पिछली रिपोर्ट',
    cloudConnected: 'क्लाउड ऑनलाइन',
    cloudDegraded: 'क्लाउड सीमित',
    offlineLabel: 'ऑफ़लाइन',
    modalTitle: 'स्मार्ट रिफ्रेश और सिस्टम ऑडिट',
    modalSubtitle: 'क्लाउड कनेक्शन, सत्र अखंडता, कोड टकराव और पैकेज जाँच',
    closeLabel: 'बंद करें',
    rerunLabel: 'फिर से जाँच करें',
    durationLabel: (ms) => `${ms} ms में पूर्ण`,
    stageCloudTitle: '1. क्लाउड कनेक्शन जाँच',
    stageSessionTitle: '2. सत्र और प्रमाणीकरण अखंडता',
    stageConflictsTitle: '3. कोड, रूट और कैश टकराव',
    stageLibrariesTitle: '4. लाइब्रेरी और इंजन संस्करण जाँच',
    statusPass: 'स्वस्थ',
    statusRepaired: 'सुधारा गया',
    statusWarn: 'ध्यान दें',
    firestoreLabel: 'Firebase Cloud Firestore',
    backendApiLabel: 'बैकएंड API सर्वर',
    reachableLabel: 'कनेक्टेड',
    unreachableLabel: 'अप्राप्य',
    serverlessLabel: 'स्टैंडअलोन (Firebase + Stockfish)',
    firebaseAuthLabel: 'Firebase Auth सत्र',
    signedInValid: 'सक्रिय और रीफ्रेश',
    guestSession: 'अतिथि मोड',
    ed25519Label: 'Ed25519 सत्र हैंडशेक',
    issuedLabel: 'सत्यापित और नवीनीकृत',
    issuedServerEd25519: 'सत्यापित (सर्वर Ed25519)',
    issuedWebCryptoEd25519: 'स्थानीय रूप से सत्यापित (WebCrypto Ed25519)',
    issuedNobleEd25519: 'स्थानीय रूप से सत्यापित (Ed25519 WebView)',
    issuedEcdsaFallback: 'स्थानीय रूप से सत्यापित (ECDSA P-256)',
    unverifiedLabel: 'अनुपलब्ध',
    cleanedMatchesLabel: (n) => `पुराने रूम लिंक साफ़ किए गए: ${n}`,
    repairedCountLabel: (n) => `टकराव / अस्थायी प्रविष्टियाँ हल हुईं: ${n}`,
    noConflictsLabel: 'कोई रूट या स्टोरेज टकराव नहीं (Stockfish फ़ाइलें सुरक्षित)।',
    stockfishCoreLabel: 'Stockfish WASM कोर',
    swLabel: 'Service Worker',
    swRefreshed: 'अपडेट लागू',
    swCurrent: 'अप टू डेट',
    swNativeApk: 'बंडल (APK)',
    libsSummary: (checked, outdated) =>
      outdated > 0
        ? `${checked} लाइब्रेरी जाँची गईं — ${outdated} नए संस्करण उपलब्ध`
        : `सभी ${checked} जाँची गई लाइब्रेरी अद्यतन हैं`,
    libUpToDate: 'नवीनतम',
    libOutdated: 'अपडेट उपलब्ध',
    stockfishUpdateAvail: (latest) => `Stockfish अपडेट उपलब्ध (${latest})`,
    stockfishUpdatedNow: 'Stockfish स्वतः नवीनतम संस्करण में अपडेट हो गया',
    stockfishUpToDate: 'Stockfish इंजन अद्यतन है',
    unlockToUpdateBtn: 'Stockfish अपडेट करने के लिए AI_CHESS खोलें',
    updateStockfishNowBtn: 'अभी Stockfish अपडेट करें',
    serverUnavailableHint: 'कॉन्फ़िगर किया गया बाहरी API सर्वर अभी अप्राप्य है।',
    standaloneModeNote: 'स्टैंडअलोन उत्पादन मोड (Firebase + Stockfish) — सीधी npm जाँच।',
    standaloneOfflineRegistryNote: 'npm रजिस्ट्री अभी अप्राप्य है; स्थानीय संस्करण सत्यापित।',
  },
  id: {
    smartRefreshBtn: 'Segarkan Cerdas',
    refreshingBtn: 'Memeriksa...',
    lastReportBtn: 'Laporan Terakhir',
    cloudConnected: 'Cloud Terhubung',
    cloudDegraded: 'Cloud Terbatas',
    offlineLabel: 'Offline',
    modalTitle: 'Segarkan Cerdas & Audit Sistem',
    modalSubtitle: 'Konektivitas cloud, integritas sesi, perbaikan konflik & pemeriksaan pustaka',
    closeLabel: 'Tutup',
    rerunLabel: 'Jalankan Audit Lagi',
    durationLabel: (ms) => `Selesai dalam ${ms} ms`,
    stageCloudTitle: '1. Pemeriksaan Koneksi Cloud',
    stageSessionTitle: '2. Integritas Sesi & Autentikasi',
    stageConflictsTitle: '3. Konflik Kode, Rute & Cache',
    stageLibrariesTitle: '4. Pemeriksaan Versi Pustaka & Mesin',
    statusPass: 'Sehat',
    statusRepaired: 'Diperbaiki',
    statusWarn: 'Perhatian',
    firestoreLabel: 'Firebase Cloud Firestore',
    backendApiLabel: 'Server API Backend',
    reachableLabel: 'Terhubung',
    unreachableLabel: 'Tidak Terjangkau',
    serverlessLabel: 'Mandiri (Firebase + Stockfish)',
    firebaseAuthLabel: 'Sesi Firebase Auth',
    signedInValid: 'Aktif & diperbarui',
    guestSession: 'Mode tamu',
    ed25519Label: 'Handshake Sesi Ed25519',
    issuedLabel: 'Terverifikasi & diperbarui',
    issuedServerEd25519: 'Terverifikasi (Server Ed25519)',
    issuedWebCryptoEd25519: 'Terverifikasi Lokal (WebCrypto Ed25519)',
    issuedNobleEd25519: 'Terverifikasi Lokal (Ed25519 WebView)',
    issuedEcdsaFallback: 'Terverifikasi Lokal (ECDSA P-256)',
    unverifiedLabel: 'Tidak tersedia',
    cleanedMatchesLabel: (n) => `Penunjuk ruang lama dibersihkan: ${n}`,
    repairedCountLabel: (n) => `Konflik / entri sementara diselesaikan: ${n}`,
    noConflictsLabel: 'Nol konflik rute atau penyimpanan (file inti Stockfish aman).',
    stockfishCoreLabel: 'Inti Stockfish WASM',
    swLabel: 'Service Worker',
    swRefreshed: 'Pembaruan diterapkan',
    swCurrent: 'Terkini',
    swNativeApk: 'Terintegrasi (APK)',
    libsSummary: (checked, outdated) =>
      outdated > 0
        ? `Memeriksa ${checked} pustaka — ${outdated} rilis baru tersedia`
        : `Semua ${checked} pustaka yang diperiksa sudah terkini`,
    libUpToDate: 'Terkini',
    libOutdated: 'Pembaruan tersedia',
    stockfishUpdateAvail: (latest) => `Pembaruan Stockfish tersedia (${latest})`,
    stockfishUpdatedNow: 'Stockfish diperbarui otomatis ke versi terbaru',
    stockfishUpToDate: 'Mesin Stockfish sudah versi terbaru',
    unlockToUpdateBtn: 'Buka AI_CHESS untuk perbarui Stockfish',
    updateStockfishNowBtn: 'Perbarui Stockfish Sekarang',
    serverUnavailableHint: 'Server API eksternal yang dikonfigurasi sedang tidak terjangkau.',
    standaloneModeNote: 'Mode produksi mandiri (Firebase + Stockfish) — pemeriksaan npm langsung.',
    standaloneOfflineRegistryNote: 'Registri npm tidak terjangkau saat ini; versi lokal terverifikasi.',
  },
  es: {
    smartRefreshBtn: 'Actualización Inteligente',
    refreshingBtn: 'Auditando...',
    lastReportBtn: 'Último Informe',
    cloudConnected: 'Nube Conectada',
    cloudDegraded: 'Nube Limitada',
    offlineLabel: 'Sin conexión',
    modalTitle: 'Actualización Inteligente y Auditoría del Sistema',
    modalSubtitle: 'Conectividad en la nube, integridad de sesión, resolución de conflictos y paquetes',
    closeLabel: 'Cerrar',
    rerunLabel: 'Ejecutar Auditoría de Nuevo',
    durationLabel: (ms) => `Completado en ${ms} ms`,
    stageCloudTitle: '1. Verificación de Conexión en la Nube',
    stageSessionTitle: '2. Integridad de Sesión y Autenticación',
    stageConflictsTitle: '3. Conflictos de Código, Rutas y Caché',
    stageLibrariesTitle: '4. Verificación de Bibliotecas y Motor',
    statusPass: 'Saludable',
    statusRepaired: 'Reparado',
    statusWarn: 'Atención',
    firestoreLabel: 'Firebase Cloud Firestore',
    backendApiLabel: 'Servidor API Backend',
    reachableLabel: 'Conectado',
    unreachableLabel: 'Inaccesible',
    serverlessLabel: 'Autónomo (Firebase + Stockfish)',
    firebaseAuthLabel: 'Sesión Firebase Auth',
    signedInValid: 'Activa y actualizada',
    guestSession: 'Modo invitado',
    ed25519Label: 'Handshake de Sesión Ed25519',
    issuedLabel: 'Verificado y renovado',
    issuedServerEd25519: 'Verificado (Servidor Ed25519)',
    issuedWebCryptoEd25519: 'Verificado Localmente (WebCrypto Ed25519)',
    issuedNobleEd25519: 'Verificado Localmente (Ed25519 WebView)',
    issuedEcdsaFallback: 'Verificado Localmente (ECDSA P-256)',
    unverifiedLabel: 'No disponible',
    cleanedMatchesLabel: (n) => `Punteros de salas antiguas limpiados: ${n}`,
    repairedCountLabel: (n) => `Conflictos / entradas temporales resueltas: ${n}`,
    noConflictsLabel: 'Cero conflictos de ruta o almacenamiento (archivos Stockfish preservados).',
    stockfishCoreLabel: 'Núcleo Stockfish WASM',
    swLabel: 'Service Worker',
    swRefreshed: 'Actualización aplicada',
    swCurrent: 'Actualizado',
    swNativeApk: 'Integrado (APK)',
    libsSummary: (checked, outdated) =>
      outdated > 0
        ? `${checked} bibliotecas revisadas — ${outdated} actualización(es) disponible(s)`
        : `Todas las ${checked} bibliotecas revisadas están actualizadas`,
    libUpToDate: 'Actualizado',
    libOutdated: 'Actualización disponible',
    stockfishUpdateAvail: (latest) => `Actualización de Stockfish disponible (${latest})`,
    stockfishUpdatedNow: 'Stockfish actualizado automáticamente a la última versión',
    stockfishUpToDate: 'El motor Stockfish está actualizado',
    unlockToUpdateBtn: 'Abrir AI_CHESS para actualizar Stockfish',
    updateStockfishNowBtn: 'Actualizar Stockfish Ahora',
    serverUnavailableHint: 'El servidor API externo configurado está inaccesible en este momento.',
    standaloneModeNote: 'Modo autónomo de producción (Firebase + Stockfish) — verificación directa en npm.',
    standaloneOfflineRegistryNote: 'Registro npm inaccesible ahora; versiones integradas verificadas.',
  },
  tr: {
    smartRefreshBtn: 'Akıllı Yenileme',
    refreshingBtn: 'Denetleniyor...',
    lastReportBtn: 'Son Rapor',
    cloudConnected: 'Bulut Çevrimiçi',
    cloudDegraded: 'Bulut Kısıtlı',
    offlineLabel: 'Çevrimdışı',
    modalTitle: 'Akıllı Yenileme ve Sistem Bütünlüğü Denetimi',
    modalSubtitle: 'Bulut bağlantısı, oturum doğrulama, çakışma giderme ve paket kontrolleri',
    closeLabel: 'Kapat',
    rerunLabel: 'Denetimi Yeniden Çalıştır',
    durationLabel: (ms) => `${ms} ms içinde tamamlandı`,
    stageCloudTitle: '1. Bulut Bağlantı Kontrolü',
    stageSessionTitle: '2. Oturum ve Kimlik Bütünlüğü',
    stageConflictsTitle: '3. Kod, Rota ve Önbellek Çakışmaları',
    stageLibrariesTitle: '4. Kütüphane ve Motor Sürüm Kontrolü',
    statusPass: 'Sağlıklı',
    statusRepaired: 'Onarıldı',
    statusWarn: 'Dikkat',
    firestoreLabel: 'Firebase Cloud Firestore',
    backendApiLabel: 'Arka Uç API Sunucusu',
    reachableLabel: 'Bağlı',
    unreachableLabel: 'Ulaşılamıyor',
    serverlessLabel: 'Bağımsız (Firebase + Stockfish)',
    firebaseAuthLabel: 'Firebase Auth Oturumu',
    signedInValid: 'Etkin ve yenilendi',
    guestSession: 'Misafir modu',
    ed25519Label: 'Ed25519 Oturum El Sıkışması',
    issuedLabel: 'Doğrulandı ve yenilendi',
    issuedServerEd25519: 'Doğrulandı (Sunucu Ed25519)',
    issuedWebCryptoEd25519: 'Yerel Doğrulandı (WebCrypto Ed25519)',
    issuedNobleEd25519: 'Yerel Doğrulandı (Ed25519 WebView)',
    issuedEcdsaFallback: 'Yerel Doğrulandı (ECDSA P-256)',
    unverifiedLabel: 'Kullanılamıyor',
    cleanedMatchesLabel: (n) => `Eski oda işaretçileri temizlendi: ${n}`,
    repairedCountLabel: (n) => `Çözülen çakışma / geçici kayıt: ${n}`,
    noConflictsLabel: 'Rota veya depolama çakışması yok (Stockfish dosyaları korundu).',
    stockfishCoreLabel: 'Stockfish WASM Çekirdeği',
    swLabel: 'Service Worker',
    swRefreshed: 'Güncelleme uygulandı',
    swCurrent: 'Güncel',
    swNativeApk: 'Dahili (APK)',
    libsSummary: (checked, outdated) =>
      outdated > 0
        ? `${checked} kütüphane denetlendi — ${outdated} yeni sürüm mevcut`
        : `Denetlenen tüm ${checked} kütüphane güncel`,
    libUpToDate: 'Güncel',
    libOutdated: 'Güncelleme mevcut',
    stockfishUpdateAvail: (latest) => `Stockfish güncellemesi mevcut (${latest})`,
    stockfishUpdatedNow: 'Stockfish otomatik olarak en son sürüme güncellendi',
    stockfishUpToDate: 'Stockfish motoru güncel',
    unlockToUpdateBtn: 'Stockfish güncellemek için AI_CHESS aç',
    updateStockfishNowBtn: 'Stockfish’i Şimdi Güncelle',
    serverUnavailableHint: 'Yapılandırılan harici API sunucusuna şu anda ulaşılamıyor.',
    standaloneModeNote: 'Bağımsız üretim modu (Firebase + Stockfish) — doğrudan npm kontrolü.',
    standaloneOfflineRegistryNote: 'npm kayıt defterine şu anda ulaşılamıyor; yerel sürümler doğrulandı.',
  },
  de: {
    smartRefreshBtn: 'Smart-Aktualisierung',
    refreshingBtn: 'Wird geprüft...',
    lastReportBtn: 'Letzter Bericht',
    cloudConnected: 'Cloud Verbunden',
    cloudDegraded: 'Cloud Eingeschränkt',
    offlineLabel: 'Offline',
    modalTitle: 'Smart-Aktualisierung & Systemprüfung',
    modalSubtitle: 'Cloud-Konnektivität, Sitzungsintegrität, Konfliktlösung & Paketprüfung',
    closeLabel: 'Schließen',
    rerunLabel: 'Prüfung wiederholen',
    durationLabel: (ms) => `Abgeschlossen in ${ms} ms`,
    stageCloudTitle: '1. Cloud-Verbindungsprüfung',
    stageSessionTitle: '2. Sitzungs- & Auth-Integrität',
    stageConflictsTitle: '3. Code-, Routen- & Cache-Konflikte',
    stageLibrariesTitle: '4. Bibliotheks- & Engine-Versionsprüfung',
    statusPass: 'Gesund',
    statusRepaired: 'Repariert',
    statusWarn: 'Achtung',
    firestoreLabel: 'Firebase Cloud Firestore',
    backendApiLabel: 'Backend-API-Server',
    reachableLabel: 'Verbunden',
    unreachableLabel: 'Nicht erreichbar',
    serverlessLabel: 'Eigenständig (Firebase + Stockfish)',
    firebaseAuthLabel: 'Firebase Auth-Sitzung',
    signedInValid: 'Aktiv & aktualisiert',
    guestSession: 'Gastmodus',
    ed25519Label: 'Ed25519-Sitzungs-Handshake',
    issuedLabel: 'Verifiziert & erneuert',
    issuedServerEd25519: 'Verifiziert (Server Ed25519)',
    issuedWebCryptoEd25519: 'Lokal verifiziert (WebCrypto Ed25519)',
    issuedNobleEd25519: 'Lokal verifiziert (Ed25519 WebView)',
    issuedEcdsaFallback: 'Lokal verifiziert (ECDSA P-256)',
    unverifiedLabel: 'Nicht verfügbar',
    cleanedMatchesLabel: (n) => `Veraltete Raumzeiger bereinigt: ${n}`,
    repairedCountLabel: (n) => `Konflikte / temporäre Einträge behoben: ${n}`,
    noConflictsLabel: 'Keine Routen- oder Speicherkonflikte (Stockfish-Dateien geschützt).',
    stockfishCoreLabel: 'Stockfish WASM-Kern',
    swLabel: 'Service Worker',
    swRefreshed: 'Update angewendet',
    swCurrent: 'Aktuell',
    swNativeApk: 'Integriert (APK)',
    libsSummary: (checked, outdated) =>
      outdated > 0
        ? `${checked} Bibliotheken geprüft — ${outdated} neuere Version(en) erkannt`
        : `Alle ${checked} geprüften Bibliotheken sind aktuell`,
    libUpToDate: 'Aktuell',
    libOutdated: 'Update verfügbar',
    stockfishUpdateAvail: (latest) => `Stockfish-Update verfügbar (${latest})`,
    stockfishUpdatedNow: 'Stockfish automatisch auf die neueste Version aktualisiert',
    stockfishUpToDate: 'Stockfish-Engine ist aktuell',
    unlockToUpdateBtn: 'AI_CHESS öffnen, um Stockfish zu aktualisieren',
    updateStockfishNowBtn: 'Stockfish jetzt aktualisieren',
    serverUnavailableHint: 'Der konfigurierte externe API-Server ist derzeit nicht erreichbar.',
    standaloneModeNote: 'Eigenständiger Produktionsmodus (Firebase + Stockfish) — direkte npm-Prüfung.',
    standaloneOfflineRegistryNote: 'npm-Registry derzeit nicht erreichbar; lokale Versionen bestätigt.',
  },
  it: {
    smartRefreshBtn: 'Aggiornamento Smart',
    refreshingBtn: 'Verifica...',
    lastReportBtn: 'Ultimo Rapporto',
    cloudConnected: 'Cloud Connesso',
    cloudDegraded: 'Cloud Limitato',
    offlineLabel: 'Offline',
    modalTitle: 'Aggiornamento Smart e Audit di Sistema',
    modalSubtitle: 'Connettività cloud, integrità sessione, risoluzione conflitti e pacchetti',
    closeLabel: 'Chiudi',
    rerunLabel: 'Riesegui Audit',
    durationLabel: (ms) => `Completato in ${ms} ms`,
    stageCloudTitle: '1. Controllo Connessione Cloud',
    stageSessionTitle: '2. Integrità Sessione e Autenticazione',
    stageConflictsTitle: '3. Conflitti di Codice, Rotte e Cache',
    stageLibrariesTitle: '4. Controllo Librerie e Motore',
    statusPass: 'Integro',
    statusRepaired: 'Riparato',
    statusWarn: 'Attenzione',
    firestoreLabel: 'Firebase Cloud Firestore',
    backendApiLabel: 'Server API Backend',
    reachableLabel: 'Connesso',
    unreachableLabel: 'Non raggiungibile',
    serverlessLabel: 'Autonomo (Firebase + Stockfish)',
    firebaseAuthLabel: 'Sessione Firebase Auth',
    signedInValid: 'Attiva e aggiornata',
    guestSession: 'Modalità ospite',
    ed25519Label: 'Handshake Sessione Ed25519',
    issuedLabel: 'Verificato e rinnovato',
    issuedServerEd25519: 'Verificato (Server Ed25519)',
    issuedWebCryptoEd25519: 'Verificato Localmente (WebCrypto Ed25519)',
    issuedNobleEd25519: 'Verificato Localmente (Ed25519 WebView)',
    issuedEcdsaFallback: 'Verificato Localmente (ECDSA P-256)',
    unverifiedLabel: 'Non disponibile',
    cleanedMatchesLabel: (n) => `Puntatori di stanze obsoleti puliti: ${n}`,
    repairedCountLabel: (n) => `Conflitti / voci temporanee risolte: ${n}`,
    noConflictsLabel: 'Nessun conflitto di rotta o archivio (file Stockfish preservati).',
    stockfishCoreLabel: 'Nucleo Stockfish WASM',
    swLabel: 'Service Worker',
    swRefreshed: 'Aggiornamento applicato',
    swCurrent: 'Aggiornato',
    swNativeApk: 'Integrato (APK)',
    libsSummary: (checked, outdated) =>
      outdated > 0
        ? `${checked} librerie controllate — ${outdated} aggiornamento/i disponibile/i`
        : `Tutte le ${checked} librerie controllate sono aggiornate`,
    libUpToDate: 'Aggiornata',
    libOutdated: 'Aggiornamento disp.',
    stockfishUpdateAvail: (latest) => `Aggiornamento Stockfish disponibile (${latest})`,
    stockfishUpdatedNow: 'Stockfish aggiornato automaticamente all’ultima versione',
    stockfishUpToDate: 'Il motore Stockfish è aggiornato',
    unlockToUpdateBtn: 'Apri AI_CHESS per aggiornare Stockfish',
    updateStockfishNowBtn: 'Aggiorna Stockfish Ora',
    serverUnavailableHint: 'Il server API esterno configurato non è attualmente raggiungibile.',
    standaloneModeNote: 'Modalità autonoma di produzione (Firebase + Stockfish) — controllo diretto npm.',
    standaloneOfflineRegistryNote: 'Registro npm non raggiungibile al momento; versioni locali verificate.',
  },
  fa: {
    smartRefreshBtn: 'نوسازی هوشمند',
    refreshingBtn: 'در حال بررسی...',
    lastReportBtn: 'گزارش بررسی',
    cloudConnected: 'ابری متصل',
    cloudDegraded: 'ابری محدود',
    offlineLabel: 'آفلاین',
    modalTitle: 'نوسازی هوشمند و بازرسی سلامت سیستم',
    modalSubtitle: 'بررسی اتصال ابری، یکپارچگی نشست، رفع تداخل‌ها و به‌روزرسانی کتابخانه‌ها',
    closeLabel: 'بستن',
    rerunLabel: 'بازرسی مجدد',
    durationLabel: (ms) => `تکمیل در ${ms} میلی‌ثانیه`,
    stageCloudTitle: '1. بررسی اتصال ابری',
    stageSessionTitle: '2. یکپارچگی نشست و احراز هویت',
    stageConflictsTitle: '3. تداخل‌های کد، مسیر و حافظه نهان',
    stageLibrariesTitle: '4. بررسی نسخه کتابخانه‌ها و موتور',
    statusPass: 'سالم',
    statusRepaired: 'تعمیر شد',
    statusWarn: 'نیازمند توجه',
    firestoreLabel: 'پایگاه داده Firebase Firestore',
    backendApiLabel: 'سرور API پشتیبان',
    reachableLabel: 'متصل',
    unreachableLabel: 'غیرقابل دسترس',
    serverlessLabel: 'مستقل (Firebase + Stockfish)',
    firebaseAuthLabel: 'نشست Firebase Auth',
    signedInValid: 'فعال و به‌روز',
    guestSession: 'حالت مهمان',
    ed25519Label: 'دست‌دهی نشست Ed25519',
    issuedLabel: 'تأیید و تمدید شد',
    issuedServerEd25519: 'تأیید شده (سرور Ed25519)',
    issuedWebCryptoEd25519: 'تأیید محلی (WebCrypto Ed25519)',
    issuedNobleEd25519: 'تأیید محلی (Ed25519 WebView)',
    issuedEcdsaFallback: 'تأیید محلی (ECDSA P-256)',
    unverifiedLabel: 'ناموجود',
    cleanedMatchesLabel: (n) => `اشاره‌گرهای اتاق قدیمی پاک‌سازی شد: ${n}`,
    repairedCountLabel: (n) => `تداخل‌ها / داده‌های موقت برطرف‌شده: ${n}`,
    noConflictsLabel: 'هیچ تداخلی وجود ندارد (فایل‌های Stockfish محافظت شده‌اند).',
    stockfishCoreLabel: 'هسته Stockfish WASM',
    swLabel: 'Service Worker',
    swRefreshed: 'به‌روزرسانی اعمال شد',
    swCurrent: 'به‌روز',
    swNativeApk: 'داخلی (APK)',
    libsSummary: (checked, outdated) =>
      outdated > 0
        ? `${checked} کتابخانه بررسی شد — ${outdated} نسخه جدیدتر موجود است`
        : `همه ${checked} کتابخانه بررسی‌شده کاملاً به‌روز هستند`,
    libUpToDate: 'به‌روز',
    libOutdated: 'به‌روزرسانی موجود',
    stockfishUpdateAvail: (latest) => `نسخه جدید Stockfish موجود است (${latest})`,
    stockfishUpdatedNow: 'موتور Stockfish به‌صورت خودکار به آخرین نسخه ارتقا یافت',
    stockfishUpToDate: 'موتور Stockfish در آخرین نسخه است',
    unlockToUpdateBtn: 'برای ارتقای Stockfish بخش AI_CHESS را باز کنید',
    updateStockfishNowBtn: 'ارتقای فوری Stockfish',
    serverUnavailableHint: 'سرور API خارجی پیکربندی‌شده در حال حاضر در دسترس نیست.',
    standaloneModeNote: 'حالت مستقل (Firebase + Stockfish) — بررسی مستقیم از npm.',
    standaloneOfflineRegistryNote: 'رگیستری npm فعلاً در دسترس نیست؛ نسخه‌های داخلی تأیید شدند.',
  },
};

function renderStatusBadge(state: StageState, copy: CopyPack) {
  if (state === 'pass') {
    return (
      <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md text-[11px] font-bold bg-emerald-500/20 text-emerald-300 border border-emerald-400/40">
        <CheckCircle2 className="w-3 h-3" />
        {copy.statusPass}
      </span>
    );
  }
  if (state === 'repaired') {
    return (
      <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md text-[11px] font-bold bg-cyan-500/20 text-cyan-200 border border-cyan-400/40">
        <Sparkles className="w-3 h-3" />
        {copy.statusRepaired}
      </span>
    );
  }
  return (
    <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md text-[11px] font-bold bg-amber-500/20 text-amber-200 border border-amber-400/40">
      <AlertTriangle className="w-3 h-3" />
      {copy.statusWarn}
    </span>
  );
}

export const SmartTopRefreshBar: React.FC<SmartTopRefreshBarProps> = ({
  isOnline,
  isLiveMatchLocked,
  externalServerUrl,
  externalServerId,
  remoteServerStatus,
  vaultAdminToken,
  onServerHealthSynced,
  onEngineVerified,
  onEngineUpdated,
  onOpenDeveloperPortal,
}) => {
  const { language, meta } = useLanguage();
  const copy = COPY[language] ?? COPY.en;
  const { cloudReachable, recheckCloudConnection } = useFirebase();

  const [isRunning, setIsRunning] = useState(false);
  const [report, setReport] = useState<SmartRefreshReport | null>(null);
  const [showReportModal, setShowReportModal] = useState(false);

  useEffect(() => {
    if (!showReportModal) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setShowReportModal(false);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [showReportModal]);

  const executeSmartRefresh = useCallback(
    async (forceStockfishUpdate = false) => {
      if (isRunning) return;
      setIsRunning(true);
      const startedAt = typeof performance !== 'undefined' ? performance.now() : Date.now();

      try {
        // Stage 1: Cloud Connection Check (Firebase + Backend Health)
        const backendStarted = typeof performance !== 'undefined' ? performance.now() : Date.now();
        const [firebaseOk, fbProbe, backendHealth] = await Promise.all([
          recheckCloudConnection(true),
          probeFirebaseHttps(5000, 1),
          checkRemoteServerHealth(externalServerUrl, 3500, externalServerId),
        ]);
        const backendLatencyMs = backendHealth.reachable
          ? Math.max(
              1,
              Math.round(
                (typeof performance !== 'undefined' ? performance.now() : Date.now()) -
                  backendStarted
              )
            )
          : null;
        onServerHealthSynced?.();

        // Stage 2: Session Integrity Verification (Firebase Auth + Ed25519 PoP + stale room pointers)
        let firebaseIdToken: string | null = null;
        const firebaseSignedIn = Boolean(auth.currentUser);
        if (firebaseSignedIn) {
          firebaseIdToken = await getFirebaseIdToken(false);
        }

        invalidateClientTokenCache();
        const handshake = await issueAndVerifySessionHandshake({
          externalServerUrl,
          externalServerId,
          backendMode: backendHealth.backendMode,
          firebaseUid: auth.currentUser?.uid ?? null,
        });
        const ed25519Issued = handshake.issued && handshake.verified;

        let staleMatchKeysCleaned = 0;
        if (!isLiveMatchLocked) {
          try {
            const keysToInspect: string[] = [];
            for (let i = 0; i < (globalThis.sessionStorage?.length ?? 0); i++) {
              const k = globalThis.sessionStorage.key(i);
              if (k && k.startsWith('cvsu_active_match_v1_')) {
                keysToInspect.push(k);
              }
            }
            for (const key of keysToInspect) {
              const matchId = globalThis.sessionStorage.getItem(key)?.trim() ?? '';
              if (!matchId) {
                globalThis.sessionStorage.removeItem(key);
                staleMatchKeysCleaned += 1;
                continue;
              }
              try {
                const snap = await fetchCloudMatchSnapshot(matchId);
                if (!snap || snap.status === 'finished') {
                  globalThis.sessionStorage.removeItem(key);
                  staleMatchKeysCleaned += 1;
                }
              } catch {
                // Keep pointer if network probe failed transiently
              }
            }
          } catch {
            // ignore restricted storage contexts
          }
        }

        // Stage 3: Client Conflict Resolution, Non-Core Cache Cleanup & Service Worker Check
        const storageRepair = repairClientStorageConflicts();
        const conflictDetails = [...storageRepair.repairedItems];
        let localCleanCount = storageRepair.repairedCount + staleMatchKeysCleaned;

        // Clear temp localStorage entries only (keep auth, profile, language, puzzle stats, Stockfish)
        try {
          if (globalThis.localStorage) {
            const tempKeys: string[] = [];
            for (let i = 0; i < globalThis.localStorage.length; i++) {
              const k = globalThis.localStorage.key(i);
              if (!k) continue;
              if (
                k.startsWith('tmp_') ||
                k.startsWith('temp_') ||
                k.startsWith('cache_') ||
                k.startsWith('chess_temp_')
              ) {
                tempKeys.push(k);
              }
            }
            for (const k of tempKeys) {
              globalThis.localStorage.removeItem(k);
              localCleanCount += 1;
            }
            if (tempKeys.length > 0) {
              conflictDetails.push(`temp-storage:${tempKeys.length}`);
            }
          }
        } catch {
          // ignore
        }

        // Clear only non-core CacheStorage entries, strictly preserving Stockfish/Workbox/System precaches
        if ('caches' in globalThis && typeof globalThis.caches?.keys === 'function') {
          try {
            const cacheNames = await globalThis.caches.keys();
            let cacheItemsRemoved = 0;
            for (const cacheName of cacheNames) {
              const lowerName = cacheName.toLowerCase();
              if (
                lowerName.includes('stockfish') ||
                lowerName.includes('workbox') ||
                lowerName.includes('precache') ||
                lowerName.includes('system') ||
                lowerName.includes('core')
              ) {
                continue;
              }
              const cache = await globalThis.caches.open(cacheName);
              const reqs = await cache.keys();
              for (const r of reqs) {
                const lowerUrl = r.url.toLowerCase();
                if (
                  lowerUrl.includes('/stockfish/') ||
                  lowerUrl.includes('/assets/') ||
                  lowerUrl.endsWith('.wasm') ||
                  lowerUrl.endsWith('/index.html') ||
                  lowerUrl.includes('manifest.webmanifest') ||
                  lowerUrl.includes('/pwa-') ||
                  lowerUrl.includes('apple-touch-icon') ||
                  lowerUrl.includes('favicon')
                ) {
                  continue;
                }
                if (await cache.delete(r)) {
                  cacheItemsRemoved += 1;
                }
              }
            }
            if (cacheItemsRemoved > 0) {
              localCleanCount += cacheItemsRemoved;
              conflictDetails.push(`temp-cache:${cacheItemsRemoved}`);
            }
          } catch {
            // ignore
          }
        }

        // Flush Stockfish RAM hash & verify WASM/ASM core
        localStockfishEngine.clearCache();
        const engineVerify = await localStockfishEngine.verifyLocalEngine(meta.locale);
        onEngineVerified?.(engineVerify);

        // Check Service Worker update safely (or mark bundled native runtime on Capacitor APK)
        let swUpdated = false;
        let swStatus: SmartRefreshReport['conflicts']['swStatus'] = isCapacitorNativeRuntime()
          ? 'native-apk'
          : 'unsupported';
        if (!isCapacitorNativeRuntime() && typeof navigator !== 'undefined' && 'serviceWorker' in navigator) {
          swStatus = 'current';
          try {
            const reg = await navigator.serviceWorker.getRegistration();
            if (reg) {
              await reg.update();
              if (reg.waiting && !isLiveMatchLocked) {
                reg.waiting.postMessage({ type: 'SKIP_WAITING' });
                swUpdated = true;
                swStatus = 'updated';
                conflictDetails.push('service-worker-updated');
              }
            }
          } catch {
            // ignore SW update check failures
          }
        }

        // Stage 4: Express Server System Audit OR Standalone Direct npm Registry Audit
        const isExpressOnline = backendHealth.backendMode === 'express' && backendHealth.reachable;
        const explicitExternalConfigured = hasExplicitExternalBackendUrl(externalServerUrl);

        let auditData: SmartSystemAuditResponse | null = null;
        let standaloneAudit: Awaited<ReturnType<typeof runStandaloneLibraryAudit>> | null = null;
        let serverAuditError: string | null = null;

        if (isExpressOnline) {
          const serverAuditRes = await runServerSmartAudit(
            {
              adminToken: vaultAdminToken || undefined,
              firebaseIdToken,
              autoUpdateStockfish: forceStockfishUpdate || Boolean(vaultAdminToken),
            },
            externalServerUrl,
            externalServerId
          );
          if (serverAuditRes.ok && serverAuditRes.data) {
            auditData = serverAuditRes.data;
          } else {
            serverAuditError = serverAuditRes.error;
          }
        } else if (backendHealth.backendMode === 'serverless' || !explicitExternalConfigured) {
          standaloneAudit = await runStandaloneLibraryAudit();
        } else {
          serverAuditError = copy.serverUnavailableHint;
        }

        if (auditData?.stockfish.updatedNow) {
          const refreshedEngine = await localStockfishEngine.verifyLocalEngine(meta.locale);
          onEngineVerified?.(refreshedEngine);
          onEngineUpdated?.();
          conflictDetails.push(`stockfish-updated:${auditData.stockfish.installedVersion}`);
        }

        if (auditData?.conflicts.repairedPaths.length) {
          conflictDetails.push(...auditData.conflicts.repairedPaths);
        }

        const totalRepaired =
          localCleanCount + (auditData?.conflicts.conflictsResolved ?? 0);
        const routesUnique = auditData ? auditData.conflicts.routesUnique : true;
        const stockfishHealthy =
          engineVerify.ok && (auditData ? auditData.conflicts.stockfishAssetsHealthy : true);

        const firestoreOk = firebaseOk || fbProbe.reachable;
        const backendAcceptable =
          backendHealth.reachable || backendHealth.backendMode === 'serverless';
        const cloudState: StageState =
          firestoreOk && backendAcceptable ? 'pass' : 'warn';

        const sessionState: StageState =
          (!firebaseSignedIn || Boolean(firebaseIdToken)) && ed25519Issued
            ? staleMatchKeysCleaned > 0
              ? 'repaired'
              : 'pass'
            : 'warn';

        const conflictState: StageState =
          !routesUnique || !stockfishHealthy
            ? 'warn'
            : totalRepaired > 0 || swUpdated
            ? 'repaired'
            : 'pass';

        const checkedCount =
          auditData?.libraries.checkedCount ?? standaloneAudit?.checkedCount ?? 0;
        const librariesOutdated =
          auditData?.libraries.outdatedCount ?? standaloneAudit?.outdatedCount ?? 0;
        const items =
          auditData?.libraries.items ?? standaloneAudit?.items ?? [];
        const stockfishAuditInfo =
          auditData?.stockfish ?? standaloneAudit?.stockfish ?? null;

        const librariesState: StageState = auditData
          ? auditData.stockfish.updatedNow
            ? 'repaired'
            : librariesOutdated > 0 || auditData.stockfish.updateAvailable
            ? 'warn'
            : 'pass'
          : standaloneAudit
          ? librariesOutdated > 0 || standaloneAudit.stockfish.updateAvailable
            ? 'warn'
            : 'pass'
          : 'warn';

        const elapsedMs = Math.max(
          1,
          Math.round(
            (typeof performance !== 'undefined' ? performance.now() : Date.now()) - startedAt
          )
        );

        setReport({
          completedAt: Date.now(),
          durationMs: elapsedMs,
          cloud: {
            status: cloudState,
            firestoreReachable: firestoreOk,
            firestoreLatencyMs: fbProbe.latencyMs,
            backendReachable: backendHealth.reachable,
            backendMode: backendHealth.backendMode,
            backendLatencyMs,
            provider: auditData?.cloud.provider ?? 'firebase-https',
            region: auditData?.cloud.region ?? 'firebase-https',
          },
          session: {
            status: sessionState,
            firebaseSignedIn,
            firebaseTokenRefreshed: Boolean(firebaseIdToken),
            ed25519Issued,
            handshakeMethod: handshake.method,
            handshakeReason: handshake.reason,
            staleMatchKeysCleaned,
            adminUnlocked: Boolean(auditData?.session.adminAuthorized),
          },
          conflicts: {
            status: conflictState,
            repairedCount: totalRepaired,
            details: conflictDetails,
            swUpdated,
            swStatus,
            routesUnique,
            stockfishHealthy,
          },
          libraries: {
            status: librariesState,
            checkedCount,
            outdatedCount: librariesOutdated,
            items,
            stockfish: stockfishAuditInfo,
            serverAuditError,
            standaloneMode: Boolean(standaloneAudit),
            registryReachable: standaloneAudit ? standaloneAudit.registryReachable : Boolean(auditData),
          },
        });
        setShowReportModal(true);
      } finally {
        setIsRunning(false);
      }
    },
    [
      copy.serverUnavailableHint,
      externalServerId,
      externalServerUrl,
      isLiveMatchLocked,
      isRunning,
      meta.locale,
      onEngineUpdated,
      onEngineVerified,
      onServerHealthSynced,
      recheckCloudConnection,
      vaultAdminToken,
    ]
  );

  const cloudHealthy =
    isOnline && (cloudReachable || remoteServerStatus === 'connected');

  return (
    <>
      <div
        dir={meta.dir}
        className="rounded-2xl border border-slate-400/35 bg-[#0D1119]/35 backdrop-blur-md shadow-xl px-3 sm:px-4 py-2.5 sm:py-3 flex flex-wrap items-center justify-between gap-2.5 sm:gap-4"
      >
        {/* Start: Live Cloud & System Readiness */}
        <div className="flex items-center gap-2 sm:gap-3 min-w-0">
          <span
            className={`inline-flex items-center gap-1.5 text-xs sm:text-sm font-semibold truncate ${
              !isOnline
                ? 'text-amber-300'
                : cloudHealthy
                ? 'text-emerald-300'
                : 'text-amber-300'
            }`}
          >
            {!isOnline ? (
              <WifiOff className="w-3.5 h-3.5 shrink-0" />
            ) : (
              <Cloud className="w-3.5 h-3.5 shrink-0" />
            )}
            <span className="truncate">
              {!isOnline
                ? copy.offlineLabel
                : cloudHealthy
                ? copy.cloudConnected
                : copy.cloudDegraded}
            </span>
          </span>

          {report && (
            <button
              type="button"
              onClick={() => setShowReportModal(true)}
              className="hidden sm:inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg bg-slate-900/90 hover:bg-slate-800 border border-slate-700/80 text-[11px] font-mono text-slate-200 tabular-nums transition-colors cursor-pointer"
            >
              <ShieldCheck className="w-3.5 h-3.5 text-cyan-300 shrink-0" />
              <span>{copy.lastReportBtn}</span>
              {report.libraries.outdatedCount > 0 && (
                <span className="text-amber-300">
                  ({report.libraries.outdatedCount})
                </span>
              )}
            </button>
          )}
        </div>

        {/* End: Smart Refresh Action */}
        <div className="flex items-center gap-2 shrink-0">
          {report && (
            <button
              type="button"
              onClick={() => setShowReportModal(true)}
              aria-label={copy.lastReportBtn}
              className="sm:hidden inline-flex items-center justify-center min-h-[40px] px-2.5 rounded-lg bg-slate-900/90 hover:bg-slate-800 border border-slate-700/80 text-xs font-semibold text-slate-200 cursor-pointer"
            >
              <ShieldCheck className="w-4 h-4 text-cyan-300" />
            </button>
          )}

          <button
            type="button"
            data-testid="smart-refresh-button"
            disabled={isRunning}
            onClick={() => void executeSmartRefresh(false)}
            className="inline-flex items-center justify-center gap-2 min-h-[40px] px-3.5 sm:px-4 py-1.5 rounded-xl bg-cyan-500/20 hover:bg-cyan-500/30 active:scale-[0.98] border border-cyan-400/60 text-cyan-100 text-xs sm:text-sm font-bold whitespace-nowrap transition-all disabled:opacity-60 cursor-pointer focus:outline-none focus-visible:ring-2 focus-visible:ring-cyan-300"
          >
            <RefreshCw
              className={`w-4 h-4 text-cyan-300 shrink-0 ${isRunning ? 'animate-spin' : ''}`}
            />
            <span>{isRunning ? copy.refreshingBtn : copy.smartRefreshBtn}</span>
          </button>
        </div>
      </div>

      {/* Diagnostic Audit Report Modal */}
      {showReportModal && report && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label={copy.modalTitle}
          dir={meta.dir}
          onClick={() => setShowReportModal(false)}
          className="fixed inset-0 z-[60] bg-slate-950/80 backdrop-blur-sm flex items-center justify-center p-3 sm:p-6 overflow-y-auto"
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-3xl max-h-[88dvh] overflow-y-auto rounded-2xl border border-slate-700/90 bg-[#0D1119] text-slate-100 shadow-2xl p-4 sm:p-6 space-y-4"
          >
            {/* Header */}
            <div className="flex items-start justify-between gap-3 pb-3 border-b border-slate-800">
              <div className="space-y-1">
                <h2 className="text-base sm:text-lg font-bold text-white flex items-center gap-2">
                  <Sparkles className="w-5 h-5 text-cyan-300 shrink-0" />
                  <span>{copy.modalTitle}</span>
                </h2>
                <p className="text-xs sm:text-sm text-slate-400">{copy.modalSubtitle}</p>
                <p className="text-[11px] font-mono text-cyan-300 tabular-nums">
                  {copy.durationLabel(report.durationMs)}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setShowReportModal(false)}
                aria-label={copy.closeLabel}
                className="min-h-[40px] min-w-[40px] inline-flex items-center justify-center rounded-xl bg-slate-900 hover:bg-slate-800 border border-slate-700 text-slate-300 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            {/* 4-Stage Grid */}
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              {/* Stage 1: Cloud */}
              <div className="rounded-xl border border-slate-800 bg-slate-900/60 p-3.5 space-y-2">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-xs sm:text-sm font-bold text-white flex items-center gap-1.5">
                    <Cloud className="w-4 h-4 text-cyan-300 shrink-0" />
                    {copy.stageCloudTitle}
                  </span>
                  {renderStatusBadge(report.cloud.status, copy)}
                </div>
                <div className="space-y-1 text-xs text-slate-300 tabular-nums">
                  <div className="flex items-center justify-between gap-2">
                    <span>{copy.firestoreLabel}</span>
                    <span
                      className={
                        report.cloud.firestoreReachable ? 'text-emerald-300 font-semibold' : 'text-amber-300'
                      }
                    >
                      {report.cloud.firestoreReachable
                        ? `${copy.reachableLabel}${
                            report.cloud.firestoreLatencyMs
                              ? ` · ${report.cloud.firestoreLatencyMs}ms`
                              : ''
                          }`
                        : copy.unreachableLabel}
                    </span>
                  </div>
                  <div className="flex items-center justify-between gap-2">
                    <span>{copy.backendApiLabel}</span>
                    <span
                      className={
                        report.cloud.backendReachable
                          ? 'text-emerald-300 font-semibold'
                          : report.cloud.backendMode === 'serverless'
                          ? 'text-cyan-300 font-semibold'
                          : 'text-amber-300'
                      }
                    >
                      {report.cloud.backendReachable
                        ? `${copy.reachableLabel}${
                            report.cloud.backendLatencyMs
                              ? ` · ${report.cloud.backendLatencyMs}ms`
                              : ''
                          }`
                        : report.cloud.backendMode === 'serverless'
                        ? copy.serverlessLabel
                        : copy.unreachableLabel}
                    </span>
                  </div>
                </div>
              </div>

              {/* Stage 2: Session Integrity */}
              <div className="rounded-xl border border-slate-800 bg-slate-900/60 p-3.5 space-y-2">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-xs sm:text-sm font-bold text-white flex items-center gap-1.5">
                    <KeyRound className="w-4 h-4 text-emerald-300 shrink-0" />
                    {copy.stageSessionTitle}
                  </span>
                  {renderStatusBadge(report.session.status, copy)}
                </div>
                <div className="space-y-1 text-xs text-slate-300 tabular-nums">
                  <div className="flex items-center justify-between gap-2">
                    <span>{copy.firebaseAuthLabel}</span>
                    <span className="text-emerald-300 font-semibold">
                      {report.session.firebaseSignedIn
                        ? report.session.firebaseTokenRefreshed
                          ? copy.signedInValid
                          : copy.unverifiedLabel
                        : copy.guestSession}
                    </span>
                  </div>
                  <div className="flex items-center justify-between gap-2">
                    <span>{copy.ed25519Label}</span>
                    <span
                      className={
                        report.session.ed25519Issued ? 'text-emerald-300 font-semibold' : 'text-amber-300'
                      }
                    >
                      {report.session.ed25519Issued
                        ? report.session.handshakeMethod === 'server-ed25519'
                          ? copy.issuedServerEd25519
                          : report.session.handshakeMethod === 'ed25519-webcrypto'
                          ? copy.issuedWebCryptoEd25519
                          : report.session.handshakeMethod === 'ed25519-noble'
                          ? copy.issuedNobleEd25519
                          : report.session.handshakeMethod === 'ecdsa-p256'
                          ? copy.issuedEcdsaFallback
                          : copy.issuedLabel
                        : copy.unverifiedLabel}
                    </span>
                  </div>
                  {report.session.staleMatchKeysCleaned > 0 && (
                    <div className="text-[11px] text-cyan-200">
                      {copy.cleanedMatchesLabel(report.session.staleMatchKeysCleaned)}
                    </div>
                  )}
                </div>
              </div>

              {/* Stage 3: Conflicts */}
              <div className="rounded-xl border border-slate-800 bg-slate-900/60 p-3.5 space-y-2 sm:col-span-2">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-xs sm:text-sm font-bold text-white flex items-center gap-1.5">
                    <FileCode2 className="w-4 h-4 text-amber-300 shrink-0" />
                    {copy.stageConflictsTitle}
                  </span>
                  {renderStatusBadge(report.conflicts.status, copy)}
                </div>
                <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-slate-300 tabular-nums">
                  <span>
                    {report.conflicts.repairedCount > 0
                      ? copy.repairedCountLabel(report.conflicts.repairedCount)
                      : copy.noConflictsLabel}
                  </span>
                  <div className="flex flex-wrap items-center gap-3 font-mono text-[11px]">
                    <span className={report.conflicts.stockfishHealthy ? 'text-emerald-300' : 'text-amber-300'}>
                      {copy.stockfishCoreLabel}: {report.conflicts.stockfishHealthy ? 'OK' : 'WARN'}
                    </span>
                    <span className="text-slate-300">
                      {copy.swLabel}:{' '}
                      {report.conflicts.swStatus === 'native-apk'
                        ? copy.swNativeApk
                        : report.conflicts.swUpdated
                        ? copy.swRefreshed
                        : copy.swCurrent}
                    </span>
                  </div>
                </div>
                {report.conflicts.details.length > 0 && (
                  <div className="pt-1 flex flex-wrap gap-1.5 text-[11px] font-mono text-cyan-200" dir="ltr">
                    {report.conflicts.details.map((item) => (
                      <span
                        key={item}
                        className="px-2 py-0.5 rounded bg-slate-950 border border-slate-800"
                      >
                        {item}
                      </span>
                    ))}
                  </div>
                )}
              </div>

              {/* Stage 4: Libraries & Stockfish */}
              <div className="rounded-xl border border-slate-800 bg-slate-900/60 p-3.5 space-y-3 sm:col-span-2">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-xs sm:text-sm font-bold text-white flex items-center gap-1.5">
                    <Package className="w-4 h-4 text-cyan-300 shrink-0" />
                    {copy.stageLibrariesTitle}
                  </span>
                  {renderStatusBadge(report.libraries.status, copy)}
                </div>

                {report.libraries.serverAuditError && (
                  <p className="text-xs text-amber-300">{report.libraries.serverAuditError}</p>
                )}

                {report.libraries.standaloneMode && (
                  <p className="text-xs text-cyan-200/90">
                    {report.libraries.registryReachable
                      ? copy.standaloneModeNote
                      : copy.standaloneOfflineRegistryNote}
                  </p>
                )}

                {report.libraries.stockfish && (
                  <div className="rounded-lg border border-slate-800 bg-slate-950/70 p-2.5 flex flex-wrap items-center justify-between gap-2 text-xs">
                    <span className="font-semibold text-slate-200">
                      {report.libraries.stockfish.updatedNow
                        ? copy.stockfishUpdatedNow
                        : report.libraries.stockfish.updateAvailable
                        ? copy.stockfishUpdateAvail(
                            report.libraries.stockfish.latestWasmVersion ||
                              report.libraries.stockfish.officialReleaseTag ||
                              'latest'
                          )
                        : copy.stockfishUpToDate}
                      <span className="ms-2 font-mono text-slate-400 tabular-nums" dir="ltr">
                        v{report.libraries.stockfish.installedVersion}
                      </span>
                    </span>

                    {!report.libraries.standaloneMode && report.libraries.stockfish.updateAvailable && (
                      vaultAdminToken ? (
                        <button
                          type="button"
                          disabled={isRunning}
                          onClick={() => void executeSmartRefresh(true)}
                          className="inline-flex items-center gap-1.5 min-h-[36px] px-3 py-1 rounded-lg bg-emerald-500/20 hover:bg-emerald-500/30 border border-emerald-400/50 text-emerald-200 font-bold text-xs cursor-pointer"
                        >
                          <Download className="w-3.5 h-3.5" />
                          {copy.updateStockfishNowBtn}
                        </button>
                      ) : (
                        <button
                          type="button"
                          onClick={() => {
                            setShowReportModal(false);
                            onOpenDeveloperPortal();
                          }}
                          className="inline-flex items-center gap-1.5 min-h-[36px] px-3 py-1 rounded-lg bg-amber-500/20 hover:bg-amber-500/30 border border-amber-400/50 text-amber-200 font-bold text-xs cursor-pointer"
                        >
                          <KeyRound className="w-3.5 h-3.5" />
                          {copy.unlockToUpdateBtn}
                        </button>
                      )
                    )}
                  </div>
                )}

                {report.libraries.checkedCount > 0 && (
                  <>
                    <p className="text-xs text-slate-300 tabular-nums">
                      {copy.libsSummary(
                        report.libraries.checkedCount,
                        report.libraries.outdatedCount
                      )}
                    </p>
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-1.5 max-h-52 overflow-y-auto pe-1" dir="ltr">
                      {report.libraries.items.map((lib) => (
                        <div
                          key={lib.name}
                          className="flex items-center justify-between gap-2 px-2.5 py-1.5 rounded-lg bg-slate-950/70 border border-slate-800/90 text-xs font-mono tabular-nums"
                        >
                          <span className="text-slate-200 truncate">{lib.name}</span>
                          <div className="flex items-center gap-1.5 shrink-0">
                            <span className="text-slate-400">{lib.currentVersion}</span>
                            {lib.outdated && lib.latestVersion ? (
                              <span className="text-amber-300 font-bold">
                                → {lib.latestVersion}
                              </span>
                            ) : (
                              <span className="text-emerald-300 font-semibold">
                                ✓
                              </span>
                            )}
                          </div>
                        </div>
                      ))}
                    </div>
                  </>
                )}
              </div>
            </div>

            {/* Footer */}
            <div className="pt-2 border-t border-slate-800 flex items-center justify-end gap-2">
              <button
                type="button"
                disabled={isRunning}
                onClick={() => void executeSmartRefresh(false)}
                className="inline-flex items-center gap-2 min-h-[40px] px-4 py-2 rounded-xl bg-cyan-500/20 hover:bg-cyan-500/30 border border-cyan-400/50 text-cyan-100 text-xs sm:text-sm font-bold cursor-pointer disabled:opacity-60"
              >
                {isRunning ? (
                  <Loader2 className="w-4 h-4 animate-spin" />
                ) : (
                  <RefreshCw className="w-4 h-4" />
                )}
                <span>{copy.rerunLabel}</span>
              </button>
              <button
                type="button"
                onClick={() => setShowReportModal(false)}
                className="min-h-[40px] px-4 py-2 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-200 text-xs sm:text-sm font-semibold cursor-pointer"
              >
                {copy.closeLabel}
              </button>
            </div>
          </div>
        </div>
      )}
    </>
  );
};
