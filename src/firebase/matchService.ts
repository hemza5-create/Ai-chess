import {
  collection,
  doc,
  getDoc,
  serverTimestamp,
  writeBatch,
  type Timestamp,
} from 'firebase/firestore';
import { getDb, handleFirestoreError, OperationType } from './firebaseApp.ts';

export type MatchPlatform = 'android' | 'ios' | 'web' | 'desktop' | 'pwa';
export type TimeControlId = '1+0' | '3+0' | '3+2' | '5+0' | '10+0' | '15+10';

export const STARTING_CHESS_FEN =
  'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1';

const ROOM_CODE_CHARS = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789';

export const INITIAL_TIME_MS_BY_CONTROL: Record<TimeControlId, number> = {
  '1+0': 60_000,
  '3+0': 180_000,
  '3+2': 180_000,
  '5+0': 300_000,
  '10+0': 600_000,
  '15+10': 900_000,
};

export interface CloudFriendMatchDoc {
  matchId: string;
  code: string;
  title: string;
  timeControlId: TimeControlId;
  isPrivate: boolean;
  status: 'waiting' | 'playing' | 'finished';
  createdByUid: string;
  whiteUid: string;
  whiteName: string;
  whiteCountry: string;
  whitePlatform: string;
  whiteElo: number;
  blackUid: string;
  blackName: string;
  blackCountry: string;
  blackPlatform: string;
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
  createdAt?: Timestamp | null;
  updatedAt?: Timestamp | null;
}

export interface CreateChessMatchParams {
  uid: string;
  name: string;
  country: string;
  platform: MatchPlatform;
  timeControlId?: TimeControlId;
}

export interface CreatedChessMatchResult {
  matchId: string;
  code: string;
  timeControlId: TimeControlId;
  initialMs: number;
}

function generateSecure6CharCode(): string {
  const bytes = new Uint8Array(6);
  if (typeof globalThis.crypto?.getRandomValues === 'function') {
    globalThis.crypto.getRandomValues(bytes);
  } else {
    for (let i = 0; i < 6; i++) {
      bytes[i] = Math.floor(Math.random() * 256);
    }
  }
  return Array.from(bytes, (b) => ROOM_CODE_CHARS[b % ROOM_CODE_CHARS.length]).join('');
}

export function sanitizeMatchPlayerName(rawName: string | null | undefined): string {
  const trimmed = (rawName ?? '').trim();
  if (!trimmed) return 'Player';
  return trimmed.length > 32 ? trimmed.slice(0, 32) : trimmed;
}

export function sanitizeMatchCountryCode(rawCountry: string | null | undefined): string {
  const upper = (rawCountry ?? '').trim().toUpperCase();
  return /^[A-Z]{2,8}$/.test(upper) ? upper : 'INTL';
}

export function detectClientPlatform(): MatchPlatform {
  const cap = (
    globalThis as { Capacitor?: { isNativePlatform?: () => boolean; getPlatform?: () => string } }
  ).Capacitor;
  if (cap?.isNativePlatform?.()) {
    const plat = cap.getPlatform?.();
    return plat === 'ios' ? 'ios' : 'android';
  }
  if (
    typeof window !== 'undefined' &&
    typeof window.matchMedia === 'function' &&
    window.matchMedia('(display-mode: standalone)').matches
  ) {
    return 'pwa';
  }
  return 'web';
}

export function detectBrowserCountryCode(): string {
  try {
    const locales =
      typeof navigator !== 'undefined'
        ? [...(navigator.languages || []), navigator.language].filter(Boolean)
        : [];
    for (const loc of locales) {
      const parts = loc.split(/[-_]/);
      const region = parts[parts.length - 1]?.toUpperCase() ?? '';
      if (/^[A-Z]{2}$/.test(region)) {
        return region;
      }
    }
  } catch {
    // ignore locale access failures
  }
  return 'INTL';
}

export async function fetchPlayerRankingElo(uid: string): Promise<number> {
  const db = getDb();
  try {
    const userDoc = await getDoc(doc(db, 'rankings', uid));
    if (userDoc.exists()) {
      const data = userDoc.data() as Record<string, unknown> | undefined;
      const eloVal = data?.elo;
      if (typeof eloVal === 'number' && Number.isInteger(eloVal) && eloVal >= 400 && eloVal <= 3500) {
        return eloVal;
      }
    }
  } catch (err) {
    handleFirestoreError(err, OperationType.GET, `rankings/${uid}`);
  }
  return 1200;
}

/**
 * Creates a synchronized match room and roomCode index in Firestore database `ai-chess-eu-west2`.
 */
export async function createChessMatch({
  uid,
  name,
  country,
  platform,
  timeControlId = '10+0',
}: CreateChessMatchParams): Promise<CreatedChessMatchResult> {
  const db = getDb();
  const matchRef = doc(collection(db, 'matches'));
  const matchId = matchRef.id;

  let roomCode = '';
  let isUnique = false;
  let attempts = 0;
  while (!isUnique && attempts < 32) {
    attempts += 1;
    roomCode = generateSecure6CharCode();
    try {
      const codeDoc = await getDoc(doc(db, 'roomCodes', roomCode));
      isUnique = !codeDoc.exists();
    } catch (err) {
      handleFirestoreError(err, OperationType.GET, `roomCodes/${roomCode}`);
    }
  }
  if (!isUnique || !roomCode) {
    throw new Error('Unable to allocate a unique 6-character room code.');
  }

  const rawElo = await fetchPlayerRankingElo(uid);
  const safeName = sanitizeMatchPlayerName(name);
  const safeCountry = sanitizeMatchCountryCode(country);
  const initialTimeMs = INITIAL_TIME_MS_BY_CONTROL[timeControlId] ?? 600_000;

  const matchData = {
    matchId,
    code: roomCode,
    title: 'Chess Match',
    timeControlId,
    isPrivate: false,
    status: 'waiting' as const,
    createdByUid: uid,
    whiteUid: uid,
    whiteName: safeName,
    whiteCountry: safeCountry,
    whitePlatform: platform,
    whiteElo: rawElo,
    blackUid: '',
    blackName: '',
    blackCountry: '',
    blackPlatform: '',
    blackElo: 0,
    fen: STARTING_CHESS_FEN,
    turn: 'w' as const,
    whiteTimeMs: initialTimeMs,
    blackTimeMs: initialTimeMs,
    lastMoveFrom: '',
    lastMoveTo: '',
    lastMoveSan: '',
    moveCount: 0,
    movesSan: [] as string[],
    winner: '' as const,
    endReason: '',
    drawOfferBy: '' as const,
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  };

  const batch = writeBatch(db);
  batch.set(matchRef, matchData);
  batch.set(doc(db, 'roomCodes', roomCode), {
    code: roomCode,
    matchId,
    createdByUid: uid,
    createdAt: serverTimestamp(),
  });

  try {
    await batch.commit();
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, `matches/${matchId}`);
  }

  return {
    matchId,
    code: roomCode,
    timeControlId,
    initialMs: initialTimeMs,
  };
}
