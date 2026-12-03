import { Chess, type Move } from 'chess.js';
import type { SupportedLanguage } from '../i18n/translations.ts';
import type { StockfishAnalysisResult } from '../types/chess.ts';

export type MoveQualityGrade = 'best' | 'good' | 'inaccuracy' | 'mistake' | 'coach';

export interface OpeningGameMoveLogEntry {
  id: string;
  ply: number;
  moveLabel: string;
  san: string;
  uci: string;
  side: 'w' | 'b';
  isCoachMove: boolean;
  grade: MoveQualityGrade;
  evalLabel: string;
  explanation: string;
  recommendedLine: string[];
}

const PIECE_NAMES: Record<SupportedLanguage, Record<'p' | 'n' | 'b' | 'r' | 'q' | 'k', string>> = {
  ar: {
    p: 'البيدق',
    n: 'الحصان',
    b: 'الفيل',
    r: 'القلعة',
    q: 'الوزير',
    k: 'الملك',
  },
  en: {
    p: 'pawn',
    n: 'knight',
    b: 'bishop',
    r: 'rook',
    q: 'queen',
    k: 'king',
  },
  ru: {
    p: 'пешку',
    n: 'коня',
    b: 'слона',
    r: 'ладью',
    q: 'ферзя',
    k: 'короля',
  },
  zh: {
    p: '兵',
    n: '马',
    b: '象',
    r: '车',
    q: '后',
    k: '王',
  },
  fr: {
    p: 'pion',
    n: 'cavalier',
    b: 'fou',
    r: 'tour',
    q: 'dame',
    k: 'roi',
  },
};

function scoreToWhiteCp(
  evalRes: StockfishAnalysisResult | null | undefined
): number | null {
  if (!evalRes) return null;
  if (evalRes.scoreType === 'mate') {
    if (evalRes.scoreValue > 0) return 10000 - Math.min(90, Math.abs(evalRes.scoreValue)) * 10;
    if (evalRes.scoreValue < 0) return -10000 + Math.min(90, Math.abs(evalRes.scoreValue)) * 10;
    return 0;
  }
  return evalRes.scoreValue;
}

export function evaluateMoveGrade(
  moverSide: 'w' | 'b',
  playedUci: string,
  preEval: StockfishAnalysisResult | null,
  postEval: StockfishAnalysisResult | null,
  isCoachMove: boolean
): MoveQualityGrade {
  if (isCoachMove) return 'coach';
  if (preEval?.bestMove && playedUci === preEval.bestMove) {
    return 'best';
  }
  const preWhite = scoreToWhiteCp(preEval);
  const postWhite = scoreToWhiteCp(postEval);
  if (preWhite === null || postWhite === null) return 'good';

  const preMover = moverSide === 'w' ? preWhite : -preWhite;
  const postMover = moverSide === 'w' ? postWhite : -postWhite;
  const cpLoss = preMover - postMover;

  if (cpLoss <= 22) return 'best';
  if (cpLoss <= 75) return 'good';
  if (cpLoss <= 165) return 'inaccuracy';
  return 'mistake';
}

export interface BuildExplanationParams {
  language: SupportedLanguage;
  move: Move;
  isCoachMove: boolean;
  grade: MoveQualityGrade;
  preEval: StockfishAnalysisResult | null;
  postEval: StockfishAnalysisResult | null;
  isCheck: boolean;
  isCheckmate: boolean;
  isStalemate: boolean;
  isDraw: boolean;
}

export function buildWrittenMoveExplanation({
  language,
  move,
  isCoachMove,
  grade,
  preEval,
  postEval,
  isCheck,
  isCheckmate,
  isStalemate,
  isDraw,
}: BuildExplanationParams): string {
  const pieces = PIECE_NAMES[language] ?? PIECE_NAMES.ar;
  const pieceName = pieces[move.piece];
  const capturedName = move.captured ? pieces[move.captured] : null;
  const isKingsideCastle = move.flags.includes('k');
  const isQueensideCastle = move.flags.includes('q');
  const isCentralSquare = ['d4', 'd5', 'e4', 'e5'].includes(move.to);
  const isExtendedCenter = ['c4', 'c5', 'f4', 'f5', 'c3', 'c6', 'f3', 'f6'].includes(move.to);
  const isDevelopment =
    (move.piece === 'n' || move.piece === 'b') &&
    (move.from.endsWith('1') || move.from.endsWith('8'));
  const isRookActivation =
    move.piece === 'r' && ['c', 'd', 'e', 'f'].includes(move.to[0] ?? '');

  const betterAlt =
    !isCoachMove &&
    (grade === 'inaccuracy' || grade === 'mistake') &&
    preEval?.bestMoveSan &&
    preEval.bestMoveSan !== move.san
      ? preEval.bestMoveSan
      : null;

  const nextPlan = postEval?.bestMoveSan ?? postEval?.lines?.[0]?.pvSan?.[0] ?? null;
  const evalStr = postEval?.evaluationLabel ?? '0.00';

  if (language === 'ar') {
    const parts: string[] = [];

    if (isCheckmate) {
      parts.push(`كش مات حاسمة بالنقلة ${move.san} تنهي المباراة فوراً.`);
      return parts.join(' ');
    }

    if (isStalemate || isDraw) {
      parts.push(`النقلة ${move.san} تقود الوضعية إلى التعادل وانتهاء المباراة.`);
      return parts.join(' ');
    }

    if (isCoachMove) {
      parts.push(`يردّ المدرب بنقلة ${move.san}`);
    } else if (grade === 'best') {
      parts.push(`نقلة ممتازة ومطابقة لأقوى خيار لدى المحرك (${move.san})`);
    } else if (grade === 'good') {
      parts.push(`نقلة جيدة ومتماسكة (${move.san})`);
    } else if (grade === 'inaccuracy') {
      parts.push(`عدم دقة طفيف (${move.san})`);
    } else {
      parts.push(`خطأ تكتيكي يفقد جزءاً من الأفضلية (${move.san})`);
    }

    if (isKingsideCastle) {
      parts.push('لتأمين الملك بالتبييت القصير وإدخال القلعة نحو الوسط.');
    } else if (isQueensideCastle) {
      parts.push('للتبييت الطويل ووضع القلعة مباشرة على عمود الوسط d.');
    } else if (capturedName) {
      parts.push(`مع أخذ ${capturedName} على مربع ${move.to} وتغيير التوازن المادي.`);
    } else if (move.promotion) {
      parts.push(`مع ترقية البيدق على ${move.to} لتعزيز القوة الهجومية.`);
    } else if (isDevelopment) {
      parts.push(`لتطوير ${pieceName} إلى مربع ${move.to} والرفع من نشاط القطع.`);
    } else if (isRookActivation) {
      parts.push(`لتفعيل القلعة على عمود ${move.to[0]} المفتوح أو شبه المفتوح.`);
    } else if (isCentralSquare) {
      parts.push(`للسيطرة المباشرة على قلب الرقعة في مربع ${move.to}.`);
    } else if (isExtendedCenter) {
      parts.push(`لدعم المربعات المركزية وتضييق مساحة الخصم عبر ${move.to}.`);
    } else {
      parts.push(`بتحريك ${pieceName} نحو مربع ${move.to}.`);
    }

    if (isCheck) {
      parts.push('النقلة تفرض كشاً مباشراً على ملك الخصم وتكسب سرعة إضافية (Tempo).');
    }

    if (betterAlt) {
      parts.push(`كان الخيار الأدق في هذا الموقف هو ${betterAlt}.`);
    }

    if (nextPlan) {
      parts.push(`التكملة المقترحة تالياً: ${nextPlan} (التقييم الحالي: ${evalStr}).`);
    } else {
      parts.push(`(التقييم الحالي: ${evalStr}).`);
    }

    return parts.join(' ');
  }

  if (language === 'fr') {
    const parts: string[] = [];
    if (isCheckmate) return `Échec et mat décisif avec ${move.san} !`;
    if (isStalemate || isDraw) return `${move.san} mène à la nulle et clôt la partie.`;

    if (isCoachMove) parts.push(`Le coach répond par ${move.san}`);
    else if (grade === 'best') parts.push(`Excellent coup (${move.san}), choix optimal`);
    else if (grade === 'good') parts.push(`Bon coup solide (${move.san})`);
    else if (grade === 'inaccuracy') parts.push(`Légère imprécision (${move.san})`);
    else parts.push(`Erreur tactique (${move.san})`);

    if (isKingsideCastle) parts.push('pour mettre le roi à l’abri et activer la tour.');
    else if (isQueensideCastle) parts.push('avec grand roque et pression sur la colonne d.');
    else if (capturedName) parts.push(`en capturant ${capturedName} sur ${move.to}.`);
    else if (isDevelopment) parts.push(`en développant ${pieceName} vers ${move.to}.`);
    else if (isCentralSquare) parts.push(`pour contrôler le centre sur ${move.to}.`);
    else parts.push(`en jouant ${pieceName} en ${move.to}.`);

    if (isCheck) parts.push('Cela donne échec et gagne un temps.');
    if (betterAlt) parts.push(`Le coup le plus précis était ${betterAlt}.`);
    if (nextPlan) parts.push(`Suite conseillée : ${nextPlan} (Éval : ${evalStr}).`);
    return parts.join(' ');
  }

  if (language === 'ru') {
    const parts: string[] = [];
    if (isCheckmate) return `Решающий мат ходом ${move.san}!`;
    if (isStalemate || isDraw) return `Ход ${move.san} приводит к ничьей.`;

    if (isCoachMove) parts.push(`Тренер отвечает ходом ${move.san}`);
    else if (grade === 'best') parts.push(`Отличный ход (${move.san}) — лучший выбор`);
    else if (grade === 'good') parts.push(`Хороший, крепкий ход (${move.san})`);
    else if (grade === 'inaccuracy') parts.push(`Небольшая неточность (${move.san})`);
    else parts.push(`Ошибка (${move.san}), теряющая преимущество`);

    if (isKingsideCastle) parts.push('для безопасности короля и ввода ладьи.');
    else if (isQueensideCastle) parts.push('с длинной рокировкой и давлением по линии d.');
    else if (capturedName) parts.push(`со взятием фигуры (${capturedName}) на ${move.to}.`);
    else if (isDevelopment) parts.push(`с развитием фигуры на ${move.to}.`);
    else if (isCentralSquare) parts.push(`с захватом центра на ${move.to}.`);
    else parts.push(`с переводом фигуры на ${move.to}.`);

    if (isCheck) parts.push('Объявлен шах королю соперника.');
    if (betterAlt) parts.push(`Сильнее было сыграть ${betterAlt}.`);
    if (nextPlan) parts.push(`Рекомендуемое продолжение: ${nextPlan} (Оценка: ${evalStr}).`);
    return parts.join(' ');
  }

  if (language === 'zh') {
    const parts: string[] = [];
    if (isCheckmate) return `决定性将杀！${move.san} 结束对局。`;
    if (isStalemate || isDraw) return `${move.san} 导致和棋结束。`;

    if (isCoachMove) parts.push(`教练回应 ${move.san}`);
    else if (grade === 'best') parts.push(`绝佳着法 ${move.san}（引擎首选）`);
    else if (grade === 'good') parts.push(`稳健着法 ${move.san}`);
    else if (grade === 'inaccuracy') parts.push(`略显不精确 ${move.san}`);
    else parts.push(`失误着法 ${move.san}`);

    if (isKingsideCastle) parts.push('完成短易位保护王并激活车。');
    else if (isQueensideCastle) parts.push('完成长易位并将车置于中心d线。');
    else if (capturedName) parts.push(`在 ${move.to} 吃掉对方${capturedName}。`);
    else if (isDevelopment) parts.push(`将${pieceName}出动至 ${move.to}。`);
    else if (isCentralSquare) parts.push(`巩固对中心格 ${move.to} 的控制。`);
    else parts.push(`将${pieceName}调往 ${move.to}。`);

    if (isCheck) parts.push('同时将军对手以争取先手。');
    if (betterAlt) parts.push(`更精确的选择是 ${betterAlt}。`);
    if (nextPlan) parts.push(`建议后续：${nextPlan}（当前评估：${evalStr}）。`);
    return parts.join(' ');
  }

  // English fallback
  const parts: string[] = [];
  if (isCheckmate) return `Decisive checkmate with ${move.san}! Game over.`;
  if (isStalemate || isDraw) return `${move.san} ends the game in a draw.`;

  if (isCoachMove) parts.push(`Coach plays ${move.san}`);
  else if (grade === 'best') parts.push(`Excellent move (${move.san}), matching the top engine choice`);
  else if (grade === 'good') parts.push(`Solid move (${move.san})`);
  else if (grade === 'inaccuracy') parts.push(`Slight inaccuracy (${move.san})`);
  else parts.push(`Tactical mistake (${move.san})`);

  if (isKingsideCastle) parts.push('to safeguard the king with kingside castling and activate the rook.');
  else if (isQueensideCastle) parts.push('to castle queenside and place the rook on the d-file.');
  else if (capturedName) parts.push(`capturing the ${capturedName} on ${move.to}.`);
  else if (move.promotion) parts.push(`promoting on ${move.to}.`);
  else if (isDevelopment) parts.push(`developing the ${pieceName} toward ${move.to}.`);
  else if (isRookActivation) parts.push(`activating the rook along the ${move.to[0]}-file.`);
  else if (isCentralSquare) parts.push(`fighting directly for central square ${move.to}.`);
  else parts.push(`repositioning the ${pieceName} to ${move.to}.`);

  if (isCheck) parts.push('This delivers check and gains a tempo.');
  if (betterAlt) parts.push(`More accurate was ${betterAlt}.`);
  if (nextPlan) parts.push(`Suggested continuation: ${nextPlan} (Eval: ${evalStr}).`);
  else parts.push(`(Eval: ${evalStr}).`);

  return parts.join(' ');
}

export interface DetailedPositionExplanation {
  headline: string;
  theoryParagraph: string;
  positionAnalysisParagraph: string;
  tacticalOutlookNote: string;
  materialLabel: string;
  centerControlSummary: string;
  developmentSummary: string;
  kingSafetySummary: string;
}

const PIECE_VALUES: Record<'p' | 'n' | 'b' | 'r' | 'q' | 'k', number> = {
  p: 1,
  n: 3,
  b: 3,
  r: 5,
  q: 9,
  k: 0,
};

const CENTRAL_SQUARES = ['d4', 'e4', 'd5', 'e5'] as const;
const EXTENDED_CENTRAL_SQUARES = ['c3', 'c4', 'c5', 'c6', 'f3', 'f4', 'f5', 'f6'] as const;
const FILES_LIST = ['a', 'b', 'c', 'd', 'e', 'f', 'g', 'h'] as const;
const RANKS_LIST = ['8', '7', '6', '5', '4', '3', '2', '1'] as const;

interface BoardSnapshotStats {
  whiteMaterial: number;
  blackMaterial: number;
  whiteCenterOcc: string[];
  blackCenterOcc: string[];
  whiteExtOcc: string[];
  blackExtOcc: string[];
  whiteDevelopedMinors: number;
  blackDevelopedMinors: number;
  whiteKingSquare: string;
  blackKingSquare: string;
  whiteCastled: boolean;
  blackCastled: boolean;
  inCheck: boolean;
  isCheckmate: boolean;
  isDraw: boolean;
  turn: 'w' | 'b';
  legalMovesCount: number;
}

function inspectChessPosition(fen: string): BoardSnapshotStats {
  const chess = new Chess(fen);
  const grid = chess.board();
  let whiteMaterial = 0;
  let blackMaterial = 0;
  const whiteCenterOcc: string[] = [];
  const blackCenterOcc: string[] = [];
  const whiteExtOcc: string[] = [];
  const blackExtOcc: string[] = [];
  let whiteDevelopedMinors = 0;
  let blackDevelopedMinors = 0;
  let whiteKingSquare = 'e1';
  let blackKingSquare = 'e8';

  for (let r = 0; r < 8; r++) {
    for (let c = 0; c < 8; c++) {
      const cell = grid[r][c];
      if (!cell) continue;
      const sq = `${FILES_LIST[c]}${RANKS_LIST[r]}`;
      const val = PIECE_VALUES[cell.type];
      if (cell.color === 'w') {
        whiteMaterial += val;
        if ((CENTRAL_SQUARES as readonly string[]).includes(sq)) whiteCenterOcc.push(sq);
        if ((EXTENDED_CENTRAL_SQUARES as readonly string[]).includes(sq)) whiteExtOcc.push(sq);
        if ((cell.type === 'n' || cell.type === 'b') && RANKS_LIST[r] !== '1') {
          whiteDevelopedMinors++;
        }
        if (cell.type === 'k') whiteKingSquare = sq;
      } else {
        blackMaterial += val;
        if ((CENTRAL_SQUARES as readonly string[]).includes(sq)) blackCenterOcc.push(sq);
        if ((EXTENDED_CENTRAL_SQUARES as readonly string[]).includes(sq)) blackExtOcc.push(sq);
        if ((cell.type === 'n' || cell.type === 'b') && RANKS_LIST[r] !== '8') {
          blackDevelopedMinors++;
        }
        if (cell.type === 'k') blackKingSquare = sq;
      }
    }
  }

  const castlingField = fen.split(' ')[2] ?? '-';
  const whiteHasCastlingRight = castlingField.includes('K') || castlingField.includes('Q');
  const blackHasCastlingRight = castlingField.includes('k') || castlingField.includes('q');
  const whiteCastled =
    !whiteHasCastlingRight && (whiteKingSquare === 'g1' || whiteKingSquare === 'c1');
  const blackCastled =
    !blackHasCastlingRight && (blackKingSquare === 'g8' || blackKingSquare === 'c8');

  return {
    whiteMaterial,
    blackMaterial,
    whiteCenterOcc,
    blackCenterOcc,
    whiteExtOcc,
    blackExtOcc,
    whiteDevelopedMinors,
    blackDevelopedMinors,
    whiteKingSquare,
    blackKingSquare,
    whiteCastled,
    blackCastled,
    inCheck: chess.inCheck(),
    isCheckmate: chess.isCheckmate(),
    isDraw: chess.isDraw(),
    turn: chess.turn(),
    legalMovesCount: chess.moves().length,
  };
}

export interface BuildDetailedOpeningPositionParams {
  language: SupportedLanguage;
  openingName: string;
  openingSummary: string;
  whitePlan: string;
  blackPlan: string;
  ply: number;
  totalPlies: number;
  fen: string;
  moveSan: string | null;
  fromSquare: string | null;
  toSquare: string | null;
  theoryNote: string;
  nextExpectedSan: string | null;
  evalLabel?: string | null;
}

export function buildDetailedOpeningPositionExplanation({
  language,
  openingName,
  openingSummary,
  whitePlan,
  blackPlan,
  ply,
  totalPlies,
  fen,
  moveSan,
  fromSquare,
  toSquare,
  theoryNote,
  nextExpectedSan,
  evalLabel,
}: BuildDetailedOpeningPositionParams): DetailedPositionExplanation {
  const stats = inspectChessPosition(fen);
  const diff = stats.whiteMaterial - stats.blackMaterial;
  const moverIsWhite = ply % 2 === 1;
  const moveNumber = Math.max(1, Math.ceil(ply / 2));
  const moveLabel =
    ply === 0 || !moveSan ? null : `${moveNumber}${moverIsWhite ? '.' : '...'} ${moveSan}`;
  const isFinal = ply >= totalPlies;

  if (language === 'ar') {
    const materialLabel =
      diff === 0
        ? 'توازن مادي متكافئ'
        : diff > 0
        ? `تفوق مادي للأبيض (+${diff})`
        : `تفوق مادي للأسود (+${Math.abs(diff)})`;

    const wCenterText =
      stats.whiteCenterOcc.length > 0
        ? `الأبيض يشغل ${stats.whiteCenterOcc.join('، ')}`
        : stats.whiteExtOcc.length > 0
        ? `الأبيض يراقب الوسط من ${stats.whiteExtOcc.slice(0, 3).join('، ')}`
        : 'الأبيض لم يدخل قلب الوسط بعد';
    const bCenterText =
      stats.blackCenterOcc.length > 0
        ? `والأسود يواجه في ${stats.blackCenterOcc.join('، ')}`
        : stats.blackExtOcc.length > 0
        ? `والأسود يضغط من الأجنحة (${stats.blackExtOcc.slice(0, 3).join('، ')})`
        : 'والأسود يتحضر للدفاع عن الوسط';
    const centerControlSummary = `${wCenterText}، ${bCenterText}.`;

    const developmentSummary = `نشر القطع الخفيفة: الأبيض طوّر ${stats.whiteDevelopedMinors} من أصل 4 قطع، والأسود طوّر ${stats.blackDevelopedMinors} من أصل 4 قطع.`;

    const wKingState = stats.whiteCastled
      ? `ملك الأبيض مؤمّن بالتبييت على ${stats.whiteKingSquare}`
      : `ملك الأبيض على ${stats.whiteKingSquare} (لم يبيّت بعد)`;
    const bKingState = stats.blackCastled
      ? `وملك الأسود مؤمّن بالتبييت على ${stats.blackKingSquare}`
      : `وملك الأسود على ${stats.blackKingSquare} (لم يبيّت بعد)`;
    const kingSafetySummary = `${wKingState}، ${bKingState}.${stats.inCheck ? ' تنبيه: الملك مهدد بكش مباشر الآن!' : ''}`;

    const headline =
      ply === 0
        ? `الوضعية الابتدائية — ${openingName}`
        : `الوضعية ${ply} من ${totalPlies}: ${moveLabel}${fromSquare && toSquare ? ` (${fromSquare} → ${toSquare})` : ''}`;

    const theoryParagraph =
      ply === 0
        ? `${openingSummary} في هذه الوضعية الابتدائية يمتلك كلا الجانبين جيشاً كاملاً، ويبدأ الأبيض بالمبادرة لتحديد إيقاع اللعب وبناء هيكل الافتتاح.`
        : `${moverIsWhite ? 'الأبيض' : 'الأسود'} نفّذ نقلة ${moveSan ?? ''}${
            fromSquare && toSquare ? ` من مربع ${fromSquare} إلى مربع ${toSquare}` : ''
          }. ${theoryNote} تمنح هذه النقلة ${
            moverIsWhite ? 'الأبيض' : 'الأسود'
          } توجيهاً استراتيجياً متناسقاً مع فكرة ${openingName}.`;

    const positionAnalysisParagraph = `قراءة الوضعية الحالية على الرقعة: ${centerControlSummary} ${developmentSummary} ${kingSafetySummary} التوازن المادي: ${materialLabel}${
      evalLabel ? ` (تقييم المحرك الحالي: ${evalLabel})` : ''
    }.`;

    const tacticalOutlookNote = isFinal
      ? `اكتمل الخط الرئيسي لافتتاحية «${openingName}» عند هذه الوضعية. خطة الأبيض المستمرة: ${whitePlan} خطة الأسود المضادة: ${blackPlan} يمكنك الآن إكمال المباراة ضد المدرب من هذا الموقف لتطبيق الأفكار عملياً.`
      : nextExpectedSan
      ? `الخطوة التالية في التسلسل هي ${nextExpectedSan} (${
          stats.turn === 'w' ? 'دور الأبيض' : 'دور الأسود'
        }؛ متاح حالياً ${stats.legalMovesCount} نقلة قانونية)، وتهدف إلى تعميق الضغط التكتيكي وتنسيق القطع نحو وسط الرقعة.`
      : `الدور الآن على ${stats.turn === 'w' ? 'الأبيض' : 'الأسود'}.`;

    return {
      headline,
      theoryParagraph,
      positionAnalysisParagraph,
      tacticalOutlookNote,
      materialLabel,
      centerControlSummary,
      developmentSummary,
      kingSafetySummary,
    };
  }

  if (language === 'fr') {
    const materialLabel =
      diff === 0
        ? 'Équilibre matériel'
        : diff > 0
        ? `Avantage matériel Blancs (+${diff})`
        : `Avantage matériel Noirs (+${Math.abs(diff)})`;
    const centerControlSummary = `Centre : Blancs sur ${
      stats.whiteCenterOcc.join(', ') || 'case périphérique'
    } · Noirs sur ${stats.blackCenterOcc.join(', ') || 'case périphérique'}.`;
    const developmentSummary = `Pièces mineures développées : Blancs ${stats.whiteDevelopedMinors}/4, Noirs ${stats.blackDevelopedMinors}/4.`;
    const kingSafetySummary = `Roi blanc en ${stats.whiteKingSquare} (${
      stats.whiteCastled ? 'roqué' : 'non roqué'
    }), Roi noir en ${stats.blackKingSquare} (${stats.blackCastled ? 'roqué' : 'non roqué'}).`;

    return {
      headline:
        ply === 0 ? `Position initiale — ${openingName}` : `Position ${ply}/${totalPlies} : ${moveLabel}`,
      theoryParagraph:
        ply === 0
          ? `${openingSummary} Les deux camps démarrent avec une structure intacte ; les Blancs ont le trait.`
          : `${moverIsWhite ? 'Les Blancs' : 'Les Noirs'} jouent ${moveSan ?? ''}${
              fromSquare && toSquare ? ` (${fromSquare} → ${toSquare})` : ''
            }. ${theoryNote}`,
      positionAnalysisParagraph: `${centerControlSummary} ${developmentSummary} ${kingSafetySummary} Matériel : ${materialLabel}${
        evalLabel ? ` (Éval : ${evalLabel})` : ''
      }.`,
      tacticalOutlookNote: isFinal
        ? `Fin de la ligne principale. Plan Blancs : ${whitePlan} Plan Noirs : ${blackPlan}`
        : nextExpectedSan
        ? `Suite théorique attendue : ${nextExpectedSan} (${stats.legalMovesCount} coups légaux disponibles).`
        : '',
      materialLabel,
      centerControlSummary,
      developmentSummary,
      kingSafetySummary,
    };
  }

  if (language === 'ru') {
    const materialLabel =
      diff === 0
        ? 'Материальное равенство'
        : diff > 0
        ? `Перевес белых (+${diff})`
        : `Перевес чёрных (+${Math.abs(diff)})`;
    const centerControlSummary = `Центр: белые занимают ${
      stats.whiteCenterOcc.join(', ') || 'фланговые поля'
    }, чёрные — ${stats.blackCenterOcc.join(', ') || 'подступы к центру'}.`;
    const developmentSummary = `Развитие лёгких фигур: белые ${stats.whiteDevelopedMinors}/4, чёрные ${stats.blackDevelopedMinors}/4.`;
    const kingSafetySummary = `Король белых на ${stats.whiteKingSquare} (${
      stats.whiteCastled ? 'рокирован' : 'не рокирован'
    }), король чёрных на ${stats.blackKingSquare} (${stats.blackCastled ? 'рокирован' : 'не рокирован'}).`;

    return {
      headline:
        ply === 0 ? `Начальная позиция — ${openingName}` : `Позиция ${ply}/${totalPlies}: ${moveLabel}`,
      theoryParagraph:
        ply === 0
          ? `${openingSummary} Белые начинают партию и задают дебютную структуру.`
          : `${moverIsWhite ? 'Белые' : 'Чёрные'} сыграли ${moveSan ?? ''}${
              fromSquare && toSquare ? ` (${fromSquare} → ${toSquare})` : ''
            }. ${theoryNote}`,
      positionAnalysisParagraph: `${centerControlSummary} ${developmentSummary} ${kingSafetySummary} Баланс: ${materialLabel}${
        evalLabel ? ` (Оценка: ${evalLabel})` : ''
      }.`,
      tacticalOutlookNote: isFinal
        ? `Основная линия завершена. План белых: ${whitePlan} План чёрных: ${blackPlan}`
        : nextExpectedSan
        ? `Следующий ход по теории: ${nextExpectedSan} (доступно ${stats.legalMovesCount} легальных ходов).`
        : '',
      materialLabel,
      centerControlSummary,
      developmentSummary,
      kingSafetySummary,
    };
  }

  if (language === 'zh') {
    const materialLabel =
      diff === 0 ? '子力均势' : diff > 0 ? `白方子力领先 (+${diff})` : `黑方子力领先 (+${Math.abs(diff)})`;
    const centerControlSummary = `中心控制：白方占据 ${stats.whiteCenterOcc.join('、') || '外围格'}，黑方占据 ${
      stats.blackCenterOcc.join('、') || '侧翼控制'
    }。`;
    const developmentSummary = `轻子出动：白方 ${stats.whiteDevelopedMinors}/4，黑方 ${stats.blackDevelopedMinors}/4。`;
    const kingSafetySummary = `白王位于 ${stats.whiteKingSquare}（${
      stats.whiteCastled ? '已易位' : '未易位'
    }），黑王位于 ${stats.blackKingSquare}（${stats.blackCastled ? '已易位' : '未易位'}）。`;

    return {
      headline: ply === 0 ? `初始局面 — ${openingName}` : `第 ${ply}/${totalPlies} 步：${moveLabel}`,
      theoryParagraph:
        ply === 0
          ? `${openingSummary} 双方子力完整，白方先行确立开局体系。`
          : `${moverIsWhite ? '白方' : '黑方'}走出 ${moveSan ?? ''}${
              fromSquare && toSquare ? `（${fromSquare} → ${toSquare}）` : ''
            }。${theoryNote}`,
      positionAnalysisParagraph: `${centerControlSummary}${developmentSummary}${kingSafetySummary}子力对比：${materialLabel}${
        evalLabel ? `（引擎评估：${evalLabel}）` : ''
      }。`,
      tacticalOutlookNote: isFinal
        ? `主线已完整演示完毕。白方后续计划：${whitePlan} 黑方应对计划：${blackPlan}`
        : nextExpectedSan
        ? `下一标准着法为 ${nextExpectedSan}（当前共有 ${stats.legalMovesCount} 种合法着法）。`
        : '',
      materialLabel,
      centerControlSummary,
      developmentSummary,
      kingSafetySummary,
    };
  }

  // English
  const materialLabel =
    diff === 0
      ? 'Equal material'
      : diff > 0
      ? `White ahead +${diff} material`
      : `Black ahead +${Math.abs(diff)} material`;
  const centerControlSummary = `Center occupation: White on ${
    stats.whiteCenterOcc.join(', ') || 'flank squares'
  }; Black on ${stats.blackCenterOcc.join(', ') || 'supporting squares'}.`;
  const developmentSummary = `Minor piece development: White ${stats.whiteDevelopedMinors}/4, Black ${stats.blackDevelopedMinors}/4.`;
  const kingSafetySummary = `White king on ${stats.whiteKingSquare} (${
    stats.whiteCastled ? 'castled' : 'uncastled'
  }); Black king on ${stats.blackKingSquare} (${stats.blackCastled ? 'castled' : 'uncastled'}).${
    stats.inCheck ? ' Check is currently on the board!' : ''
  }`;

  return {
    headline:
      ply === 0
        ? `Starting Position — ${openingName}`
        : `Position ${ply} of ${totalPlies}: ${moveLabel}${
            fromSquare && toSquare ? ` (${fromSquare} → ${toSquare})` : ''
          }`,
    theoryParagraph:
      ply === 0
        ? `${openingSummary} Both armies begin fully intact with White to move first and establish the opening structure.`
        : `${moverIsWhite ? 'White' : 'Black'} played ${moveSan ?? ''}${
            fromSquare && toSquare ? ` from ${fromSquare} to ${toSquare}` : ''
          }. ${theoryNote}`,
    positionAnalysisParagraph: `Board assessment: ${centerControlSummary} ${developmentSummary} ${kingSafetySummary} Material: ${materialLabel}${
      evalLabel ? ` (Engine eval: ${evalLabel})` : ''
    }.`,
    tacticalOutlookNote: isFinal
      ? `Main line of "${openingName}" is complete. White plan: ${whitePlan} Black plan: ${blackPlan} You can now continue and finish the game against the coach from this exact position.`
      : nextExpectedSan
      ? `Next expected move is ${nextExpectedSan} (${
          stats.turn === 'w' ? 'White to move' : 'Black to move'
        }; ${stats.legalMovesCount} legal moves available).`
      : '',
    materialLabel,
    centerControlSummary,
    developmentSummary,
    kingSafetySummary,
  };
}

export function buildDetailedBoardPositionSummary(
  language: SupportedLanguage,
  fen: string,
  evalResult: StockfishAnalysisResult | null,
  lastMoveSan?: string | null
): string {
  const stats = inspectChessPosition(fen);
  const diff = stats.whiteMaterial - stats.blackMaterial;
  const bestSan = evalResult?.bestMoveSan || evalResult?.bestMove || null;
  const evalLabel = evalResult?.evaluationLabel ?? '0.00';

  if (language === 'ar') {
    const turnName = stats.turn === 'w' ? 'الأبيض' : 'الأسود';
    const mat =
      diff === 0 ? 'توازن مادي' : diff > 0 ? `أفضلية مادية للأبيض (+${diff})` : `أفضلية للأسود (+${Math.abs(diff)})`;
    return `${lastMoveSan ? `آخر نقلة: ${lastMoveSan}. ` : ''}الدور على ${turnName} (${stats.legalMovesCount} نقلة متاحة). انتشار القطع الخفيفة: الأبيض ${stats.whiteDevelopedMinors}/4 والأسود ${stats.blackDevelopedMinors}/4. التوازن: ${mat}. التقييم الحالي ${evalLabel}${
      bestSan ? `، وأقوى تكملة مقترحة هي ${bestSan}` : ''
    }.`;
  }

  if (language === 'fr') {
    const turnName = stats.turn === 'w' ? 'Blancs' : 'Noirs';
    const mat = diff === 0 ? 'équilibre matériel' : diff > 0 ? `Blancs +${diff}` : `Noirs +${Math.abs(diff)}`;
    return `${lastMoveSan ? `Dernier coup : ${lastMoveSan}. ` : ''}Trait aux ${turnName} (${stats.legalMovesCount} coups légaux). Développement : B ${stats.whiteDevelopedMinors}/4, N ${stats.blackDevelopedMinors}/4. Matériel : ${mat}. Éval : ${evalLabel}${
      bestSan ? `, suite conseillée : ${bestSan}` : ''
    }.`;
  }

  if (language === 'ru') {
    const turnName = stats.turn === 'w' ? 'белых' : 'чёрных';
    const mat = diff === 0 ? 'равенство' : diff > 0 ? `белые +${diff}` : `чёрные +${Math.abs(diff)}`;
    return `${lastMoveSan ? `Последний ход: ${lastMoveSan}. ` : ''}Ход ${turnName} (${stats.legalMovesCount} легальных ходов). Развитие: Б ${stats.whiteDevelopedMinors}/4, Ч ${stats.blackDevelopedMinors}/4. Материал: ${mat}. Оценка: ${evalLabel}${
      bestSan ? `, рекомендуемый ход: ${bestSan}` : ''
    }.`;
  }

  if (language === 'zh') {
    const turnName = stats.turn === 'w' ? '白方' : '黑方';
    const mat = diff === 0 ? '子力均势' : diff > 0 ? `白方 +${diff}` : `黑方 +${Math.abs(diff)}`;
    return `${lastMoveSan ? `上一手：${lastMoveSan}。` : ''}轮到${turnName}（${stats.legalMovesCount} 种合法着法）。轻子出动：白 ${stats.whiteDevelopedMinors}/4，黑 ${stats.blackDevelopedMinors}/4。子力：${mat}。评估：${evalLabel}${
      bestSan ? `，推荐续着：${bestSan}` : ''
    }。`;
  }

  const turnName = stats.turn === 'w' ? 'White' : 'Black';
  const mat = diff === 0 ? 'equal material' : diff > 0 ? `White +${diff}` : `Black +${Math.abs(diff)}`;
  return `${lastMoveSan ? `Last move: ${lastMoveSan}. ` : ''}${turnName} to move (${stats.legalMovesCount} legal options). Minor pieces developed: W ${stats.whiteDevelopedMinors}/4, B ${stats.blackDevelopedMinors}/4. Balance: ${mat}. Eval: ${evalLabel}${
    bestSan ? `, suggested continuation: ${bestSan}` : ''
  }.`;
}

