/**
 * @author Hemza Harigui
 * @fingerprint HH-CVSU-2026
 */
import dns from 'node:dns/promises';
import net from 'node:net';
import { execFileSync, spawn, type ChildProcessWithoutNullStreams } from 'node:child_process';
import type http from 'node:http';
import { WebSocket, WebSocketServer } from 'ws';
import {
  RTMP_PLATFORM_ORDER,
  VIDEO_RESOLUTION_ORDER,
  VIDEO_RESOLUTION_PRESETS,
  type RtmpPlatformId,
  type StreamRelayCapabilities,
  type VideoResolutionId,
} from '../src/types/broadcast.ts';
import { redactSensitiveText, sanitizeErrorForLog } from './secretRedactor.ts';

interface SanitizedTarget {
  platform: RtmpPlatformId;
  hostname: string;
  rtmpFullUrl: string;
  redactedUrl: string;
}

interface StartRelayPayload {
  type: 'start';
  resolution: VideoResolutionId;
  targets: Array<{
    platform: RtmpPlatformId;
    ingestUrl: string;
    streamKey: string;
  }>;
}

interface StopRelayPayload {
  type: 'stop';
}

type ClientControlMessage = StartRelayPayload | StopRelayPayload;

interface RelaySession {
  ws: WebSocket;
  clientIp: string;
  ffmpeg: ChildProcessWithoutNullStreams | null;
  activeTargets: SanitizedTarget[];
  resolution: VideoResolutionId;
  startedAt: number;
  bytesRelayed: number;
  isAlive: boolean;
  stopping: boolean;
}

const VALID_PLATFORMS = new Set<RtmpPlatformId>(RTMP_PLATFORM_ORDER);
const VALID_RESOLUTIONS = new Set<VideoResolutionId>(VIDEO_RESOLUTION_ORDER);
const STREAM_KEY_REGEX = /^[A-Za-z0-9][A-Za-z0-9_.\-~+=:&?]{3,239}$/;
const MAX_CONCURRENT_FFMPEG_SESSIONS = 8;
const MAX_SESSIONS_PER_IP = 2;
const MAX_STREAM_CHUNK_BYTES = 2 * 1024 * 1024;
const FORBIDDEN_METACHARS_REGEX = /[\r\n\0\s<>;"'`$|\\]/;

function isDisallowedIpAddress(host: string): boolean {
  const cleanHost = host.replace(/^\[|\]$/g, '').toLowerCase();
  if (
    !cleanHost ||
    cleanHost === 'localhost' ||
    cleanHost.endsWith('.local') ||
    cleanHost.endsWith('.internal') ||
    cleanHost.endsWith('.arpa')
  ) {
    return true;
  }

  const ipVersion = net.isIP(cleanHost);
  if (ipVersion === 4) {
    const parts = cleanHost.split('.').map((p) => Number.parseInt(p, 10));
    if (parts.length !== 4 || parts.some((n) => Number.isNaN(n))) return true;
    const [a, b] = parts;
    if (a === 0 || a === 10 || a === 127) return true;
    if (a === 169 && b === 254) return true;
    if (a === 172 && b >= 16 && b <= 31) return true;
    if (a === 192 && b === 168) return true;
    if (a === 100 && b >= 64 && b <= 127) return true;
    if (a >= 224) return true;
    return false;
  }

  if (ipVersion === 6) {
    if (cleanHost === '::' || cleanHost === '::1') return true;
    if (cleanHost.startsWith('fc') || cleanHost.startsWith('fd') || cleanHost.startsWith('fe80')) {
      return true;
    }
    if (cleanHost.startsWith('::ffff:')) {
      return isDisallowedIpAddress(cleanHost.slice(7));
    }
  }

  return false;
}

async function verifyPublicDestinationHost(hostname: string): Promise<boolean> {
  if (isDisallowedIpAddress(hostname)) {
    return false;
  }
  if (net.isIP(hostname) !== 0) {
    return !isDisallowedIpAddress(hostname);
  }
  try {
    const records = await dns.lookup(hostname, { all: true, verbatim: true });
    if (!records || records.length === 0) {
      return false;
    }
    return records.every((rec) => !isDisallowedIpAddress(rec.address));
  } catch {
    return false;
  }
}

function validateAndBuildRtmpTarget(rawTarget: {
  platform?: unknown;
  ingestUrl?: unknown;
  streamKey?: unknown;
}): { ok: true; value: SanitizedTarget; streamKey: string } | { ok: false; error: string } {
  if (
    typeof rawTarget.platform !== 'string' ||
    !VALID_PLATFORMS.has(rawTarget.platform as RtmpPlatformId)
  ) {
    return { ok: false, error: 'Unsupported RTMP platform.' };
  }
  const platform = rawTarget.platform as RtmpPlatformId;

  if (typeof rawTarget.ingestUrl !== 'string' || typeof rawTarget.streamKey !== 'string') {
    return { ok: false, error: `Invalid RTMP configuration for ${platform}.` };
  }

  const rawIngest = rawTarget.ingestUrl.trim();
  const streamKey = rawTarget.streamKey.trim();

  if (
    !rawIngest ||
    rawIngest.length > 320 ||
    rawIngest.startsWith('-') ||
    FORBIDDEN_METACHARS_REGEX.test(rawIngest)
  ) {
    return { ok: false, error: `Invalid RTMP ingest URL for ${platform}.` };
  }

  if (
    !STREAM_KEY_REGEX.test(streamKey) ||
    streamKey.includes('..') ||
    streamKey.startsWith('-') ||
    FORBIDDEN_METACHARS_REGEX.test(streamKey)
  ) {
    return {
      ok: false,
      error: `Invalid stream key format for ${platform}. Avoid spaces, quotes, or control characters.`,
    };
  }

  let parsed: URL;
  try {
    parsed = new URL(rawIngest);
  } catch {
    return { ok: false, error: `Malformed RTMP URL for ${platform}.` };
  }

  if (parsed.protocol !== 'rtmp:' && parsed.protocol !== 'rtmps:') {
    return { ok: false, error: `Only rtmp:// or rtmps:// is allowed for ${platform}.` };
  }

  if (parsed.username || parsed.password) {
    return { ok: false, error: `Embedded URL credentials are not allowed for ${platform}.` };
  }

  if (!parsed.hostname || isDisallowedIpAddress(parsed.hostname)) {
    return {
      ok: false,
      error: `Private or local RTMP destinations are blocked for ${platform}.`,
    };
  }

  const normalizedBase = rawIngest.endsWith('/') ? rawIngest : `${rawIngest}/`;
  const rtmpFullUrl = `${normalizedBase}${streamKey}`;
  const redactedUrl = `${normalizedBase}***`;

  return {
    ok: true,
    streamKey,
    value: {
      platform,
      hostname: parsed.hostname,
      rtmpFullUrl,
      redactedUrl,
    },
  };
}

function escapeTeeOptionValue(value: string): string {
  return value.replace(/([\\:\[\]|'])/g, '\\$1');
}

function extractClientIp(req: http.IncomingMessage): string {
  const forwarded = req.headers['x-forwarded-for'];
  const raw = Array.isArray(forwarded) ? forwarded[0] : forwarded;
  if (typeof raw === 'string' && raw.trim()) {
    return raw.split(',')[0].trim();
  }
  return req.socket?.remoteAddress || 'local';
}

export class RtmpRelayHub {
  private wss: WebSocketServer | null = null;
  private sessions = new Map<WebSocket, RelaySession>();
  private heartbeatInterval: ReturnType<typeof globalThis.setInterval> | null = null;
  private ffmpegBinaryPath: string | null;
  private ffmpegVersionText: string | null;

  constructor(_getExpectedServerId?: () => string) {
    const detected = this.probeFfmpegBinary();
    this.ffmpegBinaryPath = detected.available ? 'ffmpeg' : null;
    this.ffmpegVersionText = detected.version;
  }

  private probeFfmpegBinary(): { available: boolean; version: string | null } {
    try {
      const output = execFileSync('ffmpeg', ['-version'], {
        encoding: 'utf8',
        timeout: 2500,
        stdio: ['ignore', 'pipe', 'ignore'],
      });
      const firstLine = output.split(/\r?\n/)[0]?.trim() || 'ffmpeg available';
      return { available: true, version: firstLine.slice(0, 120) };
    } catch {
      return { available: false, version: null };
    }
  }

  public getCapabilities(): StreamRelayCapabilities {
    return {
      ok: true,
      ffmpegAvailable: Boolean(this.ffmpegBinaryPath),
      ffmpegVersion: this.ffmpegVersionText,
      wsRelayPath: '/ws/rtmp-relay',
      resolutions: VIDEO_RESOLUTION_ORDER,
      platforms: RTMP_PLATFORM_ORDER,
    };
  }

  public attachToServer(
    httpServer: http.Server,
    isTrustedUpgrade: (req: http.IncomingMessage) => boolean,
    verifyWsAuth: (req: http.IncomingMessage, parsedUrl: URL, requiredScopes: string[]) => boolean
  ): void {
    if (this.wss) return;

    this.wss = new WebSocketServer({
      noServer: true,
      maxPayload: MAX_STREAM_CHUNK_BYTES,
    });

    httpServer.on('upgrade', (req, socket, head) => {
      let parsed: URL;
      try {
        parsed = new URL(req.url ?? '/', 'http://localhost');
      } catch {
        socket.destroy();
        return;
      }

      if (parsed.pathname !== '/ws/rtmp-relay') {
        return;
      }

      if (
        !isTrustedUpgrade(req) ||
        !verifyWsAuth(req, parsed, ['rtmp:relay', 'engine:verified', 'keyvault:admin'])
      ) {
        socket.write('HTTP/1.1 403 Forbidden\r\n\r\n');
        socket.destroy();
        return;
      }

      const clientIp = extractClientIp(req);
      let sameIpCount = 0;
      for (const s of this.sessions.values()) {
        if (s.clientIp === clientIp) sameIpCount++;
      }
      if (sameIpCount >= MAX_SESSIONS_PER_IP + 2) {
        socket.write('HTTP/1.1 429 Too Many Requests\r\n\r\n');
        socket.destroy();
        return;
      }

      this.wss?.handleUpgrade(req, socket, head, (ws) => {
        this.wss?.emit('connection', ws, req);
      });
    });

    this.wss.on('connection', (ws, req) => {
      const clientIp = extractClientIp(req);
      const session: RelaySession = {
        ws,
        clientIp,
        ffmpeg: null,
        activeTargets: [],
        resolution: '720p',
        startedAt: 0,
        bytesRelayed: 0,
        isAlive: true,
        stopping: false,
      };
      this.sessions.set(ws, session);

      this.sendJson(ws, {
        type: 'relay:ready',
        ffmpegAvailable: Boolean(this.ffmpegBinaryPath),
        ffmpegVersion: this.ffmpegVersionText,
      });

      ws.on('pong', () => {
        session.isAlive = true;
      });

      ws.on('message', (rawData, isBinary) => {
        if (isBinary) {
          const buf = Buffer.isBuffer(rawData)
            ? rawData
            : Array.isArray(rawData)
            ? Buffer.concat(rawData)
            : Buffer.from(rawData);
          this.handleBinaryChunk(session, buf);
          return;
        }

        const text = typeof rawData === 'string' ? rawData : rawData.toString('utf8');
        if (text.length > 32 * 1024) {
          this.sendJson(ws, {
            type: 'relay:error',
            message: 'Control payload exceeds maximum permitted size.',
          });
          return;
        }
        let msg: ClientControlMessage;
        try {
          msg = JSON.parse(text) as ClientControlMessage;
        } catch {
          this.sendJson(ws, {
            type: 'relay:error',
            message: 'Invalid relay control payload.',
          });
          return;
        }

        if (msg?.type === 'start') {
          void this.handleStartRelay(session, msg);
        } else if (msg?.type === 'stop') {
          this.stopSessionFfmpeg(session, 'stopped_by_user');
        }
      });

      ws.on('close', () => {
        this.cleanupSession(session);
      });

      ws.on('error', () => {
        this.cleanupSession(session);
      });
    });

    this.heartbeatInterval = globalThis.setInterval(() => {
      for (const [ws, session] of this.sessions.entries()) {
        if (!session.isAlive) {
          ws.terminate();
          this.cleanupSession(session);
          continue;
        }
        session.isAlive = false;
        try {
          ws.ping();
        } catch {
          // ignore ping failure
        }
      }
    }, 25_000);
  }

  private sendJson(ws: WebSocket, payload: Record<string, unknown>): void {
    if (ws.readyState !== WebSocket.OPEN) return;
    try {
      ws.send(JSON.stringify(payload));
    } catch {
      // ignore send errors
    }
  }

  private countActiveFfmpegProcesses(): { total: number; forIp: (ip: string) => number } {
    let total = 0;
    const perIp = new Map<string, number>();
    for (const s of this.sessions.values()) {
      if (s.ffmpeg && !s.ffmpeg.killed) {
        total++;
        perIp.set(s.clientIp, (perIp.get(s.clientIp) ?? 0) + 1);
      }
    }
    return {
      total,
      forIp: (ip: string) => perIp.get(ip) ?? 0,
    };
  }

  private async handleStartRelay(session: RelaySession, msg: StartRelayPayload): Promise<void> {
    this.stopSessionFfmpeg(session, 'restarting');

    if (!this.ffmpegBinaryPath) {
      this.sendJson(session.ws, {
        type: 'relay:error',
        code: 'ffmpeg_missing',
        message:
          'خادم الوسيط المحلي لا يتوفر على أداة FFmpeg حالياً. أدخل رابط خادم وسيط خارجي أو فعّل FFmpeg على الخادم.',
      });
      return;
    }

    const activeCounts = this.countActiveFfmpegProcesses();
    if (
      activeCounts.total >= MAX_CONCURRENT_FFMPEG_SESSIONS ||
      activeCounts.forIp(session.clientIp) >= MAX_SESSIONS_PER_IP
    ) {
      this.sendJson(session.ws, {
        type: 'relay:error',
        code: 'capacity_limit',
        message: 'تم بلوغ الحد الأقصى لجلسات البث المتزامنة على الخادم الوسيط.',
      });
      return;
    }

    const resolutionId: VideoResolutionId =
      typeof msg.resolution === 'string' && VALID_RESOLUTIONS.has(msg.resolution as VideoResolutionId)
        ? (msg.resolution as VideoResolutionId)
        : '720p';

    const rawTargets = Array.isArray(msg.targets) ? msg.targets.slice(0, 4) : [];
    const sanitizedTargets: SanitizedTarget[] = [];
    const seenPlatforms = new Set<RtmpPlatformId>();
    const rawKeysForRedaction: string[] = [];

    for (const t of rawTargets) {
      if (typeof t?.streamKey === 'string' && t.streamKey.trim()) {
        rawKeysForRedaction.push(t.streamKey.trim());
      }
      const checked = validateAndBuildRtmpTarget(t ?? {});
      if (!checked.ok) {
        this.sendJson(session.ws, {
          type: 'relay:error',
          code: 'invalid_target',
          platform: typeof t?.platform === 'string' ? t.platform : undefined,
          message: checked.error,
        });
        return;
      }
      const isPublicDest = await verifyPublicDestinationHost(checked.value.hostname);
      if (!isPublicDest) {
        this.sendJson(session.ws, {
          type: 'relay:error',
          code: 'blocked_destination',
          platform: checked.value.platform,
          message: `Blocked private, loopback, or unresolvable RTMP destination for ${checked.value.platform}.`,
        });
        return;
      }
      if (!seenPlatforms.has(checked.value.platform)) {
        seenPlatforms.add(checked.value.platform);
        sanitizedTargets.push(checked.value);
      }
    }

    if (session.ws.readyState !== WebSocket.OPEN) {
      return;
    }

    if (sanitizedTargets.length === 0) {
      this.sendJson(session.ws, {
        type: 'relay:error',
        code: 'no_targets',
        message: 'يجب تفعيل منصة واحدة على الأقل وإدخال مفتاح البث (Stream Key) الخاص بها.',
      });
      return;
    }

    const preset = VIDEO_RESOLUTION_PRESETS[resolutionId];
    const videoBitrateK = Math.round(preset.videoBps / 1000);
    const audioBitrateK = Math.round(preset.audioBps / 1000);

    // Build FFmpeg multi-output tee muxer arguments strictly via array args with shell: false
    const teeOutputs = sanitizedTargets
      .map((t) => `[f=flv:onfail=ignore]${escapeTeeOptionValue(t.rtmpFullUrl)}`)
      .join('|');

    const ffmpegArgs: string[] = [
      '-hide_banner',
      '-loglevel',
      'warning',
      '-stats',
      '-fflags',
      '+genpts',
      '-i',
      'pipe:0',
      '-vf',
      `scale=${preset.width}:${preset.height}:force_original_aspect_ratio=decrease:flags=lanczos,pad=${preset.width}:${preset.height}:(ow-iw)/2:(oh-ih)/2,format=yuv420p`,
      '-c:v',
      'libx264',
      '-profile:v',
      'high',
      '-preset',
      'veryfast',
      '-tune',
      'zerolatency',
      '-r',
      String(preset.fps),
      '-g',
      String(preset.fps * 2),
      '-keyint_min',
      String(preset.fps * 2),
      '-b:v',
      `${videoBitrateK}k`,
      '-maxrate',
      `${Math.round(videoBitrateK * 1.15)}k`,
      '-bufsize',
      `${videoBitrateK * 2}k`,
      '-c:a',
      'aac',
      '-b:a',
      `${audioBitrateK}k`,
      '-ar',
      '44100',
      '-ac',
      '2',
      '-map',
      '0:v:0',
      '-map',
      '0:a:0?',
      '-flags',
      '+global_header',
      '-f',
      'tee',
      teeOutputs,
    ];

    let proc: ChildProcessWithoutNullStreams;
    try {
      proc = spawn(this.ffmpegBinaryPath, ffmpegArgs, {
        shell: false,
        stdio: ['pipe', 'pipe', 'pipe'],
      });
    } catch (err) {
      this.sendJson(session.ws, {
        type: 'relay:error',
        code: 'spawn_failed',
        message: sanitizeErrorForLog(err, rawKeysForRedaction),
      });
      return;
    }

    session.ffmpeg = proc;
    session.activeTargets = sanitizedTargets;
    session.resolution = resolutionId;
    session.startedAt = Date.now();
    session.bytesRelayed = 0;
    session.stopping = false;

    const activePlatforms = sanitizedTargets.map((t) => t.platform);
    this.sendJson(session.ws, {
      type: 'relay:started',
      resolution: resolutionId,
      platforms: activePlatforms,
    });

    let lastStderrError = '';

    proc.stderr.on('data', (chunk: Buffer) => {
      const safeLine = redactSensitiveText(chunk.toString('utf8'), rawKeysForRedaction);

      const fpsMatch = safeLine.match(/fps=\s*([0-9.]+)/);
      const bitrateMatch = safeLine.match(/bitrate=\s*([0-9.]+)kbits\/s/);
      if (fpsMatch || bitrateMatch) {
        this.sendJson(session.ws, {
          type: 'relay:stats',
          fps: fpsMatch ? Number.parseFloat(fpsMatch[1]) : preset.fps,
          bitrateKbps: bitrateMatch ? Number.parseFloat(bitrateMatch[1]) : videoBitrateK,
          bytesRelayed: session.bytesRelayed,
          elapsedSeconds: Math.max(0, Math.floor((Date.now() - session.startedAt) / 1000)),
          platforms: activePlatforms,
        });
        return;
      }

      const trimmed = safeLine.trim();
      if (
        trimmed &&
        /(error|failed|refused|reset|invalid|broken pipe|could not|unable)/i.test(trimmed)
      ) {
        lastStderrError = trimmed.slice(0, 260);
        const matchedPlatform = sanitizedTargets.find(
          (t) => trimmed.includes(t.redactedUrl) || trimmed.toLowerCase().includes(t.platform)
        )?.platform;
        this.sendJson(session.ws, {
          type: 'relay:platform_warning',
          platform: matchedPlatform,
          message: lastStderrError,
        });
      }
    });

    proc.stdin.on('error', () => {
      // Ignore EPIPE when ffmpeg exits
    });

    proc.on('close', (code) => {
      const wasStopping = session.stopping;
      if (session.ffmpeg === proc) {
        session.ffmpeg = null;
      }
      if (!wasStopping && code !== 0 && code !== null) {
        this.sendJson(session.ws, {
          type: 'relay:error',
          code: 'ffmpeg_exited',
          message:
            lastStderrError ||
            `توقف المرسِل الوسيط (FFmpeg exit ${code}). تحقق من صلاحية مفاتيح البث وروابط RTMP.`,
        });
      } else {
        this.sendJson(session.ws, {
          type: 'relay:stopped',
          reason: wasStopping ? 'stopped' : 'ended',
        });
      }
    });
  }

  private handleBinaryChunk(session: RelaySession, chunk: Buffer): void {
    if (chunk.length === 0 || chunk.length > MAX_STREAM_CHUNK_BYTES) return;
    const proc = session.ffmpeg;
    if (!proc || proc.killed || !proc.stdin.writable) return;
    session.bytesRelayed += chunk.length;
    try {
      proc.stdin.write(chunk);
    } catch {
      // Ignore closed stream writes
    }
  }

  private stopSessionFfmpeg(session: RelaySession, _reason: string): void {
    const proc = session.ffmpeg;
    if (!proc) return;
    session.stopping = true;
    session.ffmpeg = null;
    try {
      proc.stdin.end();
    } catch {
      // ignore
    }
    try {
      proc.kill('SIGTERM');
    } catch {
      // ignore
    }
    globalThis.setTimeout(() => {
      if (!proc.killed) {
        try {
          proc.kill('SIGKILL');
        } catch {
          // ignore
        }
      }
    }, 1500);
  }

  private cleanupSession(session: RelaySession): void {
    this.stopSessionFfmpeg(session, 'client_disconnected');
    this.sessions.delete(session.ws);
  }

  public shutdown(): void {
    if (this.heartbeatInterval) {
      globalThis.clearInterval(this.heartbeatInterval);
      this.heartbeatInterval = null;
    }
    for (const session of this.sessions.values()) {
      this.stopSessionFfmpeg(session, 'server_shutdown');
    }
    this.sessions.clear();
    if (this.wss) {
      try {
        this.wss.close();
      } catch {
        // ignore
      }
      this.wss = null;
    }
  }
}
