import type { ChessPuzzle, PuzzleDifficulty, PuzzleTheme } from './puzzles1000.ts';
import { PUZZLES_1000 } from './puzzles1000.ts';

export type { ChessPuzzle, PuzzleDifficulty, PuzzleTheme };

export type PuzzleMotifSubtype =
  | 'legacy'
  | 'arabianMate'
  | 'anastasiaMate'
  | 'smotheredMate1'
  | 'batteryMate1'
  | 'smotheredMate2'
  | 'bodenMate2'
  | 'rookSacAnastasia2'
  | 'promoDeflect2'
  | 'backRankBattery2'
  | 'royalKnightFork'
  | 'sacrificeFork2'
  | 'discoveredCheckAttack'
  | 'skewerAttack'
  | 'absolutePin';

export const TOTAL_PUZZLES_COUNT = 12000;

interface PieceSpec {
  col: number;
  row: number;
  piece: string; // Uppercase = White, Lowercase = Black
}

interface MoveSpec {
  fc: number;
  fr: number;
  tc: number;
  tr: number;
  promo?: string;
}

interface TemplateConfig {
  pieces: PieceSpec[];
  moves: MoveSpec[];
  theme: PuzzleTheme;
  difficulty: PuzzleDifficulty;
  baseRating: number;
  subtype: PuzzleMotifSubtype;
  /** Harmless wing pawn candidate squares (col, row, piece) that never obstruct attack lines or check lines */
  extraOptions: PieceSpec[];
  /** Valid horizontal shifts in files (0 means unshifted) */
  dxList: number[];
  /** Valid vertical shifts in ranks (0 means unshifted) */
  dyList: number[];
  /** Optional safe White king positions [col, row] (avoiding squares used by pieces/extras) */
  whiteKingCandidates: [number, number][];
}

const FILES = ['a', 'b', 'c', 'd', 'e', 'f', 'g', 'h'];
const RANKS = ['8', '7', '6', '5', '4', '3', '2', '1'];

function sqName(col: number, row: number): string {
  return `${FILES[col]}${RANKS[row]}`;
}

function buildFenFromGrid(grid: (string | null)[][], turn: 'w' | 'b'): string {
  const rows: string[] = [];
  for (let r = 0; r < 8; r++) {
    let empty = 0;
    let line = '';
    for (let c = 0; c < 8; c++) {
      const ch = grid[r][c];
      if (!ch) {
        empty++;
      } else {
        if (empty > 0) {
          line += String(empty);
          empty = 0;
        }
        line += ch;
      }
    }
    if (empty > 0) line += String(empty);
    rows.push(line);
  }
  return `${rows.join('/')} ${turn} - - 0 1`;
}

function swapPieceCase(ch: string): string {
  return ch === ch.toUpperCase() ? ch.toLowerCase() : ch.toUpperCase();
}

const TEMPLATES: TemplateConfig[] = [
  // 1. Arabian Mate in 1 (Knight + Rook corner mate)
  {
    pieces: [
      { col: 7, row: 0, piece: 'k' },
      { col: 5, row: 2, piece: 'N' },
      { col: 6, row: 6, piece: 'R' },
    ],
    moves: [{ fc: 6, fr: 6, tc: 6, tr: 0 }],
    theme: 'mateIn1',
    difficulty: 'beginner',
    baseRating: 940,
    subtype: 'arabianMate',
    extraOptions: [
      { col: 0, row: 1, piece: 'p' },
      { col: 1, row: 1, piece: 'p' },
      { col: 2, row: 2, piece: 'p' },
      { col: 0, row: 6, piece: 'P' },
      { col: 1, row: 6, piece: 'P' },
      { col: 2, row: 5, piece: 'P' },
    ],
    dxList: [0],
    dyList: [0],
    whiteKingCandidates: [
      [0, 7],
      [1, 7],
      [2, 7],
      [3, 7],
      [3, 6],
    ],
  },
  // 1b. Arabian Mate from Rook on g4/g5/g3
  {
    pieces: [
      { col: 7, row: 0, piece: 'k' },
      { col: 5, row: 2, piece: 'N' },
      { col: 6, row: 4, piece: 'R' },
    ],
    moves: [{ fc: 6, fr: 4, tc: 6, tr: 0 }],
    theme: 'mateIn1',
    difficulty: 'beginner',
    baseRating: 980,
    subtype: 'arabianMate',
    extraOptions: [
      { col: 0, row: 2, piece: 'p' },
      { col: 1, row: 1, piece: 'p' },
      { col: 2, row: 1, piece: 'p' },
      { col: 0, row: 5, piece: 'P' },
      { col: 1, row: 6, piece: 'P' },
      { col: 3, row: 6, piece: 'P' },
    ],
    dxList: [0],
    dyList: [0],
    whiteKingCandidates: [
      [1, 7],
      [2, 7],
      [4, 7],
      [2, 6],
    ],
  },

  // 2. Anastasia's Mate in 1 (Knight traps King on rim, Rook delivers mate from h3)
  {
    pieces: [
      { col: 7, row: 1, piece: 'k' },
      { col: 7, row: 0, piece: 'r' },
      { col: 6, row: 1, piece: 'p' },
      { col: 4, row: 1, piece: 'N' },
      { col: 3, row: 5, piece: 'R' },
    ],
    moves: [{ fc: 3, fr: 5, tc: 7, tr: 5 }],
    theme: 'mateIn1',
    difficulty: 'intermediate',
    baseRating: 1320,
    subtype: 'anastasiaMate',
    extraOptions: [
      { col: 0, row: 1, piece: 'p' },
      { col: 1, row: 1, piece: 'p' },
      { col: 2, row: 2, piece: 'p' },
      { col: 0, row: 6, piece: 'P' },
      { col: 1, row: 6, piece: 'P' },
      { col: 2, row: 5, piece: 'P' },
    ],
    dxList: [0],
    dyList: [0],
    whiteKingCandidates: [
      [1, 7],
      [2, 7],
      [3, 7],
      [4, 7],
      [5, 7],
    ],
  },

  // 3. Smothered Mate in 1 (Knight jumps to f7#)
  {
    pieces: [
      { col: 7, row: 0, piece: 'k' },
      { col: 6, row: 0, piece: 'r' },
      { col: 6, row: 1, piece: 'p' },
      { col: 7, row: 1, piece: 'p' },
      { col: 4, row: 3, piece: 'N' },
    ],
    moves: [{ fc: 4, fr: 3, tc: 5, tr: 1 }],
    theme: 'mateIn1',
    difficulty: 'beginner',
    baseRating: 1020,
    subtype: 'smotheredMate1',
    extraOptions: [
      { col: 0, row: 1, piece: 'p' },
      { col: 1, row: 1, piece: 'p' },
      { col: 2, row: 2, piece: 'p' },
      { col: 0, row: 6, piece: 'P' },
      { col: 1, row: 6, piece: 'P' },
      { col: 2, row: 6, piece: 'P' },
    ],
    dxList: [0],
    dyList: [0],
    whiteKingCandidates: [
      [1, 7],
      [2, 7],
      [4, 7],
      [6, 7],
    ],
  },
  // 3b. Smothered Mate in 1 from g5
  {
    pieces: [
      { col: 7, row: 0, piece: 'k' },
      { col: 6, row: 0, piece: 'r' },
      { col: 6, row: 1, piece: 'p' },
      { col: 7, row: 1, piece: 'p' },
      { col: 6, row: 3, piece: 'N' },
    ],
    moves: [{ fc: 6, fr: 3, tc: 5, tr: 1 }],
    theme: 'mateIn1',
    difficulty: 'beginner',
    baseRating: 1050,
    subtype: 'smotheredMate1',
    extraOptions: [
      { col: 0, row: 2, piece: 'p' },
      { col: 1, row: 1, piece: 'p' },
      { col: 2, row: 1, piece: 'p' },
      { col: 0, row: 5, piece: 'P' },
      { col: 1, row: 6, piece: 'P' },
      { col: 3, row: 6, piece: 'P' },
    ],
    dxList: [0],
    dyList: [0],
    whiteKingCandidates: [
      [0, 7],
      [2, 7],
      [3, 7],
      [5, 7],
    ],
  },

  // 4. Queen + Bishop Diagonal Battery Mate in 1
  {
    pieces: [
      { col: 7, row: 0, piece: 'k' },
      { col: 5, row: 0, piece: 'r' },
      { col: 6, row: 1, piece: 'p' },
      { col: 2, row: 6, piece: 'B' },
      { col: 3, row: 5, piece: 'Q' },
    ],
    moves: [{ fc: 3, fr: 5, tc: 7, tr: 1 }],
    theme: 'mateIn1',
    difficulty: 'beginner',
    baseRating: 960,
    subtype: 'batteryMate1',
    extraOptions: [
      { col: 0, row: 1, piece: 'p' },
      { col: 1, row: 2, piece: 'p' },
      { col: 2, row: 1, piece: 'p' },
      { col: 0, row: 6, piece: 'P' },
      { col: 1, row: 5, piece: 'P' },
      { col: 5, row: 6, piece: 'P' },
    ],
    dxList: [0],
    dyList: [0],
    whiteKingCandidates: [
      [0, 7],
      [4, 7],
      [6, 7],
      [7, 7],
    ],
  },

  // 5. Philidor's Legacy Smothered Mate in 2 (1. Qg8+ Rxg8 2. Nf7#)
  {
    pieces: [
      { col: 7, row: 0, piece: 'k' },
      { col: 5, row: 0, piece: 'r' },
      { col: 6, row: 1, piece: 'p' },
      { col: 7, row: 1, piece: 'p' },
      { col: 7, row: 2, piece: 'N' },
      { col: 1, row: 5, piece: 'Q' },
    ],
    moves: [
      { fc: 1, fr: 5, tc: 6, tr: 0 },
      { fc: 5, fr: 0, tc: 6, tr: 0 },
      { fc: 7, fr: 2, tc: 5, tr: 1 },
    ],
    theme: 'mateIn2',
    difficulty: 'intermediate',
    baseRating: 1580,
    subtype: 'smotheredMate2',
    extraOptions: [
      { col: 0, row: 1, piece: 'p' },
      { col: 1, row: 1, piece: 'p' },
      { col: 2, row: 2, piece: 'p' },
      { col: 0, row: 6, piece: 'P' },
      { col: 1, row: 6, piece: 'P' },
      { col: 5, row: 6, piece: 'P' },
    ],
    dxList: [0],
    dyList: [0],
    whiteKingCandidates: [
      [2, 7],
      [4, 7],
      [6, 7],
      [7, 7],
    ],
  },

  // 6. Boden's Double-Bishop Queen-Sacrifice Mate in 2 (1. Qc6+ bxc6 2. Ba6#)
  {
    pieces: [
      { col: 2, row: 0, piece: 'k' },
      { col: 3, row: 0, piece: 'r' },
      { col: 3, row: 1, piece: 'n' },
      { col: 0, row: 1, piece: 'p' },
      { col: 1, row: 1, piece: 'p' },
      { col: 5, row: 4, piece: 'B' },
      { col: 5, row: 7, piece: 'B' },
      { col: 0, row: 4, piece: 'Q' },
    ],
    moves: [
      { fc: 0, fr: 4, tc: 2, tr: 2 },
      { fc: 1, fr: 1, tc: 2, tr: 2 },
      { fc: 5, fr: 7, tc: 0, tr: 2 },
    ],
    theme: 'mateIn2',
    difficulty: 'advanced',
    baseRating: 1960,
    subtype: 'bodenMate2',
    extraOptions: [
      { col: 6, row: 1, piece: 'p' },
      { col: 7, row: 1, piece: 'p' },
      { col: 5, row: 2, piece: 'p' },
      { col: 0, row: 6, piece: 'P' },
      { col: 6, row: 6, piece: 'P' },
      { col: 7, row: 6, piece: 'P' },
    ],
    dxList: [0],
    dyList: [0],
    whiteKingCandidates: [
      [1, 7],
      [2, 7],
      [6, 7],
      [7, 7],
    ],
  },

  // 7. Rook Sacrifice into Anastasia Mate in 2 (1. Rxh7+ Kxh7 2. Qh5#)
  {
    pieces: [
      { col: 6, row: 0, piece: 'k' },
      { col: 5, row: 0, piece: 'r' },
      { col: 5, row: 1, piece: 'p' },
      { col: 6, row: 1, piece: 'p' },
      { col: 7, row: 1, piece: 'p' },
      { col: 4, row: 1, piece: 'N' },
      { col: 7, row: 4, piece: 'R' },
      { col: 3, row: 7, piece: 'Q' },
    ],
    moves: [
      { fc: 7, fr: 4, tc: 7, tr: 1 },
      { fc: 6, fr: 0, tc: 7, tr: 1 },
      { fc: 3, fr: 7, tc: 7, tr: 3 },
    ],
    theme: 'mateIn2',
    difficulty: 'advanced',
    baseRating: 1890,
    subtype: 'rookSacAnastasia2',
    extraOptions: [
      { col: 0, row: 1, piece: 'p' },
      { col: 1, row: 1, piece: 'p' },
      { col: 2, row: 2, piece: 'p' },
      { col: 0, row: 6, piece: 'P' },
      { col: 1, row: 6, piece: 'P' },
      { col: 2, row: 6, piece: 'P' },
    ],
    dxList: [0],
    dyList: [0],
    whiteKingCandidates: [
      [0, 7],
      [1, 7],
      [2, 7],
      [6, 7],
    ],
  },

  // 8. Pawn Promotion Deflection Mate in 2 (1. c8=Q+ Rxc8 2. Rxc8#)
  {
    pieces: [
      { col: 6, row: 0, piece: 'k' },
      { col: 0, row: 0, piece: 'r' },
      { col: 5, row: 1, piece: 'p' },
      { col: 6, row: 1, piece: 'p' },
      { col: 7, row: 1, piece: 'p' },
      { col: 2, row: 1, piece: 'P' },
      { col: 2, row: 7, piece: 'R' },
    ],
    moves: [
      { fc: 2, fr: 1, tc: 2, tr: 0, promo: 'q' },
      { fc: 0, fr: 0, tc: 2, tr: 0 },
      { fc: 2, fr: 7, tc: 2, tr: 0 },
    ],
    theme: 'sacrifice',
    difficulty: 'intermediate',
    baseRating: 1620,
    subtype: 'promoDeflect2',
    extraOptions: [
      { col: 0, row: 2, piece: 'p' },
      { col: 1, row: 2, piece: 'p' },
      { col: 3, row: 2, piece: 'p' },
      { col: 0, row: 6, piece: 'P' },
      { col: 5, row: 6, piece: 'P' },
      { col: 6, row: 6, piece: 'P' },
    ],
    dxList: [0, 1, 2],
    dyList: [0],
    whiteKingCandidates: [
      [1, 7],
      [5, 7],
      [6, 7],
      [7, 7],
    ],
  },

  // 9. Back-Rank Battery Deflection (1. Qxd8+ Rxd8 2. Rxd8# across files)
  {
    pieces: [
      { col: 7, row: 0, piece: 'k' },
      { col: 2, row: 0, piece: 'r' },
      { col: 6, row: 1, piece: 'p' },
      { col: 7, row: 1, piece: 'p' },
      { col: 3, row: 3, piece: 'Q' },
      { col: 3, row: 6, piece: 'R' },
    ],
    moves: [
      { fc: 3, fr: 3, tc: 3, tr: 0 },
      { fc: 2, fr: 0, tc: 3, tr: 0 },
      { fc: 3, fr: 6, tc: 3, tr: 0 },
    ],
    theme: 'backRank',
    difficulty: 'intermediate',
    baseRating: 1460,
    subtype: 'backRankBattery2',
    extraOptions: [
      { col: 0, row: 1, piece: 'p' },
      { col: 1, row: 2, piece: 'p' },
      { col: 4, row: 2, piece: 'p' },
      { col: 0, row: 6, piece: 'P' },
      { col: 5, row: 6, piece: 'P' },
      { col: 6, row: 6, piece: 'P' },
    ],
    dxList: [0, 1],
    dyList: [0],
    whiteKingCandidates: [
      [1, 7],
      [5, 7],
      [6, 7],
      [7, 7],
    ],
  },

  // 10. Attraction Sacrifice into Royal Knight Fork (1. Rxf8+ Kxf8 2. Ne6+)
  {
    pieces: [
      { col: 6, row: 0, piece: 'k' },
      { col: 5, row: 0, piece: 'r' },
      { col: 2, row: 1, piece: 'q' },
      { col: 6, row: 1, piece: 'p' },
      { col: 7, row: 1, piece: 'p' },
      { col: 5, row: 7, piece: 'R' },
      { col: 3, row: 4, piece: 'N' },
    ],
    moves: [
      { fc: 5, fr: 7, tc: 5, tr: 0 },
      { fc: 6, fr: 0, tc: 5, tr: 0 },
      { fc: 3, fr: 4, tc: 4, tr: 2 },
    ],
    theme: 'sacrifice',
    difficulty: 'advanced',
    baseRating: 1920,
    subtype: 'sacrificeFork2',
    extraOptions: [
      { col: 0, row: 1, piece: 'p' },
      { col: 1, row: 2, piece: 'p' },
      { col: 0, row: 6, piece: 'P' },
      { col: 1, row: 6, piece: 'P' },
      { col: 3, row: 6, piece: 'P' },
      { col: 7, row: 6, piece: 'P' },
    ],
    dxList: [0],
    dyList: [0],
    whiteKingCandidates: [
      [0, 7],
      [6, 7],
      [7, 7],
    ],
  },

  // 11. Royal Knight Fork (King + Queen) — White King on a1/b1/e1/g1 never aligned with Qd7
  {
    pieces: [
      { col: 6, row: 0, piece: 'k' },
      { col: 3, row: 1, piece: 'q' },
      { col: 5, row: 1, piece: 'p' },
      { col: 7, row: 1, piece: 'p' },
      { col: 4, row: 4, piece: 'N' },
    ],
    moves: [{ fc: 4, fr: 4, tc: 5, tr: 2 }],
    theme: 'fork',
    difficulty: 'beginner',
    baseRating: 1080,
    subtype: 'royalKnightFork',
    extraOptions: [
      { col: 0, row: 1, piece: 'p' },
      { col: 1, row: 1, piece: 'p' },
      { col: 2, row: 2, piece: 'p' },
      { col: 0, row: 6, piece: 'P' },
      { col: 1, row: 6, piece: 'P' },
      { col: 6, row: 6, piece: 'P' },
    ],
    dxList: [0],
    dyList: [0],
    whiteKingCandidates: [
      [0, 7],
      [1, 7],
      [4, 7],
      [6, 7],
    ],
  },

  // 12. Royal Knight Fork (King + Rook)
  {
    pieces: [
      { col: 2, row: 0, piece: 'k' },
      { col: 5, row: 1, piece: 'r' },
      { col: 1, row: 1, piece: 'p' },
      { col: 2, row: 1, piece: 'p' },
      { col: 2, row: 4, piece: 'N' },
    ],
    moves: [{ fc: 2, fr: 4, tc: 3, tr: 2 }],
    theme: 'fork',
    difficulty: 'beginner',
    baseRating: 1040,
    subtype: 'royalKnightFork',
    extraOptions: [
      { col: 6, row: 1, piece: 'p' },
      { col: 7, row: 1, piece: 'p' },
      { col: 0, row: 2, piece: 'p' },
      { col: 0, row: 6, piece: 'P' },
      { col: 4, row: 6, piece: 'P' },
      { col: 6, row: 6, piece: 'P' },
    ],
    dxList: [0, 1],
    dyList: [0, 1],
    whiteKingCandidates: [
      [1, 7],
      [4, 7],
      [7, 7],
    ],
  },

  // 13. Discovered Check Attacking Unprotected Queen (Kb1 never on Qa8's file/diag? Put White King at g1/f1/h1!)
  {
    pieces: [
      { col: 4, row: 0, piece: 'k' },
      { col: 0, row: 0, piece: 'q' },
      { col: 4, row: 4, piece: 'B' },
      { col: 4, row: 7, piece: 'R' },
    ],
    moves: [{ fc: 4, fr: 4, tc: 2, tr: 2 }],
    theme: 'discovered',
    difficulty: 'intermediate',
    baseRating: 1410,
    subtype: 'discoveredCheckAttack',
    extraOptions: [
      { col: 5, row: 1, piece: 'p' },
      { col: 6, row: 1, piece: 'p' },
      { col: 7, row: 1, piece: 'p' },
      { col: 0, row: 6, piece: 'P' },
      { col: 1, row: 6, piece: 'P' },
      { col: 6, row: 6, piece: 'P' },
    ],
    dxList: [0, 1, 2],
    dyList: [0],
    whiteKingCandidates: [
      [5, 7],
      [6, 7],
      [7, 7],
      [3, 7],
    ],
  },

  // 14. Absolute Pin Winning Enemy Queen (Qe6 pinned to Ke8, never checks White King on a1/b1/g1/h1)
  {
    pieces: [
      { col: 4, row: 0, piece: 'k' },
      { col: 4, row: 2, piece: 'q' },
      { col: 5, row: 1, piece: 'p' },
      { col: 3, row: 7, piece: 'R' },
      { col: 5, row: 7, piece: 'Q' },
    ],
    moves: [{ fc: 3, fr: 7, tc: 4, tr: 7 }],
    theme: 'pin',
    difficulty: 'intermediate',
    baseRating: 1380,
    subtype: 'absolutePin',
    extraOptions: [
      { col: 0, row: 1, piece: 'p' },
      { col: 1, row: 1, piece: 'p' },
      { col: 6, row: 1, piece: 'p' },
      { col: 0, row: 6, piece: 'P' },
      { col: 1, row: 6, piece: 'P' },
      { col: 6, row: 6, piece: 'P' },
    ],
    dxList: [0],
    dyList: [0],
    whiteKingCandidates: [
      [0, 7],
      [1, 7],
      [6, 7],
      [7, 7],
    ],
  },

  // 15. Long-Range Rook Skewer (King in front of Queen along rank, a-file completely clear)
  {
    pieces: [
      { col: 3, row: 1, piece: 'k' },
      { col: 7, row: 1, piece: 'q' },
      { col: 0, row: 5, piece: 'R' },
    ],
    moves: [{ fc: 0, fr: 5, tc: 0, tr: 1 }],
    theme: 'skewer',
    difficulty: 'intermediate',
    baseRating: 1360,
    subtype: 'skewerAttack',
    extraOptions: [
      { col: 1, row: 2, piece: 'p' },
      { col: 2, row: 2, piece: 'p' },
      { col: 5, row: 2, piece: 'p' },
      { col: 1, row: 6, piece: 'P' },
      { col: 2, row: 6, piece: 'P' },
      { col: 6, row: 6, piece: 'P' },
    ],
    dxList: [0],
    dyList: [0, 1],
    whiteKingCandidates: [
      [0, 7],
      [3, 7],
      [5, 7],
      [6, 7],
    ],
  },

  // 16. Deflection of Defender Queen (1. Qe8+ Qxe8 2. Rxe8#)
  {
    pieces: [
      { col: 7, row: 0, piece: 'k' },
      { col: 3, row: 1, piece: 'q' },
      { col: 6, row: 1, piece: 'p' },
      { col: 7, row: 1, piece: 'p' },
      { col: 4, row: 3, piece: 'Q' },
      { col: 4, row: 7, piece: 'R' },
    ],
    moves: [
      { fc: 4, fr: 3, tc: 4, tr: 0 },
      { fc: 3, fr: 1, tc: 4, tr: 0 },
      { fc: 4, fr: 7, tc: 4, tr: 0 },
    ],
    theme: 'deflection',
    difficulty: 'advanced',
    baseRating: 1840,
    subtype: 'backRankBattery2',
    extraOptions: [
      { col: 0, row: 1, piece: 'p' },
      { col: 1, row: 2, piece: 'p' },
      { col: 0, row: 6, piece: 'P' },
      { col: 1, row: 6, piece: 'P' },
      { col: 2, row: 6, piece: 'P' },
      { col: 6, row: 6, piece: 'P' },
    ],
    dxList: [0],
    dyList: [0],
    whiteKingCandidates: [
      [0, 7],
      [1, 7],
      [6, 7],
      [7, 7],
    ],
  },
];

function mirrorCol(c: number, mirror: boolean): number {
  return mirror ? 7 - c : c;
}

function flipRow(r: number, flip: boolean): number {
  return flip ? 7 - r : r;
}

function buildGeneratedPuzzles(
  targetTotal: number,
  existingPuzzles: ChessPuzzle[]
): { puzzles: ChessPuzzle[]; subtypeById: Map<number, PuzzleMotifSubtype> } {
  const seenKeys = new Set<string>();
  const subtypeById = new Map<number, PuzzleMotifSubtype>();
  const all: ChessPuzzle[] = [];

  for (const p of existingPuzzles) {
    // Strip halfmove/fullmove for duplicate key
    const fenCore = p.fen.split(' ').slice(0, 4).join(' ');
    seenKeys.add(fenCore);
    subtypeById.set(p.id, 'legacy');
    all.push(p);
  }

  let nextId = existingPuzzles.length + 1;

  // Iterate across structural permutations first (shifts, mirror, colorFlip, king placement, extra masks)
  // Using bitmasks from 0..63 on extraOptions ensures massive variety with zero collisions.
  for (let mask = 0; mask < 64 && all.length < targetTotal; mask++) {
    for (const template of TEMPLATES) {
      if (all.length >= targetTotal) break;
      for (const colorFlip of [false, true]) {
        if (all.length >= targetTotal) break;
        for (const mirror of [false, true]) {
          if (all.length >= targetTotal) break;
          for (const dx of template.dxList) {
            if (all.length >= targetTotal) break;
            for (const dy of template.dyList) {
              if (all.length >= targetTotal) break;
              for (const [wkc, wkr] of template.whiteKingCandidates) {
                if (all.length >= targetTotal) break;

                const grid: (string | null)[][] = Array.from({ length: 8 }, () =>
                  Array<string | null>(8).fill(null)
                );

                let outOfBounds = false;
                let collision = false;

                // Place template base pieces
                for (const item of template.pieces) {
                  const rawC = item.col + dx;
                  const rawR = item.row + dy;
                  if (rawC < 0 || rawC > 7 || rawR < 0 || rawR > 7) {
                    outOfBounds = true;
                    break;
                  }
                  const c = mirrorCol(rawC, mirror);
                  const r = flipRow(rawR, colorFlip);
                  const pieceChar = colorFlip ? swapPieceCase(item.piece) : item.piece;
                  if ((pieceChar === 'P' || pieceChar === 'p') && (r === 0 || r === 7)) {
                    outOfBounds = true;
                    break;
                  }
                  if (grid[r][c]) {
                    collision = true;
                    break;
                  }
                  grid[r][c] = pieceChar;
                }
                if (outOfBounds || collision) continue;

                // Place White/side-to-move King
                const kc = mirrorCol(wkc, mirror);
                const kr = flipRow(wkr, colorFlip);
                if (grid[kr][kc]) continue;
                const kingChar = colorFlip ? 'k' : 'K';
                grid[kr][kc] = kingChar;

                // Place optional harmless wing pawns from bitmask
                let extraValid = true;
                for (let bit = 0; bit < template.extraOptions.length; bit++) {
                  if ((mask & (1 << bit)) === 0) continue;
                  const ex = template.extraOptions[bit];
                  const c = mirrorCol(ex.col, mirror);
                  const r = flipRow(ex.row, colorFlip);
                  const ch = colorFlip ? swapPieceCase(ex.piece) : ex.piece;
                  if ((ch === 'P' || ch === 'p') && (r === 0 || r === 7)) {
                    extraValid = false;
                    break;
                  }
                  if (grid[r][c]) {
                    extraValid = false;
                    break;
                  }
                  // Ensure harmless black pawn never attacks the White King or target tactical square
                  if (ch === 'p' && r + 1 === kr && Math.abs(c - kc) === 1) {
                    extraValid = false;
                    break;
                  }
                  if (ch === 'P' && r - 1 === kr && Math.abs(c - kc) === 1) {
                    extraValid = false;
                    break;
                  }
                  grid[r][c] = ch;
                }
                if (!extraValid) continue;

                // Ensure opponent King and our King aren't adjacent (distance >= 2)
                let oppKr = -1;
                let oppKc = -1;
                const oppKingChar = colorFlip ? 'K' : 'k';
                for (let r = 0; r < 8; r++) {
                  for (let c = 0; c < 8; c++) {
                    if (grid[r][c] === oppKingChar) {
                      oppKr = r;
                      oppKc = c;
                    }
                  }
                }
                if (
                  oppKr === -1 ||
                  (Math.abs(oppKr - kr) <= 1 && Math.abs(oppKc - kc) <= 1)
                ) {
                  continue;
                }

                // Transform moves
                const moves: string[] = [];
                let movesValid = true;
                for (const m of template.moves) {
                  const rawFc = m.fc + dx;
                  const rawFr = m.fr + dy;
                  const rawTc = m.tc + dx;
                  const rawTr = m.tr + dy;
                  if (
                    rawFc < 0 ||
                    rawFc > 7 ||
                    rawFr < 0 ||
                    rawFr > 7 ||
                    rawTc < 0 ||
                    rawTr > 7 ||
                    rawTr < 0
                  ) {
                    movesValid = false;
                    break;
                  }
                  const fc = mirrorCol(rawFc, mirror);
                  const fr = flipRow(rawFr, colorFlip);
                  const tc = mirrorCol(rawTc, mirror);
                  const tr = flipRow(rawTr, colorFlip);
                  moves.push(`${sqName(fc, fr)}${sqName(tc, tr)}${m.promo ?? ''}`);
                }
                if (!movesValid) continue;

                const turn: 'w' | 'b' = colorFlip ? 'b' : 'w';
                const fen = buildFenFromGrid(grid, turn);
                const fenCore = fen.split(' ').slice(0, 4).join(' ');
                if (seenKeys.has(fenCore)) continue;
                seenKeys.add(fenCore);

                const ratingJitter = (nextId * 7) % 190;
                const puzzle: ChessPuzzle = {
                  id: nextId,
                  fen,
                  moves,
                  theme: template.theme,
                  difficulty: template.difficulty,
                  rating: template.baseRating + ratingJitter,
                };
                subtypeById.set(nextId, template.subtype);
                all.push(puzzle);
                nextId++;
              }
            }
          }
        }
      }
    }
  }

  return { puzzles: all, subtypeById };
}

const { puzzles: GENERATED_BANK, subtypeById: SUBTYPE_MAP } = buildGeneratedPuzzles(
  TOTAL_PUZZLES_COUNT,
  PUZZLES_1000
);

export const PUZZLES_BANK: ChessPuzzle[] = GENERATED_BANK;

export function getPuzzleSubtype(id: number): PuzzleMotifSubtype {
  return SUBTYPE_MAP.get(id) ?? 'legacy';
}

export function getPuzzleById(id: number): ChessPuzzle | undefined {
  if (!Number.isInteger(id) || id < 1 || id > PUZZLES_BANK.length) return undefined;
  return PUZZLES_BANK[id - 1];
}
