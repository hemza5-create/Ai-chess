import { Chess, type Square } from 'chess.js';
import {
  collection,
  deleteDoc,
  doc,
  enableNetwork,
  getDoc,
  getDocFromServer,
  getDocs,
  getDocsFromServer,
  limit,
  onSnapshot,
  orderBy,
  query,
  runTransaction,
  serverTimestamp,
  setDoc,
  Timestamp,
  updateDoc,
  where,
  writeBatch,
  type DocumentReference,
  type Firestore,
  type Query,
  type Unsubscribe,
} from 'firebase/firestore';
import { COUNTRY_OPTIONS } from '../data/countries.ts';
import {
  ONLINE_TIME_CONTROLS,
  type ClientPlatform,
  type OnlineGameEndReason,
  type OnlinePlayerProfile,
  type OnlineRoomChatMessage,
  type OnlineRoomState,
  type OnlineRoomSummary,
  type OnlineTimeControlId,
  type PlatformFilter,
} from '../types/onlineChess.ts';
import {
  getDatabase,
  onDisconnect,
  onValue,
  ref,
  remove,
  serverTimestamp as rtdbServerTimestamp,
  set,
  type Database,
} from 'firebase/database';
import {
  auth,
  firebaseApp,
  getAppCheckHeaderToken,
  getConfiguredRealtimeDatabaseUrl,
  getDb,
  getFirebaseIdToken,
  getRealtimeDatabase,
  handleFirestoreError,
  isFirestoreInstancePoisoned,
  isFirestoreInternalAssertionError,
  markFirestoreHealthy,
  markFirestoreInstancePoisoned,
  OperationType,
  resetFirestoreInstance,
  subscribeFirestoreReset,
  testFirestoreConnection,
} from './firebaseApp.ts';
import {
  API_ROUTES,
  buildApiUrl,
  delayMs,
  fetchWithTimeout,
  getAuthorizedClientHeaders,
  getEstimatedServerTimestampMs,
  invalidateClientTokenCache,
  prewarmAuthorizedBackendSession,
  safeParseJsonBody,
} from '../utils/networkAndServer.ts';

const VALID_PLATFORMS = new Set<ClientPlatform>(['web', 'android']);
const VALID_COUNTRY_CODES = new Set(COUNTRY_OPTIONS.map((c) => c.code));

export interface CloudQueueTicket {
  uid: string;
  displayName: string;
  country: string;
  platform: ClientPlatform;
  isAutoSearchEligible: boolean;
  elo: number;
  timeControlId: OnlineTimeControlId;
  targetPlatform: PlatformFilter;
  targetCountry: string;
  status: 'searching' | 'matched';
  matchedMatchId: string;
  matchedByUid: string;
  updatedAtMs: number;
}

export interface FirestoreMatchDoc {
  matchId: string;
  code: string;
  title: string;
  timeControlId: OnlineTimeControlId;
  isPrivate: boolean;
  status: 'waiting' | 'playing' | 'finished';
  createdByUid: string;
  whiteUid: string;
  whiteName: string;
  whiteCountry: string;
  whitePlatform: ClientPlatform;
  whiteElo: number;
  blackUid: string;
  blackName: string;
  blackCountry: string;
  blackPlatform: ClientPlatform;
  blackElo: number;
  fen: string;
  turn: 'w' | 'b';
  whiteTimeMs: number;
  blackTimeMs: number;
  lastMoveFrom: string;
  lastMoveTo: string;
  lastMoveSan: string;
  moveCount: number;
  movesSan: string[];
  winner: '' | 'w' | 'b' | 'draw';
  endReason: string;
  drawOfferBy: '' | 'w' | 'b';
  createdAt?: Timestamp;
  updatedAt?: Timestamp;
}

function sanitizeDisplayName(raw: string): string {
  const cleaned = raw.replace(/[\r\n\t<>]/g, ' ').trim().slice(0, 32);
  return cleaned.length >= 2 ? cleaned : 'Player';
}

function sanitizeCountry(raw: string): string {
  const upper = raw.trim().toUpperCase();
  return VALID_COUNTRY_CODES.has(upper) ? upper : 'INTL';
}

function sanitizeTargetCountry(raw: string): string {
  const upper = raw.trim().toUpperCase();
  if (upper === 'ALL' || !upper) return 'ALL';
  return VALID_COUNTRY_CODES.has(upper) ? upper : 'ALL';
}

function sanitizePlatform(raw: string): ClientPlatform {
  const lower = raw.trim().toLowerCase();
  if (lower === 'android') return 'android';
  return 'web';
}

function sanitizePlatformFilter(raw: string): PlatformFilter {
  const lower = raw.trim().toLowerCase();
  if (lower === 'web' || lower === 'android') return lower;
  return 'all';
}

function isAutoSearchEligiblePlatform(raw: unknown): boolean {
  if (typeof raw !== 'string') return false;
  const lower = raw.trim().toLowerCase();
  return lower === 'web' || lower === 'android';
}

function sanitizeRoomTitle(raw: string, fallback: string): string {
  const cleaned = raw.replace(/[\r\n\t<>]/g, ' ').trim().slice(0, 40);
  return cleaned.length >= 1 ? cleaned : fallback.slice(0, 40);
}

function generateId(prefix: string): string {
  const bytes = new Uint8Array(6);
  globalThis.crypto?.getRandomValues(bytes);
  const hex = Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join('');
  return `${prefix}_${hex || Date.now().toString(36)}`;
}

function generateRoomCode(): string {
  const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  const bytes = new Uint8Array(6);
  globalThis.crypto?.getRandomValues(bytes);
  return Array.from(bytes, (b) => chars[b % chars.length]).join('');
}

let firestoreClockOffsetMs: number | null = null;

export function getSynchronizedServerNowMs(localNowMs = Date.now()): number {
  if (firestoreClockOffsetMs !== null && Number.isFinite(firestoreClockOffsetMs)) {
    return localNowMs + firestoreClockOffsetMs;
  }
  return getEstimatedServerTimestampMs() + (localNowMs - Date.now());
}

function calibrateFirestoreClockFromCommit(ts: unknown, localInitiatedMs: number): void {
  const now = Date.now();
  if (now - localInitiatedMs > 15_000) return;
  if (ts && typeof ts === 'object' && 'toMillis' in ts && typeof (ts as Timestamp).toMillis === 'function') {
    const serverMs = (ts as Timestamp).toMillis();
    const midpointLocal = Math.round((localInitiatedMs + now) / 2);
    const offset = serverMs - midpointLocal;
    if (Number.isFinite(offset) && Math.abs(offset) < 24 * 60 * 60_000) {
      firestoreClockOffsetMs = offset;
    }
  }
}

export function extractNormalizedRoomCode(raw: string): string {
  const trimmed = raw.trim();
  if (!trimmed) return '';
  if (trimmed.startsWith('match_')) {
    return trimmed;
  }
  try {
    if (/^https?:\/\//i.test(trimmed) || trimmed.includes('room=')) {
      const parsed = /^https?:\/\//i.test(trimmed)
        ? new URL(trimmed)
        : new URL(`https://local.invalid/?${trimmed.replace(/^[/?]+/, '')}`);
      const roomParam = parsed.searchParams.get('room')?.trim();
      if (roomParam) {
        return roomParam.replace(/[^a-zA-Z0-9]/g, '').toUpperCase().slice(0, 8);
      }
    }
  } catch {
    // fallback to raw code extraction
  }
  return trimmed.replace(/[^a-zA-Z0-9]/g, '').toUpperCase().slice(0, 8);
}

function toMs(ts: unknown): number {
  if (ts && typeof ts === 'object' && 'toMillis' in ts && typeof (ts as Timestamp).toMillis === 'function') {
    return (ts as Timestamp).toMillis();
  }
  return getSynchronizedServerNowMs();
}

function mapMatchDocToSummary(d: FirestoreMatchDoc): OnlineRoomSummary {
  return {
    roomId: d.matchId,
    code: d.code,
    title: d.title,
    timeControlId: d.timeControlId,
    isPrivate: d.isPrivate,
    status: d.status,
    white: d.whiteUid
      ? {
          playerId: d.whiteUid,
          name: d.whiteName,
          country: d.whiteCountry,
          platform: d.whitePlatform,
          elo: d.whiteElo,
          connected: true,
        }
      : null,
    black: d.blackUid
      ? {
          playerId: d.blackUid,
          name: d.blackName,
          country: d.blackCountry,
          platform: d.blackPlatform,
          elo: d.blackElo,
          connected: true,
        }
      : null,
    spectatorCount: 0,
    moveCount: d.moveCount,
    createdAt: toMs(d.createdAt),
  };
}

export function mapMatchDocToRoomState(
  d: FirestoreMatchDoc,
  chat: OnlineRoomChatMessage[] = []
): OnlineRoomState {
  return {
    roomId: d.matchId,
    code: d.code,
    title: d.title,
    timeControlId: d.timeControlId,
    isPrivate: d.isPrivate,
    status: d.status,
    fen: d.fen,
    turn: d.turn,
    white: d.whiteUid
      ? {
          playerId: d.whiteUid,
          name: d.whiteName,
          country: d.whiteCountry,
          platform: d.whitePlatform,
          elo: d.whiteElo,
          connected: true,
        }
      : null,
    black: d.blackUid
      ? {
          playerId: d.blackUid,
          name: d.blackName,
          country: d.blackCountry,
          platform: d.blackPlatform,
          elo: d.blackElo,
          connected: true,
        }
      : null,
    whiteTimeMs: d.whiteTimeMs,
    blackTimeMs: d.blackTimeMs,
    lastClockSyncAt: toMs(d.updatedAt),
    lastMove:
      d.lastMoveFrom && d.lastMoveTo
        ? {
            from: d.lastMoveFrom,
            to: d.lastMoveTo,
            san: d.lastMoveSan,
            uci: `${d.lastMoveFrom}${d.lastMoveTo}`,
          }
        : null,
    moves: (d.movesSan ?? []).map((san, idx) => ({
      ply: idx + 1,
      san,
      uci: san,
      fen: d.fen,
      by: idx % 2 === 0 ? 'w' : 'b',
      timestamp: toMs(d.updatedAt),
    })),
    winner: d.winner === '' ? null : d.winner,
    endReason: (d.endReason || null) as OnlineGameEndReason | null,
    drawOfferBy: d.drawOfferBy === '' ? null : d.drawOfferBy,
    rematchVotes: { w: false, b: false },
    spectatorCount: 0,
    chat,
    eloDelta: null,
  };
}

function requireSignedInUid(expectedUid?: string): string {
  const currentUid = auth.currentUser?.uid ?? '';
  if (!currentUid) {
    throw new Error('unauthenticated: Sign in required to create or join live match rooms.');
  }
  if (expectedUid && expectedUid !== currentUid) {
    throw new Error('permission-denied: Authenticated user mismatch.');
  }
  return currentUid;
}

const SERVER_READ_TIMEOUT_MS = 4500;

async function raceWithTimeout<T>(promise: Promise<T>, timeoutMs: number): Promise<T> {
  let timer: ReturnType<typeof globalThis.setTimeout> | null = null;
  try {
    return await Promise.race([
      promise,
      new Promise<never>((_, reject) => {
        timer = globalThis.setTimeout(() => {
          reject(createCodedCloudError('deadline-exceeded', `Firestore read timed out after ${timeoutMs}ms`));
        }, timeoutMs);
      }),
    ]);
  } finally {
    if (timer !== null) {
      globalThis.clearTimeout(timer);
    }
  }
}

async function getDocPreferServer<T>(ref: DocumentReference<T>) {
  if (typeof navigator !== 'undefined' && navigator.onLine === false) {
    return await getDoc(ref);
  }
  try {
    const snap = await raceWithTimeout(getDocFromServer(ref), SERVER_READ_TIMEOUT_MS);
    markFirestoreHealthy();
    return snap;
  } catch (err) {
    const details = extractCloudErrorDetails(err);
    if (details.code === 'permission-denied' || details.code === 'not-found') {
      throw err;
    }
    return await getDoc(ref);
  }
}

async function getDocsPreferServer<T>(q: Query<T>) {
  if (typeof navigator !== 'undefined' && navigator.onLine === false) {
    return await getDocs(q);
  }
  try {
    const snap = await raceWithTimeout(getDocsFromServer(q), SERVER_READ_TIMEOUT_MS);
    markFirestoreHealthy();
    return snap;
  } catch (err) {
    const details = extractCloudErrorDetails(err);
    if (details.code === 'permission-denied') {
      throw err;
    }
    return await getDocs(q);
  }
}

async function fetchAuthoritativeElo(uid: string): Promise<number> {
  let timeoutId: ReturnType<typeof globalThis.setTimeout> | null = null;
  try {
    const timedOut = Symbol('elo_timeout');
    const snapOrTimeout = await Promise.race([
      getDocPreferServer(doc(getDb(), 'rankings', uid)),
      new Promise<symbol>((resolve) => {
        timeoutId = globalThis.setTimeout(() => resolve(timedOut), 2500);
      }),
    ]);
    if (typeof snapOrTimeout !== 'symbol' && snapOrTimeout.exists()) {
      const rawElo = Number((snapOrTimeout.data() as Record<string, unknown>).elo);
      if (Number.isFinite(rawElo) && rawElo >= 400 && rawElo <= 3500) {
        return Math.round(rawElo);
      }
    }
  } catch {
    // Fallback to default starting Elo if ranking profile is not created yet
  } finally {
    if (timeoutId !== null) {
      globalThis.clearTimeout(timeoutId);
    }
  }
  return 1200;
}

export async function ensureCloudRankingProfile(
  playerIdentity: { uid: string; displayName?: string | null },
  displayNameRaw: string,
  countryRaw: string,
  platformRaw: ClientPlatform
): Promise<OnlinePlayerProfile> {
  const uid = requireSignedInUid(playerIdentity.uid);
  const path = `rankings/${uid}`;
  const displayName = sanitizeDisplayName(displayNameRaw || playerIdentity.displayName || 'Player');
  const country = sanitizeCountry(countryRaw);
  const platform = sanitizePlatform(platformRaw);

  return withFirestoreRetry(OperationType.WRITE, path, async () => {
    const ref = doc(getDb(), 'rankings', uid);
    const snap = await getDoc(ref);
    if (!snap.exists()) {
      await setDoc(ref, {
        uid,
        displayName,
        country,
        platform,
        elo: 1200,
        bestElo: 1200,
        wins: 0,
        losses: 0,
        draws: 0,
        gamesPlayed: 0,
        streak: 0,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
      return {
        playerId: playerIdentity.uid,
        name: displayName,
        country,
        platform,
        elo: 1200,
        bestElo: 1200,
        wins: 0,
        losses: 0,
        draws: 0,
        gamesPlayed: 0,
        streak: 0,
        updatedAt: Date.now(),
      };
    }

    const data = snap.data() as Record<string, unknown>;
    if (
      data.displayName !== displayName ||
      data.country !== country ||
      data.platform !== platform
    ) {
      await updateDoc(ref, {
        displayName,
        country,
        platform,
        updatedAt: serverTimestamp(),
      });
    }

    return {
      playerId: playerIdentity.uid,
      name: displayName,
      country,
      platform,
      elo: Number(data.elo ?? 1200),
      bestElo: Number(data.bestElo ?? 1200),
      wins: Number(data.wins ?? 0),
      losses: Number(data.losses ?? 0),
      draws: Number(data.draws ?? 0),
      gamesPlayed: Number(data.gamesPlayed ?? 0),
      streak: Number(data.streak ?? 0),
      updatedAt: toMs(data.updatedAt),
    };
  });
}

export interface CloudErrorDetails {
  code: string;
  message: string;
  operationType?: string;
  path?: string | null;
  httpStatus?: number;
  isTimeout: boolean;
  isQuota: boolean;
  isAuth: boolean;
  isSdkAssertion: boolean;
  isRetryable: boolean;
}

export function extractCloudErrorDetails(err: unknown): CloudErrorDetails {
  const rawMessage = err instanceof Error ? err.message : String(err ?? '');
  let message = rawMessage;
  let code =
    err && typeof err === 'object' && 'code' in err && typeof (err as { code?: unknown }).code === 'string'
      ? (err as { code: string }).code
      : '';
  const httpStatus =
    err &&
    typeof err === 'object' &&
    'httpStatus' in err &&
    typeof (err as { httpStatus?: unknown }).httpStatus === 'number'
      ? (err as { httpStatus: number }).httpStatus
      : undefined;
  let operationType: string | undefined;
  let path: string | null | undefined;

  if (rawMessage.trim().startsWith('{')) {
    try {
      const parsed = JSON.parse(rawMessage) as {
        error?: unknown;
        operationType?: unknown;
        path?: unknown;
      };
      if (typeof parsed.error === 'string' && parsed.error.trim()) {
        message = parsed.error.trim();
      }
      if (typeof parsed.operationType === 'string') {
        operationType = parsed.operationType;
      }
      if (typeof parsed.path === 'string' || parsed.path === null) {
        path = parsed.path;
      }
    } catch {
      // keep raw message
    }
  }

  if (!code) {
    const bracketCode = message.match(/\[([a-z0-9_-]+(?:\/[a-z0-9_-]+)?)\]/i)?.[1];
    if (bracketCode) {
      code = bracketCode;
    } else if (/unavailable/i.test(message)) {
      code = 'unavailable';
    } else if (/deadline-exceeded/i.test(message)) {
      code = 'deadline-exceeded';
    } else if (/permission-denied|insufficient permissions/i.test(message)) {
      code = 'permission-denied';
    } else if (/unauthenticated/i.test(message)) {
      code = 'unauthenticated';
    } else if (/aborted/i.test(message)) {
      code = 'aborted';
    } else if (/internal/i.test(message)) {
      code = 'internal';
    }
  }

  const lower = `${code} ${message}`.toLowerCase();
  const isSdkAssertion =
    isFirestoreInternalAssertionError(err) ||
    lower.includes('internal assertion failed') ||
    lower.includes('unexpected state');
  const isQuota = lower.includes('quota exceeded');
  const isTimeout =
    code === 'deadline-exceeded' ||
    lower.includes('timeout') ||
    lower.includes('timed out') ||
    httpStatus === 408 ||
    httpStatus === 504;
  const isAuth =
    code === 'permission-denied' ||
    code === 'unauthenticated' ||
    code === 'FIREBASE_TOKEN_MISSING' ||
    code === 'FIREBASE_TOKEN_INVALID' ||
    code === 'NOT_YOUR_TURN' ||
    lower.includes('permission-denied') ||
    lower.includes('unauthenticated') ||
    lower.includes('missing or insufficient permissions');

  const nonRetryableChess =
    code === 'CHESS_NOT_YOUR_TURN' ||
    code === 'NOT_YOUR_TURN' ||
    code === 'ILLEGAL_MOVE' ||
    code === 'INVALID_COORDINATES' ||
    code === 'INVALID_FEN' ||
    code === 'INVALID_PARTICIPANTS' ||
    code === 'not-found';

  const isRetryable =
    !isSdkAssertion &&
    !isQuota &&
    !nonRetryableChess &&
    code !== 'permission-denied' &&
    (isTimeout ||
      code === 'unavailable' ||
      code === 'aborted' ||
      code === 'internal' ||
      code === 'unknown' ||
      code === 'resource-exhausted' ||
      code === 'AUTH_SERVICE_UNAVAILABLE' ||
      lower.includes('client is offline') ||
      lower.includes('network') ||
      lower.includes('failed to fetch') ||
      lower.includes('transport errored') ||
      (typeof httpStatus === 'number' && (httpStatus === 408 || httpStatus === 429 || httpStatus >= 500)));

  return {
    code,
    message,
    operationType,
    path,
    httpStatus,
    isTimeout,
    isQuota,
    isAuth,
    isSdkAssertion,
    isRetryable,
  };
}

function createCodedCloudError(code: string, message: string, httpStatus?: number): Error {
  const err = new Error(message) as Error & { code: string; httpStatus?: number };
  err.code = code;
  if (httpStatus !== undefined) {
    err.httpStatus = httpStatus;
  }
  return err;
}

function enrichErrorWithCode(error: unknown): unknown {
  if (error instanceof Error) {
    const code =
      'code' in error && typeof (error as { code?: unknown }).code === 'string'
        ? (error as { code: string }).code
        : '';
    if (code && !error.message.includes(code)) {
      const wrapped = new Error(`[${code}] ${error.message}`) as Error & { code?: string };
      wrapped.code = code;
      return wrapped;
    }
  }
  return error;
}

const FIRESTORE_RETRY_BACKOFF_MS = [350, 900, 1800] as const;

async function withFirestoreRetry<T>(
  operationType: OperationType,
  path: string,
  fn: () => Promise<T>,
  maxAttempts = 3
): Promise<T> {
  let lastError: unknown;
  for (let attempt = 1; attempt <= maxAttempts; attempt++) {
    try {
      const res = await fn();
      markFirestoreHealthy();
      return res;
    } catch (error) {
      lastError = error;
      const details = extractCloudErrorDetails(error);
      const canRecoverAssertion = details.isSdkAssertion && attempt < maxAttempts;
      if ((!details.isRetryable && !canRecoverAssertion) || attempt >= maxAttempts) {
        console.error('[FirestoreOp] Failed permanently:', {
          operationType,
          path,
          attempt,
          code: details.code || 'unknown',
          message: details.message,
        });
        handleFirestoreError(enrichErrorWithCode(error), operationType, path);
      }
      console.warn('[FirestoreOp] Transient failure, retrying:', {
        operationType,
        path,
        attempt,
        code: details.code || 'unknown',
        message: details.message,
      });
      if (details.isSdkAssertion) {
        markFirestoreInstancePoisoned(getDb());
        await resetFirestoreInstance().catch(() => undefined);
      } else if (details.isAuth && auth.currentUser) {
        await getFirebaseIdToken(true).catch(() => null);
      } else if (details.code === 'unavailable' || details.message.toLowerCase().includes('offline')) {
        await enableNetwork(getDb()).catch(() => undefined);
      }
      const baseDelay = details.isSdkAssertion
        ? 250
        : FIRESTORE_RETRY_BACKOFF_MS[Math.min(attempt - 1, FIRESTORE_RETRY_BACKOFF_MS.length - 1)];
      await delayMs(baseDelay + Math.round(Math.random() * 180));
    }
  }
  handleFirestoreError(enrichErrorWithCode(lastError), operationType, path);
}

export async function prewarmMatchConnection(
  externalServerUrl?: string,
  externalServerId?: string
): Promise<void> {
  await Promise.all([
    auth.currentUser ? getFirebaseIdToken(false).catch(() => null) : Promise.resolve(null),
    getAppCheckHeaderToken().catch(() => null),
    testFirestoreConnection(false).catch(() => false),
    prewarmAuthorizedBackendSession(externalServerUrl, externalServerId).catch(() => null),
  ]);
}

function reportSnapshotError(
  error: unknown,
  operationType: OperationType,
  path: string,
  onError?: (err: Error) => void
): void {
  try {
    handleFirestoreError(enrichErrorWithCode(error), operationType, path);
  } catch (structuredErr) {
    if (onError) {
      onError(structuredErr instanceof Error ? structuredErr : new Error(String(structuredErr)));
      return;
    }
    throw structuredErr;
  }
}

export interface SnapshotSyncCallbacks {
  onReconnecting?: (attempt: number, details: CloudErrorDetails) => void;
  onRecovered?: () => void;
}

const SNAPSHOT_RETRY_BACKOFF_MS = [650, 1400, 2800, 4800] as const;

function subscribeResilientSnapshot(
  operationType: OperationType,
  path: string,
  attach: (onErrorCb: (error: unknown) => void, onDataTick: () => void) => Unsubscribe,
  onError?: (err: Error) => void,
  syncCallbacks?: SnapshotSyncCallbacks,
  maxTransientRetries = 4
): Unsubscribe {
  let disposed = false;
  let retryAttempt = 0;
  let wasReconnecting = false;
  let activeUnsub: Unsubscribe | null = null;
  let attachedDb: Firestore | null = null;
  let retryTimer: ReturnType<typeof globalThis.setTimeout> | null = null;
  let onlineHandler: (() => void) | null = null;
  let visibilityHandler: (() => void) | null = null;

  const clearRecoveryHooks = () => {
    if (retryTimer !== null) {
      globalThis.clearTimeout(retryTimer);
      retryTimer = null;
    }
    if (onlineHandler && typeof window !== 'undefined') {
      window.removeEventListener('online', onlineHandler);
      onlineHandler = null;
    }
    if (visibilityHandler && typeof document !== 'undefined') {
      document.removeEventListener('visibilitychange', visibilityHandler);
      visibilityHandler = null;
    }
  };

  const cleanupCurrentListener = () => {
    const unsubToCall = activeUnsub;
    const dbForListener = attachedDb;
    activeUnsub = null;
    attachedDb = null;
    if (unsubToCall && dbForListener && !isFirestoreInstancePoisoned(dbForListener)) {
      try {
        unsubToCall();
      } catch {
        // ignore unsubscribe cleanup issues
      }
    }
  };

  const registerWakeListeners = (trigger: () => void) => {
    if (typeof window !== 'undefined') {
      onlineHandler = trigger;
      window.addEventListener('online', onlineHandler, { once: true });
    }
    if (typeof document !== 'undefined') {
      visibilityHandler = () => {
        if (document.visibilityState !== 'hidden') {
          trigger();
        }
      };
      document.addEventListener('visibilitychange', visibilityHandler);
    }
  };

  const subscribeOnce = () => {
    if (disposed) return;
    cleanupCurrentListener();
    clearRecoveryHooks();

    const currentDb = getDb();
    if (isFirestoreInstancePoisoned(currentDb)) {
      void resetFirestoreInstance().catch(() => undefined);
      return;
    }

    attachedDb = currentDb;
    const onErrorCb = (error: unknown) => {
      if (disposed) return;
      const failedDb = attachedDb ?? currentDb;
      const details = extractCloudErrorDetails(error);
      const isAssertion = details.isSdkAssertion || isFirestoreInternalAssertionError(error);
      if (isAssertion) {
        markFirestoreInstancePoisoned(failedDb);
      }
      cleanupCurrentListener();

      console.warn('[FirestoreListener] Snapshot error:', {
        operationType,
        path,
        attempt: retryAttempt,
        code: details.code || 'unknown',
        isRetryable: details.isRetryable,
        isAssertion,
        message: details.message,
      });

      if (isAssertion && retryAttempt < maxTransientRetries) {
        retryAttempt += 1;
        wasReconnecting = true;
        syncCallbacks?.onReconnecting?.(retryAttempt, details);

        void resetFirestoreInstance()
          .then((nextDb) => {
            if (disposed || activeUnsub) return;
            if (nextDb !== failedDb && !isFirestoreInstancePoisoned(nextDb)) {
              clearRecoveryHooks();
              retryAttempt = 0;
              subscribeOnce();
              return;
            }
            const fallbackDelay = 1500 + retryAttempt * 600;
            const triggerRetry = () => {
              if (disposed) return;
              clearRecoveryHooks();
              subscribeOnce();
            };
            retryTimer = globalThis.setTimeout(triggerRetry, fallbackDelay);
            registerWakeListeners(triggerRetry);
          })
          .catch(() => undefined);
        return;
      }

      if (details.isRetryable && retryAttempt < maxTransientRetries) {
        retryAttempt += 1;
        wasReconnecting = true;
        syncCallbacks?.onReconnecting?.(retryAttempt, details);

        if (details.isAuth && auth.currentUser) {
          void getFirebaseIdToken(true).catch(() => null);
        } else if (details.code === 'unavailable' || details.isTimeout) {
          void testFirestoreConnection(false).catch(() => false);
        }

        const baseDelay =
          SNAPSHOT_RETRY_BACKOFF_MS[Math.min(retryAttempt - 1, SNAPSHOT_RETRY_BACKOFF_MS.length - 1)];
        const delay = baseDelay + Math.round(Math.random() * 280);
        const triggerRetry = () => {
          if (disposed) return;
          clearRecoveryHooks();
          subscribeOnce();
        };
        retryTimer = globalThis.setTimeout(triggerRetry, delay);
        registerWakeListeners(triggerRetry);
        return;
      }

      // Retries exhausted or non-retryable failure -> report structured error AND auto-reattach on online/visible
      reportSnapshotError(error, operationType, path, onError);
      if (details.isRetryable || isAssertion) {
        registerWakeListeners(() => {
          if (disposed) return;
          retryAttempt = 0;
          subscribeOnce();
        });
      }
    };

    try {
      activeUnsub = attach(onErrorCb, () => {
        if (disposed) return;
        retryAttempt = 0;
        markFirestoreHealthy();
        if (wasReconnecting) {
          wasReconnecting = false;
          syncCallbacks?.onRecovered?.();
        }
      });
    } catch (err) {
      activeUnsub = null;
      attachedDb = null;
      onErrorCb(err);
    }
  };

  const unsubReset = subscribeFirestoreReset(() => {
    if (disposed) return;
    clearRecoveryHooks();
    retryAttempt = 0;
    subscribeOnce();
  });

  subscribeOnce();

  return () => {
    disposed = true;
    unsubReset();
    clearRecoveryHooks();
    cleanupCurrentListener();
  };
}

export function subscribeCloudLeaderboard(
  onData: (profiles: OnlinePlayerProfile[]) => void,
  onError?: (err: Error) => void,
  syncCallbacks?: SnapshotSyncCallbacks
): Unsubscribe {
  const path = 'rankings';
  return subscribeResilientSnapshot(
    OperationType.LIST,
    path,
    (onErr, onTick) => {
      const q = query(
        collection(getDb(), path),
        where('elo', '>=', 400),
        orderBy('elo', 'desc'),
        limit(50)
      );
      return onSnapshot(
        q,
        (snapshot) => {
          onTick();
          const list: OnlinePlayerProfile[] = snapshot.docs.map((d) => {
            const raw = d.data() as Record<string, unknown>;
            return {
              playerId: String(raw.uid ?? d.id),
              name: String(raw.displayName ?? 'Player'),
              country: String(raw.country ?? 'INTL'),
              platform: sanitizePlatform(String(raw.platform ?? 'web')),
              elo: Number(raw.elo ?? 1200),
              bestElo: Number(raw.bestElo ?? 1200),
              wins: Number(raw.wins ?? 0),
              losses: Number(raw.losses ?? 0),
              draws: Number(raw.draws ?? 0),
              gamesPlayed: Number(raw.gamesPlayed ?? 0),
              streak: Number(raw.streak ?? 0),
              updatedAt: toMs(raw.updatedAt),
            };
          });
          onData(list);
        },
        onErr
      );
    },
    onError,
    syncCallbacks
  );
}

function mapQueueTicketDoc(id: string, raw: Record<string, unknown>): CloudQueueTicket {
  const rawPlatform = String(raw.platform ?? 'web');
  return {
    uid: String(raw.uid ?? id),
    displayName: String(raw.displayName ?? 'Player'),
    country: String(raw.country ?? 'INTL'),
    platform: sanitizePlatform(rawPlatform),
    isAutoSearchEligible: isAutoSearchEligiblePlatform(rawPlatform),
    elo: Number(raw.elo ?? 1200),
    timeControlId: (raw.timeControlId as OnlineTimeControlId) ?? '5+0',
    targetPlatform: sanitizePlatformFilter(String(raw.targetPlatform ?? 'all')),
    targetCountry: String(raw.targetCountry ?? 'ALL'),
    status: raw.status === 'matched' ? 'matched' : 'searching',
    matchedMatchId: String(raw.matchedMatchId ?? ''),
    matchedByUid: String(raw.matchedByUid ?? ''),
    updatedAtMs: toMs(raw.updatedAt),
  };
}

export function subscribeCloudQueue(
  onData: (tickets: CloudQueueTicket[]) => void,
  onError?: (err: Error) => void,
  selfUid?: string,
  syncCallbacks?: SnapshotSyncCallbacks
): Unsubscribe {
  const path = 'matchmakingQueue';
  const activeSelfUid = auth.currentUser?.uid || '';
  if (!activeSelfUid || (selfUid && selfUid !== activeSelfUid)) {
    onData([]);
    return () => undefined;
  }
  let searchingTickets: CloudQueueTicket[] = [];
  let selfTicket: CloudQueueTicket | null = null;

  const emitMerged = () => {
    const merged = new Map<string, CloudQueueTicket>();
    for (const t of searchingTickets) {
      merged.set(t.uid, t);
    }
    if (selfTicket) {
      merged.set(selfTicket.uid, selfTicket);
    } else if (activeSelfUid) {
      merged.delete(activeSelfUid);
    }
    onData(Array.from(merged.values()));
  };

  const unsubList = subscribeResilientSnapshot(
    OperationType.LIST,
    path,
    (onErr, onTick) => {
      const q = query(
        collection(getDb(), path),
        where('status', '==', 'searching'),
        limit(120)
      );
      return onSnapshot(
        q,
        (snapshot) => {
          onTick();
          searchingTickets = snapshot.docs.map((d) =>
            mapQueueTicketDoc(d.id, d.data() as Record<string, unknown>)
          );
          emitMerged();
        },
        onErr
      );
    },
    onError,
    syncCallbacks
  );

  const unsubSelf = activeSelfUid
    ? subscribeResilientSnapshot(
        OperationType.GET,
        `${path}/${activeSelfUid}`,
        (onErr, onTick) =>
          onSnapshot(
            doc(getDb(), path, activeSelfUid),
            { includeMetadataChanges: true },
            (snap) => {
              onTick();
              selfTicket = snap.exists()
                ? mapQueueTicketDoc(snap.id, snap.data() as Record<string, unknown>)
                : null;
              emitMerged();
            },
            onErr
          ),
        onError,
        syncCallbacks
      )
    : () => undefined;

  return () => {
    unsubList();
    unsubSelf();
  };
}

export function subscribeCloudPublicMatches(
  onData: (rooms: OnlineRoomSummary[]) => void,
  onError?: (err: Error) => void,
  syncCallbacks?: SnapshotSyncCallbacks
): Unsubscribe {
  const path = 'matches';
  return subscribeResilientSnapshot(
    OperationType.LIST,
    path,
    (onErr, onTick) => {
      const q = query(
        collection(getDb(), path),
        where('isPrivate', '==', false),
        limit(120)
      );
      return onSnapshot(
        q,
        (snapshot) => {
          onTick();
          const list = snapshot.docs
            .map((d) => mapMatchDocToSummary(d.data() as FirestoreMatchDoc))
            .filter((r) => r.status !== 'finished')
            .sort((a, b) => b.createdAt - a.createdAt);
          onData(list);
        },
        onErr
      );
    },
    onError,
    syncCallbacks
  );
}

export async function fetchCloudMatchSnapshot(matchId: string): Promise<FirestoreMatchDoc | null> {
  const path = `matches/${matchId}`;
  return withFirestoreRetry(OperationType.GET, path, async () => {
    const snap = await getDocFromServer(doc(getDb(), 'matches', matchId));
    return snap.exists() ? (snap.data() as FirestoreMatchDoc) : null;
  });
}

export function subscribeCloudMatch(
  matchId: string,
  onData: (match: FirestoreMatchDoc | null) => void,
  onError?: (err: Error) => void,
  syncCallbacks?: SnapshotSyncCallbacks
): Unsubscribe {
  const path = `matches/${matchId}`;
  return subscribeResilientSnapshot(
    OperationType.GET,
    path,
    (onErr, onTick) =>
      onSnapshot(
        doc(getDb(), 'matches', matchId),
        { includeMetadataChanges: true },
        (snap) => {
          if (!snap.exists()) {
            // Do not falsely tear down an active room from an unhydrated local cache miss
            if (snap.metadata.fromCache) {
              return;
            }
            onTick();
            onData(null);
            return;
          }
          if (!snap.metadata.fromCache) {
            onTick();
          }
          onData(snap.data() as FirestoreMatchDoc);
        },
        onErr
      ),
    onError,
    syncCallbacks,
    5
  );
}

export function subscribeCloudMatchChat(
  matchId: string,
  onData: (messages: OnlineRoomChatMessage[]) => void,
  onError?: (err: Error) => void,
  syncCallbacks?: SnapshotSyncCallbacks
): Unsubscribe {
  const path = `matches/${matchId}/chat`;
  return subscribeResilientSnapshot(
    OperationType.LIST,
    path,
    (onErr, onTick) => {
      const q = query(collection(getDb(), 'matches', matchId, 'chat'), orderBy('createdAt', 'asc'), limit(60));
      return onSnapshot(
        q,
        (snap) => {
          onTick();
          const msgs: OnlineRoomChatMessage[] = snap.docs.map((d) => {
            const raw = d.data() as Record<string, unknown>;
            return {
              id: d.id,
              playerId: String(raw.uid ?? ''),
              name: String(raw.name ?? 'Player'),
              country: String(raw.country ?? 'INTL'),
              text: String(raw.text ?? ''),
              timestamp: toMs(raw.createdAt),
            };
          });
          onData(msgs);
        },
        onErr
      );
    },
    onError,
    syncCallbacks
  );
}

export type CloudJoinFailureReason =
  | 'not_found'
  | 'room_full_or_started'
  | 'room_finished'
  | 'private_restricted';

export interface CloudJoinRoomResult {
  matchId: string | null;
  reason?: CloudJoinFailureReason;
}

export async function claimQueueCandidateAtomically(
  selfProfile: OnlinePlayerProfile,
  candidate: CloudQueueTicket
): Promise<string | null> {
  const selfUid = requireSignedInUid(selfProfile.playerId);
  if (!candidate.uid || candidate.uid === selfUid) {
    return null;
  }

  const initialFen = new Chess().fen();
  let createdMatchId: string | null = null;
  const writeStartedAt = Date.now();

  try {
    const resolvedMatchId = await withFirestoreRetry(
      OperationType.WRITE,
      `matchmakingQueue/${candidate.uid}`,
      async () => {
        const currentDb = getDb();
        const selfTicketRef = doc(currentDb, 'matchmakingQueue', selfUid);
        const candTicketRef = doc(currentDb, 'matchmakingQueue', candidate.uid);
        const selfRankRef = doc(currentDb, 'rankings', selfUid);
        const candRankRef = doc(currentDb, 'rankings', candidate.uid);

        return runTransaction(currentDb, async (tx) => {
          const [selfSnap, candSnap, selfRankSnap, candRankSnap] = await Promise.all([
            tx.get(selfTicketRef),
            tx.get(candTicketRef),
            tx.get(selfRankRef),
            tx.get(candRankRef),
          ]);

          if (selfSnap.exists()) {
            const selfData = selfSnap.data() as Record<string, unknown>;
            if (selfData.status === 'matched' && typeof selfData.matchedMatchId === 'string' && selfData.matchedMatchId) {
              return selfData.matchedMatchId;
            }
          }

          if (!candSnap.exists()) {
            return null;
          }

          const candData = candSnap.data() as Record<string, unknown>;
          if (candData.status !== 'searching') {
            return null;
          }

          const rawSelfElo = selfRankSnap.exists()
            ? Number((selfRankSnap.data() as Record<string, unknown>).elo)
            : 1200;
          const selfElo =
            Number.isFinite(rawSelfElo) && rawSelfElo >= 400 && rawSelfElo <= 3500
              ? Math.round(rawSelfElo)
              : 1200;

          const rawCandElo = candRankSnap.exists()
            ? Number((candRankSnap.data() as Record<string, unknown>).elo)
            : Number(candData.elo ?? candidate.elo ?? 1200);
          const candElo =
            Number.isFinite(rawCandElo) && rawCandElo >= 400 && rawCandElo <= 3500
              ? Math.round(rawCandElo)
              : 1200;

          const candTimeControlRaw = String(candData.timeControlId ?? candidate.timeControlId ?? '5+0') as OnlineTimeControlId;
          const timeControlId: OnlineTimeControlId =
            candTimeControlRaw in ONLINE_TIME_CONTROLS ? candTimeControlRaw : '5+0';
          const tc = ONLINE_TIME_CONTROLS[timeControlId] ?? ONLINE_TIME_CONTROLS['5+0'];

          const matchId = generateId('match');
          const matchRef = doc(currentDb, 'matches', matchId);
          const selfIsWhite = Math.random() < 0.5;

          const selfSeat = {
            uid: selfUid,
            name: sanitizeDisplayName(selfProfile.name),
            country: sanitizeCountry(selfProfile.country),
            platform: sanitizePlatform(selfProfile.platform),
            elo: selfElo,
          };
          const candSeat = {
            uid: candidate.uid,
            name: sanitizeDisplayName(String(candData.displayName ?? candidate.displayName)),
            country: sanitizeCountry(String(candData.country ?? candidate.country)),
            platform: sanitizePlatform(String(candData.platform ?? candidate.platform)),
            elo: candElo,
          };

          const white = selfIsWhite ? selfSeat : candSeat;
          const black = selfIsWhite ? candSeat : selfSeat;

          tx.set(matchRef, {
            matchId,
            code: generateRoomCode(),
            title: sanitizeRoomTitle(`${white.name} vs ${black.name}`, 'Cloud Match'),
            timeControlId,
            isPrivate: false,
            status: 'playing',
            createdByUid: selfUid,
            whiteUid: white.uid,
            whiteName: white.name,
            whiteCountry: white.country,
            whitePlatform: white.platform,
            whiteElo: white.elo,
            blackUid: black.uid,
            blackName: black.name,
            blackCountry: black.country,
            blackPlatform: black.platform,
            blackElo: black.elo,
            fen: initialFen,
            turn: 'w',
            whiteTimeMs: tc.initialMs,
            blackTimeMs: tc.initialMs,
            lastMoveFrom: '',
            lastMoveTo: '',
            lastMoveSan: '',
            moveCount: 0,
            movesSan: [],
            winner: '',
            endReason: '',
            drawOfferBy: '',
            createdAt: serverTimestamp(),
            updatedAt: serverTimestamp(),
          });

          tx.update(candTicketRef, {
            status: 'matched',
            matchedMatchId: matchId,
            matchedByUid: selfUid,
            updatedAt: serverTimestamp(),
          });

          if (selfSnap.exists()) {
            tx.delete(selfTicketRef);
          }

          createdMatchId = matchId;
          return matchId;
        });
      },
      2
    );

    if (resolvedMatchId) {
      if (createdMatchId === resolvedMatchId) {
        void getDocFromServer(doc(getDb(), 'matches', resolvedMatchId))
          .then((snap) => {
            if (snap.exists()) {
              calibrateFirestoreClockFromCommit(snap.data().updatedAt, writeStartedAt);
            }
          })
          .catch(() => undefined);
      }
      await deleteDoc(doc(getDb(), 'matchmakingQueue', selfUid)).catch(() => undefined);
    }

    return resolvedMatchId;
  } catch (err) {
    const details = extractCloudErrorDetails(err);
    if (details.code === 'permission-denied' || details.code === 'not-found' || details.code === 'aborted') {
      try {
        const selfTicketRef = doc(getDb(), 'matchmakingQueue', selfUid);
        const selfSnap = await getDocPreferServer(selfTicketRef);
        if (selfSnap.exists()) {
          const selfData = selfSnap.data() as Record<string, unknown>;
          if (selfData.status === 'matched' && typeof selfData.matchedMatchId === 'string' && selfData.matchedMatchId) {
            await deleteDoc(selfTicketRef).catch(() => undefined);
            return selfData.matchedMatchId;
          }
        }
      } catch {
        // Ignore check failure and allow next sweep to pick up any available peer
      }
      return null;
    }
    throw err;
  }
}

const QUEUE_STALE_MS = 3 * 60_000;

export function findBestCloudQueueCandidate(
  selfUid: string,
  selfCountryRaw: string,
  selfPlatformRaw: ClientPlatform,
  selfElo: number,
  timeControlId: OnlineTimeControlId,
  targetPlatformRaw: PlatformFilter,
  targetCountryRaw: string,
  tickets: CloudQueueTicket[],
  elapsedWaitMs = 0,
  referenceServerNowMs?: number
): CloudQueueTicket | null {
  const now =
    typeof referenceServerNowMs === 'number' && Number.isFinite(referenceServerNowMs)
      ? referenceServerNowMs
      : getSynchronizedServerNowMs();
  const targetCountry = sanitizeTargetCountry(targetCountryRaw);
  const myCountry = sanitizeCountry(selfCountryRaw);
  const myPlatform = sanitizePlatform(selfPlatformRaw);
  const targetPlatform = sanitizePlatformFilter(targetPlatformRaw);
  if (!VALID_PLATFORMS.has(myPlatform)) return null;

  const relaxFilters = elapsedWaitMs >= 15_000;
  const relaxTimeControl = elapsedWaitMs >= 30_000;

  const eligible = tickets
    .filter((cand) => {
      if (cand.uid === selfUid || cand.status !== 'searching') return false;
      if (!cand.isAutoSearchEligible || !VALID_PLATFORMS.has(cand.platform)) return false;
      if (Math.abs(now - cand.updatedAtMs) > QUEUE_STALE_MS) return false;

      if (!relaxTimeControl && cand.timeControlId !== timeControlId) return false;

      if (!relaxFilters) {
        const selfAllowsCandPlat = targetPlatform === 'all' || targetPlatform === cand.platform;
        const candAllowsSelfPlat = cand.targetPlatform === 'all' || cand.targetPlatform === myPlatform;
        if (!selfAllowsCandPlat || !candAllowsSelfPlat) return false;

        const selfAllowsCandCountry = targetCountry === 'ALL' || targetCountry === cand.country;
        const candAllowsSelfCountry = cand.targetCountry === 'ALL' || cand.targetCountry === myCountry;
        if (!selfAllowsCandCountry || !candAllowsSelfCountry) return false;
      }

      return true;
    })
    .sort((a, b) => {
      const sameTcA = a.timeControlId === timeControlId ? 0 : 1;
      const sameTcB = b.timeControlId === timeControlId ? 0 : 1;
      if (sameTcA !== sameTcB) return sameTcA - sameTcB;
      const eloDiffA = Math.abs(a.elo - selfElo);
      const eloDiffB = Math.abs(b.elo - selfElo);
      if (eloDiffA !== eloDiffB) return eloDiffA - eloDiffB;
      return b.updatedAtMs - a.updatedAtMs;
    });

  return eligible[0] ?? null;
}

export function findBestWaitingCloudRoom(
  selfUid: string,
  timeControlId: OnlineTimeControlId,
  targetPlatformRaw: PlatformFilter,
  targetCountryRaw: string,
  openRooms: OnlineRoomSummary[],
  elapsedWaitMs = 0,
  referenceServerNowMs?: number
): OnlineRoomSummary | null {
  const now =
    typeof referenceServerNowMs === 'number' && Number.isFinite(referenceServerNowMs)
      ? referenceServerNowMs
      : getSynchronizedServerNowMs();
  const targetCountry = sanitizeTargetCountry(targetCountryRaw);
  const targetPlatform = sanitizePlatformFilter(targetPlatformRaw);
  const relaxFilters = elapsedWaitMs >= 15_000;
  const relaxTimeControl = elapsedWaitMs >= 30_000;

  const eligible = openRooms
    .filter((room) => {
      if (room.isPrivate || room.status !== 'waiting') return false;
      if (room.white?.playerId === selfUid || room.black?.playerId === selfUid) return false;
      if (room.white && room.black) return false;
      if (Math.abs(now - room.createdAt) > 15 * 60_000) return false;
      if (!relaxTimeControl && room.timeControlId !== timeControlId) return false;

      const host = room.white ?? room.black;
      if (!host || !VALID_PLATFORMS.has(host.platform)) return false;

      if (!relaxFilters) {
        if (targetPlatform !== 'all' && host.platform !== targetPlatform) return false;
        if (targetCountry !== 'ALL' && host.country !== targetCountry) return false;
      }

      return true;
    })
    .sort((a, b) => b.createdAt - a.createdAt);

  return eligible[0] ?? null;
}

export async function startCloudQueueSearch(
  selfProfile: OnlinePlayerProfile,
  timeControlId: OnlineTimeControlId,
  targetPlatformRaw: PlatformFilter,
  targetCountryRaw: string
): Promise<{ matchedMatchId: string | null }> {
  const selfUid = requireSignedInUid(selfProfile.playerId);
  const authoritativeElo = await fetchAuthoritativeElo(selfUid);
  const myPlatform = sanitizePlatform(selfProfile.platform);
  const targetPlatform = sanitizePlatformFilter(targetPlatformRaw);
  const verifiedSelfProfile: OnlinePlayerProfile = {
    ...selfProfile,
    playerId: selfUid,
    platform: myPlatform,
    elo: authoritativeElo,
  };
  const targetCountry = sanitizeTargetCountry(targetCountryRaw);
  const myCountry = sanitizeCountry(verifiedSelfProfile.country);
  const myName = sanitizeDisplayName(verifiedSelfProfile.name);

  // 1. Check active queue entries on server for compatible cross-platform players
  try {
    const queueSnap = await getDocsPreferServer(
      query(collection(getDb(), 'matchmakingQueue'), where('status', '==', 'searching'), limit(120))
    );
    const tickets: CloudQueueTicket[] = queueSnap.docs.map((d) =>
      mapQueueTicketDoc(d.id, d.data() as Record<string, unknown>)
    );

    const cand = findBestCloudQueueCandidate(
      verifiedSelfProfile.playerId,
      myCountry,
      myPlatform,
      verifiedSelfProfile.elo,
      timeControlId,
      targetPlatform,
      targetCountry,
      tickets,
      0
    );
    if (cand) {
      const matchId = await claimQueueCandidateAtomically(verifiedSelfProfile, cand);
      if (matchId) {
        return { matchedMatchId: matchId };
      }
    }
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, 'matchmakingQueue');
  }

  // 2. Check open public waiting matches on server
  try {
    const openSnap = await getDocsPreferServer(
      query(collection(getDb(), 'matches'), where('isPrivate', '==', false), limit(120))
    );
    const summaries = openSnap.docs.map((d) => mapMatchDocToSummary(d.data() as FirestoreMatchDoc));
    const waitingMatch = findBestWaitingCloudRoom(
      verifiedSelfProfile.playerId,
      timeControlId,
      targetPlatform,
      targetCountry,
      summaries,
      0
    );
    if (waitingMatch) {
      const targetSnap = openSnap.docs.find((d) => d.id === waitingMatch.roomId);
      if (targetSnap) {
        const joinRes = await joinCloudMatchDocument(
          targetSnap.data() as FirestoreMatchDoc,
          verifiedSelfProfile
        );
        if (joinRes.matchId) {
          return { matchedMatchId: joinRes.matchId };
        }
      }
    }
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, 'matches');
  }

  // 3. Atomically register or reset self ticket in global waiting queue (preserving any simultaneous match claim)
  const writeStartedAt = Date.now();
  try {
    const existingMatchedId = await withFirestoreRetry(
      OperationType.WRITE,
      `matchmakingQueue/${selfUid}`,
      async () => {
        const currentDb = getDb();
        const ticketRef = doc(currentDb, 'matchmakingQueue', selfUid);
        const rankingRef = doc(currentDb, 'rankings', selfUid);

        return runTransaction(currentDb, async (tx) => {
          const [existingSnap, rankSnap] = await Promise.all([
            tx.get(ticketRef),
            tx.get(rankingRef),
          ]);
          const liveEloRaw = rankSnap.exists()
            ? Number((rankSnap.data() as Record<string, unknown>).elo)
            : 1200;
          const liveElo =
            Number.isFinite(liveEloRaw) && liveEloRaw >= 400 && liveEloRaw <= 3500
              ? Math.round(liveEloRaw)
              : 1200;

          if (existingSnap.exists()) {
            const prev = existingSnap.data() as Record<string, unknown>;
            if (prev.status === 'matched' && typeof prev.matchedMatchId === 'string' && prev.matchedMatchId) {
              return prev.matchedMatchId;
            }
            tx.update(ticketRef, {
              displayName: myName,
              country: myCountry,
              platform: myPlatform,
              elo: liveElo,
              timeControlId,
              targetPlatform,
              targetCountry,
              status: 'searching',
              matchedMatchId: '',
              matchedByUid: '',
              updatedAt: serverTimestamp(),
            });
          } else {
            tx.set(ticketRef, {
              uid: selfUid,
              displayName: myName,
              country: myCountry,
              platform: myPlatform,
              elo: liveElo,
              timeControlId,
              targetPlatform,
              targetCountry,
              status: 'searching',
              matchedMatchId: '',
              matchedByUid: '',
              createdAt: serverTimestamp(),
              updatedAt: serverTimestamp(),
            });
          }
          return null;
        });
      }
    );

    const ticketRef = doc(getDb(), 'matchmakingQueue', selfUid);
    if (existingMatchedId) {
      await deleteDoc(ticketRef).catch(() => undefined);
      return { matchedMatchId: existingMatchedId };
    }

    void getDocFromServer(ticketRef)
      .then((snap) => {
        if (snap.exists()) {
          calibrateFirestoreClockFromCommit(snap.data().updatedAt, writeStartedAt);
        }
      })
      .catch(() => undefined);

    return { matchedMatchId: null };
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, `matchmakingQueue/${selfProfile.playerId}`);
  }
}

export async function touchCloudQueueTicket(uid: string): Promise<void> {
  const path = `matchmakingQueue/${uid}`;
  const writeStartedAt = Date.now();
  await withFirestoreRetry(OperationType.UPDATE, path, async () => {
    const currentDb = getDb();
    const ref = doc(currentDb, 'matchmakingQueue', uid);
    await runTransaction(currentDb, async (tx) => {
      const snap = await tx.get(ref);
      if (!snap.exists()) return;
      const data = snap.data() as Record<string, unknown>;
      if (data.status !== 'searching') return;
      tx.update(ref, {
        updatedAt: serverTimestamp(),
      });
    });
  });
  void getDocFromServer(doc(getDb(), 'matchmakingQueue', uid))
    .then((snap) => {
      if (snap.exists()) {
        calibrateFirestoreClockFromCommit(snap.data().updatedAt, writeStartedAt);
      }
    })
    .catch(() => undefined);
}

export async function cancelCloudQueueSearch(uid: string): Promise<void> {
  if (!uid) return;
  const path = `matchmakingQueue/${uid}`;
  await withFirestoreRetry(OperationType.DELETE, path, async () => {
    await deleteDoc(doc(getDb(), 'matchmakingQueue', uid));
  });
}

export async function createCloudRoom(
  selfProfile: OnlinePlayerProfile,
  titleRaw: string,
  timeControlId: OnlineTimeControlId,
  preferredSide: 'random' | 'w' | 'b',
  isPrivate: boolean
): Promise<{ matchId: string; initialDoc: FirestoreMatchDoc }> {
  const selfUid = requireSignedInUid(selfProfile.playerId);
  const authoritativeElo = await fetchAuthoritativeElo(selfUid);
  const tc = ONLINE_TIME_CONTROLS[timeControlId] ?? ONLINE_TIME_CONTROLS['5+0'];
  const side: 'w' | 'b' =
    preferredSide === 'w' || preferredSide === 'b'
      ? preferredSide
      : Math.random() < 0.5
      ? 'w'
      : 'b';
  const myName = sanitizeDisplayName(selfProfile.name);
  const myCountry = sanitizeCountry(selfProfile.country);
  const myPlatform = sanitizePlatform(selfProfile.platform);

  const matchId = generateId('match');
  const writeStartedAt = Date.now();
  const initialFen = new Chess().fen();
  const sanitizedTitle = sanitizeRoomTitle(titleRaw, myName);

  for (let codeAttempt = 0; codeAttempt < 4; codeAttempt++) {
    const code = generateRoomCode();
    try {
      if (codeAttempt > 0) {
        const existingCodeSnap = await getDocPreferServer(doc(getDb(), 'roomCodes', code)).catch(() => null);
        if (existingCodeSnap?.exists()) {
          continue;
        }
      }

      const baseMatchDoc: Omit<FirestoreMatchDoc, 'createdAt' | 'updatedAt'> = {
        matchId,
        code,
        title: sanitizedTitle,
        timeControlId,
        isPrivate,
        status: 'waiting',
        createdByUid: selfUid,
        whiteUid: side === 'w' ? selfUid : '',
        whiteName: side === 'w' ? myName : '',
        whiteCountry: side === 'w' ? myCountry : '',
        whitePlatform: side === 'w' ? myPlatform : 'web',
        whiteElo: side === 'w' ? authoritativeElo : 0,
        blackUid: side === 'b' ? selfUid : '',
        blackName: side === 'b' ? myName : '',
        blackCountry: side === 'b' ? myCountry : '',
        blackPlatform: side === 'b' ? myPlatform : 'web',
        blackElo: side === 'b' ? authoritativeElo : 0,
        fen: initialFen,
        turn: 'w',
        whiteTimeMs: tc.initialMs,
        blackTimeMs: tc.initialMs,
        lastMoveFrom: '',
        lastMoveTo: '',
        lastMoveSan: '',
        moveCount: 0,
        movesSan: [],
        winner: '',
        endReason: '',
        drawOfferBy: '',
      };

      await withFirestoreRetry(OperationType.CREATE, `matches/${matchId}`, async () => {
        const currentDb = getDb();
        const batch = writeBatch(currentDb);
        batch.set(doc(currentDb, 'matches', matchId), {
          ...baseMatchDoc,
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
        batch.set(doc(currentDb, 'roomCodes', code), {
          code,
          matchId,
          createdByUid: selfUid,
          createdAt: serverTimestamp(),
        });
        await batch.commit();
      });

      void getDocFromServer(doc(getDb(), 'matches', matchId))
        .then((snap) => {
          if (snap.exists()) {
            calibrateFirestoreClockFromCommit(snap.data().updatedAt, writeStartedAt);
          }
        })
        .catch(() => undefined);

      void deleteDoc(doc(getDb(), 'matchmakingQueue', selfUid)).catch(() => undefined);

      const initialDoc: FirestoreMatchDoc = {
        ...baseMatchDoc,
        createdAt: Timestamp.now(),
        updatedAt: Timestamp.now(),
      };
      return { matchId, initialDoc };
    } catch (err) {
      const details = extractCloudErrorDetails(err);
      if (details.code === 'permission-denied' && codeAttempt < 3) {
        continue;
      }
      throw err;
    }
  }

  throw createCodedCloudError('ROOM_CODE_ALLOCATION_FAILED', 'Unable to allocate unique room code.');
}

async function joinCloudMatchDocument(
  m: FirestoreMatchDoc,
  selfProfile: OnlinePlayerProfile
): Promise<CloudJoinRoomResult> {
  const selfUid = requireSignedInUid(selfProfile.playerId);
  const path = `matches/${m.matchId}`;
  const myName = sanitizeDisplayName(selfProfile.name);
  const myCountry = sanitizeCountry(selfProfile.country);
  const myPlatform = sanitizePlatform(selfProfile.platform);
  const writeStartedAt = Date.now();

  type JoinOutcome = 'joined' | 'already_participant' | CloudJoinFailureReason;

  const outcome = await withFirestoreRetry<JoinOutcome>(OperationType.UPDATE, path, async () => {
    const currentDb = getDb();
    const matchRef = doc(currentDb, 'matches', m.matchId);
    const rankingRef = doc(currentDb, 'rankings', selfUid);
    return runTransaction(currentDb, async (tx): Promise<JoinOutcome> => {
      const [snap, rankSnap] = await Promise.all([tx.get(matchRef), tx.get(rankingRef)]);
      if (!snap.exists()) {
        return 'not_found';
      }
      const current = snap.data() as FirestoreMatchDoc;
      if (current.whiteUid === selfUid || current.blackUid === selfUid) {
        return 'already_participant';
      }
      if (current.status === 'finished') {
        return 'room_finished';
      }
      if (current.status !== 'waiting') {
        return 'room_full_or_started';
      }

      const rawElo = rankSnap.exists()
        ? Number((rankSnap.data() as Record<string, unknown>).elo)
        : 1200;
      const authoritativeElo =
        Number.isFinite(rawElo) && rawElo >= 400 && rawElo <= 3500 ? Math.round(rawElo) : 1200;

      if (current.whiteUid === '') {
        tx.update(matchRef, {
          whiteUid: selfUid,
          whiteName: myName,
          whiteCountry: myCountry,
          whitePlatform: myPlatform,
          whiteElo: authoritativeElo,
          status: 'playing',
          updatedAt: serverTimestamp(),
        });
        return 'joined';
      }
      if (current.blackUid === '') {
        tx.update(matchRef, {
          blackUid: selfUid,
          blackName: myName,
          blackCountry: myCountry,
          blackPlatform: myPlatform,
          blackElo: authoritativeElo,
          status: 'playing',
          updatedAt: serverTimestamp(),
        });
        return 'joined';
      }
      return 'room_full_or_started';
    });
  });

  if (outcome === 'joined' || outcome === 'already_participant') {
    if (outcome === 'joined') {
      void getDocFromServer(doc(getDb(), 'matches', m.matchId))
        .then((snap) => {
          if (snap.exists()) {
            calibrateFirestoreClockFromCommit(snap.data().updatedAt, writeStartedAt);
          }
        })
        .catch(() => undefined);
    }
    await deleteDoc(doc(getDb(), 'matchmakingQueue', selfUid)).catch(() => undefined);
    return { matchId: m.matchId };
  }

  return { matchId: null, reason: outcome };
}

export async function joinCloudRoomByIdOrCode(
  roomIdOrCode: string,
  selfProfile: OnlinePlayerProfile,
  asSpectator = false
): Promise<CloudJoinRoomResult> {
  const selfUid = requireSignedInUid(selfProfile.playerId);
  const normalized = extractNormalizedRoomCode(roomIdOrCode);
  if (!normalized) return { matchId: null, reason: 'not_found' };

  try {
    if (normalized.startsWith('match_')) {
      let snap;
      try {
        snap = await getDocPreferServer(doc(getDb(), 'matches', normalized));
      } catch (err) {
        const details = extractCloudErrorDetails(err);
        if (details.code === 'permission-denied') {
          return { matchId: null, reason: 'private_restricted' };
        }
        throw err;
      }
      if (!snap.exists()) return { matchId: null, reason: 'not_found' };
      const m = snap.data() as FirestoreMatchDoc;
      const isParticipant = m.whiteUid === selfUid || m.blackUid === selfUid;
      if (m.isPrivate && !isParticipant && m.status !== 'waiting') {
        return { matchId: null, reason: 'private_restricted' };
      }
      if (asSpectator) {
        return m.isPrivate && !isParticipant
          ? { matchId: null, reason: 'private_restricted' }
          : { matchId: m.matchId };
      }
      return await joinCloudMatchDocument(m, selfProfile);
    }

    const upperCode = normalized.toUpperCase();
    if (/^[A-Z0-9]{6}$/.test(upperCode)) {
      const codeSnap = await getDocPreferServer(doc(getDb(), 'roomCodes', upperCode));
      if (codeSnap.exists()) {
        const indexedMatchId = String((codeSnap.data() as Record<string, unknown>).matchId ?? '');
        if (indexedMatchId) {
          let matchSnap;
          try {
            matchSnap = await getDocPreferServer(doc(getDb(), 'matches', indexedMatchId));
          } catch (err) {
            const details = extractCloudErrorDetails(err);
            if (details.code === 'permission-denied') {
              // Room code exists, so the private room is already full/playing or finished with two other players
              return { matchId: null, reason: 'room_full_or_started' };
            }
            throw err;
          }
          if (matchSnap.exists()) {
            const m = matchSnap.data() as FirestoreMatchDoc;
            const isParticipant = m.whiteUid === selfUid || m.blackUid === selfUid;
            if (asSpectator) {
              return m.isPrivate && !isParticipant
                ? { matchId: null, reason: 'private_restricted' }
                : { matchId: m.matchId };
            }
            return await joinCloudMatchDocument(m, selfProfile);
          }
          return { matchId: null, reason: 'not_found' };
        }
      }
    }

    const publicCodeSnap = await getDocsPreferServer(
      query(
        collection(getDb(), 'matches'),
        where('isPrivate', '==', false),
        where('code', '==', upperCode),
        limit(1)
      )
    );
    if (publicCodeSnap.empty) return { matchId: null, reason: 'not_found' };
    const m = publicCodeSnap.docs[0].data() as FirestoreMatchDoc;
    return asSpectator ? { matchId: m.matchId } : await joinCloudMatchDocument(m, selfProfile);
  } catch (error) {
    handleFirestoreError(error, OperationType.GET, `matches/${normalized}`);
  }
}

export async function submitCloudMove(
  match: FirestoreMatchDoc,
  from: string,
  to: string,
  promotion?: string,
  elapsedMs = 0
): Promise<boolean> {
  const selfUid = requireSignedInUid();
  const chess = new Chess(match.fen);
  let moveResult;
  try {
    moveResult = chess.move({ from, to, promotion: promotion || 'q' });
  } catch {
    return false;
  }
  if (!moveResult) return false;

  const tc = ONLINE_TIME_CONTROLS[match.timeControlId] ?? ONLINE_TIME_CONTROLS['5+0'];
  const normalizedElapsedMs = Math.max(0, Math.round(elapsedMs));
  let serverValidated: {
    fen: string;
    turn: 'w' | 'b';
    from: Square;
    to: Square;
    san: string;
    whiteTimeMs?: number;
    blackTimeMs?: number;
    status?: 'playing' | 'finished';
    winner?: '' | 'w' | 'b' | 'draw';
    endReason?: string;
  } | null = null;

  // Server-authoritative chess legality, turn-ownership, and clock verification (fast failover to atomic Firestore tx)
  const validateUrl = buildApiUrl(API_ROUTES.chessValidateMove);
  if (validateUrl) {
    const maxAttempts = 2;
    let forceRefreshFbToken = false;

    for (let attempt = 1; attempt <= maxAttempts; attempt++) {
      try {
        const fbToken = await getFirebaseIdToken(forceRefreshFbToken);
        if (!fbToken) {
          if (attempt < maxAttempts) {
            forceRefreshFbToken = true;
            await delayMs(200 * attempt);
            continue;
          }
          throw createCodedCloudError(
            'FIREBASE_TOKEN_MISSING',
            'تعذر الحصول على رمز جلسة Firebase لإرسال النقلة.',
            401
          );
        }

        const headers = await getAuthorizedClientHeaders();
        headers['X-Firebase-Id-Token'] = fbToken;

        const valRes = await fetchWithTimeout(
          validateUrl,
          {
            method: 'POST',
            headers: {
              'Content-Type': 'application/json',
              ...headers,
            },
            body: JSON.stringify({
              fen: match.fen,
              from,
              to,
              promotion: promotion || 'q',
              timeControlId: match.timeControlId,
              elapsedMs: normalizedElapsedMs,
              whiteTimeMs: match.whiteTimeMs,
              blackTimeMs: match.blackTimeMs,
              whiteUid: match.whiteUid,
              blackUid: match.blackUid,
            }),
          },
          3500
        );

        const parsed = await safeParseJsonBody<{
          valid?: boolean;
          fen?: string;
          turn?: 'w' | 'b';
          from?: string;
          to?: string;
          san?: string;
          whiteTimeMs?: number;
          blackTimeMs?: number;
          status?: 'playing' | 'finished';
          winner?: '' | 'w' | 'b' | 'draw';
          endReason?: string;
          error?: string;
          code?: string;
          retryable?: boolean;
        }>(valRes);

        if (valRes.ok && parsed.ok && parsed.data?.valid && parsed.data.fen && parsed.data.san) {
          serverValidated = {
            fen: parsed.data.fen,
            turn: parsed.data.turn ?? chess.turn(),
            from:
              parsed.data.from && /^[a-h][1-8]$/.test(parsed.data.from)
                ? (parsed.data.from as Square)
                : moveResult.from,
            to:
              parsed.data.to && /^[a-h][1-8]$/.test(parsed.data.to)
                ? (parsed.data.to as Square)
                : moveResult.to,
            san: parsed.data.san,
            whiteTimeMs: parsed.data.whiteTimeMs,
            blackTimeMs: parsed.data.blackTimeMs,
            status: parsed.data.status,
            winner: parsed.data.winner,
            endReason: parsed.data.endReason,
          };
          break;
        }

        // Handle HTML proxy fallback / 404 (static/serverless hosting) -> proceed directly to atomic Firestore transaction
        if (parsed.isHtmlFallback || valRes.status === 404) {
          console.warn('[SubmitMove] Express validation route returned static/fallback response; continuing via Firestore transaction.', {
            status: valRes.status,
            validateUrl,
          });
          break;
        }

        // Recover automatically from expired/rotated Bearer or Firebase ID tokens
        if (valRes.status === 401 && attempt < maxAttempts) {
          console.warn('[SubmitMove] Auth token rejected (HTTP 401), refreshing tokens before retry.', {
            attempt,
            code: parsed.data?.code,
            error: parsed.error,
          });
          invalidateClientTokenCache();
          forceRefreshFbToken = true;
          await delayMs(250 * attempt);
          continue;
        }

        // Retry on transient server/rate-limit errors
        if ((valRes.status === 408 || valRes.status === 429 || valRes.status >= 500 || parsed.data?.retryable) && attempt < maxAttempts) {
          console.warn('[SubmitMove] Transient server error during move validation, retrying:', {
            attempt,
            status: valRes.status,
            code: parsed.data?.code,
            error: parsed.error,
          });
          await delayMs(400 * attempt);
          continue;
        }

        // Non-retryable authoritative rejection from Express backend (e.g. NOT_YOUR_TURN / ILLEGAL_MOVE)
        if (valRes.status === 400 || valRes.status === 401 || valRes.status === 403 || valRes.status === 422) {
          const rejectCode = parsed.data?.code || `HTTP_${valRes.status}`;
          console.error('[SubmitMove] Authoritative server rejected move:', {
            status: valRes.status,
            code: rejectCode,
            error: parsed.error,
          });
          throw createCodedCloudError(
            rejectCode,
            parsed.error || `Server rejected move (HTTP ${valRes.status})`,
            valRes.status
          );
        }

        // Exhausted retries on 5xx -> fall back cleanly to Firestore atomic transaction (rules still enforce validity)
        console.warn('[SubmitMove] Express move validation unavailable after retries, continuing via Firestore transaction:', {
          status: valRes.status,
          error: parsed.error,
        });
        break;
      } catch (err) {
        const details = extractCloudErrorDetails(err);
        if (!details.isRetryable && details.code) {
          throw err;
        }
        console.warn('[SubmitMove] Network/timeout during move validation:', {
          attempt,
          validateUrl,
          code: details.code || 'network',
          message: details.message,
        });
        if (attempt < maxAttempts) {
          await delayMs(350 * attempt);
          continue;
        }
        // After bounded retries, allow atomic Firestore transaction so direct Firebase HTTPS works even if Express is asleep
        break;
      }
    }
  }

  const path = `matches/${match.matchId}`;

  return withFirestoreRetry(OperationType.UPDATE, path, async () => {
    const currentDb = getDb();
    const matchRef = doc(currentDb, 'matches', match.matchId);
    let committed = false;
    await runTransaction(currentDb, async (tx) => {
      const snap = await tx.get(matchRef);
      if (!snap.exists()) {
        throw createCodedCloudError('not-found', 'Match room no longer exists.');
      }
      const current = snap.data() as FirestoreMatchDoc;
      if (current.status !== 'playing') {
        throw createCodedCloudError('CHESS_MATCH_NOT_PLAYING', 'Match is not currently active.');
      }

      // Idempotent guard if an earlier retry already landed this exact move
      if (
        current.moveCount === match.moveCount + 1 &&
        current.lastMoveFrom === from &&
        current.lastMoveTo === to
      ) {
        committed = true;
        return;
      }

      const activeUid = current.turn === 'w' ? current.whiteUid : current.blackUid;
      if (activeUid !== selfUid) {
        throw createCodedCloudError('CHESS_NOT_YOUR_TURN', 'Not your turn to move.');
      }

      // Compute authoritative move transition on freshest transaction FEN
      const canUseServerValidated = serverValidated && current.fen === match.fen;
      let nextFen: string;
      let nextTurn: 'w' | 'b';
      let nextFrom: Square;
      let nextTo: Square;
      let nextSan: string;
      let nextStatus: 'playing' | 'finished' = 'playing';
      let nextWinner: '' | 'w' | 'b' | 'draw' = '';
      let nextReason = '';

      if (canUseServerValidated && serverValidated) {
        nextFen = serverValidated.fen;
        nextTurn = serverValidated.turn;
        nextFrom = serverValidated.from;
        nextTo = serverValidated.to;
        nextSan = serverValidated.san;
        if (serverValidated.status) nextStatus = serverValidated.status;
        if (serverValidated.winner !== undefined) nextWinner = serverValidated.winner;
        if (serverValidated.endReason !== undefined) nextReason = serverValidated.endReason;
      } else {
        const txChess = new Chess(current.fen);
        let txMove;
        try {
          txMove = txChess.move({ from, to, promotion: promotion || 'q' });
        } catch {
          txMove = null;
        }
        if (!txMove) {
          throw createCodedCloudError('ILLEGAL_MOVE', 'Illegal move against latest board state.');
        }
        nextFen = txChess.fen();
        nextTurn = txChess.turn();
        nextFrom = txMove.from;
        nextTo = txMove.to;
        nextSan = txMove.san;

        if (txChess.isCheckmate()) {
          nextStatus = 'finished';
          nextWinner = current.turn;
          nextReason = 'checkmate';
        } else if (txChess.isStalemate()) {
          nextStatus = 'finished';
          nextWinner = 'draw';
          nextReason = 'stalemate';
        } else if (txChess.isThreefoldRepetition()) {
          nextStatus = 'finished';
          nextWinner = 'draw';
          nextReason = 'threefold';
        } else if (txChess.isInsufficientMaterial()) {
          nextStatus = 'finished';
          nextWinner = 'draw';
          nextReason = 'insufficient';
        } else if (txChess.isDraw()) {
          nextStatus = 'finished';
          nextWinner = 'draw';
          nextReason = 'fivefold_or_fifty';
        }
      }

      const activeTurnPrevMs = current.turn === 'w' ? current.whiteTimeMs : current.blackTimeMs;
      const computedElapsed =
        normalizedElapsedMs > 0
          ? normalizedElapsedMs
          : Math.max(0, getSynchronizedServerNowMs() - toMs(current.updatedAt));
      const boundedElapsed = Math.max(0, Math.min(activeTurnPrevMs, computedElapsed));
      const updatedActiveMs = Math.max(0, activeTurnPrevMs - boundedElapsed) + tc.incrementMs;

      const nextWhiteTimeMs = current.turn === 'w' ? updatedActiveMs : current.whiteTimeMs;
      const nextBlackTimeMs = current.turn === 'b' ? updatedActiveMs : current.blackTimeMs;
      const nextMovesSan = [...(current.movesSan ?? []), nextSan].slice(-300);

      tx.update(matchRef, {
        fen: nextFen,
        turn: nextTurn,
        whiteTimeMs: Math.round(nextWhiteTimeMs),
        blackTimeMs: Math.round(nextBlackTimeMs),
        lastMoveFrom: nextFrom,
        lastMoveTo: nextTo,
        lastMoveSan: nextSan,
        moveCount: current.moveCount + 1,
        movesSan: nextMovesSan,
        drawOfferBy: '',
        status: nextStatus,
        winner: nextWinner,
        endReason: nextReason,
        updatedAt: serverTimestamp(),
      });
      committed = true;
    });
    return committed;
  });
}

export async function offerOrRespondCloudDraw(
  matchId: string,
  action: { type: 'offer'; side: 'w' | 'b' } | { type: 'respond'; accept: boolean }
): Promise<void> {
  const path = `matches/${matchId}`;
  await withFirestoreRetry(OperationType.UPDATE, path, async () => {
    const matchRef = doc(getDb(), 'matches', matchId);
    if (action.type === 'offer') {
      await updateDoc(matchRef, {
        drawOfferBy: action.side,
        updatedAt: serverTimestamp(),
      });
    } else if (action.accept) {
      await updateDoc(matchRef, {
        status: 'finished',
        winner: 'draw',
        endReason: 'draw_agreement',
        drawOfferBy: '',
        updatedAt: serverTimestamp(),
      });
    } else {
      await updateDoc(matchRef, {
        drawOfferBy: '',
        updatedAt: serverTimestamp(),
      });
    }
  });
}

export async function resignCloudMatch(
  matchId: string,
  resigningSide: 'w' | 'b',
  endReason: 'resignation' | 'abandoned' = 'resignation'
): Promise<void> {
  const path = `matches/${matchId}`;
  await withFirestoreRetry(OperationType.UPDATE, path, async () => {
    await updateDoc(doc(getDb(), 'matches', matchId), {
      status: 'finished',
      winner: resigningSide === 'w' ? 'b' : 'w',
      endReason,
      drawOfferBy: '',
      updatedAt: serverTimestamp(),
    });
  });
}

export async function claimCloudTimeout(
  matchId: string,
  timedOutSide: 'w' | 'b',
  whiteTimeMs: number,
  blackTimeMs: number
): Promise<boolean> {
  const path = `matches/${matchId}`;
  return withFirestoreRetry(OperationType.UPDATE, path, async () => {
    const currentDb = getDb();
    const matchRef = doc(currentDb, 'matches', matchId);
    let claimed = false;
    await runTransaction(currentDb, async (tx) => {
      const snap = await tx.get(matchRef);
      if (!snap.exists()) return;
      const current = snap.data() as FirestoreMatchDoc;
      if (current.status !== 'playing' || current.turn !== timedOutSide) {
        return;
      }
      tx.update(matchRef, {
        status: 'finished',
        winner: timedOutSide === 'w' ? 'b' : 'w',
        endReason: 'timeout',
        drawOfferBy: '',
        whiteTimeMs: timedOutSide === 'w' ? 0 : Math.max(0, Math.round(whiteTimeMs)),
        blackTimeMs: timedOutSide === 'b' ? 0 : Math.max(0, Math.round(blackTimeMs)),
        updatedAt: serverTimestamp(),
      });
      claimed = true;
    });
    return claimed;
  });
}

export async function sendCloudMatchChat(
  matchId: string,
  selfProfile: OnlinePlayerProfile,
  textRaw: string
): Promise<void> {
  const selfUid = requireSignedInUid(selfProfile.playerId);
  const text = textRaw.replace(/[\r\n\t]/g, ' ').trim().slice(0, 180);
  if (!text) return;
  const msgId = generateId('msg');
  const path = `matches/${matchId}/chat/${msgId}`;
  await withFirestoreRetry(OperationType.CREATE, path, async () => {
    await setDoc(doc(getDb(), 'matches', matchId, 'chat', msgId), {
      uid: selfUid,
      name: sanitizeDisplayName(selfProfile.name),
      country: sanitizeCountry(selfProfile.country),
      text,
      createdAt: serverTimestamp(),
    });
  });
}

export async function commitCloudMatchRating(
  match: FirestoreMatchDoc,
  selfUid: string
): Promise<void> {
  if (match.status !== 'finished' || !match.winner) return;
  if (match.whiteUid !== selfUid && match.blackUid !== selfUid) return;

  const isWhite = match.whiteUid === selfUid;
  const oppElo = isWhite ? match.blackElo : match.whiteElo;
  const path = `rankings/${selfUid}`;

  try {
    const currentDb = getDb();
    const markerRef = doc(currentDb, 'rankings', selfUid, 'appliedMatches', match.matchId);
    const rankingRef = doc(currentDb, 'rankings', selfUid);

    const [markerSnap, snap] = await Promise.all([getDoc(markerRef), getDoc(rankingRef)]);
    if (markerSnap.exists() || !snap.exists()) return;

    const data = snap.data() as Record<string, unknown>;
    if (data.lastMatchId === match.matchId) return;

    const currentElo = Number(data.elo ?? 1200);
    const expected = 1 / (1 + 10 ** ((oppElo - currentElo) / 400));
    const score =
      match.winner === 'draw'
        ? 0.5
        : (match.winner === 'w' && isWhite) || (match.winner === 'b' && !isWhite)
        ? 1
        : 0;
    const delta = Math.round(32 * (score - expected));
    const nextElo = Math.max(400, currentElo + delta);
    const nextBestElo = Math.max(Number(data.bestElo ?? 1200), nextElo);

    const prevWins = Number(data.wins ?? 0);
    const prevLosses = Number(data.losses ?? 0);
    const prevDraws = Number(data.draws ?? 0);
    const prevGames = Number(data.gamesPlayed ?? 0);
    const prevStreak = Number(data.streak ?? 0);

    const batch = writeBatch(currentDb);
    batch.set(markerRef, {
      matchId: match.matchId,
      appliedAt: serverTimestamp(),
    });
    batch.update(rankingRef, {
      elo: nextElo,
      bestElo: nextBestElo,
      wins: score === 1 ? prevWins + 1 : prevWins,
      losses: score === 0 ? prevLosses + 1 : prevLosses,
      draws: score === 0.5 ? prevDraws + 1 : prevDraws,
      gamesPlayed: prevGames + 1,
      streak:
        score === 1
          ? prevStreak >= 0
            ? prevStreak + 1
            : 1
          : score === 0
          ? prevStreak <= 0
            ? prevStreak - 1
            : -1
          : 0,
      lastMatchId: match.matchId,
      updatedAt: serverTimestamp(),
    });
    await batch.commit();
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function findActiveCloudMatchForUser(uid: string): Promise<string | null> {
  if (!uid || !auth.currentUser || auth.currentUser.uid !== uid) {
    return null;
  }
  try {
    const currentDb = getDb();
    const [whiteSnap, blackSnap] = await Promise.all([
      getDocsPreferServer(query(collection(currentDb, 'matches'), where('whiteUid', '==', uid), limit(25))),
      getDocsPreferServer(query(collection(currentDb, 'matches'), where('blackUid', '==', uid), limit(25))),
    ]);

    const candidates = [...whiteSnap.docs, ...blackSnap.docs]
      .map((d) => d.data() as FirestoreMatchDoc)
      .filter((m) => m.status === 'playing' || m.status === 'waiting')
      .sort((a, b) => {
        if (a.status !== b.status) {
          return a.status === 'playing' ? -1 : 1;
        }
        return toMs(b.updatedAt ?? b.createdAt) - toMs(a.updatedAt ?? a.createdAt);
      });

    return candidates[0]?.matchId ?? null;
  } catch {
    return null;
  }
}

export async function deleteWaitingCloudMatch(
  matchId: string,
  code?: string
): Promise<'deleted' | 'already_playing' | 'not_found'> {
  const selfUid = requireSignedInUid();
  const path = `matches/${matchId}`;
  try {
    const currentDb = getDb();
    const matchRef = doc(currentDb, 'matches', matchId);
    const result = await runTransaction(currentDb, async (tx) => {
      const snap = await tx.get(matchRef);
      if (!snap.exists()) {
        return 'not_found' as const;
      }
      const data = snap.data() as FirestoreMatchDoc;
      if (data.status !== 'waiting') {
        return 'already_playing' as const;
      }
      if (data.createdByUid !== selfUid) {
        return 'already_playing' as const;
      }
      const resolvedCode = code && /^[A-Z0-9]{6}$/.test(code) ? code : data.code;
      tx.delete(matchRef);
      if (resolvedCode && /^[A-Z0-9]{6}$/.test(resolvedCode)) {
        tx.delete(doc(currentDb, 'roomCodes', resolvedCode));
      }
      return 'deleted' as const;
    });
    if (result === 'deleted') {
      void removeRealtimeRoomNode(matchId);
    }
    return result;
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}

export async function deleteCloudMatchAndArtifacts(
  matchId: string,
  code?: string
): Promise<'deleted' | 'still_playing' | 'not_found'> {
  const selfUid = auth.currentUser?.uid;
  if (!selfUid || !matchId) return 'not_found';

  const safeCode = code && /^[A-Z0-9]{6}$/.test(code) ? code : undefined;

  for (let attempt = 1; attempt <= 3; attempt++) {
    const currentDb = getDb();
    const matchRef = doc(currentDb, 'matches', matchId);
    try {
      const snap = await getDocFromServer(matchRef).catch(() => getDoc(matchRef));
      if (!snap.exists()) {
        if (safeCode) {
          await deleteDoc(doc(currentDb, 'roomCodes', safeCode)).catch(() => undefined);
        }
        return 'not_found';
      }

      const data = snap.data() as FirestoreMatchDoc;
      if (data.status === 'playing') {
        return 'still_playing';
      }
      if (data.status === 'waiting' && data.createdByUid !== selfUid) {
        return 'still_playing';
      }
      if (data.status === 'finished' && data.whiteUid !== selfUid && data.blackUid !== selfUid) {
        return 'still_playing';
      }

      const resolvedCode =
        safeCode ?? (data.code && /^[A-Z0-9]{6}$/.test(data.code) ? data.code : undefined);

      const roomCodeRef = resolvedCode ? doc(currentDb, 'roomCodes', resolvedCode) : null;
      const [chatSnap, roomCodeSnap] = await Promise.all([
        getDocs(query(collection(currentDb, 'matches', matchId, 'chat'), limit(250))).catch(() => null),
        roomCodeRef ? getDoc(roomCodeRef).catch(() => null) : Promise.resolve(null),
      ]);

      const batch = writeBatch(currentDb);
      if (chatSnap && !chatSnap.empty) {
        chatSnap.docs.forEach((chatDoc) => {
          batch.delete(chatDoc.ref);
        });
      }
      if (roomCodeRef && roomCodeSnap?.exists()) {
        batch.delete(roomCodeRef);
      }
      batch.delete(matchRef);
      await batch.commit();
      void deleteDoc(doc(currentDb, 'matchmakingQueue', selfUid)).catch(() => undefined);
      void removeRealtimeRoomNode(matchId);
      return 'deleted';
    } catch (error) {
      const details = extractCloudErrorDetails(error);
      if (details.code === 'not-found') {
        return 'not_found';
      }
      // Concurrent delete by opponent can trigger permission-denied if parent match just vanished
      const checkSnap = await getDoc(matchRef).catch(() => null);
      if (checkSnap && !checkSnap.exists()) {
        return 'deleted';
      }
      if (details.isRetryable && attempt < 3) {
        await delayMs(200 * attempt);
        continue;
      }
      console.warn('[CloudCleanup] Could not auto-delete match artifacts:', details.message);
      return 'not_found';
    }
  }
  return 'not_found';
}

export async function deleteFinishedCloudMatchWhenReady(
  match: FirestoreMatchDoc,
  selfUid: string
): Promise<void> {
  if (!selfUid || !match.matchId) return;
  const oppUid =
    match.whiteUid === selfUid
      ? match.blackUid
      : match.blackUid === selfUid
      ? match.whiteUid
      : '';

  // Waiting/solo rooms have no opponent Elo settlement to wait for
  if (!oppUid) {
    await deleteCloudMatchAndArtifacts(match.matchId, match.code);
    return;
  }

  // Brief check so online opponent's Elo settlement succeeds before immediate deletion
  const waitOffsets = match.endReason === 'abandoned' ? [150, 200] : [150, 250, 350];
  for (const stepMs of waitOffsets) {
    await delayMs(stepMs);
    if (!auth.currentUser || auth.currentUser.uid !== selfUid) {
      return;
    }
    const oppRankSnap = await getDocFromServer(doc(getDb(), 'rankings', oppUid)).catch(() => null);
    if (oppRankSnap?.exists()) {
      const oppLastMatchId = String((oppRankSnap.data() as Record<string, unknown>).lastMatchId ?? '');
      if (oppLastMatchId === match.matchId) {
        break;
      }
    }
  }

  await deleteCloudMatchAndArtifacts(match.matchId, match.code);
}

export async function cleanupOwnLingeringCloudMatches(uid: string): Promise<void> {
  if (!uid || !auth.currentUser || auth.currentUser.uid !== uid) return;
  try {
    const currentDb = getDb();
    const [whiteSnap, blackSnap] = await Promise.all([
      getDocsPreferServer(query(collection(currentDb, 'matches'), where('whiteUid', '==', uid), limit(25))),
      getDocsPreferServer(query(collection(currentDb, 'matches'), where('blackUid', '==', uid), limit(25))),
    ]);

    const seen = new Set<string>();
    const now = Date.now();
    for (const d of [...whiteSnap.docs, ...blackSnap.docs]) {
      const m = d.data() as FirestoreMatchDoc;
      if (!m?.matchId || seen.has(m.matchId)) continue;
      seen.add(m.matchId);

      if (m.status === 'finished') {
        await commitCloudMatchRating(m, uid).catch(() => undefined);
        const ageMs = Math.max(0, now - toMs(m.updatedAt ?? m.createdAt));
        if (ageMs >= 2000) {
          await deleteCloudMatchAndArtifacts(m.matchId, m.code);
        } else {
          await deleteFinishedCloudMatchWhenReady(m, uid);
        }
      } else if (m.status === 'waiting' && m.createdByUid === uid) {
        const ageMs = Math.max(0, now - toMs(m.updatedAt ?? m.createdAt));
        if (ageMs >= 20 * 60_000) {
          await deleteWaitingCloudMatch(m.matchId, m.code).catch(() => undefined);
        }
      }
    }
  } catch {
    // Best-effort cleanup of lingering finished or abandoned rooms
  }
}

export interface CloudRoomDisconnectBinding {
  isRealtimeDisconnectArmed: boolean;
  detach: (shouldRemoveRoomNode?: boolean) => Promise<void>;
}

function sanitizeRealtimeRoomId(roomId: string): string {
  const cleaned = (roomId || '').trim();
  if (!cleaned || /[.#$\[\]/]/.test(cleaned)) {
    return '';
  }
  return cleaned;
}

function resolveRealtimeDbForRooms(): Database | null {
  const existing = getRealtimeDatabase();
  if (existing) {
    return existing;
  }
  const rtdbUrl = getConfiguredRealtimeDatabaseUrl();
  if (!rtdbUrl) {
    return null;
  }
  try {
    return getDatabase(firebaseApp, rtdbUrl);
  } catch {
    return null;
  }
}

export async function removeRealtimeRoomNode(roomId: string): Promise<void> {
  const safeRoomId = sanitizeRealtimeRoomId(roomId);
  if (!safeRoomId) return;
  const db = resolveRealtimeDbForRooms();
  if (!db) return;
  try {
    const roomRef = ref(db, 'rooms/' + safeRoomId);
    await onDisconnect(roomRef).cancel().catch(() => undefined);
    await remove(roomRef);
  } catch {
    // Ignore best-effort RTDB cleanup errors when unconfigured or offline
  }
}

/**
 * Registers Firebase Realtime Database onDisconnect(roomRef).remove() for `'rooms/' + roomId`
 * so the room node is automatically deleted on abrupt connection loss, tab close, or app kill.
 */
export function bindCloudRoomOnDisconnectCleanup(params: {
  roomId: string;
  ownerUid: string;
  createdByUid: string;
  code?: string;
  status: 'waiting' | 'playing';
  onRoomNodeRemoved?: () => void;
}): CloudRoomDisconnectBinding {
  const safeRoomId = sanitizeRealtimeRoomId(params.roomId);
  if (!safeRoomId || !params.ownerUid) {
    return {
      isRealtimeDisconnectArmed: false,
      detach: async () => undefined,
    };
  }

  const db = resolveRealtimeDbForRooms();
  if (!db) {
    return {
      isRealtimeDisconnectArmed: false,
      detach: async () => undefined,
    };
  }

  const roomRef = ref(db, 'rooms/' + safeRoomId);
  const connectedRef = ref(db, '.info/connected');
  let disposed = false;
  let hasRegisteredRoomNode = false;

  const unsubConnected = onValue(
    connectedRef,
    (snapshot) => {
      if (disposed || snapshot.val() !== true) {
        return;
      }
      void (async () => {
        try {
          await onDisconnect(roomRef).remove();
          if (disposed) return;
          await set(roomRef, {
            roomId: safeRoomId,
            code: params.code || '',
            ownerUid: params.ownerUid,
            createdByUid: params.createdByUid,
            status: params.status,
            updatedAt: rtdbServerTimestamp(),
          });
          if (!disposed) {
            hasRegisteredRoomNode = true;
          }
        } catch (err) {
          console.warn('[RealtimeRoom] Failed to arm onDisconnect cleanup:', err);
        }
      })();
    },
    (err) => {
      console.warn('[RealtimeRoom] Connection listener error:', err);
    }
  );

  const unsubRoomWatch = onValue(
    roomRef,
    (snapshot) => {
      if (disposed || !hasRegisteredRoomNode) {
        return;
      }
      if (!snapshot.exists()) {
        params.onRoomNodeRemoved?.();
      }
    },
    () => {
      // Ignore transient watch permission errors on teardown
    }
  );

  return {
    isRealtimeDisconnectArmed: true,
    detach: async (shouldRemoveRoomNode = false) => {
      if (disposed) return;
      disposed = true;
      try {
        unsubConnected();
      } catch {
        // ignore
      }
      try {
        unsubRoomWatch();
      } catch {
        // ignore
      }
      try {
        await onDisconnect(roomRef).cancel();
      } catch {
        // ignore
      }
      if (shouldRemoveRoomNode) {
        try {
          await remove(roomRef);
        } catch {
          // ignore
        }
      }
    },
  };
}

