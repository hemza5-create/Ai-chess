/**
 * @author Hemza Harigui
 * @fingerprint HH-CVSU-2026
 */
import type React from 'react';
import {
  VIDEO_RESOLUTION_PRESETS,
  type BroadcastCaptureSource,
  type BroadcastTelemetry,
  type PlatformRelayStatus,
  type RtmpPlatformId,
  type RtmpTargetConfig,
  type StreamRelayCapabilities,
  type VideoResolutionId,
} from '../types/broadcast.ts';
import type { BoardOrientation, CaptureSource, VisionViewMode } from '../types/chess.ts';
import {
  API_ROUTES,
  buildApiUrl,
  getServerIdHeaders,
  issueScopedRelayToken,
  normalizeRelayWebSocketUrl,
  safeParseJsonBody,
} from './networkAndServer.ts';
import { renderVirtualBoardToCanvas } from '../vision/virtualBoardRenderer.ts';

export interface LiveBroadcastSceneSnapshot {
  fen: string;
  orientation: BoardOrientation;
  lastMove: { from: string; to: string } | null;
  bestMoveLabel?: string | null;
  evalLabel?: string | null;
  activeTab: string;
  source?: CaptureSource;
  viewMode?: VisionViewMode;
  isStreaming?: boolean;
  videoEl: HTMLVideoElement | null;
  processedCanvas: HTMLCanvasElement | null;
  virtualCanvas: HTMLCanvasElement | null;
}

export interface RtmpStreamerCallbacks {
  onStateChange: (state: 'idle' | 'connecting' | 'live' | 'error', errorMessage?: string | null) => void;
  onTelemetry: (telemetry: BroadcastTelemetry) => void;
  onPlatformStatus: (statuses: Record<RtmpPlatformId, PlatformRelayStatus>) => void;
}

export async function fetchStreamRelayCapabilities(
  externalServerUrl?: string,
  externalServerId?: string
): Promise<StreamRelayCapabilities | null> {
  const url = buildApiUrl(API_ROUTES.streamCapabilities, externalServerUrl);
  if (!url) return null;
  try {
    const res = await fetch(url, {
      method: 'GET',
      cache: 'no-store',
      headers: getServerIdHeaders(externalServerId),
    });
    const parsed = await safeParseJsonBody<StreamRelayCapabilities>(res);
    return parsed.ok && parsed.data ? parsed.data : null;
  } catch {
    return null;
  }
}

function selectSupportedRecorderMimeType(): string {
  if (typeof MediaRecorder === 'undefined') return '';
  const candidates = [
    'video/webm;codecs=vp9,opus',
    'video/webm;codecs=h264,opus',
    'video/webm;codecs=vp8,opus',
    'video/webm',
  ];
  for (const mime of candidates) {
    if (MediaRecorder.isTypeSupported(mime)) {
      return mime;
    }
  }
  return '';
}

function createSilentAudioTrack(): {
  track: MediaStreamTrack | null;
  cleanup: () => void;
} {
  try {
    const AudioCtx =
      globalThis.AudioContext ||
      (globalThis as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!AudioCtx) {
      return { track: null, cleanup: () => undefined };
    }
    const ctx = new AudioCtx();
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    const dest = ctx.createMediaStreamDestination();
    gain.gain.value = 0.0001;
    osc.frequency.value = 440;
    osc.connect(gain);
    gain.connect(dest);
    osc.start();
    const track = dest.stream.getAudioTracks()[0] ?? null;
    return {
      track,
      cleanup: () => {
        try {
          osc.stop();
        } catch {
          // ignore
        }
        try {
          void ctx.close();
        } catch {
          // ignore
        }
      },
    };
  } catch {
    return { track: null, cleanup: () => undefined };
  }
}

export class MultiRtmpRelaySession {
  private ws: WebSocket | null = null;
  private recorder: MediaRecorder | null = null;
  private displayStream: MediaStream | null = null;
  private displayVideo: HTMLVideoElement | null = null;
  private compositeCanvas: HTMLCanvasElement | null = null;
  private boardScratchCanvas: HTMLCanvasElement | null = null;
  private drawTimer: ReturnType<typeof globalThis.setInterval> | null = null;
  private statsTimer: ReturnType<typeof globalThis.setInterval> | null = null;
  private cleanupSilentAudio: (() => void) | null = null;
  private stopped = false;
  private startedAt = 0;
  private localBytesSent = 0;
  private activePlatforms: RtmpPlatformId[] = [];
  private latestTelemetry: BroadcastTelemetry = {
    bytesSent: 0,
    elapsedSeconds: 0,
    fps: 0,
    bitrateKbps: 0,
    activePlatforms: [],
  };
  private callbacks: RtmpStreamerCallbacks;

  constructor(callbacks: RtmpStreamerCallbacks) {
    this.callbacks = callbacks;
  }

  public async start(options: {
    resolution: VideoResolutionId;
    captureSource: BroadcastCaptureSource;
    targets: RtmpTargetConfig[];
    customRelayUrl: string;
    externalServerUrl?: string;
    externalServerId: string;
    sceneRef: React.MutableRefObject<LiveBroadcastSceneSnapshot>;
  }): Promise<void> {
    this.stop();
    this.stopped = false;
    this.localBytesSent = 0;

    const enabledTargets = options.targets.filter(
      (t) => t.enabled && t.ingestUrl.trim().length > 0 && t.streamKey.trim().length > 0
    );

    if (enabledTargets.length === 0) {
      this.callbacks.onStateChange(
        'error',
        'فعّل منصة واحدة على الأقل وأدخل مفتاح البث (Stream Key) الخاص بها.'
      );
      return;
    }

    const wsBase = normalizeRelayWebSocketUrl(options.customRelayUrl, options.externalServerUrl);
    if (!wsBase) {
      this.callbacks.onStateChange('error', 'رابط الخادم الوسيط غير صالح (استخدم wss:// أو ws://).');
      return;
    }

    const preset = VIDEO_RESOLUTION_PRESETS[options.resolution];
    this.activePlatforms = enabledTargets.map((t) => t.platform);
    this.callbacks.onStateChange('connecting', null);

    // Prepare capture stream first (screen capture requires user gesture context)
    let screenAudioTracks: MediaStreamTrack[] = [];
    if (options.captureSource === 'screen') {
      if (!navigator.mediaDevices?.getDisplayMedia) {
        this.callbacks.onStateChange(
          'error',
          'مشاركة الشاشة غير مدعومة في هذا المتصفح. اختر بث الرقعة (Canvas).'
        );
        return;
      }
      try {
        const stream = await navigator.mediaDevices.getDisplayMedia({
          video: {
            width: { ideal: preset.width },
            height: { ideal: preset.height },
            frameRate: { ideal: preset.fps, max: preset.fps },
          },
          audio: true,
        });
        this.displayStream = stream;
        screenAudioTracks = stream.getAudioTracks();
        const vid = document.createElement('video');
        vid.srcObject = stream;
        vid.muted = true;
        vid.playsInline = true;
        await vid.play();
        this.displayVideo = vid;

        const [videoTrack] = stream.getVideoTracks();
        if (videoTrack) {
          videoTrack.onended = () => {
            if (!this.stopped) {
              this.stop();
            }
          };
        }
      } catch {
        this.callbacks.onStateChange('error', 'تم إلغاء مشاركة الشاشة أو رفض الإذن.');
        return;
      }
    }

    if (this.stopped) {
      this.cleanupCapture();
      return;
    }

    const wsToken = await issueScopedRelayToken(
      'rtmp:relay',
      options.externalServerUrl,
      options.externalServerId
    );
    if (this.stopped) {
      this.cleanupCapture();
      return;
    }

    // Build WebSocket URL with serverId and short-lived Ed25519 relay token
    let fullWsUrl = wsBase;
    try {
      const parsed = new URL(wsBase);
      if (options.externalServerId.trim()) {
        parsed.searchParams.set('serverId', options.externalServerId.trim());
      }
      if (wsToken) {
        parsed.searchParams.set('token', wsToken);
      }
      fullWsUrl = parsed.toString();
    } catch {
      fullWsUrl = wsBase;
    }

    const ws = new WebSocket(fullWsUrl);
    ws.binaryType = 'arraybuffer';
    this.ws = ws;

    const initialStatuses = this.buildPlatformStatuses(enabledTargets, 'ready');
    this.callbacks.onPlatformStatus(initialStatuses);

    await new Promise<void>((resolve, reject) => {
      let settled = false;
      const timeout = globalThis.setTimeout(() => {
        if (!settled) {
          settled = true;
          reject(new Error('انتهت مهلة الاتصال بالخادم الوسيط للبث.'));
        }
      }, 7000);

      ws.onopen = () => {
        if (this.stopped) {
          ws.close();
          return;
        }
        ws.send(
          JSON.stringify({
            type: 'start',
            resolution: options.resolution,
            targets: enabledTargets.map((t) => ({
              platform: t.platform,
              ingestUrl: t.ingestUrl.trim(),
              streamKey: t.streamKey.trim(),
            })),
          })
        );
      };

      ws.onmessage = (event) => {
        if (typeof event.data !== 'string') return;
        let msg: {
          type?: string;
          message?: string;
          platform?: RtmpPlatformId;
          fps?: number;
          bitrateKbps?: number;
          bytesRelayed?: number;
          elapsedSeconds?: number;
          platforms?: RtmpPlatformId[];
        };
        try {
          msg = JSON.parse(event.data) as typeof msg;
        } catch {
          return;
        }

        if (msg.type === 'relay:started') {
          if (!settled) {
            settled = true;
            globalThis.clearTimeout(timeout);
            resolve();
          }
          this.startedAt = Date.now();
          this.callbacks.onStateChange('live', null);
          this.callbacks.onPlatformStatus(this.buildPlatformStatuses(enabledTargets, 'streaming'));
          this.startCanvasAndRecorder(options.resolution, options.captureSource, screenAudioTracks, options.sceneRef);
        } else if (msg.type === 'relay:stats') {
          this.latestTelemetry = {
            bytesSent: typeof msg.bytesRelayed === 'number' ? msg.bytesRelayed : this.localBytesSent,
            elapsedSeconds:
              typeof msg.elapsedSeconds === 'number'
                ? msg.elapsedSeconds
                : Math.max(0, Math.floor((Date.now() - this.startedAt) / 1000)),
            fps: typeof msg.fps === 'number' ? msg.fps : preset.fps,
            bitrateKbps:
              typeof msg.bitrateKbps === 'number'
                ? msg.bitrateKbps
                : Math.round(preset.videoBps / 1000),
            activePlatforms: Array.isArray(msg.platforms) ? msg.platforms : this.activePlatforms,
          };
          this.callbacks.onTelemetry(this.latestTelemetry);
        } else if (msg.type === 'relay:platform_warning') {
          if (msg.platform) {
            const nextStatuses = this.buildPlatformStatuses(enabledTargets, 'streaming');
            nextStatuses[msg.platform] = {
              platform: msg.platform,
              state: 'error',
              detail: msg.message || 'Stream push warning',
            };
            this.callbacks.onPlatformStatus(nextStatuses);
          }
        } else if (msg.type === 'relay:error') {
          const errText = msg.message || 'تعذر تشغيل البث المتعدد عبر الخادم الوسيط.';
          if (!settled) {
            settled = true;
            globalThis.clearTimeout(timeout);
            reject(new Error(errText));
            return;
          }
          this.callbacks.onStateChange('error', errText);
          this.cleanupCapture();
        } else if (msg.type === 'relay:stopped' && !this.stopped) {
          this.stop();
        }
      };

      ws.onerror = () => {
        if (!settled) {
          settled = true;
          globalThis.clearTimeout(timeout);
          reject(new Error('تعذر الاتصال بخادم البث الوسيط (WebSocket).'));
        } else if (!this.stopped) {
          this.callbacks.onStateChange('error', 'انقطع الاتصال بخادم البث الوسيط.');
          this.cleanupCapture();
        }
      };

      ws.onclose = () => {
        if (!settled) {
          settled = true;
          globalThis.clearTimeout(timeout);
          reject(new Error('أُغلق اتصال خادم البث الوسيط قبل بدء التغذية.'));
        } else if (!this.stopped) {
          this.stop();
        }
      };
    }).catch((err: unknown) => {
      const msg = err instanceof Error ? err.message : 'فشل الاتصال بخادم البث الوسيط.';
      this.cleanupCapture();
      if (this.ws) {
        try {
          this.ws.close();
        } catch {
          // ignore
        }
        this.ws = null;
      }
      this.callbacks.onStateChange('error', msg);
    });
  }

  private buildPlatformStatuses(
    enabledTargets: RtmpTargetConfig[],
    activeState: 'ready' | 'streaming'
  ): Record<RtmpPlatformId, PlatformRelayStatus> {
    const enabledSet = new Set(enabledTargets.map((t) => t.platform));
    return {
      tiktok: { platform: 'tiktok', state: enabledSet.has('tiktok') ? activeState : 'idle' },
      facebook: { platform: 'facebook', state: enabledSet.has('facebook') ? activeState : 'idle' },
      twitch: { platform: 'twitch', state: enabledSet.has('twitch') ? activeState : 'idle' },
      youtube: { platform: 'youtube', state: enabledSet.has('youtube') ? activeState : 'idle' },
    };
  }

  private startCanvasAndRecorder(
    resolution: VideoResolutionId,
    captureSource: BroadcastCaptureSource,
    screenAudioTracks: MediaStreamTrack[],
    sceneRef: React.MutableRefObject<LiveBroadcastSceneSnapshot>
  ): void {
    const preset = VIDEO_RESOLUTION_PRESETS[resolution];
    const canvas = document.createElement('canvas');
    canvas.width = preset.width;
    canvas.height = preset.height;
    this.compositeCanvas = canvas;

    const scratchSize = Math.min(preset.height - 64, 1024);
    const boardScratch = document.createElement('canvas');
    boardScratch.width = scratchSize;
    boardScratch.height = scratchSize;
    this.boardScratchCanvas = boardScratch;

    const renderFrame = () => {
      const ctx = canvas.getContext('2d');
      if (!ctx) return;
      ctx.imageSmoothingEnabled = true;
      ctx.imageSmoothingQuality = 'high';
      const w = canvas.width;
      const h = canvas.height;

      ctx.fillStyle = '#090D14';
      ctx.fillRect(0, 0, w, h);

      if (
        captureSource === 'screen' &&
        this.displayVideo &&
        this.displayVideo.readyState >= 2 &&
        this.displayVideo.videoWidth > 0
      ) {
        const vw = this.displayVideo.videoWidth;
        const vh = this.displayVideo.videoHeight;
        const scale = Math.min(w / vw, h / vh);
        const dw = Math.round(vw * scale);
        const dh = Math.round(vh * scale);
        const dx = Math.round((w - dw) / 2);
        const dy = Math.round((h - dh) / 2);
        ctx.drawImage(this.displayVideo, dx, dy, dw, dh);
        return;
      }

      const snap = sceneRef.current;
      const topBarH = Math.round(h * 0.08);
      const sidePanelW = Math.round(w * 0.27);
      const boardBoxW = w - sidePanelW - 40;
      const boardBoxH = h - topBarH - 32;
      const boardDrawSize = Math.min(boardBoxW, boardBoxH);
      const boardX = Math.round((w - sidePanelW - boardDrawSize) / 2);
      const boardY = topBarH + Math.round((boardBoxH - boardDrawSize) / 2);

      // Header strip
      ctx.fillStyle = '#111827';
      ctx.fillRect(0, 0, w, topBarH);
      ctx.fillStyle = '#10B981';
      ctx.beginPath();
      ctx.arc(Math.round(w * 0.028), Math.round(topBarH / 2), Math.max(5, Math.round(h * 0.008)), 0, Math.PI * 2);
      ctx.fill();

      ctx.fillStyle = '#F8FAFC';
      ctx.font = `700 ${Math.max(14, Math.round(h * 0.03))}px system-ui, -apple-system, sans-serif`;
      ctx.textBaseline = 'middle';
      ctx.textAlign = 'left';
      ctx.fillText('ChessVision Live Multi-RTMP Broadcast', Math.round(w * 0.045), Math.round(topBarH / 2));

      ctx.fillStyle = '#38BDF8';
      ctx.font = `700 ${Math.max(12, Math.round(h * 0.024))}px monospace`;
      ctx.textAlign = 'right';
      ctx.fillText(
        `${preset.id} · ${preset.width}x${preset.height} · ${preset.fps}fps`,
        w - Math.round(w * 0.03),
        Math.round(topBarH / 2)
      );

      // Draw active processed/camera/virtual canvas cleanly based on current viewMode & source
      let drewSource = false;
      const useProcessedLayer =
        snap.activeTab === 'analyzer' &&
        Boolean(snap.viewMode && snap.viewMode !== 'original') &&
        snap.processedCanvas &&
        snap.processedCanvas.width > 0;

      if (useProcessedLayer && snap.processedCanvas) {
        const vw = snap.processedCanvas.width;
        const vh = snap.processedCanvas.height;
        const scale = Math.min(boardBoxW / vw, boardBoxH / vh);
        const dw = Math.round(vw * scale);
        const dh = Math.round(vh * scale);
        ctx.drawImage(
          snap.processedCanvas,
          Math.round((w - sidePanelW - dw) / 2),
          topBarH + Math.round((boardBoxH - dh) / 2),
          dw,
          dh
        );
        drewSource = true;
      } else if (
        snap.activeTab === 'analyzer' &&
        snap.source !== 'virtual' &&
        snap.videoEl &&
        snap.videoEl.readyState >= 2 &&
        snap.videoEl.videoWidth > 0
      ) {
        const vw = snap.videoEl.videoWidth;
        const vh = snap.videoEl.videoHeight;
        const scale = Math.min(boardBoxW / vw, boardBoxH / vh);
        const dw = Math.round(vw * scale);
        const dh = Math.round(vh * scale);
        ctx.drawImage(
          snap.videoEl,
          Math.round((w - sidePanelW - dw) / 2),
          topBarH + Math.round((boardBoxH - dh) / 2),
          dw,
          dh
        );
        drewSource = true;
      } else if (
        snap.activeTab === 'analyzer' &&
        snap.source === 'virtual' &&
        snap.isStreaming &&
        snap.virtualCanvas &&
        snap.virtualCanvas.width > 0
      ) {
        const vw = snap.virtualCanvas.width;
        const vh = snap.virtualCanvas.height;
        const scale = Math.min(boardBoxW / vw, boardBoxH / vh);
        const dw = Math.round(vw * scale);
        const dh = Math.round(vh * scale);
        ctx.drawImage(
          snap.virtualCanvas,
          Math.round((w - sidePanelW - dw) / 2),
          topBarH + Math.round((boardBoxH - dh) / 2),
          dw,
          dh
        );
        drewSource = true;
      }

      if (!drewSource) {
        renderVirtualBoardToCanvas(boardScratch, snap.fen, snap.orientation, snap.lastMove, false);
        ctx.drawImage(boardScratch, boardX, boardY, boardDrawSize, boardDrawSize);
      }

      // Telemetry side panel
      const panelX = w - sidePanelW;
      const panelY = topBarH + 20;
      const panelW = sidePanelW - 28;
      const panelH = h - topBarH - 40;
      ctx.fillStyle = '#111827';
      ctx.fillRect(panelX, panelY, panelW, panelH);
      ctx.strokeStyle = '#1E293B';
      ctx.lineWidth = 2;
      ctx.strokeRect(panelX, panelY, panelW, panelH);

      ctx.textAlign = 'left';
      ctx.fillStyle = '#94A3B8';
      ctx.font = `600 ${Math.max(12, Math.round(h * 0.022))}px system-ui, sans-serif`;
      ctx.fillText('MATCH TELEMETRY', panelX + 20, panelY + 34);

      ctx.fillStyle = '#F8FAFC';
      ctx.font = `700 ${Math.max(16, Math.round(h * 0.032))}px monospace`;
      ctx.fillText(snap.evalLabel || 'Eval: Live', panelX + 20, panelY + 78);

      ctx.fillStyle = '#22D3EE';
      ctx.font = `600 ${Math.max(13, Math.round(h * 0.024))}px monospace`;
      ctx.fillText(
        snap.bestMoveLabel ? `Best: ${snap.bestMoveLabel}` : `Orientation: ${snap.orientation}`,
        panelX + 20,
        panelY + 118
      );

      ctx.fillStyle = '#94A3B8';
      ctx.font = `600 ${Math.max(11, Math.round(h * 0.019))}px monospace`;
      ctx.fillText('ACTIVE RTMP DESTINATIONS', panelX + 20, panelY + 178);

      this.activePlatforms.forEach((p, idx) => {
        const yPos = panelY + 218 + idx * Math.round(h * 0.055);
        ctx.fillStyle = '#10B981';
        ctx.beginPath();
        ctx.arc(panelX + 28, yPos, Math.max(4, Math.round(h * 0.007)), 0, Math.PI * 2);
        ctx.fill();
        ctx.fillStyle = '#E2E8F0';
        ctx.font = `700 ${Math.max(13, Math.round(h * 0.024))}px system-ui, sans-serif`;
        ctx.fillText(p.toUpperCase(), panelX + 46, yPos + 1);
      });
    };

    renderFrame();
    this.drawTimer = globalThis.setInterval(renderFrame, Math.round(1000 / preset.fps));

    const canvasStream = canvas.captureStream(preset.fps);
    const tracks: MediaStreamTrack[] = [...canvasStream.getVideoTracks()];
    for (const vt of tracks) {
      if ('contentHint' in vt) {
        try {
          vt.contentHint = 'detail';
        } catch {
          // ignore read-only contentHint
        }
      }
    }

    if (screenAudioTracks.length > 0) {
      tracks.push(screenAudioTracks[0]);
    } else {
      const silent = createSilentAudioTrack();
      this.cleanupSilentAudio = silent.cleanup;
      if (silent.track) {
        tracks.push(silent.track);
      }
    }

    const mixedStream = new MediaStream(tracks);
    const mimeType = selectSupportedRecorderMimeType();

    let recorder: MediaRecorder;
    try {
      recorder = mimeType
        ? new MediaRecorder(mixedStream, {
            mimeType,
            videoBitsPerSecond: preset.videoBps,
            audioBitsPerSecond: preset.audioBps,
          })
        : new MediaRecorder(mixedStream, {
            videoBitsPerSecond: preset.videoBps,
            audioBitsPerSecond: preset.audioBps,
          });
    } catch {
      this.callbacks.onStateChange('error', 'متصفحك لا يدعم تسجيل WebM المباشر للبث.');
      this.stop();
      return;
    }

    this.recorder = recorder;
    recorder.ondataavailable = (ev) => {
      if (this.stopped || !ev.data || ev.data.size === 0) return;
      if (!this.ws || this.ws.readyState !== WebSocket.OPEN) return;
      const chunkSize = ev.data.size;
      void ev.data.arrayBuffer().then((buf) => {
        if (!this.stopped && this.ws && this.ws.readyState === WebSocket.OPEN) {
          this.ws.send(buf);
          this.localBytesSent += chunkSize;
        }
      });
    };

    recorder.start(250);

    this.statsTimer = globalThis.setInterval(() => {
      if (this.stopped) return;
      const elapsedSeconds = Math.max(0, Math.floor((Date.now() - this.startedAt) / 1000));
      this.callbacks.onTelemetry({
        bytesSent: Math.max(this.latestTelemetry.bytesSent, this.localBytesSent),
        elapsedSeconds,
        fps: this.latestTelemetry.fps || preset.fps,
        bitrateKbps: this.latestTelemetry.bitrateKbps || Math.round(preset.videoBps / 1000),
        activePlatforms: this.activePlatforms,
      });
    }, 1000);
  }

  private cleanupCapture(): void {
    if (this.drawTimer) {
      globalThis.clearInterval(this.drawTimer);
      this.drawTimer = null;
    }
    if (this.statsTimer) {
      globalThis.clearInterval(this.statsTimer);
      this.statsTimer = null;
    }
    if (this.recorder && this.recorder.state !== 'inactive') {
      try {
        this.recorder.stop();
      } catch {
        // ignore
      }
    }
    this.recorder = null;

    if (this.displayStream) {
      for (const track of this.displayStream.getTracks()) {
        try {
          track.stop();
        } catch {
          // ignore
        }
      }
      this.displayStream = null;
    }
    if (this.displayVideo) {
      this.displayVideo.srcObject = null;
      this.displayVideo = null;
    }
    if (this.cleanupSilentAudio) {
      this.cleanupSilentAudio();
      this.cleanupSilentAudio = null;
    }
    this.compositeCanvas = null;
    this.boardScratchCanvas = null;
  }

  public stop(): void {
    this.stopped = true;
    this.cleanupCapture();

    if (this.ws) {
      if (this.ws.readyState === WebSocket.OPEN) {
        try {
          this.ws.send(JSON.stringify({ type: 'stop' }));
        } catch {
          // ignore
        }
      }
      try {
        this.ws.close();
      } catch {
        // ignore
      }
      this.ws = null;
    }

    this.callbacks.onStateChange('idle', null);
    this.callbacks.onTelemetry({
      bytesSent: 0,
      elapsedSeconds: 0,
      fps: 0,
      bitrateKbps: 0,
      activePlatforms: [],
    });
    this.callbacks.onPlatformStatus({
      tiktok: { platform: 'tiktok', state: 'idle' },
      facebook: { platform: 'facebook', state: 'idle' },
      twitch: { platform: 'twitch', state: 'idle' },
      youtube: { platform: 'youtube', state: 'idle' },
    });
  }
}
