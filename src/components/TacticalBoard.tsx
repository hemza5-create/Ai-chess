import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { createPortal } from 'react-dom';
import { Chess } from 'chess.js';
import type { Square } from 'chess.js';
import { motion, useReducedMotion } from 'motion/react';
import { Maximize2, Minimize2 } from 'lucide-react';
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
  fullscreenTitle?: string;
  fullscreenHeaderExtra?: React.ReactNode;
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
  to: { x: number; y: number }
): { points: string; tip: { x: number; y: number } } | null {
  const dx = to.x - from.x;
  const dy = to.y - from.y;
  const dist = Math.hypot(dx, dy);
  if (dist < 4) return null;

  const ux = dx / dist;
  const uy = dy / dist;
  const nx = -uy;
  const ny = ux;

  const shaftHalfWidth = 1.25;
  const headHalfWidth = 3.1;
  const headLength = 4.4;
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
  fullscreenTitle,
  fullscreenHeaderExtra,
  onMoveAttempt,
}) => {
  const { language, t } = useLanguage();
  const [selectedSquare, setSelectedSquare] = useState<string | null>(null);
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
    const map: Record<SupportedLanguage, { expand: string; collapse: string }> = {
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
    return map[language] ?? map.en;
  }, [language]);

  const toggleFullscreen = useCallback(() => {
    if (!enableFullscreen) return;
    if (onToggleFullscreen) {
      onToggleFullscreen();
    } else {
      togglePersistedFullscreen();
    }
  }, [enableFullscreen, onToggleFullscreen, togglePersistedFullscreen]);

  useEffect(() => {
    setSelectedSquare(null);
  }, [fen]);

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
    const chess = new Chess(fen);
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
    const poly = buildArrowPolygon(from, to);
    if (!poly) return null;
    return {
      from,
      to,
      ...poly,
      color: target.color ?? '#10B981',
      key: `${target.from}-${target.to}-${target.color ?? 'default'}`,
    };
  }, [bestMoveArrow, hintSquares, orientation, showHintArrow]);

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

  const renderDedicatedToggleBar = (expanded: boolean) => {
    if (!enableFullscreen || expanded) return null;
    return (
      <div className="w-full flex items-center justify-end pb-1">
        <button
          type="button"
          data-board-fullscreen-toggle="true"
          onClick={toggleFullscreen}
          aria-pressed={expanded}
          title={expanded ? fullscreenCopy.collapse : fullscreenCopy.expand}
          className="min-h-[40px] inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-bold rounded-lg bg-cyan-500/20 hover:bg-cyan-500/35 text-cyan-100 border border-cyan-400/60 whitespace-nowrap transition-colors touch-manipulation cursor-pointer"
        >
          <Maximize2 className="w-3.5 h-3.5 shrink-0" />
          <span>{fullscreenCopy.expand}</span>
        </button>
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
        ? 620
        : 540
      : isOversized
      ? 580
      : 500;

    const fullscreenTopEdgeBar = expanded ? (
      <div className="w-full px-2 py-1 rounded-t-xl border border-b-0 border-slate-500/45 bg-slate-900/92 backdrop-blur-md flex flex-wrap items-center justify-between gap-1.5">
        <div className="flex flex-wrap items-center gap-1.5 min-w-0">
          {fullscreenTitle && (
            <span className="text-[11px] sm:text-xs font-bold text-white truncate max-w-[180px] sm:max-w-[260px]">
              {fullscreenTitle}
            </span>
          )}
          <span className="px-1.5 py-0.5 text-[11px] font-semibold rounded bg-slate-800/90 text-slate-100 border border-slate-600/70 whitespace-nowrap">
            {t.turnPrefix} {turn === 'w' ? t.whiteName : t.blackName}
          </span>
          {showEvalBar && (
            <span
              className="text-[11px] sm:text-xs font-mono font-bold text-cyan-200 tabular-nums"
              dir="ltr"
            >
              {evaluationLabel}
            </span>
          )}
        </div>

        <div className="flex flex-wrap items-center gap-1 shrink-0">
          {fullscreenHeaderExtra}
          {enableFullscreen && (
            <button
              type="button"
              data-board-fullscreen-toggle="true"
              onClick={toggleFullscreen}
              aria-pressed={true}
              className="min-h-[32px] inline-flex items-center gap-1 px-2.5 py-0.5 text-[11px] font-bold rounded-md bg-cyan-400 hover:bg-cyan-300 text-slate-950 whitespace-nowrap transition-colors touch-manipulation cursor-pointer"
            >
              <Minimize2 className="w-3.5 h-3.5 shrink-0" />
              <span>{fullscreenCopy.collapse}</span>
            </button>
          )}
        </div>
      </div>
    ) : undefined;

    return (
      <>
        <div
          className={
            expanded
              ? 'w-full h-full min-h-0 p-0 m-0 flex flex-col items-center justify-center overflow-hidden'
              : 'w-full flex flex-col items-center gap-1.5'
          }
        >
          {renderDedicatedToggleBar(expanded)}

          <FittedBoardBox
            fitMode={expanded ? 'contain' : 'bounded'}
            baseWidth={stageBaseWidth}
            maxScale={expanded ? 5 : boardSize === 'large' ? 2.2 : 1.5}
            minScale={0.25}
            maxViewportHeightRatio={boardSize === 'large' ? 0.84 : 0.78}
            padding={0}
            topEdgeBar={fullscreenTopEdgeBar}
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

                {arrowGeom && (
                  <svg
                    viewBox="0 0 100 100"
                    className="absolute inset-0 w-full h-full pointer-events-none z-30"
                    aria-hidden="true"
                  >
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
                        strokeOpacity="0.55"
                        strokeWidth="0.7"
                      />
                      <polygon
                        points={arrowGeom.points}
                        fill={arrowGeom.color}
                        fillOpacity="0.88"
                        stroke="#022C22"
                        strokeWidth="0.45"
                        strokeLinejoin="round"
                      />
                    </motion.g>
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
