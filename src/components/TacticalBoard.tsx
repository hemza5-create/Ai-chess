import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { createPortal } from 'react-dom';
import { Chess } from 'chess.js';
import type { Square } from 'chess.js';
import { motion, useReducedMotion } from 'motion/react';
import { Maximize2, Minimize2, ZoomIn, ZoomOut, FlipVertical2 } from 'lucide-react';
import { ChessPieceSvg, type PieceCode } from './ChessPieces.tsx';
import { FittedBoardBox } from './FittedBoardBox.tsx';
import { useLanguage } from '../i18n/LanguageContext.tsx';
import { resolveBoardWinPercentages } from '../engine/localStockfishEngine.ts';
import {
  useFullscreenBodyScrollLock,
  usePersistedBoardFullscreen,
} from '../utils/boardFullscreenState.ts';
import { useFastBoardPointer } from '../utils/useFastBoardPointer.ts';
import type { BoardOrientation } from '../types/chess.ts';
import type { SupportedLanguage } from '../i18n/translations.ts';

interface TacticalBoardProps {
  fen: string;
  orientation: BoardOrientation;
  lastMove?: { from: string; to: string } | null;
  hintSquares?: { from: string; to: string } | null;
  bestMoveArrow?: { from: string; to: string; color?: string } | null;
  alternativeMoveArrow?: { from: string; to: string; color?: string } | null;
  evaluationLabel?: string;
  winProbabilityWhite?: number;
  whitePlayerName?: string;
  blackPlayerName?: string;
  showPlayerWinBars?: boolean;
  hideInlinePlayerBars?: boolean;
  showEvalBar?: boolean;
  showHintArrow?: boolean;
  disabled?: boolean;
  boardSize?: 'default' | 'large' | 'fullscreen';
  enableFullscreen?: boolean;
  fullscreenPersistKey?: string;
  isFullscreen?: boolean;
  onToggleFullscreen?: () => void;
  onFlipBoard?: () => void;
  flipBoardLabel?: string;
  fullscreenTitle?: string;
  fullscreenHeaderExtra?: React.ReactNode;
  fullscreenBottomExtra?: React.ReactNode;
  topBarLeftExtra?: React.ReactNode;
  topBarRightExtra?: React.ReactNode;
  bottomControls?: React.ReactNode;
  onMoveAttempt: (from: string, to: string, promotion?: string) => boolean | void;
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
  headLength = 4.4
): { points: string; tip: { x: number; y: number } } | null {
  const dx = to.x - from.x;
  const dy = to.y - from.y;
  const dist = Math.hypot(dx, dy);
  if (dist < 4) return null;

  const ux = dx / dist;
  const uy = dy / dist;
  const nx = -uy;
  const ny = ux;

  const startTrim = 2.0;
  const endTrim = 1.5;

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

export const TacticalBoard: React.FC<TacticalBoardProps> = ({
  fen,
  orientation,
  lastMove = null,
  hintSquares = null,
  bestMoveArrow = null,
  alternativeMoveArrow = null,
  evaluationLabel = '0.00',
  winProbabilityWhite = 50,
  whitePlayerName,
  blackPlayerName,
  showPlayerWinBars = true,
  hideInlinePlayerBars = false,
  showEvalBar = true,
  showHintArrow = true,
  disabled = false,
  boardSize = 'default',
  enableFullscreen = true,
  fullscreenPersistKey = 'default',
  isFullscreen,
  onToggleFullscreen,
  onFlipBoard,
  flipBoardLabel,
  fullscreenTitle,
  fullscreenHeaderExtra,
  fullscreenBottomExtra,
  topBarLeftExtra,
  topBarRightExtra,
  bottomControls,
  onMoveAttempt,
}) => {
  const { language, t } = useLanguage();
  const [selectionState, setSelectionState] = useState<{ fen: string; square: string | null }>({
    fen,
    square: null,
  });
  const selectedSquare = selectionState.fen === fen ? selectionState.square : null;
  const setSelectedSquare = useCallback(
    (next: React.SetStateAction<string | null>) => {
      setSelectionState((prev) => {
        const currentSquare = prev.fen === fen ? prev.square : null;
        const resolvedSquare =
          typeof next === 'function' ? next(currentSquare) : next;
        if (prev.fen === fen && prev.square === resolvedSquare) {
          return prev;
        }
        return { fen, square: resolvedSquare };
      });
    },
    [fen]
  );
  const [zoomPercent, setZoomPercent] = useState<number>(100);
  const [persistedFullscreen, setPersistedFullscreen, togglePersistedFullscreen] =
    usePersistedBoardFullscreen(fullscreenPersistKey);
  const prefersReducedMotion = useReducedMotion();

  const winPercentages = useMemo(
    () => resolveBoardWinPercentages(fen, winProbabilityWhite),
    [fen, winProbabilityWhite]
  );
  const resolvedWhiteName = whitePlayerName?.trim() || t.whiteName;
  const resolvedBlackName = blackPlayerName?.trim() || t.blackName;

  const isManagedFullscreen = typeof onToggleFullscreen === 'function';
  const effectiveFullscreen = isManagedFullscreen
    ? Boolean(isFullscreen ?? boardSize === 'fullscreen')
    : boardSize === 'fullscreen' || persistedFullscreen;

  const activeInternalFullscreen = !isManagedFullscreen && enableFullscreen && persistedFullscreen;
  useFullscreenBodyScrollLock(activeInternalFullscreen);

  const fullscreenCopy = useMemo(() => {
    const map: Record<
      SupportedLanguage,
      {
        expand: string;
        collapse: string;
        zoomIn: string;
        zoomOut: string;
        zoomReset: string;
        flip: string;
      }
    > = {
      ar: {
        expand: 'ملء الشاشة',
        collapse: 'تصغير الرقعة',
        zoomIn: 'تكبير',
        zoomOut: 'تصغير',
        zoomReset: 'إعادة ضبط الحجم',
        flip: 'قلب الرقعة',
      },
      en: {
        expand: 'Expand Board',
        collapse: 'Exit Fullscreen',
        zoomIn: 'Zoom In',
        zoomOut: 'Zoom Out',
        zoomReset: 'Reset Zoom',
        flip: 'Flip Board',
      },
      fr: {
        expand: 'Agrandir',
        collapse: 'Réduire',
        zoomIn: 'Zoom +',
        zoomOut: 'Zoom -',
        zoomReset: 'Réinitialiser',
        flip: 'Inverser',
      },
      ru: {
        expand: 'На весь экран',
        collapse: 'Свернуть',
        zoomIn: 'Увеличить',
        zoomOut: 'Уменьшить',
        zoomReset: 'Сброс масштаба',
        flip: 'Перевернуть',
      },
      zh: {
        expand: '全屏棋盘',
        collapse: '退出全屏',
        zoomIn: '放大',
        zoomOut: '缩小',
        zoomReset: '重置缩放',
        flip: '翻转棋盘',
      },
      pt: {
        expand: 'Expandir Tabuleiro',
        collapse: 'Sair da Tela Cheia',
        zoomIn: 'Ampliar',
        zoomOut: 'Reduzir',
        zoomReset: 'Redefinir zoom',
        flip: 'Inverter',
      },
      hi: {
        expand: 'बिसात बड़ा करें',
        collapse: 'पूर्ण स्क्रीन बंद करें',
        zoomIn: 'ज़ूम इन',
        zoomOut: 'ज़ूम आउट',
        zoomReset: 'रीसेट ज़ूम',
        flip: 'बिसात पलटें',
      },
      id: {
        expand: 'Perbesar Papan',
        collapse: 'Keluar Layar Penuh',
        zoomIn: 'Perbesar',
        zoomOut: 'Perkecil',
        zoomReset: 'Reset Zoom',
        flip: 'Balik Papan',
      },
      es: {
        expand: 'Ampliar Tablero',
        collapse: 'Salir de Pantalla Completa',
        zoomIn: 'Acercar',
        zoomOut: 'Alejar',
        zoomReset: 'Restablecer zoom',
        flip: 'Girar Tablero',
      },
      tr: {
        expand: 'Tahtayı Büyüt',
        collapse: 'Tam Ekrandan Çık',
        zoomIn: 'Yakınlaştır',
        zoomOut: 'Uzaklaştır',
        zoomReset: 'Yakınlaştırmayı sıfırla',
        flip: 'Tahtayı Çevir',
      },
      de: {
        expand: 'Brett vergrößern',
        collapse: 'Vollbild beenden',
        zoomIn: 'Vergrößern',
        zoomOut: 'Verkleinern',
        zoomReset: 'Zoom zurücksetzen',
        flip: 'Brett drehen',
      },
      it: {
        expand: 'Espandi Scacchiera',
        collapse: 'Esci da Schermo Intero',
        zoomIn: 'Ingrandisci',
        zoomOut: 'Riduci',
        zoomReset: 'Ripristina zoom',
        flip: 'Ruota Scacchiera',
      },
      fa: {
        expand: 'تمام‌صفحه',
        collapse: 'خروج از تمام‌صفحه',
        zoomIn: 'بزرگ‌نمایی',
        zoomOut: 'کوچک‌نمایی',
        zoomReset: 'بازنشانی اندازه',
        flip: 'چرخاندن صفحه',
      },
    };
    return map[language] ?? map.en;
  }, [language]);

  const handleZoomOut = useCallback(() => {
    setZoomPercent((prev) => Math.max(70, prev - 10));
  }, []);

  const handleZoomIn = useCallback(() => {
    setZoomPercent((prev) => Math.min(130, prev + 10));
  }, []);

  const handleZoomReset = useCallback(() => {
    setZoomPercent(100);
  }, []);

  const toggleFullscreen = useCallback(() => {
    if (!enableFullscreen) return;
    if (onToggleFullscreen) {
      onToggleFullscreen();
    } else {
      togglePersistedFullscreen();
    }
  }, [enableFullscreen, onToggleFullscreen, togglePersistedFullscreen]);


  useEffect(() => {
    if (!activeInternalFullscreen) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setPersistedFullscreen(false);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [activeInternalFullscreen, setPersistedFullscreen]);

  const { boardGrid, legalTargets, turn, checkSquare, promotionMoves } = useMemo(() => {
    let chess: Chess;
    try {
      chess = new Chess(fen);
    } catch {
      chess = new Chess();
    }
    const grid = chess.board();
    const targets = new Set<string>();
    const promos = new Set<string>();

    if (selectedSquare && !disabled) {
      try {
        const moves = chess.moves({ square: selectedSquare as Square, verbose: true });
        for (const m of moves) {
          targets.add(m.to);
          if (m.promotion) promos.add(m.to);
        }
      } catch {
        // Ignore invalid selection
      }
    }

    let kingCheckSq: string | null = null;
    if (chess.inCheck()) {
      const activeTurn = chess.turn();
      for (let r = 0; r < 8; r++) {
        for (let c = 0; c < 8; c++) {
          const cell = grid[r][c];
          if (cell && cell.type === 'k' && cell.color === activeTurn) {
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
    };
  }, [fen, selectedSquare, disabled]);

  const commitMove = useCallback(
    (from: string, to: string, promo?: string) => {
      if (disabled) return;
      onMoveAttempt(from, to, promo);
    },
    [disabled, onMoveAttempt]
  );

  const { boardGridRef, activeDrag, gridPointerProps, handleKeyboardSquareClick } =
    useFastBoardPointer({
      fen,
      orientation,
      disabled,
      selectedSquare,
      setSelectedSquare,
      legalTargets,
      promotionMoves,
      onCommitMove: commitMove,
    });

  const arrowGeom = useMemo(() => {
    const target =
      bestMoveArrow ?? (showHintArrow && hintSquares ? { ...hintSquares, color: '#06B6D4' } : null);
    if (!target) return null;
    const from = squareCenterPercent(target.from, orientation);
    const to = squareCenterPercent(target.to, orientation);
    if (!from || !to) return null;
    const poly = buildArrowPolygon(from, to, 1.3, 3.2, 4.5);
    if (!poly) return null;
    return {
      fromSq: target.from,
      toSq: target.to,
      from,
      to,
      ...poly,
      color: target.color ?? '#10B981',
      key: `${target.from}-${target.to}-${target.color ?? 'default'}`,
    };
  }, [bestMoveArrow, hintSquares, orientation, showHintArrow]);

  const altArrowGeom = useMemo(() => {
    if (!alternativeMoveArrow) return null;
    if (
      arrowGeom &&
      alternativeMoveArrow.from === arrowGeom.fromSq &&
      alternativeMoveArrow.to === arrowGeom.toSq
    ) {
      return null;
    }
    const from = squareCenterPercent(alternativeMoveArrow.from, orientation);
    const to = squareCenterPercent(alternativeMoveArrow.to, orientation);
    if (!from || !to) return null;
    const poly = buildArrowPolygon(from, to, 1.05, 2.7, 4.0);
    if (!poly) return null;
    return {
      from,
      to,
      ...poly,
      color: alternativeMoveArrow.color ?? '#3B82F6',
      key: `alt-${alternativeMoveArrow.from}-${alternativeMoveArrow.to}-${alternativeMoveArrow.color ?? 'blue'}`,
    };
  }, [alternativeMoveArrow, arrowGeom, orientation]);

  const orderedFiles = useMemo(
    () => (orientation === 'white' ? FILES : [...FILES].reverse()),
    [orientation]
  );
  const orderedRanks = useMemo(
    () => (orientation === 'white' ? RANKS : [...RANKS].reverse()),
    [orientation]
  );

  const renderPlayerStrip = (side: 'w' | 'b', expanded: boolean) => {
    const name = side === 'w' ? resolvedWhiteName : resolvedBlackName;
    const pct = side === 'w' ? winPercentages.whitePct : winPercentages.blackPct;
    const pctLabel = side === 'w' ? winPercentages.whiteLabel : winPercentages.blackLabel;
    const isActiveTurn = turn === side;
    return (
      <div
        className={`w-full flex items-center justify-between gap-2 px-2.5 sm:px-3 ${
          expanded ? 'h-7 sm:h-8' : 'py-1.5'
        } rounded-lg border transition-colors ${
          isActiveTurn
            ? 'border-cyan-400/55 bg-slate-900/90'
            : 'border-slate-700/65 bg-[#0B111C]/80'
        }`}
      >
        <div className="flex items-center gap-2 min-w-0">
          <span
            className={`w-3 h-3 rounded-sm border shrink-0 ${
              side === 'w'
                ? 'bg-slate-100 border-slate-300'
                : 'bg-slate-900 border-slate-400'
            }`}
          />
          <span className="text-xs sm:text-sm font-bold text-white truncate">
            {name}
          </span>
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
        {isActiveTurn && (
          <span
            className="w-2 h-2 rounded-full bg-cyan-400 shrink-0 shadow-[0_0_8px_rgba(34,211,238,0.85)]"
            aria-label={`${t.turnPrefix} ${name}`}
          />
        )}
      </div>
    );
  };

  const renderZoomAndViewButtons = (compact: boolean) => (
    <div className="w-full flex flex-col items-stretch gap-1.5 min-w-0">
      {enableFullscreen && (
        <button
          type="button"
          data-board-fullscreen-toggle="true"
          onClick={toggleFullscreen}
          aria-pressed={compact}
          title={compact ? fullscreenCopy.collapse : fullscreenCopy.expand}
          className={`${
            compact
              ? 'min-h-[34px] px-3 text-xs bg-cyan-400 hover:bg-cyan-300 text-slate-950 border border-cyan-300'
              : 'min-h-[38px] px-3 text-xs bg-cyan-500/20 hover:bg-cyan-500/35 text-cyan-100 border border-cyan-400/60'
          } w-full inline-flex items-center justify-center gap-1.5 font-bold rounded-lg whitespace-nowrap transition-colors touch-manipulation cursor-pointer`}
        >
          {compact ? (
            <Minimize2 className="w-3.5 h-3.5 shrink-0" />
          ) : (
            <Maximize2 className="w-3.5 h-3.5 shrink-0" />
          )}
          <span>{compact ? fullscreenCopy.collapse : fullscreenCopy.expand}</span>
        </button>
      )}

      <div className="w-full flex flex-wrap items-center justify-between gap-1.5 min-w-0">
        {onFlipBoard && (
          <button
            type="button"
            onClick={onFlipBoard}
            title={flipBoardLabel ?? fullscreenCopy.flip}
            className={`${
              compact ? 'min-h-[32px] px-2.5 text-[11px]' : 'min-h-[36px] px-3 text-xs'
            } flex-1 min-w-[110px] inline-flex items-center justify-center gap-1.5 font-bold rounded-lg bg-slate-900/90 hover:bg-slate-800 text-white border border-slate-600/70 whitespace-nowrap transition-colors touch-manipulation cursor-pointer`}
          >
            <FlipVertical2 className="w-3.5 h-3.5 shrink-0" />
            <span>{flipBoardLabel ?? fullscreenCopy.flip}</span>
          </button>
        )}

        <div
          className="flex-1 min-w-[120px] grid grid-cols-3 items-stretch rounded-lg border border-slate-600/70 bg-slate-900/90 overflow-hidden"
          dir="ltr"
        >
          <button
            type="button"
            onClick={handleZoomOut}
            disabled={zoomPercent <= 70}
            title={fullscreenCopy.zoomOut}
            aria-label={fullscreenCopy.zoomOut}
            className={`${
              compact ? 'min-h-[32px] px-2' : 'min-h-[36px] px-2.5'
            } inline-flex items-center justify-center text-slate-100 hover:bg-slate-800 disabled:opacity-35 disabled:pointer-events-none transition-colors touch-manipulation cursor-pointer`}
          >
            <ZoomOut className="w-3.5 h-3.5 shrink-0" />
          </button>
          <button
            type="button"
            onClick={handleZoomReset}
            title={fullscreenCopy.zoomReset}
            className={`${
              compact ? 'min-h-[32px] px-2 text-[11px]' : 'min-h-[36px] px-2.5 text-xs'
            } font-mono font-bold tabular-nums text-cyan-200 hover:text-white hover:bg-slate-800 border-x border-slate-700/70 transition-colors whitespace-nowrap touch-manipulation cursor-pointer`}
          >
            {zoomPercent}%
          </button>
          <button
            type="button"
            onClick={handleZoomIn}
            disabled={zoomPercent >= 130}
            title={fullscreenCopy.zoomIn}
            aria-label={fullscreenCopy.zoomIn}
            className={`${
              compact ? 'min-h-[32px] px-2' : 'min-h-[36px] px-2.5'
            } inline-flex items-center justify-center text-slate-100 hover:bg-slate-800 disabled:opacity-35 disabled:pointer-events-none transition-colors touch-manipulation cursor-pointer`}
          >
            <ZoomIn className="w-3.5 h-3.5 shrink-0" />
          </button>
        </div>
      </div>
    </div>
  );

  const renderDedicatedToggleBar = (expanded: boolean) => {
    if (expanded) return null;
    if (!enableFullscreen && !onFlipBoard && !topBarLeftExtra && !topBarRightExtra) return null;
    return (
      <div className="sticky top-1 z-30 w-full px-2.5 py-2 rounded-xl border border-slate-700/75 bg-slate-900/88 backdrop-blur-md shadow-lg flex flex-col gap-2">
        <div className="w-full flex items-center justify-between gap-2 min-w-0">
          <div className="flex flex-wrap items-center gap-2 min-w-0">
            {topBarLeftExtra ? (
              topBarLeftExtra
            ) : (
              <span className="text-xs font-semibold text-slate-200 whitespace-nowrap">
                {t.turnPrefix}{' '}
                <strong className="text-white">{turn === 'w' ? t.whiteName : t.blackName}</strong>
              </span>
            )}
          </div>
          {(showEvalBar || topBarRightExtra) && (
            <div className="flex items-center gap-2 shrink-0">
              {showEvalBar && (
                <span
                  className="text-xs font-mono font-bold text-cyan-200 tabular-nums"
                  dir="ltr"
                >
                  {evaluationLabel}
                </span>
              )}
              {topBarRightExtra}
            </div>
          )}
        </div>

        {renderZoomAndViewButtons(false)}
      </div>
    );
  };

  const renderBoardRow = (expanded: boolean) => {
    const isOversized = expanded || boardSize === 'large';
    const shouldShowBars = showPlayerWinBars && (expanded || !hideInlinePlayerBars);
    const topSide: 'w' | 'b' = orientation === 'white' ? 'b' : 'w';
    const bottomSide: 'w' | 'b' = orientation === 'white' ? 'w' : 'b';
    const stageBaseWidth = showEvalBar
      ? isOversized
        ? 640
        : 540
      : isOversized
      ? 600
      : 500;

    const fullscreenTopEdgeBar = expanded ? (
      <div className="w-full px-2.5 py-1.5 rounded-t-xl border border-b-0 border-slate-500/45 bg-slate-900/92 backdrop-blur-md flex flex-col gap-1.5 min-w-0">
        <div className="w-full flex items-center justify-between gap-1.5 min-w-0">
          <div className="flex flex-wrap items-center gap-1.5 min-w-0">
            {fullscreenTitle && (
              <span className="text-[11px] sm:text-xs font-bold text-white truncate max-w-[140px] sm:max-w-[240px]">
                {fullscreenTitle}
              </span>
            )}
            <span className="px-1.5 py-0.5 text-[11px] font-semibold rounded bg-slate-800/90 text-slate-100 border border-slate-600/70 whitespace-nowrap shrink-0">
              {t.turnPrefix} {turn === 'w' ? t.whiteName : t.blackName}
            </span>
            {showEvalBar && (
              <span
                className="text-[11px] sm:text-xs font-mono font-bold text-cyan-200 tabular-nums shrink-0"
                dir="ltr"
              >
                {evaluationLabel}
              </span>
            )}
            {fullscreenHeaderExtra}
          </div>
          {topBarRightExtra && <div className="shrink-0">{topBarRightExtra}</div>}
        </div>

        {renderZoomAndViewButtons(true)}
      </div>
    ) : undefined;

    const resolvedFullscreenBottom =
      fullscreenBottomExtra !== undefined ? fullscreenBottomExtra : bottomControls;

    const fullscreenBottomEdgeBar =
      expanded && resolvedFullscreenBottom ? (
        <div className="w-full px-2.5 py-1.5 rounded-b-xl border border-t-0 border-slate-500/45 bg-slate-900/92 backdrop-blur-md flex flex-wrap items-center justify-center sm:justify-between gap-1.5 min-w-0">
          {resolvedFullscreenBottom}
        </div>
      ) : undefined;

    return (
      <>
        <div
          className={
            expanded
              ? 'w-full h-full min-h-0 p-0 m-0 flex flex-col items-center justify-center overflow-hidden'
              : 'w-full flex flex-col items-center gap-2'
          }
        >
          {renderDedicatedToggleBar(expanded)}

          <FittedBoardBox
            fitMode={expanded ? 'contain' : 'bounded'}
            baseWidth={stageBaseWidth}
            maxScale={expanded ? 5 : boardSize === 'large' ? 2.4 : 1.6}
            minScale={0.25}
            maxViewportHeightRatio={boardSize === 'large' ? 0.78 : 0.74}
            zoomScale={zoomPercent / 100}
            padding={0}
            topEdgeBar={fullscreenTopEdgeBar}
            bottomEdgeBar={fullscreenBottomEdgeBar}
          >
            <div
              className={`w-full flex flex-col items-center select-none ${
                expanded ? 'gap-0.5' : 'gap-1'
              }`}
            >
              {shouldShowBars && (
                <div className="w-full">{renderPlayerStrip(topSide, expanded)}</div>
              )}
              <div className="w-full flex items-stretch justify-center gap-2" dir="ltr">
                {showEvalBar && (
                  <div
                    className={`${
                      isOversized ? 'w-7' : 'w-6'
                    } rounded-md bg-slate-950/35 border border-slate-400/45 relative overflow-hidden flex flex-col justify-between shrink-0`}
                    aria-label={t.evalBarAria(evaluationLabel)}
                  >
                    <div
                      className="absolute inset-x-0 bottom-0 bg-slate-100/85 transition-transform duration-300 ease-out origin-bottom"
                      style={{
                        height: '100%',
                        transform: `scaleY(${Math.max(4, Math.min(96, winPercentages.whitePct)) / 100})`,
                      }}
                    />
                    <span className="relative z-10 text-[11px] font-mono font-bold text-center pt-1 text-slate-100 mix-blend-difference tabular-nums">
                      {evaluationLabel.startsWith('-') ? evaluationLabel : ''}
                    </span>
                    <span className="relative z-10 text-[11px] font-mono font-bold text-center pb-1 text-slate-100 mix-blend-difference tabular-nums">
                      {!evaluationLabel.startsWith('-') ? evaluationLabel : ''}
                    </span>
                  </div>
                )}

                <div className="flex-1 min-w-0 select-none">
                  <div
                    className={`relative grid ${
                      isOversized
                        ? 'grid-cols-[22px_1fr_22px] grid-rows-[22px_1fr_22px]'
                        : 'grid-cols-[20px_1fr_20px] grid-rows-[20px_1fr_20px]'
                    } bg-[#0B101B]/90 border border-slate-700/80 rounded-xl p-1 shadow-xl`}
                  >
                    <div aria-hidden="true" />
                    <div className="grid grid-cols-8 items-center">
                      {orderedFiles.map((file) => (
                        <span
                          key={`top-${file}`}
                          className="text-center text-xs font-mono font-semibold text-slate-300 leading-none"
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
                          className="text-center text-xs font-mono font-semibold text-slate-300 leading-none"
                        >
                          {rank}
                        </span>
                      ))}
                    </div>

              <div
                ref={boardGridRef}
                {...gridPointerProps}
                className="relative aspect-square w-full border border-slate-700/90 rounded-md overflow-hidden shadow-inner touch-none select-none [-webkit-tap-highlight-color:transparent]"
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
                    const isLast = lastMove && (lastMove.from === sqName || lastMove.to === sqName);
                    const isHintFrom = hintSquares?.from === sqName;
                    const isHintTo = hintSquares?.to === sqName;
                    const isSelected = selectedSquare === sqName;
                    const isLegalTarget = legalTargets.has(sqName);
                    const isCheckedKing = checkSquare === sqName;
                    const hasOwnPiece = Boolean(cell && cell.color === turn);
                    const isDragOrigin = activeDrag?.fromSq === sqName;
                    const isDragHover =
                      activeDrag?.hoverSq === sqName && isLegalTarget;

                    let bgClass = isLight ? 'bg-[#EEEED2]' : 'bg-[#5B8B56]';
                    if (isLast) {
                      bgClass = isLight ? 'bg-amber-200/95' : 'bg-amber-500/88';
                    }
                    if (isHintFrom) {
                      bgClass = 'bg-cyan-500/80';
                    }
                    if (isHintTo) {
                      bgClass = 'bg-emerald-500/80';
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
                          !disabled && (hasOwnPiece || isLegalTarget) ? 'cursor-pointer' : 'cursor-default'
                        }`}
                      >
                        {pieceCode && !isDragOrigin && (
                          <ChessPieceSvg
                            piece={pieceCode}
                            className="w-[89%] h-[89%] pointer-events-none relative z-10"
                          />
                        )}

                        {(isHintFrom || isHintTo) && (
                          <span
                            className={`absolute inset-0.5 rounded-sm border-2 pointer-events-none z-20 ${
                              isHintFrom ? 'border-cyan-300' : 'border-emerald-300'
                            }`}
                          />
                        )}

                        {isLegalTarget && !pieceCode && (
                          <span className="w-3 h-3 rounded-full bg-cyan-900/45 pointer-events-none" />
                        )}
                        {isLegalTarget && pieceCode && (
                          <span className="absolute inset-1 rounded-full border-[3px] border-cyan-500/75 pointer-events-none" />
                        )}
                      </button>
                    );
                  })}
                </div>

                {(arrowGeom || altArrowGeom) && (
                  <svg
                    viewBox="0 0 100 100"
                    className="absolute inset-0 w-full h-full pointer-events-none z-30"
                    aria-hidden="true"
                  >
                    {altArrowGeom && (
                      <motion.g
                        key={altArrowGeom.key}
                        initial={prefersReducedMotion ? false : { opacity: 0, scale: 0.94 }}
                        animate={{ opacity: 1, scale: 1 }}
                        transition={{ duration: 0.2, ease: [0.16, 1, 0.3, 1] }}
                        style={{ transformOrigin: `${altArrowGeom.from.x}% ${altArrowGeom.from.y}%` }}
                      >
                        <circle
                          cx={altArrowGeom.to.x}
                          cy={altArrowGeom.to.y}
                          r="4.4"
                          fill="none"
                          stroke="#60A5FA"
                          strokeOpacity="0.65"
                          strokeWidth="0.65"
                        />
                        <polygon
                          points={altArrowGeom.points}
                          fill={altArrowGeom.color}
                          fillOpacity="0.82"
                          stroke="#0F172A"
                          strokeWidth="0.45"
                          strokeLinejoin="round"
                        />
                      </motion.g>
                    )}

                    {arrowGeom && (
                      <motion.g
                        key={arrowGeom.key}
                        initial={prefersReducedMotion ? false : { opacity: 0, scale: 0.94 }}
                        animate={{ opacity: 1, scale: 1 }}
                        transition={{ duration: 0.2, ease: [0.16, 1, 0.3, 1] }}
                        style={{ transformOrigin: `${arrowGeom.from.x}% ${arrowGeom.from.y}%` }}
                      >
                        <circle
                          cx={arrowGeom.to.x}
                          cy={arrowGeom.to.y}
                          r="4.8"
                          fill="none"
                          stroke={arrowGeom.color}
                          strokeOpacity="0.6"
                          strokeWidth="0.7"
                        />
                        <polygon
                          points={arrowGeom.points}
                          fill={arrowGeom.color}
                          fillOpacity="0.9"
                          stroke="#022C22"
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
                          className="text-center text-xs font-mono font-semibold text-slate-300 leading-none"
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
                          className="text-center text-xs font-mono font-semibold text-slate-300 leading-none"
                        >
                          {file}
                        </span>
                      ))}
                    </div>
                    <div aria-hidden="true" />
                  </div>
                </div>
              </div>
              {shouldShowBars && (
                <div className="w-full">{renderPlayerStrip(bottomSide, expanded)}</div>
              )}
            </div>
          </FittedBoardBox>

          {!expanded && bottomControls && (
            <div className="w-full pt-1.5 border-t border-slate-700/50">
              {bottomControls}
            </div>
          )}
        </div>

        {/* Floating dragged piece overlay rendered outside FittedBoardBox CSS transform for exact fixed viewport coordinates */}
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
      </>
    );
  };

  if (activeInternalFullscreen) {
    const fullscreenModal = (
      <div
        role="dialog"
        aria-modal="true"
        aria-label={fullscreenTitle ?? fullscreenCopy.expand}
        className="fixed inset-0 z-[100] w-full h-[100dvh] bg-[#0F172A]/82 backdrop-blur-xl p-0 m-0 flex flex-col overflow-hidden"
      >
        <div className="flex-1 min-h-0 w-full h-full p-0 m-0 flex items-center justify-center overflow-hidden">
          {renderBoardRow(true)}
        </div>
      </div>
    );

    if (typeof document !== 'undefined') {
      return createPortal(fullscreenModal, document.body);
    }

    return fullscreenModal;
  }

  return renderBoardRow(effectiveFullscreen);
};
