import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type React from 'react';
import { Chess } from 'chess.js';
import type { Square } from 'chess.js';
import type { BoardOrientation } from '../types/chess.ts';
import type { PieceCode } from '../components/ChessPieces.tsx';

const FILES = ['a', 'b', 'c', 'd', 'e', 'f', 'g', 'h'];
const RANKS = ['8', '7', '6', '5', '4', '3', '2', '1'];

export interface DragOverlayState {
  pointerId: number;
  fromSq: string;
  piece: PieceCode;
  clientX: number;
  clientY: number;
  startX: number;
  startY: number;
  hasMoved: boolean;
  hoverSq: string | null;
  squareSizePx: number;
}

interface UseFastBoardPointerOptions {
  fen: string;
  orientation: BoardOrientation;
  disabled?: boolean;
  selectedSquare: string | null;
  setSelectedSquare: React.Dispatch<React.SetStateAction<string | null>>;
  legalTargets: Set<string>;
  promotionMoves: Set<string>;
  onCommitMove: (from: string, to: string, promotion?: string) => void;
}

function getSquareFromPoint(
  rect: DOMRect,
  clientX: number,
  clientY: number,
  orientation: BoardOrientation
): string | null {
  if (rect.width <= 0 || rect.height <= 0) return null;
  const relX = (clientX - rect.left) / rect.width;
  const relY = (clientY - rect.top) / rect.height;
  if (relX < 0 || relX >= 1 || relY < 0 || relY >= 1) return null;
  const col = Math.min(7, Math.max(0, Math.floor(relX * 8)));
  const row = Math.min(7, Math.max(0, Math.floor(relY * 8)));
  const boardCol = orientation === 'white' ? col : 7 - col;
  const boardRow = orientation === 'white' ? row : 7 - row;
  return `${FILES[boardCol]}${RANKS[boardRow]}`;
}

function buildOverlayTransform(clientX: number, clientY: number, squareSizePx: number): string {
  const half = Math.max(36, squareSizePx) / 2;
  return `translate3d(${(clientX - half).toFixed(1)}px, ${(clientY - half).toFixed(1)}px, 0) scale(1.12)`;
}

export function useFastBoardPointer({
  fen,
  orientation,
  disabled = false,
  selectedSquare,
  setSelectedSquare,
  legalTargets,
  promotionMoves,
  onCommitMove,
}: UseFastBoardPointerOptions) {
  const boardGridRef = useRef<HTMLDivElement | null>(null);
  const dragOverlayRef = useRef<HTMLDivElement | null>(null);
  const cachedRectRef = useRef<DOMRect | null>(null);
  const [dragState, setDragState] = useState<DragOverlayState | null>(null);
  const dragRef = useRef<DragOverlayState | null>(null);
  const dragLegalTargetsRef = useRef<Set<string>>(new Set());
  const dragPromoTargetsRef = useRef<Set<string>>(new Set());
  const deselectOnUpRef = useRef<string | null>(null);

  const parsedChess = useMemo(() => {
    try {
      return new Chess(fen);
    } catch {
      return null;
    }
  }, [fen]);

  useEffect(() => {
    dragRef.current = null;
    cachedRectRef.current = null;
    dragLegalTargetsRef.current = new Set();
    dragPromoTargetsRef.current = new Set();
    deselectOnUpRef.current = null;
    setDragState(null);
  }, [fen, disabled]);

  const computeLegalForSquare = useCallback(
    (sqName: string): { targets: Set<string>; promos: Set<string> } => {
      const targets = new Set<string>();
      const promos = new Set<string>();
      if (!parsedChess) return { targets, promos };
      try {
        const moves = parsedChess.moves({ square: sqName as Square, verbose: true });
        for (const m of moves) {
          targets.add(m.to);
          if (m.promotion) promos.add(m.to);
        }
      } catch {
        // ignore invalid square
      }
      return { targets, promos };
    },
    [parsedChess]
  );

  const getSquarePiece = useCallback(
    (sqName: string): { piece: PieceCode; isOwn: boolean } | null => {
      if (!parsedChess) return null;
      try {
        const piece = parsedChess.get(sqName as Square);
        if (!piece) return null;
        return {
          piece: `${piece.color}${piece.type.toUpperCase()}` as PieceCode,
          isOwn: piece.color === parsedChess.turn(),
        };
      } catch {
        return null;
      }
    },
    [parsedChess]
  );

  const handlePointerDown = useCallback(
    (e: React.PointerEvent<HTMLDivElement>) => {
      if (disabled) return;
      if (e.pointerType === 'mouse' && e.button !== 0) return;

      const gridEl = boardGridRef.current;
      if (!gridEl) return;

      const rect = gridEl.getBoundingClientRect();
      cachedRectRef.current = rect;
      const sq = getSquareFromPoint(rect, e.clientX, e.clientY, orientation);
      if (!sq) return;

      // 1. Instant tap-to-move on finger/pointer contact when a target square is touched
      if (selectedSquare && legalTargets.has(sq)) {
        e.preventDefault();
        const promo = promotionMoves.has(sq) ? 'q' : undefined;
        onCommitMove(selectedSquare, sq, promo);
        setSelectedSquare(null);
        deselectOnUpRef.current = null;
        dragRef.current = null;
        cachedRectRef.current = null;
        setDragState(null);
        return;
      }

      const info = getSquarePiece(sq);

      // 2. Selecting own piece immediately on pointerdown + arming zero-delay drag
      if (info?.isOwn) {
        e.preventDefault();
        try {
          gridEl.setPointerCapture?.(e.pointerId);
        } catch {
          // ignore if capture is unsupported
        }

        deselectOnUpRef.current = selectedSquare === sq ? sq : null;
        setSelectedSquare(sq);

        const { targets, promos } = computeLegalForSquare(sq);
        dragLegalTargetsRef.current = targets;
        dragPromoTargetsRef.current = promos;

        const nextDrag: DragOverlayState = {
          pointerId: e.pointerId,
          fromSq: sq,
          piece: info.piece,
          clientX: e.clientX,
          clientY: e.clientY,
          startX: e.clientX,
          startY: e.clientY,
          hasMoved: false,
          hoverSq: sq,
          squareSizePx: rect.width / 8,
        };
        dragRef.current = nextDrag;
        return;
      }

      // 3. Tapped empty or opponent non-target square -> clear selection immediately
      deselectOnUpRef.current = null;
      setSelectedSquare(null);
    },
    [
      computeLegalForSquare,
      disabled,
      getSquarePiece,
      legalTargets,
      onCommitMove,
      orientation,
      promotionMoves,
      selectedSquare,
      setSelectedSquare,
    ]
  );

  const handlePointerMove = useCallback(
    (e: React.PointerEvent<HTMLDivElement>) => {
      const current = dragRef.current;
      if (!current || current.pointerId !== e.pointerId) return;
      const gridEl = boardGridRef.current;
      if (!gridEl) return;

      const rect = cachedRectRef.current ?? gridEl.getBoundingClientRect();
      cachedRectRef.current = rect;

      const dist = Math.hypot(e.clientX - current.startX, e.clientY - current.startY);
      const hasMoved = current.hasMoved || dist > 4;
      const hoverSq = getSquareFromPoint(rect, e.clientX, e.clientY, orientation);
      const squareSizePx = rect.width / 8;

      const updated: DragOverlayState = {
        ...current,
        clientX: e.clientX,
        clientY: e.clientY,
        hasMoved,
        hoverSq,
        squareSizePx,
      };
      dragRef.current = updated;

      if (hasMoved) {
        // Direct GPU transform update for 60–120fps tracking with zero React re-renders
        if (dragOverlayRef.current) {
          dragOverlayRef.current.style.transform = buildOverlayTransform(
            e.clientX,
            e.clientY,
            squareSizePx
          );
        }
        // Only trigger a React render when drag begins or the hovered square changes
        if (!current.hasMoved || current.hoverSq !== hoverSq) {
          setDragState(updated);
        }
      }
    },
    [orientation]
  );

  const finishPointerDrag = useCallback(
    (e: React.PointerEvent<HTMLDivElement>, cancelled: boolean) => {
      const current = dragRef.current;
      if (!current || current.pointerId !== e.pointerId) return;

      const gridEl = boardGridRef.current;
      const rect = cachedRectRef.current ?? gridEl?.getBoundingClientRect() ?? null;
      try {
        if (gridEl?.hasPointerCapture?.(e.pointerId)) {
          gridEl.releasePointerCapture(e.pointerId);
        }
      } catch {
        // ignore
      }

      dragRef.current = null;
      cachedRectRef.current = null;
      setDragState(null);

      if (cancelled || disabled) {
        deselectOnUpRef.current = null;
        return;
      }

      if (current.hasMoved && rect) {
        const dropSq = getSquareFromPoint(rect, e.clientX, e.clientY, orientation);
        if (
          dropSq &&
          dropSq !== current.fromSq &&
          dragLegalTargetsRef.current.has(dropSq)
        ) {
          const promo = dragPromoTargetsRef.current.has(dropSq) ? 'q' : undefined;
          onCommitMove(current.fromSq, dropSq, promo);
          setSelectedSquare(null);
          deselectOnUpRef.current = null;
          return;
        }
      } else if (deselectOnUpRef.current === current.fromSq) {
        setSelectedSquare(null);
      }

      deselectOnUpRef.current = null;
    },
    [disabled, onCommitMove, orientation, setSelectedSquare]
  );

  const handlePointerUp = useCallback(
    (e: React.PointerEvent<HTMLDivElement>) => finishPointerDrag(e, false),
    [finishPointerDrag]
  );

  const handlePointerCancel = useCallback(
    (e: React.PointerEvent<HTMLDivElement>) => finishPointerDrag(e, true),
    [finishPointerDrag]
  );

  const handleKeyboardSquareClick = useCallback(
    (sqName: string, hasOwnPiece: boolean, e: React.MouseEvent<HTMLButtonElement>) => {
      // Only handle genuine keyboard activations (Enter/Space have detail === 0)
      if (e.detail !== 0 || disabled) return;
      if (selectedSquare && legalTargets.has(sqName)) {
        const promo = promotionMoves.has(sqName) ? 'q' : undefined;
        onCommitMove(selectedSquare, sqName, promo);
        setSelectedSquare(null);
        return;
      }
      if (selectedSquare === sqName) {
        setSelectedSquare(null);
        return;
      }
      setSelectedSquare(hasOwnPiece ? sqName : null);
    },
    [disabled, legalTargets, onCommitMove, promotionMoves, selectedSquare, setSelectedSquare]
  );

  return {
    boardGridRef,
    dragOverlayRef,
    activeDrag: dragState?.hasMoved ? dragState : null,
    gridPointerProps: {
      onPointerDown: handlePointerDown,
      onPointerMove: handlePointerMove,
      onPointerUp: handlePointerUp,
      onPointerCancel: handlePointerCancel,
    },
    handleKeyboardSquareClick,
  };
}
