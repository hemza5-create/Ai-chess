import { Chess, type PieceSymbol, type Square } from 'chess.js';
import type { SupportedLanguage } from '../i18n/translations.ts';
import {
  getPuzzleSubtype,
  type ChessPuzzle,
  type PuzzleMotifSubtype,
  type PuzzleTheme,
} from './puzzlesBank.ts';

export interface PuzzleMoveStepExplanation {
  ply: number;
  side: 'w' | 'b';
  san: string;
  uci: string;
  from: string;
  to: string;
  note: string;
}

export interface PuzzleDetailedExplanation {
  motifHeading: string;
  strategicIdea: string;
  tacticalExecution: string;
  counterplayNote: string;
  keyPrinciple: string;
  steps: PuzzleMoveStepExplanation[];
}

const PIECE_NAMES: Record<SupportedLanguage, Record<PieceSymbol, string>> = {
  ar: {
    p: 'البيدق',
    n: 'الحصان',
    b: 'الفيل',
    r: 'الرخ',
    q: 'الوزير',
    k: 'الملك',
  },
  en: {
    p: 'Pawn',
    n: 'Knight',
    b: 'Bishop',
    r: 'Rook',
    q: 'Queen',
    k: 'King',
  },
  ru: {
    p: 'пешка',
    n: 'конь',
    b: 'слон',
    r: 'ладья',
    q: 'ферзь',
    k: 'король',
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
    p: 'Pion',
    n: 'Cavalier',
    b: 'Fou',
    r: 'Tour',
    q: 'Dame',
    k: 'Roi',
  },
};

function findKingSquare(chess: Chess, color: 'w' | 'b'): string | null {
  const board = chess.board();
  const files = ['a', 'b', 'c', 'd', 'e', 'f', 'g', 'h'];
  const ranks = ['8', '7', '6', '5', '4', '3', '2', '1'];
  for (let r = 0; r < 8; r++) {
    for (let c = 0; c < 8; c++) {
      const cell = board[r][c];
      if (cell && cell.type === 'k' && cell.color === color) {
        return `${files[c]}${ranks[r]}`;
      }
    }
  }
  return null;
}

function getMotifHeading(
  theme: PuzzleTheme,
  subtype: PuzzleMotifSubtype,
  lang: SupportedLanguage
): string {
  const bySubtype: Partial<Record<PuzzleMotifSubtype, Record<SupportedLanguage, string>>> = {
    arabianMate: {
      ar: 'كش مات عربية (Arabian Mate) — تنسيق الرخ والحصان',
      en: 'Arabian Mate — Rook & Knight Corner Coordination',
      ru: 'Арабский мат — взаимодействие ладьи и коня',
      zh: '阿拉伯杀棋 —— 车马协同绝杀',
      fr: 'Mat arabe — Coordination Tour + Cavalier',
    },
    anastasiaMate: {
      ar: 'كش مات أناستازيا — حصار الحافة وضربة الرخ',
      en: "Anastasia's Mate — Knight Rim Trap + File Rook",
      ru: 'Мат Анастасии — блокировка конём и удар ладьёй',
      zh: '阿纳斯塔西亚杀 —— 马封边线与车绝杀',
      fr: "Mat d'Anastasia — Piège du Cavalier et Tour",
    },
    smotheredMate1: {
      ar: 'كش مات مخنوقة بالحصان — استغلال ازدحام القطع حول الملك',
      en: 'Smothered Mate — Knight Delivers Mate Against Boxed King',
      ru: 'Спёртый мат конём — использование запертого короля',
      zh: '闷杀战术 —— 跳马绝杀被困王',
      fr: 'Mat à l’étouffée — Coup fatal du Cavalier',
    },
    batteryMate1: {
      ar: 'بطارية الوزير والفيل على القطر الطويل',
      en: 'Queen & Bishop Diagonal Battery Checkmate',
      ru: 'Батарея ферзя и слона по ключевой диагонали',
      zh: '后象斜线电池连攻杀王',
      fr: 'Batterie Dame + Fou sur la grande diagonale',
    },
    smotheredMate2: {
      ar: 'إرث فيليدور (Philidor Smothered Mate) — تضحية الوزير وكش مات بالحصان',
      en: "Philidor's Legacy — Queen Sacrifice into Smothered Mate",
      ru: 'Спёртый мат Филидора — жертва ферзя и мат конём',
      zh: '菲利idor闷杀 —— 弃后迫堵后的跳马绝杀',
      fr: 'Héritage de Philidor — Sacrifice de Dame et mat étouffé',
    },
    bodenMate2: {
      ar: 'كش مات بودن (Boden Mate) — تضحية الوزير لفيلين متقاطعين',
      en: "Boden's Mate — Queen Sacrifice for Criss-Cross Bishops",
      ru: 'Мат Бодена — жертва ферзя под перекрёстные слоны',
      zh: '博登杀 —— 弃后清线成双象交叉杀',
      fr: 'Mat de Boden — Sacrifice de Dame pour les deux Fous',
    },
    rookSacAnastasia2: {
      ar: 'تضحية الرخ الجاذبة + كش مات على عمود الحافة',
      en: 'Attraction Rook Sacrifice into Edge-File Mate',
      ru: 'Завлекающая жертва ладьи с матом по краю доски',
      zh: '弃车引离王位后的边线后杀',
      fr: 'Sacrifice d’attraction de Tour vers mat de bord',
    },
    promoDeflect2: {
      ar: 'ترقية البيدق التكتيكية وتشتيت المدافع عن الصف الأخير',
      en: 'Tactical Promotion Decoy & Back-Rank Finish',
      ru: 'Тактическое превращение пешки с отвлечением',
      zh: '升变诱离与底线收官绝杀',
      fr: 'Promotion tactique et déviation sur la dernière rangée',
    },
    backRankBattery2: {
      ar: 'تشتيت المدافع عن الصف الأخير بالبطارية الثقيلة',
      en: 'Heavy-Piece Battery Deflection on the Back Rank',
      ru: 'Отвлечение защитника по последней горизонтали',
      zh: '重子纵队引离与底线绝杀',
      fr: 'Déviation par batterie lourde sur la dernière rangée',
    },
    sacrificeFork2: {
      ar: 'تضحية جاذبة تقود إلى شوكة ملكية بالحصان',
      en: 'Attraction Sacrifice into Royal Knight Fork',
      ru: 'Жертва-завлечение под королевскую вилку конём',
      zh: '弃子吸引接皇家马捉双',
      fr: 'Sacrifice d’attraction vers une fourchette royale',
    },
    royalKnightFork: {
      ar: 'شوكة ملكية بالحصان — تهديد مزدوج على الملك وقطعة ثمينة',
      en: 'Royal Knight Fork — Simultaneous Check & Piece Attack',
      ru: 'Королевская вилка конём — шах и нападение на фигуру',
      zh: '皇家捉双 —— 马同时将军并攻击大子',
      fr: 'Fourchette royale du Cavalier — Échec et attaque double',
    },
    discoveredCheckAttack: {
      ar: 'كشف هجوم مع كش مكشوف على الملك لاقتناص قطعة غير محمية',
      en: 'Discovered Check Winning an Unprotected Target',
      ru: 'Вскрытый шах с выигрышем незащищённой фигуры',
      zh: '闪击将军顺手吃掉无保护大子',
      fr: 'Échec à la découverte gagnant une pièce sans défense',
    },
    skewerAttack: {
      ar: 'سيخ تكتيكي بعيد المدى — إجبار الملك على الانسحاب وكسب القطعة خلفه',
      en: 'Long-Range Skewer — Forcing the King Off the Line',
      ru: 'Сквозной удар — вынужденный отход короля с потерей фигуры',
      zh: '串击战术 —— 逼王躲避并赢得后方子力',
      fr: 'Enfilade à longue portée — Le Roi doit céder la ligne',
    },
    absolutePin: {
      ar: 'ربط مطلق على عمود الملك — شل حركة القطعة الثمينة',
      en: 'Absolute Pin Against the King',
      ru: 'Абсолютная связка по линии короля',
      zh: '绝对牵制 —— 将大子钉死在王前',
      fr: 'Clouage absolu sur la colonne du Roi',
    },
  };

  const specific = bySubtype[subtype];
  if (specific) return specific[lang];

  const byTheme: Record<PuzzleTheme, Record<SupportedLanguage, string>> = {
    mateIn1: {
      ar: 'مات في نقلة واحدة — الضربة الحاسمة المباشرة',
      en: 'Mate in 1 — Direct Decisive Finish',
      ru: 'Мат в 1 ход — прямой решающий удар',
      zh: '一步杀 —— 直接制胜一击',
      fr: 'Mat en 1 coup — Finition décisive',
    },
    backRank: {
      ar: 'مات الصف الأخير — استغلال غياب متنفس الملك',
      en: 'Back-Rank Mate — Exploiting Lack of Luft',
      ru: 'Мат по последней горизонтали — отсутствие форточки',
      zh: '底线杀 —— 利用王翼缺少透气格',
      fr: 'Mat du couloir — Exploitation du manque d’air',
    },
    fork: {
      ar: 'شوكة تكتيكية — هجوم مزدوج على هدفين في وقت واحد',
      en: 'Tactical Fork — Double Attack on Two Targets',
      ru: 'Тактическая вилка — двойной удар',
      zh: '捉双战术 —— 一招攻击两个目标',
      fr: 'Fourchette tactique — Double attaque simultanée',
    },
    pin: {
      ar: 'ربط تكتيكي — تقييد المدافع أمام الملك أو قطعة أعلى قيمة',
      en: 'Tactical Pin — Immobilizing the Key Piece',
      ru: 'Связка — ограничение подвижности фигуры',
      zh: '牵制战术 —— 锁死对方关键子力',
      fr: 'Clouage tactique — Immobilisation d’une pièce clé',
    },
    discovered: {
      ar: 'كشف هجوم — فتح الخط بتحريك القطعة الحاجبة',
      en: 'Discovered Attack — Unleashing a Masked Piece',
      ru: 'Вскрытое нападение — открытие линии скрытой фигуре',
      zh: '闪击战术 —— 移开遮挡子发动双重威胁',
      fr: 'Attaque à la découverte — Libération d’une ligne cachée',
    },
    skewer: {
      ar: 'سيخ تكتيكي — مهاجمة القطعة الأمامية لاقتناص ما خلفها',
      en: 'Tactical Skewer — Piercing Through Aligned Targets',
      ru: 'Сквозной удар — атака выстроенных по линии фигур',
      zh: '串击战术 —— 穿透同线高价值子力',
      fr: 'Enfilade — Pénétration sur une ligne alignée',
    },
    sacrifice: {
      ar: 'تضحية حاسمة — التنازل عن قطعة لهدم دفاعات الملك',
      en: 'Decisive Sacrifice — Breaking the Defensive Shield',
      ru: 'Решающая жертва — разрушение обороны короля',
      zh: '决定性弃子 —— 摧毁对手防守屏障',
      fr: 'Sacrifice décisif — Destruction du bouclier défensif',
    },
    mateIn2: {
      ar: 'مات في نقلتين — مناورة إجبارية مترابطة',
      en: 'Mate in 2 — Forced Two-Move Combination',
      ru: 'Мат в 2 хода — форсированная комбинация',
      zh: '两步杀 —— 连续强制杀棋组合',
      fr: 'Mat en 2 coups — Combinaison forcée',
    },
    deflection: {
      ar: 'تشتيت المدافع — سحب القطعة الحامية بعيداً عن واجبها',
      en: 'Deflection — Drawing the Overloaded Defender Away',
      ru: 'Отвлечение — устранение перегруженного защитника',
      zh: '引离战术 —— 将超负荷防守子调离要害',
      fr: 'Déviation — Éloigner le défenseur surchargé',
    },
  };

  return byTheme[theme][lang];
}

function getStrategicText(
  puzzle: ChessPuzzle,
  subtype: PuzzleMotifSubtype,
  turn: 'w' | 'b',
  enemyKingSq: string,
  lang: SupportedLanguage
): { strategicIdea: string; counterplayNote: string; keyPrinciple: string } {
  const attackerLabel =
    lang === 'ar'
      ? turn === 'w'
        ? 'الأبيض'
        : 'الأسود'
      : lang === 'en'
      ? turn === 'w'
        ? 'White'
        : 'Black'
      : lang === 'ru'
      ? turn === 'w'
        ? 'Белые'
        : 'Чёрные'
      : lang === 'zh'
      ? turn === 'w'
        ? '白方'
        : '黑方'
      : turn === 'w'
      ? 'Les Blancs'
      : 'Les Noirs';

  const defenderLabel =
    lang === 'ar'
      ? turn === 'w'
        ? 'الأسود'
        : 'الأبيض'
      : lang === 'en'
      ? turn === 'w'
        ? 'Black'
        : 'White'
      : lang === 'ru'
      ? turn === 'w'
        ? 'чёрных'
        : 'белых'
      : lang === 'zh'
      ? turn === 'w'
        ? '黑方'
        : '白方'
      : turn === 'w'
      ? 'les Noirs'
      : 'les Blancs';

  const ideasAr: Record<PuzzleTheme, string> = {
    mateIn1: `يتموضع ملك ${defenderLabel} في المربع ${enemyKingSq} مع محدودية حادة في مربعات الهروب. تمتلك قطع ${attackerLabel} تفوقاً هندسياً مباشراً يسمح بتغطية جميع منافذ الفرار وتوجيه كش مات فوري دون منح الخصم أي وقت للدفاع.`,
    backRank: `بيادق ${defenderLabel} تحبس ملكه (${enemyKingSq}) في الصف الخلفي دون مربع متنفس (Luft). استراتيجية الموقف تعتمد على استغلال ضعف هذا الصف عبر إجبار المدافع الوحيد أو اختراق الحاجز الخلفي مباشرة.`,
    fork: `تنتشر قطع ${defenderLabel} على مربعات مكشوفة وغير مترابطة مع موقع الملك في ${enemyKingSq}. المبدأ الاستراتيجي هنا هو خلق تهديد مزدوج متزامن يجبر الخصم على إنقاذ الملك أو القطعة الكبرى والتضحية بالأخرى.`,
    pin: `تقع قطعة عالية القيمة للخصم على نفس الخط المباشر مع ملك ${defenderLabel} في ${enemyKingSq}. هذا الاصطفاف يتيح فرض «ربط مطلق» يشل القطعة قانونياً ويحوّلها إلى هدف ثابت يسهل اقتناصه.`,
    discovered: `تقف إحدى قطع ${attackerLabel} حاجزاً مؤقتاً أمام قطعة بعيدة المدى موجّهة نحو الملك في ${enemyKingSq}. تحريك القطعة الأمامية بضربة نشطة يكشف هجوماً مدمراً على هدفين في آنٍ واحد.`,
    skewer: `يصطف ملك ${defenderLabel} في ${enemyKingSq} أمام قطعة عالية القيمة على خط مفتوح. إجبار الملك على التحرك الإجباري عبر كش مباشر يفتح الطريق لالتهام القطعة المتمركزة خلفه.`,
    sacrifice: `رغم تماسك غلاف الحماية الظاهري حول ${enemyKingSq}، إلا أن المدافع الأساسي يعاني من فرط العبء. التضحية الذكية تقتلع المدافع أو تجذب الملك إلى مربع مكشوف لتنفيذ الضربة القاضية.`,
    mateIn2: `يمتلك ${attackerLabel} سلسلة إجبارية من نقلتين لا تترك لـ${defenderLabel} سوى ردّ وحيد مُجبر. تبدأ الفكرة بنقلة تمهيدية عنيفة (كش أو تضحية جاذبة) تفتح المجال أمام التنفيذ النهائي.`,
    deflection: `تتحمل قطعة واحدة لدى ${defenderLabel} مسؤولية حماية الصف الأخير أو مربع حاسم. الاستراتيجية الصحيحة هي إغراء هذه القطعة المثقلة بالانسحاب عبر تهديد فوري يعرض خطها الخلفي للانهيار.`,
  };

  const ideasEn: Record<PuzzleTheme, string> = {
    mateIn1: `${defenderLabel}'s King on ${enemyKingSq} has all flight squares restricted. ${attackerLabel} holds ideal piece coordination to cover every escape square and deliver immediate checkmate.`,
    backRank: `${defenderLabel}'s pawns trap their own King on ${enemyKingSq} without a breathing square (luft). The strategic plan targets the vulnerable back rank directly or removes its sole defender.`,
    fork: `${defenderLabel}'s King (${enemyKingSq}) and a high-value piece stand on vulnerable forkable geometry. Creating a simultaneous double threat forces material loss because only one target can be saved.`,
    pin: `A high-value target lies aligned in front of ${defenderLabel}'s King on ${enemyKingSq}. Pinning it along that line paralyzes its movement legally and guarantees decisive material gain.`,
    discovered: `A friendly piece masks a long-range battery aimed toward ${enemyKingSq}. Moving the front piece with tempo unleashes two simultaneous threats the opponent cannot both parry.`,
    skewer: `${defenderLabel}'s King on ${enemyKingSq} shields a valuable piece behind it along an open line. A direct check forces the King aside and wins the exposed piece behind.`,
    sacrifice: `Although the king shelter around ${enemyKingSq} appears intact, a key defender is overloaded or tied down. Sacrificing material tears open the shield or drags the King into a mating net.`,
    mateIn2: `${attackerLabel} has a strictly forcing two-move sequence where the opponent's reply is uniquely forced, paving the way for an unstoppable second-move checkmate.`,
    deflection: `One overloaded defender carries the entire defensive burden near ${enemyKingSq}. Luring it off its post collapses the back rank or leaves a critical square undefended.`,
  };

  const strategicIdea =
    lang === 'ar'
      ? ideasAr[puzzle.theme]
      : lang === 'en'
      ? ideasEn[puzzle.theme]
      : lang === 'ru'
      ? `Позиция короля соперника (${enemyKingSq}) уязвима к мотиву «${getMotifHeading(puzzle.theme, subtype, 'ru')}». ${attackerLabel} использует координацию фигур и форсированные угрозы (шах, связка или отвлечение), чтобы мгновенно решить исход партии.`
      : lang === 'zh'
      ? `对手位于 ${enemyKingSq} 的王暴露在战术打击范围内。${attackerLabel}应利用子力协同与强制手段（将军、牵制或引离）直接打破防线并锁定胜局。`
      : `Le Roi adverse en ${enemyKingSq} souffre d'une vulnérabilité tactique exploitable immédiatement par ${attackerLabel} grâce à une coordination précise et des coups forcés.`;

  const counterplayNote =
    lang === 'ar'
      ? 'أي نقلة هادئة أو غير إجبارية تمنح الخصم وقتاً لفتح متنفس للملك أو تفعيل قطعه الثقيلة للدفاع، لذا يجب اختيار الضربة الإجبارية التي تقيد خيارات الخصم تماماً.'
      : lang === 'en'
      ? 'Quiet moves give the defender tempo to create luft, interpose, or counterattack; only the forcing tactical sequence leaves zero defensive resources.'
      : lang === 'ru'
      ? 'Тихий ход даст сопернику темп для защиты и создания форточки; только форсированный удар лишает его контригры.'
      : lang === 'zh'
      ? '缓着会让防守方获得喘息并组织反击，唯有强制着法才能彻底剥夺对手的防守资源。'
      : 'Un coup calme laisserait le temps à l’adversaire de se dégager ; seule la séquence forcée neutralise toute défense.';

  const keyPrincipleByTheme: Record<PuzzleTheme, Record<SupportedLanguage, string>> = {
    mateIn1: {
      ar: 'مبدأ التنسيق الإجباري: تقييد منافذ الملك قبل الضربة الأخيرة.',
      en: 'Mating Net Principle: Seal every escape square with coordinated pieces.',
      ru: 'Принцип матовой сети: перекрытие всех полей отступления.',
      zh: '杀网原则：用协同子力封锁所有逃跑格。',
      fr: 'Principe du filet de mat : contrôler chaque case de fuite.',
    },
    backRank: {
      ar: 'مبدأ الصف الأخير: المعاقبة الفورية لغياب متنفس الملك.',
      en: 'Back-Rank Principle: Punish an unventilated back rank with heavy pieces.',
      ru: 'Принцип последней линии: наказание за отсутствие форточки.',
      zh: '底线原则：重子惩罚无透气格的底线王。',
      fr: 'Principe du couloir : punir l’absence d’air sur la dernière rangée.',
    },
    fork: {
      ar: 'مبدأ الشوكة: مهاجمة هدفين متزامنين لا يمكن حمايتهما معاً.',
      en: 'Double-Attack Principle: Two simultaneous threats beat a single defense.',
      ru: 'Принцип вилки: две одновременные угрозы сильнее одной защиты.',
      zh: '捉双原则：双重同步威胁无法同时化解。',
      fr: 'Principe de double attaque : deux menaces simultanées sont imparables.',
    },
    pin: {
      ar: 'مبدأ الربط: الخط المستقيم يحول القطعة المربوطة إلى هدف عاجز.',
      en: 'Pinning Principle: A pinned piece is only an illusion of defense.',
      ru: 'Принцип связки: связанная фигура не способна полноценно защищать.',
      zh: '牵制原则：被绝对牵制的子力无法发挥防守作用。',
      fr: 'Principe du clouage : une pièce clouée ne peut plus défendre efficacement.',
    },
    discovered: {
      ar: 'مبدأ الكشف: اجعل القطعة المغادرة تهدد هدفاً آخر أثناء فتح الخط.',
      en: 'Discovered Tempo Principle: Combine an uncovered line with a secondary threat.',
      ru: 'Принцип вскрытого удара: освобождение линии с созданием новой угрозы.',
      zh: '闪击原则：让让路子与后方子同时制造威胁。',
      fr: 'Principe de découverte : libérer une ligne tout en créant une seconde menace.',
    },
    skewer: {
      ar: 'مبدأ السيخ: هاجم القطعة الأعلى قيمة أولاً لتجبرها على كشف ما خلفها.',
      en: 'Skewer Principle: Strike the front high-value piece to claim what hides behind.',
      ru: 'Принцип сквозного удара: удар по ценной фигуре впереди ради добычи позади.',
      zh: '串击原则：先攻前方高价子力，迫使其暴露后方目标。',
      fr: 'Principe d’enfilade : attaquer la pièce de tête pour capturer celle derrière.',
    },
    sacrifice: {
      ar: 'مبدأ التضحية التكتيكية: تدمير البنية الدفاعية أهم من الحفاظ على المادة.',
      en: 'Destruction Principle: King safety and tempo outweigh temporary material.',
      ru: 'Принцип жертвы: атака на короля важнее временного материала.',
      zh: '弃子原则：王的安全与先手价值高于暂时的子力得失。',
      fr: 'Principe de sacrifice : l’attaque sur le Roi prime sur le matériel temporaire.',
    },
    mateIn2: {
      ar: 'مبدأ النقلات الإجبارية: احسب رد الخصم الوحيد قبل التضحية.',
      en: 'Forcing Calculation: Verify every forced reply before committing.',
      ru: 'Форсированный расчёт: проверяйте единственный ответ соперника до конца.',
      zh: '强制计算：在走子前算清对手的唯一强制应着。',
      fr: 'Calcul forcé : vérifiez l’unique réplique adverse jusqu’au mat.',
    },
    deflection: {
      ar: 'مبدأ التشتيت: القطعة المثقلة بمهمتين تنهار عند سحبها لإحداهما.',
      en: 'Overload Principle: One defender cannot guard two vital tasks simultaneously.',
      ru: 'Принцип перегрузки: одна фигура не выдерживает двойной нагрузки.',
      zh: '过载引离原则：单一防守子无法同时兼顾两项重任。',
      fr: 'Principe de surcharge : un défenseur unique cède sous deux responsabilités.',
    },
  };

  return {
    strategicIdea,
    counterplayNote,
    keyPrinciple: keyPrincipleByTheme[puzzle.theme][lang],
  };
}

export function buildPuzzleExplanation(
  puzzle: ChessPuzzle,
  language: SupportedLanguage
): PuzzleDetailedExplanation {
  const subtype = getPuzzleSubtype(puzzle.id);
  const chess = new Chess(puzzle.fen);
  const initialTurn = chess.turn();
  const enemyColor: 'w' | 'b' = initialTurn === 'w' ? 'b' : 'w';
  const enemyKingSq = findKingSquare(chess, enemyColor) ?? 'g8';
  const pieceNames = PIECE_NAMES[language];

  const steps: PuzzleMoveStepExplanation[] = [];

  for (let i = 0; i < puzzle.moves.length; i++) {
    const uci = puzzle.moves[i];
    const from = uci.slice(0, 2) as Square;
    const to = uci.slice(2, 4) as Square;
    const promotion = uci.length > 4 ? (uci[4] as PieceSymbol) : undefined;
    const side = chess.turn();

    let moveObj;
    try {
      moveObj = chess.move({ from, to, promotion });
    } catch {
      moveObj = null;
    }
    if (!moveObj) break;

    const actor = pieceNames[moveObj.piece];
    const capturedName = moveObj.captured ? pieceNames[moveObj.captured] : null;
    const isCheckmate = chess.isCheckmate();
    const isCheck = chess.inCheck();
    const isSolverMove = i % 2 === 0;

    let note = '';
    if (language === 'ar') {
      const actionVerb = isSolverMove ? 'ينتقل' : 'يرد الخصم إجبارياً بتحريك';
      const captureClause = capturedName ? ` ليلتهم ${capturedName}` : '';
      const promoClause = moveObj.promotion
        ? ` مع الترقية إلى ${pieceNames[moveObj.promotion]}`
        : '';
      const outcomeClause = isCheckmate
        ? ' — محققاً كش مات حاسمة!'
        : isCheck
        ? ' مع كش مباشر للملك يُقيّد خيارات الرد.'
        : isSolverMove
        ? ' لفرض تهديد مزدوج حاسم أو شل حركة الخصم.'
        : ' مما يفتح الطريق أمام الضربة الحاسمة التالية.';
      note = `${actionVerb} ${actor} من ${from} إلى ${to} (${moveObj.san})${captureClause}${promoClause}${outcomeClause}`;
    } else if (language === 'en') {
      const lead = isSolverMove ? 'Play' : 'Forced reply:';
      const cap = capturedName ? ` capturing the ${capturedName}` : '';
      const promo = moveObj.promotion
        ? ` and promoting to ${pieceNames[moveObj.promotion]}`
        : '';
      const outcome = isCheckmate
        ? ' — delivering checkmate!'
        : isCheck
        ? ' with a forcing check.'
        : isSolverMove
        ? ' creating an unstoppable tactical threat.'
        : ', exposing the decisive follow-up.';
      note = `${lead} ${actor} ${from} → ${to} (${moveObj.san})${cap}${promo}${outcome}`;
    } else if (language === 'ru') {
      const lead = isSolverMove ? 'Ход' : 'Вынужденный ответ:';
      const cap = capturedName ? ` со взятием (${capturedName})` : '';
      const outcome = isCheckmate ? ' — мат!' : isCheck ? ' с шахом.' : '.';
      note = `${lead} ${actor} ${from} → ${to} (${moveObj.san})${cap}${outcome}`;
    } else if (language === 'zh') {
      const lead = isSolverMove ? '走法' : '对手被迫应着';
      const cap = capturedName ? `吃掉${capturedName}` : '';
      const outcome = isCheckmate ? '，直接将死！' : isCheck ? '，形成将军！' : '。';
      note = `${lead}：${actor}从 ${from} 到 ${to} (${moveObj.san})${cap}${outcome}`;
    } else {
      const lead = isSolverMove ? 'Jouez' : 'Réponse forcée :';
      const cap = capturedName ? ` en capturant (${capturedName})` : '';
      const outcome = isCheckmate ? ' — échec et mat !' : isCheck ? ' avec échec.' : '.';
      note = `${lead} ${actor} ${from} → ${to} (${moveObj.san})${cap}${outcome}`;
    }

    steps.push({
      ply: i + 1,
      side,
      san: moveObj.san,
      uci,
      from,
      to,
      note,
    });
  }

  const motifHeading = getMotifHeading(puzzle.theme, subtype, language);
  const { strategicIdea, counterplayNote, keyPrinciple } = getStrategicText(
    puzzle,
    subtype,
    initialTurn,
    enemyKingSq,
    language
  );

  const tacticalExecution =
    steps.length > 0
      ? steps.map((s) => `${s.ply}. ${s.note}`).join(' ')
      : strategicIdea;

  return {
    motifHeading,
    strategicIdea,
    tacticalExecution,
    counterplayNote,
    keyPrinciple,
    steps,
  };
}
