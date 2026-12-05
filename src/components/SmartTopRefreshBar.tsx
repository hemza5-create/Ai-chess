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
  getAuthorizedClientHeaders,
  invalidateClientTokenCache,
  probeFirebaseHttps,
  repairClientStorageConflicts,
  runServerSmartAudit,
  type RemoteServerStatus,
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
    backendLatencyMs: number | null;
    provider: string;
    region: string;
  };
  session: {
    status: StageState;
    firebaseSignedIn: boolean;
    firebaseTokenRefreshed: boolean;
    ed25519Issued: boolean;
    staleMatchKeysCleaned: number;
    adminUnlocked: boolean;
  };
  conflicts: {
    status: StageState;
    repairedCount: number;
    details: string[];
    swUpdated: boolean;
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
  firebaseAuthLabel: string;
  signedInValid: string;
  guestSession: string;
  ed25519Label: string;
  issuedLabel: string;
  unverifiedLabel: string;
  cleanedMatchesLabel: (n: number) => string;
  repairedCountLabel: (n: number) => string;
  noConflictsLabel: string;
  stockfishCoreLabel: string;
  swLabel: string;
  swRefreshed: string;
  swCurrent: string;
  libsSummary: (checked: number, outdated: number) => string;
  libUpToDate: string;
  libOutdated: string;
  stockfishUpdateAvail: (latest: string) => string;
  stockfishUpdatedNow: string;
  stockfishUpToDate: string;
  unlockToUpdateBtn: string;
  updateStockfishNowBtn: string;
  serverUnavailableHint: string;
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
    firebaseAuthLabel: 'جلسة Firebase Auth',
    signedInValid: 'نشطة ومحدّثة',
    guestSession: 'وضع الضيف',
    ed25519Label: 'توقيع الجلسة Ed25519',
    issuedLabel: 'مصدّق ومجدّد',
    unverifiedLabel: 'تعذر الإصدار',
    cleanedMatchesLabel: (n) => `روابط غرف قديمة منظّفة: ${n}`,
    repairedCountLabel: (n) => `تعارضات/ملفات مؤقتة مُعالجة: ${n}`,
    noConflictsLabel: 'لا توجد تعارضات مسارات أو ذاكرة مؤقتة (ملفات Stockfish محمية).',
    stockfishCoreLabel: 'نواة Stockfish WASM',
    swLabel: 'عامل الخدمة (PWA)',
    swRefreshed: 'تم تحديث النسخة',
    swCurrent: 'أحدث نسخة',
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
    serverUnavailableHint: 'فحص سجل npm يتطلب اتصال خادم API الخلفي.',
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
    firebaseAuthLabel: 'Firebase Auth Session',
    signedInValid: 'Active & refreshed',
    guestSession: 'Guest mode',
    ed25519Label: 'Ed25519 Session Handshake',
    issuedLabel: 'Verified & renewed',
    unverifiedLabel: 'Unavailable',
    cleanedMatchesLabel: (n) => `Stale room pointers cleaned: ${n}`,
    repairedCountLabel: (n) => `Conflicts / temp entries resolved: ${n}`,
    noConflictsLabel: 'Zero route or storage conflicts (Stockfish core files preserved).',
    stockfishCoreLabel: 'Stockfish WASM Core',
    swLabel: 'Service Worker',
    swRefreshed: 'Update applied',
    swCurrent: 'Up to date',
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
    serverUnavailableHint: 'npm registry package audit requires the backend API server.',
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
    firebaseAuthLabel: 'Session Firebase Auth',
    signedInValid: 'Active et rafraîchie',
    guestSession: 'Mode invité',
    ed25519Label: 'Jeton Ed25519',
    issuedLabel: 'Vérifié et renouvelé',
    unverifiedLabel: 'Indisponible',
    cleanedMatchesLabel: (n) => `Anciens liens de salle nettoyés : ${n}`,
    repairedCountLabel: (n) => `Conflits / caches temporaires résolus : ${n}`,
    noConflictsLabel: 'Aucun conflit de route (fichiers Stockfish préservés).',
    stockfishCoreLabel: 'Noyau Stockfish WASM',
    swLabel: 'Service Worker',
    swRefreshed: 'Mis à jour',
    swCurrent: 'À jour',
    libsSummary: (checked, outdated) =>
      outdated > 0
        ? `${checked} bibliothèques vérifiées — ${outdated} mise(s) à jour disponible(s)`
        : `Toutes les ${checked} bibliothèques sont à jour`,
    libUpToDate: 'À jour',
    libOutdated: 'Mise à jour dispo',
    stockfishUpdateAvail: (latest) => `Mise à jour Stockfish disponible (${latest})`,
    stockfishUpdatedNow: 'Stockfish mis à jour automatiquement',
    stockfishUpToDate: 'Stockfish est à jour',
    unlockToUpdateBtn: 'Ouvrir AI_CHESS pour mettre à jour',
    updateStockfishNowBtn: 'Mettre à jour Stockfish',
    serverUnavailableHint: 'La vérification npm nécessite le serveur API.',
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
    firebaseAuthLabel: 'Сессия Firebase Auth',
    signedInValid: 'Активна и обновлена',
    guestSession: 'Гостевой режим',
    ed25519Label: 'Токен Ed25519',
    issuedLabel: 'Подтверждён',
    unverifiedLabel: 'Недоступен',
    cleanedMatchesLabel: (n) => `Очищено старых комнат: ${n}`,
    repairedCountLabel: (n) => `Устранено конфликтов/кэша: ${n}`,
    noConflictsLabel: 'Конфликтов маршрутов нет (файлы Stockfish сохранены).',
    stockfishCoreLabel: 'Ядро Stockfish WASM',
    swLabel: 'Service Worker',
    swRefreshed: 'Обновлён',
    swCurrent: 'Актуален',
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
    serverUnavailableHint: 'Проверка npm требует подключения к серверу API.',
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
    firebaseAuthLabel: 'Firebase 登录会话',
    signedInValid: '已刷新且有效',
    guestSession: '访客模式',
    ed25519Label: 'Ed25519 会话握手',
    issuedLabel: '已验证并续签',
    unverifiedLabel: '未连接',
    cleanedMatchesLabel: (n) => `已清理过期房间指针: ${n}`,
    repairedCountLabel: (n) => `已修复冲突/临时项: ${n}`,
    noConflictsLabel: '无路由或存储冲突（Stockfish 核心文件完整保留）。',
    stockfishCoreLabel: 'Stockfish WASM 核心',
    swLabel: 'Service Worker',
    swRefreshed: '已更新',
    swCurrent: '最新版本',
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
    serverUnavailableHint: '检查 npm 注册表版本需要后端 API 服务。',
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
          firebaseIdToken = await getFirebaseIdToken(true);
        }

        invalidateClientTokenCache();
        const authHeaders = await getAuthorizedClientHeaders(externalServerUrl, externalServerId);
        const ed25519Issued = Boolean(authHeaders.Authorization);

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

        // Check Service Worker update safely
        let swUpdated = false;
        if (typeof navigator !== 'undefined' && 'serviceWorker' in navigator) {
          try {
            const reg = await navigator.serviceWorker.getRegistration();
            if (reg) {
              await reg.update();
              if (reg.waiting && !isLiveMatchLocked) {
                reg.waiting.postMessage({ type: 'SKIP_WAITING' });
                swUpdated = true;
                conflictDetails.push('service-worker-updated');
              }
            }
          } catch {
            // ignore SW update check failures
          }
        }

        // Stage 4: Server System Audit + Package Registry + Optional Stockfish Auto-Update
        const serverAuditRes = await runServerSmartAudit(
          {
            adminToken: vaultAdminToken || undefined,
            firebaseIdToken,
            autoUpdateStockfish: forceStockfishUpdate || Boolean(vaultAdminToken),
          },
          externalServerUrl,
          externalServerId
        );

        const auditData = serverAuditRes.ok ? serverAuditRes.data : null;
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

        const cloudState: StageState =
          (firebaseOk || fbProbe.reachable) && backendHealth.reachable
            ? 'pass'
            : firebaseOk || fbProbe.reachable || backendHealth.reachable
            ? 'warn'
            : 'warn';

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

        const librariesOutdated = auditData?.libraries.outdatedCount ?? 0;
        const librariesState: StageState = !auditData
          ? 'warn'
          : auditData.stockfish.updatedNow
          ? 'repaired'
          : librariesOutdated > 0 || auditData.stockfish.updateAvailable
          ? 'warn'
          : 'pass';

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
            firestoreReachable: firebaseOk || fbProbe.reachable,
            firestoreLatencyMs: fbProbe.latencyMs,
            backendReachable: backendHealth.reachable,
            backendLatencyMs,
            provider: auditData?.cloud.provider ?? 'firebase-https',
            region: auditData?.cloud.region ?? 'firebase-https',
          },
          session: {
            status: sessionState,
            firebaseSignedIn,
            firebaseTokenRefreshed: Boolean(firebaseIdToken),
            ed25519Issued,
            staleMatchKeysCleaned,
            adminUnlocked: Boolean(auditData?.session.adminAuthorized),
          },
          conflicts: {
            status: conflictState,
            repairedCount: totalRepaired,
            details: conflictDetails,
            swUpdated,
            routesUnique,
            stockfishHealthy,
          },
          libraries: {
            status: librariesState,
            checkedCount: auditData?.libraries.checkedCount ?? 0,
            outdatedCount: librariesOutdated,
            items: auditData?.libraries.items ?? [],
            stockfish: auditData?.stockfish ?? null,
            serverAuditError: serverAuditRes.ok ? null : serverAuditRes.error,
          },
        });
        setShowReportModal(true);
      } finally {
        setIsRunning(false);
      }
    },
    [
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
                        report.cloud.backendReachable ? 'text-emerald-300 font-semibold' : 'text-amber-300'
                      }
                    >
                      {report.cloud.backendReachable
                        ? `${copy.reachableLabel}${
                            report.cloud.backendLatencyMs
                              ? ` · ${report.cloud.backendLatencyMs}ms`
                              : ''
                          }`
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
                      {report.session.ed25519Issued ? copy.issuedLabel : copy.unverifiedLabel}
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
                      {copy.swLabel}: {report.conflicts.swUpdated ? copy.swRefreshed : copy.swCurrent}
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
                  <p className="text-xs text-amber-300">{copy.serverUnavailableHint}</p>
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

                    {report.libraries.stockfish.updateAvailable && (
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
