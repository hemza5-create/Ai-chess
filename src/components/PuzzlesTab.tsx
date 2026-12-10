import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Chess } from 'chess.js';
import {
  BookOpen,
  CheckCircle2,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  ChevronUp,
  Cpu,
  Eye,
  GitBranch,
  Lightbulb,
  Navigation,
  Puzzle,
  RotateCcw,
  Shuffle,
  Sparkles,
  Trophy,
  XCircle,
} from 'lucide-react';
import {
  PUZZLES_BANK,
  TOTAL_PUZZLES_COUNT,
  getPuzzleById,
  type ChessPuzzle,
  type PuzzleDifficulty,
  type PuzzleTheme,
} from '../data/puzzlesBank.ts';
import { buildPuzzleExplanation } from '../data/puzzleExplanations.ts';
import {
  localStockfishEngine,
  type StockfishEngineProfile,
} from '../engine/localStockfishEngine.ts';
import { TacticalBoard } from './TacticalBoard.tsx';
import { useLanguage } from '../i18n/LanguageContext.tsx';
import { playMoveTapSound, unlockAudioContext } from '../utils/soundEffects.ts';
import type {
  BoardOrientation,
  StockfishAnalysisResult,
  UciLineInfo,
} from '../types/chess.ts';

export const SOLVED_PUZZLES_STORAGE_KEY = 'chess_vision_solved_puzzles_v1';
export const CURRENT_PUZZLE_STORAGE_KEY = 'chess_vision_current_puzzle_v1';

type DifficultyFilter = 'all' | PuzzleDifficulty;
type ThemeFilter = 'all' | PuzzleTheme;
type PuzzleStatus = 'prompt' | 'opponentReply' | 'continue' | 'solved' | 'wrong';

const ALL_THEMES: PuzzleTheme[] = [
  'mateIn1',
  'mateIn2',
  'backRank',
  'fork',
  'pin',
  'discovered',
  'skewer',
  'deflection',
  'sacrifice',
];

const DEPTH_OPTIONS = [10, 14, 16, 18] as const;
const MULTIPV_OPTIONS = [5, 8, 12] as const;

interface VariationMoveNode {
  plyIndex: number;
  label: string;
  san: string;
  uci: string;
  fen: string;
  lastMove: { from: string; to: string };
}

interface PreviewBranchState {
  lineIndex: number;
  plyIndex: number;
  fen: string;
  lastMove: { from: string; to: string };
  san: string;
}

function readSolvedIdsFromStorage(): number[] {
  try {
    const raw = globalThis.localStorage?.getItem(SOLVED_PUZZLES_STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed.filter(
      (n): n is number =>
        typeof n === 'number' && Number.isInteger(n) && n >= 1 && n <= TOTAL_PUZZLES_COUNT
    );
  } catch {
    return [];
  }
}

function writeSolvedIdsToStorage(ids: number[]): void {
  try {
    globalThis.localStorage?.setItem(SOLVED_PUZZLES_STORAGE_KEY, JSON.stringify(ids));
  } catch {
    // ignore storage errors
  }
}

function readCurrentPuzzleId(): number {
  try {
    const raw = globalThis.localStorage?.getItem(CURRENT_PUZZLE_STORAGE_KEY);
    const num = Number(raw);
    if (Number.isInteger(num) && num >= 1 && num <= TOTAL_PUZZLES_COUNT) {
      return num;
    }
  } catch {
    // ignore
  }
  return 1;
}

function formatLineScore(line: UciLineInfo): string {
  if (line.scoreType === 'mate') {
    const abs = Math.abs(line.scoreValue);
    return line.scoreValue >= 0 ? `+M${abs}` : `-M${abs}`;
  }
  const pawns = line.scoreValue / 100;
  return `${pawns > 0 ? '+' : ''}${pawns.toFixed(2)}`;
}

function scoreToNormalizedCp(line: UciLineInfo, moverTurn: 'w' | 'b'): number {
  const raw =
    line.scoreType === 'mate'
      ? (line.scoreValue >= 0 ? 10000 : -10000) - line.scoreValue
      : line.scoreValue;
  return moverTurn === 'w' ? raw : -raw;
}

function buildVariationNodes(baseFen: string, pvUci: string[]): VariationMoveNode[] {
  const chess = new Chess(baseFen);
  const nodes: VariationMoveNode[] = [];

  for (let i = 0; i < pvUci.length && i < 12; i++) {
    const uci = pvUci[i];
    if (!uci || uci.length < 4) break;
    const from = uci.slice(0, 2);
    const to = uci.slice(2, 4);
    const promotion = uci.length > 4 ? uci[4] : undefined;
    const moveNumber = chess.moveNumber();
    const side = chess.turn();
    try {
      const move = chess.move({ from, to, promotion });
      if (!move) break;
      const prefix = side === 'w' ? `${moveNumber}.` : i === 0 ? `${moveNumber}...` : '';
      nodes.push({
        plyIndex: i,
        label: prefix ? `${prefix} ${move.san}` : move.san,
        san: move.san,
        uci,
        fen: chess.fen(),
        lastMove: { from: move.from, to: move.to },
      });
    } catch {
      break;
    }
  }

  return nodes;
}

export const PuzzlesTab: React.FC = () => {
  const { language, meta, t } = useLanguage();
  const isRtl = meta.dir === 'rtl';

  const [difficultyFilter, setDifficultyFilter] = useState<DifficultyFilter>('all');
  const [themeFilter, setThemeFilter] = useState<ThemeFilter>('all');
  const [currentPuzzleId, setCurrentPuzzleId] = useState<number>(() => readCurrentPuzzleId());
  const [solvedIds, setSolvedIds] = useState<Set<number>>(
    () => new Set(readSolvedIdsFromStorage())
  );
  const [jumpInput, setJumpInput] = useState<string>(() => String(readCurrentPuzzleId()));

  // Comprehensive Stockfish 19 state
  const [engineProfile, setEngineProfile] = useState<StockfishEngineProfile>('full');
  const [engineDepth, setEngineDepth] = useState<number>(14);
  const [engineLinesCount, setEngineLinesCount] = useState<number>(8);
  const [showBestArrow, setShowBestArrow] = useState<boolean>(false);
  const [isAnalyzing, setIsAnalyzing] = useState<boolean>(false);
  const [analysisError, setAnalysisError] = useState<string | null>(null);
  const [analysisResult, setAnalysisResult] = useState<StockfishAnalysisResult | null>(null);
  const [previewState, setPreviewState] = useState<PreviewBranchState | null>(null);
  const [showSolutionSteps, setShowSolutionSteps] = useState<boolean>(false);

  const timersRef = useRef<ReturnType<typeof globalThis.setTimeout>[]>([]);
  const analysisReqIdRef = useRef<number>(0);
  const mountedRef = useRef<boolean>(true);

  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
      analysisReqIdRef.current += 1;
    };
  }, []);

  const filteredPuzzles = useMemo(() => {
    if (difficultyFilter === 'all' && themeFilter === 'all') {
      return PUZZLES_BANK;
    }
    return PUZZLES_BANK.filter((p) => {
      if (difficultyFilter !== 'all' && p.difficulty !== difficultyFilter) return false;
      if (themeFilter !== 'all' && p.theme !== themeFilter) return false;
      return true;
    });
  }, [difficultyFilter, themeFilter]);

  const activePuzzle: ChessPuzzle = useMemo(() => {
    const direct = getPuzzleById(currentPuzzleId);
    if (
      direct &&
      (difficultyFilter === 'all' || direct.difficulty === difficultyFilter) &&
      (themeFilter === 'all' || direct.theme === themeFilter)
    ) {
      return direct;
    }
    return filteredPuzzles[0] ?? PUZZLES_BANK[0];
  }, [currentPuzzleId, difficultyFilter, themeFilter, filteredPuzzles]);

  const activeIndexInFilter = useMemo(() => {
    const idx = filteredPuzzles.findIndex((p) => p.id === activePuzzle.id);
    return idx >= 0 ? idx : 0;
  }, [filteredPuzzles, activePuzzle.id]);

  const [boardFen, setBoardFen] = useState<string>(activePuzzle.fen);
  const [stepIndex, setStepIndex] = useState<number>(0);
  const [orientation, setOrientation] = useState<BoardOrientation>(() =>
    activePuzzle.fen.split(' ')[1] === 'b' ? 'black' : 'white'
  );
  const [lastMove, setLastMove] = useState<{ from: string; to: string } | null>(null);
  const [showHint, setShowHint] = useState<boolean>(false);
  const [status, setStatus] = useState<PuzzleStatus>('prompt');

  const clearPendingTimers = useCallback(() => {
    for (const id of timersRef.current) {
      globalThis.clearTimeout(id);
    }
    timersRef.current = [];
  }, []);

  useEffect(() => {
    return () => clearPendingTimers();
  }, [clearPendingTimers]);

  const loadPuzzle = useCallback(
    (puzzle: ChessPuzzle) => {
      clearPendingTimers();
      setBoardFen(puzzle.fen);
      setStepIndex(0);
      setOrientation(puzzle.fen.split(' ')[1] === 'b' ? 'black' : 'white');
      setLastMove(null);
      setShowHint(false);
      setStatus('prompt');
      setPreviewState(null);
      setShowSolutionSteps(false);
      setAnalysisError(null);
      setJumpInput(String(puzzle.id));
      try {
        globalThis.localStorage?.setItem(CURRENT_PUZZLE_STORAGE_KEY, String(puzzle.id));
      } catch {
        // ignore
      }
    },
    [clearPendingTimers]
  );

  useEffect(() => {
    loadPuzzle(activePuzzle);
  }, [activePuzzle, loadPuzzle]);

  const runStockfishAnalysis = useCallback(
    async (
      targetFen: string,
      depth: number,
      linesCount: number,
      profile: StockfishEngineProfile
    ) => {
      const reqId = ++analysisReqIdRef.current;
      setIsAnalyzing(true);
      setAnalysisError(null);

      try {
        const res = await localStockfishEngine.analyze(
          targetFen,
          depth,
          linesCount,
          undefined,
          false,
          { profile }
        );
        if (!mountedRef.current || analysisReqIdRef.current !== reqId) return;
        setAnalysisResult(res);
        setIsAnalyzing(false);
      } catch (err) {
        if (!mountedRef.current || analysisReqIdRef.current !== reqId) return;
        const msg = err instanceof Error ? err.message : String(err);
        setAnalysisError(msg);
        setIsAnalyzing(false);
      }
    },
    []
  );

  useEffect(() => {
    if (status === 'opponentReply') return;
    void runStockfishAnalysis(boardFen, engineDepth, engineLinesCount, engineProfile);
  }, [boardFen, engineDepth, engineLinesCount, engineProfile, status, runStockfishAnalysis]);

  const markPuzzleSolved = useCallback((puzzleId: number) => {
    setSolvedIds((prev) => {
      if (prev.has(puzzleId)) return prev;
      const next = new Set(prev);
      next.add(puzzleId);
      writeSolvedIdsToStorage(Array.from(next));
      return next;
    });
  }, []);

  const expectedUci = activePuzzle.moves[stepIndex] ?? null;

  const hintSquares = useMemo(() => {
    if (
      previewState ||
      !showHint ||
      !expectedUci ||
      status === 'solved' ||
      status === 'opponentReply'
    ) {
      return null;
    }
    return {
      from: expectedUci.slice(0, 2),
      to: expectedUci.slice(2, 4),
    };
  }, [previewState, expectedUci, showHint, status]);

  const handleMoveAttempt = (from: string, to: string, promotion?: string) => {
    if (previewState || status === 'solved' || status === 'opponentReply') return false;
    unlockAudioContext();

    const preMoveFen = boardFen;
    const chess = new Chess(preMoveFen);
    let move;
    try {
      move = chess.move({ from, to, promotion });
    } catch {
      return false;
    }
    if (!move) return false;

    const uci = `${move.from}${move.to}${move.promotion ?? ''}`;
    const nextFen = chess.fen();
    setBoardFen(nextFen);
    setLastMove({ from: move.from, to: move.to });
    playMoveTapSound(Boolean(move.captured));

    const isExpected = expectedUci !== null && uci === expectedUci;
    const isDirectMate = chess.isCheckmate();

    if (!isExpected && !isDirectMate) {
      setStatus('wrong');
      const snapId = globalThis.setTimeout(() => {
        setBoardFen((curr) => {
          if (curr === nextFen) {
            setLastMove(null);
            return preMoveFen;
          }
          return curr;
        });
      }, 750);
      timersRef.current.push(snapId);
      return true;
    }

    setShowHint(false);
    const nextStep = stepIndex + 1;

    if (isDirectMate || nextStep >= activePuzzle.moves.length) {
      setStepIndex(activePuzzle.moves.length);
      setStatus('solved');
      setShowSolutionSteps(true);
      markPuzzleSolved(activePuzzle.id);
      return true;
    }

    // Play opponent's forced reply automatically
    setStatus('opponentReply');
    const replyUci = activePuzzle.moves[nextStep];
    const replyTimer = globalThis.setTimeout(() => {
      const replyChess = new Chess(nextFen);
      try {
        const replyMove = replyChess.move({
          from: replyUci.slice(0, 2),
          to: replyUci.slice(2, 4),
          promotion: replyUci.length > 4 ? replyUci[4] : undefined,
        });
        if (replyMove) {
          setBoardFen(replyChess.fen());
          setLastMove({ from: replyMove.from, to: replyMove.to });
          setStepIndex(nextStep + 1);
          setStatus('continue');
          playMoveTapSound(Boolean(replyMove.captured));
        }
      } catch {
        setStatus('solved');
        setShowSolutionSteps(true);
        markPuzzleSolved(activePuzzle.id);
      }
    }, 360);
    timersRef.current.push(replyTimer);
    return true;
  };

  const handleSelectDifficulty = (nextDiff: DifficultyFilter) => {
    setDifficultyFilter(nextDiff);
    const matches = PUZZLES_BANK.find(
      (p) =>
        (nextDiff === 'all' || p.difficulty === nextDiff) &&
        (themeFilter === 'all' || p.theme === themeFilter)
    );
    if (
      matches &&
      ((nextDiff !== 'all' && activePuzzle.difficulty !== nextDiff) ||
        (themeFilter !== 'all' && activePuzzle.theme !== themeFilter))
    ) {
      setCurrentPuzzleId(matches.id);
    }
  };

  const handleSelectTheme = (nextTheme: ThemeFilter) => {
    setThemeFilter(nextTheme);
    const matches = PUZZLES_BANK.find(
      (p) =>
        (difficultyFilter === 'all' || p.difficulty === difficultyFilter) &&
        (nextTheme === 'all' || p.theme === nextTheme)
    );
    if (
      matches &&
      ((nextTheme !== 'all' && activePuzzle.theme !== nextTheme) ||
        (difficultyFilter !== 'all' && activePuzzle.difficulty !== difficultyFilter))
    ) {
      setCurrentPuzzleId(matches.id);
    }
  };

  const handlePrevious = () => {
    if (filteredPuzzles.length === 0) return;
    const prevIdx =
      (activeIndexInFilter - 1 + filteredPuzzles.length) % filteredPuzzles.length;
    setCurrentPuzzleId(filteredPuzzles[prevIdx].id);
  };

  const handleNext = () => {
    if (filteredPuzzles.length === 0) return;
    const nextIdx = (activeIndexInFilter + 1) % filteredPuzzles.length;
    setCurrentPuzzleId(filteredPuzzles[nextIdx].id);
  };

  const handleRandom = () => {
    if (filteredPuzzles.length === 0) return;
    let pick = filteredPuzzles[Math.floor(Math.random() * filteredPuzzles.length)];
    if (filteredPuzzles.length > 1 && pick.id === activePuzzle.id) {
      pick =
        filteredPuzzles[
          (activeIndexInFilter + 1 + Math.floor(Math.random() * (filteredPuzzles.length - 1))) %
            filteredPuzzles.length
        ];
    }
    setCurrentPuzzleId(pick.id);
  };

  const handleJumpSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const num = Number.parseInt(jumpInput.trim(), 10);
    if (!Number.isFinite(num)) return;
    const clamped = Math.max(1, Math.min(TOTAL_PUZZLES_COUNT, num));
    const target = getPuzzleById(clamped);
    if (!target) return;
    if (difficultyFilter !== 'all' && target.difficulty !== difficultyFilter) {
      setDifficultyFilter('all');
    }
    if (themeFilter !== 'all' && target.theme !== themeFilter) {
      setThemeFilter('all');
    }
    setCurrentPuzzleId(target.id);
  };

  const tierTotals = useMemo(() => {
    let beg = 0;
    let inter = 0;
    let adv = 0;
    for (const p of PUZZLES_BANK) {
      if (p.difficulty === 'beginner') beg++;
      else if (p.difficulty === 'intermediate') inter++;
      else adv++;
    }
    return { beg, inter, adv };
  }, []);

  const tierSolvedCounts = useMemo(() => {
    let beg = 0;
    let inter = 0;
    let adv = 0;
    for (const id of solvedIds) {
      const p = getPuzzleById(id);
      if (!p) continue;
      if (p.difficulty === 'beginner') beg++;
      else if (p.difficulty === 'intermediate') inter++;
      else adv++;
    }
    return { beg, inter, adv };
  }, [solvedIds]);

  const explanation = useMemo(
    () => buildPuzzleExplanation(activePuzzle, language),
    [activePuzzle, language]
  );

  const variationRows = useMemo(() => {
    if (!analysisResult || analysisResult.lines.length === 0) return [];
    const moverTurn: 'w' | 'b' = boardFen.split(' ')[1] === 'b' ? 'b' : 'w';
    const bestNorm = scoreToNormalizedCp(analysisResult.lines[0], moverTurn);

    return analysisResult.lines.map((line, lineIdx) => {
      const nodes = buildVariationNodes(boardFen, line.pvUci);
      const currNorm = scoreToNormalizedCp(line, moverTurn);
      const cpLoss = Math.max(0, bestNorm - currNorm);

      let qualityLabel = t.puzzlesBranchBestTag;
      let qualityClass =
        'bg-emerald-500/20 text-emerald-200 border-emerald-400/55';

      if (lineIdx > 0) {
        if (cpLoss <= 65) {
          qualityLabel = t.puzzlesBranchStrongTag;
          qualityClass = 'bg-cyan-500/20 text-cyan-200 border-cyan-400/55';
        } else if (cpLoss <= 185) {
          qualityLabel = t.puzzlesBranchAltTag;
          qualityClass = 'bg-amber-500/20 text-amber-200 border-amber-400/55';
        } else {
          qualityLabel = t.puzzlesBranchWeakTag;
          qualityClass = 'bg-slate-800/80 text-slate-300 border-slate-600/70';
        }
      }

      return {
        lineIdx,
        line,
        scoreText: formatLineScore(line),
        qualityLabel,
        qualityClass,
        nodes,
      };
    });
  }, [analysisResult, boardFen, t]);

  const legalMovesCount = useMemo(() => {
    if (typeof analysisResult?.totalLegalMoves === 'number') {
      return analysisResult.totalLegalMoves;
    }
    try {
      return new Chess(boardFen).moves().length;
    } catch {
      return 0;
    }
  }, [analysisResult?.totalLegalMoves, boardFen]);

  const handleSelectPreviewNode = (lineIdx: number, node: VariationMoveNode) => {
    setPreviewState({
      lineIndex: lineIdx,
      plyIndex: node.plyIndex,
      fen: node.fen,
      lastMove: node.lastMove,
      san: node.label,
    });
  };

  const handleStepPreview = (delta: -1 | 1) => {
    if (!previewState) return;
    const row = variationRows[previewState.lineIndex];
    if (!row) return;
    const nextPly = previewState.plyIndex + delta;
    if (nextPly < 0) {
      setPreviewState(null);
      return;
    }
    if (nextPly >= row.nodes.length) return;
    const targetNode = row.nodes[nextPly];
    if (targetNode) {
      handleSelectPreviewNode(previewState.lineIndex, targetNode);
    }
  };

  const solvedPercent = Math.round((solvedIds.size / TOTAL_PUZZLES_COUNT) * 100);
  const turnSide = boardFen.split(' ')[1] === 'b' ? 'b' : 'w';
  const isCurrentSolved = solvedIds.has(activePuzzle.id);

  const displayedFen = previewState ? previewState.fen : boardFen;
  const displayedLastMove = previewState ? previewState.lastMove : lastMove;

  const arrowBundle = useMemo(() => {
    if (!showBestArrow || previewState || status === 'solved') {
      return {
        bestArrow: null,
        altArrow: null,
        bestSan: null as string | null,
        altSan: null as string | null,
      };
    }

    const freshAnalysis = analysisResult?.fen === displayedFen ? analysisResult : null;
    const primaryUci =
      freshAnalysis?.bestMove && freshAnalysis.bestMove.length >= 4
        ? freshAnalysis.bestMove
        : expectedUci && expectedUci.length >= 4
        ? expectedUci
        : null;

    if (!primaryUci) {
      return {
        bestArrow: null,
        altArrow: null,
        bestSan: null as string | null,
        altSan: null as string | null,
      };
    }

    const primaryKey = primaryUci.slice(0, 4);
    const bestSan = freshAnalysis?.lines?.[0]?.pvSan?.[0] ?? null;

    const altLine = freshAnalysis?.lines
      ?.slice(1)
      .find((line) => {
        const uci = line.pvUci?.[0];
        return Boolean(uci && uci.length >= 4 && uci.slice(0, 4) !== primaryKey);
      });

    const altUci = altLine?.pvUci?.[0] ?? null;
    const altSan = altLine?.pvSan?.[0] ?? null;

    return {
      bestArrow: {
        from: primaryUci.slice(0, 2),
        to: primaryUci.slice(2, 4),
        color: '#10B981',
      },
      altArrow: altUci
        ? {
            from: altUci.slice(0, 2),
            to: altUci.slice(2, 4),
            color: '#3B82F6',
          }
        : null,
      bestSan,
      altSan,
    };
  }, [showBestArrow, previewState, status, analysisResult, displayedFen, expectedUci]);

  const handleToggleBestArrow = useCallback(() => {
    setShowBestArrow((prev) => {
      const next = !prev;
      if (
        next &&
        !isAnalyzing &&
        status !== 'opponentReply' &&
        (!analysisResult || analysisResult.fen !== boardFen || analysisResult.lines.length < 2)
      ) {
        void runStockfishAnalysis(
          boardFen,
          engineDepth,
          Math.max(engineLinesCount, 5),
          engineProfile
        );
      }
      return next;
    });
  }, [
    analysisResult,
    boardFen,
    engineDepth,
    engineLinesCount,
    engineProfile,
    isAnalyzing,
    runStockfishAnalysis,
    status,
  ]);

  const difficultyTagClass =
    activePuzzle.difficulty === 'beginner'
      ? 'bg-emerald-500/20 text-emerald-200 border-emerald-400/55'
      : activePuzzle.difficulty === 'intermediate'
      ? 'bg-amber-500/20 text-amber-200 border-amber-400/55'
      : 'bg-rose-500/20 text-rose-200 border-rose-400/55';

  return (
    <section className="space-y-4">
      {/* Header, Difficulty/Theme Filters & Solved Progress */}
      <div className="border border-slate-500/40 bg-[#0F1522]/85 backdrop-blur-sm rounded-xl p-3.5 sm:p-5 shadow-lg space-y-3.5">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="text-base sm:text-xl font-bold text-white flex items-center gap-2">
              <Puzzle className="w-5 h-5 text-cyan-300 shrink-0" />
              <span>{t.puzzlesTitle}</span>
            </h2>
            <p className="mt-0.5 text-xs sm:text-sm text-slate-200">{t.puzzlesSubtitle}</p>
          </div>

          {/* Solved Progress */}
          <div className="flex items-center gap-2.5 bg-slate-900/80 border border-emerald-400/45 rounded-lg px-3.5 py-2">
            <Trophy className="w-5 h-5 text-amber-300 shrink-0" />
            <div className="space-y-1">
              <div className="text-xs sm:text-sm font-bold text-white tabular-nums">
                {t.puzzlesSolvedCountLabel(solvedIds.size, TOTAL_PUZZLES_COUNT)}
              </div>
              <div className="w-32 sm:w-40 h-1.5 rounded-full bg-slate-800 overflow-hidden">
                <div
                  className="h-full bg-emerald-400 transition-all duration-300"
                  style={{ width: `${Math.max(solvedIds.size > 0 ? 2 : 0, solvedPercent)}%` }}
                />
              </div>
            </div>
          </div>
        </div>

        {/* Difficulty & Theme Filters */}
        <div className="flex flex-col lg:flex-row lg:items-center lg:justify-between gap-2.5">
          <div className="flex flex-wrap items-center gap-1.5">
            <button
              type="button"
              onClick={() => handleSelectDifficulty('all')}
              className={`min-h-[38px] px-3 py-1.5 text-xs font-bold rounded-md border whitespace-nowrap transition-colors ${
                difficultyFilter === 'all'
                  ? 'bg-cyan-400 text-slate-950 border-cyan-300'
                  : 'bg-slate-900/75 text-white border-slate-500/50 hover:bg-slate-800'
              }`}
            >
              {t.puzzlesDifficultyAll}
            </button>

            {(['beginner', 'intermediate', 'advanced'] as PuzzleDifficulty[]).map((diff) => {
              const active = difficultyFilter === diff;
              const totalInTier =
                diff === 'beginner'
                  ? tierTotals.beg
                  : diff === 'intermediate'
                  ? tierTotals.inter
                  : tierTotals.adv;
              const doneInTier =
                diff === 'beginner'
                  ? tierSolvedCounts.beg
                  : diff === 'intermediate'
                  ? tierSolvedCounts.inter
                  : tierSolvedCounts.adv;
              return (
                <button
                  key={diff}
                  type="button"
                  onClick={() => handleSelectDifficulty(diff)}
                  className={`min-h-[38px] px-3 py-1.5 text-xs font-bold rounded-md border tabular-nums whitespace-nowrap transition-colors ${
                    active
                      ? 'bg-cyan-400 text-slate-950 border-cyan-300'
                      : 'bg-slate-900/75 text-white border-slate-500/50 hover:bg-slate-800'
                  }`}
                >
                  {t.puzzlesDifficultyLabels[diff]} ({doneInTier}/{totalInTier})
                </button>
              );
            })}
          </div>

          <div className="flex items-center gap-2">
            <select
              value={themeFilter}
              onChange={(e) => handleSelectTheme(e.target.value as ThemeFilter)}
              aria-label={t.puzzlesThemeAll}
              className="min-h-[38px] px-3 py-1.5 text-xs font-bold text-white bg-slate-900/90 border border-slate-500/60 rounded-md focus:outline-none focus:border-cyan-400"
            >
              <option value="all">{t.puzzlesThemeAll}</option>
              {ALL_THEMES.map((theme) => (
                <option key={theme} value={theme}>
                  {t.puzzlesThemeLabels[theme]}
                </option>
              ))}
            </select>
          </div>
        </div>

        {/* Navigation Bar: Previous, Next, Random, Jump 1..12000 */}
        <div className="flex flex-wrap items-center justify-between gap-2 pt-2.5 border-t border-slate-600/40">
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={handlePrevious}
              className="min-h-[40px] inline-flex items-center gap-1 px-3 py-1.5 text-xs font-bold rounded-md bg-slate-900/75 hover:bg-slate-800 text-white border border-slate-500/55 whitespace-nowrap transition-colors"
            >
              {isRtl ? <ChevronRight className="w-4 h-4" /> : <ChevronLeft className="w-4 h-4" />}
              <span>{t.puzzlesPrevBtn}</span>
            </button>

            <button
              type="button"
              onClick={handleNext}
              className="min-h-[40px] inline-flex items-center gap-1 px-3 py-1.5 text-xs font-bold rounded-md bg-slate-900/75 hover:bg-slate-800 text-white border border-slate-500/55 whitespace-nowrap transition-colors"
            >
              <span>{t.puzzlesNextBtn}</span>
              {isRtl ? <ChevronLeft className="w-4 h-4" /> : <ChevronRight className="w-4 h-4" />}
            </button>

            <button
              type="button"
              onClick={handleRandom}
              className="min-h-[40px] inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-bold rounded-md bg-cyan-500/20 hover:bg-cyan-500/30 text-cyan-100 border border-cyan-400/60 whitespace-nowrap transition-colors"
            >
              <Shuffle className="w-4 h-4 shrink-0" />
              <span>{t.puzzlesRandomBtn}</span>
            </button>
          </div>

          <form onSubmit={handleJumpSubmit} className="flex items-center gap-1.5">
            <input
              type="number"
              min={1}
              max={TOTAL_PUZZLES_COUNT}
              value={jumpInput}
              onChange={(e) => setJumpInput(e.target.value)}
              placeholder={t.puzzlesJumpPlaceholder}
              dir="ltr"
              className="min-h-[40px] w-28 sm:w-32 px-2.5 py-1.5 text-xs font-mono font-bold text-white bg-slate-950/90 border border-slate-500/70 rounded-md focus:outline-none focus:border-cyan-400 tabular-nums"
            />
            <button
              type="submit"
              className="min-h-[40px] px-3.5 py-1.5 text-xs font-bold rounded-md bg-cyan-400 hover:bg-cyan-300 text-slate-950 whitespace-nowrap transition-colors"
            >
              {t.puzzlesJumpBtn}
            </button>
          </form>
        </div>
      </div>

      {/* Main Split: Large Tactical Board (Left) + Engine, Explanation & Variations Explorer (Right) */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 items-start">
        {/* Board Column */}
        <div className="lg:col-span-7 border border-slate-500/40 bg-[#0F1522]/85 backdrop-blur-sm rounded-xl p-3 sm:p-4 shadow-lg space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2 pb-2 border-b border-slate-600/45">
            <div className="flex flex-wrap items-center gap-2">
              <span className="text-xs sm:text-sm font-bold text-white font-mono tabular-nums">
                {t.puzzlesNumberLabel(activePuzzle.id, TOTAL_PUZZLES_COUNT)}
              </span>
              <span
                className={`px-2 py-0.5 text-[11px] font-bold rounded-md border ${difficultyTagClass}`}
              >
                {t.puzzlesDifficultyLabels[activePuzzle.difficulty]}
              </span>
              {isCurrentSolved && (
                <span className="inline-flex items-center gap-1 px-2 py-0.5 text-[11px] font-bold rounded-md bg-emerald-500/25 text-emerald-200 border border-emerald-400/60">
                  <CheckCircle2 className="w-3.5 h-3.5" />
                  <span>{t.puzzlesSolvedBadge}</span>
                </span>
              )}
            </div>
            <span className="text-xs font-mono font-semibold text-slate-200 tabular-nums">
              {t.puzzlesRatingLabel(activePuzzle.rating)}
            </span>
          </div>

          {previewState && (
            <div className="flex flex-wrap items-center justify-between gap-2 px-3 py-2 rounded-lg bg-cyan-500/15 border border-cyan-400/60">
              <div className="flex items-center gap-2 text-xs font-bold text-cyan-100">
                <Eye className="w-4 h-4 text-cyan-300 shrink-0" />
                <span>{t.puzzlesPreviewingBanner(previewState.san)}</span>
              </div>
              <div className="flex items-center gap-1.5">
                <button
                  type="button"
                  onClick={() => handleStepPreview(-1)}
                  className="px-2 py-1 text-xs font-bold rounded bg-slate-900/80 hover:bg-slate-800 text-white border border-slate-500/60"
                  aria-label={t.puzzlesPrevBtn}
                >
                  {isRtl ? <ChevronRight className="w-3.5 h-3.5" /> : <ChevronLeft className="w-3.5 h-3.5" />}
                </button>
                <button
                  type="button"
                  onClick={() => handleStepPreview(1)}
                  disabled={
                    !variationRows[previewState.lineIndex] ||
                    previewState.plyIndex >= variationRows[previewState.lineIndex].nodes.length - 1
                  }
                  className="px-2 py-1 text-xs font-bold rounded bg-slate-900/80 hover:bg-slate-800 text-white border border-slate-500/60 disabled:opacity-40"
                  aria-label={t.puzzlesNextBtn}
                >
                  {isRtl ? <ChevronLeft className="w-3.5 h-3.5" /> : <ChevronRight className="w-3.5 h-3.5" />}
                </button>
                <button
                  type="button"
                  onClick={() => setPreviewState(null)}
                  className="px-2.5 py-1 text-xs font-bold rounded bg-cyan-400 hover:bg-cyan-300 text-slate-950 whitespace-nowrap"
                >
                  {t.puzzlesReturnToPuzzleBtn}
                </button>
              </div>
            </div>
          )}

          <TacticalBoard
            fen={displayedFen}
            orientation={orientation}
            boardSize="large"
            fullscreenPersistKey="puzzles"
            onFlipBoard={() => setOrientation((prev) => (prev === 'white' ? 'black' : 'white'))}
            flipBoardLabel={t.puzzlesFlipBtn}
            lastMove={displayedLastMove}
            hintSquares={hintSquares}
            bestMoveArrow={arrowBundle.bestArrow}
            alternativeMoveArrow={arrowBundle.altArrow}
            evaluationLabel={analysisResult?.evaluationLabel ?? '0.00'}
            winProbabilityWhite={analysisResult?.winProbabilityWhite ?? 50}
            whitePlayerName={t.whiteName}
            blackPlayerName={t.blackName}
            showEvalBar={true}
            disabled={Boolean(previewState) || status === 'solved' || status === 'opponentReply'}
            fullscreenTitle={t.puzzlesNumberLabel(activePuzzle.id, TOTAL_PUZZLES_COUNT)}
            fullscreenHeaderExtra={
              <div className="flex flex-wrap items-center gap-1.5">
                {status === 'solved' && (
                  <span className="inline-flex items-center gap-1 px-2 py-1 text-xs font-bold rounded-md bg-emerald-500/20 text-emerald-200 border border-emerald-400/60 whitespace-nowrap">
                    <CheckCircle2 className="w-3.5 h-3.5 shrink-0" />
                    <span>{t.puzzlesSolvedBadge}</span>
                  </span>
                )}
                {status === 'wrong' && (
                  <span className="inline-flex items-center gap-1 px-2 py-1 text-xs font-bold rounded-md bg-rose-500/20 text-rose-200 border border-rose-400/60 whitespace-nowrap">
                    <XCircle className="w-3.5 h-3.5 shrink-0" />
                    <span>{t.puzzlesStatusWrong}</span>
                  </span>
                )}
                <button
                  type="button"
                  onClick={handleToggleBestArrow}
                  aria-pressed={showBestArrow}
                  className={`min-h-[34px] inline-flex items-center gap-1 px-2.5 py-1 text-xs font-bold rounded-md border whitespace-nowrap touch-manipulation cursor-pointer ${
                    showBestArrow
                      ? 'bg-emerald-400 text-slate-950 border-emerald-300'
                      : 'bg-emerald-500/20 hover:bg-emerald-500/35 text-emerald-100 border-emerald-400/60'
                  }`}
                >
                  <Navigation className="w-3.5 h-3.5 shrink-0" />
                  <span>{t.puzzlesEngineArrowBtn}</span>
                </button>
                <button
                  type="button"
                  onClick={() => setShowHint((v) => !v)}
                  disabled={Boolean(previewState) || status === 'solved' || status === 'opponentReply'}
                  className="min-h-[34px] inline-flex items-center gap-1 px-2.5 py-1 text-xs font-bold rounded-md bg-amber-500/20 hover:bg-amber-500/35 text-amber-200 border border-amber-400/60 whitespace-nowrap disabled:opacity-45 touch-manipulation cursor-pointer"
                >
                  <Lightbulb className="w-3.5 h-3.5 shrink-0" />
                  <span>{t.puzzlesHintBtn}</span>
                </button>
                <button
                  type="button"
                  onClick={() => loadPuzzle(activePuzzle)}
                  className="min-h-[34px] inline-flex items-center gap-1 px-2.5 py-1 text-xs font-bold rounded-md bg-slate-800 hover:bg-slate-700 text-white border border-slate-600 whitespace-nowrap touch-manipulation cursor-pointer"
                >
                  <RotateCcw className="w-3.5 h-3.5 shrink-0" />
                  <span>{t.puzzlesResetBtn}</span>
                </button>
                {status === 'solved' && (
                  <button
                    type="button"
                    onClick={handleNext}
                    className="min-h-[34px] inline-flex items-center gap-1 px-2.5 py-1 text-xs font-bold rounded-md bg-emerald-400 hover:bg-emerald-300 text-slate-950 whitespace-nowrap touch-manipulation cursor-pointer"
                  >
                    <span>{t.puzzlesNextBtn}</span>
                  </button>
                )}
              </div>
            }
            bottomControls={
              <div className="space-y-2">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex flex-wrap items-center gap-2">
                    <button
                      type="button"
                      onClick={handleToggleBestArrow}
                      aria-pressed={showBestArrow}
                      className={`min-h-[40px] inline-flex items-center justify-center gap-1.5 px-3.5 py-2 text-xs font-bold rounded-md border whitespace-nowrap transition-colors touch-manipulation cursor-pointer ${
                        showBestArrow
                          ? 'bg-emerald-400 text-slate-950 border-emerald-300 shadow-sm'
                          : 'bg-emerald-500/20 hover:bg-emerald-500/30 text-emerald-100 border-emerald-400/60'
                      }`}
                    >
                      <Navigation className="w-3.5 h-3.5 shrink-0" />
                      <span>{t.puzzlesEngineArrowBtn}</span>
                    </button>

                    <button
                      type="button"
                      onClick={() => setShowHint((v) => !v)}
                      disabled={Boolean(previewState) || status === 'solved' || status === 'opponentReply'}
                      className={`min-h-[40px] inline-flex items-center justify-center gap-1.5 px-3 py-2 text-xs font-bold rounded-md border whitespace-nowrap transition-colors disabled:opacity-50 touch-manipulation cursor-pointer ${
                        showHint
                          ? 'bg-amber-400 text-slate-950 border-amber-300'
                          : 'bg-amber-500/20 hover:bg-amber-500/30 text-amber-200 border-amber-400/60'
                      }`}
                    >
                      <Lightbulb className="w-3.5 h-3.5 shrink-0" />
                      <span>{t.puzzlesHintBtn}</span>
                    </button>

                    <button
                      type="button"
                      onClick={() => loadPuzzle(activePuzzle)}
                      className="min-h-[40px] inline-flex items-center justify-center gap-1.5 px-3 py-2 text-xs font-bold rounded-md bg-slate-900/75 hover:bg-slate-800 text-white border border-slate-500/55 whitespace-nowrap transition-colors touch-manipulation cursor-pointer"
                    >
                      <RotateCcw className="w-3.5 h-3.5 shrink-0" />
                      <span>{t.puzzlesResetBtn}</span>
                    </button>
                  </div>

                  {showBestArrow && arrowBundle.bestArrow && (
                    <div className="flex flex-wrap items-center gap-3 px-2.5 py-1.5 rounded-md bg-slate-950/75 border border-slate-700/75 text-[11px] font-semibold">
                      <span className="inline-flex items-center gap-1.5 text-emerald-200 whitespace-nowrap">
                        <span className="w-2.5 h-2.5 rounded-sm bg-[#10B981] shrink-0" />
                        <span>{t.bestMoveArrowLegend}</span>
                        {arrowBundle.bestSan && (
                          <span className="font-mono text-white" dir="ltr">
                            {arrowBundle.bestSan}
                          </span>
                        )}
                      </span>
                      {arrowBundle.altArrow && (
                        <span className="inline-flex items-center gap-1.5 text-blue-200 whitespace-nowrap">
                          <span className="w-2.5 h-2.5 rounded-sm bg-[#3B82F6] shrink-0" />
                          <span>{t.alternativeMoveArrowLegend}</span>
                          {arrowBundle.altSan && (
                            <span className="font-mono text-white" dir="ltr">
                              {arrowBundle.altSan}
                            </span>
                          )}
                        </span>
                      )}
                    </div>
                  )}
                </div>
              </div>
            }
            onMoveAttempt={(f, to, promo) => handleMoveAttempt(f, to, promo)}
          />
        </div>

        {/* Right Side: Status + Stockfish 19 + Detailed Explanation + Variations Explorer */}
        <div className="lg:col-span-5 space-y-4">
          {/* Status Card */}
          <div className="border border-slate-500/40 bg-[#0F1522]/85 backdrop-blur-sm rounded-xl p-3.5 sm:p-4 shadow-lg space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2 pb-2 border-b border-slate-600/45">
              <div className="flex items-center gap-2">
                <span
                  className={`w-3 h-3 rounded-full border ${
                    turnSide === 'w'
                      ? 'bg-white border-slate-300'
                      : 'bg-slate-900 border-slate-400'
                  }`}
                />
                <span className="text-xs sm:text-sm font-bold text-white">
                  {turnSide === 'w' ? t.puzzlesTurnWhite : t.puzzlesTurnBlack}
                </span>
              </div>
              <span className="px-2.5 py-0.5 text-xs font-semibold rounded-md bg-slate-900/80 text-cyan-200 border border-slate-500/55">
                {t.puzzlesThemeLabels[activePuzzle.theme]}
              </span>
            </div>

            {status === 'prompt' && (
              <div className="p-3 rounded-lg bg-slate-900/65 border border-slate-600/45 text-xs sm:text-sm text-slate-100">
                {t.puzzlesStatusPrompt}
              </div>
            )}

            {status === 'opponentReply' && (
              <div className="p-3 rounded-lg bg-cyan-500/15 border border-cyan-400/55 text-xs sm:text-sm font-semibold text-cyan-100">
                {t.puzzlesStatusOpponentReply}
              </div>
            )}

            {status === 'continue' && (
              <div className="p-3 rounded-lg bg-emerald-500/15 border border-emerald-400/55 text-xs sm:text-sm font-semibold text-emerald-100">
                {t.puzzlesStatusCorrectContinue}
              </div>
            )}

            {status === 'wrong' && (
              <div className="p-3 rounded-lg bg-rose-500/15 border border-rose-400/65 flex items-center gap-2 text-xs sm:text-sm font-semibold text-rose-100">
                <XCircle className="w-4 h-4 text-rose-400 shrink-0" />
                <span>{t.puzzlesStatusWrong}</span>
              </div>
            )}

            {status === 'solved' && (
              <div className="p-3.5 rounded-lg bg-emerald-500/20 border border-emerald-400/70 space-y-2.5">
                <div className="flex items-center gap-2 text-emerald-100 font-bold text-xs sm:text-sm">
                  <CheckCircle2 className="w-4 h-4 text-emerald-300 shrink-0" />
                  <span>{t.puzzlesStatusSolved}</span>
                </div>
                <div className="flex flex-wrap items-center gap-2">
                  <button
                    type="button"
                    onClick={handleNext}
                    className="min-h-[38px] inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-bold rounded-md bg-cyan-400 hover:bg-cyan-300 text-slate-950 transition-colors"
                  >
                    <span>{t.puzzlesNextBtn}</span>
                    {isRtl ? (
                      <ChevronLeft className="w-3.5 h-3.5" />
                    ) : (
                      <ChevronRight className="w-3.5 h-3.5" />
                    )}
                  </button>
                  <button
                    type="button"
                    onClick={handleRandom}
                    className="min-h-[38px] inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-bold rounded-md bg-slate-900/80 hover:bg-slate-800 text-white border border-slate-500/70 transition-colors"
                  >
                    <Shuffle className="w-3.5 h-3.5" />
                    <span>{t.puzzlesRandomBtn}</span>
                  </button>
                </div>
              </div>
            )}

            {hintSquares && (
              <div className="p-3 rounded-lg bg-amber-500/15 border border-amber-400/60 flex items-center justify-between gap-2 text-xs sm:text-sm text-amber-100">
                <div className="flex items-center gap-2">
                  <Lightbulb className="w-4 h-4 text-amber-300 shrink-0" />
                  <span className="font-semibold">
                    {t.puzzlesHintActiveLabel(hintSquares.from, hintSquares.to)}
                  </span>
                </div>
                <span
                  className="font-mono font-bold text-xs px-2 py-0.5 rounded bg-slate-950/75 border border-amber-400/40"
                  dir="ltr"
                >
                  {hintSquares.from} → {hintSquares.to}
                </span>
              </div>
            )}
          </div>

          {/* Detailed Written Strategic & Tactical Explanation */}
          <div className="border border-slate-500/40 bg-[#0F1522]/85 backdrop-blur-sm rounded-xl p-3.5 sm:p-4 shadow-lg space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2 pb-2 border-b border-slate-600/45">
              <h3 className="text-sm sm:text-base font-bold text-white flex items-center gap-2">
                <BookOpen className="w-4 h-4 text-cyan-300 shrink-0" />
                <span>{t.puzzlesExplanationTitle}</span>
              </h3>
              <button
                type="button"
                onClick={() => setShowSolutionSteps((prev) => !prev)}
                className="min-h-[36px] inline-flex items-center gap-1.5 px-2.5 py-1 text-xs font-bold rounded-md bg-slate-900/80 hover:bg-slate-800 text-cyan-200 border border-cyan-400/50 whitespace-nowrap transition-colors"
              >
                {showSolutionSteps ? (
                  <>
                    <ChevronUp className="w-3.5 h-3.5 shrink-0" />
                    <span>{t.puzzlesHidePlanBtn}</span>
                  </>
                ) : (
                  <>
                    <ChevronDown className="w-3.5 h-3.5 shrink-0" />
                    <span>{t.puzzlesRevealPlanBtn}</span>
                  </>
                )}
              </button>
            </div>

            <div className="p-2.5 rounded-lg bg-cyan-500/10 border border-cyan-400/40">
              <div className="text-xs sm:text-sm font-bold text-cyan-100">
                {explanation.motifHeading}
              </div>
            </div>

            <div className="space-y-2.5 text-xs sm:text-sm leading-relaxed">
              <div className="p-3 rounded-lg bg-slate-900/65 border border-slate-600/45 space-y-1">
                <div className="text-[11px] font-bold text-cyan-300 uppercase tracking-wide">
                  {t.puzzlesStrategicIdeaLabel}
                </div>
                <p className="text-slate-100">{explanation.strategicIdea}</p>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                <div className="p-3 rounded-lg bg-slate-900/65 border border-slate-600/45 space-y-1">
                  <div className="text-[11px] font-bold text-amber-300 flex items-center gap-1">
                    <Sparkles className="w-3.5 h-3.5 shrink-0" />
                    <span>{t.puzzlesPrincipleLabel}</span>
                  </div>
                  <p className="text-slate-200 text-xs">{explanation.keyPrinciple}</p>
                </div>

                <div className="p-3 rounded-lg bg-slate-900/65 border border-slate-600/45 space-y-1">
                  <div className="text-[11px] font-bold text-rose-300">
                    {t.puzzlesCounterplayLabel}
                  </div>
                  <p className="text-slate-200 text-xs">{explanation.counterplayNote}</p>
                </div>
              </div>

              {showSolutionSteps && explanation.steps.length > 0 && (
                <div className="p-3 rounded-lg bg-emerald-500/10 border border-emerald-400/45 space-y-2">
                  <div className="text-xs font-bold text-emerald-200">
                    {t.puzzlesSolutionPlanLabel}
                  </div>
                  <ol className="space-y-1.5">
                    {explanation.steps.map((step) => (
                      <li
                        key={step.ply}
                        className="flex items-start gap-2 text-xs text-slate-100 bg-slate-950/55 rounded-md px-2.5 py-2 border border-slate-700/60"
                      >
                        <span
                          className="font-mono font-bold text-emerald-300 shrink-0 tabular-nums"
                          dir="ltr"
                        >
                          {step.ply}. {step.san}
                        </span>
                        <span className="leading-relaxed">{step.note}</span>
                      </li>
                    ))}
                  </ol>
                </div>
              )}
            </div>
          </div>

          {/* Comprehensive Stockfish 19 MultiPV & All Move Variations */}
          <div className="border border-slate-500/40 bg-[#0F1522]/85 backdrop-blur-sm rounded-xl p-3.5 sm:p-4 shadow-lg space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2 pb-2 border-b border-slate-600/45">
              <div>
                <h3 className="text-sm sm:text-base font-bold text-white flex items-center gap-2">
                  <Cpu className="w-4 h-4 text-emerald-300 shrink-0" />
                  <span>{t.puzzlesEngineTitle}</span>
                </h3>
                <div className="text-[11px] font-mono text-slate-300 mt-0.5 tabular-nums">
                  {analysisResult?.engineName ? `${analysisResult.engineName} · ` : ''}
                  {analysisResult?.engineProfile === 'full'
                    ? 'Full NNUE'
                    : analysisResult?.engineProfile === 'lite'
                    ? 'Lite WASM'
                    : engineProfile === 'full'
                    ? 'Full NNUE'
                    : 'Lite WASM'}
                  {analysisResult?.depthReached ? ` · d${analysisResult.depthReached}` : ''}
                  {analysisResult?.nps
                    ? ` · ${Math.round(analysisResult.nps / 1000).toLocaleString()} kN/s`
                    : ''}
                </div>
              </div>

              <button
                type="button"
                onClick={() =>
                  void runStockfishAnalysis(boardFen, engineDepth, engineLinesCount, engineProfile)
                }
                disabled={isAnalyzing}
                className="min-h-[38px] inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-bold rounded-md bg-emerald-400 hover:bg-emerald-300 text-slate-950 disabled:opacity-60 whitespace-nowrap transition-colors"
              >
                <GitBranch className="w-3.5 h-3.5 shrink-0" />
                <span>{isAnalyzing ? t.puzzlesEngineAnalyzing : t.puzzlesEngineAnalyzeBtn}</span>
              </button>
            </div>

            {/* Engine Profile, Depth & MultiPV Controls */}
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex flex-wrap items-center gap-1.5">
                <button
                  type="button"
                  onClick={() => setEngineProfile('full')}
                  className={`min-h-[36px] px-2.5 py-1 text-xs font-bold rounded-md border whitespace-nowrap transition-colors ${
                    engineProfile === 'full'
                      ? 'bg-emerald-400 text-slate-950 border-emerald-300'
                      : 'bg-slate-900/75 text-slate-200 border-slate-500/55 hover:bg-slate-800'
                  }`}
                >
                  {t.puzzlesEngineProfileFull}
                </button>
                <button
                  type="button"
                  onClick={() => setEngineProfile('lite')}
                  className={`min-h-[36px] px-2.5 py-1 text-xs font-bold rounded-md border whitespace-nowrap transition-colors ${
                    engineProfile === 'lite'
                      ? 'bg-cyan-400 text-slate-950 border-cyan-300'
                      : 'bg-slate-900/75 text-slate-200 border-slate-500/55 hover:bg-slate-800'
                  }`}
                >
                  {t.puzzlesEngineProfileLite}
                </button>
              </div>

              <div className="flex flex-wrap items-center gap-2 text-xs">
                <label className="flex items-center gap-1.5 text-slate-200 font-semibold">
                  <span>{t.puzzlesEngineDepthLabel}</span>
                  <select
                    value={engineDepth}
                    onChange={(e) => setEngineDepth(Number(e.target.value))}
                    className="min-h-[36px] px-2 py-1 text-xs font-mono font-bold text-white bg-slate-900 border border-slate-500/60 rounded-md focus:outline-none focus:border-cyan-400"
                  >
                    {DEPTH_OPTIONS.map((d) => (
                      <option key={d} value={d}>
                        {d}
                      </option>
                    ))}
                  </select>
                </label>

                <label className="flex items-center gap-1.5 text-slate-200 font-semibold">
                  <span>{t.puzzlesEngineLinesLabel}</span>
                  <select
                    value={engineLinesCount}
                    onChange={(e) => setEngineLinesCount(Number(e.target.value))}
                    className="min-h-[36px] px-2 py-1 text-xs font-mono font-bold text-white bg-slate-900 border border-slate-500/60 rounded-md focus:outline-none focus:border-cyan-400"
                  >
                    {MULTIPV_OPTIONS.map((n) => (
                      <option key={n} value={n}>
                        {n}
                      </option>
                    ))}
                  </select>
                </label>
              </div>
            </div>

            {analysisError && (
              <div className="p-2.5 rounded-lg bg-rose-500/15 border border-rose-400/60 text-xs text-rose-100">
                {analysisError}
              </div>
            )}

            {/* Variations Explorer */}
            <div className="space-y-2 pt-1">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h4 className="text-xs sm:text-sm font-bold text-slate-100">
                  {t.puzzlesVariationsTitle}
                </h4>
                {variationRows.length > 0 && (
                  <span className="text-[11px] text-slate-300 tabular-nums">
                    {t.puzzlesVariationsSubtitle(variationRows.length, legalMovesCount)}
                  </span>
                )}
              </div>

              {variationRows.length === 0 ? (
                <div className="p-3 rounded-lg bg-slate-900/65 border border-slate-600/45 text-xs text-slate-300">
                  {isAnalyzing ? t.puzzlesEngineAnalyzing : t.puzzlesVariationsEmpty}
                </div>
              ) : (
                <div className="space-y-2 max-h-[360px] overflow-y-auto pr-1">
                  {variationRows.map((row) => (
                    <div
                      key={`${row.line.multipv}-${row.line.pvUci[0] ?? row.lineIdx}`}
                      className="p-2.5 rounded-lg bg-slate-900/75 border border-slate-600/50 space-y-2"
                    >
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <div className="flex items-center gap-2">
                          <span
                            className="px-2 py-0.5 text-xs font-mono font-bold rounded bg-slate-950 text-white border border-slate-500/60 tabular-nums"
                            dir="ltr"
                          >
                            #{row.line.multipv} · {row.scoreText}
                          </span>
                          <span
                            className={`px-2 py-0.5 text-[11px] font-bold rounded border ${row.qualityClass}`}
                          >
                            {row.qualityLabel}
                          </span>
                        </div>
                        <span className="text-[11px] font-mono text-slate-400 tabular-nums" dir="ltr">
                          d{row.line.depth}
                        </span>
                      </div>

                      <div className="flex flex-wrap items-center gap-1" dir="ltr">
                        {row.nodes.map((node) => {
                          const isSelectedNode =
                            previewState?.lineIndex === row.lineIdx &&
                            previewState?.plyIndex === node.plyIndex;
                          return (
                            <button
                              key={`${row.lineIdx}-${node.plyIndex}-${node.uci}`}
                              type="button"
                              onClick={() => handleSelectPreviewNode(row.lineIdx, node)}
                              className={`px-2 py-1 text-xs font-mono font-semibold rounded border transition-colors ${
                                isSelectedNode
                                  ? 'bg-cyan-400 text-slate-950 border-cyan-300'
                                  : node.plyIndex === 0
                                  ? 'bg-slate-800 hover:bg-slate-700 text-emerald-200 border-emerald-400/45'
                                  : 'bg-slate-950/80 hover:bg-slate-800 text-slate-200 border-slate-600/60'
                              }`}
                            >
                              {node.label}
                            </button>
                          );
                        })}
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>
        </div>
      </div>
    </section>
  );
};
