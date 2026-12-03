/**
 * @author Hemza Harigui
 * @fingerprint HH-CVSU-2026
 */
import { useEffect, useRef, useState } from 'react';
import {
  Check,
  Eye,
  EyeOff,
  Loader2,
  Monitor,
  Radio,
  Server,
  SlidersHorizontal,
  Square,
  Tv,
  X,
} from 'lucide-react';
import { useLanguage } from '../i18n/LanguageContext.tsx';
import type { SupportedLanguage } from '../i18n/translations.ts';
import {
  RTMP_PLATFORMS,
  RTMP_PLATFORM_ORDER,
  VIDEO_RESOLUTION_ORDER,
  VIDEO_RESOLUTION_PRESETS,
  type BroadcastCaptureSource,
  type BroadcastLifecycleState,
  type BroadcastTelemetry,
  type PlatformRelayStatus,
  type RtmpPlatformId,
  type RtmpTargetConfig,
  type StreamRelayCapabilities,
  type VideoResolutionId,
} from '../types/broadcast.ts';
import {
  MultiRtmpRelaySession,
  fetchStreamRelayCapabilities,
  type LiveBroadcastSceneSnapshot,
} from '../utils/rtmpStreamer.ts';

interface BroadcastCopy {
  goLiveBtn: string;
  liveActiveBtn: string;
  connectingBtn: string;
  settingsTooltip: string;
  studioTitle: string;
  studioSubtitle: string;
  resolutionLabel: string;
  captureSourceLabel: string;
  sourceCanvas: string;
  sourceScreen: string;
  relayServerLabel: string;
  relayBuiltInPlaceholder: string;
  relayReadyBadge: string;
  relayMissingFfmpegBadge: string;
  platformsLabel: string;
  ingestUrlPlaceholder: string;
  streamKeyPlaceholder: string;
  memoryOnlyNote: string;
  startStreamAction: string;
  stopStreamAction: string;
  activeStreamsLabel: string;
  statusStreaming: string;
  statusReady: string;
  statusError: string;
  noPlatformConfigured: string;
}

const BROADCAST_COPY: Record<SupportedLanguage, BroadcastCopy> = {
  ar: {
    goLiveBtn: 'بث RTMP',
    liveActiveBtn: 'يبث الآن',
    connectingBtn: 'جاري الربط...',
    settingsTooltip: 'إعدادات البث المتعدد والدقة',
    studioTitle: 'استوديو البث المتعدد (RTMP Relay)',
    studioSubtitle: 'إرسال تغذية موحدة عبر خادم وسيط إلى تيك توك وفيسبوك وتويتش ويوتيوب في وقت واحد.',
    resolutionLabel: 'دقة الفيديو',
    captureSourceLabel: 'مصدر البث',
    sourceCanvas: 'الرقعة المباشرة / الكاميرا',
    sourceScreen: 'مشاركة الشاشة / النافذة',
    relayServerLabel: 'عنوان الخادم الوسيط (اختياري)',
    relayBuiltInPlaceholder: 'افتراضي: الوسيط المدمج (/ws/rtmp-relay)',
    relayReadyBadge: 'FFmpeg جاهز على الوسيط',
    relayMissingFfmpegBadge: 'استخدم رابط وسيط خارجي أو فعّل FFmpeg',
    platformsLabel: 'منصات البث (RTMP)',
    ingestUrlPlaceholder: 'رابط RTMP / RTMPS',
    streamKeyPlaceholder: 'مفتاح البث (Stream Key)',
    memoryOnlyNote: 'تُحفظ مفاتيح البث في الذاكرة المؤقتة فقط ولا تُخزّن على القرص أو السحابة.',
    startStreamAction: 'تفعيل البث المتعدد',
    stopStreamAction: 'إيقاف البث',
    activeStreamsLabel: 'منصات نشطة',
    statusStreaming: 'يبث',
    statusReady: 'جاهز',
    statusError: 'تنبيه',
    noPlatformConfigured: 'فعّل منصة واحدة على الأقل وأدخل مفتاح البث للبدء.',
  },
  en: {
    goLiveBtn: 'RTMP Live',
    liveActiveBtn: 'Live Now',
    connectingBtn: 'Connecting...',
    settingsTooltip: 'Multi-RTMP & Resolution Settings',
    studioTitle: 'Multi-RTMP Relay Studio',
    studioSubtitle: 'Push one unified stream to TikTok, Facebook, Twitch, and YouTube simultaneously via relay server.',
    resolutionLabel: 'Video Resolution',
    captureSourceLabel: 'Capture Source',
    sourceCanvas: 'Live Board / Camera (Canvas)',
    sourceScreen: 'Screen / Tab Share',
    relayServerLabel: 'Intermediate Relay URL (Optional)',
    relayBuiltInPlaceholder: 'Default: Built-in relay (/ws/rtmp-relay)',
    relayReadyBadge: 'FFmpeg Relay Ready',
    relayMissingFfmpegBadge: 'Provide external relay URL or enable FFmpeg',
    platformsLabel: 'RTMP Destinations',
    ingestUrlPlaceholder: 'RTMP / RTMPS Ingest URL',
    streamKeyPlaceholder: 'Stream Key',
    memoryOnlyNote: 'Stream keys remain in volatile memory only and are never written to storage or cloud.',
    startStreamAction: 'Start Multi-RTMP Broadcast',
    stopStreamAction: 'Stop Broadcast',
    activeStreamsLabel: 'Active Targets',
    statusStreaming: 'Streaming',
    statusReady: 'Ready',
    statusError: 'Warning',
    noPlatformConfigured: 'Enable at least one platform and enter its Stream Key to start.',
  },
  fr: {
    goLiveBtn: 'Direct RTMP',
    liveActiveBtn: 'En direct',
    connectingBtn: 'Connexion...',
    settingsTooltip: 'Paramètres Multi-RTMP et résolution',
    studioTitle: 'Studio Multi-RTMP (Serveur Relais)',
    studioSubtitle: 'Diffusez simultanément vers TikTok, Facebook, Twitch et YouTube via un serveur relais.',
    resolutionLabel: 'Résolution vidéo',
    captureSourceLabel: 'Source vidéo',
    sourceCanvas: 'Échiquier / Caméra (Canvas)',
    sourceScreen: 'Partage d’écran / Onglet',
    relayServerLabel: 'URL du serveur relais (Optionnel)',
    relayBuiltInPlaceholder: 'Par défaut : relais intégré (/ws/rtmp-relay)',
    relayReadyBadge: 'Relais FFmpeg prêt',
    relayMissingFfmpegBadge: 'Utilisez un relais externe ou activez FFmpeg',
    platformsLabel: 'Plateformes RTMP',
    ingestUrlPlaceholder: 'URL RTMP / RTMPS',
    streamKeyPlaceholder: 'Clé de stream',
    memoryOnlyNote: 'Les clés restent uniquement en mémoire vive et ne sont jamais enregistrées.',
    startStreamAction: 'Activer le Direct Multi-RTMP',
    stopStreamAction: 'Arrêter le Direct',
    activeStreamsLabel: 'Flux actifs',
    statusStreaming: 'En cours',
    statusReady: 'Prêt',
    statusError: 'Alerte',
    noPlatformConfigured: 'Activez au moins une plateforme et saisissez sa clé de stream.',
  },
  ru: {
    goLiveBtn: 'RTMP Эфир',
    liveActiveBtn: 'В эфире',
    connectingBtn: 'Подключение...',
    settingsTooltip: 'Настройки Multi-RTMP и качества',
    studioTitle: 'Студия Multi-RTMP ретрансляции',
    studioSubtitle: 'Одновременная трансляция на TikTok, Facebook, Twitch и YouTube через промежуточный сервер.',
    resolutionLabel: 'Разрешение видео',
    captureSourceLabel: 'Источник захвата',
    sourceCanvas: 'Доска / Камера (Canvas)',
    sourceScreen: 'Захват экрана / вкладки',
    relayServerLabel: 'URL ретранслятора (необяз.)',
    relayBuiltInPlaceholder: 'По умолч.: встроенный (/ws/rtmp-relay)',
    relayReadyBadge: 'FFmpeg ретранслятор готов',
    relayMissingFfmpegBadge: 'Укажите внешний ретранслятор или FFmpeg',
    platformsLabel: 'Платформы RTMP',
    ingestUrlPlaceholder: 'RTMP / RTMPS URL',
    streamKeyPlaceholder: 'Ключ потока (Stream Key)',
    memoryOnlyNote: 'Ключи хранятся только в оперативной памяти и не записываются на диск.',
    startStreamAction: 'Запустить Multi-RTMP эфир',
    stopStreamAction: 'Остановить эфир',
    activeStreamsLabel: 'Активные цели',
    statusStreaming: 'Идёт эфир',
    statusReady: 'Готово',
    statusError: 'Ошибка',
    noPlatformConfigured: 'Включите хотя бы одну платформу и введите ключ потока.',
  },
  zh: {
    goLiveBtn: 'RTMP 推流',
    liveActiveBtn: '直播中',
    connectingBtn: '连接中...',
    settingsTooltip: '多平台推流与分辨率设置',
    studioTitle: '多平台 RTMP 中继推流控制台',
    studioSubtitle: '通过中继服务器同时向 TikTok、Facebook、Twitch 与 YouTube 推送统一直播画面。',
    resolutionLabel: '视频分辨率',
    captureSourceLabel: '采集源',
    sourceCanvas: '棋盘 / 摄像头画面 (Canvas)',
    sourceScreen: '屏幕 / 标签页共享',
    relayServerLabel: '中继服务器地址（可选）',
    relayBuiltInPlaceholder: '默认：内置中继 (/ws/rtmp-relay)',
    relayReadyBadge: 'FFmpeg 中继就绪',
    relayMissingFfmpegBadge: '请填写外部中继地址或启用 FFmpeg',
    platformsLabel: 'RTMP 推流平台',
    ingestUrlPlaceholder: 'RTMP / RTMPS 推流地址',
    streamKeyPlaceholder: '推流密钥 (Stream Key)',
    memoryOnlyNote: '推流密钥仅保留在内存会话中，绝不写入本地存储或云端。',
    startStreamAction: '启动多平台推流',
    stopStreamAction: '停止推流',
    activeStreamsLabel: '推流目标',
    statusStreaming: '推流中',
    statusReady: '就绪',
    statusError: '异常',
    noPlatformConfigured: '请至少启用一个平台并填写推流密钥。',
  },
};

function formatElapsed(sec: number): string {
  const m = Math.floor(sec / 60);
  const s = sec % 60;
  return `${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
}

function formatBytesCompact(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

export interface FloatingBroadcastControlProps {
  externalServerUrl: string;
  externalServerId: string;
  sceneSnapshot: LiveBroadcastSceneSnapshot;
}

export function FloatingBroadcastControl({
  externalServerUrl,
  externalServerId,
  sceneSnapshot,
}: FloatingBroadcastControlProps) {
  const { language } = useLanguage();
  const copy = BROADCAST_COPY[language] ?? BROADCAST_COPY.en;

  const [panelOpen, setPanelOpen] = useState<boolean>(false);
  const [resolution, setResolution] = useState<VideoResolutionId>('1080p');
  const [captureSource, setCaptureSource] = useState<BroadcastCaptureSource>('canvas');
  const [customRelayUrl, setCustomRelayUrl] = useState<string>(
    () => (import.meta.env?.VITE_RTMP_RELAY_URL as string | undefined) ?? ''
  );

  // Stream keys remain strictly ephemeral in React state (never stored in localStorage/Firestore)
  const [targets, setTargets] = useState<RtmpTargetConfig[]>(() =>
    RTMP_PLATFORM_ORDER.map((platform) => ({
      platform,
      enabled: platform === 'youtube' || platform === 'twitch',
      ingestUrl: RTMP_PLATFORMS[platform].defaultIngestUrl,
      streamKey: '',
    }))
  );
  const [revealedKeys, setRevealedKeys] = useState<Record<RtmpPlatformId, boolean>>({
    tiktok: false,
    facebook: false,
    twitch: false,
    youtube: false,
  });

  const [lifecycleState, setLifecycleState] = useState<BroadcastLifecycleState>('idle');
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [capabilities, setCapabilities] = useState<StreamRelayCapabilities | null>(null);
  const [telemetry, setTelemetry] = useState<BroadcastTelemetry>({
    bytesSent: 0,
    elapsedSeconds: 0,
    fps: 0,
    bitrateKbps: 0,
    activePlatforms: [],
  });
  const [platformStatuses, setPlatformStatuses] = useState<
    Record<RtmpPlatformId, PlatformRelayStatus>
  >({
    tiktok: { platform: 'tiktok', state: 'idle' },
    facebook: { platform: 'facebook', state: 'idle' },
    twitch: { platform: 'twitch', state: 'idle' },
    youtube: { platform: 'youtube', state: 'idle' },
  });

  const sceneRef = useRef<LiveBroadcastSceneSnapshot>(sceneSnapshot);
  sceneRef.current = sceneSnapshot;

  const streamerRef = useRef<MultiRtmpRelaySession | null>(null);
  if (!streamerRef.current) {
    streamerRef.current = new MultiRtmpRelaySession({
      onStateChange: (nextState, nextError) => {
        setLifecycleState(nextState);
        setErrorMsg(nextError ?? null);
      },
      onTelemetry: (nextTel) => setTelemetry(nextTel),
      onPlatformStatus: (nextStatuses) => setPlatformStatuses(nextStatuses),
    });
  }

  useEffect(() => {
    let cancelled = false;
    void fetchStreamRelayCapabilities(externalServerUrl, externalServerId).then((caps) => {
      if (!cancelled && caps) {
        setCapabilities(caps);
      }
    });
    return () => {
      cancelled = true;
    };
  }, [externalServerId, externalServerUrl]);

  useEffect(() => {
    return () => {
      streamerRef.current?.stop();
    };
  }, []);

  const enabledReadyTargets = targets.filter(
    (t) => t.enabled && t.ingestUrl.trim().length > 0 && t.streamKey.trim().length > 0
  );
  const isBroadcastActive = lifecycleState === 'live' || lifecycleState === 'connecting';

  const startBroadcast = async () => {
    setErrorMsg(null);
    if (enabledReadyTargets.length === 0) {
      setPanelOpen(true);
      setErrorMsg(copy.noPlatformConfigured);
      return;
    }
    await streamerRef.current?.start({
      resolution,
      captureSource,
      targets,
      customRelayUrl,
      externalServerUrl,
      externalServerId,
      sceneRef,
    });
  };

  const stopBroadcast = () => {
    streamerRef.current?.stop();
    setErrorMsg(null);
  };

  const handleFloatingToggle = () => {
    if (isBroadcastActive) {
      stopBroadcast();
      return;
    }
    if (enabledReadyTargets.length === 0) {
      setPanelOpen((v) => !v);
      return;
    }
    void startBroadcast();
  };

  const updateTarget = (platform: RtmpPlatformId, patch: Partial<RtmpTargetConfig>) => {
    setTargets((prev) =>
      prev.map((item) => (item.platform === platform ? { ...item, ...patch } : item))
    );
  };

  const preset = VIDEO_RESOLUTION_PRESETS[resolution];

  return (
    <div className="relative flex items-center shrink-0">
      {/* Floating Top Broadcast Capsule beside Top Controls (Red when stopped <-> Green when active) */}
      <div
        className={`inline-flex items-center rounded-lg p-0.5 border backdrop-blur-md shadow-md transition-colors duration-150 ${
          isBroadcastActive
            ? 'bg-emerald-950/75 border-emerald-400/70 shadow-emerald-500/20'
            : 'bg-rose-950/70 border-rose-500/60 shadow-rose-600/20'
        }`}
      >
        <button
          type="button"
          onClick={handleFloatingToggle}
          aria-pressed={isBroadcastActive}
          className={`inline-flex items-center gap-1 px-2 py-1 sm:px-2.5 sm:py-1 text-[11px] sm:text-xs font-bold rounded-md transition-colors duration-150 whitespace-nowrap cursor-pointer ${
            isBroadcastActive
              ? 'bg-emerald-500 hover:bg-emerald-400 text-slate-950'
              : 'bg-rose-600 hover:bg-rose-500 text-white'
          }`}
        >
          {lifecycleState === 'connecting' ? (
            <Loader2 className="w-3 h-3 animate-spin shrink-0" />
          ) : isBroadcastActive ? (
            <Square className="w-2.5 h-2.5 fill-current shrink-0" />
          ) : (
            <Radio className="w-3 h-3 shrink-0" />
          )}
          <span>
            {lifecycleState === 'connecting'
              ? copy.connectingBtn
              : lifecycleState === 'live'
              ? copy.liveActiveBtn
              : copy.goLiveBtn}
          </span>
          {lifecycleState === 'live' ? (
            <span className="font-mono text-[10px] tabular-nums opacity-90" dir="ltr">
              {formatElapsed(telemetry.elapsedSeconds)}
            </span>
          ) : (
            <span className="hidden sm:inline font-mono text-[10px] tabular-nums opacity-90" dir="ltr">
              {resolution}
            </span>
          )}
        </button>

        <button
          type="button"
          onClick={() => setPanelOpen((v) => !v)}
          title={copy.settingsTooltip}
          aria-label={copy.settingsTooltip}
          aria-expanded={panelOpen}
          className={`p-1 sm:px-1.5 sm:py-1 rounded-md transition-colors duration-150 cursor-pointer ${
            isBroadcastActive
              ? 'text-emerald-200 hover:bg-emerald-500/20'
              : 'text-rose-100 hover:bg-rose-500/25'
          }`}
        >
          <SlidersHorizontal className="w-3 h-3" />
        </button>
      </div>

      {/* Multi-RTMP Studio Popover / Drawer */}
      {panelOpen && (
        <>
          <div
            className="fixed inset-0 z-40 bg-slate-950/60 backdrop-blur-[2px]"
            onClick={() => setPanelOpen(false)}
            aria-hidden="true"
          />
          <div
            role="dialog"
            aria-label={copy.studioTitle}
            className="fixed sm:absolute top-16 sm:top-12 end-2.5 sm:end-0 z-50 w-[calc(100vw-1.25rem)] sm:w-[460px] max-h-[82vh] overflow-y-auto rounded-2xl border border-slate-700/80 bg-[#0D131F]/95 backdrop-blur-xl shadow-2xl p-4 space-y-4 text-slate-100"
          >
            {/* Header */}
            <div className="flex items-start justify-between gap-3">
              <div>
                <h2 className="text-sm sm:text-base font-bold text-white flex items-center gap-2">
                  <Tv className="w-4 h-4 text-emerald-400 shrink-0" />
                  <span>{copy.studioTitle}</span>
                </h2>
                <p className="mt-1 text-xs text-slate-300 leading-relaxed">{copy.studioSubtitle}</p>
              </div>
              <button
                type="button"
                onClick={() => setPanelOpen(false)}
                className="p-1.5 rounded-lg text-slate-400 hover:text-white hover:bg-slate-800 cursor-pointer"
                aria-label="Close"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            {/* Live Status Strip */}
            {lifecycleState === 'live' && (
              <div className="px-3 py-2 rounded-xl border border-emerald-500/40 bg-emerald-950/40 flex flex-wrap items-center justify-between gap-2 text-xs">
                <span className="inline-flex items-center gap-1.5 font-bold text-emerald-300">
                  <span className="w-2 h-2 rounded-full bg-emerald-400 animate-pulse" />
                  <span>{copy.liveActiveBtn}</span>
                </span>
                <div className="flex items-center gap-2 font-mono tabular-nums text-slate-200" dir="ltr">
                  <span>{formatElapsed(telemetry.elapsedSeconds)}</span>
                  <span className="text-slate-600">·</span>
                  <span>{telemetry.fps || preset.fps} fps</span>
                  <span className="text-slate-600">·</span>
                  <span>{Math.round(telemetry.bitrateKbps || preset.videoBps / 1000)} kbps</span>
                  <span className="text-slate-600">·</span>
                  <span>{formatBytesCompact(telemetry.bytesSent)}</span>
                </div>
              </div>
            )}

            {errorMsg && (
              <div className="px-3 py-2 rounded-xl border border-rose-500/50 bg-rose-950/50 text-xs text-rose-200 leading-relaxed">
                {errorMsg}
              </div>
            )}

            {/* Resolution Selector: 1080p, 720p, 480p, 360p */}
            <div className="space-y-1.5">
              <div className="flex items-center justify-between text-xs">
                <span className="font-semibold text-slate-200">{copy.resolutionLabel}</span>
                <span className="font-mono tabular-nums text-cyan-300" dir="ltr">
                  {preset.width}×{preset.height} · {Math.round(preset.videoBps / 1000)} kbps
                </span>
              </div>
              <div className="grid grid-cols-4 gap-1.5">
                {VIDEO_RESOLUTION_ORDER.map((resId) => {
                  const info = VIDEO_RESOLUTION_PRESETS[resId];
                  const selected = resolution === resId;
                  return (
                    <button
                      key={resId}
                      type="button"
                      disabled={isBroadcastActive}
                      onClick={() => setResolution(resId)}
                      dir="ltr"
                      className={`py-2 px-1.5 rounded-xl border text-center transition-colors duration-150 cursor-pointer disabled:opacity-60 ${
                        selected
                          ? 'bg-cyan-400 text-slate-950 border-cyan-300 font-bold'
                          : 'bg-slate-950/75 text-slate-200 border-slate-700/80 hover:bg-slate-800'
                      }`}
                    >
                      <div className="font-mono text-xs sm:text-sm font-bold tabular-nums">{info.shortLabel}</div>
                      <div className={`text-[10px] font-mono tabular-nums ${selected ? 'text-slate-900' : 'text-slate-400'}`}>
                        {Math.round(info.videoBps / 1000)}k
                      </div>
                    </button>
                  );
                })}
              </div>
            </div>

            {/* Capture Source */}
            <div className="space-y-1.5">
              <span className="block text-xs font-semibold text-slate-200">{copy.captureSourceLabel}</span>
              <div className="grid grid-cols-2 gap-2">
                <button
                  type="button"
                  disabled={isBroadcastActive}
                  onClick={() => setCaptureSource('canvas')}
                  className={`flex items-center justify-center gap-1.5 py-2 px-2.5 text-xs font-semibold rounded-xl border transition-colors duration-150 cursor-pointer disabled:opacity-60 ${
                    captureSource === 'canvas'
                      ? 'bg-cyan-400/20 text-cyan-200 border-cyan-400/70'
                      : 'bg-slate-950/75 text-slate-300 border-slate-700/80 hover:bg-slate-800'
                  }`}
                >
                  <Tv className="w-3.5 h-3.5 shrink-0" />
                  <span className="truncate">{copy.sourceCanvas}</span>
                </button>
                <button
                  type="button"
                  disabled={isBroadcastActive}
                  onClick={() => setCaptureSource('screen')}
                  className={`flex items-center justify-center gap-1.5 py-2 px-2.5 text-xs font-semibold rounded-xl border transition-colors duration-150 cursor-pointer disabled:opacity-60 ${
                    captureSource === 'screen'
                      ? 'bg-cyan-400/20 text-cyan-200 border-cyan-400/70'
                      : 'bg-slate-950/75 text-slate-300 border-slate-700/80 hover:bg-slate-800'
                  }`}
                >
                  <Monitor className="w-3.5 h-3.5 shrink-0" />
                  <span className="truncate">{copy.sourceScreen}</span>
                </button>
              </div>
            </div>

            {/* Intermediate Relay Server */}
            <div className="space-y-1.5">
              <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                <label className="font-semibold text-slate-200 flex items-center gap-1.5">
                  <Server className="w-3.5 h-3.5 text-cyan-300" />
                  <span>{copy.relayServerLabel}</span>
                </label>
                {capabilities && (
                  <span
                    className={`text-[11px] font-semibold ${
                      capabilities.ffmpegAvailable ? 'text-emerald-300' : 'text-amber-300'
                    }`}
                  >
                    {capabilities.ffmpegAvailable
                      ? copy.relayReadyBadge
                      : copy.relayMissingFfmpegBadge}
                  </span>
                )}
              </div>
              <input
                type="url"
                dir="ltr"
                disabled={isBroadcastActive}
                value={customRelayUrl}
                onChange={(e) => setCustomRelayUrl(e.target.value)}
                placeholder={copy.relayBuiltInPlaceholder}
                className="w-full px-3 py-2 text-xs font-mono text-white bg-slate-950/90 border border-slate-700/80 rounded-xl focus:outline-none focus:border-cyan-400 disabled:opacity-60"
              />
            </div>

            {/* 4 RTMP Destinations: TikTok, Facebook, Twitch, YouTube */}
            <div className="space-y-2">
              <div className="flex items-center justify-between text-xs">
                <span className="font-semibold text-slate-200">{copy.platformsLabel}</span>
                <span className="text-[11px] font-mono tabular-nums text-slate-400">
                  {enabledReadyTargets.length}/4 {copy.activeStreamsLabel}
                </span>
              </div>

              <div className="space-y-2">
                {targets.map((target) => {
                  const meta = RTMP_PLATFORMS[target.platform];
                  const platStatus = platformStatuses[target.platform];
                  const isRevealed = revealedKeys[target.platform];

                  return (
                    <div
                      key={target.platform}
                      className={`p-2.5 rounded-xl border transition-colors ${
                        target.enabled
                          ? 'border-slate-600/80 bg-slate-900/80'
                          : 'border-slate-800/80 bg-slate-950/50 opacity-75'
                      }`}
                    >
                      <div className="flex items-center justify-between gap-2">
                        <label className="inline-flex items-center gap-2 cursor-pointer select-none">
                          <input
                            type="checkbox"
                            disabled={isBroadcastActive}
                            checked={target.enabled}
                            onChange={(e) =>
                              updateTarget(target.platform, { enabled: e.target.checked })
                            }
                            className="rounded border-slate-600 bg-slate-950 text-emerald-400"
                          />
                          <span
                            className="w-2.5 h-2.5 rounded-full shrink-0"
                            style={{ backgroundColor: meta.accentHex }}
                          />
                          <span className="text-xs sm:text-sm font-bold text-white">
                            {meta.labels[language]}
                          </span>
                        </label>

                        {target.enabled && platStatus.state !== 'idle' && (
                          <span
                            className={`text-[11px] font-semibold ${
                              platStatus.state === 'streaming'
                                ? 'text-emerald-300'
                                : platStatus.state === 'error'
                                ? 'text-rose-300'
                                : 'text-cyan-300'
                            }`}
                          >
                            {platStatus.state === 'streaming'
                              ? copy.statusStreaming
                              : platStatus.state === 'error'
                              ? copy.statusError
                              : copy.statusReady}
                          </span>
                        )}
                      </div>

                      {target.enabled && (
                        <div className="mt-2 space-y-1.5">
                          <input
                            type="text"
                            dir="ltr"
                            disabled={isBroadcastActive}
                            value={target.ingestUrl}
                            onChange={(e) =>
                              updateTarget(target.platform, { ingestUrl: e.target.value })
                            }
                            placeholder={copy.ingestUrlPlaceholder}
                            className="w-full px-2.5 py-1.5 text-[11px] font-mono text-slate-200 bg-slate-950/90 border border-slate-700/80 rounded-lg focus:outline-none focus:border-cyan-400 disabled:opacity-60"
                          />
                          <div className="flex items-center gap-1.5">
                            <input
                              type={isRevealed ? 'text' : 'password'}
                              dir="ltr"
                              autoComplete="off"
                              spellCheck={false}
                              disabled={isBroadcastActive}
                              value={target.streamKey}
                              onChange={(e) =>
                                updateTarget(target.platform, { streamKey: e.target.value })
                              }
                              placeholder={copy.streamKeyPlaceholder}
                              className="flex-1 px-2.5 py-1.5 text-[11px] font-mono text-white bg-slate-950/90 border border-slate-700/80 rounded-lg focus:outline-none focus:border-cyan-400 disabled:opacity-60"
                            />
                            <button
                              type="button"
                              onClick={() =>
                                setRevealedKeys((prev) => ({
                                  ...prev,
                                  [target.platform]: !prev[target.platform],
                                }))
                              }
                              className="p-1.5 rounded-lg border border-slate-700/80 bg-slate-950 text-slate-300 hover:text-white cursor-pointer"
                              aria-label={isRevealed ? 'Hide key' : 'Show key'}
                            >
                              {isRevealed ? (
                                <EyeOff className="w-3.5 h-3.5" />
                              ) : (
                                <Eye className="w-3.5 h-3.5" />
                              )}
                            </button>
                          </div>
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>

              <p className="text-[11px] text-slate-400 leading-relaxed">{copy.memoryOnlyNote}</p>
            </div>

            {/* Primary Start/Stop Action inside Studio */}
            <button
              type="button"
              onClick={() => {
                if (isBroadcastActive) {
                  stopBroadcast();
                } else {
                  void startBroadcast();
                }
              }}
              className={`w-full py-2.5 px-4 text-xs sm:text-sm font-bold rounded-xl flex items-center justify-center gap-2 transition-colors duration-150 cursor-pointer ${
                isBroadcastActive
                  ? 'bg-emerald-500 hover:bg-emerald-400 text-slate-950'
                  : 'bg-rose-600 hover:bg-rose-500 text-white'
              }`}
            >
              {isBroadcastActive ? (
                <>
                  <Check className="w-4 h-4" />
                  <span>{copy.stopStreamAction}</span>
                </>
              ) : (
                <>
                  <Radio className="w-4 h-4" />
                  <span>{copy.startStreamAction}</span>
                </>
              )}
            </button>
          </div>
        </>
      )}
    </div>
  );
}
