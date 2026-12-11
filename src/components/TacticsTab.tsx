import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Chess } from 'chess.js';
import {
  Award,
  BookOpen,
  CheckCircle2,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  ChevronUp,
  Cpu,
  Eye,
  EyeOff,
  Flag,
  Layers,
  Lightbulb,
  Navigation,
  Play,
  RotateCcw,
  Sparkles,
  Swords,
  XCircle,
} from 'lucide-react';
import {
  TACTICS_PHASE_SECTIONS,
  pickTacticText,
  type GamePhaseId,
  type TacticsDifficulty,
  type TacticsLesson,
  type TacticsPhaseSection,
} from '../data/tacticsCurriculum.ts';
import { localStockfishEngine } from '../engine/localStockfishEngine.ts';
import { TacticalBoard } from './TacticalBoard.tsx';
import { useLanguage } from '../i18n/LanguageContext.tsx';
import type { SupportedLanguage } from '../i18n/translations.ts';
import { playMoveTapSound, unlockAudioContext } from '../utils/soundEffects.ts';
import type {
  BoardOrientation,
  StockfishAnalysisResult,
  UciLineInfo,
} from '../types/chess.ts';

const COMPLETED_TACTICS_STORAGE_KEY = 'cvsu_tactics_completed_v1';
const ACTIVE_TACTICS_LESSON_STORAGE_KEY = 'cvsu_tactics_active_lesson_v1';

type AttemptStatus = 'ready' | 'solved' | 'alternative' | 'mistake' | 'otherWrong' | 'demoApplied';
type DifficultyFilter = 'all' | TacticsDifficulty;

interface TacticsUiCopy {
  heading: string;
  subtitle: string;
  progressLabel: (done: number, total: number) => string;
  phaseGuideToggleShow: string;
  phaseGuideToggleHide: string;
  lessonCounter: (idx: number, total: number) => string;
  prevLesson: string;
  nextLesson: string;
  turnWhite: string;
  turnBlack: string;
  bestTacticBtn: string;
  hintBtn: string;
  applyTacticBtn: string;
  resetBtn: string;
  flipBoardBtn: string;
  greenLegend: string;
  blueLegend: string;
  objectiveTitle: string;
  coreIdeaTitle: string;
  checklistTitle: string;
  revealGuideBtn: string;
  hideGuideBtn: string;
  explanationTitle: string;
  followUpLineTitle: string;
  alternativeComparisonTitle: string;
  mistakeWarningTitle: string;
  practicalTakeawayTitle: string;
  statusReady: string;
  statusSolved: (san: string) => string;
  statusDemoApplied: (san: string) => string;
  statusAlternative: (san: string) => string;
  statusMistake: (san: string) => string;
  statusOtherWrong: (san: string) => string;
  engineTitle: string;
  engineAnalyzing: string;
  solvedBadge: string;
  difficultyFilterLabel: string;
  allLevels: string;
  levelFoundation: string;
  levelTactical: string;
  levelMastery: string;
  subsectionBadge: (order: number) => string;
}

const UI_COPY: Partial<Record<SupportedLanguage, TacticsUiCopy>> & {
  ar: TacticsUiCopy;
  en: TacticsUiCopy;
} = {
  ar: {
    heading: 'أكاديمية التكتيك حسب مراحل اللعب',
    subtitle: 'دروس تكتيكية منظمة في ٣ أقسام فرعية (الافتتاحيات، منتصف اللعب، والنهايات) لتقوية حساب النقلات القسرية في كل مرحلة.',
    progressLabel: (done, total) => `الإنجاز: ${done} / ${total}`,
    phaseGuideToggleShow: 'عرض قواعد المرحلة',
    phaseGuideToggleHide: 'إخفاء قواعد المرحلة',
    lessonCounter: (idx, total) => `الدرس ${idx} من ${total}`,
    prevLesson: 'الدرس السابق',
    nextLesson: 'الدرس التالي',
    turnWhite: 'الدور للأبيض',
    turnBlack: 'الدور للأسود',
    bestTacticBtn: 'النقلة التكتيكية',
    hintBtn: 'تلميح',
    applyTacticBtn: 'تنفيذ التكتيك',
    resetBtn: 'إعادة الوضع',
    flipBoardBtn: 'قلب الرقعة',
    greenLegend: 'الضربة المثالية',
    blueLegend: 'البديل',
    objectiveTitle: 'الهدف التكتيكي',
    coreIdeaTitle: 'الفكرة المحورية للتكتيك',
    checklistTitle: 'كيف تحسب التكتيك (٣ خطوات)',
    revealGuideBtn: 'إظهار التحليل المكتوب والحل',
    hideGuideBtn: 'إخفاء الحل للتفكير أولاً',
    explanationTitle: 'لماذا ينجح هذا التكتيك؟ (السهم الأخضر)',
    followUpLineTitle: 'التكملة الإجبارية:',
    alternativeComparisonTitle: 'مقارنة مع النقلة البديلة (السهم الأزرق)',
    mistakeWarningTitle: 'خطأ شائع يجب تجنبه',
    practicalTakeawayTitle: 'خلاصة عملية للمباريات',
    statusReady: 'افحص الكشوفات والأخذ والتهديدات أولاً ثم نفّذ الضربة التكتيكية على الرقعة.',
    statusSolved: (san) => `رائع! ${san} هي الضربة التكتيكية الحاسمة وتم تسجيل إتقان الدرس.`,
    statusDemoApplied: (san) => `تم تنفيذ التكتيك (${san}) — طالع التحليل والتكملة أدناه.`,
    statusAlternative: (san) => `${san} نقلة معقولة (السهم الأزرق)، لكن توجد ضربة تكتيكية أقوى بكثير!`,
    statusMistake: (san) => `احذر! ${san} خطأ شائع في هذا الموقف — راجع الملاحظة وحاول مجدداً.`,
    statusOtherWrong: (san) => `النقلة ${san} لا تحسم الموقف. استخدم خطوات الحساب الثلاث أو اطلب تلميحاً.`,
    engineTitle: 'مقارنة Stockfish للتفريعات المرشحة',
    engineAnalyzing: 'جارٍ حساب التفريعات...',
    solvedBadge: 'تم الإتقان',
    difficultyFilterLabel: 'مستوى الدرس:',
    allLevels: 'الكل',
    levelFoundation: 'أساسي',
    levelTactical: 'متقدم',
    levelMastery: 'احترافي',
    subsectionBadge: (order) => `القسم الفرعي ${order}`,
  },
  en: {
    heading: 'Tactics Academy by Game Phase',
    subtitle: 'Structured tactical training divided into 3 subsections — Openings, Middlegame, and Endgames — to sharpen calculation at every stage.',
    progressLabel: (done, total) => `Mastered: ${done} / ${total}`,
    phaseGuideToggleShow: 'Show Phase Rules',
    phaseGuideToggleHide: 'Hide Phase Rules',
    lessonCounter: (idx, total) => `Lesson ${idx} of ${total}`,
    prevLesson: 'Previous',
    nextLesson: 'Next Lesson',
    turnWhite: 'White to move',
    turnBlack: 'Black to move',
    bestTacticBtn: 'Show Tactic',
    hintBtn: 'Hint',
    applyTacticBtn: 'Play Tactic',
    resetBtn: 'Reset',
    flipBoardBtn: 'Flip Board',
    greenLegend: 'Winning Tactic',
    blueLegend: 'Alternative',
    objectiveTitle: 'Tactical Objective',
    coreIdeaTitle: 'Core Tactical Idea',
    checklistTitle: '3-Step Calculation Checklist',
    revealGuideBtn: 'Show Written Breakdown',
    hideGuideBtn: 'Hide Solution to Calculate',
    explanationTitle: 'Why This Tactic Wins (Green Arrow)',
    followUpLineTitle: 'Forcing Continuation:',
    alternativeComparisonTitle: 'Alternative Comparison (Blue Arrow)',
    mistakeWarningTitle: 'Common Blunder to Avoid',
    practicalTakeawayTitle: 'Practical Game Takeaway',
    statusReady: 'Scan checks, captures, and threats first, then execute the winning tactic on the board.',
    statusSolved: (san) => `Brilliant! ${san} is the decisive tactic. Lesson saved as mastered.`,
    statusDemoApplied: (san) => `Demonstrated ${san} — study the tactical breakdown below.`,
    statusAlternative: (san) => `${san} is playable (blue arrow), yet a much sharper tactic wins immediately.`,
    statusMistake: (san) => `Careful! ${san} runs into trouble — inspect the warning below and retry.`,
    statusOtherWrong: (san) => `${san} misses the tactical blow. Follow the 3-step checklist or request a hint.`,
    engineTitle: 'Live Stockfish Candidate Lines',
    engineAnalyzing: 'Calculating variations...',
    solvedBadge: 'Mastered',
    difficultyFilterLabel: 'Lesson difficulty:',
    allLevels: 'All',
    levelFoundation: 'Foundation',
    levelTactical: 'Intermediate',
    levelMastery: 'Mastery',
    subsectionBadge: (order) => `Subsection ${order}`,
  },
};

function readCompletedIds(): Set<string> {
  try {
    const raw = globalThis.localStorage?.getItem(COMPLETED_TACTICS_STORAGE_KEY);
    if (!raw) return new Set();
    const parsed = JSON.parse(raw);
    if (Array.isArray(parsed)) {
      return new Set(parsed.filter((v): v is string => typeof v === 'string'));
    }
  } catch {
    // ignore storage failures
  }
  return new Set();
}

function writeCompletedIds(ids: string[]): void {
  try {
    globalThis.localStorage?.setItem(COMPLETED_TACTICS_STORAGE_KEY, JSON.stringify(ids));
  } catch {
    // ignore storage failures
  }
}

function readInitialLessonId(): string {
  try {
    const stored = globalThis.localStorage?.getItem(ACTIVE_TACTICS_LESSON_STORAGE_KEY);
    if (stored) {
      const exists = TACTICS_PHASE_SECTIONS.some((sec) =>
        sec.lessons.some((l) => l.id === stored)
      );
      if (exists) return stored;
    }
  } catch {
    // ignore
  }
  return TACTICS_PHASE_SECTIONS[0].lessons[0].id;
}

function formatLineScore(line: UciLineInfo): string {
  if (line.scoreType === 'mate') {
    const abs = Math.abs(line.scoreValue);
    return line.scoreValue >= 0 ? `+M${abs}` : `-M${abs}`;
  }
  const pawns = line.scoreValue / 100;
  return `${pawns > 0 ? '+' : ''}${pawns.toFixed(2)}`;
}

function renderPhaseIcon(phaseId: GamePhaseId, active: boolean) {
  const cls = `w-4 h-4 shrink-0 ${active ? 'text-cyan-300' : 'text-slate-400'}`;
  if (phaseId === 'openings') return <BookOpen className={cls} />;
  if (phaseId === 'middlegame') return <Swords className={cls} />;
  return <Flag className={cls} />;
}

function getDifficultyLabel(diff: TacticsDifficulty, copy: TacticsUiCopy): string {
  if (diff === 'foundation') return copy.levelFoundation;
  if (diff === 'tactical') return copy.levelTactical;
  return copy.levelMastery;
}

function getDifficultyColor(diff: TacticsDifficulty): string {
  if (diff === 'foundation') return 'text-emerald-300';
  if (diff === 'tactical') return 'text-amber-300';
  return 'text-rose-300';
}

export const TacticsTab: React.FC = () => {
  const { language, meta, t } = useLanguage();
  const isRtl = meta.dir === 'rtl';
  const copy = UI_COPY[language] ?? UI_COPY.en;

  const allLessons = useMemo(
    () => TACTICS_PHASE_SECTIONS.flatMap((sec) => sec.lessons),
    []
  );

  const [completedIds, setCompletedIds] = useState<Set<string>>(() => readCompletedIds());
  const [activeLessonId, setActiveLessonId] = useState<string>(() => readInitialLessonId());
  const [difficultyFilter, setDifficultyFilter] = useState<DifficultyFilter>('all');
  const [showPhaseRules, setShowPhaseRules] = useState<boolean>(false);

  const activePhase = useMemo<TacticsPhaseSection>(() => {
    return (
      TACTICS_PHASE_SECTIONS.find((sec) =>
        sec.lessons.some((l) => l.id === activeLessonId)
      ) ?? TACTICS_PHASE_SECTIONS[0]
    );
  }, [activeLessonId]);

  const phaseLessonsFiltered = useMemo(() => {
    if (difficultyFilter === 'all') return activePhase.lessons;
    const filtered = activePhase.lessons.filter((l) => l.difficulty === difficultyFilter);
    return filtered.length > 0 ? filtered : activePhase.lessons;
  }, [activePhase, difficultyFilter]);

  const activeLesson = useMemo<TacticsLesson>(() => {
    return (
      phaseLessonsFiltered.find((l) => l.id === activeLessonId) ??
      activePhase.lessons.find((l) => l.id === activeLessonId) ??
      phaseLessonsFiltered[0] ??
      activePhase.lessons[0] ??
      allLessons[0]
    );
  }, [activeLessonId, phaseLessonsFiltered, activePhase, allLessons]);

  const activeGlobalIndex = useMemo(() => {
    const idx = allLessons.findIndex((l) => l.id === activeLesson.id);
    return idx >= 0 ? idx : 0;
  }, [allLessons, activeLesson.id]);

  const [boardFen, setBoardFen] = useState<string>(activeLesson.fen);
  const [orientation, setOrientation] = useState<BoardOrientation>(activeLesson.orientation);
  const [lastMove, setLastMove] = useState<{ from: string; to: string } | null>(null);
  const [showBestArrows, setShowBestArrows] = useState<boolean>(false);
  const [showHint, setShowHint] = useState<boolean>(false);
  const [showWrittenSolution, setShowWrittenSolution] = useState<boolean>(false);
  const [status, setStatus] = useState<AttemptStatus>('ready');
  const [lastPlayedSan, setLastPlayedSan] = useState<string>('');

  const [isAnalyzing, setIsAnalyzing] = useState<boolean>(false);
  const [analysisResult, setAnalysisResult] = useState<StockfishAnalysisResult | null>(null);

  const timersRef = useRef<ReturnType<typeof globalThis.setTimeout>[]>([]);
  const analysisReqRef = useRef<number>(0);
  const mountedRef = useRef<boolean>(true);

  const clearTimers = useCallback(() => {
    for (const id of timersRef.current) {
      globalThis.clearTimeout(id);
    }
    timersRef.current = [];
  }, []);

  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
      analysisReqRef.current += 1;
      clearTimers();
    };
  }, [clearTimers]);

  const loadLesson = useCallback(
    (lesson: TacticsLesson) => {
      clearTimers();
      setBoardFen(lesson.fen);
      setOrientation(lesson.orientation);
      setLastMove(null);
      setShowBestArrows(false);
      setShowHint(false);
      setShowWrittenSolution(false);
      setStatus('ready');
      setLastPlayedSan('');
      try {
        globalThis.localStorage?.setItem(ACTIVE_TACTICS_LESSON_STORAGE_KEY, lesson.id);
      } catch {
        // ignore
      }
    },
    [clearTimers]
  );

  useEffect(() => {
    loadLesson(activeLesson);
  }, [activeLesson, loadLesson]);

  useEffect(() => {
    const reqId = ++analysisReqRef.current;
    setIsAnalyzing(true);
    void localStockfishEngine
      .analyze(activeLesson.fen, 12, 3, undefined, false)
      .then((res) => {
        if (!mountedRef.current || analysisReqRef.current !== reqId) return;
        setAnalysisResult(res);
        setIsAnalyzing(false);
      })
      .catch(() => {
        if (!mountedRef.current || analysisReqRef.current !== reqId) return;
        setIsAnalyzing(false);
      });
  }, [activeLesson.fen]);

  const markCompleted = useCallback((lessonId: string) => {
    setCompletedIds((prev) => {
      if (prev.has(lessonId)) return prev;
      const next = new Set(prev);
      next.add(lessonId);
      writeCompletedIds(Array.from(next));
      return next;
    });
  }, []);

  const handleToggleBestMove = useCallback(() => {
    setShowBestArrows((prev) => {
      const next = !prev;
      if (next) {
        setShowWrittenSolution(true);
        setShowHint(false);
      }
      return next;
    });
  }, []);

  const handleApplyBestMove = useCallback(() => {
    clearTimers();
    unlockAudioContext();
    const chess = new Chess(activeLesson.fen);
    const uci = activeLesson.bestMoveUci;
    try {
      const move = chess.move({
        from: uci.slice(0, 2),
        to: uci.slice(2, 4),
        promotion: uci.length > 4 ? uci[4] : undefined,
      });
      if (!move) return;
      setBoardFen(chess.fen());
      setLastMove({ from: move.from, to: move.to });
      setLastPlayedSan(move.san);
      setShowHint(false);
      setShowBestArrows(true);
      setShowWrittenSolution(true);
      setStatus('demoApplied');
      playMoveTapSound(Boolean(move.captured));
    } catch {
      // ignore
    }
  }, [activeLesson, clearTimers]);

  const handleMoveAttempt = (from: string, to: string, promotion?: string) => {
    if (status === 'solved' || status === 'demoApplied') return false;
    clearTimers();
    unlockAudioContext();

    const chess = new Chess(activeLesson.fen);
    let move;
    try {
      move = chess.move({ from, to, promotion });
    } catch {
      return false;
    }
    if (!move) return false;

    const playedUci = `${move.from}${move.to}${move.promotion ?? ''}`;
    const nextFen = chess.fen();
    setBoardFen(nextFen);
    setLastMove({ from: move.from, to: move.to });
    setLastPlayedSan(move.san);
    playMoveTapSound(Boolean(move.captured));

    if (playedUci === activeLesson.bestMoveUci) {
      setShowHint(false);
      setShowBestArrows(true);
      setShowWrittenSolution(true);
      setStatus('solved');
      markCompleted(activeLesson.id);
      return true;
    }

    const nextStatus: AttemptStatus =
      playedUci === activeLesson.altMoveUci
        ? 'alternative'
        : playedUci === activeLesson.mistakeUci
        ? 'mistake'
        : 'otherWrong';
    setStatus(nextStatus);
    if (nextStatus === 'mistake') {
      setShowWrittenSolution(true);
    }

    const resetTimer = globalThis.setTimeout(() => {
      setBoardFen(activeLesson.fen);
      setLastMove(null);
    }, 1050);
    timersRef.current.push(resetTimer);
    return true;
  };

  const arrowBundle = useMemo(() => {
    if (!showBestArrows) {
      return { bestArrow: null, altArrow: null };
    }
    const isInitialPos = boardFen === activeLesson.fen;
    if (!isInitialPos && status !== 'solved' && status !== 'demoApplied') {
      return { bestArrow: null, altArrow: null };
    }
    return {
      bestArrow: {
        from: activeLesson.bestMoveUci.slice(0, 2),
        to: activeLesson.bestMoveUci.slice(2, 4),
        color: '#10B981',
      },
      altArrow: {
        from: activeLesson.altMoveUci.slice(0, 2),
        to: activeLesson.altMoveUci.slice(2, 4),
        color: '#3B82F6',
      },
    };
  }, [showBestArrows, boardFen, activeLesson, status]);

  const hintSquares = useMemo(() => {
    if (!showHint || status === 'solved' || status === 'demoApplied') return null;
    return {
      from: activeLesson.bestMoveUci.slice(0, 2),
      to: activeLesson.bestMoveUci.slice(2, 4),
    };
  }, [showHint, status, activeLesson.bestMoveUci]);

  const handleSelectPhase = (section: TacticsPhaseSection) => {
    const pool =
      difficultyFilter === 'all'
        ? section.lessons
        : section.lessons.filter((l) => l.difficulty === difficultyFilter);
    const effectivePool = pool.length > 0 ? pool : section.lessons;
    const nextLesson =
      effectivePool.find((l) => !completedIds.has(l.id)) ?? effectivePool[0];
    if (nextLesson) {
      setActiveLessonId(nextLesson.id);
    }
  };

  const handleSelectDifficulty = (nextDiff: DifficultyFilter) => {
    setDifficultyFilter(nextDiff);
    if (nextDiff === 'all') return;
    if (activeLesson.difficulty !== nextDiff) {
      const matching = activePhase.lessons.filter((l) => l.difficulty === nextDiff);
      if (matching.length > 0) {
        const target = matching.find((l) => !completedIds.has(l.id)) ?? matching[0];
        setActiveLessonId(target.id);
      }
    }
  };

  const handleStepLesson = (delta: -1 | 1) => {
    const nextIdx = (activeGlobalIndex + delta + allLessons.length) % allLessons.length;
    setActiveLessonId(allLessons[nextIdx].id);
  };

  const turnSide = activeLesson.fen.split(' ')[1] === 'b' ? 'b' : 'w';
  const phaseRules =
    language === 'ar' ? activePhase.keyRules.ar : activePhase.keyRules.en;
  const lessonSteps =
    language === 'ar' ? activeLesson.thinkingSteps.ar : activeLesson.thinkingSteps.en;
  const isCurrentSolved = completedIds.has(activeLesson.id);
  const masteryPct =
    allLessons.length > 0 ? Math.round((completedIds.size / allLessons.length) * 100) : 0;

  const difficultyCounts = useMemo(
    () => ({
      all: activePhase.lessons.length,
      foundation: activePhase.lessons.filter((l) => l.difficulty === 'foundation').length,
      tactical: activePhase.lessons.filter((l) => l.difficulty === 'tactical').length,
      mastery: activePhase.lessons.filter((l) => l.difficulty === 'mastery').length,
    }),
    [activePhase]
  );

  return (
    <section className="space-y-4">
      {/* Header & 3 Game-Phase Subsections (Openings, Middlegame, Endgames) */}
      <div className="border border-slate-500/40 bg-[#0F1522]/85 backdrop-blur-sm rounded-xl p-3.5 sm:p-5 shadow-lg space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="text-base sm:text-xl font-bold text-white flex items-center gap-2">
              <Swords className="w-5 h-5 text-cyan-300 shrink-0" />
              <span>{copy.heading}</span>
            </h2>
            <p className="text-xs sm:text-sm text-slate-200 mt-1">{copy.subtitle}</p>
          </div>

          <div className="flex items-center gap-2.5 px-3 py-1.5 rounded-lg border border-emerald-400/50 bg-emerald-500/15 text-xs font-bold text-emerald-100 tabular-nums shrink-0">
            <Award className="w-4 h-4 text-emerald-300 shrink-0" />
            <span>{copy.progressLabel(completedIds.size, allLessons.length)}</span>
            <span className="text-emerald-300/90 font-mono">({masteryPct}%)</span>
          </div>
        </div>

        {/* 3 Game-Phase Subsections: الافتتاحيات · منتصف اللعب · النهايات */}
        <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
          {TACTICS_PHASE_SECTIONS.map((section) => {
            const isActivePhase = section.id === activePhase.id;
            const doneCount = section.lessons.filter((l) => completedIds.has(l.id)).length;
            const phaseComplete = doneCount === section.lessons.length;
            const ratio =
              section.lessons.length > 0
                ? Math.round((doneCount / section.lessons.length) * 100)
                : 0;

            return (
              <div
                key={section.id}
                className={`rounded-xl border transition-all p-3 space-y-2.5 ${
                  isActivePhase
                    ? 'bg-cyan-500/14 border-cyan-400/75 shadow-sm'
                    : 'bg-slate-900/70 border-slate-600/55 hover:border-slate-500'
                }`}
              >
                <button
                  type="button"
                  onClick={() => handleSelectPhase(section)}
                  className="w-full text-start space-y-2 cursor-pointer"
                >
                  <div className="flex items-center justify-between gap-2 text-[11px] font-semibold">
                    <span
                      className={`inline-flex items-center gap-1.5 ${
                        isActivePhase ? 'text-cyan-300' : 'text-slate-400'
                      }`}
                    >
                      {renderPhaseIcon(section.id, isActivePhase)}
                      <span>{copy.subsectionBadge(section.order)}</span>
                    </span>
                    <span
                      className={`font-mono font-bold tabular-nums shrink-0 ${
                        phaseComplete ? 'text-emerald-300' : 'text-slate-300'
                      }`}
                    >
                      {doneCount}/{section.lessons.length}
                    </span>
                  </div>

                  <div className="space-y-1">
                    <div
                      className={`text-sm font-bold leading-snug ${
                        isActivePhase ? 'text-white' : 'text-slate-100'
                      }`}
                    >
                      {pickTacticText(section.title, language)}
                    </div>
                    <p className="text-[11px] text-slate-300 leading-snug line-clamp-2">
                      {pickTacticText(section.subtitle, language)}
                    </p>
                  </div>

                  <div className="h-1 w-full rounded-full bg-slate-800 overflow-hidden">
                    <div
                      className={`h-full transition-all ${
                        phaseComplete
                          ? 'bg-emerald-400'
                          : isActivePhase
                          ? 'bg-cyan-400'
                          : 'bg-slate-500'
                      }`}
                      style={{ width: `${ratio}%` }}
                    />
                  </div>
                </button>

                {/* Subsection Lessons Quick List inside each Game Phase */}
                <div className="pt-2 border-t border-slate-700/60 flex flex-wrap gap-1.5">
                  {section.lessons.map((lesson) => {
                    const selected = lesson.id === activeLesson.id;
                    const done = completedIds.has(lesson.id);
                    return (
                      <button
                        key={lesson.id}
                        type="button"
                        onClick={() => setActiveLessonId(lesson.id)}
                        className={`min-h-[30px] inline-flex items-center gap-1 px-2 py-1 text-[11px] font-bold rounded-md border whitespace-nowrap transition-colors cursor-pointer ${
                          selected
                            ? 'bg-cyan-400 text-slate-950 border-cyan-300'
                            : 'bg-slate-950/70 text-slate-200 border-slate-700/70 hover:bg-slate-800'
                        }`}
                      >
                        {done && (
                          <CheckCircle2
                            className={`w-3 h-3 shrink-0 ${
                              selected ? 'text-slate-950' : 'text-emerald-300'
                            }`}
                          />
                        )}
                        <span>
                          {lesson.orderInPhase}. {pickTacticText(lesson.motif, language)}
                        </span>
                      </button>
                    );
                  })}
                </div>
              </div>
            );
          })}
        </div>

        {/* Active Phase Tactical Rules */}
        <div className="rounded-xl border border-slate-600/55 bg-slate-950/55 p-3 sm:p-4 space-y-2.5">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h3 className="text-xs sm:text-sm font-bold text-cyan-200 flex items-center gap-2">
              <BookOpen className="w-4 h-4 text-cyan-300 shrink-0" />
              <span>
                {pickTacticText(activePhase.title, language)} ·{' '}
                {pickTacticText(activePhase.subtitle, language)}
              </span>
            </h3>
            <button
              type="button"
              onClick={() => setShowPhaseRules((v) => !v)}
              className="min-h-[34px] inline-flex items-center gap-1.5 px-2.5 py-1 text-xs font-bold rounded-md bg-slate-900 hover:bg-slate-800 text-slate-200 border border-slate-600/70 whitespace-nowrap cursor-pointer shrink-0"
            >
              {showPhaseRules ? (
                <>
                  <ChevronUp className="w-3.5 h-3.5 shrink-0" />
                  <span>{copy.phaseGuideToggleHide}</span>
                </>
              ) : (
                <>
                  <ChevronDown className="w-3.5 h-3.5 shrink-0" />
                  <span>{copy.phaseGuideToggleShow}</span>
                </>
              )}
            </button>
          </div>

          {showPhaseRules && (
            <div className="space-y-2.5 pt-1">
              <p className="text-xs sm:text-sm text-slate-100 leading-relaxed">
                {pickTacticText(activePhase.focusSummary, language)}
              </p>
              <div className="grid grid-cols-1 md:grid-cols-3 gap-2">
                {phaseRules.map((rule, idx) => (
                  <div
                    key={idx}
                    className="p-2.5 rounded-lg bg-slate-900/80 border border-slate-700/70 text-xs text-slate-200 leading-relaxed"
                  >
                    {rule}
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>

        {/* Difficulty Filter inside Active Phase + Step Controls */}
        <div className="space-y-2.5 pt-2 border-t border-slate-600/40">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex flex-wrap items-center gap-1.5">
              <span className="text-xs font-semibold text-slate-300 inline-flex items-center gap-1.5 me-1">
                <Layers className="w-3.5 h-3.5 text-cyan-300 shrink-0" />
                <span>{copy.difficultyFilterLabel}</span>
              </span>
              {(
                [
                  { id: 'all', label: `${copy.allLevels} (${difficultyCounts.all})` },
                  { id: 'foundation', label: `${copy.levelFoundation} (${difficultyCounts.foundation})` },
                  { id: 'tactical', label: `${copy.levelTactical} (${difficultyCounts.tactical})` },
                  { id: 'mastery', label: `${copy.levelMastery} (${difficultyCounts.mastery})` },
                ] as const
              ).map((item) => {
                const active = difficultyFilter === item.id;
                return (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => handleSelectDifficulty(item.id)}
                    className={`min-h-[32px] px-2.5 py-1 text-xs font-bold rounded-md border whitespace-nowrap transition-colors cursor-pointer shrink-0 ${
                      active
                        ? 'bg-emerald-400 text-slate-950 border-emerald-300'
                        : 'bg-slate-900/75 text-slate-200 border-slate-600/60 hover:bg-slate-800'
                    }`}
                  >
                    {item.label}
                  </button>
                );
              })}
            </div>

            <div className="flex items-center gap-2 shrink-0">
              <button
                type="button"
                onClick={() => handleStepLesson(-1)}
                className="min-h-[36px] inline-flex items-center gap-1 px-3 py-1.5 text-xs font-bold rounded-md bg-slate-900/80 hover:bg-slate-800 text-white border border-slate-600/65 whitespace-nowrap cursor-pointer shrink-0"
              >
                {isRtl ? <ChevronRight className="w-4 h-4" /> : <ChevronLeft className="w-4 h-4" />}
                <span>{copy.prevLesson}</span>
              </button>

              <span className="text-xs font-mono font-semibold text-slate-300 tabular-nums px-1 whitespace-nowrap">
                {copy.lessonCounter(activeGlobalIndex + 1, allLessons.length)}
              </span>

              <button
                type="button"
                onClick={() => handleStepLesson(1)}
                className="min-h-[36px] inline-flex items-center gap-1 px-3 py-1.5 text-xs font-bold rounded-md bg-slate-900/80 hover:bg-slate-800 text-white border border-slate-600/65 whitespace-nowrap cursor-pointer shrink-0"
              >
                <span>{copy.nextLesson}</span>
                {isRtl ? <ChevronLeft className="w-4 h-4" /> : <ChevronRight className="w-4 h-4" />}
              </button>
            </div>
          </div>
        </div>
      </div>

      {/* Main Two-Zone Tactical Training Split */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 items-start">
        {/* Left Zone: Interactive Board with Arrows */}
        <div className="lg:col-span-7 border border-slate-500/40 bg-[#0F1522]/85 backdrop-blur-sm rounded-xl p-3 sm:p-4 shadow-lg space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2 pb-2 border-b border-slate-600/45">
            <div className="space-y-0.5">
              <h3 className="text-sm sm:text-base font-bold text-white">
                {pickTacticText(activeLesson.title, language)}
              </h3>
              <div className="flex flex-wrap items-center gap-2 text-xs text-slate-300">
                <span>{pickTacticText(activePhase.title, language)}</span>
                <span aria-hidden="true">·</span>
                <span className={`font-semibold ${getDifficultyColor(activeLesson.difficulty)}`}>
                  {getDifficultyLabel(activeLesson.difficulty, copy)}
                </span>
                <span aria-hidden="true">·</span>
                <span className="text-cyan-200 font-semibold">
                  {pickTacticText(activeLesson.motif, language)}
                </span>
                <span aria-hidden="true">·</span>
                <span>{turnSide === 'w' ? copy.turnWhite : copy.turnBlack}</span>
              </div>
            </div>

            {isCurrentSolved && (
              <span className="inline-flex items-center gap-1 text-xs font-bold text-emerald-300 shrink-0">
                <CheckCircle2 className="w-4 h-4 shrink-0" />
                <span>{copy.solvedBadge}</span>
              </span>
            )}
          </div>

          <TacticalBoard
            fen={boardFen}
            orientation={orientation}
            boardSize="large"
            fullscreenPersistKey="tactics-academy"
            onFlipBoard={() => setOrientation((prev) => (prev === 'white' ? 'black' : 'white'))}
            flipBoardLabel={copy.flipBoardBtn}
            lastMove={lastMove}
            hintSquares={hintSquares}
            bestMoveArrow={arrowBundle.bestArrow}
            alternativeMoveArrow={arrowBundle.altArrow}
            evaluationLabel={analysisResult?.evaluationLabel ?? '0.00'}
            winProbabilityWhite={analysisResult?.winProbabilityWhite ?? 50}
            whitePlayerName={t.whiteName}
            blackPlayerName={t.blackName}
            showEvalBar={true}
            disabled={status === 'solved' || status === 'demoApplied'}
            fullscreenTitle={pickTacticText(activeLesson.title, language)}
            fullscreenHeaderExtra={
              isCurrentSolved ? (
                <span className="inline-flex items-center gap-1 px-2 py-0.5 text-[11px] font-bold rounded bg-emerald-500/20 text-emerald-200 border border-emerald-400/55 whitespace-nowrap shrink-0">
                  <CheckCircle2 className="w-3.5 h-3.5 shrink-0" />
                  <span>{copy.solvedBadge}</span>
                </span>
              ) : undefined
            }
            bottomControls={
              <div className="w-full flex flex-wrap items-center justify-between gap-2">
                <div className="flex flex-wrap items-center gap-2">
                  <button
                    type="button"
                    onClick={handleToggleBestMove}
                    aria-pressed={showBestArrows}
                    className={`min-h-[40px] inline-flex items-center justify-center gap-1.5 px-3.5 py-2 text-xs font-bold rounded-md border whitespace-nowrap transition-colors touch-manipulation cursor-pointer shrink-0 ${
                      showBestArrows
                        ? 'bg-emerald-400 text-slate-950 border-emerald-300 shadow-sm'
                        : 'bg-emerald-500/20 hover:bg-emerald-500/30 text-emerald-100 border-emerald-400/60'
                    }`}
                  >
                    <Navigation className="w-3.5 h-3.5 shrink-0" />
                    <span>{copy.bestTacticBtn}</span>
                  </button>

                  <button
                    type="button"
                    onClick={() => setShowHint((v) => !v)}
                    disabled={status === 'solved' || status === 'demoApplied'}
                    className={`min-h-[40px] inline-flex items-center justify-center gap-1.5 px-3 py-2 text-xs font-bold rounded-md border whitespace-nowrap transition-colors disabled:opacity-45 touch-manipulation cursor-pointer shrink-0 ${
                      showHint
                        ? 'bg-amber-400 text-slate-950 border-amber-300'
                        : 'bg-amber-500/20 hover:bg-amber-500/30 text-amber-200 border-amber-400/60'
                    }`}
                  >
                    <Lightbulb className="w-3.5 h-3.5 shrink-0" />
                    <span>{copy.hintBtn}</span>
                  </button>

                  <button
                    type="button"
                    onClick={handleApplyBestMove}
                    disabled={status === 'solved' || status === 'demoApplied'}
                    className="min-h-[40px] inline-flex items-center justify-center gap-1.5 px-3 py-2 text-xs font-bold rounded-md bg-cyan-500/20 hover:bg-cyan-500/30 text-cyan-100 border border-cyan-400/60 whitespace-nowrap transition-colors disabled:opacity-45 touch-manipulation cursor-pointer shrink-0"
                  >
                    <Play className="w-3.5 h-3.5 shrink-0" />
                    <span>{copy.applyTacticBtn}</span>
                  </button>

                  <button
                    type="button"
                    onClick={() => loadLesson(activeLesson)}
                    className="min-h-[40px] inline-flex items-center justify-center gap-1.5 px-3 py-2 text-xs font-bold rounded-md bg-slate-900/75 hover:bg-slate-800 text-white border border-slate-600/65 whitespace-nowrap transition-colors touch-manipulation cursor-pointer shrink-0"
                  >
                    <RotateCcw className="w-3.5 h-3.5 shrink-0" />
                    <span>{copy.resetBtn}</span>
                  </button>
                </div>

                {showBestArrows && (
                  <div className="flex flex-wrap items-center gap-3 px-2.5 py-1.5 rounded-md bg-slate-950/75 border border-slate-700/75 text-[11px] font-semibold">
                    <span className="inline-flex items-center gap-1.5 text-emerald-200 whitespace-nowrap">
                      <span className="w-2.5 h-2.5 rounded-sm bg-[#10B981] shrink-0" />
                      <span>{copy.greenLegend}:</span>
                      <span className="font-mono text-white" dir="ltr">
                        {activeLesson.bestMoveSan}
                      </span>
                    </span>
                    <span className="inline-flex items-center gap-1.5 text-blue-200 whitespace-nowrap">
                      <span className="w-2.5 h-2.5 rounded-sm bg-[#3B82F6] shrink-0" />
                      <span>{copy.blueLegend}:</span>
                      <span className="font-mono text-white" dir="ltr">
                        {activeLesson.altMoveSan}
                      </span>
                    </span>
                  </div>
                )}
              </div>
            }
            onMoveAttempt={(f, to, promo) => handleMoveAttempt(f, to, promo)}
          />
        </div>

        {/* Right Zone: Objective, Checklist, Explanation & Stockfish Verification */}
        <div className="lg:col-span-5 space-y-4">
          <div className="border border-slate-500/40 bg-[#0F1522]/85 backdrop-blur-sm rounded-xl p-3.5 sm:p-4 shadow-lg space-y-3">
            <div className="space-y-1">
              <div className="text-xs font-bold text-cyan-300 flex items-center gap-1.5">
                <Swords className="w-3.5 h-3.5 shrink-0" />
                <span>{copy.objectiveTitle}</span>
              </div>
              <p className="text-xs sm:text-sm text-slate-100 leading-relaxed">
                {pickTacticText(activeLesson.objective, language)}
              </p>
            </div>

            <div className="p-2.5 rounded-lg bg-cyan-500/10 border border-cyan-400/35 space-y-1">
              <div className="text-[11px] font-bold text-cyan-200 flex items-center gap-1.5">
                <Sparkles className="w-3.5 h-3.5 shrink-0" />
                <span>{copy.coreIdeaTitle}</span>
              </div>
              <p className="text-xs text-slate-100 leading-relaxed">
                {pickTacticText(activeLesson.coreIdea, language)}
              </p>
            </div>

            {status === 'ready' && (
              <div className="p-3 rounded-lg bg-slate-900/70 border border-slate-600/50 text-xs text-slate-200 leading-relaxed">
                {copy.statusReady}
              </div>
            )}

            {(status === 'solved' || status === 'demoApplied') && (
              <div className="p-3 rounded-lg bg-emerald-500/18 border border-emerald-400/65 space-y-2.5">
                <div className="flex items-start gap-2 text-xs sm:text-sm font-bold text-emerald-100">
                  <CheckCircle2 className="w-4 h-4 text-emerald-300 shrink-0 mt-0.5" />
                  <span>
                    {status === 'solved'
                      ? copy.statusSolved(lastPlayedSan || activeLesson.bestMoveSan)
                      : copy.statusDemoApplied(activeLesson.bestMoveSan)}
                  </span>
                </div>
                <div className="flex flex-wrap items-center gap-2">
                  <button
                    type="button"
                    onClick={() => handleStepLesson(1)}
                    className="min-h-[36px] inline-flex items-center gap-1 px-3 py-1.5 text-xs font-bold rounded-md bg-cyan-400 hover:bg-cyan-300 text-slate-950 whitespace-nowrap cursor-pointer shrink-0"
                  >
                    <span>{copy.nextLesson}</span>
                    {isRtl ? <ChevronLeft className="w-3.5 h-3.5" /> : <ChevronRight className="w-3.5 h-3.5" />}
                  </button>
                  <button
                    type="button"
                    onClick={() => loadLesson(activeLesson)}
                    className="min-h-[36px] inline-flex items-center gap-1 px-3 py-1.5 text-xs font-bold rounded-md bg-slate-900/80 hover:bg-slate-800 text-white border border-slate-600 whitespace-nowrap cursor-pointer shrink-0"
                  >
                    <RotateCcw className="w-3.5 h-3.5" />
                    <span>{copy.resetBtn}</span>
                  </button>
                </div>
              </div>
            )}

            {status === 'alternative' && (
              <div className="p-3 rounded-lg bg-blue-500/15 border border-blue-400/60 flex items-start gap-2 text-xs sm:text-sm font-semibold text-blue-100">
                <Sparkles className="w-4 h-4 text-blue-300 shrink-0 mt-0.5" />
                <span>{copy.statusAlternative(lastPlayedSan)}</span>
              </div>
            )}

            {(status === 'mistake' || status === 'otherWrong') && (
              <div className="p-3 rounded-lg bg-rose-500/15 border border-rose-400/60 flex items-start gap-2 text-xs sm:text-sm font-semibold text-rose-100">
                <XCircle className="w-4 h-4 text-rose-300 shrink-0 mt-0.5" />
                <span>
                  {status === 'mistake'
                    ? copy.statusMistake(lastPlayedSan)
                    : copy.statusOtherWrong(lastPlayedSan)}
                </span>
              </div>
            )}
          </div>

          <div className="border border-slate-500/40 bg-[#0F1522]/85 backdrop-blur-sm rounded-xl p-3.5 sm:p-4 shadow-lg space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2 pb-2 border-b border-slate-600/45">
              <h3 className="text-sm font-bold text-white flex items-center gap-2">
                <Lightbulb className="w-4 h-4 text-amber-300 shrink-0" />
                <span>{copy.checklistTitle}</span>
              </h3>
            </div>

            <ol className="space-y-2">
              {lessonSteps.map((step, i) => (
                <li
                  key={i}
                  className="flex items-start gap-2.5 p-2.5 rounded-lg bg-slate-900/70 border border-slate-700/65 text-xs sm:text-sm text-slate-100 leading-relaxed"
                >
                  <span className="w-5 h-5 rounded-md bg-cyan-500/20 border border-cyan-400/50 text-cyan-200 font-mono text-xs font-bold inline-flex items-center justify-center shrink-0 mt-0.5">
                    {i + 1}
                  </span>
                  <span>{step}</span>
                </li>
              ))}
            </ol>

            <div className="pt-1">
              <button
                type="button"
                onClick={() => setShowWrittenSolution((v) => !v)}
                className="w-full min-h-[40px] inline-flex items-center justify-center gap-2 px-3 py-2 text-xs font-bold rounded-lg bg-slate-900 hover:bg-slate-800 text-cyan-200 border border-cyan-400/50 transition-colors cursor-pointer"
              >
                {showWrittenSolution ? (
                  <>
                    <EyeOff className="w-4 h-4 shrink-0" />
                    <span>{copy.hideGuideBtn}</span>
                  </>
                ) : (
                  <>
                    <Eye className="w-4 h-4 shrink-0" />
                    <span>{copy.revealGuideBtn}</span>
                  </>
                )}
              </button>
            </div>

            {showWrittenSolution && (
              <div className="space-y-2.5 pt-1">
                <div className="p-3 rounded-lg bg-emerald-500/12 border border-emerald-400/50 space-y-2">
                  <div className="flex items-center justify-between gap-2 text-xs font-bold text-emerald-200">
                    <span>{copy.explanationTitle}</span>
                    <span className="font-mono text-white" dir="ltr">
                      {activeLesson.bestMoveSan}
                    </span>
                  </div>
                  <p className="text-xs sm:text-sm text-slate-100 leading-relaxed">
                    {pickTacticText(activeLesson.explanation, language)}
                  </p>
                  <div className="pt-1 border-t border-emerald-400/25 flex flex-wrap items-center gap-1.5 text-xs">
                    <span className="text-emerald-200 font-semibold">{copy.followUpLineTitle}</span>
                    <span className="font-mono text-white font-bold" dir="ltr">
                      {activeLesson.followUpLine}
                    </span>
                  </div>
                </div>

                <div className="p-3 rounded-lg bg-blue-500/12 border border-blue-400/50 space-y-1">
                  <div className="flex items-center justify-between gap-2 text-xs font-bold text-blue-200">
                    <span>{copy.alternativeComparisonTitle}</span>
                    <span className="font-mono text-white" dir="ltr">
                      {activeLesson.altMoveSan}
                    </span>
                  </div>
                  <p className="text-xs sm:text-sm text-slate-200 leading-relaxed">
                    {pickTacticText(activeLesson.altComparison, language)}
                  </p>
                </div>

                <div className="p-3 rounded-lg bg-rose-500/12 border border-rose-400/45 space-y-1">
                  <div className="flex items-center justify-between gap-2 text-xs font-bold text-rose-200">
                    <span>{copy.mistakeWarningTitle}</span>
                    <span className="font-mono text-white" dir="ltr">
                      {activeLesson.mistakeSan}
                    </span>
                  </div>
                  <p className="text-xs sm:text-sm text-slate-200 leading-relaxed">
                    {pickTacticText(activeLesson.mistakeNote, language)}
                  </p>
                </div>

                <div className="p-3 rounded-lg bg-amber-500/10 border border-amber-400/40 space-y-1">
                  <div className="text-xs font-bold text-amber-200">{copy.practicalTakeawayTitle}</div>
                  <p className="text-xs sm:text-sm text-slate-100 leading-relaxed">
                    {pickTacticText(activeLesson.practicalTakeaway, language)}
                  </p>
                </div>
              </div>
            )}
          </div>

          <div className="border border-slate-500/40 bg-[#0F1522]/85 backdrop-blur-sm rounded-xl p-3.5 sm:p-4 shadow-lg space-y-2.5">
            <div className="flex items-center justify-between gap-2 pb-2 border-b border-slate-600/45">
              <h3 className="text-xs sm:text-sm font-bold text-white flex items-center gap-2">
                <Cpu className="w-4 h-4 text-emerald-300 shrink-0" />
                <span>{copy.engineTitle}</span>
              </h3>
              {isAnalyzing && (
                <span className="text-[11px] font-mono text-cyan-200">{copy.engineAnalyzing}</span>
              )}
            </div>

            {analysisResult && analysisResult.lines.length > 0 && (
              <div className="space-y-1.5">
                {analysisResult.lines.slice(0, 3).map((line, idx) => (
                  <div
                    key={line.multipv}
                    className="flex items-center justify-between gap-2 px-2.5 py-2 rounded-lg bg-slate-900/75 border border-slate-700/70 text-xs"
                  >
                    <div className="flex items-center gap-2 min-w-0">
                      <span
                        className={`w-2.5 h-2.5 rounded-sm shrink-0 ${
                          idx === 0
                            ? 'bg-[#10B981]'
                            : idx === 1
                            ? 'bg-[#3B82F6]'
                            : 'bg-slate-500'
                        }`}
                      />
                      <span className="font-mono font-bold text-white truncate" dir="ltr">
                        {line.pvSan.slice(0, 5).join(' ')}
                      </span>
                    </div>
                    <span
                      className="font-mono font-bold text-cyan-200 tabular-nums shrink-0"
                      dir="ltr"
                    >
                      {formatLineScore(line)}
                    </span>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      </div>
    </section>
  );
};
