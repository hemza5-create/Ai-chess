/**
 * @author Hemza Harigui
 * @fingerprint HH-CVSU-2026
 */
import { useCallback, useEffect, useRef, useState } from 'react';
import type React from 'react';
import { Chess } from 'chess.js';
import { Trash2, Loader2, WifiOff, Eye, GraduationCap, Puzzle, ShieldCheck, Lock, Unlock, Swords, LogOut, LogIn } from 'lucide-react';
import { LiveVisionStage } from './components/LiveVisionStage.tsx';
import { DigitalBoard } from './components/DigitalBoard.tsx';
import { CapturePreviewPanel } from './components/CapturePreviewPanel.tsx';
import { AnalysisAndVoicePanel } from './components/AnalysisAndVoicePanel.tsx';
import { ResourceTradeoffConsole } from './components/ResourceTradeoffConsole.tsx';
import { InteractiveCoachTab } from './components/InteractiveCoachTab.tsx';
import {
  PuzzlesTab,
  SOLVED_PUZZLES_STORAGE_KEY,
  CURRENT_PUZZLE_STORAGE_KEY,
} from './components/PuzzlesTab.tsx';
import { SecurityKeyVaultTab } from './components/SecurityKeyVaultTab.tsx';
import { OnlinePlayPage, type OnlineWorkspaceTabTarget } from './components/OnlinePlayPage.tsx';
import { MobileAuthBridge } from './components/MobileAuthBridge.tsx';
import { DeveloperPortalModal } from './components/DeveloperPortalModal.tsx';
import { AuthModal } from './components/AuthModal.tsx';
import { FloatingBroadcastControl } from './components/FloatingBroadcastControl.tsx';
import { LanguageSwitcher } from './components/LanguageSwitcher.tsx';
import { useFirebase } from './firebase/FirebaseContext.tsx';
import { saveStoredLanguage, useLanguage } from './i18n/LanguageContext.tsx';
import type { TranslationDictionary } from './i18n/translations.ts';
import {
  OpenCvChessPipeline,
  computeFitRoi,
  computeFullRenderedRoi,
  extractSquareCoordinates,
} from './vision/opencvPipeline.ts';
import {
  analyzeBoardMatrixPerspective,
  rowsToBoardMatrix,
  type BoardMatrix8x8,
} from './vision/boardMatrix.ts';
import {
  matchBoardFromWarpedRgba,
  verifyAiMatrixWithVisuals,
} from './vision/visualBoardMatcher.ts';
import { renderVirtualBoardToCanvas, SAMPLE_GAMES } from './vision/virtualBoardRenderer.ts';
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
  getStoredVisionApiUrl,
  isCapacitorNativeRuntime,
  resolveVisionSnapshotUrl,
  saveExternalServerId,
  saveExternalServerUrl,
  saveVisionApiUrl,
  useOnlineStatus,
  type ActiveEngineSource,
  type RemoteServerStatus,
} from './utils/networkAndServer.ts';
import type {
  CapturedBoardPreview,
  CaptureSource,
  FrameTelemetry,
  MoveRecord,
  RoiQuad,
  SquareCoordinateBox,
  SquareMetric,
  StockfishAnalysisResult,
  VisionConfig,
  VisionViewMode,
} from './types/chess.ts';

const DEFAULT_VIRTUAL_ROI: RoiQuad = [
  { x: 0.05, y: 0.05 },
  { x: 0.95, y: 0.05 },
  { x: 0.95, y: 0.95 },
  { x: 0.05, y: 0.95 },
];

type StageAspectBucket = 'square' | '4:3' | '16:9' | '3:4';

interface StageAspectState {
  bucket: StageAspectBucket;
  ratio: number;
}

const STAGE_ASPECT_CANDIDATES: StageAspectState[] = [
  { bucket: '3:4', ratio: 3 / 4 },
  { bucket: 'square', ratio: 1 },
  { bucket: '4:3', ratio: 4 / 3 },
  { bucket: '16:9', ratio: 16 / 9 },
];

function resolveStageAspectBucket(width: number, height: number): StageAspectState {
  if (width <= 0 || height <= 0) {
    return { bucket: 'square', ratio: 1 };
  }
  const actual = width / height;
  let best = STAGE_ASPECT_CANDIDATES[1];
  let bestDiff = Math.abs(actual - best.ratio);
  for (const candidate of STAGE_ASPECT_CANDIDATES) {
    const diff = Math.abs(actual - candidate.ratio);
    if (diff < bestDiff) {
      best = candidate;
      bestDiff = diff;
    }
  }
  return best;
}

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
  const { user: firebaseUser, authReady, authBusy, signOut: signOutUser } = useFirebase();

  const mobileAuthParams =
    typeof window !== 'undefined' ? new URLSearchParams(window.location.search) : null;
  const mobileAuthSession = mobileAuthParams?.get('mobileAuthSession')?.trim() ?? '';
  const mobileAuthSecret = mobileAuthParams?.get('s')?.trim() ?? '';
  const mobileAuthServerId = mobileAuthParams?.get('sid')?.trim() ?? '';
  if (mobileAuthSession && mobileAuthSecret) {
    return (
      <MobileAuthBridge
        sessionId={mobileAuthSession}
        writeSecret={mobileAuthSecret}
        serverIdParam={mobileAuthServerId}
      />
    );
  }

  const initialRoomParam = mobileAuthParams?.get('room')?.trim().toUpperCase() ?? '';
  const [activeWorkspaceTab, setActiveWorkspaceTab] = useState<'analyzer' | 'coach' | 'puzzles' | 'keyVault' | 'online'>(
    /^[A-Z0-9]{4,8}$/.test(initialRoomParam) ? 'online' : 'analyzer'
  );
  const [isLiveMatchLocked, setIsLiveMatchLocked] = useState<boolean>(false);
  const [blockedOnlineNavRequest, setBlockedOnlineNavRequest] = useState<{
    nonce: number;
    targetTab: OnlineWorkspaceTabTarget;
  } | null>(null);

  const requestWorkspaceTab = useCallback(
    (targetTab: 'analyzer' | 'coach' | 'puzzles' | 'keyVault' | 'online') => {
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
  const [source, setSource] = useState<CaptureSource>('virtual');
  const [isCameraReady, setIsCameraReady] = useState<boolean>(false);
  const [viewMode, setViewMode] = useState<VisionViewMode>('original');
  const [roi, setRoi] = useState<RoiQuad>(DEFAULT_VIRTUAL_ROI);
  const [stageAspectState, setStageAspectState] = useState<StageAspectState>({
    bucket: 'square',
    ratio: 1,
  });
  const [isExpandedVisionFrame, setIsExpandedVisionFrame] = useState<boolean>(false);

  const [config, setConfig] = useState<VisionConfig>({
    resolution: 512,
    targetFps: 60,
    cannyThreshold: 75,
    motionThreshold: 14,
    blurEnabled: true,
    orientation: 'white',
  });

  // Synchronized Chess State (driven by OpenCV detection or manual clicks)
  const chessRef = useRef<Chess>(new Chess());
  const [fen, setFen] = useState<string>(chessRef.current.fen());
  const [lastMove, setLastMove] = useState<{
    from: string;
    to: string;
    san: string;
    uci: string;
    source: 'vision' | 'manual' | 'virtual';
    detectedAt: number;
  } | null>(null);
  const [moveHistory, setMoveHistory] = useState<MoveRecord[]>([]);

  // Virtual Stream Source State (independent scene rendered to virtualCanvasRef)
  const virtualChessRef = useRef<Chess>(new Chess());
  const [virtualLastMove, setVirtualLastMove] = useState<{ from: string; to: string } | null>(null);
  const [selectedPresetId, setSelectedPresetId] = useState<string>(SAMPLE_GAMES[0].id);
  const [presetStepIndex, setPresetStepIndex] = useState<number>(0);
  const [simulateLightingNoise, setSimulateLightingNoise] = useState<boolean>(false);

  // Vision Pipeline & Telemetry
  const pipelineRef = useRef<OpenCvChessPipeline | null>(null);
  if (!pipelineRef.current) {
    pipelineRef.current = new OpenCvChessPipeline();
  }

  const videoRef = useRef<HTMLVideoElement | null>(null);
  const virtualCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const uploadedImgRef = useRef<HTMLImageElement | null>(null);
  const processedCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const mediaStreamRef = useRef<MediaStream | null>(null);

  const [telemetry, setTelemetry] = useState<FrameTelemetry | null>(null);
  const [telemetryHistory, setTelemetryHistory] = useState<FrameTelemetry[]>([]);
  const [squareMetrics, setSquareMetrics] = useState<SquareMetric[][] | null>(null);
  const [squareCoordinates, setSquareCoordinates] = useState<SquareCoordinateBox[]>(() =>
    extractSquareCoordinates(DEFAULT_VIRTUAL_ROI, 512, 'white')
  );
  const [maxDelta, setMaxDelta] = useState<number>(0);
  const [lastDetectedInfo, setLastDetectedInfo] = useState<string | null>(null);
  const [streamError, setStreamError] = useState<string | null>(null);
  const streamErrorRef = useRef<string | null>(null);
  const [uploadedImageTick, setUploadedImageTick] = useState<number>(0);
  const [isScanningFen, setIsScanningFen] = useState<boolean>(false);
  const isScanningFenRef = useRef<boolean>(false);
  const [isCapturingFrame, setIsCapturingFrame] = useState<boolean>(false);
  const isCapturingFrameRef = useRef<boolean>(false);
  const virtualTouchedRef = useRef<boolean>(false);
  const [scanError, setScanError] = useState<string | null>(null);
  const [capturedPreview, setCapturedPreview] = useState<CapturedBoardPreview | null>(null);
  const [frozenCapture, setFrozenCapture] = useState<{
    imageUrl: string;
    capturedAt: string;
  } | null>(null);
  const frozenWarpedImageDataRef = useRef<ImageData | null>(null);
  const [isClearingCache, setIsClearingCache] = useState<boolean>(false);
  const [cacheNotice, setCacheNotice] = useState<string | null>(null);

  // Stockfish UCI State (Elo-driven automatic Search Depth — Always Runs Locally)
  const [playerElo, setPlayerElo] = useState<number>(1600);
  const [autoDepthByElo, setAutoDepthByElo] = useState<boolean>(true);
  const [manualSearchDepth, setManualSearchDepth] = useState<number>(13);
  const searchDepth = autoDepthByElo
    ? Math.max(5, Math.min(18, Math.round(5 + ((Math.max(800, Math.min(2800, playerElo)) - 800) / 2000) * 13)))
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
  const [visionApiUrl, setVisionApiUrl] = useState<string>(() =>
    getStoredVisionApiUrl()
  );
  const [remoteServerStatus, setRemoteServerStatus] = useState<RemoteServerStatus>(() => {
    if (typeof navigator !== 'undefined' && navigator.onLine === false) return 'offline';
    return buildApiUrl(API_ROUTES.engineHealth) ? 'checking' : 'unconfigured';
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
  const [moveSoundEnabled, setMoveSoundEnabled] = useState<boolean>(true);
  const autoSpeakPendingRef = useRef<boolean>(false);

  // Hidden AI_CHESS portal & shared in-memory Key Vault admin session
  const [showDeveloperPortal, setShowDeveloperPortal] = useState<boolean>(false);
  const [showHeaderAuthModal, setShowHeaderAuthModal] = useState<boolean>(false);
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

  const stopMediaTracks = useCallback(() => {
    if (mediaStreamRef.current) {
      try {
        for (const track of mediaStreamRef.current.getTracks()) {
          try {
            track.onended = null;
            track.stop();
          } catch {
            // ignore already-stopped tracks
          }
        }
      } catch {
        // ignore track enumeration errors
      }
      mediaStreamRef.current = null;
    }
    if (videoRef.current) {
      try {
        videoRef.current.onloadedmetadata = null;
        videoRef.current.onerror = null;
        videoRef.current.srcObject = null;
      } catch {
        // ignore video element cleanup errors
      }
    }
  }, []);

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

        // Update latest move evaluation label in history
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

  // Probe external server for Vision Snapshot API & AI Voice Coach availability (Stockfish stays local)
  const probeAndAutoConnectServer = useCallback(
    async (urlOverride?: string, serverIdOverride?: string) => {
      const targetUrl = urlOverride ?? externalServerUrl;
      const targetServerId = serverIdOverride ?? externalServerId;
      if (!isOnline) {
        setRemoteServerStatus('offline');
        return;
      }

      if (!buildApiUrl(API_ROUTES.engineHealth, targetUrl)) {
        setRemoteServerStatus('unconfigured');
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

  const handleSaveVisionApiUrl = useCallback((nextRawUrl: string) => {
    const saved = saveVisionApiUrl(nextRawUrl);
    setVisionApiUrl(saved);
    setScanError(null);
  }, []);

  // Initial Stockfish analysis & re-run on depth / Elo change (debounced slightly for smooth slider dragging)
  useEffect(() => {
    const timer = globalThis.setTimeout(() => {
      void runStockfishAnalysis(fen, searchDepth, null);
    }, 150);
    return () => globalThis.clearTimeout(timer);
  }, [searchDepth, playerElo, autoDepthByElo]); // eslint-disable-line react-hooks/exhaustive-deps

  // Commit a move onto the synchronized board (called by CV detector or manual click)
  const commitSynchronizedMove = useCallback(
    (uci: string, moveSource: 'vision' | 'manual' | 'virtual') => {
      const from = uci.slice(0, 2);
      const to = uci.slice(2, 4);
      const promotion = uci.length > 4 ? uci[4] : undefined;

      try {
        const move = chessRef.current.move({ from, to, promotion });
        if (!move) return false;

        const nextFen = chessRef.current.fen();
        setFen(nextFen);
        const moveCtx = {
          from: move.from,
          to: move.to,
          san: move.san,
          uci,
          source: moveSource,
          detectedAt: Date.now(),
        };
        setLastMove(moveCtx);

        if (moveSource === 'vision' && moveSoundEnabled) {
          playMoveTapSound(Boolean(move.captured));
        }

        // Keep virtual stream aligned if the user made a manual move on the digital board
        if (moveSource === 'manual') {
          virtualChessRef.current = new Chess(nextFen);
          setVirtualLastMove({ from: move.from, to: move.to });
          pipelineRef.current?.captureBaselineNextFrame();
        }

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
    [autoSpeak, meta.locale, moveSoundEnabled, runStockfishAnalysis, searchDepth, voiceCoachEnabled]
  );

  const waitForReadyVideoFrame = useCallback(
    (timeoutMs = 4500): Promise<{ width: number; height: number } | null> => {
      return new Promise((resolve) => {
        const vid = videoRef.current;
        if (!vid) {
          resolve(null);
          return;
        }
        if (vid.readyState >= 2 && vid.videoWidth > 0 && vid.videoHeight > 0) {
          resolve({ width: vid.videoWidth, height: vid.videoHeight });
          return;
        }

        let settled = false;
        let pollId: ReturnType<typeof globalThis.setInterval> | undefined;
        let timerId: ReturnType<typeof globalThis.setTimeout> | undefined;

        const finish = (dims: { width: number; height: number } | null) => {
          if (settled) return;
          settled = true;
          vid.removeEventListener('loadeddata', onFrameEvent);
          vid.removeEventListener('canplay', onFrameEvent);
          vid.removeEventListener('playing', onFrameEvent);
          if (pollId !== undefined) globalThis.clearInterval(pollId);
          if (timerId !== undefined) globalThis.clearTimeout(timerId);
          resolve(dims);
        };

        const onFrameEvent = () => {
          if (vid.readyState >= 2 && vid.videoWidth > 0 && vid.videoHeight > 0) {
            finish({ width: vid.videoWidth, height: vid.videoHeight });
          }
        };

        vid.addEventListener('loadeddata', onFrameEvent);
        vid.addEventListener('canplay', onFrameEvent);
        vid.addEventListener('playing', onFrameEvent);
        pollId = globalThis.setInterval(onFrameEvent, 80);
        timerId = globalThis.setTimeout(() => {
          if (vid.readyState >= 2 && vid.videoWidth > 0 && vid.videoHeight > 0) {
            finish({ width: vid.videoWidth, height: vid.videoHeight });
          } else {
            finish(null);
          }
        }, timeoutMs);
      });
    },
    []
  );

  // Start Camera stream
  const startCameraStream = useCallback(async (): Promise<boolean> => {
    streamErrorRef.current = null;
    setStreamError(null);
    stopMediaTracks();

    try {
      if (!navigator.mediaDevices || typeof navigator.mediaDevices.getUserMedia !== 'function') {
        throw new Error(t.cameraUnsupported);
      }

      const acquireCameraStream = async (): Promise<MediaStream> => {
        const preferredFps = Math.min(Math.max(config.targetFps, 30), 60);
        const attempts: MediaStreamConstraints[] = [
          {
            video: {
              facingMode: { ideal: 'environment' },
              width: { ideal: 1920, min: 640 },
              height: { ideal: 1080, min: 480 },
              frameRate: { ideal: preferredFps, max: 60 },
            },
            audio: false,
          },
          {
            video: {
              facingMode: { ideal: 'environment' },
              width: { ideal: 1280 },
              height: { ideal: 720 },
              frameRate: { ideal: 30, max: 60 },
            },
            audio: false,
          },
          {
            video: { facingMode: 'environment' },
            audio: false,
          },
          {
            video: true,
            audio: false,
          },
        ];

        let lastErr: unknown;
        for (const constraints of attempts) {
          try {
            return await navigator.mediaDevices.getUserMedia(constraints);
          } catch (err) {
            lastErr = err;
            const name =
              typeof err === 'object' && err !== null && 'name' in err
                ? String((err as { name?: unknown }).name ?? '')
                : '';
            if (name === 'NotAllowedError' || name === 'PermissionDeniedError') {
              throw err instanceof Error ? err : new Error(t.cameraDenied);
            }
          }
        }
        if (lastErr instanceof Error) {
          throw lastErr;
        }
        const fallbackMsg =
          typeof lastErr === 'object' && lastErr !== null && 'message' in lastErr
            ? String((lastErr as { message?: unknown }).message ?? '')
            : typeof lastErr === 'string'
            ? lastErr
            : t.cameraAccessFailed;
        throw new Error(fallbackMsg || t.cameraAccessFailed);
      };

      const stream = await acquireCameraStream();

      mediaStreamRef.current = stream;
      if (videoRef.current) {
        const vid = videoRef.current;
        vid.srcObject = stream;
        const syncVideoStageGeometry = () => {
          if (vid.videoWidth > 0 && vid.videoHeight > 0) {
            const nextAspect = resolveStageAspectBucket(vid.videoWidth, vid.videoHeight);
            setStageAspectState(nextAspect);
            setRoi(computeFitRoi(vid.videoWidth, vid.videoHeight, nextAspect.ratio, 0.96));
            pipelineRef.current?.resetBaseline();
          }
        };
        vid.onloadedmetadata = syncVideoStageGeometry;
        vid.onerror = () => {
          streamErrorRef.current = t.cameraAccessFailed;
          setStreamError(t.cameraAccessFailed);
          setIsCameraReady(false);
        };
        await vid.play().catch(() => undefined);
        syncVideoStageGeometry();
      }

      const videoTrack = stream.getVideoTracks()[0];
      if (videoTrack) {
        if ('contentHint' in videoTrack) {
          try {
            videoTrack.contentHint = 'detail';
          } catch {
            // ignore read-only contentHint
          }
        }
        if (typeof videoTrack.applyConstraints === 'function') {
          try {
            await videoTrack.applyConstraints({
              advanced: [
                { focusMode: 'continuous' } as MediaTrackConstraintSet,
                { exposureMode: 'continuous' } as MediaTrackConstraintSet,
                { whiteBalanceMode: 'continuous' } as MediaTrackConstraintSet,
              ],
            });
          } catch {
            // Ignore unsupported camera focus/exposure constraints
          }
        }
        videoTrack.onended = () => {
          setIsCameraReady(false);
          stopMediaTracks();
        };
      }

      pipelineRef.current?.resetBaseline();
      setIsCameraReady(true);
      return true;
    } catch (err) {
      const errName =
        typeof err === 'object' && err !== null && 'name' in err
          ? String((err as { name?: unknown }).name ?? '')
          : '';
      const rawMsg =
        err instanceof Error
          ? err.message
          : typeof err === 'object' && err !== null && 'message' in err
          ? String((err as { message?: unknown }).message ?? '')
          : typeof err === 'string'
          ? err
          : '';
      const isDenied =
        errName === 'NotAllowedError' ||
        errName === 'PermissionDeniedError' ||
        /permission|denied/i.test(rawMsg);
      const friendlyMsg = isDenied
        ? t.cameraDenied
        : errName === 'NotFoundError' || errName === 'DevicesNotFoundError'
        ? t.cameraNotFound
        : errName === 'NotReadableError'
        ? t.cameraInUse
        : rawMsg || t.cameraAccessFailed;
      streamErrorRef.current = friendlyMsg;
      setStreamError(friendlyMsg);
      setIsCameraReady(false);
      return false;
    }
  }, [config.targetFps, stopMediaTracks, t]);

  // Keep 64-square coordinate map synchronized with ROI, resolution, and orientation
  useEffect(() => {
    setSquareCoordinates(
      extractSquareCoordinates(roi, config.resolution, config.orientation)
    );
  }, [roi, config.resolution, config.orientation]);

  // Switch capture source (manual capture & analyze only — no live monitoring or auto-polling)
  const handleSelectSource = useCallback(
    async (nextSource: CaptureSource) => {
      try {
        streamErrorRef.current = null;
        setStreamError(null);
        setScanError(null);
        setFrozenCapture(null);
        frozenWarpedImageDataRef.current = null;
        setSource(nextSource);
        pipelineRef.current?.resetBaseline();

        if (nextSource === 'virtual') {
          virtualTouchedRef.current = true;
          stopMediaTracks();
          setIsCameraReady(false);
          setStageAspectState({ bucket: 'square', ratio: 1 });
          setRoi(DEFAULT_VIRTUAL_ROI);
        } else if (nextSource === 'camera') {
          const defaultCamAspect: StageAspectState = { bucket: '16:9', ratio: 16 / 9 };
          setStageAspectState(defaultCamAspect);
          setRoi(computeFitRoi(1920, 1080, defaultCamAspect.ratio, 0.96));
          await startCameraStream();
        } else {
          stopMediaTracks();
          setIsCameraReady(false);
        }
      } catch (err) {
        const msg = err instanceof Error ? err.message : t.cameraAccessFailed;
        streamErrorRef.current = msg;
        setStreamError(msg);
        setIsCameraReady(false);
      }
    },
    [startCameraStream, stopMediaTracks, t.cameraAccessFailed]
  );

  // Cleanup on unmount
  useEffect(() => {
    return () => {
      stopMediaTracks();
      stopAudioPlayback();
    };
  }, [stopMediaTracks, stopAudioPlayback]);

  // Render static virtual board preview on demand when preset, orientation, or viewMode changes
  useEffect(() => {
    if (source !== 'virtual') return;
    const vCanvas = virtualCanvasRef.current;
    if (!vCanvas) return;
    renderVirtualBoardToCanvas(
      vCanvas,
      virtualChessRef.current.fen(),
      config.orientation,
      virtualLastMove,
      simulateLightingNoise
    );
    const pipeline = pipelineRef.current;
    if (pipeline && viewMode !== 'original') {
      const res = pipeline.processFrame(
        vCanvas,
        vCanvas.width,
        vCanvas.height,
        roi,
        config,
        viewMode,
        processedCanvasRef.current,
        chessRef.current.fen(),
        false,
        stageAspectState.ratio
      );
      setTelemetry(res.telemetry);
      setSquareMetrics(res.squareMetrics);
      setSquareCoordinates(res.squareCoordinates);
      setMaxDelta(res.maxDelta);
    }
  }, [source, roi, config, viewMode, virtualLastMove, simulateLightingNoise, stageAspectState.ratio]);

  // Continuous live monitoring loop removed: capture and analysis run exclusively on demand.

  // Step through preset game inside the Virtual Stream (pixels change -> OpenCV detects the move!)
  const handleStepVirtualMove = () => {
    virtualTouchedRef.current = true;
    unlockAudioContext();
    const preset = SAMPLE_GAMES.find((g) => g.id === selectedPresetId) ?? SAMPLE_GAMES[0];
    if (presetStepIndex >= preset.moves.length) return;

    const uci = preset.moves[presetStepIndex];
    const from = uci.slice(0, 2);
    const to = uci.slice(2, 4);
    const promotion = uci.length > 4 ? uci[4] : undefined;

    try {
      const move = virtualChessRef.current.move({ from, to, promotion });
      if (move) {
        setVirtualLastMove({ from: move.from, to: move.to });
        setPresetStepIndex((i) => i + 1);
      }
    } catch {
      // If user diverged from preset via manual board moves, play Stockfish's top reply in the virtual stream
      virtualChessRef.current = new Chess(chessRef.current.fen());
      const fallbackUci = analysis?.bestMove;
      if (fallbackUci && fallbackUci.length >= 4) {
        try {
          const fbMove = virtualChessRef.current.move({
            from: fallbackUci.slice(0, 2),
            to: fallbackUci.slice(2, 4),
            promotion: fallbackUci.length > 4 ? fallbackUci[4] : undefined,
          });
          if (fbMove) {
            setVirtualLastMove({ from: fbMove.from, to: fbMove.to });
          }
        } catch {
          // Ignore if no fallback move
        }
      }
    }
  };

  const handleResetAll = () => {
    const fresh = new Chess();
    chessRef.current = fresh;
    virtualChessRef.current = new Chess();
    setFen(fresh.fen());
    setLastMove(null);
    setVirtualLastMove(null);
    setPresetStepIndex(0);
    setMoveHistory([]);
    setLastDetectedInfo(null);
    setScanError(null);
    setFrozenCapture(null);
    setExplanationText(null);
    stopAudioPlayback();
    pipelineRef.current?.resetBaseline();
    void runStockfishAnalysis(fresh.fen(), searchDepth, null);
  };

  const handleSelectPreset = (id: string) => {
    virtualTouchedRef.current = true;
    setSelectedPresetId(id);
    handleResetAll();
  };

  const handleUndoMove = () => {
    const undone = chessRef.current.undo();
    if (!undone) return;
    const nextFen = chessRef.current.fen();
    setFen(nextFen);
    virtualChessRef.current = new Chess(nextFen);
    setLastMove(null);
    setVirtualLastMove(null);
    setMoveHistory((prev) => prev.slice(1));
    pipelineRef.current?.captureBaselineNextFrame();
    void runStockfishAnalysis(nextFen, searchDepth, null);
  };

  const applyCustomFen = useCallback(
    (rawFen: string, skipAnalysis = false): boolean => {
      try {
        const nextChess = new Chess(rawFen);
        const canonical = nextChess.fen();
        chessRef.current = nextChess;
        virtualChessRef.current = new Chess(canonical);
        setFen(canonical);
        setLastMove(null);
        setVirtualLastMove(null);
        setMoveHistory([]);
        setScanError(null);
        pipelineRef.current?.captureBaselineNextFrame();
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
    parts[3] = '-'; // Reset en-passant square when flipping side to move
    applyCustomFen(parts.join(' '));
  }, [applyCustomFen]);

  const resolvedVisionEndpoint = resolveVisionSnapshotUrl(visionApiUrl, externalServerUrl);

  const resolveActiveSourceFrame = useCallback((): {
    srcElem: HTMLVideoElement | HTMLCanvasElement | HTMLImageElement | null;
    srcW: number;
    srcH: number;
  } => {
    if (source === 'virtual') {
      const vCanvas = virtualCanvasRef.current;
      if (vCanvas && vCanvas.width > 0) {
        renderVirtualBoardToCanvas(
          vCanvas,
          virtualChessRef.current.fen(),
          config.orientation,
          virtualLastMove,
          simulateLightingNoise
        );
        return { srcElem: vCanvas, srcW: vCanvas.width, srcH: vCanvas.height };
      }
    } else if (source === 'camera') {
      const vid = videoRef.current;
      if (vid && vid.readyState >= 2 && vid.videoWidth > 0) {
        return { srcElem: vid, srcW: vid.videoWidth, srcH: vid.videoHeight };
      }
    } else if (source === 'image') {
      const img = uploadedImgRef.current;
      if (img && img.complete && img.naturalWidth > 0) {
        return { srcElem: img, srcW: img.naturalWidth, srcH: img.naturalHeight };
      }
    }
    return { srcElem: null, srcW: 0, srcH: 0 };
  }, [config.orientation, simulateLightingNoise, source, virtualLastMove]);

  const handleCaptureFrame = useCallback(async () => {
    if (isCapturingFrameRef.current || isScanningFenRef.current) return;
    isCapturingFrameRef.current = true;
    setIsCapturingFrame(true);
    setScanError(null);

    try {
      unlockAudioContext();
      const pipeline = pipelineRef.current;
      if (!pipeline) return;

      let activeRoi = roi;
      let activeAspectRatio = stageAspectState.ratio;
      let useCameraFrame = source === 'camera';

      // If still on default virtual source without explicit virtual interaction, start the camera automatically.
      const shouldAutoBootCamera =
        (source === 'virtual' &&
          !virtualTouchedRef.current &&
          presetStepIndex === 0 &&
          !virtualLastMove) ||
        (source === 'camera' &&
          (!isCameraReady ||
            !videoRef.current ||
            videoRef.current.readyState < 2 ||
            videoRef.current.videoWidth === 0));

      let cameraJustBooted = false;
      if (shouldAutoBootCamera) {
        if (source !== 'camera') {
          setSource('camera');
          useCameraFrame = true;
          const defaultCamAspect: StageAspectState = { bucket: '16:9', ratio: 16 / 9 };
          activeAspectRatio = defaultCamAspect.ratio;
          activeRoi = computeFitRoi(1920, 1080, defaultCamAspect.ratio, 0.96);
          setStageAspectState(defaultCamAspect);
          setRoi(activeRoi);
        }

        const started = await startCameraStream();
        if (!started) {
          setScanError(streamErrorRef.current || t.cameraAccessFailed);
          return;
        }
        cameraJustBooted = true;
      }

      let srcElem: HTMLVideoElement | HTMLCanvasElement | HTMLImageElement | null = null;
      let srcW = 0;
      let srcH = 0;

      if (useCameraFrame) {
        const readyDims = await waitForReadyVideoFrame(4500);
        const vid = videoRef.current;
        if (!readyDims || !vid || vid.readyState < 2 || vid.videoWidth === 0) {
          setScanError(t.noActiveFrameError);
          return;
        }
        srcElem = vid;
        srcW = readyDims.width;
        srcH = readyDims.height;

        if (cameraJustBooted) {
          const nextAspect = resolveStageAspectBucket(srcW, srcH);
          activeAspectRatio = nextAspect.ratio;
          activeRoi = computeFitRoi(srcW, srcH, nextAspect.ratio, 0.96);
          setStageAspectState(nextAspect);
          setRoi(activeRoi);
        }
      } else {
        const resolved = resolveActiveSourceFrame();
        srcElem = resolved.srcElem;
        srcW = resolved.srcW;
        srcH = resolved.srcH;
      }

      if (!srcElem || srcW === 0 || srcH === 0) {
        setScanError(t.noActiveFrameError);
        return;
      }

      const processRes = pipeline.processFrame(
        srcElem,
        srcW,
        srcH,
        activeRoi,
        config,
        viewMode,
        processedCanvasRef.current,
        chessRef.current.fen(),
        false,
        activeAspectRatio
      );
      setTelemetry(processRes.telemetry);
      setTelemetryHistory((prev) => [...prev.slice(-39), processRes.telemetry]);
      setSquareMetrics(processRes.squareMetrics);
      setSquareCoordinates(processRes.squareCoordinates);
      setMaxDelta(processRes.maxDelta);

      const dataUrl = pipeline.captureRoiDataUrl(
        srcElem,
        srcW,
        srcH,
        activeRoi,
        config.orientation,
        960,
        true,
        activeAspectRatio
      );
      if (!dataUrl) {
        setScanError(t.roiCaptureError);
        return;
      }

      const capturedAt = new Date().toLocaleTimeString(meta.locale, {
        hour12: false,
        hour: '2-digit',
        minute: '2-digit',
        second: '2-digit',
      });

      const warpedImgData = pipeline.captureWarpedRoiImageData(
        srcElem,
        srcW,
        srcH,
        activeRoi,
        512,
        activeAspectRatio
      );
      frozenWarpedImageDataRef.current = warpedImgData;
      setFrozenCapture({ imageUrl: dataUrl, capturedAt });

      // Perform immediate on-device 64-square visual analysis to update the second digital board without spending cloud quota
      const localVisualMatch = warpedImgData
        ? matchBoardFromWarpedRgba(warpedImgData, config.orientation, chessRef.current.fen())
        : null;

      let matchedFen: string | null = null;
      let detectedMove: { from?: string; to?: string; san: string; uci: string } | null = null;
      let flippedForBlack = config.orientation === 'black';

      if (localVisualMatch) {
        try {
          const canonicalFen = new Chess(localVisualMatch.fen).fen();
          const applied = applyCustomFen(canonicalFen, true);
          if (applied) {
            matchedFen = canonicalFen;
            detectedMove = localVisualMatch.detectedMove;
            flippedForBlack = localVisualMatch.flippedForBlack;

            if (detectedMove?.from && detectedMove?.to) {
              setLastMove({
                from: detectedMove.from,
                to: detectedMove.to,
                san: detectedMove.san,
                uci: detectedMove.uci,
                source: 'vision',
                detectedAt: Date.now(),
              });
              setMoveHistory([
                {
                  ply: chessRef.current.history().length || 1,
                  san: detectedMove.san,
                  uci: detectedMove.uci,
                  fen: canonicalFen,
                  source: 'vision',
                  timestamp: capturedAt,
                },
              ]);
            }

            const turnLabel = localVisualMatch.turn === 'b' ? t.blackName : t.whiteName;
            setLastDetectedInfo(
              t.localVisualMatchedSummary(
                localVisualMatch.confidence,
                turnLabel,
                detectedMove?.san ?? null
              )
            );
          }
        } catch {
          matchedFen = null;
        }
      }

      if (!matchedFen) {
        setLastDetectedInfo(t.capturedReadyBadge);
      }

      setCapturedPreview({
        imageUrl: dataUrl,
        capturedAt,
        orientation: config.orientation,
        flippedForBlack,
        detectedOpponentMove: detectedMove,
        bestMoveSan: null,
        bestMoveUci: null,
        evaluationLabel: null,
        fen: matchedFen ?? chessRef.current.fen(),
      });

      if (moveSoundEnabled) {
        playMoveTapSound(false);
      }

      if (matchedFen) {
        const uciResult = await runStockfishAnalysis(matchedFen, searchDepth, detectedMove);
        if (uciResult) {
          setCapturedPreview({
            imageUrl: dataUrl,
            capturedAt,
            orientation: config.orientation,
            flippedForBlack,
            detectedOpponentMove: detectedMove,
            bestMoveSan: uciResult.bestMoveSan ?? null,
            bestMoveUci: uciResult.bestMove ?? null,
            evaluationLabel: uciResult.evaluationLabel ?? null,
            fen: matchedFen,
          });
        }
      }
    } catch (err) {
      const msg =
        err instanceof Error
          ? err.message
          : typeof err === 'object' && err !== null && 'message' in err
          ? String((err as { message?: unknown }).message ?? '')
          : typeof err === 'string'
          ? err
          : '';
      setScanError(msg || t.roiCaptureError);
    } finally {
      isCapturingFrameRef.current = false;
      setIsCapturingFrame(false);
    }
  }, [
    applyCustomFen,
    config,
    isCameraReady,
    meta.locale,
    moveSoundEnabled,
    presetStepIndex,
    resolveActiveSourceFrame,
    roi,
    runStockfishAnalysis,
    searchDepth,
    source,
    stageAspectState.ratio,
    startCameraStream,
    t,
    viewMode,
    virtualLastMove,
    waitForReadyVideoFrame,
  ]);

  const handleScanBoardFen = useCallback(
    async (isAuto = false) => {
      if (isScanningFenRef.current) return;
      if (!isAuto) {
        unlockAudioContext();
      }
      setScanError(null);
      const pipeline = pipelineRef.current;
      if (!pipeline) return;

      let dataUrl: string | null = null;
      let capturedAt: string;
      let warpedImgData: ImageData | null = null;

      if (!isAuto && frozenCapture?.imageUrl) {
        dataUrl = frozenCapture.imageUrl;
        capturedAt = frozenCapture.capturedAt;
        warpedImgData = frozenWarpedImageDataRef.current;
        frozenWarpedImageDataRef.current = null;
        setFrozenCapture(null);
      } else {
        const { srcElem, srcW, srcH } = resolveActiveSourceFrame();
        if (!srcElem || srcW === 0 || srcH === 0) {
          if (!isAuto) setScanError(t.noActiveFrameError);
          return;
        }

        if (!isAuto) {
          const processRes = pipeline.processFrame(
            srcElem,
            srcW,
            srcH,
            roi,
            config,
            viewMode,
            processedCanvasRef.current,
            chessRef.current.fen(),
            false,
            stageAspectState.ratio
          );
          setTelemetry(processRes.telemetry);
          setSquareMetrics(processRes.squareMetrics);
          setSquareCoordinates(processRes.squareCoordinates);
          setMaxDelta(processRes.maxDelta);
        }

        warpedImgData = pipeline.captureWarpedRoiImageData(
          srcElem,
          srcW,
          srcH,
          roi,
          512,
          stageAspectState.ratio
        );

        // Capture raw screen-space ROI (bottom half = player area; Black flip happens programmatically on the 8x8 matrix)
        dataUrl = pipeline.captureRoiDataUrl(
          srcElem,
          srcW,
          srcH,
          roi,
          config.orientation,
          960,
          true,
          stageAspectState.ratio
        );
        if (!dataUrl) {
          if (!isAuto) setScanError(t.roiCaptureError);
          return;
        }

        capturedAt = new Date().toLocaleTimeString(meta.locale, {
          hour12: false,
          hour: '2-digit',
          minute: '2-digit',
          second: '2-digit',
        });
      }

      // Run client-side 64-square pixel visual matching immediately (guides AI + provides exact offline fallback)
      const localVisualMatch = warpedImgData
        ? matchBoardFromWarpedRgba(warpedImgData, config.orientation, chessRef.current.fen())
        : null;

      if (!isAuto) {
        setCapturedPreview({
          imageUrl: dataUrl,
          capturedAt,
          orientation: config.orientation,
          flippedForBlack: config.orientation === 'black',
          detectedOpponentMove: null,
          bestMoveSan: null,
          bestMoveUci: null,
          evaluationLabel: null,
          fen: chessRef.current.fen(),
        });
      }

      const applyResolvedScanResult = async (
        canonicalFen: string,
        resolvedTurn: 'w' | 'b',
        flippedForBlack: boolean,
        detectedOpponentMove: { from?: string; to?: string; san: string; uci: string } | null,
        summaryText: string
      ) => {
        const nextPlacement = canonicalFen.split(' ')[0];
        const currentPlacement = chessRef.current.fen().split(' ')[0];
        const placementChanged = nextPlacement !== currentPlacement;

        if (isAuto && !placementChanged) {
          return;
        }

        const applied = applyCustomFen(canonicalFen, true);
        if (!applied) {
          throw new Error(t.illegalBoardPosition);
        }

        if (detectedOpponentMove?.from && detectedOpponentMove?.to) {
          setLastMove({
            from: detectedOpponentMove.from,
            to: detectedOpponentMove.to,
            san: detectedOpponentMove.san,
            uci: detectedOpponentMove.uci,
            source: 'vision',
            detectedAt: Date.now(),
          });
        }

        if (moveSoundEnabled) {
          playMoveTapSound(false);
        }

        setLastDetectedInfo(summaryText);

        const uciResult = await runStockfishAnalysis(
          canonicalFen,
          searchDepth,
          detectedOpponentMove
        );

        setCapturedPreview({
          imageUrl: dataUrl,
          capturedAt,
          orientation: config.orientation,
          flippedForBlack,
          detectedOpponentMove,
          bestMoveSan: uciResult?.bestMoveSan ?? null,
          bestMoveUci: uciResult?.bestMove ?? null,
          evaluationLabel: uciResult?.evaluationLabel ?? null,
          fen: canonicalFen,
        });
        void resolvedTurn;
      };

      const boardFenUrl = resolveVisionSnapshotUrl(visionApiUrl, externalServerUrl);
      if (!isOnline || !boardFenUrl) {
        if (localVisualMatch) {
          try {
            const canonicalFen = new Chess(localVisualMatch.fen).fen();
            const turnLabel = localVisualMatch.turn === 'b' ? t.blackName : t.whiteName;
            await applyResolvedScanResult(
              canonicalFen,
              localVisualMatch.turn,
              localVisualMatch.flippedForBlack,
              localVisualMatch.detectedMove,
              t.localVisualMatchedSummary(
                localVisualMatch.confidence,
                turnLabel,
                localVisualMatch.detectedMove?.san ?? null
              )
            );
            return;
          } catch {
            // Fall through to cloud required message if invalid
          }
        }
        setScanError(t.aiScanCloudRequired);
        return;
      }

      isScanningFenRef.current = true;
      setIsScanningFen(true);
      try {
        const authHeaders = await getAuthorizedClientHeaders(externalServerUrl, externalServerId);
        const res = await fetch(boardFenUrl, {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            ...authHeaders,
          },
          body: JSON.stringify({
            imageBase64: dataUrl,
            mimeType: 'image/jpeg',
            playerColor: config.orientation,
            currentFen: chessRef.current.fen(),
            visualHintRows: localVisualMatch?.visualHintRows,
          }),
        });
        const data = await parseJsonResponse<{
          fen?: string;
          boardFen?: string;
          ranks?: string[];
          turn?: 'w' | 'b';
          screenMatrix?: BoardMatrix8x8;
          boardMatrix?: BoardMatrix8x8;
          flippedForBlack?: boolean;
        }>(res, t.aiScanReadFailed, t);

        let resolvedFen = (data.fen ?? data.boardFen ?? '').trim();
        let resolvedTurn: 'w' | 'b' =
          data.turn === 'b' ? 'b' : data.turn === 'w' ? 'w' : config.orientation === 'black' ? 'b' : 'w';
        let flippedForBlack = config.orientation === 'black';
        let detectedOpponentMove: { from?: string; to?: string; san: string; uci: string } | null = null;
        let visualAgreementPct: number | null = null;

        let candidateMatrix: BoardMatrix8x8 | null = null;
        if (Array.isArray(data.screenMatrix) && data.screenMatrix.length === 8) {
          candidateMatrix = data.screenMatrix;
        } else if (Array.isArray(data.boardMatrix) && data.boardMatrix.length === 8) {
          candidateMatrix = data.boardMatrix;
        } else if (Array.isArray(data.ranks) && data.ranks.length === 8) {
          candidateMatrix = rowsToBoardMatrix(data.ranks);
        }

        if (candidateMatrix) {
          const verified = verifyAiMatrixWithVisuals(
            candidateMatrix,
            localVisualMatch,
            config.orientation,
            chessRef.current.fen()
          );
          resolvedFen = verified.fen;
          resolvedTurn = verified.turn;
          flippedForBlack = verified.flippedForBlack;
          visualAgreementPct = verified.visualAgreementPct;
          if (verified.detectedOpponentMove) {
            detectedOpponentMove = verified.detectedOpponentMove;
          }
        } else if (resolvedFen) {
          const fenFields = resolvedFen.split(/\s+/);
          if (fenFields.length === 1) {
            resolvedFen = `${fenFields[0]} ${resolvedTurn} - - 0 1`;
          } else if (fenFields.length < 4) {
            resolvedFen = `${fenFields[0]} ${fenFields[1] ?? resolvedTurn} ${fenFields[2] ?? '-'} - 0 1`;
          }
          // Preserve unused import cleanly for strict TS
          void analyzeBoardMatrixPerspective;
        }

        if (!resolvedFen) {
          throw new Error(t.aiScanReadFailed);
        }

        let canonicalFen: string;
        try {
          canonicalFen = new Chess(resolvedFen).fen();
        } catch {
          throw new Error(t.illegalBoardPosition);
        }

        const turnLabel = resolvedTurn === 'b' ? t.blackName : t.whiteName;
        const perspectiveLabel = flippedForBlack ? t.perspectiveBlackFlipped : t.perspectiveWhiteBottom;
        const summary =
          visualAgreementPct !== null
            ? t.hybridVisualMatchedSummary(
                visualAgreementPct,
                turnLabel,
                detectedOpponentMove?.san ?? null
              )
            : t.scanReadSummary(
                perspectiveLabel,
                detectedOpponentMove?.san ?? null,
                turnLabel
              );

        await applyResolvedScanResult(
          canonicalFen,
          resolvedTurn,
          flippedForBlack,
          detectedOpponentMove,
          summary
        );
      } catch (err) {
        if (localVisualMatch) {
          try {
            const canonicalFen = new Chess(localVisualMatch.fen).fen();
            const turnLabel = localVisualMatch.turn === 'b' ? t.blackName : t.whiteName;
            await applyResolvedScanResult(
              canonicalFen,
              localVisualMatch.turn,
              localVisualMatch.flippedForBlack,
              localVisualMatch.detectedMove,
              t.localVisualMatchedSummary(
                localVisualMatch.confidence,
                turnLabel,
                localVisualMatch.detectedMove?.san ?? null
              )
            );
            return;
          } catch {
            // Fall through to showing error if local match was also invalid
          }
        }
        if (!isAuto) {
          setScanError(err instanceof Error ? err.message : t.aiScanGenericFailed);
        }
      } finally {
        isScanningFenRef.current = false;
        setIsScanningFen(false);
      }
    },
    [
      applyCustomFen,
      config,
      externalServerId,
      externalServerUrl,
      frozenCapture,
      isOnline,
      meta.locale,
      moveSoundEnabled,
      resolveActiveSourceFrame,
      roi,
      runStockfishAnalysis,
      searchDepth,
      stageAspectState.ratio,
      t,
      viewMode,
      visionApiUrl,
    ]
  );

  // Re-process static uploaded image only when image, ROI, config, or viewMode changes
  useEffect(() => {
    if (source !== 'image' || uploadedImageTick === 0) return;
    const img = uploadedImgRef.current;
    const pipeline = pipelineRef.current;
    if (!img || !img.complete || img.naturalWidth === 0 || !pipeline) return;

    const res = pipeline.processFrame(
      img,
      img.naturalWidth,
      img.naturalHeight,
      roi,
      config,
      viewMode,
      processedCanvasRef.current,
      chessRef.current.fen(),
      false,
      stageAspectState.ratio
    );
    setTelemetry(res.telemetry);
    setSquareMetrics(res.squareMetrics);
    setSquareCoordinates(res.squareCoordinates);
    setMaxDelta(res.maxDelta);
  }, [source, uploadedImageTick, roi, config, viewMode, stageAspectState.ratio]);

  const handleUploadImageFile = (file: File) => {
    stopMediaTracks();
    setScanError(null);
    setFrozenCapture(null);
    frozenWarpedImageDataRef.current = null;
    setSource('image');
    setIsCameraReady(false);
    const reader = new FileReader();
    reader.onerror = () => {
      setScanError(t.roiCaptureError);
    };
    reader.onload = () => {
      if (uploadedImgRef.current && typeof reader.result === 'string') {
        const img = uploadedImgRef.current;
        img.onerror = () => {
          setScanError(t.roiCaptureError);
        };
        img.onload = () => {
          const pipeline = pipelineRef.current;
          if (img.naturalWidth > 0 && img.naturalHeight > 0) {
            const nextAspect = resolveStageAspectBucket(img.naturalWidth, img.naturalHeight);
            setStageAspectState(nextAspect);
            setRoi(computeFitRoi(img.naturalWidth, img.naturalHeight, nextAspect.ratio, 0.96));
          }
          pipeline?.resetBaseline();
          setUploadedImageTick((tick) => tick + 1);
          setLastDetectedInfo(t.manualModeStatus);
        };
        img.src = reader.result;
      }
    };
    reader.readAsDataURL(file);
  };

  const handleClearAppCache = useCallback(async () => {
    setIsClearingCache(true);
    setCacheNotice(null);
    let clearedCount = 0;

    try {
      if ('caches' in globalThis && typeof globalThis.caches?.keys === 'function') {
        const keys = await globalThis.caches.keys();
        for (const key of keys) {
          const deleted = await globalThis.caches.delete(key);
          if (deleted) clearedCount++;
        }
      }

      if ('serviceWorker' in navigator && typeof navigator.serviceWorker?.getRegistrations === 'function') {
        const regs = await navigator.serviceWorker.getRegistrations();
        for (const reg of regs) {
          const ok = await reg.unregister();
          if (ok) clearedCount++;
        }
      }

      try {
        const savedSolved = globalThis.localStorage?.getItem(SOLVED_PUZZLES_STORAGE_KEY);
        const savedCurrentPuzzle = globalThis.localStorage?.getItem(CURRENT_PUZZLE_STORAGE_KEY);
        globalThis.localStorage?.clear();
        globalThis.sessionStorage?.clear();
        saveStoredLanguage(language);
        if (externalServerUrl) {
          saveExternalServerUrl(externalServerUrl);
        }
        if (externalServerId) {
          saveExternalServerId(externalServerId);
        }
        if (visionApiUrl) {
          saveVisionApiUrl(visionApiUrl);
        }
        if (savedSolved) {
          globalThis.localStorage?.setItem(SOLVED_PUZZLES_STORAGE_KEY, savedSolved);
        }
        if (savedCurrentPuzzle) {
          globalThis.localStorage?.setItem(CURRENT_PUZZLE_STORAGE_KEY, savedCurrentPuzzle);
        }
      } catch {
        // ignore restricted storage contexts
      }

      if (typeof globalThis.indexedDB?.databases === 'function') {
        try {
          const dbs = await globalThis.indexedDB.databases();
          for (const db of dbs) {
            if (db.name) {
              globalThis.indexedDB.deleteDatabase(db.name);
              clearedCount++;
            }
          }
        } catch {
          // ignore indexedDB enumeration errors
        }
      }

      // Reset in-memory vision buffers, cached Stockfish WASM worker & transient previews
      pipelineRef.current?.resetBaseline();
      localStockfishEngine.clearCache();
      setLocalEngineVerify(null);
      setTelemetryHistory([]);
      setCapturedPreview(null);
      setScanError(null);
      setVoiceError(null);
      setAnalysisError(null);
      stopAudioPlayback();

      setCacheNotice(
        clearedCount > 0 ? t.cacheClearedCount(clearedCount) : t.cacheClearedSuccess
      );
      void handleVerifyLocalEngine();
      void runStockfishAnalysis(chessRef.current.fen(), searchDepth, null);
    } catch {
      setCacheNotice(t.cacheClearedSuccess);
    } finally {
      setIsClearingCache(false);
      globalThis.setTimeout(() => {
        setCacheNotice(null);
      }, 4000);
    }
  }, [
    externalServerId,
    externalServerUrl,
    handleVerifyLocalEngine,
    language,
    runStockfishAnalysis,
    searchDepth,
    stopAudioPlayback,
    t,
    visionApiUrl,
  ]);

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

      {/* Main Workspace Container (offset below empty fixed black top bar) */}
      <main
        className={`relative z-10 flex-1 w-full mx-auto px-2 sm:px-6 pt-16 sm:pt-18 pb-4 sm:pb-6 space-y-4 sm:space-y-6 ${
          activeWorkspaceTab === 'online' ||
          activeWorkspaceTab === 'analyzer' ||
          activeWorkspaceTab === 'coach'
            ? 'max-w-[1720px]'
            : 'max-w-[1440px]'
        }`}
      >
        {/* Unified Brand, Control & Protection Bar Directly Below Empty Black Top Bar */}
        <section
          aria-label={t.tabAnalyzer}
          className="relative z-20 rounded-2xl border border-slate-400/35 bg-[#0D1119]/35 backdrop-blur-md shadow-xl p-3 sm:p-4 space-y-3"
        >
          {/* Row 1: Logo & App Name + Primary Broadcast & Live Monitoring Controls */}
          <div className="flex flex-wrap items-center justify-between gap-3 sm:gap-6">
            <a
              href="#vision-stage"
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

            <div className="shrink-0 flex flex-wrap items-center gap-2">
              <FloatingBroadcastControl
                externalServerUrl={externalServerUrl}
                externalServerId={externalServerId}
                sceneSnapshot={{
                  fen,
                  orientation: config.orientation,
                  lastMove: lastMove ? { from: lastMove.from, to: lastMove.to } : null,
                  bestMoveLabel: analysis?.bestMoveSan || analysis?.bestMove || null,
                  evalLabel: analysis?.evaluationLabel || null,
                  activeTab: activeWorkspaceTab,
                  source,
                  viewMode,
                  isStreaming: false,
                  videoEl: videoRef.current,
                  processedCanvas: processedCanvasRef.current,
                  virtualCanvas: virtualCanvasRef.current,
                }}
              />
            </div>
          </div>

          {/* Row 2: Protection, Language, Cache Controls + Quick Navigation & Stream Metadata */}
          <div className="pt-2.5 border-t border-slate-800/80 flex flex-wrap items-center justify-between gap-2.5 sm:gap-4">
            {/* Protection & App Controls */}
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

              {firebaseUser ? (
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
              ) : (
                <button
                  type="button"
                  disabled={!authReady || authBusy}
                  onClick={() => setShowHeaderAuthModal(true)}
                  className="inline-flex items-center gap-1.5 px-2.5 py-1.5 sm:px-3 sm:py-2 text-[11px] sm:text-xs font-semibold text-slate-200 bg-slate-900/90 hover:bg-slate-800 border border-slate-700/80 disabled:opacity-50 disabled:pointer-events-none rounded-lg transition-all duration-150 whitespace-nowrap shrink-0 cursor-pointer"
                >
                  <LogIn className="w-3.5 h-3.5 text-cyan-300 shrink-0" />
                  <span>
                    {language === 'ar'
                      ? 'تسجيل الدخول'
                      : language === 'fr'
                      ? 'Connexion'
                      : language === 'ru'
                      ? 'Войти'
                      : language === 'zh'
                      ? '登录'
                      : 'Sign In'}
                  </span>
                </button>
              )}
            </div>

            {/* Quick Section Links & Telemetry Readout */}
            <div className="flex flex-wrap items-center gap-3 sm:gap-5 text-xs sm:text-sm text-slate-300">
              <nav className="hidden md:flex items-center gap-5 font-medium">
                <a
                  href="#vision-stage"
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
                  <span>{t.navVision}</span>
                </a>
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

              <div className="flex flex-wrap items-center gap-2 text-[11px] sm:text-xs text-slate-200">
                <span className="font-mono font-semibold tabular-nums text-cyan-200">
                  {t.manualModeStatus}
                </span>
                <span aria-hidden="true" className="text-slate-600">·</span>
                <span className="font-mono font-semibold tabular-nums text-white" dir="ltr">
                  {config.resolution}px
                </span>
                <span aria-hidden="true" className="text-slate-600">·</span>
                <span className="font-mono font-semibold tabular-nums text-white" dir="ltr">
                  {t.depthShort} {searchDepth}
                </span>
              </div>
            </div>
          </div>

          {/* Row 2: Workspace Mode Tabs */}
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
                <Eye className="w-3.5 h-3.5 sm:w-4 sm:h-4 shrink-0" />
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

        {/* Intro Strip */}
        <section className="relative z-10 p-4 sm:p-5 rounded-2xl border border-slate-400/35 bg-[#111827]/30 backdrop-blur-md shadow-xl">
          <div className="max-w-3xl">
            <h1 className="text-lg sm:text-3xl font-bold text-white leading-snug tracking-tight text-balance">
              {t.heroTitle}
            </h1>
            <p className="mt-1 sm:mt-1.5 text-xs sm:text-base text-slate-100 leading-relaxed">
              {t.heroSubtitleBefore}
              <span className="font-mono font-bold text-white">8×8</span>
              {t.heroSubtitleAfter}
            </p>
          </div>
        </section>

        {/* Clean Image Box with Integrated Translucent Green "إلعب مباشرة" Rectangle at Bottom */}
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
                className="inline-flex items-center justify-center gap-2 min-w-[200px] sm:min-w-[240px] px-7 sm:px-9 py-2.5 sm:py-3 rounded-xl bg-emerald-500/35 hover:bg-emerald-500/55 active:scale-[0.985] backdrop-blur-md text-white border border-emerald-300/65 shadow-[0_8px_24px_-6px_rgba(16,185,129,0.45)] font-bold text-sm sm:text-base tracking-wide transition-all duration-150 cursor-pointer focus:outline-none focus-visible:ring-2 focus-visible:ring-emerald-300"
              >
                <Swords className="w-4 h-4 sm:w-5 sm:h-5 shrink-0" />
                <span>إلعب مباشرة</span>
              </button>
            </div>
          </div>
        </div>

        {activeWorkspaceTab === 'coach' && <InteractiveCoachTab />}

        {activeWorkspaceTab === 'puzzles' && <PuzzlesTab />}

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
        {/* Primary 3-Zone Workspace Grid */}
        <div className="grid grid-cols-1 xl:grid-cols-12 gap-3.5 sm:gap-5 items-start">
          {/* Column 1: Live OpenCV Vision Capture Stage */}
          <div
            id="vision-stage"
            className={isExpandedVisionFrame ? 'xl:col-span-12' : 'xl:col-span-5'}
          >
            <LiveVisionStage
              source={source}
              isCameraReady={isCameraReady}
              viewMode={viewMode}
              roi={roi}
              orientation={config.orientation}
              fen={fen}
              analysis={analysis}
              isAnalyzing={isAnalyzing}
              squareCoordinates={squareCoordinates}
              telemetry={telemetry}
              lastDetectedInfo={lastDetectedInfo}
              errorMsg={streamError}
              videoRef={videoRef}
              virtualCanvasRef={virtualCanvasRef}
              uploadedImgRef={uploadedImgRef}
              processedCanvasRef={processedCanvasRef}
              selectedPresetId={selectedPresetId}
              presetStepIndex={presetStepIndex}
              simulateLightingNoise={simulateLightingNoise}
              viewportAspectBucket={stageAspectState.bucket}
              isExpandedFrame={isExpandedVisionFrame}
              onSelectSource={handleSelectSource}
              onChangeViewMode={setViewMode}
              onUpdateRoi={setRoi}
              onResetRoi={() => {
                if (source === 'virtual') {
                  setRoi(DEFAULT_VIRTUAL_ROI);
                } else if (
                  source === 'camera' &&
                  videoRef.current &&
                  videoRef.current.videoWidth > 0
                ) {
                  setRoi(
                    computeFitRoi(
                      videoRef.current.videoWidth,
                      videoRef.current.videoHeight,
                      stageAspectState.ratio,
                      0.96
                    )
                  );
                } else if (
                  source === 'image' &&
                  uploadedImgRef.current &&
                  uploadedImgRef.current.naturalWidth > 0
                ) {
                  setRoi(
                    computeFitRoi(
                      uploadedImgRef.current.naturalWidth,
                      uploadedImgRef.current.naturalHeight,
                      stageAspectState.ratio,
                      0.96
                    )
                  );
                } else {
                  setRoi([
                    { x: 0.04, y: 0.04 },
                    { x: 0.96, y: 0.04 },
                    { x: 0.96, y: 0.96 },
                    { x: 0.04, y: 0.96 },
                  ]);
                }
                pipelineRef.current?.captureBaselineNextFrame();
              }}
              onExpandFullRoi={() => {
                if (source === 'virtual') {
                  setRoi(DEFAULT_VIRTUAL_ROI);
                } else if (
                  source === 'camera' &&
                  videoRef.current &&
                  videoRef.current.videoWidth > 0
                ) {
                  setRoi(
                    computeFullRenderedRoi(
                      videoRef.current.videoWidth,
                      videoRef.current.videoHeight,
                      stageAspectState.ratio,
                      0.99
                    )
                  );
                } else if (
                  source === 'image' &&
                  uploadedImgRef.current &&
                  uploadedImgRef.current.naturalWidth > 0
                ) {
                  setRoi(
                    computeFullRenderedRoi(
                      uploadedImgRef.current.naturalWidth,
                      uploadedImgRef.current.naturalHeight,
                      stageAspectState.ratio,
                      0.99
                    )
                  );
                } else {
                  setRoi([
                    { x: 0.01, y: 0.01 },
                    { x: 0.99, y: 0.01 },
                    { x: 0.99, y: 0.99 },
                    { x: 0.01, y: 0.99 },
                  ]);
                }
                pipelineRef.current?.captureBaselineNextFrame();
              }}
              onToggleExpandFrame={() => setIsExpandedVisionFrame((v) => !v)}
              onUploadImageFile={handleUploadImageFile}
              onSelectPreset={handleSelectPreset}
              onStepVirtualMove={handleStepVirtualMove}
              onResetVirtualGame={handleResetAll}
              onToggleLightingNoise={() => {
                virtualTouchedRef.current = true;
                setSimulateLightingNoise((v) => !v);
              }}
              moveSoundEnabled={moveSoundEnabled}
              onToggleMoveSound={() => {
                unlockAudioContext();
                setMoveSoundEnabled((v) => !v);
              }}
              isScanningFen={isScanningFen}
              isCapturingFrame={isCapturingFrame}
              scanError={scanError}
              frozenCapture={frozenCapture}
              onCaptureFrame={() => void handleCaptureFrame()}
              onClearFrozenCapture={() => {
                frozenWarpedImageDataRef.current = null;
                setFrozenCapture(null);
              }}
              onScanBoardFen={() => void handleScanBoardFen()}
              onApplyBestMove={(uci) => commitSynchronizedMove(uci, 'manual')}
            />
          </div>

          {/* Column 2: Synchronized Digital Board + Capture Preview & UCI Best Move Panel Underneath */}
          <div
            id="board-stage"
            className={`${isExpandedVisionFrame ? 'xl:col-span-6' : 'xl:col-span-4'} space-y-3.5 sm:space-y-5`}
          >
            <DigitalBoard
              fen={fen}
              orientation={config.orientation}
              lastMove={lastMove}
              analysis={analysis}
              isAnalyzing={isAnalyzing}
              onManualMove={(from, to, promotion) =>
                commitSynchronizedMove(`${from}${to}${promotion ?? ''}`, 'manual')
              }
              onApplyBestMove={(uci) => commitSynchronizedMove(uci, 'manual')}
              onFlipOrientation={() => {
                pipelineRef.current?.captureBaselineNextFrame();
                setConfig((prev) => ({
                  ...prev,
                  orientation: prev.orientation === 'white' ? 'black' : 'white',
                }));
              }}
              onUndoMove={handleUndoMove}
              onResetBoard={handleResetAll}
              onToggleTurn={handleToggleTurn}
              onApplyFen={applyCustomFen}
              canUndo={moveHistory.length > 0}
            />

            <CapturePreviewPanel
              scanError={scanError}
              visionApiUrl={visionApiUrl}
              resolvedVisionEndpoint={resolvedVisionEndpoint}
              onSaveVisionApiUrl={handleSaveVisionApiUrl}
              orientation={config.orientation}
              onChangeOrientation={(nextOrientation) => {
                pipelineRef.current?.captureBaselineNextFrame();
                setConfig((prev) => ({ ...prev, orientation: nextOrientation }));
              }}
              capturedPreview={capturedPreview}
              isAnalyzingBestMove={isAnalyzing}
              onClearCapturedPreview={() => setCapturedPreview(null)}
              onApplyBestMoveFromPreview={(uci) => {
                commitSynchronizedMove(uci, 'manual');
              }}
            />
          </div>

          {/* Column 3: Stockfish UCI Engine + Gemini Voice Coach + Move History */}
          <div className={isExpandedVisionFrame ? 'xl:col-span-6' : 'xl:col-span-3'}>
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
              onApplyPvMove={(uci) => commitSynchronizedMove(uci, 'manual')}
            />
          </div>
        </div>

        {/* Full-Width Resource vs. Accuracy Trade-off Profiler */}
        <div id="profiler-stage">
          <ResourceTradeoffConsole
            config={config}
            telemetry={telemetry}
            telemetryHistory={telemetryHistory}
            squareMetrics={squareMetrics}
            maxDelta={maxDelta}
            playerElo={playerElo}
            autoDepthByElo={autoDepthByElo}
            effectiveDepth={searchDepth}
            onChangeConfig={(patch) => setConfig((prev) => ({ ...prev, ...patch }))}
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
          externalServerUrl={externalServerUrl}
          externalServerId={externalServerId}
          onClose={() => setShowHeaderAuthModal(false)}
        />
      )}
    </div>
  );
}
