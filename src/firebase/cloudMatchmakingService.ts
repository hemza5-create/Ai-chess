import { Chess, type Square } from 'chess.js';
import {
  collection,
  deleteDoc,
  doc,
  enableNetwork,
  getDoc,
  getDocFromCache,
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
  type DocumentData,
  type DocumentReference,
  type DocumentSnapshot,
  type Firestore,
  type Query,
  type QuerySnapshot,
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
  delayMs,
  getEstimatedServerTimestampMs,
  prewarmAuthorizedBackendSession,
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
  if (globalThis.crypto?.getRandomValues) {
    const arr = new Uint32Array(1);
    // Avoid modulo bias across 1,000,000 values (largest multiple of 1e6 below 2^32 is 4,294,000,000)
    const limitVal = 4_294_000_000;
    let value = 0;
    do {
      globalThis.crypto.getRandomValues(arr);
      value = arr[0];
    } while (value >= limitVal);
    return String(value % 1_000_000).padStart(6, '0');
  }
  return String(Math.floor(Math.random() * 1_000_000)).padStart(6, '0');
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

export function calibrateClockFromKnownServerTimestamp(ts: unknown, localInitiatedMs: number): void {
  calibrateFirestoreClockFromCommit(ts, localInitiatedMs);
}

export function extractNormalizedRoomCode(raw: string): string {
  const trimmed = raw.trim();
  if (!trimmed) return '';
  if (trimmed.startsWith('match_')) {
    return trimmed;
  }
  try {
    if (/^https?:\/\//i.test(trimmed) || trimmed.includes('challenge=') || trimmed.includes('room=')) {
      const parsed = /^https?:\/\//i.test(trimmed)
        ? new URL(trimmed)
        : new URL(`https://local.invalid/?${trimmed.replace(/^[/?]+/, '')}`);
      const roomParam = (
        parsed.searchParams.get('challenge') ?? parsed.searchParams.get('room')
      )?.trim();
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
  return 0;
}

export const CLOUD_WAITING_ROOM_IDLE_TTL_MS = 10 * 60_000;
export const CLOUD_PLAYING_ROOM_CLOCK_GRACE_MS = 2 * 60_000;
export const CLOUD_PLAYING_ROOM_MAX_IDLE_MS = 35 * 60_000;
const ORPHANED_OWN_WAITING_GRACE_MS = 10_000;
const RTDB_WAITING_PRESENCE_GRACE_MS = 20_000;
const STALE_ROOM_CLEANUP_COOLDOWN_MS = 30_000;
const ROOM_STATUS_SORT_ORDER: Record<'waiting' | 'playing' | 'finished', number> = {
  waiting: 0,
  playing: 1,
  finished: 2,
};

const staleRoomCleanupAttempts = new Map<string, number>();

export function isRoomSummaryActive(
  room: OnlineRoomSummary,
  nowMs: number = getSynchronizedServerNowMs(),
  allowPrivate = false
): boolean {
  if (!room || !room.roomId) return false;
  if (!allowPrivate && room.isPrivate) return false;
  if (room.status !== 'waiting' && room.status !== 'playing') return false;

  const hasWhite = Boolean(room.white?.playerId);
  const hasBlack = Boolean(room.black?.playerId);
  if (!hasWhite && !hasBlack) return false;

  const lastActivityMs = Math.max(room.createdAt || 0, room.updatedAt || 0);
  if (room.status === 'waiting') {
    if (hasWhite === hasBlack) return false;
    const hostSeat = room.white ?? room.black;
    if (!hostSeat || hostSeat.connected === false) return false;
    if (lastActivityMs > 0 && nowMs - lastActivityMs > CLOUD_WAITING_ROOM_IDLE_TTL_MS) {
      return false;
    }
    return true;
  }

  if (!hasWhite || !hasBlack || room.white!.playerId === room.black!.playerId) {
    return false;
  }
  if (room.white?.connected === false && room.black?.connected === false) {
    return false;
  }
  if (lastActivityMs > 0 && nowMs - lastActivityMs > CLOUD_PLAYING_ROOM_MAX_IDLE_MS) {
    return false;
  }
  return true;
}

export function isCloudMatchDocLive(
  d: FirestoreMatchDoc | null | undefined,
  nowMs: number = getSynchronizedServerNowMs(),
  allowPrivate = false
): boolean {
  if (!d || !d.matchId) return false;
  if (!allowPrivate && d.isPrivate) return false;
  if (d.status !== 'waiting' && d.status !== 'playing') return false;

  const hasWhite = Boolean(d.whiteUid);
  const hasBlack = Boolean(d.blackUid);
  if (!hasWhite && !hasBlack) return false;

  const lastActivityMs = Math.max(toMs(d.createdAt), toMs(d.updatedAt));
  if (lastActivityMs === 0) return false;
  if (d.status === 'waiting') {
    if (hasWhite === hasBlack) return false;
    return nowMs - lastActivityMs <= CLOUD_WAITING_ROOM_IDLE_TTL_MS;
  }

  if (!hasWhite || !hasBlack || d.whiteUid === d.blackUid) {
    return false;
  }
  const elapsedMs = Math.max(0, nowMs - lastActivityMs);
  if (elapsedMs > CLOUD_PLAYING_ROOM_MAX_IDLE_MS) {
    return false;
  }
  const activeClockMs = d.turn === 'b' ? d.blackTimeMs : d.whiteTimeMs;
  if (Number.isFinite(activeClockMs) && activeClockMs - elapsedMs < -CLOUD_PLAYING_ROOM_CLOCK_GRACE_MS) {
    return false;
  }
  return true;
}

function mapMatchDocToSummary(d: FirestoreMatchDoc): OnlineRoomSummary {
  const nowFallback = getSynchronizedServerNowMs();
  const createdAt = toMs(d.createdAt) || nowFallback;
  const updatedAt = toMs(d.updatedAt ?? d.createdAt) || nowFallback;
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
    createdAt,
    updatedAt,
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

export const createCloudRoom = onRequest(async (req, res) => {
  try {
    const auth = getAuth();
    const currentUser = auth.currentUser;
    

    if (!currentUser) {
      throw createCodedCloudError('unauthenticated', 'Sign in required');
    }

    const { uid, name, country, platform } = req.body;
    if (!uid || uid !== currentUser.uid) {
      throw createCodedCloudError('permission-denied', 'User mismatch');
    }

    const db = getFirestore(app);
    const batch = db.batch();

    let roomCode = '';
    let isUnique = false;
    const chars = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789';

    while (!isUnique) {
      roomCode = Array.from({ length: 6 }, () =>
        chars.charAt(Math.floor(Math.random() * chars.length))
      ).join('');

      const codeRef = db.collection('codes').doc(roomCode);
      const doc = await codeRef.get();
      if (!doc.exists) {
        isUnique = true;
      }
    }

    const matchRef = db.collection('matches').doc();

    const matchData = {
      code: roomCode,
      title: 'Chess Match',
      timeControlId: '10+0',
      isPrivate: false,
      status: 'waiting',
      createdById: uid,
      whiteUid: uid,
      whiteName: name,
      whiteCountry: country,
      whitePlatform: platform,
      whiteElo: 0,
      blackUid: '',
      blackName: '',
      blackCountry: '',
      blackPlatform: '',
      blackElo: 0,
      fen: 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1',
      turn: 'w',
      whiteTimeMs: 600000,
      blackTimeMs: 600000,
      createdAt: FieldValue.serverTimestamp(),
      updatedAt: FieldValue.serverTimestamp(),
      matchId: matchRef.id,
      gameMode: 'ranked',
      rated: false,
      variant: 'standard',
    };

    batch.set(matchRef, matchData);
    batch.set(db.collection('codes').doc(roomCode), { matchId: matchRef.id });

    await batch.commit();

    res.status(200).json({ status: 'success', matchId: matchRef.id, code: roomCode });
  } catch (error: any) {
    res.status(500).json({ status: 'error', code: error.code || 'unknown', message: error.message });
  }
  );
    final data = userDoc.data() as Map<String, dynamic>?;
    final eloVal = data?['elo'];
    if (eloVal is int && eloVal >= 400 && eloVal <= 3500) {
      rawElo = eloVal;
    }
  }

  final String safeName = name.trim().isEmpty
      ? 'Player'
      : (name.trim().length > 32 ? name.trim().substring(0, 32) : name.trim());
  final String safeCountry = RegExp(r'^[A-Z]{2,8}$').hasMatch(country.trim().toUpperCase())
      ? country.trim().toUpperCase()
      : 'INTL';

  export async function createCloudRoom( uid: string, name: string, country: string, platform: string): Promise<{ matchId: string; code: string }> {
  const db = getFirestore();
  const matchId = doc(collection(db, 'matches')).id;

  let code: string;
  let isUnique = false;
  do {
    code = Math.random().toString(36).substring(2, 8).toUpperCase();
    const codeDoc = await getDoc(doc(db, 'roomCodes', code));
    isUnique = !codeDoc.exists();
  } while (!isUnique);

  const matchData = {
    matchId,
    code,
    title: 'Chess Match',
    timeControl: '10+0',
    isPrivate: false,
    status: 'waiting',
    createdByUid: uid,
    whiteUid: uid,
    whiteName: name,
    whiteCountry: country,
    whitePlatform: platform,
    whiteElo: 1200,
    blackUid: '',
    blackName: '',
    blackCountry: '',
    blackPlatform: '',
    blackElo: 0,
    fen: 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1',
    term: 'w',
    whiteTimeMs: 600000,
    blackTimeMs: 600000,
    lastMove: null,
    moveCount: 0,
    moves: [],
    winner: null,
    endReason: null,
    drawOfferBy: null,
},
  final WriteBatch batch = db.batch();

  batch.set(db.collection('matches').doc(matchId), matchData);
  batch.set(db.collection('roomCodes').doc(roomCode), {
    'code': roomCode,
    'matchId': matchId,
    'createdByUid': uid,
    'createdAt': FieldValue.serverTimestamp(),
  });

  await batch.commit();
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

function resolveAuthoritativeRankElo(data: Record<string, unknown> | undefined | null): number {
  if (!data || typeof data.elo !== 'number') return 1200;
  return Number.isInteger(data.elo) && data.elo >= 400 && data.elo <= 3500 ? data.elo : 1200;
}

function hasValidRankingSchemaFields(data: Record<string, unknown>, expectedUid: string): boolean {
  const elo = data.elo;
  const bestElo = data.bestElo;
  const wins = data.wins;
  const losses = data.losses;
  const draws = data.draws;
  const gamesPlayed = data.gamesPlayed;
  const streak = data.streak;
  return (
    data.uid === expectedUid &&
    typeof elo === 'number' &&
    Number.isInteger(elo) &&
    elo >= 400 &&
    elo <= 3500 &&
    typeof bestElo === 'number' &&
    Number.isInteger(bestElo) &&
    bestElo >= elo &&
    bestElo <= 3500 &&
    typeof wins === 'number' &&
    Number.isInteger(wins) &&
    wins >= 0 &&
    typeof losses === 'number' &&
    Number.isInteger(losses) &&
    losses >= 0 &&
    typeof draws === 'number' &&
    Number.isInteger(draws) &&
    draws >= 0 &&
    typeof gamesPlayed === 'number' &&
    Number.isInteger(gamesPlayed) &&
    gamesPlayed === wins + losses + draws &&
    typeof streak === 'number' &&
    Number.isInteger(streak) &&
    Boolean(data.createdAt && typeof data.createdAt === 'object') &&
    (!('lastMatchId' in data) || (typeof data.lastMatchId === 'string' && data.lastMatchId.length >= 2))
  );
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
      return resolveAuthoritativeRankElo(snapOrTimeout.data() as Record<string, unknown>);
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
    const snap = await getDocPreferServer(ref);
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
      hasValidRankingSchemaFields(data, uid) &&
      (data.displayName !== displayName ||
        data.country !== country ||
        data.platform !== platform)
    ) {
      try {
        await updateDoc(ref, {
          displayName,
          country,
          platform,
          updatedAt: serverTimestamp(),
        });
      } catch (updateErr) {
        const details = extractCloudErrorDetails(updateErr);
        if (details.code !== 'permission-denied') {
          throw updateErr;
        }
        console.warn('[CloudProfile] Skipped ranking metadata sync due to legacy document constraints.');
      }
    }

    return {
      playerId: playerIdentity.uid,
      name: typeof data.displayName === 'string' && data.displayName ? data.displayName : displayName,
      country: typeof data.country === 'string' && data.country ? data.country : country,
      platform: typeof data.platform === 'string' && data.platform ? sanitizePlatform(data.platform) : platform,
      elo: resolveAuthoritativeRankElo(data),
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

const FIRESTORE_RETRY_BACKOFF_MS = [180, 450, 950] as const;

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

const SNAPSHOT_RETRY_BACKOFF_MS = [200, 600, 1400, 2600, 4200] as const;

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

    if (wasReconnecting) {
      void enableNetwork(currentDb).catch(() => undefined);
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

      // Retries exhausted or non-retryable failure -> report structured error AND auto-reattach cleanly
      reportSnapshotError(error, operationType, path, onError);
      if (details.isRetryable || isAssertion) {
        const triggerFinalRecovery = () => {
          if (disposed) return;
          clearRecoveryHooks();
          retryAttempt = 0;
          subscribeOnce();
        };
        registerWakeListeners(triggerFinalRecovery);
        if (typeof navigator === 'undefined' || navigator.onLine !== false) {
          retryTimer = globalThis.setTimeout(
            triggerFinalRecovery,
            14_000 + Math.round(Math.random() * 1500)
          );
        }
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
        limit(35)
      );
      const onDataChange = (snapshot: QuerySnapshot<DocumentData>) => {
        if (!snapshot.metadata.fromCache) {
          onTick();
        }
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
      };
      return onSnapshot(q, { includeMetadataChanges: true }, onDataChange, onErr);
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
    updatedAtMs: toMs(raw.updatedAt) || getSynchronizedServerNowMs(),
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
        limit(40)
      );
      const onDataChange = (snapshot: QuerySnapshot<DocumentData>) => {
        if (!snapshot.metadata.fromCache) {
          onTick();
        }
        searchingTickets = snapshot.docs.map((d) =>
          mapQueueTicketDoc(d.id, d.data() as Record<string, unknown>)
        );
        emitMerged();
      };
      return onSnapshot(q, { includeMetadataChanges: true }, onDataChange, onErr);
    },
    onError,
    syncCallbacks
  );

  const unsubSelf = activeSelfUid
    ? subscribeResilientSnapshot(
        OperationType.GET,
        `${path}/${activeSelfUid}`,
        (onErr, onTick) => {
          const onDataChange = (snap: DocumentSnapshot<DocumentData>) => {
            if (!snap.metadata.fromCache) {
              onTick();
            }
            selfTicket = snap.exists()
              ? mapQueueTicketDoc(snap.id, snap.data() as Record<string, unknown>)
              : null;
            emitMerged();
          };
          return onSnapshot(
            doc(getDb(), path, activeSelfUid),
            { includeMetadataChanges: true },
            onDataChange,
            onErr
          );
        },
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
  syncCallbacks?: SnapshotSyncCallbacks,
  options?: {
    onObservedRawDocs?: (docs: FirestoreMatchDoc[], fromCache: boolean) => void;
  }
): Unsubscribe {
  const path = 'matches';
  let disposed = false;
  let hasFirestoreSnapshot = false;
  let latestDocs: FirestoreMatchDoc[] = [];

  // Optional live RTDB presence overlay so rooms vanish immediately when a host drops offline
  let rtdbConnected = false;
  let rtdbRoomsLoaded = false;
  let rtdbUnreadable = false;
  let liveRtdbRoomIds = new Set<string>();
  const seenRtdbRoomIds = new Set<string>();

  const emitFilteredRooms = () => {
    if (disposed || !hasFirestoreSnapshot) return;
    const nowMs = getSynchronizedServerNowMs();
    const list = latestDocs
      .filter((d) => {
        if (!isCloudMatchDocLive(d, nowMs, false)) return false;
        if (!rtdbUnreadable && rtdbRoomsLoaded) {
          if (seenRtdbRoomIds.has(d.matchId) && !liveRtdbRoomIds.has(d.matchId)) {
            return false;
          }
          if (d.status === 'waiting' && rtdbConnected && !liveRtdbRoomIds.has(d.matchId)) {
            const lastActivityMs = Math.max(toMs(d.createdAt), toMs(d.updatedAt));
            if (nowMs - lastActivityMs > RTDB_WAITING_PRESENCE_GRACE_MS) {
              return false;
            }
          }
        }
        return true;
      })
      .map((d) => mapMatchDocToSummary(d))
      .sort((a, b) => {
        const statusDiff = ROOM_STATUS_SORT_ORDER[a.status] - ROOM_STATUS_SORT_ORDER[b.status];
        return statusDiff !== 0 ? statusDiff : b.createdAt - a.createdAt;
      });
    onData(list);
  };

  let unsubRtdbConnected: (() => void) | null = null;
  let unsubRtdbRooms: (() => void) | null = null;
  const rtdb = resolveRealtimeDbForRooms();
  if (rtdb) {
    try {
      unsubRtdbConnected = onValue(
        ref(rtdb, '.info/connected'),
        (snap) => {
          if (disposed) return;
          rtdbConnected = snap.val() === true;
          if (rtdbConnected && rtdbRoomsLoaded) {
            emitFilteredRooms();
          }
        },
        () => {
          rtdbConnected = false;
        }
      );
      unsubRtdbRooms = onValue(
        ref(rtdb, 'rooms'),
        (snap) => {
          if (disposed) return;
          const nextIds = new Set<string>();
          if (snap.exists()) {
            const val = snap.val();
            if (val && typeof val === 'object') {
              for (const roomKey of Object.keys(val as Record<string, unknown>)) {
                nextIds.add(roomKey);
                seenRtdbRoomIds.add(roomKey);
              }
            }
          }
          liveRtdbRoomIds = nextIds;
          rtdbRoomsLoaded = true;
          rtdbUnreadable = false;
          emitFilteredRooms();
        },
        () => {
          if (disposed) return;
          rtdbUnreadable = true;
          rtdbRoomsLoaded = false;
          emitFilteredRooms();
        }
      );
    } catch {
      rtdbUnreadable = true;
    }
  }

  // Zero-read local timer to prune rooms whose waiting TTL or playing clock expires while lobby stays open
  const expiryTimer = globalThis.setInterval(() => {
    emitFilteredRooms();
  }, 30_000);

  let deferredCleanupTimer: ReturnType<typeof globalThis.setTimeout> | null = null;

  const unsubFirestore = subscribeResilientSnapshot(
    OperationType.LIST,
    path,
    (onErr, onTick) => {
      const q = query(
        collection(getDb(), path),
        where('isPrivate', '==', false),
        limit(40)
      );
      const onDataChange = (snapshot: QuerySnapshot<DocumentData>) => {
        if (disposed) return;
        const fromCache = snapshot.metadata.fromCache;
        if (!fromCache) {
          onTick();
        }
        hasFirestoreSnapshot = true;
        latestDocs = snapshot.docs.map((d) => d.data() as FirestoreMatchDoc);
        emitFilteredRooms();

        if (options?.onObservedRawDocs && latestDocs.length > 0) {
          const snapshotCopy = latestDocs;
          if (deferredCleanupTimer !== null) {
            globalThis.clearTimeout(deferredCleanupTimer);
          }
          deferredCleanupTimer = globalThis.setTimeout(() => {
            deferredCleanupTimer = null;
            if (!disposed) {
              options.onObservedRawDocs?.(snapshotCopy, fromCache);
            }
          }, 0);
        }
      };
      return onSnapshot(q, { includeMetadataChanges: true }, onDataChange, onErr);
    },
    (err) => {
      if (!disposed) {
        onError?.(err);
      }
    },
    syncCallbacks
  );

  return () => {
    disposed = true;
    globalThis.clearInterval(expiryTimer);
    if (deferredCleanupTimer !== null) {
      globalThis.clearTimeout(deferredCleanupTimer);
      deferredCleanupTimer = null;
    }
    unsubFirestore();
    try {
      unsubRtdbConnected?.();
    } catch {
      // ignore
    }
    try {
      unsubRtdbRooms?.();
    } catch {
      // ignore
    }
  };
}

export async function fetchCachedCloudMatchSnapshot(
  matchId: string
): Promise<FirestoreMatchDoc | null> {
  if (!matchId) return null;
  try {
    const targetDb = getDb();
    if (isFirestoreInstancePoisoned(targetDb)) return null;
    const snap = await getDocFromCache(doc(targetDb, 'matches', matchId));
    return snap.exists() ? (snap.data() as FirestoreMatchDoc) : null;
  } catch {
    return null;
  }
}

export function areCloudMatchDocsEqual(
  prev: FirestoreMatchDoc | null,
  next: FirestoreMatchDoc | null
): boolean {
  if (prev === next) return true;
  if (!prev || !next) return false;
  if (
    prev.matchId !== next.matchId ||
    prev.code !== next.code ||
    prev.title !== next.title ||
    prev.timeControlId !== next.timeControlId ||
    prev.isPrivate !== next.isPrivate ||
    prev.status !== next.status ||
    prev.createdByUid !== next.createdByUid ||
    prev.whiteUid !== next.whiteUid ||
    prev.whiteName !== next.whiteName ||
    prev.whiteCountry !== next.whiteCountry ||
    prev.whitePlatform !== next.whitePlatform ||
    prev.whiteElo !== next.whiteElo ||
    prev.blackUid !== next.blackUid ||
    prev.blackName !== next.blackName ||
    prev.blackCountry !== next.blackCountry ||
    prev.blackPlatform !== next.blackPlatform ||
    prev.blackElo !== next.blackElo ||
    prev.fen !== next.fen ||
    prev.turn !== next.turn ||
    prev.whiteTimeMs !== next.whiteTimeMs ||
    prev.blackTimeMs !== next.blackTimeMs ||
    prev.lastMoveFrom !== next.lastMoveFrom ||
    prev.lastMoveTo !== next.lastMoveTo ||
    prev.lastMoveSan !== next.lastMoveSan ||
    prev.moveCount !== next.moveCount ||
    prev.winner !== next.winner ||
    prev.endReason !== next.endReason ||
    prev.drawOfferBy !== next.drawOfferBy ||
    toMs(prev.updatedAt) !== toMs(next.updatedAt)
  ) {
    return false;
  }
  const prevMoves = prev.movesSan ?? [];
  const nextMoves = next.movesSan ?? [];
  if (prevMoves.length !== nextMoves.length) return false;
  for (let i = prevMoves.length - 1; i >= 0; i -= 1) {
    if (prevMoves[i] !== nextMoves[i]) return false;
  }
  return true;
}

export async function fetchCloudMatchSnapshot(matchId: string): Promise<FirestoreMatchDoc | null> {
  const path = `matches/${matchId}`;
  return withFirestoreRetry(OperationType.GET, path, async () => {
    const snap = await getDocFromServer(doc(getDb(), 'matches', matchId));
    return snap.exists() ? (snap.data() as FirestoreMatchDoc) : null;
  });
}

export interface CloudSnapshotMeta {
  fromCache: boolean;
  hasPendingWrites: boolean;
}

export function isCloudMatchSnapshotNewerOrEqual(
  prev: FirestoreMatchDoc | null,
  next: FirestoreMatchDoc
): boolean {
  if (!prev || prev.matchId !== next.matchId) return true;
  if (next.moveCount > prev.moveCount) return true;
  if (next.moveCount < prev.moveCount) return false;
  if (prev.status === 'finished' && next.status !== 'finished') return false;
  if (prev.status === 'playing' && next.status === 'waiting') return false;
  if (prev.status === next.status) {
    const prevUpdated = toMs(prev.updatedAt);
    const nextUpdated = toMs(next.updatedAt);
    if (prevUpdated > 0 && nextUpdated > 0 && nextUpdated < prevUpdated) {
      return false;
    }
  }
  return true;
}

export function subscribeCloudMatch(
  matchId: string,
  onData: (match: FirestoreMatchDoc | null, meta: CloudSnapshotMeta) => void,
  onError?: (err: Error) => void,
  syncCallbacks?: SnapshotSyncCallbacks
): Unsubscribe {
  const path = `matches/${matchId}`;
  let disposed = false;
  const unsubscribe = subscribeResilientSnapshot(
    OperationType.GET,
    path,
    (onErr, onTick) => {
      const onDataChange = (snap: DocumentSnapshot<DocumentData>) => {
        if (disposed || snap.id !== matchId) return;
        const meta: CloudSnapshotMeta = {
          fromCache: snap.metadata.fromCache,
          hasPendingWrites: snap.metadata.hasPendingWrites,
        };
        if (!snap.exists()) {
          // Do not falsely tear down an active room from an unhydrated local cache miss
          if (meta.fromCache) {
            return;
          }
          onTick();
          onData(null, meta);
          return;
        }
        const data = snap.data() as FirestoreMatchDoc;
        if (data.matchId && data.matchId !== matchId) {
          return;
        }
        if (!meta.fromCache) {
          onTick();
        }
        onData(data, meta);
      };
      return onSnapshot(
        doc(getDb(), 'matches', matchId),
        { includeMetadataChanges: true },
        onDataChange,
        onErr
      );
    },
    (err) => {
      if (!disposed) {
        onError?.(err);
      }
    },
    syncCallbacks,
    6
  );
  return () => {
    disposed = true;
    unsubscribe();
  };
}

export function subscribeCloudMatchChat(
  matchId: string,
  onData: (messages: OnlineRoomChatMessage[]) => void,
  onError?: (err: Error) => void,
  syncCallbacks?: SnapshotSyncCallbacks
): Unsubscribe {
  const path = `matches/${matchId}/chat`;
  let disposed = false;
  const unsubscribe = subscribeResilientSnapshot(
    OperationType.LIST,
    path,
    (onErr, onTick) => {
      const q = query(collection(getDb(), 'matches', matchId, 'chat'), orderBy('createdAt', 'asc'), limit(40));
      const onDataChange = (snap: QuerySnapshot<DocumentData>) => {
        if (disposed) return;
        if (!snap.metadata.fromCache) {
          onTick();
        }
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
      };
      return onSnapshot(q, { includeMetadataChanges: true }, onDataChange, onErr);
    },
    (err) => {
      if (!disposed) {
        onError?.(err);
      }
    },
    syncCallbacks
  );
  return () => {
    disposed = true;
    unsubscribe();
  };
}

export type CloudJoinFailureReason =
  | 'not_found'
  | 'room_full_or_started'
  | 'room_finished'
  | 'private_restricted';

export interface CloudJoinRoomResult {
  matchId: string | null;
  reason?: CloudJoinFailureReason;
  initialDoc?: FirestoreMatchDoc | null;
}

export async function fetchLatestCloudMatchDoc(matchId: string): Promise<FirestoreMatchDoc | null> {
  if (!matchId) return null;
  try {
    const snap = await getDocFromServer(doc(getDb(), 'matches', matchId));
    return snap.exists() ? (snap.data() as FirestoreMatchDoc) : null;
  } catch {
    return null;
  }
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

          const selfElo = selfRankSnap.exists()
            ? resolveAuthoritativeRankElo(selfRankSnap.data() as Record<string, unknown>)
            : 1200;

          const candElo = candRankSnap.exists()
            ? resolveAuthoritativeRankElo(candRankSnap.data() as Record<string, unknown>)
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
      if (!isRoomSummaryActive(room, now, false) || room.status !== 'waiting') return false;
      if (room.white?.playerId === selfUid || room.black?.playerId === selfUid) return false;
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
    const queueSnap = await withFirestoreRetry(
      OperationType.LIST,
      'matchmakingQueue',
      () =>
        getDocsPreferServer(
          query(collection(getDb(), 'matchmakingQueue'), where('status', '==', 'searching'), limit(40))
        ),
      3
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
    const openSnap = await withFirestoreRetry(
      OperationType.LIST,
      'matches',
      () =>
        getDocsPreferServer(
          query(collection(getDb(), 'matches'), where('isPrivate', '==', false), limit(40))
        ),
      3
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
          const liveElo = rankSnap.exists()
            ? resolveAuthoritativeRankElo(rankSnap.data() as Record<string, unknown>)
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
  let joinedDoc: FirestoreMatchDoc | null = null;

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
      if (current.status === 'finished') {
        return 'room_finished';
      }
      if (!isCloudMatchDocLive(current, getSynchronizedServerNowMs(), true)) {
        return 'not_found';
      }
      if (current.whiteUid === selfUid || current.blackUid === selfUid) {
        joinedDoc = current;
        return 'already_participant';
      }
      if (current.status !== 'waiting') {
        return 'room_full_or_started';
      }

      const authoritativeElo = rankSnap.exists()
        ? resolveAuthoritativeRankElo(rankSnap.data() as Record<string, unknown>)
        : 1200;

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
        joinedDoc = {
          ...current,
          whiteUid: selfUid,
          whiteName: myName,
          whiteCountry: myCountry,
          whitePlatform: myPlatform,
          whiteElo: authoritativeElo,
          status: 'playing',
          updatedAt: undefined,
        };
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
        joinedDoc = {
          ...current,
          blackUid: selfUid,
          blackName: myName,
          blackCountry: myCountry,
          blackPlatform: myPlatform,
          blackElo: authoritativeElo,
          status: 'playing',
          updatedAt: undefined,
        };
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
    return { matchId: m.matchId, initialDoc: joinedDoc };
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

function buildCloudMoveUpdatePayload(
  base: FirestoreMatchDoc,
  from: string,
  to: string,
  promotion: string | undefined,
  elapsedMs: number
): { payload: Record<string, unknown>; nextMoveCount: number } | null {
  const chess = new Chess(base.fen);
  let moved;
  try {
    moved = chess.move({ from, to, promotion: promotion || 'q' });
  } catch {
    return null;
  }
  if (!moved) return null;

  const tc = ONLINE_TIME_CONTROLS[base.timeControlId] ?? ONLINE_TIME_CONTROLS['10+0'];
  const rawPrevClock = base.turn === 'w' ? base.whiteTimeMs : base.blackTimeMs;
  const activeTurnPrevMs =
    typeof rawPrevClock === 'number' && Number.isFinite(rawPrevClock)
      ? Math.max(0, Math.min(3_600_000, Math.trunc(rawPrevClock)))
      : tc.initialMs;

  const updatedAtMs = toMs(base.updatedAt);
  const rawElapsed =
    Number.isFinite(elapsedMs) && elapsedMs > 0
      ? elapsedMs
      : updatedAtMs > 0
      ? Math.max(0, getSynchronizedServerNowMs() - updatedAtMs)
      : 0;
  const safeElapsed = Number.isFinite(rawElapsed) ? Math.max(0, Math.trunc(rawElapsed)) : 0;
  const boundedElapsed = Math.min(activeTurnPrevMs, safeElapsed);
  const updatedActiveMs = Math.trunc(
    Math.max(0, Math.min(3_600_000, activeTurnPrevMs - boundedElapsed + tc.incrementMs))
  );

  let nextStatus: 'playing' | 'finished' = 'playing';
  let nextWinner: '' | 'w' | 'b' | 'draw' = '';
  let nextReason = '';

  if (chess.isCheckmate()) {
    nextStatus = 'finished';
    nextWinner = base.turn;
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

  const nextMoveCount = (Number.isFinite(base.moveCount) ? Math.trunc(base.moveCount) : 0) + 1;
  const nextMovesSan = [...(Array.isArray(base.movesSan) ? base.movesSan : []), moved.san].slice(-300);

  // Only mutate the moving side's clock so the opponent's clock stays byte-for-byte unchanged in Firestore rules
  const clockPatch =
    base.turn === 'w'
      ? { whiteTimeMs: updatedActiveMs }
      : { blackTimeMs: updatedActiveMs };

  const payload: Record<string, unknown> = {
    fen: chess.fen(),
    turn: chess.turn(),
    ...clockPatch,
    lastMoveFrom: moved.from as Square,
    lastMoveTo: moved.to as Square,
    lastMoveSan: moved.san,
    moveCount: nextMoveCount,
    movesSan: nextMovesSan,
    updatedAt: serverTimestamp(),
  };

  if (base.drawOfferBy) {
    payload.drawOfferBy = '';
  }
  if (nextStatus === 'finished') {
    payload.status = 'finished';
    payload.winner = nextWinner;
    payload.endReason = nextReason;
    payload.drawOfferBy = '';
  }

  return {
    nextMoveCount,
    payload,
  };
}

const EXPECTED_MATCH_DOC_KEYS = [
  'matchId', 'code', 'title', 'timeControlId', 'isPrivate', 'status', 'createdByUid',
  'whiteUid', 'whiteName', 'whiteCountry', 'whitePlatform', 'whiteElo',
  'blackUid', 'blackName', 'blackCountry', 'blackPlatform', 'blackElo',
  'fen', 'turn', 'whiteTimeMs', 'blackTimeMs',
  'lastMoveFrom', 'lastMoveTo', 'lastMoveSan', 'moveCount', 'movesSan',
  'winner', 'endReason', 'drawOfferBy', 'createdAt', 'updatedAt',
] as const;

const RULE_FEN_RE = /^[pnbrqkPNBRQK1-8/]+ [wb] (-|K?Q?k?q?) (-|[a-h][36]) [0-9]+ [0-9]+$/;

function diagnoseMatchDocSchemaProblems(serverDoc: Record<string, unknown>): string[] {
  const keys = Object.keys(serverDoc);
  const expectedSet = new Set<string>(EXPECTED_MATCH_DOC_KEYS);
  const missing = EXPECTED_MATCH_DOC_KEYS.filter((k) => !(k in serverDoc));
  const extra = keys.filter((k) => !expectedSet.has(k));
  const problems: string[] = [];

  if (missing.length > 0) problems.push(`miss:${missing.slice(0, 2).join(',')}`);
  if (extra.length > 0) problems.push(`ext:${extra.slice(0, 2).join(',')}`);
  if (typeof serverDoc.title !== 'string' || serverDoc.title.length < 1 || serverDoc.title.length > 80) {
    problems.push(`title:${typeof serverDoc.title}:${String(serverDoc.title ?? '').length}`);
  }
  if (typeof serverDoc.code !== 'string' || !/^[A-Z0-9]{6}$/.test(serverDoc.code)) {
    problems.push(`code:${String(serverDoc.code ?? '')}`);
  }
  if (!(String(serverDoc.timeControlId ?? '') in ONLINE_TIME_CONTROLS)) {
    problems.push(`tc:${String(serverDoc.timeControlId ?? '')}`);
  }
  if (typeof serverDoc.whiteTimeMs !== 'number' || typeof serverDoc.blackTimeMs !== 'number') {
    problems.push(`clkT:${typeof serverDoc.whiteTimeMs}/${typeof serverDoc.blackTimeMs}`);
  }
  if (typeof serverDoc.moveCount !== 'number') {
    problems.push(`mcT:${typeof serverDoc.moveCount}`);
  }
  if (!serverDoc.createdAt || typeof serverDoc.createdAt !== 'object') {
    problems.push(`cAt:${typeof serverDoc.createdAt}`);
  }
  if (!serverDoc.updatedAt || typeof serverDoc.updatedAt !== 'object') {
    problems.push(`uAt:${typeof serverDoc.updatedAt}`);
  }
  return problems;
}

function diagnoseMatchMoveRejection(
  serverDoc: Record<string, unknown>,
  payload: Record<string, unknown>,
  selfUid: string
): string {
  const merged: Record<string, unknown> = { ...serverDoc, ...payload };
  const problems = diagnoseMatchDocSchemaProblems(serverDoc);

  if (serverDoc.status !== 'playing') problems.push(`st:${String(serverDoc.status)}`);
  const side =
    selfUid === serverDoc.whiteUid ? 'w' : selfUid === serverDoc.blackUid ? 'b' : 'none';
  if (side !== serverDoc.turn) problems.push(`side:${side}!=${String(serverDoc.turn)}`);
  if (typeof merged.fen !== 'string' || !RULE_FEN_RE.test(merged.fen)) problems.push('fen');
  if (merged.winner !== '' && merged.status === 'playing') problems.push(`win:${String(merged.winner)}`);
  if (merged.endReason !== '' && merged.status === 'playing') problems.push(`end:${String(merged.endReason)}`);
  if (merged.drawOfferBy !== '') problems.push(`drw:${String(merged.drawOfferBy)}`);

  const anon = auth.currentUser?.isAnonymous ? 1 : 0;
  const tag = problems.length > 0 ? problems.slice(0, 3).join('|') : 'rules-ok';
  return `w2:${tag}|a${anon}|${side}|m${String(serverDoc.moveCount)}>${String(payload.moveCount)}`;
}

function throwCodedMoveErrorWithDiag(error: unknown, diag: string, path: string): never {
  const enriched = enrichErrorWithCode(error) as Error & { code?: string; diag?: string };
  enriched.diag = diag;
  try {
    handleFirestoreError(enriched, OperationType.UPDATE, path);
  } catch (wrapped) {
    if (wrapped && typeof wrapped === 'object') {
      (wrapped as { diag?: string }).diag = diag;
    }
    throw wrapped;
  }
}

export async function submitCloudMove(
  match: FirestoreMatchDoc,
  from: string,
  to: string,
  promotion?: string,
  elapsedMs = 0
): Promise<boolean> {
  if (!auth.currentUser && typeof auth.authStateReady === 'function') {
    await auth.authStateReady().catch(() => undefined);
  }
  const selfUid = requireSignedInUid();
  const path = `matches/${match.matchId}`;

  const initialBuilt = buildCloudMoveUpdatePayload(match, from, to, promotion, elapsedMs);
  if (!initialBuilt) {
    return false;
  }

  const currentDb = getDb();
  const matchRef = doc(currentDb, 'matches', match.matchId);

  // Fast direct updateDoc avoids Firestore multi-RPC runTransaction contention / aborts on mobile networks;
  // server-side firestore.rules atomically enforce status, turn owner, moveCount == existing + 1, FEN, and clock bounds.
  try {
    await updateDoc(matchRef, initialBuilt.payload);
    markFirestoreHealthy();
    return true;
  } catch (firstError) {
    const firstDetails = extractCloudErrorDetails(firstError);
    console.error('[submitCloudMove] Primary updateDoc failed:', {
      matchId: match.matchId,
      path,
      selfUid,
      isAnonymous: auth.currentUser?.isAnonymous ?? null,
      from,
      to,
      promotion: promotion || null,
      localStatus: match.status,
      localTurn: match.turn,
      localMoveCount: match.moveCount,
      localWhiteUid: match.whiteUid,
      localBlackUid: match.blackUid,
      code: firstDetails.code || 'unknown',
      message: firstDetails.message,
      rawError: firstError,
    });

    if (
      (firstDetails.code === 'permission-denied' || firstDetails.code === 'unauthenticated') &&
      auth.currentUser
    ) {
      await getFirebaseIdToken(true).catch(() => null);
    } else if (
      firstDetails.code === 'unavailable' ||
      firstDetails.message.toLowerCase().includes('offline')
    ) {
      await enableNetwork(getDb()).catch(() => undefined);
    }

    // Reconcile against the authoritative Firestore document before retrying once
    let serverSnap;
    try {
      serverSnap = await getDocFromServer(doc(getDb(), 'matches', match.matchId));
    } catch (readErr) {
      const readDetails = extractCloudErrorDetails(readErr);
      console.error('[submitCloudMove] Failed to fetch authoritative server doc after move error:', {
        matchId: match.matchId,
        code: readDetails.code || 'unknown',
        message: readDetails.message,
      });
      const diag = `r1:${readDetails.code || 'err'}|a${auth.currentUser?.isAnonymous ? 1 : 0}|p${match.isPrivate ? 1 : 0}`;
      throwCodedMoveErrorWithDiag(firstError, diag, path);
    }

    if (!serverSnap.exists()) {
      handleFirestoreError(
        createCodedCloudError('not-found', 'Match room no longer exists.'),
        OperationType.UPDATE,
        path
      );
    }

    const current = serverSnap.data() as FirestoreMatchDoc;

    // Idempotent confirmation if the first move actually landed before a transport disconnect
    if (
      current.moveCount === match.moveCount + 1 &&
      current.lastMoveFrom === from &&
      current.lastMoveTo === to
    ) {
      markFirestoreHealthy();
      return true;
    }

    if (current.status !== 'playing') {
      throw createCodedCloudError(
        'CHESS_MATCH_NOT_PLAYING',
        `Match is not currently active (status=${current.status}).`
      );
    }

    const activeUid = current.turn === 'w' ? current.whiteUid : current.blackUid;
    if (activeUid !== selfUid) {
      console.warn('[submitCloudMove] Turn/UID mismatch on server doc:', {
        matchId: match.matchId,
        selfUid,
        serverTurn: current.turn,
        serverWhiteUid: current.whiteUid,
        serverBlackUid: current.blackUid,
        serverMoveCount: current.moveCount,
      });
      throw createCodedCloudError(
        'CHESS_NOT_YOUR_TURN',
        `Not your turn to move (turn=${current.turn}).`
      );
    }

    const freshBuilt = buildCloudMoveUpdatePayload(current, from, to, promotion, elapsedMs);
    if (!freshBuilt) {
      throw createCodedCloudError('ILLEGAL_MOVE', 'Illegal move against latest board state.');
    }

    try {
      await updateDoc(doc(getDb(), 'matches', match.matchId), freshBuilt.payload);
      markFirestoreHealthy();
      return true;
    } catch (retryError) {
      const retryDetails = extractCloudErrorDetails(retryError);
      const diag = diagnoseMatchMoveRejection(
        current as unknown as Record<string, unknown>,
        freshBuilt.payload,
        selfUid
      );
      console.error('[submitCloudMove] Authoritative retry updateDoc rejected:', {
        diag,
        matchId: match.matchId,
        path,
        selfUid,
        isAnonymous: auth.currentUser?.isAnonymous ?? null,
        serverStatus: current.status,
        serverTurn: current.turn,
        serverMoveCount: current.moveCount,
        serverWhiteUid: current.whiteUid,
        serverBlackUid: current.blackUid,
        serverWhiteTimeMs: current.whiteTimeMs,
        serverBlackTimeMs: current.blackTimeMs,
        serverTimeControlId: current.timeControlId,
        serverFen: current.fen,
        payloadFen: freshBuilt.payload.fen,
        payloadTurn: freshBuilt.payload.turn,
        payloadMoveCount: freshBuilt.payload.moveCount,
        payloadWhiteTimeMs: freshBuilt.payload.whiteTimeMs,
        payloadBlackTimeMs: freshBuilt.payload.blackTimeMs,
        code: retryDetails.code || 'unknown',
        message: retryDetails.message,
        rawError: retryError,
      });
      throwCodedMoveErrorWithDiag(retryError, diag, path);
    }
  }
}

export async function offerOrRespondCloudDraw(
  matchId: string,
  action: { type: 'offer'; side: 'w' | 'b' } | { type: 'respond'; accept: boolean }
): Promise<boolean> {
  const selfUid = requireSignedInUid();
  const path = `matches/${matchId}`;
  return withFirestoreRetry(OperationType.UPDATE, path, async () => {
    const currentDb = getDb();
    const matchRef = doc(currentDb, 'matches', matchId);
    return runTransaction(currentDb, async (tx) => {
      const snap = await tx.get(matchRef);
      if (!snap.exists()) return false;
      const current = snap.data() as FirestoreMatchDoc;
      if (current.status !== 'playing') return false;

      const actualSide: 'w' | 'b' | null =
        current.whiteUid === selfUid ? 'w' : current.blackUid === selfUid ? 'b' : null;
      if (!actualSide) return false;
      const oppSide: 'w' | 'b' = actualSide === 'w' ? 'b' : 'w';

      if (action.type === 'offer') {
        if (current.drawOfferBy === actualSide) return true;
        tx.update(matchRef, {
          drawOfferBy: actualSide,
          updatedAt: serverTimestamp(),
        });
        return true;
      }

      if (action.accept) {
        if (current.drawOfferBy !== oppSide) {
          return false;
        }
        tx.update(matchRef, {
          status: 'finished',
          winner: 'draw',
          endReason: 'draw_agreement',
          drawOfferBy: '',
          updatedAt: serverTimestamp(),
        });
        return true;
      }

      if (!current.drawOfferBy) {
        return false;
      }
      tx.update(matchRef, {
        drawOfferBy: '',
        updatedAt: serverTimestamp(),
      });
      return true;
    });
  });
}

export interface CloudResignResult {
  ok: boolean;
  authoritativeMatch?: FirestoreMatchDoc;
}

export async function resignCloudMatch(
  matchId: string,
  resigningSide: 'w' | 'b',
  endReason: 'resignation' | 'abandoned' = 'resignation',
  options?: { suppressPermissionDeniedLog?: boolean }
): Promise<CloudResignResult> {
  if (!matchId) return { ok: false };
  if (!auth.currentUser && typeof auth.authStateReady === 'function') {
    await auth.authStateReady().catch(() => undefined);
  }
  const selfUid = auth.currentUser?.uid;
  if (!selfUid) return { ok: false };

  const path = `matches/${matchId}`;
  const matchRef = doc(getDb(), 'matches', matchId);
  const buildPayload = (side: 'w' | 'b') => ({
    status: 'finished' as const,
    winner: (side === 'w' ? 'b' : 'w') as 'w' | 'b',
    endReason,
    drawOfferBy: '',
    updatedAt: serverTimestamp(),
  });

  try {
    await updateDoc(matchRef, buildPayload(resigningSide));
    markFirestoreHealthy();
    return { ok: true };
  } catch (error) {
    const details = extractCloudErrorDetails(error);
    if (details.code === 'not-found') {
      return { ok: false };
    }
    if (details.code === 'permission-denied' || details.code === 'unauthenticated') {
      if (auth.currentUser) {
        await getFirebaseIdToken(true).catch(() => null);
      }
      const existingSnap = await getDocFromServer(doc(getDb(), 'matches', matchId))
        .catch(() => getDoc(matchRef))
        .catch(() => null);
      if (!existingSnap || !existingSnap.exists()) {
        return { ok: false };
      }
      const existingData = existingSnap.data() as FirestoreMatchDoc;
      if (existingData.status === 'finished') {
        return { ok: false, authoritativeMatch: existingData };
      }
      if (existingData.status === 'waiting') {
        if (existingData.createdByUid === selfUid) {
          await deleteWaitingCloudMatch(existingData.matchId || matchId, existingData.code).catch(
            () => undefined
          );
        }
        return { ok: false };
      }
      const actualSide: 'w' | 'b' | null =
        existingData.whiteUid === selfUid
          ? 'w'
          : existingData.blackUid === selfUid
          ? 'b'
          : null;
      if (!actualSide) {
        return { ok: false };
      }
      // Retry once after token refresh / side correction against the authoritative doc
      try {
        await updateDoc(doc(getDb(), 'matches', matchId), buildPayload(actualSide));
        markFirestoreHealthy();
        return {
          ok: true,
          authoritativeMatch: {
            ...existingData,
            status: 'finished',
            winner: actualSide === 'w' ? 'b' : 'w',
            endReason,
            drawOfferBy: '',
          },
        };
      } catch (retryError) {
        const retryDetails = extractCloudErrorDetails(retryError);
        if (retryDetails.code === 'not-found') {
          return { ok: false };
        }
        const afterSnap = await getDocFromServer(doc(getDb(), 'matches', matchId)).catch(() => null);
        if (!afterSnap || !afterSnap.exists()) {
          return { ok: false };
        }
        const afterData = afterSnap.data() as FirestoreMatchDoc;
        if (afterData.status === 'finished') {
          return { ok: false, authoritativeMatch: afterData };
        }
        if (options?.suppressPermissionDeniedLog && retryDetails.code === 'permission-denied') {
          console.warn('[resignCloudMatch] Background resign/abandon skipped due to permission-denied:', matchId);
          return { ok: false };
        }
        handleFirestoreError(enrichErrorWithCode(retryError), OperationType.UPDATE, path);
      }
    }
    if (options?.suppressPermissionDeniedLog && details.code === 'permission-denied') {
      return { ok: false };
    }
    handleFirestoreError(enrichErrorWithCode(error), OperationType.UPDATE, path);
  }
}

export async function claimCloudTimeout(
  matchId: string,
  timedOutSide: 'w' | 'b',
  _whiteTimeMs?: number,
  _blackTimeMs?: number,
  options?: { suppressPermissionDeniedLog?: boolean }
): Promise<boolean> {
  if (!matchId) return false;
  if (!auth.currentUser && typeof auth.authStateReady === 'function') {
    await auth.authStateReady().catch(() => undefined);
  }
  const selfUid = auth.currentUser?.uid;
  if (!selfUid) return false;

  const path = `matches/${matchId}`;
  const matchRef = doc(getDb(), 'matches', matchId);
  const snap = await getDocFromServer(matchRef).catch(() => null);
  if (!snap || !snap.exists()) return false;

  const current = snap.data() as FirestoreMatchDoc;
  if (current.status !== 'playing' || current.turn !== timedOutSide) {
    return false;
  }
  if (current.whiteUid !== selfUid && current.blackUid !== selfUid) {
    return false;
  }

  // Only zero the timed-out player's clock so the opponent's clock remains byte-for-byte unchanged for Firestore rules
  const clockPatch = timedOutSide === 'w' ? { whiteTimeMs: 0 } : { blackTimeMs: 0 };
  try {
    await updateDoc(matchRef, {
      status: 'finished',
      winner: timedOutSide === 'w' ? 'b' : 'w',
      endReason: 'timeout',
      drawOfferBy: '',
      ...clockPatch,
      updatedAt: serverTimestamp(),
    });
    markFirestoreHealthy();
    return true;
  } catch (error) {
    const details = extractCloudErrorDetails(error);
    if (details.code === 'not-found') {
      return false;
    }
    if (details.code === 'permission-denied') {
      // Expected if opponent moved just in time, match already ended/deleted, or local clock is ahead of Firestore request.time
      const latestSnap = await getDocFromServer(matchRef).catch(() => null);
      if (!latestSnap || !latestSnap.exists()) {
        return false;
      }
      const latest = latestSnap.data() as FirestoreMatchDoc;
      if (latest.status !== 'playing' || latest.turn !== timedOutSide) {
        return false;
      }
      const schemaProblems = diagnoseMatchDocSchemaProblems(latest as unknown as Record<string, unknown>);
      const lastUpdateMs = toMs(latest.updatedAt);
      const activeClockMs = timedOutSide === 'w' ? latest.whiteTimeMs : latest.blackTimeMs;
      if (schemaProblems.length === 0) {
        // Server doc passed schema checks, so Firestore rejected ONLY because server request.time hasn't passed updatedAt + activeClockMs - 5000.
        // Clamp local synchronized server clock below the earliest eligible timeout instant so the display clock recovers cleanly.
        if (lastUpdateMs > 0 && Number.isFinite(activeClockMs)) {
          const maxServerNowMs = lastUpdateMs + Math.max(0, activeClockMs - 5_500);
          const localNowMs = Date.now();
          if (getSynchronizedServerNowMs(localNowMs) > maxServerNowMs) {
            firestoreClockOffsetMs = maxServerNowMs - localNowMs;
          }
        }
        return false;
      }
      if (options?.suppressPermissionDeniedLog) {
        console.warn('[claimCloudTimeout] Background timeout cleanup rejected by server rules:', {
          matchId,
          schemaProblems,
        });
        return false;
      }
    }
    handleFirestoreError(enrichErrorWithCode(error), OperationType.UPDATE, path);
  }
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
  if (!selfUid || !match?.matchId) return;
  if (!auth.currentUser || auth.currentUser.uid !== selfUid) return;
  if (match.status !== 'finished' || !match.winner) return;
  if (match.whiteUid !== selfUid && match.blackUid !== selfUid) return;

  const path = `rankings/${selfUid}`;

  try {
    const currentDb = getDb();
    const markerRef = doc(currentDb, 'rankings', selfUid, 'appliedMatches', match.matchId);
    const rankingRef = doc(currentDb, 'rankings', selfUid);
    const matchRef = doc(currentDb, 'matches', match.matchId);

    // Read authoritative server docs so settlement always matches Firestore's recorded winner and skips deleted/already-settled rooms
    const [markerSnap, snap, matchSnap] = await Promise.all([
      getDocFromServer(markerRef).catch(() => getDoc(markerRef)),
      getDocFromServer(rankingRef).catch(() => getDoc(rankingRef)),
      getDocFromServer(matchRef).catch(() => getDoc(matchRef)),
    ]);
    if (markerSnap.exists() || !snap.exists() || !matchSnap.exists()) return;

    const authoritativeMatch = matchSnap.data() as FirestoreMatchDoc;
    if (authoritativeMatch.status !== 'finished' || !authoritativeMatch.winner) return;
    const isWhite = authoritativeMatch.whiteUid === selfUid;
    const isBlack = authoritativeMatch.blackUid === selfUid;
    if (!isWhite && !isBlack) return;

    const data = snap.data() as Record<string, unknown>;
    if (data.lastMatchId === match.matchId) return;

    const currentElo = Math.trunc(Number(data.elo ?? 1200));
    const prevBestElo = Math.trunc(Number(data.bestElo ?? 1200));
    const prevWins = Math.trunc(Number(data.wins ?? 0));
    const prevLosses = Math.trunc(Number(data.losses ?? 0));
    const prevDraws = Math.trunc(Number(data.draws ?? 0));
    const prevGames = Math.trunc(Number(data.gamesPlayed ?? 0));
    const prevStreak = Math.trunc(Number(data.streak ?? 0));

    if (
      !Number.isFinite(currentElo) ||
      currentElo < 400 ||
      currentElo > 3500 ||
      !Number.isFinite(prevBestElo) ||
      prevBestElo < currentElo ||
      prevGames !== prevWins + prevLosses + prevDraws
    ) {
      return;
    }

    const oppEloRaw = Number(isWhite ? authoritativeMatch.blackElo : authoritativeMatch.whiteElo);
    const oppElo = Number.isFinite(oppEloRaw) && oppEloRaw >= 400 ? oppEloRaw : 1200;
    const expected = 1 / (1 + 10 ** ((oppElo - currentElo) / 400));
    const score =
      authoritativeMatch.winner === 'draw'
        ? 0.5
        : (authoritativeMatch.winner === 'w' && isWhite) ||
          (authoritativeMatch.winner === 'b' && isBlack)
        ? 1
        : 0;
    const delta = Math.round(32 * (score - expected));
    const nextElo = Math.max(400, Math.min(3500, currentElo + delta));
    const nextBestElo = nextElo > prevBestElo ? nextElo : prevBestElo;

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
    const details = extractCloudErrorDetails(error);
    if (details.code === 'not-found' || details.code === 'permission-denied') {
      // Quietly ignore if the opponent deleted the finished match room or another tab settled the match while batch.commit() was in flight
      const currentDb = getDb();
      const [markerAfter, matchAfter] = await Promise.all([
        getDocFromServer(doc(currentDb, 'rankings', selfUid, 'appliedMatches', match.matchId)).catch(
          () => null
        ),
        getDocFromServer(doc(currentDb, 'matches', match.matchId)).catch(() => null),
      ]);
      if (markerAfter?.exists() || (matchAfter && !matchAfter.exists())) {
        return;
      }
      if (matchAfter?.exists() && (matchAfter.data() as Partial<FirestoreMatchDoc>).status !== 'finished') {
        return;
      }
    }
    handleFirestoreError(enrichErrorWithCode(error), OperationType.UPDATE, path);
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

    const nowMs = getSynchronizedServerNowMs();
    const candidates = [...whiteSnap.docs, ...blackSnap.docs]
      .map((d) => d.data() as FirestoreMatchDoc)
      .filter((m) => m.status === 'playing' && isCloudMatchDocLive(m, nowMs, true))
      .sort((a, b) => toMs(b.updatedAt ?? b.createdAt) - toMs(a.updatedAt ?? a.createdAt));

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

  // Give the opponent's live onSnapshot listener enough time to receive the finished result and settle Elo before cleanup
  await delayMs(4000);
  if (!auth.currentUser || auth.currentUser.uid !== selfUid) {
    return;
  }
  await deleteCloudMatchAndArtifacts(match.matchId, match.code);
}

async function closeSingleStaleOwnMatch(
  m: FirestoreMatchDoc,
  selfUid: string,
  nowMs: number,
  options?: { closeIdleWaitingImmediately?: boolean }
): Promise<void> {
  if (!m?.matchId) return;
  const isParticipant = m.whiteUid === selfUid || m.blackUid === selfUid;
  const isCreator = m.createdByUid === selfUid;
  if (!isParticipant && !isCreator) return;

  const lastActivityMs = Math.max(toMs(m.createdAt), toMs(m.updatedAt));
  const ageMs = lastActivityMs > 0 ? Math.max(0, nowMs - lastActivityMs) : Number.MAX_SAFE_INTEGER;

  const shouldCloseFinished = m.status === 'finished' && isParticipant;
  const shouldCloseWaiting =
    m.status === 'waiting' &&
    isCreator &&
    ((!m.whiteUid && !m.blackUid) ||
      ageMs > CLOUD_WAITING_ROOM_IDLE_TTL_MS ||
      (Boolean(options?.closeIdleWaitingImmediately) && ageMs >= ORPHANED_OWN_WAITING_GRACE_MS));
  const shouldCloseExpiredPlaying =
    m.status === 'playing' && isParticipant && !isCloudMatchDocLive(m, nowMs, true);

  if (!shouldCloseFinished && !shouldCloseWaiting && !shouldCloseExpiredPlaying) {
    return;
  }

  const lastAttemptAt = staleRoomCleanupAttempts.get(m.matchId) ?? 0;
  if (nowMs - lastAttemptAt < STALE_ROOM_CLEANUP_COOLDOWN_MS) {
    return;
  }
  staleRoomCleanupAttempts.set(m.matchId, nowMs);
  if (staleRoomCleanupAttempts.size > 120) {
    for (const [id, ts] of staleRoomCleanupAttempts.entries()) {
      if (nowMs - ts >= STALE_ROOM_CLEANUP_COOLDOWN_MS) {
        staleRoomCleanupAttempts.delete(id);
      }
    }
  }

  if (shouldCloseFinished) {
    await commitCloudMatchRating(m, selfUid).catch(() => undefined);
    if (ageMs >= 1500) {
      await deleteCloudMatchAndArtifacts(m.matchId, m.code);
    } else {
      await deleteFinishedCloudMatchWhenReady(m, selfUid);
    }
    return;
  }

  if (shouldCloseWaiting) {
    await deleteWaitingCloudMatch(m.matchId, m.code).catch(() => undefined);
    return;
  }

  if (shouldCloseExpiredPlaying) {
    const activeClockMs = m.turn === 'b' ? m.blackTimeMs : m.whiteTimeMs;
    if (Number.isFinite(activeClockMs) && activeClockMs - ageMs < -CLOUD_PLAYING_ROOM_CLOCK_GRACE_MS) {
      const timedOutSide: 'w' | 'b' = m.turn === 'b' ? 'b' : 'w';
      const claimed = await claimCloudTimeout(m.matchId, timedOutSide, undefined, undefined, {
        suppressPermissionDeniedLog: true,
      }).catch(() => false);
      const latestDoc = await fetchLatestCloudMatchDoc(m.matchId).catch(() => null);
      if (latestDoc?.status === 'finished' || claimed) {
        const targetFinished: FirestoreMatchDoc =
          latestDoc?.status === 'finished'
            ? latestDoc
            : {
                ...m,
                status: 'finished',
                winner: timedOutSide === 'w' ? 'b' : 'w',
                endReason: 'timeout',
                whiteTimeMs: timedOutSide === 'w' ? 0 : m.whiteTimeMs,
                blackTimeMs: timedOutSide === 'b' ? 0 : m.blackTimeMs,
              };
        await commitCloudMatchRating(targetFinished, selfUid).catch(() => undefined);
        await deleteFinishedCloudMatchWhenReady(targetFinished, selfUid);
        return;
      }
    }

    const mySide: 'w' | 'b' = m.whiteUid === selfUid ? 'w' : 'b';
    const resignRes = await resignCloudMatch(m.matchId, mySide, 'abandoned', {
      suppressPermissionDeniedLog: true,
    }).catch((): CloudResignResult => ({ ok: false }));
    if (resignRes.ok || resignRes.authoritativeMatch) {
      const finishedDoc: FirestoreMatchDoc = resignRes.authoritativeMatch ?? {
        ...m,
        status: 'finished',
        winner: mySide === 'w' ? 'b' : 'w',
        endReason: 'abandoned',
      };
      await commitCloudMatchRating(finishedDoc, selfUid).catch(() => undefined);
      await deleteFinishedCloudMatchWhenReady(finishedDoc, selfUid);
      return;
    }

    // Final cleanup for orphaned/legacy playing rooms idle > 1 hour that cannot be settled via update
    if (ageMs >= 3_600_000) {
      await deleteDoc(doc(getDb(), 'matches', m.matchId)).catch(() => undefined);
      if (m.code && /^[A-Z0-9]{6}$/.test(m.code)) {
        await deleteDoc(doc(getDb(), 'roomCodes', m.code)).catch(() => undefined);
      }
      await removeRealtimeRoomNode(m.matchId).catch(() => undefined);
    }
  }
}

export async function reconcileOwnStaleCloudMatches(
  docs: FirestoreMatchDoc[],
  selfUid: string,
  activeMatchId: string | null = null
): Promise<void> {
  if (!selfUid || !auth.currentUser || auth.currentUser.uid !== selfUid) return;
  if (!docs.length) return;
  const nowMs = getSynchronizedServerNowMs();
  const seen = new Set<string>();
  for (const m of docs) {
    if (!m?.matchId || seen.has(m.matchId) || m.matchId === activeMatchId) continue;
    seen.add(m.matchId);
    try {
      await closeSingleStaleOwnMatch(m, selfUid, nowMs, {
        closeIdleWaitingImmediately: true,
      });
    } catch {
      // Best-effort auto-cleanup of own orphaned/finished rooms
    }
  }
}

export async function cleanupOwnLingeringCloudMatches(
  uid: string,
  activeMatchId: string | null = null
): Promise<void> {
  if (!uid || !auth.currentUser || auth.currentUser.uid !== uid) return;
  try {
    const currentDb = getDb();
    const [whiteSnap, blackSnap] = await Promise.all([
      getDocsPreferServer(query(collection(currentDb, 'matches'), where('whiteUid', '==', uid), limit(25))),
      getDocsPreferServer(query(collection(currentDb, 'matches'), where('blackUid', '==', uid), limit(25))),
    ]);

    const docs = [...whiteSnap.docs, ...blackSnap.docs].map((d) => d.data() as FirestoreMatchDoc);
    await reconcileOwnStaleCloudMatches(docs, uid, activeMatchId);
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

  const onDataChange = (snapshot: { exists: () => boolean }) => {
    if (disposed || !hasRegisteredRoomNode) {
      return;
    }
    if (!snapshot.exists()) {
      params.onRoomNodeRemoved?.();
    }
  };

  const unsubRoomWatch = onValue(
    roomRef,
    onDataChange,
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

