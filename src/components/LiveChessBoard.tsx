import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { Chess, type Square } from 'chess.js';
import { ChessPieceSvg, type PieceCode } from './ChessPieces.tsx';

const FILES_WHITE = ['a', 'b', 'c', 'd', 'e', 'f', 'g', 'h'] as const;
const FILES_BLACK = ['h', 'g', 'f', 'e', 'd', 'c', 'b', 'a'] as const;
const RANKS_WHITE = ['8', '7', '6', '5', '4', '3', '2', '1'] as const;
const RANKS_BLACK = ['1', '2', '3', '4', '5', '6', '7', '8'] as const;
const PROMOTION_OPTIONS = ['q', 'r', 'b', 'n'] as const;
const DRAG_THRESHOLD_PX = 4;

type PromotionPiece = (typeof PROMOTION_OPTIONS)[number];

interface PendingPromotion {
  from: Square;
  to: Square;
  color: 'w' | 'b';
}

interface ActivePointerGesture {
  pointerId: number;
  from: Square;
  pieceCode: PieceCode;
  startX: number;
  startY: number;
  clientX: number;
  clientY: number;
  squareSizePx: number;
  wasAlreadySelected: boolean;
  moved: boolean;
}

export interface LiveChessBoardProps {
  fen: string;
  orientation: 'w' | 'b';
  playerColor?: 'w' | 'b' | null;
  interactive?: boolean;
  lastMoveFrom?: string | null;
  lastMoveTo?: string | null;
  onMove?: (from: Square, to: Square, promotion?: PromotionPiece) => void;
}

function toPieceCode(color: 'w' | 'b', type: string): PieceCode {
  return `${color}${type.toUpperCase()}` as PieceCode;
}

function buildLiveOverlayTransform(clientX: number, clientY: number, squareSizePx: number): string {
  const half = Math.max(36, squareSizePx) / 2;
  return `translate3d(${(clientX - half).toFixed(1)}px, ${(clientY - half).toFixed(1)}px, 0) scale(1.15)`;
}

export const LiveChessBoard: React.FC<LiveChessBoardProps> = ({
  fen,
  orientation,
  playerColor = null,
  interactive = false,
  lastMoveFrom = null,
  lastMoveTo = null,
  onMove,
}) => {
  const gridRef = useRef<HTMLDivElement | null>(null);
  const cachedRectRef = useRef<DOMRect | null>(null);
  const dragOverlayRef = useRef<HTMLDivElement | null>(null);
  const gestureRef = useRef<ActivePointerGesture | null>(null);

  const [selectedSquare, setSelectedSquare] = useState<Square | null>(null);
  const [draggingGesture, setDraggingGesture] = useState<{
    from: Square;
    pieceCode: PieceCode;
    clientX: number;
    clientY: number;
    squareSizePx: number;
  } | null>(null);
  const [hoverSquare, setHoverSquare] = useState<Square | null>(null);
  const [pendingPromotion, setPendingPromotion] = useState<PendingPromotion | null>(null);

  const draggingFrom = draggingGesture?.from ?? null;

  const files = orientation === 'w' ? FILES_WHITE : FILES_BLACK;
  const ranks = orientation === 'w' ? RANKS_WHITE : RANKS_BLACK;

  const chess = useMemo(() => {
    try {
      return new Chess(fen);
    } catch {
      return new Chess();
    }
  }, [fen]);

  const turn = chess.turn();
  const canPlayNow = interactive && Boolean(onMove) && (!playerColor || playerColor === turn);

  // Clear transient selection/drag whenever the board state or side changes
  useEffect(() => {
    gestureRef.current = null;
    cachedRectRef.current = null;
    setSelectedSquare(null);
    setDraggingGesture(null);
    setHoverSquare(null);
    setPendingPromotion(null);
  }, [fen, interactive, orientation]);

  const pieceMap = useMemo(() => {
    const map = new Map<Square, { color: 'w' | 'b'; type: string; code: PieceCode }>();
    const board = chess.board();
    for (let r = 0; r < 8; r++) {
      for (let f = 0; f < 8; f++) {
        const cell = board[r][f];
        if (cell) {
          map.set(cell.square as Square, {
            color: cell.color,
            type: cell.type,
            code: toPieceCode(cell.color, cell.type),
          });
        }
      }
    }
    return map;
  }, [chess]);

  const checkedKingSquare = useMemo<Square | null>(() => {
    if (!chess.inCheck()) return null;
    for (const [sq, piece] of pieceMap.entries()) {
      if (piece.type === 'k' && piece.color === turn) {
        return sq;
      }
    }
    return null;
  }, [chess, pieceMap, turn]);

  const activeSourceSquare = draggingFrom ?? selectedSquare;

  const legalTargets = useMemo(() => {
    const map = new Map<Square, { isCapture: boolean; isPromotion: boolean }>();
    if (!canPlayNow || !activeSourceSquare) return map;
    const moves = chess.moves({ square: activeSourceSquare, verbose: true });
    for (const move of moves) {
      const target = move.to as Square;
      const isCapture = Boolean(move.captured) || move.flags.includes('e');
      const isPromotion = Boolean(move.promotion) || move.flags.includes('p');
      const prev = map.get(target);
      map.set(target, {
        isCapture: prev ? prev.isCapture || isCapture : isCapture,
        isPromotion: prev ? prev.isPromotion || isPromotion : isPromotion,
      });
    }
    return map;
  }, [canPlayNow, activeSourceSquare, chess]);

  const isOwnMovablePiece = useCallback(
    (sq: Square): boolean => {
      if (!canPlayNow) return false;
      const piece = pieceMap.get(sq);
      if (!piece) return false;
      if (piece.color !== turn) return false;
      if (playerColor && piece.color !== playerColor) return false;
      return true;
    },
    [canPlayNow, pieceMap, turn, playerColor]
  );

  const attemptMove = useCallback(
    (from: Square, to: Square): boolean => {
      if (!canPlayNow || !onMove || from === to) return false;
      const matching = chess
        .moves({ square: from, verbose: true })
        .filter((m) => m.to === to);
      if (matching.length === 0) return false;

      const needsPromotion = matching.some((m) => Boolean(m.promotion) || m.flags.includes('p'));
      if (needsPromotion) {
        const piece = pieceMap.get(from);
        setPendingPromotion({ from, to, color: piece?.color ?? turn });
        setSelectedSquare(null);
        setDraggingGesture(null);
        setHoverSquare(null);
        return true;
      }

      setSelectedSquare(null);
      setDraggingGesture(null);
      setHoverSquare(null);
      onMove(from, to);
      return true;
    },
    [canPlayNow, onMove, chess, pieceMap, turn]
  );

  const resolveSquareFromRect = useCallback(
    (rect: DOMRect, clientX: number, clientY: number): Square | null => {
      if (rect.width <= 0 || rect.height <= 0) return null;
      const relX = clientX - rect.left;
      const relY = clientY - rect.top;
      if (relX < 0 || relY < 0 || relX >= rect.width || relY >= rect.height) {
        return null;
      }
      const col = Math.min(7, Math.max(0, Math.floor((relX / rect.width) * 8)));
      const row = Math.min(7, Math.max(0, Math.floor((relY / rect.height) * 8)));
      return `${files[col]}${ranks[row]}` as Square;
    },
    [files, ranks]
  );

  // Unified pointer handler eliminates mobile touchstart + synthetic click double-firing
  // and handles tap-to-move and GPU-accelerated drag-and-drop identically on Android, iOS, and desktop.
  const handleGridPointerDown = useCallback(
    (event: React.PointerEvent<HTMLDivElement>) => {
      if (!canPlayNow || pendingPromotion) return;
      if (event.pointerType === 'mouse' && event.button !== 0) return;

      const gridEl = gridRef.current;
      if (!gridEl) return;
      const rect = gridEl.getBoundingClientRect();
      cachedRectRef.current = rect;

      const sq = resolveSquareFromRect(rect, event.clientX, event.clientY);
      if (!sq) return;

      if (selectedSquare && sq !== selectedSquare && attemptMove(selectedSquare, sq)) {
        gestureRef.current = null;
        cachedRectRef.current = null;
        return;
      }

      if (isOwnMovablePiece(sq)) {
        const pieceInfo = pieceMap.get(sq);
        if (!pieceInfo) return;
        const wasAlreadySelected = selectedSquare === sq;
        gestureRef.current = {
          pointerId: event.pointerId,
          from: sq,
          pieceCode: pieceInfo.code,
          startX: event.clientX,
          startY: event.clientY,
          clientX: event.clientX,
          clientY: event.clientY,
          squareSizePx: rect.width / 8,
          wasAlreadySelected,
          moved: false,
        };
        setSelectedSquare(sq);
        try {
          event.currentTarget.setPointerCapture(event.pointerId);
        } catch {
          // Ignore pointer capture rejection in constrained webviews
        }
      } else {
        gestureRef.current = null;
        cachedRectRef.current = null;
        setSelectedSquare(null);
      }
    },
    [
      canPlayNow,
      pendingPromotion,
      resolveSquareFromRect,
      selectedSquare,
      attemptMove,
      isOwnMovablePiece,
      pieceMap,
    ]
  );

  const handleGridPointerMove = useCallback(
    (event: React.PointerEvent<HTMLDivElement>) => {
      const gesture = gestureRef.current;
      if (!gesture || gesture.pointerId !== event.pointerId) return;

      const gridEl = gridRef.current;
      const rect = cachedRectRef.current ?? gridEl?.getBoundingClientRect() ?? null;
      if (!rect) return;
      cachedRectRef.current = rect;

      gesture.clientX = event.clientX;
      gesture.clientY = event.clientY;
      gesture.squareSizePx = rect.width / 8;

      if (!gesture.moved) {
        const distance = Math.hypot(event.clientX - gesture.startX, event.clientY - gesture.startY);
        if (distance < DRAG_THRESHOLD_PX) return;
        gesture.moved = true;
        setDraggingGesture({
          from: gesture.from,
          pieceCode: gesture.pieceCode,
          clientX: event.clientX,
          clientY: event.clientY,
          squareSizePx: gesture.squareSizePx,
        });
      }

      if (dragOverlayRef.current) {
        dragOverlayRef.current.style.transform = buildLiveOverlayTransform(
          event.clientX,
          event.clientY,
          gesture.squareSizePx
        );
      }

      const over = resolveSquareFromRect(rect, event.clientX, event.clientY);
      setHoverSquare((prev) => (prev === over ? prev : over));
    },
    [resolveSquareFromRect]
  );

  const handleGridPointerUp = useCallback(
    (event: React.PointerEvent<HTMLDivElement>) => {
      const gesture = gestureRef.current;
      if (!gesture || gesture.pointerId !== event.pointerId) return;
      gestureRef.current = null;

      const rect = cachedRectRef.current ?? gridRef.current?.getBoundingClientRect() ?? null;
      cachedRectRef.current = null;

      try {
        if (event.currentTarget.hasPointerCapture(event.pointerId)) {
          event.currentTarget.releasePointerCapture(event.pointerId);
        }
      } catch {
        // Ignore release errors
      }

      setDraggingGesture(null);
      setHoverSquare(null);

      if (gesture.moved && rect) {
        const target = resolveSquareFromRect(rect, event.clientX, event.clientY);
        if (target && target !== gesture.from) {
          attemptMove(gesture.from, target);
        }
        return;
      }

      if (gesture.wasAlreadySelected) {
        setSelectedSquare(null);
      }
    },
    [resolveSquareFromRect, attemptMove]
  );

  const handleGridPointerCancel = useCallback((event: React.PointerEvent<HTMLDivElement>) => {
    const gesture = gestureRef.current;
    if (gesture && gesture.pointerId === event.pointerId) {
      gestureRef.current = null;
    }
    cachedRectRef.current = null;
    setDraggingGesture(null);
    setHoverSquare(null);
  }, []);

  const handleSquareKeyDown = useCallback(
    (event: React.KeyboardEvent<HTMLButtonElement>, sq: Square) => {
      if (event.key !== 'Enter' && event.key !== ' ') return;
      event.preventDefault();
      if (!canPlayNow || pendingPromotion) return;
      if (selectedSquare) {
        if (selectedSquare === sq) {
          setSelectedSquare(null);
          return;
        }
        if (attemptMove(selectedSquare, sq)) return;
      }
      setSelectedSquare(isOwnMovablePiece(sq) ? sq : null);
    },
    [canPlayNow, pendingPromotion, selectedSquare, attemptMove, isOwnMovablePiece]
  );

  const handlePromotionChoice = useCallback(
    (promo: PromotionPiece) => {
      if (!pendingPromotion || !onMove) return;
      const { from, to } = pendingPromotion;
      setPendingPromotion(null);
      onMove(from, to, promo);
    },
    [pendingPromotion, onMove]
  );

  const normalizedLastFrom = lastMoveFrom ? lastMoveFrom.toLowerCase() : '';
  const normalizedLastTo = lastMoveTo ? lastMoveTo.toLowerCase() : '';

  return (
    <div
      dir="ltr"
      className="w-full select-none rounded-lg bg-[#1d1c19] p-1 sm:p-1.5 shadow-[0_14px_38px_rgba(0,0,0,0.48)] border border-white/[0.08]"
    >
      <div className="grid grid-cols-[16px_1fr_16px] sm:grid-cols-[20px_1fr_20px] grid-rows-[16px_1fr_16px] sm:grid-rows-[20px_1fr_20px] items-center">
        {/* Top-left corner spacer */}
        <div aria-hidden="true" />

        {/* Top file coordinates */}
        <div className="grid grid-cols-8 w-full" aria-hidden="true">
          {files.map((file) => (
            <span
              key={`top-${file}`}
              className="text-center text-[10px] sm:text-[11px] font-bold leading-none text-[#b8b5b0] uppercase tracking-wider"
            >
              {file}
            </span>
          ))}
        </div>

        {/* Top-right corner spacer */}
        <div aria-hidden="true" />

        {/* Left rank coordinates */}
        <div className="grid grid-rows-8 h-full" aria-hidden="true">
          {ranks.map((rank) => (
            <span
              key={`left-${rank}`}
              className="flex items-center justify-center text-[10px] sm:text-[11px] font-bold leading-none text-[#b8b5b0] tabular-nums"
            >
              {rank}
            </span>
          ))}
        </div>

        {/* Main 8x8 high-contrast board */}
        <div
          ref={gridRef}
          onPointerDown={handleGridPointerDown}
          onPointerMove={handleGridPointerMove}
          onPointerUp={handleGridPointerUp}
          onPointerCancel={handleGridPointerCancel}
          className="relative grid grid-cols-8 grid-rows-8 aspect-square w-full overflow-hidden rounded-[3px] touch-none select-none [-webkit-tap-highlight-color:transparent]"
        >
          {ranks.map((rank, rowIdx) =>
            files.map((file, colIdx) => {
              const sq = `${file}${rank}` as Square;
              const isLight = (rowIdx + colIdx) % 2 === 0;
              const isLastMove = sq === normalizedLastFrom || sq === normalizedLastTo;
              const isSelected = sq === selectedSquare || sq === draggingFrom;
              const isCheckedKing = sq === checkedKingSquare;
              const isDropHover = Boolean(draggingFrom) && hoverSquare === sq;
              const legal = legalTargets.get(sq);
              const piece = pieceMap.get(sq);
              const movable = isOwnMovablePiece(sq);

              let squareBg = isLight ? 'bg-[#ebecd0]' : 'bg-[#739552]';
              if (isLastMove) {
                squareBg = isLight ? 'bg-[#f5f682]' : 'bg-[#b9ca43]';
              }
              if (isSelected) {
                squareBg = isLight ? 'bg-[#f7f769]' : 'bg-[#bbcb2b]';
              }

              return (
                <button
                  key={sq}
                  type="button"
                  data-chess-square="true"
                  aria-label={piece ? `${sq} ${piece.code}` : sq}
                  onKeyDown={(event) => handleSquareKeyDown(event, sq)}
                  className={[
                    'relative flex items-center justify-center w-full h-full p-0 border-0 focus:outline-none touch-none select-none',
                    squareBg,
                    movable || legal ? 'cursor-pointer' : 'cursor-default',
                    isDropHover ? 'ring-3 sm:ring-4 ring-inset ring-white/85 z-10' : '',
                  ].join(' ')}
                >
                  {isCheckedKing && (
                    <span
                      aria-hidden="true"
                      className="pointer-events-none absolute inset-0 bg-[radial-gradient(circle_at_center,rgba(255,66,66,0.95)_0%,rgba(214,34,34,0.78)_56%,rgba(160,16,16,0.08)_100%)]"
                    />
                  )}

                  {piece && draggingFrom !== sq && (
                    <span className="pointer-events-none relative z-10 flex items-center justify-center w-[90%] h-[90%]">
                      <ChessPieceSvg piece={piece.code} className="w-full h-full" />
                    </span>
                  )}

                  {legal && !legal.isCapture && (
                    <span
                      aria-hidden="true"
                      className="pointer-events-none absolute z-20 w-[31%] h-[31%] rounded-full bg-black/22"
                    />
                  )}

                  {legal && legal.isCapture && (
                    <span
                      aria-hidden="true"
                      className="pointer-events-none absolute z-20 w-[88%] h-[88%] rounded-full border-[5px] sm:border-[6px] border-black/24"
                    />
                  )}
                </button>
              );
            })
          )}

          {/* Pawn promotion overlay */}
          {pendingPromotion && (
            <div
              onPointerDown={(event) => event.stopPropagation()}
              className="absolute inset-0 z-30 flex items-center justify-center bg-black/60 backdrop-blur-[2px] p-4"
            >
              <div
                dir="rtl"
                className="w-full max-w-[290px] rounded-xl bg-[#262421] border border-white/12 p-4 shadow-2xl"
              >
                <p className="text-center text-sm font-bold text-white mb-3">اختر قطعة الترقية</p>
                <div className="grid grid-cols-4 gap-2" dir="ltr">
                  {PROMOTION_OPTIONS.map((promo) => (
                    <button
                      key={promo}
                      type="button"
                      onClick={() => handlePromotionChoice(promo)}
                      className="aspect-square rounded-lg bg-[#363431] hover:bg-[#81b64c] border border-white/10 p-1.5 transition-colors cursor-pointer flex items-center justify-center"
                    >
                      <ChessPieceSvg
                        piece={toPieceCode(pendingPromotion.color, promo)}
                        className="w-full h-full"
                      />
                    </button>
                  ))}
                </div>
                <button
                  type="button"
                  onClick={() => setPendingPromotion(null)}
                  className="mt-3 w-full h-9 rounded-lg bg-[#363431] hover:bg-[#45423e] text-xs font-semibold text-[#c7c5c2] transition-colors cursor-pointer"
                >
                  إلغاء
                </button>
              </div>
            </div>
          )}
        </div>

        {/* Right rank coordinates */}
        <div className="grid grid-rows-8 h-full" aria-hidden="true">
          {ranks.map((rank) => (
            <span
              key={`right-${rank}`}
              className="flex items-center justify-center text-[10px] sm:text-[11px] font-bold leading-none text-[#b8b5b0] tabular-nums"
            >
              {rank}
            </span>
          ))}
        </div>

        {/* Bottom-left corner spacer */}
        <div aria-hidden="true" />

        {/* Bottom file coordinates */}
        <div className="grid grid-cols-8 w-full" aria-hidden="true">
          {files.map((file) => (
            <span
              key={`bottom-${file}`}
              className="text-center text-[10px] sm:text-[11px] font-bold leading-none text-[#b8b5b0] uppercase tracking-wider"
            >
              {file}
            </span>
          ))}
        </div>

        {/* Bottom-right corner spacer */}
        <div aria-hidden="true" />
      </div>

      {draggingGesture &&
        typeof document !== 'undefined' &&
        createPortal(
          <div
            ref={dragOverlayRef}
            aria-hidden="true"
            className="fixed top-0 left-0 pointer-events-none z-[120] will-change-transform"
            style={{
              width: `${Math.max(36, draggingGesture.squareSizePx)}px`,
              height: `${Math.max(36, draggingGesture.squareSizePx)}px`,
              transform: buildLiveOverlayTransform(
                draggingGesture.clientX,
                draggingGesture.clientY,
                draggingGesture.squareSizePx
              ),
            }}
          >
            <ChessPieceSvg piece={draggingGesture.pieceCode} className="w-full h-full" />
          </div>,
          document.body
        )}
    </div>
  );
};
