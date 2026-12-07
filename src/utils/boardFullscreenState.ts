import { useCallback, useEffect, useState } from 'react';

const STORAGE_KEY_PREFIX = 'chess_board_fullscreen_v1:';
const CHANGE_EVENT = 'chess:board-fullscreen-change';

const memoryFallbackMap = new Map<string, boolean>();

function resolveStorageKey(boardKey: string): string {
  return `${STORAGE_KEY_PREFIX}${boardKey || 'default'}`;
}

export function getPersistedBoardFullscreen(boardKey = 'default'): boolean {
  const storageKey = resolveStorageKey(boardKey);
  try {
    if (typeof window !== 'undefined' && window.localStorage) {
      return window.localStorage.getItem(storageKey) === '1';
    }
  } catch {
    // Fallback to in-memory map in restricted contexts
  }
  return memoryFallbackMap.get(storageKey) ?? false;
}

export function setPersistedBoardFullscreen(next: boolean, boardKey = 'default'): void {
  const storageKey = resolveStorageKey(boardKey);
  memoryFallbackMap.set(storageKey, next);
  try {
    if (typeof window !== 'undefined' && window.localStorage) {
      window.localStorage.setItem(storageKey, next ? '1' : '0');
    }
  } catch {
    // Ignore storage write errors
  }
  if (typeof window !== 'undefined') {
    window.dispatchEvent(
      new CustomEvent<{ boardKey: string; value: boolean }>(CHANGE_EVENT, {
        detail: { boardKey: boardKey || 'default', value: next },
      })
    );
  }
}

/**
 * Shared persistent fullscreen toggle state scoped per board mode key.
 * Persists across moves, board resets, new games, mode transitions (e.g. warmup -> live match),
 * and full page reloads until explicitly toggled off by the user.
 */
export function usePersistedBoardFullscreen(boardKey = 'default'): readonly [
  boolean,
  (next: boolean | ((prev: boolean) => boolean)) => void,
  () => void
] {
  const normalizedKey = boardKey || 'default';
  const [isFullscreen, setLocalState] = useState<boolean>(() =>
    getPersistedBoardFullscreen(normalizedKey)
  );

  useEffect(() => {
    setLocalState(getPersistedBoardFullscreen(normalizedKey));

    const handleCustomEvent = (e: Event) => {
      const detail = (e as CustomEvent<{ boardKey?: string; value?: boolean }>).detail;
      if (detail && detail.boardKey === normalizedKey && typeof detail.value === 'boolean') {
        setLocalState(detail.value);
      }
    };

    const storageKey = resolveStorageKey(normalizedKey);
    const handleStorage = (e: StorageEvent) => {
      if (e.key === storageKey) {
        setLocalState(e.newValue === '1');
      }
    };

    window.addEventListener(CHANGE_EVENT, handleCustomEvent);
    window.addEventListener('storage', handleStorage);
    return () => {
      window.removeEventListener(CHANGE_EVENT, handleCustomEvent);
      window.removeEventListener('storage', handleStorage);
    };
  }, [normalizedKey]);

  const setFullscreen = useCallback(
    (next: boolean | ((prev: boolean) => boolean)) => {
      const resolved =
        typeof next === 'function'
          ? next(getPersistedBoardFullscreen(normalizedKey))
          : next;
      setPersistedBoardFullscreen(resolved, normalizedKey);
      setLocalState(resolved);
    },
    [normalizedKey]
  );

  const toggleFullscreen = useCallback(() => {
    const resolved = !getPersistedBoardFullscreen(normalizedKey);
    setPersistedBoardFullscreen(resolved, normalizedKey);
    setLocalState(resolved);
  }, [normalizedKey]);

  return [isFullscreen, setFullscreen, toggleFullscreen] as const;
}

/**
 * Prevents background page scrolling while a fullscreen chessboard overlay is open
 * so rapid touch dragging never scrolls the underlying page.
 */
export function useFullscreenBodyScrollLock(active: boolean): void {
  useEffect(() => {
    if (!active || typeof document === 'undefined') return;
    const prevOverflow = document.body.style.overflow;
    const prevOverscroll = document.documentElement.style.overscrollBehavior;
    document.body.style.overflow = 'hidden';
    document.documentElement.style.overscrollBehavior = 'none';
    return () => {
      document.body.style.overflow = prevOverflow;
      document.documentElement.style.overscrollBehavior = prevOverscroll;
    };
  }, [active]);
}
