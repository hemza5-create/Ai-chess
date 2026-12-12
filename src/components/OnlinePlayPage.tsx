import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Chess, type Square } from 'chess.js';
import type { Timestamp } from 'firebase/firestore';
import {
  ArrowRight,
  Bot,
  Check,
  ChevronDown,
  ChevronLeft,
  Clock,
  Copy,
  Flag,
  Flame,
  Globe,
  Handshake,
  Link2,
  Loader2,
  Maximize2,
  Minimize2,
  Plus,
  Send,
  Settings,
  Smartphone,
  Swords,
  Users,
  Volume2,
  VolumeX,
  Wifi,
  WifiOff,
  X,
  Zap,
} from 'lucide-react';
import {
  ONLINE_TIME_CONTROLS,
  type OnlinePlayerProfile,
  type OnlineRoomChatMessage,
  type OnlineRoomSummary,
  type OnlineTimeControlId,
} from '../types/onlineChess.ts';
import { useFirebase } from '../firebase/FirebaseContext.tsx';
import {
  auth,
  resolveLiveAppHostname,
  setExclusiveLiveRoomId,
} from '../firebase/firebaseApp.ts';
import {
  CLOUD_WAITING_ROOM_IDLE_TTL_MS,
  bindCloudRoomOnDisconnectCleanup,
  calibrateClockFromKnownServerTimestamp,
  cancelCloudQueueSearch,
  claimCloudTimeout,
  claimQueueCandidateAtomically,
  cleanupOwnLingeringCloudMatches,
  commitCloudMatchRating,
  createCloudRoom,
  deleteFinishedCloudMatchWhenReady,
  deleteWaitingCloudMatch,
  ensureCloudRankingProfile,
  extractCloudErrorDetails,
  extractNormalizedRoomCode,
  fetchLatestCloudMatchDoc,
  findBestCloudQueueCandidate,
  findBestWaitingCloudRoom,
  getSynchronizedServerNowMs,
  isCloudMatchSnapshotNewerOrEqual,
  joinCloudRoomByIdOrCode,
  offerOrRespondCloudDraw,
  reconcileOwnStaleCloudMatches,
  removeRealtimeRoomNode,
  resignCloudMatch,
  sendCloudMatchChat,
  startCloudQueueSearch,
  subscribeCloudMatch,
  subscribeCloudMatchChat,
  subscribeCloudPublicMatches,
  subscribeCloudQueue,
  submitCloudMove,
  touchCloudQueueTicket,
  type CloudQueueTicket,
  type CloudRoomDisconnectBinding,
  type FirestoreMatchDoc,
} from '../firebase/cloudMatchmakingService.ts';
import { localStockfishEngine } from '../engine/localStockfishEngine.ts';
import {
  detectClientPlatform,
  isCapacitorNativeRuntime,
  useOnlineStatus,
} from '../utils/networkAndServer.ts';
import {
  playLowTimeAlertSound,
  playMoveTapSound,
  playTimeoutFlagSound,
  unlockAudioContext,
} from '../utils/soundEffects.ts';
import { LiveChessBoard } from './LiveChessBoard.tsx';
import { LiveMatchChatPanel } from './LiveMatchChatPanel.tsx';

export type OnlineWorkspaceTabTarget =
  | 'analyzer'
  | 'coach'
  | 'puzzles'
  | 'traps'
  | 'tactics'
  | 'bestMove'
  | 'keyVault';

interface OnlinePlayPageProps {
  externalServerUrl: string;
  externalServerId: string;
  onUpdateExternalServerUrl?: (nextUrl: string) => string;
  onBackToMain: () => void;
  onLiveMatchLockChange?: (locked: boolean) => void;
  blockedNavigationRequest?: { nonce: number; targetTab: OnlineWorkspaceTabTarget } | null;
  onConfirmLeaveToTab?: (targetTab: OnlineWorkspaceTabTarget) => void;
}

type SidePreference = 'random' | 'w' | 'b';
type BoardZoomLevel = 'compact' | 'normal' | 'large';
type ActiveModal = 'none' | 'friend' | 'challenges' | 'bots';
type LeaveDestination = { type: 'lobby' } | { type: 'tab'; targetTab: OnlineWorkspaceTabTarget };

interface TimeControlOption {
  id: OnlineTimeControlId;
  label: string;
  groupLabel: string;
  icon: 'bullet' | 'blitz' | 'rapid';
}

interface BotPreset {
  id: string;
  name: string;
  subtitle: string;
  elo: number;
  depth: number;
  multiPv: number;
  inaccuracyChance: number;
}

interface BotMatchState {
  bot: BotPreset;
  timeControlId: OnlineTimeControlId;
  playerSide: 'w' | 'b';
  fen: string;
  turn: 'w' | 'b';
  movesSan: string[];
  lastMoveFrom: string;
  lastMoveTo: string;
  whiteTimeMs: number;
  blackTimeMs: number;
  turnStartedAtMs: number;
  status: 'playing' | 'finished';
  winner: '' | 'w' | 'b' | 'draw';
  endReason: string;
}

interface TimelineEntry {
  fen: string;
  from: string;
  to: string;
}

const INITIAL_FEN = new Chess().fen();
const GUEST_NAME_STORAGE_KEY = 'ai_chess_live_guest_name_v1';
const SOUND_STORAGE_KEY = 'ai_chess_live_sound_v1';
const BOT_FALLBACK_SECONDS = 10;

const TIME_CONTROL_OPTIONS: TimeControlOption[] = [
  { id: '1+0', label: '1 دقيقة', groupLabel: 'رصاصي', icon: 'bullet' },
  { id: '3+0', label: '3 دقائق', groupLabel: 'بليتز', icon: 'blitz' },
  { id: '3+2', label: '3+2', groupLabel: 'بليتز', icon: 'blitz' },
  { id: '5+0', label: '5 دقائق', groupLabel: 'بليتز', icon: 'blitz' },
  { id: '10+0', label: '10 دقائق', groupLabel: 'سريع', icon: 'rapid' },
  { id: '15+10', label: '15+10', groupLabel: 'سريع', icon: 'rapid' },
];

const BOT_PRESETS: BotPreset[] = [
  {
    id: 'beginner',
    name: 'البوت المبتدئ',
    subtitle: 'مثالي للتدرب والإحماء',
    elo: 500,
    depth: 1,
    multiPv: 5,
    inaccuracyChance: 0.65,
  },
  {
    id: 'casual',
    name: 'البوت الهاوي',
    subtitle: 'نقلات متوازنة وأخطاء خفيفة',
    elo: 1000,
    depth: 4,
    multiPv: 4,
    inaccuracyChance: 0.4,
  },
  {
    id: 'club',
    name: 'لاعب النادي',
    subtitle: 'تكتيكات واضحة ولعب منظم',
    elo: 1500,
    depth: 8,
    multiPv: 3,
    inaccuracyChance: 0.2,
  },
  {
    id: 'master',
    name: 'الخصم المتقدم',
    subtitle: 'ضغط مستمر وحساب دقيق',
    elo: 2000,
    depth: 12,
    multiPv: 2,
    inaccuracyChance: 0.06,
  },
  {
    id: 'grandmaster',
    name: 'Stockfish الأستاذ',
    subtitle: 'أقوى مستوى لعب محلي',
    elo: 2500,
    depth: 16,
    multiPv: 1,
    inaccuracyChance: 0,
  },
];

const BOARD_ZOOM_WIDTH_CLASS: Record<BoardZoomLevel, string> = {
  compact: 'max-w-[440px]',
  normal: 'max-w-[560px]',
  large: 'max-w-[740px]',
};

function getTimeControlLabel(id: OnlineTimeControlId): string {
  return TIME_CONTROL_OPTIONS.find((opt) => opt.id === id)?.label ?? id;
}

function getOrCreateGuestDisplayName(): string {
  try {
    const existing = window.localStorage.getItem(GUEST_NAME_STORAGE_KEY)?.trim();
    if (existing && existing.length >= 2 && existing.length <= 24) {
      return existing;
    }
    const suffix = String(1000 + Math.floor(Math.random() * 9000));
    const created = `ضيف ${suffix}`;
    window.localStorage.setItem(GUEST_NAME_STORAGE_KEY, created);
    return created;
  } catch {
    return 'ضيف مباشر';
  }
}

function getStoredSoundPreference(): boolean {
  try {
    return window.localStorage.getItem(SOUND_STORAGE_KEY) !== 'off';
  } catch {
    return true;
  }
}

function buildChallengeShareUrl(code: string): string {
  const cleanCode = code.trim().toUpperCase();
  const fallbackOrigin = `https://${resolveLiveAppHostname() || 'ai-chess-rust.vercel.app'}`;
  if (typeof window === 'undefined' || isCapacitorNativeRuntime()) {
    return `${fallbackOrigin}/?challenge=${encodeURIComponent(cleanCode)}`;
  }
  const { protocol, hostname, origin } = window.location;
  if (
    (protocol === 'https:' || protocol === 'http:') &&
    hostname &&
    hostname !== 'localhost' &&
    hostname !== '127.0.0.1' &&
    !hostname.endsWith('.local')
  ) {
    return `${origin}/?challenge=${encodeURIComponent(cleanCode)}`;
  }
  return `${fallbackOrigin}/?challenge=${encodeURIComponent(cleanCode)}`;
}

function readPendingChallengeCodeFromUrl(): string {
  if (typeof window === 'undefined') return '';
  const params = new URLSearchParams(window.location.search);
  const raw = (params.get('challenge') ?? params.get('room') ?? '').trim();
  const normalized = extractNormalizedRoomCode(raw);
  return /^[A-Z0-9]{4,8}$/.test(normalized) || normalized.startsWith('match_') ? normalized : '';
}

function clearChallengeCodeFromUrl(): void {
  if (typeof window === 'undefined') return;
  try {
    const url = new URL(window.location.href);
    if (!url.searchParams.has('challenge') && !url.searchParams.has('room')) return;
    url.searchParams.delete('challenge');
    url.searchParams.delete('room');
    window.history.replaceState({}, document.title, `${url.pathname}${url.search}${url.hash}`);
  } catch {
    // Ignore history restrictions in embedded webviews
  }
}

function timestampToMs(ts?: Timestamp): number {
  if (ts && typeof ts === 'object' && typeof ts.toMillis === 'function') {
    return ts.toMillis();
  }
  return 0;
}

function formatChessClock(ms: number): string {
  const clamped = Math.max(0, ms);
  if (clamped < 20_000) {
    const tenths = Math.floor(clamped / 100);
    const secs = Math.floor(tenths / 10);
    const frac = tenths % 10;
    return `0:${String(secs).padStart(2, '0')}.${frac}`;
  }
  const totalSeconds = Math.ceil(clamped / 1000);
  const minutes = Math.floor(totalSeconds / 60);
  const seconds = totalSeconds % 60;
  return `${String(minutes).padStart(2, '0')}:${String(seconds).padStart(2, '0')}`;
}

function formatSearchTimer(seconds: number): string {
  const clamped = Math.max(0, Math.floor(seconds));
  const mins = Math.floor(clamped / 60);
  const secs = clamped % 60;
  return `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
}

function getEndReasonArabic(reason: string): string {
  switch (reason) {
    case 'checkmate':
      return 'بكش مات';
    case 'timeout':
      return 'بانتهاء الوقت';
    case 'resignation':
      return 'بالاستسلام';
    case 'abandoned':
      return 'بمغادرة اللاعب';
    case 'draw_agreement':
      return 'بالاتفاق على التعادل';
    case 'stalemate':
      return 'بالردب (Stalemate)';
    case 'threefold':
      return 'بتكرار الوضعية ثلاث مرات';
    case 'insufficient':
      return 'لعدم كفاية القطع';
    case 'fivefold_or_fifty':
      return 'وفق قاعدة التعادل';
    default:
      return 'انتهت المباراة';
  }
}

function getJoinErrorArabic(reason?: string): string {
  switch (reason) {
    case 'not_found':
      return 'لم يتم العثور على تحدٍ نشط بهذا الكود.';
    case 'room_full':
    case 'room_full_or_started':
      return 'هذا التحدي ممتلئ أو بدأ بالفعل.';
    case 'room_finished':
    case 'already_finished':
      return 'هذه المباراة انتهت بالفعل.';
    case 'already_playing':
      return 'المباراة جارية حالياً ولا يمكن الانضمام كلاعب.';
    case 'private_restricted':
      return 'هذا التحدي خاص.';
    default:
      return 'تعذر الانضمام إلى التحدي حالياً. حاول مجدداً.';
  }
}

function getInitialGlyph(name: string): string {
  const trimmed = name.trim();
  if (!trimmed) return 'ل';
  return trimmed.slice(0, 1).toUpperCase();
}

function detectChessGameOver(chess: Chess): { winner: 'w' | 'b' | 'draw'; endReason: string } | null {
  if (!chess.isGameOver()) return null;
  if (chess.isCheckmate()) {
    return {
      winner: chess.turn() === 'w' ? 'b' : 'w',
      endReason: 'checkmate',
    };
  }
  if (chess.isStalemate()) return { winner: 'draw', endReason: 'stalemate' };
  if (chess.isThreefoldRepetition()) return { winner: 'draw', endReason: 'threefold' };
  if (chess.isInsufficientMaterial()) return { winner: 'draw', endReason: 'insufficient' };
  return { winner: 'draw', endReason: 'fivefold_or_fifty' };
}

function renderTimeIcon(kind: TimeControlOption['icon'], className: string) {
  if (kind === 'bullet') return <Flame className={className} />;
  if (kind === 'blitz') return <Zap className={className} />;
  return <Clock className={className} />;
}

export const OnlinePlayPage: React.FC<OnlinePlayPageProps> = ({
  onBackToMain,
  onLiveMatchLockChange,
  blockedNavigationRequest,
  onConfirmLeaveToTab,
}) => {
  const { user, authReady, cloudReachable, signInAsGuest } = useFirebase();
  const isBrowserOnline = useOnlineStatus();

  // Lobby & selector states
  const [selectedTimeControl, setSelectedTimeControl] = useState<OnlineTimeControlId>('10+0');
  const [timeDropdownOpen, setTimeDropdownOpen] = useState<boolean>(false);
  const [activeModal, setActiveModal] = useState<ActiveModal>('none');
  const [friendSidePref, setFriendSidePref] = useState<SidePreference>('random');
  const [joinCodeInput, setJoinCodeInput] = useState<string>('');
  const [selectedBotId, setSelectedBotId] = useState<string>('club');
  const [botSidePref, setBotSidePref] = useState<SidePreference>('random');

  // Shared player profile & feedback
  const [profile, setProfile] = useState<OnlinePlayerProfile | null>(null);
  const [actionBusy, setActionBusy] = useState<boolean>(false);
  const [errorBanner, setErrorBanner] = useState<string | null>(null);
  const [infoToast, setInfoToast] = useState<string | null>(null);
  const [copiedTarget, setCopiedTarget] = useState<'code' | 'link' | null>(null);

  // Matchmaking state
  const [isSearching, setIsSearching] = useState<boolean>(false);
  const [searchStartedAtMs, setSearchStartedAtMs] = useState<number>(0);
  const [searchElapsedSec, setSearchElapsedSec] = useState<number>(0);

  // Open challenges list (live Firestore + RTDB liveness filtered)
  const [openChallenges, setOpenChallenges] = useState<OnlineRoomSummary[]>([]);
  const [challengesLoading, setChallengesLoading] = useState<boolean>(false);

  // Active cloud match state
  const [cloudMatchId, setCloudMatchId] = useState<string | null>(null);
  const [cloudMatch, setCloudMatch] = useState<FirestoreMatchDoc | null>(null);
  const [optimisticMatch, setOptimisticMatch] = useState<FirestoreMatchDoc | null>(null);
  const [cloudStreamSynced, setCloudStreamSynced] = useState<boolean>(true);
  const [cloudFromCache, setCloudFromCache] = useState<boolean>(false);
  const [cloudRoomClosedOnServer, setCloudRoomClosedOnServer] = useState<boolean>(false);

  // Active bot match state
  const [botMatch, setBotMatch] = useState<BotMatchState | null>(null);
  const [botThinking, setBotThinking] = useState<boolean>(false);

  // Live match chat messages (cloud + local bot)
  const [cloudChatMessages, setCloudChatMessages] = useState<OnlineRoomChatMessage[]>([]);
  const [botChatMessages, setBotChatMessages] = useState<OnlineRoomChatMessage[]>([]);
  const botChatTimeoutRef = useRef<number | null>(null);

  // Live match UI controls
  const [clockTick, setClockTick] = useState<number>(() => Date.now());
  const [reviewPly, setReviewPly] = useState<number | null>(null);
  const [settingsOpen, setSettingsOpen] = useState<boolean>(false);
  const [soundEnabled, setSoundEnabled] = useState<boolean>(getStoredSoundPreference);
  const [boardZoom, setBoardZoom] = useState<BoardZoomLevel>('normal');
  const [pendingLeave, setPendingLeave] = useState<LeaveDestination | null>(null);
  const [leaveBusy, setLeaveBusy] = useState<boolean>(false);

  // Refs for cleanup, deduplication, and preventing writes inside onSnapshot
  const timeDropdownRef = useRef<HTMLDivElement | null>(null);
  const settingsMenuRef = useRef<HTMLDivElement | null>(null);
  const moveStripRef = useRef<HTMLDivElement | null>(null);
  const disconnectBindingRef = useRef<CloudRoomDisconnectBinding | null>(null);
  const cloudMatchRef = useRef<FirestoreMatchDoc | null>(null);
  const cloudTurnAnchorRef = useRef<{ key: string; serverMs: number }>({
    key: '',
    serverMs: Date.now(),
  });
  const claimInFlightRef = useRef<boolean>(false);
  const settledMatchIdsRef = useRef<Set<string>>(new Set());
  const timeoutClaimedMatchRef = useRef<string | null>(null);
  const lastSoundMoveKeyRef = useRef<string>('');
  const lowTimeAlertStateRef = useRef<{ matchKey: string; warned20: boolean; lastCritSec: number }>({
    matchKey: '',
    warned20: false,
    lastCritSec: 11,
  });
  const lastReconcileAtRef = useRef<number>(0);
  const didInitialCleanupRef = useRef<string | null>(null);
  const handledUrlChallengeRef = useRef<boolean>(false);
  const botRequestSeqRef = useRef<number>(0);
  const isSearchingRef = useRef<boolean>(false);
  const lastBlockedNonceRef = useRef<number>(0);
  const profileRef = useRef<OnlinePlayerProfile | null>(null);

  const effectiveCloudMatch = optimisticMatch ?? cloudMatch;
  const activeMode: 'cloud' | 'bot' | 'lobby' = cloudMatchId
    ? 'cloud'
    : botMatch
    ? 'bot'
    : 'lobby';

  const currentUid = user?.uid ?? auth.currentUser?.uid ?? (!authReady ? profile?.playerId ?? '' : '');
  const soundEnabledRef = useRef<boolean>(soundEnabled);
  const optimisticTimeoutRef = useRef<number | null>(null);
  const pendingCloudWriteAtRef = useRef<{ key: string; initiatedAt: number } | null>(null);
  const myCloudSide: 'w' | 'b' | null = useMemo(() => {
    if (!effectiveCloudMatch || !currentUid) return null;
    if (effectiveCloudMatch.whiteUid === currentUid) return 'w';
    if (effectiveCloudMatch.blackUid === currentUid) return 'b';
    return null;
  }, [effectiveCloudMatch, currentUid]);

  const isActivePlayingMatch =
    (activeMode === 'cloud' &&
      effectiveCloudMatch?.status === 'playing' &&
      (myCloudSide === 'w' || myCloudSide === 'b')) ||
    (activeMode === 'bot' && botMatch?.status === 'playing');

  useEffect(() => {
    cloudMatchRef.current = cloudMatch;
  }, [cloudMatch]);

  useEffect(() => {
    isSearchingRef.current = isSearching;
  }, [isSearching]);

  useEffect(() => {
    profileRef.current = profile;
  }, [profile]);

  useEffect(() => {
    soundEnabledRef.current = soundEnabled;
  }, [soundEnabled]);

  useEffect(() => {
    return () => {
      if (optimisticTimeoutRef.current !== null) {
        window.clearTimeout(optimisticTimeoutRef.current);
      }
      if (botChatTimeoutRef.current !== null) {
        window.clearTimeout(botChatTimeoutRef.current);
      }
    };
  }, []);

  const showToast = useCallback((message: string) => {
    setInfoToast(message);
  }, []);

  useEffect(() => {
    if (!infoToast) return;
    const timer = window.setTimeout(() => setInfoToast(null), 3200);
    return () => window.clearTimeout(timer);
  }, [infoToast]);

  useEffect(() => {
    if (!copiedTarget) return;
    const timer = window.setTimeout(() => setCopiedTarget(null), 2000);
    return () => window.clearTimeout(timer);
  }, [copiedTarget]);

  const toggleSound = useCallback(() => {
    unlockAudioContext();
    setSoundEnabled((prev) => {
      const next = !prev;
      try {
        window.localStorage.setItem(SOUND_STORAGE_KEY, next ? 'on' : 'off');
      } catch {
        // Ignore storage write errors
      }
      return next;
    });
  }, []);

  const cycleBoardZoom = useCallback(() => {
    setBoardZoom((prev) => (prev === 'normal' ? 'large' : prev === 'large' ? 'compact' : 'normal'));
  }, []);

  // Close popovers when clicking outside
  useEffect(() => {
    if (!timeDropdownOpen && !settingsOpen) return;
    const onPointerDown = (event: MouseEvent) => {
      const target = event.target as Node;
      if (timeDropdownOpen && timeDropdownRef.current && !timeDropdownRef.current.contains(target)) {
        setTimeDropdownOpen(false);
      }
      if (settingsOpen && settingsMenuRef.current && !settingsMenuRef.current.contains(target)) {
        setSettingsOpen(false);
      }
    };
    window.addEventListener('mousedown', onPointerDown);
    return () => window.removeEventListener('mousedown', onPointerDown);
  }, [timeDropdownOpen, settingsOpen]);

  // Notify parent workspace when active match lock changes
  useEffect(() => {
    onLiveMatchLockChange?.(isActivePlayingMatch);
    return () => {
      onLiveMatchLockChange?.(false);
    };
  }, [isActivePlayingMatch, onLiveMatchLockChange]);

  // Intercept header workspace tab switch attempts while playing
  useEffect(() => {
    if (!blockedNavigationRequest) return;
    if (blockedNavigationRequest.nonce === lastBlockedNonceRef.current) return;
    lastBlockedNonceRef.current = blockedNavigationRequest.nonce;
    if (isActivePlayingMatch) {
      setSettingsOpen(false);
      setPendingLeave({ type: 'tab', targetTab: blockedNavigationRequest.targetTab });
    } else {
      onConfirmLeaveToTab?.(blockedNavigationRequest.targetTab);
    }
  }, [blockedNavigationRequest, isActivePlayingMatch, onConfirmLeaveToTab]);

  // Isolate Firebase background listeners strictly to the active live room
  useEffect(() => {
    setExclusiveLiveRoomId(cloudMatchId);
    return () => {
      setExclusiveLiveRoomId(null);
    };
  }, [cloudMatchId]);

  // Ensure anonymous guest sign-in automatically when a player interacts without forcing login
  const ensureReadyProfile = useCallback(async (): Promise<OnlinePlayerProfile> => {
    let activeUser = user ?? auth.currentUser;
    if (!activeUser) {
      activeUser = await signInAsGuest();
    }
    if (!activeUser) {
      throw new Error('تعذر الاتصال بخادم اللعب كضيف. تحقق من اتصال الإنترنت وحاول مجدداً.');
    }

    const platform = detectClientPlatform();
    const preferredName =
      activeUser.displayName?.trim() ||
      (activeUser.isAnonymous ? getOrCreateGuestDisplayName() : activeUser.email?.split('@')[0] || 'لاعب');

    if (profileRef.current && profileRef.current.playerId === activeUser.uid) {
      return profileRef.current;
    }

    const resolved = await ensureCloudRankingProfile(
      { uid: activeUser.uid, displayName: preferredName },
      preferredName,
      'INTL',
      platform
    );
    setProfile(resolved);
    return resolved;
  }, [user, signInAsGuest]);

  // Load ranking profile once authenticated user is ready in lobby & clean up orphaned own matches
  useEffect(() => {
    if (!authReady || !user?.uid) return;
    let cancelled = false;
    void ensureReadyProfile()
      .then((resolved) => {
        if (cancelled) return;
        if (didInitialCleanupRef.current !== resolved.playerId && !cloudMatchId) {
          didInitialCleanupRef.current = resolved.playerId;
          void cleanupOwnLingeringCloudMatches(resolved.playerId, null);
        }
      })
      .catch(() => undefined);
    return () => {
      cancelled = true;
    };
  }, [authReady, user?.uid, ensureReadyProfile, cloudMatchId]);

  const enterCloudMatch = useCallback(
    (matchId: string, initialDoc?: FirestoreMatchDoc | null) => {
      setIsSearching(false);
      setSearchElapsedSec(0);
      setActiveModal('none');
      setBotMatch(null);
      setBotThinking(false);
      setErrorBanner(null);
      setSettingsOpen(false);
      setPendingLeave(null);
      setReviewPly(null);
      setOptimisticMatch(null);
      setCloudChatMessages([]);
      setBotChatMessages([]);
      setCloudRoomClosedOnServer(false);
      timeoutClaimedMatchRef.current = null;
      cloudTurnAnchorRef.current = {
        key: `${matchId}:${initialDoc?.status ?? ''}:${initialDoc?.moveCount ?? 0}`,
        serverMs: getSynchronizedServerNowMs(),
      };
      const nextDoc = initialDoc ?? null;
      cloudMatchRef.current = nextDoc;
      setCloudMatch(nextDoc);
      setCloudMatchId(matchId);
    },
    []
  );

  // Auto-join shared challenge URL (?challenge=CODE or ?room=CODE) directly as a guest
  useEffect(() => {
    if (!authReady || handledUrlChallengeRef.current) return;
    const pendingCode = readPendingChallengeCodeFromUrl();
    if (!pendingCode) return;

    handledUrlChallengeRef.current = true;
    clearChallengeCodeFromUrl();
    setActionBusy(true);
    setErrorBanner(null);

    void (async () => {
      try {
        const readyProfile = await ensureReadyProfile();
        const res = await joinCloudRoomByIdOrCode(pendingCode, readyProfile, false);
        if (res.matchId) {
          enterCloudMatch(res.matchId, res.initialDoc ?? null);
        } else {
          setErrorBanner(getJoinErrorArabic(res.reason));
        }
      } catch (err) {
        setErrorBanner(err instanceof Error ? err.message : 'تعذر فتح رابط التحدي.');
      } finally {
        setActionBusy(false);
      }
    })();
  }, [authReady, ensureReadyProfile, enterCloudMatch]);

  // Arm Firebase Realtime Database onDisconnect cleanup whenever seated in a waiting/playing room
  const cloudStatusForDisconnect = cloudMatch?.status ?? null;
  const cloudCreatedBy = cloudMatch?.createdByUid ?? '';
  const cloudCode = cloudMatch?.code ?? '';

  useEffect(() => {
    const previous = disconnectBindingRef.current;
    disconnectBindingRef.current = null;
    if (previous) {
      void previous.detach(false);
    }

    if (
      !cloudMatchId ||
      !currentUid ||
      (cloudStatusForDisconnect !== 'waiting' && cloudStatusForDisconnect !== 'playing')
    ) {
      return;
    }

    const isSeated =
      cloudMatchRef.current?.whiteUid === currentUid ||
      cloudMatchRef.current?.blackUid === currentUid ||
      cloudCreatedBy === currentUid;
    if (!isSeated) return;

    const binding = bindCloudRoomOnDisconnectCleanup({
      roomId: cloudMatchId,
      ownerUid: currentUid,
      createdByUid: cloudCreatedBy || currentUid,
      code: cloudCode,
      status: cloudStatusForDisconnect,
    });
    disconnectBindingRef.current = binding;

    return () => {
      if (disconnectBindingRef.current === binding) {
        disconnectBindingRef.current = null;
      }
      void binding.detach(false);
    };
  }, [cloudMatchId, currentUid, cloudStatusForDisconnect, cloudCreatedBy, cloudCode]);

  // Real-time Firestore listener bound exclusively to the active cloud match room
  useEffect(() => {
    if (!cloudMatchId) return;
    let active = true;
    setCloudStreamSynced(false);

    const unsubscribe = subscribeCloudMatch(
      cloudMatchId,
      (docData, meta) => {
        if (!active) return;
        setCloudFromCache(meta.fromCache);
        if (!meta.fromCache) {
          setCloudStreamSynced(true);
        }

        if (!docData) {
          const prev = cloudMatchRef.current;
          // Keep the finished summary card visible if room doc was cleaned up after game end
          if (prev && prev.matchId === cloudMatchId && prev.status === 'finished') {
            setCloudRoomClosedOnServer(true);
            return;
          }
          setCloudRoomClosedOnServer(true);
          setCloudMatchId(null);
          setCloudMatch(null);
          setOptimisticMatch(null);
          setPendingLeave(null);
          showToast('تم إغلاق الغرفة.');
          return;
        }
        setCloudRoomClosedOnServer(false);

        const prev = cloudMatchRef.current;
        if (!isCloudMatchSnapshotNewerOrEqual(prev, docData)) {
          return;
        }

        if (meta.fromCache && docData.status === 'waiting') {
          window.setTimeout(() => {
            if (!active) return;
            void fetchLatestCloudMatchDoc(cloudMatchId).then((fresh) => {
              if (!active || !fresh) return;
              if (isCloudMatchSnapshotNewerOrEqual(cloudMatchRef.current, fresh)) {
                setCloudMatch(fresh);
                setCloudFromCache(false);
                setCloudStreamSynced(true);
              }
            });
          }, 0);
        }

        const turnKey = `${docData.matchId}:${docData.status}:${docData.moveCount}`;
        if (!meta.fromCache && !meta.hasPendingWrites && pendingCloudWriteAtRef.current?.key === turnKey) {
          calibrateClockFromKnownServerTimestamp(
            docData.updatedAt,
            pendingCloudWriteAtRef.current.initiatedAt
          );
          pendingCloudWriteAtRef.current = null;
        }
        if (cloudTurnAnchorRef.current.key !== turnKey) {
          const docUpdatedMs = timestampToMs(docData.updatedAt);
          cloudTurnAnchorRef.current = {
            key: turnKey,
            serverMs: docUpdatedMs > 0 ? docUpdatedMs : getSynchronizedServerNowMs(),
          };
        }

        // Play audio feedback when a new remote move arrives
        if (
          prev &&
          prev.matchId === docData.matchId &&
          docData.moveCount > prev.moveCount &&
          soundEnabledRef.current
        ) {
          const soundKey = `${docData.matchId}:${docData.moveCount}`;
          if (lastSoundMoveKeyRef.current !== soundKey) {
            lastSoundMoveKeyRef.current = soundKey;
            const isCapture = (docData.lastMoveSan || '').includes('x');
            if (docData.status === 'finished' && docData.endReason === 'timeout') {
              playTimeoutFlagSound();
            } else {
              playMoveTapSound(isCapture);
            }
          }
        }

        setCloudMatch(docData);
        setOptimisticMatch((currentOpt) => {
          if (!currentOpt || currentOpt.matchId !== docData.matchId) return null;
          if (docData.status === 'finished' || docData.moveCount >= currentOpt.moveCount) {
            if (optimisticTimeoutRef.current !== null) {
              window.clearTimeout(optimisticTimeoutRef.current);
              optimisticTimeoutRef.current = null;
            }
            return null;
          }
          return currentOpt;
        });
      },
      () => {
        if (!active) return;
        setCloudStreamSynced(false);
      },
      {
        onRecovered: () => {
          if (active) setCloudStreamSynced(true);
        },
        onReconnecting: () => {
          if (active) setCloudStreamSynced(false);
        },
      }
    );

    // Fetch authoritative room state immediately when joining without an initial server snapshot
    if (!cloudMatchRef.current || cloudMatchRef.current.updatedAt === undefined) {
      void fetchLatestCloudMatchDoc(cloudMatchId).then((fresh) => {
        if (!active || !fresh) return;
        if (isCloudMatchSnapshotNewerOrEqual(cloudMatchRef.current, fresh)) {
          setCloudMatch(fresh);
          setCloudFromCache(false);
          setCloudStreamSynced(true);
        }
      });
    }

    return () => {
      active = false;
      unsubscribe();
    };
  }, [cloudMatchId, showToast]);

  // Real-time Firestore chat listener for the active cloud match
  useEffect(() => {
    if (!cloudMatchId) {
      setCloudChatMessages([]);
      return;
    }
    let active = true;
    const unsubscribe = subscribeCloudMatchChat(
      cloudMatchId,
      (messages) => {
        if (!active) return;
        setCloudChatMessages((prev) => {
          if (messages.length === 0 && cloudMatchRef.current?.status === 'finished' && prev.length > 0) {
            return prev;
          }
          return messages;
        });
      },
      () => undefined
    );
    return () => {
      active = false;
      unsubscribe();
    };
  }, [cloudMatchId]);

  // Settle Elo rating and automatically delete completed cloud matches from Firestore & RTDB
  useEffect(() => {
    if (!cloudMatch || cloudMatch.status !== 'finished' || !currentUid) return;
    if (cloudMatch.whiteUid !== currentUid && cloudMatch.blackUid !== currentUid) return;
    if (settledMatchIdsRef.current.has(cloudMatch.matchId)) return;

    settledMatchIdsRef.current.add(cloudMatch.matchId);
    const snapshot = cloudMatch;

    void (async () => {
      await commitCloudMatchRating(snapshot, currentUid).catch(() => undefined);
      await deleteFinishedCloudMatchWhenReady(snapshot, currentUid).catch(() => undefined);
      await removeRealtimeRoomNode(snapshot.matchId).catch(() => undefined);
      // Refresh local Elo quietly once match is settled
      if (auth.currentUser?.uid === currentUid) {
        const refreshed = await ensureCloudRankingProfile(
          { uid: currentUid, displayName: profileRef.current?.name || auth.currentUser.displayName },
          profileRef.current?.name || getOrCreateGuestDisplayName(),
          'INTL',
          detectClientPlatform()
        ).catch(() => null);
        if (refreshed) {
          setProfile(refreshed);
        }
      }
    })();
  }, [cloudMatch, currentUid]);

  // Automatically close an idle solo waiting room so stale sessions never linger
  useEffect(() => {
    if (
      !cloudMatchId ||
      !cloudMatch ||
      cloudMatch.status !== 'waiting' ||
      cloudMatch.createdByUid !== currentUid
    ) {
      return;
    }
    const timer = window.setTimeout(() => {
      void (async () => {
        const res = await deleteWaitingCloudMatch(cloudMatch.matchId, cloudMatch.code).catch(
          () => 'not_found'
        );
        if (res !== 'already_playing') {
          await removeRealtimeRoomNode(cloudMatch.matchId).catch(() => undefined);
          setCloudMatchId(null);
          setCloudMatch(null);
          showToast('تم إغلاق التحدي تلقائياً لعدم انضمام خصم.');
        }
      })();
    }, CLOUD_WAITING_ROOM_IDLE_TTL_MS);

    return () => window.clearTimeout(timer);
  }, [cloudMatchId, cloudMatch, currentUid, showToast]);

  // Live subscription to Open Challenges (only when browsing challenges modal or searching in queue, never during a live match)
  const shouldWatchOpenChallenges =
    !cloudMatchId && (activeModal === 'challenges' || isSearching) && Boolean(currentUid);

  useEffect(() => {
    if (!shouldWatchOpenChallenges || !currentUid) {
      if (!shouldWatchOpenChallenges) {
        setOpenChallenges([]);
      }
      return;
    }

    let active = true;
    setChallengesLoading(true);

    const unsubscribe = subscribeCloudPublicMatches(
      (rooms) => {
        if (!active) return;
        const waitingOnly = rooms.filter((r) => r.status === 'waiting');
        setOpenChallenges(waitingOnly);
        setChallengesLoading(false);

        if (isSearchingRef.current && !claimInFlightRef.current && profileRef.current) {
          const elapsedMs = Math.max(0, Date.now() - searchStartedAtMs);
          const candidateRoom = findBestWaitingCloudRoom(
            currentUid,
            selectedTimeControl,
            'all',
            'ALL',
            waitingOnly,
            elapsedMs
          );
          if (candidateRoom) {
            claimInFlightRef.current = true;
            const snapProfile = profileRef.current;
            window.setTimeout(() => {
              void (async () => {
                try {
                  const joined = await joinCloudRoomByIdOrCode(
                    candidateRoom.roomId,
                    snapProfile,
                    false
                  );
                  if (joined.matchId && active && isSearchingRef.current) {
                    await cancelCloudQueueSearch(currentUid).catch(() => undefined);
                    enterCloudMatch(joined.matchId, joined.initialDoc ?? null);
                  }
                } finally {
                  claimInFlightRef.current = false;
                }
              })();
            }, 0);
          }
        }
      },
      () => {
        if (active) setChallengesLoading(false);
      },
      undefined,
      {
        onObservedRawDocs: (docs, fromCache) => {
          if (fromCache || !active || !currentUid) return;
          const now = Date.now();
          if (now - lastReconcileAtRef.current < 30_000) return;
          const hasOwnStale = docs.some(
            (d) =>
              d.whiteUid === currentUid ||
              d.blackUid === currentUid ||
              d.createdByUid === currentUid
          );
          if (!hasOwnStale) return;
          lastReconcileAtRef.current = now;
          window.setTimeout(() => {
            void reconcileOwnStaleCloudMatches(docs, currentUid, null);
          }, 0);
        },
      }
    );

    return () => {
      active = false;
      unsubscribe();
    };
  }, [shouldWatchOpenChallenges, currentUid, selectedTimeControl, searchStartedAtMs, enterCloudMatch]);

  // Live matchmaking queue listener + heartbeat + elapsed 10-second timer
  useEffect(() => {
    if (!isSearching || !currentUid || cloudMatchId) return;
    let active = true;

    const tickInterval = window.setInterval(() => {
      setSearchElapsedSec(Math.floor((Date.now() - searchStartedAtMs) / 1000));
    }, 250);

    const heartbeatInterval = window.setInterval(() => {
      void touchCloudQueueTicket(currentUid);
    }, 8_000);

    const unsubscribe = subscribeCloudQueue(
      (tickets: CloudQueueTicket[]) => {
        if (!active || !isSearchingRef.current) return;

        const mine = tickets.find((t) => t.uid === currentUid);
        if (mine && mine.status === 'matched' && mine.matchedMatchId) {
          const matchedId = mine.matchedMatchId;
          window.setTimeout(() => {
            void cancelCloudQueueSearch(currentUid).catch(() => undefined);
          }, 0);
          enterCloudMatch(matchedId, null);
          return;
        }

        if (claimInFlightRef.current || !profileRef.current) return;
        const snapProfile = profileRef.current;
        const elapsedMs = Math.max(0, Date.now() - searchStartedAtMs);
        const candidate = findBestCloudQueueCandidate(
          currentUid,
          snapProfile.country,
          snapProfile.platform,
          snapProfile.elo,
          selectedTimeControl,
          'all',
          'ALL',
          tickets,
          elapsedMs
        );
        if (!candidate) return;

        claimInFlightRef.current = true;
        window.setTimeout(() => {
          void (async () => {
            try {
              const matchedId = await claimQueueCandidateAtomically(snapProfile, candidate);
              if (matchedId && active && isSearchingRef.current) {
                await cancelCloudQueueSearch(currentUid).catch(() => undefined);
                enterCloudMatch(matchedId, null);
              }
            } finally {
              claimInFlightRef.current = false;
            }
          })();
        }, 0);
      },
      undefined,
      currentUid
    );

    return () => {
      active = false;
      window.clearInterval(tickInterval);
      window.clearInterval(heartbeatInterval);
      unsubscribe();
    };
  }, [isSearching, currentUid, cloudMatchId, searchStartedAtMs, selectedTimeControl, enterCloudMatch]);

  // Guard against accidental page reload / abrupt close during active cloud match
  useEffect(() => {
    const onBeforeUnload = (event: BeforeUnloadEvent) => {
      const current = cloudMatchRef.current;
      const uid = auth.currentUser?.uid ?? '';
      if (
        current &&
        current.status === 'playing' &&
        uid &&
        (current.whiteUid === uid || current.blackUid === uid)
      ) {
        event.preventDefault();
        event.returnValue = '';
      }
    };

    const onPageHide = () => {
      const uid = auth.currentUser?.uid ?? '';
      if (!uid) return;
      if (isSearchingRef.current) {
        void cancelCloudQueueSearch(uid).catch(() => undefined);
      }
      const current = cloudMatchRef.current;
      if (!current) return;
      if (current.status === 'waiting' && current.createdByUid === uid) {
        void deleteWaitingCloudMatch(current.matchId, current.code).catch(() => undefined);
        void removeRealtimeRoomNode(current.matchId).catch(() => undefined);
      } else if (
        current.status === 'playing' &&
        (current.whiteUid === uid || current.blackUid === uid)
      ) {
        const side: 'w' | 'b' = current.whiteUid === uid ? 'w' : 'b';
        void resignCloudMatch(current.matchId, side, 'abandoned', {
          suppressPermissionDeniedLog: true,
        }).catch(() => undefined);
        void removeRealtimeRoomNode(current.matchId).catch(() => undefined);
      }
    };

    window.addEventListener('beforeunload', onBeforeUnload);
    window.addEventListener('pagehide', onPageHide);
    return () => {
      window.removeEventListener('beforeunload', onBeforeUnload);
      window.removeEventListener('pagehide', onPageHide);
    };
  }, []);

  // Clean up queue ticket & waiting room if component unmounts outside an active lock
  useEffect(() => {
    return () => {
      const uid = auth.currentUser?.uid ?? '';
      if (uid && isSearchingRef.current) {
        void cancelCloudQueueSearch(uid).catch(() => undefined);
      }
      const current = cloudMatchRef.current;
      if (uid && current && current.status === 'waiting' && current.createdByUid === uid) {
        void deleteWaitingCloudMatch(current.matchId, current.code).catch(() => undefined);
        void removeRealtimeRoomNode(current.matchId).catch(() => undefined);
      }
      if (disconnectBindingRef.current) {
        void disconnectBindingRef.current.detach(false);
        disconnectBindingRef.current = null;
      }
      setExclusiveLiveRoomId(null);
    };
  }, []);

  // Tick displayed countdown clocks smoothly while a cloud or bot game is active
  useEffect(() => {
    const running =
      (activeMode === 'cloud' && effectiveCloudMatch?.status === 'playing') ||
      (activeMode === 'bot' && botMatch?.status === 'playing');
    if (!running) return;
    const interval = window.setInterval(() => {
      setClockTick(Date.now());
    }, 100);
    return () => window.clearInterval(interval);
  }, [activeMode, effectiveCloudMatch?.status, botMatch?.status]);

  // Derived remaining clock times
  const liveClocks = useMemo(() => {
    if (activeMode === 'cloud' && effectiveCloudMatch) {
      let whiteMs = effectiveCloudMatch.whiteTimeMs;
      let blackMs = effectiveCloudMatch.blackTimeMs;
      let elapsedMs = 0;
      if (effectiveCloudMatch.status === 'playing') {
        const serverNow = getSynchronizedServerNowMs(clockTick);
        const docUpdatedMs = timestampToMs(effectiveCloudMatch.updatedAt);
        const turnKey = `${effectiveCloudMatch.matchId}:${effectiveCloudMatch.status}:${effectiveCloudMatch.moveCount}`;
        const anchorMs =
          optimisticMatch !== null
            ? cloudTurnAnchorRef.current.serverMs
            : docUpdatedMs > 0
            ? docUpdatedMs
            : cloudTurnAnchorRef.current.key === turnKey
            ? cloudTurnAnchorRef.current.serverMs
            : serverNow;
        elapsedMs = Math.max(0, serverNow - anchorMs);
        if (effectiveCloudMatch.turn === 'w') {
          whiteMs = Math.max(0, whiteMs - elapsedMs);
        } else {
          blackMs = Math.max(0, blackMs - elapsedMs);
        }
      }
      return { whiteMs, blackMs, elapsedMs };
    }

    if (activeMode === 'bot' && botMatch) {
      let whiteMs = botMatch.whiteTimeMs;
      let blackMs = botMatch.blackTimeMs;
      let elapsedMs = 0;
      if (botMatch.status === 'playing') {
        elapsedMs = Math.max(0, clockTick - botMatch.turnStartedAtMs);
        if (botMatch.turn === 'w') {
          whiteMs = Math.max(0, whiteMs - elapsedMs);
        } else {
          blackMs = Math.max(0, blackMs - elapsedMs);
        }
      }
      return { whiteMs, blackMs, elapsedMs };
    }

    const defaultMs = ONLINE_TIME_CONTROLS[selectedTimeControl].initialMs;
    return { whiteMs: defaultMs, blackMs: defaultMs, elapsedMs: 0 };
  }, [activeMode, effectiveCloudMatch, optimisticMatch, botMatch, clockTick, selectedTimeControl]);

  // Low-time warnings & timeout enforcement
  useEffect(() => {
    if (!isActivePlayingMatch) return;
    const mySide = activeMode === 'cloud' ? myCloudSide : botMatch?.playerSide ?? null;
    const activeTurn = activeMode === 'cloud' ? effectiveCloudMatch?.turn : botMatch?.turn;
    const matchKey =
      activeMode === 'cloud' ? effectiveCloudMatch?.matchId ?? '' : botMatch ? `bot:${botMatch.bot.id}:${botMatch.timeControlId}` : '';

    if (lowTimeAlertStateRef.current.matchKey !== matchKey) {
      lowTimeAlertStateRef.current = { matchKey, warned20: false, lastCritSec: 11 };
    }

    if (soundEnabled && mySide && activeTurn === mySide) {
      const myMs = mySide === 'w' ? liveClocks.whiteMs : liveClocks.blackMs;
      if (myMs <= 20_000 && myMs > 10_000 && !lowTimeAlertStateRef.current.warned20) {
        lowTimeAlertStateRef.current.warned20 = true;
        playLowTimeAlertSound(false);
      } else if (myMs <= 10_000 && myMs > 0) {
        const sec = Math.ceil(myMs / 1000);
        if (sec < lowTimeAlertStateRef.current.lastCritSec) {
          lowTimeAlertStateRef.current.lastCritSec = sec;
          playLowTimeAlertSound(true);
        }
      }
    }

    if (
      activeMode === 'cloud' &&
      cloudMatch &&
      cloudMatch.status === 'playing' &&
      Boolean(myCloudSide) &&
      !optimisticMatch
    ) {
      const activeMs = cloudMatch.turn === 'w' ? liveClocks.whiteMs : liveClocks.blackMs;
      if (activeMs <= 0 && timeoutClaimedMatchRef.current !== cloudMatch.matchId) {
        const targetMatchId = cloudMatch.matchId;
        timeoutClaimedMatchRef.current = targetMatchId;
        void claimCloudTimeout(targetMatchId, cloudMatch.turn)
          .then((claimed) => {
            if (claimed && soundEnabled) {
              playTimeoutFlagSound();
            } else if (!claimed) {
              window.setTimeout(() => {
                if (timeoutClaimedMatchRef.current === targetMatchId) {
                  timeoutClaimedMatchRef.current = null;
                }
              }, 5000);
            }
          })
          .catch(() => {
            window.setTimeout(() => {
              if (timeoutClaimedMatchRef.current === targetMatchId) {
                timeoutClaimedMatchRef.current = null;
              }
            }, 5000);
          });
      }
    }

    if (activeMode === 'bot' && botMatch && botMatch.status === 'playing') {
      if (liveClocks.whiteMs <= 0 || liveClocks.blackMs <= 0) {
        const timedOutSide: 'w' | 'b' = liveClocks.whiteMs <= 0 ? 'w' : 'b';
        botRequestSeqRef.current += 1;
        setBotThinking(false);
        if (soundEnabled) playTimeoutFlagSound();
        setBotMatch((prev) =>
          prev && prev.status === 'playing'
            ? {
                ...prev,
                whiteTimeMs: timedOutSide === 'w' ? 0 : liveClocks.whiteMs,
                blackTimeMs: timedOutSide === 'b' ? 0 : liveClocks.blackMs,
                status: 'finished',
                winner: timedOutSide === 'w' ? 'b' : 'w',
                endReason: 'timeout',
              }
            : prev
        );
      }
    }
  }, [
    isActivePlayingMatch,
    activeMode,
    myCloudSide,
    effectiveCloudMatch,
    cloudMatch,
    optimisticMatch,
    botMatch,
    liveClocks,
    soundEnabled,
  ]);

  // Trigger Stockfish engine turn during a bot match
  useEffect(() => {
    if (
      activeMode !== 'bot' ||
      !botMatch ||
      botMatch.status !== 'playing' ||
      botMatch.turn === botMatch.playerSide
    ) {
      return;
    }

    const requestId = ++botRequestSeqRef.current;
    const { fen, bot, timeControlId, turn, whiteTimeMs, blackTimeMs, turnStartedAtMs } = botMatch;
    const tc = ONLINE_TIME_CONTROLS[timeControlId];
    const startedAt = Date.now();
    setBotThinking(true);

    void (async () => {
      try {
        const analysis = await localStockfishEngine.analyze(
          fen,
          bot.depth,
          bot.multiPv,
          bot.elo,
          false,
          { profile: bot.elo >= 2000 ? 'full' : 'lite' }
        );
        const minThinkMs = 360;
        const spent = Date.now() - startedAt;
        if (spent < minThinkMs) {
          await new Promise((resolve) => window.setTimeout(resolve, minThinkMs - spent));
        }
        if (requestId !== botRequestSeqRef.current) return;

        let chosenUci = analysis.bestMove;
        const candidateLines = analysis.lines.filter((line) => line.pvUci?.[0]);
        if (candidateLines.length > 1 && Math.random() < bot.inaccuracyChance) {
          const pool = candidateLines.slice(1, Math.min(candidateLines.length, bot.multiPv));
          const pick = pool[Math.floor(Math.random() * pool.length)];
          if (pick?.pvUci?.[0]) {
            chosenUci = pick.pvUci[0];
          }
        }

        const chess = new Chess(fen);
        let moved = null;
        if (chosenUci && chosenUci.length >= 4) {
          moved = chess.move({
            from: chosenUci.slice(0, 2),
            to: chosenUci.slice(2, 4),
            promotion: chosenUci.length > 4 ? chosenUci[4] : 'q',
          });
        }
        if (!moved) {
          const fallbackMoves = chess.moves({ verbose: true });
          if (fallbackMoves.length > 0) {
            moved = chess.move(fallbackMoves[0]);
          }
        }
        if (!moved || requestId !== botRequestSeqRef.current) return;

        const nowMs = Date.now();
        const elapsed = Math.max(0, nowMs - turnStartedAtMs);
        const nextWhiteMs =
          turn === 'w' ? Math.max(0, whiteTimeMs - elapsed) + tc.incrementMs : whiteTimeMs;
        const nextBlackMs =
          turn === 'b' ? Math.max(0, blackTimeMs - elapsed) + tc.incrementMs : blackTimeMs;
        const outcome = detectChessGameOver(chess);

        if (soundEnabled) {
          playMoveTapSound(Boolean(moved.captured));
        }

        setBotMatch((prev) => {
          if (!prev || prev.status !== 'playing' || prev.fen !== fen) return prev;
          return {
            ...prev,
            fen: chess.fen(),
            turn: chess.turn(),
            movesSan: [...prev.movesSan, moved.san],
            lastMoveFrom: moved.from,
            lastMoveTo: moved.to,
            whiteTimeMs: nextWhiteMs,
            blackTimeMs: nextBlackMs,
            turnStartedAtMs: nowMs,
            status: outcome ? 'finished' : 'playing',
            winner: outcome ? outcome.winner : '',
            endReason: outcome ? outcome.endReason : '',
          };
        });
      } catch {
        if (requestId === botRequestSeqRef.current) {
          setErrorBanner('تعذر حساب نقلة البوت حالياً. حاول بدء مباراة جديدة.');
        }
      } finally {
        if (requestId === botRequestSeqRef.current) {
          setBotThinking(false);
        }
      }
    })();
  }, [activeMode, botMatch, soundEnabled]);

  // Build clickable ply timeline for the horizontal SAN strip
  const activeMovesSan = useMemo(() => {
    if (activeMode === 'cloud') return effectiveCloudMatch?.movesSan ?? [];
    if (activeMode === 'bot') return botMatch?.movesSan ?? [];
    return [];
  }, [activeMode, effectiveCloudMatch?.movesSan, botMatch?.movesSan]);

  const timeline = useMemo<TimelineEntry[]>(() => {
    const entries: TimelineEntry[] = [{ fen: INITIAL_FEN, from: '', to: '' }];
    if (activeMovesSan.length === 0) return entries;
    const replay = new Chess();
    for (const san of activeMovesSan) {
      try {
        const res = replay.move(san);
        if (!res) break;
        entries.push({ fen: replay.fen(), from: res.from, to: res.to });
      } catch {
        break;
      }
    }
    return entries;
  }, [activeMovesSan]);

  // Auto-scroll horizontal move strip when new live moves are added
  useEffect(() => {
    if (reviewPly !== null) return;
    const node = moveStripRef.current;
    if (!node) return;
    node.scrollTo({ left: node.scrollWidth, behavior: 'smooth' });
  }, [activeMovesSan.length, reviewPly]);

  // Handlers: Start matchmaking, Cancel, Launch Bot, Create Friend Challenge, Join Code
  const handleStartMatchmaking = useCallback(async () => {
    unlockAudioContext();
    setTimeDropdownOpen(false);
    setErrorBanner(null);
    setActionBusy(true);
    try {
      const readyProfile = await ensureReadyProfile();
      const result = await startCloudQueueSearch(
        readyProfile,
        selectedTimeControl,
        'all',
        'ALL'
      );
      if (result.matchedMatchId) {
        enterCloudMatch(result.matchedMatchId, null);
        return;
      }
      const now = Date.now();
      setSearchStartedAtMs(now);
      setSearchElapsedSec(0);
      setIsSearching(true);
    } catch (err) {
      setErrorBanner(err instanceof Error ? err.message : 'تعذر بدء البحث عن خصم.');
    } finally {
      setActionBusy(false);
    }
  }, [ensureReadyProfile, selectedTimeControl, enterCloudMatch]);

  const handleCancelMatchmaking = useCallback(async () => {
    setIsSearching(false);
    setSearchElapsedSec(0);
    if (currentUid) {
      await cancelCloudQueueSearch(currentUid).catch(() => undefined);
    }
  }, [currentUid]);

  const handleStartBotGame = useCallback(
    async (presetId?: string, sidePref: SidePreference = botSidePref) => {
      unlockAudioContext();
      if (isSearchingRef.current) {
        setIsSearching(false);
        setSearchElapsedSec(0);
        if (currentUid) {
          void cancelCloudQueueSearch(currentUid).catch(() => undefined);
        }
      }
      const chosenBot =
        BOT_PRESETS.find((b) => b.id === (presetId ?? selectedBotId)) ?? BOT_PRESETS[2];
      const playerSide: 'w' | 'b' =
        sidePref === 'w' || sidePref === 'b'
          ? sidePref
          : Math.random() < 0.5
          ? 'w'
          : 'b';
      const initialMs = ONLINE_TIME_CONTROLS[selectedTimeControl].initialMs;

      botRequestSeqRef.current += 1;
      setActiveModal('none');
      setTimeDropdownOpen(false);
      setSettingsOpen(false);
      setPendingLeave(null);
      setErrorBanner(null);
      setReviewPly(null);
      setCloudMatchId(null);
      setCloudMatch(null);
      setOptimisticMatch(null);
      setCloudChatMessages([]);
      setBotChatMessages([
        {
          id: `bot-welcome-${Date.now()}`,
          playerId: `bot:${chosenBot.id}`,
          name: chosenBot.name,
          country: 'INTL',
          text: `👋 أهلاً بك! جاهز لمباراة ممتعة (${chosenBot.elo}) ♟️`,
          timestamp: Date.now(),
        },
      ]);
      setBotThinking(false);
      setClockTick(Date.now());
      setBotMatch({
        bot: chosenBot,
        timeControlId: selectedTimeControl,
        playerSide,
        fen: INITIAL_FEN,
        turn: 'w',
        movesSan: [],
        lastMoveFrom: '',
        lastMoveTo: '',
        whiteTimeMs: initialMs,
        blackTimeMs: initialMs,
        turnStartedAtMs: Date.now(),
        status: 'playing',
        winner: '',
        endReason: '',
      });
    },
    [botSidePref, currentUid, selectedBotId, selectedTimeControl]
  );

  const handleCreateChallengeRoom = useCallback(
    async (isPrivate: boolean, sidePref: SidePreference) => {
      unlockAudioContext();
      setErrorBanner(null);
      setActionBusy(true);
      try {
        const readyProfile = await ensureReadyProfile();
        const title = isPrivate
          ? `تحدي ${readyProfile.name}`
          : `${readyProfile.name} · ${getTimeControlLabel(selectedTimeControl)}`;
        const created = await createCloudRoom(
          readyProfile,
          title,
          selectedTimeControl,
          sidePref,
          isPrivate
        );
        enterCloudMatch(created.matchId, created.initialDoc);
      } catch (err) {
        setErrorBanner(err instanceof Error ? err.message : 'تعذر إنشاء غرفة التحدي.');
      } finally {
        setActionBusy(false);
      }
    },
    [ensureReadyProfile, selectedTimeControl, enterCloudMatch]
  );

  const handleJoinRoom = useCallback(
    async (rawInput: string) => {
      unlockAudioContext();
      const cleaned = extractNormalizedRoomCode(rawInput);
      if (!cleaned) {
        setErrorBanner('أدخل كود التحدي المكوّن من 6 أرقام أو رابط الدعوة.');
        return;
      }
      setErrorBanner(null);
      setActionBusy(true);
      try {
        const readyProfile = await ensureReadyProfile();
        const res = await joinCloudRoomByIdOrCode(cleaned, readyProfile, false);
        if (res.matchId) {
          setJoinCodeInput('');
          enterCloudMatch(res.matchId, res.initialDoc ?? null);
        } else {
          setErrorBanner(getJoinErrorArabic(res.reason));
        }
      } catch (err) {
        setErrorBanner(err instanceof Error ? err.message : 'تعذر الانضمام إلى التحدي.');
      } finally {
        setActionBusy(false);
      }
    },
    [ensureReadyProfile, enterCloudMatch]
  );

  const handleOpenChallengesModal = useCallback(async () => {
    setTimeDropdownOpen(false);
    setErrorBanner(null);
    setActiveModal('challenges');
    setChallengesLoading(true);
    try {
      await ensureReadyProfile();
    } catch (err) {
      setChallengesLoading(false);
      setErrorBanner(err instanceof Error ? err.message : 'تعذر تحميل التحديات المفتوحة.');
    }
  }, [ensureReadyProfile]);

  const handleCopyText = useCallback(
    async (text: string, kind: 'code' | 'link') => {
      try {
        await navigator.clipboard.writeText(text);
        setCopiedTarget(kind);
        showToast(kind === 'code' ? 'تم نسخ كود التحدي.' : 'تم نسخ رابط التحدي.');
      } catch {
        setErrorBanner('تعذر النسخ التلقائي. يمكنك تحديد النص ونسخه يدوياً.');
      }
    },
    [showToast]
  );

  // Move submission for cloud human matches (optimistic + atomic Firestore tx) and bot matches
  const handleBoardMove = useCallback(
    (from: Square, to: Square, promotion?: 'q' | 'r' | 'b' | 'n') => {
      unlockAudioContext();
      setReviewPly(null);

      const latestCloudMatch = cloudMatchRef.current ?? cloudMatch;
      if (activeMode === 'cloud' && latestCloudMatch && effectiveCloudMatch) {
        if (latestCloudMatch.status !== 'playing' || !myCloudSide) return;
        if (latestCloudMatch.turn !== myCloudSide || optimisticMatch) return;

        const baseSnapshot = latestCloudMatch;
        const chess = new Chess(baseSnapshot.fen);
        let moved;
        try {
          moved = chess.move({ from, to, promotion: promotion || 'q' });
        } catch {
          return;
        }
        if (!moved) return;

        const tc = ONLINE_TIME_CONTROLS[baseSnapshot.timeControlId] ?? ONLINE_TIME_CONTROLS['10+0'];
        const elapsedMs = liveClocks.elapsedMs;
        const nextWhiteMs =
          myCloudSide === 'w'
            ? Math.max(0, baseSnapshot.whiteTimeMs - elapsedMs) + tc.incrementMs
            : baseSnapshot.whiteTimeMs;
        const nextBlackMs =
          myCloudSide === 'b'
            ? Math.max(0, baseSnapshot.blackTimeMs - elapsedMs) + tc.incrementMs
            : baseSnapshot.blackTimeMs;
        const outcome = detectChessGameOver(chess);

        const nextOptimistic: FirestoreMatchDoc = {
          ...baseSnapshot,
          fen: chess.fen(),
          turn: chess.turn(),
          whiteTimeMs: nextWhiteMs,
          blackTimeMs: nextBlackMs,
          lastMoveFrom: moved.from,
          lastMoveTo: moved.to,
          lastMoveSan: moved.san,
          moveCount: baseSnapshot.moveCount + 1,
          movesSan: [...baseSnapshot.movesSan, moved.san],
          drawOfferBy: '',
          status: outcome ? 'finished' : 'playing',
          winner: outcome ? outcome.winner : '',
          endReason: outcome ? outcome.endReason : '',
        };

        lastSoundMoveKeyRef.current = `${baseSnapshot.matchId}:${nextOptimistic.moveCount}`;
        const optimisticTurnKey = `${baseSnapshot.matchId}:${nextOptimistic.status}:${nextOptimistic.moveCount}`;
        pendingCloudWriteAtRef.current = { key: optimisticTurnKey, initiatedAt: Date.now() };
        cloudTurnAnchorRef.current = {
          key: optimisticTurnKey,
          serverMs: getSynchronizedServerNowMs(),
        };
        setOptimisticMatch(nextOptimistic);
        setErrorBanner(null);

        if (soundEnabled) {
          playMoveTapSound(Boolean(moved.captured));
        }

        if (optimisticTimeoutRef.current !== null) {
          window.clearTimeout(optimisticTimeoutRef.current);
        }
        optimisticTimeoutRef.current = window.setTimeout(() => {
          optimisticTimeoutRef.current = null;
          setOptimisticMatch(null);
          void fetchLatestCloudMatchDoc(baseSnapshot.matchId).then((fresh) => {
            if (fresh && isCloudMatchSnapshotNewerOrEqual(cloudMatchRef.current, fresh)) {
              setCloudMatch(fresh);
            }
          });
        }, 8_000);

        void submitCloudMove(baseSnapshot, from, to, promotion, elapsedMs)
          .then((ok) => {
            if (!ok) {
              if (optimisticTimeoutRef.current !== null) {
                window.clearTimeout(optimisticTimeoutRef.current);
                optimisticTimeoutRef.current = null;
              }
              setOptimisticMatch(null);
              void fetchLatestCloudMatchDoc(baseSnapshot.matchId).then((fresh) => {
                if (fresh && isCloudMatchSnapshotNewerOrEqual(cloudMatchRef.current, fresh)) {
                  setCloudMatch(fresh);
                }
              });
            }
          })
          .catch((err) => {
            if (optimisticTimeoutRef.current !== null) {
              window.clearTimeout(optimisticTimeoutRef.current);
              optimisticTimeoutRef.current = null;
            }
            setOptimisticMatch(null);
            const details = extractCloudErrorDetails(err);
            const code = details.code.trim();
            const diag =
              err && typeof err === 'object' && 'diag' in err && typeof (err as { diag?: unknown }).diag === 'string'
                ? (err as { diag: string }).diag.trim()
                : '';
            const compactMsg = details.message
              .replace(/\s+/g, ' ')
              .replace(/^Firebase:\s*/i, '')
              .trim();
            const shortReason = (code || compactMsg || 'unknown').slice(0, 64);
            const reasonWithDiag = diag ? `${shortReason} · ${diag}` : shortReason;

            console.error('[LiveMatch] Move submission rejected:', {
              matchId: baseSnapshot.matchId,
              from,
              to,
              promotion: promotion || null,
              uid: auth.currentUser?.uid ?? null,
              isAnonymous: auth.currentUser?.isAnonymous ?? null,
              whiteUid: baseSnapshot.whiteUid,
              blackUid: baseSnapshot.blackUid,
              myCloudSide,
              status: baseSnapshot.status,
              turn: baseSnapshot.turn,
              moveCount: baseSnapshot.moveCount,
              timeControlId: baseSnapshot.timeControlId,
              code: code || 'unknown',
              diag: diag || null,
              message: details.message,
              operationType: details.operationType ?? 'update',
              path: details.path ?? `matches/${baseSnapshot.matchId}`,
              rawError: err,
            });

            if (code === 'CHESS_NOT_YOUR_TURN') {
              setErrorBanner('ليس دورك الآن. بانتظار نقلة الخصم.');
            } else if (code === 'CHESS_MATCH_NOT_PLAYING') {
              setErrorBanner(`المباراة غير نشطة حالياً (${shortReason}).`);
            } else if (code === 'unauthenticated') {
              setErrorBanner('انتهت جلسة الدخول — أعد الدخول للمتابعة (unauthenticated).');
            } else if (code === 'not-found') {
              setErrorBanner('لم تعد غرفة المباراة موجودة (not-found).');
            } else if (code === 'permission-denied') {
              setErrorBanner(`رفض Firebase النقلة (${reasonWithDiag}). تم تحديث الرقعة.`);
            } else {
              setErrorBanner(`تعذر إرسال النقلة (${reasonWithDiag}). تم تحديث حالة الرقعة، حاول مجدداً.`);
            }

            void fetchLatestCloudMatchDoc(baseSnapshot.matchId).then((fresh) => {
              if (fresh) {
                setCloudMatch(fresh);
              }
            });
          });
        return;
      }

      if (activeMode === 'bot' && botMatch) {
        if (botMatch.status !== 'playing' || botMatch.turn !== botMatch.playerSide || botThinking) {
          return;
        }
        const chess = new Chess(botMatch.fen);
        let moved;
        try {
          moved = chess.move({ from, to, promotion: promotion || 'q' });
        } catch {
          return;
        }
        if (!moved) return;

        const nowMs = Date.now();
        const elapsed = Math.max(0, nowMs - botMatch.turnStartedAtMs);
        const tc = ONLINE_TIME_CONTROLS[botMatch.timeControlId];
        const nextWhiteMs =
          botMatch.playerSide === 'w'
            ? Math.max(0, botMatch.whiteTimeMs - elapsed) + tc.incrementMs
            : botMatch.whiteTimeMs;
        const nextBlackMs =
          botMatch.playerSide === 'b'
            ? Math.max(0, botMatch.blackTimeMs - elapsed) + tc.incrementMs
            : botMatch.blackTimeMs;
        const outcome = detectChessGameOver(chess);

        if (soundEnabled) {
          playMoveTapSound(Boolean(moved.captured));
        }

        setClockTick(nowMs);
        setBotMatch({
          ...botMatch,
          fen: chess.fen(),
          turn: chess.turn(),
          movesSan: [...botMatch.movesSan, moved.san],
          lastMoveFrom: moved.from,
          lastMoveTo: moved.to,
          whiteTimeMs: nextWhiteMs,
          blackTimeMs: nextBlackMs,
          turnStartedAtMs: nowMs,
          status: outcome ? 'finished' : 'playing',
          winner: outcome ? outcome.winner : '',
          endReason: outcome ? outcome.endReason : '',
        });
      }
    },
    [
      activeMode,
      cloudMatch,
      effectiveCloudMatch,
      myCloudSide,
      optimisticMatch,
      liveClocks.elapsedMs,
      soundEnabled,
      botMatch,
      botThinking,
    ]
  );

  // Clean exit + resignation logic
  const executeExitTo = useCallback(
    async (destination: LeaveDestination, resignActive: boolean) => {
      setLeaveBusy(true);
      try {
        if (activeMode === 'cloud' && cloudMatch) {
          const snapshot = cloudMatch;
          if (snapshot.status === 'waiting' && snapshot.createdByUid === currentUid) {
            await deleteWaitingCloudMatch(snapshot.matchId, snapshot.code).catch(() => undefined);
            await removeRealtimeRoomNode(snapshot.matchId).catch(() => undefined);
          } else if (
            resignActive &&
            snapshot.status === 'playing' &&
            (myCloudSide === 'w' || myCloudSide === 'b')
          ) {
            const resignRes = await resignCloudMatch(
              snapshot.matchId,
              myCloudSide,
              'resignation'
            ).catch(() => ({ ok: false as const, authoritativeMatch: undefined }));
            const finishedCopy: FirestoreMatchDoc | null =
              resignRes.authoritativeMatch ??
              (resignRes.ok
                ? {
                    ...snapshot,
                    status: 'finished',
                    winner: myCloudSide === 'w' ? 'b' : 'w',
                    endReason: 'resignation',
                  }
                : null);
            settledMatchIdsRef.current.add(snapshot.matchId);
            void (async () => {
              if (finishedCopy) {
                await commitCloudMatchRating(finishedCopy, currentUid).catch(() => undefined);
                await deleteFinishedCloudMatchWhenReady(finishedCopy, currentUid).catch(
                  () => undefined
                );
              }
              await removeRealtimeRoomNode(snapshot.matchId).catch(() => undefined);
            })();
          } else if (snapshot.status === 'finished') {
            await deleteFinishedCloudMatchWhenReady(snapshot, currentUid).catch(() => undefined);
            await removeRealtimeRoomNode(snapshot.matchId).catch(() => undefined);
          }

          if (disconnectBindingRef.current) {
            await disconnectBindingRef.current.detach(snapshot.status !== 'playing').catch(
              () => undefined
            );
            disconnectBindingRef.current = null;
          }
        }

        if (activeMode === 'bot') {
          botRequestSeqRef.current += 1;
          setBotThinking(false);
        }

        setCloudMatchId(null);
        setCloudMatch(null);
        setOptimisticMatch(null);
        setCloudRoomClosedOnServer(false);
        setBotMatch(null);
        setCloudChatMessages([]);
        setBotChatMessages([]);
        if (botChatTimeoutRef.current !== null) {
          window.clearTimeout(botChatTimeoutRef.current);
          botChatTimeoutRef.current = null;
        }
        setReviewPly(null);
        setSettingsOpen(false);
        setPendingLeave(null);
        setErrorBanner(null);

        if (destination.type === 'tab') {
          onLiveMatchLockChange?.(false);
          onConfirmLeaveToTab?.(destination.targetTab);
        }
      } finally {
        setLeaveBusy(false);
      }
    },
    [activeMode, cloudMatch, currentUid, myCloudSide, onLiveMatchLockChange, onConfirmLeaveToTab]
  );

  const handleRequestLeaveToLobby = useCallback(() => {
    setSettingsOpen(false);
    if (isActivePlayingMatch) {
      setPendingLeave({ type: 'lobby' });
      return;
    }
    void executeExitTo({ type: 'lobby' }, false);
  }, [isActivePlayingMatch, executeExitTo]);

  const handleOfferDraw = useCallback(async () => {
    setSettingsOpen(false);
    if (
      activeMode !== 'cloud' ||
      !cloudMatch ||
      cloudMatch.status !== 'playing' ||
      !myCloudSide
    ) {
      return;
    }
    if (cloudMatch.drawOfferBy === myCloudSide) {
      showToast('تم إرسال عرض التعادل بالفعل.');
      return;
    }
    try {
      const ok = await offerOrRespondCloudDraw(cloudMatch.matchId, { type: 'offer', side: myCloudSide });
      if (ok) {
        showToast('تم إرسال عرض التعادل إلى الخصم.');
      }
    } catch {
      setErrorBanner('تعذر إرسال عرض التعادل.');
    }
  }, [activeMode, cloudMatch, myCloudSide, showToast]);

  const handleRespondDraw = useCallback(
    async (accept: boolean) => {
      if (activeMode !== 'cloud' || !cloudMatch) return;
      try {
        await offerOrRespondCloudDraw(cloudMatch.matchId, { type: 'respond', accept });
      } catch {
        setErrorBanner('تعذر الرد على عرض التعادل.');
      }
    },
    [activeMode, cloudMatch]
  );

  const handleSendMatchChat = useCallback(
    async (text: string): Promise<boolean> => {
      const cleaned = text.replace(/[\r\n\t]/g, ' ').trim().slice(0, 180);
      if (!cleaned) return false;

      if (activeMode === 'cloud' && cloudMatchId) {
        try {
          const readyProfile = await ensureReadyProfile();
          await sendCloudMatchChat(cloudMatchId, readyProfile, cleaned);
          return true;
        } catch {
          showToast('تعذر إرسال الرسالة، حاول مجدداً.');
          return false;
        }
      }

      if (activeMode === 'bot' && botMatch) {
        const senderId = currentUid || 'local-player';
        const userMsg: OnlineRoomChatMessage = {
          id: `local-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
          playerId: senderId,
          name: profile?.name || getOrCreateGuestDisplayName(),
          country: profile?.country || 'INTL',
          text: cleaned,
          timestamp: Date.now(),
        };
        setBotChatMessages((prev) => [...prev.slice(-39), userMsg]);

        if (botChatTimeoutRef.current !== null) {
          window.clearTimeout(botChatTimeoutRef.current);
        }

        const replyText = (() => {
          if (cleaned.includes('⚔️') || cleaned.includes('كش')) {
            return '🛡️ دفاعي جاهز! لنرَ نقلتك القادمة ♔';
          }
          if (cleaned.includes('🏰') || cleaned.includes('تبييت')) {
            return '🏰 تحصين ممتاز للملك! المعركة بدأت تشتعل 🔥';
          }
          if (cleaned.includes('💥') || cleaned.includes('تضحية')) {
            return '😮 تضحية جريئة جداً! أحترم شجاعتك 🎯';
          }
          if (cleaned.includes('♘') || cleaned.includes('♞') || cleaned.includes('حصان')) {
            return '♘ الحصان دائماً مليء بالمفاجآت على الرقعة! ✨';
          }
          if (cleaned.includes('♕') || cleaned.includes('♛') || cleaned.includes('وزير')) {
            return '♕ الوزير يفرض هيبته! حذارِ من التكتيك ⚡';
          }
          if (cleaned.includes('👋') || cleaned.includes('بالتوفيق')) {
            return '🤝 بالتوفيق لك أيضاً! أتمنى لك مباراة رائعة 🏆';
          }
          if (cleaned.includes('🔄') || cleaned.includes('مجدداً')) {
            return '🔄 أنا جاهز دائماً لجولة جديدة! 💪';
          }
          return '👏 نقلة وروح رياضية رائعة! لنواصل التركيز 🧠';
        })();

        const targetBot = botMatch.bot;
        botChatTimeoutRef.current = window.setTimeout(() => {
          setBotChatMessages((prev) => [
            ...prev.slice(-39),
            {
              id: `bot-reply-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
              playerId: `bot:${targetBot.id}`,
              name: targetBot.name,
              country: 'INTL',
              text: replyText,
              timestamp: Date.now(),
            },
          ]);
        }, 620);

        return true;
      }

      return false;
    },
    [activeMode, cloudMatchId, botMatch, ensureReadyProfile, showToast, currentUid, profile]
  );

  // Derived display fields for the active match viewport
  const selectedTimeMeta =
    TIME_CONTROL_OPTIONS.find((o) => o.id === selectedTimeControl) ?? TIME_CONTROL_OPTIONS[4];
  const selfDisplayName =
    profile?.name || user?.displayName?.trim() || (user?.isAnonymous ? getOrCreateGuestDisplayName() : 'أنت');
  const selfDisplayElo = profile?.elo ?? 1200;

  const orientation: 'w' | 'b' =
    activeMode === 'cloud'
      ? myCloudSide === 'b'
        ? 'b'
        : 'w'
      : activeMode === 'bot'
      ? botMatch?.playerSide ?? 'w'
      : 'w';

  const activeBoardPosition = useMemo(() => {
    if (reviewPly !== null && timeline[reviewPly]) {
      return timeline[reviewPly];
    }
    if (activeMode === 'cloud' && effectiveCloudMatch) {
      return {
        fen: effectiveCloudMatch.fen,
        from: effectiveCloudMatch.lastMoveFrom,
        to: effectiveCloudMatch.lastMoveTo,
      };
    }
    if (activeMode === 'bot' && botMatch) {
      return {
        fen: botMatch.fen,
        from: botMatch.lastMoveFrom,
        to: botMatch.lastMoveTo,
      };
    }
    return { fen: INITIAL_FEN, from: '', to: '' };
  }, [reviewPly, timeline, activeMode, effectiveCloudMatch, botMatch]);

  const movePairs = useMemo(() => {
    const pairs: { moveNumber: number; white?: { san: string; ply: number }; black?: { san: string; ply: number } }[] = [];
    for (let i = 0; i < activeMovesSan.length; i += 2) {
      pairs.push({
        moveNumber: Math.floor(i / 2) + 1,
        white: { san: activeMovesSan[i], ply: i + 1 },
        black: activeMovesSan[i + 1] ? { san: activeMovesSan[i + 1], ply: i + 2 } : undefined,
      });
    }
    return pairs;
  }, [activeMovesSan]);

  // Waiting challenge share helpers
  const waitingShareCode = effectiveCloudMatch?.code ?? '';
  const waitingShareUrl = waitingShareCode ? buildChallengeShareUrl(waitingShareCode) : '';
  const waitingShareMessage = waitingShareCode
    ? `تحدَّني في مباراة شطرنج مباشرة (${getTimeControlLabel(
        effectiveCloudMatch?.timeControlId ?? selectedTimeControl
      )})! كود الغرفة: ${waitingShareCode} — انضم مباشرة من هنا: ${waitingShareUrl}`
    : '';
  const whatsappHref = waitingShareCode
    ? `https://wa.me/?text=${encodeURIComponent(waitingShareMessage)}`
    : '#';
  const telegramHref = waitingShareCode
    ? `https://t.me/share/url?url=${encodeURIComponent(waitingShareUrl)}&text=${encodeURIComponent(
        `تحدي شطرنج مباشر — كود الغرفة: ${waitingShareCode}`
      )}`
    : '#';

  // Connection indicator strictly reflecting real browser/Firestore/engine state
  const connectionState = useMemo(() => {
    if (activeMode === 'bot') {
      return {
        tone: 'ok' as const,
        label: botThinking ? 'يفكر...' : 'محرك محلي',
      };
    }
    if (!isBrowserOnline || !cloudReachable) {
      return { tone: 'offline' as const, label: 'غير متصل' };
    }
    if (!cloudStreamSynced || cloudFromCache) {
      return { tone: 'syncing' as const, label: 'مزامنة...' };
    }
    return { tone: 'ok' as const, label: 'متصل' };
  }, [activeMode, botThinking, isBrowserOnline, cloudReachable, cloudStreamSynced, cloudFromCache]);

  const renderPlayerStrip = (params: {
    name: string;
    elo: number;
    timeMs: number;
    isTurn: boolean;
    isBot?: boolean;
    platform?: 'web' | 'android' | null;
    isWaitingSlot?: boolean;
    turnLabel?: string;
  }) => {
    const isLowTime = params.isTurn && params.timeMs <= 20_000;
    const clockClass = isLowTime
      ? 'bg-[#b33430] text-white border border-[#e0524d] shadow-[0_0_14px_rgba(179,52,48,0.45)]'
      : params.isTurn
      ? 'bg-white text-[#262421] border border-white shadow-[0_2px_10px_rgba(255,255,255,0.2)]'
      : 'bg-[#1f1e1b] text-[#9b9894] border border-white/[0.08]';

    return (
      <div className="online-player-strip">
        <div className="flex items-center gap-2 sm:gap-2.5 min-w-0 flex-1">
          <div
            className={[
              'w-9 h-9 sm:w-10 sm:h-10 rounded-md flex items-center justify-center shrink-0 font-extrabold text-sm border',
              params.isBot
                ? 'bg-[#363431] text-[#81b64c] border-[#81b64c]/35'
                : params.isWaitingSlot
                ? 'bg-[#2e2c29] text-[#8e8b86] border-dashed border-white/20'
                : 'bg-[#3d3a36] text-white border-white/10',
            ].join(' ')}
          >
            {params.isBot ? (
              <Bot className="w-5 h-5" />
            ) : params.isWaitingSlot ? (
              <Loader2 className="w-4 h-4 animate-spin" />
            ) : (
              getInitialGlyph(params.name)
            )}
          </div>
          <div className="min-w-0">
            <div className="flex items-center gap-1.5 min-w-0">
              <span className="text-xs sm:text-[15px] font-bold text-white truncate">
                {params.name}
              </span>
              {!params.isWaitingSlot && (
                <span className="text-[11px] sm:text-xs font-semibold text-[#a8a5a0] tabular-nums shrink-0">
                  ({params.elo})
                </span>
              )}
            </div>
            {((params.platform && !params.isWaitingSlot) || params.turnLabel) && (
              <div className="flex items-center gap-2 text-[11px] text-[#8e8b86] mt-0.5 truncate">
                {params.platform && !params.isWaitingSlot && (
                  <span className="inline-flex items-center gap-1 shrink-0">
                    {params.platform === 'android' ? (
                      <Smartphone className="w-3 h-3 text-[#81b64c]" />
                    ) : (
                      <Globe className="w-3 h-3 text-[#9b9894]" />
                    )}
                    <span>{params.platform === 'android' ? 'أندرويد' : 'ويب'}</span>
                  </span>
                )}
                {params.turnLabel && (
                  <span className="font-bold text-[#81b64c] truncate">{params.turnLabel}</span>
                )}
              </div>
            )}
          </div>
        </div>

        <div
          dir="ltr"
          className={[
            'online-player-clock rounded-md font-mono font-extrabold leading-tight tracking-tight text-center tabular-nums transition-colors shrink-0',
            clockClass,
          ].join(' ')}
        >
          {formatChessClock(params.timeMs)}
        </div>
      </div>
    );
  };

  // Match participants mapped to top (opponent) and bottom (self)
  const matchPlayers = useMemo(() => {
    if (activeMode === 'cloud' && effectiveCloudMatch) {
      const whiteTurn = effectiveCloudMatch.status === 'playing' && effectiveCloudMatch.turn === 'w';
      const blackTurn = effectiveCloudMatch.status === 'playing' && effectiveCloudMatch.turn === 'b';
      const whiteSeat = {
        name: effectiveCloudMatch.whiteName || 'بانتظار خصم...',
        elo: effectiveCloudMatch.whiteElo || 1200,
        timeMs: liveClocks.whiteMs,
        isTurn: whiteTurn,
        platform: effectiveCloudMatch.whiteUid ? effectiveCloudMatch.whitePlatform : null,
        isWaitingSlot: !effectiveCloudMatch.whiteUid,
        turnLabel: whiteTurn ? (orientation === 'w' ? 'دورك الآن' : 'دور الخصم') : undefined,
      };
      const blackSeat = {
        name: effectiveCloudMatch.blackName || 'بانتظار خصم...',
        elo: effectiveCloudMatch.blackElo || 1200,
        timeMs: liveClocks.blackMs,
        isTurn: blackTurn,
        platform: effectiveCloudMatch.blackUid ? effectiveCloudMatch.blackPlatform : null,
        isWaitingSlot: !effectiveCloudMatch.blackUid,
        turnLabel: blackTurn ? (orientation === 'b' ? 'دورك الآن' : 'دور الخصم') : undefined,
      };
      return orientation === 'w'
        ? { top: blackSeat, bottom: whiteSeat }
        : { top: whiteSeat, bottom: blackSeat };
    }

    if (activeMode === 'bot' && botMatch) {
      const botTurn = botMatch.status === 'playing' && botMatch.turn !== botMatch.playerSide;
      const userTurn = botMatch.status === 'playing' && botMatch.turn === botMatch.playerSide;
      const botSeat = {
        name: botMatch.bot.name,
        elo: botMatch.bot.elo,
        timeMs: botMatch.playerSide === 'w' ? liveClocks.blackMs : liveClocks.whiteMs,
        isTurn: botTurn,
        isBot: true,
        platform: null as 'web' | 'android' | null,
        isWaitingSlot: false,
        turnLabel: botTurn ? 'يفكر...' : undefined,
      };
      const userSeat = {
        name: selfDisplayName,
        elo: selfDisplayElo,
        timeMs: botMatch.playerSide === 'w' ? liveClocks.whiteMs : liveClocks.blackMs,
        isTurn: userTurn,
        isBot: false,
        platform: null as 'web' | 'android' | null,
        isWaitingSlot: false,
        turnLabel: userTurn ? 'دورك الآن' : undefined,
      };
      return { top: botSeat, bottom: userSeat };
    }

    return null;
  }, [activeMode, effectiveCloudMatch, botMatch, liveClocks, orientation, selfDisplayName, selfDisplayElo]);

  // Result modal summary
  const finishedSummary = useMemo(() => {
    const status = activeMode === 'cloud' ? effectiveCloudMatch?.status : botMatch?.status;
    if (status !== 'finished') return null;

    const winner = activeMode === 'cloud' ? effectiveCloudMatch?.winner : botMatch?.winner;
    const endReason =
      activeMode === 'cloud' ? effectiveCloudMatch?.endReason ?? '' : botMatch?.endReason ?? '';
    const mySide = activeMode === 'cloud' ? myCloudSide : botMatch?.playerSide ?? null;

    let heading = 'انتهت المباراة';
    let accent = 'text-white';
    if (winner === 'draw') {
      heading = 'تعادل';
      accent = 'text-[#d8d5cf]';
    } else if (mySide && winner === mySide) {
      heading = 'فزت بالمباراة';
      accent = 'text-[#81b64c]';
    } else if (mySide && winner && winner !== mySide) {
      heading = 'انتهت بالخسارة';
      accent = 'text-[#e05b56]';
    } else if (winner === 'w') {
      heading = 'فوز الأبيض';
    } else if (winner === 'b') {
      heading = 'فوز الأسود';
    }

    return {
      heading,
      accent,
      reasonLabel: getEndReasonArabic(endReason),
      isCloud: activeMode === 'cloud',
    };
  }, [activeMode, effectiveCloudMatch, botMatch, myCloudSide]);

  const incomingDrawOffer =
    activeMode === 'cloud' &&
    effectiveCloudMatch?.status === 'playing' &&
    Boolean(effectiveCloudMatch.drawOfferBy) &&
    Boolean(myCloudSide) &&
    effectiveCloudMatch.drawOfferBy !== myCloudSide;

  const isWaitingForFriend =
    activeMode === 'cloud' && effectiveCloudMatch?.status === 'waiting';

  const zoomActionLabel =
    boardZoom === 'normal'
      ? 'تكبير الرقعة'
      : boardZoom === 'large'
      ? 'تصغير الرقعة'
      : 'الحجم القياسي';

  return (
    <section
      dir="rtl"
      className="w-full rounded-2xl bg-[#262421] text-[#e8e6e3] border border-white/[0.08] shadow-[0_20px_50px_rgba(0,0,0,0.45)] overflow-hidden"
    >
      {/* Inline feedback banners */}
      {(errorBanner || infoToast) && (
        <div className="px-4 pt-3 space-y-2">
          {errorBanner && (
            <div className="flex items-center justify-between gap-3 rounded-lg bg-[#4a2321] border border-[#b33430]/70 px-3.5 py-2.5 text-xs sm:text-sm font-semibold text-[#ffd8d6]">
              <span>{errorBanner}</span>
              <button
                type="button"
                onClick={() => setErrorBanner(null)}
                aria-label="إغلاق التنبيه"
                className="p-1 rounded hover:bg-white/10 shrink-0 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
          )}
          {infoToast && (
            <div className="rounded-lg bg-[#2e3a24] border border-[#81b64c]/60 px-3.5 py-2 text-xs sm:text-sm font-semibold text-[#dceec9] text-center">
              {infoToast}
            </div>
          )}
        </div>
      )}

      {activeMode === 'lobby' ? (
        /* ==================== NEW GAME START SCREEN ==================== */
        <div className="online-lobby-grid">
          {/* Chess.com right-side (in RTL left-side) board showcase on tablet & desktop */}
          <div className="online-lobby-showcase bg-[#262421]">
            <div className="w-full max-w-[520px]">
              {renderPlayerStrip({
                name: 'الخصم المباشر',
                elo: 1200,
                timeMs: ONLINE_TIME_CONTROLS[selectedTimeControl].initialMs,
                isTurn: false,
              })}
              <LiveChessBoard fen={INITIAL_FEN} orientation="w" interactive={false} />
              {renderPlayerStrip({
                name: selfDisplayName,
                elo: selfDisplayElo,
                timeMs: ONLINE_TIME_CONTROLS[selectedTimeControl].initialMs,
                isTurn: true,
              })}
            </div>
          </div>

          {/* Primary Chess.com dark control panel */}
          <div className="online-lobby-controls bg-[#21201d]">
            <div className="space-y-4">
              {/* Header */}
              <div className="flex items-center justify-between gap-3">
                <div className="flex items-center gap-2.5 min-w-0">
                  <button
                    type="button"
                    onClick={onBackToMain}
                    aria-label="الرجوع للرئيسية"
                    className="w-10 h-10 rounded-lg bg-[#363431] hover:bg-[#423f3b] text-[#d5d3ce] flex items-center justify-center transition-colors shrink-0 cursor-pointer"
                  >
                    <ArrowRight className="w-5 h-5" />
                  </button>
                  <div className="min-w-0">
                    <h2 className="text-xl font-extrabold text-white tracking-tight truncate">
                      العب مباشرة
                    </h2>
                    <p className="text-xs text-[#a3a09b] truncate">
                      {selfDisplayName} · <span className="tabular-nums">{selfDisplayElo}</span>
                    </p>
                  </div>
                </div>
                <div className="flex items-center gap-1.5 text-xs text-[#a3a09b] shrink-0 whitespace-nowrap">
                  {isBrowserOnline && cloudReachable ? (
                    <>
                      <span className="w-2 h-2 rounded-full bg-[#81b64c]" />
                      <span>متصل</span>
                    </>
                  ) : (
                    <>
                      <span className="w-2 h-2 rounded-full bg-[#d44a45]" />
                      <span>غير متصل</span>
                    </>
                  )}
                </div>
              </div>

              {/* Wide time-control dropdown with green clock icon */}
              <div ref={timeDropdownRef} className="relative">
                <button
                  type="button"
                  disabled={isSearching || actionBusy}
                  onClick={() => setTimeDropdownOpen((prev) => !prev)}
                  className="w-full h-14 px-4 rounded-xl bg-[#363431] hover:bg-[#403d39] disabled:opacity-60 border border-white/[0.08] flex items-center justify-between gap-3 transition-colors cursor-pointer"
                >
                  <span className="flex items-center gap-3 min-w-0">
                    <span className="w-8 h-8 rounded-lg bg-[#262421] flex items-center justify-center shrink-0">
                      {renderTimeIcon(selectedTimeMeta.icon, 'w-5 h-5 text-[#81b64c]')}
                    </span>
                    <span className="text-base font-extrabold text-white whitespace-nowrap">
                      {selectedTimeMeta.label}
                    </span>
                    <span className="text-xs font-semibold text-[#a8a5a0] whitespace-nowrap">
                      {selectedTimeMeta.groupLabel}
                    </span>
                  </span>
                  <ChevronDown
                    className={[
                      'w-5 h-5 text-[#c7c5c2] transition-transform duration-150 shrink-0',
                      timeDropdownOpen ? 'rotate-180' : '',
                    ].join(' ')}
                  />
                </button>

                {timeDropdownOpen && (
                  <div className="absolute inset-x-0 top-[calc(100%+8px)] z-30 rounded-xl bg-[#2a2825] border border-white/12 p-2 shadow-[0_18px_40px_rgba(0,0,0,0.55)] grid grid-cols-2 gap-1.5">
                    {TIME_CONTROL_OPTIONS.map((option) => {
                      const active = option.id === selectedTimeControl;
                      return (
                        <button
                          key={option.id}
                          type="button"
                          onClick={() => {
                            setSelectedTimeControl(option.id);
                            setTimeDropdownOpen(false);
                          }}
                          className={[
                            'h-12 px-3 rounded-lg flex items-center justify-between gap-2 text-sm font-bold transition-colors cursor-pointer',
                            active
                              ? 'bg-[#81b64c]/20 text-white border border-[#81b64c]'
                              : 'bg-[#363431] hover:bg-[#43403c] text-[#dedbd6] border border-transparent',
                          ].join(' ')}
                        >
                          <span className="flex items-center gap-2 whitespace-nowrap">
                            {renderTimeIcon(option.icon, 'w-4 h-4 text-[#81b64c] shrink-0')}
                            <span>{option.label}</span>
                          </span>
                          <span className="text-[11px] font-medium text-[#9f9c97] whitespace-nowrap">
                            {option.groupLabel}
                          </span>
                        </button>
                      );
                    })}
                  </div>
                )}
              </div>

              {/* Primary CTA: Start Game OR Live Matchmaking Search Box */}
              {!isSearching ? (
                <button
                  type="button"
                  disabled={actionBusy}
                  onClick={() => void handleStartMatchmaking()}
                  className="w-full h-14 rounded-xl bg-[#81b64c] hover:bg-[#93c55f] active:translate-y-[1px] disabled:opacity-60 text-white text-lg font-extrabold tracking-tight shadow-[0_4px_0_0_#45753c] transition-all flex items-center justify-center gap-2.5 cursor-pointer"
                >
                  {actionBusy ? (
                    <Loader2 className="w-5 h-5 animate-spin" />
                  ) : (
                    <Swords className="w-5 h-5" />
                  )}
                  <span>ابدأ اللعب</span>
                </button>
              ) : (
                <div className="rounded-xl bg-[#2a2825] border border-[#81b64c]/55 p-4 space-y-3">
                  <div className="flex items-center justify-between gap-3">
                    <div className="flex items-center gap-2.5 min-w-0">
                      <Loader2 className="w-5 h-5 text-[#81b64c] animate-spin shrink-0" />
                      <div className="min-w-0">
                        <p className="text-sm font-extrabold text-white truncate">
                          جاري البحث عن خصم ({selectedTimeMeta.label})
                        </p>
                        <p className="text-xs text-[#a8a5a0]">
                          الأندرويد والويب معاً
                        </p>
                      </div>
                    </div>
                    <span
                      dir="ltr"
                      className="font-mono text-base font-extrabold text-[#81b64c] tabular-nums shrink-0"
                    >
                      {formatSearchTimer(searchElapsedSec)}
                    </span>
                  </div>

                  {searchElapsedSec >= BOT_FALLBACK_SECONDS && (
                    <div className="rounded-lg bg-[#21201d] border border-white/10 p-3 space-y-2.5">
                      <p className="text-xs font-semibold text-[#d5d2cc]">
                        لم يُعثر على خصم بشري بعد. يمكنك بدء مباراة فورية ضد البوت بنفس التوقيت:
                      </p>
                      <button
                        type="button"
                        onClick={() => void handleStartBotGame('club', 'random')}
                        className="w-full h-11 rounded-lg bg-[#81b64c] hover:bg-[#93c55f] text-white text-sm font-extrabold shadow-[0_3px_0_0_#45753c] flex items-center justify-center gap-2 transition-colors cursor-pointer"
                      >
                        <Bot className="w-4 h-4" />
                        <span>العب الآن ضد البوت</span>
                      </button>
                    </div>
                  )}

                  <button
                    type="button"
                    onClick={() => void handleCancelMatchmaking()}
                    className="w-full h-10 rounded-lg bg-[#363431] hover:bg-[#44413d] text-xs sm:text-sm font-bold text-[#d5d2cc] transition-colors cursor-pointer"
                  >
                    إلغاء البحث
                  </button>
                </div>
              )}

              {/* Stacked wide secondary buttons */}
              <div className="space-y-2.5 pt-1">
                <button
                  type="button"
                  disabled={isSearching || actionBusy}
                  onClick={() => {
                    setTimeDropdownOpen(false);
                    setErrorBanner(null);
                    setActiveModal('friend');
                  }}
                  className="w-full h-14 px-4 rounded-xl bg-[#363431] hover:bg-[#423f3b] disabled:opacity-55 border border-white/[0.06] shadow-[0_3px_0_0_#1a1917] flex items-center justify-between gap-3 text-right transition-colors cursor-pointer"
                >
                  <span className="flex items-center gap-3 min-w-0">
                    <span className="w-9 h-9 rounded-lg bg-[#262421] flex items-center justify-center shrink-0">
                      <Users className="w-5 h-5 text-[#e6b450]" />
                    </span>
                    <span className="min-w-0">
                      <span className="block text-[15px] font-bold text-white leading-tight">
                        العب مع صديق
                      </span>
                      <span className="block text-xs text-[#a3a09b] mt-0.5 truncate">
                        رابط مباشر وكود من 6 أرقام عبر واتساب وتيليغرام
                      </span>
                    </span>
                  </span>
                  <ChevronLeft className="w-4 h-4 text-[#9e9b96] shrink-0" />
                </button>

                <button
                  type="button"
                  disabled={isSearching || actionBusy}
                  onClick={() => void handleOpenChallengesModal()}
                  className="w-full h-14 px-4 rounded-xl bg-[#363431] hover:bg-[#423f3b] disabled:opacity-55 border border-white/[0.06] shadow-[0_3px_0_0_#1a1917] flex items-center justify-between gap-3 text-right transition-colors cursor-pointer"
                >
                  <span className="flex items-center gap-3 min-w-0">
                    <span className="w-9 h-9 rounded-lg bg-[#262421] flex items-center justify-center shrink-0">
                      <Globe className="w-5 h-5 text-[#66b2ff]" />
                    </span>
                    <span className="min-w-0">
                      <span className="block text-[15px] font-bold text-white leading-tight">
                        التحديات المفتوحة
                      </span>
                      <span className="block text-xs text-[#a3a09b] mt-0.5 truncate">
                        انضم فوراً إلى المباريات المتاحة الآن
                      </span>
                    </span>
                  </span>
                  <ChevronLeft className="w-4 h-4 text-[#9e9b96] shrink-0" />
                </button>

                <button
                  type="button"
                  disabled={actionBusy}
                  onClick={() => {
                    setTimeDropdownOpen(false);
                    setErrorBanner(null);
                    setActiveModal('bots');
                  }}
                  className="w-full h-14 px-4 rounded-xl bg-[#363431] hover:bg-[#423f3b] disabled:opacity-55 border border-white/[0.06] shadow-[0_3px_0_0_#1a1917] flex items-center justify-between gap-3 text-right transition-colors cursor-pointer"
                >
                  <span className="flex items-center gap-3 min-w-0">
                    <span className="w-9 h-9 rounded-lg bg-[#262421] flex items-center justify-center shrink-0">
                      <Bot className="w-5 h-5 text-[#81b64c]" />
                    </span>
                    <span className="min-w-0">
                      <span className="block text-[15px] font-bold text-white leading-tight">
                        العب ضد البوت
                      </span>
                      <span className="block text-xs text-[#a3a09b] mt-0.5 truncate">
                        مباراة فورية ضد محرك Stockfish
                      </span>
                    </span>
                  </span>
                  <ChevronLeft className="w-4 h-4 text-[#9e9b96] shrink-0" />
                </button>
              </div>
            </div>

            {/* Subtle quick-join line on mobile & desktop */}
            <form
              onSubmit={(event) => {
                event.preventDefault();
                void handleJoinRoom(joinCodeInput);
              }}
              className="pt-3 border-t border-white/[0.07] flex items-center gap-2"
            >
              <input
                type="text"
                inputMode="numeric"
                value={joinCodeInput}
                onChange={(e) => setJoinCodeInput(e.target.value)}
                placeholder="لديك كود من 6 أرقام؟ أدخله هنا..."
                className="flex-1 min-w-0 h-11 rounded-lg bg-[#2b2926] border border-white/10 px-3 text-sm text-white placeholder:text-[#8c8984] focus:outline-none focus:border-[#81b64c]"
              />
              <button
                type="submit"
                disabled={actionBusy || !joinCodeInput.trim()}
                className="h-11 px-4 rounded-lg bg-[#363431] hover:bg-[#81b64c] disabled:opacity-45 text-sm font-bold text-white whitespace-nowrap transition-colors cursor-pointer shrink-0"
              >
                انضم
              </button>
            </form>
          </div>
        </div>
      ) : (
        /* ==================== LIVE MATCH SCREEN (CHESS.COM LAYOUT) ==================== */
        <div className="flex flex-col bg-[#262421]">
          {/* Top bar: Back/Resign, horizontal scrollable move strip, connection indicator, settings gear */}
          <div className="online-match-topbar bg-[#21201d] border-b border-white/[0.08]">
            <button
              type="button"
              onClick={handleRequestLeaveToLobby}
              aria-label={isActivePlayingMatch ? 'الاستسلام أو الرجوع' : 'الرجوع'}
              className="w-10 h-10 rounded-lg bg-[#363431] hover:bg-[#44413d] text-white flex items-center justify-center shrink-0 transition-colors cursor-pointer"
            >
              <ArrowRight className="w-5 h-5" />
            </button>

            {/* Horizontal scrollable SAN move strip */}
            <div className="flex-1 min-w-0 flex items-center gap-1 bg-[#1b1a17] rounded-lg px-2 h-9 border border-white/[0.06]">
              <div
                ref={moveStripRef}
                dir="ltr"
                className="flex-1 min-w-0 flex items-center gap-1 overflow-x-auto whitespace-nowrap [scrollbar-width:none] [&::-webkit-scrollbar]:hidden"
              >
                {movePairs.length === 0 ? (
                  <span className="text-xs text-[#83807b] px-1">
                    {isWaitingForFriend ? `كود الغرفة: ${waitingShareCode}` : 'بانتظار النقلة الأولى'}
                  </span>
                ) : (
                  movePairs.map((pair) => (
                    <div key={pair.moveNumber} className="inline-flex items-center gap-0.5 text-xs">
                      <span className="text-[#7d7a75] font-mono tabular-nums pl-1 pr-0.5">
                        {pair.moveNumber}.
                      </span>
                      {pair.white && (
                        <button
                          type="button"
                          onClick={() =>
                            setReviewPly(
                              pair.white!.ply === timeline.length - 1 ? null : pair.white!.ply
                            )
                          }
                          className={[
                            'px-1.5 py-0.5 rounded font-semibold transition-colors cursor-pointer',
                            (reviewPly ?? timeline.length - 1) === pair.white.ply
                              ? 'bg-[#81b64c] text-white'
                              : 'text-[#e2e0dc] hover:bg-white/10',
                          ].join(' ')}
                        >
                          {pair.white.san}
                        </button>
                      )}
                      {pair.black && (
                        <button
                          type="button"
                          onClick={() =>
                            setReviewPly(
                              pair.black!.ply === timeline.length - 1 ? null : pair.black!.ply
                            )
                          }
                          className={[
                            'px-1.5 py-0.5 rounded font-semibold transition-colors cursor-pointer',
                            (reviewPly ?? timeline.length - 1) === pair.black.ply
                              ? 'bg-[#81b64c] text-white'
                              : 'text-[#e2e0dc] hover:bg-white/10',
                          ].join(' ')}
                        >
                          {pair.black.san}
                        </button>
                      )}
                    </div>
                  ))
                )}
              </div>

              {reviewPly !== null && (
                <button
                  type="button"
                  onClick={() => setReviewPly(null)}
                  className="px-2 py-0.5 rounded bg-[#81b64c] text-[11px] font-bold text-white whitespace-nowrap shrink-0 cursor-pointer"
                >
                  مباشر
                </button>
              )}
            </div>

            {/* Real connection / engine indicator */}
            <div
              className="flex items-center gap-1.5 px-2 h-9 rounded-lg bg-[#1b1a17] border border-white/[0.06] text-[11px] font-bold shrink-0 whitespace-nowrap"
              title={connectionState.label}
            >
              {connectionState.tone === 'ok' ? (
                <Wifi className="w-3.5 h-3.5 text-[#81b64c]" />
              ) : connectionState.tone === 'syncing' ? (
                <Loader2 className="w-3.5 h-3.5 text-[#e6b450] animate-spin" />
              ) : (
                <WifiOff className="w-3.5 h-3.5 text-[#e05b56]" />
              )}
              <span className="hidden sm:inline text-[#cfcdc8]">{connectionState.label}</span>
            </div>

            {/* Settings gear menu */}
            <div ref={settingsMenuRef} className="relative shrink-0">
              <button
                type="button"
                onClick={() => setSettingsOpen((prev) => !prev)}
                aria-label="إعدادات المباراة"
                className="w-10 h-10 rounded-lg bg-[#363431] hover:bg-[#44413d] text-white flex items-center justify-center transition-colors cursor-pointer"
              >
                <Settings className="w-5 h-5" />
              </button>

              {settingsOpen && (
                <div className="absolute left-0 top-[calc(100%+8px)] z-40 w-52 rounded-xl bg-[#2a2825] border border-white/12 p-1.5 shadow-[0_18px_40px_rgba(0,0,0,0.6)] space-y-1">
                  <button
                    type="button"
                    onClick={toggleSound}
                    className="w-full h-10 px-3 rounded-lg hover:bg-[#3a3733] text-sm font-semibold text-white flex items-center justify-between cursor-pointer"
                  >
                    <span className="flex items-center gap-2.5">
                      {soundEnabled ? (
                        <Volume2 className="w-4 h-4 text-[#81b64c]" />
                      ) : (
                        <VolumeX className="w-4 h-4 text-[#9e9b96]" />
                      )}
                      <span>الصوت</span>
                    </span>
                    <span className="text-xs text-[#a8a5a0]">
                      {soundEnabled ? 'مفعّل' : 'صامت'}
                    </span>
                  </button>

                  <button
                    type="button"
                    onClick={() => {
                      cycleBoardZoom();
                      setSettingsOpen(false);
                    }}
                    className="w-full h-10 px-3 rounded-lg hover:bg-[#3a3733] text-sm font-semibold text-white flex items-center gap-2.5 cursor-pointer"
                  >
                    {boardZoom === 'large' ? (
                      <Minimize2 className="w-4 h-4 text-[#c7c5c2]" />
                    ) : (
                      <Maximize2 className="w-4 h-4 text-[#c7c5c2]" />
                    )}
                    <span>{zoomActionLabel}</span>
                  </button>

                  {activeMode === 'cloud' && effectiveCloudMatch?.status === 'playing' && myCloudSide && (
                    <button
                      type="button"
                      onClick={() => void handleOfferDraw()}
                      className="w-full h-10 px-3 rounded-lg hover:bg-[#3a3733] text-sm font-semibold text-white flex items-center gap-2.5 cursor-pointer"
                    >
                      <Handshake className="w-4 h-4 text-[#e6b450]" />
                      <span>عرض التعادل</span>
                    </button>
                  )}

                  {isActivePlayingMatch && (
                    <button
                      type="button"
                      onClick={() => {
                        setSettingsOpen(false);
                        setPendingLeave({ type: 'lobby' });
                      }}
                      className="w-full h-10 px-3 rounded-lg hover:bg-[#4a2321] text-sm font-bold text-[#ff8b86] flex items-center gap-2.5 cursor-pointer"
                    >
                      <Flag className="w-4 h-4" />
                      <span>الاستسلام</span>
                    </button>
                  )}
                </div>
              )}
            </div>
          </div>

          {/* Incoming draw offer prompt */}
          {incomingDrawOffer && (
            <div className="bg-[#2c2a26] border-b border-white/10 px-4 py-2.5 flex flex-wrap items-center justify-center gap-3">
              <span className="text-sm font-bold text-white flex items-center gap-2">
                <Handshake className="w-4 h-4 text-[#e6b450]" />
                عرض خصمك التعادل
              </span>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => void handleRespondDraw(true)}
                  className="h-9 px-4 rounded-lg bg-[#81b64c] hover:bg-[#93c55f] text-xs font-extrabold text-white cursor-pointer"
                >
                  قبول
                </button>
                <button
                  type="button"
                  onClick={() => void handleRespondDraw(false)}
                  className="h-9 px-4 rounded-lg bg-[#363431] hover:bg-[#474440] text-xs font-bold text-[#e2e0dc] cursor-pointer"
                >
                  رفض
                </button>
              </div>
            </div>
          )}

          {/* Responsive Live Match Grid: Centered board on phone/tablet + Side Move Panel on desktop */}
          <div className="online-match-stage">
          <div className="online-board-column">
            <div className={`w-full ${BOARD_ZOOM_WIDTH_CLASS[boardZoom]} transition-all duration-150`}>
              {/* Opponent bar above board */}
              {matchPlayers && renderPlayerStrip(matchPlayers.top)}

              {/* Center full-width chessboard with contextual overlays */}
              <div className="relative w-full">
                <LiveChessBoard
                  fen={activeBoardPosition.fen}
                  orientation={orientation}
                  playerColor={activeMode === 'cloud' ? myCloudSide : botMatch?.playerSide ?? null}
                  interactive={isActivePlayingMatch && reviewPly === null && !botThinking}
                  lastMoveFrom={activeBoardPosition.from}
                  lastMoveTo={activeBoardPosition.to}
                  onMove={handleBoardMove}
                />

                {/* Brief syncing veil while initial room document arrives */}
                {activeMode === 'cloud' && !effectiveCloudMatch && (
                  <div className="absolute inset-0 z-20 flex items-center justify-center bg-black/55 backdrop-blur-[2px] rounded-lg">
                    <div className="flex items-center gap-2.5 rounded-xl bg-[#262421] border border-white/12 px-4 py-3 text-sm font-bold text-white shadow-xl">
                      <Loader2 className="w-4 h-4 animate-spin text-[#81b64c]" />
                      <span>جاري تحميل المباراة...</span>
                    </div>
                  </div>
                )}

                {/* Waiting for friend invite overlay */}
                {isWaitingForFriend && (
                  <div className="absolute inset-0 z-20 flex items-center justify-center bg-black/68 backdrop-blur-[2px] p-4 rounded-lg">
                    <div className="w-full max-w-[350px] rounded-2xl bg-[#262421] border border-white/12 p-5 shadow-2xl space-y-4 text-center">
                      <div className="space-y-1">
                        <div className="inline-flex items-center justify-center w-11 h-11 rounded-xl bg-[#363431] text-[#81b64c] mb-1">
                          <Loader2 className="w-5 h-5 animate-spin" />
                        </div>
                        <h3 className="text-lg font-extrabold text-white">بانتظار دخول صديقك</h3>
                        <p className="text-xs text-[#a8a5a0]">
                          التوقيت: {getTimeControlLabel(effectiveCloudMatch?.timeControlId ?? selectedTimeControl)} · يدخل فوراً كضيف
                        </p>
                      </div>

                      <div className="rounded-xl bg-[#1d1c19] border border-white/10 p-3 flex items-center justify-between gap-2">
                        <span
                          dir="ltr"
                          className="font-mono text-2xl font-black tracking-[0.22em] text-white tabular-nums pl-1"
                        >
                          {waitingShareCode}
                        </span>
                        <button
                          type="button"
                          onClick={() => void handleCopyText(waitingShareCode, 'code')}
                          className="h-9 px-3 rounded-lg bg-[#363431] hover:bg-[#46433f] text-xs font-bold text-white flex items-center gap-1.5 cursor-pointer shrink-0"
                        >
                          {copiedTarget === 'code' ? (
                            <Check className="w-3.5 h-3.5 text-[#81b64c]" />
                          ) : (
                            <Copy className="w-3.5 h-3.5" />
                          )}
                          <span>نسخ</span>
                        </button>
                      </div>

                      <button
                        type="button"
                        onClick={() => void handleCopyText(waitingShareUrl, 'link')}
                        className="w-full h-11 px-3 rounded-xl bg-[#363431] hover:bg-[#44413d] text-xs sm:text-sm font-bold text-white flex items-center justify-center gap-2 cursor-pointer"
                      >
                        {copiedTarget === 'link' ? (
                          <Check className="w-4 h-4 text-[#81b64c]" />
                        ) : (
                          <Link2 className="w-4 h-4 text-[#81b64c]" />
                        )}
                        <span>نسخ رابط التحدي المباشر</span>
                      </button>

                      <div className="grid grid-cols-2 gap-2.5">
                        <a
                          href={whatsappHref}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="h-11 rounded-xl bg-[#25a244] hover:bg-[#2bb44e] text-white text-sm font-extrabold flex items-center justify-center gap-1.5 transition-colors"
                        >
                          <Send className="w-4 h-4" />
                          <span>واتساب</span>
                        </a>
                        <a
                          href={telegramHref}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="h-11 rounded-xl bg-[#229ed9] hover:bg-[#2aaee9] text-white text-sm font-extrabold flex items-center justify-center gap-1.5 transition-colors"
                        >
                          <Send className="w-4 h-4" />
                          <span>تيليغرام</span>
                        </a>
                      </div>

                      <button
                        type="button"
                        disabled={leaveBusy}
                        onClick={handleRequestLeaveToLobby}
                        className="w-full h-10 rounded-xl bg-[#363431] hover:bg-[#4a2321] text-xs sm:text-sm font-bold text-[#d8d5cf] hover:text-[#ffd8d6] transition-colors cursor-pointer"
                      >
                        إلغاء وحذف الغرفة
                      </button>
                    </div>
                  </div>
                )}

                {/* Game over overlay */}
                {finishedSummary && (
                  <div className="absolute inset-0 z-20 flex items-center justify-center bg-black/62 backdrop-blur-[2px] p-4 rounded-lg">
                    <div className="w-full max-w-[320px] rounded-2xl bg-[#262421] border border-white/14 p-6 shadow-2xl text-center space-y-4">
                      <div className="space-y-1">
                        <h3 className={`text-2xl font-black ${finishedSummary.accent}`}>
                          {finishedSummary.heading}
                        </h3>
                        <p className="text-sm font-semibold text-[#b8b5b0]">
                          {finishedSummary.reasonLabel}
                        </p>
                      </div>

                      <div className="space-y-2.5">
                        {finishedSummary.isCloud ? (
                          <button
                            type="button"
                            onClick={() => {
                              void executeExitTo({ type: 'lobby' }, false).then(() =>
                                handleStartMatchmaking()
                              );
                            }}
                            className="w-full h-12 rounded-xl bg-[#81b64c] hover:bg-[#93c55f] text-white text-base font-extrabold shadow-[0_4px_0_0_#45753c] transition-colors cursor-pointer"
                          >
                            مباراة جديدة
                          </button>
                        ) : (
                          <button
                            type="button"
                            onClick={() =>
                              void handleStartBotGame(botMatch?.bot.id, botSidePref)
                            }
                            className="w-full h-12 rounded-xl bg-[#81b64c] hover:bg-[#93c55f] text-white text-base font-extrabold shadow-[0_4px_0_0_#45753c] transition-colors cursor-pointer"
                          >
                            العب مجدداً
                          </button>
                        )}
                        <button
                          type="button"
                          onClick={handleRequestLeaveToLobby}
                          className="w-full h-11 rounded-xl bg-[#363431] hover:bg-[#44413d] text-sm font-bold text-[#e2e0dc] transition-colors cursor-pointer"
                        >
                          العودة للقائمة
                        </button>
                      </div>
                    </div>
                  </div>
                )}
              </div>

              {/* Player bar below board */}
              {matchPlayers && renderPlayerStrip(matchPlayers.bottom)}

              {/* Interactive Live Match Chat directly below the board */}
              <LiveMatchChatPanel
                matchKey={
                  activeMode === 'cloud'
                    ? cloudMatchId ?? 'cloud'
                    : botMatch
                    ? `bot:${botMatch.bot.id}:${botMatch.playerSide}:${botMatch.timeControlId}`
                    : 'lobby'
                }
                messages={activeMode === 'cloud' ? cloudChatMessages : botChatMessages}
                activePlayerId={currentUid || 'local-player'}
                playerSide={orientation}
                roomStatus={
                  activeMode === 'cloud'
                    ? effectiveCloudMatch?.status ?? 'waiting'
                    : botMatch?.status ?? 'playing'
                }
                canSend={
                  activeMode === 'bot' ||
                  Boolean(
                    cloudMatchId &&
                      !cloudRoomClosedOnServer &&
                      currentUid &&
                      effectiveCloudMatch &&
                      (effectiveCloudMatch.whiteUid === currentUid ||
                        effectiveCloudMatch.blackUid === currentUid)
                  )
                }
                isBotMatch={activeMode === 'bot'}
                opponentName={
                  activeMode === 'bot'
                    ? botMatch?.bot.name
                    : orientation === 'w'
                    ? effectiveCloudMatch?.blackName
                    : effectiveCloudMatch?.whiteName
                }
                onSendMessage={handleSendMatchChat}
              />
            </div>
          </div>

          {/* Desktop Match Move Sheet & Action Panel */}
          <aside className="online-match-sidepanel rounded-xl bg-[#21201d] border border-white/[0.08] p-4 shadow-xl">
            <div className="flex items-center justify-between gap-2 pb-3 border-b border-white/[0.08]">
              <div className="min-w-0">
                <h3 className="text-sm font-extrabold text-white truncate">
                  {activeMode === 'bot'
                    ? `ضد ${botMatch?.bot.name ?? 'Stockfish'}`
                    : 'سجل المباراة المباشرة'}
                </h3>
                <p className="text-xs text-[#a8a5a0] tabular-nums">
                  {getTimeControlLabel(
                    activeMode === 'cloud'
                      ? effectiveCloudMatch?.timeControlId ?? selectedTimeControl
                      : selectedTimeControl
                  )}{' '}
                  · {activeMovesSan.length} نقلة
                </p>
              </div>
              {reviewPly !== null && (
                <button
                  type="button"
                  onClick={() => setReviewPly(null)}
                  className="px-2.5 py-1 rounded-md bg-[#81b64c] hover:bg-[#93c55f] text-xs font-bold text-white whitespace-nowrap shrink-0 cursor-pointer"
                >
                  مباشر
                </button>
              )}
            </div>

            <div className="rounded-lg bg-[#191815] border border-white/[0.06] max-h-[340px] min-h-[180px] overflow-y-auto p-2">
              {movePairs.length === 0 ? (
                <div className="h-36 flex items-center justify-center text-xs text-[#8e8b86] text-center px-3">
                  {isWaitingForFriend
                    ? `شارك كود الغرفة (${waitingShareCode}) لبدء اللعب`
                    : 'بانتظار النقلة الأولى على الرقعة'}
                </div>
              ) : (
                <div dir="ltr" className="space-y-1">
                  {movePairs.map((pair) => (
                    <div
                      key={`desk-${pair.moveNumber}`}
                      className="grid grid-cols-[36px_1fr_1fr] items-center gap-1 text-xs font-mono"
                    >
                      <span className="text-[#7d7a75] tabular-nums px-1">{pair.moveNumber}.</span>
                      {pair.white ? (
                        <button
                          type="button"
                          onClick={() =>
                            setReviewPly(
                              pair.white!.ply === timeline.length - 1 ? null : pair.white!.ply
                            )
                          }
                          className={[
                            'px-2 py-1.5 rounded text-left font-semibold transition-colors cursor-pointer',
                            (reviewPly ?? timeline.length - 1) === pair.white.ply
                              ? 'bg-[#81b64c] text-white'
                              : 'text-[#e8e6e3] hover:bg-white/10',
                          ].join(' ')}
                        >
                          {pair.white.san}
                        </button>
                      ) : (
                        <span />
                      )}
                      {pair.black ? (
                        <button
                          type="button"
                          onClick={() =>
                            setReviewPly(
                              pair.black!.ply === timeline.length - 1 ? null : pair.black!.ply
                            )
                          }
                          className={[
                            'px-2 py-1.5 rounded text-left font-semibold transition-colors cursor-pointer',
                            (reviewPly ?? timeline.length - 1) === pair.black.ply
                              ? 'bg-[#81b64c] text-white'
                              : 'text-[#e8e6e3] hover:bg-white/10',
                          ].join(' ')}
                        >
                          {pair.black.san}
                        </button>
                      ) : (
                        <span />
                      )}
                    </div>
                  ))}
                </div>
              )}
            </div>

            <div className="grid grid-cols-2 gap-2 pt-1">
              <button
                type="button"
                onClick={toggleSound}
                className="h-10 px-3 rounded-lg bg-[#363431] hover:bg-[#43403c] text-xs font-bold text-white flex items-center justify-center gap-1.5 cursor-pointer"
              >
                {soundEnabled ? (
                  <Volume2 className="w-4 h-4 text-[#81b64c] shrink-0" />
                ) : (
                  <VolumeX className="w-4 h-4 text-[#9e9b96] shrink-0" />
                )}
                <span>{soundEnabled ? 'الصوت مفعّل' : 'الصوت صامت'}</span>
              </button>
              <button
                type="button"
                onClick={cycleBoardZoom}
                className="h-10 px-3 rounded-lg bg-[#363431] hover:bg-[#43403c] text-xs font-bold text-white flex items-center justify-center gap-1.5 cursor-pointer"
              >
                {boardZoom === 'large' ? (
                  <Minimize2 className="w-4 h-4 text-[#c7c5c2] shrink-0" />
                ) : (
                  <Maximize2 className="w-4 h-4 text-[#c7c5c2] shrink-0" />
                )}
                <span className="truncate">{zoomActionLabel}</span>
              </button>
              {activeMode === 'cloud' && effectiveCloudMatch?.status === 'playing' && myCloudSide && (
                <button
                  type="button"
                  onClick={() => void handleOfferDraw()}
                  className="h-10 px-3 rounded-lg bg-[#363431] hover:bg-[#43403c] text-xs font-bold text-white flex items-center justify-center gap-1.5 cursor-pointer"
                >
                  <Handshake className="w-4 h-4 text-[#e6b450] shrink-0" />
                  <span>عرض التعادل</span>
                </button>
              )}
              <button
                type="button"
                onClick={() => {
                  if (isActivePlayingMatch) {
                    setPendingLeave({ type: 'lobby' });
                  } else {
                    handleRequestLeaveToLobby();
                  }
                }}
                className={[
                  'h-10 px-3 rounded-lg text-xs font-bold flex items-center justify-center gap-1.5 cursor-pointer',
                  isActivePlayingMatch
                    ? 'bg-[#4a2321] hover:bg-[#5c2c29] text-[#ffd8d6]'
                    : 'bg-[#363431] hover:bg-[#43403c] text-white',
                  !(activeMode === 'cloud' && effectiveCloudMatch?.status === 'playing' && myCloudSide)
                    ? 'col-span-2'
                    : '',
                ].join(' ')}
              >
                {isActivePlayingMatch ? (
                  <>
                    <Flag className="w-4 h-4 shrink-0" />
                    <span>الاستسلام</span>
                  </>
                ) : (
                  <>
                    <ArrowRight className="w-4 h-4 shrink-0" />
                    <span>العودة للقائمة</span>
                  </>
                )}
              </button>
            </div>
          </aside>
          </div>
        </div>
      )}

      {/* ==================== MODAL: PLAY A FRIEND ==================== */}
      {activeModal === 'friend' && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 backdrop-blur-[2px] p-3 sm:p-4">
          <div className="online-modal-panel max-w-[420px] rounded-2xl bg-[#262421] border border-white/12 p-4 sm:p-5 shadow-2xl space-y-4 sm:space-y-5">
            <div className="flex items-center justify-between gap-3">
              <h3 className="text-lg font-extrabold text-white flex items-center gap-2">
                <Users className="w-5 h-5 text-[#e6b450]" />
                <span>العب مع صديق</span>
              </h3>
              <button
                type="button"
                onClick={() => setActiveModal('none')}
                aria-label="إغلاق"
                className="w-9 h-9 rounded-lg bg-[#363431] hover:bg-[#45423e] text-[#d5d2cc] flex items-center justify-center cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="space-y-3">
              <p className="text-xs font-bold text-[#b8b5b0]">
                إنشاء رابط تحدٍ مباشر وكود من 6 أرقام ({selectedTimeMeta.label})
              </p>
              <div className="grid grid-cols-3 gap-2">
                {(
                  [
                    { id: 'random', label: 'عشوائي' },
                    { id: 'w', label: 'أبيض' },
                    { id: 'b', label: 'أسود' },
                  ] as const
                ).map((side) => (
                  <button
                    key={side.id}
                    type="button"
                    onClick={() => setFriendSidePref(side.id)}
                    className={[
                      'h-10 rounded-lg text-sm font-bold transition-colors cursor-pointer border',
                      friendSidePref === side.id
                        ? 'bg-[#81b64c]/20 border-[#81b64c] text-white'
                        : 'bg-[#363431] border-transparent text-[#cfcdc8] hover:bg-[#43403c]',
                    ].join(' ')}
                  >
                    {side.label}
                  </button>
                ))}
              </div>
              <button
                type="button"
                disabled={actionBusy}
                onClick={() => void handleCreateChallengeRoom(true, friendSidePref)}
                className="w-full h-12 rounded-xl bg-[#81b64c] hover:bg-[#93c55f] disabled:opacity-60 text-white text-base font-extrabold shadow-[0_4px_0_0_#45753c] flex items-center justify-center gap-2 cursor-pointer"
              >
                {actionBusy ? <Loader2 className="w-4 h-4 animate-spin" /> : <Link2 className="w-4 h-4" />}
                <span>إنشاء رابط وكود التحدي</span>
              </button>
              <p className="text-[11px] text-[#9b9894] text-center">
                يدخل صديقك من رابط الويب أو تطبيق الأندرويد مباشرة كضيف دون تسجيل دخول.
              </p>
            </div>

            <div className="border-t border-white/10 pt-4 space-y-2.5">
              <label className="block text-xs font-bold text-[#b8b5b0]">
                أو انضم بكود صديقك
              </label>
              <form
                onSubmit={(event) => {
                  event.preventDefault();
                  void handleJoinRoom(joinCodeInput);
                }}
                className="flex items-center gap-2"
              >
                <input
                  type="text"
                  inputMode="numeric"
                  value={joinCodeInput}
                  onChange={(e) => setJoinCodeInput(e.target.value)}
                  placeholder="مثال: 482915"
                  dir="ltr"
                  className="flex-1 min-w-0 h-11 rounded-lg bg-[#1d1c19] border border-white/12 px-3 text-center font-mono text-base font-bold tracking-[0.18em] text-white placeholder:tracking-normal placeholder:font-sans placeholder:text-sm placeholder:text-[#7f7c77] focus:outline-none focus:border-[#81b64c]"
                />
                <button
                  type="submit"
                  disabled={actionBusy || !joinCodeInput.trim()}
                  className="h-11 px-5 rounded-lg bg-[#363431] hover:bg-[#81b64c] disabled:opacity-45 text-sm font-extrabold text-white whitespace-nowrap transition-colors cursor-pointer shrink-0"
                >
                  انضم
                </button>
              </form>
            </div>
          </div>
        </div>
      )}

      {/* ==================== MODAL: OPEN CHALLENGES ==================== */}
      {activeModal === 'challenges' && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 backdrop-blur-[2px] p-3 sm:p-4">
          <div className="online-modal-panel max-w-[460px] max-h-[85dvh] rounded-2xl bg-[#262421] border border-white/12 p-4 sm:p-5 shadow-2xl flex flex-col gap-4">
            <div className="flex items-center justify-between gap-3">
              <h3 className="text-lg font-extrabold text-white flex items-center gap-2">
                <Globe className="w-5 h-5 text-[#66b2ff]" />
                <span>التحديات المفتوحة</span>
              </h3>
              <button
                type="button"
                onClick={() => setActiveModal('none')}
                aria-label="إغلاق"
                className="w-9 h-9 rounded-lg bg-[#363431] hover:bg-[#45423e] text-[#d5d2cc] flex items-center justify-center cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="flex-1 overflow-y-auto space-y-2 min-h-[180px] pr-0.5">
              {challengesLoading ? (
                <div className="h-44 flex items-center justify-center text-[#a8a5a0] gap-2 text-sm">
                  <Loader2 className="w-5 h-5 animate-spin text-[#81b64c]" />
                  <span>جاري تحميل التحديات الحية...</span>
                </div>
              ) : openChallenges.length === 0 ? (
                <div className="h-44 flex flex-col items-center justify-center text-center gap-2 px-4">
                  <p className="text-sm font-bold text-[#d8d5cf]">لا توجد تحديات مفتوحة حالياً</p>
                  <p className="text-xs text-[#9b9894]">
                    أنشئ تحدياً مفتوحاً الآن ليظهر فوراً لكل اللاعبين على الويب والأندرويد.
                  </p>
                </div>
              ) : (
                openChallenges.map((room) => {
                  const host = room.white ?? room.black;
                  const isOwn = Boolean(currentUid && host?.playerId === currentUid);
                  return (
                    <div
                      key={room.roomId}
                      className="rounded-xl bg-[#363431] border border-white/[0.06] px-3.5 py-3 flex items-center justify-between gap-3"
                    >
                      <div className="min-w-0">
                        <div className="flex items-center gap-2 min-w-0">
                          <span className="text-sm font-bold text-white truncate">
                            {host?.name || room.title || 'لاعب'}
                          </span>
                          <span className="text-xs text-[#b0ada8] tabular-nums shrink-0">
                            ({host?.elo ?? 1200})
                          </span>
                        </div>
                        <div className="flex items-center gap-2.5 text-xs text-[#a3a09b] mt-1">
                          <span className="inline-flex items-center gap-1 text-[#81b64c] font-bold">
                            <Clock className="w-3.5 h-3.5" />
                            {getTimeControlLabel(room.timeControlId)}
                          </span>
                          <span className="inline-flex items-center gap-1">
                            {host?.platform === 'android' ? (
                              <Smartphone className="w-3 h-3" />
                            ) : (
                              <Globe className="w-3 h-3" />
                            )}
                            {host?.platform === 'android' ? 'أندرويد' : 'ويب'}
                          </span>
                        </div>
                      </div>

                      <button
                        type="button"
                        disabled={actionBusy}
                        onClick={() => void handleJoinRoom(room.roomId)}
                        className="h-10 px-4 rounded-lg bg-[#81b64c] hover:bg-[#93c55f] disabled:opacity-55 text-xs sm:text-sm font-extrabold text-white whitespace-nowrap shrink-0 cursor-pointer"
                      >
                        {isOwn ? 'فتح' : 'انضم'}
                      </button>
                    </div>
                  );
                })
              )}
            </div>

            <button
              type="button"
              disabled={actionBusy}
              onClick={() => void handleCreateChallengeRoom(false, 'random')}
              className="w-full h-12 rounded-xl bg-[#81b64c] hover:bg-[#93c55f] disabled:opacity-60 text-white text-sm sm:text-base font-extrabold shadow-[0_4px_0_0_#45753c] flex items-center justify-center gap-2 cursor-pointer"
            >
              <Plus className="w-4 h-4" />
              <span>أنشئ تحدياً مفتوحاً ({selectedTimeMeta.label})</span>
            </button>
          </div>
        </div>
      )}

      {/* ==================== MODAL: PLAY BOTS (STOCKFISH) ==================== */}
      {activeModal === 'bots' && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 backdrop-blur-[2px] p-3 sm:p-4">
          <div className="online-modal-panel max-w-[430px] rounded-2xl bg-[#262421] border border-white/12 p-4 sm:p-5 shadow-2xl space-y-4">
            <div className="flex items-center justify-between gap-3">
              <h3 className="text-lg font-extrabold text-white flex items-center gap-2">
                <Bot className="w-5 h-5 text-[#81b64c]" />
                <span>العب ضد Stockfish</span>
              </h3>
              <button
                type="button"
                onClick={() => setActiveModal('none')}
                aria-label="إغلاق"
                className="w-9 h-9 rounded-lg bg-[#363431] hover:bg-[#45423e] text-[#d5d2cc] flex items-center justify-center cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="space-y-2">
              {BOT_PRESETS.map((preset) => {
                const selected = preset.id === selectedBotId;
                return (
                  <button
                    key={preset.id}
                    type="button"
                    onClick={() => setSelectedBotId(preset.id)}
                    className={[
                      'w-full px-3.5 py-2.5 rounded-xl flex items-center justify-between gap-3 text-right transition-colors border cursor-pointer',
                      selected
                        ? 'bg-[#81b64c]/18 border-[#81b64c] text-white'
                        : 'bg-[#363431] border-transparent hover:bg-[#423f3b] text-[#e2e0dc]',
                    ].join(' ')}
                  >
                    <div className="min-w-0">
                      <p className="text-sm font-bold text-white leading-tight">{preset.name}</p>
                      <p className="text-xs text-[#a3a09b] mt-0.5 truncate">{preset.subtitle}</p>
                    </div>
                    <span className="font-mono text-sm font-extrabold text-[#81b64c] tabular-nums shrink-0">
                      {preset.elo}
                    </span>
                  </button>
                );
              })}
            </div>

            <div className="grid grid-cols-3 gap-2">
              {(
                [
                  { id: 'random', label: 'عشوائي' },
                  { id: 'w', label: 'أبيض' },
                  { id: 'b', label: 'أسود' },
                ] as const
              ).map((side) => (
                <button
                  key={side.id}
                  type="button"
                  onClick={() => setBotSidePref(side.id)}
                  className={[
                    'h-10 rounded-lg text-sm font-bold transition-colors cursor-pointer border',
                    botSidePref === side.id
                      ? 'bg-[#81b64c]/20 border-[#81b64c] text-white'
                      : 'bg-[#363431] border-transparent text-[#cfcdc8] hover:bg-[#43403c]',
                  ].join(' ')}
                >
                  {side.label}
                </button>
              ))}
            </div>

            <button
              type="button"
              onClick={() => void handleStartBotGame(selectedBotId, botSidePref)}
              className="w-full h-12 rounded-xl bg-[#81b64c] hover:bg-[#93c55f] text-white text-base font-extrabold shadow-[0_4px_0_0_#45753c] transition-colors cursor-pointer"
            >
              ابدأ المباراة ({selectedTimeMeta.label})
            </button>
          </div>
        </div>
      )}

      {/* ==================== MODAL: CONFIRM RESIGN / LEAVE ==================== */}
      {pendingLeave && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 backdrop-blur-[2px] p-3 sm:p-4">
          <div className="online-modal-panel max-w-[360px] rounded-2xl bg-[#262421] border border-white/14 p-4 sm:p-5 shadow-2xl space-y-4 text-center">
            <div className="inline-flex items-center justify-center w-12 h-12 rounded-xl bg-[#4a2321] text-[#ff8b86]">
              <Flag className="w-6 h-6" />
            </div>
            <div className="space-y-1.5">
              <h3 className="text-lg font-extrabold text-white">تأكيد الاستسلام والخروج</h3>
              <p className="text-xs sm:text-sm text-[#b5b2ad] leading-relaxed">
                لا يمكنك مغادرة مباراة نشطة إلا بعد الاستسلام. سيتم إنهاء المباراة فوراً وحذف الغرفة تلقائياً.
              </p>
            </div>
            <div className="grid grid-cols-2 gap-2.5">
              <button
                type="button"
                disabled={leaveBusy}
                onClick={() => setPendingLeave(null)}
                className="h-11 rounded-xl bg-[#363431] hover:bg-[#46433f] text-sm font-bold text-white transition-colors cursor-pointer"
              >
                متابعة اللعب
              </button>
              <button
                type="button"
                disabled={leaveBusy}
                onClick={() => void executeExitTo(pendingLeave, true)}
                className="h-11 rounded-xl bg-[#b33430] hover:bg-[#c93e3a] disabled:opacity-60 text-sm font-extrabold text-white flex items-center justify-center gap-1.5 transition-colors cursor-pointer"
              >
                {leaveBusy && <Loader2 className="w-4 h-4 animate-spin" />}
                <span>استسلام وخروج</span>
              </button>
            </div>
          </div>
        </div>
      )}
    </section>
  );
};
