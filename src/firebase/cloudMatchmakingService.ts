import { Chess, type Square } from 'chess.js';
import {
  collection,
  deleteDoc,
  doc,
  getDoc,
  getDocFromServer,
  getDocs,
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
  auth,
  db,
  getFirebaseIdToken,
  handleFirestoreError,
  OperationType,
} from './firebaseApp.ts';
import {
  API_ROUTES,
  buildApiUrl,
  delayMs,
  fetchWithTimeout,
  getAuthorizedClientHeaders,
  invalidateClientTokenCache,
  prewarmAuthorizedBackendSession,
  safeParseJsonBody,
} from '../utils/networkAndServer.ts';

const VALID_PLATFORMS = new Set<ClientPlatform>(['web', 'android', 'ios', 'desktop', 'pwa']);
const VALID_COUNTRY_CODES = new Set(COUNTRY_OPTIONS.map((c) => c.code));

export interface CloudQueueTicket {
  uid: string;
  displayName: string;
  country: string;
  platform: ClientPlatform;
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
  const lower = raw.trim().toLowerCase() as ClientPlatform;
  return VALID_PLATFORMS.has(lower) ? lower : 'web';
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

function toMs(ts: unknown): number {
  if (ts && typeof ts === 'object' && 'toMillis' in ts && typeof (ts as Timestamp).toMillis === 'function') {
    return (ts as Timestamp).toMillis();
  }
  return Date.now();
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

async function fetchAuthoritativeElo(uid: string): Promise<number> {
  try {
    const snap = await getDoc(doc(db, 'rankings', uid));
    if (snap.exists()) {
      const rawElo = Number((snap.data() as Record<string, unknown>).elo);
      if (Number.isFinite(rawElo) && rawElo >= 400 && rawElo <= 3500) {
        return Math.round(rawElo);
      }
    }
  } catch {
    // Fallback to default starting Elo if ranking profile is not created yet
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
  const ref = doc(db, 'rankings', uid);
  const displayName = sanitizeDisplayName(displayNameRaw || playerIdentity.displayName || 'Player');
  const country = sanitizeCountry(countryRaw);
  const platform = sanitizePlatform(platformRaw);

  return withFirestoreRetry(OperationType.WRITE, path, async () => {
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

async function withFirestoreRetry<T>(
  operationType: OperationType,
  path: string,
  fn: () => Promise<T>,
  maxAttempts = 3
): Promise<T> {
  let lastError: unknown;
  for (let attempt = 1; attempt <= maxAttempts; attempt++) {
    try {
      return await fn();
    } catch (error) {
      lastError = error;
      const details = extractCloudErrorDetails(error);
      if (!details.isRetryable || attempt >= maxAttempts) {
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
      await delayMs(attempt * 450 + Math.round(Math.random() * 150));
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

const SNAPSHOT_RETRY_BACKOFF_MS = [700, 1500, 3000, 5000] as const;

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
  let retryTimer: ReturnType<typeof globalThis.setTimeout> | null = null;
  let onlineHandler: (() => void) | null = null;

  const clearRecoveryHooks = () => {
    if (retryTimer !== null) {
      globalThis.clearTimeout(retryTimer);
      retryTimer = null;
    }
    if (onlineHandler && typeof window !== 'undefined') {
      window.removeEventListener('online', onlineHandler);
      onlineHandler = null;
    }
  };

  const cleanupCurrentListener = () => {
    if (activeUnsub) {
      try {
        activeUnsub();
      } catch {
        // ignore unsubscribe cleanup issues
      }
      activeUnsub = null;
    }
  };

  const subscribeOnce = () => {
    if (disposed) return;
    cleanupCurrentListener();
    clearRecoveryHooks();

    activeUnsub = attach(
      (error: unknown) => {
        if (disposed) return;
        cleanupCurrentListener();

        const details = extractCloudErrorDetails(error);
        console.warn('[FirestoreListener] Snapshot error:', {
          operationType,
          path,
          attempt: retryAttempt,
          code: details.code || 'unknown',
          isRetryable: details.isRetryable,
          message: details.message,
        });

        if (details.isRetryable && retryAttempt < maxTransientRetries) {
          retryAttempt += 1;
          wasReconnecting = true;
          syncCallbacks?.onReconnecting?.(retryAttempt, details);

          if (details.isAuth && auth.currentUser) {
            void getFirebaseIdToken(true).catch(() => null);
          }

          const delay =
            SNAPSHOT_RETRY_BACKOFF_MS[Math.min(retryAttempt - 1, SNAPSHOT_RETRY_BACKOFF_MS.length - 1)];
          const triggerRetry = () => {
            if (disposed) return;
            clearRecoveryHooks();
            subscribeOnce();
          };
          retryTimer = globalThis.setTimeout(triggerRetry, delay);
          if (typeof window !== 'undefined') {
            onlineHandler = triggerRetry;
            window.addEventListener('online', onlineHandler, { once: true });
          }
          return;
        }

        // Retries exhausted or non-retryable failure -> report structured error AND allow auto-reattach on browser online
        reportSnapshotError(error, operationType, path, onError);
        if (details.isRetryable && typeof window !== 'undefined') {
          onlineHandler = () => {
            if (disposed) return;
            retryAttempt = 0;
            subscribeOnce();
          };
          window.addEventListener('online', onlineHandler, { once: true });
        }
      },
      () => {
        if (disposed) return;
        retryAttempt = 0;
        if (wasReconnecting) {
          wasReconnecting = false;
          syncCallbacks?.onRecovered?.();
        }
      }
    );
  };

  subscribeOnce();

  return () => {
    disposed = true;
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
  const q = query(
    collection(db, path),
    where('elo', '>=', 400),
    orderBy('elo', 'desc'),
    limit(50)
  );
  return subscribeResilientSnapshot(
    OperationType.LIST,
    path,
    (onErr, onTick) =>
      onSnapshot(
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
      ),
    onError,
    syncCallbacks
  );
}

function mapQueueTicketDoc(id: string, raw: Record<string, unknown>): CloudQueueTicket {
  return {
    uid: String(raw.uid ?? id),
    displayName: String(raw.displayName ?? 'Player'),
    country: String(raw.country ?? 'INTL'),
    platform: sanitizePlatform(String(raw.platform ?? 'web')),
    elo: Number(raw.elo ?? 1200),
    timeControlId: (raw.timeControlId as OnlineTimeControlId) ?? '5+0',
    targetPlatform: (raw.targetPlatform as PlatformFilter) ?? 'all',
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

  const q = query(
    collection(db, path),
    where('status', '==', 'searching'),
    limit(80)
  );
  const unsubList = subscribeResilientSnapshot(
    OperationType.LIST,
    path,
    (onErr, onTick) =>
      onSnapshot(
        q,
        (snapshot) => {
          onTick();
          searchingTickets = snapshot.docs.map((d) =>
            mapQueueTicketDoc(d.id, d.data() as Record<string, unknown>)
          );
          emitMerged();
        },
        onErr
      ),
    onError,
    syncCallbacks
  );

  const unsubSelf = activeSelfUid
    ? subscribeResilientSnapshot(
        OperationType.GET,
        `${path}/${activeSelfUid}`,
        (onErr, onTick) =>
          onSnapshot(
            doc(db, path, activeSelfUid),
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
  const q = query(
    collection(db, path),
    where('isPrivate', '==', false),
    limit(50)
  );
  return subscribeResilientSnapshot(
    OperationType.LIST,
    path,
    (onErr, onTick) =>
      onSnapshot(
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
      ),
    onError,
    syncCallbacks
  );
}

export async function fetchCloudMatchSnapshot(matchId: string): Promise<FirestoreMatchDoc | null> {
  const path = `matches/${matchId}`;
  return withFirestoreRetry(OperationType.GET, path, async () => {
    const snap = await getDocFromServer(doc(db, 'matches', matchId));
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
        doc(db, 'matches', matchId),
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
  const q = query(collection(db, 'matches', matchId, 'chat'), orderBy('createdAt', 'asc'), limit(60));
  return subscribeResilientSnapshot(
    OperationType.LIST,
    path,
    (onErr, onTick) =>
      onSnapshot(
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
      ),
    onError,
    syncCallbacks
  );
}

export async function claimQueueCandidateAtomically(
  selfProfile: OnlinePlayerProfile,
  candidate: CloudQueueTicket
): Promise<string> {
  const selfUid = requireSignedInUid(selfProfile.playerId);
  const authoritativeElo = await fetchAuthoritativeElo(selfUid);
  const verifiedSelfProfile: OnlinePlayerProfile = {
    ...selfProfile,
    playerId: selfUid,
    elo: authoritativeElo,
  };
  const matchId = generateId('match');
  const tc = ONLINE_TIME_CONTROLS[candidate.timeControlId] ?? ONLINE_TIME_CONTROLS['5+0'];
  const initialFen = new Chess().fen();
  const selfIsWhite = Math.random() < 0.5;

  const white = selfIsWhite
    ? {
        uid: verifiedSelfProfile.playerId,
        name: sanitizeDisplayName(verifiedSelfProfile.name),
        country: sanitizeCountry(verifiedSelfProfile.country),
        platform: sanitizePlatform(verifiedSelfProfile.platform),
        elo: verifiedSelfProfile.elo,
      }
    : {
        uid: candidate.uid,
        name: sanitizeDisplayName(candidate.displayName),
        country: sanitizeCountry(candidate.country),
        platform: sanitizePlatform(candidate.platform),
        elo: candidate.elo,
      };

  const black = selfIsWhite
    ? {
        uid: candidate.uid,
        name: sanitizeDisplayName(candidate.displayName),
        country: sanitizeCountry(candidate.country),
        platform: sanitizePlatform(candidate.platform),
        elo: candidate.elo,
      }
    : {
        uid: verifiedSelfProfile.playerId,
        name: sanitizeDisplayName(verifiedSelfProfile.name),
        country: sanitizeCountry(verifiedSelfProfile.country),
        platform: sanitizePlatform(verifiedSelfProfile.platform),
        elo: verifiedSelfProfile.elo,
      };

  const batch = writeBatch(db);
  batch.set(doc(db, 'matches', matchId), {
    matchId,
    code: generateRoomCode(),
    title: sanitizeRoomTitle(`${white.name} vs ${black.name}`, 'Cloud Match'),
    timeControlId: candidate.timeControlId,
    isPrivate: false,
    status: 'playing',
    createdByUid: selfProfile.playerId,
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

  batch.update(doc(db, 'matchmakingQueue', candidate.uid), {
    status: 'matched',
    matchedMatchId: matchId,
    matchedByUid: selfProfile.playerId,
    updatedAt: serverTimestamp(),
  });

  await withFirestoreRetry(OperationType.WRITE, `matches/${matchId}`, async () => {
    await batch.commit();
  });
  await deleteDoc(doc(db, 'matchmakingQueue', selfProfile.playerId)).catch(() => undefined);
  return matchId;
}

const QUEUE_STALE_MS = 3 * 60_000;

export function findBestCloudQueueCandidate(
  selfUid: string,
  selfCountryRaw: string,
  selfPlatformRaw: ClientPlatform,
  selfElo: number,
  timeControlId: OnlineTimeControlId,
  targetPlatform: PlatformFilter,
  targetCountryRaw: string,
  tickets: CloudQueueTicket[],
  elapsedWaitMs = 0
): CloudQueueTicket | null {
  const now = Date.now();
  const targetCountry = sanitizeTargetCountry(targetCountryRaw);
  const myCountry = sanitizeCountry(selfCountryRaw);
  const myPlatform = sanitizePlatform(selfPlatformRaw);
  const relaxFilters = elapsedWaitMs >= 15_000;
  const relaxTimeControl = elapsedWaitMs >= 30_000;

  const eligible = tickets
    .filter((cand) => {
      if (cand.uid === selfUid || cand.status !== 'searching') return false;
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
  targetPlatform: PlatformFilter,
  targetCountryRaw: string,
  openRooms: OnlineRoomSummary[],
  elapsedWaitMs = 0
): OnlineRoomSummary | null {
  const now = Date.now();
  const targetCountry = sanitizeTargetCountry(targetCountryRaw);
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
      if (!host) return false;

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
  targetPlatform: PlatformFilter,
  targetCountryRaw: string
): Promise<{ matchedMatchId: string | null }> {
  const selfUid = requireSignedInUid(selfProfile.playerId);
  const authoritativeElo = await fetchAuthoritativeElo(selfUid);
  const verifiedSelfProfile: OnlinePlayerProfile = {
    ...selfProfile,
    playerId: selfUid,
    elo: authoritativeElo,
  };
  const targetCountry = sanitizeTargetCountry(targetCountryRaw);
  const myCountry = sanitizeCountry(verifiedSelfProfile.country);
  const myPlatform = sanitizePlatform(verifiedSelfProfile.platform);
  const myName = sanitizeDisplayName(verifiedSelfProfile.name);

  // 1. Check active queue entries for compatible cross-platform players (freshest first)
  try {
    const queueSnap = await getDocs(
      query(collection(db, 'matchmakingQueue'), where('status', '==', 'searching'), limit(80))
    );
    const tickets: CloudQueueTicket[] = queueSnap.docs.map((d) => {
      const raw = d.data() as Record<string, unknown>;
      return {
        uid: String(raw.uid ?? d.id),
        displayName: String(raw.displayName ?? 'Player'),
        country: sanitizeCountry(String(raw.country ?? 'INTL')),
        platform: sanitizePlatform(String(raw.platform ?? 'web')),
        elo: Number(raw.elo ?? 1200),
        timeControlId: (raw.timeControlId as OnlineTimeControlId) ?? '5+0',
        targetPlatform: (raw.targetPlatform as PlatformFilter) ?? 'all',
        targetCountry: sanitizeTargetCountry(String(raw.targetCountry ?? 'ALL')),
        status: 'searching',
        matchedMatchId: '',
        matchedByUid: '',
        updatedAtMs: toMs(raw.updatedAt),
      };
    });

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
      return { matchedMatchId: matchId };
    }
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, 'matchmakingQueue');
  }

  // 2. Check open public waiting matches
  try {
    const openSnap = await getDocs(
      query(collection(db, 'matches'), where('isPrivate', '==', false), limit(50))
    );
    const summaries = openSnap.docs
      .map((d) => mapMatchDocToSummary(d.data() as FirestoreMatchDoc));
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
        const joinedId = await joinCloudMatchDocument(
          targetSnap.data() as FirestoreMatchDoc,
          verifiedSelfProfile
        );
        return { matchedMatchId: joinedId };
      }
    }
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, 'matches');
  }

  // 3. Register or reset self ticket in global waiting queue
  const ticketRef = doc(db, 'matchmakingQueue', verifiedSelfProfile.playerId);
  try {
    const existingSnap = await getDoc(ticketRef);
    if (existingSnap.exists()) {
      await updateDoc(ticketRef, {
        displayName: myName,
        country: myCountry,
        platform: myPlatform,
        elo: verifiedSelfProfile.elo,
        timeControlId,
        targetPlatform,
        targetCountry,
        status: 'searching',
        matchedMatchId: '',
        matchedByUid: '',
        updatedAt: serverTimestamp(),
      });
    } else {
      await setDoc(ticketRef, {
        uid: verifiedSelfProfile.playerId,
        displayName: myName,
        country: myCountry,
        platform: myPlatform,
        elo: verifiedSelfProfile.elo,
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
    return { matchedMatchId: null };
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, `matchmakingQueue/${selfProfile.playerId}`);
  }
}

export async function touchCloudQueueTicket(uid: string): Promise<void> {
  const path = `matchmakingQueue/${uid}`;
  const ref = doc(db, 'matchmakingQueue', uid);
  await withFirestoreRetry(OperationType.UPDATE, path, async () => {
    await runTransaction(db, async (tx) => {
      const snap = await tx.get(ref);
      if (!snap.exists()) return;
      const data = snap.data() as Record<string, unknown>;
      if (data.status !== 'searching') return;
      tx.update(ref, {
        updatedAt: serverTimestamp(),
      });
    });
  });
}

export async function cancelCloudQueueSearch(uid: string): Promise<void> {
  const path = `matchmakingQueue/${uid}`;
  await withFirestoreRetry(OperationType.DELETE, path, async () => {
    await deleteDoc(doc(db, 'matchmakingQueue', uid));
  });
}

export async function createCloudRoom(
  selfProfile: OnlinePlayerProfile,
  titleRaw: string,
  timeControlId: OnlineTimeControlId,
  preferredSide: 'random' | 'w' | 'b',
  isPrivate: boolean
): Promise<string> {
  const selfUid = requireSignedInUid(selfProfile.playerId);
  const authoritativeElo = await fetchAuthoritativeElo(selfUid);
  const matchId = generateId('match');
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

  const code = generateRoomCode();
  const batch = writeBatch(db);
  batch.set(doc(db, 'matches', matchId), {
    matchId,
    code,
    title: sanitizeRoomTitle(titleRaw, myName),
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
    fen: new Chess().fen(),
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
  batch.set(doc(db, 'roomCodes', code), {
    code,
    matchId,
    createdByUid: selfUid,
    createdAt: serverTimestamp(),
  });

  await withFirestoreRetry(OperationType.CREATE, `matches/${matchId}`, async () => {
    await batch.commit();
  });
  await deleteDoc(doc(db, 'matchmakingQueue', selfUid)).catch(() => undefined);
  return matchId;
}

async function joinCloudMatchDocument(
  m: FirestoreMatchDoc,
  selfProfile: OnlinePlayerProfile
): Promise<string> {
  const selfUid = requireSignedInUid(selfProfile.playerId);
  const path = `matches/${m.matchId}`;
  const matchRef = doc(db, 'matches', m.matchId);
  const rankingRef = doc(db, 'rankings', selfUid);
  const myName = sanitizeDisplayName(selfProfile.name);
  const myCountry = sanitizeCountry(selfProfile.country);
  const myPlatform = sanitizePlatform(selfProfile.platform);

  await withFirestoreRetry(OperationType.UPDATE, path, async () => {
    await runTransaction(db, async (tx) => {
      const [snap, rankSnap] = await Promise.all([tx.get(matchRef), tx.get(rankingRef)]);
      if (!snap.exists()) return;
      const current = snap.data() as FirestoreMatchDoc;
      if (current.whiteUid === selfUid || current.blackUid === selfUid) {
        return;
      }
      const rawElo = rankSnap.exists()
        ? Number((rankSnap.data() as Record<string, unknown>).elo)
        : 1200;
      const authoritativeElo =
        Number.isFinite(rawElo) && rawElo >= 400 && rawElo <= 3500 ? Math.round(rawElo) : 1200;

      if (current.status === 'waiting' && current.whiteUid === '') {
        tx.update(matchRef, {
          whiteUid: selfUid,
          whiteName: myName,
          whiteCountry: myCountry,
          whitePlatform: myPlatform,
          whiteElo: authoritativeElo,
          status: 'playing',
          updatedAt: serverTimestamp(),
        });
      } else if (current.status === 'waiting' && current.blackUid === '') {
        tx.update(matchRef, {
          blackUid: selfUid,
          blackName: myName,
          blackCountry: myCountry,
          blackPlatform: myPlatform,
          blackElo: authoritativeElo,
          status: 'playing',
          updatedAt: serverTimestamp(),
        });
      }
    });
  });
  await deleteDoc(doc(db, 'matchmakingQueue', selfUid)).catch(() => undefined);
  return m.matchId;
}

export async function joinCloudRoomByIdOrCode(
  roomIdOrCode: string,
  selfProfile: OnlinePlayerProfile,
  asSpectator = false
): Promise<string | null> {
  const selfUid = requireSignedInUid(selfProfile.playerId);
  const cleaned = roomIdOrCode.trim();
  if (!cleaned) return null;

  try {
    if (cleaned.startsWith('match_')) {
      const snap = await getDoc(doc(db, 'matches', cleaned));
      if (!snap.exists()) return null;
      const m = snap.data() as FirestoreMatchDoc;
      const isParticipant = m.whiteUid === selfUid || m.blackUid === selfUid;
      if (m.isPrivate && !isParticipant) {
        return null;
      }
      if (asSpectator) {
        return m.isPrivate && !isParticipant ? null : m.matchId;
      }
      return await joinCloudMatchDocument(m, selfProfile);
    }

    const upperCode = cleaned.toUpperCase();
    if (/^[A-Z0-9]{6}$/.test(upperCode)) {
      const codeSnap = await getDoc(doc(db, 'roomCodes', upperCode));
      if (codeSnap.exists()) {
        const indexedMatchId = String((codeSnap.data() as Record<string, unknown>).matchId ?? '');
        if (indexedMatchId) {
          const matchSnap = await getDoc(doc(db, 'matches', indexedMatchId));
          if (matchSnap.exists()) {
            const m = matchSnap.data() as FirestoreMatchDoc;
            const isParticipant = m.whiteUid === selfUid || m.blackUid === selfUid;
            if (asSpectator) {
              return m.isPrivate && !isParticipant ? null : m.matchId;
            }
            return await joinCloudMatchDocument(m, selfProfile);
          }
        }
      }
    }

    const publicCodeSnap = await getDocs(
      query(
        collection(db, 'matches'),
        where('isPrivate', '==', false),
        where('code', '==', upperCode),
        limit(1)
      )
    );
    if (publicCodeSnap.empty) return null;
    const m = publicCodeSnap.docs[0].data() as FirestoreMatchDoc;
    return asSpectator ? m.matchId : await joinCloudMatchDocument(m, selfProfile);
  } catch (error) {
    handleFirestoreError(error, OperationType.GET, `matches/${cleaned}`);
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

  // Server-authoritative chess legality, turn-ownership, and clock verification (with retry & token recovery)
  const validateUrl = buildApiUrl(API_ROUTES.chessValidateMove);
  if (validateUrl) {
    const maxAttempts = 3;
    let forceRefreshFbToken = false;

    for (let attempt = 1; attempt <= maxAttempts; attempt++) {
      try {
        const fbToken = await getFirebaseIdToken(forceRefreshFbToken);
        if (!fbToken) {
          if (attempt < maxAttempts) {
            forceRefreshFbToken = true;
            await delayMs(250 * attempt);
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
          9000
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
  const matchRef = doc(db, 'matches', match.matchId);

  return withFirestoreRetry(OperationType.UPDATE, path, async () => {
    let committed = false;
    await runTransaction(db, async (tx) => {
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
          : Math.max(0, Date.now() - toMs(current.updatedAt));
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
    if (action.type === 'offer') {
      await updateDoc(doc(db, 'matches', matchId), {
        drawOfferBy: action.side,
        updatedAt: serverTimestamp(),
      });
    } else if (action.accept) {
      await updateDoc(doc(db, 'matches', matchId), {
        status: 'finished',
        winner: 'draw',
        endReason: 'draw_agreement',
        drawOfferBy: '',
        updatedAt: serverTimestamp(),
      });
    } else {
      await updateDoc(doc(db, 'matches', matchId), {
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
    await updateDoc(doc(db, 'matches', matchId), {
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
  const matchRef = doc(db, 'matches', matchId);
  return withFirestoreRetry(OperationType.UPDATE, path, async () => {
    let claimed = false;
    await runTransaction(db, async (tx) => {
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
    await setDoc(doc(db, 'matches', matchId, 'chat', msgId), {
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
    const markerRef = doc(db, 'rankings', selfUid, 'appliedMatches', match.matchId);
    const rankingRef = doc(db, 'rankings', selfUid);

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

    const batch = writeBatch(db);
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

export async function deleteWaitingCloudMatch(matchId: string, code?: string): Promise<void> {
  const path = `matches/${matchId}`;
  try {
    await deleteDoc(doc(db, 'matches', matchId));
    if (code && /^[A-Z0-9]{6}$/.test(code)) {
      await deleteDoc(doc(db, 'roomCodes', code)).catch(() => undefined);
    }
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}
