import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  AlertTriangle,
  Clock,
  Pause,
  Play,
  RotateCcw,
  Volume2,
  VolumeX,
} from 'lucide-react';
import {
  playLowTimeAlertSound,
  playTimeoutFlagSound,
  unlockAudioContext,
} from '../utils/soundEffects.ts';
import type { BoardOrientation } from '../types/chess.ts';

export type ChessClockPresetId = '3+2' | '5+0' | '10+0' | '15+10';

export interface ChessClockPreset {
  id: ChessClockPresetId;
  label: string;
  initialMs: number;
  incrementMs: number;
}

export const CHESS_CLOCK_PRESETS: Record<ChessClockPresetId, ChessClockPreset> = {
  '3+2': {
    id: '3+2',
    label: '3+2',
    initialMs: 3 * 60 * 1000,
    incrementMs: 2 * 1000,
  },
  '5+0': {
    id: '5+0',
    label: '5+0',
    initialMs: 5 * 60 * 1000,
    incrementMs: 0,
  },
  '10+0': {
    id: '10+0',
    label: '10+0',
    initialMs: 10 * 60 * 1000,
    incrementMs: 0,
  },
  '15+10': {
    id: '15+10',
    label: '15+10',
    initialMs: 15 * 60 * 1000,
    incrementMs: 10 * 1000,
  },
};

export const LOW_TIME_WARNING_MS = 20_000;
export const CRITICAL_TIME_WARNING_MS = 10_000;

export function formatChessClockMs(ms: number, showTenthsUnder20s = true): string {
  const safeMs = Math.max(0, ms);
  if (safeMs === 0) {
    return showTenthsUnder20s ? '00:00.0' : '00:00';
  }
  if (showTenthsUnder20s && safeMs < LOW_TIME_WARNING_MS) {
    const totalTenths = Math.ceil(safeMs / 100);
    const tenths = totalTenths % 10;
    const totalSeconds = Math.floor(totalTenths / 10);
    const mins = Math.floor(totalSeconds / 60);
    const secs = totalSeconds % 60;
    return `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}.${tenths}`;
  }
  const totalSeconds = Math.ceil(safeMs / 1000);
  const mins = Math.floor(totalSeconds / 60);
  const secs = totalSeconds % 60;
  return `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
}

export interface UseSystemDualChessClockOptions {
  turn: 'w' | 'b';
  positionKey: string;
  isGameOver?: boolean;
  defaultPresetId?: ChessClockPresetId;
  autoStartOnMove?: boolean;
}

export function useSystemDualChessClock({
  turn,
  positionKey,
  isGameOver = false,
  defaultPresetId = '5+0',
  autoStartOnMove = true,
}: UseSystemDualChessClockOptions) {
  const [presetId, setPresetId] = useState<ChessClockPresetId>(defaultPresetId);
  const preset = CHESS_CLOCK_PRESETS[presetId];

  const [whiteMs, setWhiteMs] = useState<number>(preset.initialMs);
  const [blackMs, setBlackMs] = useState<number>(preset.initialMs);
  const [isRunning, setIsRunning] = useState<boolean>(false);
  const [soundEnabled, setSoundEnabled] = useState<boolean>(true);
  const [timedOutSide, setTimedOutSide] = useState<'w' | 'b' | null>(null);

  const whiteMsRef = useRef<number>(whiteMs);
  const blackMsRef = useRef<number>(blackMs);
  const lastTickAtRef = useRef<number>(Date.now());
  const prevTurnRef = useRef<'w' | 'b'>(turn);
  const prevPositionKeyRef = useRef<string>(positionKey);
  const userPausedRef = useRef<boolean>(false);
  const warnedThresholdRef = useRef<{ w: number; b: number }>({ w: 999, b: 999 });
  const flaggedFiredRef = useRef<boolean>(false);

  whiteMsRef.current = whiteMs;
  blackMsRef.current = blackMs;

  const resetClock = useCallback(
    (nextPresetId?: ChessClockPresetId) => {
      const targetPreset = CHESS_CLOCK_PRESETS[nextPresetId ?? presetId];
      if (nextPresetId) {
        setPresetId(nextPresetId);
      }
      setWhiteMs(targetPreset.initialMs);
      setBlackMs(targetPreset.initialMs);
      whiteMsRef.current = targetPreset.initialMs;
      blackMsRef.current = targetPreset.initialMs;
      setIsRunning(false);
      setTimedOutSide(null);
      userPausedRef.current = false;
      warnedThresholdRef.current = { w: 999, b: 999 };
      flaggedFiredRef.current = false;
      lastTickAtRef.current = Date.now();
    },
    [presetId]
  );

  const toggleRunning = useCallback(() => {
    unlockAudioContext();
    if (timedOutSide || isGameOver) return;
    setIsRunning((prev) => {
      const next = !prev;
      userPausedRef.current = !next;
      lastTickAtRef.current = Date.now();
      return next;
    });
  }, [isGameOver, timedOutSide]);

  const pauseClock = useCallback(() => {
    setIsRunning(false);
    userPausedRef.current = true;
    lastTickAtRef.current = Date.now();
  }, []);

  // Stop ticking if the chess position ended via checkmate/draw
  useEffect(() => {
    if (isGameOver && isRunning) {
      setIsRunning(false);
    }
  }, [isGameOver, isRunning]);

  // Handle turn changes cleanly: settle elapsed delta, apply Fisher increment, auto-start on move
  useEffect(() => {
    const prevTurn = prevTurnRef.current;
    const prevPos = prevPositionKeyRef.current;
    prevTurnRef.current = turn;
    prevPositionKeyRef.current = positionKey;

    if (prevTurn === turn || prevPos === positionKey || timedOutSide || isGameOver) {
      return;
    }

    const isStartingFen = positionKey.startsWith(
      'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1'
    );
    if (isStartingFen && !isRunning) {
      return;
    }

    const now = Date.now();
    if (isRunning) {
      const delta = Math.max(0, now - lastTickAtRef.current);
      lastTickAtRef.current = now;
      if (prevTurn === 'w') {
        const nextW = Math.max(0, whiteMsRef.current - delta) + preset.incrementMs;
        whiteMsRef.current = nextW;
        setWhiteMs(nextW);
      } else {
        const nextB = Math.max(0, blackMsRef.current - delta) + preset.incrementMs;
        blackMsRef.current = nextB;
        setBlackMs(nextB);
      }
    } else if (autoStartOnMove && !userPausedRef.current) {
      if (preset.incrementMs > 0) {
        if (prevTurn === 'w') {
          const nextW = whiteMsRef.current + preset.incrementMs;
          whiteMsRef.current = nextW;
          setWhiteMs(nextW);
        } else {
          const nextB = blackMsRef.current + preset.incrementMs;
          blackMsRef.current = nextB;
          setBlackMs(nextB);
        }
      }
      lastTickAtRef.current = now;
      setIsRunning(true);
    }
  }, [autoStartOnMove, isGameOver, isRunning, positionKey, preset.incrementMs, timedOutSide, turn]);

  // System monotonic wall-clock interval (Date.now() delta prevents drift)
  useEffect(() => {
    if (!isRunning || timedOutSide || isGameOver) return;
    lastTickAtRef.current = Date.now();

    const intervalId = globalThis.setInterval(() => {
      const now = Date.now();
      const delta = Math.max(0, now - lastTickAtRef.current);
      lastTickAtRef.current = now;

      if (turn === 'w') {
        const nextW = Math.max(0, whiteMsRef.current - delta);
        whiteMsRef.current = nextW;
        setWhiteMs(nextW);

        if (soundEnabled) {
          const sec = Math.ceil(nextW / 1000);
          if (nextW === 0 && !flaggedFiredRef.current) {
            flaggedFiredRef.current = true;
            playTimeoutFlagSound();
          } else if (
            nextW > 0 &&
            nextW <= CRITICAL_TIME_WARNING_MS &&
            sec < warnedThresholdRef.current.w
          ) {
            warnedThresholdRef.current.w = sec;
            playLowTimeAlertSound(true);
          } else if (
            nextW > CRITICAL_TIME_WARNING_MS &&
            nextW <= LOW_TIME_WARNING_MS &&
            warnedThresholdRef.current.w > 20
          ) {
            warnedThresholdRef.current.w = 20;
            playLowTimeAlertSound(false);
          }
        }

        if (nextW === 0) {
          setTimedOutSide('w');
          setIsRunning(false);
        }
      } else {
        const nextB = Math.max(0, blackMsRef.current - delta);
        blackMsRef.current = nextB;
        setBlackMs(nextB);

        if (soundEnabled) {
          const sec = Math.ceil(nextB / 1000);
          if (nextB === 0 && !flaggedFiredRef.current) {
            flaggedFiredRef.current = true;
            playTimeoutFlagSound();
          } else if (
            nextB > 0 &&
            nextB <= CRITICAL_TIME_WARNING_MS &&
            sec < warnedThresholdRef.current.b
          ) {
            warnedThresholdRef.current.b = sec;
            playLowTimeAlertSound(true);
          } else if (
            nextB > CRITICAL_TIME_WARNING_MS &&
            nextB <= LOW_TIME_WARNING_MS &&
            warnedThresholdRef.current.b > 20
          ) {
            warnedThresholdRef.current.b = 20;
            playLowTimeAlertSound(false);
          }
        }

        if (nextB === 0) {
          setTimedOutSide('b');
          setIsRunning(false);
        }
      }
    }, 100);

    return () => globalThis.clearInterval(intervalId);
  }, [isGameOver, isRunning, soundEnabled, timedOutSide, turn]);

  return {
    presetId,
    preset,
    whiteMs,
    blackMs,
    isRunning,
    soundEnabled,
    setSoundEnabled,
    timedOutSide,
    toggleRunning,
    pauseClock,
    resetClock,
    selectPreset: (id: ChessClockPresetId) => resetClock(id),
  };
}

export interface DualChessClockLabels {
  clockSourceLabel: string;
  whiteLabel: string;
  blackLabel: string;
  lowTimeAlertLabel: string;
  timeOutLabel: string;
  startLabel: string;
  pauseLabel: string;
  resetLabel: string;
  soundOnTooltip: string;
  soundOffTooltip: string;
}

interface DualChessClockProps {
  whiteMs: number;
  blackMs: number;
  activeTurn: 'w' | 'b';
  isRunning: boolean;
  orientation: BoardOrientation;
  timedOutSide: 'w' | 'b' | null;
  incrementSec?: number;
  soundEnabled: boolean;
  onToggleSound: () => void;
  labels: DualChessClockLabels;
  // Optional local system-clock controls (omitted in Firebase live matches where time control is server-fixed)
  presetId?: ChessClockPresetId;
  onSelectPreset?: (id: ChessClockPresetId) => void;
  onToggleRunning?: () => void;
  onResetClock?: () => void;
  compact?: boolean;
}

export const DualChessClock: React.FC<DualChessClockProps> = ({
  whiteMs,
  blackMs,
  activeTurn,
  isRunning,
  orientation,
  timedOutSide,
  incrementSec = 0,
  soundEnabled,
  onToggleSound,
  labels,
  presetId,
  onSelectPreset,
  onToggleRunning,
  onResetClock,
  compact = false,
}) => {
  const firstSide: 'w' | 'b' = orientation === 'white' ? 'b' : 'w';
  const secondSide: 'w' | 'b' = orientation === 'white' ? 'w' : 'b';

  const renderClockSlot = (side: 'w' | 'b') => {
    const ms = side === 'w' ? whiteMs : blackMs;
    const isActive = isRunning && activeTurn === side && !timedOutSide;
    const isFlagged = timedOutSide === side || ms <= 0;
    const isCritical = !isFlagged && ms <= CRITICAL_TIME_WARNING_MS && (isRunning || ms < 10_000);
    const isLowWarning =
      !isFlagged && !isCritical && ms <= LOW_TIME_WARNING_MS && (isRunning || ms < 20_000);

    let containerClass = 'border-slate-700/75 bg-[#0B101B]/85 text-slate-100';
    if (isFlagged) {
      containerClass = 'border-rose-500 bg-rose-600/25 text-rose-100 shadow-sm';
    } else if (isCritical) {
      containerClass = isActive
        ? 'border-rose-400 bg-rose-500/20 text-rose-100 ring-1 ring-rose-400/70 animate-pulse'
        : 'border-rose-400/70 bg-rose-500/15 text-rose-100';
    } else if (isLowWarning) {
      containerClass = isActive
        ? 'border-amber-400 bg-amber-500/20 text-amber-100 ring-1 ring-amber-400/60'
        : 'border-amber-400/60 bg-amber-500/10 text-amber-100';
    } else if (isActive) {
      containerClass =
        'border-cyan-400/80 bg-cyan-500/15 text-white ring-1 ring-cyan-400/40';
    }

    return (
      <div
        key={side}
        className={`flex items-center justify-between gap-2 px-3 ${
          compact ? 'py-1.5' : 'py-2'
        } rounded-lg border transition-colors duration-150 ${containerClass}`}
      >
        <div className="flex items-center gap-2 min-w-0">
          <span
            className={`w-3 h-3 rounded-sm border shrink-0 ${
              side === 'w'
                ? 'bg-slate-100 border-slate-300'
                : 'bg-slate-900 border-slate-400'
            }`}
          />
          <div className="min-w-0">
            <div className="flex items-center gap-1.5">
              <span className="text-xs sm:text-sm font-bold truncate">
                {side === 'w' ? labels.whiteLabel : labels.blackLabel}
              </span>
              {isActive && (
                <span className="w-1.5 h-1.5 rounded-sm bg-cyan-300 animate-pulse shrink-0" />
              )}
            </div>
            {(isFlagged || isCritical || isLowWarning) && (
              <div
                className={`inline-flex items-center gap-1 text-[10px] font-bold leading-tight ${
                  isFlagged || isCritical ? 'text-rose-200' : 'text-amber-200'
                }`}
              >
                <AlertTriangle className="w-3 h-3 shrink-0" />
                <span>{isFlagged ? labels.timeOutLabel : labels.lowTimeAlertLabel}</span>
              </div>
            )}
          </div>
        </div>

        <div className="flex items-center gap-1.5 shrink-0" dir="ltr">
          {incrementSec > 0 && (
            <span className="text-[10px] font-mono font-semibold text-slate-400">
              +{incrementSec}s
            </span>
          )}
          <span
            className={`font-mono font-extrabold tabular-nums tracking-tight ${
              compact ? 'text-base sm:text-lg' : 'text-lg sm:text-xl'
            } ${
              isFlagged || isCritical
                ? 'text-rose-200'
                : isLowWarning
                ? 'text-amber-200'
                : isActive
                ? 'text-cyan-200'
                : 'text-white'
            }`}
          >
            {formatChessClockMs(ms, true)}
          </span>
        </div>
      </div>
    );
  };

  return (
    <div className="px-3 sm:px-4 py-2 border-b border-slate-400/30 bg-[#0A0F1A]/45 space-y-2">
      {/* Clock Control Strip */}
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-1.5 text-[11px] font-semibold text-slate-300">
          <Clock className="w-3.5 h-3.5 text-cyan-300 shrink-0" />
          <span>{labels.clockSourceLabel}</span>
        </div>

        <div className="flex flex-wrap items-center gap-1.5">
          {presetId && onSelectPreset && (
            <div
              dir="ltr"
              className="inline-flex items-center rounded-md border border-slate-700/70 bg-slate-900/70 p-0.5"
            >
              {(Object.keys(CHESS_CLOCK_PRESETS) as ChessClockPresetId[]).map((id) => (
                <button
                  key={id}
                  type="button"
                  onClick={() => {
                    unlockAudioContext();
                    onSelectPreset(id);
                  }}
                  className={`px-1.5 py-0.5 text-[11px] font-mono font-bold tabular-nums rounded transition-colors cursor-pointer ${
                    presetId === id
                      ? 'bg-cyan-400 text-slate-950'
                      : 'text-slate-300 hover:text-white hover:bg-slate-800/70'
                  }`}
                >
                  {id}
                </button>
              ))}
            </div>
          )}

          {onToggleRunning && (
            <button
              type="button"
              disabled={Boolean(timedOutSide)}
              onClick={onToggleRunning}
              className={`inline-flex items-center gap-1 px-2 py-1 text-[11px] font-bold rounded-md border transition-colors disabled:opacity-45 cursor-pointer ${
                isRunning
                  ? 'bg-amber-500/20 text-amber-200 border-amber-400/60 hover:bg-amber-500/30'
                  : 'bg-emerald-500/20 text-emerald-200 border-emerald-400/60 hover:bg-emerald-500/30'
              }`}
            >
              {isRunning ? <Pause className="w-3 h-3" /> : <Play className="w-3 h-3" />}
              <span>{isRunning ? labels.pauseLabel : labels.startLabel}</span>
            </button>
          )}

          {onResetClock && (
            <button
              type="button"
              onClick={() => {
                unlockAudioContext();
                onResetClock();
              }}
              title={labels.resetLabel}
              className="inline-flex items-center gap-1 px-2 py-1 text-[11px] font-semibold text-slate-200 bg-slate-900/60 hover:bg-slate-800 border border-slate-600/60 rounded-md transition-colors cursor-pointer"
            >
              <RotateCcw className="w-3 h-3" />
              <span>{labels.resetLabel}</span>
            </button>
          )}

          <button
            type="button"
            onClick={() => {
              unlockAudioContext();
              onToggleSound();
            }}
            title={soundEnabled ? labels.soundOnTooltip : labels.soundOffTooltip}
            className={`inline-flex items-center justify-center p-1.5 rounded-md border transition-colors cursor-pointer ${
              soundEnabled
                ? 'bg-cyan-500/15 text-cyan-200 border-cyan-400/50 hover:bg-cyan-500/25'
                : 'bg-slate-900/60 text-slate-400 border-slate-700/70 hover:text-slate-200'
            }`}
          >
            {soundEnabled ? <Volume2 className="w-3.5 h-3.5" /> : <VolumeX className="w-3.5 h-3.5" />}
          </button>
        </div>
      </div>

      {/* Dual Side-by-Side Clocks aligned with Board Orientation */}
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
        {renderClockSlot(firstSide)}
        {renderClockSlot(secondSide)}
      </div>
    </div>
  );
};
