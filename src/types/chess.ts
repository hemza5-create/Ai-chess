export type BoardOrientation = 'white' | 'black';

export interface UciLineInfo {
  multipv: number;
  depth: number;
  scoreType: 'cp' | 'mate';
  scoreValue: number;
  pvUci: string[];
  pvSan: string[];
  nodes: number;
  nps: number;
  timeMs: number;
}

export type GameOverReasonKey =
  | 'checkmate_black'
  | 'checkmate_white'
  | 'stalemate'
  | 'threefold'
  | 'insufficient'
  | 'draw';

export interface StockfishAnalysisResult {
  fen: string;
  turn: 'w' | 'b';
  isGameOver: boolean;
  isCheck: boolean;
  gameOverReason: string | null;
  gameOverKey?: GameOverReasonKey | null;
  bestMove: string | null;
  ponder: string | null;
  bestMoveSan: string | null;
  scoreType: 'cp' | 'mate';
  scoreValue: number;
  evaluationLabel: string;
  winProbabilityWhite: number;
  depthReached: number;
  appliedDepth?: number;
  playerElo?: number;
  autoDepthByElo?: boolean;
  nodes: number;
  nps: number;
  timeMs: number;
  lines: UciLineInfo[];
  uciLog: string[];
  engineProfile?: 'lite' | 'full';
  engineName?: string | null;
  totalLegalMoves?: number;
}

export interface MoveRecord {
  ply: number;
  san: string;
  uci: string;
  fen: string;
  evaluationLabel?: string;
  source: 'manual' | 'engine';
  timestamp: string;
}
