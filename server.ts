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
import { execFileSync } from 'node:child_process';
import helmet from 'helmet';
import rateLimit from 'express-rate-limit';
import { Chess } from 'chess.js';
import { GoogleGenAI, ThinkingLevel } from '@google/genai';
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

function isApiRequestPath(rawPath: string): boolean {
  return rawPath === '/api' || rawPath.startsWith('/api/');
}

function normalizeStaticRoutePath(raw: string): string {
  const withoutQueryOrHash = raw.split(/[?#]/)[0].trim();
  const collapsed = withoutQueryOrHash.replace(/\/{2,}/g, '/');
  return collapsed.length > 1 ? collapsed.replace(/\/+$/, '') : collapsed;
}

const RESERVED_FIXED_SERVER_ROUTES = {
  vaultPublicKeys: '/api/v2/vault/public-keys',
  vaultAuthStatus: '/api/v2/vault/auth-status',
  vaultAdminClaim: '/api/v2/vault/admin/claim',
  vaultAdminLogin: '/api/v2/vault/admin/login',
  vaultAdminLogout: '/api/v2/vault/admin/logout',
  vaultIssueToken: '/api/v2/vault/issue-token',
  vaultVerify: '/api/v2/vault/verify',
  vaultRotate: '/api/v2/vault/rotate',
  vaultPolicy: '/api/v2/vault/policy',
  vaultOAuthSigningAudit: '/api/v2/vault/oauth-signing-audit',
  onlineBootstrap: '/api/v2/online/bootstrap',
  onlineProfile: '/api/v2/online/profile',
  onlineLeave: '/api/v2/online/leave',
  cloudNodes: '/api/v2/cloud/nodes',
  humanAuthConfig: '/api/v2/auth/human-config',
  humanAuthVerify: '/api/v2/auth/verify-human',
  authEmailLogin: '/api/auth/login',
  authEmailRegister: '/api/auth/register',
  mobileAuthSessionCreate: '/api/v2/auth/mobile-session',
  mobileAuthSessionComplete: '/api/v2/auth/mobile-session/complete',
  mobileAuthSessionPoll: '/api/v2/auth/mobile-session/poll',
  chessValidateMove: '/api/v2/chess/validate-move',
  systemSmartAudit: '/api/v2/system/smart-audit',
} as const;

const CONFIGURABLE_ROUTE_DEFAULTS = new Set<string>([
  '/api/v2/coach/explain',
  '/api/v2/vault/ownership',
  '/api/v2/engine/health',
  '/api/v2/engine/version',
  '/api/v2/engine/auto-update',
]);

function resolveEnvRoute(envKey: string, fallback: string): string {
  const raw = (process.env[envKey] ?? '').trim();
  if (!raw) return fallback;
  const normalized = normalizeStaticRoutePath(raw);
  if (!normalized.startsWith('/api/') || !/^\/[a-zA-Z0-9/_-]+$/.test(normalized)) {
    return fallback;
  }
  if (
    /\/gemini\//i.test(normalized) ||
    /^\/api\/v2\/tt$/i.test(normalized) ||
    normalized === '/api/health' ||
    normalized === '/api/v2/healthz'
  ) {
    return fallback;
  }
  return normalized;
}

const usedServerRoutes = new Set<string>([
  '/api/health',
  '/api/v2/healthz',
  ...Object.values(RESERVED_FIXED_SERVER_ROUTES),
]);
function resolveUniqueEnvRoute(envKey: string, fallback: string): string {
  const candidate = resolveEnvRoute(envKey, fallback);
  const claimsOtherConfigurableDefault =
    candidate !== fallback && CONFIGURABLE_ROUTE_DEFAULTS.has(candidate);
  if (usedServerRoutes.has(candidate) || claimsOtherConfigurableDefault) {
    console.warn(
      `[RouteConfig] Conflicting or reserved path "${candidate}" for ${envKey}; falling back to "${fallback}".`
    );
    usedServerRoutes.add(fallback);
    return fallback;
  }
  usedServerRoutes.add(candidate);
  return candidate;
}

const SERVER_ROUTES = {
  explain: resolveUniqueEnvRoute('API_ROUTE_EXPLAIN', '/api/v2/coach/explain'),
  ownership: resolveUniqueEnvRoute('API_ROUTE_OWNERSHIP', '/api/v2/vault/ownership'),
  engineHealth: resolveUniqueEnvRoute('API_ROUTE_ENGINE_HEALTH', '/api/v2/engine/health'),
  engineVersion: resolveUniqueEnvRoute('API_ROUTE_ENGINE_VERSION', '/api/v2/engine/version'),
  engineAutoUpdate: resolveUniqueEnvRoute('API_ROUTE_ENGINE_AUTO_UPDATE', '/api/v2/engine/auto-update'),
  ...RESERVED_FIXED_SERVER_ROUTES,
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
  const DEFAULT_LIVE_DEV_URL =
    'https://ais-dev-kc4z25pjvgfsss4qum5b5x-699178223939.europe-west2.run.app';
  const DEFAULT_LIVE_SHARED_URL =
    'https://ais-pre-kc4z25pjvgfsss4qum5b5x-699178223939.europe-west2.run.app';
  const extraTrustedOrigins = new Set<string>();
  const addTrustedOrigin = (rawUrl: string | undefined) => {
    const clean = sanitizePublicCloudUrl(rawUrl);
    if (!clean) return;
    try {
      const parsed = new URL(clean);
      extraTrustedOrigins.add(parsed.origin);
      // Pair Cloud Run ais-dev <-> ais-pre <-> ais-mob sibling URLs for the same applet deployment
      if (/^ais-(dev|pre|mob)-/.test(parsed.hostname)) {
        for (const prefix of ['ais-dev-', 'ais-pre-', 'ais-mob-']) {
          extraTrustedOrigins.add(
            `${parsed.protocol}//${parsed.host.replace(/^ais-(dev|pre|mob)-/, prefix)}`
          );
        }
      }
    } catch {
      // ignore invalid origin
    }
  };
  addTrustedOrigin(process.env.APP_URL || DEFAULT_LIVE_DEV_URL);
  addTrustedOrigin(process.env.SHARED_APP_URL || DEFAULT_LIVE_SHARED_URL);
  addTrustedOrigin(DEFAULT_LIVE_DEV_URL);
  addTrustedOrigin(DEFAULT_LIVE_SHARED_URL);
  addTrustedOrigin(process.env.GCP_CLOUD_ENDPOINT_URL);
  addTrustedOrigin(`https://${FIREBASE_PROJECT_ID}.web.app`);
  addTrustedOrigin(`https://${FIREBASE_PROJECT_ID}.firebaseapp.com`);
  for (const part of (process.env.ALLOWED_CORS_ORIGINS ?? '').split(',')) {
    addTrustedOrigin(part);
  }

  const normalizeHostHeader = (rawHost: string, protocol: string): string => {
    const clean = rawHost.trim().toLowerCase();
    if (!clean) return '';
    if (protocol === 'https:' && clean.endsWith(':443')) {
      return clean.slice(0, -4);
    }
    if (protocol === 'http:' && clean.endsWith(':80')) {
      return clean.slice(0, -3);
    }
    return clean;
  };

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
    const candidateHosts: string[] = [];
    for (const headerVal of [req.headers['x-forwarded-host'], req.headers.host]) {
      const first = Array.isArray(headerVal) ? headerVal[0] : headerVal;
      if (typeof first === 'string' && first.trim()) {
        candidateHosts.push(normalizeHostHeader(first.split(',')[0], parsedOrigin.protocol));
      }
    }
    const normalizedOriginHost = normalizeHostHeader(parsedOrigin.host, parsedOrigin.protocol);
    if (!normalizedOriginHost || candidateHosts.length === 0) return false;
    return (
      candidateHosts.includes(normalizedOriginHost) &&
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
            'https://accounts.google.com',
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
            'https://lh3.googleusercontent.com',
            'https://*.googleusercontent.com',
            'https://www.gstatic.com',
          ],
          'connect-src': ["'self'", 'https:', 'wss:', 'ws:'],
          'frame-src': [
            "'self'",
            'https://accounts.google.com',
            `https://${FIREBASE_PROJECT_ID}.firebaseapp.com`,
            `https://${FIREBASE_PROJECT_ID}.web.app`,
            'https://challenges.cloudflare.com',
            'https://www.google.com',
            'https://www.recaptcha.net',
          ],
          'form-action': [
            "'self'",
            'https://accounts.google.com',
            `https://${FIREBASE_PROJECT_ID}.firebaseapp.com`,
            `https://${FIREBASE_PROJECT_ID}.web.app`,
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
          'upgrade-insecure-requests': null,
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
    res.setHeader('Permissions-Policy', 'camera=(), display-capture=(), microphone=(self)');
    if (isApiRequestPath(req.path)) {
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
        'Content-Type, Authorization, X-ChessVision-Server-Id, X-API-Key, X-Firebase-Id-Token, X-Firebase-AppCheck, X-Vault-Admin-Token, X-Requested-With'
      );
      res.setHeader('Access-Control-Max-Age', '86400');
      if (req.method === 'OPTIONS') {
        res.status(204).end();
        return;
      }
    }
    next();
  });

  // Standard hosting/Cloud Run readiness & liveness health probes (mounted before rate limiters and SPA fallback)
  app.get(
    ['/healthz', '/_ah/health', '/api/health', '/api/v2/healthz'],
    (_req: Request, res: Response) => {
      res.setHeader('Cache-Control', 'no-store');
      res.json({
        ok: true,
        status: 'healthy',
        service: 'chessvision-uci',
        version: SERVER_APP_VERSION,
        timestamp: Date.now(),
      });
    }
  );

  // Android App Links & iOS Universal Links verification manifests
  const mobileAppBundleId = (() => {
    try {
      const capRaw = fs.readFileSync(path.resolve(process.cwd(), 'capacitor.config.json'), 'utf8');
      const cap = JSON.parse(capRaw) as { appId?: unknown };
      return typeof cap.appId === 'string' && cap.appId.trim()
        ? cap.appId.trim()
        : 'com.hemza.aichess';
    } catch {
      return 'com.hemza.aichess';
    }
  })();

  const normalizeHexColonFingerprint = (raw: unknown, expectedBytes: number): string | null => {
    if (typeof raw !== 'string') return null;
    const hexOnly = raw.replace(/[^0-9a-fA-F]/g, '').toUpperCase();
    if (hexOnly.length !== expectedBytes * 2) return null;
    return hexOnly.match(/.{2}/g)?.join(':') ?? null;
  };

  const normalizeSha256Fingerprint = (raw: unknown): string | null =>
    normalizeHexColonFingerprint(raw, 32);

  const projectDebugCertFingerprints = (() => {
    const debugKsPath = path.resolve(process.cwd(), 'debug.keystore');
    if (!fs.existsSync(debugKsPath)) {
      return { sha1: null as string | null, sha256: null as string | null };
    }
    try {
      const pkcsOut = execFileSync(
        'openssl',
        ['pkcs12', '-in', debugKsPath, '-nokeys', '-passin', 'pass:android'],
        { encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] }
      );
      const blocks = pkcsOut.match(/-----BEGIN CERTIFICATE-----[\s\S]*?-----END CERTIFICATE-----/g) ?? [];
      for (const pem of blocks) {
        const cert = new crypto.X509Certificate(pem);
        const sha1 = normalizeHexColonFingerprint(cert.fingerprint, 20);
        const sha256 = normalizeHexColonFingerprint(cert.fingerprint256, 32);
        if (sha1 || sha256) {
          return { sha1, sha256 };
        }
      }
    } catch {
      // Ignore if openssl or debug.keystore certificate cannot be parsed
    }
    return { sha1: null as string | null, sha256: null as string | null };
  })();

  const normalizeSha1Fingerprint = (raw: unknown): string | null =>
    normalizeHexColonFingerprint(raw, 20);

  const collectConfiguredAndroidSha1Fingerprints = (gsAndroidSha1Bare: string[] = []): string[] => {
    const out = new Set<string>();
    const rawInputs = [
      process.env.ANDROID_SHA1_CERT_FINGERPRINTS ?? '',
      process.env.ANDROID_RELEASE_SHA1_FINGERPRINT ?? '',
      process.env.ANDROID_DEBUG_SHA1_FINGERPRINT ?? '',
    ];
    try {
      const envExamplePath = path.resolve(process.cwd(), '.env.example');
      if (fs.existsSync(envExamplePath)) {
        const envExampleRaw = fs.readFileSync(envExamplePath, 'utf8');
        for (const key of [
          'ANDROID_SHA1_CERT_FINGERPRINTS',
          'ANDROID_RELEASE_SHA1_FINGERPRINT',
          'ANDROID_DEBUG_SHA1_FINGERPRINT',
        ]) {
          const match = new RegExp(`^${key}=(.+)$`, 'm').exec(envExampleRaw);
          if (match?.[1]) {
            rawInputs.push(match[1].trim());
          }
        }
      }
    } catch {
      // Ignore unreadable optional .env.example fallback
    }
    for (const chunk of rawInputs) {
      for (const token of chunk.split(/[\s,;]+/)) {
        const normalized = normalizeSha1Fingerprint(token);
        if (normalized) out.add(normalized);
      }
    }
    for (const bare of gsAndroidSha1Bare) {
      const normalized = normalizeSha1Fingerprint(bare);
      if (normalized) out.add(normalized);
    }
    try {
      const fpFile = path.resolve(process.cwd(), 'android', 'signing-fingerprints.json');
      if (fs.existsSync(fpFile)) {
        const parsed = JSON.parse(fs.readFileSync(fpFile, 'utf8')) as {
          sha1?: unknown;
          sha1Fingerprints?: unknown;
        };
        const candidates = [
          parsed.sha1,
          ...(Array.isArray(parsed.sha1Fingerprints) ? parsed.sha1Fingerprints : []),
        ];
        for (const item of candidates) {
          const normalized = normalizeSha1Fingerprint(item);
          if (normalized) out.add(normalized);
        }
      }
    } catch {
      // Ignore unreadable optional build-time fingerprint file
    }
    if (projectDebugCertFingerprints.sha1) {
      out.add(projectDebugCertFingerprints.sha1);
    }
    return Array.from(out);
  };

  const collectConfiguredAndroidSha256Fingerprints = (): string[] => {
    const out = new Set<string>();
    const rawInputs = [
      process.env.ANDROID_SHA256_CERT_FINGERPRINTS ?? '',
      process.env.ANDROID_RELEASE_SHA256_FINGERPRINT ?? '',
      process.env.ANDROID_DEBUG_SHA256_FINGERPRINT ?? '',
    ];
    try {
      const envExamplePath = path.resolve(process.cwd(), '.env.example');
      if (fs.existsSync(envExamplePath)) {
        const envExampleRaw = fs.readFileSync(envExamplePath, 'utf8');
        for (const key of [
          'ANDROID_SHA256_CERT_FINGERPRINTS',
          'ANDROID_RELEASE_SHA256_FINGERPRINT',
          'ANDROID_DEBUG_SHA256_FINGERPRINT',
        ]) {
          const match = new RegExp(`^${key}=(.+)$`, 'm').exec(envExampleRaw);
          if (match?.[1]) {
            rawInputs.push(match[1].trim());
          }
        }
      }
    } catch {
      // Ignore unreadable optional .env.example fallback
    }
    for (const chunk of rawInputs) {
      for (const token of chunk.split(/[\s,;]+/)) {
        const normalized = normalizeSha256Fingerprint(token);
        if (normalized) out.add(normalized);
      }
    }
    try {
      const fpFile = path.resolve(process.cwd(), 'android', 'signing-fingerprints.json');
      if (fs.existsSync(fpFile)) {
        const parsed = JSON.parse(fs.readFileSync(fpFile, 'utf8')) as {
          sha256?: unknown;
          fingerprints?: unknown;
        };
        const candidates = [
          parsed.sha256,
          ...(Array.isArray(parsed.fingerprints) ? parsed.fingerprints : []),
        ];
        for (const item of candidates) {
          const normalized = normalizeSha256Fingerprint(item);
          if (normalized) out.add(normalized);
        }
      }
    } catch {
      // Ignore unreadable optional build-time fingerprint file
    }
    if (projectDebugCertFingerprints.sha256) {
      out.add(projectDebugCertFingerprints.sha256);
    }
    return Array.from(out);
  };

  app.get('/.well-known/assetlinks.json', (_req: Request, res: Response) => {
    const fingerprints = collectConfiguredAndroidSha256Fingerprints();
    res.setHeader('Content-Type', 'application/json; charset=utf-8');
    res.setHeader('Cache-Control', 'public, max-age=300');
    res.json([
      {
        relation: ['delegate_permission/common.handle_all_urls'],
        target: {
          namespace: 'android_app',
          package_name: mobileAppBundleId,
          sha256_cert_fingerprints: fingerprints,
        },
      },
    ]);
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

  const getClientRateKey = (req: Request): string => req.ip || 'local';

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

  // Serve updated or bundled Stockfish WASM/JS worker files dynamically (never fall through to SPA HTML on miss)
  app.get('/stockfish/:filename', (req: Request, res: Response) => {
    const requested = typeof req.params.filename === 'string' ? req.params.filename : '';
    const resolved = resolveStockfishAssetPath(requested);
    if (!resolved) {
      res.status(404).json({ error: 'ملف محرك Stockfish المطلوب غير موجود.' });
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

  app.use('/stockfish', (_req: Request, res: Response) => {
    res.status(404).json({ error: 'مسار أصول محرك Stockfish غير صالح.' });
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

  // Smart Top-Bar System Audit & Self-Healing Endpoint
  const SMART_AUDIT_PACKAGE_ALLOWLIST = [
    'stockfish',
    'firebase',
    'firebase-admin',
    'chess.js',
    'express',
    '@google/genai',
    'react',
    'react-dom',
    'lucide-react',
    'motion',
    'vite',
  ] as const;

  const parseSemverParts = (raw: string): [number, number, number] | null => {
    const cleaned = raw.trim().replace(/^[^0-9]*/, '').split(/[-+]/)[0] ?? '';
    const parts = cleaned.split('.');
    if (parts.length < 2) return null;
    const major = Number.parseInt(parts[0] ?? '0', 10);
    const minor = Number.parseInt(parts[1] ?? '0', 10);
    const patch = Number.parseInt(parts[2] ?? '0', 10);
    if (!Number.isFinite(major) || !Number.isFinite(minor) || !Number.isFinite(patch)) {
      return null;
    }
    return [major, minor, patch];
  };

  const isSemverOlder = (current: string, latest: string): boolean => {
    const a = parseSemverParts(current);
    const b = parseSemverParts(latest);
    if (!a || !b) return false;
    if (a[0] !== b[0]) return a[0] < b[0];
    if (a[1] !== b[1]) return a[1] < b[1];
    return a[2] < b[2];
  };

  app.post(
    SERVER_ROUTES.systemSmartAudit,
    requireVerifiedCaller,
    async (req: Request, res: Response) => {
      res.setHeader('Cache-Control', 'no-store');
      try {
        const body = (req.body && typeof req.body === 'object' ? req.body : {}) as {
          autoUpdateStockfish?: unknown;
        };
        const wantAutoUpdateStockfish = body.autoUpdateStockfish === true;

        // 1. Cloud & filesystem check + repair
        const bootstrapStatus = ensureStartupFilesystem(SERVER_APP_VERSION);
        const cloudRuntime = detectServerCloudRuntime();

        // 2. Session integrity verification
        const bearer = extractBearerToken(req);
        const adminHeaderToken = extractHeaderValue(req, 'x-vault-admin-token');
        const bearerVerified = bearer ? cryptoKeyVault.verifySignedToken(bearer) : null;
        const adminAuthorized =
          (bearer ? cryptoKeyVault.verifyAdminSession(bearer) : false) ||
          (adminHeaderToken ? cryptoKeyVault.verifyAdminSession(adminHeaderToken) : false);

        const fbIdToken = extractHeaderValue(req, 'x-firebase-id-token');
        let firebaseSession: {
          present: boolean;
          valid: boolean;
          uid: string | null;
          errorCode?: string;
        } = {
          present: Boolean(fbIdToken),
          valid: false,
          uid: null,
        };
        if (fbIdToken) {
          const fbRes = await verifyFirebaseIdTokenDetailed(fbIdToken);
          if (fbRes.ok) {
            firebaseSession = { present: true, valid: true, uid: fbRes.uid };
          } else {
            firebaseSession = {
              present: true,
              valid: false,
              uid: null,
              errorCode: fbRes.errorCode,
            };
          }
        }

        // 3. Server route & engine asset conflict verification
        const routeValues = Object.values(SERVER_ROUTES);
        const uniqueRouteCount = new Set(routeValues).size;
        const routesUnique = uniqueRouteCount === routeValues.length;
        const activeEngine = getActiveEngineDescriptors();
        const wasmAsset = resolveStockfishAssetPath(activeEngine.wasmScript);
        const nodeEngineExists = fs.existsSync(activeEngine.nodeEnginePath);
        const conflictItems: string[] = [];
        let conflictsResolved = bootstrapStatus.createdItems.length;
        if (bootstrapStatus.createdItems.length > 0) {
          conflictItems.push(
            `repaired-paths:${bootstrapStatus.createdItems.join(',')}`
          );
        }
        if (!routesUnique) {
          conflictItems.push('route-table-duplicate-detected');
        }
        if (!wasmAsset || !nodeEngineExists) {
          conflictItems.push('stockfish-runtime-asset-warning');
        }
        if (bootstrapStatus.missingCriticalAssets.length > 0) {
          conflictItems.push(
            `missing-assets:${bootstrapStatus.missingCriticalAssets.join(',')}`
          );
        }

        // 4. Installed packages vs npm latest registry check (strict allowlist only)
        let declaredDeps: Record<string, string> = {};
        try {
          const pkgRaw = fs.readFileSync(path.resolve(process.cwd(), 'package.json'), 'utf8');
          const pkgJson = JSON.parse(pkgRaw) as {
            dependencies?: Record<string, string>;
            devDependencies?: Record<string, string>;
          };
          declaredDeps = {
            ...(pkgJson.dependencies ?? {}),
            ...(pkgJson.devDependencies ?? {}),
          };
        } catch {
          declaredDeps = {};
        }

        let stockfishStatus = await checkStockfishOfficialVersion();
        let stockfishUpdated = false;
        let stockfishUpdateError: string | null = null;

        if (wantAutoUpdateStockfish && adminAuthorized && stockfishStatus.updateAvailable) {
          try {
            const updateResult = await performStockfishAutoUpdate();
            stockfishStatus = updateResult.status;
            stockfishUpdated = !updateResult.alreadyLatest;
            if (stockfishUpdated) {
              conflictsResolved += 1;
            }
          } catch (err) {
            stockfishUpdateError =
              err instanceof Error ? err.message : 'Stockfish update failed.';
          }
        }

        const libraryResults = await Promise.all(
          SMART_AUDIT_PACKAGE_ALLOWLIST.map(async (pkgName) => {
            const rawDeclared = declaredDeps[pkgName] ?? '';
            const currentClean =
              pkgName === 'stockfish'
                ? stockfishStatus.installedVersion
                : rawDeclared.replace(/^[^0-9]*/, '') || 'unknown';
            let latestVersion: string | null = null;
            let registryError: string | null = null;
            try {
              const npmRes = await fetch(
                `https://registry.npmjs.org/${encodeURIComponent(pkgName).replace('%40', '@')}/latest`,
                {
                  headers: {
                    Accept: 'application/json',
                    'User-Agent': 'ChessVision-UCI-Audit/1.0',
                  },
                  redirect: 'error',
                  signal: AbortSignal.timeout(3500),
                }
              );
              if (npmRes.ok) {
                const meta = (await npmRes.json()) as { version?: unknown };
                if (typeof meta.version === 'string' && meta.version.trim()) {
                  latestVersion = meta.version.trim();
                }
              } else {
                registryError = `HTTP ${npmRes.status}`;
              }
            } catch (err) {
              registryError = err instanceof Error ? err.message : 'lookup_failed';
            }

            const outdated =
              Boolean(latestVersion) &&
              currentClean !== 'unknown' &&
              isSemverOlder(currentClean, latestVersion as string);

            return {
              name: pkgName,
              currentVersion: currentClean,
              latestVersion,
              outdated,
              registryError,
            };
          })
        );

        const outdatedCount = libraryResults.filter((item) => item.outdated).length;

        res.json({
          ok: true,
          serverTime: Date.now(),
          serverVersion: SERVER_APP_VERSION,
          serverId: getExpectedServerId(),
          cloud: {
            provider: cloudRuntime.provider,
            region: cloudRuntime.region,
            healthy: true,
          },
          session: {
            ed25519Valid: Boolean(bearerVerified?.valid || hasValidServerApiKey(req)),
            scope: bearerVerified?.payload?.scope ?? (hasValidServerApiKey(req) ? 'server:api-key' : null),
            expiresAt:
              typeof bearerVerified?.payload?.exp === 'number'
                ? bearerVerified.payload.exp * 1000
                : null,
            adminAuthorized,
            firebase: firebaseSession,
          },
          conflicts: {
            routesTotal: routeValues.length,
            routesUnique,
            stockfishAssetsHealthy: Boolean(wasmAsset && nodeEngineExists),
            missingCriticalAssets: bootstrapStatus.missingCriticalAssets,
            repairedPaths: bootstrapStatus.createdItems,
            conflictsResolved,
            warnings: conflictItems,
          },
          stockfish: {
            installedVersion: stockfishStatus.installedVersion,
            installedSource: stockfishStatus.installedSource,
            latestWasmVersion: stockfishStatus.latestWasmVersion,
            officialReleaseTag: stockfishStatus.officialReleaseTag,
            updateAvailable: stockfishStatus.updateAvailable,
            updatedNow: stockfishUpdated,
            updateError: stockfishUpdateError,
          },
          libraries: {
            checkedCount: libraryResults.length,
            outdatedCount,
            items: libraryResults,
          },
        });
      } catch (err) {
        console.error(`[${SERVER_ROUTES.systemSmartAudit}]`, sanitizeErrorForLog(err));
        res.status(500).json({ error: 'تعذر تنفيذ الفحص الذكي الشامل على الخادم.' });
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

  let cachedLiveAuthorizedDomains: {
    fetchedAt: number;
    apiKey: string;
    domains: string[];
  } | null = null;

  const fetchLiveFirebaseAuthorizedDomains = async (apiKey: string): Promise<string[] | null> => {
    const cleanKey = apiKey.trim();
    if (!cleanKey) return null;
    const now = Date.now();
    if (
      cachedLiveAuthorizedDomains &&
      cachedLiveAuthorizedDomains.apiKey === cleanKey &&
      now - cachedLiveAuthorizedDomains.fetchedAt < 60_000
    ) {
      return cachedLiveAuthorizedDomains.domains;
    }
    try {
      const res = await fetch(
        `https://identitytoolkit.googleapis.com/v1/projects?key=${encodeURIComponent(cleanKey)}`,
        {
          method: 'GET',
          signal: AbortSignal.timeout(2500),
        }
      );
      if (!res.ok) return null;
      const payload = (await res.json()) as { authorizedDomains?: unknown };
      if (!Array.isArray(payload?.authorizedDomains)) return null;
      const domains = payload.authorizedDomains
        .filter((d): d is string => typeof d === 'string' && d.trim().length > 0)
        .map((d) => d.trim().toLowerCase());
      cachedLiveAuthorizedDomains = {
        fetchedAt: now,
        apiKey: cleanKey,
        domains,
      };
      return domains;
    } catch {
      return null;
    }
  };

  app.get(
    SERVER_ROUTES.vaultOAuthSigningAudit,
    requireTrustedServerChannel,
    async (req: Request, res: Response) => {
      res.setHeader('Cache-Control', 'no-store');
      let webCfg: {
        projectId?: string;
        authDomain?: string;
        apiKey?: string;
        appId?: string;
        oAuthClientId?: string;
        firestoreDatabaseId?: string;
      } = {};
      let capCfg: {
        appId?: string;
        server?: { androidScheme?: string; allowNavigation?: string[] };
      } = {};
      let gsCfg: {
        project_info?: { project_id?: string; project_number?: string };
        client?: Array<{
          client_info?: {
            mobilesdk_app_id?: string;
            android_client_info?: { package_name?: string };
          };
          oauth_client?: Array<{
            client_id?: string;
            client_type?: number;
            android_info?: { package_name?: string; certificate_hash?: string };
          }>;
        }>;
      } | null = null;

      try {
        webCfg = JSON.parse(
          fs.readFileSync(path.resolve(process.cwd(), 'firebase-applet-config.json'), 'utf8')
        );
      } catch {
        webCfg = {};
      }
      try {
        capCfg = JSON.parse(
          fs.readFileSync(path.resolve(process.cwd(), 'capacitor.config.json'), 'utf8')
        );
      } catch {
        capCfg = {};
      }
      try {
        const gsPath = path.resolve(process.cwd(), 'google-services.json');
        if (fs.existsSync(gsPath)) {
          gsCfg = JSON.parse(fs.readFileSync(gsPath, 'utf8'));
        }
      } catch {
        gsCfg = null;
      }

      const webClientId = typeof webCfg.oAuthClientId === 'string' ? webCfg.oAuthClientId.trim() : '';
      const webClientIdValid = /^\d+-[a-z0-9_.-]+\.apps\.googleusercontent\.com$/i.test(webClientId);
      const authDomain =
        typeof webCfg.authDomain === 'string' && webCfg.authDomain.trim()
          ? webCfg.authDomain.trim()
          : `${FIREBASE_PROJECT_ID}.firebaseapp.com`;

      const matchingGsClient =
        gsCfg?.client?.find(
          (c) => c.client_info?.android_client_info?.package_name === mobileAppBundleId
        ) ?? gsCfg?.client?.[0];

      const gsWebClients = (matchingGsClient?.oauth_client ?? []).filter((o) => o.client_type === 3);
      const gsAndroidClients = (matchingGsClient?.oauth_client ?? []).filter(
        (o) => o.client_type === 1
      );
      const gsWebClientMatches = gsWebClients.some((o) => (o.client_id ?? '').trim() === webClientId);
      const androidSha1Fingerprints = gsAndroidClients
        .map((o) => (o.android_info?.certificate_hash ?? '').trim().toUpperCase())
        .filter((h) => /^[0-9A-F]{40}$/.test(h));

      const sha1Fingerprints = collectConfiguredAndroidSha1Fingerprints(androidSha1Fingerprints);
      const sha256Fingerprints = collectConfiguredAndroidSha256Fingerprints();
      const ownershipAttestation = cryptoKeyVault.getSignedOwnershipAttestation();
      const publicBundle = cryptoKeyVault.getPublicKeyBundle();

      const allowNav = Array.isArray(capCfg.server?.allowNavigation)
        ? capCfg.server.allowNavigation
        : [];
      const capacitorOAuthNavigationReady =
        allowNav.includes(authDomain) && allowNav.includes('accounts.google.com');

      const bareDebugSha1 = projectDebugCertFingerprints.sha1
        ? projectDebugCertFingerprints.sha1.replace(/:/g, '')
        : null;
      const androidSha1LinkedInGoogleServices = Boolean(
        bareDebugSha1 && androidSha1Fingerprints.includes(bareDebugSha1)
      );
      const externalAndroidSha1Configured = Boolean(
        androidSha1Fingerprints.length > 0 && !androidSha1LinkedInGoogleServices
      );
      const releaseEnvSha1 = normalizeSha1Fingerprint(process.env.ANDROID_RELEASE_SHA1_FINGERPRINT);
      const releaseEnvBareSha1 = releaseEnvSha1 ? releaseEnvSha1.replace(/:/g, '') : null;
      const sha1MismatchDetected = Boolean(
        releaseEnvBareSha1 &&
          androidSha1Fingerprints.length > 0 &&
          !androidSha1Fingerprints.includes(releaseEnvBareSha1)
      );
      const googleServicesRefreshPending = Boolean(
        bareDebugSha1 && androidSha1Fingerprints.length === 0
      );
      const firebaseOAuthSyncReady = Boolean(
        webClientIdValid &&
          gsWebClientMatches &&
          capacitorOAuthNavigationReady &&
          sha1Fingerprints.length > 0 &&
          sha256Fingerprints.length > 0 &&
          !sha1MismatchDetected
      );

      const liveSharedUrl =
        sanitizePublicCloudUrl(process.env.SHARED_APP_URL) || DEFAULT_LIVE_SHARED_URL;
      const liveDevUrl =
        sanitizePublicCloudUrl(process.env.APP_URL) || DEFAULT_LIVE_DEV_URL;
      const liveSharedHost = new URL(liveSharedUrl).hostname.toLowerCase();

      const redirectUris = [
        `https://${authDomain}/__/auth/handler`,
        `https://${FIREBASE_PROJECT_ID}.web.app/__/auth/handler`,
        `${liveSharedUrl}/mobile-auth`,
        `${liveSharedUrl}/`,
        `${liveDevUrl}/`,
        `${mobileAppBundleId}://auth-complete`,
      ];
      const authorizedDomainsRecommended = Array.from(
        new Set(
          [
            authDomain,
            `${FIREBASE_PROJECT_ID}.web.app`,
            ...Array.from(extraTrustedOrigins).map((originUrl) => {
              try {
                return new URL(originUrl).hostname;
              } catch {
                return '';
              }
            }),
          ].filter(Boolean)
        )
      );

      const liveAuthorizedDomains =
        typeof webCfg.apiKey === 'string'
          ? await fetchLiveFirebaseAuthorizedDomains(webCfg.apiKey)
          : null;
      const rawHostHeader =
        (Array.isArray(req.headers['x-forwarded-host'])
          ? req.headers['x-forwarded-host'][0]
          : req.headers['x-forwarded-host']) ||
        req.headers.host ||
        '';
      const parsedHeaderHost = rawHostHeader.split(',')[0].trim().split(':')[0].toLowerCase();
      const activeHost =
        !parsedHeaderHost || parsedHeaderHost === 'localhost' || parsedHeaderHost === '127.0.0.1'
          ? liveSharedHost
          : parsedHeaderHost;
      const isHostInLiveDomains = (host: string) =>
        Boolean(
          host &&
            liveAuthorizedDomains &&
            liveAuthorizedDomains.includes(host)
        );
      const appHostsChecked = authorizedDomainsRecommended.map((domain) => ({
        domain,
        authorized: liveAuthorizedDomains ? isHostInLiveDomains(domain.toLowerCase()) : null,
      }));

      res.json({
        ok: true,
        serverTime: Date.now(),
        oauth: {
          projectId: webCfg.projectId || FIREBASE_PROJECT_ID,
          authDomain,
          firestoreDatabaseId: webCfg.firestoreDatabaseId || '',
          webClientId,
          webClientIdValid,
          coopPolicy: 'same-origin-allow-popups',
          cspGoogleOAuthReady: true,
          capacitorOAuthNavigationReady,
          redirectUris,
          authorizedDomainsRecommended,
          liveAuthorizedDomains,
          activeHost,
          activeHostAuthorized: liveAuthorizedDomains ? isHostInLiveDomains(activeHost) : null,
          appHostsChecked,
          googleServicesPresent: Boolean(gsCfg),
          googleServicesProjectMatch:
            Boolean(gsCfg?.project_info?.project_id) &&
            gsCfg?.project_info?.project_id === (webCfg.projectId || FIREBASE_PROJECT_ID),
          googleServicesPackageMatch:
            matchingGsClient?.client_info?.android_client_info?.package_name === mobileAppBundleId,
          googleServicesWebClientMatches: gsWebClientMatches,
          androidSha1OauthCount: androidSha1Fingerprints.length,
          androidSha1Fingerprints,
          configuredSha1Fingerprints: sha1Fingerprints,
          keystoreSha1: projectDebugCertFingerprints.sha1,
          keystoreSha1Bare: bareDebugSha1,
          keystoreSha256: projectDebugCertFingerprints.sha256,
          androidSha1LinkedInGoogleServices,
          externalAndroidSha1Configured,
          googleServicesRefreshPending,
          firebaseOAuthSyncReady,
          sha1MismatchDetected,
        },
        signing: {
          packageName: mobileAppBundleId,
          assetLinksPath: '/.well-known/assetlinks.json',
          assetLinksFingerprintsCount: sha256Fingerprints.length,
          assetLinksSha256Fingerprints: sha256Fingerprints,
          signingSha1FingerprintsCount: sha1Fingerprints.length,
          signingSha1Fingerprints: sha1Fingerprints,
          authorFingerprintId: ownershipAttestation.fingerprint.fingerprintId,
          authorDigestSha256: ownershipAttestation.digestSha256,
          activeVaultKid: publicBundle.activeKid,
          activeVaultAlgorithm: publicBundle.activeKey?.algorithm ?? 'Ed25519',
          activeVaultSha256Fingerprint: publicBundle.activeKey?.fingerprintSha256 ?? '',
        },
      });
    }
  );

  // Mobile OAuth Bridge on Live Domain (lets Capacitor Android complete Google Sign-In in Chrome on an authorized live domain)
  interface MobileAuthSessionRecord {
    sessionId: string;
    sessionSecret: string;
    completeToken: string;
    createdAt: number;
    expiresAt: number;
    completed: boolean;
    idToken: string | null;
    accessToken: string | null;
  }
  const MOBILE_AUTH_TTL_MS = 5 * 60_000;
  const MAX_MOBILE_AUTH_SESSIONS = 500;
  const mobileAuthSessions = new Map<string, MobileAuthSessionRecord>();

  const pruneMobileAuthSessions = () => {
    const now = Date.now();
    for (const [id, rec] of mobileAuthSessions.entries()) {
      if (rec.expiresAt <= now) {
        mobileAuthSessions.delete(id);
      }
    }
    while (mobileAuthSessions.size >= MAX_MOBILE_AUTH_SESSIONS) {
      const oldestKey = mobileAuthSessions.keys().next().value;
      if (!oldestKey) break;
      mobileAuthSessions.delete(oldestKey);
    }
  };

  const resolveMobileAuthLiveOrigin = (req: Request): string => {
    const configuredLive =
      sanitizePublicCloudUrl(process.env.SHARED_APP_URL) ||
      sanitizePublicCloudUrl(process.env.APP_URL) ||
      DEFAULT_LIVE_SHARED_URL;
    const rawHostHeader =
      (Array.isArray(req.headers['x-forwarded-host'])
        ? req.headers['x-forwarded-host'][0]
        : req.headers['x-forwarded-host']) ||
      req.headers.host ||
      '';
    const reqHost = rawHostHeader.split(',')[0].trim().toLowerCase();
    const reqHostNoPort = reqHost.split(':')[0];
    if (
      reqHost &&
      reqHostNoPort !== 'localhost' &&
      reqHostNoPort !== '127.0.0.1' &&
      extraTrustedOrigins.has(`https://${reqHost}`)
    ) {
      return `https://${reqHost}`;
    }
    return configuredLive;
  };

  app.post(
    SERVER_ROUTES.mobileAuthSessionCreate,
    authRateLimiter,
    requireTrustedServerChannel,
    (req: Request, res: Response) => {
      res.setHeader('Cache-Control', 'no-store');
      pruneMobileAuthSessions();
      const sessionId = crypto.randomBytes(16).toString('hex');
      const sessionSecret = crypto.randomBytes(32).toString('hex');
      const completeToken = crypto.randomBytes(16).toString('hex');
      const now = Date.now();
      const expiresAt = now + MOBILE_AUTH_TTL_MS;
      mobileAuthSessions.set(sessionId, {
        sessionId,
        sessionSecret,
        completeToken,
        createdAt: now,
        expiresAt,
        completed: false,
        idToken: null,
        accessToken: null,
      });
      const liveOrigin = resolveMobileAuthLiveOrigin(req);
      const authUrl = `${liveOrigin}/mobile-auth?mobileAuthSession=${encodeURIComponent(
        sessionId
      )}&token=${encodeURIComponent(completeToken)}`;
      res.json({
        ok: true,
        sessionId,
        sessionSecret,
        authUrl,
        expiresAt,
      });
    }
  );

  app.post(
    SERVER_ROUTES.mobileAuthSessionComplete,
    authRateLimiter,
    requireTrustedServerChannel,
    (req: Request, res: Response) => {
      res.setHeader('Cache-Control', 'no-store');
      pruneMobileAuthSessions();
      const body = (req.body && typeof req.body === 'object' ? req.body : {}) as {
        sessionId?: unknown;
        token?: unknown;
        idToken?: unknown;
        accessToken?: unknown;
      };
      const sessionId = typeof body.sessionId === 'string' ? body.sessionId.trim() : '';
      const token = typeof body.token === 'string' ? body.token.trim() : '';
      const idToken = typeof body.idToken === 'string' ? body.idToken.trim() : '';
      const accessToken = typeof body.accessToken === 'string' ? body.accessToken.trim() : '';
      const rec = sessionId ? mobileAuthSessions.get(sessionId) : undefined;
      if (!rec || rec.expiresAt <= Date.now()) {
        if (rec) mobileAuthSessions.delete(sessionId);
        res.status(404).json({ ok: false, error: 'انتهت صلاحية جلسة المصادقة. أعد المحاولة من التطبيق.' });
        return;
      }
      if (!token || !timingSafeEqualString(token, rec.completeToken)) {
        res.status(403).json({ ok: false, error: 'رمز جلسة المصادقة غير مطابق.' });
        return;
      }
      if (rec.completed) {
        res.status(409).json({ ok: false, error: 'تم إكمال هذه الجلسة مسبقاً.' });
        return;
      }
      if ((!idToken && !accessToken) || idToken.length > 8192 || accessToken.length > 4096) {
        res.status(400).json({ ok: false, error: 'بيانات اعتماد Google غير صالحة أو مفقودة.' });
        return;
      }
      rec.completed = true;
      rec.idToken = idToken || null;
      rec.accessToken = accessToken || null;
      res.json({
        ok: true,
        callbackUri: `${mobileAppBundleId}://auth-complete?mobileAuthSession=${encodeURIComponent(sessionId)}`,
      });
    }
  );

  app.post(
    SERVER_ROUTES.mobileAuthSessionPoll,
    authRateLimiter,
    requireTrustedServerChannel,
    (req: Request, res: Response) => {
      res.setHeader('Cache-Control', 'no-store');
      pruneMobileAuthSessions();
      const body = (req.body && typeof req.body === 'object' ? req.body : {}) as {
        sessionId?: unknown;
        sessionSecret?: unknown;
      };
      const sessionId = typeof body.sessionId === 'string' ? body.sessionId.trim() : '';
      const sessionSecret = typeof body.sessionSecret === 'string' ? body.sessionSecret.trim() : '';
      const rec = sessionId ? mobileAuthSessions.get(sessionId) : undefined;
      if (!rec || rec.expiresAt <= Date.now()) {
        if (rec) mobileAuthSessions.delete(sessionId);
        res.json({ ok: false, status: 'expired' });
        return;
      }
      if (!sessionSecret || !timingSafeEqualString(sessionSecret, rec.sessionSecret)) {
        res.status(403).json({ ok: false, status: 'forbidden' });
        return;
      }
      if (!rec.completed) {
        res.json({ ok: true, status: 'pending' });
        return;
      }
      const { idToken, accessToken } = rec;
      mobileAuthSessions.delete(sessionId);
      res.json({
        ok: true,
        status: 'completed',
        idToken,
        accessToken,
      });
    }
  );

  const handleFirebaseEmailAuthSession =
    (routePath: typeof SERVER_ROUTES.authEmailLogin | typeof SERVER_ROUTES.authEmailRegister) =>
    async (req: Request, res: Response): Promise<void> => {
      res.setHeader('Cache-Control', 'no-store');
      const body = (req.body && typeof req.body === 'object' ? req.body : {}) as {
        idToken?: unknown;
        platform?: unknown;
      };
      const bearer = extractBearerToken(req);
      const headerIdToken = extractHeaderValue(req, 'x-firebase-id-token');
      const bodyIdToken =
        typeof body.idToken === 'string' && body.idToken.length <= 8192 ? body.idToken.trim() : '';
      const idToken = bearer || headerIdToken || bodyIdToken;

      if (!idToken) {
        console.warn('[CloudRunAuth] Missing Firebase ID token', { route: routePath });
        res.status(401).json({
          ok: false,
          route: routePath,
          error: 'رمز جلسة Firebase مطلوب للتحقق من تسجيل الدخول.',
          code: 'FIREBASE_TOKEN_INVALID',
          retryable: false,
        });
        return;
      }

      const verified = await verifyFirebaseIdTokenDetailed(idToken);
      if (!verified.ok) {
        console.warn('[CloudRunAuth] Rejected email session token', {
          route: routePath,
          code: verified.errorCode,
          retryable: verified.retryable,
        });
        res.status(verified.retryable ? 503 : 401).json({
          ok: false,
          route: routePath,
          error: verified.message,
          code: verified.errorCode,
          retryable: verified.retryable,
        });
        return;
      }

      const platform = body.platform === 'android' ? 'android' : 'web';
      console.info('[CloudRunAuth] Email session verified', {
        route: routePath,
        uid: verified.uid,
        platform,
        provider: 'firebase-email',
      });

      res.json({
        ok: true,
        uid: verified.uid,
        route: routePath,
        provider: 'firebase-email',
        platform,
        serverTime: Date.now(),
      });
    };

  app.post(
    SERVER_ROUTES.authEmailLogin,
    authRateLimiter,
    requireTrustedServerChannel,
    handleFirebaseEmailAuthSession(SERVER_ROUTES.authEmailLogin)
  );

  app.post(
    SERVER_ROUTES.authEmailRegister,
    authRateLimiter,
    requireTrustedServerChannel,
    handleFirebaseEmailAuthSession(SERVER_ROUTES.authEmailRegister)
  );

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
        sessionId?: unknown;
        name?: unknown;
        country?: unknown;
        platform?: unknown;
      };
      const fbIdToken = extractHeaderValue(req, 'x-firebase-id-token');
      const rawPlayerId = typeof body.playerId === 'string' ? body.playerId.trim() : '';
      const rawSessionId = typeof body.sessionId === 'string' ? body.sessionId.trim() : '';
      let authenticatedUid = '';

      if (hasValidServerApiKey(req) && !fbIdToken) {
        authenticatedUid = rawPlayerId;
      } else if (fbIdToken) {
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
        if (rawPlayerId && rawPlayerId !== authenticatedUid) {
          res.status(403).json({ error: 'غير مصرح بتحديث ملف لاعب آخر.' });
          return;
        }
      } else if (
        /^[a-zA-Z0-9_-]{8,128}$/.test(rawSessionId) &&
        rawPlayerId === `guest_${rawSessionId}`
      ) {
        authenticatedUid = rawPlayerId;
      } else {
        res.status(401).json({ error: 'هوية الجلسة أو تسجيل الدخول عبر Firebase مطلوب.' });
        return;
      }

      if (!authenticatedUid) {
        res.status(400).json({ error: 'معرّف اللاعب الموثق مطلوب.' });
        return;
      }
      const profile = onlineChessHub.registerProfileHttp(
        authenticatedUid,
        typeof body.name === 'string' ? body.name : 'لاعب شطرنج',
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

  app.post(
    SERVER_ROUTES.onlineLeave,
    requireVerifiedCaller,
    async (req: Request, res: Response) => {
      const body = (req.body && typeof req.body === 'object' ? req.body : {}) as {
        playerId?: unknown;
        sessionId?: unknown;
      };
      const fbIdToken = extractHeaderValue(req, 'x-firebase-id-token');
      const rawPlayerId = typeof body.playerId === 'string' ? body.playerId.trim() : '';
      const rawSessionId = typeof body.sessionId === 'string' ? body.sessionId.trim() : '';

      let targetPlayerId = '';
      if (fbIdToken) {
        const verified = await verifyFirebaseIdTokenDetailed(fbIdToken);
        if (!verified.ok) {
          res.status(verified.retryable ? 503 : 401).json({
            error: verified.message,
            code: verified.errorCode,
          });
          return;
        }
        if (rawPlayerId && rawPlayerId !== verified.uid) {
          res.status(403).json({ error: 'غير مصرح بمغادرة غرفة لاعب آخر.' });
          return;
        }
        targetPlayerId = verified.uid;
      } else if (
        /^[a-zA-Z0-9_-]{8,128}$/.test(rawSessionId) &&
        rawPlayerId === `guest_${rawSessionId}`
      ) {
        targetPlayerId = rawPlayerId;
      } else {
        res.status(401).json({ error: 'بيانات الجلسة غير صالحة للمغادرة.' });
        return;
      }

      const left = onlineChessHub.forceLeavePlayerSession(
        targetPlayerId,
        rawSessionId || undefined
      );
      res.json({ ok: true, left });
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
      const cleanReqPath = req.originalUrl.split(/[?#]/)[0];
      if (!isApiRequestPath(cleanReqPath)) {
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

  // Reject retired or unknown /ws/* WebSocket upgrade paths cleanly without hanging
  httpServer.on('upgrade', (req, socket) => {
    try {
      const parsed = new URL(req.url ?? '/', 'http://localhost');
      if (parsed.pathname.startsWith('/ws/') && parsed.pathname !== '/ws/online-chess') {
        socket.write('HTTP/1.1 404 Not Found\r\nConnection: close\r\n\r\n');
        socket.destroy();
      }
    } catch {
      socket.destroy();
    }
  });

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
    const STATIC_ASSET_EXT_REGEX =
      /\.(?:js|mjs|cjs|css|wasm|json|map|png|jpe?g|gif|svg|ico|webp|avif|woff2?|ttf|eot|txt|xml|webmanifest)$/i;
    app.use((req: Request, res: Response, next: express.NextFunction) => {
      const lowerPath = req.path.toLowerCase();
      if (
        lowerPath === '/server' ||
        lowerPath === '/server.ts' ||
        lowerPath.startsWith('/server/') ||
        lowerPath.startsWith('/.env') ||
        lowerPath.startsWith('/.git') ||
        lowerPath.startsWith('/.stockfish-runtime') ||
        lowerPath.startsWith('/.runtime-data') ||
        lowerPath.startsWith('/.online-chess-rankings') ||
        lowerPath === '/firestore.rules' ||
        lowerPath === '/firestore.rules.test.ts' ||
        lowerPath === '/security_spec.md' ||
        lowerPath === '/walkthrough.md' ||
        lowerPath === '/firebase-blueprint.json' ||
        lowerPath === '/package.json' ||
        lowerPath === '/tsconfig.json' ||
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
    app.get('/{*splat}', (req: Request, res: Response) => {
      const cleanPath = req.path.toLowerCase();
      if (
        isApiRequestPath(cleanPath) ||
        cleanPath.startsWith('/assets/') ||
        cleanPath.startsWith('/stockfish/') ||
        cleanPath.startsWith('/ws/') ||
        cleanPath.startsWith('/__/') ||
        STATIC_ASSET_EXT_REGEX.test(cleanPath)
      ) {
        res.status(404).end();
        return;
      }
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

  const handleGracefulShutdown = (signal: string) => {
    console.info(`[Server] Received ${signal}; closing HTTP server cleanly.`);
    httpServer.close(() => {
      process.exit(0);
    });
    globalThis.setTimeout(() => process.exit(0), 5000).unref();
  };
  process.once('SIGTERM', () => handleGracefulShutdown('SIGTERM'));
  process.once('SIGINT', () => handleGracefulShutdown('SIGINT'));
}

startServer().catch((err) => {
  console.error('Fatal server startup error:', sanitizeErrorForLog(err));
  process.exit(1);
});
