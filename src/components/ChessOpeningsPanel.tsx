import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { Chess } from 'chess.js';
import {
  AlertTriangle,
  BookOpen,
  Bot,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  Crown,
  FlipVertical2,
  Lightbulb,
  Loader2,
  MessageSquareText,
  Minimize2,
  Navigation,
  Pause,
  Play,
  RotateCcw,
  SkipBack,
  Swords,
  Undo2,
} from 'lucide-react';
import {
  CHESS_OPENINGS,
  buildOpeningTimeline,
  type ChessOpeningDefinition,
  type OpeningCategory,
} from '../data/chessOpenings.ts';
import { TacticalBoard } from './TacticalBoard.tsx';
import { localStockfishEngine } from '../engine/localStockfishEngine.ts';
import { useLanguage } from '../i18n/LanguageContext.tsx';
import {
  getLocalizedGameOverReason,
  resolveLocalized,
  type GameOverKey,
  type SupportedLanguage,
} from '../i18n/translations.ts';
import {
  buildDetailedOpeningPositionExplanation,
  buildWrittenMoveExplanation,
  evaluateMoveGrade,
  type MoveQualityGrade,
  type OpeningGameMoveLogEntry,
} from '../utils/openingCoachExplainer.ts';
import { playMoveTapSound, unlockAudioContext } from '../utils/soundEffects.ts';
import {
  useFullscreenBodyScrollLock,
  usePersistedBoardFullscreen,
} from '../utils/boardFullscreenState.ts';
import type { BoardOrientation, StockfishAnalysisResult } from '../types/chess.ts';

type CategoryFilter = 'all' | OpeningCategory;
type PanelPracticeMode = 'theory' | 'continueGame';

const OPENING_CATEGORIES: OpeningCategory[] = ['open', 'semiOpen', 'closed', 'indian', 'flank'];
const COACH_ELO_LEVELS = [1000, 1400, 1800, 2200] as const;

interface ContinuationUiCopy {
  completeFromHereBtn: string;
  completeAfterTheoryBtn: string;
  backToTheoryBtn: string;
  restartGameBtn: string;
  undoMoveBtn: string;
  hintExplainBtn: string;
  switchSideBtn: string;
  modeBadge: string;
  coachThinking: string;
  yourTurn: string;
  coachLevelLabel: string;
  playingAsWhite: string;
  playingAsBlack: string;
  liveCommentaryTitle: string;
  emptyCommentaryHint: string;
  hintCommentaryTitle: string;
  hintCommentaryBody: (san: string, line: string, evalStr: string) => string;
  gameHistoryTitle: string;
  emptyHistoryNote: string;
  gameOverTitle: string;
  playAgainBtn: string;
  nonStopShowBtn: string;
  playbackSpeedLabel: string;
  positionBreakdownTitle: string;
  allPositionsGuideTitle: string;
  playbackStatusRunning: string;
  playbackStatusCompleted: string;
  fullscreenBoardBtn: string;
  exitFullscreenBoardBtn: string;
  gradeLabels: Record<MoveQualityGrade, string>;
}

const CONTINUATION_COPY: Record<SupportedLanguage, ContinuationUiCopy> = {
  ar: {
    completeFromHereBtn: 'أكمل المباراة بالشرح',
    completeAfterTheoryBtn: 'أكمل المباراة الآن ضد المدرب مع شرح مكتوب',
    backToTheoryBtn: 'العودة لتسلسل الافتتاح',
    restartGameBtn: 'إعادة الإكمال',
    undoMoveBtn: 'تراجع',
    hintExplainBtn: 'اقترح نقلة بالشرح',
    switchSideBtn: 'تبديل اللون',
    modeBadge: 'إكمال المباراة بالشرح',
    coachThinking: 'المدرب Stockfish يفكر...',
    yourTurn: 'دورك لإكمال المباراة',
    coachLevelLabel: 'قوة المدرب',
    playingAsWhite: 'تلعب بالأبيض',
    playingAsBlack: 'تلعب بالأسود',
    liveCommentaryTitle: 'الشرح المكتوب للنقلة الحالية',
    emptyCommentaryHint:
      'العب نقلتك على الرقعة لإكمال المباراة؛ سيقوم المدرب بتقييم كل نقلة وشرحها بالكتابة فورياً.',
    hintCommentaryTitle: 'اقتراح المدرب المكتوب',
    hintCommentaryBody: (san, line, evalStr) =>
      `ينصح المدرب بالنقلة ${san} للحفاظ على المبادرة وبناء أفضل تكملة${line ? ` (${line})` : ''}. التقييم الحالي: ${evalStr}.`,
    gameHistoryTitle: 'سجل إكمال المباراة مع الشرح المكتوب',
    emptyHistoryNote: 'لم تُلعب نقلات إضافية بعد انتهاء الافتتاح حتى الآن.',
    gameOverTitle: 'انتهت المباراة المكتملة',
    playAgainBtn: 'إعادة إكمال نفس الافتتاح',
    nonStopShowBtn: 'استعراض الافتتاحية دون توقف',
    playbackSpeedLabel: 'السرعة',
    positionBreakdownTitle: 'الشرح الكتابي المفصل للوضعية الحالية',
    allPositionsGuideTitle: 'الدليل الكتابي الكامل لجميع وضعيات الافتتاحية',
    playbackStatusRunning: 'جاري استعراض الافتتاحية حتى نهايتها دون توقف...',
    playbackStatusCompleted: 'اكتمل استعراض الافتتاحية حتى نهايتها مع الشرح المفصل لكل وضعية.',
    fullscreenBoardBtn: 'تكبير الرقعة لملء الشاشة',
    exitFullscreenBoardBtn: 'تصغير من ملء الشاشة',
    gradeLabels: {
      best: 'نقلة ممتازة',
      good: 'نقلة جيدة',
      inaccuracy: 'عدم دقة',
      mistake: 'خطأ',
      coach: 'نقلة المدرب',
    },
  },
  en: {
    completeFromHereBtn: 'Complete Game + Notes',
    completeAfterTheoryBtn: 'Continue & Complete Game vs Coach',
    backToTheoryBtn: 'Back to Theory',
    restartGameBtn: 'Restart Match',
    undoMoveBtn: 'Undo',
    hintExplainBtn: 'Hint + Explain',
    switchSideBtn: 'Switch Side',
    modeBadge: 'Match Completion',
    coachThinking: 'Coach Stockfish thinking...',
    yourTurn: 'Your turn to continue',
    coachLevelLabel: 'Coach Elo',
    playingAsWhite: 'Playing White',
    playingAsBlack: 'Playing Black',
    liveCommentaryTitle: 'Written Move Commentary',
    emptyCommentaryHint:
      'Play a move on the board to complete the game after this opening — every move is graded and explained in writing.',
    hintCommentaryTitle: 'Written Coach Suggestion',
    hintCommentaryBody: (san, line, evalStr) =>
      `Recommended move is ${san}${line ? ` leading to (${line})` : ''}. Current evaluation: ${evalStr}.`,
    gameHistoryTitle: 'Completed Game Log & Written Explanations',
    emptyHistoryNote: 'No continuation moves played after the opening yet.',
    gameOverTitle: 'Completed Game Finished',
    playAgainBtn: 'Replay From This Opening',
    nonStopShowBtn: 'Play Full Opening Non-Stop',
    playbackSpeedLabel: 'Speed',
    positionBreakdownTitle: 'Detailed Written Position Explanation',
    allPositionsGuideTitle: 'Complete Written Guide for Every Opening Position',
    playbackStatusRunning: 'Playing opening sequence continuously to the end...',
    playbackStatusCompleted: 'Completed full opening showcase with written commentary for every position.',
    fullscreenBoardBtn: 'Fullscreen Board',
    exitFullscreenBoardBtn: 'Exit Fullscreen',
    gradeLabels: {
      best: 'Best Move',
      good: 'Good Move',
      inaccuracy: 'Inaccuracy',
      mistake: 'Mistake',
      coach: 'Coach Move',
    },
  },
  ru: {
    completeFromHereBtn: 'Доиграть партию',
    completeAfterTheoryBtn: 'Доиграть партию с тренером и комментариями',
    backToTheoryBtn: 'К теории дебюта',
    restartGameBtn: 'Начать заново',
    undoMoveBtn: 'Назад',
    hintExplainBtn: 'Подсказка + разбор',
    switchSideBtn: 'Сменить цвет',
    modeBadge: 'Доигрывание партии',
    coachThinking: 'Тренер Stockfish думает...',
    yourTurn: 'Ваш ход',
    coachLevelLabel: 'Сила тренера',
    playingAsWhite: 'Вы играете белыми',
    playingAsBlack: 'Вы играете чёрными',
    liveCommentaryTitle: 'Письменный разбор текущего хода',
    emptyCommentaryHint:
      'Сделайте ход на доске, чтобы доиграть партию после дебюта — каждый ход оценивается и объясняется текстом.',
    hintCommentaryTitle: 'Рекомендация тренера',
    hintCommentaryBody: (san, line, evalStr) =>
      `Рекомендуется ход ${san}${line ? ` (вариант: ${line})` : ''}. Оценка: ${evalStr}.`,
    gameHistoryTitle: 'Журнал доигранной партии с объяснениями',
    emptyHistoryNote: 'После дебюта ещё не сделано ни одного хода.',
    gameOverTitle: 'Партия завершена',
    playAgainBtn: 'Сыграть снова из этого дебюта',
    nonStopShowBtn: 'Полный показ без остановок',
    playbackSpeedLabel: 'Скорость',
    positionBreakdownTitle: 'Подробный письменный разбор текущей позиции',
    allPositionsGuideTitle: 'Полный письменный разбор всех позиций дебюта',
    playbackStatusRunning: 'Идёт непрерывный показ дебюта до самого конца...',
    playbackStatusCompleted: 'Полный показ дебюта завершён с подробным разбором каждой позиции.',
    fullscreenBoardBtn: 'На весь экран',
    exitFullscreenBoardBtn: 'Свернуть',
    gradeLabels: {
      best: 'Лучший ход',
      good: 'Хороший ход',
      inaccuracy: 'Неточность',
      mistake: 'Ошибка',
      coach: 'Ход тренера',
    },
  },
  zh: {
    completeFromHereBtn: '继续完成对局',
    completeAfterTheoryBtn: '继续与教练完成对局并附文字讲解',
    backToTheoryBtn: '返回开局讲解',
    restartGameBtn: '重新续弈',
    undoMoveBtn: '悔棋',
    hintExplainBtn: '着法提示与讲解',
    switchSideBtn: '交换黑白',
    modeBadge: '开局续弈讲解',
    coachThinking: 'Stockfish 教练思考中...',
    yourTurn: '轮到你继续下棋',
    coachLevelLabel: '教练等级分',
    playingAsWhite: '执白',
    playingAsBlack: '执黑',
    liveCommentaryTitle: '当前着法文字讲解',
    emptyCommentaryHint: '在棋盘上走子继续完成对局，每一步都会获得评分与详细文字讲解。',
    hintCommentaryTitle: '教练文字建议',
    hintCommentaryBody: (san, line, evalStr) =>
      `建议走 ${san}${line ? `（后续参考：${line}）` : ''}。当前评估：${evalStr}。`,
    gameHistoryTitle: '续弈着法与文字讲解记录',
    emptyHistoryNote: '开局主线之后尚未走子。',
    gameOverTitle: '对局已结束',
    playAgainBtn: '从当前开局重新续弈',
    nonStopShowBtn: '无间断完整演示',
    playbackSpeedLabel: '速度',
    positionBreakdownTitle: '当前局面详细文字解析',
    allPositionsGuideTitle: '开局所有局面逐招详细讲解',
    playbackStatusRunning: '正在连续演示开局直至最终局面…',
    playbackStatusCompleted: '已完成整套开局演示，并附带每步局面的详细文字讲解。',
    fullscreenBoardBtn: '全屏放大棋盘',
    exitFullscreenBoardBtn: '退出全屏',
    gradeLabels: {
      best: '最佳着法',
      good: '稳健着法',
      inaccuracy: '不精确',
      mistake: '失误',
      coach: '教练着法',
    },
  },
  fr: {
    completeFromHereBtn: 'Terminer la partie',
    completeAfterTheoryBtn: 'Continuer et finir la partie avec explications écrites',
    backToTheoryBtn: 'Retour à l’ouverture',
    restartGameBtn: 'Recommencer',
    undoMoveBtn: 'Annuler',
    hintExplainBtn: 'Conseil + explication',
    switchSideBtn: 'Changer de camp',
    modeBadge: 'Fin de partie guidée',
    coachThinking: 'Le coach Stockfish réfléchit...',
    yourTurn: 'À vous de jouer',
    coachLevelLabel: 'Niveau Elo',
    playingAsWhite: 'Vous jouez les Blancs',
    playingAsBlack: 'Vous jouez les Noirs',
    liveCommentaryTitle: 'Explication écrite du coup actuel',
    emptyCommentaryHint:
      'Jouez un coup sur l’échiquier pour poursuivre la partie ; chaque coup est évalué et commenté par écrit.',
    hintCommentaryTitle: 'Suggestion écrite du coach',
    hintCommentaryBody: (san, line, evalStr) =>
      `Le coach conseille ${san}${line ? ` (suite : ${line})` : ''}. Évaluation actuelle : ${evalStr}.`,
    gameHistoryTitle: 'Journal de fin de partie et commentaires écrits',
    emptyHistoryNote: 'Aucun coup supplémentaire joué après l’ouverture pour le moment.',
    gameOverTitle: 'Partie terminée',
    playAgainBtn: 'Rejouer depuis cette ouverture',
    nonStopShowBtn: 'Lecture complète sans arrêt',
    playbackSpeedLabel: 'Vitesse',
    positionBreakdownTitle: 'Explication écrite détaillée de la position',
    allPositionsGuideTitle: 'Guide écrit complet de toutes les positions',
    playbackStatusRunning: 'Lecture continue de l’ouverture jusqu’à la fin…',
    playbackStatusCompleted: 'Ouverture complète parcourue avec explication écrite de chaque position.',
    fullscreenBoardBtn: 'Agrandir en plein écran',
    exitFullscreenBoardBtn: 'Quitter le plein écran',
    gradeLabels: {
      best: 'Meilleur coup',
      good: 'Bon coup',
      inaccuracy: 'Imprécision',
      mistake: 'Erreur',
      coach: 'Coup du coach',
    },
  },
  pt: {
    completeFromHereBtn: 'Completar Partida + Notas',
    completeAfterTheoryBtn: 'Continuar e Completar Partida vs Treinador',
    backToTheoryBtn: 'Voltar à Teoria',
    restartGameBtn: 'Reiniciar Partida',
    undoMoveBtn: 'Desfazer',
    hintExplainBtn: 'Dica + Explicar',
    switchSideBtn: 'Trocar Lado',
    modeBadge: 'Conclusão da Partida',
    coachThinking: 'Treinador Stockfish pensando...',
    yourTurn: 'Sua vez de continuar',
    coachLevelLabel: 'Elo do Treinador',
    playingAsWhite: 'Jogando de Brancas',
    playingAsBlack: 'Jogando de Pretas',
    liveCommentaryTitle: 'Comentário Escrito do Lance',
    emptyCommentaryHint:
      'Faça um lance no tabuleiro para completar a partida após esta abertura — cada lance é avaliado e explicado por escrito.',
    hintCommentaryTitle: 'Sugestão Escrita do Treinador',
    hintCommentaryBody: (san, line, evalStr) =>
      `O lance recomendado é ${san}${line ? ` levando a (${line})` : ''}. Avaliação atual: ${evalStr}.`,
    gameHistoryTitle: 'Histórico da Partida e Explicações Escritas',
    emptyHistoryNote: 'Nenhum lance de continuação jogado após a abertura ainda.',
    gameOverTitle: 'Partida Concluída Finalizada',
    playAgainBtn: 'Jogar Novamente Desta Abertura',
    nonStopShowBtn: 'Reproduzir Abertura Completa Sem Pausas',
    playbackSpeedLabel: 'Velocidade',
    positionBreakdownTitle: 'Explicação Escrita Detalhada da Posição',
    allPositionsGuideTitle: 'Guia Escrito Completo de Todas as Posições',
    playbackStatusRunning: 'Reproduzindo a sequência da abertura até o fim...',
    playbackStatusCompleted: 'Apresentação completa da abertura concluída com comentários escritos.',
    fullscreenBoardBtn: 'Tabuleiro em Tela Cheia',
    exitFullscreenBoardBtn: 'Sair da Tela Cheia',
    gradeLabels: {
      best: 'Melhor Lance',
      good: 'Bom Lance',
      inaccuracy: 'Imprecisão',
      mistake: 'Erro',
      coach: 'Lance do Treinador',
    },
  },
  hi: {
    completeFromHereBtn: 'खेल पूरा करें + नोट्स',
    completeAfterTheoryBtn: 'कोच के खिलाफ खेल जारी रखें और पूरा करें',
    backToTheoryBtn: 'ओपनिंग सिद्धांत पर लौटें',
    restartGameBtn: 'मैच पुनः शुरू करें',
    undoMoveBtn: 'पूर्ववत करें',
    hintExplainBtn: 'संकेत + व्याख्या',
    switchSideBtn: 'पक्ष बदलें',
    modeBadge: 'मैच समापन',
    coachThinking: 'कोच Stockfish सोच रहा है...',
    yourTurn: 'आगे खेलने की आपकी बारी',
    coachLevelLabel: 'कोच रेटिंग',
    playingAsWhite: 'सफ़ेद मोहरों से खेल रहे हैं',
    playingAsBlack: 'काले मोहरों से खेल रहे हैं',
    liveCommentaryTitle: 'चाल की लिखित व्याख्या',
    emptyCommentaryHint:
      'इस ओपनिंग के बाद खेल पूरा करने के लिए बिसात पर चाल चलें — हर चाल का मूल्यांकन और लिखित व्याख्या मिलेगी।',
    hintCommentaryTitle: 'कोच का लिखित सुझाव',
    hintCommentaryBody: (san, line, evalStr) =>
      `अनुशंसित चाल ${san}${line ? ` (${line} की ओर)` : ''} है। वर्तमान मूल्यांकन: ${evalStr}।`,
    gameHistoryTitle: 'पूर्ण खेल लॉग और लिखित व्याख्याएँ',
    emptyHistoryNote: 'ओपनिंग के बाद अभी कोई अगली चाल नहीं खेली गई है।',
    gameOverTitle: 'पूर्ण खेल समाप्त',
    playAgainBtn: 'इसी ओपनिंग से फिर खेलें',
    nonStopShowBtn: 'पूरी ओपनिंग बिना रुके देखें',
    playbackSpeedLabel: 'गति',
    positionBreakdownTitle: 'वर्तमान स्थिति की विस्तृत लिखित व्याख्या',
    allPositionsGuideTitle: 'हर ओपनिंग स्थिति की पूरी लिखित मार्गदर्शिका',
    playbackStatusRunning: 'ओपनिंग अनुक्रम अंत तक लगातार चल रहा है...',
    playbackStatusCompleted: 'प्रत्येक स्थिति की लिखित व्याख्या के साथ पूर्ण ओपनिंग प्रदर्शन समाप्त।',
    fullscreenBoardBtn: 'पूर्ण स्क्रीन बिसात',
    exitFullscreenBoardBtn: 'पूर्ण स्क्रीन से बाहर',
    gradeLabels: {
      best: 'सर्वश्रेष्ठ चाल',
      good: 'अच्छी चाल',
      inaccuracy: 'असटीकता',
      mistake: 'गलती',
      coach: 'कोच की चाल',
    },
  },
  id: {
    completeFromHereBtn: 'Selesaikan Permainan + Catatan',
    completeAfterTheoryBtn: 'Lanjutkan & Selesaikan vs Pelatih',
    backToTheoryBtn: 'Kembali ke Teori',
    restartGameBtn: 'Mulai Ulang Laga',
    undoMoveBtn: 'Urungkan',
    hintExplainBtn: 'Petunjuk + Penjelasan',
    switchSideBtn: 'Tukar Sisi',
    modeBadge: 'Penyelesaian Laga',
    coachThinking: 'Pelatih Stockfish berpikir...',
    yourTurn: 'Giliran Anda melanjutkan',
    coachLevelLabel: 'Elo Pelatih',
    playingAsWhite: 'Bermain Putih',
    playingAsBlack: 'Bermain Hitam',
    liveCommentaryTitle: 'Komentar Tertulis Langkah',
    emptyCommentaryHint:
      'Mainkan langkah di papan untuk menyelesaikan partai setelah pembukaan ini — setiap langkah dinilai dan dijelaskan secara tertulis.',
    hintCommentaryTitle: 'Saran Tertulis Pelatih',
    hintCommentaryBody: (san, line, evalStr) =>
      `Langkah yang disarankan adalah ${san}${line ? ` menuju (${line})` : ''}. Evaluasi saat ini: ${evalStr}.`,
    gameHistoryTitle: 'Catatan Laga & Penjelasan Tertulis',
    emptyHistoryNote: 'Belum ada langkah lanjutan yang dimainkan setelah pembukaan.',
    gameOverTitle: 'Permainan Lanjutan Selesai',
    playAgainBtn: 'Putar Ulang Dari Pembukaan Ini',
    nonStopShowBtn: 'Putar Pembukaan Penuh Tanpa Henti',
    playbackSpeedLabel: 'Kecepatan',
    positionBreakdownTitle: 'Penjelasan Posisi Tertulis Terperinci',
    allPositionsGuideTitle: 'Panduan Tertulis Lengkap Setiap Posisi',
    playbackStatusRunning: 'Memutar urutan pembukaan secara terus-menerus hingga selesai...',
    playbackStatusCompleted: 'Selesai menampilkan seluruh pembukaan beserta komentar tertulis.',
    fullscreenBoardBtn: 'Papan Layar Penuh',
    exitFullscreenBoardBtn: 'Keluar Layar Penuh',
    gradeLabels: {
      best: 'Langkah Terbaik',
      good: 'Langkah Bagus',
      inaccuracy: 'Kurang Akurat',
      mistake: 'Kesalahan',
      coach: 'Langkah Pelatih',
    },
  },
  es: {
    completeFromHereBtn: 'Completar Partida + Notas',
    completeAfterTheoryBtn: 'Continuar y Completar Partida vs Entrenador',
    backToTheoryBtn: 'Volver a la Teoría',
    restartGameBtn: 'Reiniciar Partida',
    undoMoveBtn: 'Deshacer',
    hintExplainBtn: 'Pista + Explicar',
    switchSideBtn: 'Cambiar Bando',
    modeBadge: 'Completar Partida',
    coachThinking: 'Entrenador Stockfish pensando...',
    yourTurn: 'Tu turno para continuar',
    coachLevelLabel: 'Elo del Entrenador',
    playingAsWhite: 'Jugando con Blancas',
    playingAsBlack: 'Jugando con Negras',
    liveCommentaryTitle: 'Comentario Escrito de la Jugada',
    emptyCommentaryHint:
      'Juega un movimiento en el tablero para completar la partida tras esta apertura — cada jugada se evalúa y explica por escrito.',
    hintCommentaryTitle: 'Sugerencia Escrita del Entrenador',
    hintCommentaryBody: (san, line, evalStr) =>
      `La jugada recomendada es ${san}${line ? ` llevando a (${line})` : ''}. Evaluación actual: ${evalStr}.`,
    gameHistoryTitle: 'Registro de Partida y Explicaciones Escritas',
    emptyHistoryNote: 'Aún no se han jugado movimientos de continuación tras la apertura.',
    gameOverTitle: 'Partida Completada Finalizada',
    playAgainBtn: 'Repetir Desde Esta Apertura',
    nonStopShowBtn: 'Reproducir Apertura Completa Sin Pausas',
    playbackSpeedLabel: 'Velocidad',
    positionBreakdownTitle: 'Explicación Escrita Detallada de la Posición',
    allPositionsGuideTitle: 'Guía Escrita Completa de Cada Posición',
    playbackStatusRunning: 'Reproduciendo la secuencia de apertura de forma continua...',
    playbackStatusCompleted: 'Presentación completa de la apertura finalizada con comentarios escritos.',
    fullscreenBoardBtn: 'Tablero a Pantalla Completa',
    exitFullscreenBoardBtn: 'Salir de Pantalla Completa',
    gradeLabels: {
      best: 'Mejor Jugada',
      good: 'Buena Jugada',
      inaccuracy: 'Imprecisión',
      mistake: 'Error',
      coach: 'Jugada del Entrenador',
    },
  },
  tr: {
    completeFromHereBtn: 'Oyunu Tamamla + Notlar',
    completeAfterTheoryBtn: 'Antrenöre Karşı Oyunu Sürdür ve Tamamla',
    backToTheoryBtn: 'Teoriye Dön',
    restartGameBtn: 'Maçı Yeniden Başlat',
    undoMoveBtn: 'Geri Al',
    hintExplainBtn: 'İpucu + Açıklama',
    switchSideBtn: 'Taraf Değiştir',
    modeBadge: 'Maç Tamamlama',
    coachThinking: 'Stockfish Antrenör düşünüyor...',
    yourTurn: 'Devam etme sırası sizde',
    coachLevelLabel: 'Antrenör Elo',
    playingAsWhite: 'Beyaz ile Oynuyorsunuz',
    playingAsBlack: 'Siyah ile Oynuyorsunuz',
    liveCommentaryTitle: 'Yazılı Hamle Yorumu',
    emptyCommentaryHint:
      'Bu açılıştan sonra oyunu tamamlamak için tahtada bir hamle yapın — her hamle puanlanır ve yazılı olarak açıklanır.',
    hintCommentaryTitle: 'Yazılı Antrenör Önerisi',
    hintCommentaryBody: (san, line, evalStr) =>
      `Önerilen hamle ${san}${line ? ` (${line} devam yoluna gider)` : ''}. Güncel değerlendirme: ${evalStr}.`,
    gameHistoryTitle: 'Tamamlanan Oyun Kaydı ve Yazılı Açıklamalar',
    emptyHistoryNote: 'Açılıştan sonra henüz devam hamlesi oynanmadı.',
    gameOverTitle: 'Tamamlanan Oyun Bitti',
    playAgainBtn: 'Bu Açılıştan Tekrar Oyna',
    nonStopShowBtn: 'Tam Açılışı Kesintisiz Oynat',
    playbackSpeedLabel: 'Hız',
    positionBreakdownTitle: 'Ayrıntılı Yazılı Konum Açıklaması',
    allPositionsGuideTitle: 'Her Açılış Konumu İçin Eksiksiz Yazılı Rehber',
    playbackStatusRunning: 'Açılış dizisi sonuna kadar kesintisiz oynatılıyor...',
    playbackStatusCompleted: 'Her konum için yazılı yorumlarla tam açılış gösterimi tamamlandı.',
    fullscreenBoardBtn: 'Tam Ekran Tahta',
    exitFullscreenBoardBtn: 'Tam Ekrandan Çık',
    gradeLabels: {
      best: 'En İyi Hamle',
      good: 'İyi Hamle',
      inaccuracy: 'Hafif Hata',
      mistake: 'Hata',
      coach: 'Antrenör Hamlesi',
    },
  },
  de: {
    completeFromHereBtn: 'Partie zu Ende spielen + Notizen',
    completeAfterTheoryBtn: 'Partie gegen Trainer fortsetzen & beenden',
    backToTheoryBtn: 'Zurück zur Theorie',
    restartGameBtn: 'Partie neu starten',
    undoMoveBtn: 'Rückgängig',
    hintExplainBtn: 'Hinweis + Erklärung',
    switchSideBtn: 'Seite wechseln',
    modeBadge: 'Partieabschluss',
    coachThinking: 'Trainer Stockfish überlegt...',
    yourTurn: 'Du bist am Zug',
    coachLevelLabel: 'Trainer-Elo',
    playingAsWhite: 'Spielst Weiß',
    playingAsBlack: 'Spielst Schwarz',
    liveCommentaryTitle: 'Schriftlicher Zugkommentar',
    emptyCommentaryHint:
      'Spiele einen Zug auf dem Brett, um die Partie nach dieser Eröffnung fortzusetzen — jeder Zug wird bewertet und schriftlich erklärt.',
    hintCommentaryTitle: 'Schriftlicher Trainer-Vorschlag',
    hintCommentaryBody: (san, line, evalStr) =>
      `Empfohlener Zug ist ${san}${line ? ` in Richtung (${line})` : ''}. Aktuelle Bewertung: ${evalStr}.`,
    gameHistoryTitle: 'Partieverlauf & schriftliche Erklärungen',
    emptyHistoryNote: 'Nach der Eröffnung wurden noch keine Züge gespielt.',
    gameOverTitle: 'Abgeschlossene Partie beendet',
    playAgainBtn: 'Ab dieser Eröffnung erneut spielen',
    nonStopShowBtn: 'Gesamte Eröffnung ohne Pause abspielen',
    playbackSpeedLabel: 'Tempo',
    positionBreakdownTitle: 'Detaillierte schriftliche Stellungsanalyse',
    allPositionsGuideTitle: 'Vollständiger schriftlicher Leitfaden für alle Stellungen',
    playbackStatusRunning: 'Eröffnungssequenz wird durchgehend bis zum Ende abgespielt...',
    playbackStatusCompleted: 'Vollständige Eröffnungsshow mit schriftlichen Kommentaren abgeschlossen.',
    fullscreenBoardBtn: 'Vollbild-Brett',
    exitFullscreenBoardBtn: 'Vollbild beenden',
    gradeLabels: {
      best: 'Bester Zug',
      good: 'Guter Zug',
      inaccuracy: 'Ungenauigkeit',
      mistake: 'Fehler',
      coach: 'Trainer-Zug',
    },
  },
  it: {
    completeFromHereBtn: 'Completa Partita + Note',
    completeAfterTheoryBtn: 'Continua e Completa Partita vs Coach',
    backToTheoryBtn: 'Torna alla Teoria',
    restartGameBtn: 'Ricomincia Partita',
    undoMoveBtn: 'Annulla',
    hintExplainBtn: 'Suggerimento + Spiegazione',
    switchSideBtn: 'Cambia Colore',
    modeBadge: 'Completamento Partita',
    coachThinking: 'Il Coach Stockfish sta pensando...',
    yourTurn: 'Tocca a te continuare',
    coachLevelLabel: 'Elo Coach',
    playingAsWhite: 'Giochi con il Bianco',
    playingAsBlack: 'Giochi con il Nero',
    liveCommentaryTitle: 'Commento Scritto alla Mossa',
    emptyCommentaryHint:
      'Gioca una mossa sulla scacchiera per completare la partita dopo questa apertura — ogni mossa viene valutata e spiegata per iscritto.',
    hintCommentaryTitle: 'Suggerimento Scritto del Coach',
    hintCommentaryBody: (san, line, evalStr) =>
      `La mossa consigliata è ${san}${line ? ` che porta a (${line})` : ''}. Valutazione attuale: ${evalStr}.`,
    gameHistoryTitle: 'Cronologia Partita e Spiegazioni Scritte',
    emptyHistoryNote: 'Nessuna mossa di continuazione giocata dopo l’apertura.',
    gameOverTitle: 'Partita Completata Terminata',
    playAgainBtn: 'Rigioca da Questa Apertura',
    nonStopShowBtn: 'Riproduci Apertura Completa Senza Pause',
    playbackSpeedLabel: 'Velocità',
    positionBreakdownTitle: 'Spiegazione Scritta Dettagliata della Posizione',
    allPositionsGuideTitle: 'Guida Scritta Completa per Ogni Posizione',
    playbackStatusRunning: 'Riproduzione continua della sequenza di apertura fino alla fine...',
    playbackStatusCompleted: 'Presentazione completa dell’apertura conclusa con commenti scritti.',
    fullscreenBoardBtn: 'Scacchiera a Schermo Intero',
    exitFullscreenBoardBtn: 'Esci da Schermo Intero',
    gradeLabels: {
      best: 'Mossa Migliore',
      good: 'Buona Mossa',
      inaccuracy: 'Imprecisione',
      mistake: 'Errore',
      coach: 'Mossa del Coach',
    },
  },
  fa: {
    completeFromHereBtn: 'تکمیل بازی با شرح',
    completeAfterTheoryBtn: 'ادامه و تکمیل بازی مقابل مربی با شرح نوشتاری',
    backToTheoryBtn: 'بازگشت به تئوری گشایش',
    restartGameBtn: 'شروع مجدد ادامه',
    undoMoveBtn: 'بازگشت حرکت',
    hintExplainBtn: 'پیشنهاد + شرح حرکت',
    switchSideBtn: 'تغییر رنگ',
    modeBadge: 'تکمیل بازی با شرح',
    coachThinking: 'مربی Stockfish در حال فکر کردن...',
    yourTurn: 'نوبت شما برای ادامه بازی',
    coachLevelLabel: 'قدرت مربی',
    playingAsWhite: 'با مهره سفید بازی می‌کنید',
    playingAsBlack: 'با مهره سیاه بازی می‌کنید',
    liveCommentaryTitle: 'شرح نوشتاری حرکت فعلی',
    emptyCommentaryHint:
      'برای تکمیل بازی پس از این گشایش، حرکت خود را روی صفحه انجام دهید؛ هر حرکت فوراً ارزیابی و به صورت نوشتاری شرح داده می‌شود.',
    hintCommentaryTitle: 'پیشنهاد نوشتاری مربی',
    hintCommentaryBody: (san, line, evalStr) =>
      `مربی حرکت ${san} را برای حفظ برتری پیشنهاد می‌کند${line ? ` (${line})` : ''}. ارزیابی فعلی: ${evalStr}.`,
    gameHistoryTitle: 'گزارش تکمیل بازی با شرح نوشتاری',
    emptyHistoryNote: 'هنوز حرکتی پس از پایان تئوری گشایش انجام نشده است.',
    gameOverTitle: 'بازی تکمیل‌شده به پایان رسید',
    playAgainBtn: 'بازی دوباره از همین گشایش',
    nonStopShowBtn: 'نمایش پیوسته کل گشایش',
    playbackSpeedLabel: 'سرعت',
    positionBreakdownTitle: 'شرح نوشتاری دقیق وضعیت فعلی',
    allPositionsGuideTitle: 'راهنمای کامل نوشتاری تمام وضعیت‌های گشایش',
    playbackStatusRunning: 'در حال نمایش پیوسته گشایش تا پایان...',
    playbackStatusCompleted: 'نمایش کامل گشایش به همراه شرح دقیق هر وضعیت به پایان رسید.',
    fullscreenBoardBtn: 'بزرگ‌نمایی تمام‌صفحه',
    exitFullscreenBoardBtn: 'خروج از تمام‌صفحه',
    gradeLabels: {
      best: 'بهترین حرکت',
      good: 'حرکت خوب',
      inaccuracy: 'بی‌دقتی',
      mistake: 'اشتباه',
      coach: 'حرکت مربی',
    },
  },
};

function resolveGameOverKey(chess: Chess): GameOverKey | null {
  if (!chess.isGameOver()) return null;
  if (chess.isCheckmate()) {
    return chess.turn() === 'w' ? 'checkmate_black' : 'checkmate_white';
  }
  if (chess.isStalemate()) return 'stalemate';
  if (chess.isThreefoldRepetition()) return 'threefold';
  if (chess.isInsufficientMaterial()) return 'insufficient';
  return 'draw';
}

function getDepthForElo(elo: number): number {
  if (elo <= 1000) return 5;
  if (elo <= 1400) return 8;
  if (elo <= 1800) return 11;
  return 14;
}

function gradeBadgeClasses(grade: MoveQualityGrade): string {
  switch (grade) {
    case 'best':
      return 'bg-emerald-500/20 text-emerald-200 border-emerald-400/60';
    case 'good':
      return 'bg-cyan-500/20 text-cyan-200 border-cyan-400/55';
    case 'inaccuracy':
      return 'bg-amber-500/20 text-amber-200 border-amber-400/60';
    case 'mistake':
      return 'bg-rose-500/20 text-rose-200 border-rose-400/60';
    case 'coach':
      return 'bg-indigo-500/20 text-indigo-200 border-indigo-400/55';
  }
}

export const ChessOpeningsPanel: React.FC = () => {
  const { language, t } = useLanguage();
  const cCopy = CONTINUATION_COPY[language] ?? CONTINUATION_COPY.ar;

  const [categoryFilter, setCategoryFilter] = useState<CategoryFilter>('all');
  const filteredOpenings = useMemo(() => {
    if (categoryFilter === 'all') return CHESS_OPENINGS;
    return CHESS_OPENINGS.filter((op) => op.category === categoryFilter);
  }, [categoryFilter]);

  const [selectedOpeningId, setSelectedOpeningId] = useState<string>(CHESS_OPENINGS[0].id);

  const activeOpening: ChessOpeningDefinition = useMemo(() => {
    return (
      filteredOpenings.find((op) => op.id === selectedOpeningId) ??
      filteredOpenings[0] ??
      CHESS_OPENINGS[0]
    );
  }, [filteredOpenings, selectedOpeningId]);

  const timeline = useMemo(() => buildOpeningTimeline(activeOpening.moves), [activeOpening.moves]);

  // Theory mode state
  const [practiceMode, setPracticeMode] = useState<PanelPracticeMode>('theory');
  const [stepIndex, setStepIndex] = useState<number>(0);
  const [orientation, setOrientation] = useState<BoardOrientation>(
    activeOpening.preferredSide === 'b' ? 'black' : 'white'
  );
  const [showNextArrow, setShowNextArrow] = useState<boolean>(false);
  const [isAutoPlaying, setIsAutoPlaying] = useState<boolean>(false);
  const [autoPlayCompleted, setAutoPlayCompleted] = useState<boolean>(false);
  const [playbackSpeedMs, setPlaybackSpeedMs] = useState<number>(1750);
  const [isFullscreenBoard, setIsFullscreenBoard, toggleFullscreenBoard] =
    usePersistedBoardFullscreen('openings');
  const [showMobileNotes, setShowMobileNotes] = useState<boolean>(false);
  const [interactiveWarning, setInteractiveWarning] = useState<{
    playedSan: string;
    expectedSan: string;
  } | null>(null);

  useFullscreenBodyScrollLock(isFullscreenBoard);
  const guideContainerRef = useRef<HTMLDivElement | null>(null);

  // Match continuation state (complete the game from the opening with written commentary)
  const contChessRef = useRef<Chess>(new Chess());
  const contSessionRef = useRef<number>(1);
  const contTimerRef = useRef<ReturnType<typeof globalThis.setTimeout> | null>(null);

  const [contFen, setContFen] = useState<string>(() => contChessRef.current.fen());
  const [contStartFen, setContStartFen] = useState<string>(() => contChessRef.current.fen());
  const [contStartPly, setContStartPly] = useState<number>(0);
  const [contLastMove, setContLastMove] = useState<{ from: string; to: string } | null>(null);
  const [playerSide, setPlayerSide] = useState<'w' | 'b'>(activeOpening.preferredSide);
  const [coachElo, setCoachElo] = useState<number>(1400);
  const [isCoachThinking, setIsCoachThinking] = useState<boolean>(false);
  const [contLog, setContLog] = useState<OpeningGameMoveLogEntry[]>([]);
  const [contGameOverKey, setContGameOverKey] = useState<GameOverKey | null>(null);
  const [showCoachHintNote, setShowCoachHintNote] = useState<boolean>(false);

  const [evalResult, setEvalResult] = useState<StockfishAnalysisResult | null>(null);
  const evalSeqRef = useRef<number>(0);

  const clearCoachTimer = useCallback(() => {
    if (contTimerRef.current !== null) {
      globalThis.clearTimeout(contTimerRef.current);
      contTimerRef.current = null;
    }
  }, []);

  useEffect(() => {
    return () => {
      contSessionRef.current += 1;
      clearCoachTimer();
    };
  }, [clearCoachTimer]);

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

  const currentStep = timeline[Math.min(stepIndex, timeline.length - 1)] ?? timeline[0];
  const openingCopy = resolveLocalized(activeOpening.localized, language);

  const activeBoardFen = practiceMode === 'continueGame' ? contFen : currentStep.fen;

  const selectOpening = useCallback(
    (opening: ChessOpeningDefinition) => {
      contSessionRef.current += 1;
      clearCoachTimer();
      setIsCoachThinking(false);
      setPracticeMode('theory');
      setSelectedOpeningId(opening.id);
      setStepIndex(0);
      setOrientation(opening.preferredSide === 'b' ? 'black' : 'white');
      setPlayerSide(opening.preferredSide);
      setIsAutoPlaying(false);
      setAutoPlayCompleted(false);
      setInteractiveWarning(null);
      setContLog([]);
      setContGameOverKey(null);
      setShowCoachHintNote(false);
      setShowNextArrow(false);
    },
    [clearCoachTimer]
  );

  // Lightweight local Stockfish eval for the active position (runs during playback too at fast depth)
  useEffect(() => {
    if (practiceMode === 'continueGame' && isCoachThinking) return;
    const seq = ++evalSeqRef.current;
    const targetDepth = practiceMode === 'theory' && isAutoPlaying ? 6 : 9;
    const timer = globalThis.setTimeout(async () => {
      try {
        const res = await localStockfishEngine.analyze(
          activeBoardFen,
          targetDepth,
          2,
          coachElo,
          false
        );
        if (evalSeqRef.current === seq) {
          setEvalResult(res);
        }
      } catch {
        // Ignore transient evaluation errors
      }
    }, practiceMode === 'theory' && isAutoPlaying ? 40 : 100);
    return () => globalThis.clearTimeout(timer);
  }, [activeBoardFen, coachElo, isAutoPlaying, isCoachThinking, practiceMode]);

  // Continuous uninterrupted interval playback through all opening moves until the end
  useEffect(() => {
    if (practiceMode !== 'theory' || !isAutoPlaying) return;
    if (timeline.length <= 1) {
      setIsAutoPlaying(false);
      return;
    }

    const timer = globalThis.setInterval(() => {
      setInteractiveWarning(null);
      setStepIndex((prev) => Math.min(timeline.length - 1, prev + 1));
      try {
        playMoveTapSound(false);
      } catch {
        // ignore audio context errors during auto-play
      }
    }, playbackSpeedMs);

    return () => globalThis.clearInterval(timer);
  }, [isAutoPlaying, playbackSpeedMs, practiceMode, timeline.length]);

  useEffect(() => {
    if (isAutoPlaying && timeline.length > 1 && stepIndex >= timeline.length - 1) {
      setIsAutoPlaying(false);
      setAutoPlayCompleted(true);
    }
  }, [isAutoPlaying, stepIndex, timeline.length]);

  // Keep active position explanation card visible inside its scroll box
  useEffect(() => {
    const container = guideContainerRef.current;
    if (!container) return;
    const activeEl = container.querySelector<HTMLElement>(`[data-ply="${stepIndex}"]`);
    if (activeEl) {
      const targetTop = Math.max(0, activeEl.offsetTop - container.offsetTop - 12);
      container.scrollTo({ top: targetTop, behavior: 'smooth' });
    }
  }, [stepIndex]);

  const startNonStopOpeningShowcase = useCallback(() => {
    unlockAudioContext();
    contSessionRef.current += 1;
    clearCoachTimer();
    setIsCoachThinking(false);
    setPracticeMode('theory');
    setInteractiveWarning(null);
    setAutoPlayCompleted(false);
    setStepIndex((prev) => (prev >= timeline.length - 1 ? 0 : prev));
    setIsAutoPlaying(true);
  }, [clearCoachTimer, timeline.length]);

  const formatMoveLabel = useCallback((ply: number, san: string): string => {
    const moveNumber = Math.ceil(ply / 2);
    const isWhite = ply % 2 === 1;
    return `${moveNumber}${isWhite ? '.' : '...'} ${san}`;
  }, []);

  const triggerCoachReply = useCallback(
    (targetFen: string, sessionId: number, currentPlyCount: number, eloTarget: number) => {
      clearCoachTimer();
      setIsCoachThinking(true);
      setShowCoachHintNote(false);

      contTimerRef.current = globalThis.setTimeout(async () => {
        if (contSessionRef.current !== sessionId) return;
        try {
          const depth = getDepthForElo(eloTarget);
          const preRes = await localStockfishEngine.analyze(
            targetFen,
            depth,
            3,
            eloTarget,
            false
          );
          if (contSessionRef.current !== sessionId) return;

          let chosenUci = preRes.bestMove;
          if (eloTarget <= 1000 && preRes.lines && preRes.lines.length >= 2) {
            if (Math.random() < 0.45 && preRes.lines[1]?.pvUci[0]) {
              chosenUci = preRes.lines[1].pvUci[0];
            }
          }

          if (!chosenUci || chosenUci === '(none)' || chosenUci.length < 4) {
            setContGameOverKey(resolveGameOverKey(contChessRef.current));
            setEvalResult(preRes);
            return;
          }

          const game = contChessRef.current;
          const from = chosenUci.slice(0, 2);
          const to = chosenUci.slice(2, 4);
          const promotion = chosenUci.length > 4 ? chosenUci[4] : undefined;
          const move = game.move({ from, to, promotion });
          if (!move) {
            setContGameOverKey(resolveGameOverKey(game));
            return;
          }

          const afterFen = game.fen();
          setContFen(afterFen);
          setContLastMove({ from: move.from, to: move.to });
          playMoveTapSound(Boolean(move.captured));

          const overKey = resolveGameOverKey(game);
          setContGameOverKey(overKey);

          let postRes: StockfishAnalysisResult | null = null;
          if (!overKey) {
            try {
              postRes = await localStockfishEngine.analyze(
                afterFen,
                Math.max(8, Math.min(11, depth)),
                2,
                eloTarget,
                false
              );
            } catch {
              postRes = null;
            }
          }
          if (contSessionRef.current !== sessionId) return;
          if (postRes) {
            setEvalResult(postRes);
          }

          const ply = currentPlyCount + 1;
          const explanation = buildWrittenMoveExplanation({
            language,
            move,
            isCoachMove: true,
            grade: 'coach',
            preEval: preRes,
            postEval: postRes ?? preRes,
            isCheck: game.isCheck(),
            isCheckmate: game.isCheckmate(),
            isStalemate: game.isStalemate(),
            isDraw: game.isDraw(),
          });

          const entry: OpeningGameMoveLogEntry = {
            id: `${sessionId}-${ply}-${move.san}`,
            ply,
            moveLabel: formatMoveLabel(ply, move.san),
            san: move.san,
            uci: `${move.from}${move.to}${move.promotion ?? ''}`,
            side: move.color,
            isCoachMove: true,
            grade: 'coach',
            evalLabel: (postRes ?? preRes).evaluationLabel,
            explanation,
            recommendedLine: (postRes ?? preRes).lines?.[0]?.pvSan?.slice(0, 4) ?? [],
          };
          setContLog((prev) => [entry, ...prev]);
        } catch {
          // keep playable on transient error
        } finally {
          if (contSessionRef.current === sessionId) {
            setIsCoachThinking(false);
          }
        }
      }, 260);
    },
    [clearCoachTimer, formatMoveLabel, language]
  );

  const startContinuationFromStep = useCallback(
    (startFen: string, startPly: number, preferred: 'w' | 'b', lastFrom?: string | null, lastTo?: string | null) => {
      unlockAudioContext();
      clearCoachTimer();
      const nextSession = ++contSessionRef.current;

      const freshGame = new Chess(startFen);
      contChessRef.current = freshGame;

      setIsAutoPlaying(false);
      setInteractiveWarning(null);
      setShowNextArrow(false);
      setShowCoachHintNote(false);
      setPracticeMode('continueGame');
      setContStartFen(startFen);
      setContStartPly(startPly);
      setContFen(startFen);
      setContLastMove(lastFrom && lastTo ? { from: lastFrom, to: lastTo } : null);
      setPlayerSide(preferred);
      setOrientation(preferred === 'b' ? 'black' : 'white');
      setContLog([]);
      setContGameOverKey(resolveGameOverKey(freshGame));
      setIsCoachThinking(false);

      if (!freshGame.isGameOver() && freshGame.turn() !== preferred) {
        triggerCoachReply(startFen, nextSession, startPly, coachElo);
      }
    },
    [clearCoachTimer, coachElo, triggerCoachReply]
  );

  const handleResetTheory = () => {
    setIsAutoPlaying(false);
    setInteractiveWarning(null);
    setStepIndex(0);
  };

  const handlePrevTheory = () => {
    setIsAutoPlaying(false);
    setInteractiveWarning(null);
    setStepIndex((prev) => Math.max(0, prev - 1));
  };

  const handleNextTheory = () => {
    unlockAudioContext();
    setIsAutoPlaying(false);
    setInteractiveWarning(null);
    if (stepIndex < timeline.length - 1) {
      setStepIndex((prev) => prev + 1);
      playMoveTapSound(false);
    }
  };

  const handleTheoryMoveAttempt = (from: string, to: string, promotion?: string): boolean => {
    if (stepIndex >= timeline.length - 1 || !currentStep.nextExpected) return false;
    unlockAudioContext();
    setIsAutoPlaying(false);

    const chess = new Chess(currentStep.fen);
    let move;
    try {
      move = chess.move({ from, to, promotion });
    } catch {
      return false;
    }
    if (!move) return false;

    const expected = currentStep.nextExpected;
    if (
      move.san === expected.san ||
      (move.from === expected.from && move.to === expected.to)
    ) {
      setInteractiveWarning(null);
      setStepIndex((prev) => Math.min(timeline.length - 1, prev + 1));
      playMoveTapSound(Boolean(move.captured));
      return true;
    }

    setInteractiveWarning({
      playedSan: move.san,
      expectedSan: expected.san,
    });
    return false;
  };

  const handleContinuationMoveAttempt = (from: string, to: string, promotion?: string): boolean => {
    if (isCoachThinking || contGameOverKey) return false;
    const game = contChessRef.current;
    if (game.turn() !== playerSide) return false;

    unlockAudioContext();
    let move;
    try {
      move = game.move({ from, to, promotion });
    } catch {
      return false;
    }
    if (!move) return false;

    const sessionId = contSessionRef.current;
    const afterFen = game.fen();
    const uci = `${move.from}${move.to}${move.promotion ?? ''}`;
    const moverSide = move.color;
    const ply = contStartPly + game.history().length;
    const isCheck = game.isCheck();
    const isCheckmate = game.isCheckmate();
    const isStalemate = game.isStalemate();
    const isDraw = game.isDraw();
    const overKey = resolveGameOverKey(game);
    const preEvalSnapshot = evalResult?.fen === contFen ? evalResult : null;

    setContFen(afterFen);
    setContLastMove({ from: move.from, to: move.to });
    setShowNextArrow(false);
    setShowCoachHintNote(false);
    playMoveTapSound(Boolean(move.captured));
    setContGameOverKey(overKey);

    void (async () => {
      let postEval: StockfishAnalysisResult | null = null;
      if (!overKey) {
        try {
          postEval = await localStockfishEngine.analyze(afterFen, 9, 2, coachElo, false);
        } catch {
          postEval = null;
        }
      }
      if (contSessionRef.current !== sessionId) return;
      if (postEval) {
        setEvalResult(postEval);
      }

      const grade = evaluateMoveGrade(moverSide, uci, preEvalSnapshot, postEval, false);
      const explanation = buildWrittenMoveExplanation({
        language,
        move,
        isCoachMove: false,
        grade,
        preEval: preEvalSnapshot,
        postEval: postEval ?? preEvalSnapshot,
        isCheck,
        isCheckmate,
        isStalemate,
        isDraw,
      });

      const entry: OpeningGameMoveLogEntry = {
        id: `${sessionId}-${ply}-${move.san}`,
        ply,
        moveLabel: formatMoveLabel(ply, move.san),
        san: move.san,
        uci,
        side: moverSide,
        isCoachMove: false,
        grade,
        evalLabel: (postEval ?? preEvalSnapshot)?.evaluationLabel ?? '0.00',
        explanation,
        recommendedLine: (postEval ?? preEvalSnapshot)?.lines?.[0]?.pvSan?.slice(0, 4) ?? [],
      };
      setContLog((prev) => [entry, ...prev]);

      if (!overKey) {
        triggerCoachReply(afterFen, sessionId, ply, coachElo);
      }
    })();

    return true;
  };

  const handleUndoContinuation = () => {
    clearCoachTimer();
    const nextSession = ++contSessionRef.current;
    void nextSession;
    setIsCoachThinking(false);
    setShowCoachHintNote(false);
    setShowNextArrow(false);

    const game = contChessRef.current;
    if (game.history().length === 0) return;

    let poppedCount = 0;
    const lastUndone = game.undo();
    if (lastUndone) poppedCount++;
    while (game.turn() !== playerSide && game.history().length > 0) {
      if (game.undo()) poppedCount++;
      else break;
    }

    setContFen(game.fen());
    setContLastMove(null);
    setContGameOverKey(resolveGameOverKey(game));
    if (poppedCount > 0) {
      setContLog((prev) => prev.slice(poppedCount));
    }
  };

  const handleSwitchPlayerSide = () => {
    const nextSide: 'w' | 'b' = playerSide === 'w' ? 'b' : 'w';
    setPlayerSide(nextSide);
    setOrientation(nextSide === 'b' ? 'black' : 'white');
    setShowCoachHintNote(false);
    setShowNextArrow(false);

    const game = contChessRef.current;
    if (!game.isGameOver() && game.turn() !== nextSide) {
      const nextSession = ++contSessionRef.current;
      const currentPly = contStartPly + game.history().length;
      triggerCoachReply(game.fen(), nextSession, currentPly, coachElo);
    }
  };

  const handleToggleHintInContinuation = () => {
    setShowNextArrow((v) => !v);
    setShowCoachHintNote((v) => !v);
  };

  const boardArrow = useMemo(() => {
    if (!showNextArrow) return null;
    if (practiceMode === 'theory') {
      if (!currentStep.nextExpected) return null;
      return {
        from: currentStep.nextExpected.from,
        to: currentStep.nextExpected.to,
        color: '#06B6D4',
      };
    }
    if (evalResult?.bestMove && evalResult.bestMove !== '(none)' && evalResult.bestMove.length >= 4) {
      return {
        from: evalResult.bestMove.slice(0, 2),
        to: evalResult.bestMove.slice(2, 4),
        color: '#10B981',
      };
    }
    return null;
  }, [currentStep.nextExpected, evalResult?.bestMove, practiceMode, showNextArrow]);

  const activeMoveLabel = useMemo(() => {
    if (stepIndex === 0 || !currentStep.san) return null;
    const moveNumber = Math.ceil(stepIndex / 2);
    const isWhiteMove = stepIndex % 2 === 1;
    return `${moveNumber}${isWhiteMove ? '.' : '...'} ${currentStep.san}`;
  }, [currentStep.san, stepIndex]);

  const detailedTimelineNotes = useMemo(
    () =>
      timeline.map((step) =>
        buildDetailedOpeningPositionExplanation({
          language,
          openingName: openingCopy.name,
          openingSummary: openingCopy.summary,
          whitePlan: openingCopy.whitePlan,
          blackPlan: openingCopy.blackPlan,
          ply: step.ply,
          totalPlies: activeOpening.moves.length,
          fen: step.fen,
          moveSan: step.san,
          fromSquare: step.from,
          toSquare: step.to,
          theoryNote: step.ply > 0 ? openingCopy.moveNotes[step.ply - 1] ?? '' : '',
          nextExpectedSan: step.nextExpected?.san ?? null,
          evalLabel: step.ply === stepIndex ? evalResult?.evaluationLabel ?? null : null,
        })
      ),
    [activeOpening.moves.length, evalResult?.evaluationLabel, language, openingCopy, stepIndex, timeline]
  );

  const activeDetailedNote =
    detailedTimelineNotes[Math.min(stepIndex, detailedTimelineNotes.length - 1)] ??
    detailedTimelineNotes[0];

  const latestContEntry = contLog[0] ?? null;
  const contTurn = contChessRef.current.turn();

  const resolvedContGameOverText = contGameOverKey
    ? getLocalizedGameOverReason(language, contGameOverKey)
    : null;

  const playbackProgressPct =
    activeOpening.moves.length > 0
      ? Math.round((stepIndex / activeOpening.moves.length) * 100)
      : 0;

  return (
    <div className="space-y-3.5 sm:space-y-5 pt-2 border-t border-slate-400/35">
      {/* Header + Category Filter + Opening Dropdown & Selector */}
      <div className="border border-slate-400/40 bg-[#0F1522]/25 backdrop-blur-sm rounded-xl p-3 sm:p-5 shadow-lg space-y-3.5">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h2 className="text-base sm:text-xl font-bold text-white flex items-center gap-2">
              <BookOpen className="w-4 h-4 sm:w-5 sm:h-5 text-cyan-300 shrink-0" />
              <span>{t.openingsTitle}</span>
            </h2>
            <p className="mt-0.5 text-xs sm:text-sm text-slate-100">{t.openingsSubtitle}</p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <span className="text-[11px] sm:text-xs font-mono font-bold text-cyan-200 bg-cyan-500/20 border border-cyan-400/50 px-2.5 py-1 rounded-md">
              {t.openingsCountLabel(filteredOpenings.length)}
            </span>
            <button
              type="button"
              onClick={() => {
                if (isAutoPlaying) {
                  setIsAutoPlaying(false);
                } else {
                  startNonStopOpeningShowcase();
                }
              }}
              className={`inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-bold rounded-md border transition-colors cursor-pointer ${
                isAutoPlaying
                  ? 'bg-amber-400 text-slate-950 border-amber-300'
                  : 'bg-cyan-400 hover:bg-cyan-300 text-slate-950 border-cyan-300 shadow-sm'
              }`}
            >
              {isAutoPlaying ? (
                <Pause className="w-3.5 h-3.5 shrink-0" />
              ) : (
                <Play className="w-3.5 h-3.5 shrink-0 fill-current" />
              )}
              <span>{isAutoPlaying ? t.openingsPauseBtn : cCopy.nonStopShowBtn}</span>
            </button>
            {practiceMode === 'theory' ? (
              <button
                type="button"
                onClick={() => {
                  const lastTheoryStep = timeline[timeline.length - 1] ?? currentStep;
                  const chosenStep = stepIndex > 0 ? currentStep : lastTheoryStep;
                  startContinuationFromStep(
                    chosenStep.fen,
                    chosenStep.ply,
                    activeOpening.preferredSide,
                    chosenStep.from,
                    chosenStep.to
                  );
                }}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-bold rounded-md bg-emerald-400 hover:bg-emerald-300 text-slate-950 shadow-sm transition-colors cursor-pointer"
              >
                <Swords className="w-3.5 h-3.5 shrink-0" />
                <span>{cCopy.completeFromHereBtn}</span>
              </button>
            ) : (
              <button
                type="button"
                onClick={() => {
                  contSessionRef.current += 1;
                  clearCoachTimer();
                  setIsCoachThinking(false);
                  setPracticeMode('theory');
                }}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-bold rounded-md bg-slate-800 hover:bg-slate-700 text-cyan-200 border border-cyan-400/50 transition-colors cursor-pointer"
              >
                <BookOpen className="w-3.5 h-3.5 shrink-0" />
                <span>{cCopy.backToTheoryBtn}</span>
              </button>
            )}
          </div>
        </div>

        {/* Category Filter Tabs */}
        <div className="flex flex-wrap items-center gap-1.5 sm:gap-2">
          <button
            type="button"
            onClick={() => {
              setCategoryFilter('all');
              setInteractiveWarning(null);
            }}
            className={`px-2.5 py-1 sm:px-3 sm:py-1.5 text-[11px] sm:text-xs font-bold rounded-md border transition-colors ${
              categoryFilter === 'all'
                ? 'bg-cyan-400 text-slate-950 border-cyan-300'
                : 'bg-slate-900/35 text-white border-slate-400/45 hover:bg-slate-800/65'
            }`}
          >
            {t.openingsCategoryAll} ({CHESS_OPENINGS.length})
          </button>

          {OPENING_CATEGORIES.map((cat) => {
            const count = CHESS_OPENINGS.filter((op) => op.category === cat).length;
            const active = categoryFilter === cat;
            return (
              <button
                key={cat}
                type="button"
                onClick={() => {
                  setCategoryFilter(cat);
                  const firstMatch = CHESS_OPENINGS.find((op) => op.category === cat);
                  if (firstMatch && activeOpening.category !== cat) {
                    selectOpening(firstMatch);
                  }
                }}
                className={`px-2.5 py-1 sm:px-3 sm:py-1.5 text-[11px] sm:text-xs font-bold rounded-md border transition-colors ${
                  active
                    ? 'bg-cyan-400 text-slate-950 border-cyan-300'
                    : 'bg-slate-900/35 text-white border-slate-400/45 hover:bg-slate-800/65'
                }`}
              >
                {t.openingsCategories[cat]} ({count})
              </button>
            );
          })}
        </div>

        {/* Opening Dropdown Selector + Quick Select Cards */}
        <div className="space-y-2.5 pt-2 border-t border-slate-400/35">
          <div className="flex flex-col sm:flex-row sm:items-center gap-2">
            <label
              htmlFor="chess-opening-select"
              className="text-xs sm:text-sm font-bold text-slate-100 shrink-0"
            >
              {t.openingsSelectLabel}
            </label>
            <select
              id="chess-opening-select"
              value={activeOpening.id}
              onChange={(e) => {
                const chosen = CHESS_OPENINGS.find((op) => op.id === e.target.value);
                if (chosen) selectOpening(chosen);
              }}
              className="w-full sm:max-w-md px-3 py-2 text-xs sm:text-sm font-bold rounded-lg bg-slate-950/70 text-white border border-slate-400/50 focus:outline-none focus:ring-2 focus:ring-cyan-400"
            >
              {filteredOpenings.map((op) => {
                const copy = resolveLocalized(op.localized, language);
                return (
                  <option key={op.id} value={op.id} className="bg-slate-900 text-white">
                    [{op.eco}] {copy.name}
                  </option>
                );
              })}
            </select>
          </div>

          <div className="flex flex-wrap items-center gap-1.5 max-h-36 overflow-y-auto pr-0.5">
            {filteredOpenings.map((op) => {
              const copy = resolveLocalized(op.localized, language);
              const isSelected = op.id === activeOpening.id;
              return (
                <button
                  key={op.id}
                  type="button"
                  onClick={() => selectOpening(op)}
                  className={`inline-flex items-center gap-1.5 px-2.5 py-1 text-[11px] sm:text-xs font-semibold rounded-md border transition-colors ${
                    isSelected
                      ? 'bg-emerald-500/30 text-emerald-100 border-emerald-400 shadow-sm'
                      : 'bg-slate-900/35 text-white border-slate-400/45 hover:bg-slate-800/65'
                  }`}
                >
                  <span
                    className="font-mono text-[10px] px-1 py-0.5 rounded bg-slate-950/60 text-cyan-200 border border-slate-500/40"
                    dir="ltr"
                  >
                    {op.eco}
                  </span>
                  <span>{copy.name}</span>
                </button>
              );
            })}
          </div>
        </div>
      </div>

      {/* Main 2-Column Learning & Game Completion Workspace (Enlarged Coach Board + Detailed Notes) */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-3.5 sm:gap-5 items-start">
        {/* Left: Large Screen-Filling Chessboard */}
        <div className="lg:col-span-7 xl:col-span-8 border border-slate-400/40 bg-[#0F1522]/25 backdrop-blur-sm rounded-xl p-2.5 sm:p-4 shadow-lg space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2 pb-2 border-b border-slate-400/35">
            <div className="flex items-center gap-2 min-w-0">
              <span
                className="px-2 py-0.5 text-[10px] sm:text-xs font-mono font-bold rounded bg-cyan-500/20 text-cyan-200 border border-cyan-400/50 shrink-0"
                dir="ltr"
              >
                {activeOpening.eco}
              </span>
              <span className="text-xs sm:text-sm font-bold text-white truncate">
                {openingCopy.name}
              </span>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              {practiceMode === 'theory' ? (
                <span className="text-[11px] sm:text-xs font-mono font-semibold text-cyan-200 tabular-nums">
                  {t.openingsStepCounter(stepIndex, activeOpening.moves.length)}
                </span>
              ) : (
                <span className="inline-flex items-center gap-1.5 text-[11px] sm:text-xs font-bold text-emerald-200 bg-emerald-500/20 border border-emerald-400/50 px-2 py-0.5 rounded-md">
                  {isCoachThinking ? (
                    <>
                      <Loader2 className="w-3.5 h-3.5 animate-spin shrink-0" />
                      <span>{cCopy.coachThinking}</span>
                    </>
                  ) : (
                    <>
                      <Bot className="w-3.5 h-3.5 shrink-0" />
                      <span>
                        {cCopy.modeBadge} · {playerSide === 'w' ? cCopy.playingAsWhite : cCopy.playingAsBlack}
                      </span>
                    </>
                  )}
                </span>
              )}
            </div>
          </div>

          <TacticalBoard
            fen={activeBoardFen}
            orientation={orientation}
            boardSize="large"
            fullscreenPersistKey="openings"
            isFullscreen={false}
            onToggleFullscreen={toggleFullscreenBoard}
            lastMove={
              practiceMode === 'continueGame'
                ? contLastMove
                : currentStep.from && currentStep.to
                ? { from: currentStep.from, to: currentStep.to }
                : null
            }
            showHintArrow={false}
            bestMoveArrow={boardArrow}
            evaluationLabel={evalResult?.evaluationLabel ?? '0.00'}
            winProbabilityWhite={evalResult?.winProbabilityWhite ?? 50}
            whitePlayerName={
              practiceMode === 'continueGame'
                ? playerSide === 'w'
                  ? ({ ar: 'أنت', en: 'You', fr: 'Vous', ru: 'Вы', zh: '你', pt: 'Você', hi: 'आप', id: 'Anda', es: 'Tú', tr: 'Sen', de: 'Du', it: 'Tu', fa: 'شما' } satisfies Record<SupportedLanguage, string>)[language] ?? 'You'
                  : `Stockfish (${coachElo})`
                : t.whiteName
            }
            blackPlayerName={
              practiceMode === 'continueGame'
                ? playerSide === 'b'
                  ? ({ ar: 'أنت', en: 'You', fr: 'Vous', ru: 'Вы', zh: '你', pt: 'Você', hi: 'आप', id: 'Anda', es: 'Tú', tr: 'Sen', de: 'Du', it: 'Tu', fa: 'شما' } satisfies Record<SupportedLanguage, string>)[language] ?? 'You'
                  : `Stockfish (${coachElo})`
                : t.blackName
            }
            showEvalBar={true}
            disabled={
              practiceMode === 'continueGame' &&
              (isCoachThinking || Boolean(contGameOverKey) || contTurn !== playerSide)
            }
            onMoveAttempt={(f, to, promo) =>
              practiceMode === 'continueGame'
                ? handleContinuationMoveAttempt(f, to, promo)
                : handleTheoryMoveAttempt(f, to, promo)
            }
          />

          {practiceMode === 'theory' ? (
            /* Theory Stepper & Non-Stop Opening Playback Controls */
            <div className="space-y-2.5 pt-1">
              {/* Progress Bar + Speed Selector */}
              <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] sm:text-xs">
                <div className="flex items-center gap-2 flex-1 min-w-[180px]">
                  <div className="h-1.5 flex-1 rounded-full bg-slate-800 overflow-hidden">
                    <div
                      className="h-full bg-cyan-400 transition-all duration-300"
                      style={{ width: `${playbackProgressPct}%` }}
                    />
                  </div>
                  <span className="font-mono text-cyan-200 tabular-nums shrink-0" dir="ltr">
                    {playbackProgressPct}%
                  </span>
                </div>

                <div className="flex items-center gap-1">
                  <span className="text-slate-300 font-semibold">{cCopy.playbackSpeedLabel}:</span>
                  {(
                    [
                      [1050, '1.0s'],
                      [1750, '1.8s'],
                      [2600, '2.6s'],
                    ] as const
                  ).map(([ms, label]) => (
                    <button
                      key={ms}
                      type="button"
                      onClick={() => setPlaybackSpeedMs(ms)}
                      className={`px-2 py-0.5 text-[11px] font-mono font-bold rounded border transition-colors cursor-pointer ${
                        playbackSpeedMs === ms
                          ? 'bg-cyan-400 text-slate-950 border-cyan-300'
                          : 'bg-slate-900/50 text-slate-200 border-slate-600/60 hover:bg-slate-800'
                      }`}
                    >
                      {label}
                    </button>
                  ))}
                </div>
              </div>

              {(isAutoPlaying || autoPlayCompleted) && (
                <div
                  className={`px-3 py-1.5 rounded-md border text-[11px] sm:text-xs font-semibold flex items-center gap-2 ${
                    isAutoPlaying
                      ? 'bg-cyan-500/15 border-cyan-400/55 text-cyan-100'
                      : 'bg-emerald-500/15 border-emerald-400/55 text-emerald-100'
                  }`}
                >
                  {isAutoPlaying ? (
                    <Loader2 className="w-3.5 h-3.5 animate-spin text-cyan-300 shrink-0" />
                  ) : (
                    <CheckCircle2 className="w-3.5 h-3.5 text-emerald-300 shrink-0" />
                  )}
                  <span>
                    {isAutoPlaying ? cCopy.playbackStatusRunning : cCopy.playbackStatusCompleted}
                  </span>
                </div>
              )}

              <div className="grid grid-cols-3 sm:grid-cols-6 gap-1.5 sm:gap-2">
                <button
                  type="button"
                  onClick={() => {
                    setAutoPlayCompleted(false);
                    handleResetTheory();
                  }}
                  disabled={stepIndex === 0}
                  className="min-h-[38px] inline-flex items-center justify-center gap-1 px-2 py-2 text-[11px] sm:text-xs font-bold rounded-md bg-slate-900/35 hover:bg-slate-800/65 text-white border border-slate-400/45 transition-colors disabled:opacity-45 touch-manipulation"
                >
                  <SkipBack className="w-3.5 h-3.5 shrink-0" />
                  <span>{t.openingsResetBtn}</span>
                </button>

                <button
                  type="button"
                  onClick={handlePrevTheory}
                  disabled={stepIndex === 0}
                  className="min-h-[38px] inline-flex items-center justify-center gap-1 px-2 py-2 text-[11px] sm:text-xs font-bold rounded-md bg-slate-900/35 hover:bg-slate-800/65 text-white border border-slate-400/45 transition-colors disabled:opacity-45 touch-manipulation"
                >
                  <ChevronLeft className="w-3.5 h-3.5 shrink-0" />
                  <span>{t.openingsPrevBtn}</span>
                </button>

                <button
                  type="button"
                  onClick={handleNextTheory}
                  disabled={stepIndex >= timeline.length - 1}
                  className="min-h-[38px] inline-flex items-center justify-center gap-1 px-2 py-2 text-[11px] sm:text-xs font-bold rounded-md bg-cyan-400 hover:bg-cyan-300 text-slate-950 border border-cyan-300 transition-colors disabled:opacity-45 touch-manipulation"
                >
                  <span>{t.openingsNextBtn}</span>
                  <ChevronRight className="w-3.5 h-3.5 shrink-0" />
                </button>

                <button
                  type="button"
                  onClick={() => {
                    if (isAutoPlaying) {
                      setIsAutoPlaying(false);
                    } else {
                      startNonStopOpeningShowcase();
                    }
                  }}
                  aria-pressed={isAutoPlaying}
                  className={`min-h-[38px] inline-flex items-center justify-center gap-1 px-2 py-2 text-[11px] sm:text-xs font-bold rounded-md border transition-colors touch-manipulation ${
                    isAutoPlaying
                      ? 'bg-amber-400 text-slate-950 border-amber-300'
                      : 'bg-slate-900/35 hover:bg-slate-800/65 text-white border-slate-400/45'
                  }`}
                >
                  {isAutoPlaying ? (
                    <Pause className="w-3.5 h-3.5 shrink-0" />
                  ) : (
                    <Play className="w-3.5 h-3.5 shrink-0" />
                  )}
                  <span>{isAutoPlaying ? t.openingsPauseBtn : t.openingsAutoPlayBtn}</span>
                </button>

                <button
                  type="button"
                  onClick={() => setShowNextArrow((v) => !v)}
                  aria-pressed={showNextArrow}
                  className={`min-h-[38px] inline-flex items-center justify-center gap-1 px-2 py-2 text-[11px] sm:text-xs font-bold rounded-md border transition-colors touch-manipulation ${
                    showNextArrow
                      ? 'bg-emerald-400 text-slate-950 border-emerald-300 shadow-sm'
                      : 'bg-emerald-500/15 hover:bg-emerald-500/25 text-emerald-100 border-emerald-400/55'
                  }`}
                >
                  <Navigation className="w-3.5 h-3.5 shrink-0" />
                  <span>{t.openingsArrowBtn}</span>
                </button>

                <button
                  type="button"
                  onClick={() => setOrientation((prev) => (prev === 'white' ? 'black' : 'white'))}
                  className="min-h-[38px] inline-flex items-center justify-center gap-1 px-2 py-2 text-[11px] sm:text-xs font-bold rounded-md bg-slate-900/35 hover:bg-slate-800/65 text-white border border-slate-400/45 transition-colors touch-manipulation"
                >
                  <FlipVertical2 className="w-3.5 h-3.5 shrink-0" />
                  <span>{t.openingsFlipBtn}</span>
                </button>
              </div>
            </div>
          ) : (
            /* Continuation Mode Controls (Complete the Match vs Coach + Written Notes) */
            <div className="space-y-2.5 pt-1">
              <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                <span className="font-semibold text-slate-200">{cCopy.coachLevelLabel}:</span>
                <div className="flex flex-wrap items-center gap-1">
                  {COACH_ELO_LEVELS.map((eloVal) => (
                    <button
                      key={eloVal}
                      type="button"
                      onClick={() => setCoachElo(eloVal)}
                      className={`px-2 py-1 text-[11px] font-mono font-bold rounded border transition-colors ${
                        coachElo === eloVal
                          ? 'bg-cyan-400 text-slate-950 border-cyan-300'
                          : 'bg-slate-900/50 text-slate-200 border-slate-500/50 hover:bg-slate-800'
                      }`}
                    >
                      {eloVal}
                    </button>
                  ))}
                </div>
              </div>

              <div className="grid grid-cols-2 sm:grid-cols-5 gap-1.5 sm:gap-2">
                <button
                  type="button"
                  onClick={handleUndoContinuation}
                  disabled={contLog.length === 0 || isCoachThinking}
                  className="inline-flex items-center justify-center gap-1 px-2 py-2 text-[11px] sm:text-xs font-bold rounded-md bg-slate-900/45 hover:bg-slate-800 text-white border border-slate-400/50 transition-colors disabled:opacity-45"
                >
                  <Undo2 className="w-3.5 h-3.5 shrink-0" />
                  <span>{cCopy.undoMoveBtn}</span>
                </button>

                <button
                  type="button"
                  onClick={handleToggleHintInContinuation}
                  disabled={Boolean(contGameOverKey) || isCoachThinking}
                  className={`inline-flex items-center justify-center gap-1 px-2 py-2 text-[11px] sm:text-xs font-bold rounded-md border transition-colors disabled:opacity-45 ${
                    showCoachHintNote
                      ? 'bg-emerald-400 text-slate-950 border-emerald-300'
                      : 'bg-emerald-500/20 hover:bg-emerald-500/30 text-emerald-100 border-emerald-400/60'
                  }`}
                >
                  <Lightbulb className="w-3.5 h-3.5 shrink-0" />
                  <span>{cCopy.hintExplainBtn}</span>
                </button>

                <button
                  type="button"
                  onClick={handleSwitchPlayerSide}
                  disabled={isCoachThinking || Boolean(contGameOverKey)}
                  className="inline-flex items-center justify-center gap-1 px-2 py-2 text-[11px] sm:text-xs font-bold rounded-md bg-slate-900/45 hover:bg-slate-800 text-cyan-200 border border-slate-400/50 transition-colors disabled:opacity-45"
                >
                  <Swords className="w-3.5 h-3.5 shrink-0" />
                  <span>{cCopy.switchSideBtn}</span>
                </button>

                <button
                  type="button"
                  onClick={() =>
                    startContinuationFromStep(
                      contStartFen,
                      contStartPly,
                      playerSide,
                      null,
                      null
                    )
                  }
                  className="inline-flex items-center justify-center gap-1 px-2 py-2 text-[11px] sm:text-xs font-bold rounded-md bg-slate-900/45 hover:bg-slate-800 text-white border border-slate-400/50 transition-colors"
                >
                  <RotateCcw className="w-3.5 h-3.5 shrink-0" />
                  <span>{cCopy.restartGameBtn}</span>
                </button>

                <button
                  type="button"
                  onClick={() => setOrientation((prev) => (prev === 'white' ? 'black' : 'white'))}
                  className="col-span-2 sm:col-span-1 inline-flex items-center justify-center gap-1 px-2 py-2 text-[11px] sm:text-xs font-bold rounded-md bg-slate-900/45 hover:bg-slate-800 text-white border border-slate-400/50 transition-colors"
                >
                  <FlipVertical2 className="w-3.5 h-3.5 shrink-0" />
                  <span>{t.openingsFlipBtn}</span>
                </button>
              </div>
            </div>
          )}
        </div>

        {/* Right: Detailed Written Position Explanation + Full Opening Walkthrough + Strategic Plans */}
        <div className="lg:col-span-5 xl:col-span-4 space-y-3.5 sm:space-y-4">
          {practiceMode === 'theory' ? (
            /* THEORY MODE DETAILED WRITTEN EXPLANATION */
            <>
              <div className="border border-slate-400/40 bg-[#0F1522]/25 backdrop-blur-sm rounded-xl p-3 sm:p-4 shadow-lg space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-2 pb-2 border-b border-slate-400/35">
                  <h3 className="text-xs sm:text-sm font-bold text-cyan-200 flex items-center gap-1.5">
                    <MessageSquareText className="w-4 h-4 text-cyan-300 shrink-0" />
                    <span>{cCopy.positionBreakdownTitle}</span>
                  </h3>
                  <span className="text-[11px] sm:text-xs font-semibold text-slate-200">
                    {t.turnPrefix}{' '}
                    <strong className="text-white">
                      {currentStep.turnAfter === 'w' ? t.whiteName : t.blackName}
                    </strong>
                    {evalResult?.evaluationLabel ? (
                      <>
                        {' '}
                        ·{' '}
                        <span className="font-mono text-cyan-200" dir="ltr">
                          {evalResult.evaluationLabel}
                        </span>
                      </>
                    ) : null}
                  </span>
                </div>

                {/* Detailed Written Analysis of Current Position */}
                <div className="p-3 sm:p-3.5 rounded-lg bg-slate-900/50 border border-emerald-400/50 space-y-2.5">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span className="text-xs sm:text-sm font-bold text-emerald-200">
                      {activeDetailedNote.headline}
                    </span>
                    {activeMoveLabel && (
                      <span
                        className="font-mono text-xs font-bold px-2 py-0.5 rounded bg-emerald-950/75 text-emerald-200 border border-emerald-400/45"
                        dir="ltr"
                      >
                        {activeMoveLabel}
                      </span>
                    )}
                  </div>

                  <p className="text-xs sm:text-sm text-white leading-relaxed">
                    {activeDetailedNote.theoryParagraph}
                  </p>

                  <div className="pt-2 border-t border-slate-700/65 space-y-1.5 text-xs text-slate-200 leading-relaxed">
                    <p>{activeDetailedNote.positionAnalysisParagraph}</p>
                    {activeDetailedNote.tacticalOutlookNote && (
                      <p className="text-cyan-100 font-medium">
                        {activeDetailedNote.tacticalOutlookNote}
                      </p>
                    )}
                  </div>
                </div>

                {interactiveWarning && (
                  <div className="p-2.5 rounded-lg bg-amber-500/15 border border-amber-400/60 text-xs sm:text-sm text-amber-100 flex items-start gap-2">
                    <AlertTriangle className="w-4 h-4 text-amber-300 shrink-0 mt-0.5" />
                    <span>
                      {t.openingsWrongInteractiveMove(
                        interactiveWarning.playedSan,
                        interactiveWarning.expectedSan
                      )}
                    </span>
                  </div>
                )}

                {currentStep.nextExpected ? (
                  <div className="flex flex-wrap items-center justify-between gap-2 px-3 py-2 rounded-lg bg-slate-900/35 border border-slate-400/40 text-xs sm:text-sm">
                    <span className="text-cyan-200 font-semibold">
                      {t.openingsExpectedNextLabel(currentStep.nextExpected.san)}
                    </span>
                    <div className="flex items-center gap-1.5">
                      <button
                        type="button"
                        onClick={handleNextTheory}
                        className="px-2.5 py-1 text-[11px] font-bold rounded bg-cyan-400 hover:bg-cyan-300 text-slate-950 transition-colors cursor-pointer"
                      >
                        {t.openingsNextBtn}
                      </button>
                    </div>
                  </div>
                ) : (
                  <div className="p-3 rounded-lg bg-emerald-500/15 border border-emerald-400/60 space-y-2.5">
                    <div className="text-xs sm:text-sm text-emerald-100 flex items-start gap-2">
                      <CheckCircle2 className="w-4 h-4 text-emerald-300 shrink-0 mt-0.5" />
                      <span>{t.openingsCompletedNote}</span>
                    </div>
                    <button
                      type="button"
                      onClick={() =>
                        startContinuationFromStep(
                          currentStep.fen,
                          currentStep.ply,
                          activeOpening.preferredSide,
                          currentStep.from,
                          currentStep.to
                        )
                      }
                      className="w-full inline-flex items-center justify-center gap-2 px-3 py-2 text-xs sm:text-sm font-bold rounded-lg bg-emerald-400 hover:bg-emerald-300 text-slate-950 shadow-sm transition-colors cursor-pointer"
                    >
                      <Swords className="w-4 h-4 shrink-0" />
                      <span>{cCopy.completeAfterTheoryBtn}</span>
                    </button>
                  </div>
                )}
              </div>

              {/* Complete Position-by-Position Written Study Guide */}
              <div className="border border-slate-400/40 bg-[#0F1522]/25 backdrop-blur-sm rounded-xl p-3 sm:p-4 shadow-lg space-y-2.5">
                <div className="flex items-center justify-between gap-2 pb-2 border-b border-slate-400/35">
                  <h3 className="text-xs sm:text-sm font-bold text-white">
                    {cCopy.allPositionsGuideTitle}
                  </h3>
                  <span className="text-[11px] font-mono text-cyan-200 tabular-nums" dir="ltr">
                    {stepIndex}/{activeOpening.moves.length}
                  </span>
                </div>
                <div
                  ref={guideContainerRef}
                  className="max-h-72 overflow-y-auto space-y-2 pr-0.5"
                >
                  {detailedTimelineNotes.map((item, idx) => {
                    const isCurrent = idx === stepIndex;
                    return (
                      <button
                        key={`${activeOpening.id}-guide-${idx}`}
                        type="button"
                        data-ply={idx}
                        onClick={() => {
                          setIsAutoPlaying(false);
                          setAutoPlayCompleted(false);
                          setInteractiveWarning(null);
                          setStepIndex(idx);
                        }}
                        className={`w-full text-start p-2.5 rounded-lg border transition-colors cursor-pointer space-y-1 ${
                          isCurrent
                            ? 'bg-cyan-500/20 border-cyan-400/80 text-white shadow-sm'
                            : idx < stepIndex
                            ? 'bg-emerald-950/30 border-emerald-500/35 text-slate-200 hover:bg-slate-800/70'
                            : 'bg-slate-900/40 border-slate-600/45 text-slate-300 hover:bg-slate-800/70'
                        }`}
                      >
                        <div className="text-xs font-bold text-cyan-200">{item.headline}</div>
                        <p className="text-[11px] sm:text-xs leading-relaxed text-slate-100">
                          {item.theoryParagraph}
                        </p>
                        <p className="text-[11px] leading-relaxed text-slate-300">
                          {item.positionAnalysisParagraph}
                        </p>
                      </button>
                    );
                  })}
                </div>
              </div>
            </>
          ) : (
            /* CONTINUATION GAME WRITTEN EXPLANATION & LOG */
            <>
              <div className="border border-slate-400/40 bg-[#0F1522]/25 backdrop-blur-sm rounded-xl p-3 sm:p-4 shadow-lg space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-2 pb-2 border-b border-slate-400/35">
                  <h3 className="text-xs sm:text-sm font-bold text-cyan-200 flex items-center gap-1.5">
                    <MessageSquareText className="w-4 h-4 text-cyan-300 shrink-0" />
                    <span>{cCopy.liveCommentaryTitle}</span>
                  </h3>
                  <span className="text-[11px] sm:text-xs font-semibold text-slate-200">
                    {contGameOverKey ? cCopy.gameOverTitle : cCopy.yourTurn} ·{' '}
                    <strong className="text-white">
                      {contTurn === 'w' ? t.whiteName : t.blackName}
                    </strong>
                  </span>
                </div>

                {resolvedContGameOverText && (
                  <div className="p-3 rounded-lg bg-amber-500/20 border border-amber-400/65 space-y-2">
                    <div className="flex items-center gap-2 text-xs sm:text-sm font-bold text-amber-200">
                      <Crown className="w-4 h-4 text-amber-300 shrink-0" />
                      <span>{resolvedContGameOverText}</span>
                    </div>
                    <button
                      type="button"
                      onClick={() =>
                        startContinuationFromStep(
                          contStartFen,
                          contStartPly,
                          playerSide,
                          null,
                          null
                        )
                      }
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-bold rounded-md bg-amber-400 hover:bg-amber-300 text-slate-950 transition-colors"
                    >
                      <RotateCcw className="w-3.5 h-3.5 shrink-0" />
                      <span>{cCopy.playAgainBtn}</span>
                    </button>
                  </div>
                )}

                {showCoachHintNote && evalResult?.bestMoveSan && !contGameOverKey && (
                  <div className="p-3 rounded-lg bg-cyan-500/15 border border-cyan-400/55 space-y-1">
                    <div className="text-[11px] sm:text-xs font-bold text-cyan-200">
                      {cCopy.hintCommentaryTitle}
                    </div>
                    <p className="text-xs sm:text-sm text-slate-100 leading-relaxed">
                      {cCopy.hintCommentaryBody(
                        evalResult.bestMoveSan,
                        evalResult.lines?.[0]?.pvSan?.slice(0, 4).join(' ') ?? '',
                        evalResult.evaluationLabel
                      )}
                    </p>
                  </div>
                )}

                {latestContEntry ? (
                  <div className="p-3 sm:p-3.5 rounded-lg bg-slate-900/55 border border-slate-500/55 space-y-2">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div className="flex items-center gap-2">
                        <span
                          className="font-mono text-xs sm:text-sm font-bold px-2 py-0.5 rounded bg-slate-950 text-white border border-slate-500/60"
                          dir="ltr"
                        >
                          {latestContEntry.moveLabel}
                        </span>
                        <span
                          className={`text-[11px] font-bold px-2 py-0.5 rounded border ${gradeBadgeClasses(
                            latestContEntry.grade
                          )}`}
                        >
                          {cCopy.gradeLabels[latestContEntry.grade]}
                        </span>
                      </div>
                      <span className="font-mono text-xs font-bold text-cyan-200" dir="ltr">
                        {latestContEntry.evalLabel}
                      </span>
                    </div>
                    <p className="text-xs sm:text-sm text-slate-100 leading-relaxed">
                      {latestContEntry.explanation}
                    </p>
                    {latestContEntry.recommendedLine.length > 0 && (
                      <div className="text-[11px] font-mono text-slate-300 pt-1 border-t border-slate-700/60" dir="ltr">
                        PV: {latestContEntry.recommendedLine.join(' ')}
                      </div>
                    )}
                  </div>
                ) : (
                  <div className="p-3 rounded-lg bg-slate-900/35 border border-slate-400/40 text-xs sm:text-sm text-slate-100 leading-relaxed">
                    {cCopy.emptyCommentaryHint}
                  </div>
                )}
              </div>

              {/* Full Move-by-Move Written Continuation History */}
              <div className="border border-slate-400/40 bg-[#0F1522]/25 backdrop-blur-sm rounded-xl p-3 sm:p-4 shadow-lg space-y-2.5">
                <h3 className="text-xs sm:text-sm font-bold text-white">
                  {cCopy.gameHistoryTitle}
                </h3>
                {contLog.length === 0 ? (
                  <p className="text-xs text-slate-300">{cCopy.emptyHistoryNote}</p>
                ) : (
                  <div className="max-h-60 overflow-y-auto space-y-2 pr-0.5">
                    {contLog.map((entry) => (
                      <div
                        key={entry.id}
                        className="p-2.5 rounded-lg bg-slate-900/50 border border-slate-600/55 space-y-1"
                      >
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <div className="flex items-center gap-2">
                            <span
                              className="font-mono text-xs font-bold text-white"
                              dir="ltr"
                            >
                              {entry.moveLabel}
                            </span>
                            <span
                              className={`text-[10px] font-bold px-1.5 py-0.5 rounded border ${gradeBadgeClasses(
                                entry.grade
                              )}`}
                            >
                              {cCopy.gradeLabels[entry.grade]}
                            </span>
                          </div>
                          <span className="font-mono text-[11px] text-cyan-200" dir="ltr">
                            {entry.evalLabel}
                          </span>
                        </div>
                        <p className="text-[11px] sm:text-xs text-slate-200 leading-relaxed">
                          {entry.explanation}
                        </p>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </>
          )}

          {/* Written Strategic Idea + White & Black Plans */}
          <div className="border border-slate-400/40 bg-[#0F1522]/25 backdrop-blur-sm rounded-xl p-3 sm:p-4 shadow-lg space-y-3">
            <h3 className="text-xs sm:text-sm font-bold text-white">{t.openingsSummaryTitle}</h3>
            <p className="text-xs sm:text-sm text-slate-100 leading-relaxed">
              {openingCopy.summary}
            </p>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 pt-1">
              <div className="p-2.5 rounded-lg bg-slate-900/35 border border-slate-400/40 space-y-1">
                <div className="text-[11px] sm:text-xs font-bold text-cyan-200">
                  {t.openingsWhitePlanLabel}
                </div>
                <p className="text-xs text-slate-100 leading-relaxed">{openingCopy.whitePlan}</p>
              </div>
              <div className="p-2.5 rounded-lg bg-slate-900/35 border border-slate-400/40 space-y-1">
                <div className="text-[11px] sm:text-xs font-bold text-emerald-200">
                  {t.openingsBlackPlanLabel}
                </div>
                <p className="text-xs text-slate-100 leading-relaxed">{openingCopy.blackPlan}</p>
              </div>
            </div>
          </div>

          {/* Interactive Move Sequence Chips (Theory Opening Sequence) */}
          <div className="border border-slate-400/40 bg-[#0F1522]/25 backdrop-blur-sm rounded-xl p-3 sm:p-4 shadow-lg space-y-2.5">
            <h3 className="text-xs sm:text-sm font-bold text-slate-100">
              {t.openingsMovesTimelineTitle}
            </h3>
            <div className="flex flex-wrap items-center gap-1.5" dir="ltr">
              <button
                type="button"
                onClick={() => {
                  contSessionRef.current += 1;
                  clearCoachTimer();
                  setIsCoachThinking(false);
                  setPracticeMode('theory');
                  handleResetTheory();
                }}
                className={`px-2 py-1 text-[11px] sm:text-xs font-bold rounded border transition-colors ${
                  practiceMode === 'theory' && stepIndex === 0
                    ? 'bg-cyan-400 text-slate-950 border-cyan-300'
                    : 'bg-slate-900/35 text-slate-200 border-slate-400/45 hover:bg-slate-800/65'
                }`}
              >
                0.
              </button>
              {activeOpening.moves.map((san, idx) => {
                const ply = idx + 1;
                const moveNumber = Math.ceil(ply / 2);
                const isWhiteMove = ply % 2 === 1;
                const isActive = practiceMode === 'theory' && stepIndex === ply;
                return (
                  <button
                    key={`${activeOpening.id}-${ply}`}
                    type="button"
                    onClick={() => {
                      contSessionRef.current += 1;
                      clearCoachTimer();
                      setIsCoachThinking(false);
                      setPracticeMode('theory');
                      setIsAutoPlaying(false);
                      setInteractiveWarning(null);
                      setStepIndex(ply);
                    }}
                    className={`px-2 py-1 text-[11px] sm:text-xs font-mono font-bold rounded border transition-colors ${
                      isActive
                        ? 'bg-cyan-400 text-slate-950 border-cyan-300 shadow-sm'
                        : ply < stepIndex || practiceMode === 'continueGame'
                        ? 'bg-emerald-500/20 text-emerald-100 border-emerald-400/45 hover:bg-emerald-500/30'
                        : 'bg-slate-900/35 text-white border-slate-400/45 hover:bg-slate-800/65'
                    }`}
                  >
                    {isWhiteMove ? `${moveNumber}. ` : `${moveNumber}... `}
                    {san}
                  </button>
                );
              })}
            </div>
          </div>
        </div>
      </div>

      {/* Full-Screen Coach & Opening Showcase Overlay */}
      {isFullscreenBoard &&
        (() => {
          const modal = (
            <div
              role="dialog"
              aria-modal="true"
              className="fixed inset-0 z-[100] w-full h-full bg-[#0B0E14] flex flex-col overflow-hidden"
            >
          <div className="flex flex-wrap items-center justify-between gap-1.5 sm:gap-2 px-2.5 sm:px-4 py-1.5 border-b border-slate-700/75 bg-[#0A101C] shrink-0">
            <div className="flex items-center gap-2 text-xs sm:text-sm font-bold text-white min-w-0">
              <BookOpen className="w-4 h-4 text-cyan-300 shrink-0" />
              <span className="font-mono text-cyan-200 shrink-0" dir="ltr">
                {activeOpening.eco}
              </span>
              <span className="truncate">{openingCopy.name}</span>
              <span className="text-slate-400 hidden sm:inline">·</span>
              <span className="font-mono text-emerald-200 tabular-nums shrink-0" dir="ltr">
                {stepIndex}/{activeOpening.moves.length}
              </span>
            </div>

            <div className="flex flex-wrap items-center gap-1.5 shrink-0">
              {practiceMode === 'theory' && (
                <>
                  <button
                    type="button"
                    onClick={() => {
                      if (isAutoPlaying) setIsAutoPlaying(false);
                      else startNonStopOpeningShowcase();
                    }}
                    className={`min-h-[38px] inline-flex items-center gap-1 px-2.5 py-1 text-xs font-bold rounded-md border touch-manipulation cursor-pointer ${
                      isAutoPlaying
                        ? 'bg-amber-400 text-slate-950 border-amber-300'
                        : 'bg-cyan-400 hover:bg-cyan-300 text-slate-950 border-cyan-300'
                    }`}
                  >
                    {isAutoPlaying ? (
                      <Pause className="w-3.5 h-3.5 shrink-0" />
                    ) : (
                      <Play className="w-3.5 h-3.5 shrink-0 fill-current" />
                    )}
                    <span>{isAutoPlaying ? t.openingsPauseBtn : cCopy.nonStopShowBtn}</span>
                  </button>
                  <button
                    type="button"
                    onClick={handlePrevTheory}
                    disabled={stepIndex === 0}
                    className="min-h-[38px] px-2.5 py-1 text-xs font-bold rounded-md bg-slate-800 hover:bg-slate-700 text-white border border-slate-600 disabled:opacity-45 touch-manipulation cursor-pointer"
                  >
                    {t.openingsPrevBtn}
                  </button>
                  <button
                    type="button"
                    onClick={handleNextTheory}
                    disabled={stepIndex >= timeline.length - 1}
                    className="min-h-[38px] px-2.5 py-1 text-xs font-bold rounded-md bg-slate-800 hover:bg-slate-700 text-white border border-slate-600 disabled:opacity-45 touch-manipulation cursor-pointer"
                  >
                    {t.openingsNextBtn}
                  </button>
                </>
              )}

              <button
                type="button"
                onClick={() => setOrientation((prev) => (prev === 'white' ? 'black' : 'white'))}
                className="min-h-[38px] inline-flex items-center gap-1 px-2.5 py-1 text-xs font-bold rounded-md bg-slate-800 hover:bg-slate-700 text-white border border-slate-600 touch-manipulation cursor-pointer"
              >
                <FlipVertical2 className="w-3.5 h-3.5 shrink-0" />
                <span>{t.openingsFlipBtn}</span>
              </button>

              <button
                type="button"
                onClick={() => setShowMobileNotes((v) => !v)}
                aria-pressed={showMobileNotes}
                className={`lg:hidden min-h-[38px] inline-flex items-center gap-1 px-2.5 py-1 text-xs font-bold rounded-md border touch-manipulation cursor-pointer ${
                  showMobileNotes
                    ? 'bg-emerald-400 text-slate-950 border-emerald-300'
                    : 'bg-slate-800 text-slate-200 border-slate-600'
                }`}
              >
                <span>
                  {({ ar: 'الشرح', en: 'Notes', fr: 'Notes', ru: 'Заметки', zh: '讲解', pt: 'Notas', hi: 'नोट्स', id: 'Catatan', es: 'Notas', tr: 'Notlar', de: 'Notizen', it: 'Note', fa: 'شرح' } satisfies Record<SupportedLanguage, string>)[language] ?? 'Notes'}
                </span>
              </button>

              <button
                type="button"
                data-board-fullscreen-toggle="true"
                onClick={() => setIsFullscreenBoard(false)}
                aria-pressed={true}
                className="min-h-[38px] sm:min-h-[40px] inline-flex items-center gap-1.5 px-3 py-1 text-xs font-bold rounded-md bg-cyan-400 hover:bg-cyan-300 text-slate-950 whitespace-nowrap touch-manipulation cursor-pointer"
              >
                <Minimize2 className="w-3.5 h-3.5 shrink-0" />
                <span>{cCopy.exitFullscreenBoardBtn}</span>
              </button>
            </div>
          </div>

          <div className="flex-1 min-h-0 grid grid-cols-1 grid-rows-[minmax(0,1fr)_auto] lg:grid-rows-1 lg:grid-cols-12 gap-0 lg:gap-1.5 p-0 items-stretch overflow-hidden">
            <div className="lg:col-span-9 w-full h-full min-w-0 min-h-0 flex items-center justify-center overflow-hidden">
              <TacticalBoard
                fen={activeBoardFen}
                orientation={orientation}
                boardSize="fullscreen"
                fullscreenPersistKey="openings"
                isFullscreen={true}
                onToggleFullscreen={() => setIsFullscreenBoard(false)}
                lastMove={
                  practiceMode === 'continueGame'
                    ? contLastMove
                    : currentStep.from && currentStep.to
                    ? { from: currentStep.from, to: currentStep.to }
                    : null
                }
                showHintArrow={false}
                bestMoveArrow={boardArrow}
                evaluationLabel={evalResult?.evaluationLabel ?? '0.00'}
                winProbabilityWhite={evalResult?.winProbabilityWhite ?? 50}
                whitePlayerName={
                  practiceMode === 'continueGame'
                    ? playerSide === 'w'
                      ? ({ ar: 'أنت', en: 'You', fr: 'Vous', ru: 'Вы', zh: '你', pt: 'Você', hi: 'आप', id: 'Anda', es: 'Tú', tr: 'Sen', de: 'Du', it: 'Tu', fa: 'شما' } satisfies Record<SupportedLanguage, string>)[language] ?? 'You'
                      : `Stockfish (${coachElo})`
                    : t.whiteName
                }
                blackPlayerName={
                  practiceMode === 'continueGame'
                    ? playerSide === 'b'
                      ? ({ ar: 'أنت', en: 'You', fr: 'Vous', ru: 'Вы', zh: '你', pt: 'Você', hi: 'आप', id: 'Anda', es: 'Tú', tr: 'Sen', de: 'Du', it: 'Tu', fa: 'شما' } satisfies Record<SupportedLanguage, string>)[language] ?? 'You'
                      : `Stockfish (${coachElo})`
                    : t.blackName
                }
                showEvalBar={true}
                disabled={
                  practiceMode === 'continueGame' &&
                  (isCoachThinking || Boolean(contGameOverKey) || contTurn !== playerSide)
                }
                onMoveAttempt={(f, to, promo) =>
                  practiceMode === 'continueGame'
                    ? handleContinuationMoveAttempt(f, to, promo)
                    : handleTheoryMoveAttempt(f, to, promo)
                }
              />
            </div>

            <div
              className={`${
                showMobileNotes ? 'block max-h-[24dvh]' : 'hidden lg:block'
              } lg:col-span-3 lg:max-h-[88dvh] overflow-y-auto rounded-xl border border-slate-700/80 bg-[#0D1422]/95 p-3 space-y-2.5`}
            >
              {practiceMode === 'theory' ? (
                <>
                  <div className="flex items-center justify-between border-b border-slate-700/70 pb-2">
                    <span className="text-xs sm:text-sm font-bold text-cyan-200">
                      {activeDetailedNote.headline}
                    </span>
                    {evalResult?.evaluationLabel && (
                      <span className="font-mono text-xs font-bold text-white" dir="ltr">
                        {evalResult.evaluationLabel}
                      </span>
                    )}
                  </div>
                  <p className="text-xs sm:text-sm text-white leading-relaxed">
                    {activeDetailedNote.theoryParagraph}
                  </p>
                  <p className="text-xs sm:text-sm text-slate-200 leading-relaxed pt-2 border-t border-slate-700/70">
                    {activeDetailedNote.positionAnalysisParagraph}
                  </p>
                  {activeDetailedNote.tacticalOutlookNote && (
                    <p className="text-xs sm:text-sm text-cyan-100 leading-relaxed">
                      {activeDetailedNote.tacticalOutlookNote}
                    </p>
                  )}
                </>
              ) : (
                <>
                  <div className="text-xs sm:text-sm font-bold text-cyan-200 border-b border-slate-700/70 pb-2">
                    {cCopy.liveCommentaryTitle}
                  </div>
                  {latestContEntry ? (
                    <div className="space-y-2">
                      <div className="font-mono text-xs font-bold text-white" dir="ltr">
                        {latestContEntry.moveLabel} · {latestContEntry.evalLabel}
                      </div>
                      <p className="text-xs sm:text-sm text-slate-100 leading-relaxed">
                        {latestContEntry.explanation}
                      </p>
                    </div>
                  ) : (
                    <p className="text-xs sm:text-sm text-slate-200 leading-relaxed">
                      {cCopy.emptyCommentaryHint}
                    </p>
                  )}
                </>
              )}
            </div>
          </div>
        </div>
          );
          return typeof document !== 'undefined' ? createPortal(modal, document.body) : modal;
        })()}
    </div>
  );
};
