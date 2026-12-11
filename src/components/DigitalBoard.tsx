import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { createPortal } from 'react-dom';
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
  ZoomIn,
  ZoomOut,
} from 'lucide-react';
import { ChessPieceSvg, type PieceCode } from './ChessPieces.tsx';
import { DualChessClock, useSystemDualChessClock } from './DualChessClock.tsx';
import { FittedBoardBox } from './FittedBoardBox.tsx';
import { useLanguage } from '../i18n/LanguageContext.tsx';
import { resolveBoardWinPercentages } from '../engine/localStockfishEngine.ts';
import {
  useFullscreenBodyScrollLock,
  usePersistedBoardFullscreen,
} from '../utils/boardFullscreenState.ts';
import { useFastBoardPointer } from '../utils/useFastBoardPointer.ts';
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
  const [zoomPercent, setZoomPercent] = useState<number>(100);
  const [clockEnabled, setClockEnabled] = useState<boolean>(false);
  const [isFullscreenBoard, setIsFullscreenBoard, toggleFullscreenBoard] =
    usePersistedBoardFullscreen('analyzer');
  const [editingFen, setEditingFen] = useState<boolean>(false);
  const [fenDraft, setFenDraft] = useState<string>(fen);
  const [fenError, setFenError] = useState<string | null>(null);
  const prefersReducedMotion = useReducedMotion();

  useFullscreenBodyScrollLock(isFullscreenBoard);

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
  }, [isFullscreenBoard, setIsFullscreenBoard]);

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

  const commitMove = useCallback(
    (from: string, to: string, promo?: string) => {
      onManualMove(from, to, promo);
    },
    [onManualMove]
  );

  const { boardGridRef, activeDrag, gridPointerProps, handleKeyboardSquareClick } =
    useFastBoardPointer({
      fen,
      orientation,
      selectedSquare,
      setSelectedSquare,
      legalTargets,
      promotionMoves,
      onCommitMove: commitMove,
    });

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
    const poly = buildArrowPolygon(from, to, 1.3, 3.2, 4.5, 2.0, 1.5);
    if (!poly) return null;
    return { from, to, ...poly, moveKey: analysis.bestMove, san: analysis.bestMoveSan };
  }, [showBestArrow, analysis?.bestMove, analysis?.bestMoveSan, orientation]);

  const alternativeArrow = useMemo(() => {
    if (!showBestArrow) return null;
    const bestFour = analysis?.bestMove?.slice(0, 4) ?? '';
    const altUci = analysis?.lines
      ?.slice(1)
      .map((line) => line.pvUci?.[0])
      .find((uci) => uci && uci.length >= 4 && uci.slice(0, 4) !== bestFour);
    if (!altUci) return null;
    const from = squareCenterPercent(altUci.slice(0, 2), orientation);
    const to = squareCenterPercent(altUci.slice(2, 4), orientation);
    if (!from || !to) return null;
    const poly = buildArrowPolygon(from, to, 1.05, 2.7, 4.0, 2.0, 1.5);
    if (!poly) return null;
    return { from, to, ...poly, moveKey: altUci };
  }, [showBestArrow, analysis?.bestMove, analysis?.lines, orientation]);

  const ponderArrow = useMemo(() => {
    if (!showBestArrow || alternativeArrow || !analysis?.ponder || analysis.ponder.length < 4) return null;
    const from = squareCenterPercent(analysis.ponder.slice(0, 2), orientation);
    const to = squareCenterPercent(analysis.ponder.slice(2, 4), orientation);
    if (!from || !to) return null;
    const poly = buildArrowPolygon(from, to, 0.75, 2.1, 3.2, 2.4, 2.0);
    if (!poly) return null;
    return { from, to, ...poly };
  }, [showBestArrow, alternativeArrow, analysis?.ponder, orientation]);

  const orderedFiles = useMemo(
    () => (orientation === 'white' ? FILES : [...FILES].reverse()),
    [orientation]
  );
  const orderedRanks = useMemo(
    () => (orientation === 'white' ? RANKS : [...RANKS].reverse()),
    [orientation]
  );

  const fullscreenLabels: Record<string, { expand: string; collapse: string }> = {
    ar: { expand: 'تكبير الرقعة', collapse: 'تصغير الرقعة' },
    en: { expand: 'Expand Board', collapse: 'Exit Fullscreen' },
    fr: { expand: 'Agrandir', collapse: 'Réduire' },
    ru: { expand: 'На весь экран', collapse: 'Свернуть' },
    zh: { expand: '全屏棋盘', collapse: '退出全屏' },
    pt: { expand: 'Expandir Tabuleiro', collapse: 'Sair da Tela Cheia' },
    hi: { expand: 'बिसात बड़ा करें', collapse: 'पूर्ण स्क्रीन बंद करें' },
    id: { expand: 'Perbesar Papan', collapse: 'Keluar Layar Penuh' },
    es: { expand: 'Ampliar Tablero', collapse: 'Salir de Pantalla Completa' },
    tr: { expand: 'Tahtayı Büyüt', collapse: 'Tam Ekrandan Çık' },
    de: { expand: 'Brett vergrößern', collapse: 'Vollbild beenden' },
    it: { expand: 'Espandi Scacchiera', collapse: 'Esci da Schermo Intero' },
    fa: { expand: 'بزرگ‌نمایی صفحه', collapse: 'خروج از تمام‌صفحه' },
  };
  const activeFullscreenLabels = fullscreenLabels[language] ?? fullscreenLabels.en;
  const fullscreenLabel = isFullscreenBoard
    ? activeFullscreenLabels.collapse
    : activeFullscreenLabels.expand;

  const boardSectionClasses = isFullscreenBoard
    ? 'fixed inset-0 z-[100] w-full h-[100dvh] flex flex-col bg-[#0F172A]/82 backdrop-blur-xl p-0 m-0 overflow-hidden'
    : 'flex flex-col border border-slate-400/40 bg-[#0F1522]/25 backdrop-blur-sm rounded-xl overflow-hidden shadow-lg';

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
          isFullscreenBoard ? 'h-7 sm:h-8' : 'py-1.5'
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

  const bestMoveUci = analysis?.bestMove;

  const fullscreenTopEdgeBar = isFullscreenBoard ? (
    <div className="w-full px-2.5 py-1.5 rounded-t-xl border border-b-0 border-slate-500/45 bg-slate-900/92 backdrop-blur-md flex flex-col gap-1.5 min-w-0">
      <div className="w-full flex flex-wrap items-center justify-between gap-x-2 gap-y-1.5 min-w-0">
        <div className="flex flex-wrap items-center gap-1.5 min-w-0">
          <button
            type="button"
            onClick={onToggleTurn}
            title={t.toggleTurnTooltip}
            className="min-h-[34px] inline-flex items-center gap-1 text-[11px] sm:text-xs font-semibold text-cyan-200 hover:text-white rounded-md px-2 py-0.5 bg-cyan-500/20 border border-cyan-400/50 transition-colors touch-manipulation cursor-pointer whitespace-nowrap shrink-0"
          >
            <RefreshCw className="w-3 h-3 shrink-0" />
            <span>{turn === 'w' ? t.whiteName : t.blackName}</span>
          </button>

          {isAnalyzing && !bestMoveUci ? (
            <span className="px-1.5 py-0.5 text-[11px] font-mono font-bold text-cyan-200 animate-pulse shrink-0">
              ...
            </span>
          ) : bestMoveUci && bestMoveUci.length >= 4 ? (
            <span
              className="px-2 py-1 rounded bg-emerald-500/20 border border-emerald-400/45 text-[11px] sm:text-xs font-mono font-black text-emerald-300 tabular-nums whitespace-nowrap shrink-0"
              dir="ltr"
            >
              {analysis?.bestMoveSan || bestMoveUci} ({analysis?.evaluationLabel ?? '0.0'})
            </span>
          ) : analysis ? (
            <span
              className="px-1.5 py-0.5 text-[11px] font-mono font-bold text-slate-100 tabular-nums shrink-0"
              dir="ltr"
            >
              {analysis.evaluationLabel}
            </span>
          ) : null}
        </div>

        <div className="flex flex-wrap items-center justify-end gap-1.5 min-w-0">
          <button
            type="button"
            onClick={() => setClockEnabled((v) => !v)}
            aria-pressed={clockEnabled}
            title={t.timerTooltip}
            className={`min-h-[34px] inline-flex items-center gap-1.5 px-2.5 text-[11px] font-bold rounded-lg border transition-colors whitespace-nowrap shrink-0 touch-manipulation cursor-pointer ${
              clockEnabled
                ? 'bg-cyan-500/25 text-cyan-100 border-cyan-400/60'
                : 'text-white bg-slate-900/90 hover:bg-slate-800 border-slate-600/70'
            }`}
          >
            <Timer className="w-3.5 h-3.5 shrink-0" />
            <span>{t.timerBtn}</span>
          </button>
          <button
            type="button"
            onClick={() => setShowBestArrow((v) => !v)}
            title={t.arrowTooltip}
            className={`min-h-[34px] inline-flex items-center gap-1.5 px-2.5 text-[11px] font-bold rounded-lg border transition-colors whitespace-nowrap shrink-0 touch-manipulation cursor-pointer ${
              showBestArrow
                ? 'bg-emerald-400 text-slate-950 border-emerald-300'
                : 'text-emerald-100 bg-emerald-500/20 hover:bg-emerald-500/35 border-emerald-400/60'
            }`}
          >
            <Navigation className="w-3.5 h-3.5 shrink-0" />
            <span>{t.arrowBtn}</span>
          </button>
          <button
            type="button"
            onClick={onFlipOrientation}
            title={t.flipTooltip}
            className="min-h-[34px] inline-flex items-center gap-1.5 px-2.5 text-[11px] font-bold text-white bg-slate-900/90 hover:bg-slate-800 border border-slate-600/70 rounded-lg transition-colors whitespace-nowrap shrink-0 touch-manipulation cursor-pointer"
          >
            <ArrowUpDown className="w-3.5 h-3.5 shrink-0" />
            <span>{t.flipBtn}</span>
          </button>
          <button
            type="button"
            onClick={() => {
              onResetBoard();
              chessClock.resetClock();
            }}
            title={t.resetTooltip}
            className="min-h-[34px] inline-flex items-center gap-1.5 px-2.5 text-[11px] font-bold text-white bg-slate-900/90 hover:bg-slate-800 border border-slate-600/70 rounded-lg transition-colors whitespace-nowrap shrink-0 touch-manipulation cursor-pointer"
          >
            <RotateCcw className="w-3.5 h-3.5 shrink-0" />
            <span>{t.resetBtn}</span>
          </button>
        </div>
      </div>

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

      {/* Vertical column below the timer: Back/Undo, Fullscreen Toggle, and Zoom Controls */}
      <div className="w-full flex flex-col items-stretch gap-1.5 pt-1 border-t border-slate-700/60">
        <button
          type="button"
          onClick={onUndoMove}
          disabled={!canUndo}
          title={t.undoTooltip}
          className="w-full min-h-[34px] inline-flex items-center justify-center gap-1.5 px-3 py-1 text-xs font-bold text-white bg-slate-800/85 hover:bg-slate-700 border border-slate-600/75 disabled:opacity-40 disabled:pointer-events-none rounded-lg transition-colors whitespace-nowrap touch-manipulation cursor-pointer"
        >
          <Undo2 className="w-3.5 h-3.5 shrink-0" />
          <span>{t.undoBtn}</span>
        </button>

        <button
          type="button"
          data-board-fullscreen-toggle="true"
          onClick={toggleFullscreenBoard}
          aria-pressed={true}
          title={fullscreenLabel}
          className="w-full min-h-[34px] inline-flex items-center justify-center gap-1.5 px-3 py-1 text-xs font-bold rounded-lg bg-cyan-400 hover:bg-cyan-300 text-slate-950 border border-cyan-300 transition-colors whitespace-nowrap touch-manipulation cursor-pointer"
        >
          <Minimize2 className="w-3.5 h-3.5 shrink-0" />
          <span>{fullscreenLabel}</span>
        </button>

        <div
          className="w-full grid grid-cols-3 items-stretch rounded-lg border border-slate-600/70 bg-slate-900/90 overflow-hidden"
          dir="ltr"
        >
          <button
            type="button"
            onClick={() => setZoomPercent((p) => Math.max(70, p - 10))}
            disabled={zoomPercent <= 70}
            aria-label={t.boardZoomOut}
            title={t.boardZoomOut}
            className="min-h-[32px] px-2 inline-flex items-center justify-center text-white hover:bg-slate-800 disabled:opacity-35 cursor-pointer"
          >
            <ZoomOut className="w-3.5 h-3.5" />
          </button>
          <button
            type="button"
            onClick={() => setZoomPercent(100)}
            title={t.boardZoomReset}
            className="min-h-[32px] px-2 text-[11px] font-mono font-bold tabular-nums text-cyan-200 hover:bg-slate-800 border-x border-slate-700/70 cursor-pointer whitespace-nowrap"
          >
            {zoomPercent}%
          </button>
          <button
            type="button"
            onClick={() => setZoomPercent((p) => Math.min(130, p + 10))}
            disabled={zoomPercent >= 130}
            aria-label={t.boardZoomIn}
            title={t.boardZoomIn}
            className="min-h-[32px] px-2 inline-flex items-center justify-center text-white hover:bg-slate-800 disabled:opacity-35 cursor-pointer"
          >
            <ZoomIn className="w-3.5 h-3.5" />
          </button>
        </div>
      </div>
    </div>
  ) : undefined;

  const fullscreenBottomEdgeBar =
    isFullscreenBoard && bestMoveUci && bestMoveUci.length >= 4 ? (
      <div className="w-full px-2.5 py-1.5 rounded-b-xl border border-t-0 border-slate-500/45 bg-slate-900/92 backdrop-blur-md flex items-center justify-center min-w-0">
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
          title={t.applySuggestedMoveBtn}
          className="w-full sm:w-auto min-h-[34px] inline-flex items-center justify-center gap-1.5 px-3.5 py-1 text-xs font-bold text-slate-950 bg-emerald-400 hover:bg-emerald-300 rounded-md transition-colors shrink-0 touch-manipulation cursor-pointer whitespace-nowrap"
        >
          <Play className="w-3.5 h-3.5 fill-current shrink-0" />
          <span>{t.applySuggestedMoveBtn}</span>
        </button>
      </div>
    ) : undefined;

  const boardContent = (
    <section
      className={boardSectionClasses}
      role={isFullscreenBoard ? 'dialog' : undefined}
      aria-modal={isFullscreenBoard ? true : undefined}
      aria-label={t.syncBoardTitle}
    >
      {/* Header strip (compact inline controls only; fullscreen places controls directly on the board edge) */}
      {!isFullscreenBoard && (
      <div
        className="flex flex-wrap items-center justify-between gap-1.5 sm:gap-2 px-2.5 sm:px-4 py-2.5 sm:py-3.5 border-b border-slate-400/35 bg-[#0B0E14]/90 shrink-0"
      >
        <div className="flex flex-wrap items-center gap-1.5 sm:gap-2 min-w-0">
          <h2 className="text-xs sm:text-base font-bold text-white whitespace-nowrap">
            {t.syncBoardTitle}
          </h2>
          <span className="text-slate-400" aria-hidden="true">
            ·
          </span>
          <button
            type="button"
            onClick={onToggleTurn}
            title={t.toggleTurnTooltip}
            className="min-h-[36px] sm:min-h-[40px] inline-flex items-center gap-1 text-[11px] sm:text-sm font-semibold text-cyan-200 hover:text-white truncate rounded-md px-2 py-1 sm:px-2.5 bg-cyan-500/20 border border-cyan-400/50 transition-colors touch-manipulation cursor-pointer"
          >
            <RefreshCw className="w-3 h-3 sm:w-3.5 sm:h-3.5 shrink-0" />
            <span>
              {t.turnPrefix} {turn === 'w' ? t.whiteName : t.blackName}
            </span>
          </button>
          {analysis && (
            <span className="text-xs sm:text-sm font-mono font-bold text-slate-100 truncate tabular-nums" dir="ltr">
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
            className={`min-h-[36px] sm:min-h-[40px] inline-flex items-center gap-1 px-2 py-1 sm:px-2.5 text-[11px] sm:text-sm font-semibold rounded-md transition-colors whitespace-nowrap shrink-0 touch-manipulation cursor-pointer ${
              clockEnabled
                ? 'bg-cyan-500/25 text-cyan-100 border border-cyan-400/60'
                : 'text-white bg-slate-900/55 hover:bg-slate-800/80 border border-slate-400/45'
            }`}
          >
            <Timer className="w-3.5 h-3.5 sm:w-4 sm:h-4" />
            <span>{t.timerBtn}</span>
          </button>
          <button
            type="button"
            onClick={() => setShowBestArrow((v) => !v)}
            title={t.arrowTooltip}
            className={`min-h-[36px] sm:min-h-[40px] inline-flex items-center gap-1 px-2 py-1 sm:px-2.5 text-[11px] sm:text-sm font-semibold rounded-md transition-colors whitespace-nowrap shrink-0 touch-manipulation cursor-pointer ${
              showBestArrow
                ? 'bg-emerald-500/25 text-emerald-100 border border-emerald-400/60'
                : 'text-white bg-slate-900/55 hover:bg-slate-800/80 border border-slate-400/45'
            }`}
          >
            <Navigation className="w-3.5 h-3.5 sm:w-4 sm:h-4" />
            <span>{t.arrowBtn}</span>
          </button>
          <button
            type="button"
            onClick={onFlipOrientation}
            title={t.flipTooltip}
            className="min-h-[36px] sm:min-h-[40px] inline-flex items-center gap-1 px-2 py-1 sm:px-2.5 text-[11px] sm:text-sm font-semibold text-white bg-slate-900/55 hover:bg-slate-800/80 border border-slate-400/45 rounded-md transition-colors whitespace-nowrap shrink-0 touch-manipulation cursor-pointer"
          >
            <ArrowUpDown className="w-3.5 h-3.5 sm:w-4 sm:h-4" />
            <span>{t.flipBtn}</span>
          </button>
          <button
            type="button"
            onClick={() => {
              onResetBoard();
              chessClock.resetClock();
            }}
            title={t.resetTooltip}
            className="min-h-[36px] sm:min-h-[40px] inline-flex items-center gap-1 px-2 py-1 sm:px-2.5 text-[11px] sm:text-sm font-semibold text-white bg-slate-900/55 hover:bg-slate-800/80 border border-slate-400/45 rounded-md transition-colors whitespace-nowrap shrink-0 touch-manipulation cursor-pointer"
          >
            <RotateCcw className="w-3.5 h-3.5 sm:w-4 sm:h-4" />
            <span>{t.resetBtn}</span>
          </button>
        </div>
      </div>
      )}

      {/* Prominent Suggested Best Move HUD Banner (inline mode only) */}
      {!isFullscreenBoard && (
      <div
        className="px-2.5 sm:px-4 py-2.5 border-b border-emerald-400/35 bg-gradient-to-r from-emerald-950/55 via-[#091916]/60 to-[#0B121E]/65 flex flex-wrap items-center justify-between gap-2 shrink-0"
      >
        <div className="flex items-center gap-2 min-w-0">
          {!isFullscreenBoard && (
            <span className="w-8 h-8 rounded-lg bg-emerald-400/20 border border-emerald-400/50 flex items-center justify-center shrink-0">
              <Sparkles className="w-4 h-4 text-emerald-300" />
            </span>
          )}
          <div className="min-w-0 flex flex-wrap items-center gap-2">
            {!isFullscreenBoard && (
              <div className="text-[11px] sm:text-xs font-semibold text-emerald-200/90 w-full">
                {t.bestMoveCardTitle}
              </div>
            )}
            {isAnalyzing && !analysis?.bestMove ? (
              <div className="text-xs sm:text-sm font-mono font-bold text-cyan-200 animate-pulse">
                {t.analyzingStockfish}
              </div>
            ) : analysis?.bestMove ? (
              <div className="flex flex-wrap items-center gap-1.5 sm:gap-2">
                <span className="text-sm sm:text-lg font-mono font-black text-emerald-300 tracking-tight" dir="ltr">
                  {analysis.bestMoveSan || analysis.bestMove}
                </span>
                <span
                  className="px-1.5 py-0.5 rounded bg-emerald-500/20 border border-emerald-400/45 text-[11px] sm:text-xs font-mono font-bold text-emerald-100"
                  dir="ltr"
                >
                  {analysis.bestMove.slice(0, 2)} → {analysis.bestMove.slice(2, 4)}
                  {analysis.bestMove.length > 4 ? `=${analysis.bestMove[4].toUpperCase()}` : ''}
                </span>
                <span
                  className="px-1.5 py-0.5 rounded bg-slate-900/75 border border-slate-600/70 text-[11px] sm:text-xs font-mono font-bold text-white tabular-nums"
                  dir="ltr"
                >
                  {analysis.evaluationLabel}
                </span>
                {!isFullscreenBoard && analysis.ponder && (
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
              className="min-h-[34px] inline-flex items-center gap-1.5 px-2.5 sm:px-3.5 py-1 text-xs sm:text-sm font-bold text-slate-950 bg-emerald-400 hover:bg-emerald-300 rounded-lg transition-colors shadow-sm shrink-0 touch-manipulation cursor-pointer"
            >
              <Play className="w-3.5 h-3.5 fill-current" />
              <span>{t.applySuggestedMoveBtn}</span>
            </button>
          );
        })()}
      </div>
      )}

      {/* Optional Dual Chess Clock (inline mode only; fullscreen embeds clock in edge bar) */}
      {!isFullscreenBoard && clockEnabled && (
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

      {/* Vertical column directly below the Timer: Back/Undo, Fullscreen Toggle, and Zoom Controls */}
      {!isFullscreenBoard && (
        <div className="px-2.5 sm:px-4 py-2 border-b border-slate-400/30 bg-[#0A0F1A]/55 flex flex-col items-stretch gap-2 shrink-0">
          <button
            type="button"
            onClick={onUndoMove}
            disabled={!canUndo}
            title={t.undoTooltip}
            className="w-full min-h-[40px] inline-flex items-center justify-center gap-2 px-3 py-1.5 text-xs sm:text-sm font-bold text-white bg-slate-900/75 hover:bg-slate-800 border border-slate-400/50 disabled:opacity-40 disabled:pointer-events-none rounded-lg transition-colors whitespace-nowrap touch-manipulation cursor-pointer"
          >
            <Undo2 className="w-4 h-4 shrink-0" />
            <span>{t.undoBtn}</span>
          </button>

          <button
            type="button"
            data-board-fullscreen-toggle="true"
            onClick={toggleFullscreenBoard}
            aria-pressed={isFullscreenBoard}
            title={fullscreenLabel}
            className={`w-full min-h-[40px] inline-flex items-center justify-center gap-2 px-3 py-1.5 text-xs sm:text-sm font-bold rounded-lg transition-colors whitespace-nowrap touch-manipulation cursor-pointer ${
              isFullscreenBoard
                ? 'bg-cyan-400 hover:bg-cyan-300 text-slate-950 border border-cyan-300'
                : 'text-cyan-100 bg-cyan-500/20 hover:bg-cyan-500/35 border border-cyan-400/60'
            }`}
          >
            {isFullscreenBoard ? (
              <Minimize2 className="w-4 h-4 shrink-0" />
            ) : (
              <Maximize2 className="w-4 h-4 shrink-0" />
            )}
            <span>{fullscreenLabel}</span>
          </button>

          <div
            className="w-full grid grid-cols-3 items-stretch rounded-lg border border-slate-400/45 bg-slate-900/70 overflow-hidden"
            dir="ltr"
          >
            <button
              type="button"
              onClick={() => setZoomPercent((p) => Math.max(70, p - 10))}
              disabled={zoomPercent <= 70}
              aria-label={t.boardZoomOut}
              title={t.boardZoomOut}
              className="min-h-[38px] px-2 inline-flex items-center justify-center text-white hover:bg-slate-800/80 disabled:opacity-35 touch-manipulation cursor-pointer"
            >
              <ZoomOut className="w-4 h-4" />
            </button>
            <button
              type="button"
              onClick={() => setZoomPercent(100)}
              title={t.boardZoomReset}
              className="min-h-[38px] px-2 text-xs font-mono font-bold text-cyan-200 hover:bg-slate-800/80 border-x border-slate-500/40 touch-manipulation cursor-pointer"
            >
              {zoomPercent}%
            </button>
            <button
              type="button"
              onClick={() => setZoomPercent((p) => Math.min(130, p + 10))}
              disabled={zoomPercent >= 130}
              aria-label={t.boardZoomIn}
              title={t.boardZoomIn}
              className="min-h-[38px] px-2 inline-flex items-center justify-center text-white hover:bg-slate-800/80 disabled:opacity-35 touch-manipulation cursor-pointer"
            >
              <ZoomIn className="w-4 h-4" />
            </button>
          </div>
        </div>
      )}

      {/* Maximum-Size Board + Evaluation Bar fitted via BoxFit.contain (LTR container so chess coordinates stay standard) */}
      <div
        className={
          isFullscreenBoard
            ? 'flex-1 min-h-0 w-full p-0 m-0 flex items-center justify-center overflow-hidden'
            : 'p-1 sm:p-2 flex flex-col items-center justify-center'
        }
      >
        <FittedBoardBox
          fitMode={isFullscreenBoard ? 'contain' : 'bounded'}
          baseWidth={620}
          maxScale={isFullscreenBoard ? 5 : 2.2}
          minScale={0.25}
          maxViewportHeightRatio={0.78}
          zoomScale={zoomPercent / 100}
          padding={0}
          topEdgeBar={fullscreenTopEdgeBar}
          bottomEdgeBar={fullscreenBottomEdgeBar}
        >
          <div
            className={`w-full flex flex-col items-center select-none ${
              isFullscreenBoard ? 'gap-0.5' : 'gap-1'
            }`}
          >
            <div className="w-full">{renderAnalyzerPlayerStrip(topPlayerSide)}</div>
            <div dir="ltr" className="w-full flex items-stretch justify-center gap-2">
              {/* Stockfish Evaluation Bar */}
              <div
                className="w-7 rounded-md bg-slate-950/45 border border-slate-400/45 relative overflow-hidden flex flex-col justify-between shrink-0"
                aria-label={t.evalBarAria(analysis?.evaluationLabel ?? '0.00')}
              >
                <div
                  className="absolute inset-x-0 bottom-0 bg-slate-100/90 transition-transform duration-300 ease-out origin-bottom"
                  style={{
                    height: '100%',
                    transform: `scaleY(${whiteBarPct / 100})`,
                  }}
                />
                <span className="relative z-10 text-xs font-mono font-bold text-center pt-1.5 text-slate-100 mix-blend-difference tabular-nums">
                  {analysis && analysis.scoreValue < 0 ? analysis.evaluationLabel : ''}
                </span>
                <span className="relative z-10 text-xs font-mono font-bold text-center pb-1.5 text-slate-100 mix-blend-difference tabular-nums">
                  {analysis && analysis.scoreValue >= 0 ? analysis.evaluationLabel : '0.0'}
                </span>
              </div>

              {/* 8x8 Chessboard surrounded by rank/file coordinates on all 4 sides */}
              <div className="flex-1 min-w-0 select-none">
                <div className="relative grid grid-cols-[22px_1fr_22px] grid-rows-[22px_1fr_22px] bg-[#0B101B]/65 backdrop-blur-sm border border-slate-500/55 rounded-xl p-1 shadow-inner">
                  <div aria-hidden="true" />
                  <div className="grid grid-cols-8 items-center">
                    {orderedFiles.map((file) => (
                      <span
                        key={`top-${file}`}
                        className="text-center text-xs font-mono font-bold text-white leading-none"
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
                        className="text-center text-xs font-mono font-bold text-white leading-none"
                      >
                        {rank}
                      </span>
                    ))}
                  </div>

              <div
                ref={boardGridRef}
                {...gridPointerProps}
                className="relative aspect-square w-full border border-slate-700 rounded-sm overflow-hidden touch-none select-none [-webkit-tap-highlight-color:transparent]"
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
                    const isDragOrigin = activeDrag?.fromSq === sqName;
                    const isDragHover =
                      activeDrag?.hoverSq === sqName && isLegalTarget;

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
                        onClick={(e) => handleKeyboardSquareClick(sqName, hasOwnPiece, e)}
                        aria-label={t.squareAria(sqName)}
                        className={`relative flex items-center justify-center p-0.5 touch-none select-none [-webkit-tap-highlight-color:transparent] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-cyan-400 ${bgClass} ${
                          isDragHover ? 'ring-2 ring-inset ring-cyan-200' : ''
                        } ${
                          hasOwnPiece || isLegalTarget ? 'cursor-pointer' : 'cursor-default'
                        }`}
                      >
                        {pieceCode && !isDragOrigin && (
                          <ChessPieceSvg
                            piece={pieceCode}
                            className="w-[89%] h-[89%] pointer-events-none relative z-10"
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

                {/* Best Move (Green) & Alternative Move (Blue) Vector Arrow Overlay (above pieces z-30) */}
                {(bestArrow || alternativeArrow || ponderArrow) && (
                  <svg
                    viewBox="0 0 100 100"
                    className="absolute inset-0 w-full h-full pointer-events-none z-30"
                    aria-hidden="true"
                  >
                    {alternativeArrow && (
                      <motion.g
                        key={`alt-${alternativeArrow.moveKey}`}
                        initial={prefersReducedMotion ? false : { opacity: 0, scale: 0.94 }}
                        animate={{ opacity: 1, scale: 1 }}
                        transition={{ duration: 0.2, ease: [0.16, 1, 0.3, 1] }}
                        style={{
                          transformOrigin: `${alternativeArrow.from.x}% ${alternativeArrow.from.y}%`,
                        }}
                      >
                        <circle
                          cx={alternativeArrow.to.x}
                          cy={alternativeArrow.to.y}
                          r="4.4"
                          fill="none"
                          stroke="#60A5FA"
                          strokeOpacity="0.6"
                          strokeWidth="0.65"
                        />
                        <polygon
                          points={alternativeArrow.points}
                          fill="#3B82F6"
                          fillOpacity="0.82"
                          stroke="#0F172A"
                          strokeWidth="0.4"
                          strokeLinejoin="round"
                        />
                      </motion.g>
                    )}

                    {ponderArrow && (
                      <polygon
                        points={ponderArrow.points}
                        fill="#3B82F6"
                        fillOpacity="0.45"
                        stroke="#93C5FD"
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
                          strokeOpacity="0.55"
                          strokeWidth="0.7"
                        />
                        <polygon
                          points={bestArrow.points}
                          fill="#10B981"
                          fillOpacity="0.9"
                          stroke="#022C22"
                          strokeOpacity="0.9"
                          strokeWidth="0.45"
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
                        className="text-center text-xs font-mono font-bold text-white leading-none"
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
                        className="text-center text-xs font-mono font-bold text-white leading-none"
                      >
                        {file}
                      </span>
                    ))}
                  </div>
                  <div aria-hidden="true" />
                </div>
              </div>
            </div>
            <div className="w-full">{renderAnalyzerPlayerStrip(bottomPlayerSide)}</div>
          </div>
        </FittedBoardBox>
      </div>

      {/* Floating dragged piece overlay for instant touch/pointer dragging */}
      {activeDrag && (
        <div
          aria-hidden="true"
          className="fixed top-0 left-0 pointer-events-none z-[120]"
          style={{
            width: `${Math.max(36, activeDrag.squareSizePx)}px`,
            height: `${Math.max(36, activeDrag.squareSizePx)}px`,
            transform: `translate3d(${activeDrag.clientX - Math.max(36, activeDrag.squareSizePx) / 2}px, ${
              activeDrag.clientY - Math.max(36, activeDrag.squareSizePx) / 2
            }px, 0) scale(1.12)`,
          }}
        >
          <ChessPieceSvg piece={activeDrag.piece} className="w-full h-full drop-shadow-xl" />
        </div>
      )}

      {/* Footer Recommendation & FEN bar (hidden in fullscreen so board spans full viewport) */}
      {!isFullscreenBoard && (
        <div className="px-3 sm:px-4 py-2 sm:py-3 border-t border-slate-400/35 bg-[#0A0F1A]/35 space-y-2 shrink-0">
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
                className="inline-flex items-center gap-1 px-2 py-1 sm:px-2.5 text-[11px] sm:text-sm font-semibold text-white bg-slate-900/40 hover:bg-slate-800/70 border border-slate-400/50 rounded transition-colors shrink-0 touch-manipulation cursor-pointer"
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
                className="px-3 py-1.5 text-xs sm:text-sm font-bold bg-cyan-400 hover:bg-cyan-300 text-slate-950 rounded transition-colors shrink-0 touch-manipulation cursor-pointer"
              >
                {t.applyFenBtn}
              </button>
              {fenError && <span className="text-xs sm:text-sm font-medium text-rose-300">{fenError}</span>}
            </form>
          )}
        </div>
      )}
    </section>
  );

  if (isFullscreenBoard && typeof document !== 'undefined') {
    return createPortal(boardContent, document.body);
  }

  return boardContent;
};
