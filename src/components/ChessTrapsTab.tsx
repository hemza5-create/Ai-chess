import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Chess, type Square } from 'chess.js';
import {
  AlertTriangle,
  Award,
  BookOpen,
  Check,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  Copy,
  Cpu,
  Eye,
  Lightbulb,
  Pause,
  Play,
  RotateCcw,
  Search,
  Shield,
  SkipBack,
  SkipForward,
  Swords,
  Target,
  X,
  XCircle,
} from 'lucide-react';
import {
  CHESS_TRAPS_BANK,
  TOTAL_CHESS_TRAPS_COUNT,
  type ChessTrapEntry,
  type OpeningGroup,
  type TrapCategory,
  type TrapDifficulty,
} from '../data/chessTrapsBank.ts';
import { localStockfishEngine } from '../engine/localStockfishEngine.ts';
import { useLanguage } from '../i18n/LanguageContext.tsx';
import { resolveLocalized, type SupportedLanguage } from '../i18n/translations.ts';
import type { BoardOrientation, StockfishAnalysisResult } from '../types/chess.ts';
import { playMoveTapSound, unlockAudioContext } from '../utils/soundEffects.ts';
import { TacticalBoard } from './TacticalBoard.tsx';

export const MASTERED_TRAPS_STORAGE_KEY = 'chess_vision_mastered_traps_v1';
export const CURRENT_TRAP_STORAGE_KEY = 'chess_vision_current_trap_v1';

type SideFilter = 'all' | 'w' | 'b';
type CategoryFilter = 'all' | TrapCategory;
type OpeningFilter = 'all' | OpeningGroup;
type DifficultyFilter = 'all' | TrapDifficulty;
type TrapStudyMode = 'walkthrough' | 'practice';
type PracticeStatus = 'prompt' | 'opponentReply' | 'continue' | 'solved' | 'wrong';

interface TrapTimelineStep {
  plyIndex: number; // 0-based index into movesUci (-1 = starting position)
  moveLabel: string;
  san: string;
  uci: string;
  fen: string;
  lastMove: { from: string; to: string } | null;
  role: 'setup' | 'bait' | 'blunder' | 'punish';
}

interface TrapsCopy {
  heading: string;
  subtitle: string;
  masteredProgress: (done: number, total: number) => string;
  masteredBadge: string;
  searchPlaceholder: string;
  clearSearch: string;
  resetFilters: string;
  noMatchingTraps: string;
  filterOpeningAll: string;
  openingGroups: Record<OpeningGroup, string>;
  filterSideAll: string;
  filterSideWhite: string;
  filterSideBlack: string;
  filterCatAll: string;
  filterCategories: Record<TrapCategory, string>;
  filterDiffAll: string;
  difficultyLabels: Record<ChessTrapEntry['difficulty'], string>;
  modeWalkthrough: string;
  modePractice: string;
  sideWhiteBadge: string;
  sideBlackBadge: string;
  prevTrap: string;
  nextTrap: string;
  flipBoard: string;
  autoPlay: string;
  pausePlay: string;
  jumpToTrap: string;
  resetStart: string;
  stepBack: string;
  stepForward: string;
  hintBtn: string;
  retryPractice: string;
  analyzePosBtn: string;
  analyzingLabel: string;
  previewDefenseBtn: string;
  exitDefensePreviewBtn: string;
  defensePreviewBanner: (san: string) => string;
  tacticalIdeaTitle: string;
  pgnLabel: string;
  copyPgnBtn: string;
  copiedPgnBtn: string;
  timelineTitle: string;
  startPosLabel: string;
  roleBait: string;
  roleBlunder: string;
  rolePunish: string;
  baitTitle: string;
  blunderMoveTitle: string;
  jumpToBlunderBtn: string;
  punishTitle: string;
  tryNowBtn: string;
  defenseTitle: string;
  practicePrompt: (sideName: string, blunderMove?: string) => string;
  practiceOpponentReply: string;
  practiceContinue: string;
  practiceSolved: string;
  practiceWrong: string;
  trapsCatalogTitle: string;
  hintActive: (from: string, to: string) => string;
}

const COPY_BY_LANG: Record<SupportedLanguage, TrapsCopy> = {
  ar: {
    heading: 'موسوعة أفخاخ الشطرنج التكتيكية',
    subtitle: 'أكثر من 50 فخاً مصنفاً حسب الافتتاحات مع الاسم بالعربية والإنجليزية، خطوات PGN التفاعلية، شرح الخطأ القاتل، ووضع اختبار لإيجاد نقلة الفخ الحاسمة.',
    masteredProgress: (done, total) => `المُتقَن: ${done} / ${total}`,
    masteredBadge: 'مُتقَن',
    searchPlaceholder: 'ابحث باسم الفخ بالعربية أو الإنجليزية أو اسم الافتتاح...',
    clearSearch: 'مسح البحث',
    resetFilters: 'إعادة ضبط الفلاتر',
    noMatchingTraps: 'لا توجد أفخاخ مطابقة للتصفية الحالية.',
    filterOpeningAll: 'كل الافتتاحات',
    openingGroups: {
      italian: 'الافتتاح الإيطالي',
      sicilian: 'الدفاع الصقلي',
      queensGambit: 'جامبيت الملكة',
      ruyLopez: 'روي لوبيز',
      french: 'الدفاع الفرنسي',
      caroKann: 'الكاروكان',
      indian: 'الدفاع الهندي',
      openGambits: 'جامبيتات مفتوحة',
    },
    filterSideAll: 'كل الألوان',
    filterSideWhite: 'فخاخ الأبيض',
    filterSideBlack: 'فخاخ الأسود',
    filterCatAll: 'كل الأنواع',
    filterCategories: {
      mating: 'كش مات سريع',
      material: 'كسب قطعة / وزير',
      gambit: 'أفخاخ الجامبيت',
    },
    filterDiffAll: 'كل المستويات',
    difficultyLabels: {
      beginner: 'مبتدئ',
      intermediate: 'متوسط',
      advanced: 'متقدم',
    },
    modeWalkthrough: 'شرح متدرج',
    modePractice: 'اختبار الفخ (أوجد النقلة)',
    sideWhiteBadge: 'فخ لصالح الأبيض',
    sideBlackBadge: 'فخ لصالح الأسود',
    prevTrap: 'الفخ السابق',
    nextTrap: 'الفخ التالي',
    flipBoard: 'قلب الرقعة',
    autoPlay: 'تشغيل تلقائي',
    pausePlay: 'إيقاف مؤقت',
    jumpToTrap: 'نقطة الفخ',
    resetStart: 'من البداية',
    stepBack: 'رجوع',
    stepForward: 'تقديم',
    hintBtn: 'تلميح',
    retryPractice: 'إعادة المحاولة',
    analyzePosBtn: 'تقييم Stockfish 19',
    analyzingLabel: 'جاري الحساب...',
    previewDefenseBtn: 'شاهد الرد الصحيح للتفادي',
    exitDefensePreviewBtn: 'العودة لخط الفخ',
    defensePreviewBanner: (san) => `معاينة التفادي الآمن بدلاً من الخطأ: ${san}`,
    tacticalIdeaTitle: 'الفكرة التكتيكية',
    pgnLabel: 'تسلسل PGN / SAN الكامل',
    copyPgnBtn: 'نسخ PGN',
    copiedPgnBtn: 'تم النسخ',
    timelineTitle: 'تشغيل النقلات خطوة بخطوة',
    startPosLabel: 'الوضعية الابتدائية',
    roleBait: 'طُعم',
    roleBlunder: 'نقلة خاطئة',
    rolePunish: 'عقاب حاسم',
    baitTitle: '1. نقلة الإغراء والنقلة الخاطئة للخصم',
    blunderMoveTitle: 'النقلة الخاطئة للخصم',
    jumpToBlunderBtn: 'عرض الخطأ على الرقعة',
    punishTitle: '2. كيفية الاستغلال ونقلة الفخ الحاسمة',
    tryNowBtn: 'اختبر نفسك الآن',
    defenseTitle: '3. كيف تتفادى الفخ؟',
    practicePrompt: (sideName, blunderMove) =>
      blunderMove
        ? `بعد خطأ الخصم (${blunderMove}) — دور ${sideName}: أوجد نقلة الفخ الحاسمة على الرقعة!`
        : `دور ${sideName} — أوجد نقلة الفخ الحاسمة على الرقعة!`,
    practiceOpponentReply: 'رد المنافس...',
    practiceContinue: 'ممتاز! واصل إكمال العقاب التكتيكي.',
    practiceSolved: 'أحسنت! وجدت نقلة الفخ الحاسمة وأتقنت التنفيذ.',
    practiceWrong: 'ليست نقلة الفخ الصحيحة — جرّب نقلة أخرى أو اضغط «تلميح».',
    trapsCatalogTitle: 'فهرس أفخاخ الافتتاحات',
    hintActive: (from, to) => `تلميح: حرّك من ${from} إلى ${to}`,
  },
  en: {
    heading: 'Tactical Chess Traps Studio',
    subtitle: 'Over 50 opening traps organized by opening family with Arabic & English names, step-by-step PGN/SAN playback, blunder breakdown, and interactive challenge mode.',
    masteredProgress: (done, total) => `Mastered: ${done} / ${total}`,
    masteredBadge: 'Mastered',
    searchPlaceholder: 'Search trap by Arabic/English title or opening...',
    clearSearch: 'Clear search',
    resetFilters: 'Reset Filters',
    noMatchingTraps: 'No traps match the active filters.',
    filterOpeningAll: 'All Openings',
    openingGroups: {
      italian: 'Italian Game',
      sicilian: 'Sicilian Defense',
      queensGambit: "Queen's Gambit",
      ruyLopez: 'Ruy Lopez',
      french: 'French Defense',
      caroKann: 'Caro-Kann',
      indian: 'Indian Defenses',
      openGambits: 'Open Gambits',
    },
    filterSideAll: 'All Sides',
    filterSideWhite: 'White Traps',
    filterSideBlack: 'Black Traps',
    filterCatAll: 'All Categories',
    filterCategories: {
      mating: 'Checkmate Traps',
      material: 'Material & Queen Traps',
      gambit: 'Gambit Traps',
    },
    filterDiffAll: 'All Levels',
    difficultyLabels: {
      beginner: 'Beginner',
      intermediate: 'Intermediate',
      advanced: 'Advanced',
    },
    modeWalkthrough: 'Guided Walkthrough',
    modePractice: 'Trap Quiz (Find the Move)',
    sideWhiteBadge: 'Trap for White',
    sideBlackBadge: 'Trap for Black',
    prevTrap: 'Previous',
    nextTrap: 'Next',
    flipBoard: 'Flip Board',
    autoPlay: 'Auto Play',
    pausePlay: 'Pause',
    jumpToTrap: 'Trap Trigger',
    resetStart: 'Start',
    stepBack: 'Back',
    stepForward: 'Forward',
    hintBtn: 'Hint',
    retryPractice: 'Retry',
    analyzePosBtn: 'Stockfish 19 Eval',
    analyzingLabel: 'Analyzing...',
    previewDefenseBtn: 'Preview Safe Refutation',
    exitDefensePreviewBtn: 'Return to Trap Line',
    defensePreviewBanner: (san) => `Previewing safe defense instead of blunder: ${san}`,
    tacticalIdeaTitle: 'Tactical Idea',
    pgnLabel: 'Full PGN / SAN Line',
    copyPgnBtn: 'Copy PGN',
    copiedPgnBtn: 'Copied',
    timelineTitle: 'Step-by-Step Playback',
    startPosLabel: 'Start',
    roleBait: 'Bait',
    roleBlunder: 'Blunder',
    rolePunish: 'Decisive Move',
    baitTitle: '1. The Bait & Opponent Blunder',
    blunderMoveTitle: 'Opponent Blunder',
    jumpToBlunderBtn: 'View Blunder',
    punishTitle: '2. How to Exploit (Decisive Move)',
    tryNowBtn: 'Test Yourself',
    defenseTitle: '3. How to Refute / Defend',
    practicePrompt: (sideName, blunderMove) =>
      blunderMove
        ? `After opponent blunder (${blunderMove}), ${sideName} to move — find the decisive trap move!`
        : `${sideName} to move — find the decisive trap move!`,
    practiceOpponentReply: 'Opponent responds...',
    practiceContinue: 'Nice move! Continue the tactical punishment.',
    practiceSolved: 'Mastered! You found the decisive trap sequence.',
    practiceWrong: 'Not the trap move — try again or tap Hint.',
    trapsCatalogTitle: 'Opening Traps Catalog',
    hintActive: (from, to) => `Hint: move from ${from} to ${to}`,
  },
  fr: {
    heading: 'Atelier des Pièges Tactiques',
    subtitle: 'Plus de 50 pièges classés par ouverture avec notation PGN/SAN, explication de la gaffe adverse et mode quiz interactif.',
    masteredProgress: (done, total) => `Maîtrisés : ${done} / ${total}`,
    masteredBadge: 'Maîtrisé',
    searchPlaceholder: 'Rechercher un piège ou une ouverture...',
    clearSearch: 'Effacer',
    resetFilters: 'Réinitialiser',
    noMatchingTraps: 'Aucun piège ne correspond à ces filtres.',
    filterOpeningAll: 'Toutes ouvertures',
    openingGroups: {
      italian: 'Partie Italienne',
      sicilian: 'Défense Sicilienne',
      queensGambit: 'Gambit Dame',
      ruyLopez: 'Partie Espagnole',
      french: 'Défense Française',
      caroKann: 'Caro-Kann',
      indian: 'Défenses Indiennes',
      openGambits: 'Gambits Ouverts',
    },
    filterSideAll: 'Tous les camps',
    filterSideWhite: 'Pièges Blancs',
    filterSideBlack: 'Pièges Noirs',
    filterCatAll: 'Toutes catégories',
    filterCategories: {
      mating: 'Pièges de Mat',
      material: 'Gain de matériel',
      gambit: 'Pièges de Gambit',
    },
    filterDiffAll: 'Tous niveaux',
    difficultyLabels: {
      beginner: 'Débutant',
      intermediate: 'Intermédiaire',
      advanced: 'Avancé',
    },
    modeWalkthrough: 'Exploration guidée',
    modePractice: 'Quiz : Trouver le piège',
    sideWhiteBadge: 'Pour les Blancs',
    sideBlackBadge: 'Pour les Noirs',
    prevTrap: 'Précédent',
    nextTrap: 'Suivant',
    flipBoard: 'Inverser',
    autoPlay: 'Lecture auto',
    pausePlay: 'Pause',
    jumpToTrap: 'Moment clé',
    resetStart: 'Début',
    stepBack: 'Reculer',
    stepForward: 'Avancer',
    hintBtn: 'Indice',
    retryPractice: 'Réessayer',
    analyzePosBtn: 'Éval Stockfish 19',
    analyzingLabel: 'Calcul...',
    previewDefenseBtn: 'Voir la défense sûre',
    exitDefensePreviewBtn: 'Revenir au piège',
    defensePreviewBanner: (san) => `Aperçu de la défense sûre : ${san}`,
    tacticalIdeaTitle: 'Idée Tactique',
    pgnLabel: 'Séquence PGN / SAN',
    copyPgnBtn: 'Copier PGN',
    copiedPgnBtn: 'Copié',
    timelineTitle: 'Lecture coup par coup',
    startPosLabel: 'Départ',
    roleBait: 'Appât',
    roleBlunder: 'Erreur',
    rolePunish: 'Coup gagnant',
    baitTitle: '1. L’appât et la gaffe adverse',
    blunderMoveTitle: 'Erreur adverse',
    jumpToBlunderBtn: 'Voir l’erreur',
    punishTitle: '2. Comment exploiter l’erreur',
    tryNowBtn: 'Tester sur l’échiquier',
    defenseTitle: '3. Comment éviter le piège',
    practicePrompt: (sideName, blunderMove) =>
      blunderMove
        ? `Après l’erreur (${blunderMove}), trait aux ${sideName} — trouvez le coup décisif !`
        : `Trait aux ${sideName} — trouvez le coup décisif !`,
    practiceOpponentReply: 'Réponse adverse...',
    practiceContinue: 'Bien joué ! Continuez la combinaison.',
    practiceSolved: 'Bravo ! Piège maîtrisé et enregistré.',
    practiceWrong: 'Ce n’est pas le coup du piège — réessayez ou utilisez Indice.',
    trapsCatalogTitle: 'Catalogue des pièges',
    hintActive: (from, to) => `Indice : ${from} → ${to}`,
  },
  ru: {
    heading: 'Школа тактических ловушек',
    subtitle: 'Более 50 ловушек по дебютам с записью PGN/SAN, разбором ошибки соперника и интерактивным тренажёром.',
    masteredProgress: (done, total) => `Освоено: ${done} / ${total}`,
    masteredBadge: 'Освоено',
    searchPlaceholder: 'Поиск по названию или дебюту...',
    clearSearch: 'Очистить',
    resetFilters: 'Сбросить фильтры',
    noMatchingTraps: 'Ловушки по выбранным фильтрам не найдены.',
    filterOpeningAll: 'Все дебюты',
    openingGroups: {
      italian: 'Итальянская партия',
      sicilian: 'Сицилианская защита',
      queensGambit: 'Ферзевый гамбит',
      ruyLopez: 'Испанская партия',
      french: 'Французская защита',
      caroKann: 'Защита Каро-Канн',
      indian: 'Индийские защиты',
      openGambits: 'Открытые гамбиты',
    },
    filterSideAll: 'Обе стороны',
    filterSideWhite: 'За белых',
    filterSideBlack: 'За чёрных',
    filterCatAll: 'Все типы',
    filterCategories: {
      mating: 'Матовые ловушки',
      material: 'Выигрыш материала',
      gambit: 'Гамбитные ловушки',
    },
    filterDiffAll: 'Любой уровень',
    difficultyLabels: {
      beginner: 'Новичок',
      intermediate: 'Средний',
      advanced: 'Продвинутый',
    },
    modeWalkthrough: 'Пошаговый разбор',
    modePractice: 'Тест: найдите удар',
    sideWhiteBadge: 'Ловушка белых',
    sideBlackBadge: 'Ловушка чёрных',
    prevTrap: 'Назад',
    nextTrap: 'Вперёд',
    flipBoard: 'Перевернуть',
    autoPlay: 'Автопоказ',
    pausePlay: 'Пауза',
    jumpToTrap: 'Момент ловушки',
    resetStart: 'В начало',
    stepBack: 'Шаг назад',
    stepForward: 'Шаг вперёд',
    hintBtn: 'Подсказка',
    retryPractice: 'Заново',
    analyzePosBtn: 'Оценка Stockfish 19',
    analyzingLabel: 'Расчёт...',
    previewDefenseBtn: 'Показать защиту',
    exitDefensePreviewBtn: 'Вернуться к ловушке',
    defensePreviewBanner: (san) => `Просмотр безопасной защиты: ${san}`,
    tacticalIdeaTitle: 'Тактическая идея',
    pgnLabel: 'Полная запись PGN / SAN',
    copyPgnBtn: 'Копировать PGN',
    copiedPgnBtn: 'Скопировано',
    timelineTitle: 'Разбор по ходам',
    startPosLabel: 'Начало',
    roleBait: 'Приманка',
    roleBlunder: 'Ошибка',
    rolePunish: 'Решающий удар',
    baitTitle: '1. Приманка и ошибка соперника',
    blunderMoveTitle: 'Ошибка соперника',
    jumpToBlunderBtn: 'Показать ошибку',
    punishTitle: '2. Наказание и решающий ход',
    tryNowBtn: 'Решить на доске',
    defenseTitle: '3. Как защититься',
    practicePrompt: (sideName, blunderMove) =>
      blunderMove
        ? `После ошибки (${blunderMove}) ход (${sideName}) — найдите решающий удар!`
        : `Ход (${sideName}) — найдите решающий удар!`,
    practiceOpponentReply: 'Ответ соперника...',
    practiceContinue: 'Отлично! Продолжайте комбинацию.',
    practiceSolved: 'Ловушка освоена и сохранена в прогресс!',
    practiceWrong: 'Неверный ход — попробуйте снова или возьмите подсказку.',
    trapsCatalogTitle: 'Список ловушек',
    hintActive: (from, to) => `Подсказка: ${from} → ${to}`,
  },
  zh: {
    heading: '国际象棋战术陷阱宝典',
    subtitle: '精选 50+ 个按开局分类的经典陷阱：含 PGN/SAN 棋谱、对手失误解析与实战找妙手测试。',
    masteredProgress: (done, total) => `已掌握: ${done} / ${total}`,
    masteredBadge: '已掌握',
    searchPlaceholder: '搜索陷阱名称或开局...',
    clearSearch: '清除',
    resetFilters: '重置筛选',
    noMatchingTraps: '没有符合当前筛选条件的陷阱。',
    filterOpeningAll: '全部开局',
    openingGroups: {
      italian: '意大利开局',
      sicilian: '西西里防御',
      queensGambit: '后翼弃兵',
      ruyLopez: '西班牙开局',
      french: '法兰西防御',
      caroKann: '卡罗-卡恩防御',
      indian: '印度防御体系',
      openGambits: '开放式弃兵',
    },
    filterSideAll: '全部',
    filterSideWhite: '白方陷阱',
    filterSideBlack: '黑方陷阱',
    filterCatAll: '全部分类',
    filterCategories: {
      mating: '速杀陷阱',
      material: '吃子/捉后陷阱',
      gambit: '弃兵陷阱',
    },
    filterDiffAll: '全部难度',
    difficultyLabels: {
      beginner: '初级',
      intermediate: '中级',
      advanced: '高级',
    },
    modeWalkthrough: '逐步演示',
    modePractice: '实战测验',
    sideWhiteBadge: '白方设伏',
    sideBlackBadge: '黑方设伏',
    prevTrap: '上一个',
    nextTrap: '下一个',
    flipBoard: '翻转棋盘',
    autoPlay: '自动播放',
    pausePlay: '暂停',
    jumpToTrap: '跳至陷阱点',
    resetStart: '回到开局',
    stepBack: '上一步',
    stepForward: '下一步',
    hintBtn: '提示',
    retryPractice: '重练',
    analyzePosBtn: 'Stockfish 19 评估',
    analyzingLabel: '计算中...',
    previewDefenseBtn: '查看正确防范走法',
    exitDefensePreviewBtn: '返回陷阱路线',
    defensePreviewBanner: (san) => `正在演示安全防范走法: ${san}`,
    tacticalIdeaTitle: '战术思路',
    pgnLabel: '完整 PGN / SAN 棋谱',
    copyPgnBtn: '复制 PGN',
    copiedPgnBtn: '已复制',
    timelineTitle: '逐步演示',
    startPosLabel: '初始局面',
    roleBait: '诱饵',
    roleBlunder: '漏招',
    rolePunish: '致胜着法',
    baitTitle: '1. 诱敌着法与对手漏招',
    blunderMoveTitle: '对手漏招',
    jumpToBlunderBtn: '查看漏招',
    punishTitle: '2. 如何抓住机会惩罚对手',
    tryNowBtn: '立即测验',
    defenseTitle: '3. 如何识破与防范',
    practicePrompt: (sideName, blunderMove) =>
      blunderMove
        ? `对手走出漏招 (${blunderMove}) 后轮到${sideName} — 找出决定性的陷阱着法！`
        : `轮到${sideName} — 找出决定性的陷阱着法！`,
    practiceOpponentReply: '对手应着中...',
    practiceContinue: '走得漂亮！继续完成战术打击。',
    practiceSolved: '太棒了！已完整掌握此陷阱并保存记录。',
    practiceWrong: '不是最佳陷阱着法 — 请再试一次或点击“提示”。',
    trapsCatalogTitle: '陷阱目录',
    hintActive: (from, to) => `提示: ${from} → ${to}`,
  },
  pt: {
    heading: 'Estúdio de Armadilhas Táticas',
    subtitle: 'Mais de 50 armadilhas organizadas por abertura com PGN/SAN passo a passo, análise de erros graves e modo de desafio interativo.',
    masteredProgress: (done, total) => `Dominadas: ${done} / ${total}`,
    masteredBadge: 'Dominada',
    searchPlaceholder: 'Buscar armadilha por título ou abertura...',
    clearSearch: 'Limpar busca',
    resetFilters: 'Redefinir Filtros',
    noMatchingTraps: 'Nenhuma armadilha corresponde aos filtros ativos.',
    filterOpeningAll: 'Todas as Aberturas',
    openingGroups: {
      italian: 'Abertura Italiana',
      sicilian: 'Defesa Siciliana',
      queensGambit: 'Gambito da Dama',
      ruyLopez: 'Abertura Espanhola',
      french: 'Defesa Francesa',
      caroKann: 'Caro-Kann',
      indian: 'Defesas Indianas',
      openGambits: 'Gambitos Abertos',
    },
    filterSideAll: 'Ambos os Lados',
    filterSideWhite: 'Armadilhas das Brancas',
    filterSideBlack: 'Armadilhas das Pretas',
    filterCatAll: 'Todas as Categorias',
    filterCategories: {
      mating: 'Armadilhas de Mate',
      material: 'Ganho de Material / Dama',
      gambit: 'Armadilhas de Gambito',
    },
    filterDiffAll: 'Todos os Níveis',
    difficultyLabels: {
      beginner: 'Iniciante',
      intermediate: 'Intermediário',
      advanced: 'Avançado',
    },
    modeWalkthrough: 'Explicação Guiada',
    modePractice: 'Quiz da Armadilha',
    sideWhiteBadge: 'Armadilha para Brancas',
    sideBlackBadge: 'Armadilha para Pretas',
    prevTrap: 'Anterior',
    nextTrap: 'Próxima',
    flipBoard: 'Girar Tabuleiro',
    autoPlay: 'Reprodução Auto',
    pausePlay: 'Pausar',
    jumpToTrap: 'Ponto da Armadilha',
    resetStart: 'Início',
    stepBack: 'Voltar',
    stepForward: 'Avançar',
    hintBtn: 'Dica',
    retryPractice: 'Tentar de Novo',
    analyzePosBtn: 'Avaliação Stockfish 19',
    analyzingLabel: 'Analisando...',
    previewDefenseBtn: 'Ver Defesa Segura',
    exitDefensePreviewBtn: 'Voltar à Linha da Armadilha',
    defensePreviewBanner: (san) => `Visualizando defesa segura no lugar do erro: ${san}`,
    tacticalIdeaTitle: 'Ideia Tática',
    pgnLabel: 'Linha PGN / SAN Completa',
    copyPgnBtn: 'Copiar PGN',
    copiedPgnBtn: 'Copiado',
    timelineTitle: 'Reprodução Passo a Passo',
    startPosLabel: 'Início',
    roleBait: 'Isca',
    roleBlunder: 'Erro Grave',
    rolePunish: 'Lance Decisivo',
    baitTitle: '1. A Isca e o Erro do Oponente',
    blunderMoveTitle: 'Erro do Oponente',
    jumpToBlunderBtn: 'Ver Erro',
    punishTitle: '2. Como Explorar (Lance Decisivo)',
    tryNowBtn: 'Testar Agora',
    defenseTitle: '3. Como Evitar / Defender',
    practicePrompt: (sideName, blunderMove) =>
      blunderMove
        ? `Após o erro (${blunderMove}), vez das ${sideName} — encontre o lance decisivo da armadilha!`
        : `Vez das ${sideName} — encontre o lance decisivo da armadilha!`,
    practiceOpponentReply: 'Oponente respondendo...',
    practiceContinue: 'Belo lance! Continue a punição tática.',
    practiceSolved: 'Dominada! Você encontrou a sequência decisiva da armadilha.',
    practiceWrong: 'Não é o lance da armadilha — tente novamente ou toque em Dica.',
    trapsCatalogTitle: 'Catálogo de Armadilhas',
    hintActive: (from, to) => `Dica: mova de ${from} para ${to}`,
  },
  hi: {
    heading: 'सामरिक शतरंज जाल स्टूडियो',
    subtitle: '50 से अधिक ओपनिंग जाल: चरण-दर-चरण PGN/SAN प्लेबैक, बड़ी भूल की व्याख्या और इंटरैक्टिव अभ्यास।',
    masteredProgress: (done, total) => `महारत: ${done} / ${total}`,
    masteredBadge: 'महारत हासिल',
    searchPlaceholder: 'नाम या ओपनिंग से जाल खोजें...',
    clearSearch: 'खोज साफ़ करें',
    resetFilters: 'फ़िल्टर रीसेट करें',
    noMatchingTraps: 'सक्रिय फ़िल्टर से कोई जाल मेल नहीं खाता।',
    filterOpeningAll: 'सभी ओपनिंग',
    openingGroups: {
      italian: 'इटैलियन गेम',
      sicilian: 'सिसिलियन डिफेंस',
      queensGambit: 'क्वीन्स गैम्बिट',
      ruyLopez: 'रुई लोपेज़',
      french: 'फ्रेंच डिफेंस',
      caroKann: 'कारो-कान',
      indian: 'इंडियन डिफेंस',
      openGambits: 'ओपन गैम्बिट्स',
    },
    filterSideAll: 'दोनों पक्ष',
    filterSideWhite: 'सफ़ेद के जाल',
    filterSideBlack: 'काले के जाल',
    filterCatAll: 'सभी श्रेणियाँ',
    filterCategories: {
      mating: 'चेकमेट जाल',
      material: 'मोहरा / रानी लाभ जाल',
      gambit: 'गैम्बिट जाल',
    },
    filterDiffAll: 'सभी स्तर',
    difficultyLabels: {
      beginner: 'शुरुआती',
      intermediate: 'मध्यम',
      advanced: 'उन्नत',
    },
    modeWalkthrough: 'क्रमबद्ध व्याख्या',
    modePractice: 'जाल क्विज़ (चाल खोजें)',
    sideWhiteBadge: 'सफ़ेद के लिए जाल',
    sideBlackBadge: 'काले के लिए जाल',
    prevTrap: 'पिछला',
    nextTrap: 'अगला',
    flipBoard: 'बिसात पलटें',
    autoPlay: 'ऑटो प्ले',
    pausePlay: 'रोकें',
    jumpToTrap: 'जाल बिंदु',
    resetStart: 'प्रारंभ',
    stepBack: 'पीछे',
    stepForward: 'आगे',
    hintBtn: 'संकेत',
    retryPractice: 'पुनः प्रयास करें',
    analyzePosBtn: 'Stockfish 19 मूल्यांकन',
    analyzingLabel: 'विश्लेषण...',
    previewDefenseBtn: 'सुरक्षित बचाव देखें',
    exitDefensePreviewBtn: 'जाल लाइन पर लौटें',
    defensePreviewBanner: (san) => `भूल के बजाय सुरक्षित बचाव का पूर्वावलोकन: ${san}`,
    tacticalIdeaTitle: 'सामरिक विचार',
    pgnLabel: 'पूर्ण PGN / SAN क्रम',
    copyPgnBtn: 'PGN कॉपी करें',
    copiedPgnBtn: 'कॉपी हो गया',
    timelineTitle: 'चरण-दर-चरण प्लेबैक',
    startPosLabel: 'प्रारंभ',
    roleBait: 'चारे की चाल',
    roleBlunder: 'बड़ी भूल',
    rolePunish: 'निर्णायक चाल',
    baitTitle: '1. प्रलोभन और प्रतिद्वंद्वी की भूल',
    blunderMoveTitle: 'प्रतिद्वंद्वी की भूल',
    jumpToBlunderBtn: 'भूल देखें',
    punishTitle: '2. दंडित कैसे करें (निर्णायक चाल)',
    tryNowBtn: 'खुद को परखें',
    defenseTitle: '3. जाल से कैसे बचें?',
    practicePrompt: (sideName, blunderMove) =>
      blunderMove
        ? `प्रतिद्वंद्वी की भूल (${blunderMove}) के बाद ${sideName} की बारी — बिसात पर निर्णायक जाल चाल खोजें!`
        : `${sideName} की बारी — बिसात पर निर्णायक जाल चाल खोजें!`,
    practiceOpponentReply: 'प्रतिद्वंद्वी का जवाब...',
    practiceContinue: 'शानदार चाल! सामरिक दंड जारी रखें।',
    practiceSolved: 'बढ़िया! आपने निर्णायक जाल क्रम खोज लिया।',
    practiceWrong: 'सही जाल चाल नहीं है — फिर कोशिश करें या संकेत दबाएँ।',
    trapsCatalogTitle: 'ओपनिंग जाल सूची',
    hintActive: (from, to) => `संकेत: ${from} से ${to} पर चलें`,
  },
  id: {
    heading: 'Studio Jebakan Taktis Catur',
    subtitle: 'Lebih dari 50 jebakan pembukaan lengkap dengan pemutaran PGN/SAN bertahap, analisis blunder, dan mode kuis interaktif.',
    masteredProgress: (done, total) => `Dikuasai: ${done} / ${total}`,
    masteredBadge: 'Dikuasai',
    searchPlaceholder: 'Cari jebakan berdasarkan nama atau pembukaan...',
    clearSearch: 'Hapus pencarian',
    resetFilters: 'Atur Ulang Filter',
    noMatchingTraps: 'Tidak ada jebakan yang cocok dengan filter aktif.',
    filterOpeningAll: 'Semua Pembukaan',
    openingGroups: {
      italian: 'Permainan Italia',
      sicilian: 'Pertahanan Sisilia',
      queensGambit: 'Gambit Menteri',
      ruyLopez: 'Ruy Lopez',
      french: 'Pertahanan Prancis',
      caroKann: 'Caro-Kann',
      indian: 'Pertahanan India',
      openGambits: 'Gambit Terbuka',
    },
    filterSideAll: 'Semua Sisi',
    filterSideWhite: 'Jebakan Putih',
    filterSideBlack: 'Jebakan Hitam',
    filterCatAll: 'Semua Kategori',
    filterCategories: {
      mating: 'Jebakan Skakmat',
      material: 'Jebakan Materi & Menteri',
      gambit: 'Jebakan Gambit',
    },
    filterDiffAll: 'Semua Tingkat',
    difficultyLabels: {
      beginner: 'Pemula',
      intermediate: 'Menengah',
      advanced: 'Mahir',
    },
    modeWalkthrough: 'Panduan Bertahap',
    modePractice: 'Kuis Jebakan',
    sideWhiteBadge: 'Jebakan untuk Putih',
    sideBlackBadge: 'Jebakan untuk Hitam',
    prevTrap: 'Sebelumnya',
    nextTrap: 'Berikutnya',
    flipBoard: 'Putar Papan',
    autoPlay: 'Putar Otomatis',
    pausePlay: 'Jeda',
    jumpToTrap: 'Titik Jebakan',
    resetStart: 'Awal',
    stepBack: 'Mundur',
    stepForward: 'Maju',
    hintBtn: 'Petunjuk',
    retryPractice: 'Coba Lagi',
    analyzePosBtn: 'Evaluasi Stockfish 19',
    analyzingLabel: 'Menganalisis...',
    previewDefenseBtn: 'Lihat Pertahanan Aman',
    exitDefensePreviewBtn: 'Kembali ke Jalur Jebakan',
    defensePreviewBanner: (san) => `Pratinjau pertahanan aman alih-alih blunder: ${san}`,
    tacticalIdeaTitle: 'Ide Taktis',
    pgnLabel: 'Jalur PGN / SAN Lengkap',
    copyPgnBtn: 'Salin PGN',
    copiedPgnBtn: 'Disalin',
    timelineTitle: 'Pemutaran Langkah demi Langkah',
    startPosLabel: 'Mulai',
    roleBait: 'Umpan',
    roleBlunder: 'Blunder',
    rolePunish: 'Langkah Penentu',
    baitTitle: '1. Umpan & Blunder Lawan',
    blunderMoveTitle: 'Blunder Lawan',
    jumpToBlunderBtn: 'Lihat Blunder',
    punishTitle: '2. Cara Menghukum (Langkah Penentu)',
    tryNowBtn: 'Uji Diri Anda',
    defenseTitle: '3. Cara Menghindar / Bertahan',
    practicePrompt: (sideName, blunderMove) =>
      blunderMove
        ? `Setelah blunder lawan (${blunderMove}), giliran ${sideName} — temukan langkah jebakan penentu!`
        : `Giliran ${sideName} — temukan langkah jebakan penentu!`,
    practiceOpponentReply: 'Lawan merespons...',
    practiceContinue: 'Bagus! Lanjutkan hukuman taktis.',
    practiceSolved: 'Dikuasai! Anda menemukan urutan jebakan penentu.',
    practiceWrong: 'Bukan langkah jebakan — coba lagi atau ketuk Petunjuk.',
    trapsCatalogTitle: 'Katalog Jebakan Pembukaan',
    hintActive: (from, to) => `Petunjuk: pindahkan dari ${from} ke ${to}`,
  },
  es: {
    heading: 'Estudio de Trampas Tácticas',
    subtitle: 'Más de 50 trampas de apertura organizadas por familia con reproducción PGN/SAN paso a paso, análisis de errores graves y modo desafío.',
    masteredProgress: (done, total) => `Dominadas: ${done} / ${total}`,
    masteredBadge: 'Dominada',
    searchPlaceholder: 'Buscar trampa por título o apertura...',
    clearSearch: 'Limpiar búsqueda',
    resetFilters: 'Restablecer Filtros',
    noMatchingTraps: 'No hay trampas que coincidan con los filtros activos.',
    filterOpeningAll: 'Todas las Aperturas',
    openingGroups: {
      italian: 'Apertura Italiana',
      sicilian: 'Defensa Siciliana',
      queensGambit: 'Gambito de Dama',
      ruyLopez: 'Apertura Española',
      french: 'Defensa Francesa',
      caroKann: 'Caro-Kann',
      indian: 'Defensas Indias',
      openGambits: 'Gambitos Abiertos',
    },
    filterSideAll: 'Ambos Bandos',
    filterSideWhite: 'Trampas de Blancas',
    filterSideBlack: 'Trampas de Negras',
    filterCatAll: 'Todas las Categorías',
    filterCategories: {
      mating: 'Trampas de Mate',
      material: 'Ganancia de Material / Dama',
      gambit: 'Trampas de Gambito',
    },
    filterDiffAll: 'Todos los Niveles',
    difficultyLabels: {
      beginner: 'Principiante',
      intermediate: 'Intermedio',
      advanced: 'Avanzado',
    },
    modeWalkthrough: 'Recorrido Guiado',
    modePractice: 'Quiz de Trampa',
    sideWhiteBadge: 'Trampa para Blancas',
    sideBlackBadge: 'Trampa para Negras',
    prevTrap: 'Anterior',
    nextTrap: 'Siguiente',
    flipBoard: 'Girar Tablero',
    autoPlay: 'Reproducción Auto',
    pausePlay: 'Pausar',
    jumpToTrap: 'Punto Clave',
    resetStart: 'Inicio',
    stepBack: 'Atrás',
    stepForward: 'Adelante',
    hintBtn: 'Pista',
    retryPractice: 'Reintentar',
    analyzePosBtn: 'Evaluación Stockfish 19',
    analyzingLabel: 'Analizando...',
    previewDefenseBtn: 'Ver Defensa Segura',
    exitDefensePreviewBtn: 'Volver a la Trampa',
    defensePreviewBanner: (san) => `Previsualizando defensa segura en lugar del error: ${san}`,
    tacticalIdeaTitle: 'Idea Táctica',
    pgnLabel: 'Línea PGN / SAN Completa',
    copyPgnBtn: 'Copiar PGN',
    copiedPgnBtn: 'Copiado',
    timelineTitle: 'Reproducción Paso a Paso',
    startPosLabel: 'Inicio',
    roleBait: 'Cebo',
    roleBlunder: 'Error Grave',
    rolePunish: 'Jugada Decisiva',
    baitTitle: '1. El Cebo y el Error del Rival',
    blunderMoveTitle: 'Error del Rival',
    jumpToBlunderBtn: 'Ver Error',
    punishTitle: '2. Cómo Explotar (Jugada Decisiva)',
    tryNowBtn: 'Ponte a Prueba',
    defenseTitle: '3. Cómo Evitar / Defenderse',
    practicePrompt: (sideName, blunderMove) =>
      blunderMove
        ? `Tras el error (${blunderMove}), turno de ${sideName} — ¡encuentra la jugada decisiva!`
        : `Turno de ${sideName} — ¡encuentra la jugada decisiva!`,
    practiceOpponentReply: 'El rival responde...',
    practiceContinue: '¡Bien hecho! Continúa el castigo táctico.',
    practiceSolved: '¡Dominada! Encontraste la secuencia ganadora de la trampa.',
    practiceWrong: 'No es la jugada de la trampa — inténtalo de nuevo o usa Pista.',
    trapsCatalogTitle: 'Catálogo de Trampas de Apertura',
    hintActive: (from, to) => `Pista: mueve de ${from} a ${to}`,
  },
  tr: {
    heading: 'Taktik Satranç Tuzakları Stüdyosu',
    subtitle: 'Açılış ailesine göre düzenlenmiş 50’den fazla tuzak: adım adım PGN/SAN oynatma, büyük hata analizi ve etkileşimli test modu.',
    masteredProgress: (done, total) => `Uzmanlaşılan: ${done} / ${total}`,
    masteredBadge: 'Uzmanlaşıldı',
    searchPlaceholder: 'Tuzak adı veya açılışa göre ara...',
    clearSearch: 'Aramayı temizle',
    resetFilters: 'Filtreleri Sıfırla',
    noMatchingTraps: 'Etkin filtrelere uyan tuzak bulunamadı.',
    filterOpeningAll: 'Tüm Açılışlar',
    openingGroups: {
      italian: 'İtalyan Açılışı',
      sicilian: 'Sicilya Savunması',
      queensGambit: 'Vezir Gambiti',
      ruyLopez: 'İspanyol Açılışı',
      french: 'Fransız Savunması',
      caroKann: 'Caro-Kann',
      indian: 'Hint Savunmaları',
      openGambits: 'Açık Gambitler',
    },
    filterSideAll: 'Her İki Taraf',
    filterSideWhite: 'Beyaz Tuzakları',
    filterSideBlack: 'Siyah Tuzakları',
    filterCatAll: 'Tüm Kategoriler',
    filterCategories: {
      mating: 'Mat Tuzakları',
      material: 'Taş ve Vezir Kazancı',
      gambit: 'Gambit Tuzakları',
    },
    filterDiffAll: 'Tüm Seviyeler',
    difficultyLabels: {
      beginner: 'Başlangıç',
      intermediate: 'Orta',
      advanced: 'İleri',
    },
    modeWalkthrough: 'Adım Adım Anlatım',
    modePractice: 'Tuzak Testi (Hamleyi Bul)',
    sideWhiteBadge: 'Beyaz İçin Tuzak',
    sideBlackBadge: 'Siyah İçin Tuzak',
    prevTrap: 'Önceki',
    nextTrap: 'Sonraki',
    flipBoard: 'Tahtayı Çevir',
    autoPlay: 'Otomatik Oynat',
    pausePlay: 'Duraklat',
    jumpToTrap: 'Tuzak Noktası',
    resetStart: 'Başlangıç',
    stepBack: 'Geri',
    stepForward: 'İleri',
    hintBtn: 'İpucu',
    retryPractice: 'Tekrar Dene',
    analyzePosBtn: 'Stockfish 19 Değerlendirmesi',
    analyzingLabel: 'Analiz ediliyor...',
    previewDefenseBtn: 'Güvenli Savunmayı Gör',
    exitDefensePreviewBtn: 'Tuzak Hattına Dön',
    defensePreviewBanner: (san) => `Hata yerine güvenli savunma önizlemesi: ${san}`,
    tacticalIdeaTitle: 'Taktik Fikir',
    pgnLabel: 'Tam PGN / SAN Dizisi',
    copyPgnBtn: 'PGN Kopyala',
    copiedPgnBtn: 'Kopyalandı',
    timelineTitle: 'Adım Adım Oynatma',
    startPosLabel: 'Başlangıç',
    roleBait: 'Yem',
    roleBlunder: 'Büyük Hata',
    rolePunish: 'Belirleyici Hamle',
    baitTitle: '1. Yem ve Rakibin Hatası',
    blunderMoveTitle: 'Rakip Hatası',
    jumpToBlunderBtn: 'Hatayı Gör',
    punishTitle: '2. Nasıl Cezalandırılır (Belirleyici Hamle)',
    tryNowBtn: 'Kendini Test Et',
    defenseTitle: '3. Nasıl Korunulur / Kaçınılır',
    practicePrompt: (sideName, blunderMove) =>
      blunderMove
        ? `Rakip hatasından (${blunderMove}) sonra sıra ${sideName} tarafında — belirleyici tuzak hamlesini bul!`
        : `Sıra ${sideName} tarafında — belirleyici tuzak hamlesini bul!`,
    practiceOpponentReply: 'Rakip yanıt veriyor...',
    practiceContinue: 'Harika hamle! Taktik cezayı sürdür.',
    practiceSolved: 'Tamamlandı! Belirleyici tuzak dizisini buldunuz.',
    practiceWrong: 'Doğru tuzak hamlesi değil — tekrar deneyin veya İpucu’na dokunun.',
    trapsCatalogTitle: 'Açılış Tuzakları Kataloğu',
    hintActive: (from, to) => `İpucu: ${from} karesinden ${to} karesine oyna`,
  },
  de: {
    heading: 'Studio für Taktische Schachfallen',
    subtitle: 'Über 50 Eröffnungsfallen nach Familien sortiert mit Schritt-für-Schritt-PGN/SAN-Wiedergabe, Patzer-Analyse und interaktivem Quiz-Modus.',
    masteredProgress: (done, total) => `Gemeistert: ${done} / ${total}`,
    masteredBadge: 'Gemeistert',
    searchPlaceholder: 'Falle nach Titel oder Eröffnung suchen...',
    clearSearch: 'Suche löschen',
    resetFilters: 'Filter zurücksetzen',
    noMatchingTraps: 'Keine Fallen entsprechen den aktiven Filtern.',
    filterOpeningAll: 'Alle Eröffnungen',
    openingGroups: {
      italian: 'Italienische Partie',
      sicilian: 'Sizilianische Verteidigung',
      queensGambit: 'Damengambit',
      ruyLopez: 'Spanische Partie',
      french: 'Französische Verteidigung',
      caroKann: 'Caro-Kann',
      indian: 'Indische Verteidigungen',
      openGambits: 'Offene Gambits',
    },
    filterSideAll: 'Beide Seiten',
    filterSideWhite: 'Fallen für Weiß',
    filterSideBlack: 'Fallen für Schwarz',
    filterCatAll: 'Alle Kategorien',
    filterCategories: {
      mating: 'Mattfallen',
      material: 'Material- & Damenfallen',
      gambit: 'Gambitfallen',
    },
    filterDiffAll: 'Alle Stufen',
    difficultyLabels: {
      beginner: 'Anfänger',
      intermediate: 'Mittelstufe',
      advanced: 'Fortgeschritten',
    },
    modeWalkthrough: 'Geführte Erklärung',
    modePractice: 'Fallen-Quiz (Zug finden)',
    sideWhiteBadge: 'Falle für Weiß',
    sideBlackBadge: 'Falle für Schwarz',
    prevTrap: 'Zurück',
    nextTrap: 'Weiter',
    flipBoard: 'Brett drehen',
    autoPlay: 'Auto-Wiedergabe',
    pausePlay: 'Pause',
    jumpToTrap: 'Fallen-Punkt',
    resetStart: 'Start',
    stepBack: 'Zurück',
    stepForward: 'Vor',
    hintBtn: 'Hinweis',
    retryPractice: 'Neu versuchen',
    analyzePosBtn: 'Stockfish 19 Bewertung',
    analyzingLabel: 'Analysiert...',
    previewDefenseBtn: 'Sichere Verteidigung ansehen',
    exitDefensePreviewBtn: 'Zurück zur Falle',
    defensePreviewBanner: (san) => `Vorschau der sicheren Verteidigung statt Patzer: ${san}`,
    tacticalIdeaTitle: 'Taktische Idee',
    pgnLabel: 'Vollständige PGN / SAN-Folge',
    copyPgnBtn: 'PGN kopieren',
    copiedPgnBtn: 'Kopiert',
    timelineTitle: 'Schrittweise Wiedergabe',
    startPosLabel: 'Start',
    roleBait: 'Köder',
    roleBlunder: 'Patzer',
    rolePunish: 'Entscheidungszug',
    baitTitle: '1. Der Köder & Fehler des Gegners',
    blunderMoveTitle: 'Patzer des Gegners',
    jumpToBlunderBtn: 'Fehler zeigen',
    punishTitle: '2. Ausnutzung (Entscheidender Zug)',
    tryNowBtn: 'Jetzt testen',
    defenseTitle: '3. Wie man die Falle vermeidet',
    practicePrompt: (sideName, blunderMove) =>
      blunderMove
        ? `Nach dem Fehler (${blunderMove}) ist ${sideName} am Zug — finde den entscheidenden Fallenzug!`
        : `${sideName} ist am Zug — finde den entscheidenden Fallenzug!`,
    practiceOpponentReply: 'Gegner antwortet...',
    practiceContinue: 'Starker Zug! Setze die taktische Bestrafung fort.',
    practiceSolved: 'Gemeistert! Du hast die entscheidende Zugfolge gefunden.',
    practiceWrong: 'Nicht der Fallenzug — versuche es erneut oder tippe auf Hinweis.',
    trapsCatalogTitle: 'Katalog der Eröffnungsfallen',
    hintActive: (from, to) => `Hinweis: ziehe von ${from} nach ${to}`,
  },
  it: {
    heading: 'Studio delle Trappole Tattiche',
    subtitle: 'Oltre 50 trappole di apertura organizzate per famiglia con riproduzione PGN/SAN passo-passo, analisi dell’errore e modalità quiz.',
    masteredProgress: (done, total) => `Padroneggiate: ${done} / ${total}`,
    masteredBadge: 'Padroneggiata',
    searchPlaceholder: 'Cerca trappola per titolo o apertura...',
    clearSearch: 'Cancella ricerca',
    resetFilters: 'Reimposta Filtri',
    noMatchingTraps: 'Nessuna trappola corrisponde ai filtri attivi.',
    filterOpeningAll: 'Tutte le Aperture',
    openingGroups: {
      italian: 'Partita Italiana',
      sicilian: 'Difesa Siciliana',
      queensGambit: 'Gambetto di Donna',
      ruyLopez: 'Partita Spagnola',
      french: 'Difesa Francese',
      caroKann: 'Caro-Kann',
      indian: 'Difese Indiane',
      openGambits: 'Gambetti Aperti',
    },
    filterSideAll: 'Entrambi i Lati',
    filterSideWhite: 'Trappole del Bianco',
    filterSideBlack: 'Trappole del Nero',
    filterCatAll: 'Tutte le Categorie',
    filterCategories: {
      mating: 'Trappole di Matto',
      material: 'Guadagno di Materiale / Donna',
      gambit: 'Trappole di Gambetto',
    },
    filterDiffAll: 'Tutti i Livelli',
    difficultyLabels: {
      beginner: 'Principiante',
      intermediate: 'Intermedio',
      advanced: 'Avanzato',
    },
    modeWalkthrough: 'Percorso Guidato',
    modePractice: 'Quiz Trappola',
    sideWhiteBadge: 'Trappola per il Bianco',
    sideBlackBadge: 'Trappola per il Nero',
    prevTrap: 'Precedente',
    nextTrap: 'Successiva',
    flipBoard: 'Inverti Scacchiera',
    autoPlay: 'Riproduci Auto',
    pausePlay: 'Pausa',
    jumpToTrap: 'Punto Chiave',
    resetStart: 'Inizio',
    stepBack: 'Indietro',
    stepForward: 'Avanti',
    hintBtn: 'Suggerimento',
    retryPractice: 'Riprova',
    analyzePosBtn: 'Valutazione Stockfish 19',
    analyzingLabel: 'Analisi...',
    previewDefenseBtn: 'Vedi Difesa Sicura',
    exitDefensePreviewBtn: 'Torna alla Trappola',
    defensePreviewBanner: (san) => `Anteprima della difesa sicura anziché dell’errore: ${san}`,
    tacticalIdeaTitle: 'Idea Tattica',
    pgnLabel: 'Linea PGN / SAN Completa',
    copyPgnBtn: 'Copia PGN',
    copiedPgnBtn: 'Copiato',
    timelineTitle: 'Riproduzione Passo-Passo',
    startPosLabel: 'Inizio',
    roleBait: 'Esca',
    roleBlunder: 'Errore Grave',
    rolePunish: 'Mossa Decisiva',
    baitTitle: '1. L’Esca e l’Errore dell’Avversario',
    blunderMoveTitle: 'Errore Avversario',
    jumpToBlunderBtn: 'Vedi Errore',
    punishTitle: '2. Come Punire (Mossa Decisiva)',
    tryNowBtn: 'Mettiti alla Prova',
    defenseTitle: '3. Come Difendersi / Evitare',
    practicePrompt: (sideName, blunderMove) =>
      blunderMove
        ? `Dopo l’errore (${blunderMove}), tocca a ${sideName} — trova la mossa decisiva!`
        : `Tocca a ${sideName} — trova la mossa decisiva!`,
    practiceOpponentReply: 'L’avversario risponde...',
    practiceContinue: 'Ottima mossa! Continua la punizione tattica.',
    practiceSolved: 'Padroneggiata! Hai trovato la sequenza decisiva.',
    practiceWrong: 'Non è la mossa della trappola — riprova o usa Suggerimento.',
    trapsCatalogTitle: 'Catalogo Trappole di Apertura',
    hintActive: (from, to) => `Suggerimento: muovi da ${from} a ${to}`,
  },
  fa: {
    heading: 'استودیوی تله‌های تاکتیکی شطرنج',
    subtitle: 'بیش از ۵۰ تله گشایش طبقه‌بندی‌شده با پخش گام‌به‌گام PGN/SAN، تحلیل اشتباه مرگبار حریف و آزمون تعاملی یافتن حرکت تله.',
    masteredProgress: (done, total) => `مسلط‌شده: ${done} / ${total}`,
    masteredBadge: 'مسلط‌شده',
    searchPlaceholder: 'جستجو با نام تله یا گشایش...',
    clearSearch: 'پاک کردن جستجو',
    resetFilters: 'بازنشانی فیلترها',
    noMatchingTraps: 'هیچ تله‌ای با فیلترهای فعلی مطابقت ندارد.',
    filterOpeningAll: 'همه گشایش‌ها',
    openingGroups: {
      italian: 'گشایش ایتالیایی',
      sicilian: 'دفاع سیسیلی',
      queensGambit: 'گامبی وزیر',
      ruyLopez: 'روی لوپز',
      french: 'دفاع فرانسوی',
      caroKann: 'کاروکان',
      indian: 'دفاع‌های هندی',
      openGambits: 'گامبی‌های باز',
    },
    filterSideAll: 'هر دو رنگ',
    filterSideWhite: 'تله‌های سفید',
    filterSideBlack: 'تله‌های سیاه',
    filterCatAll: 'همه دسته‌ها',
    filterCategories: {
      mating: 'تله‌های کیش‌مات سریع',
      material: 'کسب مهره / وزیر',
      gambit: 'تله‌های گامبی',
    },
    filterDiffAll: 'همه سطوح',
    difficultyLabels: {
      beginner: 'مبتدی',
      intermediate: 'متوسط',
      advanced: 'پیشرفته',
    },
    modeWalkthrough: 'آموزش گام‌به‌گام',
    modePractice: 'آزمون تله (یافتن حرکت)',
    sideWhiteBadge: 'تله به نفع سفید',
    sideBlackBadge: 'تله به نفع سیاه',
    prevTrap: 'تله قبلی',
    nextTrap: 'تله بعدی',
    flipBoard: 'چرخش صفحه',
    autoPlay: 'پخش خودکار',
    pausePlay: 'توقف',
    jumpToTrap: 'نقطه تله',
    resetStart: 'از ابتدا',
    stepBack: 'عقب',
    stepForward: 'جلو',
    hintBtn: 'راهنمایی',
    retryPractice: 'تلاش مجدد',
    analyzePosBtn: 'ارزیابی Stockfish 19',
    analyzingLabel: 'در حال تحلیل...',
    previewDefenseBtn: 'مشاهده دفاع امن',
    exitDefensePreviewBtn: 'بازگشت به خط تله',
    defensePreviewBanner: (san) => `پیش‌نمایش دفاع امن به جای اشتباه: ${san}`,
    tacticalIdeaTitle: 'ایده تاکتیکی',
    pgnLabel: 'خط کامل PGN / SAN',
    copyPgnBtn: 'کپی PGN',
    copiedPgnBtn: 'کپی شد',
    timelineTitle: 'پخش حرکت به حرکت',
    startPosLabel: 'وضعیت آغازین',
    roleBait: 'طعمه',
    roleBlunder: 'اشتباه مرگبار',
    rolePunish: 'ضربه قاطع',
    baitTitle: '۱. حرکت فریب و اشتباه حریف',
    blunderMoveTitle: 'اشتباه حریف',
    jumpToBlunderBtn: 'نمایش اشتباه',
    punishTitle: '۲. نحوه تنبیه و حرکت قاطع تله',
    tryNowBtn: 'خودتان را بیازمایید',
    defenseTitle: '۳. چگونه از تله اجتناب کنیم؟',
    practicePrompt: (sideName, blunderMove) =>
      blunderMove
        ? `پس از اشتباه حریف (${blunderMove}) — نوبت ${sideName}: حرکت قاطع تله را روی صفحه بیابید!`
        : `نوبت ${sideName} — حرکت قاطع تله را روی صفحه بیابید!`,
    practiceOpponentReply: 'پاسخ حریف...',
    practiceContinue: 'عالی! مجازات تاکتیکی را ادامه دهید.',
    practiceSolved: 'آفرین! حرکت قاطع تله را یافتید و اجرا کردید.',
    practiceWrong: 'این حرکت تله نیست — دوباره امتحان کنید یا راهنمایی بگیرید.',
    trapsCatalogTitle: 'فهرست تله‌های گشایش',
    hintActive: (from, to) => `راهنمایی: از ${from} به ${to} حرکت کنید`,
  },
};

const OPENING_GROUP_ORDER: OpeningGroup[] = [
  'italian',
  'sicilian',
  'queensGambit',
  'ruyLopez',
  'french',
  'caroKann',
  'indian',
  'openGambits',
];

function readMasteredIds(): string[] {
  try {
    const raw = globalThis.localStorage?.getItem(MASTERED_TRAPS_STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed.filter((x): x is string => typeof x === 'string') : [];
  } catch {
    return [];
  }
}

function writeMasteredIds(ids: string[]): void {
  try {
    globalThis.localStorage?.setItem(MASTERED_TRAPS_STORAGE_KEY, JSON.stringify(ids));
  } catch {
    // ignore storage failures
  }
}

function readStoredTrapId(): string {
  try {
    const raw = globalThis.localStorage?.getItem(CURRENT_TRAP_STORAGE_KEY)?.trim();
    if (raw && CHESS_TRAPS_BANK.some((t) => t.id === raw)) return raw;
  } catch {
    // ignore
  }
  return CHESS_TRAPS_BANK[0].id;
}

function buildTrapTimeline(trap: ChessTrapEntry): {
  steps: TrapTimelineStep[];
  pgnString: string;
  defensePreview: { fen: string; san: string; lastMove: { from: string; to: string } } | null;
} {
  const chess = new Chess();
  const steps: TrapTimelineStep[] = [];
  const pgnTokens: string[] = [];
  let defensePreview: { fen: string; san: string; lastMove: { from: string; to: string } } | null = null;

  for (let i = 0; i < trap.movesUci.length; i++) {
    if (i === trap.blunderMoveIndex) {
      try {
        const refChess = new Chess(chess.fen());
        const rUci = trap.safeRefutationUci;
        const moveNumBefore = chess.moveNumber();
        const refMv = refChess.move({
          from: rUci.slice(0, 2),
          to: rUci.slice(2, 4),
          promotion: rUci[4],
        });
        if (refMv) {
          const prefix = refChess.turn() === 'b' ? `${moveNumBefore}. ` : `${moveNumBefore}... `;
          defensePreview = {
            fen: refChess.fen(),
            san: `${prefix}${refMv.san}`,
            lastMove: { from: refMv.from, to: refMv.to },
          };
        }
      } catch {
        defensePreview = null;
      }
    }

    const uci = trap.movesUci[i];
    const moveNumber = chess.moveNumber();
    const side = chess.turn();
    const mv = chess.move({
      from: uci.slice(0, 2),
      to: uci.slice(2, 4),
      promotion: uci[4],
    });
    if (!mv) break;

    if (side === 'w') {
      pgnTokens.push(`${moveNumber}. ${mv.san}`);
    } else {
      pgnTokens.push(mv.san);
    }

    const prefix = side === 'w' ? `${moveNumber}.` : `${moveNumber}...`;
    const role: TrapTimelineStep['role'] =
      i === trap.baitMoveIndex
        ? 'bait'
        : i === trap.blunderMoveIndex
        ? 'blunder'
        : i >= trap.punishStartIndex
        ? 'punish'
        : 'setup';

    steps.push({
      plyIndex: i,
      moveLabel: `${prefix} ${mv.san}`,
      san: mv.san,
      uci,
      fen: chess.fen(),
      lastMove: { from: mv.from, to: mv.to },
      role,
    });
  }

  return { steps, pgnString: pgnTokens.join(' '), defensePreview };
}

export const ChessTrapsTab: React.FC = () => {
  const { language, meta, t } = useLanguage();
  const copy = COPY_BY_LANG[language] ?? COPY_BY_LANG.en;
  const isRtl = meta.dir === 'rtl';

  const [openingFilter, setOpeningFilter] = useState<OpeningFilter>('all');
  const [sideFilter, setSideFilter] = useState<SideFilter>('all');
  const [categoryFilter, setCategoryFilter] = useState<CategoryFilter>('all');
  const [difficultyFilter, setDifficultyFilter] = useState<DifficultyFilter>('all');
  const [searchQuery, setSearchQuery] = useState<string>('');
  const [copiedPgn, setCopiedPgn] = useState<boolean>(false);

  const [currentTrapId, setCurrentTrapId] = useState<string>(() => readStoredTrapId());
  const [masteredIds, setMasteredIds] = useState<Set<string>>(() => new Set(readMasteredIds()));

  const [studyMode, setStudyMode] = useState<TrapStudyMode>('walkthrough');
  const [currentStepCount, setCurrentStepCount] = useState<number>(0); // 0..steps.length
  const [isAutoPlaying, setIsAutoPlaying] = useState<boolean>(false);
  const [previewingDefense, setPreviewingDefense] = useState<boolean>(false);

  // Practice mode state
  const [practicePly, setPracticePly] = useState<number>(0);
  const [practiceFen, setPracticeFen] = useState<string>(() => new Chess().fen());
  const [practiceLastMove, setPracticeLastMove] = useState<{ from: string; to: string } | null>(null);
  const [practiceStatus, setPracticeStatus] = useState<PracticeStatus>('prompt');
  const [showPracticeHint, setShowPracticeHint] = useState<boolean>(false);

  const [orientation, setOrientation] = useState<BoardOrientation>('white');
  const [analysisResult, setAnalysisResult] = useState<StockfishAnalysisResult | null>(null);
  const [isAnalyzing, setIsAnalyzing] = useState<boolean>(false);

  const timersRef = useRef<ReturnType<typeof globalThis.setTimeout>[]>([]);
  const mountedRef = useRef<boolean>(true);
  const analyzeSeqRef = useRef<number>(0);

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
      clearTimers();
    };
  }, [clearTimers]);

  const openingCounts = useMemo(() => {
    const counts: Record<OpeningGroup, number> = {
      italian: 0,
      sicilian: 0,
      queensGambit: 0,
      ruyLopez: 0,
      french: 0,
      caroKann: 0,
      indian: 0,
      openGambits: 0,
    };
    for (const trap of CHESS_TRAPS_BANK) {
      counts[trap.openingGroup] += 1;
    }
    return counts;
  }, []);

  const filteredTraps = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return CHESS_TRAPS_BANK.filter((trap) => {
      if (openingFilter !== 'all' && trap.openingGroup !== openingFilter) return false;
      if (sideFilter !== 'all' && trap.beneficiary !== sideFilter) return false;
      if (categoryFilter !== 'all' && trap.category !== categoryFilter) return false;
      if (difficultyFilter !== 'all' && trap.difficulty !== difficultyFilter) return false;
      if (q) {
        const hay = `${trap.number} ${trap.title.ar} ${trap.title.en} ${resolveLocalized(trap.title, language)} ${trap.opening.ar} ${trap.opening.en} ${resolveLocalized(trap.opening, language)}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [openingFilter, sideFilter, categoryFilter, difficultyFilter, searchQuery, language]);

  const hasFilteredTraps = filteredTraps.length > 0;

  const activeTrap: ChessTrapEntry = useMemo(() => {
    const found = filteredTraps.find((item) => item.id === currentTrapId);
    return found ?? filteredTraps[0] ?? CHESS_TRAPS_BANK[0];
  }, [filteredTraps, currentTrapId]);

  const activeIndex = useMemo(() => {
    const idx = filteredTraps.findIndex((item) => item.id === activeTrap.id);
    return idx >= 0 ? idx : 0;
  }, [filteredTraps, activeTrap.id]);

  const { steps: timelineSteps, pgnString, defensePreview } = useMemo(
    () => buildTrapTimeline(activeTrap),
    [activeTrap]
  );

  const blunderStep = timelineSteps[activeTrap.blunderMoveIndex] ?? null;
  const punishStep = timelineSteps[activeTrap.punishStartIndex] ?? null;

  const initPracticeAtTrigger = useCallback(
    (trap: ChessTrapEntry, steps: TrapTimelineStep[]) => {
      clearTimers();
      const triggerCount = trap.punishStartIndex;
      const baseFen =
        triggerCount > 0 && steps[triggerCount - 1]
          ? steps[triggerCount - 1].fen
          : new Chess().fen();
      const baseLastMove =
        triggerCount > 0 && steps[triggerCount - 1]
          ? steps[triggerCount - 1].lastMove
          : null;
      setPracticePly(triggerCount);
      setPracticeFen(baseFen);
      setPracticeLastMove(baseLastMove);
      setPracticeStatus('prompt');
      setShowPracticeHint(false);
    },
    [clearTimers]
  );

  useEffect(() => {
    try {
      globalThis.localStorage?.setItem(CURRENT_TRAP_STORAGE_KEY, activeTrap.id);
    } catch {
      // ignore
    }
    clearTimers();
    setIsAutoPlaying(false);
    setPreviewingDefense(false);
    setOrientation(activeTrap.beneficiary === 'b' ? 'black' : 'white');
    setCurrentStepCount(Math.min(timelineSteps.length, activeTrap.punishStartIndex));
    initPracticeAtTrigger(activeTrap, timelineSteps);
    setAnalysisResult(null);
    setCopiedPgn(false);
  }, [activeTrap, timelineSteps, clearTimers, initPracticeAtTrigger]);

  // Auto-play progression in Walkthrough mode
  useEffect(() => {
    if (!isAutoPlaying || studyMode !== 'walkthrough' || previewingDefense) return;
    if (currentStepCount >= timelineSteps.length) {
      setIsAutoPlaying(false);
      return;
    }
    const id = globalThis.setTimeout(() => {
      setCurrentStepCount((prev) => {
        const next = Math.min(timelineSteps.length, prev + 1);
        unlockAudioContext();
        playMoveTapSound();
        return next;
      });
    }, 900);
    return () => globalThis.clearTimeout(id);
  }, [isAutoPlaying, studyMode, previewingDefense, currentStepCount, timelineSteps.length]);

  const displayedState = useMemo(() => {
    if (studyMode === 'practice') {
      return {
        fen: practiceFen,
        lastMove: practiceLastMove,
      };
    }
    if (previewingDefense && defensePreview) {
      return {
        fen: defensePreview.fen,
        lastMove: defensePreview.lastMove,
      };
    }
    if (currentStepCount <= 0) {
      return {
        fen: new Chess().fen(),
        lastMove: null,
      };
    }
    const step = timelineSteps[Math.min(currentStepCount - 1, timelineSteps.length - 1)];
    return {
      fen: step?.fen ?? new Chess().fen(),
      lastMove: step?.lastMove ?? null,
    };
  }, [studyMode, practiceFen, practiceLastMove, previewingDefense, defensePreview, currentStepCount, timelineSteps]);

  const handleAnalyzeCurrentPosition = useCallback(async () => {
    const seq = ++analyzeSeqRef.current;
    setIsAnalyzing(true);
    try {
      const res = await localStockfishEngine.analyze(
        displayedState.fen,
        13,
        3,
        undefined,
        false,
        { profile: 'full' }
      );
      if (mountedRef.current && seq === analyzeSeqRef.current) {
        setAnalysisResult(res);
      }
    } catch {
      // ignore local eval errors
    } finally {
      if (mountedRef.current && seq === analyzeSeqRef.current) {
        setIsAnalyzing(false);
      }
    }
  }, [displayedState.fen]);

  const markCurrentTrapMastered = useCallback(() => {
    setMasteredIds((prev) => {
      if (prev.has(activeTrap.id)) return prev;
      const next = new Set(prev);
      next.add(activeTrap.id);
      writeMasteredIds(Array.from(next));
      return next;
    });
  }, [activeTrap.id]);

  const handlePracticeMoveAttempt = useCallback(
    (from: string, to: string, promotion?: string): boolean => {
      if (studyMode !== 'practice') return false;
      if (practiceStatus === 'solved' || practiceStatus === 'opponentReply') return false;

      const expectedUci = activeTrap.movesUci[practicePly];
      if (!expectedUci) return false;

      const playedChess = new Chess(practiceFen);
      let playedMove;
      try {
        playedMove = playedChess.move({
          from: from as Square,
          to: to as Square,
          promotion: (promotion as 'q' | 'r' | 'b' | 'n' | undefined) ?? undefined,
        });
      } catch {
        return false;
      }
      if (!playedMove) return false;

      const expectedFrom = expectedUci.slice(0, 2);
      const expectedTo = expectedUci.slice(2, 4);
      const expectedPromo = expectedUci[4];
      const matchesExpected =
        from === expectedFrom &&
        to === expectedTo &&
        (!expectedPromo || (playedMove.promotion || promotion || 'q') === expectedPromo);

      // Also accept immediate checkmate on the board as a valid solution!
      if (!matchesExpected && !playedChess.isCheckmate()) {
        setPracticeStatus('wrong');
        return false;
      }

      unlockAudioContext();
      playMoveTapSound();
      setPracticeFen(playedChess.fen());
      setPracticeLastMove({ from, to });
      setShowPracticeHint(false);

      const nextReplyPly = practicePly + 1;
      if (playedChess.isCheckmate() || nextReplyPly >= activeTrap.movesUci.length) {
        setPracticePly(activeTrap.movesUci.length);
        setPracticeStatus('solved');
        markCurrentTrapMastered();
        return true;
      }

      // Automated opponent reply
      const replyUci = activeTrap.movesUci[nextReplyPly];
      setPracticeStatus('opponentReply');
      const timerId = globalThis.setTimeout(() => {
        if (!mountedRef.current) return;
        const afterReply = new Chess(playedChess.fen());
        try {
          const mv = afterReply.move({
            from: replyUci.slice(0, 2) as Square,
            to: replyUci.slice(2, 4) as Square,
            promotion: replyUci[4] as 'q' | 'r' | 'b' | 'n' | undefined,
          });
          if (!mv) return;
          unlockAudioContext();
          playMoveTapSound();
          setPracticeFen(afterReply.fen());
          setPracticeLastMove({ from: mv.from, to: mv.to });
          const nextUserPly = nextReplyPly + 1;
          setPracticePly(nextUserPly);
          if (nextUserPly >= activeTrap.movesUci.length) {
            setPracticeStatus('solved');
            markCurrentTrapMastered();
          } else {
            setPracticeStatus('continue');
          }
        } catch {
          setPracticeStatus('continue');
        }
      }, 420);
      timersRef.current.push(timerId);
      return true;
    },
    [studyMode, practiceStatus, activeTrap, practicePly, practiceFen, markCurrentTrapMastered]
  );

  const hintSquares = useMemo(() => {
    if (studyMode !== 'practice' || !showPracticeHint || practiceStatus === 'solved') {
      return null;
    }
    const expectedUci = activeTrap.movesUci[practicePly];
    if (!expectedUci || expectedUci.length < 4) return null;
    return {
      from: expectedUci.slice(0, 2),
      to: expectedUci.slice(2, 4),
    };
  }, [studyMode, showPracticeHint, practiceStatus, activeTrap.movesUci, practicePly]);

  const highlightArrow = useMemo(() => {
    if (studyMode === 'walkthrough' && !previewingDefense && currentStepCount > 0) {
      const step = timelineSteps[currentStepCount - 1];
      if (step?.lastMove && (step.role === 'bait' || step.role === 'punish')) {
        return {
          from: step.lastMove.from,
          to: step.lastMove.to,
          color: step.role === 'bait' ? '#F59E0B' : '#10B981',
        };
      }
    }
    return null;
  }, [studyMode, previewingDefense, currentStepCount, timelineSteps]);

  const handlePrevTrap = () => {
    if (!hasFilteredTraps) return;
    const prevIdx = (activeIndex - 1 + filteredTraps.length) % filteredTraps.length;
    setCurrentTrapId(filteredTraps[prevIdx].id);
  };

  const handleNextTrap = () => {
    if (!hasFilteredTraps) return;
    const nextIdx = (activeIndex + 1) % filteredTraps.length;
    setCurrentTrapId(filteredTraps[nextIdx].id);
  };

  const handleResetFilters = () => {
    setOpeningFilter('all');
    setSideFilter('all');
    setCategoryFilter('all');
    setDifficultyFilter('all');
    setSearchQuery('');
  };

  const handleCopyPgn = async () => {
    if (!pgnString) return;
    try {
      await globalThis.navigator?.clipboard?.writeText(pgnString);
      setCopiedPgn(true);
      const id = globalThis.setTimeout(() => {
        if (mountedRef.current) setCopiedPgn(false);
      }, 1800);
      timersRef.current.push(id);
    } catch {
      // ignore clipboard errors
    }
  };

  const launchPracticeQuiz = () => {
    setIsAutoPlaying(false);
    setPreviewingDefense(false);
    setStudyMode('practice');
    initPracticeAtTrigger(activeTrap, timelineSteps);
  };

  const masteredPct = Math.round((masteredIds.size / TOTAL_CHESS_TRAPS_COUNT) * 100);
  const isCurrentMastered = masteredIds.has(activeTrap.id);
  const trapSideLabel = activeTrap.beneficiary === 'w' ? copy.sideWhiteBadge : copy.sideBlackBadge;
  const activePracticeTurnName = activeTrap.beneficiary === 'w' ? t.whiteName : t.blackName;
  const secondaryTrapTitle = language === 'en' ? activeTrap.title.ar : activeTrap.title.en;

  return (
    <section className="space-y-4">
      {/* Top Filter & Progress Deck */}
      <div className="border border-slate-500/40 bg-[#0F1522]/85 backdrop-blur-sm rounded-xl p-3.5 sm:p-5 shadow-lg space-y-3.5">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="space-y-1">
            <h2 className="text-base sm:text-xl font-bold text-white flex items-center gap-2">
              <Swords className="w-5 h-5 text-amber-300 shrink-0" />
              <span>{copy.heading}</span>
            </h2>
            <p className="text-xs sm:text-sm text-slate-200 max-w-3xl">{copy.subtitle}</p>
          </div>

          <div className="flex items-center gap-2.5 bg-slate-900/80 border border-amber-400/45 rounded-lg px-3.5 py-2 shrink-0">
            <Award className="w-5 h-5 text-amber-300 shrink-0" />
            <div className="space-y-1">
              <div className="text-xs sm:text-sm font-bold text-white tabular-nums">
                {copy.masteredProgress(masteredIds.size, TOTAL_CHESS_TRAPS_COUNT)}
              </div>
              <div className="w-32 sm:w-40 h-1.5 rounded-full bg-slate-800 overflow-hidden">
                <div
                  className="h-full bg-amber-400 transition-all duration-300"
                  style={{ width: `${Math.max(masteredIds.size > 0 ? 4 : 0, masteredPct)}%` }}
                />
              </div>
            </div>
          </div>
        </div>

        {/* Opening Family Filter Row */}
        <div className="space-y-2 pt-2 border-t border-slate-700/60">
          <div className="flex flex-wrap items-center gap-1.5">
            <button
              type="button"
              onClick={() => setOpeningFilter('all')}
              className={`min-h-[40px] px-3 py-1.5 text-xs font-bold rounded-md border whitespace-nowrap transition-colors cursor-pointer tabular-nums ${
                openingFilter === 'all'
                  ? 'bg-emerald-400 text-slate-950 border-emerald-300'
                  : 'bg-slate-900/75 text-white border-slate-600/65 hover:bg-slate-800'
              }`}
            >
              {copy.filterOpeningAll} ({TOTAL_CHESS_TRAPS_COUNT})
            </button>
            {OPENING_GROUP_ORDER.map((group) => (
              <button
                key={group}
                type="button"
                onClick={() => setOpeningFilter(group)}
                className={`min-h-[40px] px-3 py-1.5 text-xs font-bold rounded-md border whitespace-nowrap transition-colors cursor-pointer tabular-nums ${
                  openingFilter === group
                    ? 'bg-emerald-400 text-slate-950 border-emerald-300'
                    : 'bg-slate-900/75 text-slate-100 border-slate-600/65 hover:bg-slate-800'
                }`}
              >
                {copy.openingGroups[group]} ({openingCounts[group]})
              </button>
            ))}
          </div>

          {/* Search, Side, Difficulty & Category Filters */}
          <div className="grid grid-cols-1 xl:grid-cols-12 gap-2.5 items-center pt-1">
            <div className="xl:col-span-4 relative">
              <Search className="w-4 h-4 text-slate-400 absolute top-1/2 -translate-y-1/2 start-3 pointer-events-none" />
              <input
                type="text"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder={copy.searchPlaceholder}
                className="w-full min-h-[40px] ps-9 pe-9 py-1.5 text-xs sm:text-sm bg-slate-950/80 text-white placeholder:text-slate-400 border border-slate-600/70 rounded-md focus:outline-none focus:border-cyan-400"
              />
              {searchQuery && (
                <button
                  type="button"
                  onClick={() => setSearchQuery('')}
                  aria-label={copy.clearSearch}
                  className="absolute top-1/2 -translate-y-1/2 end-2 p-1 text-slate-300 hover:text-white cursor-pointer"
                >
                  <X className="w-3.5 h-3.5" />
                </button>
              )}
            </div>

            <div className="xl:col-span-8 flex flex-wrap items-center gap-1.5">
              {(
                [
                  { id: 'all', label: copy.filterSideAll },
                  { id: 'w', label: copy.filterSideWhite },
                  { id: 'b', label: copy.filterSideBlack },
                ] as const
              ).map((btn) => (
                <button
                  key={btn.id}
                  type="button"
                  onClick={() => setSideFilter(btn.id)}
                  className={`min-h-[40px] px-2.5 py-1.5 text-xs font-bold rounded-md border whitespace-nowrap transition-colors cursor-pointer ${
                    sideFilter === btn.id
                      ? 'bg-cyan-400 text-slate-950 border-cyan-300'
                      : 'bg-slate-900/75 text-white border-slate-600/65 hover:bg-slate-800'
                  }`}
                >
                  {btn.label}
                </button>
              ))}

              {(
                [
                  { id: 'all', label: copy.filterDiffAll },
                  { id: 'beginner', label: copy.difficultyLabels.beginner },
                  { id: 'intermediate', label: copy.difficultyLabels.intermediate },
                  { id: 'advanced', label: copy.difficultyLabels.advanced },
                ] as const
              ).map((btn) => (
                <button
                  key={btn.id}
                  type="button"
                  onClick={() => setDifficultyFilter(btn.id)}
                  className={`min-h-[40px] px-2.5 py-1.5 text-xs font-bold rounded-md border whitespace-nowrap transition-colors cursor-pointer ${
                    difficultyFilter === btn.id
                      ? 'bg-violet-400 text-slate-950 border-violet-300'
                      : 'bg-slate-900/75 text-slate-100 border-slate-600/65 hover:bg-slate-800'
                  }`}
                >
                  {btn.label}
                </button>
              ))}

              {(
                [
                  { id: 'all', label: copy.filterCatAll },
                  { id: 'mating', label: copy.filterCategories.mating },
                  { id: 'material', label: copy.filterCategories.material },
                  { id: 'gambit', label: copy.filterCategories.gambit },
                ] as const
              ).map((btn) => (
                <button
                  key={btn.id}
                  type="button"
                  onClick={() => setCategoryFilter(btn.id)}
                  className={`min-h-[40px] px-2.5 py-1.5 text-xs font-bold rounded-md border whitespace-nowrap transition-colors cursor-pointer ${
                    categoryFilter === btn.id
                      ? 'bg-amber-400 text-slate-950 border-amber-300'
                      : 'bg-slate-900/75 text-slate-100 border-slate-600/65 hover:bg-slate-800'
                  }`}
                >
                  {btn.label}
                </button>
              ))}
            </div>
          </div>
        </div>
      </div>

      {/* Main Split: Board Stage + Tactical Breakdown & Timeline */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 items-start">
        {/* Left/Board Column */}
        <div className="lg:col-span-6 border border-slate-500/40 bg-[#0F1522]/85 backdrop-blur-sm rounded-xl p-3 sm:p-4 shadow-lg space-y-3">
          {/* Trap Headline (Arabic + English) & Clean Metadata */}
          <div className="space-y-1.5 pb-2.5 border-b border-slate-700/65">
            <div className="flex flex-wrap items-start justify-between gap-2">
              <div className="space-y-0.5">
                <h3 className="text-sm sm:text-base font-bold text-white">
                  {activeTrap.number}. {resolveLocalized(activeTrap.title, language)}
                </h3>
                <div className="text-xs font-medium text-cyan-200/90" dir={language === 'en' ? 'rtl' : 'ltr'}>
                  {secondaryTrapTitle}
                </div>
              </div>
              {isCurrentMastered && (
                <span className="inline-flex items-center gap-1 text-xs font-bold text-emerald-300 shrink-0">
                  <CheckCircle2 className="w-3.5 h-3.5" />
                  <span>{copy.masteredBadge}</span>
                </span>
              )}
            </div>
            <div className="flex flex-wrap items-center gap-2 text-xs text-slate-300">
              <span>{copy.openingGroups[activeTrap.openingGroup]}</span>
              <span aria-hidden="true">·</span>
              <span>{resolveLocalized(activeTrap.opening, language)}</span>
              <span aria-hidden="true">·</span>
              <span>{trapSideLabel}</span>
              <span aria-hidden="true">·</span>
              <span className="text-amber-300 font-semibold">
                {copy.difficultyLabels[activeTrap.difficulty]}
              </span>
            </div>
          </div>

          {/* Segmented Study Mode Toggle */}
          <div className="grid grid-cols-2 gap-1.5 p-1 bg-slate-950/75 border border-slate-700/70 rounded-lg">
            <button
              type="button"
              onClick={() => {
                setPreviewingDefense(false);
                setStudyMode('walkthrough');
              }}
              className={`min-h-[40px] inline-flex items-center justify-center gap-1.5 px-3 py-1.5 text-xs font-bold rounded-md whitespace-nowrap transition-colors cursor-pointer ${
                studyMode === 'walkthrough'
                  ? 'bg-cyan-400 text-slate-950'
                  : 'text-slate-200 hover:bg-slate-800/80'
              }`}
            >
              <BookOpen className="w-3.5 h-3.5 shrink-0" />
              <span>{copy.modeWalkthrough}</span>
            </button>
            <button
              type="button"
              onClick={() => {
                setIsAutoPlaying(false);
                setPreviewingDefense(false);
                setStudyMode('practice');
                initPracticeAtTrigger(activeTrap, timelineSteps);
              }}
              className={`min-h-[40px] inline-flex items-center justify-center gap-1.5 px-3 py-1.5 text-xs font-bold rounded-md whitespace-nowrap transition-colors cursor-pointer ${
                studyMode === 'practice'
                  ? 'bg-amber-400 text-slate-950'
                  : 'text-slate-200 hover:bg-slate-800/80'
              }`}
            >
              <Target className="w-3.5 h-3.5 shrink-0" />
              <span>{copy.modePractice}</span>
            </button>
          </div>

          {previewingDefense && defensePreview && studyMode === 'walkthrough' && (
            <div className="flex flex-wrap items-center justify-between gap-2 px-3 py-2 rounded-lg bg-emerald-500/15 border border-emerald-400/55">
              <div className="flex items-center gap-2 text-xs font-bold text-emerald-100">
                <Shield className="w-4 h-4 text-emerald-300 shrink-0" />
                <span>{copy.defensePreviewBanner(defensePreview.san)}</span>
              </div>
              <button
                type="button"
                onClick={() => setPreviewingDefense(false)}
                className="min-h-[36px] px-2.5 py-1 text-xs font-bold rounded bg-emerald-400 hover:bg-emerald-300 text-slate-950 whitespace-nowrap cursor-pointer"
              >
                {copy.exitDefensePreviewBtn}
              </button>
            </div>
          )}

          {/* Chessboard (uses unified persisted fullscreen toggle & fast touch pointer) */}
          <TacticalBoard
            fen={displayedState.fen}
            orientation={orientation}
            boardSize="large"
            fullscreenPersistKey="traps"
            onFlipBoard={() => setOrientation((o) => (o === 'white' ? 'black' : 'white'))}
            flipBoardLabel={copy.flipBoard}
            lastMove={displayedState.lastMove}
            hintSquares={hintSquares}
            bestMoveArrow={highlightArrow}
            evaluationLabel={analysisResult?.evaluationLabel ?? '0.00'}
            winProbabilityWhite={analysisResult?.winProbabilityWhite ?? 50}
            whitePlayerName={t.whiteName}
            blackPlayerName={t.blackName}
            showEvalBar={true}
            disabled={
              studyMode !== 'practice' ||
              practiceStatus === 'solved' ||
              practiceStatus === 'opponentReply'
            }
            fullscreenTitle={`${activeTrap.number}. ${resolveLocalized(activeTrap.title, language)}`}
            fullscreenHeaderExtra={
              <div className="flex flex-wrap items-center gap-1.5">
                {studyMode === 'walkthrough' ? (
                  <>
                    <button
                      type="button"
                      onClick={() => {
                        setPreviewingDefense(false);
                        setIsAutoPlaying(false);
                        setCurrentStepCount((c) => Math.max(0, c - 1));
                      }}
                      className="min-h-[34px] px-2.5 py-1 text-xs font-bold rounded-md bg-slate-800 hover:bg-slate-700 text-white border border-slate-600 whitespace-nowrap touch-manipulation cursor-pointer"
                    >
                      {copy.stepBack}
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setPreviewingDefense(false);
                        setIsAutoPlaying(false);
                        setCurrentStepCount((c) => Math.min(timelineSteps.length, c + 1));
                      }}
                      className="min-h-[34px] px-2.5 py-1 text-xs font-bold rounded-md bg-slate-800 hover:bg-slate-700 text-white border border-slate-600 whitespace-nowrap touch-manipulation cursor-pointer"
                    >
                      {copy.stepForward}
                    </button>
                  </>
                ) : (
                  <button
                    type="button"
                    onClick={() => setShowPracticeHint(true)}
                    className="min-h-[34px] inline-flex items-center gap-1 px-2.5 py-1 text-xs font-bold rounded-md bg-amber-400/20 hover:bg-amber-400/35 text-amber-200 border border-amber-400/55 whitespace-nowrap touch-manipulation cursor-pointer"
                  >
                    <Lightbulb className="w-3.5 h-3.5 shrink-0" />
                    <span>{copy.hintBtn}</span>
                  </button>
                )}
              </div>
            }
            bottomControls={
              <div className="flex flex-wrap items-center justify-between gap-2">
                {studyMode === 'walkthrough' ? (
                  <div className="flex flex-wrap items-center gap-1.5">
                    <button
                      type="button"
                      onClick={() => {
                        setPreviewingDefense(false);
                        setIsAutoPlaying(false);
                        setCurrentStepCount(0);
                      }}
                      title={copy.resetStart}
                      className="min-h-[40px] inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-bold rounded-md bg-slate-900/80 hover:bg-slate-800 text-white border border-slate-600/65 whitespace-nowrap cursor-pointer"
                    >
                      <SkipBack className="w-3.5 h-3.5 shrink-0" />
                      <span>{copy.resetStart}</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setPreviewingDefense(false);
                        setIsAutoPlaying(false);
                        setCurrentStepCount((c) => Math.max(0, c - 1));
                      }}
                      className="min-h-[40px] px-2.5 py-1.5 text-xs font-bold rounded-md bg-slate-900/80 hover:bg-slate-800 text-white border border-slate-600/65 whitespace-nowrap cursor-pointer"
                    >
                      {copy.stepBack}
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setPreviewingDefense(false);
                        if (!isAutoPlaying && currentStepCount >= timelineSteps.length) {
                          setCurrentStepCount(0);
                        }
                        setIsAutoPlaying((v) => !v);
                      }}
                      className="min-h-[40px] inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-bold rounded-md bg-cyan-400 hover:bg-cyan-300 text-slate-950 whitespace-nowrap cursor-pointer"
                    >
                      {isAutoPlaying ? <Pause className="w-3.5 h-3.5 shrink-0" /> : <Play className="w-3.5 h-3.5 shrink-0" />}
                      <span>{isAutoPlaying ? copy.pausePlay : copy.autoPlay}</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setPreviewingDefense(false);
                        setIsAutoPlaying(false);
                        setCurrentStepCount((c) => Math.min(timelineSteps.length, c + 1));
                      }}
                      className="min-h-[40px] px-2.5 py-1.5 text-xs font-bold rounded-md bg-slate-900/80 hover:bg-slate-800 text-white border border-slate-600/65 whitespace-nowrap cursor-pointer"
                    >
                      {copy.stepForward}
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setPreviewingDefense(false);
                        setIsAutoPlaying(false);
                        setCurrentStepCount(activeTrap.punishStartIndex);
                      }}
                      className="min-h-[40px] inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-bold rounded-md bg-amber-500/20 hover:bg-amber-500/30 text-amber-100 border border-amber-400/55 whitespace-nowrap cursor-pointer"
                    >
                      <SkipForward className="w-3.5 h-3.5 shrink-0" />
                      <span>{copy.jumpToTrap}</span>
                    </button>
                  </div>
                ) : (
                  <div className="flex flex-wrap items-center gap-1.5">
                    <button
                      type="button"
                      onClick={() => setShowPracticeHint(true)}
                      className="min-h-[40px] inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-bold rounded-md bg-amber-400/20 hover:bg-amber-400/30 text-amber-100 border border-amber-400/60 whitespace-nowrap cursor-pointer"
                    >
                      <Lightbulb className="w-3.5 h-3.5 shrink-0" />
                      <span>{copy.hintBtn}</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => initPracticeAtTrigger(activeTrap, timelineSteps)}
                      className="min-h-[40px] inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-bold rounded-md bg-slate-900/80 hover:bg-slate-800 text-white border border-slate-600/65 whitespace-nowrap cursor-pointer"
                    >
                      <RotateCcw className="w-3.5 h-3.5 shrink-0" />
                      <span>{copy.retryPractice}</span>
                    </button>
                  </div>
                )}

                <div className="flex flex-wrap items-center gap-1.5">
                  <button
                    type="button"
                    onClick={() => void handleAnalyzeCurrentPosition()}
                    disabled={isAnalyzing}
                    className="min-h-[40px] inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-bold rounded-md bg-emerald-500/20 hover:bg-emerald-500/30 text-emerald-100 border border-emerald-400/55 whitespace-nowrap disabled:opacity-60 cursor-pointer"
                  >
                    <Cpu className="w-3.5 h-3.5 shrink-0" />
                    <span>{isAnalyzing ? copy.analyzingLabel : copy.analyzePosBtn}</span>
                  </button>
                </div>
              </div>
            }
            onMoveAttempt={handlePracticeMoveAttempt}
          />

          {/* Status Feedback Bar */}
          {studyMode === 'practice' && (
            <div
              className={`px-3 py-2.5 rounded-lg border text-xs sm:text-sm font-semibold flex items-center gap-2 ${
                practiceStatus === 'solved'
                  ? 'bg-emerald-500/15 border-emerald-400/55 text-emerald-100'
                  : practiceStatus === 'wrong'
                  ? 'bg-rose-500/15 border-rose-400/55 text-rose-100'
                  : 'bg-slate-900/75 border-slate-600/60 text-slate-100'
              }`}
            >
              {practiceStatus === 'solved' ? (
                <CheckCircle2 className="w-4 h-4 text-emerald-300 shrink-0" />
              ) : practiceStatus === 'wrong' ? (
                <XCircle className="w-4 h-4 text-rose-300 shrink-0" />
              ) : (
                <Target className="w-4 h-4 text-amber-300 shrink-0" />
              )}
              <span>
                {practiceStatus === 'solved'
                  ? copy.practiceSolved
                  : practiceStatus === 'wrong'
                  ? copy.practiceWrong
                  : practiceStatus === 'opponentReply'
                  ? copy.practiceOpponentReply
                  : practiceStatus === 'continue'
                  ? copy.practiceContinue
                  : copy.practicePrompt(activePracticeTurnName, blunderStep?.moveLabel)}
              </span>
            </div>
          )}

          {hintSquares && (
            <div className="px-3 py-1.5 rounded-md bg-cyan-500/15 border border-cyan-400/50 text-xs font-mono font-bold text-cyan-200">
              {copy.hintActive(hintSquares.from, hintSquares.to)}
            </div>
          )}

          {/* Prev / Next Trap Switcher */}
          <div className="flex items-center justify-between gap-2 pt-2 border-t border-slate-700/60">
            <button
              type="button"
              onClick={handlePrevTrap}
              className="min-h-[40px] inline-flex items-center gap-1 px-3 py-1.5 text-xs font-bold rounded-md bg-slate-900/80 hover:bg-slate-800 text-white border border-slate-600/65 cursor-pointer"
            >
              {isRtl ? <ChevronRight className="w-4 h-4" /> : <ChevronLeft className="w-4 h-4" />}
              <span>{copy.prevTrap}</span>
            </button>

            <span className="text-xs font-mono font-bold text-slate-300 tabular-nums">
              {hasFilteredTraps ? `${activeIndex + 1} / ${filteredTraps.length}` : `0 / 0`}
            </span>

            <button
              type="button"
              onClick={handleNextTrap}
              className="min-h-[40px] inline-flex items-center gap-1 px-3 py-1.5 text-xs font-bold rounded-md bg-slate-900/80 hover:bg-slate-800 text-white border border-slate-600/65 cursor-pointer"
            >
              <span>{copy.nextTrap}</span>
              {isRtl ? <ChevronLeft className="w-4 h-4" /> : <ChevronRight className="w-4 h-4" />}
            </button>
          </div>
        </div>

        {/* Right/Instructional Deck & Trap Selector */}
        <div className="lg:col-span-6 space-y-4">
          {/* Tactical Breakdown */}
          <div className="border border-slate-500/40 bg-[#0F1522]/85 backdrop-blur-sm rounded-xl p-3.5 sm:p-5 shadow-lg space-y-3.5">
            <div className="space-y-1">
              <div className="text-xs font-bold text-cyan-300">{copy.tacticalIdeaTitle}</div>
              <p className="text-xs sm:text-sm text-slate-100 leading-relaxed">
                {resolveLocalized(activeTrap.summary, language)}
              </p>
            </div>

            {/* Formatted PGN / SAN Strip + Copy */}
            <div className="space-y-1.5 pt-2 border-t border-slate-700/60">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="text-xs font-bold text-slate-200">{copy.pgnLabel}</span>
                <button
                  type="button"
                  onClick={() => void handleCopyPgn()}
                  className="inline-flex items-center gap-1.5 px-2.5 py-1 text-[11px] font-bold rounded bg-slate-800 hover:bg-slate-700 text-slate-100 border border-slate-600/70 whitespace-nowrap cursor-pointer"
                >
                  {copiedPgn ? (
                    <Check className="w-3 h-3 text-emerald-300" />
                  ) : (
                    <Copy className="w-3 h-3 text-cyan-300" />
                  )}
                  <span>{copiedPgn ? copy.copiedPgnBtn : copy.copyPgnBtn}</span>
                </button>
              </div>
              <div
                dir="ltr"
                className="px-3 py-2 rounded-lg bg-slate-950/80 border border-slate-700/75 text-xs font-mono text-slate-200 leading-relaxed select-all"
              >
                {pgnString}
              </div>
            </div>

            {/* Clickable Move Timeline */}
            <div className="space-y-2 pt-2 border-t border-slate-700/60">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="text-xs font-bold text-slate-200">{copy.timelineTitle}</span>
                <div className="flex items-center gap-2.5 text-[11px] text-slate-300">
                  <span className="text-amber-300 font-semibold">{copy.roleBait}</span>
                  <span aria-hidden="true">·</span>
                  <span className="text-rose-300 font-semibold">{copy.roleBlunder}</span>
                  <span aria-hidden="true">·</span>
                  <span className="text-emerald-300 font-semibold">{copy.rolePunish}</span>
                </div>
              </div>

              <div className="flex flex-wrap items-center gap-1.5" dir="ltr">
                <button
                  type="button"
                  onClick={() => {
                    setStudyMode('walkthrough');
                    setPreviewingDefense(false);
                    setIsAutoPlaying(false);
                    setCurrentStepCount(0);
                  }}
                  className={`px-2 py-1 text-xs font-mono font-semibold rounded border transition-colors cursor-pointer ${
                    studyMode === 'walkthrough' && !previewingDefense && currentStepCount === 0
                      ? 'bg-cyan-400 text-slate-950 border-cyan-300'
                      : 'bg-slate-900/80 text-slate-300 border-slate-700 hover:bg-slate-800'
                  }`}
                >
                  {copy.startPosLabel}
                </button>
                {timelineSteps.map((step) => {
                  const isActive =
                    studyMode === 'walkthrough' &&
                    !previewingDefense &&
                    currentStepCount === step.plyIndex + 1;
                  const roleStyle =
                    step.role === 'bait'
                      ? 'border-amber-400/60 text-amber-200 bg-amber-500/15'
                      : step.role === 'blunder'
                      ? 'border-rose-400/60 text-rose-200 bg-rose-500/15'
                      : step.role === 'punish'
                      ? 'border-emerald-400/60 text-emerald-200 bg-emerald-500/15'
                      : 'border-slate-700 text-slate-200 bg-slate-900/75';
                  return (
                    <button
                      key={`${activeTrap.id}-${step.plyIndex}`}
                      type="button"
                      onClick={() => {
                        setStudyMode('walkthrough');
                        setPreviewingDefense(false);
                        setIsAutoPlaying(false);
                        setCurrentStepCount(step.plyIndex + 1);
                      }}
                      className={`px-2 py-1 text-xs font-mono font-semibold rounded border transition-colors cursor-pointer ${
                        isActive
                          ? 'bg-cyan-400 text-slate-950 border-cyan-300 shadow-sm'
                          : `${roleStyle} hover:brightness-125`
                      }`}
                    >
                      {step.moveLabel}
                    </button>
                  );
                })}
              </div>
            </div>

            {/* 3-Step Tactical Cards (Hairline borders, explicit Blunder & Decisive Move callouts) */}
            <div className="space-y-2.5 pt-2 border-t border-slate-700/60">
              <div className="p-3 rounded-lg bg-slate-900/75 border border-amber-400/35 space-y-2">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-center gap-1.5 text-xs font-bold text-amber-300">
                    <AlertTriangle className="w-3.5 h-3.5 shrink-0" />
                    <span>{copy.baitTitle}</span>
                  </div>
                  {blunderStep && (
                    <button
                      type="button"
                      onClick={() => {
                        setStudyMode('walkthrough');
                        setPreviewingDefense(false);
                        setIsAutoPlaying(false);
                        setCurrentStepCount(blunderStep.plyIndex + 1);
                      }}
                      className="inline-flex items-center gap-1.5 px-2.5 py-1 text-[11px] font-bold rounded bg-rose-500/20 hover:bg-rose-500/30 text-rose-100 border border-rose-400/50 whitespace-nowrap cursor-pointer"
                    >
                      <span>{copy.blunderMoveTitle}:</span>
                      <span dir="ltr" className="font-mono font-extrabold text-rose-200">
                        {blunderStep.moveLabel}??
                      </span>
                    </button>
                  )}
                </div>
                <p className="text-xs sm:text-sm text-slate-100 leading-relaxed">
                  {resolveLocalized(activeTrap.baitNote, language)}
                </p>
              </div>

              <div className="p-3 rounded-lg bg-slate-900/75 border border-emerald-400/35 space-y-2">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-center gap-1.5 text-xs font-bold text-emerald-300">
                    <Swords className="w-3.5 h-3.5 shrink-0" />
                    <span>{copy.punishTitle}</span>
                    {punishStep && (
                      <span dir="ltr" className="font-mono text-emerald-200 font-extrabold">
                        ({punishStep.moveLabel}!)
                      </span>
                    )}
                  </div>
                  <button
                    type="button"
                    onClick={launchPracticeQuiz}
                    className="inline-flex items-center gap-1 px-2.5 py-1 text-[11px] font-bold rounded bg-amber-400/20 hover:bg-amber-400/30 text-amber-100 border border-amber-400/55 whitespace-nowrap cursor-pointer"
                  >
                    <Target className="w-3 h-3 shrink-0" />
                    <span>{copy.tryNowBtn}</span>
                  </button>
                </div>
                <p className="text-xs sm:text-sm text-slate-100 leading-relaxed">
                  {resolveLocalized(activeTrap.punishNote, language)}
                </p>
              </div>

              <div className="p-3 rounded-lg bg-slate-900/75 border border-cyan-400/35 space-y-2">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-center gap-1.5 text-xs font-bold text-cyan-300">
                    <Shield className="w-3.5 h-3.5 shrink-0" />
                    <span>{copy.defenseTitle}</span>
                  </div>
                  {defensePreview && (
                    <button
                      type="button"
                      onClick={() => {
                        setStudyMode('walkthrough');
                        setIsAutoPlaying(false);
                        setPreviewingDefense((v) => !v);
                      }}
                      className="inline-flex items-center gap-1 px-2.5 py-1 text-[11px] font-bold rounded bg-cyan-500/20 hover:bg-cyan-500/30 text-cyan-100 border border-cyan-400/50 whitespace-nowrap cursor-pointer"
                    >
                      <Eye className="w-3 h-3 shrink-0" />
                      <span>
                        {previewingDefense ? copy.exitDefensePreviewBtn : copy.previewDefenseBtn}
                      </span>
                    </button>
                  )}
                </div>
                <p className="text-xs sm:text-sm text-slate-100 leading-relaxed">
                  {resolveLocalized(activeTrap.defenseNote, language)}
                </p>
              </div>
            </div>
          </div>

          {/* Trap Catalog List */}
          <div className="border border-slate-500/40 bg-[#0F1522]/85 backdrop-blur-sm rounded-xl p-3.5 sm:p-4 shadow-lg space-y-2.5">
            <div className="flex items-center justify-between">
              <h3 className="text-xs sm:text-sm font-bold text-white">{copy.trapsCatalogTitle}</h3>
              <span className="text-xs font-mono text-slate-300 tabular-nums">
                {filteredTraps.length} / {TOTAL_CHESS_TRAPS_COUNT}
              </span>
            </div>

            {!hasFilteredTraps ? (
              <div className="p-4 rounded-lg bg-slate-900/80 border border-slate-700/70 text-center space-y-2.5">
                <p className="text-xs sm:text-sm text-slate-200">{copy.noMatchingTraps}</p>
                <button
                  type="button"
                  onClick={handleResetFilters}
                  className="min-h-[40px] px-3.5 py-1.5 text-xs font-bold rounded-md bg-cyan-400 hover:bg-cyan-300 text-slate-950 cursor-pointer"
                >
                  {copy.resetFilters}
                </button>
              </div>
            ) : (
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 max-h-[380px] overflow-y-auto pe-1">
                {filteredTraps.map((trap) => {
                  const selected = trap.id === activeTrap.id;
                  const mastered = masteredIds.has(trap.id);
                  const altName = language === 'en' ? trap.title.ar : trap.title.en;
                  return (
                    <button
                      key={trap.id}
                      type="button"
                      onClick={() => setCurrentTrapId(trap.id)}
                      className={`text-start p-2.5 rounded-lg border transition-colors cursor-pointer space-y-1 ${
                        selected
                          ? 'bg-cyan-500/20 border-cyan-400/75 text-white'
                          : 'bg-slate-900/75 border-slate-700/70 text-slate-100 hover:bg-slate-800/80'
                      }`}
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-xs font-bold truncate">
                          {trap.number}. {resolveLocalized(trap.title, language)}
                        </span>
                        {mastered && (
                          <CheckCircle2 className="w-3.5 h-3.5 text-emerald-300 shrink-0" />
                        )}
                      </div>
                      <div
                        dir={language === 'en' ? 'rtl' : 'ltr'}
                        className="text-[11px] text-cyan-200/85 truncate"
                      >
                        {altName}
                      </div>
                      <div className="flex items-center gap-1.5 text-[11px] text-slate-300 truncate">
                        <span>{copy.openingGroups[trap.openingGroup]}</span>
                        <span aria-hidden="true">·</span>
                        <span>{copy.difficultyLabels[trap.difficulty]}</span>
                      </div>
                    </button>
                  );
                })}
              </div>
            )}
          </div>
        </div>
      </div>
    </section>
  );
};
