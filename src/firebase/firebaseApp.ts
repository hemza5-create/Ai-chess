import {
  getToken as getAppCheckTokenRaw,
  initializeAppCheck,
  ReCaptchaEnterpriseProvider,
  ReCaptchaV3Provider,
  type AppCheck,
} from 'firebase/app-check';
import {
  EmailAuthProvider,
  GoogleAuthProvider,
  TotpMultiFactorGenerator,
  createUserWithEmailAndPassword,
  getMultiFactorResolver,
  getRedirectResult,
  multiFactor,
  reauthenticateWithCredential,
  reauthenticateWithPopup,
  sendEmailVerification,
  sendPasswordResetEmail,
  signInAnonymously,
  signInWithCredential,
  signInWithEmailAndPassword,
  signInWithPopup,
  signInWithRedirect,
  signOut,
  updateProfile,
  type ActionCodeSettings,
  type MultiFactorError,
  type MultiFactorInfo,
  type MultiFactorResolver,
  type TotpSecret,
  type User,
} from 'firebase/auth';
import { getDatabase, type Database } from 'firebase/database';
import {
  doc,
  enableNetwork,
  getDocFromServer,
  getFirestore,
  initializeFirestore,
  memoryLocalCache,
  memoryLruGarbageCollector,
  persistentLocalCache,
  persistentMultipleTabManager,
  persistentSingleTabManager,
  terminate,
  waitForPendingWrites,
  type Firestore,
} from 'firebase/firestore';
import firebaseConfig from '../../firebase-applet-config.json';
import { auth, firebaseApp as app } from '../auth.ts';

try {
  auth.useDeviceLanguage?.();
} catch {
  // Ignore if auth language binding is unavailable in SSR/tests
}

const configuredAppCheckSiteKey = (
  (import.meta.env?.VITE_FIREBASE_APP_CHECK_SITE_KEY as string | undefined) ||
  firebaseConfig.recaptchaSiteKey ||
  (import.meta.env?.VITE_RECAPTCHA_SITE_KEY as string | undefined) ||
  ''
).trim();

let appCheckInstance: AppCheck | null = null;
if (typeof window !== 'undefined' && configuredAppCheckSiteKey.length >= 16) {
  try {
    const provider =
      import.meta.env?.VITE_FIREBASE_APP_CHECK_PROVIDER === 'v3'
        ? new ReCaptchaV3Provider(configuredAppCheckSiteKey)
        : new ReCaptchaEnterpriseProvider(configuredAppCheckSiteKey);
    appCheckInstance = initializeAppCheck(app, {
      provider,
      isTokenAutoRefreshEnabled: true,
    });
  } catch {
    appCheckInstance = null;
  }
}

export function getAppCheckStatus(): { enabled: boolean; siteKeyConfigured: boolean } {
  return {
    enabled: Boolean(appCheckInstance),
    siteKeyConfigured: configuredAppCheckSiteKey.length >= 16,
  };
}

export async function getAppCheckHeaderToken(): Promise<string | null> {
  if (!appCheckInstance) return null;
  try {
    const res = await getAppCheckTokenRaw(appCheckInstance, false);
    return res?.token || null;
  } catch {
    return null;
  }
}

export async function getFirebaseIdToken(forceRefresh = false): Promise<string | null> {
  const current = auth.currentUser;
  if (!current) return null;
  try {
    return await current.getIdToken(forceRefresh);
  } catch {
    return null;
  }
}

export async function refreshFirebaseAuthToken(forceRefresh = false): Promise<boolean> {
  const current = auth.currentUser;
  if (!current) return true;
  try {
    await current.getIdToken(forceRefresh);
    return true;
  } catch {
    return false;
  }
}

const poisonedDbInstances = new WeakSet<Firestore>();

export function markFirestoreInstancePoisoned(targetDb: Firestore = db): void {
  poisonedDbInstances.add(targetDb);
}

export function isFirestoreInstancePoisoned(targetDb: Firestore = db): boolean {
  return poisonedDbInstances.has(targetDb);
}

function isEmbeddedIframeContext(): boolean {
  if (typeof window === 'undefined') return false;
  try {
    return window.self !== window.top;
  } catch {
    return true;
  }
}

export type FirestoreCacheMode =
  | 'persistent-multi-tab'
  | 'persistent-single-tab'
  | 'memory';

const FIRESTORE_PERSISTENT_CACHE_BYTES = 64 * 1024 * 1024;
const FIRESTORE_MEMORY_CACHE_BYTES = 40 * 1024 * 1024;

let forceLongPollingOverride = false;
let activeFirestoreCacheMode: FirestoreCacheMode = 'memory';

function canAttemptIndexedDbPersistence(forceMemoryCache: boolean): boolean {
  if (forceMemoryCache) return false;
  if (typeof window === 'undefined') return false;
  if (isEmbeddedIframeContext()) return false;
  try {
    return typeof window.indexedDB !== 'undefined' && window.indexedDB !== null;
  } catch {
    return false;
  }
}

function createResilientFirestore(
  forceLongPolling = false,
  forceMemoryCache = false
): Firestore {
  const useForceLongPolling =
    forceLongPolling || forceLongPollingOverride || isEmbeddedIframeContext();
  const transportSettings = useForceLongPolling
    ? { experimentalForceLongPolling: true }
    : { experimentalAutoDetectLongPolling: true };

  if (canAttemptIndexedDbPersistence(forceMemoryCache)) {
    try {
      const instance = initializeFirestore(
        app,
        {
          localCache: persistentLocalCache({
            tabManager: persistentMultipleTabManager(),
            cacheSizeBytes: FIRESTORE_PERSISTENT_CACHE_BYTES,
          }),
          ...transportSettings,
        },
        firebaseConfig.firestoreDatabaseId
      );
      activeFirestoreCacheMode = 'persistent-multi-tab';
      return instance;
    } catch {
      try {
        const instance = initializeFirestore(
          app,
          {
            localCache: persistentLocalCache({
              tabManager: persistentSingleTabManager({ forceOwnership: false }),
              cacheSizeBytes: FIRESTORE_PERSISTENT_CACHE_BYTES,
            }),
            ...transportSettings,
          },
          firebaseConfig.firestoreDatabaseId
        );
        activeFirestoreCacheMode = 'persistent-single-tab';
        return instance;
      } catch {
        // Fall through to bounded in-memory LRU cache
      }
    }
  }

  try {
    const instance = initializeFirestore(
      app,
      {
        localCache: memoryLocalCache({
          garbageCollector: memoryLruGarbageCollector({
            cacheSizeBytes: FIRESTORE_MEMORY_CACHE_BYTES,
          }),
        }),
        ...transportSettings,
      },
      firebaseConfig.firestoreDatabaseId
    );
    activeFirestoreCacheMode = 'memory';
    return instance;
  } catch {
    return getFirestore(app, firebaseConfig.firestoreDatabaseId);
  }
}

export function getFirestoreCacheMode(): FirestoreCacheMode {
  return activeFirestoreCacheMode;
}

export let db: Firestore = createResilientFirestore();
export function getDb(): Firestore {
  return db;
}

let cachedRealtimeDb: Database | null | undefined;

export function getConfiguredRealtimeDatabaseUrl(): string {
  const envUrl =
    typeof import.meta !== 'undefined'
      ? ((import.meta.env?.VITE_FIREBASE_DATABASE_URL as string | undefined) || '').trim()
      : '';
  const configUrl =
    typeof (firebaseConfig as { databaseURL?: unknown }).databaseURL === 'string'
      ? ((firebaseConfig as { databaseURL?: string }).databaseURL || '').trim()
      : '';
  const candidate = envUrl || configUrl;
  if (!candidate) return '';
  try {
    const parsed = new URL(candidate);
    const isHttps = parsed.protocol === 'https:';
    const isLocalEmulator =
      parsed.protocol === 'http:' &&
      (parsed.hostname === 'localhost' || parsed.hostname === '127.0.0.1');
    if (!isHttps && !isLocalEmulator) {
      return '';
    }
    return parsed.origin;
  } catch {
    return '';
  }
}

export function getRealtimeDatabase(): Database | null {
  if (cachedRealtimeDb !== undefined) {
    return cachedRealtimeDb;
  }
  const databaseUrl = getConfiguredRealtimeDatabaseUrl();
  if (!databaseUrl) {
    cachedRealtimeDb = null;
    return null;
  }
  try {
    cachedRealtimeDb = getDatabase(app, databaseUrl);
    return cachedRealtimeDb;
  } catch (err) {
    console.warn('[FirebaseRTDB] Disabled due to initialization error:', err);
    cachedRealtimeDb = null;
    return null;
  }
}

// Tracks the active live match room ID so non-room background sync channels pause during gameplay
type ExclusiveLiveRoomListener = (roomId: string | null) => void;
let currentExclusiveLiveRoomId: string | null = null;
const exclusiveLiveRoomListeners = new Set<ExclusiveLiveRoomListener>();

export function getExclusiveLiveRoomId(): string | null {
  return currentExclusiveLiveRoomId;
}

export function setExclusiveLiveRoomId(roomId: string | null): void {
  const normalized = roomId ? roomId.trim() || null : null;
  if (currentExclusiveLiveRoomId === normalized) return;
  currentExclusiveLiveRoomId = normalized;
  for (const listener of exclusiveLiveRoomListeners) {
    try {
      listener(normalized);
    } catch {
      // ignore subscriber callback error
    }
  }
}

export function subscribeExclusiveLiveRoom(listener: ExclusiveLiveRoomListener): () => void {
  exclusiveLiveRoomListeners.add(listener);
  return () => {
    exclusiveLiveRoomListeners.delete(listener);
  };
}

export { app as firebaseApp, auth };

export function isFirestoreInternalAssertionError(err: unknown): boolean {
  const msg =
    err instanceof Error
      ? `${err.name} ${err.message} ${err.stack ?? ''}`
      : typeof err === 'string'
      ? err
      : '';
  const lower = msg.toLowerCase();
  return (
    lower.includes('internal assertion failed') ||
    lower.includes('unexpected state') ||
    lower.includes('id: ca9') ||
    lower.includes('id: b815') ||
    lower.includes('(ca9)') ||
    lower.includes('(b815)')
  );
}

export enum OperationType {
  CREATE = 'create',
  UPDATE = 'update',
  DELETE = 'delete',
  LIST = 'list',
  GET = 'get',
  WRITE = 'write',
}

export interface FirestoreErrorInfo {
  error: string;
  operationType: OperationType;
  path: string | null;
  authInfo: {
    userId?: string | null;
    email?: string | null;
    emailVerified?: boolean | null;
    isAnonymous?: boolean | null;
    tenantId?: string | null;
    providerInfo?: {
      providerId?: string | null;
      email?: string | null;
    }[];
  };
}

export function handleFirestoreError(
  error: unknown,
  operationType: OperationType,
  path: string | null
): never {
  const currentUser = auth.currentUser;
  const errInfo: FirestoreErrorInfo = {
    error: error instanceof Error ? error.message : String(error),
    authInfo: {
      userId: currentUser?.uid ?? null,
      email: currentUser?.email ? '***REDACTED***' : null,
      emailVerified: currentUser?.emailVerified ?? null,
      isAnonymous: currentUser?.isAnonymous ?? null,
      tenantId: currentUser?.tenantId ?? null,
      providerInfo:
        currentUser?.providerData?.map((provider) => ({
          providerId: provider.providerId,
          email: null,
        })) ?? [],
    },
    operationType,
    path,
  };
  console.error('Firestore Error: ', JSON.stringify(errInfo));
  const wrapped = new Error(JSON.stringify(errInfo)) as Error & { code?: string };
  if (error && typeof error === 'object' && 'code' in error && typeof (error as { code?: unknown }).code === 'string') {
    wrapped.code = (error as { code: string }).code;
  }
  throw wrapped;
}

export interface FirestoreProbeResult {
  reachable: boolean;
  latencyMs: number | null;
  errorReason?: string;
}

const FIRESTORE_PROBE_TIMEOUT_MS = 9000;
const FIRESTORE_PROBE_CACHE_TTL_MS = 10_000;
const MAX_FIRESTORE_RESETS_PER_SESSION = 10;
const MIN_RESET_INTERVAL_MS = 1500;

let inFlightProbe: Promise<FirestoreProbeResult> | null = null;
let inFlightRefresh: Promise<boolean> | null = null;
let inFlightReset: Promise<Firestore> | null = null;
let lastResetAt = 0;
let resetCountInSession = 0;
let lastProbeSuccessAt = 0;
let lastProbeLatencyMs: number | null = null;
let lastFirestoreActivityEmitAt = 0;
const firestoreActivityListeners = new Set<(timestampMs: number) => void>();
const firestoreResetListeners = new Set<() => void>();

export function subscribeFirestoreReset(listener: () => void): () => void {
  firestoreResetListeners.add(listener);
  return () => {
    firestoreResetListeners.delete(listener);
  };
}

export async function resetFirestoreInstance(): Promise<Firestore> {
  if (inFlightReset) {
    return inFlightReset;
  }
  if (resetCountInSession >= MAX_FIRESTORE_RESETS_PER_SESSION) {
    return db;
  }

  const task = (async (): Promise<Firestore> => {
    const elapsedSinceLastReset = lastResetAt > 0 ? Date.now() - lastResetAt : MIN_RESET_INTERVAL_MS;
    if (!poisonedDbInstances.has(db) && elapsedSinceLastReset < 5000) {
      return db;
    }
    if (elapsedSinceLastReset < MIN_RESET_INTERVAL_MS) {
      await new Promise<void>((resolve) => {
        globalThis.setTimeout(resolve, MIN_RESET_INTERVAL_MS - elapsedSinceLastReset);
      });
    }

    lastResetAt = Date.now();
    resetCountInSession += 1;
    lastProbeSuccessAt = 0;
    inFlightProbe = null;
    inFlightRefresh = null;

    const previousDb = db;
    poisonedDbInstances.add(previousDb);

    // Invoke terminate synchronously first so _removeServiceInstance clears the provider
    // immediately before allocating the replacement Firestore instance.
    let terminatePromise: Promise<void> = Promise.resolve();
    try {
      terminatePromise = terminate(previousDb).catch(() => undefined);
    } catch {
      terminatePromise = Promise.resolve();
    }

    db = createResilientFirestore(true, true);
    await Promise.resolve();

    for (const listener of Array.from(firestoreResetListeners)) {
      try {
        listener();
      } catch {
        // Ignore individual listener errors during reset
      }
    }

    void terminatePromise;
    return db;
  })().finally(() => {
    inFlightReset = null;
  });

  inFlightReset = task;
  return task;
}

export function markFirestoreHealthy(latencyMs?: number): void {
  const now = Date.now();
  lastProbeSuccessAt = now;
  if (typeof latencyMs === 'number' && Number.isFinite(latencyMs) && latencyMs > 0) {
    lastProbeLatencyMs = Math.round(latencyMs);
  }
  if (now - lastFirestoreActivityEmitAt < 1000 && firestoreActivityListeners.size > 0) {
    return;
  }
  lastFirestoreActivityEmitAt = now;
  for (const listener of firestoreActivityListeners) {
    try {
      listener(now);
    } catch {
      // ignore listener exceptions
    }
  }
}

export function subscribeFirestoreActivity(listener: (timestampMs: number) => void): () => void {
  firestoreActivityListeners.add(listener);
  return () => {
    firestoreActivityListeners.delete(listener);
  };
}

export function getLastKnownFirestoreLatencyMs(): number | null {
  return lastProbeLatencyMs;
}

export async function flushFirestorePendingWrites(timeoutMs = 1500): Promise<void> {
  if (typeof navigator !== 'undefined' && navigator.onLine === false) return;
  const targetDb = db;
  if (poisonedDbInstances.has(targetDb)) return;
  let timer: ReturnType<typeof globalThis.setTimeout> | null = null;
  try {
    await Promise.race([
      waitForPendingWrites(targetDb),
      new Promise<void>((resolve) => {
        timer = globalThis.setTimeout(resolve, timeoutMs);
      }),
    ]);
  } catch {
    // ignore pending write flush errors
  } finally {
    if (timer !== null) {
      globalThis.clearTimeout(timer);
    }
  }
}

export async function measureFirestoreConnection(
  force = false,
  timeoutMs = FIRESTORE_PROBE_TIMEOUT_MS
): Promise<FirestoreProbeResult> {
  if (typeof navigator !== 'undefined' && navigator.onLine === false) {
    return { reachable: false, latencyMs: null, errorReason: 'navigator-offline' };
  }

  if (poisonedDbInstances.has(db)) {
    await resetFirestoreInstance();
  }

  const now = Date.now();
  if (!force && lastProbeSuccessAt > 0 && now - lastProbeSuccessAt < FIRESTORE_PROBE_CACHE_TTL_MS) {
    return {
      reachable: true,
      latencyMs: lastProbeLatencyMs,
    };
  }

  if (inFlightProbe) {
    return inFlightProbe;
  }

  const task = (async (): Promise<FirestoreProbeResult> => {
    const targetDb = db;
    const startedAt = typeof performance !== 'undefined' ? performance.now() : Date.now();
    let timeoutId: ReturnType<typeof globalThis.setTimeout> | null = null;
    try {
      const timedOut = Symbol('firestore_probe_timeout');
      const result = await Promise.race([
        getDocFromServer(doc(targetDb, 'test', 'connection')).then(() => true),
        new Promise<symbol>((resolve) => {
          timeoutId = globalThis.setTimeout(() => resolve(timedOut), timeoutMs);
        }),
      ]);
      const endedAt = typeof performance !== 'undefined' ? performance.now() : Date.now();
      const latencyMs = Math.max(1, Math.round(endedAt - startedAt));
      if (result === timedOut) {
        console.warn('Firestore connection check timed out.');
        return { reachable: false, latencyMs: null, errorReason: `timeout-${timeoutMs}ms` };
      }
      markFirestoreHealthy(latencyMs);
      return { reachable: true, latencyMs };
    } catch (error) {
      const endedAt = typeof performance !== 'undefined' ? performance.now() : Date.now();
      const latencyMs = Math.max(1, Math.round(endedAt - startedAt));
      const code =
        error && typeof error === 'object' && 'code' in error && typeof (error as { code?: unknown }).code === 'string'
          ? (error as { code: string }).code
          : '';
      const message = error instanceof Error ? error.message : String(error);

      if (isFirestoreInternalAssertionError(error)) {
        poisonedDbInstances.add(targetDb);
        console.warn('Firestore internal state assertion detected during probe; recycling instance.');
        return {
          reachable: false,
          latencyMs: null,
          errorReason: 'firestore-internal-assertion',
        };
      }

      if (code === 'permission-denied' || message.includes('permission-denied')) {
        markFirestoreHealthy(latencyMs);
        return { reachable: true, latencyMs };
      }

      if (
        code === 'unavailable' ||
        code === 'not-found' ||
        code === 'failed-precondition' ||
        message.toLowerCase().includes('the client is offline')
      ) {
        console.error('Please check your Firebase configuration (Firestore unreachable or offline):', code || message);
        return { reachable: false, latencyMs: null, errorReason: code || message };
      }

      console.warn('Firestore connection check returned unexpected error:', code || message);
      return { reachable: false, latencyMs: null, errorReason: code || message };
    } finally {
      if (timeoutId !== null) {
        globalThis.clearTimeout(timeoutId);
      }
      inFlightProbe = null;
    }
  })();

  inFlightProbe = task;
  return task;
}

export async function testFirestoreConnection(force = false): Promise<boolean> {
  const res = await measureFirestoreConnection(force);
  return res.reachable;
}

export async function refreshFirestoreConnection(force = true): Promise<boolean> {
  if (typeof navigator !== 'undefined' && navigator.onLine === false) {
    return false;
  }
  if (inFlightRefresh) {
    return inFlightRefresh;
  }

  const task = (async (): Promise<boolean> => {
    try {
      if (force && !poisonedDbInstances.has(db)) {
        await enableNetwork(db).catch(() => undefined);
      }
      const firstProbe = await measureFirestoreConnection(force);
      if (firstProbe.reachable) {
        void flushFirestorePendingWrites();
        return true;
      }
      const reason = firstProbe.errorReason || '';
      const lowerReason = reason.toLowerCase();
      if (reason === 'firestore-internal-assertion' || poisonedDbInstances.has(db)) {
        await resetFirestoreInstance();
      } else if (
        reason === 'unavailable' ||
        reason === 'failed-precondition' ||
        lowerReason.startsWith('timeout-') ||
        lowerReason.includes('offline')
      ) {
        await enableNetwork(db).catch(() => undefined);
        if (lowerReason.startsWith('timeout-') && !forceLongPollingOverride && !isEmbeddedIframeContext()) {
          // Fallback to explicit long-polling if top-level WebChannel transport stalls
          forceLongPollingOverride = true;
          await resetFirestoreInstance();
        }
      }
      const retryProbe = await measureFirestoreConnection(true);
      if (retryProbe.reachable) {
        void flushFirestorePendingWrites();
      }
      return retryProbe.reachable;
    } finally {
      inFlightRefresh = null;
    }
  })();

  inFlightRefresh = task;
  return task;
}

const ANON_AUTH_TIMEOUT_MS = 8000;
let lastAnonymousAuthErrorCode: string | null = null;

export function getLastAnonymousAuthErrorCode(): string | null {
  return lastAnonymousAuthErrorCode;
}

export async function signInAsGuestAnonymously(): Promise<User> {
  let timeoutId: ReturnType<typeof globalThis.setTimeout> | null = null;
  try {
    const result = await Promise.race([
      signInAnonymously(auth),
      new Promise<never>((_, reject) => {
        timeoutId = globalThis.setTimeout(() => {
          const timeoutErr = new Error('auth/network-request-failed: Anonymous sign-in timed out.') as Error & {
            code: string;
          };
          timeoutErr.code = 'auth/network-request-failed';
          reject(timeoutErr);
        }, ANON_AUTH_TIMEOUT_MS);
      }),
    ]);
    lastAnonymousAuthErrorCode = null;
    return result.user;
  } catch (err) {
    lastAnonymousAuthErrorCode = parseFirebaseAuthError(err).code;
    throw err;
  } finally {
    if (timeoutId !== null) {
      globalThis.clearTimeout(timeoutId);
    }
  }
}

export async function signInWithEmail(email: string, password: string): Promise<User> {
  const result = await signInWithEmailAndPassword(auth, email.trim(), password);
  return result.user;
}

export function buildGoogleOAuthProvider(loginHintEmail?: string): GoogleAuthProvider {
  const provider = new GoogleAuthProvider();
  provider.addScope('email');
  provider.addScope('profile');
  const params: Record<string, string> = { prompt: 'select_account' };
  if (loginHintEmail && loginHintEmail.trim()) {
    params.login_hint = loginHintEmail.trim();
  }
  provider.setCustomParameters(params);
  return provider;
}

export async function signInWithGooglePopup(): Promise<User> {
  const provider = buildGoogleOAuthProvider();
  const result = await signInWithPopup(auth, provider);
  return result.user;
}

function createAuthCodeError(code: string, message: string): Error & { code: string } {
  const err = new Error(`${code}: ${message}`) as Error & { code: string };
  err.code = code;
  return err;
}

function getConfiguredMobileBridgeServerId(): string {
  const legacyRetired = ['ebd12', 'cc856'].join('-');
  const isInvalidId = (id: string) =>
    !id || /^srv_key_[0-9a-f]+$/i.test(id) || id === legacyRetired;
  try {
    const saved = globalThis.localStorage?.getItem('chess_vision_external_server_id')?.trim() ?? '';
    if (saved && !isInvalidId(saved)) return saved;
  } catch {
    // Ignore storage read errors
  }
  const envId = (
    (typeof import.meta !== 'undefined'
      ? (import.meta.env?.VITE_EXTERNAL_SERVER_ID as string | undefined)
      : undefined) || ''
  ).trim();
  return !isInvalidId(envId) ? envId : 'cvsu-uci-core-v2';
}

const MOBILE_OAUTH_STATE_KEY = 'cvsu_mobile_oauth_state_v1';

function generateMobileOAuthStateNonce(): string {
  const bytes = new Uint8Array(16);
  if (typeof globalThis.crypto?.getRandomValues === 'function') {
    globalThis.crypto.getRandomValues(bytes);
  } else {
    for (let i = 0; i < bytes.length; i++) {
      bytes[i] = Math.floor(Math.random() * 256);
    }
  }
  return Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join('');
}

function isFirebaseHostedAuthHostname(hostname: string): boolean {
  const lower = hostname.trim().toLowerCase();
  return (
    lower.endsWith('.firebaseapp.com') ||
    lower.endsWith('.web.app') ||
    lower.endsWith('.firebaseio.com') ||
    lower.endsWith('.googleapis.com')
  );
}

function getConfiguredMobileBridgeBaseUrl(): string {
  const candidates: string[] = [];
  const envPublic = (
    (typeof import.meta !== 'undefined'
      ? (import.meta.env?.VITE_PUBLIC_APP_URL as string | undefined) ||
        (import.meta.env?.VITE_FIREBASE_REDIRECT_URL as string | undefined)
      : undefined) || ''
  ).trim();
  if (envPublic) candidates.push(envPublic);

  candidates.push(LIVE_PUBLIC_APP_URL);

  try {
    const saved = globalThis.localStorage?.getItem('chess_vision_external_server_url')?.trim();
    if (saved) candidates.push(saved);
  } catch {
    // Ignore storage read errors
  }

  const envServer = (
    (typeof import.meta !== 'undefined'
      ? (import.meta.env?.VITE_EXTERNAL_SERVER_URL as string | undefined)
      : undefined) || ''
  ).trim();
  if (envServer) candidates.push(envServer);

  for (const raw of candidates) {
    try {
      const parsed = new URL(/^https?:\/\//i.test(raw) ? raw : `https://${raw}`);
      if (
        parsed.protocol === 'https:' &&
        !isLoopbackHostname(parsed.hostname) &&
        !isFirebaseHostedAuthHostname(parsed.hostname)
      ) {
        return parsed.origin;
      }
    } catch {
      // Ignore malformed candidate URL
    }
  }
  return LIVE_PUBLIC_APP_URL;
}

function openSystemBrowserForMobileAuth(authUrl: string): void {
  if (typeof document !== 'undefined') {
    const anchor = document.createElement('a');
    anchor.href = authUrl;
    anchor.target = '_self';
    anchor.rel = 'noopener noreferrer';
    anchor.style.display = 'none';
    document.body.appendChild(anchor);
    anchor.click();
    anchor.remove();
    return;
  }
  if (typeof window !== 'undefined') {
    window.location.href = authUrl;
  }
}

function parseMobileAuthDeepLinkCallback(
  rawUrl: string,
  expectedState: string
): {
  matched: boolean;
  idToken?: string;
  accessToken?: string;
  error?: string;
} {
  if (!rawUrl || !expectedState) return { matched: false };
  try {
    const normalizedUrl = rawUrl.replace('#', '?');
    const parsed = new URL(normalizedUrl);
    const hashParams = rawUrl.includes('#')
      ? new URLSearchParams(rawUrl.slice(rawUrl.indexOf('#') + 1))
      : new URLSearchParams();
    const searchParams = parsed.searchParams;
    const state = (hashParams.get('state') || searchParams.get('state') || '').trim();
    if (state !== expectedState) {
      return { matched: false };
    }
    const err = (hashParams.get('error') || searchParams.get('error') || '').trim();
    if (err) {
      return { matched: true, error: err };
    }
    const idToken = (hashParams.get('id_token') || searchParams.get('id_token') || '').trim();
    const accessToken = (
      hashParams.get('access_token') ||
      searchParams.get('access_token') ||
      ''
    ).trim();
    return {
      matched: true,
      idToken: idToken || undefined,
      accessToken: accessToken || undefined,
    };
  } catch {
    return { matched: false };
  }
}

async function signInViaLiveMobileAuthBridge(): Promise<User> {
  const baseUrl = getConfiguredMobileBridgeBaseUrl() || LIVE_PUBLIC_APP_URL;
  const serverId = getConfiguredMobileBridgeServerId();
  let useServerPollingBridge = false;
  let sessionId = '';
  let sessionSecret = '';
  let authUrl = '';

  const parsedBase = new URL(baseUrl);
  const isVercelStaticHost =
    parsedBase.hostname === LIVE_PUBLIC_APP_HOSTNAME ||
    parsedBase.hostname.endsWith('.vercel.app');

  if (!isVercelStaticHost) {
    try {
      const sessionResp = await fetch(`${baseUrl}/api/v2/auth/mobile-session`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'X-ChessVision-Server-Id': serverId,
        },
        body: JSON.stringify({ platform: 'android' }),
      });
      const sessionData = (await sessionResp.json().catch(() => null)) as
        | {
            ok?: boolean;
            sessionId?: string;
            sessionSecret?: string;
            authUrl?: string;
          }
        | null;
      if (
        sessionResp.ok &&
        sessionData?.ok &&
        sessionData.sessionId &&
        sessionData.sessionSecret &&
        sessionData.authUrl
      ) {
        useServerPollingBridge = true;
        sessionId = sessionData.sessionId;
        sessionSecret = sessionData.sessionSecret;
        authUrl = sessionData.authUrl;
      }
    } catch {
      // Fall back seamlessly to direct Vercel deep-link auth bridge
    }
  }

  const stateNonce = generateMobileOAuthStateNonce();
  const appRedirectUri = `${ANDROID_PACKAGE_ID}://auth-complete`;
  if (!useServerPollingBridge) {
    try {
      globalThis.sessionStorage?.setItem(MOBILE_OAUTH_STATE_KEY, stateNonce);
      globalThis.localStorage?.setItem(MOBILE_OAUTH_STATE_KEY, stateNonce);
    } catch {
      // Ignore storage errors
    }
    const vercelBase = isVercelStaticHost ? parsedBase.origin : LIVE_PUBLIC_APP_URL;
    authUrl = `${vercelBase}/mobile-auth?state=${encodeURIComponent(
      stateNonce
    )}&appRedirect=${encodeURIComponent(appRedirectUri)}`;
  }

  const win = typeof window !== 'undefined'
    ? (window as Window & { __PENDING_MOBILE_AUTH_URL__?: string })
    : null;
  if (win) {
    win.__PENDING_MOBILE_AUTH_URL__ = undefined;
  }

  openSystemBrowserForMobileAuth(authUrl);

  const deadlineAt = Date.now() + 3 * 60_000;
  let wakeResolve: (() => void) | null = null;
  let capturedCallbackUrl = '';

  const triggerWake = (event?: Event) => {
    const customEvent = event as CustomEvent<{ url?: string }> | undefined;
    if (customEvent?.detail?.url) {
      capturedCallbackUrl = customEvent.detail.url;
    } else if (win?.__PENDING_MOBILE_AUTH_URL__) {
      capturedCallbackUrl = win.__PENDING_MOBILE_AUTH_URL__;
    }
    if (wakeResolve) {
      const fn = wakeResolve;
      wakeResolve = null;
      fn();
    }
  };

  const handleVisibility = () => {
    if (typeof document === 'undefined' || document.visibilityState === 'visible') {
      triggerWake();
    }
  };
  if (win) {
    win.addEventListener('focus', triggerWake);
    win.addEventListener('mobile-auth-complete', triggerWake);
  }
  if (typeof document !== 'undefined') {
    document.addEventListener('visibilitychange', handleVisibility);
  }

  try {
    while (Date.now() < deadlineAt) {
      const pendingUrl = capturedCallbackUrl || win?.__PENDING_MOBILE_AUTH_URL__ || '';
      if (pendingUrl) {
        const parsedCallback = parseMobileAuthDeepLinkCallback(pendingUrl, stateNonce);
        if (parsedCallback.matched) {
          if (win) win.__PENDING_MOBILE_AUTH_URL__ = undefined;
          capturedCallbackUrl = '';
          if (parsedCallback.error) {
            throw createAuthCodeError('auth/popup-closed-by-user', parsedCallback.error);
          }
          if (parsedCallback.idToken || parsedCallback.accessToken) {
            const credential = GoogleAuthProvider.credential(
              parsedCallback.idToken || null,
              parsedCallback.accessToken || null
            );
            const signed = await signInWithCredential(auth, credential);
            return signed.user;
          }
        }
      }

      if (useServerPollingBridge) {
        try {
          const pollResp = await fetch(`${baseUrl}/api/v2/auth/mobile-session/poll`, {
            method: 'POST',
            headers: {
              'Content-Type': 'application/json',
              'X-ChessVision-Server-Id': serverId,
            },
            body: JSON.stringify({
              sessionId,
              sessionSecret,
            }),
          });
          const pollData = (await pollResp.json().catch(() => null)) as
            | {
                ok?: boolean;
                status?: string;
                idToken?: string | null;
                accessToken?: string | null;
              }
            | null;

          if (pollData?.status === 'completed' && (pollData.idToken || pollData.accessToken)) {
            const credential = GoogleAuthProvider.credential(
              pollData.idToken || null,
              pollData.accessToken || null
            );
            const signed = await signInWithCredential(auth, credential);
            return signed.user;
          }

          if (pollData?.status === 'expired' || pollData?.status === 'forbidden') {
            throw createAuthCodeError(
              'auth/popup-closed-by-user',
              'Mobile Google sign-in session expired before completion.'
            );
          }
        } catch (err) {
          if (
            err &&
            typeof err === 'object' &&
            'code' in err &&
            (err as { code?: string }).code === 'auth/popup-closed-by-user'
          ) {
            throw err;
          }
        }
      }

      await new Promise<void>((resolve) => {
        wakeResolve = resolve;
        globalThis.setTimeout(() => {
          if (wakeResolve === resolve) {
            wakeResolve = null;
            resolve();
          }
        }, 900);
      });
    }

    throw createAuthCodeError(
      'auth/mobile-auth-timeout',
      'Mobile Google sign-in timed out before returning to the app.'
    );
  } finally {
    try {
      globalThis.sessionStorage?.removeItem(MOBILE_OAUTH_STATE_KEY);
      globalThis.localStorage?.removeItem(MOBILE_OAUTH_STATE_KEY);
    } catch {
      // Ignore storage cleanup errors
    }
    if (win) {
      win.removeEventListener('focus', triggerWake);
      win.removeEventListener('mobile-auth-complete', triggerWake);
    }
    if (typeof document !== 'undefined') {
      document.removeEventListener('visibilitychange', handleVisibility);
    }
  }
}

export async function signInWithGoogleAdaptive(): Promise<{ user: User | null; redirected: boolean }> {
  const provider = buildGoogleOAuthProvider();
  const isCapacitorNative = Boolean(
    (globalThis as { Capacitor?: { isNativePlatform?: () => boolean } }).Capacitor?.isNativePlatform?.()
  );

  if (isCapacitorNative && !isEmbeddedIframeContext()) {
    const user = await signInViaLiveMobileAuthBridge();
    return { user, redirected: false };
  }

  try {
    const result = await signInWithPopup(auth, provider);
    return { user: result.user, redirected: false };
  } catch (err) {
    const code =
      err && typeof err === 'object' && 'code' in err && typeof (err as { code?: unknown }).code === 'string'
        ? (err as { code: string }).code
        : '';
    const canFallbackToRedirect =
      !isEmbeddedIframeContext() &&
      (code === 'auth/popup-blocked' || code === 'auth/operation-not-supported-in-this-environment');
    if (canFallbackToRedirect) {
      await signInWithRedirect(auth, provider);
      return { user: null, redirected: true };
    }
    throw err;
  }
}

export async function consumeGoogleRedirectResult(): Promise<User | null> {
  const result = await getRedirectResult(auth);
  return result?.user ?? null;
}

export function extractMultiFactorResolver(err: unknown): MultiFactorResolver | null {
  const code =
    err && typeof err === 'object' && 'code' in err && typeof (err as { code?: unknown }).code === 'string'
      ? (err as { code: string }).code
      : '';
  if (code !== 'auth/multi-factor-auth-required') {
    return null;
  }
  try {
    return getMultiFactorResolver(auth, err as MultiFactorError);
  } catch {
    return null;
  }
}

export async function resolveTotpSignInChallenge(
  resolver: MultiFactorResolver,
  enrollmentId: string,
  verificationCode: string
): Promise<User> {
  const cleanedCode = verificationCode.replace(/\s+/g, '').trim();
  const assertion = TotpMultiFactorGenerator.assertionForSignIn(enrollmentId, cleanedCode);
  const cred = await resolver.resolveSignIn(assertion);
  return cred.user;
}

export function getEnrolledMfaFactors(targetUser: User | null = auth.currentUser): MultiFactorInfo[] {
  if (!targetUser || targetUser.isAnonymous) return [];
  try {
    return [...multiFactor(targetUser).enrolledFactors];
  } catch {
    return [];
  }
}

export async function reloadCurrentAuthUser(): Promise<User | null> {
  const current = auth.currentUser;
  if (!current) return null;
  await current.reload();
  return auth.currentUser;
}

export async function sendAccountEmailVerification(): Promise<void> {
  const current = auth.currentUser;
  if (!current || current.isAnonymous) {
    throw new Error('Sign in with a registered account first.');
  }
  await sendEmailVerification(current, buildLiveAuthActionCodeSettings());
}

export async function reauthenticateCurrentUserWithPassword(password: string): Promise<void> {
  const current = auth.currentUser;
  if (!current || !current.email) {
    throw new Error('No email account is currently signed in.');
  }
  const credential = EmailAuthProvider.credential(current.email, password);
  await reauthenticateWithCredential(current, credential);
}

export async function reauthenticateCurrentUserWithGoogle(): Promise<void> {
  const current = auth.currentUser;
  if (!current || current.isAnonymous) {
    throw new Error('No Google account is currently signed in.');
  }
  const provider = buildGoogleOAuthProvider(current.email ?? undefined);
  await reauthenticateWithPopup(current, provider);
}

export interface TotpEnrollmentDraft {
  secret: TotpSecret;
  secretKey: string;
  qrCodeUrl: string;
}

export async function beginTotpMfaEnrollment(accountLabel?: string): Promise<TotpEnrollmentDraft> {
  const current = auth.currentUser;
  if (!current || current.isAnonymous) {
    throw new Error('Sign in with a registered Gmail or email account first.');
  }
  const mfaUser = multiFactor(current);
  const session = await mfaUser.getSession();
  const secret = await TotpMultiFactorGenerator.generateSecret(session);
  const label = (accountLabel || current.email || current.displayName || current.uid).trim();
  const qrCodeUrl = secret.generateQrCodeUrl(label, 'AI Chess');
  return {
    secret,
    secretKey: secret.secretKey,
    qrCodeUrl,
  };
}

export async function completeTotpMfaEnrollment(
  secret: TotpSecret,
  verificationCode: string,
  friendlyName = 'Authenticator App'
): Promise<MultiFactorInfo[]> {
  const current = auth.currentUser;
  if (!current || current.isAnonymous) {
    throw new Error('Sign in with a registered Gmail or email account first.');
  }
  const cleanedCode = verificationCode.replace(/\s+/g, '').trim();
  const assertion = TotpMultiFactorGenerator.assertionForEnrollment(secret, cleanedCode);
  await multiFactor(current).enroll(assertion, friendlyName.trim() || 'Authenticator App');
  await current.reload().catch(() => undefined);
  return getEnrolledMfaFactors(auth.currentUser);
}

export async function unenrollMfaFactor(factorUid: string): Promise<MultiFactorInfo[]> {
  const current = auth.currentUser;
  if (!current || current.isAnonymous) {
    throw new Error('Sign in with a registered Gmail or email account first.');
  }
  await multiFactor(current).unenroll(factorUid);
  await current.reload().catch(() => undefined);
  return getEnrolledMfaFactors(auth.currentUser);
}

export async function registerWithEmail(
  email: string,
  password: string,
  displayName?: string
): Promise<User> {
  const result = await createUserWithEmailAndPassword(auth, email.trim(), password);
  const cleanedName = displayName?.trim().slice(0, 24);
  if (cleanedName) {
    await updateProfile(result.user, { displayName: cleanedName }).catch(() => undefined);
    await result.user.reload().catch(() => undefined);
  }
  return result.user;
}

export async function updateFirebaseDisplayName(displayName: string): Promise<string | null> {
  const currentUser = auth.currentUser;
  const cleanedName = displayName.trim().slice(0, 24);
  if (!currentUser || !cleanedName) return null;
  await updateProfile(currentUser, { displayName: cleanedName });
  await currentUser.reload().catch(() => undefined);
  return currentUser.displayName?.trim().slice(0, 24) || cleanedName;
}

export async function sendPasswordReset(email: string): Promise<void> {
  await sendPasswordResetEmail(auth, email.trim(), buildLiveAuthActionCodeSettings());
}

export interface ParsedFirebaseAuthError {
  code: string;
  message: string;
  hostname: string;
  consoleUrl: string;
}

export function parseFirebaseAuthError(err: unknown): ParsedFirebaseAuthError {
  const rawMessage = err instanceof Error ? err.message : String(err);
  const rawCode =
    err && typeof err === 'object' && 'code' in err && typeof (err as { code?: unknown }).code === 'string'
      ? (err as { code: string }).code
      : '';
  const windowHost =
    typeof window !== 'undefined' && window.location?.hostname ? window.location.hostname : '';
  const hostname = windowHost || resolveLiveAppHostname();
  const consoleUrl = `https://console.firebase.google.com/project/${firebaseConfig.projectId}/authentication/providers`;

  const knownCodes = [
    'auth/unauthorized-domain',
    'auth/app-not-authorized',
    'auth/unauthorized-continue-uri',
    'auth/invalid-continue-uri',
    'auth/missing-continue-uri',
    'auth/redirect-cancelled-by-user',
    'auth/redirect-operation-pending',
    'auth/mobile-bridge-unconfigured',
    'auth/mobile-bridge-unreachable',
    'auth/mobile-auth-timeout',
    'auth/network-request-failed',
    'auth/operation-not-supported-in-this-environment',
    'auth/operation-not-allowed',
    'auth/admin-restricted-operation',
    'auth/multi-factor-auth-required',
    'auth/requires-recent-login',
    'auth/unverified-email',
    'auth/invalid-verification-code',
    'auth/totp-challenge-timeout',
    'auth/maximum-second-factor-count-exceeded',
    'auth/second-factor-already-in-use',
    'auth/unsupported-first-factor',
    'auth/popup-closed-by-user',
    'auth/cancelled-popup-request',
    'auth/popup-blocked',
    'auth/account-exists-with-different-credential',
    'auth/invalid-email',
    'auth/invalid-credential',
    'auth/wrong-password',
    'auth/user-not-found',
    'auth/email-already-in-use',
    'auth/weak-password',
    'auth/too-many-requests',
    'auth/web-storage-unsupported',
    'auth/internal-error',
  ];

  const matchedKnownCode = knownCodes.find((candidate) => rawMessage.includes(candidate));
  const code = rawCode || matchedKnownCode || 'auth/unknown';

  return {
    code,
    message: rawMessage || 'Authentication failed.',
    hostname,
    consoleUrl,
  };
}

export async function signOutFirebase(): Promise<void> {
  await signOut(auth);
}

export const FIREBASE_PROJECT_ID = firebaseConfig.projectId;
export const FIREBASE_DATABASE_ID = firebaseConfig.firestoreDatabaseId;
export const FIREBASE_FIRESTORE_REGION = (
  (typeof import.meta !== 'undefined'
    ? (import.meta.env?.VITE_FIRESTORE_REGION as string | undefined)
    : undefined) || 'europe-west2'
).trim();
export const FIREBASE_AUTH_DOMAIN = firebaseConfig.authDomain;
export const FIREBASE_OAUTH_CLIENT_ID = firebaseConfig.oAuthClientId;
export const ANDROID_PACKAGE_ID = 'com.hemza.aichess';
export const LIVE_PUBLIC_APP_URL = 'https://ai-chess-rust.vercel.app';
export const LIVE_PUBLIC_APP_HOSTNAME = 'ai-chess-rust.vercel.app';
export const LIVE_SHARED_APP_URL =
  'https://ais-pre-kc4z25pjvgfsss4qum5b5x-699178223939.europe-west2.run.app';
export const LIVE_DEV_APP_URL =
  'https://ais-dev-kc4z25pjvgfsss4qum5b5x-699178223939.europe-west2.run.app';
export const LIVE_SHARED_APP_HOSTNAME =
  'ais-pre-kc4z25pjvgfsss4qum5b5x-699178223939.europe-west2.run.app';

function isLoopbackHostname(hostname: string): boolean {
  const lower = hostname.trim().toLowerCase();
  return (
    !lower ||
    lower === 'localhost' ||
    lower === '127.0.0.1' ||
    lower === '::1' ||
    lower === '[::1]' ||
    lower === '0.0.0.0'
  );
}

export function resolveLiveAppOrigin(): string {
  const envPublic = (
    (typeof import.meta !== 'undefined'
      ? (import.meta.env?.VITE_FIREBASE_REDIRECT_URL as string | undefined) ||
        (import.meta.env?.VITE_PUBLIC_APP_URL as string | undefined)
      : undefined) || ''
  ).trim();
  if (envPublic) {
    try {
      const parsed = new URL(/^https?:\/\//i.test(envPublic) ? envPublic : `https://${envPublic}`);
      if (parsed.protocol === 'https:' && !isLoopbackHostname(parsed.hostname)) {
        return parsed.origin;
      }
    } catch {
      // Ignore malformed env URL
    }
  }
  return LIVE_PUBLIC_APP_URL;
}

export function resolveLiveAppHostname(): string {
  try {
    return new URL(resolveLiveAppOrigin()).hostname;
  } catch {
    return LIVE_PUBLIC_APP_HOSTNAME;
  }
}

export function buildLiveAuthActionCodeSettings(): ActionCodeSettings {
  const rawRedirect = (
    (typeof import.meta !== 'undefined'
      ? (import.meta.env?.VITE_FIREBASE_REDIRECT_URL as string | undefined)
      : undefined) || ''
  ).trim();
  let redirectUrl = `${resolveLiveAppOrigin()}/`;
  if (rawRedirect) {
    try {
      const parsed = new URL(rawRedirect);
      if (parsed.protocol === 'https:' && !isLoopbackHostname(parsed.hostname)) {
        redirectUrl = parsed.toString();
      }
    } catch {
      // Fall back to resolved live app origin
    }
  }
  return {
    url: redirectUrl,
    handleCodeInApp: false,
  };
}

export function getFirebaseRedirectDiagnostics(): {
  projectId: string;
  authDomain: string;
  handlerUrl: string;
  vercelHandlerUrl: string;
  webAppHandlerUrl: string;
  mobileAuthBridgeUrl: string;
  liveOrigin: string;
  liveDomain: string;
  liveRedirectUrl: string;
  devOrigin: string;
  androidCallbackUri: string;
  oAuthClientId: string;
  activeHostname: string;
  activeOrigin: string;
  consoleProvidersUrl: string;
  consoleDomainsUrl: string;
} {
  const cleanDomain = (FIREBASE_AUTH_DOMAIN || `${FIREBASE_PROJECT_ID}.firebaseapp.com`)
    .trim()
    .replace(/^https?:\/\//i, '')
    .replace(/\/+$/, '');
  const liveOrigin = resolveLiveAppOrigin();
  const liveDomain = resolveLiveAppHostname();
  const windowHost =
    typeof window !== 'undefined' && window.location?.hostname ? window.location.hostname : '';
  const windowOrigin =
    typeof window !== 'undefined' && window.location?.origin ? window.location.origin : '';
  const activeHostname =
    windowHost && !isLoopbackHostname(windowHost) ? windowHost : liveDomain;
  const activeOrigin =
    windowOrigin &&
    windowOrigin.startsWith('https://') &&
    windowHost &&
    !isLoopbackHostname(windowHost)
      ? windowOrigin
      : liveOrigin;
  return {
    projectId: FIREBASE_PROJECT_ID,
    authDomain: cleanDomain,
    handlerUrl: `https://${cleanDomain}/__/auth/handler`,
    vercelHandlerUrl: `${LIVE_PUBLIC_APP_URL}/__/auth/handler`,
    webAppHandlerUrl: `https://${FIREBASE_PROJECT_ID}.web.app/__/auth/handler`,
    mobileAuthBridgeUrl: `${liveOrigin}/mobile-auth`,
    liveOrigin,
    liveDomain,
    liveRedirectUrl: `${liveOrigin}/`,
    devOrigin: LIVE_DEV_APP_URL,
    androidCallbackUri: `${ANDROID_PACKAGE_ID}://auth-complete`,
    oAuthClientId: (FIREBASE_OAUTH_CLIENT_ID || '').trim(),
    activeHostname,
    activeOrigin,
    consoleProvidersUrl: `https://console.firebase.google.com/project/${FIREBASE_PROJECT_ID}/authentication/providers`,
    consoleDomainsUrl: `https://console.firebase.google.com/project/${FIREBASE_PROJECT_ID}/authentication/settings`,
  };
}

export function getOAuthConfigurationStatus(): {
  projectId: string;
  firestoreDatabaseId: string;
  packageId: string;
  authDomain: string;
  oAuthClientId: string;
  oAuthClientIdValid: boolean;
  oAuthSyncReady: boolean;
  appCheckEnabled: boolean;
  embeddedIframe: boolean;
} {
  const clientId = (FIREBASE_OAUTH_CLIENT_ID || '').trim();
  const oAuthClientIdValid = /^\d+-[a-z0-9_.-]+\.apps\.googleusercontent\.com$/i.test(clientId);
  return {
    projectId: FIREBASE_PROJECT_ID,
    firestoreDatabaseId: FIREBASE_DATABASE_ID,
    packageId: ANDROID_PACKAGE_ID,
    authDomain: FIREBASE_AUTH_DOMAIN,
    oAuthClientId: clientId,
    oAuthClientIdValid,
    oAuthSyncReady: Boolean(FIREBASE_PROJECT_ID && FIREBASE_AUTH_DOMAIN && oAuthClientIdValid),
    appCheckEnabled: Boolean(appCheckInstance),
    embeddedIframe: isEmbeddedIframeContext(),
  };
}
