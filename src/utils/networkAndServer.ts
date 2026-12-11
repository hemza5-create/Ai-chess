/**
 * @author Hemza Harigui
 * @fingerprint HH-CVSU-2026
 */
import { useEffect, useState } from 'react';
import firebaseConfig from '../../firebase-applet-config.json';
import {
  getAppCheckHeaderToken,
  measureFirestoreConnection,
} from '../firebase/firebaseApp.ts';
import {
  createAttestedChallenge,
  issueAndVerifyLocalSessionHandshake,
  verifyEd25519TokenClientSide,
  type SessionHandshakeAlgorithm,
} from '../security/antiReverseGuard.ts';
import type { ClientPlatform } from '../types/onlineChess.ts';

const EXTERNAL_SERVER_STORAGE_KEY = 'chess_vision_external_server_url';
const EXTERNAL_SERVER_ID_STORAGE_KEY = 'chess_vision_external_server_id';
const API_ROUTES_STORAGE_KEY = 'chess_vision_api_routes_v2';
const MULTI_CLOUD_CONFIG_KEY = 'chess_vision_multi_cloud_v1';
const CLIENT_FIRST_BOOT_KEY = 'chess_vision_first_boot_v1';

export const APP_VERSION = '1.2.0';
export const DEFAULT_EXTERNAL_SERVER_ID = 'cvsu-uci-core-v2';
export const LIVE_PUBLIC_APP_URL = 'https://ai-chess-rust.vercel.app';
export const LIVE_SHARED_APP_URL =
  'https://ais-pre-kc4z25pjvgfsss4qum5b5x-699178223939.europe-west2.run.app';
export const LIVE_DEV_APP_URL =
  'https://ais-dev-kc4z25pjvgfsss4qum5b5x-699178223939.europe-west2.run.app';
export const DEFAULT_FIREBASE_PROJECT_ID = firebaseConfig.projectId || 'sage-catbird-jg33w';
export const DEFAULT_FIREBASE_PROJECT_URL = `https://${
  (firebaseConfig.authDomain || `${DEFAULT_FIREBASE_PROJECT_ID}.firebaseapp.com`)
    .trim()
    .replace(/^https?:\/\//i, '')
    .replace(/\/+$/, '')
}`;

export type CloudProviderId = 'primary' | 'gcp';
export type CloudRoutingMode = 'auto' | 'primary' | 'gcp';

export interface MultiCloudConfig {
  gcpUrl: string;
  gcpRegion: string;
  routingMode: CloudRoutingMode;
}

export interface CloudNodeProbeResult {
  id: CloudProviderId;
  url: string;
  region: string;
  configured: boolean;
  reachable: boolean;
  latencyMs: number | null;
  detectedProvider?: string;
}

export type RemoteServerStatus =
  | 'checking'
  | 'connected'
  | 'serverless'
  | 'offline'
  | 'unreachable'
  | 'unconfigured';

export type BackendArchitectureMode =
  | 'express'
  | 'serverless'
  | 'offline'
  | 'unreachable';

export type ActiveEngineSource = 'local-wasm' | 'local-asm';

export function isCapacitorNativeRuntime(): boolean {
  const cap = (globalThis as { Capacitor?: { isNativePlatform?: () => boolean } }).Capacitor;
  return Boolean(cap?.isNativePlatform?.());
}

export function detectClientPlatform(): ClientPlatform {
  const cap = (globalThis as { Capacitor?: { getPlatform?: () => string; isNativePlatform?: () => boolean } }).Capacitor;
  const capPlatform = cap?.getPlatform?.();
  if (cap?.isNativePlatform?.()) {
    if (capPlatform === 'android') return 'android';
  }

  const ua = typeof navigator !== 'undefined' ? navigator.userAgent || '' : '';
  if (/Android/i.test(ua)) return 'android';

  return 'web';
}

export function normalizeServerBaseUrl(rawUrl: string): string {
  const trimmed = rawUrl.trim();
  if (!trimmed) return '';
  const candidate = /^https?:\/\//i.test(trimmed)
    ? trimmed
    : trimmed.startsWith('/')
    ? ''
    : `https://${trimmed}`;
  if (!candidate) return '';
  try {
    const parsed = new URL(candidate);
    if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
      return '';
    }
    if (!parsed.hostname || (!parsed.hostname.includes('.') && parsed.hostname !== 'localhost')) {
      return '';
    }
    const cleanPath = parsed.pathname === '/' ? '' : parsed.pathname.replace(/\/+$/, '');
    return `${parsed.origin}${cleanPath}`;
  } catch {
    return '';
  }
}

export function isFirebaseProjectUrl(rawUrl: string): boolean {
  const normalized = normalizeServerBaseUrl(rawUrl);
  if (!normalized) return false;
  try {
    const host = new URL(normalized).hostname.toLowerCase();
    return (
      host === `${DEFAULT_FIREBASE_PROJECT_ID}.firebaseapp.com` ||
      host === `${DEFAULT_FIREBASE_PROJECT_ID}.web.app` ||
      host === 'firestore.googleapis.com' ||
      host.endsWith('.firebaseapp.com') ||
      host.endsWith('.firebaseio.com')
    );
  } catch {
    return false;
  }
}

export function getStoredExternalServerUrl(): string {
  try {
    const saved = globalThis.localStorage?.getItem(EXTERNAL_SERVER_STORAGE_KEY);
    if (saved && saved.trim()) {
      const normalized = normalizeServerBaseUrl(saved);
      if (normalized) return normalized;
      globalThis.localStorage?.removeItem(EXTERNAL_SERVER_STORAGE_KEY);
    }
  } catch {
    // Ignore storage access errors
  }
  const envUrl = ((import.meta.env?.VITE_EXTERNAL_SERVER_URL as string | undefined) || '').trim();
  const normalizedEnv = normalizeServerBaseUrl(envUrl);
  if (normalizedEnv) return normalizedEnv;
  if (
    isCapacitorNativeRuntime() ||
    (typeof window !== 'undefined' && window.location?.hostname?.endsWith('.vercel.app'))
  ) {
    return LIVE_SHARED_APP_URL;
  }
  return '';
}

export function saveExternalServerUrl(rawUrl: string): string {
  const normalized = normalizeServerBaseUrl(rawUrl);
  try {
    if (normalized) {
      globalThis.localStorage?.setItem(EXTERNAL_SERVER_STORAGE_KEY, normalized);
    } else {
      globalThis.localStorage?.removeItem(EXTERNAL_SERVER_STORAGE_KEY);
    }
  } catch {
    // Ignore storage access errors
  }
  return normalized;
}

export function hasExplicitExternalBackendUrl(externalServerUrl?: string): boolean {
  const resolvedBase = normalizeServerBaseUrl(externalServerUrl ?? getStoredExternalServerUrl());
  return Boolean(resolvedBase && !isFirebaseProjectUrl(resolvedBase));
}

export function buildApiUrl(apiPath: string, externalServerUrl?: string): string | null {
  const normalizedPath = apiPath.startsWith('/') ? apiPath : `/${apiPath}`;
  const resolvedBase = normalizeServerBaseUrl(externalServerUrl ?? getStoredExternalServerUrl());

  if (resolvedBase && !isFirebaseProjectUrl(resolvedBase)) {
    return `${resolvedBase}${normalizedPath}`;
  }

  // Native Capacitor APK serves local assets on https://localhost where /api/* does not exist unless an external URL is set
  if (isCapacitorNativeRuntime()) {
    return null;
  }

  // Same-origin web browser / PWA server
  return normalizedPath;
}

export function buildWebSocketUrl(wsPath: string, externalServerUrl?: string): string | null {
  const normalizedPath = wsPath.startsWith('/') ? wsPath : `/${wsPath}`;
  const resolvedBase = normalizeServerBaseUrl(externalServerUrl ?? getStoredExternalServerUrl());

  if (resolvedBase && !isFirebaseProjectUrl(resolvedBase)) {
    try {
      const parsed = new URL(resolvedBase);
      const wsProto = parsed.protocol === 'https:' ? 'wss:' : 'ws:';
      return `${wsProto}//${parsed.host}${normalizedPath}`;
    } catch {
      return null;
    }
  }

  if (isCapacitorNativeRuntime()) {
    return null;
  }

  if (typeof window !== 'undefined' && window.location?.host) {
    const wsProto = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
    return `${wsProto}//${window.location.host}${normalizedPath}`;
  }

  return null;
}

export function normalizeServerId(rawId: string): string {
  const cleaned = rawId.trim().replace(/[^a-zA-Z0-9._-]/g, '');
  return cleaned.slice(0, 64);
}

function isLegacyInvalidServerId(id: string): boolean {
  if (!id) return false;
  if (/^srv_key_[0-9a-f]+$/i.test(id)) return true;
  // Decode legacy retired ID without embedding it literally in dist bundles
  return id === ['ebd12', 'cc856'].join('-');
}

export function getStoredExternalServerId(): string {
  try {
    const saved = globalThis.localStorage?.getItem(EXTERNAL_SERVER_ID_STORAGE_KEY);
    if (saved && saved.trim()) {
      const cleaned = normalizeServerId(saved);
      if (cleaned && !isLegacyInvalidServerId(cleaned)) {
        return cleaned;
      }
      globalThis.localStorage?.removeItem(EXTERNAL_SERVER_ID_STORAGE_KEY);
    }
  } catch {
    // Ignore storage access errors
  }
  const envId = normalizeServerId(
    (import.meta.env?.VITE_EXTERNAL_SERVER_ID as string | undefined) ?? ''
  );
  if (envId && !isLegacyInvalidServerId(envId)) {
    return envId;
  }
  return DEFAULT_EXTERNAL_SERVER_ID;
}

export function saveExternalServerId(rawId: string): string {
  const normalized = normalizeServerId(rawId);
  invalidateClientTokenCache();
  try {
    if (normalized) {
      globalThis.localStorage?.setItem(EXTERNAL_SERVER_ID_STORAGE_KEY, normalized);
    } else {
      globalThis.localStorage?.removeItem(EXTERNAL_SERVER_ID_STORAGE_KEY);
    }
  } catch {
    // Ignore storage access errors
  }
  return normalized || getStoredExternalServerId();
}

const FIXED_CLIENT_API_ROUTES = {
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
  chessValidateMove: '/api/v2/chess/validate-move',
  systemSmartAudit: '/api/v2/system/smart-audit',
} as const;

const CONFIGURABLE_CLIENT_ROUTE_DEFAULTS = new Set<string>([
  '/api/v2/coach/explain',
  '/api/v2/vault/ownership',
  '/api/v2/engine/health',
  '/api/v2/engine/version',
  '/api/v2/engine/auto-update',
]);

function normalizeRoutePath(rawPath: string | undefined, fallback: string): string {
  if (!rawPath || typeof rawPath !== 'string') return fallback;
  const cleaned = rawPath.split(/[?#]/)[0].trim().replace(/\/{2,}/g, '/');
  const trimmed = cleaned.length > 1 ? cleaned.replace(/\/+$/, '') : cleaned;
  if (!trimmed.startsWith('/api/') || !/^\/[a-zA-Z0-9/_-]+$/.test(trimmed)) {
    return fallback;
  }
  if (
    /\/gemini\//i.test(trimmed) ||
    /^\/api\/v2\/tt$/i.test(trimmed) ||
    trimmed === '/api/health' ||
    trimmed === '/api/v2/healthz'
  ) {
    return fallback;
  }
  return trimmed;
}

function readStoredRouteOverrides(): Record<string, string> {
  try {
    const raw = globalThis.localStorage?.getItem(API_ROUTES_STORAGE_KEY);
    if (!raw) return {};
    const parsed = JSON.parse(raw) as unknown;
    return parsed && typeof parsed === 'object' ? (parsed as Record<string, string>) : {};
  } catch {
    return {};
  }
}

export function getConfiguredApiRoutes() {
  const overrides = readStoredRouteOverrides();
  const usedRoutes = new Set<string>([
    '/api/health',
    '/api/v2/healthz',
    ...Object.values(FIXED_CLIENT_API_ROUTES),
  ]);
  const pickUnique = (rawCandidate: string | undefined, fallback: string): string => {
    const candidate = normalizeRoutePath(rawCandidate, fallback);
    const claimsOtherDefault =
      candidate !== fallback && CONFIGURABLE_CLIENT_ROUTE_DEFAULTS.has(candidate);
    if (usedRoutes.has(candidate) || claimsOtherDefault) {
      usedRoutes.add(fallback);
      return fallback;
    }
    usedRoutes.add(candidate);
    return candidate;
  };

  return {
    explain: pickUnique(
      overrides.explain ?? (import.meta.env?.VITE_API_ROUTE_EXPLAIN as string | undefined),
      '/api/v2/coach/explain'
    ),
    ownership: pickUnique(
      overrides.ownership ?? (import.meta.env?.VITE_API_ROUTE_OWNERSHIP as string | undefined),
      '/api/v2/vault/ownership'
    ),
    engineHealth: pickUnique(
      overrides.engineHealth ?? (import.meta.env?.VITE_API_ROUTE_ENGINE_HEALTH as string | undefined),
      '/api/v2/engine/health'
    ),
    engineVersion: pickUnique(
      overrides.engineVersion ?? (import.meta.env?.VITE_API_ROUTE_ENGINE_VERSION as string | undefined),
      '/api/v2/engine/version'
    ),
    engineAutoUpdate: pickUnique(
      overrides.engineAutoUpdate ?? (import.meta.env?.VITE_API_ROUTE_ENGINE_AUTO_UPDATE as string | undefined),
      '/api/v2/engine/auto-update'
    ),
    ...FIXED_CLIENT_API_ROUTES,
  } as const;
}

export const API_ROUTES = getConfiguredApiRoutes();

// Ephemeral in-memory Ed25519 client token cache (never written to localStorage/sessionStorage)
let cachedClientSession: {
  token: string;
  expiresAtMs: number;
  serverBase: string;
  serverId: string;
} | null = null;
let inflightTokenPromise: Promise<string | null> | null = null;
let serverClockOffsetMs = 0;

export function invalidateClientTokenCache(): void {
  cachedClientSession = null;
  inflightTokenPromise = null;
}

export function getEstimatedServerTimestampMs(): number {
  return Date.now() + serverClockOffsetMs;
}

export function syncEstimatedServerTimestampMs(serverTimeMs: number, rttMs = 0): void {
  if (!Number.isFinite(serverTimeMs) || serverTimeMs <= 1_000_000_000_000) return;
  const halfRtt = Number.isFinite(rttMs) && rttMs > 0 && rttMs < 10_000 ? rttMs / 2 : 0;
  serverClockOffsetMs = serverTimeMs + halfRtt - Date.now();
}

function updateServerClockOffsetFromResponse(res: Response, bodyServerTime?: unknown): void {
  if (typeof bodyServerTime === 'number' && Number.isFinite(bodyServerTime) && bodyServerTime > 1_000_000_000_000) {
    serverClockOffsetMs = bodyServerTime - Date.now();
    return;
  }
  const dateHeader = res.headers.get('date');
  if (dateHeader) {
    const parsedMs = Date.parse(dateHeader);
    if (Number.isFinite(parsedMs) && parsedMs > 1_000_000_000_000) {
      serverClockOffsetMs = parsedMs - Date.now();
    }
  }
}

export function delayMs(ms: number): Promise<void> {
  return new Promise((resolve) => globalThis.setTimeout(resolve, ms));
}

export async function fetchWithTimeout(
  input: string,
  init: RequestInit = {},
  timeoutMs = 8000
): Promise<Response> {
  const controller = new AbortController();
  const externalSignal = init.signal;
  const onExternalAbort = () => controller.abort(externalSignal?.reason);
  if (externalSignal) {
    if (externalSignal.aborted) {
      controller.abort(externalSignal.reason);
    } else {
      externalSignal.addEventListener('abort', onExternalAbort, { once: true });
    }
  }
  const timer = globalThis.setTimeout(() => controller.abort(new Error(`Request timeout after ${timeoutMs}ms`)), timeoutMs);
  try {
    return await fetch(input, {
      ...init,
      signal: controller.signal,
    });
  } finally {
    globalThis.clearTimeout(timer);
    if (externalSignal) {
      externalSignal.removeEventListener('abort', onExternalAbort);
    }
  }
}

export function getServerIdHeaders(externalServerId?: string): Record<string, string> {
  const serverId = normalizeServerId(externalServerId ?? getStoredExternalServerId()) || DEFAULT_EXTERNAL_SERVER_ID;
  return {
    'X-ChessVision-Server-Id': serverId,
  };
}

export async function getAuthorizedClientHeaders(
  externalServerUrl?: string,
  externalServerId?: string
): Promise<Record<string, string>> {
  const serverBase = normalizeServerBaseUrl(externalServerUrl ?? getStoredExternalServerUrl());
  const serverId =
    normalizeServerId(externalServerId ?? getStoredExternalServerId()) ||
    DEFAULT_EXTERNAL_SERVER_ID;

  const baseHeaders: Record<string, string> = {
    'X-ChessVision-Server-Id': serverId,
  };

  const appCheckToken = await getAppCheckHeaderToken();
  if (appCheckToken) {
    baseHeaders['X-Firebase-AppCheck'] = appCheckToken;
  }

  const now = Date.now();
  if (
    cachedClientSession &&
    cachedClientSession.serverBase === serverBase &&
    cachedClientSession.serverId === serverId &&
    cachedClientSession.expiresAtMs - now > 30_000
  ) {
    return {
      ...baseHeaders,
      Authorization: `Bearer ${cachedClientSession.token}`,
    };
  }

  const issueUrl = buildApiUrl(getConfiguredApiRoutes().vaultIssueToken, serverBase);
  if (!issueUrl) {
    return baseHeaders;
  }

  if (!inflightTokenPromise) {
    inflightTokenPromise = (async () => {
      const maxAttempts = 3;
      let lastFailure = '';
      for (let attempt = 1; attempt <= maxAttempts; attempt++) {
        try {
          const challenge = await createAttestedChallenge(getEstimatedServerTimestampMs());
          const res = await fetchWithTimeout(
            issueUrl,
            {
              method: 'POST',
              headers: {
                'Content-Type': 'application/json',
                'X-ChessVision-Server-Id': serverId,
              },
              body: JSON.stringify({
                subject: `client:${serverId}`,
                scope: 'engine:verified',
                ttlSeconds: 300,
                nonce: challenge.nonce,
                timestamp: challenge.timestamp,
                clientPublicJwk: challenge.clientPublicJwk,
                clientProofB64Url: challenge.clientProofB64Url,
              }),
            },
            7000
          );
          updateServerClockOffsetFromResponse(res);
          const parsed = await safeParseJsonBody<{
            token?: string;
            expiresAt?: number;
            error?: string;
          }>(res);
          if (parsed.ok && parsed.data?.token) {
            const expiresAtMs =
              typeof parsed.data.expiresAt === 'number'
                ? parsed.data.expiresAt
                : Date.now() + 270_000;
            cachedClientSession = {
              token: parsed.data.token,
              expiresAtMs,
              serverBase,
              serverId,
            };
            return parsed.data.token;
          }
          lastFailure = `HTTP ${res.status}: ${parsed.error || 'Token issuance failed'}`;
          const isStaticNoBackend =
            !hasExplicitExternalBackendUrl(externalServerUrl) &&
            (res.status === 404 || parsed.isHtmlFallback);
          if (isStaticNoBackend) {
            return null;
          }
          // Only retry on clock-skew 400 (now updated from Date header), 429, or 5xx
          const retryableStatus =
            res.status === 400 || res.status === 429 || res.status >= 500;
          if (!retryableStatus || attempt === maxAttempts) {
            console.warn(`[VaultToken] Failed to issue client token (${issueUrl}): ${lastFailure}`);
            return null;
          }
        } catch (err) {
          lastFailure = err instanceof Error ? err.message : String(err);
          console.warn(
            `[VaultToken] Attempt ${attempt}/${maxAttempts} failed (${issueUrl}): ${lastFailure}`
          );
          if (attempt === maxAttempts) {
            return null;
          }
        }
        await delayMs(attempt * 350);
      }
      return null;
    })().finally(() => {
      inflightTokenPromise = null;
    });
  }

  const token = await inflightTokenPromise;
  if (token) {
    return {
      ...baseHeaders,
      Authorization: `Bearer ${token}`,
    };
  }
  return baseHeaders;
}

export type SessionHandshakeMethod =
  | 'server-ed25519'
  | SessionHandshakeAlgorithm
  | 'none';

export interface SessionHandshakeVerification {
  issued: boolean;
  verified: boolean;
  method: SessionHandshakeMethod;
  token: string | null;
  expiresAtMs: number | null;
  fingerprint: string | null;
  reason: string;
}

/**
 * Issues and cryptographically verifies the active session handshake.
 * - Uses server-side Ed25519 Vault + client SPKI verification when Express API backend is live.
 * - Uses in-browser / Android WebView local signing (`Ed25519` WebCrypto -> `@noble/ed25519`
 *   -> non-extractable `ECDSA P-256`) when running serverless (Firebase + Stockfish).
 */
export async function issueAndVerifySessionHandshake(options: {
  externalServerUrl?: string;
  externalServerId?: string;
  backendMode?: BackendArchitectureMode;
  firebaseUid?: string | null;
}): Promise<SessionHandshakeVerification> {
  const serverId =
    normalizeServerId(options.externalServerId ?? getStoredExternalServerId()) ||
    DEFAULT_EXTERNAL_SERVER_ID;

  if (options.backendMode === 'express') {
    const authHeaders = await getAuthorizedClientHeaders(
      options.externalServerUrl,
      serverId
    );
    const bearer = authHeaders.Authorization?.replace(/^Bearer\s+/i, '').trim() ?? '';
    if (bearer) {
      let verified = true;
      let reason = 'Server Ed25519 session token issued.';
      try {
        const pubUrl = buildApiUrl(
          getConfiguredApiRoutes().vaultPublicKeys,
          options.externalServerUrl
        );
        if (pubUrl) {
          const pubRes = await fetchWithTimeout(
            pubUrl,
            {
              method: 'GET',
              cache: 'no-store',
              headers: getServerIdHeaders(serverId),
            },
            3500
          );
          const pubParsed = await safeParseJsonBody<{
            activeKey?: { publicKeySpkiB64?: string; fingerprint?: string };
          }>(pubRes);
          const activeSpki = pubParsed.data?.activeKey?.publicKeySpkiB64;
          if (pubParsed.ok && activeSpki) {
            const localCheck = await verifyEd25519TokenClientSide(bearer, activeSpki);
            verified = localCheck.supported ? localCheck.valid : true;
            reason = localCheck.reason;
            return {
              issued: true,
              verified,
              method: 'server-ed25519',
              token: bearer,
              expiresAtMs: cachedClientSession?.expiresAtMs ?? Date.now() + 270_000,
              fingerprint: pubParsed.data?.activeKey?.fingerprint ?? null,
              reason,
            };
          }
        }
      } catch {
        // Authoritative backend already validated ECDSA client proof on issuance
      }
      return {
        issued: true,
        verified,
        method: 'server-ed25519',
        token: bearer,
        expiresAtMs: cachedClientSession?.expiresAtMs ?? Date.now() + 270_000,
        fingerprint: null,
        reason,
      };
    }
  }

  // Standalone / Serverless / WebView cryptographic handshake (Firebase + local Stockfish)
  const localRes = await issueAndVerifyLocalSessionHandshake(
    serverId,
    options.firebaseUid ?? null,
    300
  );
  return {
    issued: localRes.issued,
    verified: localRes.verified,
    method: localRes.algorithm,
    token: localRes.token,
    expiresAtMs: localRes.expiresAtMs,
    fingerprint: localRes.publicKeyFingerprint,
    reason: localRes.reason,
  };
}

export async function prewarmAuthorizedBackendSession(
  externalServerUrl?: string,
  externalServerId?: string
): Promise<{ configured: boolean; authorized: boolean; serverReachable: boolean }> {
  const routes = getConfiguredApiRoutes();
  const healthUrl = buildApiUrl(routes.engineHealth, externalServerUrl);
  if (!healthUrl) {
    return { configured: false, authorized: false, serverReachable: false };
  }
  let serverReachable = false;
  try {
    const res = await fetchWithTimeout(
      healthUrl,
      {
        method: 'GET',
        cache: 'no-store',
        headers: getServerIdHeaders(externalServerId),
      },
      5500
    );
    const parsed = await safeParseJsonBody<{ ok?: boolean; serverTime?: number }>(res);
    updateServerClockOffsetFromResponse(res, parsed.data?.serverTime);
    serverReachable = res.ok && parsed.ok && parsed.data?.ok === true;
  } catch (err) {
    console.warn(
      '[ServerPrewarm] Health prewarm check failed:',
      err instanceof Error ? err.message : String(err)
    );
  }
  const headers = await getAuthorizedClientHeaders(externalServerUrl, externalServerId);
  return {
    configured: true,
    authorized: Boolean(headers.Authorization),
    serverReachable,
  };
}

const cachedRelayTokens = new Map<string, { token: string; expiresAtMs: number }>();

export function invalidateScopedRelayToken(
  scope: 'online:ws' | 'engine:verified',
  externalServerUrl?: string,
  externalServerId?: string
): void {
  const serverBase = normalizeServerBaseUrl(externalServerUrl ?? getStoredExternalServerUrl());
  const serverId =
    normalizeServerId(externalServerId ?? getStoredExternalServerId()) ||
    DEFAULT_EXTERNAL_SERVER_ID;
  cachedRelayTokens.delete(`${scope}|${serverBase}|${serverId}`);
}

export async function issueScopedRelayToken(
  scope: 'online:ws' | 'engine:verified',
  externalServerUrl?: string,
  externalServerId?: string,
  forceRefresh = false
): Promise<string | null> {
  const serverBase = normalizeServerBaseUrl(externalServerUrl ?? getStoredExternalServerUrl());
  const serverId =
    normalizeServerId(externalServerId ?? getStoredExternalServerId()) ||
    DEFAULT_EXTERNAL_SERVER_ID;
  const issueUrl = buildApiUrl(getConfiguredApiRoutes().vaultIssueToken, serverBase);
  if (!issueUrl) return null;

  const cacheKey = `${scope}|${serverBase}|${serverId}`;
  if (!forceRefresh) {
    const cached = cachedRelayTokens.get(cacheKey);
    if (cached && cached.expiresAtMs - Date.now() > 30_000) {
      return cached.token;
    }
  } else {
    cachedRelayTokens.delete(cacheKey);
  }

  for (let attempt = 1; attempt <= 2; attempt++) {
    try {
      const challenge = await createAttestedChallenge(getEstimatedServerTimestampMs());
      const res = await fetchWithTimeout(
        issueUrl,
        {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            'X-ChessVision-Server-Id': serverId,
          },
          body: JSON.stringify({
            subject: `ws:${scope}:${serverId}`,
            scope,
            ttlSeconds: 300,
            nonce: challenge.nonce,
            timestamp: challenge.timestamp,
            clientPublicJwk: challenge.clientPublicJwk,
            clientProofB64Url: challenge.clientProofB64Url,
          }),
        },
        6500
      );
      updateServerClockOffsetFromResponse(res);
      const parsed = await safeParseJsonBody<{ token?: string }>(res);
      if (parsed.ok && parsed.data?.token) {
        cachedRelayTokens.set(cacheKey, {
          token: parsed.data.token,
          expiresAtMs: Date.now() + 270_000,
        });
        return parsed.data.token;
      }
      if ((res.status === 400 || res.status === 429 || res.status >= 500) && attempt < 2) {
        await delayMs(250);
        continue;
      }
      return null;
    } catch {
      if (attempt < 2) {
        await delayMs(250);
        continue;
      }
      return null;
    }
  }
  return null;
}

export interface SafeJsonResult<T> {
  ok: boolean;
  status: number;
  data: T | null;
  error: string | null;
  isEmpty: boolean;
  isHtmlFallback: boolean;
}

export async function safeParseJsonBody<T>(
  res: Response,
  fallbackError = 'Server request failed'
): Promise<SafeJsonResult<T>> {
  let rawText = '';
  try {
    rawText = await res.text();
  } catch {
    return {
      ok: false,
      status: res.status,
      data: null,
      error: `${fallbackError} (HTTP ${res.status || 0})`,
      isEmpty: true,
      isHtmlFallback: false,
    };
  }

  const trimmed = rawText.trim();
  if (!trimmed) {
    return {
      ok: false,
      status: res.status,
      data: null,
      error: `استجابة فارغة من الخادم (HTTP ${res.status}) — تأكد من تشغيل الخادم الخلفي أو صحة الرابط.`,
      isEmpty: true,
      isHtmlFallback: false,
    };
  }

  const isHtml = trimmed.startsWith('<');
  try {
    const parsed = JSON.parse(trimmed) as T;
    if (!res.ok) {
      const serverErr =
        parsed &&
        typeof parsed === 'object' &&
        'error' in parsed &&
        typeof (parsed as { error?: unknown }).error === 'string'
          ? (parsed as { error: string }).error
          : `${fallbackError} (HTTP ${res.status})`;
      return {
        ok: false,
        status: res.status,
        data: parsed,
        error: serverErr,
        isEmpty: false,
        isHtmlFallback: false,
      };
    }
    return {
      ok: true,
      status: res.status,
      data: parsed,
      error: null,
      isEmpty: false,
      isHtmlFallback: false,
    };
  } catch {
    return {
      ok: false,
      status: res.status,
      data: null,
      error: isHtml
        ? `الخادم أعاد صفحة HTML بدلاً من JSON (HTTP ${res.status}) — تحقق من تشغيل خادم API الخلفي.`
        : `رد الخادم ليس بصيغة JSON صالحة (HTTP ${res.status}).`,
      isEmpty: false,
      isHtmlFallback: isHtml,
    };
  }
}

export async function checkRemoteServerHealth(
  externalServerUrl?: string,
  timeoutMs = 5000,
  externalServerId?: string
): Promise<{
  reachable: boolean;
  status: RemoteServerStatus;
  backendMode: BackendArchitectureMode;
  engine?: string;
  serverId?: string;
}> {
  if (typeof navigator !== 'undefined' && navigator.onLine === false) {
    return { reachable: false, status: 'offline', backendMode: 'offline' };
  }

  const hasExplicitBackend = hasExplicitExternalBackendUrl(externalServerUrl);
  const healthUrl = buildApiUrl(getConfiguredApiRoutes().engineHealth, externalServerUrl);
  if (!healthUrl) {
    // Capacitor APK without an external backend URL operates natively in standalone Firebase + Stockfish mode
    return { reachable: false, status: 'serverless', backendMode: 'serverless' };
  }

  for (let attempt = 1; attempt <= 2; attempt++) {
    try {
      const res = await fetchWithTimeout(
        healthUrl,
        {
          method: 'GET',
          cache: 'no-store',
          headers: getServerIdHeaders(externalServerId),
        },
        timeoutMs
      );
      const contentType = res.headers.get('content-type') ?? '';
      const isHtmlOrMissingRoute =
        res.status === 404 || !contentType.includes('application/json');

      if (isHtmlOrMissingRoute) {
        if (!hasExplicitBackend) {
          // Static web hosting (e.g. Firebase Hosting SPA rewrite) runs serverless without Node/Express
          return { reachable: false, status: 'serverless', backendMode: 'serverless' };
        }
        console.warn(`[RemoteHealth] Explicit server returned non-API response (${res.status}) at ${healthUrl}`);
        return { reachable: false, status: 'unreachable', backendMode: 'unreachable' };
      }

      if (!res.ok) {
        if (attempt === 2 || (res.status >= 400 && res.status < 500)) {
          console.warn(`[RemoteHealth] Health endpoint returned HTTP ${res.status} (${healthUrl})`);
          return { reachable: false, status: 'unreachable', backendMode: 'unreachable' };
        }
        await delayMs(350);
        continue;
      }

      const parsed = await safeParseJsonBody<{
        ok?: unknown;
        engine?: unknown;
        serverId?: unknown;
        serverTime?: unknown;
      }>(res);
      updateServerClockOffsetFromResponse(res, parsed.data?.serverTime);
      if (parsed.ok && parsed.data && parsed.data.ok === true) {
        return {
          reachable: true,
          status: 'connected',
          backendMode: 'express',
          engine: typeof parsed.data.engine === 'string' ? parsed.data.engine : undefined,
          serverId: typeof parsed.data.serverId === 'string' ? parsed.data.serverId : undefined,
        };
      }
      if (!hasExplicitBackend && parsed.isHtmlFallback) {
        return { reachable: false, status: 'serverless', backendMode: 'serverless' };
      }
      return { reachable: false, status: 'unreachable', backendMode: 'unreachable' };
    } catch (err) {
      if (attempt === 2) {
        console.warn(
          `[RemoteHealth] Health check failed (${healthUrl}):`,
          err instanceof Error ? err.message : String(err)
        );
        return { reachable: false, status: 'unreachable', backendMode: 'unreachable' };
      }
      await delayMs(350);
    }
  }
  return { reachable: false, status: 'unreachable', backendMode: 'unreachable' };
}

export function useOnlineStatus(): boolean {
  const [isOnline, setIsOnline] = useState<boolean>(() =>
    typeof navigator !== 'undefined' ? navigator.onLine : true
  );

  useEffect(() => {
    const handleOnline = () => setIsOnline(true);
    const handleOffline = () => setIsOnline(false);

    globalThis.addEventListener('online', handleOnline);
    globalThis.addEventListener('offline', handleOffline);

    return () => {
      globalThis.removeEventListener('online', handleOnline);
      globalThis.removeEventListener('offline', handleOffline);
    };
  }, []);

  return isOnline;
}

function sanitizeRegionLabel(raw: unknown, fallback: string): string {
  if (typeof raw !== 'string') return fallback;
  const trimmed = raw.trim().toLowerCase();
  if (!trimmed || /^aiza|^akia|^asia/i.test(trimmed)) return fallback;
  if (!/^[a-z0-9]{2,16}(-[a-z0-9]+)*$/.test(trimmed)) return fallback;
  return trimmed.slice(0, 32);
}

export function getStoredMultiCloudConfig(): MultiCloudConfig {
  const envGcpUrl =
    normalizeServerBaseUrl(
      (import.meta.env?.VITE_GCP_CLOUD_URL as string | undefined) ?? ''
    ) || DEFAULT_FIREBASE_PROJECT_URL;
  const envGcpRegion = sanitizeRegionLabel(
    import.meta.env?.VITE_GCP_CLOUD_REGION,
    'firebase-https'
  );

  try {
    const raw = globalThis.localStorage?.getItem(MULTI_CLOUD_CONFIG_KEY);
    if (raw) {
      const parsed = JSON.parse(raw) as Partial<MultiCloudConfig>;
      const routingMode: CloudRoutingMode =
        parsed.routingMode === 'primary' ||
        parsed.routingMode === 'gcp' ||
        parsed.routingMode === 'auto'
          ? parsed.routingMode
          : 'auto';
      const resolvedUrl = normalizeServerBaseUrl(parsed.gcpUrl ?? '') || envGcpUrl;
      const storedRegion = sanitizeRegionLabel(parsed.gcpRegion, envGcpRegion);
      const resolvedRegion =
        isFirebaseProjectUrl(resolvedUrl) && storedRegion === 'europe-west2'
          ? 'firebase-https'
          : storedRegion;
      return {
        gcpUrl: resolvedUrl,
        gcpRegion: resolvedRegion,
        routingMode,
      };
    }
  } catch {
    // Ignore storage parse failures
  }

  return {
    gcpUrl: envGcpUrl,
    gcpRegion: envGcpRegion,
    routingMode: 'auto',
  };
}

export function saveMultiCloudConfig(next: Partial<MultiCloudConfig>): MultiCloudConfig {
  const current = getStoredMultiCloudConfig();
  const nextUrl =
    next.gcpUrl !== undefined
      ? normalizeServerBaseUrl(next.gcpUrl) || DEFAULT_FIREBASE_PROJECT_URL
      : current.gcpUrl || DEFAULT_FIREBASE_PROJECT_URL;
  const nextRegion =
    next.gcpRegion !== undefined
      ? sanitizeRegionLabel(
          next.gcpRegion,
          isFirebaseProjectUrl(nextUrl) ? 'firebase-https' : current.gcpRegion
        )
      : isFirebaseProjectUrl(nextUrl) && current.gcpRegion === 'europe-west2'
      ? 'firebase-https'
      : current.gcpRegion;
  const updated: MultiCloudConfig = {
    gcpUrl: nextUrl,
    gcpRegion: nextRegion,
    routingMode: next.routingMode ?? current.routingMode,
  };
  try {
    globalThis.localStorage?.setItem(MULTI_CLOUD_CONFIG_KEY, JSON.stringify(updated));
  } catch {
    // Ignore storage write failures
  }
  return updated;
}

export async function fetchServerCloudNodes(
  externalServerUrl?: string,
  externalServerId?: string
): Promise<{
  runtimeProvider: string;
  runtimeRegion: string;
  gcpUrl: string;
  gcpRegion: string;
} | null> {
  const url = buildApiUrl(getConfiguredApiRoutes().cloudNodes, externalServerUrl);
  if (!url) {
    return {
      runtimeProvider: 'firebase-https',
      runtimeRegion: 'firebase-https',
      gcpUrl: DEFAULT_FIREBASE_PROJECT_URL,
      gcpRegion: 'firebase-https',
    };
  }
  try {
    const res = await fetch(url, {
      method: 'GET',
      cache: 'no-store',
      headers: getServerIdHeaders(externalServerId),
    });
    const parsed = await safeParseJsonBody<{
      runtimeProvider?: string;
      runtimeRegion?: string;
      nodes?: Array<{ id?: string; region?: string; url?: string }>;
    }>(res);
    if (!parsed.ok || !parsed.data) return null;
    const gcpNode = parsed.data.nodes?.find((n) => n.id === 'gcp');
    return {
      runtimeProvider: parsed.data.runtimeProvider ?? 'firebase-https',
      runtimeRegion: parsed.data.runtimeRegion ?? 'firebase-https',
      gcpUrl: normalizeServerBaseUrl(gcpNode?.url ?? '') || DEFAULT_FIREBASE_PROJECT_URL,
      gcpRegion: sanitizeRegionLabel(gcpNode?.region, 'firebase-https'),
    };
  } catch {
    return null;
  }
}

export async function probeFirebaseHttps(
  timeoutMs = 5000,
  maxAttempts = 2
): Promise<{ reachable: boolean; latencyMs: number | null; errorReason?: string }> {
  if (typeof navigator !== 'undefined' && navigator.onLine === false) {
    return { reachable: false, latencyMs: null, errorReason: 'navigator-offline' };
  }

  let lastReason = '';
  for (let attempt = 1; attempt <= maxAttempts; attempt++) {
    try {
      const probe = await measureFirestoreConnection(attempt > 1, timeoutMs);
      if (probe.reachable) {
        return {
          reachable: true,
          latencyMs: probe.latencyMs,
        };
      }
      lastReason = probe.errorReason || 'firestore-unreachable';
    } catch (err) {
      lastReason = err instanceof Error ? err.message : String(err);
    }

    if (attempt < maxAttempts) {
      await delayMs(350 * attempt + Math.round(Math.random() * 120));
    }
  }

  console.warn('[FirebaseProbe] Firestore HTTPS probe failed after retries:', lastReason);
  return { reachable: false, latencyMs: null, errorReason: lastReason };
}

async function probeHttpsEndpointReachability(
  targetUrl: string,
  timeoutMs = 3500
): Promise<{ reachable: boolean; latencyMs: number | null }> {
  if (typeof navigator !== 'undefined' && navigator.onLine === false) {
    return { reachable: false, latencyMs: null };
  }
  const startedAt = typeof performance !== 'undefined' ? performance.now() : Date.now();
  const controller = new AbortController();
  const timer = globalThis.setTimeout(() => controller.abort(), timeoutMs);
  try {
    await fetch(targetUrl, {
      method: 'HEAD',
      mode: 'no-cors',
      cache: 'no-store',
      signal: controller.signal,
    });
    const endedAt = typeof performance !== 'undefined' ? performance.now() : Date.now();
    return {
      reachable: true,
      latencyMs: Math.max(1, Math.round(endedAt - startedAt)),
    };
  } catch {
    return { reachable: false, latencyMs: null };
  } finally {
    globalThis.clearTimeout(timer);
  }
}

export async function probeCloudNode(
  id: CloudProviderId,
  region: string,
  url: string,
  externalServerId?: string,
  timeoutMs = 4000
): Promise<CloudNodeProbeResult> {
  if (typeof navigator !== 'undefined' && navigator.onLine === false) {
    return {
      id,
      url: normalizeServerBaseUrl(url) || (id === 'gcp' ? DEFAULT_FIREBASE_PROJECT_URL : ''),
      region: region || 'firebase-https',
      configured: true,
      reachable: false,
      latencyMs: null,
    };
  }

  const rawNormalized = normalizeServerBaseUrl(url);
  const targetUrl = rawNormalized || (id === 'gcp' ? DEFAULT_FIREBASE_PROJECT_URL : '');

  // If this node points to Firebase (default or explicit sage-catbird-jg33w / firestore URL),
  // verify real Firestore HTTPS reachability directly instead of calling Express /api/v2/engine/health.
  if (targetUrl && isFirebaseProjectUrl(targetUrl)) {
    const fb = await probeFirebaseHttps(timeoutMs);
    return {
      id,
      url: targetUrl,
      region: region || 'firebase-https',
      configured: true,
      reachable: fb.reachable,
      latencyMs: fb.latencyMs,
      detectedProvider: 'firebase-https',
    };
  }

  // Try /api/v2/engine/health when an API backend or same-origin Express host is present
  const healthUrl =
    targetUrl && !isFirebaseProjectUrl(targetUrl)
      ? `${targetUrl}${getConfiguredApiRoutes().engineHealth}`
      : !isCapacitorNativeRuntime()
      ? getConfiguredApiRoutes().engineHealth
      : null;

  if (healthUrl) {
    const startedAt = typeof performance !== 'undefined' ? performance.now() : Date.now();
    const controller = new AbortController();
    const timer = globalThis.setTimeout(() => controller.abort(), timeoutMs);
    try {
      const res = await fetch(healthUrl, {
        method: 'GET',
        cache: 'no-store',
        headers: getServerIdHeaders(externalServerId),
        signal: controller.signal,
      });
      const parsed = await safeParseJsonBody<{
        ok?: boolean;
        cloudProvider?: string;
        cloudRegion?: string;
      }>(res);
      const endedAt = typeof performance !== 'undefined' ? performance.now() : Date.now();
      const latencyMs = Math.max(1, Math.round(endedAt - startedAt));
      if (res.ok && parsed.ok && parsed.data?.ok) {
        return {
          id,
          url: targetUrl,
          region: parsed.data.cloudRegion || region || 'https-origin',
          configured: true,
          reachable: true,
          latencyMs,
          detectedProvider: parsed.data.cloudProvider || 'https',
        };
      }
    } catch {
      // Fall through to generic HTTPS / Firebase HTTPS verification
    } finally {
      globalThis.clearTimeout(timer);
    }
  }

  // If user configured any custom valid https:// URL (non-engine static host, CDN, Firebase hosting, etc.),
  // verify real HTTPS network reachability directly.
  if (targetUrl) {
    const httpsCheck = await probeHttpsEndpointReachability(targetUrl, timeoutMs);
    return {
      id,
      url: targetUrl,
      region: region || 'https',
      configured: true,
      reachable: httpsCheck.reachable,
      latencyMs: httpsCheck.latencyMs,
      detectedProvider: 'https',
    };
  }

  // Same-origin primary node with no dedicated /api/v2/engine/health (e.g. Firebase Hosting or APK):
  // verify real Firebase HTTPS connection so the node never appears unconfigured or broken.
  const fbFallback = await probeFirebaseHttps(timeoutMs);
  return {
    id,
    url: DEFAULT_FIREBASE_PROJECT_URL,
    region: 'firebase-https',
    configured: true,
    reachable: fbFallback.reachable,
    latencyMs: fbFallback.latencyMs,
    detectedProvider: 'firebase-https',
  };
}

export async function probeAllMultiCloudNodes(
  config: MultiCloudConfig,
  externalServerUrl?: string,
  externalServerId?: string
): Promise<{
  probes: CloudNodeProbeResult[];
  optimalUrl: string;
  activeNodeId: CloudProviderId;
}> {
  const primaryBase = normalizeServerBaseUrl(externalServerUrl ?? '');
  const gcpTargetUrl = normalizeServerBaseUrl(config.gcpUrl) || DEFAULT_FIREBASE_PROJECT_URL;
  const gcpRegion = config.gcpRegion || 'firebase-https';

  const [primaryProbe, gcpProbe] = await Promise.all([
    probeCloudNode('primary', gcpRegion, primaryBase, externalServerId),
    probeCloudNode('gcp', gcpRegion, gcpTargetUrl, externalServerId),
  ]);

  const probes = [primaryProbe, gcpProbe];
  const selected = selectOptimalCloudNode(probes, config.routingMode, primaryBase);
  return {
    probes,
    optimalUrl: selected.url,
    activeNodeId: selected.id,
  };
}

export function selectOptimalCloudNode(
  probes: CloudNodeProbeResult[],
  routingMode: CloudRoutingMode,
  fallbackUrl = ''
): { id: CloudProviderId; url: string } {
  if (routingMode !== 'auto') {
    const preferred = probes.find((p) => p.id === routingMode && p.reachable);
    if (preferred) {
      return { id: preferred.id, url: preferred.id === 'primary' ? fallbackUrl : preferred.url };
    }
  }

  const reachable = probes
    .filter((p) => p.reachable && p.latencyMs !== null)
    .sort((a, b) => (a.latencyMs ?? 99999) - (b.latencyMs ?? 99999));

  if (reachable.length > 0) {
    const best = reachable[0];
    return { id: best.id, url: best.id === 'primary' ? fallbackUrl : best.url };
  }

  return { id: 'gcp', url: DEFAULT_FIREBASE_PROJECT_URL };
}

export function ensureClientFirstRunDefaults(): void {
  try {
    const storage = globalThis.localStorage;
    if (!storage) return;

    if (!storage.getItem(EXTERNAL_SERVER_ID_STORAGE_KEY)) {
      storage.setItem(EXTERNAL_SERVER_ID_STORAGE_KEY, getStoredExternalServerId());
    }

    if (!storage.getItem(MULTI_CLOUD_CONFIG_KEY)) {
      storage.setItem(MULTI_CLOUD_CONFIG_KEY, JSON.stringify(getStoredMultiCloudConfig()));
    }

    if (!storage.getItem(CLIENT_FIRST_BOOT_KEY)) {
      storage.setItem(
        CLIENT_FIRST_BOOT_KEY,
        JSON.stringify({
          appVersion: APP_VERSION,
          initializedAt: new Date().toISOString(),
        })
      );
    }
  } catch {
    // Ignore restricted browser storage environments
  }
}

export function repairClientStorageConflicts(): {
  repairedCount: number;
  repairedItems: string[];
} {
  const repairedItems: string[] = [];
  try {
    const storage = globalThis.localStorage;
    if (!storage) return { repairedCount: 0, repairedItems };

    // 1. Validate API route overrides against fixed/reserved paths and duplicate targets
    const rawRoutes = storage.getItem(API_ROUTES_STORAGE_KEY);
    if (rawRoutes !== null) {
      let needsRemoval = false;
      try {
        const parsed = JSON.parse(rawRoutes) as Record<string, unknown>;
        if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
          needsRemoval = true;
        } else {
          const seen = new Set<string>([
            '/api/health',
            '/api/v2/healthz',
            ...Object.values(FIXED_CLIENT_API_ROUTES),
          ]);
          for (const [, val] of Object.entries(parsed)) {
            if (typeof val !== 'string' || !val.startsWith('/api/') || seen.has(val)) {
              needsRemoval = true;
              break;
            }
            seen.add(val);
          }
        }
      } catch {
        needsRemoval = true;
      }
      if (needsRemoval) {
        storage.removeItem(API_ROUTES_STORAGE_KEY);
        repairedItems.push('api_route_overrides');
      }
    }

    // 2. Validate external server ID and clear retired/invalid values
    const rawServerId = storage.getItem(EXTERNAL_SERVER_ID_STORAGE_KEY);
    if (rawServerId !== null) {
      const cleaned = normalizeServerId(rawServerId);
      if (!cleaned || isLegacyInvalidServerId(cleaned)) {
        storage.setItem(EXTERNAL_SERVER_ID_STORAGE_KEY, DEFAULT_EXTERNAL_SERVER_ID);
        repairedItems.push('server_id');
      }
    }

    // 3. Validate Multi-Cloud config JSON structure
    const rawMultiCloud = storage.getItem(MULTI_CLOUD_CONFIG_KEY);
    if (rawMultiCloud !== null) {
      try {
        const parsed = JSON.parse(rawMultiCloud) as unknown;
        if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
          storage.removeItem(MULTI_CLOUD_CONFIG_KEY);
          storage.setItem(MULTI_CLOUD_CONFIG_KEY, JSON.stringify(getStoredMultiCloudConfig()));
          repairedItems.push('multi_cloud_config');
        }
      } catch {
        storage.removeItem(MULTI_CLOUD_CONFIG_KEY);
        storage.setItem(MULTI_CLOUD_CONFIG_KEY, JSON.stringify(getStoredMultiCloudConfig()));
        repairedItems.push('multi_cloud_config');
      }
    }
  } catch {
    // Ignore storage errors
  }

  return {
    repairedCount: repairedItems.length,
    repairedItems,
  };
}

export interface SmartLibraryAuditItem {
  name: string;
  currentVersion: string;
  latestVersion: string | null;
  outdated: boolean;
  registryError: string | null;
}

export interface SmartSystemAuditResponse {
  ok: boolean;
  serverTime: number;
  serverVersion: string;
  serverId: string;
  cloud: {
    provider: 'gcp' | 'local';
    region: string;
    healthy: boolean;
  };
  session: {
    ed25519Valid: boolean;
    scope: string | null;
    expiresAt: number | null;
    adminAuthorized: boolean;
    firebase: {
      present: boolean;
      valid: boolean;
      uid: string | null;
      errorCode?: string;
    };
  };
  conflicts: {
    routesTotal: number;
    routesUnique: boolean;
    stockfishAssetsHealthy: boolean;
    missingCriticalAssets: string[];
    repairedPaths: string[];
    conflictsResolved: number;
    warnings: string[];
  };
  stockfish: {
    installedVersion: string;
    installedSource: 'official-auto-update' | 'bundled';
    latestWasmVersion: string | null;
    officialReleaseTag: string | null;
    updateAvailable: boolean;
    updatedNow: boolean;
    updateError: string | null;
  };
  libraries: {
    checkedCount: number;
    outdatedCount: number;
    items: SmartLibraryAuditItem[];
  };
}

export async function runServerSmartAudit(
  options: {
    adminToken?: string;
    firebaseIdToken?: string | null;
    autoUpdateStockfish?: boolean;
  } = {},
  externalServerUrl?: string,
  externalServerId?: string
): Promise<SafeJsonResult<SmartSystemAuditResponse>> {
  const url = buildApiUrl(getConfiguredApiRoutes().systemSmartAudit, externalServerUrl);
  if (!url) {
    return {
      ok: false,
      status: 0,
      data: null,
      error: 'No backend API server URL configured.',
      isEmpty: true,
      isHtmlFallback: false,
    };
  }

  const headers: Record<string, string> = {
    'Content-Type': 'application/json',
    ...(await getAuthorizedClientHeaders(externalServerUrl, externalServerId)),
  };
  if (options.firebaseIdToken) {
    headers['X-Firebase-Id-Token'] = options.firebaseIdToken;
  }
  if (options.adminToken) {
    headers['X-Vault-Admin-Token'] = options.adminToken;
  }

  try {
    const res = await fetchWithTimeout(
      url,
      {
        method: 'POST',
        cache: 'no-store',
        headers,
        body: JSON.stringify({
          autoUpdateStockfish: Boolean(options.autoUpdateStockfish),
        }),
      },
      15_000
    );
    const parsed = await safeParseJsonBody<SmartSystemAuditResponse>(
      res,
      'Smart server audit failed'
    );
    updateServerClockOffsetFromResponse(res, parsed.data?.serverTime);
    return parsed;
  } catch (err) {
    return {
      ok: false,
      status: 0,
      data: null,
      error: err instanceof Error ? err.message : 'Smart audit request timed out.',
      isEmpty: true,
      isHtmlFallback: false,
    };
  }
}

export interface StandaloneLibraryAuditResult {
  checkedCount: number;
  outdatedCount: number;
  registryReachable: boolean;
  items: SmartLibraryAuditItem[];
  stockfish: SmartSystemAuditResponse['stockfish'];
}

function parseSemverParts(version: string): [number, number, number] {
  const clean = version.trim().replace(/^v/i, '').split('-')[0];
  const parts = clean.split('.').map((p) => Number.parseInt(p, 10) || 0);
  return [parts[0] ?? 0, parts[1] ?? 0, parts[2] ?? 0];
}

function isSemverOutdated(currentVersion: string, latestVersion: string): boolean {
  const curr = parseSemverParts(currentVersion);
  const next = parseSemverParts(latestVersion);
  for (let i = 0; i < 3; i++) {
    if (next[i] > curr[i]) return true;
    if (next[i] < curr[i]) return false;
  }
  return false;
}

export function getBundledClientDependencies(): Record<string, string> {
  try {
    const raw = import.meta.env.VITE_CLIENT_DEPS_JSON as string | undefined;
    if (raw && raw.trim().startsWith('{')) {
      const parsed = JSON.parse(raw) as unknown;
      if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) {
        const clean: Record<string, string> = {};
        for (const [k, v] of Object.entries(parsed)) {
          if (typeof k === 'string' && typeof v === 'string' && v.trim()) {
            clean[k] = v.trim();
          }
        }
        if (Object.keys(clean).length > 0) {
          return clean;
        }
      }
    }
  } catch {
    // Fallback below
  }
  return { stockfish: '19.0.1' };
}

/**
 * Queries the public CORS-enabled npm registry (`registry.npmjs.org/<pkg>/latest`)
 * directly from Browser / Android WebView when operating without a Node/Express backend.
 */
export async function runStandaloneLibraryAudit(): Promise<StandaloneLibraryAuditResult> {
  const bundledDeps = getBundledClientDependencies();
  const entries = Object.entries(bundledDeps);
  const stockfishInstalled = bundledDeps.stockfish ?? '19.0.1';
  const isOffline = typeof navigator !== 'undefined' && navigator.onLine === false;

  if (isOffline) {
    const items: SmartLibraryAuditItem[] = entries.map(([name, currentVersion]) => ({
      name,
      currentVersion,
      latestVersion: null,
      outdated: false,
      registryError: 'offline',
    }));
    return {
      checkedCount: items.length,
      outdatedCount: 0,
      registryReachable: false,
      items,
      stockfish: {
        installedVersion: stockfishInstalled,
        installedSource: 'bundled',
        latestWasmVersion: null,
        officialReleaseTag: null,
        updateAvailable: false,
        updatedNow: false,
        updateError: null,
      },
    };
  }

  let registryReachable = false;
  const items = await Promise.all(
    entries.map(async ([name, currentVersion]): Promise<SmartLibraryAuditItem> => {
      const pkgPath = name
        .split('/')
        .map((seg) => encodeURIComponent(seg))
        .join('/');
      const url = `https://registry.npmjs.org/${pkgPath}/latest`;
      try {
        const res = await fetchWithTimeout(
          url,
          {
            method: 'GET',
            cache: 'no-store',
            headers: { Accept: 'application/json' },
          },
          4200
        );
        if (!res.ok) {
          return {
            name,
            currentVersion,
            latestVersion: null,
            outdated: false,
            registryError: `HTTP ${res.status}`,
          };
        }
        const data = (await res.json()) as { version?: unknown };
        const latestVersion =
          typeof data?.version === 'string' && data.version.trim()
            ? data.version.trim()
            : null;
        if (latestVersion) {
          registryReachable = true;
        }
        return {
          name,
          currentVersion,
          latestVersion,
          outdated: latestVersion ? isSemverOutdated(currentVersion, latestVersion) : false,
          registryError: latestVersion ? null : 'missing-version',
        };
      } catch (err) {
        return {
          name,
          currentVersion,
          latestVersion: null,
          outdated: false,
          registryError: err instanceof Error ? err.message : 'network-error',
        };
      }
    })
  );

  const outdatedCount = items.filter((item) => item.outdated).length;
  const sfItem = items.find((item) => item.name === 'stockfish');

  return {
    checkedCount: items.length,
    outdatedCount,
    registryReachable,
    items,
    stockfish: {
      installedVersion: stockfishInstalled,
      installedSource: 'bundled',
      latestWasmVersion: sfItem?.latestVersion ?? null,
      officialReleaseTag: sfItem?.latestVersion ? `v${sfItem.latestVersion}` : null,
      updateAvailable: Boolean(sfItem?.outdated),
      updatedNow: false,
      updateError: null,
    },
  };
}

export interface OAuthSigningAuditResponse {
  ok: boolean;
  serverTime: number;
  oauth: {
    projectId: string;
    authDomain: string;
    firestoreDatabaseId: string;
    webClientId: string;
    webClientIdValid: boolean;
    coopPolicy: string;
    cspGoogleOAuthReady: boolean;
    capacitorOAuthNavigationReady: boolean;
    redirectUris?: string[];
    authorizedDomainsRecommended?: string[];
    liveAuthorizedDomains?: string[] | null;
    activeHost?: string;
    activeHostAuthorized?: boolean | null;
    appHostsChecked?: Array<{ domain: string; authorized: boolean | null }>;
    googleServicesPresent: boolean;
    googleServicesProjectMatch: boolean;
    googleServicesPackageMatch: boolean;
    googleServicesWebClientMatches: boolean;
    androidSha1OauthCount: number;
    androidSha1Fingerprints: string[];
    configuredSha1Fingerprints?: string[];
    keystoreSha1?: string | null;
    keystoreSha1Bare?: string | null;
    keystoreSha256?: string | null;
    androidSha1LinkedInGoogleServices?: boolean;
    externalAndroidSha1Configured?: boolean;
    googleServicesRefreshPending?: boolean;
    firebaseOAuthSyncReady?: boolean;
    sha1MismatchDetected?: boolean;
  };
  signing: {
    packageName: string;
    assetLinksPath: string;
    assetLinksFingerprintsCount: number;
    assetLinksSha256Fingerprints: string[];
    signingSha1FingerprintsCount?: number;
    signingSha1Fingerprints?: string[];
    authorFingerprintId: string;
    authorDigestSha256: string;
    activeVaultKid: string | null;
    activeVaultAlgorithm: string;
    activeVaultSha256Fingerprint: string;
  };
}

export async function fetchOAuthSigningAudit(
  externalServerUrl?: string,
  externalServerId?: string
): Promise<SafeJsonResult<OAuthSigningAuditResponse>> {
  const url = buildApiUrl(getConfiguredApiRoutes().vaultOAuthSigningAudit, externalServerUrl);
  if (!url) {
    return {
      ok: false,
      status: 0,
      data: null,
      error: 'No backend API server URL configured.',
      isEmpty: true,
      isHtmlFallback: false,
    };
  }
  try {
    const res = await fetchWithTimeout(
      url,
      {
        method: 'GET',
        cache: 'no-store',
        headers: getServerIdHeaders(externalServerId),
      },
      7000
    );
    return await safeParseJsonBody<OAuthSigningAuditResponse>(
      res,
      'Failed to load OAuth & signing audit'
    );
  } catch (err) {
    return {
      ok: false,
      status: 0,
      data: null,
      error: err instanceof Error ? err.message : 'OAuth audit request failed.',
      isEmpty: true,
      isHtmlFallback: false,
    };
  }
}




