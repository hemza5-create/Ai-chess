import React, { useEffect, useMemo, useState } from 'react';
import { Chess } from 'chess.js';
import type { Square } from 'chess.js';
import { motion, useReducedMotion } from 'motion/react';
import {
  RotateCcw,
  ArrowUpDown,
  Undo2,
  Navigation,
  RefreshCw,
  Edit3,
  Timer,
  Play,
  Sparkles,
  Maximize2,
  Minimize2,
} from 'lucide-react';
import { ChessPieceSvg, type PieceCode } from './ChessPieces.tsx';
import { DualChessClock, useSystemDualChessClock } from './DualChessClock.tsx';
import { useLanguage } from '../i18n/LanguageContext.tsx';
import { resolveBoardWinPercentages } from '../engine/localStockfishEngine.ts';
import type { BoardOrientation, StockfishAnalysisResult } from '../types/chess.ts';

interface DigitalBoardProps {
  fen: string;
  orientation: BoardOrientation;
  lastMove: {
    from: string;
    to: string;
    source?: 'manual' | 'engine';
    detectedAt?: number;
  } | null;
  analysis: StockfishAnalysisResult | null;
  isAnalyzing: boolean;
  onManualMove: (from: string, to: string, promotion?: string) => void;
  onApplyBestMove?: (uci: string) => void;
  onFlipOrientation: () => void;
  onUndoMove: () => void;
  onResetBoard: () => void;
  onToggleTurn: () => void;
  onApplyFen: (nextFen: string) => boolean;
  canUndo: boolean;
}

const FILES = ['a', 'b', 'c', 'd', 'e', 'f', 'g', 'h'];
const RANKS = ['8', '7', '6', '5', '4', '3', '2', '1'];

function squareCenterPercent(
  sq: string,
  orientation: BoardOrientation
): { x: number; y: number } | null {
  if (!sq || sq.length < 2) return null;
  const f = FILES.indexOf(sq[0]);
  const r = RANKS.indexOf(sq[1]);
  if (f < 0 || r < 0) return null;
  const col = orientation === 'white' ? f : 7 - f;
  const row = orientation === 'white' ? r : 7 - r;
  return {
    x: (col + 0.5) * 12.5,
    y: (row + 0.5) * 12.5,
  };
}

function buildArrowPolygon(
  from: { x: number; y: number },
  to: { x: number; y: number },
  shaftHalfWidth = 1.25,
  headHalfWidth = 3.1,
  headLength = 4.4,
  startTrim = 2.2,
  endTrim = 1.6
): { points: string; tip: { x: number; y: number } } | null {
  const dx = to.x - from.x;
  const dy = to.y - from.y;
  const dist = Math.hypot(dx, dy);
  if (dist < 4) return null;

  const ux = dx / dist;
  const uy = dy / dist;
  const nx = -uy;
  const ny = ux;

  const sx = from.x + ux * startTrim;
  const sy = from.y + uy * startTrim;
  const tipX = to.x - ux * endTrim;
  const tipY = to.y - uy * endTrim;
  const baseX = tipX - ux * headLength;
  const baseY = tipY - uy * headLength;

  const p1 = `${(sx + nx * shaftHalfWidth).toFixed(2)},${(sy + ny * shaftHalfWidth).toFixed(2)}`;
  const p2 = `${(baseX + nx * shaftHalfWidth).toFixed(2)},${(baseY + ny * shaftHalfWidth).toFixed(2)}`;
  const p3 = `${(baseX + nx * headHalfWidth).toFixed(2)},${(baseY + ny * headHalfWidth).toFixed(2)}`;
  const p4 = `${tipX.toFixed(2)},${tipY.toFixed(2)}`;
  const p5 = `${(baseX - nx * headHalfWidth).toFixed(2)},${(baseY - ny * headHalfWidth).toFixed(2)}`;
  const p6 = `${(baseX - nx * shaftHalfWidth).toFixed(2)},${(baseY - ny * shaftHalfWidth).toFixed(2)}`;
  const p7 = `${(sx - nx * shaftHalfWidth).toFixed(2)},${(sy - ny * shaftHalfWidth).toFixed(2)}`;

  return {
    points: `${p1} ${p2} ${p3} ${p4} ${p5} ${p6} ${p7}`,
    tip: { x: tipX, y: tipY },
  };
}

export const DigitalBoard: React.FC<DigitalBoardProps> = ({
  fen,
  orientation,
  lastMove,
  analysis,
  isAnalyzing,
  onManualMove,
  onApplyBestMove,
  onFlipOrientation,
  onUndoMove,
  onResetBoard,
  onToggleTurn,
  onApplyFen,
  canUndo,
}) => {
  const { language, t } = useLanguage();
  const [selectedSquare, setSelectedSquare] = useState<string | null>(null);
  const [showBestArrow, setShowBestArrow] = useState<boolean>(true);
  const [clockEnabled, setClockEnabled] = useState<boolean>(false);
  const [isFullscreenBoard, setIsFullscreenBoard] = useState<boolean>(false);
  const [editingFen, setEditingFen] = useState<boolean>(false);
  const [fenDraft, setFenDraft] = useState<string>(fen);
  const [fenError, setFenError] = useState<string | null>(null);
  const prefersReducedMotion = useReducedMotion();

  useEffect(() => {
    setSelectedSquare(null);
    setFenDraft(fen);
    setFenError(null);
  }, [fen]);

  useEffect(() => {
    if (!isFullscreenBoard) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setIsFullscreenBoard(false);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [isFullscreenBoard]);

  const { boardGrid, legalTargets, turn, checkSquare, promotionMoves, isGameOver } = useMemo(() => {
    const chess = new Chess(fen);
    const grid = chess.board();
    const targets = new Set<string>();
    const promos = new Set<string>();
    if (selectedSquare) {
      try {
        const moves = chess.moves({ square: selectedSquare as Square, verbose: true });
        for (const m of moves) {
          targets.add(m.to);
          if (m.promotion) promos.add(m.to);
        }
      } catch {
        // Ignore invalid square selection after FEN changes
      }
    }

    let kingCheckSq: string | null = null;
    if (chess.inCheck()) {
      const currentTurn = chess.turn();
      for (let r = 0; r < 8; r++) {
        for (let c = 0; c < 8; c++) {
          const cell = grid[r][c];
          if (cell && cell.type === 'k' && cell.color === currentTurn) {
            kingCheckSq = `${FILES[c]}${RANKS[r]}`;
          }
        }
      }
    }

    return {
      boardGrid: grid,
      legalTargets: targets,
      turn: chess.turn(),
      checkSquare: kingCheckSq,
      promotionMoves: promos,
      isGameOver: chess.isGameOver(),
    };
  }, [fen, selectedSquare]);

  const chessClock = useSystemDualChessClock({
    turn,
    positionKey: fen,
    isGameOver,
    defaultPresetId: '5+0',
    autoStartOnMove: clockEnabled,
  });

  useEffect(() => {
    if (!clockEnabled && chessClock.isRunning) {
      chessClock.pauseClock();
    }
  }, [clockEnabled, chessClock]);

  const handleSquareClick = (sqName: string, hasOwnPiece: boolean) => {
    if (selectedSquare && legalTargets.has(sqName)) {
      const promo = promotionMoves.has(sqName) ? 'q' : undefined;
      onManualMove(selectedSquare, sqName, promo);
      setSelectedSquare(null);
      return;
    }
    if (selectedSquare === sqName) {
      setSelectedSquare(null);
      return;
    }
    if (hasOwnPiece) {
      setSelectedSquare(sqName);
    } else {
      setSelectedSquare(null);
    }
  };

  const winPercentages = useMemo(
    () => resolveBoardWinPercentages(fen, analysis?.winProbabilityWhite ?? 50),
    [analysis?.winProbabilityWhite, fen]
  );
  const whiteBarPct = winPercentages.whitePct;
  const bestArrow = useMemo(() => {
    if (!showBestArrow || !analysis?.bestMove || analysis.bestMove.length < 4) return null;
    const from = squareCenterPercent(analysis.bestMove.slice(0, 2), orientation);
    const to = squareCenterPercent(analysis.bestMove.slice(2, 4), orientation);
    if (!from || !to) return null;
    const poly = buildArrowPolygon(from, to, 1.25, 3.1, 4.4, 2.0, 1.5);
    if (!poly) return null;
    return { from, to, ...poly, moveKey: analysis.bestMove, san: analysis.bestMoveSan };
  }, [showBestArrow, analysis?.bestMove, analysis?.bestMoveSan, orientation]);

  const ponderArrow = useMemo(() => {
    if (!showBestArrow || !analysis?.ponder || analysis.ponder.length < 4) return null;
    const from = squareCenterPercent(analysis.ponder.slice(0, 2), orientation);
    const to = squareCenterPercent(analysis.ponder.slice(2, 4), orientation);
    if (!from || !to) return null;
    const poly = buildArrowPolygon(from, to, 0.7, 2.0, 3.2, 2.4, 2.0);
    if (!poly) return null;
    return { from, to, ...poly };
  }, [showBestArrow, analysis?.ponder, orientation]);

  const orderedFiles = useMemo(
    () => (orientation === 'white' ? FILES : [...FILES].reverse()),
    [orientation]
  );
  const orderedRanks = useMemo(
    () => (orientation === 'white' ? RANKS : [...RANKS].reverse()),
    [orientation]
  );

  const fullscreenLabel = isFullscreenBoard
    ? language === 'ar'
      ? 'تصغير الرقعة'
      : language === 'fr'
      ? 'Réduire'
      : language === 'ru'
      ? 'Обычный вид'
      : language === 'zh'
      ? '退出全屏'
      : 'Exit Fullscreen'
    : language === 'ar'
    ? 'ملء الشاشة'
    : language === 'fr'
    ? 'Plein écran'
    : language === 'ru'
    ? 'На весь экран'
    : language === 'zh'
    ? '全屏棋盘'
    : 'Fullscreen';

  const handleBoardFrameClick = (e: React.MouseEvent<HTMLDivElement>) => {
    const target = e.target as HTMLElement | null;
    if (target?.closest('[data-chess-square="true"], [data-board-fullscreen-btn="true"]')) {
      return;
    }
    setIsFullscreenBoard((v) => !v);
  };

  const handleBoardDoubleClick = () => {
    setSelectedSquare(null);
    setIsFullscreenBoard((v) => !v);
  };

  const boardFrameHint =
    language === 'ar'
      ? 'اضغط على الإطار أو انقر نقراً مزدوجاً على الرقعة للتكبير/التصغير'
      : language === 'fr'
      ? 'Cliquez sur le cadre ou double-cliquez sur le plateau'
      : language === 'ru'
      ? 'Нажмите на рамку или дважды по доске'
      : language === 'zh'
      ? '点击边框或双击棋盘切换全屏'
      : 'Click frame or double-click board to toggle fullscreen';

  const boardSectionClasses = isFullscreenBoard
    ? 'fixed inset-0 z-50 h-[100dvh] w-screen flex flex-col bg-[#070B12]/97 backdrop-blur-lg p-1.5 sm:p-3 overflow-hidden'
    : 'flex flex-col border border-slate-400/40 bg-[#0F1522]/25 backdrop-blur-sm rounded-xl overflow-hidden shadow-lg';

  const boardSizeWrapperClasses = isFullscreenBoard
    ? 'w-[min(calc(100cqw_-_2.25rem),calc(100cqh_-_5.5rem))] sm:w-[min(calc(100cqw_-_3.375rem),calc(100cqh_-_5.5rem))] shrink-0 select-none'
    : 'flex-1 w-full max-w-[min(95vw,84dvh)] lg:max-w-[min(100%,84dvh)] select-none';

  const topPlayerSide: 'w' | 'b' = orientation === 'white' ? 'b' : 'w';
  const bottomPlayerSide: 'w' | 'b' = orientation === 'white' ? 'w' : 'b';

  const renderAnalyzerPlayerStrip = (side: 'w' | 'b') => {
    const label = side === 'w' ? t.whiteName : t.blackName;
    const pct = side === 'w' ? winPercentages.whitePct : winPercentages.blackPct;
    const pctLabel = side === 'w' ? winPercentages.whiteLabel : winPercentages.blackLabel;
    const isActive = turn === side;
    return (
      <div
        className={`w-full flex items-center justify-between gap-2 px-3 ${
          isFullscreenBoard ? 'h-8' : 'py-1.5'
        } rounded-lg border transition-colors ${
          isActive
            ? 'border-cyan-400/55 bg-slate-900/85'
            : 'border-slate-700/65 bg-[#0A101B]/75'
        }`}
      >
        <div className="flex items-center gap-2 min-w-0">
          <span
            className={`w-3 h-3 rounded-sm border shrink-0 ${
              side === 'w' ? 'bg-slate-100 border-slate-300' : 'bg-slate-900 border-slate-400'
            }`}
          />
          <span className="text-xs sm:text-sm font-bold text-white truncate">{label}</span>
          <span
            dir="ltr"
            title="Stockfish Win %"
            className={`inline-flex items-center px-1.5 py-0.5 rounded text-[11px] sm:text-xs font-mono font-bold tabular-nums border shrink-0 ${
              pct >= 55
                ? 'bg-emerald-500/20 text-emerald-200 border-emerald-400/55'
                : pct <= 45
                ? 'bg-rose-500/15 text-rose-200 border-rose-400/45'
                : 'bg-slate-800/90 text-cyan-200 border-slate-600/70'
            }`}
          >
            {pctLabel}
          </span>
        </div>
        {isActive && (
          <span
            className="w-2 h-2 rounded-full bg-cyan-400 shrink-0 shadow-[0_0_8px_rgba(34,211,238,0.85)]"
            aria-label={`${t.turnPrefix} ${label}`}
          />
        )}
      </div>
    );
  };

  return (
    <section
      className={boardSectionClasses}
      role={isFullscreenBoard ? 'dialog' : undefined}
      aria-modal={isFullscreenBoard ? true : undefined}
      aria-label={t.syncBoardTitle}
    >
      {/* Header strip */}
      <div
        className={`flex flex-wrap items-center justify-between gap-2 px-3 sm:px-4 ${
          isFullscreenBoard ? 'py-2' : 'py-2.5 sm:py-3.5'
        } border-b border-slate-400/35 bg-[#0B0E14]/40 shrink-0`}
      >
        <div className="flex flex-wrap items-center gap-1.5 sm:gap-2 min-w-0">
          <h2 className="text-sm sm:text-base font-bold text-white whitespace-nowrap">
            {t.syncBoardTitle}
          </h2>
          <span className="text-slate-400" aria-hidden="true">
            ·
          </span>
          <button
            type="button"
            onClick={onToggleTurn}
            title={t.toggleTurnTooltip}
            className="inline-flex items-center gap-1 text-[11px] sm:text-sm font-semibold text-cyan-200 hover:text-white truncate rounded-md px-2 py-1 sm:px-2.5 bg-cyan-500/20 border border-cyan-400/50 transition-colors cursor-pointer"
          >
            <RefreshCw className="w-3 h-3 sm:w-3.5 sm:h-3.5 shrink-0" />
            <span>
              {t.turnPrefix} {turn === 'w' ? t.whiteName : t.blackName}
            </span>
          </button>
          {analysis && (
            <span className="text-xs sm:text-sm font-mono font-bold text-slate-100 truncate" dir="ltr">
              {analysis.evaluationLabel}
            </span>
          )}
        </div>

        <div className="flex flex-wrap items-center gap-1 sm:gap-1.5 shrink-0">
          <button
            type="button"
            onClick={() => setClockEnabled((v) => !v)}
            aria-pressed={clockEnabled}
            title={t.timerTooltip}
            className={`inline-flex items-center gap-1 px-2 py-1 sm:px-2.5 sm:py-1.5 text-[11px] sm:text-sm font-semibold rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
              clockEnabled
                ? 'bg-cyan-500/25 text-cyan-100 border border-cyan-400/60'
                : 'text-white bg-slate-900/35 hover:bg-slate-800/65 border border-slate-400/45'
            }`}
          >
            <Timer className="w-3.5 h-3.5 sm:w-4 sm:h-4" />
            <span>{t.timerBtn}</span>
          </button>
          <button
            type="button"
            onClick={() => setShowBestArrow((v) => !v)}
            title={t.arrowTooltip}
            className={`inline-flex items-center gap-1 px-2 py-1 sm:px-2.5 sm:py-1.5 text-[11px] sm:text-sm font-semibold rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
              showBestArrow
                ? 'bg-emerald-500/25 text-emerald-100 border border-emerald-400/60'
                : 'text-white bg-slate-900/35 hover:bg-slate-800/65 border border-slate-400/45'
            }`}
          >
            <Navigation className="w-3.5 h-3.5 sm:w-4 sm:h-4" />
            <span>{t.arrowBtn}</span>
          </button>
          <button
            type="button"
            onClick={onFlipOrientation}
            title={t.flipTooltip}
            className="inline-flex items-center gap-1 px-2 py-1 sm:px-2.5 sm:py-1.5 text-[11px] sm:text-sm font-semibold text-white bg-slate-900/35 hover:bg-slate-800/65 border border-slate-400/45 rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          >
            <ArrowUpDown className="w-3.5 h-3.5 sm:w-4 sm:h-4" />
            <span>{t.flipBtn}</span>
          </button>
          <button
            type="button"
            onClick={onUndoMove}
            disabled={!canUndo}
            title={t.undoTooltip}
            className="inline-flex items-center gap-1 px-2 py-1 sm:px-2.5 sm:py-1.5 text-[11px] sm:text-sm font-semibold text-white bg-slate-900/35 hover:bg-slate-800/65 border border-slate-400/45 disabled:opacity-40 disabled:pointer-events-none rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          >
            <Undo2 className="w-3.5 h-3.5 sm:w-4 sm:h-4" />
            <span>{t.undoBtn}</span>
          </button>
          <button
            type="button"
            onClick={() => {
              onResetBoard();
              chessClock.resetClock();
            }}
            title={t.resetTooltip}
            className="inline-flex items-center gap-1 px-2 py-1 sm:px-2.5 sm:py-1.5 text-[11px] sm:text-sm font-semibold text-white bg-slate-900/35 hover:bg-slate-800/65 border border-slate-400/45 rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          >
            <RotateCcw className="w-3.5 h-3.5 sm:w-4 sm:h-4" />
            <span>{t.resetBtn}</span>
          </button>
          <button
            type="button"
            onClick={() => setIsFullscreenBoard((v) => !v)}
            aria-pressed={isFullscreenBoard}
            title={fullscreenLabel}
            className={`inline-flex items-center gap-1 px-2 py-1 sm:px-2.5 sm:py-1.5 text-[11px] sm:text-sm font-semibold rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
              isFullscreenBoard
                ? 'bg-amber-400 text-slate-950 border border-amber-300 font-bold'
                : 'text-cyan-100 bg-cyan-500/20 hover:bg-cyan-500/35 border border-cyan-400/55'
            }`}
          >
            {isFullscreenBoard ? (
              <Minimize2 className="w-3.5 h-3.5 sm:w-4 sm:h-4" />
            ) : (
              <Maximize2 className="w-3.5 h-3.5 sm:w-4 sm:h-4" />
            )}
            <span>{fullscreenLabel}</span>
          </button>
        </div>
      </div>

      {/* Prominent Suggested Best Move HUD Banner */}
      <div className="px-3 sm:px-4 py-2.5 border-b border-emerald-400/35 bg-gradient-to-r from-emerald-950/55 via-[#091916]/60 to-[#0B121E]/65 flex flex-wrap items-center justify-between gap-2.5 shrink-0">
        <div className="flex items-center gap-2.5 min-w-0">
          <span className="w-8 h-8 rounded-lg bg-emerald-400/20 border border-emerald-400/50 flex items-center justify-center shrink-0">
            <Sparkles className="w-4 h-4 text-emerald-300" />
          </span>
          <div className="min-w-0">
            <div className="text-[11px] sm:text-xs font-semibold text-emerald-200/90">
              {t.bestMoveCardTitle}
            </div>
            {isAnalyzing && !analysis?.bestMove ? (
              <div className="text-xs sm:text-sm font-mono font-bold text-cyan-200 animate-pulse">
                {t.analyzingStockfish}
              </div>
            ) : analysis?.bestMove ? (
              <div className="flex flex-wrap items-center gap-2">
                <span className="text-base sm:text-xl font-mono font-black text-emerald-300 tracking-tight" dir="ltr">
                  {analysis.bestMoveSan || analysis.bestMove}
                </span>
                <span
                  className="px-2 py-0.5 rounded bg-emerald-500/20 border border-emerald-400/45 text-xs sm:text-sm font-mono font-bold text-emerald-100"
                  dir="ltr"
                >
                  {analysis.bestMove.slice(0, 2)} → {analysis.bestMove.slice(2, 4)}
                  {analysis.bestMove.length > 4 ? `=${analysis.bestMove[4].toUpperCase()}` : ''}
                </span>
                <span
                  className="px-2 py-0.5 rounded bg-slate-900/75 border border-slate-600/70 text-[11px] sm:text-xs font-mono font-bold text-white"
                  dir="ltr"
                >
                  {analysis.evaluationLabel}
                </span>
                {analysis.ponder && (
                  <span className="text-[11px] sm:text-xs font-mono text-cyan-200/90" dir="ltr">
                    {t.expectedReplyLabel} {analysis.ponder}
                  </span>
                )}
              </div>
            ) : (
              <div className="text-xs sm:text-sm font-mono text-slate-300">—</div>
            )}
          </div>
        </div>

        {(() => {
          const bestMoveUci = analysis?.bestMove;
          if (!bestMoveUci || bestMoveUci.length < 4) return null;
          return (
            <button
              type="button"
              onClick={() => {
                if (onApplyBestMove) {
                  onApplyBestMove(bestMoveUci);
                } else {
                  const from = bestMoveUci.slice(0, 2);
                  const to = bestMoveUci.slice(2, 4);
                  const promo = bestMoveUci.length > 4 ? bestMoveUci[4] : undefined;
                  onManualMove(from, to, promo);
                }
              }}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 sm:px-3.5 sm:py-2 text-xs sm:text-sm font-bold text-slate-950 bg-emerald-400 hover:bg-emerald-300 rounded-lg transition-colors shadow-sm shrink-0 cursor-pointer"
            >
              <Play className="w-3.5 h-3.5 fill-current" />
              <span>{t.applySuggestedMoveBtn}</span>
            </button>
          );
        })()}
      </div>

      {/* Optional Dual Chess Clock (shown only when toggled on by the user) */}
      {clockEnabled && (
        <DualChessClock
          whiteMs={chessClock.whiteMs}
          blackMs={chessClock.blackMs}
          activeTurn={turn}
          isRunning={chessClock.isRunning}
          orientation={orientation}
          timedOutSide={chessClock.timedOutSide}
          incrementSec={Math.round(chessClock.preset.incrementMs / 1000)}
          soundEnabled={chessClock.soundEnabled}
          onToggleSound={() => chessClock.setSoundEnabled((v) => !v)}
          presetId={chessClock.presetId}
          onSelectPreset={chessClock.selectPreset}
          onToggleRunning={chessClock.toggleRunning}
          onResetClock={() => chessClock.resetClock()}
          compact
          labels={{
            clockSourceLabel: t.clockSourceSystemLabel,
            whiteLabel: t.whiteName,
            blackLabel: t.blackName,
            lowTimeAlertLabel: t.clockLowTimeLabel,
            timeOutLabel: t.clockTimeOutLabel,
            startLabel: t.clockStartLabel,
            pauseLabel: t.clockPauseLabel,
            resetLabel: t.clockResetLabel,
            soundOnTooltip: t.clockSoundOnTooltip,
            soundOffTooltip: t.clockSoundOffTooltip,
          }}
        />
      )}

      {/* Maximum-Size Board + Evaluation Bar (LTR container so chess coordinates stay standard) */}
      <div
        className={
          isFullscreenBoard
            ? 'flex-1 min-h-0 w-full p-1 sm:p-2 flex flex-col items-center justify-center gap-1.5 overflow-hidden [container-type:size]'
            : 'p-2 sm:p-4 flex flex-col items-center justify-center gap-2.5'
        }
      >
        <div className={isFullscreenBoard ? 'max-w-full w-full max-w-[min(95cqw,92dvh)]' : 'w-full'}>
          {renderAnalyzerPlayerStrip(topPlayerSide)}
        </div>
        <div
          dir="ltr"
          className={
            isFullscreenBoard
              ? 'max-w-full max-h-full flex items-stretch justify-center gap-2 sm:gap-3.5'
              : 'w-full flex items-stretch justify-center gap-2 sm:gap-3.5'
          }
        >
        {/* Stockfish Evaluation Bar */}
        <div
          className="w-6 sm:w-9 rounded-md bg-slate-950/45 border border-slate-400/45 relative overflow-hidden flex flex-col justify-between shrink-0"
          aria-label={t.evalBarAria(analysis?.evaluationLabel ?? '0.00')}
        >
          <div
            className="absolute inset-x-0 bottom-0 bg-slate-100/90 transition-transform duration-300 ease-out origin-bottom"
            style={{
              height: '100%',
              transform: `scaleY(${whiteBarPct / 100})`,
            }}
          />
          <span className="relative z-10 text-[10px] sm:text-xs font-mono font-bold text-center pt-1.5 text-slate-100 mix-blend-difference">
            {analysis && analysis.scoreValue < 0 ? analysis.evaluationLabel : ''}
          </span>
          <span className="relative z-10 text-[10px] sm:text-xs font-mono font-bold text-center pb-1.5 text-slate-100 mix-blend-difference">
            {analysis && analysis.scoreValue >= 0 ? analysis.evaluationLabel : '0.0'}
          </span>
        </div>

        {/* 8x8 Chessboard surrounded by rank/file coordinates on all 4 sides */}
        <div className={boardSizeWrapperClasses}>
          <div
            onClick={handleBoardFrameClick}
            title={boardFrameHint}
            className="relative grid grid-cols-[20px_1fr_20px] sm:grid-cols-[26px_1fr_26px] grid-rows-[20px_1fr_20px] sm:grid-rows-[26px_1fr_26px] bg-[#0B101B]/45 backdrop-blur-sm border border-slate-400/45 hover:border-cyan-400/60 transition-colors rounded-xl p-1 shadow-inner cursor-pointer"
          >
            <button
              type="button"
              data-board-fullscreen-btn="true"
              onClick={(e) => {
                e.stopPropagation();
                setIsFullscreenBoard((v) => !v);
              }}
              aria-label={fullscreenLabel}
              title={fullscreenLabel}
              className="absolute top-0.5 right-0.5 z-40 w-5 h-5 sm:w-6 sm:h-6 rounded-md bg-slate-800/95 hover:bg-cyan-400 text-cyan-200 hover:text-slate-950 border border-slate-500/70 flex items-center justify-center shadow transition-colors cursor-pointer"
            >
              {isFullscreenBoard ? (
                <Minimize2 className="w-3 h-3 sm:w-3.5 sm:h-3.5" />
              ) : (
                <Maximize2 className="w-3 h-3 sm:w-3.5 sm:h-3.5" />
              )}
            </button>

            <div aria-hidden="true" />
            <div className="grid grid-cols-8 items-center">
              {orderedFiles.map((file) => (
                <span
                  key={`top-${file}`}
                  className="text-center text-[11px] sm:text-sm font-mono font-bold text-white leading-none"
                >
                  {file}
                </span>
              ))}
            </div>
            <div aria-hidden="true" />

            <div className="grid grid-rows-8 items-center">
              {orderedRanks.map((rank) => (
                <span
                  key={`left-${rank}`}
                  className="text-center text-[11px] sm:text-sm font-mono font-bold text-white leading-none"
                >
                  {rank}
                </span>
              ))}
            </div>

            <div
              onDoubleClick={handleBoardDoubleClick}
              className="relative aspect-square w-full border border-slate-700 rounded-sm overflow-hidden"
            >
              <div className="grid grid-cols-8 grid-rows-8 w-full h-full">
                {Array.from({ length: 64 }).map((_, idx) => {
                  const r = Math.floor(idx / 8);
                  const c = idx % 8;
                  const boardRow = orientation === 'white' ? r : 7 - r;
                  const boardCol = orientation === 'white' ? c : 7 - c;
                  const sqName = `${FILES[boardCol]}${RANKS[boardRow]}`;
                  const isLight = (boardRow + boardCol) % 2 === 0;
                  const cell = boardGrid[boardRow][boardCol];
                  const isLast =
                    lastMove && (lastMove.from === sqName || lastMove.to === sqName);
                  const isSelected = selectedSquare === sqName;
                  const isLegalTarget = legalTargets.has(sqName);
                  const isCheckedKing = checkSquare === sqName;
                  const hasOwnPiece = Boolean(cell && cell.color === turn);

                  let bgClass = isLight ? 'bg-[#ECEFD8]/95' : 'bg-[#548855]/95';
                  if (isLast) {
                    bgClass = isLight ? 'bg-amber-200/95' : 'bg-amber-500/90';
                  }
                  if (isSelected) {
                    bgClass = 'bg-cyan-400/90';
                  }
                  if (isCheckedKing) {
                    bgClass = 'bg-rose-600/90';
                  }

                  const pieceCode = cell
                    ? (`${cell.color}${cell.type.toUpperCase()}` as PieceCode)
                    : null;

                  return (
                    <button
                      key={sqName}
                      type="button"
                      data-chess-square="true"
                      onClick={() => handleSquareClick(sqName, hasOwnPiece)}
                      aria-label={t.squareAria(sqName)}
                      className={`relative flex items-center justify-center p-0.5 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-cyan-400 ${bgClass} ${
                        hasOwnPiece || isLegalTarget ? 'cursor-pointer' : 'cursor-default'
                      }`}
                    >
                      {pieceCode && (
                        <ChessPieceSvg
                          piece={pieceCode}
                          className="w-[88%] h-[88%] pointer-events-none relative z-10"
                        />
                      )}

                      {isLegalTarget && !pieceCode && (
                        <span className="w-3.5 h-3.5 sm:w-4 sm:h-4 rounded-full bg-cyan-900/45 pointer-events-none" />
                      )}
                      {isLegalTarget && pieceCode && (
                        <span className="absolute inset-1 rounded-full border-[3px] border-cyan-500/75 pointer-events-none" />
                      )}
                    </button>
                  );
                })}
              </div>

              {/* Best Move & Ponder Vector Arrow Overlay (above pieces z-30) */}
              {(bestArrow || ponderArrow) && (
                <svg
                  viewBox="0 0 100 100"
                  className="absolute inset-0 w-full h-full pointer-events-none z-30"
                  aria-hidden="true"
                >
                  {ponderArrow && (
                    <polygon
                      points={ponderArrow.points}
                      fill="#06B6D4"
                      fillOpacity="0.35"
                      stroke="#67E8F9"
                      strokeOpacity="0.65"
                      strokeWidth="0.35"
                    />
                  )}

                  {bestArrow && (
                    <motion.g
                      key={bestArrow.moveKey}
                      initial={prefersReducedMotion ? false : { opacity: 0, scale: 0.94 }}
                      animate={{ opacity: 1, scale: 1 }}
                      transition={{ duration: 0.2, ease: [0.16, 1, 0.3, 1] }}
                      style={{ transformOrigin: `${bestArrow.from.x}% ${bestArrow.from.y}%` }}
                    >
                      <circle
                        cx={bestArrow.to.x}
                        cy={bestArrow.to.y}
                        r="4.8"
                        fill="none"
                        stroke="#34D399"
                        strokeOpacity="0.5"
                        strokeWidth="0.7"
                      />
                      <polygon
                        points={bestArrow.points}
                        fill="#10B981"
                        fillOpacity="0.58"
                        stroke="#6EE7B7"
                        strokeOpacity="0.9"
                        strokeWidth="0.5"
                        strokeLinejoin="round"
                      />
                    </motion.g>
                  )}
                </svg>
              )}
            </div>

            <div className="grid grid-rows-8 items-center">
              {orderedRanks.map((rank) => (
                <span
                  key={`right-${rank}`}
                  className="text-center text-[11px] sm:text-sm font-mono font-bold text-white leading-none"
                >
                  {rank}
                </span>
              ))}
            </div>

            <div aria-hidden="true" />
            <div className="grid grid-cols-8 items-center">
              {orderedFiles.map((file) => (
                <span
                  key={`bottom-${file}`}
                  className="text-center text-[11px] sm:text-sm font-mono font-bold text-white leading-none"
                >
                  {file}
                </span>
              ))}
            </div>
            <div aria-hidden="true" />
          </div>
        </div>
        </div>
        <div className={isFullscreenBoard ? 'max-w-full w-full max-w-[min(95cqw,92dvh)]' : 'w-full'}>
          {renderAnalyzerPlayerStrip(bottomPlayerSide)}
        </div>
      </div>

      {/* Footer Recommendation & FEN bar */}
      <div
        className={`px-3 sm:px-4 ${
          isFullscreenBoard ? 'py-1.5 sm:py-2' : 'py-2 sm:py-3'
        } border-t border-slate-400/35 bg-[#0A0F1A]/35 space-y-2 shrink-0`}
      >
        <div className="flex flex-wrap items-center justify-between gap-2 sm:gap-3">
          <span className="text-[11px] sm:text-sm font-semibold text-white whitespace-nowrap shrink-0">
            {isAnalyzing ? (
              t.analyzingStockfish
            ) : analysis?.bestMoveSan ? (
              <>
                {t.stockfishRecommendation}{' '}
                <strong className="font-mono text-xs sm:text-base font-bold text-emerald-300" dir="ltr">
                  {analysis.bestMoveSan} ({analysis.bestMove})
                </strong>
              </>
            ) : (
              t.activeFenMatrix
            )}
          </span>
          <div className="flex items-center gap-1.5 sm:gap-2 min-w-0">
            <code
              dir="ltr"
              className="text-[11px] sm:text-sm font-mono font-medium text-white truncate select-all"
              title={fen}
            >
              {fen}
            </code>
            <button
              type="button"
              onClick={() => setEditingFen((v) => !v)}
              title={t.editFenTooltip}
              className="inline-flex items-center gap-1 px-2 py-1 sm:px-2.5 text-[11px] sm:text-sm font-semibold text-white bg-slate-900/40 hover:bg-slate-800/70 border border-slate-400/50 rounded transition-colors shrink-0 cursor-pointer"
            >
              <Edit3 className="w-3 h-3 sm:w-3.5 sm:h-3.5 text-cyan-300" />
              <span>FEN</span>
            </button>
          </div>
        </div>

        {editingFen && (
          <form
            onSubmit={(e) => {
              e.preventDefault();
              const ok = onApplyFen(fenDraft.trim());
              if (ok) {
                setEditingFen(false);
                setFenError(null);
              } else {
                setFenError(t.invalidFenError);
              }
            }}
            className="flex flex-wrap items-center gap-2 pt-2 border-t border-slate-600/60"
          >
            <input
              type="text"
              dir="ltr"
              value={fenDraft}
              onChange={(e) => {
                setFenDraft(e.target.value);
                setFenError(null);
              }}
              placeholder={t.fenPlaceholder}
              className="flex-1 min-w-[180px] bg-[#070A10] border border-slate-500/70 rounded px-3 py-1.5 text-xs sm:text-sm font-mono text-white focus:outline-none focus:border-cyan-400"
            />
            <button
              type="submit"
              className="px-3 py-1.5 text-xs sm:text-sm font-bold bg-cyan-400 hover:bg-cyan-300 text-slate-950 rounded transition-colors shrink-0 cursor-pointer"
            >
              {t.applyFenBtn}
            </button>
            {fenError && <span className="text-xs sm:text-sm font-medium text-rose-300">{fenError}</span>}
          </form>
        )}
      </div>
    </section>
  );
};
