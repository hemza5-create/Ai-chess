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
  Compass,
  Cpu,
  Eye,
  EyeOff,
  GraduationCap,
  Layers,
  Lightbulb,
  Navigation,
  Play,
  RotateCcw,
  Sparkles,
  Target,
  XCircle,
} from 'lucide-react';
import {
  BEST_MOVE_STAGES,
  pickLessonText,
  type BestMoveLesson,
  type BestMoveStage,
  type TrainingLevel,
} from '../data/bestMoveCurriculum.ts';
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

const COMPLETED_LESSONS_STORAGE_KEY = 'cvsu_best_move_completed_v1';
const ACTIVE_LESSON_STORAGE_KEY = 'cvsu_best_move_active_lesson_v1';

type AttemptStatus = 'ready' | 'solved' | 'alternative' | 'mistake' | 'otherWrong' | 'demoApplied';
type LevelFilter = 'all' | TrainingLevel;

interface BestMoveUiCopy {
  heading: string;
  subtitle: string;
  progressLabel: (done: number, total: number) => string;
  stageMethodologyToggleShow: string;
  stageMethodologyToggleHide: string;
  lessonCounter: (idx: number, total: number) => string;
  prevLesson: string;
  nextLesson: string;
  turnWhite: string;
  turnBlack: string;
  bestMoveBtn: string;
  hintBtn: string;
  applyBestBtn: string;
  resetBtn: string;
  flipBoardBtn: string;
  greenLegend: string;
  blueLegend: string;
  objectiveTitle: string;
  corePrincipleTitle: string;
  checklistTitle: string;
  revealGuideBtn: string;
  hideGuideBtn: string;
  idealExplanationTitle: string;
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
  stageFilterLabel: string;
  allLevels: string;
  levelFoundation: string;
  levelTactical: string;
  levelMastery: string;
}

const UI_COPY: Record<SupportedLanguage, BestMoveUiCopy> = {
  ar: {
    heading: 'أكاديمية العثور على أفضل نقلة',
    subtitle: 'منهج موسع من ٨ مراحل و٤٠ درساً متدرج المستويات (أساسي، متقدم، احترافي) بشروحات تفصيلية وأسهم مقارنة وتطبيق عملي.',
    progressLabel: (done, total) => `الإنجاز: ${done} / ${total}`,
    stageMethodologyToggleShow: 'عرض منهجية المرحلة',
    stageMethodologyToggleHide: 'إخفاء منهجية المرحلة',
    lessonCounter: (idx, total) => `الدرس ${idx} من ${total}`,
    prevLesson: 'الدرس السابق',
    nextLesson: 'الدرس التالي',
    turnWhite: 'الدور للأبيض',
    turnBlack: 'الدور للأسود',
    bestMoveBtn: 'أفضل نقلة',
    hintBtn: 'تلميح',
    applyBestBtn: 'تطبيق المثالية',
    resetBtn: 'إعادة الوضع',
    flipBoardBtn: 'قلب الرقعة',
    greenLegend: 'أفضل نقلة',
    blueLegend: 'النقلة البديلة',
    objectiveTitle: 'المطلوب في هذا الموقف',
    corePrincipleTitle: 'القاعدة الاستراتيجية أو التكتيكية الأساسية',
    checklistTitle: 'كيف تفكر للعثور على النقلة المثالية (٣ خطوات)',
    revealGuideBtn: 'إظهار الشرح المكتوب والحل',
    hideGuideBtn: 'إخفاء الحل للتفكير أولاً',
    idealExplanationTitle: 'لماذا هذه هي النقلة المثالية؟ (السهم الأخضر)',
    followUpLineTitle: 'التفريع المحسوب المؤكد:',
    alternativeComparisonTitle: 'مقارنة مع النقلة البديلة (السهم الأزرق)',
    mistakeWarningTitle: 'فخ شائع يجب تجنبه',
    practicalTakeawayTitle: 'خلاصة عملية لتطبيقها في مبارياتك',
    statusReady: 'حلّل الموقف وفق خطوات المرحلة ومستوى التدريب ثم نفّذ النقلة المثالية على الرقعة، أو اضغط "أفضل نقلة".',
    statusSolved: (san) => `أحسنت! ${san} هي النقلة المثالية وتم حفظ إتقان هذا الدرس.`,
    statusDemoApplied: (san) => `تم تنفيذ النقلة المثالية (${san}) — راجع الشرح المكتوب والتفريع أدناه.`,
    statusAlternative: (san) => `النقلة ${san} بديل جيد (السهم الأزرق)، لكن توجد نقلة أكثر حسماً! أعد المحاولة أو اضغط "أفضل نقلة".`,
    statusMistake: (san) => `انتبه! ${san} خطأ شائع في هذا الموقف — راجع التحذير أدناه وحاول مجدداً.`,
    statusOtherWrong: (san) => `النقلة ${san} ليست الأقوى هنا. اتبع قائمة التحقق الذهنية أو اطلب تلميحاً.`,
    engineTitle: 'تحليل Stockfish للمقارنة بين المرشحات',
    engineAnalyzing: 'جارٍ حساب أفضل النقلات...',
    solvedBadge: 'تم الإتقان',
    stageFilterLabel: 'مستوى التدريب في القسم:',
    allLevels: 'الكل',
    levelFoundation: 'أساسي',
    levelTactical: 'متقدم',
    levelMastery: 'احترافي',
  },
  en: {
    heading: 'Best Move Mastery Academy',
    subtitle: 'Expanded 8-stage, 40-lesson curriculum with progressive training levels, detailed strategic breakdowns, and green/blue comparison arrows.',
    progressLabel: (done, total) => `Mastered: ${done} / ${total}`,
    stageMethodologyToggleShow: 'Show Stage Guide',
    stageMethodologyToggleHide: 'Hide Stage Guide',
    lessonCounter: (idx, total) => `Lesson ${idx} of ${total}`,
    prevLesson: 'Previous',
    nextLesson: 'Next Lesson',
    turnWhite: 'White to move',
    turnBlack: 'Black to move',
    bestMoveBtn: 'Best Move',
    hintBtn: 'Hint',
    applyBestBtn: 'Play Ideal Move',
    resetBtn: 'Reset',
    flipBoardBtn: 'Flip Board',
    greenLegend: 'Best Move',
    blueLegend: 'Alternative',
    objectiveTitle: 'Position Objective',
    corePrincipleTitle: 'Core Strategic / Tactical Principle',
    checklistTitle: '3-Step Thinking Checklist',
    revealGuideBtn: 'Show Written Explanation',
    hideGuideBtn: 'Hide Solution to Think First',
    idealExplanationTitle: 'Why This Move Is Ideal (Green Arrow)',
    followUpLineTitle: 'Verified Continuation:',
    alternativeComparisonTitle: 'Comparison vs. Alternative (Blue Arrow)',
    mistakeWarningTitle: 'Common Pitfall to Avoid',
    practicalTakeawayTitle: 'Practical Game Takeaway',
    statusReady: 'Evaluate the position using the stage checklist and play the ideal move, or click "Best Move".',
    statusSolved: (san) => `Excellent! ${san} is the ideal move. Lesson marked as mastered.`,
    statusDemoApplied: (san) => `Demonstrated ideal move (${san}) — read the breakdown and continuation below.`,
    statusAlternative: (san) => `${san} is a solid alternative (blue arrow), yet a stronger move exists. Try again or click "Best Move".`,
    statusMistake: (san) => `Watch out! ${san} falls into a common trap — check the note below and retry.`,
    statusOtherWrong: (san) => `${san} is not the sharpest choice here. Use the checklist or request a hint.`,
    engineTitle: 'Live Stockfish Candidate Comparison',
    engineAnalyzing: 'Calculating top candidates...',
    solvedBadge: 'Mastered',
    stageFilterLabel: 'Training level in stage:',
    allLevels: 'All',
    levelFoundation: 'Foundation',
    levelTactical: 'Intermediate',
    levelMastery: 'Mastery',
  },
  fr: {
    heading: 'Académie du Meilleur Coup',
    subtitle: 'Programme complet en 8 étapes et 40 leçons avec niveaux progressifs, explications écrites et flèches verte/bleue.',
    progressLabel: (done, total) => `Maîtrisés : ${done} / ${total}`,
    stageMethodologyToggleShow: 'Afficher la méthode',
    stageMethodologyToggleHide: 'Masquer la méthode',
    lessonCounter: (idx, total) => `Leçon ${idx} / ${total}`,
    prevLesson: 'Précédent',
    nextLesson: 'Suivant',
    turnWhite: 'Trait aux Blancs',
    turnBlack: 'Trait aux Noirs',
    bestMoveBtn: 'Meilleur Coup',
    hintBtn: 'Indice',
    applyBestBtn: 'Jouer le meilleur',
    resetBtn: 'Réinitialiser',
    flipBoardBtn: 'Inverser',
    greenLegend: 'Meilleur coup',
    blueLegend: 'Alternative',
    objectiveTitle: 'Objectif de la position',
    corePrincipleTitle: 'Principe fondamental',
    checklistTitle: 'Méthode en 3 étapes',
    revealGuideBtn: 'Afficher l’explication',
    hideGuideBtn: 'Masquer la solution',
    idealExplanationTitle: 'Pourquoi ce coup est idéal (Flèche verte)',
    followUpLineTitle: 'Variante vérifiée :',
    alternativeComparisonTitle: 'Comparaison avec l’alternative (Flèche bleue)',
    mistakeWarningTitle: 'Erreur fréquente à éviter',
    practicalTakeawayTitle: 'Règle pratique en partie',
    statusReady: 'Analysez la position et jouez le meilleur coup, ou cliquez sur « Meilleur Coup ».',
    statusSolved: (san) => `Bravo ! ${san} est le coup idéal.`,
    statusDemoApplied: (san) => `Meilleur coup (${san}) appliqué — consultez l’explication.`,
    statusAlternative: (san) => `${san} est une bonne alternative (flèche bleue), mais il y a plus fort !`,
    statusMistake: (san) => `Attention ! ${san} est un piège classique — réessayez.`,
    statusOtherWrong: (san) => `${san} n’est pas optimal ici. Utilisez les étapes de réflexion.`,
    engineTitle: 'Comparaison Stockfish en direct',
    engineAnalyzing: 'Calcul des variantes...',
    solvedBadge: 'Maîtrisé',
    stageFilterLabel: 'Niveau d’entraînement :',
    allLevels: 'Tous',
    levelFoundation: 'Fondamental',
    levelTactical: 'Avancé',
    levelMastery: 'Maîtrise',
  },
  ru: {
    heading: 'Академия лучшего хода',
    subtitle: 'Расширенная программа: 8 этапов и 40 уроков разных уровней с разборами, стрелками и практикой на доске.',
    progressLabel: (done, total) => `Изучено: ${done} / ${total}`,
    stageMethodologyToggleShow: 'Показать методику',
    stageMethodologyToggleHide: 'Скрыть методику',
    lessonCounter: (idx, total) => `Урок ${idx} из ${total}`,
    prevLesson: 'Назад',
    nextLesson: 'Далее',
    turnWhite: 'Ход белых',
    turnBlack: 'Ход чёрных',
    bestMoveBtn: 'Лучший ход',
    hintBtn: 'Подсказка',
    applyBestBtn: 'Показать на доске',
    resetBtn: 'Сброс',
    flipBoardBtn: 'Перевернуть',
    greenLegend: 'Лучший ход',
    blueLegend: 'Альтернатива',
    objectiveTitle: 'Задача позиции',
    corePrincipleTitle: 'Ключевой принцип',
    checklistTitle: 'Чек-лист расчёта (3 шага)',
    revealGuideBtn: 'Показать объяснение',
    hideGuideBtn: 'Скрыть решение',
    idealExplanationTitle: 'Почему этот ход идеальный (зелёная стрелка)',
    followUpLineTitle: 'Проверенный вариант:',
    alternativeComparisonTitle: 'Сравнение с альтернативой (синяя стрелка)',
    mistakeWarningTitle: 'Типичная ошибка',
    practicalTakeawayTitle: 'Практический вывод для партии',
    statusReady: 'Найдите сильнейший ход на доске или нажмите «Лучший ход».',
    statusSolved: (san) => `Отлично! ${san} — лучший ход.`,
    statusDemoApplied: (san) => `Показан лучший ход (${san}).`,
    statusAlternative: (san) => `${san} — неплохая альтернатива, но есть ещё точнее!`,
    statusMistake: (san) => `Осторожно! ${san} ведёт к ошибке — попробуйте снова.`,
    statusOtherWrong: (san) => `${san} не является сильнейшим ходом.`,
    engineTitle: 'Оценка вариантов Stockfish',
    engineAnalyzing: 'Расчёт вариантов...',
    solvedBadge: 'Изучено',
    stageFilterLabel: 'Уровень сложности:',
    allLevels: 'Все',
    levelFoundation: 'Базовый',
    levelTactical: 'Продвинутый',
    levelMastery: 'Мастер',
  },
  zh: {
    heading: '最佳着法进阶学院',
    subtitle: '全面扩展至 8 个阶段共 40 课，涵盖分级训练、深度原则讲解、绿/蓝双色对比箭头与棋盘实战。',
    progressLabel: (done, total) => `已掌握: ${done} / ${total}`,
    stageMethodologyToggleShow: '展开阶段方法',
    stageMethodologyToggleHide: '收起阶段方法',
    lessonCounter: (idx, total) => `第 ${idx} / ${total} 课`,
    prevLesson: '上一课',
    nextLesson: '下一课',
    turnWhite: '白方走子',
    turnBlack: '黑方走子',
    bestMoveBtn: '最佳着法',
    hintBtn: '提示',
    applyBestBtn: '演示最佳着法',
    resetBtn: '重置局面',
    flipBoardBtn: '翻转棋盘',
    greenLegend: '最佳着法',
    blueLegend: '备选着法',
    objectiveTitle: '本局训练目标',
    corePrincipleTitle: '核心战术/战略原则',
    checklistTitle: '三步思考清单',
    revealGuideBtn: '显示完整文字解析',
    hideGuideBtn: '隐藏解答先自行思考',
    idealExplanationTitle: '为什么这步最理想（绿色箭头）',
    followUpLineTitle: '验证后续变化：',
    alternativeComparisonTitle: '与备选着法对比（蓝色箭头）',
    mistakeWarningTitle: '常见失误警示',
    practicalTakeawayTitle: '实战要点总结',
    statusReady: '请先思考并在棋盘上走出最佳着法，或点击“最佳着法”。',
    statusSolved: (san) => `太棒了！${san} 是最佳着法。`,
    statusDemoApplied: (san) => `已演示最佳着法 (${san})。`,
    statusAlternative: (san) => `${san} 是不错的备选着法，但还有更精准的选择！`,
    statusMistake: (san) => `小心！${san} 是常见陷阱失误 — 请重试。`,
    statusOtherWrong: (san) => `${san} 不是本局面最强着法，请再试一次。`,
    engineTitle: 'Stockfish 候选着法实时对比',
    engineAnalyzing: '正在计算候选着法...',
    solvedBadge: '已掌握',
    stageFilterLabel: '训练级别：',
    allLevels: '全部',
    levelFoundation: '基础',
    levelTactical: '进阶',
    levelMastery: '大师',
  },
  pt: {
    heading: 'Academia do Melhor Lance',
    subtitle: 'Currículo expandido em 8 etapas e 40 lições com níveis progressivos, princípios estratégicos e setas verde/azul.',
    progressLabel: (done, total) => `Concluídos: ${done} / ${total}`,
    stageMethodologyToggleShow: 'Mostrar Guia da Etapa',
    stageMethodologyToggleHide: 'Ocultar Guia da Etapa',
    lessonCounter: (idx, total) => `Lição ${idx} de ${total}`,
    prevLesson: 'Anterior',
    nextLesson: 'Próxima Lição',
    turnWhite: 'Brancas jogam',
    turnBlack: 'Pretas jogam',
    bestMoveBtn: 'Melhor Lance',
    hintBtn: 'Dica',
    applyBestBtn: 'Aplicar Ideal',
    resetBtn: 'Reiniciar',
    flipBoardBtn: 'Girar Tabuleiro',
    greenLegend: 'Melhor Lance',
    blueLegend: 'Alternativo',
    objectiveTitle: 'Objetivo da Posição',
    corePrincipleTitle: 'Princípio Central',
    checklistTitle: 'Lista Mental em 3 Passos',
    revealGuideBtn: 'Mostrar Explicação Escrita',
    hideGuideBtn: 'Ocultar Solução',
    idealExplanationTitle: 'Por que este lance é ideal (Seta Verde)',
    followUpLineTitle: 'Continuação verificada:',
    alternativeComparisonTitle: 'Comparação com Alternativa (Seta Azul)',
    mistakeWarningTitle: 'Erro Comum a Evitar',
    practicalTakeawayTitle: 'Regra Prática para Partidas',
    statusReady: 'Avalie a posição e jogue o melhor lance, ou clique em "Melhor Lance".',
    statusSolved: (san) => `Excelente! ${san} é o lance ideal.`,
    statusDemoApplied: (san) => `Lance ideal (${san}) demonstrado.`,
    statusAlternative: (san) => `${san} é uma boa alternativa, mas há um lance mais forte!`,
    statusMistake: (san) => `Cuidado! ${san} cai em um erro comum — tente novamente.`,
    statusOtherWrong: (san) => `${san} não é o lance mais preciso aqui.`,
    engineTitle: 'Comparação Stockfish ao Vivo',
    engineAnalyzing: 'Calculando lances...',
    solvedBadge: 'Dominada',
    stageFilterLabel: 'Nível de treino:',
    allLevels: 'Todos',
    levelFoundation: 'Base',
    levelTactical: 'Avançado',
    levelMastery: 'Mestria',
  },
  hi: {
    heading: 'सर्वश्रेष्ठ चाल अकादमी',
    subtitle: '8 चरणों और 40 पाठों का विस्तृत पाठ्यक्रम: क्रमिक प्रशिक्षण स्तर, लिखित सिद्धांत और हरा/नीला तीर मार्गदर्शन।',
    progressLabel: (done, total) => `पूर्ण: ${done} / ${total}`,
    stageMethodologyToggleShow: 'चरण मार्गदर्शिका दिखाएँ',
    stageMethodologyToggleHide: 'मार्गदर्शिका छिपाएँ',
    lessonCounter: (idx, total) => `पाठ ${idx} / ${total}`,
    prevLesson: 'पिछला',
    nextLesson: 'अगला पाठ',
    turnWhite: 'सफ़ेद की बारी',
    turnBlack: 'काले की बारी',
    bestMoveBtn: 'सर्वश्रेष्ठ चाल',
    hintBtn: 'संकेत',
    applyBestBtn: 'आदर्श चाल चलें',
    resetBtn: 'रीसेट',
    flipBoardBtn: 'बिसात पलटें',
    greenLegend: 'सर्वश्रेष्ठ चाल',
    blueLegend: 'वैकल्पिक चाल',
    objectiveTitle: 'स्थिति का लक्ष्य',
    corePrincipleTitle: 'मुख्य सिद्धांत',
    checklistTitle: '3-चरणीय सोच सूची',
    revealGuideBtn: 'लिखित व्याख्या दिखाएँ',
    hideGuideBtn: 'उत्तर छिपाएँ',
    idealExplanationTitle: 'यह चाल आदर्श क्यों है (हरा तीर)',
    followUpLineTitle: 'सत्यापित अनुक्रम:',
    alternativeComparisonTitle: 'वैकल्पिक चाल से तुलना (नीला तीर)',
    mistakeWarningTitle: 'सामान्य भूल से बचें',
    practicalTakeawayTitle: 'वास्तविक खेल का निष्कर्ष',
    statusReady: 'बिसात पर आदर्श चाल चलें या "सर्वश्रेष्ठ चाल" बटन दबाएँ।',
    statusSolved: (san) => `शाबाश! ${san} बिल्कुल सही आदर्श चाल है।`,
    statusDemoApplied: (san) => `आदर्श चाल (${san}) दिखाई गई।`,
    statusAlternative: (san) => `${san} अच्छा विकल्प है, लेकिन इससे भी तेज़ चाल मौजूद है!`,
    statusMistake: (san) => `सावधान! ${san} एक सामान्य भूल है — फिर प्रयास करें।`,
    statusOtherWrong: (san) => `${san} यहाँ सबसे मज़बूत चाल नहीं है।`,
    engineTitle: 'Stockfish लाइव तुलना',
    engineAnalyzing: 'चालों की गणना जारी...',
    solvedBadge: 'पूर्ण',
    stageFilterLabel: 'प्रशिक्षण स्तर:',
    allLevels: 'सभी',
    levelFoundation: 'आधारभूत',
    levelTactical: 'उन्नत',
    levelMastery: 'मास्टर',
  },
  id: {
    heading: 'Akademi Langkah Terbaik',
    subtitle: 'Kurikulum 8 tahap & 40 pelajaran bertingkat dengan panduan tertulis mendalam dan panah perbandingan hijau/biru.',
    progressLabel: (done, total) => `Dikuasai: ${done} / ${total}`,
    stageMethodologyToggleShow: 'Tampilkan Panduan Tahap',
    stageMethodologyToggleHide: 'Sembunyikan Panduan',
    lessonCounter: (idx, total) => `Pelajaran ${idx} dari ${total}`,
    prevLesson: 'Sebelumnya',
    nextLesson: 'Berikutnya',
    turnWhite: 'Giliran Putih',
    turnBlack: 'Giliran Hitam',
    bestMoveBtn: 'Langkah Terbaik',
    hintBtn: 'Petunjuk',
    applyBestBtn: 'Jalankan Ideal',
    resetBtn: 'Atur Ulang',
    flipBoardBtn: 'Putar Papan',
    greenLegend: 'Langkah Terbaik',
    blueLegend: 'Alternatif',
    objectiveTitle: 'Tujuan Posisi',
    corePrincipleTitle: 'Prinsip Utama',
    checklistTitle: 'Daftar Periksa 3 Langkah',
    revealGuideBtn: 'Tampilkan Penjelasan Tertulis',
    hideGuideBtn: 'Sembunyikan Solusi',
    idealExplanationTitle: 'Mengapa Langkah Ini Ideal (Panah Hijau)',
    followUpLineTitle: 'Variasi Terverifikasi:',
    alternativeComparisonTitle: 'Perbandingan Alternatif (Panah Biru)',
    mistakeWarningTitle: 'Kesalahan Umum yang Harus Dihindari',
    practicalTakeawayTitle: 'Pelajaran Praktis untuk Partai',
    statusReady: 'Evaluasi posisi lalu mainkan langkah terbaik, atau klik "Langkah Terbaik".',
    statusSolved: (san) => `Hebat! ${san} adalah langkah terbaik.`,
    statusDemoApplied: (san) => `Langkah terbaik (${san}) ditampilkan.`,
    statusAlternative: (san) => `${san} adalah alternatif bagus, namun masih ada langkah lebih tajam!`,
    statusMistake: (san) => `Hati-hati! ${san} adalah kesalahan umum — coba lagi.`,
    statusOtherWrong: (san) => `${san} bukan langkah terkuat di sini.`,
    engineTitle: 'Perbandingan Langsung Stockfish',
    engineAnalyzing: 'Menghitung kandidat...',
    solvedBadge: 'Dikuasai',
    stageFilterLabel: 'Tingkat latihan:',
    allLevels: 'Semua',
    levelFoundation: 'Dasar',
    levelTactical: 'Menengah',
    levelMastery: 'Mahir',
  },
  es: {
    heading: 'Academia de la Mejor Jugada',
    subtitle: 'Currículo ampliado de 8 etapas y 40 lecciones por niveles con explicaciones escritas y flechas verde/azul.',
    progressLabel: (done, total) => `Dominadas: ${done} / ${total}`,
    stageMethodologyToggleShow: 'Ver Guía de Etapa',
    stageMethodologyToggleHide: 'Ocultar Guía',
    lessonCounter: (idx, total) => `Lección ${idx} de ${total}`,
    prevLesson: 'Anterior',
    nextLesson: 'Siguiente',
    turnWhite: 'Turno de Blancas',
    turnBlack: 'Turno de Negras',
    bestMoveBtn: 'Mejor Jugada',
    hintBtn: 'Pista',
    applyBestBtn: 'Aplicar Ideal',
    resetBtn: 'Reiniciar',
    flipBoardBtn: 'Girar Tablero',
    greenLegend: 'Mejor Jugada',
    blueLegend: 'Alternativa',
    objectiveTitle: 'Objetivo de la Posición',
    corePrincipleTitle: 'Principio Fundamental',
    checklistTitle: 'Lista Mental de 3 Pasos',
    revealGuideBtn: 'Mostrar Explicación Escrita',
    hideGuideBtn: 'Ocultar Solución',
    idealExplanationTitle: 'Por qué esta jugada es ideal (Flecha verde)',
    followUpLineTitle: 'Continuación verificada:',
    alternativeComparisonTitle: 'Comparación con alternativa (Flecha azul)',
    mistakeWarningTitle: 'Error común a evitar',
    practicalTakeawayTitle: 'Regla práctica para tus partidas',
    statusReady: 'Analiza la posición y juega la mejor jugada, o pulsa "Mejor Jugada".',
    statusSolved: (san) => `¡Excelente! ${san} es la jugada ideal.`,
    statusDemoApplied: (san) => `Jugada ideal (${san}) aplicada.`,
    statusAlternative: (san) => `${san} es una buena alternativa, pero hay una jugada más decisiva.`,
    statusMistake: (san) => `¡Cuidado! ${san} es un error habitual — inténtalo de nuevo.`,
    statusOtherWrong: (san) => `${san} no es la jugada más fuerte aquí.`,
    engineTitle: 'Comparación en vivo de Stockfish',
    engineAnalyzing: 'Calculando jugadas...',
    solvedBadge: 'Dominada',
    stageFilterLabel: 'Nivel de práctica:',
    allLevels: 'Todos',
    levelFoundation: 'Base',
    levelTactical: 'Intermedio',
    levelMastery: 'Maestría',
  },
  tr: {
    heading: 'En İyi Hamle Akademisi',
    subtitle: '8 aşama ve 40 dersten oluşan kapsamlı müfredat: kademeli seviyeler, yazılı analizler ve yeşil/mavi karşılaştırma okları.',
    progressLabel: (done, total) => `Tamamlanan: ${done} / ${total}`,
    stageMethodologyToggleShow: 'Aşama Rehberini Göster',
    stageMethodologyToggleHide: 'Rehberi Gizle',
    lessonCounter: (idx, total) => `Ders ${idx} / ${total}`,
    prevLesson: 'Önceki',
    nextLesson: 'Sonraki Ders',
    turnWhite: 'Beyaz Oynar',
    turnBlack: 'Siyah Oynar',
    bestMoveBtn: 'En İyi Hamle',
    hintBtn: 'İpucu',
    applyBestBtn: 'İdeali Uygula',
    resetBtn: 'Sıfırla',
    flipBoardBtn: 'Tahtayı Çevir',
    greenLegend: 'En İyi Hamle',
    blueLegend: 'Alternatif',
    objectiveTitle: 'Konum Hedefi',
    corePrincipleTitle: 'Temel İlke',
    checklistTitle: '3 Adımlı Düşünme Listesi',
    revealGuideBtn: 'Yazılı Açıklamayı Göster',
    hideGuideBtn: 'Çözümü Gizle',
    idealExplanationTitle: 'Bu Hamle Neden İdeal? (Yeşil Ok)',
    followUpLineTitle: 'Doğrulanmış Devam Yolu:',
    alternativeComparisonTitle: 'Alternatifle Karşılaştırma (Mavi Ok)',
    mistakeWarningTitle: 'Kaçınılması Gereken Hata',
    practicalTakeawayTitle: 'Oyun İçi Pratik Kural',
    statusReady: 'Konumu değerlendirin ve en iyi hamleyi oynayın ya da "En İyi Hamle" düğmesine tıklayın.',
    statusSolved: (san) => `Harika! ${san} en iyi hamledir.`,
    statusDemoApplied: (san) => `En iyi hamle (${san}) gösterildi.`,
    statusAlternative: (san) => `${san} iyi bir alternatif, ancak daha keskin bir hamle var!`,
    statusMistake: (san) => `Dikkat! ${san} yaygın bir tuzak hatası — tekrar deneyin.`,
    statusOtherWrong: (san) => `${san} buradaki en güçlü hamle değil.`,
    engineTitle: 'Canlı Stockfish Karşılaştırması',
    engineAnalyzing: 'Adaylar hesaplanıyor...',
    solvedBadge: 'Tamamlandı',
    stageFilterLabel: 'Seviye filtresi:',
    allLevels: 'Tümü',
    levelFoundation: 'Temel',
    levelTactical: 'İleri',
    levelMastery: 'Ustalık',
  },
  de: {
    heading: 'Akademie für den Besten Zug',
    subtitle: 'Erweiterter Lehrplan mit 8 Stufen, 40 Lektionen, Trainingsniveaus, schriftlichen Erklärungen und grünen/blauen Pfeilen.',
    progressLabel: (done, total) => `Gemeistert: ${done} / ${total}`,
    stageMethodologyToggleShow: 'Stufen-Leitfaden',
    stageMethodologyToggleHide: 'Leitfaden ausblenden',
    lessonCounter: (idx, total) => `Lektion ${idx} von ${total}`,
    prevLesson: 'Zurück',
    nextLesson: 'Nächste Lektion',
    turnWhite: 'Weiß am Zug',
    turnBlack: 'Schwarz am Zug',
    bestMoveBtn: 'Bester Zug',
    hintBtn: 'Hinweis',
    applyBestBtn: 'Idealzug spielen',
    resetBtn: 'Zurücksetzen',
    flipBoardBtn: 'Brett drehen',
    greenLegend: 'Bester Zug',
    blueLegend: 'Alternative',
    objectiveTitle: 'Aufgabenziel',
    corePrincipleTitle: 'Kernprinzip',
    checklistTitle: '3-Schritte-Checkliste',
    revealGuideBtn: 'Erklärung anzeigen',
    hideGuideBtn: 'Lösung verbergen',
    idealExplanationTitle: 'Warum dieser Zug ideal ist (Grüner Pfeil)',
    followUpLineTitle: 'Geprüfte Fortsetzung:',
    alternativeComparisonTitle: 'Vergleich mit Alternative (Blauer Pfeil)',
    mistakeWarningTitle: 'Häufiger Fehler',
    practicalTakeawayTitle: 'Praxistipp für deine Partien',
    statusReady: 'Bewerte die Stellung und spiele den besten Zug oder klicke auf „Bester Zug“.',
    statusSolved: (san) => `Hervorragend! ${san} ist der beste Zug.`,
    statusDemoApplied: (san) => `Idealzug (${san}) ausgeführt.`,
    statusAlternative: (san) => `${san} ist eine gute Alternative, aber es gibt einen stärkeren Zug!`,
    statusMistake: (san) => `Achtung! ${san} ist ein typischer Fehler — versuche es erneut.`,
    statusOtherWrong: (san) => `${san} ist hier nicht die stärkste Wahl.`,
    engineTitle: 'Stockfish-Kandidatenvergleich',
    engineAnalyzing: 'Berechne Züge...',
    solvedBadge: 'Gemeistert',
    stageFilterLabel: 'Trainingsstufe:',
    allLevels: 'Alle',
    levelFoundation: 'Basis',
    levelTactical: 'Fortgeschritten',
    levelMastery: 'Meister',
  },
  it: {
    heading: 'Accademia della Mossa Migliore',
    subtitle: 'Percorso esteso in 8 fasi e 40 lezioni con livelli progressivi, spiegazioni scritte e frecce verde/blu.',
    progressLabel: (done, total) => `Completate: ${done} / ${total}`,
    stageMethodologyToggleShow: 'Mostra Guida Fase',
    stageMethodologyToggleHide: 'Nascondi Guida',
    lessonCounter: (idx, total) => `Lezione ${idx} di ${total}`,
    prevLesson: 'Precedente',
    nextLesson: 'Prossima Lezione',
    turnWhite: 'Tratto al Bianco',
    turnBlack: 'Tratto al Nero',
    bestMoveBtn: 'Mossa Migliore',
    hintBtn: 'Suggerimento',
    applyBestBtn: 'Applica Ideale',
    resetBtn: 'Ripristina',
    flipBoardBtn: 'Ruota Scacchiera',
    greenLegend: 'Mossa Migliore',
    blueLegend: 'Alternativa',
    objectiveTitle: 'Obiettivo della Posizione',
    corePrincipleTitle: 'Principio Fondamentale',
    checklistTitle: 'Lista di Controllo in 3 Passi',
    revealGuideBtn: 'Mostra Spiegazione Scritta',
    hideGuideBtn: 'Nascondi Soluzione',
    idealExplanationTitle: 'Perché questa mossa è ideale (Freccia Verde)',
    followUpLineTitle: 'Variante verificata:',
    alternativeComparisonTitle: 'Confronto con Alternativa (Freccia Blu)',
    mistakeWarningTitle: 'Errore Comune da Evitare',
    practicalTakeawayTitle: 'Regola Pratica di Gioco',
    statusReady: 'Valuta la posizione e gioca la mossa migliore, oppure premi "Mossa Migliore".',
    statusSolved: (san) => `Ottimo! ${san} è la mossa ideale.`,
    statusDemoApplied: (san) => `Mossa ideale (${san}) dimostrata.`,
    statusAlternative: (san) => `${san} è una buona alternativa, ma esiste una mossa più forte!`,
    statusMistake: (san) => `Attenzione! ${san} è un errore comune — riprova.`,
    statusOtherWrong: (san) => `${san} non è la scelta più precisa qui.`,
    engineTitle: 'Confronto Stockfish dal vivo',
    engineAnalyzing: 'Calcolo mosse...',
    solvedBadge: 'Padronanza',
    stageFilterLabel: 'Livello nella fase:',
    allLevels: 'Tutti',
    levelFoundation: 'Base',
    levelTactical: 'Avanzato',
    levelMastery: 'Maestria',
  },
  fa: {
    heading: 'آکادمی یافتن بهترین حرکت',
    subtitle: 'دوره کامل ۸ مرحله‌ای با ۴۰ درس سطح‌بندی‌شده، اصول کلیدی، توضیحات نوشتاری و فلش‌های مقایسه سبز/آبی.',
    progressLabel: (done, total) => `تکمیل‌شده: ${done} از ${total}`,
    stageMethodologyToggleShow: 'نمایش روش مرحله',
    stageMethodologyToggleHide: 'پنهان کردن روش',
    lessonCounter: (idx, total) => `درس ${idx} از ${total}`,
    prevLesson: 'درس قبلی',
    nextLesson: 'درس بعدی',
    turnWhite: 'نوبت سفید',
    turnBlack: 'نوبت سیاه',
    bestMoveBtn: 'بهترین حرکت',
    hintBtn: 'راهنمایی',
    applyBestBtn: 'اجرای بهترین حرکت',
    resetBtn: 'بازنشانی',
    flipBoardBtn: 'چرخاندن صفحه',
    greenLegend: 'بهترین حرکت',
    blueLegend: 'حرکت جایگزین',
    objectiveTitle: 'هدف در این وضعیت',
    corePrincipleTitle: 'اصل کلیدی موقعیت',
    checklistTitle: 'فهرست بررسی ۳ مرحله‌ای',
    revealGuideBtn: 'نمایش توضیح نوشتاری',
    hideGuideBtn: 'پنهان کردن راه‌حل',
    idealExplanationTitle: 'چرا این حرکت ایده‌آل است؟ (فلش سبز)',
    followUpLineTitle: 'ادامه تأییدشده:',
    alternativeComparisonTitle: 'مقایسه با حرکت جایگزین (فلش آبی)',
    mistakeWarningTitle: 'اشتباه رایج',
    practicalTakeawayTitle: 'نکته کاربردی برای بازی‌های واقعی',
    statusReady: 'وضعیت را بررسی کنید و بهترین حرکت را انجام دهید یا دکمه «بهترین حرکت» را بزنید.',
    statusSolved: (san) => `آفرین! ${san} بهترین حرکت است.`,
    statusDemoApplied: (san) => `بهترین حرکت (${san}) نمایش داده شد.`,
    statusAlternative: (san) => `${san} جایگزین خوبی است، اما حرکت قوی‌تری وجود دارد!`,
    statusMistake: (san) => `مراقب باشید! ${san} یک اشتباه رایج است — دوباره تلاش کنید.`,
    statusOtherWrong: (san) => `${san} قوی‌ترین انتخاب نیست.`,
    engineTitle: 'مقایسه زنده Stockfish',
    engineAnalyzing: 'در حال محاسبه...',
    solvedBadge: 'تکمیل شد',
    stageFilterLabel: 'سطح تمرین در مرحله:',
    allLevels: 'همه',
    levelFoundation: 'پایه',
    levelTactical: 'پیشرفته',
    levelMastery: 'استادی',
  },
};

function readCompletedIds(): string[] {
  try {
    const raw = globalThis.localStorage?.getItem(COMPLETED_LESSONS_STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed.filter((id): id is string => typeof id === 'string') : [];
  } catch {
    return [];
  }
}

function writeCompletedIds(ids: string[]): void {
  try {
    globalThis.localStorage?.setItem(COMPLETED_LESSONS_STORAGE_KEY, JSON.stringify(ids));
  } catch {
    // ignore storage errors
  }
}

function readInitialLessonId(): string {
  try {
    const raw = globalThis.localStorage?.getItem(ACTIVE_LESSON_STORAGE_KEY);
    if (raw) {
      const exists = BEST_MOVE_STAGES.some((st) => st.lessons.some((l) => l.id === raw));
      if (exists) return raw;
    }
  } catch {
    // ignore
  }
  return BEST_MOVE_STAGES[0].lessons[0].id;
}

function formatLineScore(line: UciLineInfo): string {
  if (line.scoreType === 'mate') {
    const abs = Math.abs(line.scoreValue);
    return line.scoreValue >= 0 ? `+M${abs}` : `-M${abs}`;
  }
  const pawns = line.scoreValue / 100;
  return `${pawns > 0 ? '+' : ''}${pawns.toFixed(2)}`;
}

function getLevelLabel(level: TrainingLevel, copy: BestMoveUiCopy): string {
  switch (level) {
    case 'foundation':
      return copy.levelFoundation;
    case 'tactical':
      return copy.levelTactical;
    case 'mastery':
      return copy.levelMastery;
  }
}

function getLevelTextColor(level: TrainingLevel): string {
  switch (level) {
    case 'foundation':
      return 'text-emerald-300';
    case 'tactical':
      return 'text-cyan-300';
    case 'mastery':
      return 'text-amber-300';
  }
}

export const BestMoveTrainerTab: React.FC = () => {
  const { language, meta, t } = useLanguage();
  const isRtl = meta.dir === 'rtl';
  const copy = UI_COPY[language] ?? UI_COPY.en;

  const allLessons = useMemo(
    () => BEST_MOVE_STAGES.flatMap((stage) => stage.lessons),
    []
  );

  const [activeLessonId, setActiveLessonId] = useState<string>(() => readInitialLessonId());
  const [completedIds, setCompletedIds] = useState<Set<string>>(() => new Set(readCompletedIds()));
  const [showStageMethod, setShowStageMethod] = useState<boolean>(true);
  const [levelFilter, setLevelFilter] = useState<LevelFilter>('all');

  const activeStage: BestMoveStage = useMemo(() => {
    return (
      BEST_MOVE_STAGES.find((st) => st.lessons.some((l) => l.id === activeLessonId)) ??
      BEST_MOVE_STAGES[0]
    );
  }, [activeLessonId]);

  const stageLessonsByFilter = useMemo(() => {
    if (levelFilter === 'all') return activeStage.lessons;
    const filtered = activeStage.lessons.filter((l) => l.level === levelFilter);
    return filtered.length > 0 ? filtered : activeStage.lessons;
  }, [activeStage, levelFilter]);

  const activeLesson: BestMoveLesson = useMemo(() => {
    return (
      allLessons.find((l) => l.id === activeLessonId) ??
      stageLessonsByFilter[0] ??
      activeStage.lessons[0] ??
      allLessons[0]
    );
  }, [activeLessonId, stageLessonsByFilter, activeStage, allLessons]);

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
    (lesson: BestMoveLesson) => {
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
        globalThis.localStorage?.setItem(ACTIVE_LESSON_STORAGE_KEY, lesson.id);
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

  const handleSelectStage = (stage: BestMoveStage) => {
    const pool =
      levelFilter === 'all'
        ? stage.lessons
        : stage.lessons.filter((l) => l.level === levelFilter);
    const effectivePool = pool.length > 0 ? pool : stage.lessons;
    const firstUnfinished =
      effectivePool.find((l) => !completedIds.has(l.id)) ?? effectivePool[0];
    if (firstUnfinished) {
      setActiveLessonId(firstUnfinished.id);
    }
  };

  const handleSelectLevelFilter = (nextLevel: LevelFilter) => {
    setLevelFilter(nextLevel);
    if (nextLevel === 'all') return;
    if (activeLesson.level !== nextLevel) {
      const matchingInStage = activeStage.lessons.filter((l) => l.level === nextLevel);
      if (matchingInStage.length > 0) {
        const target =
          matchingInStage.find((l) => !completedIds.has(l.id)) ?? matchingInStage[0];
        setActiveLessonId(target.id);
      }
    }
  };

  const handleStepLesson = (delta: -1 | 1) => {
    const nextIdx = (activeGlobalIndex + delta + allLessons.length) % allLessons.length;
    setActiveLessonId(allLessons[nextIdx].id);
  };

  const turnSide = activeLesson.fen.split(' ')[1] === 'b' ? 'b' : 'w';
  const stageChecklist = language === 'ar' ? activeStage.ruleChecklist.ar : activeStage.ruleChecklist.en;
  const lessonChecklist =
    language === 'ar' ? activeLesson.thinkingChecklist.ar : activeLesson.thinkingChecklist.en;

  const isCurrentSolved = completedIds.has(activeLesson.id);
  const masteryPct = allLessons.length > 0 ? Math.round((completedIds.size / allLessons.length) * 100) : 0;

  const levelCounts = useMemo(() => {
    return {
      all: activeStage.lessons.length,
      foundation: activeStage.lessons.filter((l) => l.level === 'foundation').length,
      tactical: activeStage.lessons.filter((l) => l.level === 'tactical').length,
      mastery: activeStage.lessons.filter((l) => l.level === 'mastery').length,
    };
  }, [activeStage]);

  return (
    <section className="space-y-4">
      {/* Header & 8-Stage Curriculum Map */}
      <div className="border border-slate-500/40 bg-[#0F1522]/85 backdrop-blur-sm rounded-xl p-3.5 sm:p-5 shadow-lg space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="text-base sm:text-xl font-bold text-white flex items-center gap-2">
              <Compass className="w-5 h-5 text-emerald-300 shrink-0" />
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

        {/* 8 Progressive Learning Stages Grid */}
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-2.5">
          {BEST_MOVE_STAGES.map((stage) => {
            const isActiveStage = stage.id === activeStage.id;
            const stageDoneCount = stage.lessons.filter((l) => completedIds.has(l.id)).length;
            const stageComplete = stageDoneCount === stage.lessons.length;
            const stageRatio =
              stage.lessons.length > 0 ? Math.round((stageDoneCount / stage.lessons.length) * 100) : 0;

            return (
              <button
                key={stage.id}
                type="button"
                onClick={() => handleSelectStage(stage)}
                className={`text-start p-3 rounded-xl border transition-all cursor-pointer space-y-2 ${
                  isActiveStage
                    ? 'bg-cyan-500/18 border-cyan-400/75 shadow-sm'
                    : 'bg-slate-900/70 border-slate-600/55 hover:bg-slate-800/80 hover:border-slate-500'
                }`}
              >
                <div className="flex items-center justify-between gap-2 text-[11px] font-semibold">
                  <span className={isActiveStage ? 'text-cyan-300' : 'text-slate-400'}>
                    {pickLessonText(stage.categoryLabel, language)}
                  </span>
                  <span
                    className={`font-mono font-bold tabular-nums shrink-0 ${
                      stageComplete ? 'text-emerald-300' : 'text-slate-300'
                    }`}
                  >
                    {stageDoneCount}/{stage.lessons.length}
                  </span>
                </div>

                <div className="space-y-1">
                  <div
                    className={`text-xs font-bold leading-snug ${
                      isActiveStage ? 'text-white' : 'text-slate-200'
                    }`}
                  >
                    {pickLessonText(stage.title, language)}
                  </div>
                  <p className="text-[11px] text-slate-300 leading-snug line-clamp-2">
                    {pickLessonText(stage.subtitle, language)}
                  </p>
                </div>

                <div className="h-1 w-full rounded-full bg-slate-800 overflow-hidden">
                  <div
                    className={`h-full transition-all ${
                      stageComplete ? 'bg-emerald-400' : isActiveStage ? 'bg-cyan-400' : 'bg-slate-500'
                    }`}
                    style={{ width: `${stageRatio}%` }}
                  />
                </div>
              </button>
            );
          })}
        </div>

        {/* Active Stage Written Methodology Guide */}
        <div className="rounded-xl border border-slate-600/55 bg-slate-950/55 p-3 sm:p-4 space-y-2.5">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h3 className="text-xs sm:text-sm font-bold text-cyan-200 flex items-center gap-2">
              <BookOpen className="w-4 h-4 text-cyan-300 shrink-0" />
              <span>{pickLessonText(activeStage.methodologyTitle, language)}</span>
            </h3>
            <button
              type="button"
              onClick={() => setShowStageMethod((v) => !v)}
              className="min-h-[34px] inline-flex items-center gap-1.5 px-2.5 py-1 text-xs font-bold rounded-md bg-slate-900 hover:bg-slate-800 text-slate-200 border border-slate-600/70 whitespace-nowrap cursor-pointer shrink-0"
            >
              {showStageMethod ? (
                <>
                  <ChevronUp className="w-3.5 h-3.5 shrink-0" />
                  <span>{copy.stageMethodologyToggleHide}</span>
                </>
              ) : (
                <>
                  <ChevronDown className="w-3.5 h-3.5 shrink-0" />
                  <span>{copy.stageMethodologyToggleShow}</span>
                </>
              )}
            </button>
          </div>

          {showStageMethod && (
            <div className="space-y-2.5 pt-1">
              <p className="text-xs sm:text-sm text-slate-100 leading-relaxed">
                {pickLessonText(activeStage.methodologySummary, language)}
              </p>
              <div className="grid grid-cols-1 md:grid-cols-2 gap-2">
                {stageChecklist.map((rule, idx) => (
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

        {/* Training Level Filter inside Active Stage + Lesson Switcher */}
        <div className="space-y-2.5 pt-2 border-t border-slate-600/40">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex flex-wrap items-center gap-1.5">
              <span className="text-xs font-semibold text-slate-300 inline-flex items-center gap-1.5 me-1">
                <Layers className="w-3.5 h-3.5 text-cyan-300 shrink-0" />
                <span>{copy.stageFilterLabel}</span>
              </span>
              {(
                [
                  { id: 'all', label: `${copy.allLevels} (${levelCounts.all})` },
                  { id: 'foundation', label: `${copy.levelFoundation} (${levelCounts.foundation})` },
                  { id: 'tactical', label: `${copy.levelTactical} (${levelCounts.tactical})` },
                  { id: 'mastery', label: `${copy.levelMastery} (${levelCounts.mastery})` },
                ] as const
              ).map((item) => {
                const active = levelFilter === item.id;
                return (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => handleSelectLevelFilter(item.id)}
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

          <div className="flex flex-wrap items-center gap-1.5">
            {stageLessonsByFilter.map((lesson) => {
              const selected = lesson.id === activeLesson.id;
              const done = completedIds.has(lesson.id);
              const levelLabel = getLevelLabel(lesson.level, copy);
              return (
                <button
                  key={lesson.id}
                  type="button"
                  onClick={() => setActiveLessonId(lesson.id)}
                  className={`min-h-[38px] inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-bold rounded-md border whitespace-nowrap transition-colors cursor-pointer ${
                    selected
                      ? 'bg-cyan-400 text-slate-950 border-cyan-300'
                      : 'bg-slate-900/75 text-white border-slate-600/60 hover:bg-slate-800'
                  }`}
                >
                  {done && (
                    <CheckCircle2
                      className={`w-3.5 h-3.5 shrink-0 ${
                        selected ? 'text-slate-950' : 'text-emerald-300'
                      }`}
                    />
                  )}
                  <span>
                    {lesson.orderInStage}. {pickLessonText(lesson.conceptTag, language)}
                  </span>
                  <span
                    className={`text-[11px] font-medium ${
                      selected ? 'text-slate-800' : getLevelTextColor(lesson.level)
                    }`}
                  >
                    · {levelLabel}
                  </span>
                </button>
              );
            })}
          </div>
        </div>
      </div>

      {/* Main Two-Zone Learning Split */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 items-start">
        {/* Left Zone: Large Interactive Board with Unified Controls & Green/Blue Best-Move Arrows */}
        <div className="lg:col-span-7 border border-slate-500/40 bg-[#0F1522]/85 backdrop-blur-sm rounded-xl p-3 sm:p-4 shadow-lg space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2 pb-2 border-b border-slate-600/45">
            <div className="space-y-0.5">
              <h3 className="text-sm sm:text-base font-bold text-white">
                {pickLessonText(activeLesson.title, language)}
              </h3>
              <div className="flex flex-wrap items-center gap-2 text-xs text-slate-300">
                <span>{pickLessonText(activeStage.title, language)}</span>
                <span aria-hidden="true">·</span>
                <span className={`font-semibold ${getLevelTextColor(activeLesson.level)}`}>
                  {getLevelLabel(activeLesson.level, copy)}
                </span>
                <span aria-hidden="true">·</span>
                <span className="text-cyan-200 font-semibold">
                  {pickLessonText(activeLesson.conceptTag, language)}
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
            fullscreenPersistKey="best-move"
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
            fullscreenTitle={pickLessonText(activeLesson.title, language)}
            fullscreenHeaderExtra={
              <div className="flex flex-wrap items-center gap-1.5">
                <button
                  type="button"
                  onClick={handleToggleBestMove}
                  aria-pressed={showBestArrows}
                  className={`min-h-[34px] inline-flex items-center gap-1 px-2.5 py-1 text-xs font-bold rounded-md border whitespace-nowrap touch-manipulation cursor-pointer shrink-0 ${
                    showBestArrows
                      ? 'bg-emerald-400 text-slate-950 border-emerald-300'
                      : 'bg-emerald-500/20 hover:bg-emerald-500/35 text-emerald-100 border-emerald-400/60'
                  }`}
                >
                  <Navigation className="w-3.5 h-3.5 shrink-0" />
                  <span>{copy.bestMoveBtn}</span>
                </button>

                <button
                  type="button"
                  onClick={() => setShowHint((v) => !v)}
                  disabled={status === 'solved' || status === 'demoApplied'}
                  className="min-h-[34px] inline-flex items-center gap-1 px-2.5 py-1 text-xs font-bold rounded-md bg-amber-500/20 hover:bg-amber-500/35 text-amber-200 border border-amber-400/60 whitespace-nowrap disabled:opacity-45 touch-manipulation cursor-pointer shrink-0"
                >
                  <Lightbulb className="w-3.5 h-3.5 shrink-0" />
                  <span>{copy.hintBtn}</span>
                </button>

                <button
                  type="button"
                  onClick={() => loadLesson(activeLesson)}
                  className="min-h-[34px] inline-flex items-center gap-1 px-2.5 py-1 text-xs font-bold rounded-md bg-slate-800 hover:bg-slate-700 text-white border border-slate-600 whitespace-nowrap touch-manipulation cursor-pointer shrink-0"
                >
                  <RotateCcw className="w-3.5 h-3.5 shrink-0" />
                  <span>{copy.resetBtn}</span>
                </button>
              </div>
            }
            bottomControls={
              <div className="flex flex-wrap items-center justify-between gap-2">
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
                    <span>{copy.bestMoveBtn}</span>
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
                    <span>{copy.applyBestBtn}</span>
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

        {/* Right Zone: Objective, Core Principle, Checklist & Detailed Written Guide */}
        <div className="lg:col-span-5 space-y-4">
          {/* Interactive Status, Objective & Core Principle */}
          <div className="border border-slate-500/40 bg-[#0F1522]/85 backdrop-blur-sm rounded-xl p-3.5 sm:p-4 shadow-lg space-y-3">
            <div className="space-y-1">
              <div className="text-xs font-bold text-cyan-300 flex items-center gap-1.5">
                <Target className="w-3.5 h-3.5 shrink-0" />
                <span>{copy.objectiveTitle}</span>
              </div>
              <p className="text-xs sm:text-sm text-slate-100 leading-relaxed">
                {pickLessonText(activeLesson.objective, language)}
              </p>
            </div>

            <div className="p-2.5 rounded-lg bg-cyan-500/10 border border-cyan-400/35 space-y-1">
              <div className="text-[11px] font-bold text-cyan-200 flex items-center gap-1.5">
                <GraduationCap className="w-3.5 h-3.5 shrink-0" />
                <span>{copy.corePrincipleTitle}</span>
              </div>
              <p className="text-xs text-slate-100 leading-relaxed">
                {pickLessonText(activeLesson.corePrinciple, language)}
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

          {/* 3-Step Mental Checklist + Written Comparative Explanation */}
          <div className="border border-slate-500/40 bg-[#0F1522]/85 backdrop-blur-sm rounded-xl p-3.5 sm:p-4 shadow-lg space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2 pb-2 border-b border-slate-600/45">
              <h3 className="text-sm font-bold text-white flex items-center gap-2">
                <Lightbulb className="w-4 h-4 text-amber-300 shrink-0" />
                <span>{copy.checklistTitle}</span>
              </h3>
            </div>

            <ol className="space-y-2">
              {lessonChecklist.map((step, i) => (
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
                    <span>{copy.idealExplanationTitle}</span>
                    <span className="font-mono text-white" dir="ltr">
                      {activeLesson.bestMoveSan}
                    </span>
                  </div>
                  <p className="text-xs sm:text-sm text-slate-100 leading-relaxed">
                    {pickLessonText(activeLesson.bestMoveExplanation, language)}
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
                    {pickLessonText(activeLesson.altMoveComparison, language)}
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
                    {pickLessonText(activeLesson.mistakeWarning, language)}
                  </p>
                </div>

                <div className="p-3 rounded-lg bg-amber-500/10 border border-amber-400/40 space-y-1">
                  <div className="text-xs font-bold text-amber-200">{copy.practicalTakeawayTitle}</div>
                  <p className="text-xs sm:text-sm text-slate-100 leading-relaxed">
                    {pickLessonText(activeLesson.practicalTakeaway, language)}
                  </p>
                </div>
              </div>
            )}
          </div>

          {/* Live Stockfish Numerical Comparison */}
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
