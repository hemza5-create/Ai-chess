/**
 * @author Hemza Harigui
 * @fingerprint HH-CVSU-2026
 */
import dotenv from 'dotenv';
import express from 'express';
import type { Request, Response } from 'express';
import http from 'node:http';
import path from 'node:path';
import fs from 'node:fs';
import crypto from 'node:crypto';
import helmet from 'helmet';
import rateLimit from 'express-rate-limit';
import { Chess } from 'chess.js';
import { GoogleGenAI, ThinkingLevel, Type } from '@google/genai';
import { initializeApp as initializeAdminApp, getApps as getAdminApps } from 'firebase-admin/app';
import { getAuth as getAdminAuth } from 'firebase-admin/auth';

const localDotEnvPath = path.resolve(process.cwd(), '.env');
if (fs.existsSync(localDotEnvPath)) {
  const parsedEnv = dotenv.parse(fs.readFileSync(localDotEnvPath, 'utf8'));
  for (const [envKey, envVal] of Object.entries(parsedEnv)) {
    const trimmed = envVal.trim();
    if (trimmed && !/^MY_[A-Z0-9_]+$/.test(trimmed)) {
      process.env[envKey] = trimmed;
    }
  }
}
import { cryptoKeyVault } from './server/cryptoKeyVault.ts';
import { OnlineChessHub } from './server/onlineChessHub.ts';
import { RtmpRelayHub } from './server/rtmpRelayHub.ts';
import { sanitizeErrorForLog } from './server/secretRedactor.ts';
import {
  ensureStartupFilesystem,
  getStartupBootstrapStatus,
} from './server/startupBootstrap.ts';
import {
  checkStockfishOfficialVersion,
  getActiveEngineDescriptors,
  performStockfishAutoUpdate,
  resolveStockfishAssetPath,
} from './server/stockfishUpdater.ts';

const PORT = Number(process.env.PORT) || 3000;
const DEFAULT_EXTERNAL_SERVER_ID = 'cvsu-uci-core-v2';
const SERVER_APP_VERSION = (() => {
  try {
    const pkgRaw = fs.readFileSync(path.resolve(process.cwd(), 'package.json'), 'utf8');
    const pkg = JSON.parse(pkgRaw) as { version?: unknown };
    return typeof pkg.version === 'string' && pkg.version.trim() ? pkg.version.trim() : '1.1.0';
  } catch {
    return '1.1.0';
  }
})();

function getExpectedServerId(): string {
  const raw = (process.env.EXTERNAL_SERVER_ID ?? '').trim();
  return raw || DEFAULT_EXTERNAL_SERVER_ID;
}

function resolveEnvRoute(envKey: string, fallback: string): string {
  const raw = (process.env[envKey] ?? '').trim();
  if (!raw || !raw.startsWith('/')) return fallback;
  if (/\/gemini\//i.test(raw) || /^\/api\/v2\/tt$/i.test(raw)) {
    return fallback;
  }
  return raw;
}

const usedServerRoutes = new Set<string>();
function resolveUniqueEnvRoute(envKey: string, fallback: string): string {
  const candidate = resolveEnvRoute(envKey, fallback);
  if (usedServerRoutes.has(candidate)) {
    console.warn(
      `[RouteConfig] Duplicate path "${candidate}" for ${envKey}; falling back to "${fallback}".`
    );
    usedServerRoutes.add(fallback);
    return fallback;
  }
  usedServerRoutes.add(candidate);
  return candidate;
}

const SERVER_ROUTES = {
  boardScan: resolveUniqueEnvRoute('API_ROUTE_BOARD_SCAN', '/api/v2/vision/scan-board'),
  explain: resolveUniqueEnvRoute('API_ROUTE_EXPLAIN', '/api/v2/coach/explain'),
  ownership: resolveUniqueEnvRoute('API_ROUTE_OWNERSHIP', '/api/v2/vault/ownership'),
  engineHealth: resolveUniqueEnvRoute('API_ROUTE_ENGINE_HEALTH', '/api/v2/engine/health'),
  engineVersion: resolveUniqueEnvRoute('API_ROUTE_ENGINE_VERSION', '/api/v2/engine/version'),
  engineAutoUpdate: resolveUniqueEnvRoute('API_ROUTE_ENGINE_AUTO_UPDATE', '/api/v2/engine/auto-update'),
  vaultPublicKeys: '/api/v2/vault/public-keys',
  vaultAuthStatus: '/api/v2/vault/auth-status',
  vaultAdminClaim: '/api/v2/vault/admin/claim',
  vaultAdminLogin: '/api/v2/vault/admin/login',
  vaultAdminLogout: '/api/v2/vault/admin/logout',
  vaultIssueToken: '/api/v2/vault/issue-token',
  vaultVerify: '/api/v2/vault/verify',
  vaultRotate: '/api/v2/vault/rotate',
  vaultPolicy: '/api/v2/vault/policy',
  onlineBootstrap: '/api/v2/online/bootstrap',
  onlineProfile: '/api/v2/online/profile',
  cloudNodes: '/api/v2/cloud/nodes',
  mobileAuthStart: '/api/v2/auth/mobile-session',
  mobileAuthComplete: '/api/v2/auth/mobile-session/complete',
  mobileAuthPoll: '/api/v2/auth/mobile-session/poll',
  humanAuthConfig: '/api/v2/auth/human-config',
  humanAuthVerify: '/api/v2/auth/verify-human',
  chessValidateMove: '/api/v2/chess/validate-move',
  streamCapabilities: '/api/v2/stream/capabilities',
} as const;

const { defaultFirebaseHttpsUrl: DEFAULT_FIREBASE_HTTPS_URL, firebaseProjectId: FIREBASE_PROJECT_ID } =
  (() => {
    try {
      const cfgRaw = fs.readFileSync(path.resolve(process.cwd(), 'firebase-applet-config.json'), 'utf8');
      const cfg = JSON.parse(cfgRaw) as { authDomain?: unknown; projectId?: unknown };
      const projectId =
        typeof cfg.projectId === 'string' && cfg.projectId.trim()
          ? cfg.projectId.trim()
          : 'sage-catbird-jg33w';
      if (typeof cfg.authDomain === 'string' && cfg.authDomain.trim()) {
        return {
          firebaseProjectId: projectId,
          defaultFirebaseHttpsUrl: `https://${cfg.authDomain.trim().replace(/^https?:\/\//i, '').replace(/\/+$/, '')}`,
        };
      }
      return {
        firebaseProjectId: projectId,
        defaultFirebaseHttpsUrl: `https://${projectId}.firebaseapp.com`,
      };
    } catch {
      return {
        firebaseProjectId: 'sage-catbird-jg33w',
        defaultFirebaseHttpsUrl: 'https://sage-catbird-jg33w.firebaseapp.com',
      };
    }
  })();

function getFirebaseAdminAuth() {
  const existingApp = getAdminApps().find((a) => a.name === 'id-token-verifier');
  const adminApp =
    existingApp ??
    initializeAdminApp({ projectId: FIREBASE_PROJECT_ID }, 'id-token-verifier');
  return getAdminAuth(adminApp);
}

function sanitizeCloudRegion(raw: unknown, fallback: string): string {
  if (typeof raw !== 'string') return fallback;
  const trimmed = raw.trim().toLowerCase();
  if (!trimmed || /^aiza|^akia|^asia/i.test(trimmed)) return fallback;
  if (!/^[a-z0-9]{2,16}(-[a-z0-9]+)*$/.test(trimmed)) return fallback;
  return trimmed.slice(0, 32);
}

function detectServerCloudRuntime(): { provider: 'gcp' | 'local'; region: string } {
  if (
    process.env.K_SERVICE ||
    process.env.CLOUD_RUN_JOB ||
    process.env.GOOGLE_CLOUD_PROJECT ||
    process.env.GCP_PROJECT
  ) {
    return {
      provider: 'gcp',
      region: sanitizeCloudRegion(
        process.env.GOOGLE_CLOUD_REGION || process.env.GCP_CLOUD_REGION,
        'firebase-https'
      ),
    };
  }
  return {
    provider: 'local',
    region: sanitizeCloudRegion(process.env.GCP_CLOUD_REGION, 'firebase-https'),
  };
}

function sanitizePublicCloudUrl(raw: unknown): string {
  if (typeof raw !== 'string') return '';
  const trimmed = raw.trim();
  if (!trimmed) return '';
  try {
    const parsed = new URL(trimmed);
    if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
      return '';
    }
    return trimmed.replace(/\/+$/, '');
  } catch {
    return '';
  }
}

function timingSafeEqualString(a: string, b: string): boolean {
  const hashA = crypto.createHash('sha256').update(a, 'utf8').digest();
  const hashB = crypto.createHash('sha256').update(b, 'utf8').digest();
  return crypto.timingSafeEqual(hashA, hashB);
}

function getGeminiClient(): GoogleGenAI {
  const apiKey = (process.env.GEMINI_API_KEY ?? '').trim();
  if (!apiKey || /^MY_[A-Z0-9_]+$/.test(apiKey)) {
    throw new Error('مفتاح GEMINI_API_KEY غير مضبوط في إعدادات الخادم.');
  }
  return new GoogleGenAI({
    apiKey,
    httpOptions: {
      headers: {
        'User-Agent': 'aistudio-build',
      },
    },
  });
}

function extractGeminiHttpError(
  error: unknown,
  fallbackMessage: string
): { status: number; message: string } {
  const rawMessage = error instanceof Error ? error.message : fallbackMessage;
  const typed = error as { status?: unknown; code?: unknown };
  let status =
    typeof typed?.status === 'number' && typed.status >= 400 && typed.status < 600
      ? typed.status
      : typeof typed?.code === 'number' && typed.code >= 400 && typed.code < 600
      ? typed.code
      : 500;
  let message = rawMessage || fallbackMessage;

  if (rawMessage.trim().startsWith('{')) {
    try {
      const parsed = JSON.parse(rawMessage) as {
        error?: { code?: unknown; message?: unknown };
      };
      if (typeof parsed.error?.code === 'number' && parsed.error.code >= 400 && parsed.error.code < 600) {
        status = parsed.error.code;
      }
      if (typeof parsed.error?.message === 'string' && parsed.error.message.trim()) {
        message = parsed.error.message.trim();
      }
    } catch {
      // keep original message
    }
  }

  return { status, message };
}

async function startServer() {
  const startupStatus = ensureStartupFilesystem(SERVER_APP_VERSION);
  if (startupStatus.createdItems.length > 0) {
    console.info(
      `[StartupBootstrap] Provisioned initial runtime paths: ${startupStatus.createdItems.join(', ')}`
    );
  }
  if (startupStatus.missingCriticalAssets.length > 0) {
    console.warn(
      `[StartupBootstrap] Missing project assets detected: ${startupStatus.missingCriticalAssets.join(', ')}`
    );
  }

  const app = express();
  app.set('trust proxy', 1);
  app.disable('x-powered-by');

  type FirebaseTokenVerifyResult =
    | { ok: true; uid: string }
    | { ok: false; errorCode: string; retryable: boolean; message: string };

  const verifyFirebaseIdTokenDetailed = async (
    idToken: string
  ): Promise<FirebaseTokenVerifyResult> => {
    const cleaned = idToken.trim();
    if (!cleaned || cleaned.length > 8192) {
      return {
        ok: false,
        errorCode: 'FIREBASE_TOKEN_INVALID',
        retryable: false,
        message: 'رمز جلسة Firebase غير صالح أو مفقود.',
      };
    }
    try {
      const decoded = await getFirebaseAdminAuth().verifyIdToken(cleaned);
      if (decoded?.uid) {
        return { ok: true, uid: decoded.uid };
      }
      return {
        ok: false,
        errorCode: 'FIREBASE_TOKEN_INVALID',
        retryable: false,
        message: 'رمز جلسة Firebase لا يحتوي على معرّف مستخدم.',
      };
    } catch (err) {
      const code =
        err && typeof err === 'object' && 'code' in err && typeof (err as { code?: unknown }).code === 'string'
          ? (err as { code: string }).code
          : '';
      const rawMsg = err instanceof Error ? err.message : String(err);
      const lower = `${code} ${rawMsg}`.toLowerCase();
      const isTransient =
        lower.includes('network') ||
        lower.includes('timeout') ||
        lower.includes('etimedout') ||
        lower.includes('econnreset') ||
        lower.includes('enotfound') ||
        lower.includes('eai_again') ||
        lower.includes('fetch') ||
        lower.includes('certificate') ||
        code === 'auth/internal-error';
      console.warn('[FirebaseIdToken] verifyIdToken failed:', {
        code: code || 'unknown',
        retryable: isTransient,
        message: rawMsg.slice(0, 180),
      });
      return {
        ok: false,
        errorCode: isTransient ? 'AUTH_SERVICE_UNAVAILABLE' : 'FIREBASE_TOKEN_INVALID',
        retryable: isTransient,
        message: isTransient
          ? 'خدمة التحقق من الجلسة غير متاحة مؤقتاً، يُرجى إعادة المحاولة.'
          : 'رمز جلسة Firebase غير صالح أو منتهي الصلاحية.',
      };
    }
  };

  const verifyFirebaseIdToken = async (idToken: string): Promise<{ uid: string } | null> => {
    const res = await verifyFirebaseIdTokenDetailed(idToken);
    return res.ok ? { uid: res.uid } : null;
  };

  const onlineChessHub = new OnlineChessHub(getExpectedServerId, verifyFirebaseIdToken);
  const rtmpRelayHub = new RtmpRelayHub(getExpectedServerId);
  const extraTrustedOrigins = new Set<string>();
  const addTrustedOrigin = (rawUrl: string | undefined) => {
    const clean = sanitizePublicCloudUrl(rawUrl);
    if (!clean) return;
    try {
      extraTrustedOrigins.add(new URL(clean).origin);
    } catch {
      // ignore invalid origin
    }
  };
  addTrustedOrigin(process.env.APP_URL);
  addTrustedOrigin(process.env.GCP_CLOUD_ENDPOINT_URL);
  for (const part of (process.env.ALLOWED_CORS_ORIGINS ?? '').split(',')) {
    addTrustedOrigin(part);
  }

  const isTrustedRequestOrigin = (req: http.IncomingMessage): boolean => {
    const origin = req.headers.origin;
    if (!origin || typeof origin !== 'string') {
      return true;
    }
    let parsedOrigin: URL;
    try {
      parsedOrigin = new URL(origin);
    } catch {
      return false;
    }
    if (
      parsedOrigin.protocol !== 'https:' &&
      parsedOrigin.protocol !== 'http:' &&
      parsedOrigin.protocol !== 'capacitor:'
    ) {
      return false;
    }
    if (
      origin === 'https://localhost' ||
      origin === 'http://localhost' ||
      origin === 'capacitor://localhost'
    ) {
      return true;
    }
    if (extraTrustedOrigins.has(parsedOrigin.origin)) {
      return true;
    }
    const rawHost = req.headers['x-forwarded-host'] || req.headers.host;
    const rawHostStr = Array.isArray(rawHost) ? rawHost[0] : rawHost;
    const host = typeof rawHostStr === 'string' ? rawHostStr.split(',')[0].trim() : '';
    if (!host) return false;
    return (
      parsedOrigin.host === host &&
      (parsedOrigin.protocol === 'https:' || parsedOrigin.protocol === 'http:')
    );
  };

  app.use(
    helmet({
      frameguard: false,
      crossOriginEmbedderPolicy: false,
      crossOriginResourcePolicy: { policy: 'cross-origin' },
      crossOriginOpenerPolicy: { policy: 'same-origin-allow-popups' },
      referrerPolicy: { policy: 'strict-origin-when-cross-origin' },
      contentSecurityPolicy: {
        useDefaults: true,
        directives: {
          'default-src': ["'self'"],
          'script-src': [
            "'self'",
            "'unsafe-inline'",
            "'wasm-unsafe-eval'",
            'https://apis.google.com',
            'https://www.google.com',
            'https://www.gstatic.com',
            'https://challenges.cloudflare.com',
            'https://www.recaptcha.net',
          ],
          'style-src': ["'self'", "'unsafe-inline'", 'https://fonts.googleapis.com'],
          'font-src': ["'self'", 'https://fonts.gstatic.com', 'data:'],
          'img-src': [
            "'self'",
            'data:',
            'blob:',
            'https://graph.facebook.com',
            'https://*.fbcdn.net',
            'https://*.fbsbx.com',
            'https://lh3.googleusercontent.com',
            'https://*.googleusercontent.com',
            'https://www.gstatic.com',
          ],
          'connect-src': ["'self'", 'https:', 'wss:', 'ws:'],
          'frame-src': [
            "'self'",
            `https://${FIREBASE_PROJECT_ID}.firebaseapp.com`,
            `https://${FIREBASE_PROJECT_ID}.web.app`,
            'https://www.facebook.com',
            'https://web.facebook.com',
            'https://challenges.cloudflare.com',
            'https://www.google.com',
            'https://www.recaptcha.net',
          ],
          'worker-src': ["'self'", 'blob:'],
          'media-src': ["'self'", 'blob:'],
          'object-src': ["'none'"],
          'base-uri': ["'self'"],
          'frame-ancestors': [
            "'self'",
            'https://aistudio.google.com',
            'https://*.google.com',
            'https://*.googleusercontent.com',
          ],
        },
      },
    })
  );

  const apiGeneralLimiter = rateLimit({
    windowMs: 60_000,
    limit: 150,
    standardHeaders: 'draft-7',
    legacyHeaders: false,
    message: { error: 'تم تجاوز حد الطلبات المسموح به. يرجى المحاولة بعد قليل.' },
  });

  const aiRateLimiter = rateLimit({
    windowMs: 60_000,
    limit: 24,
    standardHeaders: 'draft-7',
    legacyHeaders: false,
    message: { error: 'تم تجاوز حد طلبات التحليل المؤقت. انتظر دقيقة ثم أعد المحاولة.' },
  });

  const authRateLimiter = rateLimit({
    windowMs: 5 * 60_000,
    limit: 40,
    standardHeaders: 'draft-7',
    legacyHeaders: false,
    message: { error: 'تم تجاوز حد محاولات المصادقة المؤقت. انتظر قليلاً.' },
  });

  const moveValidationLimiter = rateLimit({
    windowMs: 60_000,
    limit: 90,
    standardHeaders: 'draft-7',
    legacyHeaders: false,
    message: { error: 'تم تجاوز حد التحقق من النقلات. تمهل قليلاً.' },
  });

  app.use((req: Request, res: Response, next: express.NextFunction) => {
    res.setHeader('Permissions-Policy', 'camera=*, microphone=*, display-capture=*');
    if (req.path.startsWith('/api')) {
      const origin = req.headers.origin;
      if (origin && !isTrustedRequestOrigin(req)) {
        res.status(403).json({ error: 'مصدر الطلب غير موثوق (Untrusted origin rejected).' });
        return;
      }
      if (origin && isTrustedRequestOrigin(req)) {
        res.setHeader('Access-Control-Allow-Origin', origin);
        res.setHeader('Vary', 'Origin');
      }
      res.setHeader('Access-Control-Allow-Methods', 'GET, POST, OPTIONS');
      res.setHeader(
        'Access-Control-Allow-Headers',
        'Content-Type, Authorization, X-ChessVision-Server-Id, X-API-Key, X-Firebase-Id-Token, X-Firebase-AppCheck'
      );
      if (req.method === 'OPTIONS') {
        res.status(204).end();
        return;
      }
    }
    next();
  });
  app.use('/api', apiGeneralLimiter);
  app.use(express.json({ limit: '4mb' }));

  const extractBearerToken = (req: Request): string => {
    const auth = req.headers.authorization;
    if (!auth || typeof auth !== 'string') return '';
    const match = /^Bearer\s+(.+)$/i.exec(auth.trim());
    return match ? match[1].trim() : '';
  };

  const extractHeaderValue = (req: Request, name: string): string => {
    const raw = req.headers[name.toLowerCase()];
    if (Array.isArray(raw)) return (raw[0] ?? '').trim();
    return typeof raw === 'string' ? raw.trim() : '';
  };

  const hasMatchingServerId = (req: Request): boolean => {
    const incomingId = extractHeaderValue(req, 'x-chessvision-server-id');
    if (!incomingId) return false;
    return timingSafeEqualString(incomingId, getExpectedServerId());
  };

  const hasValidServerApiKey = (req: Request): boolean => {
    const configuredKey = (process.env.SERVER_API_KEY ?? '').trim();
    if (!configuredKey) return false;
    const headerKey = extractHeaderValue(req, 'x-api-key');
    if (headerKey && timingSafeEqualString(headerKey, configuredKey)) {
      return true;
    }
    const bearer = extractBearerToken(req);
    if (bearer && timingSafeEqualString(bearer, configuredKey)) {
      return true;
    }
    return false;
  };

  const getClientRateKey = (req: Request): string => {
    const forwarded = req.headers['x-forwarded-for'];
    const raw = Array.isArray(forwarded) ? forwarded[0] : forwarded;
    return (typeof raw === 'string' && raw.split(',')[0].trim()) || req.ip || 'local';
  };

  const requireTrustedServerChannel = (
    req: Request,
    res: Response,
    next: express.NextFunction
  ): void => {
    if (!isTrustedRequestOrigin(req)) {
      res.status(403).json({ error: 'مصدر الطلب غير موثوق (Origin rejected).' });
      return;
    }
    if (!hasMatchingServerId(req)) {
      res.status(403).json({
        error: 'معرّف الخادم (X-ChessVision-Server-Id) مفقود أو غير مطابق.',
      });
      return;
    }
    next();
  };

  const requireVerifiedCaller = (
    req: Request,
    res: Response,
    next: express.NextFunction
  ): void => {
    if (!isTrustedRequestOrigin(req)) {
      res.status(403).json({ error: 'مصدر الطلب غير موثوق (Origin rejected).' });
      return;
    }
    if (!hasMatchingServerId(req)) {
      res.status(403).json({
        error: 'معرّف الخادم (X-ChessVision-Server-Id) مفقود أو غير مطابق.',
      });
      return;
    }
    if (hasValidServerApiKey(req)) {
      next();
      return;
    }
    const bearer = extractBearerToken(req);
    if (!bearer) {
      res.status(401).json({
        error: 'غير مصرّح: يلزم رمز تحقق Ed25519 صالح (Bearer) أو مفتاح API.',
      });
      return;
    }
    const verified = cryptoKeyVault.verifySignedToken(bearer);
    if (!verified.valid || !verified.payload) {
      res.status(401).json({
        error: verified.reason || 'رمز التفويض غير صالح أو منتهي الصلاحية.',
      });
      return;
    }
    const scope = verified.payload.scope;
    const isAllowedScope =
      scope === 'engine:verified' ||
      scope === 'vision:client' ||
      scope === 'rtmp:relay' ||
      scope === 'online:ws' ||
      cryptoKeyVault.verifyAdminSession(bearer);
    if (!isAllowedScope) {
      res.status(403).json({ error: 'صلاحيات الرمز غير كافية للوصول إلى هذا المسار.' });
      return;
    }
    next();
  };

  const requireAdminAuthorization = (
    req: Request,
    res: Response,
    next: express.NextFunction
  ): void => {
    if (!isTrustedRequestOrigin(req)) {
      res.status(403).json({ error: 'Untrusted origin rejected.' });
      return;
    }
    if (!hasMatchingServerId(req)) {
      res.status(403).json({
        error: 'Invalid or missing X-ChessVision-Server-Id.',
      });
      return;
    }
    const bearer = extractBearerToken(req);
    if (!cryptoKeyVault.verifyAdminSession(bearer)) {
      res.status(401).json({
        error: 'Admin authorization required.',
        requiresAdminAuth: true,
        authStatus: cryptoKeyVault.getAuthStatus(''),
      });
      return;
    }
    next();
  };

  // Serve updated or bundled Stockfish WASM/JS worker files dynamically (kept accessible for local offline WASM/PWA worker)
  app.get('/stockfish/:filename', (req: Request, res: Response, next: express.NextFunction) => {
    const requested = typeof req.params.filename === 'string' ? req.params.filename : '';
    const resolved = resolveStockfishAssetPath(requested);
    if (!resolved) {
      next();
      return;
    }
    res.setHeader(
      'Content-Type',
      resolved.cleanName.endsWith('.wasm')
        ? 'application/wasm'
        : 'application/javascript; charset=utf-8'
    );
    res.setHeader('Cache-Control', 'no-cache');
    res.sendFile(resolved.filePath);
  });

  // Engine Health Check Endpoint (verifies matching Server ID)
  app.get(SERVER_ROUTES.engineHealth, requireTrustedServerChannel, (_req: Request, res: Response) => {
    const active = getActiveEngineDescriptors();
    const cloudRuntime = detectServerCloudRuntime();
    res.json({
      ok: fs.existsSync(active.nodeEnginePath),
      appVersion: SERVER_APP_VERSION,
      serverId: getExpectedServerId(),
      serverTime: Date.now(),
      engine: active.wasmScript.replace(/\.js$/i, ''),
      installedVersion: active.installedVersion,
      installedSource: active.installedSource,
      wasmScript: active.wasmScript,
      asmScript: active.asmScript,
      updatedAt: active.updatedAt,
      cloudProvider: cloudRuntime.provider,
      cloudRegion: cloudRuntime.region,
      geminiConfigured: Boolean((process.env.GEMINI_API_KEY ?? '').trim()),
      startupBootstrap: (() => {
        const boot = getStartupBootstrapStatus();
        return {
          initialized: boot.initialized,
          directoriesReady: boot.directoriesReady,
          totalDirectories: boot.totalDirectories,
          requiredFilesReady: boot.requiredFilesReady,
          totalRequiredFiles: boot.totalRequiredFiles,
        };
      })(),
    });
  });

  // Check Official Stockfish Release & Installed Version (Protected)
  app.get(SERVER_ROUTES.engineVersion, requireVerifiedCaller, async (_req: Request, res: Response) => {
    res.setHeader('Cache-Control', 'no-store');
    try {
      const status = await checkStockfishOfficialVersion();
      res.json(status);
    } catch (error) {
      const message =
        error instanceof Error ? error.message : 'تعذر فحص أحدث إصدار لمحرك Stockfish.';
      res.status(500).json({ error: message });
    }
  });

  // Authenticated Official Stockfish Auto-Update Endpoint
  app.post(
    SERVER_ROUTES.engineAutoUpdate,
    requireAdminAuthorization,
    async (_req: Request, res: Response) => {
      try {
        const result = await performStockfishAutoUpdate();
        res.json(result);
      } catch (error) {
        const message =
          error instanceof Error ? error.message : 'فشل التحديث التلقائي لمحرك Stockfish.';
        console.error(`[${SERVER_ROUTES.engineAutoUpdate}]`, sanitizeErrorForLog(message));
        res.status(502).json({ error: message });
      }
    }
  );

  // Gemini Grandmaster Multilingual Commentary Endpoint (Protected + Rate Limited + FEN Validated)
  app.post(
    SERVER_ROUTES.explain,
    aiRateLimiter,
    requireVerifiedCaller,
    async (req: Request, res: Response) => {
      try {
        const body = (req.body && typeof req.body === 'object' ? req.body : {}) as {
          fen?: string;
          lastMoveSan?: string;
          lastMoveUci?: string;
          bestMoveSan?: string;
          bestMoveUci?: string;
          evaluationLabel?: string;
          turn?: 'w' | 'b';
          topLineSan?: string[];
          playerElo?: number;
          language?: string;
        };
        const {
          fen,
          lastMoveSan,
          lastMoveUci,
          bestMoveSan,
          bestMoveUci,
          evaluationLabel,
          turn,
          topLineSan,
          playerElo,
          language = 'ar',
        } = body;

        if (!fen || typeof fen !== 'string' || fen.length > 140) {
          res.status(400).json({ error: 'الوضعية FEN مطلوبة للشرح.' });
          return;
        }

        let validatedChess: Chess;
        try {
          validatedChess = new Chess(fen.trim());
        } catch {
          res.status(400).json({ error: 'وضعية FEN المرسلة غير صالحة شطرنجياً.' });
          return;
        }

        const sanitizeChessToken = (raw: unknown, maxLen = 16): string =>
          typeof raw === 'string'
            ? raw.replace(/[^a-zA-Z0-9+#=x.\-_ ]/g, '').trim().slice(0, maxLen)
            : '';

        const safeFen = validatedChess.fen();
        const safeLastSan = sanitizeChessToken(lastMoveSan);
        const safeLastUci = sanitizeChessToken(lastMoveUci, 8);
        const safeBestSan = sanitizeChessToken(bestMoveSan);
        const safeBestUci = sanitizeChessToken(bestMoveUci, 8);
        const safeEval = sanitizeChessToken(evaluationLabel, 20) || '0.00';
        const safeTopLine = Array.isArray(topLineSan)
          ? topLineSan
              .slice(0, 10)
              .map((m) => sanitizeChessToken(m))
              .filter(Boolean)
          : [];

        const ai = getGeminiClient();
        const targetLangMap: Record<string, string> = {
          ar: 'Arabic',
          en: 'English',
          ru: 'Russian',
          zh: 'Simplified Chinese',
          fr: 'French',
        };
        const targetLangName = targetLangMap[language] ?? 'Arabic';
        const turnLabel =
          (turn === 'w' || turn === 'b' ? turn : validatedChess.turn()) === 'w' ? 'White' : 'Black';
        const eloContext =
          typeof playerElo === 'number' && Number.isFinite(playerElo)
            ? `Target player rating: ${Math.max(400, Math.min(3500, Math.round(playerElo)))} Elo (adapt tactical depth accordingly).`
            : '';
        const prompt = [
          `Current FEN: ${safeFen}`,
          eloContext,
          safeLastSan
            ? `Last detected move: ${safeLastSan} (${safeLastUci})`
            : 'Starting or custom position.',
          `Side to move: ${turnLabel}`,
          `Stockfish evaluation (White perspective): ${safeEval}`,
          safeBestSan
            ? `Stockfish best move: ${safeBestSan} (${safeBestUci})`
            : 'No legal move available (game over).',
          safeTopLine.length > 0 ? `Principal variation: ${safeTopLine.join(' ')}` : '',
          `Explain concisely and clearly in ${targetLangName} in 2 to 3 natural sentences: how the recent move affects tactical balance or central control, and why Stockfish's recommended move is optimal right now. Write clean, continuous prose suitable for direct text-to-speech without markdown symbols, bullet lists, or asterisks.`,
        ]
          .filter(Boolean)
          .join('\n');

        const response = await ai.models.generateContent({
          model: 'gemini-4-hydrogen',
          contents: prompt,
          config: {
            thinkingConfig: { thinkingLevel: ThinkingLevel.LOW },
            systemInstruction: `You are a chess Grandmaster and coach explaining Stockfish analysis concisely in ${targetLangName} for direct voice narration, without markdown formatting or bullet symbols.`,
          },
        });

        const explanation = (response.text ?? '').trim();
        if (!explanation) {
          res.status(502).json({ error: 'لم يتم استلام شرح من النموذج اللغوي.' });
          return;
        }

        res.json({ explanation });
      } catch (error) {
        const { status, message } = extractGeminiHttpError(error, 'فشل توليد الشرح التحليلي');
        console.error(`[${SERVER_ROUTES.explain}]`, status, sanitizeErrorForLog(message));
        res.status(status).json({ error: sanitizeErrorForLog(message) });
      }
    }
  );

  // Gemini Vision Board-to-FEN Position Scanner Endpoint (Protected + Rate Limited)
  app.post(
    SERVER_ROUTES.boardScan,
    aiRateLimiter,
    requireVerifiedCaller,
    async (req: Request, res: Response) => {
    try {
      const {
        imageBase64,
        mimeType = 'image/jpeg',
        playerColor = 'white',
        visualHintRows,
      } = req.body as {
        imageBase64?: string;
        mimeType?: string;
        playerColor?: 'white' | 'black';
        visualHintRows?: string[];
      };

      const isBlackPerspective = playerColor === 'black';
      const sanitizedHintRows =
        Array.isArray(visualHintRows) &&
        visualHintRows.length === 8 &&
        visualHintRows.every((r) => typeof r === 'string' && r.length === 8)
          ? visualHintRows
          : null;

      if (!imageBase64 || typeof imageBase64 !== 'string') {
        res.status(400).json({ error: 'بيانات الصورة مطلوبة لقراءة وضعية الرقعة.' });
        return;
      }

      const cleanedBase64 = imageBase64.replace(/^data:image\/[a-zA-Z0-9+.-]+;base64,/, '');
      if (cleanedBase64.length < 100) {
        res.status(400).json({ error: 'الصورة المرسلة فارغة أو غير صالحة.' });
        return;
      }

      const ai = getGeminiClient();
      const response = await ai.models.generateContent({
        model: 'gemini-4-hydrogen',
        contents: {
          parts: [
            {
              inlineData: {
                mimeType: mimeType === 'image/png' ? 'image/png' : 'image/jpeg',
                data: cleanedBase64,
              },
            },
            {
              text: [
                'Analyze this chessboard image carefully square by square as an 8x8 matrix in visual screen order.',
                'Read strictly from the TOP row of the image (index 0) down to the BOTTOM row of the image (index 7), and from LEFT column (index 0) to RIGHT column (index 7).',
                'Do NOT mentally rotate or flip the board even if Black pieces are at the bottom — report the exact pieces as they appear visually in the image.',
                'The bottom half of the image (rows 4..7) represents the user side, and the top half (rows 0..3) represents the opponent side.',
                'Use standard FEN piece letters: uppercase PNBRQK for White pieces (lighter color), lowercase pnbrqk for Black pieces (darker color), and digits 1-8 for consecutive empty squares in each row (or "." per empty square).',
                'Return "ranks" as an array of exactly 8 strings (top visual row down to bottom visual row), where each row sums to exactly 8 squares.',
                `The player is playing as ${isBlackPerspective ? 'Black ("b")' : 'White ("w")'} from the bottom half. Ignore random hand shadows or borders.`,
                ...(sanitizedHintRows
                  ? [
                      'Reference OpenCV pixel occupancy scan in exact screen order (W=white piece, B=black piece, .=empty) to avoid skipping/shifting pieces or hallucinating pieces on empty squares — verify visually for exact piece type (P/N/B/R/Q/K):',
                      sanitizedHintRows.join(' / '),
                    ]
                  : []),
                'Set "turn" to whose move it appears to be ("w" or "b"), preferring the player side if the opponent just moved.',
              ].join('\n'),
            },
          ],
        },
        config: {
          thinkingConfig: { thinkingLevel: ThinkingLevel.MEDIUM },
          systemInstruction:
            'You are a precision chess board computer-vision parser. Always read the 8x8 grid strictly in visual top-to-bottom, left-to-right order without rotating coordinates.',
          responseMimeType: 'application/json',
          responseSchema: {
            type: Type.OBJECT,
            properties: {
              ranks: {
                type: Type.ARRAY,
                items: { type: Type.STRING },
                description:
                  'Exactly 8 row strings from visual top row (index 0) to visual bottom row (index 7), left to right.',
              },
              turn: {
                type: Type.STRING,
                description: 'Side to move: "w" or "b".',
              },
              notes: {
                type: Type.STRING,
                description: 'Brief Arabic note describing the detected board state.',
              },
            },
          },
        },
      });

      const rawText = (response.text ?? '').trim();
      if (!rawText) {
        res.status(502).json({ error: 'لم يتمكن النموذج من قراءة الصورة.' });
        return;
      }

      const cleanJsonText = rawText
        .replace(/^```(?:json)?\s*/i, '')
        .replace(/\s*```$/i, '')
        .trim();

      let parsed: {
        ranks?: string[];
        turn?: string;
        notes?: string;
      };
      try {
        parsed = JSON.parse(cleanJsonText) as {
          ranks?: string[];
          turn?: string;
          notes?: string;
        };
      } catch {
        res.status(502).json({
          error: 'أعاد نموذج الرؤية استجابة غير صالحة (ليست JSON). يرجى إعادة المحاولة.',
        });
        return;
      }

      if (!Array.isArray(parsed.ranks) || parsed.ranks.length !== 8) {
        res.status(422).json({
          error: 'تعذر استخراج صفوف الرقعة الثمانية بدقة. قرّب الإطار الأزرق حول المربعات الـ 64 وحاول مجدداً.',
        });
        return;
      }

      // Parse visual screen-space 8x8 matrix (top-to-bottom, left-to-right)
      const screenMatrix: string[][] = [];
      let whiteKings = 0;
      let blackKings = 0;

      for (const rawRank of parsed.ranks) {
        const cleanRank = String(rawRank).trim();
        const expanded: string[] = [];
        for (const ch of cleanRank) {
          if (ch >= '1' && ch <= '8') {
            const empties = Number(ch);
            for (let k = 0; k < empties; k++) expanded.push('');
          } else if (ch === '.' || ch === '_' || ch === '-') {
            expanded.push('');
          } else if ('pnbrqkPNBRQK'.includes(ch)) {
            if (ch === 'K') whiteKings++;
            if (ch === 'k') blackKings++;
            expanded.push(ch);
          }
        }
        if (expanded.length !== 8) {
          res.status(422).json({
            error: 'تعذر محاذاة جميع الصفوف (8×8). يرجى ضبط الزوايا الأربع بدقة على حدود المربعات ثم المحاولة.',
          });
          return;
        }
        screenMatrix.push(expanded);
      }

      if (whiteKings !== 1 || blackKings !== 1) {
        res.status(422).json({
          error: 'لم يتم التعرف على الملكين بشكل صحيح. تأكد من شمول كامل الرقعة داخل الإطار السماوي.',
        });
        return;
      }

      // Programmatically flip 180 degrees when playing Black (bottom half is always player's area)
      const canonicalGrid: string[][] = isBlackPerspective
        ? Array.from({ length: 8 }, (_, r) =>
            Array.from({ length: 8 }, (_, c) => screenMatrix[7 - r][7 - c])
          )
        : screenMatrix;

      const normalizedRanks: string[] = canonicalGrid.map((row) => {
        let encoded = '';
        let emptyCount = 0;
        for (const sq of row) {
          if (sq === '') {
            emptyCount++;
          } else {
            if (emptyCount > 0) {
              encoded += String(emptyCount);
              emptyCount = 0;
            }
            encoded += sq;
          }
        }
        if (emptyCount > 0) encoded += String(emptyCount);
        return encoded;
      });

      const placement = normalizedRanks.join('/');

      // Infer plausible castling rights from actual king/rook positions
      let castling = '';
      if (canonicalGrid[7]?.[4] === 'K') {
        if (canonicalGrid[7]?.[7] === 'R') castling += 'K';
        if (canonicalGrid[7]?.[0] === 'R') castling += 'Q';
      }
      if (canonicalGrid[0]?.[4] === 'k') {
        if (canonicalGrid[0]?.[7] === 'r') castling += 'k';
        if (canonicalGrid[0]?.[0] === 'r') castling += 'q';
      }
      if (!castling) castling = '-';

      // Prefer the player's turn to immediately generate the optimal UCI reply
      const playerTurn: 'w' | 'b' = isBlackPerspective ? 'b' : 'w';
      const preferredTurn: 'w' | 'b' =
        parsed.turn === 'w' || parsed.turn === 'b' ? parsed.turn : playerTurn;
      const candidateA = `${placement} ${playerTurn} ${castling} - 0 1`;
      const altTurn: 'w' | 'b' = playerTurn === 'w' ? 'b' : 'w';
      const candidateB = `${placement} ${altTurn} ${castling} - 0 1`;

      let validFen: string | null = null;
      let resolvedTurn: 'w' | 'b' = preferredTurn;

      try {
        new Chess(candidateA);
        validFen = candidateA;
        resolvedTurn = playerTurn;
      } catch {
        try {
          new Chess(candidateB);
          validFen = candidateB;
          resolvedTurn = altTurn;
        } catch {
          validFen = null;
        }
      }

      if (!validFen) {
        res.status(422).json({
          error: 'الوضعية المقروءة غير صالحة قانونياً (ربما يوجد كش مزدوج أو بيادق في الصف الأول/الأخير). حاول ضبط الزوايا وإعادة المسح.',
        });
        return;
      }

      res.json({
        fen: validFen,
        turn: resolvedTurn,
        screenMatrix,
        flippedForBlack: isBlackPerspective,
        notes: parsed.notes ?? 'تمت قراءة الوضعية بنجاح.',
      });
    } catch (error) {
      const { status, message } = extractGeminiHttpError(
        error,
        'فشلت قراءة الرقعة بالذكاء الاصطناعي.'
      );
      console.error(`[${SERVER_ROUTES.boardScan}]`, status, sanitizeErrorForLog(message));
      res.status(status).json({ error: sanitizeErrorForLog(message) });
    }
  });

  // ==================== Cryptographic Key Vault & Rotation API ====================

  app.get(SERVER_ROUTES.vaultPublicKeys, requireTrustedServerChannel, (_req: Request, res: Response) => {
    res.setHeader('Cache-Control', 'no-store');
    res.json(cryptoKeyVault.getPublicKeyBundle());
  });

  app.get(SERVER_ROUTES.vaultAuthStatus, requireTrustedServerChannel, (req: Request, res: Response) => {
    res.setHeader('Cache-Control', 'no-store');
    res.json(cryptoKeyVault.getAuthStatus(extractBearerToken(req)));
  });

  app.get(SERVER_ROUTES.ownership, requireVerifiedCaller, (_req: Request, res: Response) => {
    res.setHeader('Cache-Control', 'no-store');
    res.json(cryptoKeyVault.getSignedOwnershipAttestation());
  });

  app.post(
    SERVER_ROUTES.vaultAdminClaim,
    authRateLimiter,
    requireTrustedServerChannel,
    (req: Request, res: Response) => {
      try {
        const body = (req.body && typeof req.body === 'object' ? req.body : {}) as { passcode?: unknown };
        const passcode = typeof body.passcode === 'string' ? body.passcode : '';
        const result = cryptoKeyVault.claimAdminPasscode(passcode, getClientRateKey(req));
        if (!result.ok) {
          const status = result.rateLimited ? 429 : result.error?.includes('already') ? 409 : 400;
          res.status(status).json({ error: result.error });
          return;
        }
        res.json({ ok: true, token: result.token });
      } catch (error) {
        const message = error instanceof Error ? error.message : 'Admin claim error.';
        res.status(500).json({ error: message });
      }
    }
  );

  app.post(
    SERVER_ROUTES.vaultAdminLogin,
    authRateLimiter,
    requireTrustedServerChannel,
    (req: Request, res: Response) => {
      try {
        const body = (req.body && typeof req.body === 'object' ? req.body : {}) as { passcode?: unknown };
        const passcode = typeof body.passcode === 'string' ? body.passcode : '';
        const result = cryptoKeyVault.loginWithPasscode(passcode, getClientRateKey(req));
        if (!result.ok) {
          res.status(result.rateLimited ? 429 : 401).json({ error: result.error });
          return;
        }
        res.json({ ok: true, token: result.token });
      } catch (error) {
        const message = error instanceof Error ? error.message : 'Admin login error.';
        res.status(500).json({ error: message });
      }
    }
  );

  app.post(SERVER_ROUTES.vaultAdminLogout, requireTrustedServerChannel, (req: Request, res: Response) => {
    const token = extractBearerToken(req);
    if (token) {
      cryptoKeyVault.revokeAdminSession(token);
    }
    res.json({ ok: true });
  });

  app.post(
    SERVER_ROUTES.vaultIssueToken,
    authRateLimiter,
    requireTrustedServerChannel,
    (req: Request, res: Response) => {
      const body = (req.body && typeof req.body === 'object' ? req.body : {}) as {
        subject?: unknown;
        scope?: unknown;
        ttlSeconds?: unknown;
        nonce?: unknown;
        timestamp?: unknown;
        clientPublicJwk?: unknown;
        clientProofB64Url?: unknown;
      };

      const rawScope =
        typeof body.scope === 'string' && body.scope.trim() ? body.scope.trim() : 'engine:verified';
      const allowedClientScopes = new Set([
        'engine:verified',
        'vision:client',
        'rtmp:relay',
        'online:ws',
      ]);
      if (!allowedClientScopes.has(rawScope)) {
        res.status(403).json({
          error: 'غير مصرّح بإصدار هذا النطاق من الصلاحيات عبر رمز العميل.',
        });
        return;
      }

    const nonce = typeof body.nonce === 'string' ? body.nonce.trim() : '';
    const timestamp = Number(body.timestamp);
    const replayCheck = cryptoKeyVault.consumeAntiReplayNonce(nonce, timestamp);
    if (!replayCheck.ok) {
      res.status(400).json({ error: replayCheck.error });
      return;
    }

    const popCheck = cryptoKeyVault.verifyClientPopProof({
      clientPublicJwk: (body.clientPublicJwk ?? {}) as {
        kty?: string;
        crv?: string;
        x?: string;
        y?: string;
      },
      clientProofB64Url:
        typeof body.clientProofB64Url === 'string' ? body.clientProofB64Url : '',
      nonce,
      timestamp,
    });
    if (!popCheck.ok) {
      res.status(403).json({ error: popCheck.error });
      return;
    }

    const subject =
      typeof body.subject === 'string' && body.subject.trim()
        ? body.subject.trim()
        : 'chessvision-client';
    const ttlSeconds =
      typeof body.ttlSeconds === 'number' && Number.isFinite(body.ttlSeconds)
        ? Math.min(300, Math.max(30, body.ttlSeconds))
        : 300;

    const issued = cryptoKeyVault.issueSignedToken({
      subject,
      scope: rawScope,
      ttlSeconds,
      clientThumbprint: popCheck.thumbprint,
    });
    res.json({
      ...issued,
      clientThumbprint: popCheck.thumbprint,
    });
  });

  app.post(SERVER_ROUTES.vaultVerify, requireTrustedServerChannel, (req: Request, res: Response) => {
    const body = (req.body && typeof req.body === 'object' ? req.body : {}) as { token?: unknown };
    const token = typeof body.token === 'string' ? body.token : '';
    res.json(cryptoKeyVault.verifySignedToken(token));
  });

  app.post(SERVER_ROUTES.vaultRotate, requireAdminAuthorization, (req: Request, res: Response) => {
    const body = (req.body && typeof req.body === 'object' ? req.body : {}) as { reason?: unknown };
    const reason =
      typeof body.reason === 'string' && body.reason.trim()
        ? body.reason.trim()
        : 'manual-programmatic-rotation';
    const rotatedKey = cryptoKeyVault.rotateKeys(reason);
    res.json({
      ok: true,
      rotatedKey,
      bundle: cryptoKeyVault.getPublicKeyBundle(),
    });
  });

  app.post(SERVER_ROUTES.vaultPolicy, requireAdminAuthorization, (req: Request, res: Response) => {
    const body = (req.body && typeof req.body === 'object' ? req.body : {}) as {
      autoRotateEnabled?: unknown;
      rotationIntervalSeconds?: unknown;
      graceWindowSeconds?: unknown;
    };
    const policy = cryptoKeyVault.updatePolicy({
      autoRotateEnabled:
        typeof body.autoRotateEnabled === 'boolean' ? body.autoRotateEnabled : undefined,
      rotationIntervalSeconds:
        typeof body.rotationIntervalSeconds === 'number'
          ? body.rotationIntervalSeconds
          : undefined,
      graceWindowSeconds:
        typeof body.graceWindowSeconds === 'number' ? body.graceWindowSeconds : undefined,
    });
    res.json({
      ok: true,
      policy,
      bundle: cryptoKeyVault.getPublicKeyBundle(),
    });
  });

  app.get(SERVER_ROUTES.onlineBootstrap, requireVerifiedCaller, (_req: Request, res: Response) => {
    res.json({
      rooms: onlineChessHub.getPublicLobbyRooms(),
      leaderboard: onlineChessHub.getLeaderboardSnapshot(),
      matchmaking: onlineChessHub.getMatchmakingStatusForPlayer(''),
      wsPath: '/ws/online-chess',
    });
  });

  app.post(
    SERVER_ROUTES.onlineProfile,
    requireVerifiedCaller,
    async (req: Request, res: Response) => {
      const body = (req.body && typeof req.body === 'object' ? req.body : {}) as {
        playerId?: unknown;
        name?: unknown;
        country?: unknown;
        platform?: unknown;
      };
      const fbIdToken = extractHeaderValue(req, 'x-firebase-id-token');
      let authenticatedUid = '';
      if (hasValidServerApiKey(req) && !fbIdToken) {
        authenticatedUid = typeof body.playerId === 'string' ? body.playerId.trim() : '';
      } else {
        if (!fbIdToken) {
          res.status(401).json({ error: 'تسجيل الدخول عبر Firebase مطلوب لتحديث ملف اللاعب.' });
          return;
        }
        const verified = await verifyFirebaseIdTokenDetailed(fbIdToken);
        if (!verified.ok) {
          res.status(verified.retryable ? 503 : 401).json({
            error: verified.message,
            code: verified.errorCode,
            retryable: verified.retryable,
          });
          return;
        }
        authenticatedUid = verified.uid;
        if (
          typeof body.playerId === 'string' &&
          body.playerId.trim() &&
          body.playerId.trim() !== authenticatedUid
        ) {
          res.status(403).json({ error: 'غير مصرح بتحديث ملف لاعب آخر.' });
          return;
        }
      }
      if (!authenticatedUid) {
        res.status(400).json({ error: 'معرّف اللاعب الموثق مطلوب.' });
        return;
      }
      const profile = onlineChessHub.registerProfileHttp(
        authenticatedUid,
        typeof body.name === 'string' ? body.name : 'Player',
        typeof body.country === 'string' ? body.country : 'INTL',
        typeof body.platform === 'string' ? body.platform : undefined
      );
      res.json({
        ok: true,
        profile,
        leaderboard: onlineChessHub.getLeaderboardSnapshot(),
      });
    }
  );

  app.get(SERVER_ROUTES.cloudNodes, requireTrustedServerChannel, (_req: Request, res: Response) => {
    const runtime = detectServerCloudRuntime();
    const customGcpUrl = sanitizePublicCloudUrl(process.env.GCP_CLOUD_ENDPOINT_URL);
    const gcpUrl = customGcpUrl || DEFAULT_FIREBASE_HTTPS_URL;
    const gcpRegion = customGcpUrl
      ? sanitizeCloudRegion(
          process.env.GCP_CLOUD_REGION || process.env.GOOGLE_CLOUD_REGION,
          'firebase-https'
        )
      : 'firebase-https';

    res.json({
      serverTime: Date.now(),
      runtimeProvider: runtime.provider,
      runtimeRegion: runtime.region,
      nodes: [
        {
          id: 'primary',
          provider: runtime.provider,
          region: runtime.region,
          url: '',
        },
        {
          id: 'gcp',
          provider: 'firebase-https',
          region: gcpRegion,
          url: gcpUrl,
        },
      ],
    });
  });

  app.get(SERVER_ROUTES.streamCapabilities, requireTrustedServerChannel, (_req: Request, res: Response) => {
    res.setHeader('Cache-Control', 'no-store');
    res.json(rtmpRelayHub.getCapabilities());
  });

  // Server-Side Authoritative Chess Move & Clock Validation
  app.post(
    SERVER_ROUTES.chessValidateMove,
    moveValidationLimiter,
    requireVerifiedCaller,
    async (req: Request, res: Response) => {
      try {
        const body = (req.body && typeof req.body === 'object' ? req.body : {}) as {
          fen?: unknown;
          from?: unknown;
          to?: unknown;
          promotion?: unknown;
          timeControlId?: unknown;
          elapsedMs?: unknown;
          whiteTimeMs?: unknown;
          blackTimeMs?: unknown;
          whiteUid?: unknown;
          blackUid?: unknown;
        };

        const rawFen = typeof body.fen === 'string' ? body.fen.trim() : '';
        const from = typeof body.from === 'string' ? body.from.trim().toLowerCase() : '';
        const to = typeof body.to === 'string' ? body.to.trim().toLowerCase() : '';
        const promotionRaw =
          typeof body.promotion === 'string' ? body.promotion.trim().toLowerCase() : 'q';
        const promotion =
          promotionRaw === 'q' || promotionRaw === 'r' || promotionRaw === 'b' || promotionRaw === 'n'
            ? promotionRaw
            : 'q';

        if (!rawFen || !/^[a-h][1-8]$/.test(from) || !/^[a-h][1-8]$/.test(to)) {
          res.status(400).json({
            error: 'إحداثيات النقلة أو وضعية الرقعة غير صالحة.',
            code: 'INVALID_COORDINATES',
          });
          return;
        }

        let chess: Chess;
        try {
          chess = new Chess(rawFen);
        } catch {
          res.status(400).json({
            error: 'وضعية FEN غير صالحة.',
            code: 'INVALID_FEN',
          });
          return;
        }

        const currentTurn = chess.turn();
        const whiteUid = typeof body.whiteUid === 'string' ? body.whiteUid.trim() : '';
        const blackUid = typeof body.blackUid === 'string' ? body.blackUid.trim() : '';
        const isValidParticipantUid = (uid: string) => /^[a-zA-Z0-9_-]{2,128}$/.test(uid);
        if (
          !isValidParticipantUid(whiteUid) ||
          !isValidParticipantUid(blackUid) ||
          whiteUid === blackUid
        ) {
          res.status(400).json({
            error: 'بيانات لاعبي الغرفة (whiteUid/blackUid) مطلوبة وغير صالحة.',
            code: 'INVALID_PARTICIPANTS',
          });
          return;
        }

        const fbIdToken = extractHeaderValue(req, 'x-firebase-id-token');
        if (!hasValidServerApiKey(req)) {
          if (!fbIdToken) {
            res.status(401).json({
              error: 'تسجيل الدخول عبر Firebase مطلوب للتحقق من النقلة.',
              code: 'FIREBASE_TOKEN_MISSING',
            });
            return;
          }
          const decoded = await verifyFirebaseIdTokenDetailed(fbIdToken);
          if (!decoded.ok) {
            res.status(decoded.retryable ? 503 : 401).json({
              error: decoded.message,
              code: decoded.errorCode,
              retryable: decoded.retryable,
            });
            return;
          }
          if (currentTurn === 'w' && decoded.uid !== whiteUid) {
            res.status(403).json({
              error: 'غير مصرح بتحريك قطع الأبيض في هذا الدور.',
              code: 'NOT_YOUR_TURN',
            });
            return;
          }
          if (currentTurn === 'b' && decoded.uid !== blackUid) {
            res.status(403).json({
              error: 'غير مصرح بتحريك قطع الأسود في هذا الدور.',
              code: 'NOT_YOUR_TURN',
            });
            return;
          }
        } else if (fbIdToken) {
          const decoded = await verifyFirebaseIdTokenDetailed(fbIdToken);
          if (!decoded.ok) {
            res.status(decoded.retryable ? 503 : 401).json({
              error: decoded.message,
              code: decoded.errorCode,
              retryable: decoded.retryable,
            });
            return;
          }
          if (currentTurn === 'w' && decoded.uid !== whiteUid) {
            res.status(403).json({
              error: 'غير مصرح بتحريك قطع الأبيض في هذا الدور.',
              code: 'NOT_YOUR_TURN',
            });
            return;
          }
          if (currentTurn === 'b' && decoded.uid !== blackUid) {
            res.status(403).json({
              error: 'غير مصرح بتحريك قطع الأسود في هذا الدور.',
              code: 'NOT_YOUR_TURN',
            });
            return;
          }
        }

        let moveResult;
        try {
          moveResult = chess.move({ from, to, promotion });
        } catch {
          moveResult = null;
        }

        if (!moveResult) {
          res.status(422).json({
            error: 'نقلة شطرنج غير قانونية — تم رفضها من الخادم.',
            code: 'ILLEGAL_MOVE',
          });
          return;
        }

        const tcIncrementMap: Record<string, number> = {
          '3+2': 2000,
          '5+0': 0,
          '10+0': 0,
          '15+10': 10000,
        };
        const incrementMs =
          typeof body.timeControlId === 'string' && body.timeControlId in tcIncrementMap
            ? tcIncrementMap[body.timeControlId]
            : 0;

        const clampClock = (val: unknown, fallback: number): number =>
          typeof val === 'number' && Number.isFinite(val)
            ? Math.max(0, Math.min(7_200_000, Math.round(val)))
            : fallback;

        const prevWhiteMs = clampClock(body.whiteTimeMs, 300_000);
        const prevBlackMs = clampClock(body.blackTimeMs, 300_000);
        const safeElapsed =
          typeof body.elapsedMs === 'number' && Number.isFinite(body.elapsedMs)
            ? Math.max(0, Math.min(7_200_000, Math.round(body.elapsedMs)))
            : 0;

        const nextWhiteTimeMs =
          currentTurn === 'w' ? Math.max(0, prevWhiteMs - safeElapsed) + incrementMs : prevWhiteMs;
        const nextBlackTimeMs =
          currentTurn === 'b' ? Math.max(0, prevBlackMs - safeElapsed) + incrementMs : prevBlackMs;

        let nextStatus: 'playing' | 'finished' = 'playing';
        let nextWinner: '' | 'w' | 'b' | 'draw' = '';
        let nextReason = '';

        if (chess.isCheckmate()) {
          nextStatus = 'finished';
          nextWinner = currentTurn;
          nextReason = 'checkmate';
        } else if (chess.isStalemate()) {
          nextStatus = 'finished';
          nextWinner = 'draw';
          nextReason = 'stalemate';
        } else if (chess.isThreefoldRepetition()) {
          nextStatus = 'finished';
          nextWinner = 'draw';
          nextReason = 'threefold';
        } else if (chess.isInsufficientMaterial()) {
          nextStatus = 'finished';
          nextWinner = 'draw';
          nextReason = 'insufficient';
        } else if (chess.isDraw()) {
          nextStatus = 'finished';
          nextWinner = 'draw';
          nextReason = 'fivefold_or_fifty';
        }

        res.json({
          valid: true,
          fen: chess.fen(),
          turn: chess.turn(),
          from: moveResult.from,
          to: moveResult.to,
          san: moveResult.san,
          whiteTimeMs: nextWhiteTimeMs,
          blackTimeMs: nextBlackTimeMs,
          status: nextStatus,
          winner: nextWinner,
          endReason: nextReason,
        });
      } catch (err) {
        console.error(`[${SERVER_ROUTES.chessValidateMove}]`, sanitizeErrorForLog(err));
        res.status(500).json({ error: 'تعذر التحقق من قانونية النقلة على الخادم.' });
      }
    }
  );

  // Human Verification / Anti-Bot Protection (Cloudflare Turnstile / Google reCAPTCHA + PoP Fallback)
  app.get(SERVER_ROUTES.humanAuthConfig, requireTrustedServerChannel, (_req: Request, res: Response) => {
    const turnstileSiteKey = (process.env.VITE_TURNSTILE_SITE_KEY ?? '').trim();
    const recaptchaSiteKey = (process.env.VITE_RECAPTCHA_SITE_KEY ?? '').trim();
    const hasTurnstileSecret = Boolean((process.env.TURNSTILE_SECRET_KEY ?? '').trim());
    const hasRecaptchaSecret = Boolean((process.env.RECAPTCHA_SECRET_KEY ?? '').trim());

    const provider =
      turnstileSiteKey && hasTurnstileSecret
        ? 'turnstile'
        : recaptchaSiteKey && hasRecaptchaSecret
        ? 'recaptcha'
        : 'proof-fallback';

    res.setHeader('Cache-Control', 'no-store');
    res.json({
      provider,
      siteKeyConfigured: provider !== 'proof-fallback',
      siteKey:
        provider === 'turnstile'
          ? turnstileSiteKey
          : provider === 'recaptcha'
          ? recaptchaSiteKey
          : '',
    });
  });

  app.post(
    SERVER_ROUTES.humanAuthVerify,
    authRateLimiter,
    requireTrustedServerChannel,
    async (req: Request, res: Response) => {
      try {
        const body = (req.body && typeof req.body === 'object' ? req.body : {}) as {
          provider?: unknown;
          captchaToken?: unknown;
          nonce?: unknown;
          timestamp?: unknown;
          clientPublicJwk?: unknown;
          clientProofB64Url?: unknown;
        };

        const turnstileSecret = (process.env.TURNSTILE_SECRET_KEY ?? '').trim();
        const recaptchaSecret = (process.env.RECAPTCHA_SECRET_KEY ?? '').trim();
        const captchaToken = typeof body.captchaToken === 'string' ? body.captchaToken.trim() : '';

        if (turnstileSecret) {
          if (!captchaToken || captchaToken.length > 4096) {
            res.status(400).json({ error: 'مطلوب إكمال التحقق البشري (Turnstile).' });
            return;
          }
          const form = new URLSearchParams({
            secret: turnstileSecret,
            response: captchaToken,
            remoteip: req.ip || '',
          });
          const verifyRes = await fetch('https://challenges.cloudflare.com/turnstile/v0/siteverify', {
            method: 'POST',
            headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
            body: form.toString(),
            signal: AbortSignal.timeout(7000),
          });
          const verifyData = (await verifyRes.json()) as { success?: boolean };
          if (!verifyRes.ok || !verifyData.success) {
            res.status(403).json({ error: 'فشل التحقق البشري عبر Cloudflare Turnstile.' });
            return;
          }
          const issued = cryptoKeyVault.issueSignedToken({
            subject: `human:${getClientRateKey(req)}`,
            scope: 'auth:human',
            ttlSeconds: 300,
          });
          res.json({ ok: true, provider: 'turnstile', humanToken: issued.token, expiresAt: issued.expiresAt });
          return;
        }

        if (recaptchaSecret) {
          if (!captchaToken || captchaToken.length > 4096) {
            res.status(400).json({ error: 'مطلوب إكمال التحقق البشري (reCAPTCHA).' });
            return;
          }
          const form = new URLSearchParams({
            secret: recaptchaSecret,
            response: captchaToken,
            remoteip: req.ip || '',
          });
          const verifyRes = await fetch('https://www.google.com/recaptcha/api/siteverify', {
            method: 'POST',
            headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
            body: form.toString(),
            signal: AbortSignal.timeout(7000),
          });
          const verifyData = (await verifyRes.json()) as { success?: boolean; score?: number };
          if (
            !verifyRes.ok ||
            !verifyData.success ||
            (typeof verifyData.score === 'number' && verifyData.score < 0.5)
          ) {
            res.status(403).json({ error: 'فشل التحقق البشري عبر reCAPTCHA.' });
            return;
          }
          const issued = cryptoKeyVault.issueSignedToken({
            subject: `human:${getClientRateKey(req)}`,
            scope: 'auth:human',
            ttlSeconds: 300,
          });
          res.json({ ok: true, provider: 'recaptcha', humanToken: issued.token, expiresAt: issued.expiresAt });
          return;
        }

        // Fallback when Turnstile/reCAPTCHA external secret keys are not yet provisioned:
        // verify interactive non-replay cryptographic client PoP signature
        const nonce = typeof body.nonce === 'string' ? body.nonce.trim() : '';
        const timestamp = Number(body.timestamp);
        const replayCheck = cryptoKeyVault.consumeAntiReplayNonce(nonce, timestamp);
        if (!replayCheck.ok) {
          res.status(400).json({ error: replayCheck.error });
          return;
        }
        const popCheck = cryptoKeyVault.verifyClientPopProof({
          clientPublicJwk: (body.clientPublicJwk ?? {}) as {
            kty?: string;
            crv?: string;
            x?: string;
            y?: string;
          },
          clientProofB64Url:
            typeof body.clientProofB64Url === 'string' ? body.clientProofB64Url : '',
          nonce,
          timestamp,
        });
        if (!popCheck.ok) {
          res.status(403).json({ error: popCheck.error });
          return;
        }
        const issued = cryptoKeyVault.issueSignedToken({
          subject: `human:${popCheck.thumbprint ?? 'verified'}`,
          scope: 'auth:human',
          ttlSeconds: 300,
          clientThumbprint: popCheck.thumbprint,
        });
        res.json({
          ok: true,
          provider: 'proof-fallback',
          humanToken: issued.token,
          expiresAt: issued.expiresAt,
        });
      } catch (err) {
        console.error(`[${SERVER_ROUTES.humanAuthVerify}]`, sanitizeErrorForLog(err));
        res.status(502).json({ error: 'تعذر إتمام التحقق البشري حالياً.' });
      }
    }
  );

  // Ephemeral single-use Mobile OAuth Bridge (relays OAuth access/id token from authorized browser to Capacitor APK)
  interface MobileAuthSessionEntry {
    writeSecret: string;
    status: 'pending' | 'completed';
    idToken: string;
    accessToken: string;
    expiresAtMs: number;
  }
  const mobileAuthSessions = new Map<string, MobileAuthSessionEntry>();

  const pruneExpiredMobileAuthSessions = () => {
    const now = Date.now();
    for (const [sid, entry] of mobileAuthSessions.entries()) {
      if (entry.expiresAtMs <= now) {
        mobileAuthSessions.delete(sid);
      }
    }
  };

  app.post(
    SERVER_ROUTES.mobileAuthStart,
    authRateLimiter,
    requireTrustedServerChannel,
    (_req: Request, res: Response) => {
    pruneExpiredMobileAuthSessions();
    if (mobileAuthSessions.size >= 500) {
      const oldestKey = mobileAuthSessions.keys().next().value;
      if (oldestKey) mobileAuthSessions.delete(oldestKey);
    }
    const sessionId = crypto.randomBytes(16).toString('hex');
    const writeSecret = crypto.randomBytes(24).toString('hex');
    mobileAuthSessions.set(sessionId, {
      writeSecret,
      status: 'pending',
      idToken: '',
      accessToken: '',
      expiresAtMs: Date.now() + 5 * 60_000,
    });
    res.setHeader('Cache-Control', 'no-store');
    res.json({ sessionId, writeSecret, expiresInSeconds: 300 });
  });

  app.post(
    SERVER_ROUTES.mobileAuthComplete,
    authRateLimiter,
    requireTrustedServerChannel,
    (req: Request, res: Response) => {
    pruneExpiredMobileAuthSessions();
    const body = (req.body && typeof req.body === 'object' ? req.body : {}) as {
      sessionId?: unknown;
      writeSecret?: unknown;
      idToken?: unknown;
      accessToken?: unknown;
    };
    const sessionId = typeof body.sessionId === 'string' ? body.sessionId.trim() : '';
    const writeSecret = typeof body.writeSecret === 'string' ? body.writeSecret.trim() : '';
    const idToken = typeof body.idToken === 'string' ? body.idToken.trim() : '';
    const accessToken = typeof body.accessToken === 'string' ? body.accessToken.trim() : '';

    if (!/^[a-f0-9]{32}$/.test(sessionId) || !/^[a-f0-9]{48}$/.test(writeSecret)) {
      res.status(400).json({ error: 'Invalid mobile auth session format.' });
      return;
    }
    const entry = mobileAuthSessions.get(sessionId);
    if (!entry || entry.expiresAtMs <= Date.now()) {
      mobileAuthSessions.delete(sessionId);
      res.status(404).json({ error: 'Mobile auth session expired or not found.' });
      return;
    }
    if (!timingSafeEqualString(writeSecret, entry.writeSecret)) {
      res.status(403).json({ error: 'Invalid mobile auth session secret.' });
      return;
    }
    if ((!idToken || idToken.length > 8192) && (!accessToken || accessToken.length > 4096)) {
      res.status(400).json({ error: 'Valid OAuth credential token is required.' });
      return;
    }
    entry.status = 'completed';
    entry.idToken = idToken;
    entry.accessToken = accessToken;
    res.setHeader('Cache-Control', 'no-store');
    res.json({ ok: true });
  });

  app.post(SERVER_ROUTES.mobileAuthPoll, requireTrustedServerChannel, (req: Request, res: Response) => {
    pruneExpiredMobileAuthSessions();
    const body = (req.body && typeof req.body === 'object' ? req.body : {}) as {
      sessionId?: unknown;
      writeSecret?: unknown;
    };
    const sessionId = typeof body.sessionId === 'string' ? body.sessionId.trim() : '';
    const writeSecret = typeof body.writeSecret === 'string' ? body.writeSecret.trim() : '';

    if (!/^[a-f0-9]{32}$/.test(sessionId) || !/^[a-f0-9]{48}$/.test(writeSecret)) {
      res.status(400).json({ error: 'Invalid mobile auth session format.' });
      return;
    }
    const entry = mobileAuthSessions.get(sessionId);
    if (!entry || entry.expiresAtMs <= Date.now()) {
      mobileAuthSessions.delete(sessionId);
      res.status(404).json({ error: 'Mobile auth session expired or not found.' });
      return;
    }
    if (!timingSafeEqualString(writeSecret, entry.writeSecret)) {
      res.status(403).json({ error: 'Invalid mobile auth session secret.' });
      return;
    }
    res.setHeader('Cache-Control', 'no-store');
    if (entry.status !== 'completed') {
      res.json({ status: 'pending' });
      return;
    }
    const payload = {
      status: 'completed' as const,
      idToken: entry.idToken,
      accessToken: entry.accessToken,
    };
    mobileAuthSessions.delete(sessionId);
    res.json(payload);
  });

  // Ensure unmatched /api/* routes always return valid JSON (never HTML fallback)
  app.use('/api', (_req: Request, res: Response) => {
    res.status(404).json({ error: 'نقطة نهاية API غير موجودة.' });
  });

  // Global Express JSON Error Handler for /api/* (e.g., malformed JSON body or 413 payload errors)
  app.use(
    (
      err: unknown,
      req: Request,
      res: Response,
      next: express.NextFunction
    ) => {
      if (!req.originalUrl.startsWith('/api')) {
        next(err);
        return;
      }
      const typed = err as { status?: number; type?: string; message?: string };
      const status = typeof typed?.status === 'number' && typed.status >= 400 ? typed.status : 500;
      const errorMessage =
        typed?.type === 'entity.parse.failed'
          ? 'بيانات الطلب المرسلة ليست بصيغة JSON صالحة.'
          : typed?.type === 'entity.too.large'
          ? 'حجم البيانات المرسلة يتجاوز الحد المسموح.'
          : 'حدث خطأ غير متوقع في خادم المحرك.';
      res.status(status).json({ error: errorMessage });
    }
  );

  const httpServer = http.createServer(app);

  const verifyWebSocketUpgradeAuth = (
    req: http.IncomingMessage,
    parsedUrl: URL,
    requiredScopes: string[]
  ): boolean => {
    const providedServerId =
      parsedUrl.searchParams.get('serverId')?.trim() ||
      (typeof req.headers['x-chessvision-server-id'] === 'string'
        ? req.headers['x-chessvision-server-id'].trim()
        : '');
    if (!providedServerId || !timingSafeEqualString(providedServerId, getExpectedServerId())) {
      return false;
    }

    const configuredApiKey = (process.env.SERVER_API_KEY ?? '').trim();
    const headerApiKey =
      typeof req.headers['x-api-key'] === 'string' ? req.headers['x-api-key'].trim() : '';
    if (configuredApiKey && headerApiKey && timingSafeEqualString(headerApiKey, configuredApiKey)) {
      return true;
    }

    const authHeader =
      typeof req.headers.authorization === 'string' ? req.headers.authorization.trim() : '';
    const bearerMatch = /^Bearer\s+(.+)$/i.exec(authHeader);
    const token = parsedUrl.searchParams.get('token')?.trim() || (bearerMatch ? bearerMatch[1].trim() : '');
    if (!token) {
      return false;
    }
    const verified = cryptoKeyVault.verifySignedToken(token);
    if (!verified.valid || !verified.payload) {
      return false;
    }
    if (requiredScopes.includes(verified.payload.scope)) {
      return true;
    }
    return cryptoKeyVault.verifyAdminSession(token);
  };

  onlineChessHub.attachToServer(httpServer, isTrustedRequestOrigin, verifyWebSocketUpgradeAuth);
  rtmpRelayHub.attachToServer(httpServer, isTrustedRequestOrigin, verifyWebSocketUpgradeAuth);

  if (process.env.NODE_ENV !== 'production') {
    const hmrDisabled = process.env.DISABLE_HMR === 'true';
    if (hmrDisabled) {
      app.get('/@vite/client', (_req: Request, res: Response) => {
        res.setHeader('Content-Type', 'application/javascript; charset=utf-8');
        res.setHeader('Cache-Control', 'no-store');
        res.send(`
const sheetsMap = new Map();
export function updateStyle(id, content) {
  if (typeof document === 'undefined') return;
  let style = sheetsMap.get(id);
  if (!style) {
    style = document.createElement('style');
    style.setAttribute('type', 'text/css');
    style.setAttribute('data-vite-dev-id', id);
    style.textContent = content;
    document.head.appendChild(style);
    sheetsMap.set(id, style);
  } else if (style.textContent !== content) {
    style.textContent = content;
  }
}
export function removeStyle(id) {
  const style = sheetsMap.get(id);
  if (style && style.parentNode) {
    style.parentNode.removeChild(style);
    sheetsMap.delete(id);
  }
}
export function createHotContext() {
  return {
    data: {},
    accept() {},
    acceptExports() {},
    dispose() {},
    prune() {},
    decline() {},
    invalidate() {},
    on() {},
    off() {},
    send() {},
  };
}
export function injectQuery(url) { return url; }
export class ErrorOverlay {}
`);
      });
    }

    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: hmrDisabled
        ? { middlewareMode: true, hmr: false, ws: false, watch: null }
        : {
            middlewareMode: true,
            hmr: { server: httpServer, path: '/__vite_hmr' },
            ws: { server: httpServer, path: '/__vite_hmr' },
          },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(process.cwd(), 'dist');
    app.use((req: Request, res: Response, next: express.NextFunction) => {
      const lowerPath = req.path.toLowerCase();
      if (
        lowerPath.startsWith('/server') ||
        lowerPath.startsWith('/.env') ||
        lowerPath.startsWith('/.stockfish-runtime') ||
        lowerPath.startsWith('/.runtime-data') ||
        lowerPath.startsWith('/.online-chess-rankings') ||
        lowerPath.endsWith('.map') ||
        lowerPath.endsWith('.pem') ||
        lowerPath.endsWith('.key') ||
        lowerPath.endsWith('.secret')
      ) {
        res.status(404).end();
        return;
      }
      next();
    });
    app.use(
      express.static(distDir, {
        dotfiles: 'deny',
        setHeaders: (res, filePath) => {
          if (filePath.endsWith('.wasm')) {
            res.setHeader('Content-Type', 'application/wasm');
          }
        },
      })
    );
    app.get('/{*splat}', (_req: Request, res: Response) => {
      const indexFile = path.join(distDir, 'index.html');
      if (fs.existsSync(indexFile)) {
        res.sendFile(indexFile);
      } else {
        res.status(404).send('Build output not found.');
      }
    });
  }

  httpServer.listen(PORT, '0.0.0.0', () => {
    console.log(`ChessVision UCI server listening on http://0.0.0.0:${PORT}`);
  });
}

startServer().catch((err) => {
  console.error('Fatal server startup error:', sanitizeErrorForLog(err));
  process.exit(1);
});
