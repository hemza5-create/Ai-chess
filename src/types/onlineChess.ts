export type OnlineTimeControlId = '1+0' | '3+0' | '3+2' | '5+0' | '10+0' | '15+10';

export type ClientPlatform = 'web' | 'android';
export type PlatformFilter = 'all' | ClientPlatform;

export interface OnlineTimeControl {
  id: OnlineTimeControlId;
  initialMs: number;
  incrementMs: number;
  category: 'bullet' | 'blitz' | 'rapid' | 'classical';
}

export const ONLINE_TIME_CONTROLS: Record<OnlineTimeControlId, OnlineTimeControl> = {
  '1+0': { id: '1+0', initialMs: 1 * 60_000, incrementMs: 0, category: 'bullet' },
  '3+0': { id: '3+0', initialMs: 3 * 60_000, incrementMs: 0, category: 'blitz' },
  '3+2': { id: '3+2', initialMs: 3 * 60_000, incrementMs: 2_000, category: 'blitz' },
  '5+0': { id: '5+0', initialMs: 5 * 60_000, incrementMs: 0, category: 'blitz' },
  '10+0': { id: '10+0', initialMs: 10 * 60_000, incrementMs: 0, category: 'rapid' },
  '15+10': { id: '15+10', initialMs: 15 * 60_000, incrementMs: 10_000, category: 'classical' },
};

export interface OnlinePlayerProfile {
  playerId: string;
  name: string;
  country: string;
  platform: ClientPlatform;
  elo: number;
  wins: number;
  losses: number;
  draws: number;
  gamesPlayed: number;
  streak: number;
  bestElo: number;
  updatedAt: number;
}

export interface OnlineRoomSeat {
  playerId: string;
  name: string;
  country: string;
  platform: ClientPlatform;
  elo: number;
  connected: boolean;
}

export interface OnlineRoomSummary {
  roomId: string;
  code: string;
  title: string;
  timeControlId: OnlineTimeControlId;
  isPrivate: boolean;
  status: 'waiting' | 'playing' | 'finished';
  white: OnlineRoomSeat | null;
  black: OnlineRoomSeat | null;
  spectatorCount: number;
  moveCount: number;
  createdAt: number;
  updatedAt?: number;
}

export interface OnlineMoveRecord {
  ply: number;
  san: string;
  uci: string;
  fen: string;
  by: 'w' | 'b';
  timestamp: number;
}

export interface OnlineRoomChatMessage {
  id: string;
  playerId: string;
  name: string;
  country: string;
  text: string;
  timestamp: number;
}

export type OnlineGameEndReason =
  | 'checkmate'
  | 'stalemate'
  | 'threefold'
  | 'insufficient'
  | 'draw_agreement'
  | 'fivefold_or_fifty'
  | 'resignation'
  | 'timeout'
  | 'abandoned';

export interface OnlineRoomState {
  roomId: string;
  code: string;
  title: string;
  timeControlId: OnlineTimeControlId;
  isPrivate: boolean;
  status: 'waiting' | 'playing' | 'finished';
  fen: string;
  turn: 'w' | 'b';
  white: OnlineRoomSeat | null;
  black: OnlineRoomSeat | null;
  whiteTimeMs: number;
  blackTimeMs: number;
  lastClockSyncAt: number;
  lastMove: { from: string; to: string; san: string; uci: string } | null;
  moves: OnlineMoveRecord[];
  winner: 'w' | 'b' | 'draw' | null;
  endReason: OnlineGameEndReason | null;
  drawOfferBy: 'w' | 'b' | null;
  rematchVotes: { w: boolean; b: boolean };
  spectatorCount: number;
  chat: OnlineRoomChatMessage[];
  eloDelta?: { w: number; b: number } | null;
}

export interface OnlineLeaderboardSnapshot {
  rankings: OnlinePlayerProfile[];
  onlinePlayersCount: number;
  activeCountriesCount: number;
  totalCompletedGames: number;
  serverTime: number;
}

export interface OnlineMatchmakingStatus {
  searching: boolean;
  timeControlId: OnlineTimeControlId | null;
  targetPlatform: PlatformFilter;
  startedAt: number | null;
  queueCount: number;
  onlineByPlatform: Record<ClientPlatform, number>;
}

