/**
 * @author Hemza Harigui
 * @fingerprint HH-CVSU-2026
 */
import { useCallback, useEffect, useRef, useState } from 'react';
import type React from 'react';
import { Chess } from 'chess.js';
import {
  Trash2,
  Loader2,
  WifiOff,
  LayoutGrid,
  GraduationCap,
  Puzzle,
  Target,
  Navigation,
  ShieldCheck,
  Lock,
  Unlock,
  Swords,
  LogOut,
  LogIn,
  ShieldAlert,
  X,
} from 'lucide-react';
import { DigitalBoard } from './components/DigitalBoard.tsx';
import { AnalysisAndVoicePanel } from './components/AnalysisAndVoicePanel.tsx';
import { ResourceTradeoffConsole } from './components/ResourceTradeoffConsole.tsx';
import { InteractiveCoachTab } from './components/InteractiveCoachTab.tsx';
import { PuzzlesTab } from './components/PuzzlesTab.tsx';
import { ChessTrapsTab } from './components/ChessTrapsTab.tsx';
import { BestMoveTrainerTab } from './components/BestMoveTrainerTab.tsx';
import { TacticsTab } from './components/TacticsTab.tsx';
import { SecurityKeyVaultTab } from './components/SecurityKeyVaultTab.tsx';
import { OnlinePlayPage, type OnlineWorkspaceTabTarget } from './components/OnlinePlayPage.tsx';
import { DeveloperPortalModal } from './components/DeveloperPortalModal.tsx';
import { AuthModal } from './components/AuthModal.tsx';
import { TwoFactorModal } from './components/TwoFactorModal.tsx';
import { LanguageSwitcher } from './components/LanguageSwitcher.tsx';
import { SmartTopRefreshBar } from './components/SmartTopRefreshBar.tsx';
import { getExclusiveLiveRoomId } from './firebase/firebaseApp.ts';
import { WavingAlgeriaFlagBackdrop } from './components/WavingAlgeriaFlagBackdrop.tsx';
import { useFirebase } from './firebase/FirebaseContext.tsx';
import { useLanguage } from './i18n/LanguageContext.tsx';
import type { TranslationDictionary } from './i18n/translations.ts';
import { playMoveTapSound, unlockAudioContext } from './utils/soundEffects.ts';
import {
  localStockfishEngine,
  type LocalEngineVerificationResult,
} from './engine/localStockfishEngine.ts';
import {
  API_ROUTES,
  buildApiUrl,
  checkRemoteServerHealth,
  ensureClientFirstRunDefaults,
  getAuthorizedClientHeaders,
  getStoredExternalServerId,
  getStoredExternalServerUrl,
  isCapacitorNativeRuntime,
  saveExternalServerId,
  saveExternalServerUrl,
  useOnlineStatus,
  type ActiveEngineSource,
  type RemoteServerStatus,
} from './utils/networkAndServer.ts';
import type {
  BoardOrientation,
  MoveRecord,
  StockfishAnalysisResult,
} from './types/chess.ts';

async function parseJsonResponse<T>(
  res: Response,
  fallbackError: string,
  t: TranslationDictionary
): Promise<T> {
  const rawText = await res.text();
  if (!rawText.trim()) {
    throw new Error(t.emptyServerResponse(fallbackError, res.status));
  }
  let parsed: unknown;
  try {
    parsed = JSON.parse(rawText);
  } catch {
    if (isCapacitorNativeRuntime() || rawText.trimStart().startsWith('<')) {
      throw new Error(t.cloudFeatureRequiresServer);
    }
    throw new Error(t.invalidServerJson(res.status));
  }
  if (!res.ok) {
    const errMsg =
      parsed && typeof parsed === 'object' && 'error' in parsed && typeof (parsed as { error?: unknown }).error === 'string'
        ? (parsed as { error: string }).error
        : fallbackError;
    throw new Error(errMsg);
  }
  return parsed as T;
}

export default function App() {
  const { language, meta, t } = useLanguage();
  const {
    user: firebaseUser,
    authReady,
    authBusy,
    authError,
    authErrorInfo,
    enrolledMfaFactors,
    signOut: signOutUser,
    clearAuthError,
  } = useFirebase();

  const initialRoomParam =
    (typeof window !== 'undefined'
      ? (
          new URLSearchParams(window.location.search).get('challenge') ??
          new URLSearchParams(window.location.search).get('room')
        )
          ?.trim()
          .toUpperCase()
      : '') ?? '';
  const [activeWorkspaceTab, setActiveWorkspaceTab] = useState<
    'analyzer' | 'coach' | 'puzzles' | 'traps' | 'tactics' | 'bestMove' | 'keyVault' | 'online'
  >(/^[A-Z0-9]{4,8}$/.test(initialRoomParam) ? 'online' : 'analyzer');
  const [isLiveMatchLocked, setIsLiveMatchLocked] = useState<boolean>(false);
  const [blockedOnlineNavRequest, setBlockedOnlineNavRequest] = useState<{
    nonce: number;
    targetTab: OnlineWorkspaceTabTarget;
  } | null>(null);

  const requestWorkspaceTab = useCallback(
    (targetTab: 'analyzer' | 'coach' | 'puzzles' | 'traps' | 'tactics' | 'bestMove' | 'keyVault' | 'online') => {
      if (activeWorkspaceTab === 'online' && isLiveMatchLocked && targetTab !== 'online') {
        setBlockedOnlineNavRequest({
          nonce: Date.now(),
          targetTab,
        });
        return;
      }
      setActiveWorkspaceTab(targetTab);
    },
    [activeWorkspaceTab, isLiveMatchLocked]
  );

  // Digital Chessboard State
  const chessRef = useRef<Chess>(new Chess());
  const [fen, setFen] = useState<string>(chessRef.current.fen());
  const [orientation, setOrientation] = useState<BoardOrientation>('white');
  const [lastMove, setLastMove] = useState<{
    from: string;
    to: string;
    san: string;
    uci: string;
    source: 'manual' | 'engine';
    detectedAt: number;
  } | null>(null);
  const [moveHistory, setMoveHistory] = useState<MoveRecord[]>([]);
  const [isClearingCache, setIsClearingCache] = useState<boolean>(false);
  const [cacheNotice, setCacheNotice] = useState<string | null>(null);

  // Stockfish UCI State (Elo-driven automatic Search Depth — Always Runs Locally)
  const [playerElo, setPlayerElo] = useState<number>(1600);
  const [autoDepthByElo, setAutoDepthByElo] = useState<boolean>(true);
  const [manualSearchDepth, setManualSearchDepth] = useState<number>(13);
  const searchDepth = autoDepthByElo
    ? Math.max(
        5,
        Math.min(18, Math.round(5 + ((Math.max(800, Math.min(2800, playerElo)) - 800) / 2000) * 13))
      )
    : manualSearchDepth;
  const [analysis, setAnalysis] = useState<StockfishAnalysisResult | null>(null);
  const [isAnalyzing, setIsAnalyzing] = useState<boolean>(false);
  const [analysisError, setAnalysisError] = useState<string | null>(null);
  const analyzeSeqRef = useRef<number>(0);

  const isOnline = useOnlineStatus();
  const [externalServerUrl, setExternalServerUrl] = useState<string>(() =>
    getStoredExternalServerUrl()
  );
  const [externalServerId, setExternalServerId] = useState<string>(() =>
    getStoredExternalServerId()
  );
  const [remoteServerStatus, setRemoteServerStatus] = useState<RemoteServerStatus>(() => {
    if (typeof navigator !== 'undefined' && navigator.onLine === false) return 'offline';
    return buildApiUrl(API_ROUTES.engineHealth) ? 'checking' : 'serverless';
  });
  const [activeEngineSource, setActiveEngineSource] = useState<ActiveEngineSource>('local-wasm');
  const [localEngineVerify, setLocalEngineVerify] =
    useState<LocalEngineVerificationResult | null>(null);
  const [isVerifyingEngine, setIsVerifyingEngine] = useState<boolean>(false);

  // Gemini Explanation & Browser Speech Synthesis State (on-demand toggle)
  const [voiceCoachEnabled, setVoiceCoachEnabled] = useState<boolean>(false);
  const [explanationText, setExplanationText] = useState<string | null>(null);
  const [isGeneratingExplanation, setIsGeneratingExplanation] = useState<boolean>(false);
  const [isPlayingAudio, setIsPlayingAudio] = useState<boolean>(false);
  const [voiceError, setVoiceError] = useState<string | null>(null);
  const [autoSpeak, setAutoSpeak] = useState<boolean>(false);
  const autoSpeakPendingRef = useRef<boolean>(false);

  // Hidden AI_CHESS portal & shared in-memory Key Vault admin session
  const [showDeveloperPortal, setShowDeveloperPortal] = useState<boolean>(false);
  const [showHeaderAuthModal, setShowHeaderAuthModal] = useState<boolean>(false);
  const [showTwoFactorModal, setShowTwoFactorModal] = useState<boolean>(false);
  const [vaultAdminToken, setVaultAdminToken] = useState<string>('');
  const isVaultAdminUnlocked = Boolean(vaultAdminToken);
  const brandTapTimesRef = useRef<number[]>([]);

  const handleLockAndHideVault = useCallback(() => {
    setVaultAdminToken('');
    setShowDeveloperPortal(false);
    setActiveWorkspaceTab((prev) => (prev === 'keyVault' ? 'analyzer' : prev));
  }, []);

  useEffect(() => {
    ensureClientFirstRunDefaults();
  }, []);

  useEffect(() => {
    if (!vaultAdminToken && activeWorkspaceTab === 'keyVault') {
      setActiveWorkspaceTab('analyzer');
    }
  }, [vaultAdminToken, activeWorkspaceTab]);

  const handleBrandSecretTap = useCallback(
    (e: React.MouseEvent<HTMLAnchorElement>) => {
      const now = Date.now();
      const recent = brandTapTimesRef.current.filter((ts) => now - ts <= 1500);
      recent.push(now);
      brandTapTimesRef.current = recent;
      if (recent.length >= 5) {
        e.preventDefault();
        brandTapTimesRef.current = [];
        setShowDeveloperPortal(true);
        return;
      }
      if (activeWorkspaceTab === 'online' && isLiveMatchLocked) {
        e.preventDefault();
        requestWorkspaceTab('analyzer');
      }
    },
    [activeWorkspaceTab, isLiveMatchLocked, requestWorkspaceTab]
  );

  const speechSupported =
    typeof window !== 'undefined' &&
    'speechSynthesis' in window &&
    typeof window.SpeechSynthesisUtterance === 'function';

  const stopAudioPlayback = useCallback(() => {
    if (typeof window !== 'undefined' && 'speechSynthesis' in window) {
      try {
        window.speechSynthesis.cancel();
      } catch {
        // ignore speech synthesis cancellation errors
      }
    }
    setIsPlayingAudio(false);
  }, []);

  const speakExplanationText = useCallback(
    (text: string) => {
      stopAudioPlayback();
      if (!speechSupported || !text.trim()) {
        return;
      }
      try {
        const utterance = new window.SpeechSynthesisUtterance(text);
        utterance.lang = meta.locale;
        utterance.onend = () => setIsPlayingAudio(false);
        utterance.onerror = () => {
          setIsPlayingAudio(false);
        };
        setIsPlayingAudio(true);
        window.speechSynthesis.speak(utterance);
      } catch {
        setIsPlayingAudio(false);
      }
    },
    [meta.locale, speechSupported, stopAudioPlayback]
  );

  // Run Gemini Text Explanation + Browser Speech Playback
  const triggerExplainAndSpeak = useCallback(
    async (
      targetAnalysis: StockfishAnalysisResult,
      moveCtx: { san: string; uci: string } | null
    ) => {
      setVoiceError(null);
      const explainUrl = buildApiUrl(API_ROUTES.explain, externalServerUrl);
      if (!isOnline || !explainUrl) {
        setVoiceError(t.voiceCloudRequired);
        return;
      }

      setIsGeneratingExplanation(true);
      try {
        const authHeaders = await getAuthorizedClientHeaders(externalServerUrl, externalServerId);
        const expRes = await fetch(explainUrl, {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            ...authHeaders,
          },
          body: JSON.stringify({
            fen: targetAnalysis.fen,
            lastMoveSan: moveCtx?.san,
            lastMoveUci: moveCtx?.uci,
            bestMoveSan: targetAnalysis.bestMoveSan,
            bestMoveUci: targetAnalysis.bestMove,
            evaluationLabel: targetAnalysis.evaluationLabel,
            turn: targetAnalysis.turn,
            topLineSan: targetAnalysis.lines[0]?.pvSan ?? [],
            playerElo,
            language,
          }),
        });
        const expData = await parseJsonResponse<{ explanation: string }>(
          expRes,
          t.voiceExplainFailed,
          t
        );

        const text = expData.explanation;
        setExplanationText(text);
        speakExplanationText(text);
      } catch (err) {
        const msg = err instanceof Error ? err.message : t.voiceGenericError;
        setVoiceError(msg);
      } finally {
        setIsGeneratingExplanation(false);
      }
    },
    [externalServerId, externalServerUrl, isOnline, language, playerElo, speakExplanationText, t]
  );

  // Run Stockfish 19 UCI analysis strictly locally via WebAssembly (or JS fallback)
  const runStockfishAnalysis = useCallback(
    async (
      targetFen: string,
      depth: number,
      moveCtxForSpeech: { san: string; uci: string } | null
    ): Promise<StockfishAnalysisResult | null> => {
      const seqId = ++analyzeSeqRef.current;

      setIsAnalyzing(true);
      setAnalysisError(null);

      try {
        const typed = await localStockfishEngine.analyze(
          targetFen,
          depth,
          3,
          playerElo,
          autoDepthByElo
        );
        const backend: ActiveEngineSource =
          localStockfishEngine.getActiveBackend() === 'asm' ? 'local-asm' : 'local-wasm';
        setActiveEngineSource(backend);

        if (analyzeSeqRef.current !== seqId) return null;
        setAnalysis(typed);

        setMoveHistory((prev) => {
          if (prev.length === 0) return prev;
          const updated = [...prev];
          if (updated[0].fen === targetFen) {
            updated[0] = { ...updated[0], evaluationLabel: typed.evaluationLabel };
          }
          return updated;
        });

        if (autoSpeakPendingRef.current) {
          autoSpeakPendingRef.current = false;
          void triggerExplainAndSpeak(typed, moveCtxForSpeech);
        }
        return typed;
      } catch (err) {
        if (analyzeSeqRef.current !== seqId) {
          return null;
        }
        setAnalysisError(err instanceof Error ? err.message : t.stockfishStartFailed);
        autoSpeakPendingRef.current = false;
        return null;
      } finally {
        if (analyzeSeqRef.current === seqId) {
          setIsAnalyzing(false);
        }
      }
    },
    [autoDepthByElo, playerElo, t.stockfishStartFailed, triggerExplainAndSpeak]
  );

  const handleVerifyLocalEngine = useCallback(async () => {
    setIsVerifyingEngine(true);
    try {
      const result = await localStockfishEngine.verifyLocalEngine(meta.locale);
      setLocalEngineVerify(result);
      if (result.backend) {
        setActiveEngineSource(result.backend === 'asm' ? 'local-asm' : 'local-wasm');
      }
      return result;
    } catch {
      return null;
    } finally {
      setIsVerifyingEngine(false);
    }
  }, [meta.locale]);

  // Preload & verify local WebAssembly Stockfish on mount so offline/local UCI works instantaneously
  useEffect(() => {
    void handleVerifyLocalEngine();
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

  // Probe external server for AI Voice Coach & Online Multiplayer availability (Stockfish stays local)
  const probeAndAutoConnectServer = useCallback(
    async (urlOverride?: string, serverIdOverride?: string) => {
      if (!urlOverride && !serverIdOverride && getExclusiveLiveRoomId()) {
        return;
      }
      const targetUrl = urlOverride ?? externalServerUrl;
      const targetServerId = serverIdOverride ?? externalServerId;
      if (!isOnline) {
        setRemoteServerStatus('offline');
        return;
      }

      if (!buildApiUrl(API_ROUTES.engineHealth, targetUrl)) {
        setRemoteServerStatus('serverless');
        return;
      }

      setRemoteServerStatus('checking');
      const health = await checkRemoteServerHealth(targetUrl, 3500, targetServerId);
      setRemoteServerStatus(health.status);
    },
    [externalServerId, externalServerUrl, isOnline]
  );

  useEffect(() => {
    void probeAndAutoConnectServer();
  }, [isOnline, externalServerUrl, externalServerId]); // eslint-disable-line react-hooks/exhaustive-deps

  // Periodic background check for external API server when online
  useEffect(() => {
    if (!isOnline || remoteServerStatus !== 'unreachable') return;
    const intervalId = globalThis.setInterval(() => {
      if (getExclusiveLiveRoomId()) return;
      void probeAndAutoConnectServer();
    }, 25000);
    return () => globalThis.clearInterval(intervalId);
  }, [isOnline, remoteServerStatus, probeAndAutoConnectServer]);

  const handleSaveExternalServerUrl = useCallback(
    (nextRawUrl: string) => {
      const saved = saveExternalServerUrl(nextRawUrl);
      setExternalServerUrl(saved);
      void probeAndAutoConnectServer(saved, externalServerId);
    },
    [externalServerId, probeAndAutoConnectServer]
  );

  const handleSaveExternalServerId = useCallback(
    (nextRawId: string) => {
      const saved = saveExternalServerId(nextRawId);
      setExternalServerId(saved);
      void probeAndAutoConnectServer(externalServerUrl, saved);
    },
    [externalServerUrl, probeAndAutoConnectServer]
  );

  // Initial Stockfish analysis & re-run on depth / Elo change
  useEffect(() => {
    const timer = globalThis.setTimeout(() => {
      void runStockfishAnalysis(fen, searchDepth, null);
    }, 150);
    return () => globalThis.clearTimeout(timer);
  }, [searchDepth, playerElo, autoDepthByElo]); // eslint-disable-line react-hooks/exhaustive-deps

  // Cleanup audio playback on unmount
  useEffect(() => {
    return () => {
      stopAudioPlayback();
    };
  }, [stopAudioPlayback]);

  // Commit a move onto the digital board
  const commitSynchronizedMove = useCallback(
    (uci: string, moveSource: 'manual' | 'engine') => {
      const from = uci.slice(0, 2);
      const to = uci.slice(2, 4);
      const promotion = uci.length > 4 ? uci[4] : undefined;

      try {
        unlockAudioContext();
        const move = chessRef.current.move({ from, to, promotion });
        if (!move) return false;

        const nextFen = chessRef.current.fen();
        setFen(nextFen);
        setLastMove({
          from: move.from,
          to: move.to,
          san: move.san,
          uci,
          source: moveSource,
          detectedAt: Date.now(),
        });

        playMoveTapSound(Boolean(move.captured));

        const ply = chessRef.current.history().length;
        setMoveHistory((prev) => [
          {
            ply,
            san: move.san,
            uci,
            fen: nextFen,
            source: moveSource,
            timestamp: new Date().toLocaleTimeString(meta.locale, {
              hour12: false,
              hour: '2-digit',
              minute: '2-digit',
              second: '2-digit',
            }),
          },
          ...prev,
        ]);

        if (voiceCoachEnabled && autoSpeak) {
          autoSpeakPendingRef.current = true;
        }
        void runStockfishAnalysis(nextFen, searchDepth, { san: move.san, uci });
        return true;
      } catch {
        return false;
      }
    },
    [autoSpeak, meta.locale, runStockfishAnalysis, searchDepth, voiceCoachEnabled]
  );

  const handleResetAll = () => {
    const fresh = new Chess();
    chessRef.current = fresh;
    setFen(fresh.fen());
    setLastMove(null);
    setMoveHistory([]);
    setExplanationText(null);
    stopAudioPlayback();
    void runStockfishAnalysis(fresh.fen(), searchDepth, null);
  };

  const handleUndoMove = () => {
    const undone = chessRef.current.undo();
    if (!undone) return;
    const nextFen = chessRef.current.fen();
    setFen(nextFen);
    setLastMove(null);
    setMoveHistory((prev) => prev.slice(1));
    void runStockfishAnalysis(nextFen, searchDepth, null);
  };

  const applyCustomFen = useCallback(
    (rawFen: string, skipAnalysis = false): boolean => {
      try {
        const nextChess = new Chess(rawFen);
        const canonical = nextChess.fen();
        chessRef.current = nextChess;
        setFen(canonical);
        setLastMove(null);
        setMoveHistory([]);
        if (!skipAnalysis) {
          void runStockfishAnalysis(canonical, searchDepth, null);
        }
        return true;
      } catch {
        return false;
      }
    },
    [runStockfishAnalysis, searchDepth]
  );

  const handleToggleTurn = useCallback(() => {
    const parts = chessRef.current.fen().split(' ');
    if (parts.length < 4) return;
    parts[1] = parts[1] === 'w' ? 'b' : 'w';
    parts[3] = '-';
    applyCustomFen(parts.join(' '));
  }, [applyCustomFen]);

  const handleClearAppCache = useCallback(async () => {
    setIsClearingCache(true);
    setCacheNotice(null);
    let clearedCount = 0;

    try {
      // 1. Clean only non-core temporary CacheStorage entries.
      // Strictly preserve Stockfish caches, Workbox core precaches, and all system/WASM files.
      if ('caches' in globalThis && typeof globalThis.caches?.keys === 'function') {
        const keys = await globalThis.caches.keys();
        for (const key of keys) {
          const lowerKey = key.toLowerCase();
          if (
            lowerKey.includes('stockfish') ||
            lowerKey.includes('workbox') ||
            lowerKey.includes('precache') ||
            lowerKey.includes('system') ||
            lowerKey.includes('core')
          ) {
            continue;
          }

          try {
            const cache = await globalThis.caches.open(key);
            const requests = await cache.keys();
            for (const reqItem of requests) {
              const lowerUrl = reqItem.url.toLowerCase();
              const isProtectedSystemUrl =
                lowerUrl.includes('/stockfish/') ||
                lowerUrl.includes('/assets/') ||
                lowerUrl.endsWith('.wasm') ||
                lowerUrl.endsWith('/index.html') ||
                lowerUrl.includes('manifest.webmanifest') ||
                lowerUrl.includes('/pwa-') ||
                lowerUrl.includes('apple-touch-icon') ||
                lowerUrl.includes('favicon');
              if (isProtectedSystemUrl) continue;

              const deleted = await cache.delete(reqItem);
              if (deleted) clearedCount++;
            }
          } catch {
            // ignore isolated cache inspection errors
          }
        }
      }

      // 2. Clean purely ephemeral sessionStorage & temporary-prefixed localStorage entries only.
      // Never clear core preferences, auth tokens, player profile, puzzle progress, or IndexedDB.
      try {
        if (globalThis.sessionStorage && globalThis.sessionStorage.length > 0) {
          clearedCount += globalThis.sessionStorage.length;
          globalThis.sessionStorage.clear();
        }
        if (globalThis.localStorage) {
          const tempKeys: string[] = [];
          for (let i = 0; i < globalThis.localStorage.length; i++) {
            const k = globalThis.localStorage.key(i);
            if (!k) continue;
            const isTempKey =
              k.startsWith('tmp_') ||
              k.startsWith('temp_') ||
              k.startsWith('cache_') ||
              k.startsWith('chess_temp_');
            if (isTempKey) {
              tempKeys.push(k);
            }
          }
          for (const k of tempKeys) {
            globalThis.localStorage.removeItem(k);
            clearedCount++;
          }
        }
      } catch {
        // ignore restricted storage contexts
      }

      // 3. Flush only Stockfish's transient in-RAM hash table (worker & engine files stay intact)
      // and reset transient UI audio/text buffers.
      localStockfishEngine.clearCache();
      setVoiceError(null);
      setAnalysisError(null);
      setExplanationText(null);
      stopAudioPlayback();

      setCacheNotice(
        clearedCount > 0 ? t.cacheClearedCount(clearedCount) : t.cacheClearedSuccess
      );
    } catch {
      setCacheNotice(t.cacheClearedSuccess);
    } finally {
      setIsClearingCache(false);
      globalThis.setTimeout(() => {
        setCacheNotice(null);
      }, 4000);
    }
  }, [stopAudioPlayback, t]);

  return (
    <div className="relative min-h-screen bg-[#0B0E14] text-slate-100 flex flex-col">
      {/* Full-Height Vertical Background Artwork */}
      <div className="fixed inset-0 z-0 pointer-events-none overflow-hidden" aria-hidden="true">
        <img
          src="/assets/aistudio/FB_IMG_1795486450572_eb120a57.jpg"
          alt=""
          className="w-full h-full object-cover object-center opacity-95"
        />
        <div className="absolute inset-0 bg-gradient-to-b from-[#0B0E14]/38 via-[#0B0E14]/22 to-[#0B0E14]/45" />
      </div>

      {/* Empty Fixed Black Top Bar */}
      <header
        aria-hidden="true"
        className="fixed top-0 inset-x-0 z-40 h-12 sm:h-14 bg-black border-b border-neutral-800 shadow-[0_8px_24px_-8px_rgba(0,0,0,0.85)]"
      />

      {/* Main Workspace Container */}
      <main
        className={`relative z-10 flex-1 w-full mx-auto px-2 sm:px-6 pt-16 sm:pt-18 pb-4 sm:pb-6 space-y-4 sm:space-y-6 ${
          activeWorkspaceTab === 'online' ||
          activeWorkspaceTab === 'analyzer' ||
          activeWorkspaceTab === 'coach'
            ? 'max-w-[1720px]'
            : 'max-w-[1440px]'
        }`}
      >
        {/* Unified Brand, Control & Protection Bar */}
        <section
          aria-label={t.tabAnalyzer}
          className="relative z-20 rounded-2xl border border-slate-400/35 bg-[#0D1119]/35 backdrop-blur-md shadow-xl p-3 sm:p-4 space-y-3"
        >
          {/* Row 1: Logo & App Name + Engine Depth/Elo Summary */}
          <div className="flex flex-wrap items-center justify-between gap-3 sm:gap-6">
            <a
              href="#board-stage"
              onClick={handleBrandSecretTap}
              className="flex items-center gap-2 sm:gap-2.5 text-sm sm:text-lg font-bold tracking-tight text-white whitespace-nowrap shrink-0 select-none"
            >
              <img
                src="/assets/aistudio/apple-touch-icon_f4ce301f.png"
                alt={t.brandLogoAlt}
                className="w-8 h-8 sm:w-9 sm:h-9 rounded-lg object-cover ring-1 ring-amber-400/45 shrink-0"
              />
              <span>{t.brandName}</span>
            </a>

            <div className="shrink-0 flex flex-wrap items-center gap-2 text-xs sm:text-sm font-mono font-semibold text-slate-200" dir="ltr">
              <span className="px-2.5 py-1 rounded-lg bg-slate-900/80 border border-slate-700/80 text-cyan-200">
                Stockfish UCI · {t.depthShort} {searchDepth} · Elo {playerElo}
              </span>
            </div>
          </div>

          {/* Row 2: Protection, Language, Cache Controls + Quick Navigation */}
          <div className="pt-2.5 border-t border-slate-800/80 flex flex-wrap items-center justify-between gap-2.5 sm:gap-4">
            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={() => setShowDeveloperPortal(true)}
                aria-label="AI_CHESS"
                className={`inline-flex items-center gap-1.5 px-2.5 py-1.5 sm:px-3 sm:py-2 text-[11px] sm:text-xs font-mono font-bold rounded-lg border transition-all duration-150 whitespace-nowrap shrink-0 cursor-pointer ${
                  isVaultAdminUnlocked
                    ? 'bg-emerald-500/20 hover:bg-emerald-500/30 text-emerald-200 border-emerald-400/60'
                    : 'bg-slate-900/90 hover:bg-slate-800 text-slate-200 border-slate-700/80'
                }`}
              >
                {isVaultAdminUnlocked ? (
                  <Unlock className="w-3.5 h-3.5 text-emerald-300 shrink-0" />
                ) : (
                  <Lock className="w-3.5 h-3.5 text-amber-300 shrink-0" />
                )}
                <span>AI_CHESS</span>
              </button>

              <LanguageSwitcher />

              <button
                type="button"
                onClick={() => void handleClearAppCache()}
                disabled={isClearingCache || (activeWorkspaceTab === 'online' && isLiveMatchLocked)}
                title={t.clearCacheTooltip}
                className="inline-flex items-center gap-1.5 px-2.5 py-1.5 sm:px-3.5 sm:py-2 text-[11px] sm:text-sm font-bold text-amber-200 bg-amber-500/15 hover:bg-amber-500/25 border border-amber-400/50 disabled:opacity-50 disabled:pointer-events-none rounded-lg transition-all duration-150 whitespace-nowrap shrink-0 cursor-pointer"
              >
                {isClearingCache ? (
                  <Loader2 className="w-3.5 h-3.5 sm:w-4 sm:h-4 animate-spin" />
                ) : (
                  <Trash2 className="w-3.5 h-3.5 sm:w-4 sm:h-4" />
                )}
                <span>{isClearingCache ? t.clearingCache : t.clearCache}</span>
              </button>

              {cacheNotice && (
                <span className="text-[11px] sm:text-sm font-semibold text-emerald-300">
                  {cacheNotice}
                </span>
              )}

              {firebaseUser && !firebaseUser.isAnonymous ? (
                <>
                  <button
                    type="button"
                    disabled={authBusy}
                    onClick={() => setShowTwoFactorModal(true)}
                    title={
                      ({
                        ar: 'إعدادات المصادقة الثنائية (2FA)',
                        en: 'Two-Factor Authentication (2FA)',
                        fr: 'Authentification à deux facteurs (2FA)',
                        ru: 'Двухфакторная аутентификация (2FA)',
                        zh: '双因素身份验证 (2FA)',
                        pt: 'Autenticação de Dois Fatores (2FA)',
                        hi: 'दो-चरणीय प्रमाणीकरण (2FA)',
                        id: 'Autentikasi Dua Faktor (2FA)',
                        es: 'Autenticación en Dos Pasos (2FA)',
                        tr: 'İki Faktörlü Doğrulama (2FA)',
                        de: 'Zwei-Faktor-Authentifizierung (2FA)',
                        it: 'Autenticazione a Due Fattori (2FA)',
                        fa: 'احراز هویت دو مرحله‌ای (2FA)',
                      }[language] ?? 'Two-Factor Authentication (2FA)')
                    }
                    className={`inline-flex items-center gap-1.5 px-2.5 py-1.5 sm:px-3 sm:py-2 text-[11px] sm:text-xs font-bold rounded-lg border transition-all duration-150 whitespace-nowrap shrink-0 cursor-pointer ${
                      enrolledMfaFactors.length > 0
                        ? 'text-emerald-200 bg-emerald-500/15 hover:bg-emerald-500/25 border-emerald-400/50'
                        : 'text-amber-200 bg-amber-500/15 hover:bg-amber-500/25 border-amber-400/50'
                    }`}
                  >
                    <ShieldCheck className="w-3.5 h-3.5 shrink-0" />
                    <span>{enrolledMfaFactors.length > 0 ? '2FA ✓' : '2FA'}</span>
                  </button>
                  <button
                    type="button"
                    disabled={authBusy || (activeWorkspaceTab === 'online' && isLiveMatchLocked)}
                    onClick={() => void signOutUser()}
                    title={firebaseUser.email || firebaseUser.displayName || 'Firebase Auth'}
                    className="inline-flex items-center gap-1.5 px-2.5 py-1.5 sm:px-3 sm:py-2 text-[11px] sm:text-xs font-semibold text-slate-200 bg-slate-900/90 hover:bg-slate-800 border border-slate-700/80 disabled:opacity-50 disabled:pointer-events-none rounded-lg transition-all duration-150 whitespace-nowrap shrink-0 cursor-pointer"
                  >
                    <LogOut className="w-3.5 h-3.5 text-rose-300 shrink-0" />
                    <span className="max-w-[120px] truncate">
                      {firebaseUser.displayName || firebaseUser.email || 'Account'}
                    </span>
                  </button>
                </>
              ) : (
                <button
                  type="button"
                  disabled={!authReady || authBusy}
                  onClick={() => setShowHeaderAuthModal(true)}
                  className="inline-flex items-center gap-1.5 px-2.5 py-1.5 sm:px-3 sm:py-2 text-[11px] sm:text-xs font-semibold text-slate-200 bg-slate-900/90 hover:bg-slate-800 border border-slate-700/80 disabled:opacity-50 disabled:pointer-events-none rounded-lg transition-all duration-150 whitespace-nowrap shrink-0 cursor-pointer"
                >
                  <LogIn className="w-3.5 h-3.5 text-cyan-300 shrink-0" />
                  <span>
                    {({
                      ar: 'تسجيل الدخول',
                      en: 'Sign In',
                      fr: 'Connexion',
                      ru: 'Войти',
                      zh: '登录',
                      pt: 'Entrar',
                      hi: 'साइन इन',
                      id: 'Masuk',
                      es: 'Iniciar sesión',
                      tr: 'Giriş Yap',
                      de: 'Anmelden',
                      it: 'Accedi',
                      fa: 'ورود',
                    }[language] ?? 'Sign In')}
                  </span>
                </button>
              )}
            </div>

            {/* Quick Section Links */}
            <div className="flex flex-wrap items-center gap-3 sm:gap-5 text-xs sm:text-sm text-slate-300">
              <nav className="hidden md:flex items-center gap-5 font-medium">
                <a
                  href="#board-stage"
                  onClick={(e) => {
                    if (activeWorkspaceTab === 'online' && isLiveMatchLocked) {
                      e.preventDefault();
                    }
                    requestWorkspaceTab('analyzer');
                  }}
                  className="hover:text-white hover:underline underline-offset-4 transition-colors duration-150 whitespace-nowrap shrink-0 inline-flex items-center gap-1"
                >
                  {activeWorkspaceTab === 'online' && isLiveMatchLocked && (
                    <Lock className="w-3 h-3 text-amber-300 shrink-0" />
                  )}
                  <span>{t.navBoard}</span>
                </a>
                <a
                  href="#profiler-stage"
                  onClick={(e) => {
                    if (activeWorkspaceTab === 'online' && isLiveMatchLocked) {
                      e.preventDefault();
                    }
                    requestWorkspaceTab('analyzer');
                  }}
                  className="hover:text-white hover:underline underline-offset-4 transition-colors duration-150 whitespace-nowrap shrink-0 inline-flex items-center gap-1"
                >
                  {activeWorkspaceTab === 'online' && isLiveMatchLocked && (
                    <Lock className="w-3 h-3 text-amber-300 shrink-0" />
                  )}
                  <span>{t.navProfiler}</span>
                </a>
              </nav>
            </div>
          </div>

          {/* Row 3: Workspace Mode Tabs */}
          <nav
            aria-label={t.tabAnalyzer}
            className="pt-2.5 border-t border-slate-800/80 flex flex-wrap items-center gap-1.5 sm:gap-2"
          >
            <button
              type="button"
              onClick={() => requestWorkspaceTab('analyzer')}
              className={`inline-flex items-center gap-1.5 sm:gap-2 px-3.5 py-2 text-xs sm:text-sm font-bold rounded-xl transition-all duration-150 whitespace-nowrap shrink-0 cursor-pointer ${
                activeWorkspaceTab === 'analyzer'
                  ? 'bg-cyan-400 text-slate-950 shadow-sm'
                  : activeWorkspaceTab === 'online' && isLiveMatchLocked
                  ? 'text-slate-300 bg-slate-900/60 border border-amber-400/35'
                  : 'text-slate-200 hover:bg-slate-800/80'
              }`}
            >
              {activeWorkspaceTab === 'online' && isLiveMatchLocked ? (
                <Lock className="w-3.5 h-3.5 text-amber-300 shrink-0" />
              ) : (
                <LayoutGrid className="w-3.5 h-3.5 sm:w-4 sm:h-4 shrink-0" />
              )}
              <span>{t.tabAnalyzer}</span>
            </button>

            <button
              type="button"
              onClick={() => requestWorkspaceTab('coach')}
              className={`inline-flex items-center gap-1.5 sm:gap-2 px-3.5 py-2 text-xs sm:text-sm font-bold rounded-xl transition-all duration-150 whitespace-nowrap shrink-0 cursor-pointer ${
                activeWorkspaceTab === 'coach'
                  ? 'bg-cyan-400 text-slate-950 shadow-sm'
                  : activeWorkspaceTab === 'online' && isLiveMatchLocked
                  ? 'text-slate-300 bg-slate-900/60 border border-amber-400/35'
                  : 'text-slate-200 hover:bg-slate-800/80'
              }`}
            >
              {activeWorkspaceTab === 'online' && isLiveMatchLocked ? (
                <Lock className="w-3.5 h-3.5 text-amber-300 shrink-0" />
              ) : (
                <GraduationCap className="w-3.5 h-3.5 sm:w-4 sm:h-4 shrink-0" />
              )}
              <span>{t.tabCoach}</span>
            </button>

            <button
              type="button"
              onClick={() => requestWorkspaceTab('puzzles')}
              className={`inline-flex items-center gap-1.5 sm:gap-2 px-3.5 py-2 text-xs sm:text-sm font-bold rounded-xl transition-all duration-150 whitespace-nowrap shrink-0 cursor-pointer ${
                activeWorkspaceTab === 'puzzles'
                  ? 'bg-cyan-400 text-slate-950 shadow-sm'
                  : activeWorkspaceTab === 'online' && isLiveMatchLocked
                  ? 'text-slate-300 bg-slate-900/60 border border-amber-400/35'
                  : 'text-slate-200 hover:bg-slate-800/80'
              }`}
            >
              {activeWorkspaceTab === 'online' && isLiveMatchLocked ? (
                <Lock className="w-3.5 h-3.5 text-amber-300 shrink-0" />
              ) : (
                <Puzzle className="w-3.5 h-3.5 sm:w-4 sm:h-4 shrink-0" />
              )}
              <span>{t.tabPuzzles}</span>
            </button>

            <button
              type="button"
              onClick={() => requestWorkspaceTab('traps')}
              className={`inline-flex items-center gap-1.5 sm:gap-2 px-3.5 py-2 text-xs sm:text-sm font-bold rounded-xl transition-all duration-150 whitespace-nowrap shrink-0 cursor-pointer ${
                activeWorkspaceTab === 'traps'
                  ? 'bg-cyan-400 text-slate-950 shadow-sm'
                  : activeWorkspaceTab === 'online' && isLiveMatchLocked
                  ? 'text-slate-300 bg-slate-900/60 border border-amber-400/35'
                  : 'text-slate-200 hover:bg-slate-800/80'
              }`}
            >
              {activeWorkspaceTab === 'online' && isLiveMatchLocked ? (
                <Lock className="w-3.5 h-3.5 text-amber-300 shrink-0" />
              ) : (
                <Target className="w-3.5 h-3.5 sm:w-4 sm:h-4 shrink-0" />
              )}
              <span>{t.tabTraps}</span>
            </button>

            <button
              type="button"
              onClick={() => requestWorkspaceTab('tactics')}
              className={`inline-flex items-center gap-1.5 sm:gap-2 px-3.5 py-2 text-xs sm:text-sm font-bold rounded-xl transition-all duration-150 whitespace-nowrap shrink-0 cursor-pointer ${
                activeWorkspaceTab === 'tactics'
                  ? 'bg-cyan-400 text-slate-950 shadow-sm'
                  : activeWorkspaceTab === 'online' && isLiveMatchLocked
                  ? 'text-slate-300 bg-slate-900/60 border border-amber-400/35'
                  : 'text-slate-200 hover:bg-slate-800/80'
              }`}
            >
              {activeWorkspaceTab === 'online' && isLiveMatchLocked ? (
                <Lock className="w-3.5 h-3.5 text-amber-300 shrink-0" />
              ) : (
                <Swords className="w-3.5 h-3.5 sm:w-4 sm:h-4 shrink-0" />
              )}
              <span>{t.tabTactics}</span>
            </button>

            <button
              type="button"
              onClick={() => requestWorkspaceTab('bestMove')}
              className={`inline-flex items-center gap-1.5 sm:gap-2 px-3.5 py-2 text-xs sm:text-sm font-bold rounded-xl transition-all duration-150 whitespace-nowrap shrink-0 cursor-pointer ${
                activeWorkspaceTab === 'bestMove'
                  ? 'bg-cyan-400 text-slate-950 shadow-sm'
                  : activeWorkspaceTab === 'online' && isLiveMatchLocked
                  ? 'text-slate-300 bg-slate-900/60 border border-amber-400/35'
                  : 'text-slate-200 hover:bg-slate-800/80'
              }`}
            >
              {activeWorkspaceTab === 'online' && isLiveMatchLocked ? (
                <Lock className="w-3.5 h-3.5 text-amber-300 shrink-0" />
              ) : (
                <Navigation className="w-3.5 h-3.5 sm:w-4 sm:h-4 shrink-0" />
              )}
              <span>{t.tabBestMove}</span>
            </button>

            {isVaultAdminUnlocked && (
              <button
                type="button"
                onClick={() => requestWorkspaceTab('keyVault')}
                className={`inline-flex items-center gap-1.5 sm:gap-2 px-3.5 py-2 text-xs sm:text-sm font-bold rounded-xl transition-all duration-150 whitespace-nowrap shrink-0 cursor-pointer ${
                  activeWorkspaceTab === 'keyVault'
                    ? 'bg-cyan-400 text-slate-950 shadow-sm'
                    : activeWorkspaceTab === 'online' && isLiveMatchLocked
                    ? 'text-slate-300 bg-slate-900/60 border border-amber-400/35'
                    : 'text-slate-200 hover:bg-slate-800/80'
                }`}
              >
                {activeWorkspaceTab === 'online' && isLiveMatchLocked ? (
                  <Lock className="w-3.5 h-3.5 text-amber-300 shrink-0" />
                ) : (
                  <ShieldCheck className="w-3.5 h-3.5 sm:w-4 sm:h-4 shrink-0" />
                )}
                <span>{t.tabKeyVault}</span>
              </button>
            )}
          </nav>
        </section>

        {/* Cloud Connection & Smart Refresh Bar (directly below account/control card) */}
        <SmartTopRefreshBar
          isOnline={isOnline}
          isLiveMatchLocked={activeWorkspaceTab === 'online' && isLiveMatchLocked}
          externalServerUrl={externalServerUrl}
          externalServerId={externalServerId}
          remoteServerStatus={remoteServerStatus}
          vaultAdminToken={vaultAdminToken}
          onServerHealthSynced={() => void probeAndAutoConnectServer()}
          onEngineVerified={(result) => {
            setLocalEngineVerify(result);
            if (result.backend) {
              setActiveEngineSource(result.backend === 'asm' ? 'local-asm' : 'local-wasm');
            }
          }}
          onEngineUpdated={() => {
            void runStockfishAnalysis(chessRef.current.fen(), searchDepth, null);
          }}
          onOpenDeveloperPortal={() => setShowDeveloperPortal(true)}
        />

        {authError && !showHeaderAuthModal && activeWorkspaceTab !== 'online' && (
          <div
            role="alert"
            className="flex items-start justify-between gap-3 p-3 rounded-xl border border-rose-400/55 bg-rose-950/75 text-rose-100 text-xs sm:text-sm shadow-lg"
          >
            <div className="flex items-start gap-2 min-w-0">
              <ShieldAlert className="w-4 h-4 text-rose-300 shrink-0 mt-0.5" />
              <span className="leading-relaxed">
                {authErrorInfo?.code === 'auth/session-already-active' && language !== 'ar'
                  ? ({
                      en: 'This account is currently in use on another device, browser, or tab. Simultaneous logins with the same account are not allowed.',
                      fr: 'Ce compte est actuellement utilisé sur un autre appareil, navigateur ou onglet. Les connexions simultanées sont interdites.',
                      ru: 'Этот аккаунт уже используется на другом устройстве, в браузере или во вкладке. Одновременный вход запрещён.',
                      zh: '此账号当前已在其他设备、浏览器或标签页中使用，禁止同一账号同时登录。',
                      pt: 'Esta conta está em uso em outro dispositivo, navegador ou aba. Logins simultâneos não são permitidos.',
                      hi: 'यह खाता वर्तमान में किसी अन्य डिवाइस, ब्राउज़र या टैब पर उपयोग में है। एक साथ लॉगिन की अनुमति नहीं है।',
                      id: 'Akun ini sedang digunakan di perangkat, browser, atau tab lain. Login bersamaan tidak diizinkan.',
                      es: 'Esta cuenta está en uso en otro dispositivo, navegador o pestaña. No se permiten sesiones simultáneas.',
                      tr: 'Bu hesap şu anda başka bir cihazda, tarayıcıda veya sekmede kullanılıyor. Eşzamanlı oturum açılamaz.',
                      de: 'Dieses Konto wird bereits auf einem anderen Gerät, Browser oder Tab verwendet. Gleichzeitige Anmeldungen sind nicht zulässig.',
                      it: 'Questo account è attualmente in uso su un altro dispositivo, browser o scheda. Gli accessi simultanei non sono consentiti.',
                      fa: 'این حساب هم‌اکنون در دستگاه، مرورگر یا تب دیگری فعال است. ورود هم‌زمان مجاز نیست.',
                    }[language] ??
                      'This account is currently in use on another device, browser, or tab. Simultaneous logins with the same account are not allowed.')
                  : authError}
              </span>
            </div>
            <button
              type="button"
              onClick={clearAuthError}
              aria-label="Close"
              className="p-1 rounded-lg text-rose-200 hover:text-white hover:bg-rose-900/60 shrink-0 cursor-pointer"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        )}

        {/* Online Multiplayer Quick Entry Banner */}
        <div className="max-w-4xl mx-auto">
          <div className="relative overflow-hidden rounded-2xl border border-slate-400/35 bg-[#111827]/30 backdrop-blur-sm shadow-2xl group">
            <img
              src="/assets/aistudio/1795736425245_8118926f.jpg"
              alt={t.brandName}
              onClick={() => setActiveWorkspaceTab('online')}
              className="w-full aspect-video object-cover object-center block select-none cursor-pointer transition-transform duration-300 group-hover:scale-[1.01]"
            />
            <div
              aria-hidden="true"
              className="pointer-events-none absolute inset-x-0 bottom-0 h-24 sm:h-28 bg-gradient-to-t from-slate-950/80 via-slate-950/35 to-transparent"
            />
            <div className="absolute inset-x-0 bottom-3 sm:bottom-4 z-10 flex justify-center px-4">
              <button
                type="button"
                data-testid="play-live-vertical-button"
                onClick={() => setActiveWorkspaceTab('online')}
                className="group/flagbtn relative overflow-hidden inline-flex items-center justify-center gap-2 min-w-[200px] sm:min-w-[240px] px-7 sm:px-9 py-2.5 sm:py-3 rounded-xl active:scale-[0.985] border border-orange-400/75 hover:border-orange-300 shadow-[0_10px_28px_-6px_rgba(0,0,0,0.65)] font-bold text-sm sm:text-base tracking-wide transition-all duration-150 cursor-pointer focus:outline-none focus-visible:ring-2 focus-visible:ring-orange-400"
              >
                <WavingAlgeriaFlagBackdrop />
                <Swords className="relative z-10 w-4 h-4 sm:w-5 sm:h-5 shrink-0 text-orange-400 drop-shadow-[0_2px_4px_rgba(0,0,0,0.95)]" />
                <span className="relative z-10 text-orange-400 drop-shadow-[0_2px_6px_rgba(0,0,0,0.95)]">
                  العب مباشرة
                </span>
              </button>
            </div>
          </div>
        </div>

        {activeWorkspaceTab === 'coach' && <InteractiveCoachTab />}

        {activeWorkspaceTab === 'puzzles' && <PuzzlesTab />}

        {activeWorkspaceTab === 'traps' && <ChessTrapsTab />}

        {activeWorkspaceTab === 'tactics' && <TacticsTab />}

        {activeWorkspaceTab === 'bestMove' && <BestMoveTrainerTab />}

        {activeWorkspaceTab === 'online' && (
          <OnlinePlayPage
            externalServerUrl={externalServerUrl}
            externalServerId={externalServerId}
            onUpdateExternalServerUrl={(nextUrl) => {
              const saved = saveExternalServerUrl(nextUrl);
              setExternalServerUrl(saved);
              return saved;
            }}
            onBackToMain={() => requestWorkspaceTab('analyzer')}
            onLiveMatchLockChange={setIsLiveMatchLocked}
            blockedNavigationRequest={blockedOnlineNavRequest}
            onConfirmLeaveToTab={(targetTab) => {
              setIsLiveMatchLocked(false);
              setActiveWorkspaceTab(targetTab);
            }}
          />
        )}

        {activeWorkspaceTab === 'keyVault' && isVaultAdminUnlocked && (
          <SecurityKeyVaultTab
            externalServerUrl={externalServerUrl}
            externalServerId={externalServerId}
            adminToken={vaultAdminToken}
            onAdminTokenChange={setVaultAdminToken}
            onLockAndHide={handleLockAndHideVault}
          />
        )}

        {activeWorkspaceTab === 'analyzer' && (
          <>
            {/* Maximized Digital Board + Stockfish UCI Analysis Grid */}
            <div className="grid grid-cols-1 xl:grid-cols-12 gap-4 sm:gap-5 items-start">
              {/* Column 1: Maximized Interactive Digital Chessboard */}
              <div id="board-stage" className="xl:col-span-8">
                <DigitalBoard
                  fen={fen}
                  orientation={orientation}
                  lastMove={lastMove}
                  analysis={analysis}
                  isAnalyzing={isAnalyzing}
                  onManualMove={(from, to, promotion) =>
                    commitSynchronizedMove(`${from}${to}${promotion ?? ''}`, 'manual')
                  }
                  onApplyBestMove={(uci) => commitSynchronizedMove(uci, 'engine')}
                  onFlipOrientation={() =>
                    setOrientation((prev) => (prev === 'white' ? 'black' : 'white'))
                  }
                  onUndoMove={handleUndoMove}
                  onResetBoard={handleResetAll}
                  onToggleTurn={handleToggleTurn}
                  onApplyFen={applyCustomFen}
                  canUndo={moveHistory.length > 0}
                />
              </div>

              {/* Column 2: Stockfish UCI Engine + AI Voice Coach + Move History */}
              <div className="xl:col-span-4">
                <AnalysisAndVoicePanel
                  analysis={analysis}
                  isAnalyzing={isAnalyzing}
                  analysisError={analysisError}
                  searchDepth={searchDepth}
                  playerElo={playerElo}
                  autoDepthByElo={autoDepthByElo}
                  onChangeSearchDepth={(nextDepth) => {
                    setAutoDepthByElo(false);
                    setManualSearchDepth(nextDepth);
                  }}
                  onRestoreAutoDepth={() => setAutoDepthByElo(true)}
                  voiceCoachEnabled={voiceCoachEnabled}
                  onToggleVoiceCoach={() => {
                    setVoiceCoachEnabled((prev) => {
                      const next = !prev;
                      if (!next) {
                        setAutoSpeak(false);
                        autoSpeakPendingRef.current = false;
                        stopAudioPlayback();
                      }
                      return next;
                    });
                  }}
                  explanationText={explanationText}
                  isGeneratingExplanation={isGeneratingExplanation}
                  isPlayingAudio={isPlayingAudio}
                  voiceError={voiceError}
                  autoSpeak={autoSpeak}
                  hasAudioReady={Boolean(explanationText && speechSupported)}
                  moveHistory={moveHistory}
                  onToggleAutoSpeak={() => setAutoSpeak((v) => !v)}
                  onGenerateAndSpeak={() => {
                    if (analysis) {
                      void triggerExplainAndSpeak(
                        analysis,
                        lastMove ? { san: lastMove.san, uci: lastMove.uci } : null
                      );
                    }
                  }}
                  onReplayOrStopAudio={() => {
                    if (isPlayingAudio) {
                      stopAudioPlayback();
                    } else if (explanationText) {
                      speakExplanationText(explanationText);
                    }
                  }}
                  onApplyPvMove={(uci) => commitSynchronizedMove(uci, 'engine')}
                />
              </div>
            </div>

            {/* Full-Width Stockfish Elo Calibration & Performance Profiler */}
            <div id="profiler-stage">
              <ResourceTradeoffConsole
                playerElo={playerElo}
                autoDepthByElo={autoDepthByElo}
                effectiveDepth={searchDepth}
                analysis={analysis}
                isAnalyzing={isAnalyzing}
                onChangePlayerElo={(elo) => {
                  setPlayerElo(elo);
                  setAutoDepthByElo(true);
                }}
                onToggleAutoDepthByElo={() => setAutoDepthByElo((v) => !v)}
              />
            </div>
          </>
        )}
      </main>

      {!isOnline && (
        <div
          role="status"
          className="fixed bottom-4 left-4 z-40 flex items-center gap-2 rounded-lg border border-amber-400/60 bg-[#0B0E14]/90 backdrop-blur-md px-3.5 py-2 text-xs sm:text-sm font-semibold text-amber-200 shadow-xl"
        >
          <WifiOff className="w-4 h-4 text-amber-300 shrink-0" />
          <span>{t.offlineBanner}</span>
        </div>
      )}

      <DeveloperPortalModal
        open={showDeveloperPortal}
        onClose={() => setShowDeveloperPortal(false)}
        externalServerUrl={externalServerUrl}
        externalServerId={externalServerId}
        adminToken={vaultAdminToken}
        onAdminTokenChange={setVaultAdminToken}
        onOpenKeyVault={() => {
          setShowDeveloperPortal(false);
          requestWorkspaceTab('keyVault');
        }}
        onLockAndHide={handleLockAndHideVault}
        isOnline={isOnline}
        activeEngineSource={activeEngineSource}
        localEngineVerify={localEngineVerify}
        isVerifyingEngine={isVerifyingEngine}
        onVerifyLocalEngine={() => void handleVerifyLocalEngine()}
        onEngineAutoUpdated={() => {
          void runStockfishAnalysis(chessRef.current.fen(), searchDepth, null);
        }}
        remoteServerStatus={remoteServerStatus}
        onSaveExternalServerUrl={handleSaveExternalServerUrl}
        onSaveExternalServerId={handleSaveExternalServerId}
        onReconnectServer={() => void probeAndAutoConnectServer()}
      />

      {showHeaderAuthModal && (
        <AuthModal
          language={language}
          onClose={() => setShowHeaderAuthModal(false)}
        />
      )}

      {showTwoFactorModal && (
        <TwoFactorModal
          language={language}
          onClose={() => setShowTwoFactorModal(false)}
        />
      )}
    </div>
  );
}
