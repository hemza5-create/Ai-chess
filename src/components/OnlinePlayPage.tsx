import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Chess } from 'chess.js';
import {
  AlertTriangle,
  ArrowLeft,
  Check,
  Clock,
  Copy,
  Crown,
  Eye,
  Flag,
  Globe2,
  Handshake,
  Loader2,
  Lock,
  LogIn,
  LogOut,
  Plus,
  Radar,
  RotateCcw,
  Share2,
  ShieldAlert,
  ShieldCheck,
  Smartphone,
  Sparkles,
  Swords,
  Trophy,
  Users,
  Volume2,
  VolumeX,
  X,
} from 'lucide-react';
import { AuthModal } from './AuthModal.tsx';
import { TwoFactorModal } from './TwoFactorModal.tsx';
import {
  FloatingMatchChatBubble,
  PinnedMatchChatButton,
} from './FloatingMatchChatBubble.tsx';
import { TacticalBoard } from './TacticalBoard.tsx';
import {
  CRITICAL_TIME_WARNING_MS,
  DualChessClock,
  LOW_TIME_WARNING_MS,
  formatChessClockMs,
  useSystemDualChessClock,
} from './DualChessClock.tsx';
import {
  playLowTimeAlertSound,
  playTimeoutFlagSound,
  unlockAudioContext,
} from '../utils/soundEffects.ts';
import { useLanguage } from '../i18n/LanguageContext.tsx';
import type { SupportedLanguage } from '../i18n/translations.ts';
import { COUNTRY_OPTIONS, getCountryByCode } from '../data/countries.ts';
import {
  ONLINE_TIME_CONTROLS,
  type ClientPlatform,
  type OnlineGameEndReason,
  type OnlineLeaderboardSnapshot,
  type OnlineMatchmakingStatus,
  type OnlinePlayerProfile,
  type OnlineRoomSeat,
  type OnlineRoomState,
  type OnlineRoomSummary,
  type OnlineTimeControlId,
  type PlatformFilter,
} from '../types/onlineChess.ts';
import {
  DEFAULT_FIREBASE_PROJECT_URL,
  buildWebSocketUrl,
  detectClientPlatform,
  fetchServerCloudNodes,
  getEstimatedServerTimestampMs,
  getStoredMultiCloudConfig,
  isFirebaseProjectUrl,
  normalizeServerBaseUrl,
  probeAllMultiCloudNodes,
  probeFirebaseHttps,
  saveMultiCloudConfig,
  useOnlineStatus,
  type MultiCloudConfig,
} from '../utils/networkAndServer.ts';
import type { User } from 'firebase/auth';
import {
  OnlineChessWsClient,
  sendKeepaliveRoomLeave,
  type OnlineWsServerFrame,
} from '../utils/onlineWsClient.ts';
import {
  auth,
  getFirebaseRedirectDiagnostics,
  getLastAnonymousAuthErrorCode,
  resolveLiveAppHostname,
  setExclusiveLiveRoomId,
} from '../firebase/firebaseApp.ts';
import { useFirebase } from '../firebase/FirebaseContext.tsx';
import {
  getClientTabSessionId,
  getGuestPlayerId,
  registerPreSignOutCleanup,
} from '../firebase/sessionLockService.ts';
import {
  CLOUD_WAITING_ROOM_IDLE_TTL_MS,
  areCloudMatchDocsEqual,
  bindCloudRoomOnDisconnectCleanup,
  cancelCloudQueueSearch,
  claimCloudTimeout,
  claimQueueCandidateAtomically,
  cleanupOwnLingeringCloudMatches,
  commitCloudMatchRating,
  createCloudRoom,
  deleteCloudMatchAndArtifacts,
  deleteFinishedCloudMatchWhenReady,
  deleteWaitingCloudMatch,
  ensureCloudRankingProfile,
  extractCloudErrorDetails,
  extractNormalizedRoomCode,
  fetchCachedCloudMatchSnapshot,
  fetchCloudMatchSnapshot,
  findActiveCloudMatchForUser,
  findBestCloudQueueCandidate,
  findBestWaitingCloudRoom,
  getSynchronizedServerNowMs,
  isCloudMatchDocLive,
  isCloudMatchSnapshotNewerOrEqual,
  isRoomSummaryActive,
  joinCloudRoomByIdOrCode,
  mapMatchDocToRoomState,
  offerOrRespondCloudDraw,
  prewarmMatchConnection,
  reconcileOwnStaleCloudMatches,
  removeRealtimeRoomNode,
  resignCloudMatch,
  sendCloudMatchChat,
  startCloudQueueSearch,
  submitCloudMove,
  subscribeCloudLeaderboard,
  subscribeCloudMatch,
  subscribeCloudMatchChat,
  subscribeCloudPublicMatches,
  subscribeCloudQueue,
  touchCloudQueueTicket,
  type CloudJoinFailureReason,
  type CloudQueueTicket,
  type CloudSnapshotMeta,
  type FirestoreMatchDoc,
} from '../firebase/cloudMatchmakingService.ts';
import { MutableLiveData, useLiveData } from '../firebase/liveData.ts';
import type { OnlineRoomChatMessage } from '../types/onlineChess.ts';
import {
  localStockfishEngine,
  resolveBoardWinPercentages,
} from '../engine/localStockfishEngine.ts';

export type OnlineWorkspaceTabTarget = 'analyzer' | 'coach' | 'puzzles' | 'traps' | 'tactics' | 'bestMove' | 'keyVault';

interface OnlinePlayPageProps {
  externalServerUrl: string;
  externalServerId: string;
  onUpdateExternalServerUrl?: (nextUrl: string) => string;
  onBackToMain: () => void;
  onLiveMatchLockChange?: (locked: boolean) => void;
  blockedNavigationRequest?: { nonce: number; targetTab: OnlineWorkspaceTabTarget } | null;
  onConfirmLeaveToTab?: (targetTab: OnlineWorkspaceTabTarget) => void;
}

const PLAYER_NAME_KEY = 'cvsu_online_player_name_v1';
const PLAYER_COUNTRY_KEY = 'cvsu_online_player_country_v1';

function areCloudRankingsEqual(
  prev: OnlinePlayerProfile[],
  next: OnlinePlayerProfile[]
): boolean {
  if (prev === next) return true;
  if (prev.length !== next.length) return false;
  for (let i = 0; i < prev.length; i += 1) {
    const a = prev[i];
    const b = next[i];
    if (
      a.playerId !== b.playerId ||
      a.name !== b.name ||
      a.country !== b.country ||
      a.platform !== b.platform ||
      a.elo !== b.elo ||
      a.bestElo !== b.bestElo ||
      a.wins !== b.wins ||
      a.losses !== b.losses ||
      a.draws !== b.draws ||
      a.gamesPlayed !== b.gamesPlayed ||
      a.streak !== b.streak ||
      a.updatedAt !== b.updatedAt
    ) {
      return false;
    }
  }
  return true;
}

function areCloudQueueTicketsEqual(
  prev: CloudQueueTicket[],
  next: CloudQueueTicket[]
): boolean {
  if (prev === next) return true;
  if (prev.length !== next.length) return false;
  for (let i = 0; i < prev.length; i += 1) {
    const a = prev[i];
    const b = next[i];
    if (
      a.uid !== b.uid ||
      a.displayName !== b.displayName ||
      a.country !== b.country ||
      a.platform !== b.platform ||
      a.elo !== b.elo ||
      a.timeControlId !== b.timeControlId ||
      a.targetPlatform !== b.targetPlatform ||
      a.targetCountry !== b.targetCountry ||
      a.status !== b.status ||
      a.matchedMatchId !== b.matchedMatchId ||
      a.matchedByUid !== b.matchedByUid ||
      a.updatedAtMs !== b.updatedAtMs
    ) {
      return false;
    }
  }
  return true;
}

function areRoomSeatsEqual(
  a: OnlineRoomSeat | null,
  b: OnlineRoomSeat | null
): boolean {
  if (a === b) return true;
  if (!a || !b) return false;
  return (
    a.playerId === b.playerId &&
    a.name === b.name &&
    a.country === b.country &&
    a.platform === b.platform &&
    a.elo === b.elo &&
    a.connected === b.connected
  );
}

function areCloudRoomSummariesEqual(
  prev: OnlineRoomSummary[],
  next: OnlineRoomSummary[]
): boolean {
  if (prev === next) return true;
  if (prev.length !== next.length) return false;
  for (let i = 0; i < prev.length; i += 1) {
    const a = prev[i];
    const b = next[i];
    if (
      a.roomId !== b.roomId ||
      a.code !== b.code ||
      a.title !== b.title ||
      a.timeControlId !== b.timeControlId ||
      a.isPrivate !== b.isPrivate ||
      a.status !== b.status ||
      a.spectatorCount !== b.spectatorCount ||
      a.moveCount !== b.moveCount ||
      a.createdAt !== b.createdAt ||
      a.updatedAt !== b.updatedAt ||
      !areRoomSeatsEqual(a.white, b.white) ||
      !areRoomSeatsEqual(a.black, b.black)
    ) {
      return false;
    }
  }
  return true;
}

function areCloudChatMessagesEqual(
  prev: OnlineRoomChatMessage[],
  next: OnlineRoomChatMessage[]
): boolean {
  if (prev === next) return true;
  if (prev.length !== next.length) return false;
  for (let i = 0; i < prev.length; i += 1) {
    const a = prev[i];
    const b = next[i];
    if (
      a.id !== b.id ||
      a.playerId !== b.playerId ||
      a.name !== b.name ||
      a.country !== b.country ||
      a.text !== b.text ||
      a.timestamp !== b.timestamp
    ) {
      return false;
    }
  }
  return true;
}

const PLATFORM_LABELS: Record<ClientPlatform, Record<SupportedLanguage, string>> = {
  web: {
    ar: 'ويب',
    en: 'Web',
    fr: 'Web',
    ru: 'Веб',
    zh: '网页端',
    pt: 'Web',
    hi: 'वेब',
    id: 'Web',
    es: 'Web',
    tr: 'Web',
    de: 'Web',
    it: 'Web',
    fa: 'وب',
  },
  android: {
    ar: 'أندرويد',
    en: 'Android',
    fr: 'Android',
    ru: 'Android',
    zh: 'Android',
    pt: 'Android',
    hi: 'Android',
    id: 'Android',
    es: 'Android',
    tr: 'Android',
    de: 'Android',
    it: 'Android',
    fa: 'اندروید',
  },
};

const INLINE_ONLINE_LABELS: Record<
  SupportedLanguage,
  {
    defaultName: string;
    notYourTurn: string;
    illegalMove: string;
    anonDisabled: string;
    guestWord: string;
    twoFaTitle: string;
    unauthorizedDomainHint: (host: string) => string;
    copyDomain: string;
    roomDeletedAfterMatch: string;
    timerLabel: string;
    rematchReady: (code: string) => string;
    authErrors: {
      unauthorizedDomain: (host: string) => string;
      mobileBridgeUnconfigured: string;
      mobileBridgeUnreachable: string;
      popupClosed: string;
      popupBlocked: string;
      networkFailed: string;
      sessionAlreadyActive: string;
    };
  }
> = {
  ar: {
    defaultName: 'لاعب شطرنج',
    notYourTurn: 'ليس دورك للتحرك حالياً — انتظر نقلة الخصم.',
    illegalMove: 'نقلة غير قانونية وفق وضعية الرقعة الحالية.',
    anonDisabled: 'يرجى تفعيل خيار "المصادقة المجهولة" (Anonymous) في إعدادات Firebase Authentication، أو تسجيل الدخول بالبريد الإلكتروني.',
    guestWord: 'ضيف',
    twoFaTitle: 'إعدادات المصادقة الثنائية (2FA)',
    unauthorizedDomainHint: (host) => `النطاق الحالي (${host}) غير مضاف ضمن النطاقات المصرّح بها لتسجيل الدخول:`,
    copyDomain: 'نسخ النطاق',
    roomDeletedAfterMatch: 'تم حذف الغرفة تلقائياً بعد انتهاء المباراة',
    timerLabel: 'المؤقت',
    rematchReady: (code) => `🔄 غرفة الإعادة جاهزة — الرمز: ${code}`,
    authErrors: {
      unauthorizedDomain: (host) => `النطاق (${host}) غير مصرّح به لتسجيل الدخول.`,
      mobileBridgeUnconfigured: 'تعذر إتمام تسجيل الدخول من هذا التطبيق حالياً.',
      mobileBridgeUnreachable: 'تعذر الوصول إلى خادم تسجيل الدخول. تحقق من اتصال الإنترنت.',
      popupClosed: 'تم إلغاء تسجيل الدخول أو انتهت مهلة الجلسة.',
      popupBlocked: 'حظر المتصفح نافذة تسجيل الدخول. جارٍ التحويل أو يرجى السماح بالنوافذ المنبثقة.',
      networkFailed: 'فشل اتصال الشبكة أثناء تسجيل الدخول.',
      sessionAlreadyActive: 'هذا الحساب مستخدم حالياً من قِبل مستخدم أو جهاز أو نافذة أخرى. يُمنع الدخول بنفس الحساب في آن واحد.',
    },
  },
  en: {
    defaultName: 'GrandPlayer',
    notYourTurn: 'It is not your turn right now.',
    illegalMove: 'Illegal chess move for current board state.',
    anonDisabled: 'Please enable Anonymous sign-in in Firebase Authentication settings, or sign in with email.',
    guestWord: 'Guest',
    twoFaTitle: 'Two-Factor Authentication (2FA)',
    unauthorizedDomainHint: (host) => `Current domain (${host}) is not authorized for sign-in:`,
    copyDomain: 'Copy domain',
    roomDeletedAfterMatch: 'Room automatically deleted after match end',
    timerLabel: 'Timer',
    rematchReady: (code) => `🔄 Rematch room ready — Code: ${code}`,
    authErrors: {
      unauthorizedDomain: (host) => `Domain (${host}) is not authorized for sign-in.`,
      mobileBridgeUnconfigured: 'Mobile sign-in bridge is not configured right now.',
      mobileBridgeUnreachable: 'Unable to reach sign-in server. Check internet connectivity.',
      popupClosed: 'Sign-in was canceled or timed out.',
      popupBlocked: 'Sign-in popup was blocked. Allow popups and try again.',
      networkFailed: 'Network error during sign-in.',
      sessionAlreadyActive: 'This account is currently active on another device or tab.',
    },
  },
  fr: {
    defaultName: 'GrandPlayer',
    notYourTurn: 'Ce n’est pas votre tour pour le moment.',
    illegalMove: 'Coup d’échecs illégal dans cette position.',
    anonDisabled: 'Activez l’authentification anonyme dans Firebase Authentication ou connectez-vous par e-mail.',
    guestWord: 'Invité',
    twoFaTitle: 'Authentification à deux facteurs (2FA)',
    unauthorizedDomainHint: (host) => `Le domaine actuel (${host}) n’est pas autorisé pour la connexion :`,
    copyDomain: 'Copier le domaine',
    roomDeletedAfterMatch: 'Salle supprimée automatiquement après la fin du match',
    timerLabel: 'Chrono',
    rematchReady: (code) => `🔄 Salle de revanche prête — Code : ${code}`,
    authErrors: {
      unauthorizedDomain: (host) => `Le domaine (${host}) n’est pas autorisé.`,
      mobileBridgeUnconfigured: 'La connexion mobile n’est pas encore configurée.',
      mobileBridgeUnreachable: 'Serveur de connexion inaccessible.',
      popupClosed: 'Connexion annulée ou expirée.',
      popupBlocked: 'Fenêtre contextuelle bloquée par le navigateur.',
      networkFailed: 'Erreur réseau lors de la connexion.',
      sessionAlreadyActive: 'Ce compte est déjà actif sur un autre appareil ou onglet.',
    },
  },
  ru: {
    defaultName: 'GrandPlayer',
    notYourTurn: 'Сейчас не ваш ход — дождитесь хода соперника.',
    illegalMove: 'Невозможный ход для текущей позиции.',
    anonDisabled: 'Включите анонимный вход в Firebase Authentication или войдите по Email.',
    guestWord: 'Гость',
    twoFaTitle: 'Двухфакторная аутентификация (2FA)',
    unauthorizedDomainHint: (host) => `Домен (${host}) не авторизован для входа:`,
    copyDomain: 'Копировать домен',
    roomDeletedAfterMatch: 'Комната автоматически удалена после окончания партии',
    timerLabel: 'Таймер',
    rematchReady: (code) => `🔄 Комната реванша готова — код: ${code}`,
    authErrors: {
      unauthorizedDomain: (host) => `Домен (${host}) не авторизован.`,
      mobileBridgeUnconfigured: 'Мобильный вход пока не настроен.',
      mobileBridgeUnreachable: 'Сервер входа недоступен.',
      popupClosed: 'Вход отменён или время истекло.',
      popupBlocked: 'Браузер заблокировал всплывающее окно.',
      networkFailed: 'Сетевая ошибка при входе.',
      sessionAlreadyActive: 'Этот аккаунт уже используется на другом устройстве или вкладке.',
    },
  },
  zh: {
    defaultName: 'GrandPlayer',
    notYourTurn: '当前未轮到您走棋。',
    illegalMove: '当前局面下的非法着法。',
    anonDisabled: '请在 Firebase Authentication 中启用匿名登录或使用邮箱登录。',
    guestWord: '访客',
    twoFaTitle: '双因素身份验证 (2FA)',
    unauthorizedDomainHint: (host) => `当前域名 (${host}) 尚未授权登录：`,
    copyDomain: '复制域名',
    roomDeletedAfterMatch: '比赛结束后房间已自动删除',
    timerLabel: '计时器',
    rematchReady: (code) => `🔄 再战房间已就绪 — 房间码: ${code}`,
    authErrors: {
      unauthorizedDomain: (host) => `域名 (${host}) 未获授权。`,
      mobileBridgeUnconfigured: '移动端登录桥接尚未配置。',
      mobileBridgeUnreachable: '无法连接到登录服务器。',
      popupClosed: '登录已取消或超时。',
      popupBlocked: '弹窗被浏览器拦截，请允许弹窗后重试。',
      networkFailed: '登录期间发生网络错误。',
      sessionAlreadyActive: '该账号已在其他设备或标签页中登录。',
    },
  },
  pt: {
    defaultName: 'GrandPlayer',
    notYourTurn: 'Não é a sua vez de jogar agora.',
    illegalMove: 'Lance ilegal para a posição atual do tabuleiro.',
    anonDisabled: 'Ative o login anônimo no Firebase Authentication ou entre com e-mail.',
    guestWord: 'Convidado',
    twoFaTitle: 'Autenticação em Duas Etapas (2FA)',
    unauthorizedDomainHint: (host) => `O domínio atual (${host}) não está autorizado para login:`,
    copyDomain: 'Copiar domínio',
    roomDeletedAfterMatch: 'Sala excluída automaticamente após o término da partida',
    timerLabel: 'Cronômetro',
    rematchReady: (code) => `🔄 Sala de revanche pronta — Código: ${code}`,
    authErrors: {
      unauthorizedDomain: (host) => `O domínio (${host}) não está autorizado.`,
      mobileBridgeUnconfigured: 'A ponte de login móvel não está configurada.',
      mobileBridgeUnreachable: 'Não foi possível conectar ao servidor de login.',
      popupClosed: 'O login foi cancelado ou expirou.',
      popupBlocked: 'O pop-up foi bloqueado pelo navegador.',
      networkFailed: 'Erro de rede durante o login.',
      sessionAlreadyActive: 'Esta conta já está ativa em outro dispositivo ou aba.',
    },
  },
  hi: {
    defaultName: 'GrandPlayer',
    notYourTurn: 'अभी आपकी चाल की बारी नहीं है।',
    illegalMove: 'वर्तमान बिसात स्थिति के लिए अवैध चाल।',
    anonDisabled: 'कृपया Firebase Authentication में Anonymous साइन-इन सक्षम करें या ईमेल से साइन इन करें।',
    guestWord: 'अतिथि',
    twoFaTitle: 'दो-चरणीय प्रमाणीकरण (2FA)',
    unauthorizedDomainHint: (host) => `वर्तमान डोमेन (${host}) साइन-इन के लिए अधिकृत नहीं है:`,
    copyDomain: 'डोमेन कॉपी करें',
    roomDeletedAfterMatch: 'मैच समाप्त होने के बाद रूम स्वतः हटा दिया गया',
    timerLabel: 'टाइमर',
    rematchReady: (code) => `🔄 रीमैच रूम तैयार — कोड: ${code}`,
    authErrors: {
      unauthorizedDomain: (host) => `डोमेन (${host}) साइन-इन के लिए अधिकृत नहीं है।`,
      mobileBridgeUnconfigured: 'मोबाइल साइन-इन ब्रिज कॉन्फ़िगर नहीं है।',
      mobileBridgeUnreachable: 'साइन-इन सर्वर तक नहीं पहुँचा जा सका।',
      popupClosed: 'साइन-इन रद्द कर दिया गया या समय समाप्त हो गया।',
      popupBlocked: 'पॉपअप ब्लॉक हो गया। कृपया पॉपअप की अनुमति दें।',
      networkFailed: 'साइन-इन के दौरान नेटवर्क त्रुटि।',
      sessionAlreadyActive: 'यह खाता पहले से किसी अन्य डिवाइस या टैब में सक्रिय है।',
    },
  },
  id: {
    defaultName: 'GrandPlayer',
    notYourTurn: 'Sekarang bukan giliran Anda.',
    illegalMove: 'Langkah catur tidak sah untuk posisi papan saat ini.',
    anonDisabled: 'Aktifkan login Anonim di pengaturan Firebase Authentication, atau masuk dengan email.',
    guestWord: 'Tamu',
    twoFaTitle: 'Autentikasi Dua Faktor (2FA)',
    unauthorizedDomainHint: (host) => `Domain saat ini (${host}) tidak diizinkan untuk login:`,
    copyDomain: 'Salin domain',
    roomDeletedAfterMatch: 'Ruang otomatis dihapus setelah pertandingan berakhir',
    timerLabel: 'Timer',
    rematchReady: (code) => `🔄 Ruang tanding ulang siap — Kode: ${code}`,
    authErrors: {
      unauthorizedDomain: (host) => `Domain (${host}) tidak diizinkan untuk login.`,
      mobileBridgeUnconfigured: 'Jembatan login seluler belum dikonfigurasi.',
      mobileBridgeUnreachable: 'Tidak dapat menghubungi server login.',
      popupClosed: 'Login dibatalkan atau waktu habis.',
      popupBlocked: 'Pop-up diblokir browser. Izinkan pop-up lalu coba lagi.',
      networkFailed: 'Kesalahan jaringan saat login.',
      sessionAlreadyActive: 'Akun ini sedang aktif di perangkat atau tab lain.',
    },
  },
  es: {
    defaultName: 'GrandPlayer',
    notYourTurn: 'No es tu turno en este momento.',
    illegalMove: 'Movimiento ilegal para la posición actual del tablero.',
    anonDisabled: 'Habilita el acceso anónimo en Firebase Authentication o inicia sesión con tu correo.',
    guestWord: 'Invitado',
    twoFaTitle: 'Autenticación en Dos Pasos (2FA)',
    unauthorizedDomainHint: (host) => `El dominio actual (${host}) no está autorizado para iniciar sesión:`,
    copyDomain: 'Copiar dominio',
    roomDeletedAfterMatch: 'Sala eliminada automáticamente al finalizar la partida',
    timerLabel: 'Temporizador',
    rematchReady: (code) => `🔄 Sala de revancha lista — Código: ${code}`,
    authErrors: {
      unauthorizedDomain: (host) => `El dominio (${host}) no está autorizado.`,
      mobileBridgeUnconfigured: 'El puente de acceso móvil no está configurado.',
      mobileBridgeUnreachable: 'No se pudo conectar al servidor de acceso.',
      popupClosed: 'El inicio de sesión fue cancelado o expiró.',
      popupBlocked: 'El navegador bloqueó la ventana emergente.',
      networkFailed: 'Error de red durante el inicio de sesión.',
      sessionAlreadyActive: 'Esta cuenta ya está activa en otro dispositivo o pestaña.',
    },
  },
  tr: {
    defaultName: 'GrandPlayer',
    notYourTurn: 'Şu anda hamle sırası sizde değil.',
    illegalMove: 'Mevcut tahta konumu için geçersiz satranç hamlesi.',
    anonDisabled: 'Firebase Authentication ayarlarında Anonim girişi etkinleştirin veya e-posta ile giriş yapın.',
    guestWord: 'Misafir',
    twoFaTitle: 'İki Faktörlü Doğrulama (2FA)',
    unauthorizedDomainHint: (host) => `Geçerli alan adı (${host}) giriş için yetkilendirilmemiş:`,
    copyDomain: 'Alan adını kopyala',
    roomDeletedAfterMatch: 'Maç bittikten sonra oda otomatik olarak silindi',
    timerLabel: 'Zamanlayıcı',
    rematchReady: (code) => `🔄 Rövanş odası hazır — Kod: ${code}`,
    authErrors: {
      unauthorizedDomain: (host) => `Alan adı (${host}) yetkilendirilmemiş.`,
      mobileBridgeUnconfigured: 'Mobil giriş köprüsü yapılandırılmamış.',
      mobileBridgeUnreachable: 'Giriş sunucusuna ulaşılamıyor.',
      popupClosed: 'Giriş iptal edildi veya zaman aşımına uğradı.',
      popupBlocked: 'Açılır pencere engellendi. İzin verip tekrar deneyin.',
      networkFailed: 'Giriş sırasında ağ hatası.',
      sessionAlreadyActive: 'Bu hesap şu anda başka bir cihazda veya sekmede etkin.',
    },
  },
  de: {
    defaultName: 'GrandPlayer',
    notYourTurn: 'Du bist momentan nicht am Zug.',
    illegalMove: 'Ungültiger Schachzug für die aktuelle Brettstellung.',
    anonDisabled: 'Bitte anonyme Anmeldung in Firebase Authentication aktivieren oder mit E-Mail anmelden.',
    guestWord: 'Gast',
    twoFaTitle: 'Zwei-Faktor-Authentifizierung (2FA)',
    unauthorizedDomainHint: (host) => `Aktuelle Domain (${host}) ist nicht für die Anmeldung autorisiert:`,
    copyDomain: 'Domain kopieren',
    roomDeletedAfterMatch: 'Raum nach Spielende automatisch gelöscht',
    timerLabel: 'Timer',
    rematchReady: (code) => `🔄 Revanche-Raum bereit — Code: ${code}`,
    authErrors: {
      unauthorizedDomain: (host) => `Domain (${host}) ist nicht autorisiert.`,
      mobileBridgeUnconfigured: 'Mobile Anmeldebrücke nicht konfiguriert.',
      mobileBridgeUnreachable: 'Anmeldeserver nicht erreichbar.',
      popupClosed: 'Anmeldung abgebrochen oder abgelaufen.',
      popupBlocked: 'Popup wurde vom Browser blockiert.',
      networkFailed: 'Netzwerkfehler bei der Anmeldung.',
      sessionAlreadyActive: 'Dieses Konto ist bereits auf einem anderen Gerät oder Tab aktiv.',
    },
  },
  it: {
    defaultName: 'GrandPlayer',
    notYourTurn: 'Non è il tuo turno in questo momento.',
    illegalMove: 'Mossa illegale per la posizione attuale della scacchiera.',
    anonDisabled: 'Abilita l’accesso anonimo in Firebase Authentication o accedi con email.',
    guestWord: 'Ospite',
    twoFaTitle: 'Autenticazione a Due Fattori (2FA)',
    unauthorizedDomainHint: (host) => `Il dominio attuale (${host}) non è autorizzato per l’accesso:`,
    copyDomain: 'Copia dominio',
    roomDeletedAfterMatch: 'Stanza eliminata automaticamente a fine partita',
    timerLabel: 'Timer',
    rematchReady: (code) => `🔄 Stanza rivincita pronta — Codice: ${code}`,
    authErrors: {
      unauthorizedDomain: (host) => `Il dominio (${host}) non è autorizzato.`,
      mobileBridgeUnconfigured: 'Bridge di accesso mobile non configurato.',
      mobileBridgeUnreachable: 'Impossibile raggiungere il server di accesso.',
      popupClosed: 'Accesso annullato o scaduto.',
      popupBlocked: 'Popup bloccato dal browser.',
      networkFailed: 'Errore di rete durante l’accesso.',
      sessionAlreadyActive: 'Questo account è già attivo su un altro dispositivo o scheda.',
    },
  },
  fa: {
    defaultName: 'شطرنج‌باز',
    notYourTurn: 'در حال حاضر نوبت شما نیست — منتظر حرکت حریف بمانید.',
    illegalMove: 'حرکت غیرمجاز در وضعیت فعلی صفحه.',
    anonDisabled: 'لطفاً ورود مهمان (Anonymous) را در تنظیمات Firebase Authentication فعال کنید یا با ایمیل وارد شوید.',
    guestWord: 'مهمان',
    twoFaTitle: 'تنظیمات احراز هویت دو مرحله‌ای (2FA)',
    unauthorizedDomainHint: (host) => `دامنه فعلی (${host}) در فهرست دامنه‌های مجاز برای ورود ثبت نشده است:`,
    copyDomain: 'کپی دامنه',
    roomDeletedAfterMatch: 'اتاق به‌طور خودکار پس از پایان بازی حذف شد',
    timerLabel: 'زمان‌سنج',
    rematchReady: (code) => `🔄 اتاق بازی مجدد آماده است — کد: ${code}`,
    authErrors: {
      unauthorizedDomain: (host) => `دامنه (${host}) برای ورود مجاز نیست.`,
      mobileBridgeUnconfigured: 'ورود موبایل در حال حاضر پیکربندی نشده است.',
      mobileBridgeUnreachable: 'ارتباط با سرور ورود برقرار نشد. اتصال اینترنت را بررسی کنید.',
      popupClosed: 'ورود لغو شد یا زمان نشست به پایان رسید.',
      popupBlocked: 'مرورگر پنجره ورود را مسدود کرد. لطفاً پاپ‌آپ‌ها را مجاز کنید.',
      networkFailed: 'خطای شبکه هنگام ورود.',
      sessionAlreadyActive: 'این حساب هم‌اکنون روی دستگاه یا تب دیگری فعال است. ورود هم‌زمان مجاز نیست.',
    },
  },
};

interface OnlineCopy {
  pageTitle: string;
  pageSubtitle: string;
  backToWorkspace: string;
  tabArena: string;
  tabRankings: string;
  connectedLabel: string;
  connectingLabel: string;
  reconnectingLabel: string;
  autoMatchTitle: string;
  autoMatchSubtitle: string;
  startAutoSearch: string;
  cancelAutoSearch: string;
  searchingStatus: string;
  searchingWidening: string;
  searchingNoHumanHint: string;
  searchTargetPlatform: string;
  searchTargetCountry: string;
  allPlatforms: string;
  allCountries: string;
  activePlatformsNow: string;
  queuedSeekersLabel: string;
  warmupTitle: string;
  warmupSubtitle: string;
  flipBoard: string;
  resetBoard: string;
  yourPlatformLabel: string;
  displayNameLabel: string;
  displayNamePlaceholder: string;
  countryLabel: string;
  saveProfile: string;
  profileSaved: string;
  yourElo: string;
  recordLabel: string;
  streakLabel: string;
  createRoomTitle: string;
  createRoomSubtitle: string;
  roomTitleLabel: string;
  roomTitlePlaceholder: string;
  roomQuickPresets: string[];
  timeControlLabel: string;
  timeCategoryLabels: Record<'blitz' | 'rapid' | 'classical', string>;
  preferredSideLabel: string;
  sideRandom: string;
  sideWhite: string;
  sideBlack: string;
  roomPrivacyLabel: string;
  publicRoomTitle: string;
  publicRoomDesc: string;
  privateRoomTitle: string;
  privateRoomDesc: string;
  privateRoomLabel: string;
  createRoomBtn: string;
  creatingRoomBtn: string;
  copyInviteLink: string;
  inviteLinkCopied: string;
  joinByCodeTitle: string;
  roomCodePlaceholder: string;
  joinBtn: string;
  watchBtn: string;
  openRoomsTitle: string;
  filterCountryAll: string;
  filterTimeAll: string;
  noRoomsYet: string;
  noRoomsHint: string;
  waitingOpponent: string;
  playingNow: string;
  finishedMatch: string;
  spectatorsCount: string;
  roomCodeLabel: string;
  leaveRoom: string;
  waitingBannerTitle: string;
  waitingBannerDesc: string;
  offerDraw: string;
  drawOfferedByYou: string;
  incomingDrawOffer: string;
  acceptDraw: string;
  declineDraw: string;
  resign: string;
  confirmResign: string;
  cancel: string;
  rematch: string;
  rematchVoted: string;
  movesHistory: string;
  roomChat: string;
  chatPlaceholder: string;
  sendChat: string;
  noChatMessages: string;
  rankingsTitle: string;
  rankingsSubtitle: string;
  onlineNowStat: string;
  countriesStat: string;
  gamesStat: string;
  rankCol: string;
  playerCol: string;
  platformCol: string;
  countryCol: string;
  eloCol: string;
  bestEloCol: string;
  wdlCol: string;
  streakCol: string;
  noRankingsYet: string;
  youBadge: string;
  whiteWon: string;
  blackWon: string;
  drawResult: string;
  offlineNotice: string;
  emptySeat: string;
  reconnectBtn: string;
  cloudConnectedLabel: string;
  cloudSignInBtn: string;
  cloudSigningIn: string;
  cloudSignOutBtn: string;
  cloudModeActiveDesc: string;
  cloudModePromptDesc: string;
  cloudQuotaError: string;
  cloudAuthRequiredNotice: string;
  cloudRoomNotFound: string;
  cloudSyncBtn: string;
  cloudSyncedLabel: string;
  multiCloudTitle: string;
  multiCloudProbeBtn: string;
  multiCloudProbing: string;
  multiCloudConfigBtn: string;
  multiCloudRoutingLabel: string;
  multiCloudAuto: string;
  multiCloudPrimary: string;
  multiCloudGcp: string;
  multiCloudSaveNodes: string;
  multiCloudSaved: string;
  multiCloudResetDefault: string;
  multiCloudNotConfigured: string;
  multiCloudOnline: string;
  multiCloudUnreachable: string;
  matchLockBadge: string;
  matchLockTitle: string;
  matchLockDesc: string;
  matchLockSignOutDesc: string;
  matchLockStayBtn: string;
  matchLockForfeitLeaveBtn: string;
  matchLockForfeitSignOutBtn: string;
  matchLockProcessing: string;
  clockFirebaseLabel: string;
  clockSystemLabel: string;
  clockLowTime: string;
  clockTimeOut: string;
  clockStart: string;
  clockPause: string;
  clockReset: string;
  clockSoundOn: string;
  clockSoundOff: string;
  endReasons: Record<OnlineGameEndReason, string>;
}

const COPY_BY_LANG: Record<SupportedLanguage, OnlineCopy> = {
  ar: {
    pageTitle: 'ساحة اللعب العالمية عبر الإنترنت',
    pageSubtitle: 'رقعة تفاعلية مباشرة مع بحث تلقائي عن لاعبين حقيقيين من مختلف المنصات والدول.',
    backToWorkspace: 'العودة للتطبيق الرئيسي',
    tabArena: 'الغرف والمباريات',
    tabRankings: 'تصنيفات أفضل اللاعبين',
    connectedLabel: 'Firebase HTTPS متصل',
    connectingLabel: 'جاري فحص اتصال Firebase...',
    reconnectingLabel: 'إعادة فحص Firebase...',
    autoMatchTitle: 'البحث التلقائي عن لاعبين حقيقيين',
    autoMatchSubtitle: 'مطابقة ومزامنة فورية وحصرية بين لاعبي الويب والأندرويد فقط.',
    startAutoSearch: 'بدء البحث',
    cancelAutoSearch: 'إلغاء البحث',
    searchingStatus: 'جاري البحث التلقائي عن لاعب حقيقي...',
    searchingWidening: 'جاري توسيع نطاق البحث ليشمل الويب والأندرويد وجميع الدول والأزمنة...',
    searchingNoHumanHint: 'لا يوجد لاعب حقيقي متاح في الطابور حالياً. يستمر البحث تلقائياً فور دخول منافس، أو أنشئ غرفة وشارك رمزها.',
    searchTargetPlatform: 'منصة المنافس',
    searchTargetCountry: 'دولة المنافس',
    allPlatforms: 'الويب والأندرويد (الكل)',
    allCountries: 'جميع الدول',
    activePlatformsNow: 'المتصلون الآن حسب المنصة',
    queuedSeekersLabel: 'في طابور البحث',
    warmupTitle: 'رقعة تفاعلية جاهزة للعب',
    warmupSubtitle: 'حرّك القطع بحرية أو اضغط «بدء البحث» للانتقال فوراً لمباراة مع لاعب حقيقي.',
    flipBoard: 'عكس الرقعة',
    resetBoard: 'تصفير الرقعة',
    yourPlatformLabel: 'منصتك',
    displayNameLabel: 'اسم اللاعب',
    displayNamePlaceholder: 'أدخل اسمك...',
    countryLabel: 'الدولة',
    saveProfile: 'حفظ الملف',
    profileSaved: 'تم الحفظ',
    yourElo: 'تصنيفك Elo',
    recordLabel: 'ف / ت / خ',
    streakLabel: 'السلسلة',
    createRoomTitle: 'إنشاء غرفة لعب جديدة',
    createRoomSubtitle: 'اضبط اسم الغرفة وإيقاع الوقت وشارك الرمز أو رابط الدعوة الفوري.',
    roomTitleLabel: 'اسم الغرفة (اختياري)',
    roomTitlePlaceholder: 'مثلاً: تحدي السريع الدولي',
    roomQuickPresets: ['تحدي السريع الدولي', 'بطولة الأصدقاء', 'مباراة ودية'],
    timeControlLabel: 'نظام الوقت',
    timeCategoryLabels: { blitz: 'بليتز', rapid: 'سريع', classical: 'كلاسيكي' },
    preferredSideLabel: 'اللون المفضل',
    sideRandom: 'عشوائي',
    sideWhite: 'الأبيض',
    sideBlack: 'الأسود',
    roomPrivacyLabel: 'خصوصية الغرفة',
    publicRoomTitle: 'غرفة عامة',
    publicRoomDesc: 'تظهر في الساحة العالمية',
    privateRoomTitle: 'غرفة خاصة',
    privateRoomDesc: 'بالرمز أو رابط الدعوة فقط',
    privateRoomLabel: 'غرفة خاصة (بالرمز فقط)',
    createRoomBtn: 'إنشاء الغرفة الآن',
    creatingRoomBtn: 'جاري إنشاء الغرفة...',
    copyInviteLink: 'نسخ رابط الدعوة',
    inviteLinkCopied: 'تم نسخ الرابط',
    joinByCodeTitle: 'الانضمام برمز الغرفة',
    roomCodePlaceholder: 'رمز 6 أحرف',
    joinBtn: 'انضمام للعب',
    watchBtn: 'مشاهدة',
    openRoomsTitle: 'الغرف المفتوحة حول العالم',
    filterCountryAll: 'كل الدول',
    filterTimeAll: 'كل الأزمنة',
    noRoomsYet: 'لا توجد غرف عامة مطابقة حالياً.',
    noRoomsHint: 'استخدم البحث التلقائي أعلاه أو أنشئ غرفة جديدة للعب فوراً مع لاعب من أي منصة.',
    waitingOpponent: 'بانتظار خصم',
    playingNow: 'جارية الآن',
    finishedMatch: 'انتهت',
    spectatorsCount: 'مشاهدين',
    roomCodeLabel: 'رمز الغرفة',
    leaveRoom: 'مغادرة الغرفة',
    waitingBannerTitle: 'الغرفة جاهزة — بانتظار دخول المنافس',
    waitingBannerDesc: 'شارك رمز الغرفة مع أي لاعب أو انتظر انضمام لاعب تلقائياً.',
    offerDraw: 'عرض تعادل',
    drawOfferedByYou: 'تم إرسال عرض التعادل',
    incomingDrawOffer: 'المنافس يعرض التعادل',
    acceptDraw: 'قبول',
    declineDraw: 'رفض',
    resign: 'استسلام',
    confirmResign: 'تأكيد الاستسلام',
    cancel: 'إلغاء',
    rematch: 'مباراة إعادة',
    rematchVoted: 'بانتظار موافقة المنافس على الإعادة...',
    movesHistory: 'سجل النقلات',
    roomChat: 'دردشة الغرفة',
    chatPlaceholder: 'اكتب رسالة قصيرة للغرفة...',
    sendChat: 'إرسال',
    noChatMessages: 'لا توجد رسائل بعد.',
    rankingsTitle: 'لوحة تصنيف أفضل اللاعبين عالمياً',
    rankingsSubtitle: 'التصنيف محدث لحظياً وفق نظام Elo الرسمي (K=32) لكل مباراة مكتملة.',
    onlineNowStat: 'متصلون الآن',
    countriesStat: 'الدول المشاركة',
    gamesStat: 'مباريات مكتملة',
    rankCol: 'الترتيب',
    playerCol: 'اللاعب',
    platformCol: 'المنصة',
    countryCol: 'الدولة',
    eloCol: 'التصنيف Elo',
    bestEloCol: 'أعلى Elo',
    wdlCol: 'ف / ت / خ',
    streakCol: 'سلسلة الفوز',
    noRankingsYet: 'لا توجد مباريات مصنفة مكتملة بعد — كن أول من يتصدر القائمة!',
    youBadge: 'أنت',
    whiteWon: 'فوز الأبيض (1-0)',
    blackWon: 'فوز الأسود (0-1)',
    drawResult: 'تعادل (½-½)',
    offlineNotice: 'تعذر الاتصال بالخادم. تحقق من اتصال الإنترنت وأعد المحاولة.',
    emptySeat: 'بانتظار لاعب...',
    reconnectBtn: 'إعادة الفحص',
    cloudConnectedLabel: 'متصل',
    cloudSignInBtn: 'تسجيل الدخول بالبريد الإلكتروني',
    cloudSigningIn: 'جاري تسجيل الدخول...',
    cloudSignOutBtn: 'تسجيل الخروج',
    cloudModeActiveDesc: '',
    cloudModePromptDesc: '',
    cloudQuotaError: 'تم الوصول للحد اليومي مؤقتاً. يرجى المحاولة لاحقاً.',
    cloudAuthRequiredNotice: 'يرجى تسجيل الدخول بالبريد الإلكتروني لإنشاء غرف المباريات المباشرة أو الانضمام إليها.',
    cloudRoomNotFound: 'لم يتم العثور على الغرفة أو أنها لم تعد متاحة.',
    cloudSyncBtn: 'تحديث',
    cloudSyncedLabel: 'تم التحديث',
    multiCloudTitle: '',
    multiCloudProbeBtn: '',
    multiCloudProbing: '',
    multiCloudConfigBtn: '',
    multiCloudRoutingLabel: '',
    multiCloudAuto: '',
    multiCloudPrimary: '',
    multiCloudGcp: '',
    multiCloudSaveNodes: '',
    multiCloudSaved: '',
    multiCloudResetDefault: '',
    multiCloudNotConfigured: '',
    multiCloudOnline: '',
    multiCloudUnreachable: '',
    matchLockBadge: 'قيد النزاهة مفعّل',
    matchLockTitle: 'لا يمكن مغادرة المباراة الجارية',
    matchLockDesc: 'حفاظاً على نزاهة اللعب، يُمنع التنقل أو الخروج من شاشة اللعب المباشر أثناء استمرار المباراة. لمغادرة الشاشة، يجب إنهاء المباراة (تُحتسب خسارة بالانسحاب) أو تسجيل الخروج بعد إنهائها.',
    matchLockSignOutDesc: 'أنت الآن في مباراة جارية! تسجيل الخروج أو مغادرة الغرفة سيؤدي فوراً إلى إنهاء المباراة واحتسابها خسارة بالانسحاب لحفظ نزاهة التصنيف.',
    matchLockStayBtn: 'العودة وإكمال المباراة',
    matchLockForfeitLeaveBtn: 'إنهاء المباراة والمغادرة (احتساب خسارة)',
    matchLockForfeitSignOutBtn: 'إنهاء المباراة وتسجيل الخروج',
    matchLockProcessing: 'جاري إنهاء المباراة...',
    clockFirebaseLabel: 'توقيت متزامن',
    clockSystemLabel: 'مؤقت الإحماء (توقيت النظام)',
    clockLowTime: 'وقت حرج',
    clockTimeOut: 'انتهى الوقت',
    clockStart: 'تشغيل',
    clockPause: 'إيقاف',
    clockReset: 'تصفير',
    clockSoundOn: 'كتم تنبيهات الوقت',
    clockSoundOff: 'تفعيل تنبيهات الوقت',
    endReasons: {
      checkmate: 'كش مات',
      stalemate: 'طريق مسدود (تعادل)',
      threefold: 'تكرار ثلاثي',
      insufficient: 'مواد غير كافية',
      draw_agreement: 'اتفاق على التعادل',
      fivefold_or_fifty: 'قاعدة الخمسين نقلة',
      resignation: 'بالاستسلام',
      timeout: 'انتهاء الوقت',
      abandoned: 'انقطاع المنافس',
    },
  },
  en: {
    pageTitle: 'Global Online Multiplayer Arena',
    pageSubtitle: 'Large interactive board with automatic matchmaking across real players on Web and Android.',
    backToWorkspace: 'Back to Main Workspace',
    tabArena: 'Rooms & Matches',
    tabRankings: 'Top Players Rankings',
    connectedLabel: 'Firebase HTTPS Ready',
    connectingLabel: 'Checking Firebase HTTPS...',
    reconnectingLabel: 'Retrying Firebase...',
    autoMatchTitle: 'Auto-Search Real Players (Web & Android)',
    autoMatchSubtitle: 'Live matchmaking and board sync exclusively between Web and Android players.',
    startAutoSearch: 'Start Search',
    cancelAutoSearch: 'Cancel Search',
    searchingStatus: 'Searching for real Web or Android opponent...',
    searchingWidening: 'Widening search across Web & Android, countries, and time controls...',
    searchingNoHumanHint: 'No real human opponent is in queue right now. Matching continues automatically when someone joins, or create a room and share its code.',
    searchTargetPlatform: 'Target Platform',
    searchTargetCountry: 'Target Country',
    allPlatforms: 'Web & Android (All)',
    allCountries: 'All Countries',
    activePlatformsNow: 'Connected Now by Platform',
    queuedSeekersLabel: 'In Search Queue',
    warmupTitle: 'Live Interactive Board Ready',
    warmupSubtitle: 'Move pieces freely now or press Auto Search to pair immediately with a real player.',
    flipBoard: 'Flip Board',
    resetBoard: 'Reset Board',
    yourPlatformLabel: 'Your Platform',
    displayNameLabel: 'Display Name',
    displayNamePlaceholder: 'Enter your name...',
    countryLabel: 'Country',
    saveProfile: 'Save Profile',
    profileSaved: 'Saved',
    yourElo: 'Your Elo',
    recordLabel: 'W / D / L',
    streakLabel: 'Streak',
    createRoomTitle: 'Create Match Room',
    createRoomSubtitle: 'Configure tempo, side preference, and share an instant invite code or link.',
    roomTitleLabel: 'Room Title (Optional)',
    roomTitlePlaceholder: 'e.g. International Blitz Duel',
    roomQuickPresets: ['International Blitz', 'Friendly Arena', 'Ranked Clash'],
    timeControlLabel: 'Time Control',
    timeCategoryLabels: { blitz: 'Blitz', rapid: 'Rapid', classical: 'Classical' },
    preferredSideLabel: 'Preferred Side',
    sideRandom: 'Random',
    sideWhite: 'White',
    sideBlack: 'Black',
    roomPrivacyLabel: 'Room Visibility',
    publicRoomTitle: 'Public Lobby',
    publicRoomDesc: 'Visible in open rooms',
    privateRoomTitle: 'Private Room',
    privateRoomDesc: 'Invite code or link only',
    privateRoomLabel: 'Private Room (Code Only)',
    createRoomBtn: 'Create Room',
    creatingRoomBtn: 'Creating Room...',
    copyInviteLink: 'Copy Invite Link',
    inviteLinkCopied: 'Link Copied',
    joinByCodeTitle: 'Join by Room Code',
    roomCodePlaceholder: '6-char code',
    joinBtn: 'Join Match',
    watchBtn: 'Watch',
    openRoomsTitle: 'Live Global Rooms',
    filterCountryAll: 'All Countries',
    filterTimeAll: 'All Time Controls',
    noRoomsYet: 'No matching public rooms right now.',
    noRoomsHint: 'Use Auto Search above or create a room to play with someone worldwide.',
    waitingOpponent: 'Waiting',
    playingNow: 'Playing',
    finishedMatch: 'Finished',
    spectatorsCount: 'Spectators',
    roomCodeLabel: 'Room Code',
    leaveRoom: 'Leave Room',
    waitingBannerTitle: 'Room Ready — Waiting for Challenger',
    waitingBannerDesc: 'Share the room code or wait for a real challenger from the lobby.',
    offerDraw: 'Offer Draw',
    drawOfferedByYou: 'Draw offer sent',
    incomingDrawOffer: 'Opponent offers a draw',
    acceptDraw: 'Accept',
    declineDraw: 'Decline',
    resign: 'Resign',
    confirmResign: 'Confirm Resign',
    cancel: 'Cancel',
    rematch: 'Rematch',
    rematchVoted: 'Waiting for opponent rematch...',
    movesHistory: 'Move List',
    roomChat: 'Room Chat',
    chatPlaceholder: 'Send a quick message...',
    sendChat: 'Send',
    noChatMessages: 'No messages yet.',
    rankingsTitle: 'Global Top Players Leaderboard',
    rankingsSubtitle: 'Official live Elo ratings (K=32) updated after every completed match.',
    onlineNowStat: 'Online Now',
    countriesStat: 'Countries',
    gamesStat: 'Completed Games',
    rankCol: 'Rank',
    playerCol: 'Player',
    platformCol: 'Platform',
    countryCol: 'Country',
    eloCol: 'Elo',
    bestEloCol: 'Peak Elo',
    wdlCol: 'W / D / L',
    streakCol: 'Streak',
    noRankingsYet: 'No ranked games finished yet — be the first to claim #1!',
    youBadge: 'You',
    whiteWon: 'White Wins (1-0)',
    blackWon: 'Black Wins (0-1)',
    drawResult: 'Draw (½-½)',
    offlineNotice: 'Could not reach game servers. Check your internet connection and retry.',
    emptySeat: 'Open seat...',
    reconnectBtn: 'Retry Check',
    cloudConnectedLabel: 'Connected',
    cloudSignInBtn: 'Sign In with Email',
    cloudSigningIn: 'Signing in...',
    cloudSignOutBtn: 'Sign Out',
    cloudModeActiveDesc: '',
    cloudModePromptDesc: '',
    cloudQuotaError: 'Server request limit temporarily exceeded. Please try again later.',
    cloudAuthRequiredNotice: 'Please sign in with Email to create or join live match rooms.',
    cloudRoomNotFound: 'Room not found or no longer available.',
    cloudSyncBtn: 'Refresh',
    cloudSyncedLabel: 'Updated',
    multiCloudTitle: '',
    multiCloudProbeBtn: '',
    multiCloudProbing: '',
    multiCloudConfigBtn: '',
    multiCloudRoutingLabel: '',
    multiCloudAuto: '',
    multiCloudPrimary: '',
    multiCloudGcp: '',
    multiCloudSaveNodes: '',
    multiCloudSaved: '',
    multiCloudResetDefault: '',
    multiCloudNotConfigured: '',
    multiCloudOnline: '',
    multiCloudUnreachable: '',
    matchLockBadge: 'Fair-Play Lock Active',
    matchLockTitle: 'Active Match Navigation Locked',
    matchLockDesc: 'To protect fair play, navigating away from the live arena is restricted during an ongoing match. Leaving now will forfeit and end the match, or require signing out.',
    matchLockSignOutDesc: 'You are currently in an active match! Signing out or leaving now will immediately end the match as a forfeit loss to preserve rating integrity.',
    matchLockStayBtn: 'Return & Continue Match',
    matchLockForfeitLeaveBtn: 'End Match & Leave (Forfeit)',
    matchLockForfeitSignOutBtn: 'End Match & Sign Out',
    matchLockProcessing: 'Ending match...',
    clockFirebaseLabel: 'Synced Clock',
    clockSystemLabel: 'Warmup Clock (System Time)',
    clockLowTime: 'Low Time',
    clockTimeOut: 'Time Out',
    clockStart: 'Start',
    clockPause: 'Pause',
    clockReset: 'Reset',
    clockSoundOn: 'Mute time alerts',
    clockSoundOff: 'Enable time alerts',
    endReasons: {
      checkmate: 'Checkmate',
      stalemate: 'Stalemate',
      threefold: 'Threefold Repetition',
      insufficient: 'Insufficient Material',
      draw_agreement: 'Draw by Agreement',
      fivefold_or_fifty: '50-Move Rule',
      resignation: 'Resignation',
      timeout: 'Time Expired',
      abandoned: 'Opponent Disconnected',
    },
  },
  fr: {
    pageTitle: 'Arène Multijoueur Mondiale en Ligne',
    pageSubtitle: 'Grand échiquier interactif avec recherche automatique de vrais joueurs multiplateformes.',
    backToWorkspace: 'Retour à l’accueil',
    tabArena: 'Salons & Parties',
    tabRankings: 'Classement des Meilleurs Joueurs',
    connectedLabel: 'Firebase HTTPS Prêt',
    connectingLabel: 'Vérification Firebase HTTPS...',
    reconnectingLabel: 'Reconnexion Firebase...',
    autoMatchTitle: 'Recherche Auto de Vrais Joueurs (Web & Android)',
    autoMatchSubtitle: 'Appariement et synchronisation en direct exclusivement entre joueurs Web et Android.',
    startAutoSearch: 'Lancer la recherche',
    cancelAutoSearch: 'Annuler la Recherche',
    searchingStatus: 'Recherche d’un adversaire Web ou Android...',
    searchingWidening: 'Élargissement de la recherche à Web & Android, pays et cadences...',
    searchingNoHumanHint: 'Aucun adversaire réel en file pour le moment. La recherche continue automatiquement ou créez un salon à partager.',
    searchTargetPlatform: 'Plateforme cible',
    searchTargetCountry: 'Pays cible',
    allPlatforms: 'Web & Android (Toutes)',
    allCountries: 'Tous les pays',
    activePlatformsNow: 'Connectés par plateforme',
    queuedSeekersLabel: 'En file d’attente',
    warmupTitle: 'Échiquier Interactif Prêt',
    warmupSubtitle: 'Déplacez les pièces librement ou lancez la recherche auto pour affronter un vrai joueur.',
    flipBoard: 'Inverser',
    resetBoard: 'Réinitialiser',
    yourPlatformLabel: 'Plateforme',
    displayNameLabel: 'Nom du joueur',
    displayNamePlaceholder: 'Votre nom...',
    countryLabel: 'Pays',
    saveProfile: 'Enregistrer',
    profileSaved: 'Enregistré',
    yourElo: 'Votre Elo',
    recordLabel: 'V / N / D',
    streakLabel: 'Série',
    createRoomTitle: 'Créer un Salon',
    createRoomSubtitle: 'Réglez la cadence, la couleur et partagez le code ou le lien d’invitation.',
    roomTitleLabel: 'Nom du salon (Optionnel)',
    roomTitlePlaceholder: 'ex: Duel Blitz International',
    roomQuickPresets: ['Duel Blitz', 'Défi Amical', 'Match Classé'],
    timeControlLabel: 'Cadence',
    timeCategoryLabels: { blitz: 'Blitz', rapid: 'Rapide', classical: 'Classique' },
    preferredSideLabel: 'Couleur',
    sideRandom: 'Aléatoire',
    sideWhite: 'Blancs',
    sideBlack: 'Noirs',
    roomPrivacyLabel: 'Visibilité du salon',
    publicRoomTitle: 'Salon Public',
    publicRoomDesc: 'Visible dans le lobby',
    privateRoomTitle: 'Salon Privé',
    privateRoomDesc: 'Par code ou lien uniquement',
    privateRoomLabel: 'Salon privé (Code uniquement)',
    createRoomBtn: 'Créer le Salon',
    creatingRoomBtn: 'Création...',
    copyInviteLink: 'Copier le lien',
    inviteLinkCopied: 'Lien copié',
    joinByCodeTitle: 'Rejoindre par Code',
    roomCodePlaceholder: 'Code 6 car.',
    joinBtn: 'Jouer',
    watchBtn: 'Observer',
    openRoomsTitle: 'Salons Mondiaux en Direct',
    filterCountryAll: 'Tous les pays',
    filterTimeAll: 'Toutes cadences',
    noRoomsYet: 'Aucun salon public correspondant.',
    noRoomsHint: 'Utilisez la recherche auto ou créez un salon.',
    waitingOpponent: 'En attente',
    playingNow: 'En cours',
    finishedMatch: 'Terminée',
    spectatorsCount: 'Spectateurs',
    roomCodeLabel: 'Code du Salon',
    leaveRoom: 'Quitter le Salon',
    waitingBannerTitle: 'Salon prêt — En attente d’un adversaire',
    waitingBannerDesc: 'Partagez le code du salon ou attendez un joueur depuis le lobby.',
    offerDraw: 'Proposer Nulle',
    drawOfferedByYou: 'Offre de nulle envoyée',
    incomingDrawOffer: 'L’adversaire propose la nulle',
    acceptDraw: 'Accepter',
    declineDraw: 'Refuser',
    resign: 'Abandonner',
    confirmResign: 'Confirmer l’abandon',
    cancel: 'Annuler',
    rematch: 'Revanche',
    rematchVoted: 'En attente de l’adversaire...',
    movesHistory: 'Coups joués',
    roomChat: 'Chat du Salon',
    chatPlaceholder: 'Écrire un message...',
    sendChat: 'Envoyer',
    noChatMessages: 'Aucun message.',
    rankingsTitle: 'Classement Mondial des Meilleurs Joueurs',
    rankingsSubtitle: 'Classement Elo officiel (K=32) mis à jour après chaque partie.',
    onlineNowStat: 'En ligne',
    countriesStat: 'Pays',
    gamesStat: 'Parties jouées',
    rankCol: 'Rang',
    playerCol: 'Joueur',
    platformCol: 'Plateforme',
    countryCol: 'Pays',
    eloCol: 'Elo',
    bestEloCol: 'Record Elo',
    wdlCol: 'V / N / D',
    streakCol: 'Série',
    noRankingsYet: 'Aucune partie classée terminée pour le moment.',
    youBadge: 'Vous',
    whiteWon: 'Victoire Blancs (1-0)',
    blackWon: 'Victoire Noirs (0-1)',
    drawResult: 'Nulle (½-½)',
    offlineNotice: 'Impossible de joindre le serveur. Vérifiez votre connexion Internet.',
    emptySeat: 'Place libre...',
    reconnectBtn: 'Revérifier',
    cloudConnectedLabel: 'Connecté',
    cloudSignInBtn: 'Connexion par E-mail',
    cloudSigningIn: 'Connexion...',
    cloudSignOutBtn: 'Déconnexion',
    cloudModeActiveDesc: '',
    cloudModePromptDesc: '',
    cloudQuotaError: 'Quota temporairement dépassé. Réessayez plus tard.',
    cloudAuthRequiredNotice: 'Veuillez vous connecter par E-mail pour créer ou rejoindre des salons en direct.',
    cloudRoomNotFound: 'Salon introuvable ou indisponible.',
    cloudSyncBtn: 'Actualiser',
    cloudSyncedLabel: 'Actualisé',
    multiCloudTitle: '',
    multiCloudProbeBtn: '',
    multiCloudProbing: '',
    multiCloudConfigBtn: '',
    multiCloudRoutingLabel: '',
    multiCloudAuto: '',
    multiCloudPrimary: '',
    multiCloudGcp: '',
    multiCloudSaveNodes: '',
    multiCloudSaved: '',
    multiCloudResetDefault: '',
    multiCloudNotConfigured: '',
    multiCloudOnline: '',
    multiCloudUnreachable: '',
    matchLockBadge: 'Verrou d’intégrité actif',
    matchLockTitle: 'Navigation bloquée pendant la partie',
    matchLockDesc: 'Par souci d’équité, il est interdit de quitter l’écran de jeu en direct pendant une partie en cours. Quitter entraînera l’abandon de la partie ou exigera une déconnexion.',
    matchLockSignOutDesc: 'Vous êtes en pleine partie ! Vous déconnecter ou quitter maintenant mettra immédiatement fin à la partie par abandon.',
    matchLockStayBtn: 'Revenir à la partie',
    matchLockForfeitLeaveBtn: 'Terminer la partie et quitter (Abandon)',
    matchLockForfeitSignOutBtn: 'Terminer la partie et se déconnecter',
    matchLockProcessing: 'Clôture de la partie...',
    clockFirebaseLabel: 'Pendule synchronisée',
    clockSystemLabel: 'Pendule d’échauffement (Système)',
    clockLowTime: 'Temps critique',
    clockTimeOut: 'Temps écoulé',
    clockStart: 'Démarrer',
    clockPause: 'Pause',
    clockReset: 'Réinit.',
    clockSoundOn: 'Couper alertes de temps',
    clockSoundOff: 'Activer alertes de temps',
    endReasons: {
      checkmate: 'Échec et mat',
      stalemate: 'Pat',
      threefold: 'Triple répétition',
      insufficient: 'Matériel insuffisant',
      draw_agreement: 'Nulle par accord',
      fivefold_or_fifty: 'Règle des 50 coups',
      resignation: 'Abandon',
      timeout: 'Temps écoulé',
      abandoned: 'Déconnexion adverse',
    },
  },
  ru: {
    pageTitle: 'Мировая Онлайн-Арена Шахмат',
    pageSubtitle: 'Большая интерактивная доска с автопоиском реальных игроков с разных платформ.',
    backToWorkspace: 'Вернуться в главное окно',
    tabArena: 'Комнаты и Матчи',
    tabRankings: 'Рейтинг Лучших Игроков',
    connectedLabel: 'Firebase HTTPS Подключён',
    connectingLabel: 'Проверка Firebase HTTPS...',
    reconnectingLabel: 'Перепроверка Firebase...',
    autoMatchTitle: 'Автопоиск Реальных Игроков (Web и Android)',
    autoMatchSubtitle: 'Мгновенный подбор и синхронизация доски исключительно между игроками Web и Android.',
    startAutoSearch: 'Начать поиск',
    cancelAutoSearch: 'Отменить Поиск',
    searchingStatus: 'Поиск реального соперника на Web и Android...',
    searchingWidening: 'Расширение поиска на Web и Android, страны и контроли времени...',
    searchingNoHumanHint: 'Сейчас в очереди нет реальных соперников. Поиск продолжится автоматически или создайте комнату с кодом.',
    searchTargetPlatform: 'Платформа соперника',
    searchTargetCountry: 'Страна соперника',
    allPlatforms: 'Web и Android (Все)',
    allCountries: 'Все страны',
    activePlatformsNow: 'Онлайн по платформам',
    queuedSeekersLabel: 'В очереди поиска',
    warmupTitle: 'Интерактивная доска готова',
    warmupSubtitle: 'Делайте ходы свободно или нажмите «Начать автопоиск» для игры с реальным соперником.',
    flipBoard: 'Перевернуть',
    resetBoard: 'Сбросить доску',
    yourPlatformLabel: 'Платформа',
    displayNameLabel: 'Имя игрока',
    displayNamePlaceholder: 'Введите имя...',
    countryLabel: 'Страна',
    saveProfile: 'Сохранить',
    profileSaved: 'Сохранено',
    yourElo: 'Ваш Эло',
    recordLabel: 'В / Н / П',
    streakLabel: 'Серия',
    createRoomTitle: 'Создать Комнату',
    createRoomSubtitle: 'Настройте контроль времени, цвет фигур и поделитесь ссылкой-приглашением.',
    roomTitleLabel: 'Название (необяз.)',
    roomTitlePlaceholder: 'Например: Международный блиц',
    roomQuickPresets: ['Международный блиц', 'Дружеский матч', 'Рейтинговая игра'],
    timeControlLabel: 'Контроль времени',
    timeCategoryLabels: { blitz: 'Блиц', rapid: 'Рапид', classical: 'Классика' },
    preferredSideLabel: 'Цвет фигур',
    sideRandom: 'Случайно',
    sideWhite: 'Белые',
    sideBlack: 'Чёрные',
    roomPrivacyLabel: 'Доступ к комнате',
    publicRoomTitle: 'Открытая',
    publicRoomDesc: 'Видна в общем списке',
    privateRoomTitle: 'Приватная',
    privateRoomDesc: 'Только по коду / ссылке',
    privateRoomLabel: 'Приватная комната (по коду)',
    createRoomBtn: 'Создать Комнату',
    creatingRoomBtn: 'Создание...',
    copyInviteLink: 'Скопировать ссылку',
    inviteLinkCopied: 'Ссылка скопирована',
    joinByCodeTitle: 'Войти по Коду',
    roomCodePlaceholder: 'Код из 6 симв.',
    joinBtn: 'Играть',
    watchBtn: 'Смотреть',
    openRoomsTitle: 'Открытые Комнаты Мира',
    filterCountryAll: 'Все страны',
    filterTimeAll: 'Любой контроль',
    noRoomsYet: 'Нет подходящих открытых комнат.',
    noRoomsHint: 'Используйте автопоиск выше или создайте новую комнату.',
    waitingOpponent: 'Ожидание',
    playingNow: 'Идёт игра',
    finishedMatch: 'Завершена',
    spectatorsCount: 'Зрители',
    roomCodeLabel: 'Код комнаты',
    leaveRoom: 'Покинуть комнату',
    waitingBannerTitle: 'Комната готова — ожидание соперника',
    waitingBannerDesc: 'Поделитесь кодом или дождитесь игрока из общего списка.',
    offerDraw: 'Ничья',
    drawOfferedByYou: 'Предложена ничья',
    incomingDrawOffer: 'Соперник предлагает ничью',
    acceptDraw: 'Принять',
    declineDraw: 'Отклонить',
    resign: 'Сдаться',
    confirmResign: 'Подтвердить сдачу',
    cancel: 'Отмена',
    rematch: 'Реванш',
    rematchVoted: 'Ожидание ответа соперника...',
    movesHistory: 'История ходов',
    roomChat: 'Чат комнаты',
    chatPlaceholder: 'Напишите сообщение...',
    sendChat: 'Отправить',
    noChatMessages: 'Сообщений пока нет.',
    rankingsTitle: 'Мировой Рейтинг Игроков',
    rankingsSubtitle: 'Официальный рейтинг Эло (K=32), обновляется после каждой партии.',
    onlineNowStat: 'Онлайн',
    countriesStat: 'Страны',
    gamesStat: 'Сыграно партий',
    rankCol: 'Место',
    playerCol: 'Игрок',
    platformCol: 'Платформа',
    countryCol: 'Страна',
    eloCol: 'Эло',
    bestEloCol: 'Макс. Эло',
    wdlCol: 'В / Н / П',
    streakCol: 'Серия',
    noRankingsYet: 'Пока нет завершённых рейтинговых партий.',
    youBadge: 'Вы',
    whiteWon: 'Победа белых (1-0)',
    blackWon: 'Победа чёрных (0-1)',
    drawResult: 'Ничья (½-½)',
    offlineNotice: 'Не удалось подключиться к серверу. Проверьте интернет и повторите попытку.',
    emptySeat: 'Свободное место...',
    reconnectBtn: 'Перепроверить',
    cloudConnectedLabel: 'Подключено',
    cloudSignInBtn: 'Войти по Email',
    cloudSigningIn: 'Вход...',
    cloudSignOutBtn: 'Выйти',
    cloudModeActiveDesc: '',
    cloudModePromptDesc: '',
    cloudQuotaError: 'Временно превышен лимит запросов.',
    cloudAuthRequiredNotice: 'Войдите по Email, чтобы создавать живые комнаты или присоединяться к ним.',
    cloudRoomNotFound: 'Комната не найдена.',
    cloudSyncBtn: 'Обновить',
    cloudSyncedLabel: 'Обновлено',
    multiCloudTitle: '',
    multiCloudProbeBtn: '',
    multiCloudProbing: '',
    multiCloudConfigBtn: '',
    multiCloudRoutingLabel: '',
    multiCloudAuto: '',
    multiCloudPrimary: '',
    multiCloudGcp: '',
    multiCloudSaveNodes: '',
    multiCloudSaved: '',
    multiCloudResetDefault: '',
    multiCloudNotConfigured: '',
    multiCloudOnline: '',
    multiCloudUnreachable: '',
    matchLockBadge: 'Защита честной игры',
    matchLockTitle: 'Выход из активной партии заблокирован',
    matchLockDesc: 'Для обеспечения честной игры навигация за пределы арены во время партии ограничена. Покидание экрана завершит партию поражением (сдачей) или потребует выхода из аккаунта.',
    matchLockSignOutDesc: 'Идёт рейтинговая партия! Выход из аккаунта или комнаты немедленно завершит партию поражением.',
    matchLockStayBtn: 'Вернуться в партию',
    matchLockForfeitLeaveBtn: 'Завершить партию и выйти (Сдача)',
    matchLockForfeitSignOutBtn: 'Завершить партию и выйти из аккаунта',
    matchLockProcessing: 'Завершение партии...',
    clockFirebaseLabel: 'Синхронные часы',
    clockSystemLabel: 'Часы разминки (Системное время)',
    clockLowTime: 'Цейтнот',
    clockTimeOut: 'Время вышло',
    clockStart: 'Старт',
    clockPause: 'Пауза',
    clockReset: 'Сброс',
    clockSoundOn: 'Выкл. звуковые оповещения',
    clockSoundOff: 'Вкл. звуковые оповещения',
    endReasons: {
      checkmate: 'Мат',
      stalemate: 'Пат',
      threefold: 'Троекратное повторение',
      insufficient: 'Недостаточно материала',
      draw_agreement: 'Согласие на ничью',
      fivefold_or_fifty: 'Правило 50 ходов',
      resignation: 'Сдача партии',
      timeout: 'Время вышло',
      abandoned: 'Соперник отключился',
    },
  },
  zh: {
    pageTitle: '全球在线国际象棋对战大厅',
    pageSubtitle: '大尺寸互动棋盘，支持自动匹配来自不同平台与国家的真实棋手。',
    backToWorkspace: '返回主界面',
    tabArena: '对战房间',
    tabRankings: '顶尖棋手排行榜',
    connectedLabel: 'Firebase HTTPS 已连接',
    connectingLabel: '正在检测 Firebase HTTPS...',
    reconnectingLabel: '正在重试 Firebase...',
    autoMatchTitle: '真实玩家自动匹配（网页端与 Android）',
    autoMatchSubtitle: '仅限网页端与 Android 玩家之间的实时自动匹配与棋盘同步。',
    startAutoSearch: '开始搜索',
    cancelAutoSearch: '取消搜索',
    searchingStatus: '正在搜索网页端或 Android 真实对手...',
    searchingWidening: '正在扩大匹配范围至网页端与 Android、所有国家和用时规则...',
    searchingNoHumanHint: '当前队列中暂无真实对手。新玩家加入后将自动匹配，您也可以创建房间并分享房间码。',
    searchTargetPlatform: '目标平台',
    searchTargetCountry: '目标国家',
    allPlatforms: '网页端与 Android（全部）',
    allCountries: '所有国家',
    activePlatformsNow: '各平台当前在线人数',
    queuedSeekersLabel: '正在队列中',
    warmupTitle: '互动棋盘已就绪',
    warmupSubtitle: '可立即自由走棋，或点击“开始自动搜索”与真实棋手对局。',
    flipBoard: '翻转棋盘',
    resetBoard: '重置棋盘',
    yourPlatformLabel: '当前平台',
    displayNameLabel: '棋手昵称',
    displayNamePlaceholder: '输入昵称...',
    countryLabel: '国家/地区',
    saveProfile: '保存资料',
    profileSaved: '已保存',
    yourElo: '当前等级分',
    recordLabel: '胜 / 和 / 负',
    streakLabel: '连胜',
    createRoomTitle: '创建对局房间',
    createRoomSubtitle: '配置用时、执子颜色并一键生成可分享的邀请链接。',
    roomTitleLabel: '房间名称（可选）',
    roomTitlePlaceholder: '例如：国际快棋挑战',
    roomQuickPresets: ['国际快棋挑战', '好友切磋房', '排位竞技赛'],
    timeControlLabel: '用时规则',
    timeCategoryLabels: { blitz: '超快棋', rapid: '快棋', classical: '慢棋' },
    preferredSideLabel: '执子偏好',
    sideRandom: '随机',
    sideWhite: '白方',
    sideBlack: '黑方',
    roomPrivacyLabel: '房间可见性',
    publicRoomTitle: '公开房间',
    publicRoomDesc: '展示在全球大厅',
    privateRoomTitle: '私密房间',
    privateRoomDesc: '仅凭房间码或链接加入',
    privateRoomLabel: '私密房间（仅凭房间码加入）',
    createRoomBtn: '创建房间',
    creatingRoomBtn: '正在创建...',
    copyInviteLink: '复制邀请链接',
    inviteLinkCopied: '链接已复制',
    joinByCodeTitle: '通过房间码加入',
    roomCodePlaceholder: '6位房间码',
    joinBtn: '加入对局',
    watchBtn: '观战',
    openRoomsTitle: '全球在线房间',
    filterCountryAll: '所有国家',
    filterTimeAll: '所有赛制',
    noRoomsYet: '暂无符合条件的公开房间。',
    noRoomsHint: '使用上方自动搜索或创建房间，与全球棋手立即对弈。',
    waitingOpponent: '等待对手',
    playingNow: '对弈中',
    finishedMatch: '已结束',
    spectatorsCount: '观战',
    roomCodeLabel: '房间码',
    leaveRoom: '离开房间',
    waitingBannerTitle: '房间已就绪 — 等待对手加入',
    waitingBannerDesc: '分享房间码或等待其他真实玩家自动匹配加入。',
    offerDraw: '提和',
    drawOfferedByYou: '已发送提和请求',
    incomingDrawOffer: '对手提出和棋',
    acceptDraw: '同意',
    declineDraw: '拒绝',
    resign: '认输',
    confirmResign: '确认认输',
    cancel: '取消',
    rematch: '再来一局',
    rematchVoted: '等待对手确认重赛...',
    movesHistory: '招法记录',
    roomChat: '房间聊天',
    chatPlaceholder: '输入简短消息...',
    sendChat: '发送',
    noChatMessages: '暂无消息。',
    rankingsTitle: '全球顶尖棋手排行榜',
    rankingsSubtitle: '每场对局结束后自动按官方 Elo 算法 (K=32) 更新。',
    onlineNowStat: '当前在线',
    countriesStat: '参与国家',
    gamesStat: '已完成对局',
    rankCol: '排名',
    playerCol: '棋手',
    platformCol: '平台',
    countryCol: '国家',
    eloCol: 'Elo 等级分',
    bestEloCol: '最高 Elo',
    wdlCol: '胜 / 和 / 负',
    streakCol: '连胜',
    noRankingsYet: '暂无已完成的排位对局，快去赢下第一局！',
    youBadge: '我',
    whiteWon: '白方胜 (1-0)',
    blackWon: '黑方胜 (0-1)',
    drawResult: '和棋 (½-½)',
    offlineNotice: '无法连接服务器。请检查网络连接后重试。',
    emptySeat: '等待加入...',
    reconnectBtn: '重新检测',
    cloudConnectedLabel: '已连接',
    cloudSignInBtn: '邮箱登录',
    cloudSigningIn: '正在登录...',
    cloudSignOutBtn: '退出登录',
    cloudModeActiveDesc: '',
    cloudModePromptDesc: '',
    cloudQuotaError: '服务器配额暂时超出，请稍后再试。',
    cloudAuthRequiredNotice: '请先使用邮箱登录以创建或加入实时对局房间。',
    cloudRoomNotFound: '未找到该房间或已关闭。',
    cloudSyncBtn: '刷新',
    cloudSyncedLabel: '已更新',
    multiCloudTitle: '',
    multiCloudProbeBtn: '',
    multiCloudProbing: '',
    multiCloudConfigBtn: '',
    multiCloudRoutingLabel: '',
    multiCloudAuto: '',
    multiCloudPrimary: '',
    multiCloudGcp: '',
    multiCloudSaveNodes: '',
    multiCloudSaved: '',
    multiCloudResetDefault: '',
    multiCloudNotConfigured: '',
    multiCloudOnline: '',
    multiCloudUnreachable: '',
    matchLockBadge: '公平竞技锁定中',
    matchLockTitle: '对局进行中，禁止离开',
    matchLockDesc: '为保证比赛公平性，对局进行期间禁止切换或离开实时对战页面。强行离开将直接判负结束本局，或需在结束对局后退出登录。',
    matchLockSignOutDesc: '您正在进行实时对局！立即退出登录或离开房间将直接判负并结束本局比赛。',
    matchLockStayBtn: '返回继续对局',
    matchLockForfeitLeaveBtn: '结束对局并离开（认输）',
    matchLockForfeitSignOutBtn: '结束对局并退出登录',
    matchLockProcessing: '正在结束对局...',
    clockFirebaseLabel: '同步棋钟',
    clockSystemLabel: '热身棋钟（系统时间）',
    clockLowTime: '时间紧迫',
    clockTimeOut: '超时',
    clockStart: '开始',
    clockPause: '暂停',
    clockReset: '重置',
    clockSoundOn: '静音时间提醒',
    clockSoundOff: '开启时间提醒',
    endReasons: {
      checkmate: '将杀',
      stalemate: '逼和',
      threefold: '三次重复',
      insufficient: '子力不足',
      draw_agreement: '协议和棋',
      fivefold_or_fifty: '50回合规则',
      resignation: '认输',
      timeout: '超时判负',
      abandoned: '对手断线',
    },
  },
  pt: {
    pageTitle: 'Arena Mundial de Xadrez Online',
    pageSubtitle: 'Tabuleiro interativo amplo com pareamento automático contra jogadores reais de qualquer plataforma ou país.',
    backToWorkspace: 'Voltar ao Aplicativo',
    tabArena: 'Arena Ao Vivo',
    tabRankings: 'Ranking Global',
    connectedLabel: 'Firebase HTTPS Conectado',
    connectingLabel: 'Conectando ao Firebase HTTPS...',
    reconnectingLabel: 'Reconectando ao Firebase...',
    autoMatchTitle: 'Busca Automática de Jogadores Reais (Web & Android)',
    autoMatchSubtitle: 'Pareamento e sincronização em tempo real exclusivamente entre jogadores Web e Android.',
    startAutoSearch: 'Iniciar Busca Auto',
    cancelAutoSearch: 'Cancelar Busca',
    searchingStatus: 'Procurando um oponente humano na Web ou Android...',
    searchingWidening: 'Ampliando a busca para todos os países, plataformas Web/Android e controles de tempo...',
    searchingNoHumanHint: 'Nenhum jogador na fila no momento. A busca continua ativa ou crie uma sala e compartilhe o código.',
    searchTargetPlatform: 'Plataforma Alvo',
    searchTargetCountry: 'País Alvo',
    allPlatforms: 'Web & Android (Todas)',
    allCountries: 'Todos os Países',
    activePlatformsNow: 'Ativos por plataforma agora',
    queuedSeekersLabel: 'Na fila',
    warmupTitle: 'Tabuleiro Interativo Pronto',
    warmupSubtitle: 'Mova as peças livremente ou clique em “Iniciar Busca Auto” para enfrentar um jogador real.',
    flipBoard: 'Girar Tabuleiro',
    resetBoard: 'Reiniciar Tabuleiro',
    yourPlatformLabel: 'Sua Plataforma',
    displayNameLabel: 'Nome do Jogador',
    displayNamePlaceholder: 'Seu nome...',
    countryLabel: 'País',
    saveProfile: 'Salvar Perfil',
    profileSaved: 'Salvo',
    yourElo: 'Seu Rating Elo',
    recordLabel: 'V / E / D',
    streakLabel: 'Sequência',
    createRoomTitle: 'Criar Sala de Jogo',
    createRoomSubtitle: 'Configure ritmo, cor preferida e compartilhe o código ou link instantâneo.',
    roomTitleLabel: 'Título da Sala (Opcional)',
    roomTitlePlaceholder: 'ex.: Desafio Rápido Internacional',
    roomQuickPresets: ['Desafio Rápido Internacional', 'Amistoso entre Amigos', 'Partida Ranqueada'],
    timeControlLabel: 'Controle de Tempo',
    timeCategoryLabels: { blitz: 'Blitz', rapid: 'Rápido', classical: 'Clássico' },
    preferredSideLabel: 'Cor Preferida',
    sideRandom: 'Aleatório',
    sideWhite: 'Brancas',
    sideBlack: 'Pretas',
    roomPrivacyLabel: 'Visibilidade da Sala',
    publicRoomTitle: 'Sala Pública',
    publicRoomDesc: 'Listada na arena mundial',
    privateRoomTitle: 'Sala Privada',
    privateRoomDesc: 'Somente com código ou link',
    privateRoomLabel: 'Sala privada (somente com código)',
    createRoomBtn: 'Criar Sala',
    creatingRoomBtn: 'Criando...',
    copyInviteLink: 'Copiar Link',
    inviteLinkCopied: 'Link Copiado',
    joinByCodeTitle: 'Entrar por Código',
    roomCodePlaceholder: 'Código de 6 dígitos',
    joinBtn: 'Entrar na Partida',
    watchBtn: 'Assistir',
    openRoomsTitle: 'Salas Abertas no Mundo',
    filterCountryAll: 'Todos os Países',
    filterTimeAll: 'Todos os Ritmos',
    noRoomsYet: 'Nenhuma sala pública corresponde aos filtros.',
    noRoomsHint: 'Use a busca automática acima ou crie uma sala para jogar agora.',
    waitingOpponent: 'Aguardando oponente',
    playingNow: 'Ao vivo',
    finishedMatch: 'Finalizada',
    spectatorsCount: 'espectadores',
    roomCodeLabel: 'Código',
    leaveRoom: 'Sair da Sala',
    waitingBannerTitle: 'Sala pronta — aguardando oponente entrar',
    waitingBannerDesc: 'Compartilhe o código da sala ou aguarde um pareamento automático.',
    offerDraw: 'Oferecer Empate',
    drawOfferedByYou: 'Empate oferecido',
    incomingDrawOffer: 'Oponente ofereceu empate',
    acceptDraw: 'Aceitar',
    declineDraw: 'Recusar',
    resign: 'Abandonar',
    confirmResign: 'Confirmar',
    cancel: 'Cancelar',
    rematch: 'Revanche',
    rematchVoted: 'Aguardando revanche do oponente...',
    movesHistory: 'Lances',
    roomChat: 'Chat da Sala',
    chatPlaceholder: 'Enviar mensagem curta...',
    sendChat: 'Enviar',
    noChatMessages: 'Nenhuma mensagem ainda.',
    rankingsTitle: 'Ranking Mundial de Jogadores',
    rankingsSubtitle: 'Atualizado ao vivo com rating Elo oficial (K=32) após cada partida concluída.',
    onlineNowStat: 'Online Agora',
    countriesStat: 'Países Ativos',
    gamesStat: 'Partidas Concluídas',
    rankCol: '#',
    playerCol: 'Jogador',
    platformCol: 'Plataforma',
    countryCol: 'País',
    eloCol: 'Elo',
    bestEloCol: 'Melhor Elo',
    wdlCol: 'V / E / D',
    streakCol: 'Sequência',
    noRankingsYet: 'Nenhuma partida ranqueada concluída ainda — conquiste o 1º lugar!',
    youBadge: 'Você',
    whiteWon: 'Brancas Venceram (1-0)',
    blackWon: 'Pretas Venceram (0-1)',
    drawResult: 'Empate (½-½)',
    offlineNotice: 'Servidor indisponível. Verifique sua conexão e tente novamente.',
    emptySeat: 'Aguardando jogador...',
    reconnectBtn: 'Verificar Conexão',
    cloudConnectedLabel: 'Conectado',
    cloudSignInBtn: 'Entrar com E-mail',
    cloudSigningIn: 'Entrando...',
    cloudSignOutBtn: 'Sair',
    cloudModeActiveDesc: '',
    cloudModePromptDesc: '',
    cloudQuotaError: 'Limite de cota do servidor atingido temporariamente. Tente mais tarde.',
    cloudAuthRequiredNotice: 'Entre com seu e-mail para criar ou participar de salas ao vivo.',
    cloudRoomNotFound: 'Sala não encontrada ou já encerrada.',
    cloudSyncBtn: 'Atualizar',
    cloudSyncedLabel: 'Sincronizado',
    multiCloudTitle: '',
    multiCloudProbeBtn: '',
    multiCloudProbing: '',
    multiCloudConfigBtn: '',
    multiCloudRoutingLabel: '',
    multiCloudAuto: '',
    multiCloudPrimary: '',
    multiCloudGcp: '',
    multiCloudSaveNodes: '',
    multiCloudSaved: '',
    multiCloudResetDefault: '',
    multiCloudNotConfigured: '',
    multiCloudOnline: '',
    multiCloudUnreachable: '',
    matchLockBadge: 'Trava Fair-Play',
    matchLockTitle: 'Não é possível sair durante a partida',
    matchLockDesc: 'Por fair-play, não é permitido sair da tela durante uma partida ao vivo. Sair encerrará o jogo por abandono.',
    matchLockSignOutDesc: 'Você está no meio de uma partida! Sair agora contará como derrota por abandono.',
    matchLockStayBtn: 'Ficar e Terminar Partida',
    matchLockForfeitLeaveBtn: 'Abandonar e Sair',
    matchLockForfeitSignOutBtn: 'Abandonar e Encerrar Sessão',
    matchLockProcessing: 'Finalizando partida...',
    clockFirebaseLabel: 'Relógio Sincronizado',
    clockSystemLabel: 'Relógio de Aquecimento (Sistema)',
    clockLowTime: 'Pouco Tempo',
    clockTimeOut: 'Tempo Esgotado',
    clockStart: 'Iniciar',
    clockPause: 'Pausar',
    clockReset: 'Reiniciar',
    clockSoundOn: 'Silenciar alertas de tempo',
    clockSoundOff: 'Ativar alertas de tempo',
    endReasons: {
      checkmate: 'Xeque-mate',
      stalemate: 'Afogamento',
      threefold: 'Repetição tripla',
      insufficient: 'Material insuficiente',
      draw_agreement: 'Empate por acordo',
      fivefold_or_fifty: 'Regra dos 50 lances',
      resignation: 'Abandono',
      timeout: 'Tempo esgotado',
      abandoned: 'Oponente desconectou',
    },
  },
  hi: {
    pageTitle: 'वैश्विक ऑनलाइन शतरंज अरीना',
    pageSubtitle: 'किसी भी प्लेटफ़ॉर्म और देश के वास्तविक खिलाड़ियों के साथ स्वचालित मिलान और बड़ा इंटरैक्टिव बोर्ड।',
    backToWorkspace: 'ऐप पर लौटें',
    tabArena: 'लाइव रूम',
    tabRankings: 'शीर्ष खिलाड़ी रैंकिंग',
    connectedLabel: 'Firebase HTTPS कनेक्टेड',
    connectingLabel: 'Firebase HTTPS से जुड़ रहा है...',
    reconnectingLabel: 'Firebase से पुनः जुड़ रहा है...',
    autoMatchTitle: 'वास्तविक खिलाड़ी ऑटो-मैच (वेब व Android)',
    autoMatchSubtitle: 'केवल वेब और Android खिलाड़ियों के बीच रीयल-टाइम मिलान और सिंक।',
    startAutoSearch: 'ऑटो-खोज शुरू करें',
    cancelAutoSearch: 'खोज रद्द करें',
    searchingStatus: 'वेब या Android पर वास्तविक प्रतिद्वंद्वी खोजा जा रहा है...',
    searchingWidening: 'सभी देशों, वेब/Android और समय नियंत्रणों तक खोज बढ़ाई जा रही है...',
    searchingNoHumanHint: 'फिलहाल कतार में कोई खिलाड़ी नहीं है। नए खिलाड़ी के आते ही मैच अपने आप शुरू होगा, या रूम बनाएँ।',
    searchTargetPlatform: 'लक्षित प्लेटफ़ॉर्म',
    searchTargetCountry: 'लक्षित देश',
    allPlatforms: 'वेब व Android (सभी)',
    allCountries: 'सभी देश',
    activePlatformsNow: 'अभी प्लेटफ़ॉर्म अनुसार सक्रिय',
    queuedSeekersLabel: 'कतार में',
    warmupTitle: 'इंटरैक्टिव बोर्ड तैयार है',
    warmupSubtitle: 'मोहरों को स्वतंत्र रूप से चलाएँ या वास्तविक प्रतिद्वंद्वी के लिए “ऑटो-खोज शुरू करें” दबाएँ।',
    flipBoard: 'बिसात पलटें',
    resetBoard: 'बिसात रीसेट करें',
    yourPlatformLabel: 'आपका प्लेटफ़ॉर्म',
    displayNameLabel: 'खिलाड़ी का नाम',
    displayNamePlaceholder: 'अपना नाम...',
    countryLabel: 'देश',
    saveProfile: 'प्रोफ़ाइल सहेजें',
    profileSaved: 'सहेजा गया',
    yourElo: 'आपकी Elo रेटिंग',
    recordLabel: 'जीत / ड्रॉ / हार',
    streakLabel: 'लगातार जीत',
    createRoomTitle: 'गेम रूम बनाएँ',
    createRoomSubtitle: 'समय नियंत्रण और मोहरों का रंग चुनें और तुरंत कोड या लिंक साझा करें।',
    roomTitleLabel: 'रूम शीर्षक (वैकल्पिक)',
    roomTitlePlaceholder: 'उदा. अंतर्राष्ट्रीय रैपिड चैलेंज',
    roomQuickPresets: ['अंतर्राष्ट्रीय रैपिड चैलेंज', 'मित्रों का मैच', 'रैंक्ड प्रतियोगिता'],
    timeControlLabel: 'समय नियंत्रण',
    timeCategoryLabels: { blitz: 'ब्लिट्ज़', rapid: 'रैपिड', classical: 'क्लासिकल' },
    preferredSideLabel: 'पसंदीदा रंग',
    sideRandom: 'यादृच्छिक',
    sideWhite: 'सफ़ेद',
    sideBlack: 'काला',
    roomPrivacyLabel: 'रूम की गोपनीयता',
    publicRoomTitle: 'सार्वजनिक रूम',
    publicRoomDesc: 'विश्व अरीना में दिखाई देता है',
    privateRoomTitle: 'निजी रूम',
    privateRoomDesc: 'केवल कोड या लिंक द्वारा प्रवेश',
    privateRoomLabel: 'निजी रूम (केवल कोड से)',
    createRoomBtn: 'रूम बनाएँ',
    creatingRoomBtn: 'बनाया जा रहा है...',
    copyInviteLink: 'आमंत्रण लिंक कॉपी करें',
    inviteLinkCopied: 'लिंक कॉपी हो गया',
    joinByCodeTitle: 'रूम कोड से जुड़ें',
    roomCodePlaceholder: '6-अंकीय कोड',
    joinBtn: 'मैच में शामिल हों',
    watchBtn: 'देखें',
    openRoomsTitle: 'दुनिया भर के खुले रूम',
    filterCountryAll: 'सभी देश',
    filterTimeAll: 'सभी समय',
    noRoomsYet: 'आपके फ़िल्टर से कोई सार्वजनिक रूम नहीं मिला।',
    noRoomsHint: 'ऊपर ऑटो-खोज का उपयोग करें या तुरंत खेलने के लिए नया रूम बनाएँ।',
    waitingOpponent: 'प्रतिद्वंद्वी की प्रतीक्षा',
    playingNow: 'लाइव चल रहा है',
    finishedMatch: 'समाप्त',
    spectatorsCount: 'दर्शक',
    roomCodeLabel: 'रूम कोड',
    leaveRoom: 'रूम छोड़ें',
    waitingBannerTitle: 'रूम तैयार — प्रतिद्वंद्वी के जुड़ने की प्रतीक्षा',
    waitingBannerDesc: 'रूम कोड साझा करें या किसी खिलाड़ी के स्वतः जुड़ने की प्रतीक्षा करें।',
    offerDraw: 'ड्रॉ का प्रस्ताव',
    drawOfferedByYou: 'ड्रॉ प्रस्ताव भेजा गया',
    incomingDrawOffer: 'प्रतिद्वंद्वी ने ड्रॉ का प्रस्ताव दिया',
    acceptDraw: 'स्वीकार करें',
    declineDraw: 'अस्वीकार करें',
    resign: 'हार मानें',
    confirmResign: 'पुष्टि करें',
    cancel: 'रद्द करें',
    rematch: 'पुनः मैच',
    rematchVoted: 'प्रतिद्वंद्वी की प्रतीक्षा...',
    movesHistory: 'चालें',
    roomChat: 'रूम चैट',
    chatPlaceholder: 'संक्षिप्त संदेश भेजें...',
    sendChat: 'भेजें',
    noChatMessages: 'अभी कोई संदेश नहीं।',
    rankingsTitle: 'शीर्ष वैश्विक खिलाड़ी रैंकिंग',
    rankingsSubtitle: 'हर पूर्ण मैच के बाद आधिकारिक Elo सूत्र (K=32) से लाइव अपडेट।',
    onlineNowStat: 'अभी ऑनलाइन',
    countriesStat: 'देश',
    gamesStat: 'पूर्ण खेल',
    rankCol: '#',
    playerCol: 'खिलाड़ी',
    platformCol: 'प्लेटफ़ॉर्म',
    countryCol: 'देश',
    eloCol: 'Elo',
    bestEloCol: 'सर्वश्रेष्ठ Elo',
    wdlCol: 'जीत / ड्रॉ / हार',
    streakCol: 'सिलसिला',
    noRankingsYet: 'अभी तक कोई रैंक्ड खेल पूरा नहीं हुआ — पहला स्थान पाएँ!',
    youBadge: 'आप',
    whiteWon: 'सफ़ेद जीता (1-0)',
    blackWon: 'काला जीता (0-1)',
    drawResult: 'ड्रॉ (½-½)',
    offlineNotice: 'सर्वर उपलब्ध नहीं है। इंटरनेट जांचें और पुनः प्रयास करें।',
    emptySeat: 'खिलाड़ी की प्रतीक्षा...',
    reconnectBtn: 'कनेक्शन जांचें',
    cloudConnectedLabel: 'कनेक्टेड',
    cloudSignInBtn: 'ईमेल से साइन इन',
    cloudSigningIn: 'साइन इन हो रहा है...',
    cloudSignOutBtn: 'साइन आउट',
    cloudModeActiveDesc: '',
    cloudModePromptDesc: '',
    cloudQuotaError: 'सर्वर कोटा अस्थायी रूप से पूरा हो गया। बाद में प्रयास करें।',
    cloudAuthRequiredNotice: 'लाइव रूम बनाने या जुड़ने के लिए ईमेल से साइन इन करें।',
    cloudRoomNotFound: 'रूम नहीं मिला या पहले ही बंद हो चुका है।',
    cloudSyncBtn: 'रिफ्रेश',
    cloudSyncedLabel: 'सिंक हो गया',
    multiCloudTitle: '',
    multiCloudProbeBtn: '',
    multiCloudProbing: '',
    multiCloudConfigBtn: '',
    multiCloudRoutingLabel: '',
    multiCloudAuto: '',
    multiCloudPrimary: '',
    multiCloudGcp: '',
    multiCloudSaveNodes: '',
    multiCloudSaved: '',
    multiCloudResetDefault: '',
    multiCloudNotConfigured: '',
    multiCloudOnline: '',
    multiCloudUnreachable: '',
    matchLockBadge: 'फेयर-प्ले लॉक',
    matchLockTitle: 'मैच के दौरान बाहर नहीं जा सकते',
    matchLockDesc: 'निष्पक्ष खेल के लिए लाइव मैच के दौरान इस स्क्रीन से बाहर जाना मना है। बाहर जाने पर हार मानी जाएगी।',
    matchLockSignOutDesc: 'आप एक सक्रिय मैच खेल रहे हैं! अभी बाहर जाने या साइन आउट करने पर तुरंत हार घोषित होगी।',
    matchLockStayBtn: 'रुकें और मैच पूरा करें',
    matchLockForfeitLeaveBtn: 'हार मानें और बाहर जाएँ',
    matchLockForfeitSignOutBtn: 'हार मानें और साइन आउट करें',
    matchLockProcessing: 'मैच समाप्त हो रहा है...',
    clockFirebaseLabel: 'सिंक्रनाइज़्ड घड़ी',
    clockSystemLabel: 'अभ्यास घड़ी (सिस्टम समय)',
    clockLowTime: 'कम समय',
    clockTimeOut: 'समय समाप्त',
    clockStart: 'शुरू करें',
    clockPause: 'रोकें',
    clockReset: 'रीसेट',
    clockSoundOn: 'समय ध्वनि बंद करें',
    clockSoundOff: 'समय ध्वनि चालू करें',
    endReasons: {
      checkmate: 'चेकमेट',
      stalemate: 'गतिरोध (Stalemate)',
      threefold: 'तीन बार दोहराव',
      insufficient: 'अपर्याप्त मोहरे',
      draw_agreement: 'सहमति से ड्रॉ',
      fivefold_or_fifty: '50-चाल नियम',
      resignation: 'हार स्वीकार',
      timeout: 'समय समाप्त',
      abandoned: 'प्रतिद्वंद्वी डिस्कनेक्ट हुआ',
    },
  },
  id: {
    pageTitle: 'Arena Catur Online Global',
    pageSubtitle: 'Papan interaktif besar dengan pencarian otomatis lawan nyata dari berbagai platform dan negara.',
    backToWorkspace: 'Kembali ke Aplikasi',
    tabArena: 'Arena Langsung',
    tabRankings: 'Peringkat Teratas',
    connectedLabel: 'Firebase HTTPS Terhubung',
    connectingLabel: 'Menghubungkan Firebase HTTPS...',
    reconnectingLabel: 'Menghubungkan ulang Firebase...',
    autoMatchTitle: 'Pencocokan Otomatis Pemain Nyata (Web & Android)',
    autoMatchSubtitle: 'Sinkronisasi dan pencocokan real-time khusus antara pemain Web dan Android.',
    startAutoSearch: 'Mulai Cari Otomatis',
    cancelAutoSearch: 'Batalkan Pencarian',
    searchingStatus: 'Mencari lawan manusia di Web atau Android...',
    searchingWidening: 'Memperluas pencarian ke semua negara, Web/Android, dan kontrol waktu...',
    searchingNoHumanHint: 'Belum ada pemain lain dalam antrean saat ini. Pencarian tetap aktif atau buat ruang baru.',
    searchTargetPlatform: 'Platform Target',
    searchTargetCountry: 'Negara Target',
    allPlatforms: 'Web & Android (Semua)',
    allCountries: 'Semua Negara',
    activePlatformsNow: 'Aktif berdasarkan platform sekarang',
    queuedSeekersLabel: 'Dalam antrean',
    warmupTitle: 'Papan Interaktif Siap',
    warmupSubtitle: 'Gerakkan bidak dengan bebas atau klik “Mulai Cari Otomatis” untuk melawan pemain nyata.',
    flipBoard: 'Putar Papan',
    resetBoard: 'Atur Ulang Papan',
    yourPlatformLabel: 'Platform Anda',
    displayNameLabel: 'Nama Pemain',
    displayNamePlaceholder: 'Nama Anda...',
    countryLabel: 'Negara',
    saveProfile: 'Simpan Profil',
    profileSaved: 'Tersimpan',
    yourElo: 'Rating Elo Anda',
    recordLabel: 'M / S / K',
    streakLabel: 'Beruntun',
    createRoomTitle: 'Buat Ruang Pertandingan',
    createRoomSubtitle: 'Atur kontrol waktu, sisi warna, dan bagikan kode ruang atau tautan undangan.',
    roomTitleLabel: 'Nama Ruang (Opsional)',
    roomTitlePlaceholder: 'mis. Tantangan Cepat Internasional',
    roomQuickPresets: ['Tantangan Cepat Internasional', 'Laga Persahabatan', 'Turnamen Peringkat'],
    timeControlLabel: 'Kontrol Waktu',
    timeCategoryLabels: { blitz: 'Blitz', rapid: 'Cepat', classical: 'Klasik' },
    preferredSideLabel: 'Warna Pilihan',
    sideRandom: 'Acak',
    sideWhite: 'Putih',
    sideBlack: 'Hitam',
    roomPrivacyLabel: 'Visibilitas Ruang',
    publicRoomTitle: 'Ruang Publik',
    publicRoomDesc: 'Tampil di arena dunia',
    privateRoomTitle: 'Ruang Pribadi',
    privateRoomDesc: 'Hanya melalui kode atau tautan',
    privateRoomLabel: 'Ruang pribadi (khusus kode)',
    createRoomBtn: 'Buat Ruang',
    creatingRoomBtn: 'Membuat...',
    copyInviteLink: 'Salin Tautan',
    inviteLinkCopied: 'Tautan Disalin',
    joinByCodeTitle: 'Gabung via Kode Ruang',
    roomCodePlaceholder: 'Kode 6 karakter',
    joinBtn: 'Gabung Pertandingan',
    watchBtn: 'Tonton',
    openRoomsTitle: 'Ruang Terbuka di Dunia',
    filterCountryAll: 'Semua Negara',
    filterTimeAll: 'Semua Kontrol Waktu',
    noRoomsYet: 'Tidak ada ruang publik yang sesuai filter.',
    noRoomsHint: 'Gunakan pencarian otomatis di atas atau buat ruang untuk langsung bermain.',
    waitingOpponent: 'Menunggu lawan',
    playingNow: 'Berlangsung',
    finishedMatch: 'Selesai',
    spectatorsCount: 'penonton',
    roomCodeLabel: 'Kode Ruang',
    leaveRoom: 'Keluar Ruang',
    waitingBannerTitle: 'Ruang siap — menunggu lawan masuk',
    waitingBannerDesc: 'Bagikan kode ruang kepada siapa saja atau tunggu lawan otomatis bergabung.',
    offerDraw: 'Tawarkan Seri',
    drawOfferedByYou: 'Seri ditawarkan',
    incomingDrawOffer: 'Lawan menawarkan seri',
    acceptDraw: 'Terima',
    declineDraw: 'Tolak',
    resign: 'Menyerah',
    confirmResign: 'Konfirmasi',
    cancel: 'Batal',
    rematch: 'Tanding Ulang',
    rematchVoted: 'Menunggu lawan...',
    movesHistory: 'Langkah',
    roomChat: 'Obrolan Ruang',
    chatPlaceholder: 'Kirim pesan singkat...',
    sendChat: 'Kirim',
    noChatMessages: 'Belum ada pesan.',
    rankingsTitle: 'Papan Peringkat Pemain Teratas Dunia',
    rankingsSubtitle: 'Diperbarui langsung menggunakan rumus Elo resmi (K=32) setelah setiap laga selesai.',
    onlineNowStat: 'Online Sekarang',
    countriesStat: 'Negara Aktif',
    gamesStat: 'Pertandingan Selesai',
    rankCol: '#',
    playerCol: 'Pemain',
    platformCol: 'Platform',
    countryCol: 'Negara',
    eloCol: 'Elo',
    bestEloCol: 'Elo Terbaik',
    wdlCol: 'M / S / K',
    streakCol: 'Beruntun',
    noRankingsYet: 'Belum ada pertandingan berperingkat yang selesai — jadilah yang pertama!',
    youBadge: 'Anda',
    whiteWon: 'Putih Menang (1-0)',
    blackWon: 'Hitam Menang (0-1)',
    drawResult: 'Seri (½-½)',
    offlineNotice: 'Server tidak terjangkau. Periksa koneksi Anda dan coba lagi.',
    emptySeat: 'Menunggu pemain...',
    reconnectBtn: 'Periksa Koneksi',
    cloudConnectedLabel: 'Terhubung',
    cloudSignInBtn: 'Masuk dengan Email',
    cloudSigningIn: 'Sedang masuk...',
    cloudSignOutBtn: 'Keluar',
    cloudModeActiveDesc: '',
    cloudModePromptDesc: '',
    cloudQuotaError: 'Kuota server sementara tercapai. Coba lagi nanti.',
    cloudAuthRequiredNotice: 'Masuk dengan email untuk membuat atau bergabung ke ruang pertandingan langsung.',
    cloudRoomNotFound: 'Ruang tidak ditemukan atau sudah berakhir.',
    cloudSyncBtn: 'Segarkan',
    cloudSyncedLabel: 'Tersinkronisasi',
    multiCloudTitle: '',
    multiCloudProbeBtn: '',
    multiCloudProbing: '',
    multiCloudConfigBtn: '',
    multiCloudRoutingLabel: '',
    multiCloudAuto: '',
    multiCloudPrimary: '',
    multiCloudGcp: '',
    multiCloudSaveNodes: '',
    multiCloudSaved: '',
    multiCloudResetDefault: '',
    multiCloudNotConfigured: '',
    multiCloudOnline: '',
    multiCloudUnreachable: '',
    matchLockBadge: 'Kunci Fair-Play',
    matchLockTitle: 'Tidak dapat keluar saat pertandingan berlangsung',
    matchLockDesc: 'Demi keadilan permainan, dilarang berpindah halaman saat laga berlangsung. Keluar berarti menyerah.',
    matchLockSignOutDesc: 'Anda sedang dalam pertandingan aktif! Keluar sekarang akan otomatis dihitung kalah.',
    matchLockStayBtn: 'Tetap & Selesaikan Laga',
    matchLockForfeitLeaveBtn: 'Menyerah & Keluar',
    matchLockForfeitSignOutBtn: 'Menyerah & Keluar Akun',
    matchLockProcessing: 'Mengakhiri pertandingan...',
    clockFirebaseLabel: 'Jam Tersinkronisasi',
    clockSystemLabel: 'Jam Pemanasan (Sistem)',
    clockLowTime: 'Waktu Menipis',
    clockTimeOut: 'Waktu Habis',
    clockStart: 'Mulai',
    clockPause: 'Jeda',
    clockReset: 'Reset',
    clockSoundOn: 'Matikan suara pengingat',
    clockSoundOff: 'Nyalakan suara pengingat',
    endReasons: {
      checkmate: 'Skakmat',
      stalemate: 'Remis Pat',
      threefold: 'Pengulangan tiga kali',
      insufficient: 'Materi tidak cukup',
      draw_agreement: 'Sepakat seri',
      fivefold_or_fifty: 'Aturan 50 langkah',
      resignation: 'Menyerah',
      timeout: 'Waktu habis',
      abandoned: 'Lawan terputus',
    },
  },
  es: {
    pageTitle: 'Arena Mundial de Ajedrez Online',
    pageSubtitle: 'Tablero interactivo amplio con emparejamiento automático contra jugadores reales de todo el mundo.',
    backToWorkspace: 'Volver a la App',
    tabArena: 'Arena en Vivo',
    tabRankings: 'Ranking Global',
    connectedLabel: 'Firebase HTTPS Conectado',
    connectingLabel: 'Conectando a Firebase HTTPS...',
    reconnectingLabel: 'Reconectando con Firebase...',
    autoMatchTitle: 'Búsqueda Automática de Jugadores Reales (Web y Android)',
    autoMatchSubtitle: 'Emparejamiento y sincronización en tiempo real solo entre jugadores Web y Android.',
    startAutoSearch: 'Iniciar Búsqueda Auto',
    cancelAutoSearch: 'Cancelar Búsqueda',
    searchingStatus: 'Buscando un rival humano en Web o Android...',
    searchingWidening: 'Ampliando búsqueda a todos los países, Web/Android y ritmos...',
    searchingNoHumanHint: 'No hay nadie en cola ahora mismo. La búsqueda sigue activa o crea una sala con código.',
    searchTargetPlatform: 'Plataforma Objetivo',
    searchTargetCountry: 'País Objetivo',
    allPlatforms: 'Web y Android (Todas)',
    allCountries: 'Todos los Países',
    activePlatformsNow: 'Activos por plataforma ahora',
    queuedSeekersLabel: 'En cola',
    warmupTitle: 'Tablero Interactivo Listo',
    warmupSubtitle: 'Mueve piezas libremente o pulsa “Iniciar Búsqueda Auto” para jugar contra una persona real.',
    flipBoard: 'Girar Tablero',
    resetBoard: 'Reiniciar Tablero',
    yourPlatformLabel: 'Tu Plataforma',
    displayNameLabel: 'Nombre del Jugador',
    displayNamePlaceholder: 'Tu nombre...',
    countryLabel: 'País',
    saveProfile: 'Guardar Perfil',
    profileSaved: 'Guardado',
    yourElo: 'Tu Rating Elo',
    recordLabel: 'G / E / P',
    streakLabel: 'Racha',
    createRoomTitle: 'Crear Sala de Juego',
    createRoomSubtitle: 'Configura control de tiempo, bando y comparte el código o enlace al instante.',
    roomTitleLabel: 'Nombre de la Sala (Opcional)',
    roomTitlePlaceholder: 'ej. Desafío Rápido Internacional',
    roomQuickPresets: ['Desafío Rápido Internacional', 'Amistoso entre Amigos', 'Copa Clasificatoria'],
    timeControlLabel: 'Control de Tiempo',
    timeCategoryLabels: { blitz: 'Blitz', rapid: 'Rápidas', classical: 'Clásico' },
    preferredSideLabel: 'Color Preferido',
    sideRandom: 'Aleatorio',
    sideWhite: 'Blancas',
    sideBlack: 'Negras',
    roomPrivacyLabel: 'Visibilidad de Sala',
    publicRoomTitle: 'Sala Pública',
    publicRoomDesc: 'Visible en la arena mundial',
    privateRoomTitle: 'Sala Privada',
    privateRoomDesc: 'Solo con código o enlace',
    privateRoomLabel: 'Sala privada (solo con código)',
    createRoomBtn: 'Crear Sala',
    creatingRoomBtn: 'Creando...',
    copyInviteLink: 'Copiar Enlace',
    inviteLinkCopied: 'Enlace Copiado',
    joinByCodeTitle: 'Unirse con Código',
    roomCodePlaceholder: 'Código de 6 dígitos',
    joinBtn: 'Unirse a Partida',
    watchBtn: 'Observar',
    openRoomsTitle: 'Salas Abiertas en el Mundo',
    filterCountryAll: 'Todos los Países',
    filterTimeAll: 'Todos los Ritmos',
    noRoomsYet: 'Ninguna sala pública coincide con los filtros.',
    noRoomsHint: 'Usa la búsqueda automática arriba o crea una sala para jugar ahora.',
    waitingOpponent: 'Esperando rival',
    playingNow: 'En juego',
    finishedMatch: 'Finalizada',
    spectatorsCount: 'espectadores',
    roomCodeLabel: 'Código',
    leaveRoom: 'Salir de la Sala',
    waitingBannerTitle: 'Sala lista — esperando que entre un rival',
    waitingBannerDesc: 'Comparte el código con cualquiera o espera un emparejamiento automático.',
    offerDraw: 'Ofrecer Tablas',
    drawOfferedByYou: 'Tablas ofrecidas',
    incomingDrawOffer: 'Tu rival ofrece tablas',
    acceptDraw: 'Aceptar',
    declineDraw: 'Rechazar',
    resign: 'Rendirse',
    confirmResign: 'Confirmar',
    cancel: 'Cancelar',
    rematch: 'Revancha',
    rematchVoted: 'Esperando revancha...',
    movesHistory: 'Jugadas',
    roomChat: 'Chat de Sala',
    chatPlaceholder: 'Enviar mensaje breve...',
    sendChat: 'Enviar',
    noChatMessages: 'Sin mensajes todavía.',
    rankingsTitle: 'Clasificación Mundial de Jugadores',
    rankingsSubtitle: 'Actualizada en vivo con Elo oficial (K=32) tras cada partida finalizada.',
    onlineNowStat: 'En Línea Ahora',
    countriesStat: 'Países Activos',
    gamesStat: 'Partidas Completadas',
    rankCol: '#',
    playerCol: 'Jugador',
    platformCol: 'Plataforma',
    countryCol: 'País',
    eloCol: 'Elo',
    bestEloCol: 'Mejor Elo',
    wdlCol: 'G / E / P',
    streakCol: 'Racha',
    noRankingsYet: 'Aún no hay partidas clasificatorias terminadas — ¡sé el primero!',
    youBadge: 'Tú',
    whiteWon: 'Ganan Blancas (1-0)',
    blackWon: 'Ganan Negras (0-1)',
    drawResult: 'Tablas (½-½)',
    offlineNotice: 'Servidor inaccesible. Revisa tu conexión e inténtalo de nuevo.',
    emptySeat: 'Esperando jugador...',
    reconnectBtn: 'Comprobar Conexión',
    cloudConnectedLabel: 'Conectado',
    cloudSignInBtn: 'Iniciar Sesión con Correo',
    cloudSigningIn: 'Iniciando sesión...',
    cloudSignOutBtn: 'Cerrar Sesión',
    cloudModeActiveDesc: '',
    cloudModePromptDesc: '',
    cloudQuotaError: 'Cuota del servidor alcanzada temporalmente. Intenta más tarde.',
    cloudAuthRequiredNotice: 'Inicia sesión con tu correo para crear o unirte a salas en vivo.',
    cloudRoomNotFound: 'Sala no encontrada o ya finalizada.',
    cloudSyncBtn: 'Actualizar',
    cloudSyncedLabel: 'Sincronizado',
    multiCloudTitle: '',
    multiCloudProbeBtn: '',
    multiCloudProbing: '',
    multiCloudConfigBtn: '',
    multiCloudRoutingLabel: '',
    multiCloudAuto: '',
    multiCloudPrimary: '',
    multiCloudGcp: '',
    multiCloudSaveNodes: '',
    multiCloudSaved: '',
    multiCloudResetDefault: '',
    multiCloudNotConfigured: '',
    multiCloudOnline: '',
    multiCloudUnreachable: '',
    matchLockBadge: 'Bloqueo Fair-Play',
    matchLockTitle: 'No puedes salir durante la partida',
    matchLockDesc: 'Por juego limpio, no está permitido abandonar la pantalla durante una partida en vivo. Salir contará como abandono.',
    matchLockSignOutDesc: '¡Estás en medio de una partida! Salir ahora contará como derrota por abandono.',
    matchLockStayBtn: 'Quedarse y Terminar Partida',
    matchLockForfeitLeaveBtn: 'Abandonar y Salir',
    matchLockForfeitSignOutBtn: 'Abandonar y Cerrar Sesión',
    matchLockProcessing: 'Finalizando partida...',
    clockFirebaseLabel: 'Reloj Sincronizado',
    clockSystemLabel: 'Reloj de Calentamiento (Sistema)',
    clockLowTime: 'Poco Tiempo',
    clockTimeOut: 'Tiempo Agotado',
    clockStart: 'Iniciar',
    clockPause: 'Pausar',
    clockReset: 'Reiniciar',
    clockSoundOn: 'Silenciar alertas de tiempo',
    clockSoundOff: 'Activar alertas de tiempo',
    endReasons: {
      checkmate: 'Jaque mate',
      stalemate: 'Ahogado',
      threefold: 'Triple repetición',
      insufficient: 'Material insuficiente',
      draw_agreement: 'Tablas por acuerdo',
      fivefold_or_fifty: 'Regla de 50 jugadas',
      resignation: 'Abandono',
      timeout: 'Tiempo agotado',
      abandoned: 'El rival se desconectó',
    },
  },
  tr: {
    pageTitle: 'Küresel Çevrimiçi Satranç Arenası',
    pageSubtitle: 'Her platform ve ülkeden gerçek oyuncularla otomatik eşleşmeli geniş etkileşimli tahta.',
    backToWorkspace: 'Uygulamaya Dön',
    tabArena: 'Canlı Arena',
    tabRankings: 'En İyi Sıralamalar',
    connectedLabel: 'Firebase HTTPS Bağlı',
    connectingLabel: 'Firebase HTTPS bağlanıyor...',
    reconnectingLabel: 'Firebase yeniden deneniyor...',
    autoMatchTitle: 'Gerçek Oyuncu Otomatik Eşleşme (Web & Android)',
    autoMatchSubtitle: 'Yalnızca Web ve Android oyuncuları arasında gerçek zamanlı eşleştirme ve senkronizasyon.',
    startAutoSearch: 'Otomatik Aramayı Başlat',
    cancelAutoSearch: 'Aramayı İptal Et',
    searchingStatus: 'Web veya Android üzerinde gerçek bir rakip aranıyor...',
    searchingWidening: 'Tüm ülkeler, Web/Android ve süre kontrolleri için arama genişletiliyor...',
    searchingNoHumanHint: 'Şu anda kuyrukta başka oyuncu yok. Yeni oyuncu katıldığında eşleşirsiniz veya oda açabilirsiniz.',
    searchTargetPlatform: 'Hedef Platform',
    searchTargetCountry: 'Hedef Ülke',
    allPlatforms: 'Web & Android (Tümü)',
    allCountries: 'Tüm Ülkeler',
    activePlatformsNow: 'Şu an platforma göre çevrimiçi',
    queuedSeekersLabel: 'Kuyrukta',
    warmupTitle: 'Etkileşimli Tahta Hazır',
    warmupSubtitle: 'Taşları serbestçe oynatın veya gerçek bir rakip için “Otomatik Aramayı Başlat”a tıklayın.',
    flipBoard: 'Tahtayı Çevir',
    resetBoard: 'Tahtayı Sıfırla',
    yourPlatformLabel: 'Platformunuz',
    displayNameLabel: 'Oyuncu Adı',
    displayNamePlaceholder: 'Adınız...',
    countryLabel: 'Ülke',
    saveProfile: 'Profili Kaydet',
    profileSaved: 'Kaydedildi',
    yourElo: 'Elo Puanınız',
    recordLabel: 'G / B / M',
    streakLabel: 'Seri',
    createRoomTitle: 'Oyun Odası Oluştur',
    createRoomSubtitle: 'Süreyi ve tarafınızı seçin, anında oda kodunu veya davet bağlantısını paylaşın.',
    roomTitleLabel: 'Oda Başlığı (İsteğe bağlı)',
    roomTitlePlaceholder: 'örn. Uluslararası Hızlı Meydan Okuma',
    roomQuickPresets: ['Uluslararası Hızlı Maç', 'Arkadaşlarla Dostluk', 'Dereceli Turnuva'],
    timeControlLabel: 'Süre Kontrolü',
    timeCategoryLabels: { blitz: 'Yıldırım', rapid: 'Hızlı', classical: 'Klasik' },
    preferredSideLabel: 'Tercih Edilen Renk',
    sideRandom: 'Rastgele',
    sideWhite: 'Beyaz',
    sideBlack: 'Siyah',
    roomPrivacyLabel: 'Oda Görünürlüğü',
    publicRoomTitle: 'Herkese Açık Oda',
    publicRoomDesc: 'Küresel arenada görünür',
    privateRoomTitle: 'Özel Oda',
    privateRoomDesc: 'Sadece oda kodu veya bağlantıyla',
    privateRoomLabel: 'Özel oda (yalnızca kodla)',
    createRoomBtn: 'Oda Oluştur',
    creatingRoomBtn: 'Oluşturuluyor...',
    copyInviteLink: 'Bağlantıyı Kopyala',
    inviteLinkCopied: 'Bağlantı Kopyalandı',
    joinByCodeTitle: 'Oda Koduyla Katıl',
    roomCodePlaceholder: '6 haneli kod',
    joinBtn: 'Maça Katıl',
    watchBtn: 'İzle',
    openRoomsTitle: 'Dünya Çapındaki Açık Odalar',
    filterCountryAll: 'Tüm Ülkeler',
    filterTimeAll: 'Tüm Süreler',
    noRoomsYet: 'Filtrelerle eşleşen açık oda yok.',
    noRoomsHint: 'Hemen oynamak için yukarıdan otomatik arama yapın veya oda oluşturun.',
    waitingOpponent: 'Rakip bekleniyor',
    playingNow: 'Canlı',
    finishedMatch: 'Bitti',
    spectatorsCount: 'izleyici',
    roomCodeLabel: 'Oda Kodu',
    leaveRoom: 'Odadan Ayrıl',
    waitingBannerTitle: 'Oda hazır — rakibin katılması bekleniyor',
    waitingBannerDesc: 'Oda kodunu paylaşın veya otomatik eşleşme bekleyin.',
    offerDraw: 'Beraberlik Teklif Et',
    drawOfferedByYou: 'Beraberlik teklif edildi',
    incomingDrawOffer: 'Rakip beraberlik teklif etti',
    acceptDraw: 'Kabul Et',
    declineDraw: 'Reddet',
    resign: 'Terk Et',
    confirmResign: 'Onayla',
    cancel: 'İptal',
    rematch: 'Rövanş',
    rematchVoted: 'Rakip bekleniyor...',
    movesHistory: 'Hamleler',
    roomChat: 'Oda Sohbeti',
    chatPlaceholder: 'Kısa mesaj gönder...',
    sendChat: 'Gönder',
    noChatMessages: 'Henüz mesaj yok.',
    rankingsTitle: 'Küresel En İyi Oyuncu Sıralaması',
    rankingsSubtitle: 'Tamamlanan her maçtan sonra resmi Elo (K=32) ile canlı güncellenir.',
    onlineNowStat: 'Şimdi Çevrimiçi',
    countriesStat: 'Aktif Ülkeler',
    gamesStat: 'Tamamlanan Maç',
    rankCol: '#',
    playerCol: 'Oyuncu',
    platformCol: 'Platform',
    countryCol: 'Ülke',
    eloCol: 'Elo',
    bestEloCol: 'En İyi Elo',
    wdlCol: 'G / B / M',
    streakCol: 'Seri',
    noRankingsYet: 'Henüz tamamlanmış dereceli oyun yok — ilk sırayı kapın!',
    youBadge: 'Siz',
    whiteWon: 'Beyaz Kazandı (1-0)',
    blackWon: 'Siyah Kazandı (0-1)',
    drawResult: 'Berabere (½-½)',
    offlineNotice: 'Sunucuya ulaşılamıyor. Bağlantınızı kontrol edip tekrar deneyin.',
    emptySeat: 'Oyuncu bekleniyor...',
    reconnectBtn: 'Bağlantıyı Kontrol Et',
    cloudConnectedLabel: 'Bağlı',
    cloudSignInBtn: 'E-posta ile Giriş Yap',
    cloudSigningIn: 'Giriş yapılıyor...',
    cloudSignOutBtn: 'Çıkış Yap',
    cloudModeActiveDesc: '',
    cloudModePromptDesc: '',
    cloudQuotaError: 'Sunucu kotasına geçici olarak ulaşıldı. Daha sonra tekrar deneyin.',
    cloudAuthRequiredNotice: 'Canlı oda oluşturmak veya katılmak için lütfen e-posta ile giriş yapın.',
    cloudRoomNotFound: 'Oda bulunamadı veya zaten kapandı.',
    cloudSyncBtn: 'Yenile',
    cloudSyncedLabel: 'Senkronize',
    multiCloudTitle: '',
    multiCloudProbeBtn: '',
    multiCloudProbing: '',
    multiCloudConfigBtn: '',
    multiCloudRoutingLabel: '',
    multiCloudAuto: '',
    multiCloudPrimary: '',
    multiCloudGcp: '',
    multiCloudSaveNodes: '',
    multiCloudSaved: '',
    multiCloudResetDefault: '',
    multiCloudNotConfigured: '',
    multiCloudOnline: '',
    multiCloudUnreachable: '',
    matchLockBadge: 'Adil Oyun Kilidi',
    matchLockTitle: 'Maç devam ederken ayrılılamaz',
    matchLockDesc: 'Adil oyun gereği canlı maç sırasında ekrandan ayrılmak yasaktır. Çıkarsanız hükmen yenik sayılırsınız.',
    matchLockSignOutDesc: 'Aktif bir maçtasınız! Şimdi çıkmak hükmen mağlubiyet sayılacaktır.',
    matchLockStayBtn: 'Kal ve Maçı Tamamla',
    matchLockForfeitLeaveBtn: 'Terk Et ve Ayrıl',
    matchLockForfeitSignOutBtn: 'Terk Et ve Çıkış Yap',
    matchLockProcessing: 'Maç sonlandırılıyor...',
    clockFirebaseLabel: 'Eşzamanlı Saat',
    clockSystemLabel: 'Isınma Saati (Sistem)',
    clockLowTime: 'Süre Azalıyor',
    clockTimeOut: 'Süre Doldu',
    clockStart: 'Başlat',
    clockPause: 'Duraklat',
    clockReset: 'Sıfırla',
    clockSoundOn: 'Süre uyarı sesini kapat',
    clockSoundOff: 'Süre uyarı sesini aç',
    endReasons: {
      checkmate: 'Şah mat',
      stalemate: 'Pat',
      threefold: 'Üç kez tekrar',
      insufficient: 'Yetersiz materyal',
      draw_agreement: 'Anlaşmalı beraberlik',
      fivefold_or_fifty: '50 hamle kuralı',
      resignation: 'Terk',
      timeout: 'Süre doldu',
      abandoned: 'Rakip bağlantısı kesildi',
    },
  },
  de: {
    pageTitle: 'Globale Online-Schacharena',
    pageSubtitle: 'Großes interaktives Brett mit automatischer Spielersuche gegen echte Gegner weltweit.',
    backToWorkspace: 'Zurück zur App',
    tabArena: 'Live-Arena',
    tabRankings: 'Top-Rangliste',
    connectedLabel: 'Firebase HTTPS Verbunden',
    connectingLabel: 'Verbinde mit Firebase HTTPS...',
    reconnectingLabel: 'Verbinde Firebase neu...',
    autoMatchTitle: 'Automatische Gegnersuche (Web & Android)',
    autoMatchSubtitle: 'Echtzeit-Matchmaking und Synchronisierung exklusiv zwischen Web- und Android-Spielern.',
    startAutoSearch: 'Auto-Suche starten',
    cancelAutoSearch: 'Suche abbrechen',
    searchingStatus: 'Suche menschlichen Gegner auf Web oder Android...',
    searchingWidening: 'Suche wird auf alle Länder, Web/Android und Bedenkzeiten erweitert...',
    searchingNoHumanHint: 'Aktuell kein Spieler in der Warteschlange. Suche bleibt aktiv oder erstelle einen Raum.',
    searchTargetPlatform: 'Zielplattform',
    searchTargetCountry: 'Zielland',
    allPlatforms: 'Web & Android (Alle)',
    allCountries: 'Alle Länder',
    activePlatformsNow: 'Jetzt nach Plattform aktiv',
    queuedSeekersLabel: 'In Warteschlange',
    warmupTitle: 'Interaktives Brett bereit',
    warmupSubtitle: 'Ziehe Figuren frei oder klicke auf „Auto-Suche starten“, um gegen echte Spieler zu spielen.',
    flipBoard: 'Brett drehen',
    resetBoard: 'Brett zurücksetzen',
    yourPlatformLabel: 'Deine Plattform',
    displayNameLabel: 'Spielername',
    displayNamePlaceholder: 'Dein Name...',
    countryLabel: 'Land',
    saveProfile: 'Profil speichern',
    profileSaved: 'Gespeichert',
    yourElo: 'Dein Elo-Wert',
    recordLabel: 'S / U / N',
    streakLabel: 'Serie',
    createRoomTitle: 'Spielraum erstellen',
    createRoomSubtitle: 'Lege Zeitkontrolle und Farbe fest und teile Code oder Einladungslink.',
    roomTitleLabel: 'Raumname (Optional)',
    roomTitlePlaceholder: 'z. B. Internationales Schnellschach',
    roomQuickPresets: ['Internationales Schnellschach', 'Freundschaftsspiel', 'Ranglistenturnier'],
    timeControlLabel: 'Bedenkzeit',
    timeCategoryLabels: { blitz: 'Blitz', rapid: 'Schnell', classical: 'Klassisch' },
    preferredSideLabel: 'Wunschfarbe',
    sideRandom: 'Zufall',
    sideWhite: 'Weiß',
    sideBlack: 'Schwarz',
    roomPrivacyLabel: 'Sichtbarkeit',
    publicRoomTitle: 'Öffentlicher Raum',
    publicRoomDesc: 'In der globalen Arena sichtbar',
    privateRoomTitle: 'Privater Raum',
    privateRoomDesc: 'Nur per Code oder Link',
    privateRoomLabel: 'Privater Raum (nur per Code)',
    createRoomBtn: 'Raum erstellen',
    creatingRoomBtn: 'Erstelle...',
    copyInviteLink: 'Link kopieren',
    inviteLinkCopied: 'Link kopiert',
    joinByCodeTitle: 'Mit Raumcode beitreten',
    roomCodePlaceholder: '6-stelliger Code',
    joinBtn: 'Partie beitreten',
    watchBtn: 'Zuschauen',
    openRoomsTitle: 'Offene Räume weltweit',
    filterCountryAll: 'Alle Länder',
    filterTimeAll: 'Alle Zeiten',
    noRoomsYet: 'Keine öffentlichen Räume für diese Filter.',
    noRoomsHint: 'Starte oben die Auto-Suche oder erstelle direkt einen eigenen Raum.',
    waitingOpponent: 'Warte auf Gegner',
    playingNow: 'Läuft',
    finishedMatch: 'Beendet',
    spectatorsCount: 'Zuschauer',
    roomCodeLabel: 'Raumcode',
    leaveRoom: 'Raum verlassen',
    waitingBannerTitle: 'Raum bereit — warte auf Beitritt eines Gegners',
    waitingBannerDesc: 'Teile den Code oder warte auf die automatische Gegnersuche.',
    offerDraw: 'Remis anbieten',
    drawOfferedByYou: 'Remis angeboten',
    incomingDrawOffer: 'Gegner bietet Remis an',
    acceptDraw: 'Annehmen',
    declineDraw: 'Ablehnen',
    resign: 'Aufgeben',
    confirmResign: 'Bestätigen',
    cancel: 'Abbrechen',
    rematch: 'Revanche',
    rematchVoted: 'Warte auf Gegner...',
    movesHistory: 'Züge',
    roomChat: 'Raum-Chat',
    chatPlaceholder: 'Kurze Nachricht senden...',
    sendChat: 'Senden',
    noChatMessages: 'Noch keine Nachrichten.',
    rankingsTitle: 'Globale Top-Spieler-Rangliste',
    rankingsSubtitle: 'Live aktualisiert mit offizieller Elo-Formel (K=32) nach jeder Partie.',
    onlineNowStat: 'Jetzt Online',
    countriesStat: 'Aktive Länder',
    gamesStat: 'Gespielte Partien',
    rankCol: '#',
    playerCol: 'Spieler',
    platformCol: 'Plattform',
    countryCol: 'Land',
    eloCol: 'Elo',
    bestEloCol: 'Best-Elo',
    wdlCol: 'S / U / N',
    streakCol: 'Serie',
    noRankingsYet: 'Noch keine gewerteten Partien — werde die Nummer 1!',
    youBadge: 'Du',
    whiteWon: 'Weiß gewinnt (1-0)',
    blackWon: 'Schwarz gewinnt (0-1)',
    drawResult: 'Remis (½-½)',
    offlineNotice: 'Server nicht erreichbar. Prüfe die Verbindung und versuche es erneut.',
    emptySeat: 'Warte auf Spieler...',
    reconnectBtn: 'Verbindung prüfen',
    cloudConnectedLabel: 'Verbunden',
    cloudSignInBtn: 'Mit E-Mail anmelden',
    cloudSigningIn: 'Anmeldung...',
    cloudSignOutBtn: 'Abmelden',
    cloudModeActiveDesc: '',
    cloudModePromptDesc: '',
    cloudQuotaError: 'Serverkontingent vorübergehend erreicht. Später erneut versuchen.',
    cloudAuthRequiredNotice: 'Bitte mit E-Mail anmelden, um Live-Räume zu erstellen oder beizutreten.',
    cloudRoomNotFound: 'Raum nicht gefunden oder bereits beendet.',
    cloudSyncBtn: 'Aktualisieren',
    cloudSyncedLabel: 'Synchronisiert',
    multiCloudTitle: '',
    multiCloudProbeBtn: '',
    multiCloudProbing: '',
    multiCloudConfigBtn: '',
    multiCloudRoutingLabel: '',
    multiCloudAuto: '',
    multiCloudPrimary: '',
    multiCloudGcp: '',
    multiCloudSaveNodes: '',
    multiCloudSaved: '',
    multiCloudResetDefault: '',
    multiCloudNotConfigured: '',
    multiCloudOnline: '',
    multiCloudUnreachable: '',
    matchLockBadge: 'Fair-Play-Sperre',
    matchLockTitle: 'Laufende Partie kann nicht verlassen werden',
    matchLockDesc: 'Aus Fair-Play-Gründen darfst du die Arena während einer Live-Partie nicht verlassen. Ein Verlassen gilt als Aufgabe.',
    matchLockSignOutDesc: 'Du spielst gerade eine aktive Partie! Ein Verlassen führt sofort zur Niederlage.',
    matchLockStayBtn: 'Bleiben & Partie beenden',
    matchLockForfeitLeaveBtn: 'Aufgeben & Verlassen',
    matchLockForfeitSignOutBtn: 'Aufgeben & Abmelden',
    matchLockProcessing: 'Beende Partie...',
    clockFirebaseLabel: 'Synchronisierte Uhr',
    clockSystemLabel: 'Aufwärmuhr (Systemzeit)',
    clockLowTime: 'Wenig Zeit',
    clockTimeOut: 'Zeit abgelaufen',
    clockStart: 'Start',
    clockPause: 'Pause',
    clockReset: 'Reset',
    clockSoundOn: 'Zeitalarm stummschalten',
    clockSoundOff: 'Zeitalarm aktivieren',
    endReasons: {
      checkmate: 'Schachmatt',
      stalemate: 'Patt',
      threefold: 'Dreifache Stellungswiederholung',
      insufficient: 'Ungenügendes Material',
      draw_agreement: 'Remis vereinbart',
      fivefold_or_fifty: '50-Züge-Regel',
      resignation: 'Aufgabe',
      timeout: 'Zeitüberschreitung',
      abandoned: 'Gegner getrennt',
    },
  },
  it: {
    pageTitle: 'Arena Scacchistica Online Mondiale',
    pageSubtitle: 'Scacchiera interattiva ampia con abbinamento automatico contro giocatori reali di ogni piattaforma e paese.',
    backToWorkspace: 'Torna all’App',
    tabArena: 'Arena Live',
    tabRankings: 'Classifica Top',
    connectedLabel: 'Firebase HTTPS Connesso',
    connectingLabel: 'Connessione a Firebase HTTPS...',
    reconnectingLabel: 'Riconnessione a Firebase...',
    autoMatchTitle: 'Ricerca Automatica Giocatori Reali (Web e Android)',
    autoMatchSubtitle: 'Abbinamento e sincronizzazione in tempo reale solo tra giocatori Web e Android.',
    startAutoSearch: 'Avvia Ricerca Auto',
    cancelAutoSearch: 'Annulla Ricerca',
    searchingStatus: 'Ricerca di un avversario umano su Web o Android...',
    searchingWidening: 'Estensione della ricerca a tutti i paesi, Web/Android e controlli di tempo...',
    searchingNoHumanHint: 'Nessun altro giocatore in coda ora. La ricerca resta attiva oppure crea una stanza.',
    searchTargetPlatform: 'Piattaforma Obiettivo',
    searchTargetCountry: 'Paese Obiettivo',
    allPlatforms: 'Web e Android (Tutte)',
    allCountries: 'Tutti i Paesi',
    activePlatformsNow: 'Attivi ora per piattaforma',
    queuedSeekersLabel: 'In coda',
    warmupTitle: 'Scacchiera Interattiva Pronta',
    warmupSubtitle: 'Muovi i pezzi liberamente o clicca su “Avvia Ricerca Auto” per sfidare un giocatore reale.',
    flipBoard: 'Inverti Scacchiera',
    resetBoard: 'Ripristina Scacchiera',
    yourPlatformLabel: 'La Tua Piattaforma',
    displayNameLabel: 'Nome Giocatore',
    displayNamePlaceholder: 'Il tuo nome...',
    countryLabel: 'Paese',
    saveProfile: 'Salva Profilo',
    profileSaved: 'Salvato',
    yourElo: 'Il Tuo Punteggio Elo',
    recordLabel: 'V / P / S',
    streakLabel: 'Serie',
    createRoomTitle: 'Crea Stanza di Gioco',
    createRoomSubtitle: 'Imposta tempo e colore preferito e condividi subito il codice o link d’invito.',
    roomTitleLabel: 'Nome Stanza (Opzionale)',
    roomTitlePlaceholder: 'es. Sfida Rapida Internazionale',
    roomQuickPresets: ['Sfida Rapida Internazionale', 'Amichevole', 'Coppa Classificata'],
    timeControlLabel: 'Controllo Tempo',
    timeCategoryLabels: { blitz: 'Blitz', rapid: 'Rapido', classical: 'Classico' },
    preferredSideLabel: 'Colore Preferito',
    sideRandom: 'Casuale',
    sideWhite: 'Bianco',
    sideBlack: 'Nero',
    roomPrivacyLabel: 'Visibilità Stanza',
    publicRoomTitle: 'Stanza Pubblica',
    publicRoomDesc: 'Elencata nell’arena mondiale',
    privateRoomTitle: 'Stanza Privata',
    privateRoomDesc: 'Solo con codice o link',
    privateRoomLabel: 'Stanza privata (solo con codice)',
    createRoomBtn: 'Crea Stanza',
    creatingRoomBtn: 'Creazione...',
    copyInviteLink: 'Copia Link Invito',
    inviteLinkCopied: 'Link Copiato',
    joinByCodeTitle: 'Unisciti tramite Codice',
    roomCodePlaceholder: 'Codice 6 cifre',
    joinBtn: 'Entra in Partita',
    watchBtn: 'Osserva',
    openRoomsTitle: 'Stanze Aperte nel Mondo',
    filterCountryAll: 'Tutti i Paesi',
    filterTimeAll: 'Tutti i Tempi',
    noRoomsYet: 'Nessuna stanza pubblica corrisponde ai filtri.',
    noRoomsHint: 'Usa la ricerca automatica qui sopra o crea una stanza per giocare subito.',
    waitingOpponent: 'In attesa di avversario',
    playingNow: 'In corso',
    finishedMatch: 'Terminata',
    spectatorsCount: 'spettatori',
    roomCodeLabel: 'Codice Stanza',
    leaveRoom: 'Lascia Stanza',
    waitingBannerTitle: 'Stanza pronta — in attesa dell’avversario',
    waitingBannerDesc: 'Condividi il codice stanza o attendi l’abbinamento automatico.',
    offerDraw: 'Offri Patta',
    drawOfferedByYou: 'Patta offerta',
    incomingDrawOffer: 'L’avversario offre patta',
    acceptDraw: 'Accetta',
    declineDraw: 'Rifiuta',
    resign: 'Abbandona',
    confirmResign: 'Conferma',
    cancel: 'Annulla',
    rematch: 'Rivincita',
    rematchVoted: 'In attesa dell’avversario...',
    movesHistory: 'Mosse',
    roomChat: 'Chat Stanza',
    chatPlaceholder: 'Invia un breve messaggio...',
    sendChat: 'Invia',
    noChatMessages: 'Nessun messaggio ancora.',
    rankingsTitle: 'Classifica Mondiale Giocatori',
    rankingsSubtitle: 'Aggiornata dal vivo con Elo ufficiale (K=32) dopo ogni partita.',
    onlineNowStat: 'Online Ora',
    countriesStat: 'Paesi Attivi',
    gamesStat: 'Partite Completate',
    rankCol: '#',
    playerCol: 'Giocatore',
    platformCol: 'Piattaforma',
    countryCol: 'Paese',
    eloCol: 'Elo',
    bestEloCol: 'Miglior Elo',
    wdlCol: 'V / P / S',
    streakCol: 'Serie',
    noRankingsYet: 'Nessuna partita classificata completata ancora — conquista la vetta!',
    youBadge: 'Tu',
    whiteWon: 'Bianco Vince (1-0)',
    blackWon: 'Nero Vince (0-1)',
    drawResult: 'Patta (½-½)',
    offlineNotice: 'Server non raggiungibile. Controlla la connessione e riprova.',
    emptySeat: 'In attesa di giocatore...',
    reconnectBtn: 'Controlla Connessione',
    cloudConnectedLabel: 'Connesso',
    cloudSignInBtn: 'Accedi con Email',
    cloudSigningIn: 'Accesso...',
    cloudSignOutBtn: 'Esci',
    cloudModeActiveDesc: '',
    cloudModePromptDesc: '',
    cloudQuotaError: 'Quota server raggiunta temporaneamente. Riprova più tardi.',
    cloudAuthRequiredNotice: 'Accedi con la tua email per creare o unirti a stanze dal vivo.',
    cloudRoomNotFound: 'Stanza non trovata o già terminata.',
    cloudSyncBtn: 'Aggiorna',
    cloudSyncedLabel: 'Sincronizzato',
    multiCloudTitle: '',
    multiCloudProbeBtn: '',
    multiCloudProbing: '',
    multiCloudConfigBtn: '',
    multiCloudRoutingLabel: '',
    multiCloudAuto: '',
    multiCloudPrimary: '',
    multiCloudGcp: '',
    multiCloudSaveNodes: '',
    multiCloudSaved: '',
    multiCloudResetDefault: '',
    multiCloudNotConfigured: '',
    multiCloudOnline: '',
    multiCloudUnreachable: '',
    matchLockBadge: 'Blocco Fair-Play',
    matchLockTitle: 'Impossibile uscire a partita in corso',
    matchLockDesc: 'Per garantire il fair play, non puoi lasciare questa schermata durante una partita dal vivo. Uscire comporta la sconfitta.',
    matchLockSignOutDesc: 'Sei nel mezzo di una partita attiva! Uscire ora verrà registrato come sconfitta.',
    matchLockStayBtn: 'Resta e Termina Partita',
    matchLockForfeitLeaveBtn: 'Abbandona ed Esci',
    matchLockForfeitSignOutBtn: 'Abbandona e Disconnettiti',
    matchLockProcessing: 'Chiusura partita...',
    clockFirebaseLabel: 'Orologio Sincronizzato',
    clockSystemLabel: 'Orologio Riscaldamento (Sistema)',
    clockLowTime: 'Poco Tempo',
    clockTimeOut: 'Tempo Scaduto',
    clockStart: 'Avvia',
    clockPause: 'Pausa',
    clockReset: 'Azzera',
    clockSoundOn: 'Disattiva avvisi sonori',
    clockSoundOff: 'Attiva avvisi sonori',
    endReasons: {
      checkmate: 'Scacco matto',
      stalemate: 'Stallo',
      threefold: 'Triplice ripetizione',
      insufficient: 'Materiale insufficiente',
      draw_agreement: 'Patta per accordo',
      fivefold_or_fifty: 'Regola delle 50 mosse',
      resignation: 'Abbandono',
      timeout: 'Tempo scaduto',
      abandoned: 'Avversario disconnesso',
    },
  },
  fa: {
    pageTitle: 'میدان جهانی شطرنج آنلاین',
    pageSubtitle: 'صفحه تعاملی بزرگ با جستجوی خودکار برای بازیکنان واقعی از سراسر دنیا و پلتفرم‌های مختلف.',
    backToWorkspace: 'بازگشت به برنامه',
    tabArena: 'اتاق‌ها و بازی زنده',
    tabRankings: 'رده‌بندی برترین بازیکنان',
    connectedLabel: 'Firebase HTTPS متصل',
    connectingLabel: 'در حال اتصال به Firebase HTTPS...',
    reconnectingLabel: 'تلاش مجدد برای Firebase...',
    autoMatchTitle: 'جستجوی خودکار بازیکنان واقعی (وب و اندروید)',
    autoMatchSubtitle: 'تطبیق و همگام‌سازی لحظه‌ای و اختصاصی بین بازیکنان وب و اندروید.',
    startAutoSearch: 'شروع جستجوی خودکار',
    cancelAutoSearch: 'لغو جستجو',
    searchingStatus: 'در حال جستجوی حریف واقعی در وب یا اندروید...',
    searchingWidening: 'در حال گسترش جستجو به همه کشورها، وب/اندروید و تمام زمان‌ها...',
    searchingNoHumanHint: 'در حال حاضر بازیکن دیگری در صف نیست. جستجو فعال می‌ماند یا اتاقی بسازید و کد را به اشتراک بگذارید.',
    searchTargetPlatform: 'پلتفرم هدف',
    searchTargetCountry: 'کشور هدف',
    allPlatforms: 'وب و اندروید (همه)',
    allCountries: 'همه کشورها',
    activePlatformsNow: 'افراد آنلاین بر اساس پلتفرم',
    queuedSeekersLabel: 'در صف جستجو',
    warmupTitle: 'صفحه تعاملی آماده بازی است',
    warmupSubtitle: 'آزادانه مهره‌ها را حرکت دهید یا برای بازی با بازیکن واقعی «شروع جستجوی خودکار» را بزنید.',
    flipBoard: 'چرخش صفحه',
    resetBoard: 'بازنشانی صفحه',
    yourPlatformLabel: 'پلتفرم شما',
    displayNameLabel: 'نام بازیکن',
    displayNamePlaceholder: 'نام شما...',
    countryLabel: 'کشور',
    saveProfile: 'ذخیره نمایه',
    profileSaved: 'ذخیره شد',
    yourElo: 'ریتینگ Elo شما',
    recordLabel: 'برد / مساوی / باخت',
    streakLabel: 'نوار برد',
    createRoomTitle: 'ایجاد اتاق بازی',
    createRoomSubtitle: 'کنترل زمان و رنگ دلخواه را تنظیم کنید و کد یا پیوند دعوت را به اشتراک بگذارید.',
    roomTitleLabel: 'عنوان اتاق (اختیاری)',
    roomTitlePlaceholder: 'مثال: رقابت سریع بین‌المللی',
    roomQuickPresets: ['رقابت سریع بین‌المللی', 'مسابقه دوستانه', 'جام رتبه‌بندی'],
    timeControlLabel: 'کنترل زمان',
    timeCategoryLabels: { blitz: 'بلیتس', rapid: 'سریع', classical: 'کلاسیک' },
    preferredSideLabel: 'رنگ دلخواه',
    sideRandom: 'تصادفی',
    sideWhite: 'سفید',
    sideBlack: 'سیاه',
    roomPrivacyLabel: 'حریم خصوصی اتاق',
    publicRoomTitle: 'اتاق عمومی',
    publicRoomDesc: 'نمایش در میدان جهانی',
    privateRoomTitle: 'اتاق خصوصی',
    privateRoomDesc: 'فقط با کد یا پیوند دعوت',
    privateRoomLabel: 'اتاق خصوصی (فقط با کد)',
    createRoomBtn: 'ساخت اتاق',
    creatingRoomBtn: 'در حال ساخت...',
    copyInviteLink: 'کپی پیوند دعوت',
    inviteLinkCopied: 'پیوند کپی شد',
    joinByCodeTitle: 'پیوستن با کد اتاق',
    roomCodePlaceholder: 'کد ۶ رقمی',
    joinBtn: 'ورود به بازی',
    watchBtn: 'تماشا',
    openRoomsTitle: 'اتاق‌های باز در سراسر جهان',
    filterCountryAll: 'همه کشورها',
    filterTimeAll: 'همه زمان‌ها',
    noRoomsYet: 'اتاق عمومی مطابق فیلترها یافت نشد.',
    noRoomsHint: 'از جستجوی خودکار بالا استفاده کنید یا یک اتاق بسازید.',
    waitingOpponent: 'در انتظار حریف',
    playingNow: 'در حال برگزاری',
    finishedMatch: 'پایان‌یافته',
    spectatorsCount: 'تماشاگر',
    roomCodeLabel: 'کد اتاق',
    leaveRoom: 'ترک اتاق',
    waitingBannerTitle: 'اتاق آماده است — در انتظار ورود حریف',
    waitingBannerDesc: 'کد اتاق را به اشتراک بگذارید یا منتظر پیوستن خودکار بازیکن بمانید.',
    offerDraw: 'پیشنهاد تساوی',
    drawOfferedByYou: 'تساوی پیشنهاد شد',
    incomingDrawOffer: 'حریف پیشنهاد تساوی داد',
    acceptDraw: 'پذیرش',
    declineDraw: 'رد کردن',
    resign: 'تسلیم',
    confirmResign: 'تأیید تسلیم',
    cancel: 'لغو',
    rematch: 'بازی مجدد',
    rematchVoted: 'در انتظار تأیید حریف...',
    movesHistory: 'حرکت‌ها',
    roomChat: 'گفتگوی اتاق',
    chatPlaceholder: 'پیام کوتاه بنویسید...',
    sendChat: 'ارسال',
    noChatMessages: 'هنوز پیامی نیست.',
    rankingsTitle: 'جدول رده‌بندی برترین بازیکنان جهان',
    rankingsSubtitle: 'بروزرسانی زنده بر اساس فرمول رسمی Elo (K=32) پس از هر بازی کامل.',
    onlineNowStat: 'اکنون آنلاین',
    countriesStat: 'کشورهای فعال',
    gamesStat: 'بازی‌های تکمیل‌شده',
    rankCol: '#',
    playerCol: 'بازیکن',
    platformCol: 'پلتفرم',
    countryCol: 'کشور',
    eloCol: 'Elo',
    bestEloCol: 'بهترین Elo',
    wdlCol: 'ب / م / خ',
    streakCol: 'نوار برد',
    noRankingsYet: 'هنوز بازی رتبه‌بندی‌شده‌ای تمام نشده است — نفر اول باشید!',
    youBadge: 'شما',
    whiteWon: 'پیروزی سفید (1-0)',
    blackWon: 'پیروزی سیاه (0-1)',
    drawResult: 'تساوی (½-½)',
    offlineNotice: 'سرور در دسترس نیست. اتصال اینترنت خود را بررسی کرده و دوباره تلاش کنید.',
    emptySeat: 'در انتظار بازیکن...',
    reconnectBtn: 'بررسی اتصال',
    cloudConnectedLabel: 'متصل',
    cloudSignInBtn: 'ورود با ایمیل',
    cloudSigningIn: 'در حال ورود...',
    cloudSignOutBtn: 'خروج',
    cloudModeActiveDesc: '',
    cloudModePromptDesc: '',
    cloudQuotaError: 'سهمیه سرور موقتاً پر شده است. کمی بعد تلاش کنید.',
    cloudAuthRequiredNotice: 'برای ساخت یا ورود به اتاق‌های زنده با ایمیل وارد شوید.',
    cloudRoomNotFound: 'اتاق یافت نشد یا بسته شده است.',
    cloudSyncBtn: 'بروزرسانی',
    cloudSyncedLabel: 'همگام‌سازی شد',
    multiCloudTitle: '',
    multiCloudProbeBtn: '',
    multiCloudProbing: '',
    multiCloudConfigBtn: '',
    multiCloudRoutingLabel: '',
    multiCloudAuto: '',
    multiCloudPrimary: '',
    multiCloudGcp: '',
    multiCloudSaveNodes: '',
    multiCloudSaved: '',
    multiCloudResetDefault: '',
    multiCloudNotConfigured: '',
    multiCloudOnline: '',
    multiCloudUnreachable: '',
    matchLockBadge: 'قفل بازی جوانمردانه',
    matchLockTitle: 'خروج در حین بازی ممکن نیست',
    matchLockDesc: 'برای حفظ عدالت بازی، خروج از صفحه در طول مسابقه زنده مجاز نیست. خروج به‌منزله باخت محسوب می‌شود.',
    matchLockSignOutDesc: 'در میانه یک بازی فعال هستید! خروج اکنون باعث ثبت باخت فوری می‌شود.',
    matchLockStayBtn: 'ماندن و ادامه بازی',
    matchLockForfeitLeaveBtn: 'تسلیم و خروج',
    matchLockForfeitSignOutBtn: 'تسلیم و خروج از حساب',
    matchLockProcessing: 'در حال پایان دادن به بازی...',
    clockFirebaseLabel: 'ساعت همگام',
    clockSystemLabel: 'ساعت تمرین (زمان سیستم)',
    clockLowTime: 'زمان کم',
    clockTimeOut: 'اتمام وقت',
    clockStart: 'شروع',
    clockPause: 'توقف',
    clockReset: 'بازنشانی',
    clockSoundOn: 'بی‌صدا کردن هشدار زمان',
    clockSoundOff: 'فعال کردن هشدار زمان',
    endReasons: {
      checkmate: 'کیش و مات',
      stalemate: 'پات (بن‌بست)',
      threefold: 'تکرار سه‌گانه',
      insufficient: 'مهره ناکافی',
      draw_agreement: 'توافق بر تساوی',
      fivefold_or_fifty: 'قانون ۵۰ حرکت',
      resignation: 'تسلیم',
      timeout: 'اتمام وقت',
      abandoned: 'قطع اتصال حریف',
    },
  },
};

function getInitialStoredName(fallbackPrefix: string): string {
  try {
    const stored = globalThis.localStorage?.getItem(PLAYER_NAME_KEY);
    if (stored && stored.trim().length >= 2) return stored.trim().slice(0, 24);
  } catch {
    // ignore
  }
  return fallbackPrefix;
}

function getInitialStoredCountry(): string {
  try {
    const stored = globalThis.localStorage?.getItem(PLAYER_COUNTRY_KEY);
    if (stored) return getCountryByCode(stored).code;
  } catch {
    // ignore
  }
  return 'DZ';
}

function formatClock(ms: number): string {
  const safeMs = Math.max(0, Math.floor(ms));
  const totalSeconds = Math.ceil(safeMs / 1000);
  const mins = Math.floor(totalSeconds / 60);
  const secs = totalSeconds % 60;
  return `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
}

const ACTIVE_MATCH_SESSION_KEY_PREFIX = 'cvsu_active_cloud_match_v1_';

function formatJoinFailureBanner(
  reason: CloudJoinFailureReason | undefined,
  language: SupportedLanguage,
  fallback: string
): string {
  switch (reason) {
    case 'room_full_or_started':
      switch (language) {
        case 'ar':
          return 'الغرفة ممتلئة بالفعل أو بدأت المباراة بين لاعبين آخرين.';
        case 'fr':
          return 'Cette salle est déjà complète ou la partie a commencé.';
        case 'ru':
          return 'Комната уже заполнена или партия уже началась.';
        case 'zh':
          return '该房间已满或对局已开始。';
        default:
          return 'This room is already full or the match has started.';
      }
    case 'room_finished':
      switch (language) {
        case 'ar':
          return 'انتهت المباراة في هذه الغرفة بالفعل.';
        case 'fr':
          return 'La partie dans cette salle est déjà terminée.';
        case 'ru':
          return 'Партия в этой комнате уже завершена.';
        case 'zh':
          return '该房间的对局已结束。';
        default:
          return 'The match in this room has already finished.';
      }
    case 'private_restricted':
      switch (language) {
        case 'ar':
          return 'هذه غرفة خاصة — يُرجى استخدام رمز الدعوة المكون من 6 أحرف للانضمام.';
        case 'fr':
          return 'Salle privée — utilisez le code d’invitation à 6 caractères pour rejoindre.';
        case 'ru':
          return 'Это приватная комната — используйте 6-значный код приглашения.';
        case 'zh':
          return '这是私密房间，请使用 6 位邀请码加入。';
        default:
          return 'This is a private room — please join with the 6-character invite code.';
      }
    default:
      return fallback;
  }
}

function PlatformIcon({ platform, className = 'w-3.5 h-3.5' }: { platform: ClientPlatform; className?: string }) {
  if (platform === 'android') {
    return <Smartphone className={className} />;
  }
  return <Globe2 className={className} />;
}

export const OnlinePlayPage: React.FC<OnlinePlayPageProps> = ({
  externalServerUrl,
  externalServerId,
  onUpdateExternalServerUrl,
  onBackToMain,
  onLiveMatchLockChange,
  blockedNavigationRequest,
  onConfirmLeaveToTab,
}) => {
  const { language, meta } = useLanguage();
  const copy = COPY_BY_LANG[language] ?? COPY_BY_LANG.en;
  const {
    user,
    authReady,
    cloudReachable,
    authBusy,
    authError,
    authErrorInfo,
    enrolledMfaFactors,
    signInAsGuest,
    signOut,
    clearAuthError,
    recheckCloudConnection,
    updateAccountDisplayName,
  } = useFirebase();

  const tabSessionId = useMemo(() => getClientTabSessionId(), []);
  const guestPlayerId = useMemo(() => getGuestPlayerId(), []);
  const wsServerAvailable = Boolean(buildWebSocketUrl('/ws/online-chess', externalServerUrl));

  const isNetworkOnline = useOnlineStatus();

  const isRegisteredAccount = Boolean(user && !user.isAnonymous);
  const activePlayerId = user?.uid ?? guestPlayerId;
  const isGuestSession = !isRegisteredAccount;
  const [clientPlatform] = useState<ClientPlatform>(() => detectClientPlatform());
  const inlineLabels = INLINE_ONLINE_LABELS[language] ?? INLINE_ONLINE_LABELS.en;
  const [displayName, setDisplayName] = useState<string>(() =>
    getInitialStoredName(inlineLabels.defaultName)
  );
  const activePlayerIdentity = useMemo(
    () => ({
      uid: activePlayerId,
      displayName: user?.displayName || displayName,
    }),
    [activePlayerId, displayName, user?.displayName]
  );
  const [countryCode, setCountryCode] = useState<string>(() => getInitialStoredCountry());
  const [profileSavedToast, setProfileSavedToast] = useState(false);
  const [isProfileCollapsed, setIsProfileCollapsed] = useState(false);
  const [isSavingProfile, setIsSavingProfile] = useState(false);

  const [viewTab, setViewTab] = useState<'arena' | 'rankings'>('arena');
  const [connStatus, setConnStatus] = useState<'connecting' | 'connected' | 'reconnecting'>(() => {
    if (typeof navigator !== 'undefined' && navigator.onLine === false) return 'reconnecting';
    return 'connected';
  });
  const [firebaseReachable, setFirebaseReachable] = useState<boolean | null>(null);
  const [errorBanner, setErrorBanner] = useState<string | null>(null);
  const arenaBoardRef = useRef<HTMLDivElement | null>(null);
  const cloudReachableRef = useRef<boolean>(cloudReachable);
  cloudReachableRef.current = cloudReachable;
  const firebaseReachableRef = useRef<boolean | null>(firebaseReachable);
  firebaseReachableRef.current = firebaseReachable;

  const scrollToWaitingOrMatchArena = useCallback(() => {
    if (typeof window === 'undefined') return;
    globalThis.requestAnimationFrame(() => {
      arenaBoardRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' });
    });
  }, []);

  // Real-Time Server WebSocket state (instant guest & signed-in play without forced login)
  const wsClientRef = useRef<OnlineChessWsClient | null>(null);
  const [wsConnected, setWsConnected] = useState<boolean>(false);
  const [wsBootSettled, setWsBootSettled] = useState<boolean>(() => !wsServerAvailable);
  const [wsSelfProfile, setWsSelfProfile] = useState<OnlinePlayerProfile | null>(null);
  const [wsRooms, setWsRooms] = useState<OnlineRoomSummary[]>([]);
  const [wsLeaderboard, setWsLeaderboard] = useState<OnlineLeaderboardSnapshot | null>(null);
  const [wsActiveRoom, setWsActiveRoom] = useState<OnlineRoomState | null>(null);
  const [wsMatchmakingStatus, setWsMatchmakingStatus] = useState<OnlineMatchmakingStatus | null>(null);
  const [wsOptimisticPatch, setWsOptimisticPatch] = useState<{
    roomId: string;
    baseMovesLen: number;
    fen: string;
    turn: 'w' | 'b';
    lastMove: { from: string; to: string; san: string; uci: string };
    moves: OnlineRoomState['moves'];
  } | null>(null);

  useEffect(() => {
    if (!wsServerAvailable || !isNetworkOnline) {
      setWsBootSettled(true);
      return;
    }
    setWsBootSettled(false);
    const timer = globalThis.setTimeout(() => {
      setWsBootSettled(true);
    }, 1200);
    return () => {
      globalThis.clearTimeout(timer);
    };
  }, [wsServerAvailable, isNetworkOnline]);

  // Firebase Cloud fallback state (used for signed-in accounts when WS server is unavailable)
  const [activeCloudMatchId, setActiveCloudMatchId] = useState<string | null>(null);
  const [isMatchChatOpen, setIsMatchChatOpen] = useState<boolean>(false);
  const [unreadMatchChatCount, setUnreadMatchChatCount] = useState<number>(0);
  // Keep an active Firestore match locked to its live onSnapshot listener even if WS reconnects in background
  const activeCloudMatchIdRef = useRef<string | null>(null);
  activeCloudMatchIdRef.current = activeCloudMatchId;
  const hasActiveCloudMatch = Boolean(activeCloudMatchId) && !wsActiveRoom;
  const activeWsExclusiveRoomId =
    wsActiveRoom && wsActiveRoom.status !== 'finished' ? wsActiveRoom.roomId : null;
  const exclusiveLiveRoomId = hasActiveCloudMatch ? activeCloudMatchId : activeWsExclusiveRoomId;
  const exclusiveLiveRoomIdRef = useRef<string | null>(null);
  exclusiveLiveRoomIdRef.current = exclusiveLiveRoomId;

  useEffect(() => {
    setExclusiveLiveRoomId(exclusiveLiveRoomId);
  }, [exclusiveLiveRoomId]);

  useEffect(() => {
    return () => {
      setExclusiveLiveRoomId(null);
    };
  }, []);

  useEffect(() => {
    wsClientRef.current?.setExclusiveRoomId(activeWsExclusiveRoomId);
  }, [activeWsExclusiveRoomId]);

  const isCloudMode =
    authReady &&
    Boolean(user) &&
    ((!wsConnected && (wsBootSettled || !wsServerAvailable)) || hasActiveCloudMatch);
  const cloudLiveStore = useMemo(
    () => ({
      rankings: new MutableLiveData<OnlinePlayerProfile[]>([], areCloudRankingsEqual),
      queueTickets: new MutableLiveData<CloudQueueTicket[]>([], areCloudQueueTicketsEqual),
      rooms: new MutableLiveData<OnlineRoomSummary[]>([], areCloudRoomSummariesEqual),
      activeMatch: new MutableLiveData<FirestoreMatchDoc | null>(null, areCloudMatchDocsEqual),
      chat: new MutableLiveData<OnlineRoomChatMessage[]>([], areCloudChatMessagesEqual),
    }),
    []
  );
  useEffect(() => {
    return () => {
      cloudLiveStore.rankings.clear();
      cloudLiveStore.queueTickets.clear();
      cloudLiveStore.rooms.clear();
      cloudLiveStore.activeMatch.clear();
      cloudLiveStore.chat.clear();
    };
  }, [cloudLiveStore]);
  const [cloudSelfProfile, setCloudSelfProfile] = useState<OnlinePlayerProfile | null>(null);
  const cloudRankings = useLiveData(cloudLiveStore.rankings);
  const cloudQueueTickets = useLiveData(cloudLiveStore.queueTickets);
  const cloudRooms = useLiveData(cloudLiveStore.rooms);
  const activeCloudMatchDoc = useLiveData(cloudLiveStore.activeMatch);
  const cloudChat = useLiveData(cloudLiveStore.chat);
  const setCloudRankings = cloudLiveStore.rankings.setValue;
  const setCloudQueueTickets = cloudLiveStore.queueTickets.setValue;
  const setCloudRooms = cloudLiveStore.rooms.setValue;
  const setActiveCloudMatchDoc = cloudLiveStore.activeMatch.setValue;
  const setCloudChat = cloudLiveStore.chat.setValue;
  const [optimisticMatchPatch, setOptimisticMatchPatch] = useState<{
    matchId: string;
    baseMoveCount: number;
    fen: string;
    turn: 'w' | 'b';
    lastMoveFrom: string;
    lastMoveTo: string;
    lastMoveSan: string;
    movesSan: string[];
  } | null>(null);
  const [cloudSearchStartedAt, setCloudSearchStartedAt] = useState<number | null>(null);
  const [cloudMatchSweepTick, setCloudMatchSweepTick] = useState<number>(0);
  const claimingQueueRef = useRef<boolean>(false);
  const isStartingSearchRef = useRef<boolean>(false);
  const isCloudSearchingRef = useRef<boolean>(false);
  const submittingMoveRef = useRef<boolean>(false);
  const committedRatingMatchIdsRef = useRef<Set<string>>(new Set());
  const scheduledCleanupMatchIdsRef = useRef<Set<string>>(new Set());
  const lastObservedMatchRef = useRef<FirestoreMatchDoc | null>(null);
  const restoredSessionUidRef = useRef<string | null>(null);
  const restoredSessionSettledRef = useRef<boolean>(false);
  const [showAuthModal, setShowAuthModal] = useState<boolean>(false);
  const [showTwoFactorModal, setShowTwoFactorModal] = useState<boolean>(false);
  const [finishedRoomSummary, setFinishedRoomSummary] = useState<{
    matchId: string;
    title: string;
    winner: '' | 'w' | 'b' | 'draw';
    endReason: OnlineGameEndReason | '';
    whiteName: string;
    blackName: string;
  } | null>(null);

  // Background routing state (internal only, not displayed in UI)
  const [multiCloudConfig, setMultiCloudConfig] = useState<MultiCloudConfig>(() =>
    getStoredMultiCloudConfig()
  );
  const [resolvedMultiCloudUrl, setResolvedMultiCloudUrl] = useState<string>(
    externalServerUrl || DEFAULT_FIREBASE_PROJECT_URL
  );
  const [copiedDomainHint, setCopiedDomainHint] = useState<boolean>(false);
  const [pendingExitAction, setPendingExitAction] = useState<
    | { type: 'leave_room' }
    | { type: 'leave_to_tab'; targetTab: OnlineWorkspaceTabTarget }
    | { type: 'sign_out' }
    | { type: 'switch_subtab'; targetSubTab: 'rankings' }
    | null
  >(null);
  const [exitActionBusy, setExitActionBusy] = useState<boolean>(false);

  // Large board warm-up interactive state (usable immediately before entering a room)
  const warmupChessRef = useRef<Chess>(new Chess());
  const [warmupFen, setWarmupFen] = useState<string>(() => new Chess().fen());
  const [warmupLastMove, setWarmupLastMove] = useState<{ from: string; to: string } | null>(null);
  const [warmupMoves, setWarmupMoves] = useState<string[]>([]);
  const [warmupOrientation, setWarmupOrientation] = useState<'white' | 'black'>('white');
  const [arenaWinProbWhite, setArenaWinProbWhite] = useState<number>(50);
  const [warmupWinProbWhite, setWarmupWinProbWhite] = useState<number>(50);
  const arenaEvalSeqRef = useRef<number>(0);
  const warmupEvalSeqRef = useRef<number>(0);

  // Auto-matchmaking controls
  const [searchTimeControl, setSearchTimeControl] = useState<OnlineTimeControlId>('5+0');
  const [searchTargetPlatform, setSearchTargetPlatform] = useState<PlatformFilter>('all');
  const [searchTargetCountry, setSearchTargetCountry] = useState<string>('ALL');

  // Create room form state
  const [roomTitleInput, setRoomTitleInput] = useState('');
  const [selectedTimeControl, setSelectedTimeControl] = useState<OnlineTimeControlId>('5+0');
  const [preferredSide, setPreferredSide] = useState<'random' | 'w' | 'b'>('random');
  const [isPrivateRoom, setIsPrivateRoom] = useState(false);
  const [isCreatingRoom, setIsCreatingRoom] = useState(false);
  const [isJoiningRoom, setIsJoiningRoom] = useState(false);

  // Join by code & filters
  const [pendingInviteCode, setPendingInviteCode] = useState<string | null>(() => {
    if (typeof window === 'undefined') return null;
    const raw = new URLSearchParams(window.location.search).get('room') ?? '';
    const norm = extractNormalizedRoomCode(raw);
    return /^[A-Z0-9]{6}$/.test(norm) ? norm : null;
  });
  const [joinCodeInput, setJoinCodeInput] = useState(() => {
    if (typeof window === 'undefined') return '';
    const raw = new URLSearchParams(window.location.search).get('room') ?? '';
    const norm = extractNormalizedRoomCode(raw);
    return /^[A-Z0-9]{4,8}$/.test(norm) ? norm : '';
  });
  const [lobbyCountryFilter, setLobbyCountryFilter] = useState<string>('ALL');
  const [lobbyTimeFilter, setLobbyTimeFilter] = useState<string>('ALL');
  const [rankingsCountryFilter, setRankingsCountryFilter] = useState<string>('ALL');

  // Room interaction state
  const [copiedCode, setCopiedCode] = useState(false);
  const [copiedInviteLink, setCopiedInviteLink] = useState(false);
  const [confirmingResign, setConfirmingResign] = useState(false);
  const [nowMs, setNowMs] = useState(() => Date.now());
  const [clockSoundEnabled, setClockSoundEnabled] = useState<boolean>(true);
  const liveClockAlertRef = useRef<{ matchId: string; w: number; b: number; flagged: boolean }>({
    matchId: '',
    w: 999,
    b: 999,
    flagged: false,
  });
  const claimedTimeoutMatchIdRef = useRef<string | null>(null);
  const lastTimeoutAttemptMsRef = useRef<number>(0);

  const [warmupClockEnabled, setWarmupClockEnabled] = useState<boolean>(false);
  const warmupChessClock = useSystemDualChessClock({
    turn: warmupChessRef.current.turn(),
    positionKey: warmupFen,
    isGameOver: warmupChessRef.current.isGameOver(),
    defaultPresetId: '5+0',
    autoStartOnMove: warmupClockEnabled,
  });

  const warmupClockRunning = warmupChessClock.isRunning;
  const pauseWarmupClock = warmupChessClock.pauseClock;
  useEffect(() => {
    if (!warmupClockEnabled && warmupClockRunning) {
      pauseWarmupClock();
    }
  }, [warmupClockEnabled, warmupClockRunning, pauseWarmupClock]);

  const profileDraftRef = useRef({
    name: displayName,
    country: countryCode,
    platform: clientPlatform,
  });

  const formatCloudError = useCallback(
    (err: unknown): string => {
      const details = extractCloudErrorDetails(err);
      console.error('[OnlinePlay Error]', {
        code: details.code || 'unknown',
        httpStatus: details.httpStatus,
        operationType: details.operationType,
        path: details.path,
        isTimeout: details.isTimeout,
        message: details.message,
      });
      if (details.isQuota) {
        return copy.cloudQuotaError;
      }
      if (details.code === 'CHESS_NOT_YOUR_TURN' || details.code === 'NOT_YOUR_TURN') {
        return inlineLabels.notYourTurn;
      }
      if (details.code === 'ILLEGAL_MOVE') {
        return inlineLabels.illegalMove;
      }
      if (details.isAuth) {
        return copy.cloudAuthRequiredNotice;
      }
      const diagTag = details.httpStatus
        ? `HTTP ${details.httpStatus}`
        : details.code
        ? details.code
        : details.isTimeout
        ? 'timeout'
        : '';
      return diagTag ? `${copy.offlineNotice} [${diagTag}]` : copy.offlineNotice;
    },
    [copy.cloudAuthRequiredNotice, copy.cloudQuotaError, copy.offlineNotice, inlineLabels.illegalMove, inlineLabels.notYourTurn]
  );

  const formatCloudErrorRef = useRef(formatCloudError);
  formatCloudErrorRef.current = formatCloudError;
  const offlineNoticeRef = useRef(copy.offlineNotice);
  offlineNoticeRef.current = copy.offlineNotice;
  const cloudRoomNotFoundRef = useRef(copy.cloudRoomNotFound);
  cloudRoomNotFoundRef.current = copy.cloudRoomNotFound;
  const languageRef = useRef(language);
  languageRef.current = language;
  const userDisplayNameRef = useRef(user?.displayName ?? null);
  userDisplayNameRef.current = user?.displayName ?? null;
  const activePlayerIdRef = useRef(activePlayerId);
  activePlayerIdRef.current = activePlayerId;

  useEffect(() => {
    if (!authError) return;
    const code = authErrorInfo?.code;
    if (code === 'auth/unauthorized-domain') {
      setErrorBanner(
        inlineLabels.authErrors.unauthorizedDomain(authErrorInfo?.hostname || resolveLiveAppHostname())
      );
    } else if (code === 'auth/mobile-bridge-unconfigured') {
      setErrorBanner(inlineLabels.authErrors.mobileBridgeUnconfigured);
    } else if (code === 'auth/mobile-bridge-unreachable') {
      setErrorBanner(inlineLabels.authErrors.mobileBridgeUnreachable);
    } else if (code === 'auth/popup-closed-by-user') {
      setErrorBanner(inlineLabels.authErrors.popupClosed);
    } else if (code === 'auth/popup-blocked') {
      setErrorBanner(inlineLabels.authErrors.popupBlocked);
    } else if (code === 'auth/network-request-failed') {
      setErrorBanner(inlineLabels.authErrors.networkFailed);
    } else if (code === 'auth/session-already-active') {
      setErrorBanner(inlineLabels.authErrors.sessionAlreadyActive);
    } else {
      setErrorBanner(authError);
    }
  }, [authError, authErrorInfo, inlineLabels]);

  useEffect(() => {
    profileDraftRef.current = {
      name: displayName,
      country: countryCode,
      platform: clientPlatform,
    };
  }, [clientPlatform, countryCode, displayName]);

  // Sync default displayName and country from signed-in account / cloud ranking profile when local name is missing or generic
  useEffect(() => {
    if (!isCloudMode || !user) return;
    const cloudName = cloudSelfProfile?.name?.trim().slice(0, 24) || '';
    const authName = user.displayName?.trim().slice(0, 24) || '';
    const preferredName = cloudName || authName;
    if (preferredName) {
      try {
        const stored = globalThis.localStorage?.getItem(PLAYER_NAME_KEY)?.trim() ?? '';
        if (!stored || stored === 'Player' || stored === 'لاعب شطرنج' || stored === 'GrandPlayer') {
          setDisplayName(preferredName);
        }
      } catch {
        setDisplayName((prev) => preferredName || prev);
      }
    }
    if (cloudSelfProfile?.country) {
      try {
        const storedCountry = globalThis.localStorage?.getItem(PLAYER_COUNTRY_KEY)?.trim() ?? '';
        if (!storedCountry) {
          setCountryCode(cloudSelfProfile.country);
        }
      } catch {
        // ignore
      }
    }
  }, [cloudSelfProfile?.country, cloudSelfProfile?.name, isCloudMode, user]);

  // Real-Time WebSocket Multiplayer Connection (Guests + Signed-In Users)
  const wsActiveRoomRef = useRef<OnlineRoomState | null>(null);
  wsActiveRoomRef.current = wsActiveRoom;

  useEffect(() => {
    // Close background WebSocket completely whenever an exclusive Firestore cloud match room is open
    if (!authReady || !wsServerAvailable || !isNetworkOnline || hasActiveCloudMatch) {
      setWsConnected(false);
      return;
    }

    const identityName =
      user?.displayName?.trim().slice(0, 24) ||
      profileDraftRef.current.name.trim().slice(0, 24) ||
      (languageRef.current === 'ar' ? 'لاعب شطرنج' : 'GrandPlayer');

    const wsPlayerId = isRegisteredAccount && user ? user.uid : guestPlayerId;
    const client = new OnlineChessWsClient(
      externalServerUrl,
      externalServerId,
      {
        playerId: wsPlayerId,
        sessionId: tabSessionId,
        name: identityName,
        country: profileDraftRef.current.country,
        platform: profileDraftRef.current.platform,
        getFirebaseToken:
          isRegisteredAccount && user
            ? async () => (await auth.currentUser?.getIdToken().catch(() => null)) ?? null
            : undefined,
      },
      {
        onStatusChange: (status: 'connecting' | 'connected' | 'reconnecting' | 'disconnected') => {
          if (status === 'connected') {
            setWsBootSettled(true);
            setWsConnected(true);
            setConnStatus('connected');
            setErrorBanner((prev) =>
              prev && prev.startsWith(offlineNoticeRef.current) ? null : prev
            );
          } else if (status === 'reconnecting' || status === 'connecting') {
            if (!cloudReachableRef.current && firebaseReachableRef.current !== true) {
              setConnStatus(status);
            }
          } else {
            setWsBootSettled(true);
            setWsConnected(false);
            if (cloudReachableRef.current || firebaseReachableRef.current === true) {
              setConnStatus('connected');
            }
          }
        },
        onWelcome: (frame: Extract<OnlineWsServerFrame, { type: 'welcome' }>) => {
          const lockedRoomId =
            wsActiveRoomRef.current && wsActiveRoomRef.current.status !== 'finished'
              ? wsActiveRoomRef.current.roomId
              : null;
          setWsBootSettled(true);
          setWsConnected(true);
          setConnStatus('connected');
          if (!lockedRoomId && (!frame.activeRoom || frame.activeRoom.status === 'finished')) {
            setWsSelfProfile(frame.selfProfile);
            setWsRooms(frame.rooms);
            setWsLeaderboard(frame.leaderboard);
            setWsMatchmakingStatus(frame.matchmaking);
          }
          if (frame.activeRoom) {
            if (!lockedRoomId || frame.activeRoom.roomId === lockedRoomId) {
              setWsActiveRoom(frame.activeRoom);
              setViewTab('arena');
            }
          } else if (wsActiveRoomRef.current?.status !== 'finished') {
            setWsActiveRoom(null);
          }
        },
        onProfileUpdated: (profile: OnlinePlayerProfile) => {
          if (wsActiveRoomRef.current && wsActiveRoomRef.current.status !== 'finished') return;
          setWsSelfProfile(profile);
        },
        onRoomState: (room: OnlineRoomState) => {
          const prevRoom = wsActiveRoomRef.current;
          if (prevRoom && prevRoom.status !== 'finished' && prevRoom.roomId !== room.roomId) {
            return;
          }
          if (
            prevRoom &&
            prevRoom.roomId === room.roomId &&
            prevRoom.status === 'playing' &&
            room.status === 'playing' &&
            room.moves.length < prevRoom.moves.length
          ) {
            return;
          }
          setWsActiveRoom(room);
          setWsOptimisticPatch((prev) =>
            prev && prev.roomId === room.roomId && room.moves.length <= prev.baseMovesLen
              ? prev
              : null
          );
          if (room.status === 'finished') {
            setConfirmingResign(false);
            setFinishedRoomSummary({
              matchId: room.roomId,
              title: room.title,
              winner: room.winner ?? '',
              endReason: room.endReason ?? '',
              whiteName: room.white?.name || 'White',
              blackName: room.black?.name || 'Black',
            });
          } else {
            setFinishedRoomSummary(null);
            if (room.status === 'waiting') {
              setViewTab('arena');
              scrollToWaitingOrMatchArena();
            }
          }
        },
        onRoomClosed: (roomId: string) => {
          const prevRoom = wsActiveRoomRef.current;
          if (prevRoom && prevRoom.status !== 'finished' && prevRoom.roomId !== roomId) {
            return;
          }
          setWsOptimisticPatch(null);
          setConfirmingResign(false);
          setWsActiveRoom((prev) => {
            if (!prev || prev.roomId !== roomId) return prev;
            return prev.status === 'finished' ? prev : null;
          });
        },
        onMatchFound: (room: OnlineRoomState) => {
          const prevRoom = wsActiveRoomRef.current;
          if (prevRoom && prevRoom.status !== 'finished' && prevRoom.roomId !== room.roomId) {
            return;
          }
          setWsActiveRoom(room);
          setWsOptimisticPatch(null);
          setFinishedRoomSummary(null);
          setConfirmingResign(false);
          setViewTab('arena');
          scrollToWaitingOrMatchArena();
        },
        onLobbyUpdate: (rooms: OnlineRoomSummary[]) => {
          if (wsActiveRoomRef.current && wsActiveRoomRef.current.status !== 'finished') return;
          setWsRooms(rooms);
        },
        onLeaderboardUpdate: (leaderboard: OnlineLeaderboardSnapshot) => {
          if (wsActiveRoomRef.current && wsActiveRoomRef.current.status !== 'finished') return;
          setWsLeaderboard(leaderboard);
        },
        onMatchmakingStatus: (status: OnlineMatchmakingStatus) => {
          if (wsActiveRoomRef.current && wsActiveRoomRef.current.status !== 'finished') return;
          setWsMatchmakingStatus(status);
        },
        onServerError: (err: { code: string; message: string; roomId?: string }) => {
          const prevRoom = wsActiveRoomRef.current;
          if (
            prevRoom &&
            prevRoom.status !== 'finished' &&
            err.roomId &&
            err.roomId !== prevRoom.roomId
          ) {
            return;
          }
          setErrorBanner(err.message);
        },
        onSessionConflict: (msg: string) => {
          setWsConnected(false);
          setErrorBanner(msg);
          if (isRegisteredAccount) {
            void signOut().catch(() => undefined);
          }
        },
      }
    );

    wsClientRef.current = client;
    client.connect();

    return () => {
      if (wsClientRef.current === client) {
        wsClientRef.current = null;
      }
      client.dispose(true);
      setWsConnected(false);
      setWsActiveRoom(null);
      setWsOptimisticPatch(null);
      setWsMatchmakingStatus(null);
    };
  }, [
    authReady,
    externalServerId,
    externalServerUrl,
    guestPlayerId,
    hasActiveCloudMatch,
    isNetworkOnline,
    isRegisteredAccount,
    scrollToWaitingOrMatchArena,
    signOut,
    tabSessionId,
    user,
    wsServerAvailable,
  ]);

  const hasOpenCloudMatchRoom = Boolean(activeCloudMatchId || activeWsExclusiveRoomId);

  // Public leaderboard listener (paused during an active match room to save bandwidth; backed by persistent cache)
  useEffect(() => {
    if (!isCloudMode) {
      setCloudRankings([]);
      return;
    }
    if (hasOpenCloudMatchRoom) {
      return;
    }

    setConnStatus('connected');
    setErrorBanner(null);

    let cancelled = false;
    const syncCallbacks = {
      onReconnecting: () => {
        if (!cancelled) {
          setConnStatus('reconnecting');
        }
      },
      onRecovered: () => {
        if (!cancelled) {
          setConnStatus('connected');
          setErrorBanner((prev) =>
            prev && prev.startsWith(offlineNoticeRef.current) ? null : prev
          );
        }
      },
    };

    const handleListenerError = (err: Error) => {
      if (cancelled) return;
      setConnStatus('reconnecting');
      setErrorBanner(formatCloudErrorRef.current(err));
    };

    const onLeaderboardDataChange = (profiles: OnlinePlayerProfile[]) => {
      if (cancelled) return;
      if (typeof navigator === 'undefined' || navigator.onLine !== false) {
        setConnStatus('connected');
      }
      cloudLiveStore.rankings.onDataChange(profiles);
      const currentUid = activePlayerIdRef.current;
      if (currentUid) {
        const mine = profiles.find((p) => p.playerId === currentUid);
        if (mine) {
          setCloudSelfProfile((prev) =>
            prev &&
            prev.playerId === mine.playerId &&
            prev.name === mine.name &&
            prev.country === mine.country &&
            prev.elo === mine.elo &&
            prev.gamesPlayed === mine.gamesPlayed &&
            prev.wins === mine.wins &&
            prev.losses === mine.losses &&
            prev.draws === mine.draws &&
            prev.updatedAt === mine.updatedAt
              ? prev
              : mine
          );
        }
      }
    };

    const unsubLeaderboard = subscribeCloudLeaderboard(
      onLeaderboardDataChange,
      handleListenerError,
      syncCallbacks
    );

    return () => {
      cancelled = true;
      unsubLeaderboard();
    };
  }, [cloudLiveStore, hasOpenCloudMatchRoom, isCloudMode, setCloudRankings]);

  // Public open-rooms listener (only active in the Arena lobby when not inside a live match)
  useEffect(() => {
    if (!isCloudMode) {
      setCloudRooms([]);
      return;
    }
    if (hasOpenCloudMatchRoom || viewTab !== 'arena') {
      return;
    }

    let cancelled = false;
    const syncCallbacks = {
      onReconnecting: () => {
        if (!cancelled) {
          setConnStatus('reconnecting');
        }
      },
      onRecovered: () => {
        if (!cancelled) {
          setConnStatus('connected');
          setErrorBanner((prev) =>
            prev && prev.startsWith(offlineNoticeRef.current) ? null : prev
          );
        }
      },
    };

    const handleListenerError = (err: Error) => {
      if (cancelled) return;
      setConnStatus('reconnecting');
      setErrorBanner(formatCloudErrorRef.current(err));
    };

    const onRoomsDataChange = (openRooms: OnlineRoomSummary[]) => {
      if (cancelled) return;
      cloudLiveStore.rooms.onDataChange(openRooms);
    };

    const unsubMatches = subscribeCloudPublicMatches(
      onRoomsDataChange,
      handleListenerError,
      syncCallbacks,
      {
        onObservedRawDocs: (rawDocs, fromCache) => {
          if (
            cancelled ||
            fromCache ||
            !restoredSessionSettledRef.current ||
            activeCloudMatchIdRef.current ||
            exclusiveLiveRoomIdRef.current
          ) {
            return;
          }
          const uid = activePlayerIdRef.current;
          if (!uid) return;
          void reconcileOwnStaleCloudMatches(rawDocs, uid, activeCloudMatchIdRef.current);
        },
      }
    );

    return () => {
      cancelled = true;
      unsubMatches();
    };
  }, [cloudLiveStore, hasOpenCloudMatchRoom, isCloudMode, setCloudRooms, viewTab]);

  // Signed-in Firebase Cloud session bootstrap (runs once per sign-in instead of every room/tab switch)
  useEffect(() => {
    if (!isCloudMode || !activePlayerId) {
      setCloudSelfProfile(null);
      setCloudQueueTickets([]);
      setActiveCloudMatchId(null);
      setActiveCloudMatchDoc(null);
      setOptimisticMatchPatch(null);
      setCloudChat([]);
      setCloudSearchStartedAt(null);
      return;
    }

    let cancelled = false;
    void ensureCloudRankingProfile(
      {
        uid: activePlayerId,
        displayName: userDisplayNameRef.current || profileDraftRef.current.name,
      },
      profileDraftRef.current.name,
      profileDraftRef.current.country,
      profileDraftRef.current.platform
    )
      .then((profile) => {
        if (!cancelled) {
          setCloudSelfProfile(profile);
        }
        if (
          !cancelled &&
          restoredSessionSettledRef.current &&
          !exclusiveLiveRoomIdRef.current
        ) {
          void cleanupOwnLingeringCloudMatches(activePlayerId, activeCloudMatchIdRef.current);
        }
      })
      .catch((err) => {
        if (!cancelled) {
          setErrorBanner(formatCloudErrorRef.current(err));
        }
      });

    return () => {
      cancelled = true;
    };
  }, [
    activePlayerId,
    isCloudMode,
    setActiveCloudMatchDoc,
    setCloudChat,
    setCloudQueueTickets,
  ]);

  // Matchmaking queue listener (paused immediately while inside a match room or viewing rankings)
  useEffect(() => {
    if (!isCloudMode || !activePlayerId || hasOpenCloudMatchRoom || viewTab !== 'arena') {
      if (hasOpenCloudMatchRoom) {
        setCloudQueueTickets([]);
        setCloudSearchStartedAt(null);
      }
      return;
    }

    let cancelled = false;
    const syncCallbacks = {
      onReconnecting: () => {
        if (!cancelled) {
          setConnStatus('reconnecting');
        }
      },
      onRecovered: () => {
        if (!cancelled) {
          setConnStatus('connected');
          setErrorBanner((prev) =>
            prev && prev.startsWith(offlineNoticeRef.current) ? null : prev
          );
        }
      },
    };

    const handleListenerError = (err: Error) => {
      if (cancelled) return;
      setConnStatus('reconnecting');
      setErrorBanner(formatCloudErrorRef.current(err));
    };

    const onQueueDataChange = (tickets: CloudQueueTicket[]) => {
      if (cancelled) return;
      cloudLiveStore.queueTickets.onDataChange(tickets);
    };

    const unsubQueue = subscribeCloudQueue(
      onQueueDataChange,
      handleListenerError,
      activePlayerId,
      syncCallbacks
    );

    return () => {
      cancelled = true;
      unsubQueue();
    };
  }, [
    activePlayerId,
    cloudLiveStore,
    hasOpenCloudMatchRoom,
    isCloudMode,
    setCloudQueueTickets,
    viewTab,
  ]);

  // React to Cloud matchmakingQueue & open public rooms: detect opponent match, resolve tie-breakers, and auto-pair
  useEffect(() => {
    if (!isCloudMode || !user || !activePlayerId || activeWsExclusiveRoomId) return;

    const myTicket = cloudQueueTickets.find((t) => t.uid === activePlayerId);
    if (!myTicket) {
      if (isStartingSearchRef.current) return;
      isCloudSearchingRef.current = false;
      setCloudSearchStartedAt(null);
      return;
    }

    if (myTicket.status === 'matched' && myTicket.matchedMatchId) {
      isCloudSearchingRef.current = false;
      setActiveCloudMatchId(myTicket.matchedMatchId);
      setConfirmingResign(false);
      setViewTab('arena');
      setCloudSearchStartedAt(null);
      void cancelCloudQueueSearch(activePlayerId).catch(() => undefined);
      return;
    }

    if (activeCloudMatchId) {
      isCloudSearchingRef.current = false;
      void cancelCloudQueueSearch(activePlayerId).catch(() => undefined);
      return;
    }

    if (myTicket.status === 'searching') {
      isCloudSearchingRef.current = true;
      const startedAt = cloudSearchStartedAt ?? Date.now();
      if (cloudSearchStartedAt === null) {
        setCloudSearchStartedAt(startedAt);
      }
      if (claimingQueueRef.current || isStartingSearchRef.current) return;

      const elapsedWaitMs = Math.max(0, Date.now() - startedAt);
      const effectiveProfile: OnlinePlayerProfile = cloudSelfProfile ?? {
        playerId: activePlayerId,
        name: profileDraftRef.current.name || activePlayerIdentity.displayName || 'Player',
        country: profileDraftRef.current.country,
        platform: profileDraftRef.current.platform,
        elo: 1200,
        bestElo: 1200,
        wins: 0,
        losses: 0,
        draws: 0,
        gamesPlayed: 0,
        streak: 0,
        updatedAt: Date.now(),
      };

      const candidate = findBestCloudQueueCandidate(
        activePlayerId,
        effectiveProfile.country,
        effectiveProfile.platform,
        effectiveProfile.elo,
        myTicket.timeControlId,
        myTicket.targetPlatform,
        myTicket.targetCountry,
        cloudQueueTickets,
        elapsedWaitMs,
        myTicket.updatedAtMs
      );

      // Use deterministic uid tie-breaker only for first 4s to reduce simultaneous claim races;
      // after 4s any active client may claim so a throttled/reconnecting peer never deadlocks the queue.
      if (candidate && (activePlayerId > candidate.uid || elapsedWaitMs >= 4000)) {
        claimingQueueRef.current = true;
        void claimQueueCandidateAtomically(effectiveProfile, candidate)
          .then((matchId) => {
            if (matchId) {
              isCloudSearchingRef.current = false;
              setActiveCloudMatchId(matchId);
              setConfirmingResign(false);
              setViewTab('arena');
              setCloudSearchStartedAt(null);
            }
          })
          .catch(() => {
            // Peer may have already claimed or left queue; next sweep/snapshot will resolve
          })
          .finally(() => {
            claimingQueueRef.current = false;
          });
        return;
      }

      // Also check open public waiting rooms created after the seeker entered the queue
      const waitingRoom = findBestWaitingCloudRoom(
        activePlayerId,
        myTicket.timeControlId,
        myTicket.targetPlatform,
        myTicket.targetCountry,
        cloudRooms,
        elapsedWaitMs,
        myTicket.updatedAtMs
      );

      if (waitingRoom) {
        claimingQueueRef.current = true;
        void joinCloudRoomByIdOrCode(waitingRoom.roomId, effectiveProfile, false)
          .then((joinRes) => {
            if (joinRes.matchId) {
              isCloudSearchingRef.current = false;
              setActiveCloudMatchId(joinRes.matchId);
              setConfirmingResign(false);
              setViewTab('arena');
              setCloudSearchStartedAt(null);
              void cancelCloudQueueSearch(activePlayerId).catch(() => undefined);
            }
          })
          .catch(() => {
            // Room may have been filled by another player; next sweep/snapshot will resolve
          })
          .finally(() => {
            claimingQueueRef.current = false;
          });
      }
    }
  }, [
    activeCloudMatchId,
    activePlayerId,
    activePlayerIdentity.displayName,
    activeWsExclusiveRoomId,
    cloudMatchSweepTick,
    cloudQueueTickets,
    cloudRooms,
    cloudSearchStartedAt,
    cloudSelfProfile,
    isCloudMode,
    user,
  ]);

  const isOwnQueueSearching = Boolean(
    isCloudMode &&
      !activeCloudMatchId &&
      !exclusiveLiveRoomId &&
      activePlayerId &&
      cloudQueueTickets.some((t) => t.uid === activePlayerId && t.status === 'searching')
  );

  // Periodic sweep (3s) to break tie-breaker deadlocks & progressively widen filters, plus 20s heartbeat
  useEffect(() => {
    if (!isOwnQueueSearching) return;

    const sweepId = globalThis.setInterval(() => {
      setCloudMatchSweepTick((n) => n + 1);
    }, 3000);

    const heartbeatId = globalThis.setInterval(() => {
      void touchCloudQueueTicket(activePlayerId).catch(() => undefined);
    }, 45_000);

    return () => {
      globalThis.clearInterval(sweepId);
      globalThis.clearInterval(heartbeatId);
    };
  }, [activePlayerId, isOwnQueueSearching]);

  // Clean up own Cloud queue ticket on unmount if leaving while searching
  useEffect(() => {
    return () => {
      if (isCloudMode && isCloudSearchingRef.current) {
        void cancelCloudQueueSearch(activePlayerId).catch(() => undefined);
      }
    };
  }, [activePlayerId, isCloudMode]);

  // Active Cloud Match listener with automatic reconnection, pre-warmed backend auth, and server reconciliation
  useEffect(() => {
    if (!activeCloudMatchId || (!isCloudMode && !auth.currentUser)) {
      setActiveCloudMatchDoc(null);
      setOptimisticMatchPatch(null);
      submittingMoveRef.current = false;
      return;
    }
    if (!isCloudMode) {
      return;
    }

    const boundMatchId = activeCloudMatchId;
    if (lastObservedMatchRef.current && lastObservedMatchRef.current.matchId !== boundMatchId) {
      lastObservedMatchRef.current = null;
      cloudLiveStore.activeMatch.onDataChange(null);
      setOptimisticMatchPatch(null);
      cloudLiveStore.chat.onDataChange([]);
    }

    let cancelled = false;
    const isBoundRoomCurrent = () => !cancelled && activeCloudMatchIdRef.current === boundMatchId;
    let receivedAnySnapshot = false;
    let receivedServerSnapshot = false;
    let lastServerSnapshotAt = 0;
    // Pre-warm Firebase ID token, server Ed25519 bearer token, and server clock skew exclusively for this match
    void prewarmMatchConnection(externalServerUrl, externalServerId);

    const applyCloudMatchDoc = (matchDoc: FirestoreMatchDoc, isRealtimeSnapshot: boolean) => {
      if (!isBoundRoomCurrent() || matchDoc.matchId !== boundMatchId) {
        return;
      }
      if (
        !isRealtimeSnapshot &&
        !isCloudMatchSnapshotNewerOrEqual(lastObservedMatchRef.current, matchDoc)
      ) {
        return;
      }
      if (
        isRealtimeSnapshot &&
        lastObservedMatchRef.current &&
        !isCloudMatchSnapshotNewerOrEqual(lastObservedMatchRef.current, matchDoc)
      ) {
        return;
      }
      lastObservedMatchRef.current = matchDoc;
      const didChange = cloudLiveStore.activeMatch.onDataChange(matchDoc);
      setFinishedRoomSummary(null);
      setOptimisticMatchPatch((prev) =>
        prev && prev.matchId === matchDoc.matchId && matchDoc.moveCount <= prev.baseMoveCount
          ? prev
          : null
      );
      if (typeof navigator === 'undefined' || navigator.onLine !== false) {
        setConnStatus('connected');
        setErrorBanner((prev) =>
          prev && prev.startsWith(offlineNoticeRef.current) ? null : prev
        );
      }
      if (isRealtimeSnapshot && didChange) {
        setConfirmingResign(false);
      }
    };

    // Hydrate the active chessboard immediately from Firebase persistent local cache (0 network reads)
    void fetchCachedCloudMatchSnapshot(boundMatchId).then((cachedDoc) => {
      if (isBoundRoomCurrent() && !receivedAnySnapshot && cachedDoc && cachedDoc.matchId === boundMatchId) {
        applyCloudMatchDoc(cachedDoc, false);
      }
    });

    const reconcileFromServer = async () => {
      if (!isBoundRoomCurrent()) return;
      try {
        const latest = await fetchCloudMatchSnapshot(boundMatchId);
        if (!isBoundRoomCurrent()) return;
        if (!latest) {
          const prevDoc = lastObservedMatchRef.current;
          if (prevDoc && prevDoc.matchId === boundMatchId && prevDoc.status === 'finished') {
            setFinishedRoomSummary({
              matchId: prevDoc.matchId,
              title: prevDoc.title,
              winner: prevDoc.winner,
              endReason: (prevDoc.endReason as OnlineGameEndReason | '') || '',
              whiteName: prevDoc.whiteName || copy.sideWhite,
              blackName: prevDoc.blackName || copy.sideBlack,
            });
          }
          lastObservedMatchRef.current = null;
          setActiveCloudMatchId(null);
          setActiveCloudMatchDoc(null);
          setOptimisticMatchPatch(null);
          setCloudChat([]);
          return;
        }
        applyCloudMatchDoc(latest, false);
      } catch (err) {
        if (!isBoundRoomCurrent()) return;
        const details = extractCloudErrorDetails(err);
        if (details.code === 'permission-denied') {
          lastObservedMatchRef.current = null;
          setActiveCloudMatchId(null);
          setActiveCloudMatchDoc(null);
          setOptimisticMatchPatch(null);
          setCloudChat([]);
          setErrorBanner(
            formatJoinFailureBanner(
              'room_full_or_started',
              languageRef.current,
              cloudRoomNotFoundRef.current
            )
          );
          return;
        }
        console.warn('[MatchSync] Reconciliation fetch failed:', err);
      }
    };

    const initialHydrateTimer = globalThis.setTimeout(() => {
      if (isBoundRoomCurrent() && !receivedServerSnapshot) {
        void reconcileFromServer();
      }
    }, 1800);

    const onDataChange = (
      matchDoc: FirestoreMatchDoc | null,
      meta?: CloudSnapshotMeta
    ) => {
      if (!isBoundRoomCurrent()) return;
      if (matchDoc && matchDoc.matchId !== boundMatchId) return;
      receivedAnySnapshot = true;
      if (!meta?.fromCache) {
        receivedServerSnapshot = true;
        lastServerSnapshotAt = Date.now();
      }
      if (!matchDoc) {
        const prevDoc = lastObservedMatchRef.current;
        if (prevDoc && prevDoc.matchId === boundMatchId && prevDoc.status === 'finished') {
          setFinishedRoomSummary({
            matchId: prevDoc.matchId,
            title: prevDoc.title,
            winner: prevDoc.winner,
            endReason: (prevDoc.endReason as OnlineGameEndReason | '') || '',
            whiteName: prevDoc.whiteName || copy.sideWhite,
            blackName: prevDoc.blackName || copy.sideBlack,
          });
        }
        lastObservedMatchRef.current = null;
        setActiveCloudMatchId(null);
        cloudLiveStore.activeMatch.onDataChange(null);
        setOptimisticMatchPatch(null);
        cloudLiveStore.chat.onDataChange([]);
        return;
      }
      applyCloudMatchDoc(matchDoc, true);
    };

    const unsubMatch = subscribeCloudMatch(
      boundMatchId,
      onDataChange,
      (err) => {
        if (!isBoundRoomCurrent()) return;
        const details = extractCloudErrorDetails(err);
        if (details.code === 'permission-denied') {
          lastObservedMatchRef.current = null;
          setActiveCloudMatchId(null);
          setActiveCloudMatchDoc(null);
          setOptimisticMatchPatch(null);
          setCloudChat([]);
          setErrorBanner(
            formatJoinFailureBanner(
              'room_full_or_started',
              languageRef.current,
              cloudRoomNotFoundRef.current
            )
          );
          return;
        }
        setConnStatus('reconnecting');
        setErrorBanner(formatCloudErrorRef.current(err));
      },
      {
        onReconnecting: () => {
          if (isBoundRoomCurrent()) {
            setConnStatus('reconnecting');
          }
        },
        onRecovered: () => {
          if (isBoundRoomCurrent()) {
            setConnStatus('connected');
            setErrorBanner((prev) =>
              prev && prev.startsWith(offlineNoticeRef.current) ? null : prev
            );
            void reconcileFromServer();
          }
        },
      }
    );

    const handleOnline = () => {
      if (!isBoundRoomCurrent()) return;
      void prewarmMatchConnection(externalServerUrl, externalServerId);
      void reconcileFromServer();
    };
    const handleVisibilityChange = () => {
      if (!isBoundRoomCurrent()) return;
      if (typeof document !== 'undefined' && document.visibilityState === 'hidden') return;
      const isStreamStale =
        !receivedServerSnapshot || Date.now() - lastServerSnapshotAt >= 25_000;
      if (isStreamStale) {
        void prewarmMatchConnection(externalServerUrl, externalServerId);
        void reconcileFromServer();
      }
    };
    if (typeof window !== 'undefined') {
      window.addEventListener('online', handleOnline);
      document.addEventListener('visibilitychange', handleVisibilityChange);
    }

    return () => {
      cancelled = true;
      globalThis.clearTimeout(initialHydrateTimer);
      unsubMatch();
      if (typeof window !== 'undefined') {
        window.removeEventListener('online', handleOnline);
        document.removeEventListener('visibilitychange', handleVisibilityChange);
      }
    };
  }, [
    activeCloudMatchId,
    cloudLiveStore,
    externalServerId,
    externalServerUrl,
    isCloudMode,
    setActiveCloudMatchDoc,
    setCloudChat,
  ]);

  // Immediately reconcile active cloud match if global Firestore reachability recovers from a transient drop
  const prevCloudReachableSyncRef = useRef<boolean>(cloudReachable);
  useEffect(() => {
    const wasReachable = prevCloudReachableSyncRef.current;
    prevCloudReachableSyncRef.current = cloudReachable;
    if (!wasReachable && cloudReachable && isCloudMode && activeCloudMatchId) {
      const boundMatchId = activeCloudMatchId;
      void fetchCloudMatchSnapshot(boundMatchId)
        .then((latest) => {
          if (
            activeCloudMatchIdRef.current === boundMatchId &&
            latest &&
            latest.matchId === boundMatchId &&
            isCloudMatchSnapshotNewerOrEqual(lastObservedMatchRef.current, latest)
          ) {
            lastObservedMatchRef.current = latest;
            setActiveCloudMatchDoc(latest);
            setConnStatus('connected');
          }
        })
        .catch(() => undefined);
    }
  }, [activeCloudMatchId, cloudReachable, isCloudMode, setActiveCloudMatchDoc]);

  // Active Cloud Match Chat listener (participants only, bound exclusively to activeCloudMatchId)
  const isCloudMatchParticipant = Boolean(
    isCloudMode &&
      activeCloudMatchId &&
      activeCloudMatchDoc &&
      activeCloudMatchDoc.matchId === activeCloudMatchId &&
      (activeCloudMatchDoc.whiteUid === activePlayerId || activeCloudMatchDoc.blackUid === activePlayerId)
  );

  useEffect(() => {
    if (!isCloudMode || !activeCloudMatchId || !isCloudMatchParticipant) {
      cloudLiveStore.chat.onDataChange([]);
      return;
    }
    const boundMatchId = activeCloudMatchId;
    let cancelled = false;
    const onChatDataChange = (msgs: OnlineRoomChatMessage[]) => {
      if (cancelled || activeCloudMatchIdRef.current !== boundMatchId) return;
      cloudLiveStore.chat.onDataChange(msgs);
    };
    const unsubChat = subscribeCloudMatchChat(
      boundMatchId,
      onChatDataChange,
      (err) => {
        if (cancelled || activeCloudMatchIdRef.current !== boundMatchId) return;
        setErrorBanner(formatCloudErrorRef.current(err));
      }
    );
    return () => {
      cancelled = true;
      unsubChat();
    };
  }, [activeCloudMatchId, cloudLiveStore, isCloudMatchParticipant, isCloudMode]);

  // Arm Firebase Realtime Database onDisconnect(ref(db, 'rooms/' + roomId)).remove() exclusively for activeCloudMatchId
  useEffect(() => {
    if (!isCloudMode || !activeCloudMatchId || !activeCloudMatchDoc || !activePlayerId) return;
    if (activeCloudMatchDoc.matchId !== activeCloudMatchId) return;
    const { matchId, code, status, createdByUid, whiteUid, blackUid } = activeCloudMatchDoc;
    const isRoomOwnerOrPlayer =
      createdByUid === activePlayerId ||
      whiteUid === activePlayerId ||
      blackUid === activePlayerId;
    if (!isRoomOwnerOrPlayer) return;

    if (status === 'finished') {
      void removeRealtimeRoomNode(matchId);
      return;
    }
    if (status !== 'waiting' && status !== 'playing') return;

    let unmountedOrChanged = false;
    const binding = bindCloudRoomOnDisconnectCleanup({
      roomId: matchId,
      ownerUid: activePlayerId,
      createdByUid,
      code,
      status,
      onRoomNodeRemoved: () => {
        if (unmountedOrChanged || activeCloudMatchIdRef.current !== matchId) return;
        void fetchCloudMatchSnapshot(matchId)
          .then((latest) => {
            if (unmountedOrChanged || activeCloudMatchIdRef.current !== matchId) return;
            if (!latest) {
              const prevDoc = lastObservedMatchRef.current;
              if (prevDoc && prevDoc.matchId === matchId && prevDoc.status === 'finished') {
                setFinishedRoomSummary({
                  matchId: prevDoc.matchId,
                  title: prevDoc.title,
                  winner: prevDoc.winner,
                  endReason: (prevDoc.endReason as OnlineGameEndReason | '') || '',
                  whiteName: prevDoc.whiteName || copy.sideWhite,
                  blackName: prevDoc.blackName || copy.sideBlack,
                });
              }
              lastObservedMatchRef.current = null;
              setActiveCloudMatchId(null);
              setActiveCloudMatchDoc(null);
              setOptimisticMatchPatch(null);
              setCloudChat([]);
            } else if (
              latest.matchId === matchId &&
              isCloudMatchSnapshotNewerOrEqual(lastObservedMatchRef.current, latest)
            ) {
              lastObservedMatchRef.current = latest;
              cloudLiveStore.activeMatch.onDataChange(latest);
            }
          })
          .catch(() => undefined);
      },
    });

    return () => {
      unmountedOrChanged = true;
      const latestDoc = lastObservedMatchRef.current;
      const shouldRemoveNode = Boolean(
        !latestDoc || latestDoc.matchId !== matchId || latestDoc.status === 'finished'
      );
      void binding.detach(shouldRemoveNode);
    };
  }, [
    activeCloudMatchDoc?.matchId,
    activeCloudMatchDoc?.code,
    activeCloudMatchDoc?.status,
    activeCloudMatchDoc?.createdByUid,
    activeCloudMatchDoc?.whiteUid,
    activeCloudMatchDoc?.blackUid,
    activeCloudMatchId,
    activePlayerId,
    isCloudMode,
  ]);

  // Commit Cloud Elo update once a match finishes and automatically delete finished room after sync grace window
  useEffect(() => {
    if (!isCloudMode || !activeCloudMatchDoc) return;
    if (activeCloudMatchDoc.status !== 'finished') return;
    const isParticipant =
      activeCloudMatchDoc.whiteUid === activePlayerId ||
      activeCloudMatchDoc.blackUid === activePlayerId;
    if (!isParticipant) return;

    const matchSnapshot = activeCloudMatchDoc;
    const finishCommit = async () => {
      if (!committedRatingMatchIdsRef.current.has(matchSnapshot.matchId)) {
        committedRatingMatchIdsRef.current.add(matchSnapshot.matchId);
        await commitCloudMatchRating(matchSnapshot, activePlayerId).catch((err) => {
          committedRatingMatchIdsRef.current.delete(matchSnapshot.matchId);
          setErrorBanner(formatCloudError(err));
        });
      }
      if (!scheduledCleanupMatchIdsRef.current.has(matchSnapshot.matchId)) {
        scheduledCleanupMatchIdsRef.current.add(matchSnapshot.matchId);
        void deleteFinishedCloudMatchWhenReady(matchSnapshot, activePlayerId).catch(() => {
          scheduledCleanupMatchIdsRef.current.delete(matchSnapshot.matchId);
        });
      }
    };

    void finishCommit();
  }, [activeCloudMatchDoc, activePlayerId, formatCloudError, isCloudMode]);

  const multiCloudConfigRef = useRef<MultiCloudConfig>(multiCloudConfig);
  useEffect(() => {
    multiCloudConfigRef.current = multiCloudConfig;
  }, [multiCloudConfig]);

  useEffect(() => {
    if (!isNetworkOnline) {
      setConnStatus('reconnecting');
      return;
    }
    if (wsConnected || firebaseReachable === true || (cloudReachable && Boolean(user))) {
      setConnStatus('connected');
      setErrorBanner((prev) => (prev === offlineNoticeRef.current ? null : prev));
    }
  }, [cloudReachable, firebaseReachable, isNetworkOnline, user, wsConnected]);

  const hasCompletedMultiCloudInitRef = useRef<boolean>(false);
  useEffect(() => {
    hasCompletedMultiCloudInitRef.current = false;
  }, [externalServerId, externalServerUrl, isNetworkOnline]);

  const runMultiCloudProbe = useCallback(
    async (overrideConfig?: MultiCloudConfig) => {
      if (typeof navigator !== 'undefined' && navigator.onLine === false) {
        setFirebaseReachable(false);
        setConnStatus('reconnecting');
        return false;
      }
      if (!overrideConfig && exclusiveLiveRoomIdRef.current) {
        return true;
      }

      const cfg = overrideConfig ?? multiCloudConfigRef.current;
      const [firestoreOk, probeOutcome] = await Promise.all([
        recheckCloudConnection(false),
        probeAllMultiCloudNodes(cfg, externalServerUrl, externalServerId),
      ]);
      if (!overrideConfig && exclusiveLiveRoomIdRef.current) {
        return true;
      }

      const anyNodeReachable = firestoreOk || probeOutcome.probes.some((p) => p.reachable);
      setFirebaseReachable(anyNodeReachable);
      setConnStatus(anyNodeReachable ? 'connected' : 'reconnecting');
      setResolvedMultiCloudUrl(probeOutcome.optimalUrl || DEFAULT_FIREBASE_PROJECT_URL);
      if (anyNodeReachable) {
        setErrorBanner((prev) => (prev === offlineNoticeRef.current ? null : prev));
      }
      return anyNodeReachable;
    },
    [externalServerId, externalServerUrl, recheckCloudConnection]
  );

  // Silent background server/routing init & auth/vault session prewarm (paused while inside an exclusive live match room)
  useEffect(() => {
    if (exclusiveLiveRoomId || hasCompletedMultiCloudInitRef.current) return;
    let cancelled = false;
    const initMultiCloud = async () => {
      const [serverNodes] = await Promise.all([
        fetchServerCloudNodes(externalServerUrl, externalServerId),
        prewarmMatchConnection(externalServerUrl, externalServerId),
      ]);
      if (cancelled || exclusiveLiveRoomIdRef.current) return;
      let activeCfg = getStoredMultiCloudConfig();
      if (serverNodes) {
        activeCfg = saveMultiCloudConfig({
          gcpUrl: activeCfg.gcpUrl || serverNodes.gcpUrl || DEFAULT_FIREBASE_PROJECT_URL,
          gcpRegion: activeCfg.gcpRegion || serverNodes.gcpRegion || 'firebase-https',
        });
        setMultiCloudConfig(activeCfg);
      }
      if (!cancelled && !exclusiveLiveRoomIdRef.current) {
        await runMultiCloudProbe(activeCfg);
        if (!cancelled && !exclusiveLiveRoomIdRef.current) {
          hasCompletedMultiCloudInitRef.current = true;
        }
      }
    };
    void initMultiCloud();
    return () => {
      cancelled = true;
    };
  }, [exclusiveLiveRoomId, externalServerId, externalServerUrl, isNetworkOnline, runMultiCloudProbe]);

  // Self-heal direct Firebase HTTPS connection on browser online / tab focus (paused while bound exclusively to a live room)
  useEffect(() => {
    if (typeof window === 'undefined') return;
    const recoverConnection = () => {
      if (navigator.onLine) {
        if (exclusiveLiveRoomIdRef.current) return;
        void prewarmMatchConnection(externalServerUrl, externalServerId);
        void runMultiCloudProbe();
      } else {
        setFirebaseReachable(false);
        setConnStatus('reconnecting');
      }
    };
    const handleVisibility = () => {
      if (exclusiveLiveRoomIdRef.current) return;
      if (document.visibilityState === 'visible' && connStatus !== 'connected') {
        recoverConnection();
      }
    };
    window.addEventListener('online', recoverConnection);
    window.addEventListener('offline', recoverConnection);
    document.addEventListener('visibilitychange', handleVisibility);
    return () => {
      window.removeEventListener('online', recoverConnection);
      window.removeEventListener('offline', recoverConnection);
      document.removeEventListener('visibilitychange', handleVisibility);
    };
  }, [connStatus, externalServerId, externalServerUrl, runMultiCloudProbe]);

  const effectiveBridgeServerUrl = useMemo(() => {
    const candidates = [resolvedMultiCloudUrl, multiCloudConfig.gcpUrl, externalServerUrl];
    for (const candidate of candidates) {
      const normalized = normalizeServerBaseUrl(candidate || '');
      if (normalized && !isFirebaseProjectUrl(normalized)) {
        return normalized;
      }
    }
    return '';
  }, [externalServerUrl, multiCloudConfig.gcpUrl, resolvedMultiCloudUrl]);

  // Unified Server WebSocket + Firebase Cloud Fallback view state
  const useWsTransport = wsConnected && !hasActiveCloudMatch;

  const mergedWsActiveRoom = useMemo<OnlineRoomState | null>(() => {
    if (!wsActiveRoom) return null;
    if (
      wsOptimisticPatch &&
      wsOptimisticPatch.roomId === wsActiveRoom.roomId &&
      wsActiveRoom.moves.length <= wsOptimisticPatch.baseMovesLen
    ) {
      return {
        ...wsActiveRoom,
        fen: wsOptimisticPatch.fen,
        turn: wsOptimisticPatch.turn,
        lastMove: wsOptimisticPatch.lastMove,
        moves: wsOptimisticPatch.moves,
      };
    }
    return wsActiveRoom;
  }, [wsActiveRoom, wsOptimisticPatch]);

  const cloudActiveRoom = useMemo<OnlineRoomState | null>(() => {
    if (!isCloudMode || !activeCloudMatchDoc) return null;
    const shouldOverlayOptimistic =
      optimisticMatchPatch &&
      optimisticMatchPatch.matchId === activeCloudMatchDoc.matchId &&
      activeCloudMatchDoc.moveCount <= optimisticMatchPatch.baseMoveCount;
    const mergedDoc = shouldOverlayOptimistic
      ? {
          ...activeCloudMatchDoc,
          fen: optimisticMatchPatch.fen,
          turn: optimisticMatchPatch.turn,
          lastMoveFrom: optimisticMatchPatch.lastMoveFrom,
          lastMoveTo: optimisticMatchPatch.lastMoveTo,
          lastMoveSan: optimisticMatchPatch.lastMoveSan,
          moveCount: optimisticMatchPatch.baseMoveCount + 1,
          movesSan: optimisticMatchPatch.movesSan,
        }
      : activeCloudMatchDoc;
    return mapMatchDocToRoomState(mergedDoc, cloudChat);
  }, [activeCloudMatchDoc, cloudChat, isCloudMode, optimisticMatchPatch]);

  const effectiveActiveRoom = useWsTransport
    ? mergedWsActiveRoom
    : isCloudMode
    ? cloudActiveRoom
    : null;
  const canShowMatchChat = Boolean(
    effectiveActiveRoom && (useWsTransport || !isCloudMode || isCloudMatchParticipant)
  );
  const activeRoomIdForChat = effectiveActiveRoom?.roomId ?? null;
  useEffect(() => {
    setIsMatchChatOpen(false);
    setUnreadMatchChatCount(0);
  }, [activeRoomIdForChat]);
  const effectiveSelfProfile = useWsTransport
    ? wsSelfProfile
    : isCloudMode
    ? cloudSelfProfile
    : null;
  const effectiveRooms = useWsTransport ? wsRooms : isCloudMode ? cloudRooms : [];

  const effectiveLeaderboard = useMemo<OnlineLeaderboardSnapshot>(() => {
    if (useWsTransport && wsLeaderboard) {
      return wsLeaderboard;
    }
    if (!isCloudMode) {
      return {
        rankings: [],
        onlinePlayersCount: connStatus === 'connected' ? 1 : 0,
        activeCountriesCount: 1,
        totalCompletedGames: 0,
        serverTime: Date.now(),
      };
    }
    const countries = new Set<string>();
    const totalGamesSum = cloudRankings.reduce((acc, p) => {
      if (p.country) countries.add(p.country);
      return acc + (p.gamesPlayed ?? 0);
    }, 0);
    const activeIds = new Set<string>(cloudQueueTickets.map((t) => t.uid));
    cloudRooms.forEach((r) => {
      if (r.white?.playerId) activeIds.add(r.white.playerId);
      if (r.black?.playerId) activeIds.add(r.black.playerId);
    });
    if (activePlayerId) {
      activeIds.add(activePlayerId);
    }
    return {
      rankings: cloudRankings,
      onlinePlayersCount: Math.max(activeIds.size, cloudRankings.length > 0 ? 1 : 0),
      activeCountriesCount: countries.size,
      totalCompletedGames: Math.floor(totalGamesSum / 2),
      serverTime: Date.now(),
    };
  }, [
    activePlayerId,
    cloudQueueTickets,
    cloudRankings,
    cloudRooms,
    connStatus,
    isCloudMode,
    useWsTransport,
    wsLeaderboard,
  ]);

  const effectiveMatchmakingStatus = useMemo<OnlineMatchmakingStatus>(() => {
    if (useWsTransport && wsMatchmakingStatus) {
      return wsMatchmakingStatus;
    }
    if (!isCloudMode) {
      return {
        searching: false,
        timeControlId: null,
        targetPlatform: 'all',
        startedAt: null,
        queueCount: 0,
        onlineByPlatform: {
          web: clientPlatform === 'web' && connStatus === 'connected' ? 1 : 0,
          android: clientPlatform === 'android' && connStatus === 'connected' ? 1 : 0,
        },
      };
    }
    const searchingTickets = cloudQueueTickets.filter((t) => t.status === 'searching');
    const myTicket = activePlayerId ? searchingTickets.find((t) => t.uid === activePlayerId) : undefined;
    const byPlatform: Record<ClientPlatform, number> = {
      web: 0,
      android: 0,
    };
    const countedUids = new Set<string>();
    searchingTickets.forEach((t) => {
      countedUids.add(t.uid);
      const plat: ClientPlatform = t.platform === 'android' ? 'android' : 'web';
      byPlatform[plat] = (byPlatform[plat] ?? 0) + 1;
    });
    cloudRooms.forEach((r) => {
      if (r.white && !countedUids.has(r.white.playerId)) {
        countedUids.add(r.white.playerId);
        const plat: ClientPlatform = r.white.platform === 'android' ? 'android' : 'web';
        byPlatform[plat] = (byPlatform[plat] ?? 0) + 1;
      }
      if (r.black && !countedUids.has(r.black.playerId)) {
        countedUids.add(r.black.playerId);
        const plat: ClientPlatform = r.black.platform === 'android' ? 'android' : 'web';
        byPlatform[plat] = (byPlatform[plat] ?? 0) + 1;
      }
    });
    if (activePlayerId && !countedUids.has(activePlayerId)) {
      byPlatform[clientPlatform] = (byPlatform[clientPlatform] ?? 0) + 1;
    } else if (!activePlayerId) {
      byPlatform[clientPlatform] = (byPlatform[clientPlatform] ?? 0) + 1;
    }

    return {
      searching: Boolean(myTicket),
      timeControlId: myTicket?.timeControlId ?? null,
      targetPlatform: myTicket?.targetPlatform ?? 'all',
      startedAt: myTicket ? cloudSearchStartedAt ?? myTicket.updatedAtMs : null,
      queueCount: searchingTickets.length,
      onlineByPlatform: byPlatform,
    };
  }, [
    activePlayerId,
    clientPlatform,
    cloudQueueTickets,
    cloudRooms,
    cloudSearchStartedAt,
    connStatus,
    isCloudMode,
    useWsTransport,
    wsMatchmakingStatus,
  ]);

  const isRoomPlaying = effectiveActiveRoom?.status === 'playing';
  // Smooth client display timer while playing or searching (200ms ticks cleanly render tenths < 20s)
  useEffect(() => {
    if (!isRoomPlaying && !effectiveMatchmakingStatus.searching) {
      return;
    }
    setNowMs(Date.now());
    const id = globalThis.setInterval(() => {
      setNowMs(Date.now());
    }, 200);
    return () => globalThis.clearInterval(id);
  }, [isRoomPlaying, effectiveMatchmakingStatus.searching]);

  const buildActiveCloudProfile = useCallback(
    (overrideUser?: User | null): OnlinePlayerProfile => {
      if (!overrideUser && cloudSelfProfile) {
        return cloudSelfProfile;
      }
      const targetUid = overrideUser?.uid ?? activePlayerId;
      const targetName =
        profileDraftRef.current.name.trim().slice(0, 24) ||
        overrideUser?.displayName?.trim().slice(0, 24) ||
        activePlayerIdentity.displayName ||
        'Player';
      if (cloudSelfProfile && cloudSelfProfile.playerId === targetUid) {
        return cloudSelfProfile;
      }
      return {
        playerId: targetUid,
        name: targetName,
        country: profileDraftRef.current.country,
        platform: profileDraftRef.current.platform,
        elo: 1200,
        bestElo: 1200,
        wins: 0,
        losses: 0,
        draws: 0,
        gamesPlayed: 0,
        streak: 0,
        updatedAt: Date.now(),
      };
    },
    [activePlayerId, activePlayerIdentity.displayName, cloudSelfProfile]
  );

  const ensureCloudUserForAction = useCallback(async (): Promise<User | null> => {
    setWsBootSettled(true);
    const existing = user ?? auth.currentUser;
    if (existing) {
      return existing;
    }
    const signedGuest = await signInAsGuest();
    if (signedGuest) {
      setConnStatus('connected');
      return signedGuest;
    }
    const errCode = getLastAnonymousAuthErrorCode();
    if (
      errCode === 'auth/operation-not-allowed' ||
      errCode === 'auth/admin-restricted-operation'
    ) {
      setErrorBanner(inlineLabels.anonDisabled);
      return null;
    }
    setErrorBanner(copy.offlineNotice);
    return null;
  }, [copy.offlineNotice, inlineLabels.anonDisabled, signInAsGuest, user]);

  const executeCloudAutoSearch = useCallback(
    async (overrideUser?: User | null) => {
      const profileForQueue = buildActiveCloudProfile(overrideUser);
      if (isStartingSearchRef.current) return;
      isStartingSearchRef.current = true;
      try {
        if (effectiveMatchmakingStatus.searching) {
          isCloudSearchingRef.current = false;
          setCloudSearchStartedAt(null);
          await cancelCloudQueueSearch(profileForQueue.playerId);
        } else {
          setCloudSearchStartedAt(Date.now());
          const res = await startCloudQueueSearch(
            profileForQueue,
            searchTimeControl,
            searchTargetPlatform,
            searchTargetCountry
          );
          if (res.matchedMatchId) {
            isCloudSearchingRef.current = false;
            setActiveCloudMatchId(res.matchedMatchId);
            setConfirmingResign(false);
            setViewTab('arena');
            setCloudSearchStartedAt(null);
            scrollToWaitingOrMatchArena();
          } else {
            isCloudSearchingRef.current = true;
          }
        }
      } catch (err) {
        isCloudSearchingRef.current = false;
        setCloudSearchStartedAt(null);
        setErrorBanner(formatCloudError(err));
      } finally {
        isStartingSearchRef.current = false;
      }
    },
    [
      buildActiveCloudProfile,
      effectiveMatchmakingStatus.searching,
      formatCloudError,
      scrollToWaitingOrMatchArena,
      searchTargetCountry,
      searchTargetPlatform,
      searchTimeControl,
    ]
  );

  const executeCloudCreateRoom = useCallback(
    async (overrideUser?: User | null) => {
      const profileForRoom = buildActiveCloudProfile(overrideUser);
      setIsCreatingRoom(true);
      try {
        const { matchId, initialDoc } = await createCloudRoom(
          profileForRoom,
          roomTitleInput.trim(),
          selectedTimeControl,
          preferredSide,
          isPrivateRoom
        );
        isCloudSearchingRef.current = false;
        setCloudSearchStartedAt(null);
        lastObservedMatchRef.current = initialDoc;
        setFinishedRoomSummary(null);
        setConfirmingResign(false);
        setActiveCloudMatchId(matchId);
        setActiveCloudMatchDoc(initialDoc);
        setRoomTitleInput('');
        setConnStatus('connected');
        setViewTab('arena');
        scrollToWaitingOrMatchArena();
      } catch (err) {
        setErrorBanner(formatCloudError(err));
      } finally {
        setIsCreatingRoom(false);
      }
    },
    [
      buildActiveCloudProfile,
      formatCloudError,
      isPrivateRoom,
      preferredSide,
      roomTitleInput,
      scrollToWaitingOrMatchArena,
      selectedTimeControl,
    ]
  );

  const executeCloudJoinRoom = useCallback(
    async (roomIdOrCode: string, asSpectator: boolean, overrideUser?: User | null) => {
      const profileForJoin = buildActiveCloudProfile(overrideUser);
      setIsJoiningRoom(true);
      try {
        const joinRes = await joinCloudRoomByIdOrCode(roomIdOrCode, profileForJoin, asSpectator);
        if (!joinRes.matchId) {
          setErrorBanner(formatJoinFailureBanner(joinRes.reason, language, copy.cloudRoomNotFound));
          return;
        }
        isCloudSearchingRef.current = false;
        setCloudSearchStartedAt(null);
        setFinishedRoomSummary(null);
        setActiveCloudMatchId(joinRes.matchId);
        setConfirmingResign(false);
        setViewTab('arena');
        scrollToWaitingOrMatchArena();
      } catch (err) {
        setErrorBanner(formatCloudError(err));
      } finally {
        setIsJoiningRoom(false);
      }
    },
    [buildActiveCloudProfile, copy.cloudRoomNotFound, formatCloudError, language, scrollToWaitingOrMatchArena]
  );

  // Persist active room ID across page reloads while waiting or playing
  useEffect(() => {
    if (typeof window === 'undefined' || !activePlayerId) return;
    const key = `${ACTIVE_MATCH_SESSION_KEY_PREFIX}${activePlayerId}`;
    try {
      if (
        activeCloudMatchId &&
        (!activeCloudMatchDoc ||
          activeCloudMatchDoc.matchId !== activeCloudMatchId ||
          activeCloudMatchDoc.status === 'waiting' ||
          activeCloudMatchDoc.status === 'playing')
      ) {
        window.sessionStorage?.setItem(key, activeCloudMatchId);
      } else if (!activeCloudMatchId || activeCloudMatchDoc?.status === 'finished') {
        window.sessionStorage?.removeItem(key);
      }
    } catch {
      // Ignore storage errors
    }
  }, [activeCloudMatchDoc, activeCloudMatchId, activePlayerId]);

  // Auto-join ?room=CODE invite links immediately for both Guests & Signed-In users, and restore active rooms on reload
  useEffect(() => {
    if (!authReady) return;

    if (useWsTransport && wsClientRef.current?.isConnected()) {
      if (pendingInviteCode) {
        const inviteCode = pendingInviteCode;
        setPendingInviteCode(null);
        if (typeof window !== 'undefined') {
          try {
            const nextUrl = new URL(window.location.href);
            if (nextUrl.searchParams.has('room')) {
              nextUrl.searchParams.delete('room');
              window.history.replaceState(window.history.state, '', nextUrl.toString());
            }
          } catch {
            // ignore
          }
        }
        if (!wsActiveRoom || wsActiveRoom.status === 'finished') {
          wsClientRef.current.joinRoom(inviteCode, false);
          setViewTab('arena');
        }
      }
      return;
    }

    if (!isCloudMode || !user || !activePlayerId) {
      return;
    }

    if (pendingInviteCode) {
      const inviteCode = pendingInviteCode;
      setPendingInviteCode(null);
      if (typeof window !== 'undefined') {
        try {
          const nextUrl = new URL(window.location.href);
          if (nextUrl.searchParams.has('room')) {
            nextUrl.searchParams.delete('room');
            window.history.replaceState(window.history.state, '', nextUrl.toString());
          }
        } catch {
          // ignore history rewrite errors
        }
      }
      if (!activeCloudMatchId) {
        restoredSessionSettledRef.current = true;
        void executeCloudJoinRoom(inviteCode, false);
      }
      return;
    }

    if (activeCloudMatchId || restoredSessionUidRef.current === activePlayerId) {
      restoredSessionSettledRef.current = true;
      return;
    }
    restoredSessionUidRef.current = activePlayerId;
    restoredSessionSettledRef.current = false;

    let cancelled = false;
    const restoreActiveMatch = async () => {
      let restoredId: string | null = null;
      try {
        const storageKey = `${ACTIVE_MATCH_SESSION_KEY_PREFIX}${activePlayerId}`;
        const savedId = globalThis.sessionStorage?.getItem(storageKey) ?? '';
        if (savedId) {
          const snap = await fetchCloudMatchSnapshot(savedId).catch(() => null);
          if (cancelled) return;
          if (
            snap &&
            isCloudMatchDocLive(snap, getSynchronizedServerNowMs(), true) &&
            (snap.whiteUid === activePlayerId || snap.blackUid === activePlayerId)
          ) {
            restoredId = snap.matchId;
            setActiveCloudMatchId(snap.matchId);
            setActiveCloudMatchDoc(snap);
            setViewTab('arena');
            return;
          }
          try {
            globalThis.sessionStorage?.removeItem(storageKey);
          } catch {
            // ignore
          }
        }

        const recoveredMatchId = await findActiveCloudMatchForUser(activePlayerId);
        if (!cancelled && recoveredMatchId) {
          restoredId = recoveredMatchId;
          setActiveCloudMatchId(recoveredMatchId);
          setViewTab('arena');
        }
      } catch {
        // Ignore silent restore errors
      } finally {
        if (!cancelled) {
          restoredSessionSettledRef.current = true;
          if (!restoredId && !activeCloudMatchIdRef.current && !exclusiveLiveRoomIdRef.current) {
            void cleanupOwnLingeringCloudMatches(activePlayerId, null);
          }
        }
      }
    };
    void restoreActiveMatch();

    return () => {
      cancelled = true;
    };
  }, [
    activeCloudMatchId,
    activePlayerId,
    authReady,
    executeCloudJoinRoom,
    isCloudMode,
    pendingInviteCode,
    useWsTransport,
    user,
    wsActiveRoom,
  ]);

  const handleSaveProfile = async (e: React.FormEvent) => {
    e.preventDefault();
    const cleanedName =
      displayName.trim().slice(0, 24) || inlineLabels.defaultName;
    setDisplayName(cleanedName);
    setIsSavingProfile(true);
    try {
      try {
        globalThis.localStorage?.setItem(PLAYER_NAME_KEY, cleanedName);
        globalThis.localStorage?.setItem(PLAYER_COUNTRY_KEY, countryCode);
      } catch {
        // ignore
      }

      if (useWsTransport && wsClientRef.current?.isConnected()) {
        wsClientRef.current.updateProfile(cleanedName, countryCode, clientPlatform);
      }

      if (user && activePlayerId) {
        try {
          if (isRegisteredAccount) {
            await updateAccountDisplayName(cleanedName);
          }
          const updated = await ensureCloudRankingProfile(
            {
              uid: activePlayerId,
              displayName: cleanedName,
            },
            cleanedName,
            countryCode,
            clientPlatform
          );
          setCloudSelfProfile(updated);
        } catch (err) {
          if (isCloudMode) {
            setErrorBanner(formatCloudError(err));
          }
        }
      }

      setProfileSavedToast(true);
      setIsProfileCollapsed(true);
      globalThis.setTimeout(() => setProfileSavedToast(false), 1800);
    } finally {
      setIsSavingProfile(false);
    }
  };

  const ensureNetworkReady = async (): Promise<boolean> => {
    if (!isNetworkOnline) {
      setErrorBanner(copy.offlineNotice);
      return false;
    }
    if (useWsTransport && wsClientRef.current?.isConnected()) {
      return true;
    }
    if (firebaseReachable === false) {
      const [firestoreOk, fb] = await Promise.all([
        recheckCloudConnection(true),
        probeFirebaseHttps(4500, 1),
      ]);
      const reachable = firestoreOk || fb.reachable;
      setFirebaseReachable(reachable);
      setConnStatus(reachable ? 'connected' : 'reconnecting');
      if (!reachable) {
        console.warn('[OnlinePlay] ensureNetworkReady probe failed:', fb.errorReason);
        setErrorBanner(
          fb.errorReason ? `${copy.offlineNotice} [${fb.errorReason}]` : copy.offlineNotice
        );
        return false;
      }
    }
    return true;
  };

  const cleanupFinishedCloudRoomBeforeAction = async () => {
    if (!isCloudMode || !activeCloudMatchDoc || activeCloudMatchDoc.status !== 'finished') return;
    const targetDoc = activeCloudMatchDoc;
    scheduledCleanupMatchIdsRef.current.add(targetDoc.matchId);
    void deleteCloudMatchAndArtifacts(targetDoc.matchId, targetDoc.code);
    if (activePlayerId) {
      try {
        globalThis.sessionStorage?.removeItem(`${ACTIVE_MATCH_SESSION_KEY_PREFIX}${activePlayerId}`);
      } catch {
        // ignore
      }
    }
    lastObservedMatchRef.current = null;
    setFinishedRoomSummary(null);
    setActiveCloudMatchId(null);
    setActiveCloudMatchDoc(null);
    setCloudChat([]);
  };

  const handleToggleAutoSearch = async () => {
    if (isLiveMatchLocked) {
      await endAndExitActiveMatch({ endReason: 'abandoned', showSummary: false });
    }
    setErrorBanner(null);
    if (!(await ensureNetworkReady())) return;
    await cleanupFinishedCloudRoomBeforeAction();

    if (useWsTransport && wsClientRef.current?.isConnected()) {
      if (effectiveMatchmakingStatus.searching) {
        wsClientRef.current.cancelMatch();
      } else {
        setFinishedRoomSummary(null);
        wsClientRef.current.findMatch(searchTimeControl, searchTargetPlatform, searchTargetCountry);
      }
      return;
    }

    const cloudUser = await ensureCloudUserForAction();
    if (!cloudUser) return;
    await executeCloudAutoSearch(cloudUser);
  };

  const handleCreateRoom = async (e: React.FormEvent) => {
    e.preventDefault();
    if (isLiveMatchLocked) {
      await endAndExitActiveMatch({ endReason: 'abandoned', showSummary: false });
    }
    setErrorBanner(null);
    if (!(await ensureNetworkReady())) return;
    await cleanupFinishedCloudRoomBeforeAction();

    if (useWsTransport && wsClientRef.current?.isConnected()) {
      setFinishedRoomSummary(null);
      setConfirmingResign(false);
      const created = wsClientRef.current.createRoom(
        roomTitleInput.trim(),
        selectedTimeControl,
        preferredSide,
        isPrivateRoom
      );
      if (created) {
        setRoomTitleInput('');
        setViewTab('arena');
        scrollToWaitingOrMatchArena();
      }
      return;
    }

    const cloudUser = await ensureCloudUserForAction();
    if (!cloudUser) return;
    await executeCloudCreateRoom(cloudUser);
  };

  const handleJoinRoom = async (roomIdOrCode: string, asSpectator = false) => {
    if (isLiveMatchLocked) {
      await endAndExitActiveMatch({ endReason: 'abandoned', showSummary: false });
    }
    const raw = roomIdOrCode.trim();
    if (!raw) return;
    const isDirectRoomId = /^room_[a-zA-Z0-9_-]+$/i.test(raw) || /^match_[a-zA-Z0-9_-]+$/i.test(raw);
    const cleaned = isDirectRoomId ? raw : extractNormalizedRoomCode(raw) || raw;
    if (!cleaned) return;
    setErrorBanner(null);
    if (!(await ensureNetworkReady())) return;
    await cleanupFinishedCloudRoomBeforeAction();

    if (useWsTransport && wsClientRef.current?.isConnected()) {
      setFinishedRoomSummary(null);
      setConfirmingResign(false);
      wsClientRef.current.joinRoom(cleaned, asSpectator);
      setViewTab('arena');
      scrollToWaitingOrMatchArena();
      return;
    }

    const cloudUser = await ensureCloudUserForAction();
    if (!cloudUser) return;
    await executeCloudJoinRoom(cleaned, asSpectator, cloudUser);
  };

  const endAndExitActiveMatch = async (options?: {
    endReason?: 'abandoned' | 'resignation';
    showSummary?: boolean;
    awaitServerBeforeExit?: boolean;
  }) => {
    const endReason = options?.endReason ?? 'abandoned';
    const showSummary = options?.showSummary ?? true;
    const awaitServerBeforeExit = options?.awaitServerBeforeExit ?? false;
    if (!effectiveActiveRoom) return;

    if (useWsTransport && wsActiveRoom) {
      const targetWs = wsActiveRoom;
      const isActivePlayer =
        targetWs.status === 'playing' && (playerSide === 'w' || playerSide === 'b');
      if (isActivePlayer) {
        wsClientRef.current?.resign(targetWs.roomId);
      }
      wsClientRef.current?.leaveRoom();
      setWsActiveRoom(null);
      setWsOptimisticPatch(null);
      setPendingExitAction(null);
      setConfirmingResign(false);
      setIsMatchChatOpen(false);
      onLiveMatchLockChange?.(false);
      if (showSummary && isActivePlayer) {
        setFinishedRoomSummary({
          matchId: targetWs.roomId,
          title: targetWs.title,
          winner: playerSide === 'w' ? 'b' : 'w',
          endReason,
          whiteName: targetWs.white?.name || copy.sideWhite,
          blackName: targetWs.black?.name || copy.sideBlack,
        });
      } else {
        setFinishedRoomSummary(null);
      }
      return;
    }

    if (isCloudMode && activeCloudMatchDoc) {
      const targetDoc = activeCloudMatchDoc;
      const resolvedSide: 'w' | 'b' | 'spectator' =
        targetDoc.whiteUid === activePlayerId
          ? 'w'
          : targetDoc.blackUid === activePlayerId
          ? 'b'
          : 'spectator';
      const isPlayingParticipant =
        targetDoc.status === 'playing' && (resolvedSide === 'w' || resolvedSide === 'b');
      const winnerSide: 'w' | 'b' | '' =
        resolvedSide === 'w' ? 'b' : resolvedSide === 'b' ? 'w' : '';

      // Clear active room immediately so either player exits with zero delay or blocking UI
      if (activePlayerId) {
        try {
          globalThis.sessionStorage?.removeItem(`${ACTIVE_MATCH_SESSION_KEY_PREFIX}${activePlayerId}`);
        } catch {
          // ignore
        }
      }
      lastObservedMatchRef.current = null;
      activeRoomLifecycleRef.current = {
        ...activeRoomLifecycleRef.current,
        matchDoc: null,
        side: null,
      };
      setActiveCloudMatchId(null);
      setActiveCloudMatchDoc(null);
      setOptimisticMatchPatch(null);
      setCloudChat([]);
      setPendingExitAction(null);
      setConfirmingResign(false);
      setIsMatchChatOpen(false);
      onLiveMatchLockChange?.(false);
      setFinishedRoomSummary(
        showSummary && isPlayingParticipant
          ? {
              matchId: targetDoc.matchId,
              title: targetDoc.title,
              winner: winnerSide,
              endReason,
              whiteName: targetDoc.whiteName || copy.sideWhite,
              blackName: targetDoc.blackName || copy.sideBlack,
            }
          : null
      );

      let finalizePromise: Promise<void> = Promise.resolve();
      if (targetDoc.status === 'waiting' && targetDoc.createdByUid === activePlayerId) {
        finalizePromise = deleteWaitingCloudMatch(targetDoc.matchId, targetDoc.code)
          .then(async (outcome) => {
            if (outcome !== 'already_playing') return;
            const latest = await fetchCloudMatchSnapshot(targetDoc.matchId).catch(() => null);
            if (!latest || latest.status !== 'playing') return;
            const latestSide: 'w' | 'b' | null =
              latest.whiteUid === activePlayerId
                ? 'w'
                : latest.blackUid === activePlayerId
                ? 'b'
                : null;
            if (!latestSide) return;
            await resignCloudMatch(latest.matchId, latestSide, endReason).catch(() => undefined);
            void removeRealtimeRoomNode(latest.matchId);
            const finishedLatest: FirestoreMatchDoc = {
              ...latest,
              status: 'finished',
              winner: latestSide === 'w' ? 'b' : 'w',
              endReason,
            };
            if (!committedRatingMatchIdsRef.current.has(latest.matchId)) {
              committedRatingMatchIdsRef.current.add(latest.matchId);
              await commitCloudMatchRating(finishedLatest, activePlayerId).catch(() => {
                committedRatingMatchIdsRef.current.delete(latest.matchId);
              });
            }
            if (!scheduledCleanupMatchIdsRef.current.has(latest.matchId)) {
              scheduledCleanupMatchIdsRef.current.add(latest.matchId);
              void deleteFinishedCloudMatchWhenReady(finishedLatest, activePlayerId);
            }
          })
          .catch(() => undefined);
      } else if (isPlayingParticipant) {
        const finishedDoc: FirestoreMatchDoc = {
          ...targetDoc,
          status: 'finished',
          winner: winnerSide,
          endReason,
        };
        const resignWrite = resignCloudMatch(targetDoc.matchId, resolvedSide, endReason).catch(
          () => undefined
        );
        void removeRealtimeRoomNode(targetDoc.matchId);
        finalizePromise = resignWrite.then(async () => {
          if (!committedRatingMatchIdsRef.current.has(targetDoc.matchId)) {
            committedRatingMatchIdsRef.current.add(targetDoc.matchId);
            await commitCloudMatchRating(finishedDoc, activePlayerId).catch(() => {
              committedRatingMatchIdsRef.current.delete(targetDoc.matchId);
            });
          }
          if (!scheduledCleanupMatchIdsRef.current.has(targetDoc.matchId)) {
            scheduledCleanupMatchIdsRef.current.add(targetDoc.matchId);
            if (awaitServerBeforeExit) {
              await deleteFinishedCloudMatchWhenReady(finishedDoc, activePlayerId).catch(
                () => undefined
              );
            } else {
              void deleteFinishedCloudMatchWhenReady(finishedDoc, activePlayerId);
            }
          }
        });
      } else if (
        targetDoc.status === 'finished' &&
        (resolvedSide === 'w' || resolvedSide === 'b')
      ) {
        finalizePromise = (async () => {
          if (!committedRatingMatchIdsRef.current.has(targetDoc.matchId)) {
            committedRatingMatchIdsRef.current.add(targetDoc.matchId);
            await commitCloudMatchRating(targetDoc, activePlayerId).catch(() => {
              committedRatingMatchIdsRef.current.delete(targetDoc.matchId);
            });
          }
          if (!scheduledCleanupMatchIdsRef.current.has(targetDoc.matchId)) {
            scheduledCleanupMatchIdsRef.current.add(targetDoc.matchId);
            void deleteCloudMatchAndArtifacts(targetDoc.matchId, targetDoc.code);
          }
        })();
      }

      if (awaitServerBeforeExit) {
        await Promise.race([
          finalizePromise,
          new Promise<void>((resolve) => {
            globalThis.setTimeout(resolve, 2500);
          }),
        ]);
      } else {
        void finalizePromise;
      }
    }
  };

  const endAndExitActiveMatchRef = useRef(endAndExitActiveMatch);
  endAndExitActiveMatchRef.current = endAndExitActiveMatch;

  // Automatically close an idle cloud waiting room if no opponent joins within the TTL window
  const waitingMatchCreatedMs =
    activeCloudMatchDoc?.createdAt && typeof activeCloudMatchDoc.createdAt.toMillis === 'function'
      ? activeCloudMatchDoc.createdAt.toMillis()
      : null;
  useEffect(() => {
    if (!isCloudMode || !activeCloudMatchDoc || !activePlayerId) return;
    if (activeCloudMatchDoc.status !== 'waiting') return;
    if (activeCloudMatchDoc.createdByUid !== activePlayerId) return;
    if (activeCloudMatchDoc.whiteUid && activeCloudMatchDoc.blackUid) return;

    const boundMatchId = activeCloudMatchDoc.matchId;
    const createdMs = waitingMatchCreatedMs ?? getSynchronizedServerNowMs();
    const remainingMs = Math.max(1_000, CLOUD_WAITING_ROOM_IDLE_TTL_MS - (getSynchronizedServerNowMs() - createdMs));

    const timerId = globalThis.setTimeout(() => {
      if (activeCloudMatchIdRef.current !== boundMatchId) return;
      const latest = lastObservedMatchRef.current;
      if (latest && latest.matchId === boundMatchId && latest.status !== 'waiting') return;
      void endAndExitActiveMatchRef.current({ endReason: 'abandoned', showSummary: false });
    }, remainingMs);

    return () => {
      globalThis.clearTimeout(timerId);
    };
  }, [
    activeCloudMatchDoc,
    activePlayerId,
    isCloudMode,
    waitingMatchCreatedMs,
  ]);

  const handleLeaveRoom = async () => {
    await endAndExitActiveMatch({ endReason: 'abandoned', showSummary: true });
  };

  const handleCopyRoomCode = async (code: string) => {
    try {
      await globalThis.navigator?.clipboard?.writeText(code);
      setCopiedCode(true);
      globalThis.setTimeout(() => setCopiedCode(false), 1600);
    } catch {
      // ignore
    }
  };

  const handleCopyInviteLink = async (code: string) => {
    try {
      const url = new URL(window.location.href);
      url.searchParams.set('room', code);
      await globalThis.navigator?.clipboard?.writeText(url.toString());
      setCopiedInviteLink(true);
      globalThis.setTimeout(() => setCopiedInviteLink(false), 1800);
    } catch {
      // ignore
    }
  };

  const playerSide: 'w' | 'b' | 'spectator' | null = useMemo(() => {
    if (!effectiveActiveRoom) return null;
    if (effectiveActiveRoom.white?.playerId === activePlayerId) return 'w';
    if (effectiveActiveRoom.black?.playerId === activePlayerId) return 'b';
    return 'spectator';
  }, [activePlayerId, effectiveActiveRoom]);

  const isLiveMatchLocked = Boolean(
    effectiveActiveRoom &&
      effectiveActiveRoom.status === 'playing' &&
      (playerSide === 'w' || playerSide === 'b')
  );

  // Never block workspace navigation; leaving an active match terminates it immediately for both players
  useEffect(() => {
    onLiveMatchLockChange?.(false);
  }, [onLiveMatchLockChange]);

  const activeRoomLifecycleRef = useRef<{
    uid: string;
    matchDoc: FirestoreMatchDoc | null;
    side: 'w' | 'b' | 'spectator' | null;
    explicitlySignedOut: boolean;
  }>({
    uid: activePlayerId,
    matchDoc: activeCloudMatchDoc,
    side: playerSide,
    explicitlySignedOut: false,
  });

  useEffect(() => {
    activeRoomLifecycleRef.current = {
      uid: activePlayerId,
      matchDoc: activeCloudMatchDoc,
      side: playerSide,
      explicitlySignedOut: false,
    };
  }, [activeCloudMatchDoc, activePlayerId, playerSide]);

  const forfeitOrCleanupMatchNow = useCallback(async (uid: string, docSnap: FirestoreMatchDoc, side: 'w' | 'b' | 'spectator' | null) => {
    if (!uid || !docSnap?.matchId) return;
    try {
      globalThis.sessionStorage?.removeItem(`${ACTIVE_MATCH_SESSION_KEY_PREFIX}${uid}`);
    } catch {
      // ignore
    }

    if (docSnap.status === 'waiting' && docSnap.createdByUid === uid) {
      const outcome = await deleteWaitingCloudMatch(docSnap.matchId, docSnap.code).catch(() => 'deleted' as const);
      if (outcome !== 'already_playing') return;
      const latest = await fetchCloudMatchSnapshot(docSnap.matchId).catch(() => null);
      if (!latest || latest.status !== 'playing') return;
      docSnap = latest;
      side = latest.whiteUid === uid ? 'w' : latest.blackUid === uid ? 'b' : 'spectator';
    }

    if (docSnap.status === 'playing' && (side === 'w' || side === 'b')) {
      await resignCloudMatch(docSnap.matchId, side, 'abandoned').catch(() => undefined);
      const finishedSnapshot: FirestoreMatchDoc = {
        ...docSnap,
        status: 'finished',
        winner: side === 'w' ? 'b' : 'w',
        endReason: 'abandoned',
      };
      if (!committedRatingMatchIdsRef.current.has(docSnap.matchId)) {
        committedRatingMatchIdsRef.current.add(docSnap.matchId);
        await commitCloudMatchRating(finishedSnapshot, uid).catch(() => {
          committedRatingMatchIdsRef.current.delete(docSnap.matchId);
        });
      }
      scheduledCleanupMatchIdsRef.current.add(docSnap.matchId);
      await deleteFinishedCloudMatchWhenReady(finishedSnapshot, uid);
      return;
    }

    if (docSnap.status === 'finished' && (docSnap.whiteUid === uid || docSnap.blackUid === uid)) {
      if (!committedRatingMatchIdsRef.current.has(docSnap.matchId)) {
        committedRatingMatchIdsRef.current.add(docSnap.matchId);
        await commitCloudMatchRating(docSnap, uid).catch(() => {
          committedRatingMatchIdsRef.current.delete(docSnap.matchId);
        });
      }
      scheduledCleanupMatchIdsRef.current.add(docSnap.matchId);
      await deleteFinishedCloudMatchWhenReady(docSnap, uid);
    }
  }, []);

  // Ensure any active or waiting room is ended & deleted if user signs out from anywhere (including header)
  useEffect(() => {
    return registerPreSignOutCleanup(async (uid) => {
      const snap = activeRoomLifecycleRef.current;
      snap.explicitlySignedOut = true;
      if (wsClientRef.current?.isConnected() && wsActiveRoomRef.current) {
        wsClientRef.current.leaveRoom();
        setWsActiveRoom(null);
      }
      if (snap.matchDoc && snap.uid === uid) {
        await forfeitOrCleanupMatchNow(uid, snap.matchDoc, snap.side);
      }
    });
  }, [forfeitOrCleanupMatchNow]);

  // If leaving the Online Arena tab (component unmount), forfeit active match & auto-delete room immediately
  useEffect(() => {
    return () => {
      onLiveMatchLockChange?.(false);
      if (wsClientRef.current?.isConnected() && wsActiveRoomRef.current) {
        wsClientRef.current.leaveRoom();
      }
      const snap = activeRoomLifecycleRef.current;
      if (!snap.explicitlySignedOut && snap.uid && snap.matchDoc) {
        void forfeitOrCleanupMatchNow(snap.uid, snap.matchDoc, snap.side);
      }
    };
  }, [forfeitOrCleanupMatchNow, onLiveMatchLockChange]);

  // Clear pending exit modal if the match finishes naturally
  useEffect(() => {
    if (!isLiveMatchLocked && pendingExitAction) {
      setPendingExitAction(null);
      setExitActionBusy(false);
    }
  }, [isLiveMatchLocked, pendingExitAction]);

  // If the parent workspace requests navigation during a live match, end the match immediately and navigate
  const lastBlockedNonceRef = useRef<number>(0);
  useEffect(() => {
    if (!blockedNavigationRequest || blockedNavigationRequest.nonce === lastBlockedNonceRef.current) {
      return;
    }
    lastBlockedNonceRef.current = blockedNavigationRequest.nonce;
    const targetTab = blockedNavigationRequest.targetTab;
    void endAndExitActiveMatch({ endReason: 'abandoned', showSummary: false });
    if (onConfirmLeaveToTab) {
      onConfirmLeaveToTab(targetTab);
    } else {
      onBackToMain();
    }
  }, [blockedNavigationRequest]);

  // Browser close/refresh immediately ends active playing matches or deletes waiting rooms without trapping navigation
  useEffect(() => {
    if (typeof window === 'undefined') return;
    const hasActiveWsRoom = Boolean(
      useWsTransport &&
        wsActiveRoom &&
        (wsActiveRoom.status === 'waiting' || wsActiveRoom.status === 'playing')
    );

    const handlePageHide = () => {
      if (hasActiveWsRoom) {
        if (wsActiveRoom?.status === 'playing' && (playerSide === 'w' || playerSide === 'b')) {
          wsClientRef.current?.resign(wsActiveRoom.roomId);
        }
        wsClientRef.current?.leaveRoom();
        void sendKeepaliveRoomLeave({
          playerId: activePlayerId,
          sessionId: tabSessionId,
          externalServerUrl,
          externalServerId,
          firebaseIdToken: null,
        });
      }
      const snap = activeRoomLifecycleRef.current;
      if (isCloudMode && snap.matchDoc && snap.uid) {
        if (snap.matchDoc.status === 'waiting' && snap.matchDoc.createdByUid === snap.uid) {
          try {
            globalThis.sessionStorage?.removeItem(`${ACTIVE_MATCH_SESSION_KEY_PREFIX}${snap.uid}`);
          } catch {
            // ignore
          }
          void deleteWaitingCloudMatch(snap.matchDoc.matchId, snap.matchDoc.code).catch(() => undefined);
          void removeRealtimeRoomNode(snap.matchDoc.matchId);
        } else if (snap.matchDoc.status === 'playing' && (snap.side === 'w' || snap.side === 'b')) {
          try {
            globalThis.sessionStorage?.removeItem(`${ACTIVE_MATCH_SESSION_KEY_PREFIX}${snap.uid}`);
          } catch {
            // ignore
          }
          void resignCloudMatch(snap.matchDoc.matchId, snap.side, 'abandoned').catch(() => undefined);
          void removeRealtimeRoomNode(snap.matchDoc.matchId);
        } else if (snap.matchDoc.status === 'finished') {
          void deleteCloudMatchAndArtifacts(snap.matchDoc.matchId, snap.matchDoc.code);
          void removeRealtimeRoomNode(snap.matchDoc.matchId);
        }
      }
    };

    window.addEventListener('pagehide', handlePageHide);
    return () => {
      window.removeEventListener('pagehide', handlePageHide);
    };
  }, [
    activePlayerId,
    externalServerId,
    externalServerUrl,
    isCloudMode,
    playerSide,
    tabSessionId,
    useWsTransport,
    wsActiveRoom,
  ]);

  const executeForfeitAndExit = async (mode: 'leave' | 'sign_out') => {
    if (exitActionBusy) return;
    const actionSnapshot = pendingExitAction;
    setExitActionBusy(true);
    setErrorBanner(null);
    try {
      await endAndExitActiveMatch({
        endReason: 'abandoned',
        showSummary: mode === 'leave' && !actionSnapshot,
        awaitServerBeforeExit: mode === 'sign_out',
      });
      if (mode === 'sign_out' && user) {
        await signOut();
      }
      if (mode === 'leave') {
        if (actionSnapshot?.type === 'leave_to_tab') {
          if (onConfirmLeaveToTab) {
            onConfirmLeaveToTab(actionSnapshot.targetTab);
          } else {
            onBackToMain();
          }
        } else if (actionSnapshot?.type === 'switch_subtab') {
          setViewTab(actionSnapshot.targetSubTab);
        }
      }
    } catch (err) {
      setErrorBanner(formatCloudError(err));
    } finally {
      setExitActionBusy(false);
    }
  };

  const handleAttemptBackToMain = () => {
    if (effectiveActiveRoom) {
      void endAndExitActiveMatch({ endReason: 'abandoned', showSummary: false });
    }
    onBackToMain();
  };

  const handleAttemptLeaveRoom = () => {
    void endAndExitActiveMatch({ endReason: 'abandoned', showSummary: true });
  };

  const handleAttemptSignOut = () => {
    void (async () => {
      if (effectiveActiveRoom) {
        await endAndExitActiveMatch({
          endReason: 'abandoned',
          showSummary: false,
          awaitServerBeforeExit: true,
        });
      }
      await signOut();
    })();
  };

  const handleAttemptSwitchViewTab = (nextTab: 'arena' | 'rankings') => {
    if (effectiveActiveRoom && nextTab !== 'arena') {
      void endAndExitActiveMatch({ endReason: 'abandoned', showSummary: false });
    }
    setViewTab(nextTab);
  };

  const canMoveOnline = Boolean(
    effectiveActiveRoom &&
      effectiveActiveRoom.status === 'playing' &&
      (playerSide === 'w' || playerSide === 'b') &&
      effectiveActiveRoom.turn === playerSide
  );

  const handleOnlineMoveAttempt = useCallback(
    (from: string, to: string, promotion?: string): boolean => {
      if (!effectiveActiveRoom || !canMoveOnline) {
        return false;
      }

      if (useWsTransport && wsActiveRoom && wsClientRef.current) {
        try {
          const probe = new Chess(effectiveActiveRoom.fen);
          const result = probe.move({
            from,
            to,
            promotion: promotion || 'q',
          });
          if (!result) return false;
          const uci = `${result.from}${result.to}${result.promotion ?? ''}`;
          const clientMoveId = `mv_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;
          const sentOrQueued = wsClientRef.current.makeMove(
            wsActiveRoom.roomId,
            from,
            to,
            promotion || result.promotion,
            clientMoveId
          );
          if (!sentOrQueued) {
            return false;
          }
          setErrorBanner(null);
          setWsOptimisticPatch({
            roomId: wsActiveRoom.roomId,
            baseMovesLen: effectiveActiveRoom.moves.length,
            fen: probe.fen(),
            turn: probe.turn(),
            lastMove: {
              from: result.from,
              to: result.to,
              san: result.san,
              uci,
            },
            moves: [
              ...effectiveActiveRoom.moves,
              {
                ply: effectiveActiveRoom.moves.length + 1,
                san: result.san,
                uci,
                fen: probe.fen(),
                by: effectiveActiveRoom.turn,
                timestamp: Date.now(),
              },
            ],
          });
          return true;
        } catch {
          return false;
        }
      }

      if (!isCloudMode || !activeCloudMatchDoc || submittingMoveRef.current) {
        return false;
      }
      const baseMatchDoc = activeCloudMatchDoc;
      let moveResult: { fen: string; turn: 'w' | 'b'; from: string; to: string; san: string };
      try {
        const probe = new Chess(baseMatchDoc.fen);
        const result = probe.move({
          from,
          to,
          promotion: promotion || 'q',
        });
        if (!result) return false;
        moveResult = {
          fen: probe.fen(),
          turn: probe.turn(),
          from: result.from,
          to: result.to,
          san: result.san,
        };
      } catch {
        return false;
      }

      submittingMoveRef.current = true;
      setErrorBanner(null);
      setOptimisticMatchPatch({
        matchId: baseMatchDoc.matchId,
        baseMoveCount: baseMatchDoc.moveCount,
        fen: moveResult.fen,
        turn: moveResult.turn,
        lastMoveFrom: moveResult.from,
        lastMoveTo: moveResult.to,
        lastMoveSan: moveResult.san,
        movesSan: [...(baseMatchDoc.movesSan ?? []), moveResult.san].slice(-300),
      });

      const elapsedMs = effectiveActiveRoom.lastClockSyncAt
        ? Math.max(0, getSynchronizedServerNowMs() - effectiveActiveRoom.lastClockSyncAt)
        : 0;

      const resyncMatchAfterMoveFailure = () => {
        const targetMatchId = baseMatchDoc.matchId;
        void fetchCloudMatchSnapshot(targetMatchId)
          .then((latest) => {
            if (
              activeCloudMatchIdRef.current === targetMatchId &&
              latest &&
              latest.matchId === targetMatchId &&
              isCloudMatchSnapshotNewerOrEqual(lastObservedMatchRef.current, latest)
            ) {
              lastObservedMatchRef.current = latest;
              cloudLiveStore.activeMatch.onDataChange(latest);
            }
          })
          .catch(() => undefined);
      };

      void submitCloudMove(baseMatchDoc, from, to, promotion, elapsedMs)
        .then((accepted) => {
          if (!accepted) {
            setOptimisticMatchPatch(null);
            setErrorBanner(formatCloudError(new Error('Move was rejected before commit.')));
            resyncMatchAfterMoveFailure();
          } else {
            setConnStatus('connected');
          }
        })
        .catch((err) => {
          setOptimisticMatchPatch(null);
          setConnStatus('reconnecting');
          setErrorBanner(formatCloudError(err));
          resyncMatchAfterMoveFailure();
        })
        .finally(() => {
          submittingMoveRef.current = false;
        });
      return true;
    },
    [
      activeCloudMatchDoc,
      canMoveOnline,
      effectiveActiveRoom,
      formatCloudError,
      isCloudMode,
      useWsTransport,
      wsActiveRoom,
    ]
  );

  const handleWarmupMoveAttempt = useCallback((from: string, to: string, promotion?: string): boolean => {
    try {
      const result = warmupChessRef.current.move({
        from,
        to,
        promotion: promotion || 'q',
      });
      if (!result) return false;
      setWarmupFen(warmupChessRef.current.fen());
      setWarmupLastMove({ from: result.from, to: result.to });
      setWarmupMoves((prev) => [...prev, result.san]);
      return true;
    } catch {
      return false;
    }
  }, []);

  const handleResetWarmupBoard = () => {
    warmupChessRef.current.reset();
    setWarmupFen(warmupChessRef.current.fen());
    setWarmupLastMove(null);
    setWarmupMoves([]);
    warmupChessClock.resetClock();
  };

  const handleSendFloatingChat = async (rawText: string): Promise<boolean> => {
    if (!effectiveActiveRoom) return false;
    const text = rawText.trim();
    if (!text) return false;

    if (useWsTransport && wsActiveRoom && wsClientRef.current) {
      return wsClientRef.current.sendChat(wsActiveRoom.roomId, text);
    }

    if (!isCloudMode || !isCloudMatchParticipant) return false;
    const profileForChat = buildActiveCloudProfile();
    try {
      await sendCloudMatchChat(effectiveActiveRoom.roomId, profileForChat, text);
      return true;
    } catch (err) {
      setErrorBanner(formatCloudError(err));
      return false;
    }
  };

  const handleOfferDraw = async () => {
    if (!effectiveActiveRoom || (playerSide !== 'w' && playerSide !== 'b')) return;
    if (useWsTransport && wsActiveRoom && wsClientRef.current) {
      wsClientRef.current.offerDraw(wsActiveRoom.roomId);
      return;
    }
    if (!isCloudMode) return;
    try {
      await offerOrRespondCloudDraw(effectiveActiveRoom.roomId, { type: 'offer', side: playerSide });
    } catch (err) {
      setErrorBanner(formatCloudError(err));
    }
  };

  const handleRespondDraw = async (accept: boolean) => {
    if (!effectiveActiveRoom) return;
    if (useWsTransport && wsActiveRoom && wsClientRef.current) {
      wsClientRef.current.respondDraw(wsActiveRoom.roomId, accept);
      return;
    }
    if (!isCloudMode) return;
    try {
      await offerOrRespondCloudDraw(effectiveActiveRoom.roomId, { type: 'respond', accept });
    } catch (err) {
      setErrorBanner(formatCloudError(err));
    }
  };

  const handleResign = async () => {
    if (!effectiveActiveRoom || (playerSide !== 'w' && playerSide !== 'b')) return;
    await endAndExitActiveMatch({ endReason: 'resignation', showSummary: true });
  };

  const handleRematch = async () => {
    if (!effectiveActiveRoom || (playerSide !== 'w' && playerSide !== 'b')) {
      return;
    }
    const swappedSide = playerSide === 'w' ? 'b' : 'w';
    if (useWsTransport && wsClientRef.current?.isConnected()) {
      setFinishedRoomSummary(null);
      setConfirmingResign(false);
      wsClientRef.current.createRoom(
        effectiveActiveRoom.title,
        effectiveActiveRoom.timeControlId,
        swappedSide,
        effectiveActiveRoom.isPrivate
      );
      return;
    }
    if (!isCloudMode) return;
    const profileForRematch = buildActiveCloudProfile();
    const prevRoomId = effectiveActiveRoom.roomId;
    try {
      const { matchId: nextId, initialDoc } = await createCloudRoom(
        profileForRematch,
        `${effectiveActiveRoom.title}`,
        effectiveActiveRoom.timeControlId,
        swappedSide,
        effectiveActiveRoom.isPrivate
      );
      if (initialDoc.code) {
        const rematchLabel = inlineLabels.rematchReady(initialDoc.code);
        await sendCloudMatchChat(prevRoomId, profileForRematch, rematchLabel).catch(() => undefined);
      }
      lastObservedMatchRef.current = initialDoc;
      setFinishedRoomSummary(null);
      setConfirmingResign(false);
      setActiveCloudMatchId(nextId);
      setActiveCloudMatchDoc(initialDoc);
      setViewTab('arena');
      scrollToWaitingOrMatchArena();
    } catch (err) {
      setErrorBanner(formatCloudError(err));
    }
  };

  const liveClocks = useMemo(() => {
    if (!effectiveActiveRoom) return { whiteMs: 0, blackMs: 0 };
    if (effectiveActiveRoom.status !== 'playing') {
      return { whiteMs: effectiveActiveRoom.whiteTimeMs, blackMs: effectiveActiveRoom.blackTimeMs };
    }
    const serverNow = useWsTransport
      ? nowMs + (getEstimatedServerTimestampMs() - Date.now())
      : getSynchronizedServerNowMs(nowMs);
    const elapsed = effectiveActiveRoom.lastClockSyncAt
      ? Math.max(0, serverNow - effectiveActiveRoom.lastClockSyncAt)
      : 0;
    return {
      whiteMs:
        effectiveActiveRoom.turn === 'w'
          ? Math.max(0, effectiveActiveRoom.whiteTimeMs - elapsed)
          : effectiveActiveRoom.whiteTimeMs,
      blackMs:
        effectiveActiveRoom.turn === 'b'
          ? Math.max(0, effectiveActiveRoom.blackTimeMs - elapsed)
          : effectiveActiveRoom.blackTimeMs,
    };
  }, [effectiveActiveRoom, nowMs, useWsTransport]);

  // Low-time WebAudio alerts + automatic Firebase timeout claiming for live matches
  useEffect(() => {
    if (!effectiveActiveRoom || effectiveActiveRoom.status !== 'playing') {
      claimedTimeoutMatchIdRef.current = null;
      return;
    }

    if (liveClockAlertRef.current.matchId !== effectiveActiveRoom.roomId) {
      liveClockAlertRef.current = {
        matchId: effectiveActiveRoom.roomId,
        w: 999,
        b: 999,
        flagged: false,
      };
    }

    const activeSide = effectiveActiveRoom.turn;
    const activeMs = activeSide === 'w' ? liveClocks.whiteMs : liveClocks.blackMs;

    if (clockSoundEnabled) {
      const prevWarned = liveClockAlertRef.current[activeSide];
      const sec = Math.ceil(activeMs / 1000);
      if (activeMs === 0 && !liveClockAlertRef.current.flagged) {
        liveClockAlertRef.current.flagged = true;
        playTimeoutFlagSound();
      } else if (
        activeMs > 0 &&
        activeMs <= CRITICAL_TIME_WARNING_MS &&
        sec < prevWarned
      ) {
        liveClockAlertRef.current[activeSide] = sec;
        playLowTimeAlertSound(true);
      } else if (
        activeMs > CRITICAL_TIME_WARNING_MS &&
        activeMs <= LOW_TIME_WARNING_MS &&
        prevWarned > 20
      ) {
        liveClockAlertRef.current[activeSide] = 20;
        playLowTimeAlertSound(false);
      }
    }

    if (
      activeMs <= 0 &&
      isCloudMode &&
      activeCloudMatchDoc &&
      activeCloudMatchDoc.status === 'playing' &&
      (playerSide === 'w' || playerSide === 'b') &&
      claimedTimeoutMatchIdRef.current !== activeCloudMatchDoc.matchId &&
      Date.now() - lastTimeoutAttemptMsRef.current >= 2500
    ) {
      claimedTimeoutMatchIdRef.current = activeCloudMatchDoc.matchId;
      lastTimeoutAttemptMsRef.current = Date.now();
      void claimCloudTimeout(
        activeCloudMatchDoc.matchId,
        activeCloudMatchDoc.turn,
        liveClocks.whiteMs,
        liveClocks.blackMs
      ).catch(() => {
        claimedTimeoutMatchIdRef.current = null;
      });
    }
  }, [
    activeCloudMatchDoc,
    clockSoundEnabled,
    effectiveActiveRoom,
    isCloudMode,
    liveClocks.blackMs,
    liveClocks.whiteMs,
    playerSide,
  ]);

  const searchElapsedMs = useMemo(() => {
    if (!effectiveMatchmakingStatus.searching || !effectiveMatchmakingStatus.startedAt) return 0;
    return Math.max(0, nowMs - effectiveMatchmakingStatus.startedAt);
  }, [effectiveMatchmakingStatus.searching, effectiveMatchmakingStatus.startedAt, nowMs]);

  const filteredRooms = useMemo(() => {
    const now = getSynchronizedServerNowMs();
    return effectiveRooms.filter((room) => {
      if (!isRoomSummaryActive(room, now, false)) {
        return false;
      }
      if (lobbyTimeFilter !== 'ALL' && room.timeControlId !== lobbyTimeFilter) {
        return false;
      }
      if (lobbyCountryFilter !== 'ALL') {
        const matchWhite = room.white?.country === lobbyCountryFilter;
        const matchBlack = room.black?.country === lobbyCountryFilter;
        if (!matchWhite && !matchBlack) return false;
      }
      return true;
    });
  }, [effectiveRooms, lobbyCountryFilter, lobbyTimeFilter]);

  const filteredRankings = useMemo(() => {
    return effectiveLeaderboard.rankings.filter((p) => {
      if (rankingsCountryFilter !== 'ALL' && p.country !== rankingsCountryFilter) {
        return false;
      }
      return true;
    });
  }, [effectiveLeaderboard.rankings, rankingsCountryFilter]);

  const selfRankIndex = useMemo(() => {
    const idx = effectiveLeaderboard.rankings.findIndex((p) => p.playerId === activePlayerId);
    return idx >= 0 ? idx + 1 : null;
  }, [activePlayerId, effectiveLeaderboard.rankings]);

  const movePairs = useMemo(() => {
    const sourceMoves = effectiveActiveRoom
      ? effectiveActiveRoom.moves.map((m) => m.san)
      : warmupMoves;
    const pairs: { moveNumber: number; white?: string; black?: string }[] = [];
    for (let i = 0; i < sourceMoves.length; i += 2) {
      pairs.push({
        moveNumber: Math.floor(i / 2) + 1,
        white: sourceMoves[i],
        black: sourceMoves[i + 1],
      });
    }
    return pairs;
  }, [effectiveActiveRoom, warmupMoves]);

  // Lightweight Stockfish win% calculation beside player names for Arena and Warmup boards
  const activeArenaFen = effectiveActiveRoom?.fen ?? null;
  useEffect(() => {
    if (!activeArenaFen) {
      setArenaWinProbWhite(50);
      return;
    }
    const seq = ++arenaEvalSeqRef.current;
    const timer = globalThis.setTimeout(() => {
      void localStockfishEngine
        .analyze(activeArenaFen, 9, 1, 2400, false)
        .then((res) => {
          if (arenaEvalSeqRef.current === seq) {
            setArenaWinProbWhite(res.winProbabilityWhite);
          }
        })
        .catch(() => undefined);
    }, 120);
    return () => globalThis.clearTimeout(timer);
  }, [activeArenaFen]);

  useEffect(() => {
    if (activeArenaFen) return;
    const seq = ++warmupEvalSeqRef.current;
    const timer = globalThis.setTimeout(() => {
      void localStockfishEngine
        .analyze(warmupFen, 9, 1, 2400, false)
        .then((res) => {
          if (warmupEvalSeqRef.current === seq) {
            setWarmupWinProbWhite(res.winProbabilityWhite);
          }
        })
        .catch(() => undefined);
    }, 120);
    return () => globalThis.clearTimeout(timer);
  }, [activeArenaFen, warmupFen]);

  const arenaWinPercentages = useMemo(
    () => resolveBoardWinPercentages(effectiveActiveRoom?.fen ?? warmupFen, arenaWinProbWhite),
    [arenaWinProbWhite, effectiveActiveRoom?.fen, warmupFen]
  );

  const renderSeatCard = (
    seat: OnlineRoomSeat | null,
    side: 'w' | 'b',
    clockMs: number,
    isTurn: boolean,
    eloDeltaValue?: number,
    winPct?: number,
    winPctLabel?: string
  ) => {
    const country = seat ? getCountryByCode(seat.country) : null;
    const seatPlatform: ClientPlatform = seat?.platform ?? 'web';
    const isPlaying = effectiveActiveRoom?.status === 'playing';
    const isFlagged = (isPlaying || effectiveActiveRoom?.endReason === 'timeout') && clockMs <= 0;
    const isCriticalTime = isPlaying && !isFlagged && clockMs <= CRITICAL_TIME_WARNING_MS;
    const isLowTime = isPlaying && !isFlagged && !isCriticalTime && clockMs <= LOW_TIME_WARNING_MS;
    const resolvedWinPct = typeof winPct === 'number' ? winPct : 50;
    const resolvedWinLabel = winPctLabel ?? `${resolvedWinPct.toFixed(1)}%`;
    return (
      <div
        className={`flex items-center justify-between gap-3 px-4 py-2.5 rounded-xl border transition-all duration-150 ${
          isFlagged
            ? 'border-rose-500/80 bg-rose-600/20'
            : isCriticalTime && isTurn
            ? 'border-rose-400/80 bg-rose-500/15 shadow-[0_0_0_1px_rgba(244,63,94,0.28)]'
            : isLowTime && isTurn
            ? 'border-amber-400/75 bg-amber-500/12 shadow-[0_0_0_1px_rgba(251,191,36,0.22)]'
            : isTurn
            ? 'border-cyan-400/60 bg-cyan-500/10 shadow-[0_0_0_1px_rgba(34,211,238,0.18)]'
            : 'border-slate-700/60 bg-[#0D131F]/80'
        }`}
      >
        <div className="flex items-center gap-2.5 min-w-0">
          <span
            className={`w-3.5 h-3.5 rounded-sm border shrink-0 ${
              side === 'w'
                ? 'bg-slate-100 border-slate-300'
                : 'bg-slate-900 border-slate-400'
            }`}
          />
          {seat && country ? (
            <div className="min-w-0">
              <div className="flex items-center gap-1.5 flex-wrap min-w-0">
                <span className="text-base leading-none shrink-0" aria-hidden="true">
                  {country.flag}
                </span>
                <span className="font-bold text-sm sm:text-base text-white truncate">
                  {seat.name}
                </span>
                <span
                  dir="ltr"
                  title="Stockfish Win %"
                  className={`inline-flex items-center px-1.5 py-0.5 rounded text-[11px] font-mono font-bold tabular-nums border shrink-0 ${
                    resolvedWinPct >= 55
                      ? 'bg-emerald-500/20 text-emerald-200 border-emerald-400/55'
                      : resolvedWinPct <= 45
                      ? 'bg-rose-500/15 text-rose-200 border-rose-400/45'
                      : 'bg-slate-800/90 text-cyan-200 border-slate-600/70'
                  }`}
                >
                  {resolvedWinLabel}
                </span>
                <span className="text-slate-600" aria-hidden="true">·</span>
                <span className="inline-flex items-center gap-1 text-[11px] font-medium text-cyan-300">
                  <PlatformIcon platform={seatPlatform} className="w-3 h-3" />
                  <span>{PLATFORM_LABELS[seatPlatform][language]}</span>
                </span>
                {seat.playerId === activePlayerId && (
                  <>
                    <span className="text-slate-600" aria-hidden="true">·</span>
                    <span className="text-[11px] font-bold text-cyan-300">
                      {copy.youBadge}
                    </span>
                  </>
                )}
                {typeof eloDeltaValue === 'number' && eloDeltaValue !== 0 && (
                  <>
                    <span className="text-slate-600" aria-hidden="true">·</span>
                    <span
                      dir="ltr"
                      className={`text-xs font-mono font-bold tabular-nums ${
                        eloDeltaValue > 0 ? 'text-emerald-300' : 'text-rose-300'
                      }`}
                    >
                      {eloDeltaValue > 0 ? `+${eloDeltaValue}` : eloDeltaValue}
                    </span>
                  </>
                )}
              </div>
              <div className="flex items-center gap-2 text-xs text-slate-300 mt-0.5">
                <span>{country.names[language]}</span>
                <span className="text-slate-600" aria-hidden="true">·</span>
                <span className="font-mono font-semibold text-amber-300 tabular-nums" dir="ltr">
                  Elo {seat.elo}
                </span>
                {!seat.connected && (
                  <span className="text-rose-300 font-semibold">· Offline</span>
                )}
              </div>
            </div>
          ) : (
            <div className="flex items-center gap-2 min-w-0">
              <span className="text-sm text-slate-400 italic">{copy.emptySeat}</span>
              <span
                dir="ltr"
                title="Stockfish Win %"
                className="inline-flex items-center px-1.5 py-0.5 rounded text-[11px] font-mono font-bold tabular-nums bg-slate-800/90 text-cyan-200 border border-slate-600/70 shrink-0"
              >
                {resolvedWinLabel}
              </span>
            </div>
          )}
        </div>

        <div className="flex items-center gap-2 shrink-0">
          {(isFlagged || isCriticalTime || isLowTime) && (
            <span
              className={`hidden sm:inline-flex items-center gap-1 text-[11px] font-bold px-2 py-0.5 rounded-md border ${
                isFlagged || isCriticalTime
                  ? 'bg-rose-500/20 border-rose-400/60 text-rose-200'
                  : 'bg-amber-500/20 border-amber-400/60 text-amber-200'
              }`}
            >
              <AlertTriangle className="w-3 h-3 shrink-0" />
              <span>{isFlagged ? copy.clockTimeOut : copy.clockLowTime}</span>
            </span>
          )}
          <div
            dir="ltr"
            className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg font-mono font-bold text-base sm:text-lg tabular-nums border transition-colors duration-150 shrink-0 ${
              isFlagged
                ? 'bg-rose-600/30 border-rose-400 text-rose-100'
                : isCriticalTime
                ? `bg-rose-500/25 border-rose-400 text-rose-100 ${isTurn ? 'animate-pulse' : ''}`
                : isLowTime
                ? 'bg-amber-500/20 border-amber-400/70 text-amber-100'
                : isTurn
                ? 'bg-cyan-400 text-slate-950 border-cyan-300 shadow-sm'
                : 'bg-slate-900/90 border-slate-700/70 text-slate-100'
            }`}
          >
            <Clock className="w-4 h-4 shrink-0" />
            <span>{formatChessClockMs(clockMs, true)}</span>
          </div>
        </div>
      </div>
    );
  };

  const topSeatSide: 'w' | 'b' = playerSide === 'b' ? 'w' : 'b';
  const bottomSeatSide: 'w' | 'b' = playerSide === 'b' ? 'b' : 'w';
  const selfCountry = getCountryByCode(countryCode);

  return (
    <section dir={meta.dir} className="space-y-4 sm:space-y-6">
      {/* 1. Top Header Box containing "Back to Main Workspace" */}
      <div className="flex flex-wrap items-center justify-between gap-3 p-4 sm:p-5 rounded-2xl border border-slate-700/60 bg-[#111827]/35 backdrop-blur-md shadow-xl">
        <div className="flex items-start sm:items-center gap-3">
          <button
            type="button"
            onClick={handleAttemptBackToMain}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs sm:text-sm font-bold border rounded-xl transition-all duration-150 active:scale-[0.985] shrink-0 cursor-pointer text-slate-100 bg-slate-800/80 hover:bg-slate-700/80 border-slate-700/80"
          >
            <ArrowLeft className="w-4 h-4 shrink-0" />
            <span>{copy.backToWorkspace}</span>
          </button>
          <div>
            <div className="flex items-center gap-2">
              <Globe2 className="w-5 h-5 text-cyan-300 shrink-0" />
              <h2 className="text-base sm:text-xl font-bold text-white tracking-tight">{copy.pageTitle}</h2>
            </div>
            <p className="text-xs sm:text-sm text-slate-300 mt-0.5">{copy.pageSubtitle}</p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2.5 shrink-0">
          <span
            dir="ltr"
            title={tabSessionId}
            className="text-[11px] font-mono px-2 py-1 rounded-md border border-slate-700/80 bg-slate-900/75 text-cyan-300"
          >
            {isGuestSession
              ? `${inlineLabels.guestWord} · ${tabSessionId.slice(-8)}`
              : `ID · ${tabSessionId.slice(-8)}`}
          </span>
          {isRegisteredAccount && user ? (
            <>
              <span className="text-xs sm:text-sm font-semibold text-slate-200">
                {user.displayName || user.email || displayName}
              </span>
              <button
                type="button"
                disabled={authBusy}
                onClick={() => setShowTwoFactorModal(true)}
                title={inlineLabels.twoFaTitle}
                className={`inline-flex items-center gap-1.5 px-2.5 py-1.5 text-xs font-bold rounded-lg border transition-all duration-150 cursor-pointer ${
                  enrolledMfaFactors.length > 0
                    ? 'text-emerald-200 bg-emerald-500/15 hover:bg-emerald-500/25 border-emerald-400/50'
                    : 'text-amber-200 bg-amber-500/15 hover:bg-amber-500/25 border-amber-400/50'
                }`}
              >
                <ShieldCheck className="w-3.5 h-3.5" />
                <span>{enrolledMfaFactors.length > 0 ? '2FA ✓' : '2FA'}</span>
              </button>
              <button
                type="button"
                disabled={authBusy}
                onClick={handleAttemptSignOut}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-bold text-slate-200 bg-slate-800/80 hover:bg-slate-700 border border-slate-700/80 rounded-lg transition-all duration-150 cursor-pointer"
              >
                <LogOut className="w-3.5 h-3.5" />
                <span>{copy.cloudSignOutBtn}</span>
              </button>
            </>
          ) : (
            <button
              type="button"
              disabled={!authReady || authBusy}
              onClick={() => {
                clearAuthError();
                setErrorBanner(null);
                setShowAuthModal(true);
              }}
              className="inline-flex items-center gap-2 px-3.5 py-1.5 text-xs sm:text-sm font-bold text-slate-100 bg-slate-800/90 hover:bg-slate-700 border border-slate-600/80 active:scale-[0.985] disabled:opacity-60 rounded-xl transition-all duration-150 shadow-sm cursor-pointer"
            >
              <LogIn className="w-4 h-4 text-cyan-300" />
              <span>{copy.cloudSignInBtn}</span>
            </button>
          )}
        </div>
      </div>

      {errorBanner && (
        <div className="space-y-2 px-4 py-3 rounded-lg border border-rose-400/60 bg-rose-950/60 text-rose-100 text-xs sm:text-sm">
          <div className="flex items-center justify-between gap-3">
            <div className="flex items-center gap-2">
              <ShieldAlert className="w-4 h-4 text-rose-300 shrink-0" />
              <span>{errorBanner}</span>
            </div>
            <button
              type="button"
              onClick={() => {
                clearAuthError();
                setErrorBanner(null);
              }}
              className="text-xs font-bold text-rose-200 hover:text-white px-2 py-0.5"
            >
              ✕
            </button>
          </div>

          {authErrorInfo?.code === 'auth/unauthorized-domain' && (
            <div className="pt-2 border-t border-rose-400/30 text-[11px] sm:text-xs text-amber-100 space-y-1.5">
              <p className="font-semibold">
                {inlineLabels.unauthorizedDomainHint(authErrorInfo.hostname)}
              </p>
              <div className="flex flex-wrap items-center gap-2">
                <code dir="ltr" className="px-2 py-0.5 rounded bg-slate-950/80 border border-slate-700 font-mono text-cyan-200">
                  {authErrorInfo.hostname}
                </code>
                <button
                  type="button"
                  onClick={() => {
                    void navigator.clipboard?.writeText(authErrorInfo.hostname);
                    setCopiedDomainHint(true);
                    globalThis.setTimeout(() => setCopiedDomainHint(false), 1500);
                  }}
                  className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-slate-800 hover:bg-slate-700 text-slate-100 border border-slate-600 cursor-pointer"
                >
                  {copiedDomainHint ? <Check className="w-3 h-3 text-emerald-300" /> : <Copy className="w-3 h-3" />}
                  <span>{inlineLabels.copyDomain}</span>
                </button>
              </div>
              <div className="flex flex-wrap items-center gap-2 text-[11px] text-slate-300" dir="ltr">
                <span>Redirect URI:</span>
                <code className="px-2 py-0.5 rounded bg-slate-950/80 border border-slate-700 font-mono text-cyan-200">
                  {getFirebaseRedirectDiagnostics().handlerUrl}
                </code>
              </div>
            </div>
          )}
        </div>
      )}

      {/* 2. LARGE INTERACTIVE CHESSBOARD + CENTERED AUTO-SEARCH DOCK */}
      <div
        ref={arenaBoardRef}
        className="p-2.5 sm:p-5 rounded-2xl border border-slate-700/60 bg-[#111827]/35 backdrop-blur-md shadow-2xl"
      >
        <div className="grid grid-cols-1 xl:grid-cols-12 gap-5 items-start">
          {/* Primary Large Interactive Chessboard Column */}
          <div className="xl:col-span-8 space-y-3.5">
            {effectiveActiveRoom ? (
              <>
                {/* Room Top Strip */}
                <div className="flex flex-wrap items-center justify-between gap-2 px-4 py-2.5 rounded-xl border border-slate-700/60 bg-[#0D131F]/35 backdrop-blur-sm">
                  <div className="flex items-center gap-2 flex-wrap">
                    <span className="font-bold text-sm sm:text-base text-white">{effectiveActiveRoom.title}</span>
                    <span className="text-slate-600" aria-hidden="true">·</span>
                    <span dir="ltr" className="text-xs font-mono font-bold tabular-nums text-cyan-300">
                      {effectiveActiveRoom.timeControlId}
                    </span>
                    <span className="text-slate-600" aria-hidden="true">·</span>
                    <span className="inline-flex items-center gap-1 text-[11px] font-semibold text-emerald-300">
                      <Clock className="w-3 h-3 shrink-0" />
                      <span>{copy.clockFirebaseLabel}</span>
                    </span>
                    <button
                      type="button"
                      onClick={() => {
                        unlockAudioContext();
                        setClockSoundEnabled((v) => !v);
                      }}
                      title={clockSoundEnabled ? copy.clockSoundOn : copy.clockSoundOff}
                      className={`inline-flex items-center justify-center p-1 rounded-md border transition-colors cursor-pointer ${
                        clockSoundEnabled
                          ? 'bg-cyan-500/15 text-cyan-200 border-cyan-400/50 hover:bg-cyan-500/25'
                          : 'bg-slate-900/60 text-slate-400 border-slate-700/70 hover:text-slate-200'
                      }`}
                    >
                      {clockSoundEnabled ? <Volume2 className="w-3.5 h-3.5" /> : <VolumeX className="w-3.5 h-3.5" />}
                    </button>
                    <span className="text-xs text-slate-300 tabular-nums">
                      · {copy.spectatorsCount}: {effectiveActiveRoom.spectatorCount}
                    </span>
                  </div>

                  <div className="flex flex-wrap items-center gap-2">
                    <button
                      type="button"
                      onClick={() => void handleCopyRoomCode(effectiveActiveRoom.code)}
                      className="inline-flex items-center gap-1.5 px-2.5 py-1.5 text-xs font-mono font-bold text-amber-200 bg-amber-500/15 hover:bg-amber-500/25 border border-amber-400/50 rounded-lg transition-all duration-150 cursor-pointer"
                    >
                      {copiedCode ? <Check className="w-3.5 h-3.5" /> : <Copy className="w-3.5 h-3.5" />}
                      <span>
                        {copy.roomCodeLabel}: {effectiveActiveRoom.code}
                      </span>
                    </button>
                    <button
                      type="button"
                      onClick={() => void handleCopyInviteLink(effectiveActiveRoom.code)}
                      className="inline-flex items-center gap-1.5 px-2.5 py-1.5 text-xs font-bold text-cyan-200 bg-cyan-500/15 hover:bg-cyan-500/25 border border-cyan-400/40 rounded-lg transition-all duration-150 cursor-pointer"
                    >
                      {copiedInviteLink ? <Check className="w-3.5 h-3.5 text-emerald-300" /> : <Share2 className="w-3.5 h-3.5" />}
                      <span>{copiedInviteLink ? copy.inviteLinkCopied : copy.copyInviteLink}</span>
                    </button>
                    <button
                      type="button"
                      onClick={handleAttemptLeaveRoom}
                      className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-bold text-rose-200 bg-rose-500/15 hover:bg-rose-500/30 border border-rose-400/50 rounded-lg transition-all duration-150 cursor-pointer"
                    >
                      <LogOut className="w-3.5 h-3.5" />
                      <span>{copy.leaveRoom}</span>
                    </button>
                  </div>
                </div>

                {effectiveActiveRoom.status === 'waiting' && (
                  <div className="p-3.5 rounded-xl border border-amber-400/50 bg-amber-500/10 text-amber-100 text-xs sm:text-sm flex flex-wrap items-center justify-between gap-2.5">
                    <div>
                      <div className="font-bold">{copy.waitingBannerTitle}</div>
                      <div className="text-amber-200/90 mt-0.5">{copy.waitingBannerDesc}</div>
                    </div>
                    <button
                      type="button"
                      onClick={() => void handleCopyInviteLink(effectiveActiveRoom.code)}
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-bold text-slate-950 bg-amber-300 hover:bg-amber-200 rounded-lg transition-colors cursor-pointer shrink-0"
                    >
                      {copiedInviteLink ? <Check className="w-3.5 h-3.5" /> : <Share2 className="w-3.5 h-3.5" />}
                      <span>{copiedInviteLink ? copy.inviteLinkCopied : copy.copyInviteLink}</span>
                    </button>
                  </div>
                )}

                {effectiveActiveRoom.status === 'finished' && (
                  <div className="p-3.5 rounded-xl border border-emerald-400/50 bg-slate-900/90 flex flex-wrap items-center justify-between gap-3">
                    <div>
                      <div className="text-sm sm:text-base font-bold text-white flex items-center gap-2">
                        <Crown className="w-4 h-4 text-amber-300" />
                        <span>
                          {effectiveActiveRoom.winner === 'w'
                            ? copy.whiteWon
                            : effectiveActiveRoom.winner === 'b'
                            ? copy.blackWon
                            : copy.drawResult}
                        </span>
                      </div>
                      {effectiveActiveRoom.endReason && (
                        <div className="text-xs text-slate-300 mt-0.5">
                          {copy.endReasons[effectiveActiveRoom.endReason]}
                        </div>
                      )}
                    </div>

                    {(playerSide === 'w' || playerSide === 'b') &&
                      effectiveActiveRoom.white &&
                      effectiveActiveRoom.black && (
                        <button
                          type="button"
                          onClick={() => void handleRematch()}
                          className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs sm:text-sm font-bold text-slate-950 bg-cyan-400 hover:bg-cyan-300 rounded-xl transition-all duration-150 cursor-pointer"
                        >
                          <RotateCcw className="w-4 h-4" />
                          <span>
                            {effectiveActiveRoom.rematchVotes[playerSide] ? copy.rematchVoted : copy.rematch}
                          </span>
                        </button>
                      )}
                  </div>
                )}

                {renderSeatCard(
                  topSeatSide === 'w' ? effectiveActiveRoom.white : effectiveActiveRoom.black,
                  topSeatSide,
                  topSeatSide === 'w' ? liveClocks.whiteMs : liveClocks.blackMs,
                  effectiveActiveRoom.status === 'playing' && effectiveActiveRoom.turn === topSeatSide,
                  effectiveActiveRoom.eloDelta?.[topSeatSide],
                  topSeatSide === 'w' ? arenaWinPercentages.whitePct : arenaWinPercentages.blackPct,
                  topSeatSide === 'w' ? arenaWinPercentages.whiteLabel : arenaWinPercentages.blackLabel
                )}

                {/* Large Synchronized Multiplayer Board */}
                <div className="w-full">
                  <TacticalBoard
                    fen={effectiveActiveRoom.fen}
                    orientation={playerSide === 'b' ? 'black' : 'white'}
                    boardSize="large"
                    fullscreenPersistKey="online"
                    lastMove={
                      effectiveActiveRoom.lastMove
                        ? { from: effectiveActiveRoom.lastMove.from, to: effectiveActiveRoom.lastMove.to }
                        : null
                    }
                    winProbabilityWhite={arenaWinProbWhite}
                    whitePlayerName={effectiveActiveRoom.white?.name ?? copy.sideWhite}
                    blackPlayerName={effectiveActiveRoom.black?.name ?? copy.sideBlack}
                    hideInlinePlayerBars={true}
                    showEvalBar={false}
                    showHintArrow={false}
                    disabled={!canMoveOnline}
                    topBarRightExtra={
                      canShowMatchChat ? (
                        <PinnedMatchChatButton
                          label={copy.roomChat}
                          language={language}
                          isOpen={isMatchChatOpen}
                          unreadCount={unreadMatchChatCount}
                          onToggle={() => setIsMatchChatOpen((prev) => !prev)}
                        />
                      ) : undefined
                    }
                    fullscreenTitle={`${effectiveActiveRoom.white?.name ?? copy.sideWhite} · ${effectiveActiveRoom.black?.name ?? copy.sideBlack}`}
                    fullscreenHeaderExtra={
                      <div className="flex flex-wrap items-center gap-1.5 text-xs font-mono font-bold tabular-nums shrink-0" dir="ltr">
                        <span
                          className={`px-2 py-1 rounded border ${
                            effectiveActiveRoom.status === 'playing' && effectiveActiveRoom.turn === 'w'
                              ? 'bg-slate-100 text-slate-950 border-white'
                              : 'bg-slate-900/90 text-slate-200 border-slate-700'
                          }`}
                        >
                          ♔ {formatClock(liveClocks.whiteMs)}
                        </span>
                        <span
                          className={`px-2 py-1 rounded border ${
                            effectiveActiveRoom.status === 'playing' && effectiveActiveRoom.turn === 'b'
                              ? 'bg-cyan-400 text-slate-950 border-cyan-300'
                              : 'bg-slate-900/90 text-slate-200 border-slate-700'
                          }`}
                        >
                          ♚ {formatClock(liveClocks.blackMs)}
                        </span>
                      </div>
                    }
                    onMoveAttempt={handleOnlineMoveAttempt}
                  />
                </div>

                {renderSeatCard(
                  bottomSeatSide === 'w' ? effectiveActiveRoom.white : effectiveActiveRoom.black,
                  bottomSeatSide,
                  bottomSeatSide === 'w' ? liveClocks.whiteMs : liveClocks.blackMs,
                  effectiveActiveRoom.status === 'playing' && effectiveActiveRoom.turn === bottomSeatSide,
                  effectiveActiveRoom.eloDelta?.[bottomSeatSide],
                  bottomSeatSide === 'w' ? arenaWinPercentages.whitePct : arenaWinPercentages.blackPct,
                  bottomSeatSide === 'w' ? arenaWinPercentages.whiteLabel : arenaWinPercentages.blackLabel
                )}

                {effectiveActiveRoom.status === 'playing' && (playerSide === 'w' || playerSide === 'b') && (
                  <div className="flex flex-wrap items-center justify-between gap-2 p-3 rounded-xl border border-slate-700/60 bg-[#0D131F]/35 backdrop-blur-sm">
                    <div className="flex flex-wrap items-center gap-2">
                      {effectiveActiveRoom.drawOfferBy && effectiveActiveRoom.drawOfferBy !== playerSide ? (
                        <div className="flex items-center gap-2 bg-amber-500/15 border border-amber-400/50 px-3 py-1.5 rounded-lg">
                          <span className="text-xs font-bold text-amber-200">{copy.incomingDrawOffer}</span>
                          <button
                            type="button"
                            onClick={() => void handleRespondDraw(true)}
                            className="px-2.5 py-1 text-xs font-bold bg-emerald-400 text-slate-950 rounded-md cursor-pointer"
                          >
                            {copy.acceptDraw}
                          </button>
                          <button
                            type="button"
                            onClick={() => void handleRespondDraw(false)}
                            className="px-2.5 py-1 text-xs font-bold bg-slate-700 text-slate-100 rounded-md cursor-pointer"
                          >
                            {copy.declineDraw}
                          </button>
                        </div>
                      ) : (
                        <button
                          type="button"
                          disabled={effectiveActiveRoom.drawOfferBy === playerSide}
                          onClick={() => void handleOfferDraw()}
                          className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-bold text-slate-100 bg-slate-800/80 hover:bg-slate-700 disabled:opacity-50 border border-slate-700/80 rounded-lg transition-all duration-150 cursor-pointer"
                        >
                          <Handshake className="w-4 h-4" />
                          <span>
                            {effectiveActiveRoom.drawOfferBy === playerSide
                              ? copy.drawOfferedByYou
                              : copy.offerDraw}
                          </span>
                        </button>
                      )}
                    </div>

                    <div>
                      <button
                        type="button"
                        onClick={() => void handleResign()}
                        className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-bold text-rose-200 bg-rose-500/15 hover:bg-rose-500/25 border border-rose-400/50 rounded-lg transition-all duration-150 cursor-pointer"
                      >
                        <Flag className="w-3.5 h-3.5" />
                        <span>{copy.resign}</span>
                      </button>
                    </div>
                  </div>
                )}
              </>
            ) : (
              <>
                {finishedRoomSummary && (
                  <div className="flex flex-wrap items-center justify-between gap-2.5 px-4 py-3 rounded-xl border border-emerald-400/55 bg-emerald-950/50 text-emerald-100 text-xs sm:text-sm">
                    <div className="flex items-center gap-2.5 min-w-0">
                      <Crown className="w-4 h-4 text-amber-300 shrink-0" />
                      <div className="min-w-0">
                        <div className="font-bold text-white truncate">
                          {finishedRoomSummary.title} ·{' '}
                          {finishedRoomSummary.winner === 'w'
                            ? copy.whiteWon
                            : finishedRoomSummary.winner === 'b'
                            ? copy.blackWon
                            : copy.drawResult}
                        </div>
                        <div className="text-[11px] sm:text-xs text-emerald-200/90">
                          {finishedRoomSummary.endReason
                            ? `${copy.endReasons[finishedRoomSummary.endReason]} · `
                            : ''}
                          {inlineLabels.roomDeletedAfterMatch}
                        </div>
                      </div>
                    </div>
                    <button
                      type="button"
                      onClick={() => setFinishedRoomSummary(null)}
                      className="px-2.5 py-1 text-xs font-bold bg-slate-800 hover:bg-slate-700 text-slate-100 border border-slate-600 rounded-md cursor-pointer"
                    >
                      {copy.cancel}
                    </button>
                  </div>
                )}

                {/* Pre-Match Top Status Banner directly over the Large Board */}
                <div
                  className={`flex flex-wrap items-center justify-between gap-2 px-4 py-2.5 rounded-xl border transition-all duration-150 ${
                    effectiveMatchmakingStatus.searching
                      ? 'border-cyan-400/60 bg-cyan-500/12'
                      : 'border-slate-700/60 bg-[#0D131F]/35 backdrop-blur-sm'
                  }`}
                >
                  <div className="flex items-center gap-2.5 min-w-0">
                    {effectiveMatchmakingStatus.searching ? (
                      <Radar className="w-5 h-5 text-cyan-300 animate-spin shrink-0" />
                    ) : (
                      <Swords className="w-5 h-5 text-cyan-300 shrink-0" />
                    )}
                    <div className="min-w-0">
                      <div className="text-xs sm:text-sm font-bold text-white">
                        {effectiveMatchmakingStatus.searching ? copy.searchingStatus : copy.warmupTitle}
                      </div>
                      <div className="text-[11px] sm:text-xs text-slate-300">
                        {effectiveMatchmakingStatus.searching
                          ? searchElapsedMs >= 45_000
                            ? copy.searchingNoHumanHint
                            : searchElapsedMs >= 15_000
                            ? copy.searchingWidening
                            : `${effectiveMatchmakingStatus.timeControlId ?? searchTimeControl} · ${
                                effectiveMatchmakingStatus.targetPlatform === 'all'
                                  ? copy.allPlatforms
                                  : PLATFORM_LABELS[effectiveMatchmakingStatus.targetPlatform][language]
                              }`
                          : copy.warmupSubtitle}
                      </div>
                    </div>
                  </div>

                  <div className="flex items-center gap-2 shrink-0">
                    {effectiveMatchmakingStatus.searching && (
                      <span dir="ltr" className="text-xs font-mono font-bold tabular-nums text-cyan-300">
                        {formatClock(searchElapsedMs)}
                      </span>
                    )}
                    <button
                      type="button"
                      onClick={() => setWarmupClockEnabled((v) => !v)}
                      aria-pressed={warmupClockEnabled}
                      className={`min-h-[36px] inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-bold rounded-lg border whitespace-nowrap transition-all duration-150 cursor-pointer ${
                        warmupClockEnabled
                          ? 'bg-cyan-500/25 text-cyan-100 border-cyan-400/60'
                          : 'text-slate-200 bg-slate-800/80 hover:bg-slate-700 border-slate-700/80'
                      }`}
                    >
                      <Clock className="w-3.5 h-3.5 shrink-0" />
                      <span>
                        {inlineLabels.timerLabel}
                      </span>
                    </button>
                    <button
                      type="button"
                      onClick={handleResetWarmupBoard}
                      className="min-h-[36px] inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-bold text-slate-200 bg-slate-800/80 hover:bg-slate-700 border border-slate-700/80 rounded-lg whitespace-nowrap transition-all duration-150 cursor-pointer"
                    >
                      <RotateCcw className="w-3.5 h-3.5 shrink-0" />
                      <span>{copy.resetBoard}</span>
                    </button>
                  </div>
                </div>

                {/* Optional Dual System Chess Clock for Warmup Board */}
                {warmupClockEnabled && (
                  <div className="w-full max-w-[840px] mx-auto rounded-xl border border-slate-700/60 overflow-hidden bg-[#0D131F]/35 backdrop-blur-sm">
                    <DualChessClock
                      whiteMs={warmupChessClock.whiteMs}
                      blackMs={warmupChessClock.blackMs}
                      activeTurn={warmupChessRef.current.turn()}
                      isRunning={warmupChessClock.isRunning}
                      orientation={warmupOrientation}
                      timedOutSide={warmupChessClock.timedOutSide}
                      incrementSec={Math.round(warmupChessClock.preset.incrementMs / 1000)}
                      soundEnabled={warmupChessClock.soundEnabled}
                      onToggleSound={() => warmupChessClock.setSoundEnabled((v) => !v)}
                      presetId={warmupChessClock.presetId}
                      onSelectPreset={warmupChessClock.selectPreset}
                      onToggleRunning={warmupChessClock.toggleRunning}
                      onResetClock={() => warmupChessClock.resetClock()}
                      compact
                      labels={{
                        clockSourceLabel: copy.clockSystemLabel,
                        whiteLabel: copy.sideWhite,
                        blackLabel: copy.sideBlack,
                        lowTimeAlertLabel: copy.clockLowTime,
                        timeOutLabel: copy.clockTimeOut,
                        startLabel: copy.clockStart,
                        pauseLabel: copy.clockPause,
                        resetLabel: copy.clockReset,
                        soundOnTooltip: copy.clockSoundOn,
                        soundOffTooltip: copy.clockSoundOff,
                      }}
                    />
                  </div>
                )}

                {/* Large Always-Interactive Chessboard */}
                <div className="w-full">
                  <TacticalBoard
                    fen={warmupFen}
                    orientation={warmupOrientation}
                    boardSize="large"
                    fullscreenPersistKey="online"
                    onFlipBoard={() =>
                      setWarmupOrientation((o) => (o === 'white' ? 'black' : 'white'))
                    }
                    flipBoardLabel={copy.flipBoard}
                    lastMove={warmupLastMove}
                    winProbabilityWhite={warmupWinProbWhite}
                    whitePlayerName={copy.sideWhite}
                    blackPlayerName={copy.sideBlack}
                    showEvalBar={false}
                    showHintArrow={false}
                    fullscreenTitle={
                      effectiveMatchmakingStatus.searching ? copy.searchingStatus : copy.warmupTitle
                    }
                    fullscreenHeaderExtra={
                      effectiveMatchmakingStatus.searching ? (
                        <span
                          dir="ltr"
                          className="px-2 py-0.5 rounded bg-cyan-500/20 text-cyan-200 border border-cyan-400/55 text-[11px] font-mono font-bold tabular-nums whitespace-nowrap shrink-0"
                        >
                          {formatClock(searchElapsedMs)}
                        </span>
                      ) : undefined
                    }
                    fullscreenBottomExtra={
                      <div className="w-full flex flex-wrap items-center justify-center sm:justify-end gap-1.5">
                        <button
                          type="button"
                          onClick={handleResetWarmupBoard}
                          className="min-h-[34px] inline-flex items-center gap-1.5 px-2.5 py-1 text-xs font-bold text-slate-100 bg-slate-800 hover:bg-slate-700 border border-slate-600 rounded-md whitespace-nowrap touch-manipulation cursor-pointer shrink-0"
                        >
                          <RotateCcw className="w-3.5 h-3.5 shrink-0" />
                          <span>{copy.resetBoard}</span>
                        </button>
                      </div>
                    }
                    onMoveAttempt={handleWarmupMoveAttempt}
                  />
                </div>

                {/* Integrated Bottom Auto-Search Dock Directly Below the Chessboard */}
                <div className="w-full max-w-[840px] mx-auto space-y-2">
                  <div className="w-full flex flex-col sm:flex-row items-stretch sm:items-center justify-between gap-2 p-2 rounded-xl border border-slate-700/65 bg-[#0D131F]/40 backdrop-blur-sm shadow-lg">
                    <div className="grid grid-cols-4 gap-1 p-1 rounded-lg border border-slate-700/60 bg-slate-950/75 sm:min-w-[260px]">
                      {(Object.keys(ONLINE_TIME_CONTROLS) as OnlineTimeControlId[]).map((tcId) => (
                        <button
                          key={tcId}
                          type="button"
                          disabled={effectiveMatchmakingStatus.searching}
                          onClick={() => setSearchTimeControl(tcId)}
                          dir="ltr"
                          className={`py-1.5 px-2 text-xs sm:text-sm font-mono font-bold tabular-nums rounded-md transition-all duration-150 disabled:opacity-60 cursor-pointer ${
                            searchTimeControl === tcId
                              ? 'bg-emerald-500 text-slate-950 shadow-sm'
                              : 'text-slate-300 hover:text-white hover:bg-slate-800/70'
                          }`}
                        >
                          {tcId}
                        </button>
                      ))}
                    </div>

                    <button
                      type="button"
                      data-testid="auto-search-board-button"
                      onClick={() => void handleToggleAutoSearch()}
                      className={`flex-1 inline-flex items-center justify-center gap-2 py-2.5 px-6 text-sm sm:text-base font-bold rounded-xl border transition-all duration-150 active:scale-[0.985] cursor-pointer ${
                        effectiveMatchmakingStatus.searching
                          ? 'bg-rose-600/90 hover:bg-rose-500 text-white border-rose-400/70 shadow-[0_10px_24px_-8px_rgba(225,29,72,0.55)]'
                          : 'bg-emerald-500/85 hover:bg-emerald-400 text-slate-950 border-emerald-300/75 shadow-[0_10px_24px_-8px_rgba(16,185,129,0.55)]'
                      }`}
                    >
                      {effectiveMatchmakingStatus.searching ? (
                        <>
                          <Loader2 className="w-4 h-4 animate-spin shrink-0" />
                          <span className="tabular-nums">
                            {copy.cancelAutoSearch} ({formatClock(searchElapsedMs)})
                          </span>
                          <X className="w-4 h-4 shrink-0" />
                        </>
                      ) : (
                        <>
                          <Radar className="w-4 h-4 sm:w-5 sm:h-5 shrink-0" />
                          <span>{copy.startAutoSearch}</span>
                        </>
                      )}
                    </button>
                  </div>

                  {effectiveMatchmakingStatus.searching && searchElapsedMs >= 15_000 && (
                    <p className="w-full text-center text-[11px] sm:text-xs text-cyan-200/90 bg-cyan-500/10 border border-cyan-400/35 rounded-xl px-3.5 py-2 leading-relaxed">
                      {searchElapsedMs >= 45_000 ? copy.searchingNoHumanHint : copy.searchingWidening}
                    </p>
                  )}
                </div>

                {/* Self Platform + Country Bar under the Board Controls */}
                <div className="flex flex-wrap items-center justify-between gap-2 px-4 py-2.5 rounded-xl border border-slate-700/60 bg-[#0D131F]/35 backdrop-blur-sm text-xs sm:text-sm">
                  <div className="flex items-center gap-2 flex-wrap">
                    <span className="text-base leading-none">{selfCountry.flag}</span>
                    <span className="font-bold text-white">{displayName}</span>
                    <span className="text-slate-600" aria-hidden="true">·</span>
                    <span className="inline-flex items-center gap-1.5 text-xs font-medium text-cyan-300">
                      <PlatformIcon platform={clientPlatform} className="w-3.5 h-3.5" />
                      <span>
                        {copy.yourPlatformLabel}: {PLATFORM_LABELS[clientPlatform][language]}
                      </span>
                    </span>
                  </div>
                  <div className="font-mono font-bold tabular-nums text-amber-300" dir="ltr">
                    Elo {effectiveSelfProfile?.elo ?? 1200}
                  </div>
                </div>
              </>
            )}
          </div>

          {/* Right Column beside the Large Board: Matchmaking Filters OR Match Moves + Chat */}
          <div className="xl:col-span-4 space-y-4">
            {/* Cross-Platform Filters & Active Player Breakdown */}
            {!effectiveActiveRoom && (
              <div className="p-4 sm:p-5 rounded-2xl border border-slate-700/60 bg-[#0D131F]/35 backdrop-blur-sm space-y-4">
                <div>
                  <h3 className="text-sm sm:text-base font-bold text-white flex items-center gap-2">
                    <Radar className="w-4 h-4 text-cyan-300" />
                    <span>{copy.autoMatchTitle}</span>
                  </h3>
                  <p className="text-xs text-slate-300 mt-1 leading-relaxed">{copy.autoMatchSubtitle}</p>
                </div>

                {/* Target Platform + Country Filter */}
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div className="space-y-1.5">
                    <label className="block text-xs font-semibold text-slate-300">
                      {copy.searchTargetPlatform}
                    </label>
                    <select
                      disabled={effectiveMatchmakingStatus.searching}
                      value={searchTargetPlatform}
                      onChange={(e) => setSearchTargetPlatform(e.target.value as PlatformFilter)}
                      className="w-full px-3 py-2 text-xs sm:text-sm text-white bg-slate-950/45 border border-slate-700/80 rounded-xl disabled:opacity-60 focus:outline-none focus:border-cyan-400"
                    >
                      <option value="all">{copy.allPlatforms}</option>
                      {(['web', 'android'] as ClientPlatform[]).map((plat) => (
                        <option key={plat} value={plat}>
                          {PLATFORM_LABELS[plat][language]}
                        </option>
                      ))}
                    </select>
                  </div>

                  <div className="space-y-1.5">
                    <label className="block text-xs font-semibold text-slate-300">
                      {copy.searchTargetCountry}
                    </label>
                    <select
                      disabled={effectiveMatchmakingStatus.searching}
                      value={searchTargetCountry}
                      onChange={(e) => setSearchTargetCountry(e.target.value)}
                      className="w-full px-3 py-2 text-xs sm:text-sm text-white bg-slate-950/45 border border-slate-700/80 rounded-xl disabled:opacity-60 focus:outline-none focus:border-cyan-400"
                    >
                      <option value="ALL">{copy.allCountries}</option>
                      {COUNTRY_OPTIONS.map((c) => (
                        <option key={c.code} value={c.code}>
                          {c.flag} {c.names[language]}
                        </option>
                      ))}
                    </select>
                  </div>
                </div>

                {/* Real Connected Players by Platform Breakdown */}
                <div className="pt-3 border-t border-slate-800/80 space-y-2.5">
                  <div className="flex items-center justify-between text-xs text-slate-300">
                    <span>{copy.activePlatformsNow}</span>
                    <span className="font-mono tabular-nums text-cyan-300">
                      {copy.queuedSeekersLabel}: {effectiveMatchmakingStatus.queueCount}
                    </span>
                  </div>
                  <div className="grid grid-cols-2 gap-2 text-center">
                    {(['web', 'android'] as ClientPlatform[]).map((plat) => (
                      <div
                        key={plat}
                        className="p-2 rounded-xl border border-slate-800 bg-slate-950/35"
                      >
                        <div className="flex justify-center text-cyan-300 mb-0.5">
                          <PlatformIcon platform={plat} className="w-3.5 h-3.5" />
                        </div>
                        <div className="text-[10px] text-slate-300 truncate">
                          {PLATFORM_LABELS[plat][language]}
                        </div>
                        <div className="font-mono font-bold tabular-nums text-xs text-white" dir="ltr">
                          {effectiveMatchmakingStatus.onlineByPlatform[plat] ?? 0}
                        </div>
                      </div>
                    ))}
                  </div>
                </div>
              </div>
            )}

            {/* Move List (works for active match OR warm-up board) */}
            <div className="p-4 rounded-2xl border border-slate-700/60 bg-[#0D131F]/35 backdrop-blur-sm space-y-2.5">
              <h3 className="text-sm font-bold text-white flex items-center gap-2">
                <Swords className="w-4 h-4 text-cyan-300" />
                <span>{copy.movesHistory}</span>
              </h3>
              <div className="max-h-48 overflow-y-auto rounded-xl border border-slate-800 bg-slate-950/35 p-2 space-y-1">
                {movePairs.length === 0 ? (
                  <p className="text-xs text-slate-400 text-center py-4">—</p>
                ) : (
                  movePairs.map((pair) => (
                    <div
                      key={pair.moveNumber}
                      dir="ltr"
                      className="grid grid-cols-12 items-center text-xs font-mono tabular-nums py-1 px-2 rounded-lg hover:bg-slate-800/60"
                    >
                      <span className="col-span-2 text-slate-400">{pair.moveNumber}.</span>
                      <span className="col-span-5 text-white font-semibold">{pair.white ?? ''}</span>
                      <span className="col-span-5 text-slate-200">{pair.black ?? ''}</span>
                    </div>
                  ))
                )}
              </div>
            </div>
          </div>
        </div>
      </div>

      {/* 3. Sub-navigation between Rooms & Global Top Players Rankings */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-1.5 p-1 rounded-xl border border-slate-700/60 bg-[#111827]/35">
          <button
            type="button"
            onClick={() => handleAttemptSwitchViewTab('arena')}
            className={`inline-flex items-center gap-2 px-3.5 py-2 text-xs sm:text-sm font-bold rounded-lg transition-all duration-150 cursor-pointer ${
              viewTab === 'arena'
                ? 'bg-cyan-400 text-slate-950 shadow-sm'
                : 'text-slate-200 hover:bg-slate-800/80'
            }`}
          >
            <Swords className="w-4 h-4" />
            <span>{copy.tabArena}</span>
          </button>
          <button
            type="button"
            onClick={() => handleAttemptSwitchViewTab('rankings')}
            className={`inline-flex items-center gap-2 px-3.5 py-2 text-xs sm:text-sm font-bold rounded-lg transition-all duration-150 cursor-pointer ${
              viewTab === 'rankings'
                ? 'bg-amber-400 text-slate-950 shadow-sm'
                : 'text-slate-200 hover:bg-slate-800/80'
            }`}
          >
            <Trophy className="w-4 h-4" />
            <span>{copy.tabRankings}</span>
          </button>
        </div>

        <div className="flex flex-wrap items-center gap-2.5 text-xs sm:text-sm text-slate-300">
          <span>
            <span className="text-slate-400">{copy.onlineNowStat}: </span>
            <strong className="font-mono tabular-nums text-emerald-300">{effectiveLeaderboard.onlinePlayersCount}</strong>
          </span>
          <span className="text-slate-600" aria-hidden="true">·</span>
          <span>
            <span className="text-slate-400">{copy.countriesStat}: </span>
            <strong className="font-mono tabular-nums text-cyan-300">{effectiveLeaderboard.activeCountriesCount}</strong>
          </span>
          <span className="text-slate-600" aria-hidden="true">·</span>
          <span>
            <span className="text-slate-400">{copy.gamesStat}: </span>
            <strong className="font-mono tabular-nums text-amber-300">{effectiveLeaderboard.totalCompletedGames}</strong>
          </span>
        </div>
      </div>

      {/* 4. Player Identity & Country Card */}
      {isProfileCollapsed ? (
        <div className="flex justify-start">
          <button
            type="button"
            onClick={() => setIsProfileCollapsed(false)}
            aria-label={`${displayName} - ${selfCountry.names[language]}`}
            className="inline-flex items-center gap-2.5 px-3.5 py-2 rounded-xl border border-slate-700/60 bg-[#111827]/35 hover:border-cyan-400/50 backdrop-blur-md shadow-md transition-all duration-150 cursor-pointer"
          >
            <span className="text-lg leading-none shrink-0" aria-hidden="true">
              {selfCountry.flag}
            </span>
            <span className="text-sm font-bold text-white truncate max-w-[220px]">
              {displayName}
            </span>
          </button>
        </div>
      ) : (
        <form
          onSubmit={(e) => void handleSaveProfile(e)}
          className="p-4 sm:p-5 rounded-2xl border border-slate-700/60 bg-[#111827]/35 backdrop-blur-md grid grid-cols-1 lg:grid-cols-12 gap-3.5 items-end"
        >
          <div className="lg:col-span-4 space-y-1">
            <label className="block text-xs font-semibold text-slate-300">
              {copy.displayNameLabel}
            </label>
            <input
              type="text"
              maxLength={24}
              value={displayName}
              onChange={(e) => setDisplayName(e.target.value)}
              placeholder={copy.displayNamePlaceholder}
              className="w-full px-3 py-2 text-sm text-white bg-slate-950/45 border border-slate-700/80 rounded-xl focus:outline-none focus:border-cyan-400"
            />
          </div>

          <div className="lg:col-span-3 space-y-1">
            <label className="block text-xs font-semibold text-slate-300">
              {copy.countryLabel}
            </label>
            <select
              value={countryCode}
              onChange={(e) => setCountryCode(e.target.value)}
              className="w-full px-3 py-2 text-sm text-white bg-slate-950/45 border border-slate-700/80 rounded-xl focus:outline-none focus:border-cyan-400"
            >
              {COUNTRY_OPTIONS.map((c) => (
                <option key={c.code} value={c.code}>
                  {c.flag} {c.names[language]}
                </option>
              ))}
            </select>
          </div>

          <div className="lg:col-span-2">
            <button
              type="submit"
              disabled={isSavingProfile}
              className="w-full inline-flex items-center justify-center gap-1.5 px-3.5 py-2 text-xs sm:text-sm font-bold text-slate-950 bg-cyan-400 hover:bg-cyan-300 disabled:opacity-60 rounded-xl transition-all duration-150 cursor-pointer"
            >
              {isSavingProfile ? (
                <Loader2 className="w-4 h-4 animate-spin" />
              ) : profileSavedToast ? (
                <Check className="w-4 h-4" />
              ) : null}
              <span>{profileSavedToast ? copy.profileSaved : copy.saveProfile}</span>
            </button>
          </div>

          <div className="lg:col-span-3 flex items-center justify-between gap-2 px-3.5 py-2 rounded-xl border border-slate-800 bg-[#0D131F]/35 backdrop-blur-sm text-xs">
            <div>
              <div className="text-slate-400">{copy.yourElo}</div>
              <div className="font-mono font-bold tabular-nums text-base text-amber-300" dir="ltr">
                {effectiveSelfProfile?.elo ?? 1200}
                {selfRankIndex ? <span className="text-xs text-slate-400 ms-1.5">#{selfRankIndex}</span> : null}
              </div>
            </div>
            <div className="text-center">
              <div className="text-slate-400">{copy.recordLabel}</div>
              <div className="font-mono font-semibold tabular-nums text-slate-100" dir="ltr">
                {effectiveSelfProfile?.wins ?? 0}/{effectiveSelfProfile?.draws ?? 0}/
                {effectiveSelfProfile?.losses ?? 0}
              </div>
            </div>
            <div className="text-end">
              <div className="text-slate-400">{copy.streakLabel}</div>
              <div className="font-mono font-semibold tabular-nums text-emerald-300" dir="ltr">
                {effectiveSelfProfile?.streak ?? 0}
              </div>
            </div>
          </div>
        </form>
      )}

      {/* 5. Rooms Browser OR Global Top Players Leaderboard */}
      {viewTab === 'arena' && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 sm:gap-5 items-start">
          {/* Left Column: Create Room + Join by Code */}
          <div className="lg:col-span-5 space-y-4">
            <form
              onSubmit={(e) => void handleCreateRoom(e)}
              className="p-4 sm:p-5 rounded-2xl border border-cyan-500/30 bg-gradient-to-b from-[#131C2D]/40 to-[#0D1422]/40 backdrop-blur-md shadow-xl space-y-4"
            >
              <div className="flex items-start justify-between gap-2.5">
                <div>
                  <h3 className="text-sm sm:text-base font-bold text-white flex items-center gap-2">
                    <Sparkles className="w-4 h-4 text-cyan-300 shrink-0" />
                    <span>{copy.createRoomTitle}</span>
                  </h3>
                  <p className="text-[11px] sm:text-xs text-slate-300 mt-0.5 leading-relaxed">
                    {copy.createRoomSubtitle}
                  </p>
                </div>
                <span className="inline-flex items-center gap-1 text-[11px] font-semibold text-cyan-300 shrink-0">
                  {isPrivateRoom ? <Lock className="w-3.5 h-3.5" /> : <Globe2 className="w-3.5 h-3.5" />}
                  <span>{isPrivateRoom ? copy.privateRoomTitle : copy.publicRoomTitle}</span>
                </span>
              </div>

              <div className="space-y-1.5">
                <div className="flex items-center justify-between text-xs">
                  <label className="text-slate-200 font-semibold">{copy.roomTitleLabel}</label>
                  <span className="font-mono text-[11px] tabular-nums text-slate-400" dir="ltr">
                    {roomTitleInput.length}/36
                  </span>
                </div>
                <input
                  type="text"
                  maxLength={36}
                  value={roomTitleInput}
                  onChange={(e) => setRoomTitleInput(e.target.value)}
                  placeholder={copy.roomTitlePlaceholder}
                  className="w-full px-3 py-2 text-sm text-white bg-slate-950/45 border border-slate-700/80 rounded-xl focus:outline-none focus:border-cyan-400 transition-colors"
                />
                <div className="flex flex-wrap items-center gap-1.5 pt-0.5">
                  {copy.roomQuickPresets.map((presetTitle) => (
                    <button
                      key={presetTitle}
                      type="button"
                      onClick={() => setRoomTitleInput(presetTitle.slice(0, 36))}
                      className="px-2 py-1 text-[11px] font-medium text-slate-300 hover:text-white bg-slate-900/90 hover:bg-slate-800 border border-slate-700/70 rounded-lg transition-colors cursor-pointer"
                    >
                      + {presetTitle}
                    </button>
                  ))}
                </div>
              </div>

              <div className="space-y-1.5">
                <label className="block text-xs font-semibold text-slate-200">{copy.timeControlLabel}</label>
                <div className="grid grid-cols-2 gap-2">
                  {(Object.keys(ONLINE_TIME_CONTROLS) as OnlineTimeControlId[]).map((tcId) => {
                    const tc = ONLINE_TIME_CONTROLS[tcId];
                    const selected = selectedTimeControl === tcId;
                    const minutes = Math.round(tc.initialMs / 60_000);
                    const incSec = Math.round(tc.incrementMs / 1000);
                    return (
                      <button
                        key={tcId}
                        type="button"
                        onClick={() => setSelectedTimeControl(tcId)}
                        className={`p-2.5 rounded-xl border text-start transition-all duration-150 cursor-pointer flex items-center justify-between gap-2 ${
                          selected
                            ? 'bg-cyan-400 text-slate-950 border-cyan-300 shadow-sm'
                            : 'bg-slate-950/75 text-slate-200 border-slate-700/80 hover:bg-slate-800/90'
                        }`}
                      >
                        <div>
                          <div className={`text-[11px] font-bold ${selected ? 'text-slate-900' : 'text-cyan-300'}`}>
                            {copy.timeCategoryLabels[tc.category]}
                          </div>
                          <div className={`text-[11px] font-mono tabular-nums ${selected ? 'text-slate-800' : 'text-slate-400'}`} dir="ltr">
                            {minutes}m {incSec > 0 ? `+${incSec}s` : '· 0s'}
                          </div>
                        </div>
                        <span dir="ltr" className="text-sm font-mono font-extrabold tabular-nums">
                          {tcId}
                        </span>
                      </button>
                    );
                  })}
                </div>
              </div>

              <div className="space-y-1.5">
                <label className="block text-xs font-semibold text-slate-200">{copy.preferredSideLabel}</label>
                <div className="grid grid-cols-3 gap-1.5">
                  {(
                    [
                      ['random', copy.sideRandom],
                      ['w', copy.sideWhite],
                      ['b', copy.sideBlack],
                    ] as const
                  ).map(([sideVal, label]) => {
                    const selected = preferredSide === sideVal;
                    return (
                      <button
                        key={sideVal}
                        type="button"
                        onClick={() => setPreferredSide(sideVal)}
                        className={`py-2 px-2 text-xs font-bold rounded-xl border transition-all duration-150 cursor-pointer inline-flex items-center justify-center gap-1.5 ${
                          selected
                            ? 'bg-cyan-400 text-slate-950 border-cyan-300'
                            : 'bg-slate-950/75 text-slate-200 border-slate-700/80 hover:bg-slate-800'
                        }`}
                      >
                        <span
                          aria-hidden="true"
                          className={`w-3 h-3 rounded-full border shrink-0 ${
                            sideVal === 'w'
                              ? 'bg-white border-slate-400'
                              : sideVal === 'b'
                              ? 'bg-slate-900 border-slate-500'
                              : 'bg-gradient-to-r from-white via-white to-slate-900 border-slate-400'
                          }`}
                        />
                        <span>{label}</span>
                      </button>
                    );
                  })}
                </div>
              </div>

              <div className="space-y-1.5">
                <span className="block text-xs font-semibold text-slate-200">{copy.roomPrivacyLabel}</span>
                <div className="grid grid-cols-2 gap-2">
                  <button
                    type="button"
                    onClick={() => setIsPrivateRoom(false)}
                    className={`p-2.5 rounded-xl border text-start transition-all duration-150 cursor-pointer ${
                      !isPrivateRoom
                        ? 'bg-emerald-500/15 border-emerald-400/70 text-white'
                        : 'bg-slate-950/70 border-slate-700/80 text-slate-300 hover:bg-slate-800/80'
                    }`}
                  >
                    <div className="flex items-center gap-1.5 text-xs font-bold">
                      <Globe2 className={`w-3.5 h-3.5 ${!isPrivateRoom ? 'text-emerald-300' : 'text-slate-400'}`} />
                      <span>{copy.publicRoomTitle}</span>
                    </div>
                    <div className="text-[11px] text-slate-400 mt-0.5 leading-snug">{copy.publicRoomDesc}</div>
                  </button>

                  <button
                    type="button"
                    onClick={() => setIsPrivateRoom(true)}
                    className={`p-2.5 rounded-xl border text-start transition-all duration-150 cursor-pointer ${
                      isPrivateRoom
                        ? 'bg-amber-500/15 border-amber-400/70 text-white'
                        : 'bg-slate-950/70 border-slate-700/80 text-slate-300 hover:bg-slate-800/80'
                    }`}
                  >
                    <div className="flex items-center gap-1.5 text-xs font-bold">
                      <Lock className={`w-3.5 h-3.5 ${isPrivateRoom ? 'text-amber-300' : 'text-slate-400'}`} />
                      <span>{copy.privateRoomTitle}</span>
                    </div>
                    <div className="text-[11px] text-slate-400 mt-0.5 leading-snug">{copy.privateRoomDesc}</div>
                  </button>
                </div>
              </div>

              <button
                type="submit"
                disabled={isCreatingRoom}
                className="w-full py-2.5 px-4 text-sm font-bold text-slate-950 bg-cyan-400 hover:bg-cyan-300 disabled:opacity-60 rounded-xl transition-all duration-150 shadow-md inline-flex items-center justify-center gap-2 cursor-pointer"
              >
                {isCreatingRoom ? (
                  <Loader2 className="w-4 h-4 animate-spin" />
                ) : (
                  <Plus className="w-4 h-4" />
                )}
                <span>{isCreatingRoom ? copy.creatingRoomBtn : copy.createRoomBtn}</span>
              </button>
            </form>

            {/* Join by 6-char Code or Invite URL */}
            <div className="p-4 sm:p-5 rounded-2xl border border-slate-700/60 bg-[#111827]/35 backdrop-blur-md space-y-3">
              <h3 className="text-sm sm:text-base font-bold text-white">{copy.joinByCodeTitle}</h3>
              <div className="flex items-center gap-2">
                <input
                  type="text"
                  maxLength={256}
                  value={joinCodeInput}
                  onChange={(e) => setJoinCodeInput(e.target.value)}
                  placeholder={copy.roomCodePlaceholder}
                  dir="ltr"
                  className="flex-1 px-3 py-2 text-sm font-mono uppercase text-white bg-slate-950/45 border border-slate-700/80 rounded-xl focus:outline-none focus:border-cyan-400"
                />
                <button
                  type="button"
                  disabled={isJoiningRoom || !joinCodeInput.trim()}
                  onClick={() => void handleJoinRoom(joinCodeInput, false)}
                  className="px-3.5 py-2 text-xs sm:text-sm font-bold text-slate-950 bg-emerald-400 hover:bg-emerald-300 disabled:opacity-60 rounded-xl transition-all duration-150 whitespace-nowrap cursor-pointer inline-flex items-center gap-1.5"
                >
                  {isJoiningRoom && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
                  <span>{copy.joinBtn}</span>
                </button>
                <button
                  type="button"
                  disabled={isJoiningRoom || !joinCodeInput.trim()}
                  onClick={() => void handleJoinRoom(joinCodeInput, true)}
                  title={copy.watchBtn}
                  className="px-2.5 py-2 text-xs font-bold text-slate-200 bg-slate-800/80 hover:bg-slate-700 disabled:opacity-60 border border-slate-700/80 rounded-xl transition-all duration-150 cursor-pointer"
                >
                  <Eye className="w-4 h-4" />
                </button>
              </div>
            </div>
          </div>

          {/* Right Column: Live International Rooms Browser */}
          <div className="lg:col-span-7 p-4 sm:p-5 rounded-2xl border border-slate-700/60 bg-[#111827]/35 backdrop-blur-md space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2.5">
              <h3 className="text-sm sm:text-base font-bold text-white flex items-center gap-2">
                <Users className="w-4 h-4 text-cyan-300" />
                <span>{copy.openRoomsTitle}</span>
              </h3>

              <div className="flex flex-wrap items-center gap-2">
                <select
                  value={lobbyCountryFilter}
                  onChange={(e) => setLobbyCountryFilter(e.target.value)}
                  className="px-2.5 py-1.5 text-xs text-white bg-slate-950/45 border border-slate-700/80 rounded-xl"
                >
                  <option value="ALL">{copy.filterCountryAll}</option>
                  {COUNTRY_OPTIONS.map((c) => (
                    <option key={c.code} value={c.code}>
                      {c.flag} {c.names[language]}
                    </option>
                  ))}
                </select>

                <select
                  value={lobbyTimeFilter}
                  onChange={(e) => setLobbyTimeFilter(e.target.value)}
                  className="px-2.5 py-1.5 text-xs text-white bg-slate-950/45 border border-slate-700/80 rounded-xl"
                >
                  <option value="ALL">{copy.filterTimeAll}</option>
                  {(Object.keys(ONLINE_TIME_CONTROLS) as OnlineTimeControlId[]).map((tcId) => (
                    <option key={tcId} value={tcId}>
                      {tcId}
                    </option>
                  ))}
                </select>
              </div>
            </div>

            {filteredRooms.length === 0 ? (
              <div className="py-12 px-4 text-center rounded-xl border border-dashed border-slate-700/70 bg-slate-950/40 space-y-1.5">
                <Globe2 className="w-8 h-8 text-cyan-300/70 mx-auto" />
                <p className="text-sm font-semibold text-slate-200">{copy.noRoomsYet}</p>
                <p className="text-xs text-slate-400 max-w-md mx-auto">{copy.noRoomsHint}</p>
              </div>
            ) : (
              <div className="space-y-2.5">
                {filteredRooms.map((room) => {
                  const whiteCountry = room.white ? getCountryByCode(room.white.country) : null;
                  const blackCountry = room.black ? getCountryByCode(room.black.country) : null;
                  const canJoinAsPlayer = room.status === 'waiting' && (!room.white || !room.black);

                  return (
                    <div
                      key={room.roomId}
                      className="p-3.5 rounded-xl border border-slate-700/60 bg-[#0D131F]/35 backdrop-blur-sm flex flex-wrap items-center justify-between gap-3 transition-colors duration-150 hover:border-slate-600/80"
                    >
                      <div className="space-y-1 min-w-0">
                        <div className="flex items-center gap-2 flex-wrap">
                          <span className="font-bold text-sm text-white truncate">{room.title}</span>
                          <span className="text-slate-600" aria-hidden="true">·</span>
                          <span dir="ltr" className="text-xs font-mono font-bold tabular-nums text-cyan-300">
                            {room.timeControlId}
                          </span>
                          <span className="text-slate-600" aria-hidden="true">·</span>
                          <span
                            className={`text-xs font-semibold ${
                              room.status === 'waiting'
                                ? 'text-amber-300'
                                : room.status === 'playing'
                                ? 'text-emerald-300'
                                : 'text-slate-400'
                            }`}
                          >
                            {room.status === 'waiting'
                              ? copy.waitingOpponent
                              : room.status === 'playing'
                              ? copy.playingNow
                              : copy.finishedMatch}
                          </span>
                        </div>

                        <div className="flex flex-wrap items-center gap-2 text-xs text-slate-300">
                          {room.white && whiteCountry ? (
                            <span className="inline-flex items-center gap-1">
                              <span>{whiteCountry.flag}</span>
                              <span className="text-white font-semibold">{room.white.name}</span>
                              <PlatformIcon platform={room.white.platform ?? 'web'} className="w-3 h-3 text-cyan-300" />
                              <span className="font-mono tabular-nums text-amber-300">({room.white.elo})</span>
                            </span>
                          ) : (
                            <span className="text-slate-400 italic">{copy.emptySeat}</span>
                          )}
                          <span className="text-slate-500 font-bold">vs</span>
                          {room.black && blackCountry ? (
                            <span className="inline-flex items-center gap-1">
                              <span>{blackCountry.flag}</span>
                              <span className="text-white font-semibold">{room.black.name}</span>
                              <PlatformIcon platform={room.black.platform ?? 'web'} className="w-3 h-3 text-cyan-300" />
                              <span className="font-mono tabular-nums text-amber-300">({room.black.elo})</span>
                            </span>
                          ) : (
                            <span className="text-slate-400 italic">{copy.emptySeat}</span>
                          )}
                        </div>
                      </div>

                      <div className="flex items-center gap-2 shrink-0">
                        {canJoinAsPlayer ? (
                          <button
                            type="button"
                            onClick={() => void handleJoinRoom(room.roomId, false)}
                            className="px-3.5 py-2 text-xs font-bold text-slate-950 bg-emerald-400 hover:bg-emerald-300 rounded-xl transition-all duration-150 cursor-pointer"
                          >
                            {copy.joinBtn}
                          </button>
                        ) : null}
                        <button
                          type="button"
                          onClick={() => void handleJoinRoom(room.roomId, true)}
                          className="inline-flex items-center gap-1 px-3 py-2 text-xs font-bold text-slate-200 bg-slate-800/80 hover:bg-slate-700 border border-slate-700/80 rounded-xl transition-all duration-150 cursor-pointer"
                        >
                          <Eye className="w-3.5 h-3.5" />
                          <span>{copy.watchBtn}</span>
                        </button>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        </div>
      )}

      {viewTab === 'rankings' && (
        <div className="p-4 sm:p-5 rounded-2xl border border-slate-700/60 bg-[#111827]/35 backdrop-blur-md space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <h3 className="text-base sm:text-lg font-bold text-white flex items-center gap-2">
                <Trophy className="w-5 h-5 text-amber-300" />
                <span>{copy.rankingsTitle}</span>
              </h3>
              <p className="text-xs sm:text-sm text-slate-300 mt-0.5">{copy.rankingsSubtitle}</p>
            </div>

            <select
              value={rankingsCountryFilter}
              onChange={(e) => setRankingsCountryFilter(e.target.value)}
              className="px-3 py-2 text-xs sm:text-sm text-white bg-slate-950/45 border border-slate-700/80 rounded-xl"
            >
              <option value="ALL">{copy.filterCountryAll}</option>
              {COUNTRY_OPTIONS.map((c) => (
                <option key={c.code} value={c.code}>
                  {c.flag} {c.names[language]}
                </option>
              ))}
            </select>
          </div>

          {filteredRankings.length === 0 ? (
            <div className="py-12 px-4 text-center rounded-xl border border-dashed border-slate-700/70 bg-slate-950/40 space-y-2">
              <Trophy className="w-8 h-8 text-amber-300/70 mx-auto" />
              <p className="text-sm text-slate-300">{copy.noRankingsYet}</p>
            </div>
          ) : (
            <div className="overflow-x-auto rounded-xl border border-slate-800 bg-slate-950/35">
              <table className="w-full text-start border-collapse text-xs sm:text-sm">
                <thead>
                  <tr className="border-b border-slate-800 text-slate-300 bg-slate-900/35">
                    <th className="py-2.5 px-3 font-bold">{copy.rankCol}</th>
                    <th className="py-2.5 px-3 font-bold">{copy.playerCol}</th>
                    <th className="py-2.5 px-3 font-bold">{copy.platformCol}</th>
                    <th className="py-2.5 px-3 font-bold">{copy.countryCol}</th>
                    <th className="py-2.5 px-3 font-bold">{copy.eloCol}</th>
                    <th className="py-2.5 px-3 font-bold">{copy.bestEloCol}</th>
                    <th className="py-2.5 px-3 font-bold">{copy.wdlCol}</th>
                    <th className="py-2.5 px-3 font-bold">{copy.streakCol}</th>
                  </tr>
                </thead>
                <tbody>
                  {filteredRankings.map((player, index) => {
                    const globalRank =
                      effectiveLeaderboard.rankings.findIndex((p) => p.playerId === player.playerId) + 1 ||
                      index + 1;
                    const country = getCountryByCode(player.country);
                    const plat: ClientPlatform = player.platform ?? 'web';
                    const isSelf = player.playerId === activePlayerId;

                    return (
                      <tr
                        key={player.playerId}
                        className={`border-b border-slate-800/70 transition-colors ${
                          isSelf ? 'bg-cyan-500/12' : 'hover:bg-slate-900/50'
                        }`}
                      >
                        <td className="py-2.5 px-3 font-mono font-bold tabular-nums text-slate-200" dir="ltr">
                          {globalRank === 1
                            ? '🥇 #1'
                            : globalRank === 2
                            ? '🥈 #2'
                            : globalRank === 3
                            ? '🥉 #3'
                            : `#${globalRank}`}
                        </td>
                        <td className="py-2.5 px-3 font-bold text-white">
                          <div className="flex items-center gap-1.5">
                            <span>{player.name}</span>
                            {isSelf && (
                              <>
                                <span className="text-slate-500" aria-hidden="true">·</span>
                                <span className="text-xs font-bold text-cyan-300">
                                  {copy.youBadge}
                                </span>
                              </>
                            )}
                          </div>
                        </td>
                        <td className="py-2.5 px-3 text-cyan-200">
                          <span className="inline-flex items-center gap-1">
                            <PlatformIcon platform={plat} className="w-3.5 h-3.5" />
                            <span>{PLATFORM_LABELS[plat][language]}</span>
                          </span>
                        </td>
                        <td className="py-2.5 px-3 text-slate-200">
                          <span className="inline-flex items-center gap-1.5">
                            <span>{country.flag}</span>
                            <span>{country.names[language]}</span>
                          </span>
                        </td>
                        <td className="py-2.5 px-3 font-mono font-bold tabular-nums text-amber-300" dir="ltr">
                          {player.elo}
                        </td>
                        <td className="py-2.5 px-3 font-mono tabular-nums text-slate-300" dir="ltr">
                          {player.bestElo}
                        </td>
                        <td className="py-2.5 px-3 font-mono tabular-nums text-slate-200" dir="ltr">
                          {player.wins}/{player.draws}/{player.losses}
                        </td>
                        <td className="py-2.5 px-3 font-mono tabular-nums text-emerald-300" dir="ltr">
                          {player.streak > 0 ? `🔥 ${player.streak}` : '0'}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
        </div>
      )}
      {/* Fair-Play Match Exit & Integrity Lock Modal */}
      {pendingExitAction && isLiveMatchLocked && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="match-integrity-lock-title"
          className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-950/80 backdrop-blur-sm"
        >
          <div className="max-w-md w-full rounded-2xl border border-amber-400/60 bg-[#0F1522] p-5 sm:p-6 shadow-2xl space-y-4">
            <div className="flex items-start gap-3">
              <div className="p-2.5 rounded-xl bg-amber-500/15 border border-amber-400/50 text-amber-300 shrink-0">
                <Lock className="w-5 h-5" />
              </div>
              <div className="space-y-1">
                <h3 id="match-integrity-lock-title" className="text-base sm:text-lg font-bold text-white">
                  {copy.matchLockTitle}
                </h3>
                <p className="text-xs sm:text-sm text-slate-200 leading-relaxed">
                  {pendingExitAction.type === 'sign_out' ? copy.matchLockSignOutDesc : copy.matchLockDesc}
                </p>
              </div>
            </div>

            <div className="flex flex-col gap-2.5 pt-2">
              <button
                type="button"
                disabled={exitActionBusy}
                onClick={() => setPendingExitAction(null)}
                className="w-full py-2.5 px-4 text-xs sm:text-sm font-bold text-slate-950 bg-cyan-400 hover:bg-cyan-300 disabled:opacity-60 rounded-xl transition-colors cursor-pointer"
              >
                {copy.matchLockStayBtn}
              </button>

              {pendingExitAction.type !== 'sign_out' && (
                <button
                  type="button"
                  disabled={exitActionBusy}
                  onClick={() => void executeForfeitAndExit('leave')}
                  className="w-full inline-flex items-center justify-center gap-2 py-2.5 px-4 text-xs sm:text-sm font-bold text-white bg-rose-600 hover:bg-rose-500 disabled:opacity-60 rounded-xl transition-colors cursor-pointer"
                >
                  {exitActionBusy ? (
                    <Loader2 className="w-4 h-4 animate-spin" />
                  ) : (
                    <Flag className="w-4 h-4" />
                  )}
                  <span>
                    {exitActionBusy ? copy.matchLockProcessing : copy.matchLockForfeitLeaveBtn}
                  </span>
                </button>
              )}

              {isRegisteredAccount && (
                <button
                  type="button"
                  disabled={exitActionBusy}
                  onClick={() => void executeForfeitAndExit('sign_out')}
                  className="w-full inline-flex items-center justify-center gap-2 py-2.5 px-4 text-xs sm:text-sm font-bold text-rose-100 bg-rose-950/90 hover:bg-rose-900 border border-rose-400/60 disabled:opacity-60 rounded-xl transition-colors cursor-pointer"
                >
                  {exitActionBusy ? (
                    <Loader2 className="w-4 h-4 animate-spin" />
                  ) : (
                    <LogOut className="w-4 h-4" />
                  )}
                  <span>
                    {exitActionBusy ? copy.matchLockProcessing : copy.matchLockForfeitSignOutBtn}
                  </span>
                </button>
              )}
            </div>
          </div>
        </div>
      )}

      {effectiveActiveRoom && canShowMatchChat && (
        <FloatingMatchChatBubble
          roomId={effectiveActiveRoom.roomId}
          roomTitle={effectiveActiveRoom.title}
          roomStatus={effectiveActiveRoom.status}
          messages={effectiveActiveRoom.chat}
          activePlayerId={activePlayerId}
          language={language}
          dir={meta.dir}
          labels={{
            roomChat: copy.roomChat,
            noChatMessages: copy.noChatMessages,
            chatPlaceholder: copy.chatPlaceholder,
            sendChat: copy.sendChat,
            joinBtn: copy.joinBtn,
          }}
          isOpen={isMatchChatOpen}
          onOpenChange={setIsMatchChatOpen}
          onUnreadCountChange={setUnreadMatchChatCount}
          hideTrigger={true}
          anchorPosition="top"
          onSendMessage={handleSendFloatingChat}
          onJoinRematchCode={(code) => void handleJoinRoom(code, false)}
          isJoiningRoom={isJoiningRoom}
        />
      )}

      {showAuthModal && (
        <AuthModal
          language={language}
          defaultDisplayName={displayName}
          onClose={() => setShowAuthModal(false)}
        />
      )}

      {showTwoFactorModal && (
        <TwoFactorModal
          language={language}
          onClose={() => setShowTwoFactorModal(false)}
        />
      )}
    </section>
  );
};
