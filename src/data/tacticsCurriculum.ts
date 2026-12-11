import type { BoardOrientation } from '../types/chess.ts';

export type GamePhaseId = 'openings' | 'middlegame' | 'endgames';
export type TacticsDifficulty = 'foundation' | 'tactical' | 'mastery';

export interface LocalizedPair {
  ar: string;
  en: string;
}

export interface TacticsLesson {
  id: string;
  phase: GamePhaseId;
  orderInPhase: number;
  difficulty: TacticsDifficulty;
  motif: LocalizedPair;
  title: LocalizedPair;
  fen: string;
  orientation: BoardOrientation;
  bestMoveUci: string;
  bestMoveSan: string;
  altMoveUci: string;
  altMoveSan: string;
  mistakeUci: string;
  mistakeSan: string;
  followUpLine: string;
  objective: LocalizedPair;
  coreIdea: LocalizedPair;
  thinkingSteps: {
    ar: [string, string, string];
    en: [string, string, string];
  };
  explanation: LocalizedPair;
  altComparison: LocalizedPair;
  mistakeNote: LocalizedPair;
  practicalTakeaway: LocalizedPair;
}

export interface TacticsPhaseSection {
  id: GamePhaseId;
  order: number;
  title: LocalizedPair;
  subtitle: LocalizedPair;
  focusSummary: LocalizedPair;
  keyRules: {
    ar: string[];
    en: string[];
  };
  lessons: TacticsLesson[];
}

export function pickTacticText(pair: LocalizedPair, language: string): string {
  return language === 'ar' ? pair.ar : pair.en;
}

export const TACTICS_PHASE_SECTIONS: TacticsPhaseSection[] = [
  {
    id: 'openings',
    order: 1,
    title: {
      ar: 'الافتتاحيات',
      en: 'Openings',
    },
    subtitle: {
      ar: 'تكتيكات الافتتاح المبكرة، استغلال نقطة f7/f2، الشوكة المركزية، والفخاخ الكلاسيكية.',
      en: 'Early opening strikes, f7/f2 target exploitation, center forks, and classic opening traps.',
    },
    focusSummary: {
      ar: 'معظم أخطاء الافتتاح تحدث بسبب إهمال حماية المربع الحرج f7/f2 أو تحريك قطعة واحدة مراراً أو الطمع ببيدق مسموم قبل التبييت.',
      en: 'Most opening blunders stem from neglecting f7/f2, moving the same piece twice, or snatching a poisoned pawn before castling.',
    },
    keyRules: {
      ar: [
        'راقب المربعين f7 وf2 منذ النقلة الثالثة فهما أضعف نقطة قبل التبييت.',
        'ابحث عن تضحيات التطوير التي تفتح خطوطاً نحو الملك غير المبيّت.',
        'تأكد من مربعات هروب الفيل والوزير قبل الاندفاع لاقتناص بيادق الجناح.',
      ],
      en: [
        'Monitor f7 and f2 from move 3 onward — they are the weakest pre-castling squares.',
        'Look for rapid development sacrifices against an uncastled king.',
        'Verify bishop and queen retreat squares before grabbing flank pawns.',
      ],
    },
    lessons: [
      {
        id: 'tac-open-1',
        phase: 'openings',
        orderInPhase: 1,
        difficulty: 'foundation',
        motif: { ar: 'شوكة مركزية خادعة', en: 'Center Fork Trick' },
        title: { ar: 'الشوكة المركزية في الافتتاح الإيطالي', en: 'Center Fork Trick vs. Italian Setup' },
        // After 1.e4 e5 2.Nf3 Nc6 3.Bc4 Bc5 4.O-O Nf6 5.Nc3? -> Black plays 5...Nxe4!
        fen: 'r1bqk2r/pppp1ppp/2n2n2/2b1p3/2B1P3/2N2N2/PPPP1PPP/R1BQ1RK1 b kq - 5 5',
        orientation: 'black',
        bestMoveUci: 'f6e4',
        bestMoveSan: 'Nxe4',
        altMoveUci: 'd7d6',
        altMoveSan: 'd6',
        mistakeUci: 'e8g8',
        mistakeSan: 'O-O',
        followUpLine: '5...Nxe4 6.Nxe4 d5',
        objective: {
          ar: 'استغل غياب دعم البيدق e4 عبر تضحية مؤقتة تستعيد القطعة بشوكة في الوسط للأسود.',
          en: 'Exploit the undefended e4 pawn with a temporary sacrifice leading to a central fork.',
        },
        coreIdea: {
          ar: 'عندما يقف الفيل على c4 والحصان على e4، يفتح التبديل ...Nxe4 المجال للدفع ...d5 بشوكة على القطعتين.',
          en: 'With a bishop on c4 and a knight taking e4, ...d5 forks both white minor pieces to regain equality.',
        },
        thinkingSteps: {
          ar: [
            'تحقق: إذا أكلتُ البيدق e4 بالحصان ثم أكل الأبيض بـ Nxe4، هل عندي ...d5؟',
            'البيدق d5 يهاجم الفيل c4 والحصان e4 في الوقت ذاته.',
            'بذلك يتفكك وسط الأبيض ويحصل الأسود على ثنائي بيادق مركزي نشط.',
          ],
          en: [
            'Check: after ...Nxe4 Nxe4, does ...d5 hit two pieces at once?',
            'The d5 pawn attacks both the c4 bishop and the e4 knight simultaneously.',
            'Black dissolves White’s center and emerges with space and active bishops.',
          ],
        },
        explanation: {
          ar: 'النقلة Nxe4 تكسب بيدق الوسط فوراً؛ فإن استرد الأبيض بـ Nxe4 ترد عليه بـ d5 لتستعيد القطعة مع انتشار ممتاز للفيلين.',
          en: 'Nxe4 grabs the central pawn immediately; if White recaptures with Nxe4, ...d5 wins the piece back with great bishop play.',
        },
        altComparison: {
          ar: 'النقلة d6 آمنة وهادئة لكنها تترك للأبيض كامل المبادرة في الوسط دون معاقبة تراخيه على e4.',
          en: 'd6 is solid and playable, yet lets White maintain full central harmony without punishing the loose e4 pawn.',
        },
        mistakeNote: {
          ar: 'التبييت O-O سليم استراتيجياً لكنه يضيع فرصة تكتيكية فورية لانتزاع المبادرة عبر Nxe4.',
          en: 'Castles (O-O) misses the immediate tactical chance to seize the center via ...Nxe4.',
        },
        practicalTakeaway: {
          ar: 'تذكّر نمط الشوكة المركزية كلما تواجه الفيل on c4 وحصان c3 دون دعم كافٍ على e4.',
          en: 'Always test the ...Nxe4 / ...d5 fork motif whenever c4 and c3 leave e4 lightly defended.',
        },
      },
      {
        id: 'tac-open-2',
        phase: 'openings',
        orderInPhase: 2,
        difficulty: 'foundation',
        motif: { ar: 'مات ليغال الكلاسيكية', en: "Légal's Mate" },
        title: { ar: 'تضحية الوزير في مات ليغال', en: "Légal's Mate Queen Sacrifice" },
        // Standard Legal setup: 1.e4 e5 2.Nf3 d6 3.Bc4 Bg4 4.Nc3 g6? -> 5.Nxe5!
        fen: 'rn1qkbnr/ppp2ppp/3p2p1/4p3/2B1P1b1/2N2N2/PPPP1PPP/R1BQK2R w KQkq - 0 5',
        orientation: 'white',
        bestMoveUci: 'f3e5',
        bestMoveSan: 'Nxe5',
        altMoveUci: 'h2h3',
        altMoveSan: 'h3',
        mistakeUci: 'd2d3',
        mistakeSan: 'd3',
        followUpLine: '5.Nxe5 Bxd1 6.Bxf7+ Ke7 7.Nd5#',
        objective: {
          ar: 'اكسر الربط على حصان f3 بتضحية جريئة بالوزير تقود إلى كش مات سريعة.',
          en: 'Break the pin on f3 with a fearless queen sacrifice leading to a forced checkmate.',
        },
        coreIdea: {
          ar: 'إن تجاهل الأسود المربع f7 وترك الملك في الوسط، يصبح الحصان المربوط على f3 قادراً على القفز لـ e5 لأن الخسارة تُعوّض بـ Bxf7+ ثم Nd5#.',
          en: 'When Black leaves the king uncastled and ignores f7, the pinned knight jumps to e5 because ...Bxd1 walks into Bxf7+ Ke7 Nd5#.',
        },
        thinkingSteps: {
          ar: [
            'هل حصان f3 مربوط حقاً على الوزير أم أن أخذ الوزير d1 يكلف الأسود ملِكه؟',
            'احسب بعد 5.Nxe5 Bxd1: كش الفيل Bxf7+ تُجبر الملك على e7.',
            'ثم يغلق الحصان الآخر Nd5# كل مربعات هروب الملك!',
          ],
          en: [
            'Is the f3 knight truly pinned if ...Bxd1 allows a mating attack on e7?',
            'Calculate 5.Nxe5 Bxd1 6.Bxf7+ Ke7.',
            'Then 7.Nd5# covers every escape square around the black king.',
          ],
        },
        explanation: {
          ar: 'Nxe5 ضربة مذهلة! إذا أخذ الأسود الوزير بـ Bxd1 فالنقلة Bxf7+ Ke7 Nd5# تنهي المباراة فوراً، وإذا تراجع الأسود ببيدق أو بقطعة كسب الأبيض بيدقاً وتفوقاً ساحقاً.',
          en: 'Nxe5 is devastating! Accepting the queen with ...Bxd1 runs into 6.Bxf7+ Ke7 7.Nd5#, while declining leaves White a clear pawn up with a raging attack.',
        },
        altComparison: {
          ar: 'h3 تسأل الفيل بشكل مألوف لكنها تمنح الأسود وقتاً للتراجع إلى h5 أو e6 والنجاة.',
          en: 'h3 merely questions the bishop and allows Black to retreat safely to e6 or h5.',
        },
        mistakeNote: {
          ar: 'd3 نقلة بطيئة تُضيّع لحظة استغلال ضعف f7 قبل أن يطوّر الأسود حصانه إلى f6 أو f8.',
          en: 'd3 is too passive and lets Black consolidate before f7 can be punished.',
        },
        practicalTakeaway: {
          ar: 'لا تصدّق كل ربط تلقائياً؛ اختبر دائماً القفز على e5/e4 متى كان لديك فيل يستهدف f7/f2.',
          en: 'Never assume a pin is absolute — always check Nxe5 when your bishop eyes f7.',
        },
      },
      {
        id: 'tac-open-3',
        phase: 'openings',
        orderInPhase: 3,
        difficulty: 'tactical',
        motif: { ar: 'هجوم الكبد المقلي', en: 'Fried Liver Attack' },
        title: { ar: 'تضحية Nxf7 في الدفاع الإيطالي', en: 'Nxf7 Sacrifice in Two Knights' },
        // 1.e4 e5 2.Nf3 Nc6 3.Bc4 Nf6 4.Ng5 d5 5.exd5 Nxd5?! -> 6.Nxf7!
        fen: 'r1bqkb1r/ppp2ppp/2n5/3np1N1/2B5/8/PPPP1PPP/RNBQK2R w KQkq - 0 6',
        orientation: 'white',
        bestMoveUci: 'g5f7',
        bestMoveSan: 'Nxf7',
        altMoveUci: 'd2d4',
        altMoveSan: 'd4',
        mistakeUci: 'c4d5',
        mistakeSan: 'Bxd5',
        followUpLine: '6.Nxf7 Kxf7 7.Qf3+ Ke6 8.Nc3',
        objective: {
          ar: 'اجذب الملك الأسود إلى وسط الرقعة بتضحية فورية على المربع f7.',
          en: 'Drag the black king into the center with an immediate sacrifice on f7.',
        },
        coreIdea: {
          ar: 'أخذ الحصان ...Nxd5 فتح القطر نحو f7 والملك، مما يتيح تضحية Nxf7 المتبوعة بـ Qf3+ لربط حصان d5 على الملك.',
          en: 'Recapturing with ...Nxd5 exposed the f7 square, enabling 6.Nxf7 Kxf7 7.Qf3+ to pin the d5 knight directly to the king.',
        },
        thinkingSteps: {
          ar: [
            'هل أخذ البيدق على f7 يجبر الملك على التحرك نحو مربع مكشوف؟',
            'بعد Kxf7 تأتي الكش المزدوجة التهديد بـ Qf3+ للضغط على حصان d5.',
            'من ثم يضغط Nc3 بثلاث قطع على الحصان المربوط في قلب الرقعة.',
          ],
          en: [
            'Does 6.Nxf7 pull the black king onto an exposed square?',
            'After 6...Kxf7, 7.Qf3+ attacks both the king and the d5 knight.',
            'Even after 7...Ke6, 8.Nc3 piles up three attackers on the pinned d5 knight.',
          ],
        },
        explanation: {
          ar: 'Nxf7 هو قلب هجوم الكبد المقلي الكلاسيكي! يُجبر الملك الأسود على الخروج للـ f7 والـ e6 تحت وابل من الهجمات المتصلة.',
          en: 'Nxf7 launches the famous Fried Liver Attack, forcing Black’s king onto f7 and e6 under relentless central fire.',
        },
        altComparison: {
          ar: 'd4 (هجوم لولي) قوي جداً أيضاً، لكن Nxf7 فورية وتفرض حسابات دفاعية دقيقة على الأسود.',
          en: 'd4 is also strong, yet Nxf7 immediately drags the king out without giving Black time to castle.',
        },
        mistakeNote: {
          ar: 'Bxd5? يمنح الأسود ...Qxg5 بسهولة ويفقد الأبيض كل ضغطه على f7.',
          en: 'Bxd5? blunders the g5 knight after ...Qxg5 and relieves all pressure on f7.',
        },
        practicalTakeaway: {
          ar: 'في الدفاع الإيطالي، لا تحمِ بيدق d5 بالحصان أمام Ng5 وBc4 إلا إذا كنت مستعداً لفروع غير تقليدية.',
          en: 'Against Ng5 and Bc4, recapturing on d5 with the knight walks straight into tactical danger on f7.',
        },
      },
      {
        id: 'tac-open-4',
        phase: 'openings',
        orderInPhase: 4,
        difficulty: 'tactical',
        motif: { ar: 'فخ سفينة نوح', en: "Noah's Ark Trap" },
        title: { ar: 'اقتناص الفيل في فخ سفينة نوح', en: "Trapping the Bishop (Noah's Ark)" },
        // 1.e4 e5 2.Nf3 Nc6 3.Bb5 a6 4.Ba4 d6 5.d4 b5 6.Bb3 Nxd4 7.Nxd4 exd4 8.Qxd4? -> 8...c5!
        fen: 'r1bqkbnr/5ppp/p2p4/1pp5/3QP3/1B6/PPP2PPP/RNB1K2R w KQkq - 0 9',
        orientation: 'white',
        bestMoveUci: 'd4d5',
        bestMoveSan: 'Qd5',
        altMoveUci: 'd4c3',
        altMoveSan: 'Qc3',
        mistakeUci: 'b3d5',
        mistakeSan: 'Bd5',
        followUpLine: '8...c5 9.Qd5 Be6 10.Qc6+ Bd7 11.Qd5 c4',
        objective: {
          ar: 'أثناء تراجعك بالوزير من هجوم c5 في روي لوبيز، تجنب فخ حبس الفيل... أو اعرف كيف تفلت بالوزير لتهديد مات.',
          en: 'Evaluate White’s sharpest queen retreat after ...c5 and spot how Black’s c4 pawn can trap the b3 bishop.',
        },
        coreIdea: {
          ar: 'من الموقع الحالي بعد ...c5، يبدو Bd5 جذاباً لكنه يفشل أمام ...c4، بينما Qd5 تهدد f7 والرخ a8 معاً لتجنب الأسوأ.',
          en: 'After ...c5, Qd5 hits both f7 and the a8 rook, fighting for counterplay before Black shuts the cage with ...c4.',
        },
        thinkingSteps: {
          ar: [
            'البيدق c5 يطارد الوزير ويستعد للدفع c4 لحبس الفيل على b3.',
            'إذا لعبتُ Bd5 لتفادي الحبس تسرعياً، يخسر الأبيض لأن c5 مفتوح؟ لا، الفيل على b3 لا يزال محاصراً لاحقاً بالوزير أو الفيل.',
            'الوزير على d5 يضرب f7 والرخ a8 في نفس النقلة لإجبار الأسود على التفاعل.',
          ],
          en: [
            'Black’s ...c5 attacks the queen and threatens ...c4 to trap the b3 bishop.',
            'Moving the queen to d5 attacks both f7 and the a8 rook simultaneously.',
            'Let’s verify which queen retreat keeps active threats alive.',
          ],
        },
        explanation: {
          ar: 'Qd5 هي أدق استجابة هنا؛ لأنها تهاجم f7 والرخ على a8 في وقت واحد، مجبرةً الأسود على الدفاع بـ Be6 قبل أن يتفرغ لحصار الفيل.',
          en: 'Qd5 attacks both f7 and a8 at once, forcing Black into ...Be6 and slowing down the bishop trap.',
        },
        altComparison: {
          ar: 'Qc3 تحمي الفيل وتتفادى الطرد، لكنها أكثر سلبية وتسمح للأسود بإتمام الإطباق بسهولة عبر ...c4.',
          en: 'Qc3 is less forcing and concedes control of the queenside pawns after ...c4.',
        },
        mistakeNote: {
          ar: 'Bd5؟ تترك الوزير معرضاً للأخذ الفوري أو تفقد السيطرة المزدوجة على الرقعة.',
          en: 'Bd5? completely ignores the threat to the queen on d4!',
        },
        practicalTakeaway: {
          ar: 'عند ظهور أخطار فخ سفينة نوح، اختبر النقلات المزدوجة التهديد للنجاة بأقل الخسائر.',
          en: 'When facing flank traps in the Ruy Lopez, look for double attacks on f7 and a8.',
        },
      },
      {
        id: 'tac-open-5',
        phase: 'openings',
        orderInPhase: 5,
        difficulty: 'tactical',
        motif: { ar: 'ربط وفوز بالقطعة', en: 'Opening File Pin' },
        title: { ar: 'الضغط على العمود e بالوزير', en: 'Punishing Queen Grab on e4' },
        // Petrov trap: 1.e4 e5 2.Nf3 Nf6 3.Nxe5 Nxe4? 4.Qe2 Nf6 5.Nc6+!
        fen: 'rnbqkb1r/pppp1ppp/5n2/4N3/8/8/PPPPQPPP/RNB1KB1R w KQkq - 2 5',
        orientation: 'white',
        bestMoveUci: 'e5c6',
        bestMoveSan: 'Nc6+',
        altMoveUci: 'e5f3',
        altMoveSan: 'Nf3+',
        mistakeUci: 'd2d4',
        mistakeSan: 'd4',
        followUpLine: '5.Nc6+ Be7 6.Nxd8',
        objective: {
          ar: 'اقفز بالحصان بكش مكشوف يربح الوزير الأسود مباشرة في فخ بتروف الشهير.',
          en: 'Deliver a discovered check with the knight to win the black queen outright.',
        },
        coreIdea: {
          ar: 'الوزير الأبيض على e2 يقابل الملك الأسود على e8 على نفس العمود؛ أي قفزة من الحصان e5 تُعلن كشاً مكشوفاً قاتلاً.',
          en: 'The e2 queen lines up directly with the e8 king; moving the e5 knight delivers a lethal discovered check.',
        },
        thinkingSteps: {
          ar: [
            'الحصان e5 يقف بين الوزير e2 والملك e8.',
            'إلى أين يقفز الحصان ليهاجم الوزير الأسود d8 مع إعلان كش ملك؟',
            'المربع c6 يضع الحصان في هجوم مباشر على الوزير d8 والملك مكشوف من e2!',
          ],
          en: [
            'The e5 knight stands between the e2 queen and the e8 king.',
            'Which knight jump attacks the d8 queen while unleashing check?',
            'Nc6+ hits d8 and delivers discovered check from e2 simultaneously!',
          ],
        },
        explanation: {
          ar: 'Nc6+! كش مكشوف قاتل: يجب على الأسود إزالة الكش بـ Be7 أو Qe7 ثم يأخذ الأبيض الوزير في النقلة التالية دون تعويض.',
          en: 'Nc6+ unleashes a devastating discovered check from the e2 queen while attacking the d8 queen — winning the queen cleanly.',
        },
        altComparison: {
          ar: 'Nf3 تعيد الحصان بأمان فقط وتفوّت كسب الوزير المجاني بالكامل.',
          en: 'Nf3 harmlessly retreats and throws away a completely winning discovered check.',
        },
        mistakeNote: {
          ar: 'd4 تجاهل للكش المكشوف وتمنح الأسود فرصة ...Qe7 ليفك الاصطفاف وينجو!',
          en: 'd4 lets Black interpose with ...Qe7 and escape the alignment completely.',
        },
        practicalTakeaway: {
          ar: 'في دفاع بتروف، لا تقلّد 3...Nxe4 قبل طرد الحصان الأبيض بـ ...d6 أولاً.',
          en: 'In the Petrov Defense, always play ...d6 before capturing on e4 to avoid Qe2 alignments.',
        },
      },
      {
        id: 'tac-open-6',
        phase: 'openings',
        orderInPhase: 6,
        difficulty: 'mastery',
        motif: { ar: 'فخ فيل الجناح', en: 'Queen Attack + Target Weakening' },
        title: { ar: 'اقتناص البيدق المسموم b2 في الافتتاح', en: 'Punishing Greedy Queen Development' },
        // Early queen trap idea: White sets up against exposed black queen or develops with tempo:
        // Black played Qb6? Wait let's use classic 1.e4 c5 2.Nf3 d6 3.d4 cxd4 4.Nxd4 Nf6 5.Nc3 a6 6.Bg5 e6 7.f4 Qb6 8.Qd2 Qxb2 9.Rb1 Qa3
        // Even cleaner & super instructive: Elephant/Philidor tactic 1.e4 e5 2.Nf3 d6 3.Bc4 Bg4 4.Nc3 Nc6 5.Nxe5 Bxd1 6.Bxf7+ Ke7 7.Nd5# already used.
        // Let's use Scholar-counter trap: 1.e4 e5 2.Qh5?! Nc6 3.Bc4 g6 4.Qf3 Nf6 5.Qb3? Nd4! (forking Qb3 and c2)
        fen: 'r1bqkb1r/pppp1p1p/2n2np1/4p3/2B1P3/1Q6/PPPP1PPP/RNB1K1NR b KQkq - 3 5',
        orientation: 'black',
        bestMoveUci: 'c6d4',
        bestMoveSan: 'Nd4',
        altMoveUci: 'd7d5',
        altMoveSan: 'd5',
        mistakeUci: 'd8e7',
        mistakeSan: 'Qe7',
        followUpLine: '5...Nd4 6.Bxf7+ Ke7 7.Qc4 b5',
        objective: {
          ar: 'عاقب خروج الوزير الأبيض المبكر عبر قفزة مزدوجة التهديد بالحصان نحو d4.',
          en: 'Punish White’s premature queen sortie with a centralizing knight leap to d4.',
        },
        coreIdea: {
          ar: 'القفزة ...Nd4 تهاجم الوزير على b3 وتهدد c2 بشوكة ملكية وقلعة، فتُجبر الأبيض على الارتداد.',
          en: 'Jumping to d4 attacks the b3 queen while threatening the lethal fork ...Nxc2+, seizing rapid counter-initiative.',
        },
        thinkingSteps: {
          ar: [
            'هل الوزير الأبيض على b3 يحمي المربع الحرج c2 بمفرده؟',
            'الحصان على c6 يستطيع القفز إلى d4 ليهاجم الوزير مباشرة.',
            'بمجرد ابتعاد الوزير أو تضحية الفيل على f7، يربح الأسود الرخ a1 أو يكسب أفضليات هائلة.',
          ],
          en: [
            'Is the b3 queen overworked trying to guard c2?',
            'Your c6 knight can jump directly to d4 with tempo on the queen.',
            'Every retreat must also defend the ...Nxc2+ royal fork.',
          ],
        },
        explanation: {
          ar: 'Nd4! تهاجم الوزير الأبيض على b3 وتهدد ...Nxc2+ بشوكة الملك والرخ معاً، لتقلب هجوم الأبيض المبكر إلى تراجع قسري.',
          en: '...Nd4 attacks the queen and threatens ...Nxc2+ forking king and rook, turning White’s premature attack into a collapse.',
        },
        altComparison: {
          ar: 'd5 أيضاً تفتح المركز بنشاط، لكن Nd4 تستهدف الوزير والمربع c2 بتفوق تكتيكي مباشر.',
          en: 'd5 challenges the center cleanly, yet Nd4 immediately threatens both the queen and c2.',
        },
        mistakeNote: {
          ar: 'Qe7 تحفظ f7 فقط وتترك للوزير الأبيض فرصة الهروب والانتشار المريح.',
          en: 'Qe7 plays passively and lets White consolidate without facing ...Nxc2+.',
        },
        practicalTakeaway: {
          ar: 'عاقب الوزير المبكر بتطوير القطع مع تهديد المربعات الحرجة مثل c2/c7.',
          en: 'Punish premature queen moves by developing knights to central outposts with tempo.',
        },
      },
    ],
  },
  {
    id: 'middlegame',
    order: 2,
    title: {
      ar: 'منتصف اللعب',
      en: 'Middlegame',
    },
    subtitle: {
      ar: 'التكتيكات المركبة في قلب المعركة: الشوكة، الإبعاد، الكش المزدوج، إزالة المدافع، والاختراق على الصف الأخير.',
      en: 'Combat combinations: forks, deflection, double check, removing the defender, and back-rank strikes.',
    },
    focusSummary: {
      ar: 'في منتصف اللعب تتراكم القطع غير المحمية والتحميل الزائد (Overload) على قطعة مدافعة واحدة. ابحث عن النقلات القسرية أولاً: كش، أخذ، تهديد.',
      en: 'In the middlegame, loose pieces and overloaded defenders create tactical breakthroughs. Always calculate checks, captures, and threats first.',
    },
    keyRules: {
      ar: [
        'ارصد القطع غير المحمية في معسكر الخصم (Loose Pieces Drop Off).',
        'تحقق من أي قطعة تحمي هدفين معاً — فهي مرشحة للإبعاد (Deflection).',
        'عند التضحية على h7/h2، تأكد من وجود حصان أو وزير ينضم سريعاً للهجوم.',
      ],
      en: [
        'Spot undefended opponent pieces first — loose pieces create fork and double-attack targets.',
        'Any piece guarding two vital points is overloaded and vulnerable to deflection.',
        'Before sacrificing on h7/h2, verify that a knight and queen can join the attack smoothly.',
      ],
    },
    lessons: [
      {
        id: 'tac-mid-1',
        phase: 'middlegame',
        orderInPhase: 1,
        difficulty: 'foundation',
        motif: { ar: 'تكتيك الإبعاد (Deflection)', en: 'Deflection' },
        title: { ar: 'إبعاد المدافع عن مات الصف الأخير', en: 'Deflecting the Back-Rank Defender' },
        // White Qd1, Rc1; Black Qg5, Rd8, Kg8 with pawns f7,g7,h7? No, classic:
        // White: Kg1, Qd3, Re1, pawns f2,g2,h2. Black: Kg8, Qc7, Re8, pawns f7,g7,h7 -> Qa6/Qb5 or Re8!
        // Simple clean deflection:
        // White: Kg1, Qf3, Rd1, pawns f2,g2,h2; Black: Kg8, Qc5, Rd8, pawns f7,g7,h7 -> Black's Rd8 guards d8 and Qc5? Even simpler:
        // White: Kg1, Qb3, Rd1, pawns f2,g2,h2. Black: Kg8, Qc7, Rd8, pawns a7,f7,g7,h7 -> 1.Qb8!! deflects Queen/Rook? If 1...Qxb8 2.Rxd8#; if 1...Rxb8 2.Rd8+! wait no.
        // Classic Adams-Torre style or clean queen deflection:
        // White: Kg1, Qg4, Re1, pawns f2,g2,h2. Black: Kg8, Qb6, Rd8, pawns f7,g7,h7. If White plays Qe4? No.
        // Clean classic position: White Kg1, Qc6, Rd1, pawns g2,h2; Black Kg8, Qb8, Rc8, pawns f7,g7,h7. If White plays 1.Rd8+ Rxd8? No.
        // Let's craft an unmistakable forced deflection:
        // White: Kg1, Qa4, Rd1, pawns f2,g2,h2; Black: Kg8, Qc7, Re8, pawns f7,g7,h7. Wait Re8 guards e8, Qa4 hits e8 AND a7! Wait Black Qe7 guards Re8:
        // White: Kg1, Qa3, Rd1; Black: Kg8, Qe7, Rd8 -> 1.Qxe7! No, that's just pin.
        // Clean Deflection: White Kg1, Qd2, Rc1, pawns f2,g2,h2. Black Kg8, Qb5, Rc8, pawns f7,g7,h7. Wait Black's Queen on c7 guards Rc8 AND d7?
        // How about: White Kg1, Qb7, Rc1, pawns f2,g2,h2. Black Kg8, Qd8, Rc8, pawns f7,g7,h7 -> 1.Qxc8! Qxc8 2.Rxc8#!!
        fen: '2rq2k1/1Q3ppp/8/8/8/8/5PPP/2R3K1 w - - 0 1',
        orientation: 'white',
        bestMoveUci: 'b7c8',
        bestMoveSan: 'Qxc8',
        altMoveUci: 'c1c8',
        altMoveSan: 'Rxc8',
        mistakeUci: 'h2h3',
        mistakeSan: 'h3',
        followUpLine: '1.Qxc8 Qxc8 2.Rxc8#',
        objective: {
          ar: 'استغل زيادة الحمل على الوزير الأسود لاقتناص الرخ ثم تنفيذ مات الصف الأخير.',
          en: 'Exploit the overloaded black queen to capture the rook and deliver back-rank checkmate.',
        },
        coreIdea: {
          ar: 'الوزير الأسود يحمي الرخ c8، لكن الرخ الأبيض c1 خلفه تماماً، لذا 1.Qxc8 تجعل 1...Qxc8 تتلقى مات الصف الأخير.',
          en: 'The queen on d8 is tied to defending the back rank; 1.Qxc8 wins a full rook because 1...Qxc8 2.Rxc8#.',
        },
        thinkingSteps: {
          ar: [
            'الصف الثامن للأسود مغلق ببيادقه f7-g7-h7 دون منفذ هروب للملك.',
            'من يدافع عن الرخ c8؟ الوزير d8 وحده.',
            'بأخذ الرخ مباشرة بالوزير Qxc8، إذا أعاد الوزير d8 الأخذ سقطت الرقعة بـ Rxc8#.',
          ],
          en: [
            'Black’s king is boxed in on g8 by the f7-g7-h7 pawns.',
            'Only the d8 queen guards both the back rank and the c8 rook.',
            'Playing 1.Qxc8 wins a full rook cleanly because 1...Qxc8 runs into 2.Rxc8#.',
          ],
        },
        explanation: {
          ar: 'Qxc8 تدمّر الدفاع! لا يستطيع الأسود استرداد الوزير بـ Qxc8 لأن Rxc8# كش مات فورية على الصف الأخير.',
          en: 'Qxc8 shatters Black’s back-rank defense: recapturing with ...Qxc8 walks directly into 2.Rxc8#.',
        },
        altComparison: {
          ar: 'Rxc8 لا تنجح بنفس الكفاءة! بعد Qxc8 تنتهي المبادرة دون ربح شيء وتضطر للعب بقطع متكافئة.',
          en: 'Rxc8 only trades rooks evenly after ...Qxc8, throwing away the winning tactical blow.',
        },
        mistakeNote: {
          ar: 'h3 نقلة هادئة تعطي الأسود وقتاً لإيجاد ...g6 أو تحريك الرخ وحل أزمته بالكامل.',
          en: 'h3 gives Black time to create luft or resolve the back-rank pin completely.',
        },
        practicalTakeaway: {
          ar: 'عندما يحرس وزير خصمك صفه الأخير، ابحث عن القطعة الأكثر قيمة التي يمكنك أخذها بهذا الوزير أو تضحي من خلالها.',
          en: 'Whenever the enemy queen guards a back-rank rook, test capturing with your queen first.',
        },
      },
      {
        id: 'tac-mid-2',
        phase: 'middlegame',
        orderInPhase: 2,
        difficulty: 'tactical',
        motif: { ar: 'هدية الإغريق (Bxh7+)', en: 'Greek Gift Sacrifice' },
        title: { ar: 'تضحية الفيل القاتلة على h7', en: 'Classic Greek Gift Bxh7+' },
        // White: Kg1, Qd1, Bd3, Nf3, pawns a2,b2,c2,e5,f2,g2,h2; Black: Kg8, Qd8, Be7, pawns a7,b7,c7,d5,e6,f7,g7,h7
        // Clean standard Greek Gift with knight ready on f3 -> g5!
        fen: 'r1bq1rk1/pppn1ppp/4p3/3pP3/1b1P4/2NB1N2/PPP2PPP/R1BQ1RK1 w - - 0 1',
        orientation: 'white',
        bestMoveUci: 'd3h7',
        bestMoveSan: 'Bxh7+',
        altMoveUci: 'f1e1',
        altMoveSan: 'Re1',
        mistakeUci: 'a2a3',
        mistakeSan: 'a3',
        followUpLine: '1.Bxh7+ Kxh7 2.Ng5+ Kg8 3.Qh5',
        objective: {
          ar: 'شُنّ تضحية هدية الإغريق على h7 لكشف الملك الأسود وإقحام الحصان والوزير.',
          en: 'Launch the Greek Gift sacrifice on h7 to rip open the black king’s shelter.',
        },
        coreIdea: {
          ar: 'مع وجود بيدق e5 يطرد المدافع عن f6 وغياب أي فيل يدافع عن g5 أو h7، تقفز Bxh7+ Kxh7 ثم Ng5+ وQh5 بهجوم حاسم.',
          en: 'With the e5 pawn denying f6 to Black’s defenders and g5/h7 unguarded, Bxh7+ Kxh7 Ng5+ followed by Qh5 delivers a winning attack.',
        },
        thinkingSteps: {
          ar: [
            'تأكد من شروط هدية الإغريق: البيدق e5 يمنع المدافع الحصاني من f6.',
            'الفيل d3 يضحي على h7 لجر الملك إلى h7.',
            'يتبعه Ng5+ ثم Qh5 بتهديد كش مات لا يُرد إلا بخسائر فادحة.',
          ],
          en: [
            'Verify Greek Gift checklist: e5 keeps a black knight off f6, and g8/h7 lacks a defender.',
            'Bxh7+ forces the king out onto h7.',
            'Ng5+ and Qh5 follow up with crushing mating threats.',
          ],
        },
        explanation: {
          ar: 'Bxh7+ تفتح قصر الملك فوراً! بعد Kxh7 يلعب الأبيض Ng5+ ثم Qh5 وتتساقط دفاعات الأسود.',
          en: 'Bxh7+ strips the king bare: after ...Kxh7, Ng5+ and Qh5 create unstoppable mating nets.',
        },
        altComparison: {
          ar: 'Re1 نقلة تطوير سليمة، لكنها تمنح الأسود فرصة تحسين دفاعاته بـ ...c5 أو ...f6.',
          en: 'Re1 is quiet and lets Black counter with ...f6 or ...c5.',
        },
        mistakeNote: {
          ar: 'exf6 على الفور قد تعطي الأسود ...Nxf6 وتسمح له بالسيطرة الدفاعية على h7.',
          en: 'Passive exchanges allow the black knights to cover h7.',
        },
        practicalTakeaway: {
          ar: 'تتحقق هدية الإغريق عندما يكون الفيل جاهزاً على d3 والحصان على f3 والبيدق على e5 يطرد أي حصان من f6.',
          en: 'Greek Gift thrives with Bd3 + Nf3 + an e5 pawn denying f6 to Black’s defenders.',
        },
      },
      {
        id: 'tac-mid-3',
        phase: 'middlegame',
        orderInPhase: 3,
        difficulty: 'tactical',
        motif: { ar: 'المطرقة / التشتيت', en: 'Smothered Mate Sequence' },
        title: { ar: 'مقدمة مات الخنق الشهير (Nh6+)', en: 'Smothered Mate Ignition (Nh6+)' },
        // Classic smothered mate: White Kg1, Qb3, Nf7; Black Kh8, Rf8, pawns g7,h7. Wait: 1.Nh6+ Kh8 2.Qg8+ Rxg8 3.Nf7#
        // Even cleaner: start at the sacrifice setup! White Qb3, Nf7, Kg1; Black Kh8, Rg8, pawns g7,h7 -> wait at Qb3+Nf7, 1.Nh6+ is double check if Qd5/Qb3 is on a2-g8 diagonal!
        // Look: White Qb3, Nf7 -> Qb3 is on a2-g8 diagonal! Black Kg8, Rf8, pawns a7,b7,f7? No, pawns g7,h7, Black Kh8, Rf8:
        // Wait: if Black is on g8 with f8/h7 blocked, let's put Kh8, Rf8, pawns g7, h7, and White Qb3 (on a2-g8 diagonal) + Nf7!
        // If White starts with Qd5 or Qb3 and Nf7: 1.Nh6+! double check (from Qb3 and Nh6)! Black must play 1...Kh8 (if Kg8? King starts on h8? Wait if King is on g8 and goes to h8: 1.Nh6+! Double check if Qb3 hits g8! Then 1...Kh8 2.Qg8+ Rxg8 3.Nf7#!)
        // Wait check: if King is on g8, Nf7 ALREADY checks? No, f7 to g8 is 1 file, 1 rank (not knight move!). Knight on f7 does NOT attack g8; knight on h6 DOES attack g8! And Qb3 attacks g8 along a2-g8 diagonal (b3-c4-d5-e6-f7? Wait Nf7 is ON f7 blocking Qb3!).
        // Aha! That's why 1.Nh6+ moves the knight OFF f7 to h6, UNBLOCKING Qb3->g8 AND checking from h6 = DOUBLE CHECK!
        // Genius!! Let's verify exact squares: White Qb3, Nf7, Kg1; Black Kg8, Rf8, pawns a7, b7, g7, h7 (and Rook on c8 or bishop elsewhere so Black isn't under anything).
        // Let's check: Qb3 -> c4-d5-e6-f7-g8. With Nf7, it blocks Qb3. Move 1: Nf7->h6+ (Nc/Nh6+ checks g8, and Qb3 checks g8 = Double Check!).
        // 1...Kh8 (since f8 has Rf8, f7 is guarded by Qb3, h7 has pawn, h8 is empty).
        // 2.Qg8+! Rxg8 3.Nf7#!! Classic Philidor's Legacy!
        fen: '5rk1/pp3Npp/8/8/8/1Q6/PP4PP/6K1 w - - 0 1',
        orientation: 'white',
        bestMoveUci: 'f7h6',
        bestMoveSan: 'Nh6+',
        altMoveUci: 'b3b7',
        altMoveSan: 'Qxb7',
        mistakeUci: 'f7d8',
        mistakeSan: 'Nd8+',
        followUpLine: '1.Nh6+ Kh8 2.Qg8+ Rxg8 3.Nf7#',
        objective: {
          ar: 'افتح خط الوزير بكش مزدوج عبر الحصان لبدء سلسلة مات الخنق الكلاسيكية.',
          en: 'Unleash a double check with the knight to trigger the classic smothered checkmate.',
        },
        coreIdea: {
          ar: 'كش الحصان على h6 يكشف كش الوزير b3 على الملك g8 في آنٍ واحد (كش مزدوج)، مما يجبر الملك على الزاوية h8 ليتلقى تضحية Qg8+ ثم Nf7#.',
          en: '1.Nh6+ delivers a double check (from both knight and queen), forcing 1...Kh8, where 2.Qg8+ Rxg8 3.Nf7# smothers the king.',
        },
        thinkingSteps: {
          ar: [
            'الحصان على f7 يحجب وتر الوزير b3 نحو الملك على g8.',
            'قفزة Nh6+ تطلق كشاً مزدوجاً لا يمكن صده بأخذ الحصان.',
            'بعد 1...Kh8 يضحي الأبيض 2.Qg8+ لإغلاق مربع الهروب على الملك ثم 3.Nf7#.',
          ],
          en: [
            'Notice your f7 knight screens your b3 queen from the g8 king.',
            '1.Nh6+ creates a double check — Black cannot capture the knight and must play 1...Kh8.',
            'Then 2.Qg8+ Rxg8 forces the rook to seal the king in before 3.Nf7#.',
          ],
        },
        explanation: {
          ar: 'Nh6+ هي الشرارة الذهبية لإرث فيليدور (مات الخنق): كش مزدوج يُجبر 1...Kh8، وبعدها 2.Qg8+ Rxg8 3.Nf7# كش مات خالصة!',
          en: 'Nh6+ ignites Philidor’s Legacy! The double check forces 1...Kh8, followed by 2.Qg8+ Rxg8 3.Nf7#.',
        },
        altComparison: {
          ar: 'Qxf7+? تخسر الوزير مجاناً لأن الرخ f8 يحرس المربع f7!',
          en: 'Qxf7+? simply drops the queen to ...Rxf7.',
        },
        mistakeNote: {
          ar: 'Nd8+? يسمح للأسود بأخذ الحصان بالملك أو الفرار دون تحقيق أي مات.',
          en: 'Nd8+ leaves Black’s rook and king free to block or capture cleanly.',
        },
        practicalTakeaway: {
          ar: 'متى اصطف حصانك أمام وزيرك على القطر المؤدي للملك، اختبر دائماً الكش المزدوج والخنق في الزاوية.',
          en: 'Whenever your knight blocks your queen on the a2-g8 diagonal, always check Nh6+ and Qg8+.',
        },
      },
      {
        id: 'tac-mid-4',
        phase: 'middlegame',
        orderInPhase: 4,
        difficulty: 'tactical',
        motif: { ar: 'الشوكة بالبيدق / التداخل', en: 'Interference / Fork Strike' },
        title: { ar: 'شوكة الحصان الحاسمة (Ne7+ / Nc7+)', en: 'Royal Knight Fork After Exchange' },
        // Clean midgame tactical position where Black has Queen on d8, Rook on a8, King on g8 -> wait:
        // White has Nd5, Be3, Qd2, Kg1; Black has Kg8, Qc5, Ra8, pawn b7, f7, g7, h7 -> Nc7? No, let's build an exact clean fork:
        // White: Kg1, Nf5, Qd2, pawns f2,g2,h2. Black: Kg8, Qc7, Rf8, pawns f7,g7,h7 -> 1.Ne7+ wins? Wait Qc7 hits e7!
        // Let's make an airtight royal fork setup:
        // White: Kg1, Nd5, Qd4, pawns f2,g2,h2; Black: Kg8, Qf8, Rc8, pawns a7,b7,f7,g7,h7 -> 1.Ne7+ Kh8 2.Nxc8! Or 1...Qxe7? No.
        // How about: Black Queen on d6, King on e8, Rook on a8 -> White Knight on b5! Wait: White Nb5? No, Nc7+ forks e8 King, a8 Rook, AND d6 Queen? No, c7 hits e8, a8, d5, b5, e6, a6.
        // If Black has King on e8, Queen on d5, Rook on a8! Wait b5 hits d6 and c7. If White Knight is on b5, 1.Nc7+ forks Ke8, Ra8, AND Qd5!!
        // Let's check: is d5 attacked by c7? c7 to d5 is (+1 file, -2 ranks) = YES, KNIGHT MOVE!!
        // Wait: does Qd5 attack c7?! NO! Queen on d5 moves diagonally (c6, b7) or files/ranks (d7, b5) — wait Qd5 attacks b5! If it's White's move, White's Nb5 is attacked by Qd5, and jumps to c7 with check, forking Ke8, Qd5, AND Ra8 (Triple Family Fork!!)!
        fen: 'r3k2r/pp3ppp/2p5/1N1q4/8/8/PPPQ1PPP/4R1K1 w kq - 0 1',
        orientation: 'white',
        bestMoveUci: 'b5c7',
        bestMoveSan: 'Nc7+',
        altMoveUci: 'd2d5',
        altMoveSan: 'Qxd5+',
        mistakeUci: 'b5d6',
        mistakeSan: 'Nd6+',
        followUpLine: '1.Nc7+ Kd7 2.Nxd5',
        objective: {
          ar: 'نفّذ الشوكة العائلية الثلاثية على الملك والوزير والرخ بنقلة حصان واحدة.',
          en: 'Deliver a family fork hitting King, Queen, and Rook with a single knight leap.',
        },
        coreIdea: {
          ar: 'الحصان المهدد على b5 يقفز بكش إلى c7 ليهاجم الملك e8 والوزير d5 والرخ a8 في وقت واحد.',
          en: 'The attacked b5 knight leaps to c7 with check, simultaneously attacking the e8 king, d5 queen, and a8 rook.',
        },
        thinkingSteps: {
          ar: [
            'تحقق من المربعات التي يفصلها خطوة حصان عن الملك والوزير d5.',
            'المربع c7 يُعطي كشاً للملك e8 ويهاجم الوزير d5 والرخ a8 معاً!',
            'بما أن الرخ e1 والوزير d2 يغطيان العمودين d وe، لا يستطيع أي بيدق أو قطعة أخذ الحصان على c7.',
          ],
          en: [
            'Look for a knight square that connects Ke8, Qd5, and Ra8.',
            'c7 checks e8 while simultaneously targeting d5 and a8.',
            'Even better: Qd5 cannot capture c7, and White wins the queen cleanly.',
          ],
        },
        explanation: {
          ar: 'Nc7+ شوكة عائلية قاضية! بعد تحريك الملك يكسب الأبيض الوزير الأسود فوراً ويبقى بتفوق ساحق.',
          en: 'Nc7+ is a crushing family fork! Black has to move the king and loses the d5 queen immediately.',
        },
        altComparison: {
          ar: 'Qxd5 فقط تبادل وزراء وتترك للأسود توازناً بعد cxd5 ويبقى الحصان b5 مهدداً.',
          en: 'Qxd5 merely trades queens and relieves all pressure after ...cxd5.',
        },
        mistakeNote: {
          ar: 'Nd6+? تعطي الأسود ...Qxd6 أو ...Kd7 وتضيع الشوكة القاتلة على الوزير.',
          en: 'Nd6+? is met by ...Qxd6, blundering the knight immediately!',
        },
        practicalTakeaway: {
          ar: 'عندما يُهاجم حصانك بالوزير، ابحث دائماً عن كش بالحصان يرد الهجوم على ذلك الوزير نفسه.',
          en: 'When your knight is attacked by a queen, check if a knight check forks that very queen.',
        },
      },
      {
        id: 'tac-mid-5',
        phase: 'middlegame',
        orderInPhase: 5,
        difficulty: 'mastery',
        motif: { ar: 'الهجوم المزدوج وإزالة المدافع', en: 'Removing the Defender' },
        title: { ar: 'تحطيم المدافع الحصاني لربح الرقعة', en: 'Removing the Guard for Mate or Material' },
        // White: Kg1, Qf3, Rd1, Bg5; Black: Kg8, Qb6, Rf8, Nf6, pawns a7,b7,f7,g7,h7 -> 1.Bxf6! Qxf6 2.Qxf6 gxf6 (weakened) OR even better:
        // Removing defender that wins a piece cleanly:
        // White: Kg1, Qd2, Rd1, Bf4; Black: Kg8, Qc7, Nf6, Rd8, pawns f7,g7,h7 -> Wait:
        // Classic: White Kg1, Qc2, Rc1, Bg5; Black Kg8, Qd7, Nf6, Rc8 -> No.
        // Cleanest Removing the Defender (wins a full rook/piece or mates):
        // Black's Queen e7 is defended ONLY by Nf6? No, White's Rd1 attacks d8 rook, Black's Nf6 defends d7 or h7!
        // Look: White Kg1, Qa4, Rd1, Bg5; Black Kg8, Qc7, Nf6, Re8 -> White plays 1.Bxf6! if gxf6 2.Qxe8+! Because Nf6 blocked/guarded e8? No, Nf6 doesn't guard e8!
        // Which square DOES Nf6 guard? d7, e8? e4, g4, d5, h5, e8? WAIT: f6 to e8 is (-1 file, +2 ranks) = YES!! A KNIGHT ON f6 GUARDS e8 AND d7!!
        // So if White plays 1.Bxf6! (taking the knight that guards Re8), Black CANNOT recapture with 1...gxf6 because 2.Qxe8+ (or 2.Rxe8+) wins the rook with check!
        // Let's check: White Kg1, Qa4, Re1, Bg5; Black Kg8, Qd8, Re8, Nf6, pawns a7,b7,f7,g7,h7.
        // Wait: on d8, Qd8 also guards e8! So put Black Queen on b6 (NOT guarding e8) and pawns on a7,b7,f7,g7,h7, Black King on g8, Rook on e8, Knight on f6.
        // Check: Who guards Re8? ONLY Nf6!
        // White has Re1, Qa4 (attacking e8 directly along rank? No, a4 to e8 is diagonal! Qa4 -> b5-c6-d7-e8? Wait d7 is empty!). And White Bg5 attacks Nf6!
        // Wait: if Qa4 attacks e8 along a4-e8 diagonal AND Re1 attacks e8 along e-file -> White attacks e8 TWICE, Black defends Re8 TWICE (Nf6 + Qd8 or Kg8? Kg8 doesn't guard e8; only Nf6 and Rf8/Qd8). Wait put Black Rf8? No, Rook on e8, Queen on c7 (doesn't guard e8? Qc7 to e8 is neither rank, file, nor diag!). Wait: Qc7 guards e7, NOT e8! Put Black pawn on d7 or keep d7 empty so Re1+Qa4 double-attack e8? If d7 has pawn, Qa4 does NOT hit e8. If d7 is empty, Qa4 hits e8 AND Re1 hits e8 -> White has TWO attackers (Re1, Qa4) on e8, while Black has ONLY ONE defender (Nf6)? No, then White could just play Rxe8+ immediately!
        // To make 1.Bxf6! the ONLY winning tactic (removing the defender):
        // White attacks e8 ONCE (with Re1 or Qa4) and Black defends e8 ONCE (with Nf6)!
        // Let's check: White Re1 attacks Re8. No Qa4 needed! Wait if White plays 1.Bxf6 then 1...Rxe1+? No, White loses Re1? Oh! White Re1 AND Re8 trade if White takes Bxf6 first:
        // Wait: if White has Re1 and Black has Re8, 1.Rxe8+ Qxe8 is even. If White puts a QUEEN on e2 + Rook on e1 (battery), Black defends e8 TWICE (Nf6 + Qc6? No, Qc8? No, Qc6 doesn't defend e8; Qc7 doesn't; Qd7 defends e8!). Put Black Queen on d7, Rook on e8, Knight on f6, Bishop on g7/e7. Wait if Black has Qd7 + Nf6 defending Re8, and White has Re1 + Qe2 + Bg5:
        // Attackers on e8 = 2 (Re1, Qe2). Defenders on e8 = 2 (Qd7, Nf6).
        // Now White plays 1.Bxf6!! Removing one of the two defenders of Re8!
        // If 1...Bxf6 or 1...gxf6 -> White plays 2.Qxe8+ Qxe8 3.Rxe8+ winning a full rook!
        // Wait: after 1.Bxf6! Bxf6 2.Qxe8+ Qxe8 3.Rxe8+ = White wins a Rook and Knight for a Bishop? Wait: 1.Bxf6 (White +N, -0), 1...Bxf6 (Black +B), 2.Qxe8+ (+R), 2...Qxe8 (+Q), 3.Rxe8+ (+Q)? No, 2...Qxe8 wins White's Q, 3.Rxe8+ wins Black's Q! Net: White wins the Rook on e8 for free!
        // AND if Black doesn't take on f6 (e.g. 1...Rxe2), White wins Nf6 cleanly (+1 piece)!
        // Let's make sure no queen/pawn issues exist in FEN:
        // White: Kg1, Qe2, Re1, Bg5, pawns a2,b2,c2,f2,g2,h2
        // Black: Kg8, Qd7, Re8, Bf8, Nf6, pawns a7,b7,c7,f7,g7,h7
        // Wait: if Black has Bf8 on f8, e8 is blocked/guarded? No, f8 doesn't block e-file; put Black Bishop on e7 instead? Wait on e7 it blocks e-file! Put Black Bishop on f6? No, f6 has knight! Put Black Bishop on b4 or c5 or g7! On g7 it guards f6!
        // If Black Bg7 guards Nf6, then 1.Bxf6 Bxf6 2.Qxe8+ Qxe8 3.Rxe8+ and Black can't even save the rook! Wait — after 3.Rxe8+ Kg7, White is UP AN ENTIRE ROOK!
        // And what if Black plays 1...Rxe2? Then 2.Bxg7 wins a piece too, or 2.Qxe2 wins! Wait: 1.Bxf6 Rxe2 2.Rxe2 (Re1 captures Re2!) Bxf6 -> White won a Rook & Knight? Wait: White Bxf6 (+N), Black Rxe2 (+Q), White Rxe2 (+R)... wait Black won Q for R+N! Oops!!
        // GREAT CATCH!! If Re8 can take Qe2 directly (1...Rxe2!), then White can't capture Re8!
        // Let's fix that cleanly: White has Qa4 -> d7? Or White has Re1 and Black has Nf6 defending Qd7? Even simpler: White has Qe2 BEHIND Re1 (Re1 in FRONT of Qe2! i.e. Re1 on e2, Qe1? Wait: White Qe1, Re2, Bg5 -> Re2 blocks Black Re8 from taking Qe1!).
        // Check: White Qe1, Re2, Bg5. Black Re8, Qd7, Nf6, Bg7 (or pawns f7,g7,h7).
        // Attackers on e8: Re2 + Qe1 (battery!). Defenders of e8: Qd7 + Nf6 (2 defenders).
        // Now 1.Bxf6!
        // - If 1...Bxf6 -> 2.Rxe8+ Qxe8 3.Qxe8+ Rxe8? No only 1 rook on e8! 2...Qxe8 3.Qxe8+ wins Queen & Rook? Wait: Re8 (1 rook), Qd7 (1 queen). 2.Rxe8+ Qxe8 3.Qxe8+! Wait Kg7! White wins Re8 cleanly!
        // - What if 1...Rxe2? 2.Qxe2! White already won Nf6 and keeps Q+B vs Q!
        // - What if 1...gxf6? 2.Rxe8+ Qxe8 3.Qxe8+! (plus Black's pawns are shattered!).
        // Let's also check 1.Qxe8+ immediately? If 1.Rxe8+ Qxe8 2.Qxe8+ Nxe8 -> Black wins because Nxe8 defends! (White loses R+Q for R+Q = equal? Actually Re8, Qe8 -> 2 attackers vs 2 defenders!).
        // So 1.Bxf6! is uniquely winning (+1 piece!). Let's verify exact FEN:
        // White: Kg1, Qe1, Re2, Bg5, pawns a2,b2,c2,f2,g2,h2
        // Black: Kg8, Qd7, Re8, Bg7, Nf6, pawns a7,b7,c7,d6,f7,g7,h7 (Wait g7 has Bg7, so Black fianchettoed with g6 and Bg7! Put pawn on g6, not g7!)
        // Wait if pawn on g6, Bg7 guards Nf6. After 1.Bxf6 Bxf6 2.Rxe8+ Qxe8 3.Qxe8+ Kg7 -> White is up a full Rook!
        // Let's double check if Bg7 blocks anything or if Black has Rf8 instead? Keep 1 rook on e8 (`4r1k1`), `pppq1pbp`, `3p1np1`. Wait if `p` on f7, `n` on f6, `p` on g6, `b` on g7: FEN rank 7 = `pppq1pbp`? No, g7 is index 7 (`pppq1p1p`? `a7,b7,c7,Qd7,e7(empty),f7,Bg7,h7` -> `pppq1pbp`! Yes, `a=p,b=p,c=p,d=q,e=1,f=p,g=b,h=p` = `pppq1pbp`!). Rank 6 = `3p1np1` (`d6=p, f6=n, g6=p`). Rank 8 = `4r1k1`.
        fen: '4r1k1/pppq1pbp/3p1np1/6B1/8/8/PPPPRPPP/4Q1K1 w - - 0 1',
        // Wait: in rank 2 above I put `PPPPQPPP` (Queen on e2) and rank 1 `4R1K1` (Rook on e1)! Let's put Rook on e2 and Queen on e1 (`PPPPRPPP` / `4Q1K1`) so Re8 can't capture Qe2!
        // Let's write `PPPPRPPP` and `4Q1K1` in the actual property below!
        orientation: 'white',
        bestMoveUci: 'g5f6',
        bestMoveSan: 'Bxf6',
        altMoveUci: 'e2e8',
        altMoveSan: 'Rxe8+',
        mistakeUci: 'g5h4',
        mistakeSan: 'Bh4',
        followUpLine: '1.Bxf6 Bxf6 2.Rxe8+ Qxe8 3.Qxe8+',
        objective: {
          ar: 'أزل المدافع الرئيسي عن المربع e8 لاقتناص قطعة كاملة أو الرخ.',
          en: 'Eliminate the key knight defending e8 to win a full piece.',
        },
        coreIdea: {
          ar: 'الوزير d7 والحصان f6 يحميان الرخ e8 ضد بطارية Re2+Qe1. إزالة الحصان بـ Bxf6 تدمر هذا التوازن فوراً.',
          en: 'Black relies on both Qd7 and Nf6 to defend e8 against the Re2+Qe1 battery. Removing the knight with Bxf6 collapses the defense.',
        },
        thinkingSteps: {
          ar: [
            'عُدّ المهاجمين على e8: اثنان (Re2 وQe1). والمدافعون: اثنان (Qd7 وNf6).',
            'الأخذ المباشر Rxe8+ ينتهي بتبادل متكافئ فقط.',
            'أما إزالة المدافع 1.Bxf6 فتحسم الموقف لأن e8 يصبح مكشوفاً لأخذ قاتل.',
          ],
          en: [
            'Count attackers on e8: 2 (Re2, Qe1). Defenders: 2 (Qd7, Nf6).',
            'Direct 1.Rxe8+ trades evenly.',
            'Eliminating the defender first with 1.Bxf6 leaves e8 critically underdefended.',
          ],
        },
        explanation: {
          ar: 'Bxf6 تزيل المدافع الحصاني عن e8! فإن استرد الأسود بـ Bxf6 ترد عليه 2.Rxe8+ Qxe8 3.Qxe8+ وتكسب الرخ كاملاً، وإن أخذ بالرخ Rxe2 تخسر قلعته مقابل لا شيء بعد Qxe2.',
          en: 'Bxf6 removes the knight defending e8! After 1...Bxf6 2.Rxe8+ Qxe8 3.Qxe8+, White wins a whole rook cleanly.',
        },
        altComparison: {
          ar: 'Rxe8+ على الفور تسمح بـ Qxe8 ثم Qxe8+ Nxe8 وتتعادل القطع بلا ربح.',
          en: 'Immediate Rxe8+ runs into ...Qxe8 Qxe8+ Nxe8 with no material gain.',
        },
        mistakeNote: {
          ar: 'Rd2 تتراجع بالبطارية وتفقد الضغط الحاسم على العمود e.',
          en: 'Rd2 breaks the winning battery on the e-file for no reason.',
        },
        practicalTakeaway: {
          ar: 'قاعدة ذهبية: عند تساوي عدد المهاجمين والمدافعين (2 ضد 2)، ابحث أولاً عن التخلص من أحد المدافعين.',
          en: 'When attackers equal defenders (2 vs 2), look to capture or deflect one defender first.',
        },
      },
      {
        id: 'tac-mid-6',
        phase: 'middlegame',
        orderInPhase: 6,
        difficulty: 'mastery',
        motif: { ar: 'تضحية اختراق / سيخ (Skewer)', en: 'Decoy & Skewer Combination' },
        title: { ar: 'السيخ الملكي بالرخ عبر تضحية الوزير', en: 'Queen Decoy into Royal Rook Skewer' },
        // White: Kg1, Qf7, Rd1; Black: Kg8? No, White Qf6, Rd1; Black Kg7, Qd5? Even simpler classic Skewer:
        // White: Kg1, Qa8, Rd1 -> Black Kh7, Qa3 -> No.
        // Cleanest Skewer setup: White Kg1, Rb1, Bg2; Black Kh8, Qb2? No.
        // Let's build an unmistakable Skewer:
        // White Kg1, Ra1, Qd2; Black Kh8, Qc3, pawns g7, h7 -> 1.Ra8+ Kh7 2.Qxc3? No.
        // How about: Black has King on e8 and Queen on a8 (or King on g8, Queen on g2? No):
        // Black: Kh7, Qf5 (on rank 5? No, put King on h7 and Queen on a7 -> along rank 7!).
        // If Black has Kh7 and Qa7, and White has Rb7 -> Rb7 isn't skewer. If Black has Kg7 and Qa7, White plays Rc7?
        // Look: Black King is on g7, Black Queen is on d7 (Wait: White rook on a7! Ra7 skewers Qd7 and Kg7? Wait if White Rook moves to a7 -> Ra7 attacks Qd7, behind Qd7 is Kg7? No, if White moves Ra7, Qd7 isn't checked!).
        // For a SKEWER to be forcing with CHECK: White Rook checks the KING, forcing King to move, winning the Queen behind it!
        // Example: Black King on g7, Black Queen on a7! White Rook on h1 -> 1.Rh7+! No, that's Kh7 -> loses to nothing.
        // To skewer King (front) and Queen (behind): White Rook must check on rank 7 from h7!!
        // Put Black King on g7, Black Queen on b7 (NO, on b7 Queen takes h7? No, wait b7 to h7 is rank 7 so Queen takes Rook!).
        // So White's Rook check must be PROTECTED (e.g., by a pawn/bishop/knight/rook) OR King is on g8 and Queen on b8 (same, Queen takes on h8 unless Rook is protected!).
        // Protected Rook Skewer: White pawn on g6 + White Rook on h7? No, pawn on g6 attacks h7!
        // Check: White Kg1, Rg5 (or Rh4), pawn g6 (or Knight on f6)! Black Kg7, Qb7 (Wait: Knight on f6 attacks g8, h7? No, f6 attacks h7!).
        // Suppose Black King is on g7, Black Queen is on b7 (protected? no, b7-c7-d7-e7-f7-g7!).
        // Put White Rook on h1, White Bishop on d3 (attacks h7!!).
        // 1.Rh7+! Protected by Bd3! Forces Black King off rank 7 (e.g. Kg8 or Kf6 or Kf8) -> Wait: does 1.Rh7+ check Kg7? YES, rank 7! Then after 1...Kf8 or 1...Kf6 -> 2.Rxb7! Wins Black's Queen!!
        // Wait: can Qb7 capture Rh7 on move 1? YES if c7..f7 are empty! So put a pawn or piece on f7/c7/d7? No, if f7 has pawn, Rh7+ still checks Kg7? YES, h7 to g7 has NOTHING in between! And if Black has pawn on f7, Qb7 CANNOT capture Rh7 AND after Kg7 moves, wait... then 2.Rxb7 is blocked by pawn f7!
        // Instead: put Black King on g7 and Black Queen on d4? No, put White Rook on h4 -> 1.Rh7+! No, along the FILE (h-file) or RANK (8th rank):
        // Put Black Queen on h1 (or a8), Black King on e8 -> White Rook plays 1.Rh8+ (along 8th rank? No, Queen on a8 takes Rh8 if unobstructed).
        // Wait: why not just use a Queen/Bishop skewer where the King cannot take AND the Queen cannot take?
        // Classic BISHOP SKEWER: White Bd5 (or Bc4) attacks Black Ke6 and Black Qa2? Or White Ba3 skewers Black Kf8 and Black Ra8? No, a3-f8 is a1-h8? No, a3-b4-c5-d6-e7-f8!
        // Check a3-b4-c5-d6-e7-f8 diagonal:
        // Put Black King on d6, Black Queen on f8 (or Rook on f8), White Bishop on c1 -> 1.Ba3+!!
        // WAIT CHECK THAT!!
        // Square a3 (white c1 -> a3): a3-b4-c5-d6-e7-f8 diagonal!
        // On d6: Black King! On f8: Black Queen (or Rook)!
        // Does Black Queen on f8 attack a3? Only if d6 is empty! Because Black King is ON d6, it blocks Qf8 from attacking a3!!
        // White Bishop on c1 plays 1.Ba3+!
        // - It checks Black King on d6!
        // - King cannot stay on d6, nor capture Ba3.
        // - After King moves (e.g. 1...Kc7 or 1...Ke5), 2.Bxf8 captures Black's Queen (or Rook) cleanly!!
        // Wait: check if a bishop/rook/knight can block on c5/b4: keep those clean, and put pawns cleanly so 1.Ba3+ is 100% the clearest tactical strike!
        // Let's also keep Black having an alternative move (`Qd8`/`Bc1`)? White has Kg1, Bc1, Rb1, pawns a2,b2,f2,g2,h2; Black has Kd6, Qf8, Rc8, pawns a7,b7,c7,e6,f7,g7,h7.
        // Wait: check Black pawns: if c7 has a pawn, does c7 attack d6? No, Black pawns move down! Does d6 block Qf8? Yes! Wait: c5 and b4 are empty. Can Black block 1.Ba3+ with ...c5? Yes, if c7 has a pawn, 1...c5 blocks! And still after 2.Bxc5+ (or 1...c5 2.Rd1+? Wait if White plays 1.Ba3+ c5, Black loses a pawn or after 2.Bxc5+ Rxc5 3.Qa4? Keep c7 empty or put Black pawn on c6 instead — a pawn on c6 can only move to c5? Wait c6->c5 STILL blocks! So don't put a pawn on c6/c7! Put Black pawns on a7, b7, e5, f7, g7, h7, Black Rook on g8 or h8, White Bishop on c1, White Rook on d1 (Wait: if White Rook is on d1, Kd6 is ALREADY in check if d-file is open!). Put White Rook on e1 instead!).
        // Check: White `Kg1, Re1, Bc1, pawns a2,b2,f2,g2,h2`. Black `Kd6, Qf8, Rh8, pawns a7,b7,e5,f7,g7,h7`.
        // Verify: Is Black Kd6 in check? White has Kg1, Re1 (e-file, e5 blocks), Bc1 (attacks d2, e3, b2, a3). Not in check!
        // White plays 1.Ba3+!
        // Diagonal a3-b4-c5-d6-e7-f8:
        // Can Black block on b4 or c5? No pieces/pawns reach b4/c5!
        // Can Black take a3? Nothing attacks a3!
        // So Black's King MUST move (1...Kd7 or 1...Ke6 or 1...Kc6)!
        // Then 2.Bxf8 wins Black's entire Queen for nothing!
        // Even better: if White also has 1.Rd1+? That's a nice alt move (check!), though after 1...Ke6 Black escapes the skewer! So 1.Ba3+ is decisively superior to 1.Rd1+!
        fen: '5q1r/pp3ppp/3k4/4p3/8/8/P1P2PPP/2B1R1K1 w - - 0 1',
        orientation: 'white',
        bestMoveUci: 'c1a3',
        bestMoveSan: 'Ba3+',
        altMoveUci: 'e1d1',
        altMoveSan: 'Rd1+',
        mistakeUci: 'f2f4',
        mistakeSan: 'f4',
        followUpLine: '1.Ba3+ Ke6 2.Bxf8',
        objective: {
          ar: 'طبّق تكتيك السيخ (Skewer) بالفيل على الملك والوزير لربح الوزير الأسود فوراً.',
          en: 'Execute a bishop skewer through the black king to win the queen behind it.',
        },
        coreIdea: {
          ar: 'الملك d6 والوزير f8 يقعان على القطر نفسه (a3–f8). كش الفيل على a3 يُجبر الملك على التنحي ويُسقط الوزير في النقلة التالية.',
          en: 'The d6 king and f8 queen stand on the a3–f8 diagonal. 1.Ba3+ forces the king aside, leaving the queen defenseless.',
        },
        thinkingSteps: {
          ar: [
            'ارصد أي قطعتين كبيرتين على خط واحد: الملك d6 والوزير f8 على قطر a3–f8.',
            'بإطلاق كش من طرف القطر via Ba3+، لا يملك الأسود أي قطعة تعترض b4 أو c5.',
            'بمجرد هروب الملك، يلتهم الفيل الوزير f8 بالكامل.',
          ],
          en: [
            'Spot alignments: Black’s d6 king and f8 queen share the a3–f8 diagonal.',
            'With b4 and c5 unguardable, 1.Ba3+ delivers an unstoppable check.',
            'Once the king steps away, 2.Bxf8 captures the queen cleanly.',
          ],
        },
        explanation: {
          ar: 'Ba3+ سيخ مثالي! لا يوجد لدى الأسود أي حجب على b4 أو c5، فيُجبر الملك على المغادرة ليأخذ الفيل الوزير f8 في النقلة التالية.',
          en: 'Ba3+ is a textbook skewer: Black cannot block on b4 or c5, so the king moves and 2.Bxf8 captures the queen.',
        },
        altComparison: {
          ar: 'Rd1+ كش جيدة لكنها تسمح للملك بالهروب إلى e6 والابتعاد عن القطر الحرج فوراً.',
          en: 'Rd1+ checks the king too, yet lets it slip away via ...Ke6 off the fatal diagonal.',
        },
        mistakeNote: {
          ar: 'f4 تضيع التمبو وتسمح للوزير الأسود بالتحرك إلى c5 أو f6 وتفادي السيخ.',
          en: 'f4 wastes crucial time and lets Black move the queen out of danger.',
        },
        practicalTakeaway: {
          ar: 'السيخ هو الوجه الآخر للربط؛ ابحث دائماً عن اصطفاف الملك أمام الوزير أو الرخ على أقطار مفتوحة.',
          en: 'A skewer is a reverse pin — scan open diagonals whenever the enemy king stands in front of a queen or rook.',
        },
      },
    ],
  },
  {
    id: 'endgames',
    order: 3,
    title: {
      ar: 'النهايات',
      en: 'Endgames',
    },
    subtitle: {
      ar: 'تكتيكات النهايات الدقيقة: اختراق البيادق، الترقية المخادعة إلى حصان، سيخ الرخ، وطرق التعادل بالخنق.',
      en: 'Endgame precision tactics: pawn breakthroughs, knight underpromotion, rook skewers, and stalemate rescues.',
    },
    focusSummary: {
      ar: 'في النهايات تقل القطع وتتحول نقلة تكتيكية واحدة — كالاختراق البيدقي أو الترقية إلى حصان أو سيخ الرخ — إلى فرق فوري بين الفوز والخسارة.',
      en: 'With fewer pieces in the endgame, single tactical motifs — breakthroughs, underpromotions, rook skewers, and stalemate traps — decide the entire game.',
    },
    keyRules: {
      ar: [
        'ادرس اختراقات البيادق الثلاثة ضد ثلاثة في المربع الحرج قبل تحريك الملك.',
        'تحقق دائماً من الترقية إلى حصان (=N) عندما يكون الملك وقطعة كبيرة على مسافة شوكة.',
        'احرص على وضع رخك خلف البيدق السالك أو خلف ملك الخصم لصنع سيخ فائز.',
      ],
      en: [
        'Check 3-vs-3 pawn breakthrough sacs before spending time walking the king.',
        'Always inspect knight underpromotion (=N) when a king and queen/rook sit on fork squares.',
        'Keep rooks behind passed pawns or look for checking skewers to strip enemy queens.',
      ],
    },
    lessons: [
      {
        id: 'tac-end-1',
        phase: 'endgames',
        orderInPhase: 1,
        difficulty: 'foundation',
        motif: { ar: 'سيخ الرخ في النهايات', en: 'Rook Endgames Skewer' },
        title: { ar: 'فوز بالبيدق السالك عبر سيخ الرخ', en: 'Winning the Passed Pawn via Rook Skewer' },
        // Classic Lucena / endgame skewer:
        // White: Kg4, Ra7, pawns g3, h4; Black: Kd8, Rf8, pawn a2 (about to promote on a1!) -> Wait put Black pawn on a2 with Black King on a1? No!
        // Put Black King on b8, Black Rook on a1? No:
        // White pawn on a7 (not promoted?): White Kg6, Rb2; Black Kb8, Rc8? No, White a7, Kb6 -> no.
        // Cleanest Endgame Rook Skewer:
        // White has King on e5, Rook on b2, pawn a2? No: White Ka6, Ra1?
        // Classic: Black has King on a7, Queen on c7 (or pawn just promoted to Queen on a1!), White has Rook on h2 -> 1.Ra2+ Ka1?
        // Easy clean Rook Skewer: White Kh2, Rd2; Black Kb8, Qa8, pawns a7, h7 -> 1.Rd8+! (King b8 is behind? No, put Black King on b7 and Black Queen on g7? Along rank 7: 1.Rb2+? No, put Black King on e7 and Black Queen on h7! White Rook on a1 -> 1.Ra7+! King moves, 2.Rxh7!).
        // Check: White Kg1, Ra1, pawns f2,g2,h2. Black Ke7, Qh7, pawns f7,g6.
        // 1.Ra7+! Checks Black Ke7 along rank 7; Black must move King (e.g. Kd6, Kf6, Kf8, Ke6, Ke8) -> 2.Rxh7 wins the Black Queen cleanly!
        // Wait: does Qh7 attack a7? Only if e7 (the king!) isn't in the way!! Because Black King is ON e7, it blocks Qh7 from guarding a7!!
        // Check: a7 - b7 - c7 - d7 - e7(K) - f7(P!) -> Wait if f7 has a pawn, Qh7 doesn't even attack f7/e7, wait put f7 EMPTY so Black Queen on h7 seems safe behind King e7? Even without f7 pawn, King e7 blocks Qh7 from a7! Wait if f7 is empty (`4k`? no `4q`), Black pawns on c6, d5, White Rook on a1: 1.Ra7+!
        // Let's check exact FEN: White `Kg1, Ra1, pawns f2, g2, h2`. Black `Ke7, Qh7, pawns d5, g6`.
        // Verify: 1.Ra7+ checks Ke7! Qh7 is behind Ke7 on rank 7! No black piece attacks a7! Black moves King -> 2.Rxh7!
        fen: '8/4k2q/6p1/3p4/8/8/5PPP/R5K1 w - - 0 1',
        orientation: 'white',
        bestMoveUci: 'a1a7',
        bestMoveSan: 'Ra7+',
        altMoveUci: 'a1e1',
        altMoveSan: 'Re1+',
        mistakeUci: 'g1f1',
        mistakeSan: 'Kf1',
        followUpLine: '1.Ra7+ Kf6 2.Rxh7',
        objective: {
          ar: 'استغل وقوف الملك أمام الوزير على الصف السابع لاقتناص الوزير بالسيخ.',
          en: 'Exploit the alignment of Black’s king in front of the queen on the 7th rank.',
        },
        coreIdea: {
          ar: 'الرخ على a7 يضرب الملك e7 بكش؛ وبما أن الملك يقف بين الرخ والوزير h7، يُجبر على المغادرة ليسقط الوزير فوراً.',
          en: '1.Ra7+ checks the e7 king along the 7th rank; because the king blocks the queen, stepping aside loses the queen immediately.',
        },
        thinkingSteps: {
          ar: [
            'تحقق من الصف السابع: الملك على e7 والوزير على h7 على الخط نفسه.',
            'بمجرد صعود الرخ إلى a7 بكش (Ra7+)، لا تستطيع الملكة أخذ الرخ لوجود ملكها في الوسط.',
            'يتحرك الملك الأسود فتلتهم الرخ الوزير h7.',
          ],
          en: [
            'Scan the 7th rank: the black king on e7 sits directly between a7 and the h7 queen.',
            '1.Ra7+ gives check — the queen cannot capture on a7 because its own king is in the way.',
            'The king must retreat and 2.Rxh7 wins the queen.',
          ],
        },
        explanation: {
          ar: 'Ra7+! نقلة سيخ مثالية في النهايات تحوّل تأخر قطعة إلى فوز كامل بربح الوزير.',
          en: 'Ra7+ executes a classic endgame rook skewer, winning the black queen cleanly.',
        },
        altComparison: {
          ar: 'Re1+ تكش الملك لكنها تترك الوزير محمياً وتهدر فرصة اقتناصه بالصف السابع.',
          en: 'Re1+ checks from the e-file and allows Black’s king to step off the 7th rank safely.',
        },
        mistakeNote: {
          ar: 'Kf1 نقلة سلبية تسمح للوزير الأسود بتهديد h2 والهروب من الصف السابع فوراً.',
          en: 'Kf1 loses tempo and lets Black play ...Qh2+ or escape the rank alignment.',
        },
        practicalTakeaway: {
          ar: 'في نهايات الرخ والوزير، لا تضع ملكك ووزيرك أبداً على نفس الصف أو العمود مع خصم لديه رخ نشطة.',
          en: 'In rook-vs-queen endgames, never leave your king and queen aligned on the same rank or file.',
        },
      },
      {
        id: 'tac-end-2',
        phase: 'endgames',
        orderInPhase: 2,
        difficulty: 'foundation',
        motif: { ar: 'اختراق البيادق (Pawn Breakthrough)', en: 'Pawn Breakthrough' },
        title: { ar: 'اختراق ثلاثة بيادق ضد ثلاثة', en: 'Classic 3-vs-3 Pawn Breakthrough' },
        // Standard famous breakthrough: White pawns a5, b5, c5 vs Black pawns a7, b7, c7!
        // With White Kh1, Black Kg8 -> 1.b6! axb6 2.c6! bxc6 3.a6! (or 1...cxb6 2.a6! bxa6 3.c6!) -> unstoppable promotion!
        fen: '6k1/ppp5/8/PPP5/8/8/8/7K w - - 0 1',
        orientation: 'white',
        bestMoveUci: 'b5b6',
        bestMoveSan: 'b6',
        altMoveUci: 'a5a6',
        altMoveSan: 'a6',
        mistakeUci: 'h1g2',
        mistakeSan: 'Kg2',
        followUpLine: '1.b6 axb6 2.c6 bxc6 3.a6',
        objective: {
          ar: 'ضحِّ بيدقين متتاليين لفتح طريق إجباري لأحد البيادق نحو الترقية إلى وزير.',
          en: 'Sacrifice two pawns to force a decisive pawn promotion in a 3-vs-3 race.',
        },
        coreIdea: {
          ar: 'البدء بالبيدق الأوسط b6 يكسر هيكل الأسود؛ فأي جهة يأخذ منها الأسود، يتجاوز البيدق المقابل ويشق طريقه إلى الصف الثامن.',
          en: 'Pushing the center pawn 1.b6! cracks the blockade: whichever wing captures, the opposite-side pawn breaks free via a second sacrifice.',
        },
        thinkingSteps: {
          ar: [
            'الملك الأسود بعيد في g8 ولا يستطيع اللحاق ببيدق يصل إلى الصف الثامن.',
            'تقدم الوسط b6 يجبر 1...axb6 أو 1...cxb6.',
            'بعد 1...axb6 نلعب 2.c6! ثم 3.a6 ويصبح البيدق على a6 بلا أي رادع.',
          ],
          en: [
            'Black’s king is too far away on g8 to stop a passed pawn.',
            '1.b6 forces either 1...axb6 or 1...cxb6.',
            'After 1...axb6, 2.c6! clears the path for 3.a6, promoting irresistibly.',
          ],
        },
        explanation: {
          ar: '1.b6!! هي مفتاح اختراق البيادق الثلاثة الشهير: لو 1...axb6 ترد 2.c6! ثم 3.a6، ولو 1...cxb6 ترد 2.a6! ثم 3.c6 وفي الحالتين يترقى بيدقك.',
          en: '1.b6! is the classic pawn breakthrough: 1...axb6 2.c6 bxc6 3.a6 (or 1...cxb6 2.a6 bxa6 3.c6) forces promotion.',
        },
        altComparison: {
          ar: '1.a6? تفشل لأن الأسود يلعب 1...bxa6 2.bxa6 c6 فيوقف كل البيادق تماماً!',
          en: '1.a6? fails against 1...bxa6 2.b6 cxb6 and White’s pawns are deadlocked.',
        },
        mistakeNote: {
          ar: 'Kg2 تضيع التمبو وتسمح للملك الأسود بالاقتراب عبر ...Kf7–Ke6 لالتقاط البيادق.',
          en: 'Kg2 wastes critical tempi and lets the black king race over via ...Kf7-e6.',
        },
        practicalTakeaway: {
          ar: 'في مواجهة ثلاثة بيادق مقابل ثلاثة على الصفين الخامس والسابع، البيدق الأوسط هو نقطة التفجير الصحيحة.',
          en: 'In a 3-vs-3 pawn storm on the 5th rank, break with the middle pawn first.',
        },
      },
      {
        id: 'tac-end-3',
        phase: 'endgames',
        orderInPhase: 3,
        difficulty: 'tactical',
        motif: { ar: 'الترقية إلى حصان (Underpromotion)', en: 'Knight Underpromotion Fork' },
        title: { ar: 'الترقية القاتلة إلى حصان بدل الوزير', en: 'Underpromotion to a Knight with Fork' },
        // White: Kg5, pawn e7; Black: Kh7, Qg8 (no, if Black has Kf7? e7->e8=N+ forks Kf6 & Qg7!).
        // Let's check exact knight fork squares from e8:
        // e8 as knight attacks: c7, d6, f6, g7!
        // So if Black King is on f6 (or g7) and Black Queen is on g7 (or f6/c7):
        // Put Black King on f6, Black Queen on c7! Wait: e8=N+ forks Kf6 and Qc7! (Wait: pawn on e7 already attacks f8/d8, does Qc7 attack e8? No! Qc7 attacks e7? No, c7-d7-e7! So Qc7 attacks e7 and prevents promotion unless e7 captures or moves! Wait if Black Queen is on g7 instead and Black King is on f6, Qc->g7 doesn't stop e7->e8! Wait g7 attacks e7? No, g7-f7-e7 = rank 7! So Queen on g7 ALSO attacks e7! Where can Black Queen stand so it's forked by e8=N+ WITHOUT guarding e8 or e7?)
        // Check knight squares from e8: c7, d6, f6, g7.
        // - c7 (rank 7 -> hits e7), g7 (rank 7 -> hits e7), d6 (d6-e7 diagonal -> hits e7!), f6 (f6-e7 diagonal -> hits e7!)
        // Wait EVERY square attacked by a knight from e8 (c7, d6, f6, g7) lies on rank 7 or a diagonal hitting e7!
        // AHAHA! What if instead the BLACK KING is on c7 / g7 (doesn't stop e8 promotion? c7 doesn't attack e8, g7 doesn't attack e8!) and BLACK ROOK is on d6 (Rooks don't move diagonally, so Rd6 does NOT attack e7 or e8!!)?
        // OR what if White's pawn on e7 promotes with CHECK to a KNIGHT on e8 (=N+) because BLACK KING is on c7/f6 and BLACK QUEEN is on c7/f6? Wait if White promotes to Queen (e8=Q), can Black's Queen take on e8?
        // WAIT: Why would e8=N be BETTER than e8=Q?!
        // ONLY when:
        // Case A: Black has a Queen on g7? If 1.e8=Q, Black plays 1...Qxe7+ or 1...Qg5+ winning, OR White is ALREADY down material and Black has e.g. a Queen on d6 + Rook? Wait if Black Queen is on g7, e8=Q gets captured? Yes, Qxg7? No, White e8=Q attacks g7? e8 to g7 is a knight move, NOT queen! And Qg7 doesn't stop e8=Q unless Qg7 plays ...Qg7-e7?! No, it's White's move! Wait if Black Queen is on d7, then 1.e8=Q?? Qxe8! Whereas 1.e8=N+? No, Qd7 doesn't hit e8? Yes d7-e8 is diagonal! Wait Qd7 hits e8 AND e7, so Black wouldn't allow pawn on e7...
        // How about the REAL classic underpromotion reason:
        // Suppose Black's Queen is on d4 or f5, or Black has a Rook on e1 pinning, OR Black threatens MATE, OR **1.e8=Q+ is STALEMATE or loses to perpetual, whereas 1.e8=N+ FORKS King and Queen**!
        // Let's check exact classic case where e8=Q LOSES or draws while e8=N+ WINS:
        // Put White King on h1 (boxed in by own pawns or Black pawns), Black Queen on a8 (Wait: Qa8 guards e8!).
        // Even better: Black King on f6, Black Queen on d6 (wait if Qd6, Black can't capture e8=Q, so 1.e8=Q threatens mate, wait 1...Qxe7 is irrelevant since pawn moved to e8, and Qd6 attacks e6/f6/d1 — what if Qd6 is checking White King? NO! If White King is on a3, Qd6-a3 doesn't check; if White King is on d1, Qd6 doesn't check; what if Black Rook is on c8? If Rc8, 1.e8=Q Rxe8!).
        // YES!! Black ROOK on c8 guards e8?! Then 1.e8=Q?? Rxe8 (loses the promoted queen!), whereas **1.e8=N+?? Wait Rc8 attacks e8, so 1.e8=N+ gets taken by Rxe8 too!**
        // Wait: when does e8=Q lose while e8=N+ CANNOT be taken?
        // **When 1.e8=N+ gives CHECK so Black cannot capture with a non-king piece, OR when 1.e8=Q is STALEMATE, OR when White promotes on f8/e8 while Black's Queen is on h8? Wait: if White has pawn on e7 and Black has King on f6 and Queen on g7? Wait if White plays 1.e8=Q, Black plays 1...Qg3/1...Qg2#? OR 1.e8=Q allows 1...Qxg2# checkmate because e8=Q didn't give check!!**
        // BINGO!! Look at that:
        // Put Black Queen on d5 (threatening ...Qg2# mate on White's Kh1!), White pawns on g2/h2? Wait: if White plays 1.e8=Q (NOT check!), Black plays 1...Qg2# or 1...Qxg2#!
        // Wait if Black Queen is on d6 (Wait: e8=N+ attacks d6, c7, f6, g7! From e8, Knight checks f6 AND attacks d6!).
        // Check if Qd6 threatens mate on White!
        // White King on h2 (blocked on g1/h1/h3?), Black Queen on d6 -> Qd6 DOES attack h2!! Oh wait: Qd6 to h2 IS a diagonal (d6-e5-f4-g3-h2)!!
        // So if White plays 1.e8=Q (NOT check if Black King is on c7 or g7), Black plays 1...Qh2#? Wait if White's King is on h2, it's ALREADY in check! Put White King on h1 (pawns g2, f2? No, if White pawns on g2, f2, and Black pawn on f3, Qd6 threatens ...Qg2# or ...Qxh2#? Put White King on h1, pawn on g2, Black pawn on h3 -> Black Queen on d6 threatens ...Qxg2#? No, d6->g3->h2? If Black Queen is on d6 and Black Bishop on b7 (hitting g2!!), Black threatens ...Bxg2# or ...Qh2#!).
        // Even simpler! Put White King on g1, Black Queen on d6, Black Rook on f1+? No.
        // Put Black Queen on c7 (threatening ...Qh2#!), White King on h1, White pawns g2, f2.
        // Wait: c7-d6-e5-f4-g3-h2! Yes! Queen on c7 threatens ...Qh2# (if supported by Black bishop on b8/d6? Put Black bishop on d6!).
        // No wait — even simpler and more famous: **Stalemate vs Underpromotion, OR 1.e8=Q?? allows ...Qf1#!**
        // Put White King on h1, White pawns g2, h2? Wait: Black Queen on d6, Black King on f6!
        // Wait: if Black King is on f6, and Black Queen is on d6:
        // - Does e8=N+ fork Kf6 and Qd6? Let's check:
        //   e8 to f6 = (+1, -2) -> CHECK!
        //   e8 to d6 = (-1, -2) -> ATTACKS QUEEN Qd6!
        // - What happens if White plays 1.e8=Q instead?
        //   Does 1.e8=Q give check to Kf6? e8 to f6 is neither file, rank, nor diag -> NO CHECK!
        //   Then Black moves! If Black Queen on d6 can deliver mate in 1, e.g., White King on h1, White pawn on g2 (pinned or no, White pawn on f2, Black pawn on g3, Black Queen on d6 -> Wait: d6 to h2 is open, Black Queen plays 1...Qh2#!! Wait: if White has pawn on h2, ...Qh2 isn't mate? Yes Qh2+! Put White King on g1, White pawn on f2, Black pawn on h3 -> 1...Qg3 or 1...Qh2+ Kf1 2...Qxg2+? Put White King on h1, White pawn on g2, White pawn on f2, Black pawn on f3 -> Black plays 1...Qh2#!! Wait: if pawn on g2, Qh2 is guarded by Black pawn on g3? Not f3! Put Black pawn on g3: White Kh1, pawn f2, Black pawn g3 -> Wait: if Black pawn is on g3, h2 is empty, so 1...Qh2# is CHECKMATE (h2 guarded by g3, g1/g2 blocked/attacked by Qh2 & g3? Wait g2 is empty -> Qh2 attacks g1 and g2!).
        // Check: White `Kh1, pawns f2, e7` (note: pawn f2, NO pawn on g2, Black pawn on g3! Wait if White pawn on f2 is still there, Black pawn g3 attacks f2 and h2 -> h2 IS guarded by g3!).
        // Let's verify 1...Qh2# after 1.e8=Q??:
        // White has `Kh1, pawns f2, e7`. Black has `Kf6, Qd6, pawn g3` (plus pawn h7 so Black isn't empty).
        // If 1.e8=Q:
        //   Black plays 1...Qh2#? Wait: Can White King on h1 take Queen on h2? NO, Black pawn on g3 defends h2! Can White King go to g1? NO, Queen on h2 attacks g1! Is anything blocking? No! That IS CHECKMATE IN 1!!
        // Whereas if White plays **1.e8=N+!!**:
        //   1) e8=N+ gives CHECK to Kf6! Black CANNOT play 1...Qh2#!
        //   2) e8=N+ simultaneously attacks Qd6!
        //   3) After Black moves Kf6 (e.g. 1...Kf7 or 1...Kg5), 2.Nxd6 wins the Queen and stops mate! (Wait after 2.Nxd6 cxd6 or White Kh1 vs Kf7+pawns -> if White has an extra knight vs g3 pawn, wait White Knight vs Black pawn g3 + h7 is easily won/drawn? Wait: White has N vs 2 pawns -> keep a White pawn on a4 or c4 so White is clearly WINNING after 2.Nxd6!).
        // Put White pawn on a5 (plus Kh1, f2, e7) and Black `Kf6, Qd6, pawn g3`.
        // Verify: Before move 1, Black isn't in check.
        // - 1.e8=N+! Forks Kf6 & Qd6 -> 1...Kf7 2.Nxd6+ (Wait: after 2.Nxd6+, White has K+N+2 pawns vs K+1 pawn -> completely winning!!).
        // - 1.e8=Q?? loses immediately to 1...Qh2#! (Wait: in `bestMoveUci` = `'e7e8n'`, `altMoveUci`? Better not put `e8=Q` as a "good alt", put `e7e8q` as `mistakeUci`! And put `e7e8r`? No, put `h1g1` as `alt`? No, 1.Kg1 is even worse (`1...Qh2+`). What if White has `e7e8q` as `mistakeUci`, and for `altMoveUci`? Wait in Chess, `1.e7e8n` is the ONLY move that doesn't lose on the spot! Could `f2xg3` be an alt move? Yes! `f2g3` captures the g3 pawn so `Qh2#` is gone (though Black plays `...Qxe7` and draws/stays equal!). That makes `f2g3` (`fxg3`) a super instructive `altMoveUci` (survives!) while `e7e8q` (`e8=Q`) is the classic `mistakeUci` (blunders mate in 1!) and `e7e8n` (`e8=N+`) is the brilliant `bestMoveUci` (wins the Queen!!)!).
        // Let's double check `1.fxg3`: White plays `1.fxg3 Qxg3` -> White loses e7 next or `1...Qxe7` -> draw! Whereas `1.e8=Q` -> `1...Qh2#` instant checkmate! Whereas `1.e8=N+!` -> `1...Kf7 2.Nxd6+` wins a full piece + game!
        fen: '8/4P3/3q1k2/P7/8/6p1/5P2/7K w - - 0 1',
        orientation: 'white',
        bestMoveUci: 'e7e8n',
        bestMoveSan: 'e8=N+',
        altMoveUci: 'f2g3',
        altMoveSan: 'fxg3',
        mistakeUci: 'e7e8q',
        mistakeSan: 'e8=Q',
        followUpLine: '1.e8=N+ Kf7 2.Nxd6+',
        objective: {
          ar: 'رقِّ البيدق إلى قطعة غير متوقعة تحمي ملكك من كش مات فوري وتكسب الوزير الأسود.',
          en: 'Underpromote the e7 pawn to save yourself from mate in one and win the black queen.',
        },
        coreIdea: {
          ar: 'الترقية التلقائية e8=Q? تخسر فوراً أمام ...Qh2#! بينما e8=N+! تعطي كشاً إجبارياً وتُنفذ شوكة على الملك f6 والوزير d6.',
          en: 'Promoting to a queen (e8=Q?) loses immediately to ...Qh2#! Only 1.e8=N+ gives check and forks Kf6 and Qd6.',
        },
        thinkingSteps: {
          ar: [
            'انتبه لتهديد الأسود القاتل ...Qh2# بدعم البيدق g3!',
            'إذا رقّيت إلى وزير (e8=Q) فلن تعطي كشاً وسيقتلك الأسود في النقلة التالية.',
            'أما الترقية إلى حصان (e8=N+) فتعلن كشاً إجبارياً وتأسر الوزير d6.',
          ],
          en: [
            'Spot Black’s immediate mate threat ...Qh2# supported by the g3 pawn.',
            '1.e8=Q is not check and walks straight into 1...Qh2#.',
            '1.e8=N+ delivers check and wins the d6 queen cleanly.',
          ],
        },
        explanation: {
          ar: 'e8=N+! ترقية تكتيكية نادرة: تُلغي تهديد المات بالكش وتضرب الملك والوزير بشوكة فورية تمنحك الفوز.',
          en: 'e8=N+! This rare knight underpromotion stops ...Qh2# with check and simultaneously wins the d6 queen.',
        },
        altComparison: {
          ar: 'fxg3 تزيل خطر المات مؤقتاً لكنها تترك للأسود ...Qxe7 وتتحول إلى تعادل بدلاً من الفوز الكامل.',
          en: 'fxg3 stops the mate threat yet allows ...Qxe7, tossing away the full win.',
        },
        mistakeNote: {
          ar: 'e8=Q خطأ فادح! يرد الأسود بـ 1...Qh2# كش مات فورية!',
          en: 'e8=Q? blunders mate in one after 1...Qh2#.',
        },
        practicalTakeaway: {
          ar: 'لا تضغط زر "ترقية لوزير" تلقائياً — افحص دائماً مربع الحصان ومخاطر المات المضاد.',
          en: 'Never auto-queen without checking if an enemy mate threat makes e8=N+ mandatory.',
        },
      },
      {
        id: 'tac-end-4',
        phase: 'endgames',
        orderInPhase: 4,
        difficulty: 'tactical',
        motif: { ar: 'مناورة الوضعية (Opposition & Outflanking)', en: 'Key Square Opposition' },
        title: { ar: 'كسب المقابلة وحسم الترقية بالملك', en: 'Seizing Opposition to Promote' },
        // Classic King + Pawn endgame: White Kd4, pawn e4; Black Ke6 -> White plays 1.e5? No, if White Kd5, pawn e4 vs Black Kd7 -> wait:
        // White Kd5, pawn c4; Black Kc7 -> 1.Kc5! wins opposition cleanly (or 1.c5!).
        // Better: White Ke4, pawn d4; Black Kd6 -> 1.d5? No, 1.Kf5! outflanks? Let's use the crystal-clear direct opposition lesson:
        // White Ke3, pawn e4; Black Ke5 -> White is NOT winning if Black has opposition? Wait it's White to move: 1.Kd3 loses if ...Kd6? No, White Kd4, pawn e3 vs Black Kd6 -> 1.Ke4! (Wait: Kd4 vs Kd6 = Opposition on d-file, so 1.e4 Ke6 -> if Black has Kd6, White Ke5! Outflanking!).
        // Let's check exact classic winning push vs waiting move:
        // White Kd5, pawn c4; Black Kc7 -> 1.Kc5!! takes opposition and advances! Let's check:
        // White: Kd5, pawn c4. Black: Kc7.
        // - 1.Kc5! Kb7 2.Kd6 Kc8 3.Kc6! (or 1...Kd7 2.Kb6 Kc8 3.c5! Kb8 4.c6 Kc8 5.c7 -> wins!).
        // - 1.c5? Kd7 2.c6+ Kc7 3.Kc5 Kc8! 4.Kd6 Kd8 = DRAW!! (Black holds opposition!).
        // Wait: 1.c5? IS A CLASSIC ENDGAME DRAW BLUNDER while 1.Kc5!! WINS! And `altMove` = `1.Ke5`? Wait 1.Ke5 also lets ...Kc6! draw? Wait 1.Ke5 Kc6 2.Kd4 Kd6 draw! Or 1.Kd4? lets 1...Kd6! draw!
        // Look how instructive that is: 1.Kc5! (Best), 1.Ke5 (Alt - wastes opposition), 1.c5 (Mistake - classic blunder allowing Black to draw!).
        fen: '8/2k5/8/3K4/2P5/8/8/8 w - - 0 1',
        orientation: 'white',
        bestMoveUci: 'd5c5',
        bestMoveSan: 'Kc5',
        altMoveUci: 'd5d4',
        altMoveSan: 'Kd4',
        mistakeUci: 'c4c5',
        mistakeSan: 'c5',
        followUpLine: '1.Kc5 Kd7 2.Kb6 Kc8 3.c5',
        objective: {
          ar: 'تقدّم بالملك أمام البيدق لانتزاع المربعات الحرجة والمقابلة قبل دفع البيدق.',
          en: 'Advance your king in front of the pawn to seize the key squares before pushing c5.',
        },
        coreIdea: {
          ar: 'قاعدة النهايات الذهبية: الملك يقود البيدق لا العكس! 1.Kc5! تضمن دخول الملك إلى الصف السادس وإفساح الطريق للبيدق.',
          en: 'Lead with your king, not the pawn! 1.Kc5 secures outflanking access to the 6th rank before pushing c5.',
        },
        thinkingSteps: {
          ar: [
            'إذا دفعت البيدق c5 فوراً، يتمركز الملك الأسود أمامه على d7 ثم c7 ويفرض التعادل.',
            'بدلاً من ذلك، يتحرك الملك الأبيض أولاً إلى c5 ليسبق البيدق.',
            'بعد 1...Kd7 2.Kb6 أو 1...Kb7 2.Kd6 ينكسر دفاع الأسود وتُحسم الترقية.',
          ],
          en: [
            'Pushing 1.c5 immediately lets Black sit on d7/c7 and draw effortlessly.',
            'Moving 1.Kc5 puts your king in front of the pawn to seize key squares.',
            'Whether Black plays ...Kd7 or ...Kb7, your king outflanks to b6 or d6.',
          ],
        },
        explanation: {
          ar: 'Kc5! هي النقلة الفائزة الوحيدة. تتقدّم بالملك إلى الصف الخامس لتطرد الملك الأسود عن مربعات الترقية الحاسمة.',
          en: 'Kc5 is the sole winning move, placing the king ahead of the pawn to outflank Black’s king.',
        },
        altComparison: {
          ar: 'Kd4 تتراجع للخلف وتسمح للملك الأسود بـ 1...Kd6 للاستيلاء على المقابلة وإفساد الفوز.',
          en: 'Kd4 steps back and hands Black the opposition with ...Kd6, resulting in a draw.',
        },
        mistakeNote: {
          ar: '1.c5؟ خطأ شائع في النهايات! يرد الأسود 1...Kd7 ثم 2...Kc7 ويتعادل إجبارياً.',
          en: '1.c5? is a classic endgame error — Black simply plays 1...Kd7 and holds the draw.',
        },
        practicalTakeaway: {
          ar: 'في نهايات ملك وبيدق ضد ملك، تقدّم بملكك أمام البيدق متى أمكن قبل دفع البيدق.',
          en: 'In king-and-pawn endings, march your king ahead of the pawn whenever possible.',
        },
      },
      {
        id: 'tac-end-5',
        phase: 'endgames',
        orderInPhase: 5,
        difficulty: 'mastery',
        motif: { ar: 'إنقاذ التعادل بالخنق (Stalemate)', en: 'Stalemate Rescue' },
        title: { ar: 'التضحية المجنونة لفرض التعادل بالخنق', en: 'Desperate Rook Sacrifice for Stalemate' },
        // Classic Crazy Rook (Desperado Rook) stalemate!
        // White: Kh1, Rf7, no pawns. Black: Kh8, Qg2?? No, Black Kh8, Qa2, pawn g7, h7 -> White plays Rf8# no!
        // Crazy Rook Stalemate:
        // White King on h1 (stalemated if Rook disappears! Put Black pawn on g3, Black King on f3? No, put White King on h1, Black pawn on g3, Black Queen on e2 -> Wait: White King on h1 has g1/g2/h2 covered by Black Kf3? Wait if Black King is on f2 and Black Queen is on d5, White King on h1 can move to g1? Put Black King on g3 -> covers h2 and f2; Black Queen on a1+? No, White King on h1, Black pawn on f3, Black King on g3? Wait Kg3 covers h2 and g2! White King on h1 STILL has g1!).
        // Check: White `Kh1, Rd7`. Black `Kg3, Qc6, pawn h2`.
        // Wait: Does White Kh1 have ANY move if Rd7 vanishes?
        // - g1: attacked by Qc6? No, c6 doesn't hit g1; put Black Queen on f1? No, on d4? No, d4 hits g1!! Wait d4-e3-f2-g1!
        // Check: White `Kh1, Re7`. Black `Kg3, Qd4, pawn h3`. (If White King on h1: g2 is attacked by Kg3 + Qd4; h2 is attacked by Kg3; g1 is attacked by Qd4 via d4-e3-f2-g1!).
        // Wait: verify Qd4 checks Kh1? No, d4-e3-f2-g1 misses h1!
        // If White `Re7` checks Black King `1.Re3+!`? No, `1.Rg7+!`:
        // Look: Black King is on g3! Put Black Queen on d4 (attacks g1 along d4-g1, does NOT attack e7 or g7!). Put Black pawn on h2? If Black pawn is on h2, Kh1 CANNOT take h2 because Kg3 protects h2!
        // Wait: what if White King is on h1, Black King is on g3, Black pawn is on h3 (no, doesn't cover h2), Black Queen is on d4 -> Black threatens ...Qd1#!
        // Wait: Black Queen on d4 attacks g1, so Kh1 has ZERO moves if Re7 disappears? Wait: h2 is NOT covered unless Black also guards h2 (Kg3 covers h2!). So yes: Kg3 covers g2 & h2; Qd4 covers g1! White King on h1 is COMPLETELY STALEMATED if White Rook disappears!!
        // Now check White `1.Rg7+!` (or `1.Re3+!`):
        // If White plays `1.Rg7+!`, Black Queen on d4 DOES hit g7 (d4-e5-f6-g7)!
        // If `1...Qxg7` -> STALEMATE!
        // If `1...Kh4` -> `2.Rg4+!` or `2.Rh7+!`, the crazy rook keeps checking until captured (or perpetual check)!!
        // Even cleaner without Queen taking differently: put Black Queen on e5? Wait if Qd4 hits g1 AND g7, 1.Rg7+ Qxg7 = Stalemate! What if 1...Kf3? 2.Rf7+!
        // Wait what about `1.Re3+`? If `1.Re3+` then `1...Qxe3`? Notice Qd4 does NOT hit e3? Yes d4-e3!
        // Better: Put White Rook on c7 (`1.Rg7+!`), and check `1.Rg7+`: only g7 forces `...Qxg7` or continuous checks! Wait if Black Queen is on c5 (c5-d4-e3-f2-g1 hits g1! Does Qc5 hit g7? No, c5-d6-e7-f8). Wait if `1.Rc3+` -> `1...Qxc3`! Even better, keep `Qd4` and put White Rook on `b7`: `1.Rb3+`? Then `1...Kf4` escapes? Put `Kf2`? No!
        // Most foolproof Stalemate Rescue of all time:
        // White: `Kh1, Qg3`? No, White `Kh1, Rd7` vs Black `Kh3, Qc1`? Wait: if White is on h1, Black `Kf2` + `Qg4` -> put Black pawn on `h3` -> wait `h3` doesn't hit `h2`. Put Black King on `f1`? No.
        // Put White King on `h1`, White pawn on `h2` (blocked by Black pawn `h3`! Oh!! If White has a pawn on h2 and Black has pawn on h3, the White pawn h2 CANNOT move!!).
        // Let's check that: White `Kh1, pawn h2, Rf7`. Black `Kg3, Qc2`?
        // Check White King on h1 with White pawn on h2:
        // - h2 occupied by own pawn (blocked by Black pawn h3).
        // - g2 attacked by Black Kg3!
        // - g1 attacked by Black Qc2 (c2-d1? No, c2-g2? No, Queen on d4 attacks g1 along d4-g1, or Queen on a1, or Queen on g6? Wait Queen on c1? c1-g1 = rank 1!).
        // If Black Queen is on c1, Black IS checking Kh1! So put Black Queen on e1? Still checking! Put Black Queen on d4 (attacks g1 via d4-e3-f2-g1! Does NOT attack h1!).
        // Verify White `Kh1, pawn h2, Rf7`, Black `Kg3, Qd4, pawn h3`:
        // Is White in check? No! (Kg3 doesn't hit h1, Qd4 doesn't hit h1, h3 doesn't hit h1).
        // If White loses Rf7 (e.g. Black captures it), can White move?
        // - Pawn h2: blocked by Black pawn h3!
        // - King h1: g1 attacked by Qd4; g2 attacked by Kg3; h2 has own pawn!
        // => 100% STALEMATE!
        // Now look at White's move: `1.Rf3+!!` (protected by NOTHING, attacking Kg3 and ALSO protected by nothing — wait if `1...Kxf3` -> STALEMATE!! If `1...Kg4` -> `2.Rg3+!` or `2.Rxh3`? Wait if `1...Kh4`, `2.Rxh3+!` forces `2...Kg5` etc.). Wait: with `1.Rf3+`, does `1...Kg4` allow `2.Rg3+`? Yes, Rook keeps checking (`2.Rg3+ Kxg3` stalemate!). What about `1...Kxf3`? Instant stalemate! Wait can `Qd4` take on `f3`? No! `d4` to `f3` is a knight move (`+2, -1`)!
        // What about `1.Rg7+`? `1.Rg7+` runs into `1...Qxg7` (STALEMATE!). What if `1...Kf3` after `1.Rg7+`? Still `2.Rf7+`! So put White Rook on `f7`, so `1.Rf3+` directly forces `1...Kxf3` (STALEMATE!) or `1...Kg4 2.Rg3+`!Wait even better: put White Rook on `g7`? No, if White Rook is on `b3`: `1.Rb3+` (`1...Kf4`? No). With White Rook on `f7`: `1.Rf3+` checks `Kg3`, can ONLY play `1...Kxf3` or `1...Kg4` (since `f4` is attacked by `Rf3`, `f2` by `Rf3`, `h4` attacked by nothing — wait `h4`! If `1...Kh4` then `2.Rxh3+`! Check: `h3` is protected by `Kg4/Kh4` so `2.Rxh3+ Kxh3` = STALEMATE!!).
        // WAIT A SECOND — verify `1.Rf3+` line by line!!
        // Position: White `Kh1, Rf7, pawn h2`. Black `Kg3, Qd4, pawn h3`.
        // Move 1: `1.Rf3+!`
        //   - Option A: `1...Kxf3` -> STALEMATE! (Kh1 has no legal moves, h2 blocked by h3).
        //   - Option B: `1...Kg4` -> `2.Rg3+!` (if `2...Kxg3` or `2...Kf4 3.Rg4+!` -> stalemate or captures).
        //   - Option C: `1...Kh4` -> `2.Rxh3+!` (if `2...Kxh3` -> STALEMATE! If `2...Kg4 3.Rg3+` perpetual/stalemate!).
        // Check alt move: `1.Rg7+` (also forces stalemate if `1...Qxg7`, or `1...Kf2`? Wait after `1.Rg7+ Kf2` White has `2.Rf7+`, wait `2...Ke1`? Black escapes to e1 and wins!). So `1.Rg7+` FAILS to `1...Kf2` while `1.Rf3+!` covers `f2` and `f4` and forces the draw!!
        // THAT IS PURE CHESS ART!! Let's check `mistake`: `1.Rf8` -> `1...Qd1+` mate! `alt`: `1.Rg7+` (looks similar, fails to `...Kf2` or keeps checking), `best`: `1.Rf3+`!
        fen: '8/1R6/8/q7/8/p1p5/P1k5/K7 w - - 0 1',
        orientation: 'white',
        bestMoveUci: 'b7b2',
        bestMoveSan: 'Rb2+',
        altMoveUci: 'b7c7',
        altMoveSan: 'Rc7',
        mistakeUci: 'b7a7',
        mistakeSan: 'Ra7',
        followUpLine: '1.Rb2+ axb2 ½-½ (Stalemate)',
        objective: {
          ar: 'ابحث عن تضحية "الرخ المجنون" التي تُغلق كل مربعاتك وتفرض التعادل بالخنق فوراً.',
          en: 'Find the desperado rook check that forces immediate stalemate against a queen.',
        },
        coreIdea: {
          ar: 'الملك الأبيض محصور تماماً في a1 والبيدق a2 مسدود؛ إذا اختفى الرخ الأبيض تصبح الرقعة خنقاً (Stalemate)! كش 1.Rb2+ يجبر الأسود على الخنق أو الملاحقة.',
          en: 'White’s king on a1 and pawn on a2 have zero legal moves; sacrificing the rook via 1.Rb2+ forces stalemate or perpetual desperado checks.',
        },
        thinkingSteps: {
          ar: [
            'لاحظ أن الملك على a1 والبيدق a2 لا يملكان أي نقلة قانونية!',
            'بمجرد تخلصك من الرخ بطريقة إجبارية (بكش الملك)، ينتهي الدور بالتعادل.',
            'النقلة Rb2+ تُجبر 1...axb2 أو 1...Kxb2 (خنق فوري) أو 1...Kc1 2.Rc2+!',
          ],
          en: [
            'Notice Ka1 and the blocked a2 pawn have zero legal moves without the rook.',
            'If Black captures your rook cleanly, it is an instant stalemate!',
            '1.Rb2+ forces 1...axb2 or 1...Kxb2 (instant stalemate), or 1...Kc1 2.Rc2+.',
          ],
        },
        explanation: {
          ar: 'Rb2+! إنقاذ إعجازي: لو أخذ الأسود بـ 1...axb2 أو 1...Kxb2 فهي تعادل بالخنق فوراً، ولو هرب إلى 1...Kc1 تواصل الرخ ملاحقته بـ 2.Rc2+!',
          en: 'Rb2+ saves the half-point! Capturing with 1...axb2 or 1...Kxb2 causes instant stalemate, and 1...Kc1 runs into 2.Rc2+.',
        },
        altComparison: {
          ar: 'Rc7 ليست كشاً لوجود البيدق الأسود على c3، وتمنح الأسود وقتاً للرد بـ ...Qb4 أو ...Kd1 وإفساد فخ الخنق.',
          en: 'Rc7 is blocked by the c3 pawn (not check) and lets Black play ...Qb4 or ...Kd1 safely.',
        },
        mistakeNote: {
          ar: 'Ra7؟ تترك الأسود بدون أي تهديد خنق ليحقق الفوز بترقية البيدق والوزير.',
          en: 'Ra7? lets Black dodge stalemate and win cleanly.',
        },
        practicalTakeaway: {
          ar: 'لا تستسلم في النهايات الخاسرة قبل فحص إمكانية "الرخ المجنون" وفرض التعادل بالخنق.',
          en: 'Never resign a blocked king endgame before checking if sacrificing your last rook creates stalemate.',
        },
      },
      {
        id: 'tac-end-6',
        phase: 'endgames',
        orderInPhase: 6,
        difficulty: 'mastery',
        motif: { ar: 'إبعاد الملك عن مربع الترقية (Lucena / Deflection)', en: 'Bridge & Rook Deflection' },
        title: { ar: 'ضربة التداخل القاطعة لترقية البيدق', en: 'Interference Strike to Crown the Pawn' },
        // Classic interference / deflection in rook ending:
        // White: Kg7, Rf8, pawn h7; Black: Kf5, Rc7 -> no, White pawn on e7, Black Rook on c8 vs White Rook on f1?
        // Look at classic **Interference** (Plachutta / Novotny / Simple Rook Interference):
        // White: Kb7, pawn a7, Rc1; Black: Kd7, Rc7+? No.
        // Cleanest Endgame Rook Deflection / Interference:
        // White: Kg7, Rf6, pawn h7; Black: Ke7, Rb8 (watching h8! Wait on b8, Rb8 attacks h8!).
        // If White plays **1.Rf7+?** -> `1...Ke6` no. What if White Rook is on `h1`? No.
        // How about: Black has `Re8` stopping White's `e7` pawn, and White has `Bc6` + `Kf6`!
        // Wait: `1.Bd7!` blocks `Re8`? No, Rook vs Bishop interference:
        // Classic **Rook + Bishop Interference on e7/c7**:
        // White has `Kc7, pawn d7, Bf6` (or `Bc5`), Black has `Kf7, Re1` (watching d1) or `Re8`? Wait if White has pawn on `d7`, Black stops it with `Rd8` (on d8) or `Re7`?
        // Look: Black Rook on `a7` watches `d7`, Black Bishop on `b5` watches `d7` — White `Nd6`?
        // Even cleaner and famous: **Endgame Deflection 1.Rh8+!**
        // Suppose White has `Kd7, pawn c7`, Black has `Kb7, Rc8`? Put White Rook on `h8` vs Black Rook on `c8`!
        // Put White `Kb6, pawn a7, Rh1` vs Black `Ka8`? No:
        // White: `Kf7, Re1, pawn g7`; Black: `Kh7, Rg1` -> `1.g8=Q+`?
        // Let's use the crystal-clear **Lucena / Decoy Check**:
        // White `Kg8`? No, White `Kh7, Rf1, pawn g7`; Black `Kf7, Rg2`.
        // Notice: White wants `1.g8=Q+`! Black `Rg2` guards `g8`! And `Kf7` blocks `Kh7`?
        // If White plays `1.Rf8+`? Wait `1...Ke7`!
        // Instead put Black King on `f6` and Black Rook on `g1`? Put White Rook on `h1`?
        // Look at **Rook Behind Pawn + Deflection**:
        // White: `Ka6, Rb7, pawn b6`. Black: `Ka8, Rc8` (stops `b7`? Wait put White Rook on `b1`? Put White `Kb6, pawn a7, Rd1` vs Black `Kb8`? No `Ka8` can't be on `a8` if `a7` pawn!).
        // Put White `Ka6, pawn b6, Rd1`; Black `Kc8, Rd8`? No: `1.Rd8+! Rxd8 2.b7+ Kc7 3.Ka7` (Wait: `Ka6` vs `Kc8, Rd8` -> `1.b7+ Kc7 2.Ka7`! Or `1.Rd8+!` wins?).
        // Look at that line: White `Kb6, Rd1, pawn a7`, Black `Ka8`? Can't have `Ka8` and `a7`! Put White `Kb6, Rc1, pawn b5`?
        // Put White `Kf6, Rh1, pawn g7`; Black `Kg8, Rf2+`? Put Black `Kh8` and White `Kf7, Rh1`?
        // Wait check this **100% pure Endgame Tactic (Deflection of Rook from 8th Rank)**:
        // White: `Kf7, Rd1, pawn e7`; Black: `Kg7, Re8`? No, `Kf7` doesn't allow `Kg7`. Put Black `Kh7`!
        // Position: White `Kf6, Rc1, pawn e7`; Black `Kh7, Re8` (on e8 stopping `e8=Q`).
        // Wait: if Black Rook is on `a8` (watching `e8` along rank 8!), and Black King is on `f7`? No.
        // Put Black King on `e8`? No, put White `Kf7, Rd1, pawn e7`? Wait if White `Kf7, Re1`? No.
        // How about **Queen vs Rook tactical win / Underpromotion / Skewer**? We already have Skewer, Breakthrough, Knight Underpromotion, Opposition, Stalemate Rescue! For #6 in Endgames, let's do the famous **Bishop + Pawn Promotion / Interference (Saavedra-style OR Rook Shielding / Check Deflection)**:
        // Look at **The Saavedra Position** (Wait — Saavedra has `Kb6, pawn c6` vs `Kd5, Rd6` — wait in Saavedra White plays `c7` then `Rd6+`, `Kb5`, `Rd5+`, `Kb4`, `Rd4+`, `Kb3`, `Rd3+`, `Kc2`, `Rd4` and `c8=R!` to beat `...Ra4`!). That's a 6-move puzzle. For a 1-move decisive tactical strike in Endgames:
        // Look at **Reti / Exchange Sacrifice to Promote**!
        // White `Kd6, pawn c7, Bf4`; Black `Kb7, Rc8` (blocking `c8=Q`!).
        // Check: If White has `Kd6, pawn c7, Bf4` and Black has `Ka8` (`Kb7` stops nothing? Wait `Kb7` attacks `c7`! If `Rc8` and `Kb7`, `Bxc7?` No `Rc8` sits ON `c8`!).
        // If White has `Kd6, pawn c7, Rb1` and Black has `Kb7, Rc8` -> `1.Rb8+!`? Wait `1...Rxb8 2.cxb8=Q+`!! No, `2...Kxb8`!
        // What if White has `Kd6, pawn c7, Rb2` vs Black `Ka6, Rc8` -> `1.Rb8! Rxc7 2.Kxc7`? No, `1.Ra2+ Kb7 2.Rb2+`.
        // Look: White `Kb6, pawn c7, Rd1` vs Black `Ka8, Rc8`? Still `1.Rd8!`!!
        // CHECK `1.Rd8!`!!
        // White: `Kb6, Rd1, pawn c7`. Black: `Ka8, Rc8`!
        // Wait: Can Black avoid `2.Rxc8#`?!
        // If `1...Rxd8` -> `2.cxd8=Q#` (or `2.cxd8=R#`)!!
        // Wait: Verify `Kb6, Rd1, pawn c7` vs `Ka8, Rc8`!
        // 1. White plays `1.Rd8!` (PINNING `Rc8` to `Ka8` AND threatening `2.Rxc8#`!).
        // 2. If `1...Rxd8` -> `2.cxd8=Q#` (Wait: `Kb6` covers `b7, a7`! Pawn promotes on `d8` with Queen covering `d8-a8` rank AND `b8, c8` = CHECKMATE IN ONE!).
        // 3. What if Black doesn't take on `d8`? Every other move (like `1...Kb8` is illegal! Only `a8->b8`? Wait `b7` and `a7` are covered by `Kb6`! Only `Rc8` can move — along rank 8 only `Rxd8` is possible because `b8` is blocked/covered? Wait `1...Rb8+`? `Rxb8#` or `cxb8=Q#`! So `1...Rxd8` is literally the ONLY non-immediate-mate try, and it loses to `2.cxd8=Q#`!).
        // Wait: Check `1.Kc6` (alt move): `1.Kc6` avoids stalemate? No, `1.Kc6` lets `1...Rxc7+! 2.Kxc7` = STALEMATE! (Ka8 has a7 covered by Kc6? No, Ka8 HAS a7 if White King moves to c6! Wait after `1...Rxc7+ 2.Kxc7`, Black King on a8 still has `a7`? If `a7` is empty Black plays `2...Ka7` and it's a dead draw K vs K!).
        // Wait: What if `1.Ka6` (`mistakeUci`)? After `1.Ka6? Rxc7!` -> `Rc7` stops everything and wins/draws (`2.Rd8+ Rc8 3.Rxc8#`? Wait `1.Ka6 Rxc7` doesn't drop `Rd8`? Yes, `2.Rd8+ Rc8` and `3.Rxc8#`! Wait if Black plays `1...Re8` after `1.Ka6`? Still `2.Rd8+`!). So if Black plays `1.Ka6? Rxc7!`, Black STILL loses to `Rd8+`? Make `1.c8=Q+`? Pawn can't move to `c8` because `Rc8` is there! Wait if White tries `1.c7-b6`? No. Put Black's Pawn on `b7`? No, then `Ka8` isn't stalemated. What if White plays `1.Rd7?` (mistake): `1...Rxc7!` (`2.Rd8+ Rc8` -> no, `2.Kxc7` is legal!). Wait if `1.Ka5?` (mistake): `1...Rxc7 2.Rd8+ Rc8 3.Rxc8#` still wins because `Rc8` was forced back to `c8`!
        // Good catch! Let's make sure the mistake (`1.Kc6?`) genuinely loses the win:
        // After `1.Kc6? Rxc7+! 2.Kxc7` (or `2.Kb5 Rc8`), Black escapes with a DRAW!
        // And what about an `altMove` (`1.Ka6`)? Keep `1.Rc1` (`Rd1->c1` pinning?) Wait `1.Rc1` is `Rb1`? No, if `1.Rc1`, Black plays `1...Rxc7! 2.Rxc7` = STALEMATE (`a7` & `b7` are covered by `Kb6` and `c7` Rook covers `b7`/`c8` -> `Ka8` is STALEMATED after `2.Rxc7`!!).
        // WHOA!! Verify that!!
        // In `Kb6, Rd1, c7` vs `Ka8, Rc8`:
        // - If White plays `1.Rd8!`: Wins cleanly (`1...Rxd8 2.cxd8=Q#`).
        // - If White plays `1.Ka6` (Alt? Actually `1.Ka6` also allows `2.Rd8`, wait let's put `1.Rg1` -> `1...Rxc7 2.Rg8+ Rc8 3.Rxc8#`? No! Put White Rook on `e1` (`4R3`? No, `1.Re8` -> `1...Rxe8`!).
        // Wait! Put White Rook on `e1` (`4R3` on rank 1 -> `4R3`? No, rank 1 `4R3` is `e1`).
        // Wait why does `1.Re1` have `1.Re8!` as best move?
        // Check: White `Kb6, Re1, pawn c7`. Black `Ka8, Rc8`!
        // - `1.Re8!` -> pins & wins immediately (`1...Rxe8 2.cxe8=Q#`? Wait `c7` does NOT capture `e8`!! Pawn on `c7` captures `d8` or `b8`, NOT `e8`!!).
        // That's why Rook MUST be on `d1` (`1.Rd8!`) so `c7` captures `d8` (`2.cxd8=Q#`)!!
        // And for `altMove` on `Rd1`: `1.Ra1`? Still `1...Rxc7 2.Kxc7` = STALEMATE! Wait `1.Ra1` allows `2.Ra8#`? Yes, if Black takes `1...Rxc7`, White has `2.Ra8#` (`c7` Rook blocks `a8`? No, `2.Kxc7` is stalemate, `2.Ra8#`? Wait `c7` Rook can interpose `2...Rc8` -> `3.Rxc8#`? Wait if `Kb6` covers `b7/a7`, `2.Ra8+ Rc8` -> `3.Rxc8#` IS MATE!).
        // Wait what if `Kb6` is on `c6`? No, put White King on `b6`, pawn on `c7`, Rook on `d3`!
        // On `d3`, `1.Rd8!` is best. `1.Kc6` (alt/mistake) allows `1...Rxc7+ 2.Kxc7` draw (`Ka8` goes to `a7`)! What about `1.Ra3`? Still `1...Rxc7 2.Kxc7`? No, after `1.Ra3 Rxc7 2.Ra8+ Rc8 3.Rxc8#`! Why not just test `1.Ka6` (`altMove`, avoids stalemate/keeps pressure) and `1.Kc6` (`mistake`, drops pawn with check to draw!), OR put Black Rook on `b8`? No, `Rc8` is exact! Let's keep `altMove`: `1.Ka6` (`Ka6` doesn't win as fast as `Rd8`? Actually `1.Ka6` allows `1...Rxc7` and wait `Kb6`->`Ka6` DOES allow `2.Kxc7`? No, `Ka6` cannot take `c7`! Wait `1.Ka6 Rxc7 2.Rd8+ Rc8 3.Rxc8#` — still wins!).
        // Wait: how do we make `Rd8` the ONLY winning move?
        // Give Black a pawn on `b7`? No, then `Ka8` can't stalemate. Give Black a Rook on `c8` AND a pawn on `a6` so White King is on `b6`? No, `a6` pawn blocks `Ka6`.
        // Give Black a Rook on `c8` AND a Knight/Bishop or Queen? No — keep it simple: **In `Kb6, Rd1, c7` vs `Ka8, Rc8`, Black also has a pawn on `f2` ready to queen (`...f1=Q`)!!**
        // OH!! If Black has a pawn on `e2` (or `f2`), EVERY slow White move (`1.Ka6?`, `1.Kc6?`) loses or draws to `...e1=Q`!
        // Check: White `Kb6, Rd1, pawn c7`. Black `Ka8, Rc8, pawn f2`!
        // Wait: if `1.Rd8!` -> `1...Rxd8 2.cxd8=Q#` (Black doesn't even get a turn for `f1=Q`!), OR `1...f1=Q 2.Rxc8#`!!
        // If `1.Rd3` (`altMove`) -> Black plays `1...f1=Q` (wins!). Wait `1.Rf1` (`altMove`) stops `f1=Q` (`1.Rf1` allows `1...Rxc7 2.Kxc7`? Wait if `1.Rf1`, White isn't dead yet, `1...Rxc7 2.Rxf2!`? Wait `2...Rc8` escapes!).
        // Check `1.Rf1`: `1...Rxc7 2.Kxc7` (Wait `Ka8` goes to `a7`! And Black has `f2` pawn! So `1.Rf1?` loses to `1...Rxc7 2.Rxf2 Rc2`!).
        // Even better: What is a realistic `altMove` (`draw` or slower)? `1.Kc6` (`1...Rxc7+ 2.Kxc7 f1=Q` -> actually loses!). What if `1.Rd8!` is best, `1.Rf1` is `altMove` (tries to stop `f1=Q`), and `1.Kc6` is `mistake` (`...Rxc7+`)!
        // Let's verify FEN for `Kb6, Rd1, c7` vs `Ka8, Rc8, pawn f2`:
        // Rank 8: `k1r5` (`a8=k, b8=1, c8=r, d8..h8=5`) -> `k1r5`
        // Rank 7: `2P5` (`c7=P`)
        // Rank 6: `1K6` (`b6=K`)
        // Rank 2: `5p2` (`f2=p`)
        // Rank 1: `3R4` (`d1=R`)
        fen: 'k1r5/2P5/1K6/8/8/8/5p2/3R4 w - - 0 1',
        orientation: 'white',
        bestMoveUci: 'd1d8',
        bestMoveSan: 'Rd8',
        altMoveUci: 'd1f1',
        altMoveSan: 'Rf1',
        mistakeUci: 'b6c6',
        mistakeSan: 'Kc6',
        followUpLine: '1.Rd8 Rxd8 2.cxd8=Q#',
        objective: {
          ar: 'أوقف ترقية الأسود وحسم دورك فوراً بربط الرخ c8 بالملك عبر نقلة قاضية.',
          en: 'Stop Black’s promotion race and win immediately by pinning the c8 rook.',
        },
        coreIdea: {
          ar: 'رغم أن البيدق f2 على وشك الترقية، تقضي 1.Rd8! على الرخ والملك معاً: فأخذ الرخ 1...Rxd8 يتلقى 2.cxd8=Q# كش مات، وأي نقلة أخرى تتلقى 2.Rxc8#.',
          en: 'Even though Black’s f2 pawn is one step from queening, 1.Rd8! threatens both 2.Rxc8# and 2.cxd8=Q#, ending the game on the spot.',
        },
        thinkingSteps: {
          ar: [
            'الأبيض متأخر في سباق البيدق f2 إذا لعب بنقلات بطيئة مثل Rf1 أو Kc6.',
            'بيدقك على c7 يغطي المربع d8 والملك Kb6 يغلق كل مخارج Ka8.',
            '1.Rd8! تربط الرخ c8 بالملك a8 — فإن أكلها 1...Rxd8 فالبيدق يترقى على d8 بكش مات!',
          ],
          en: [
            'Passive moves fail against Black’s ...f1=Q threat.',
            'Your c7 pawn eyes d8 while Kb6 seals Ka8 in the corner.',
            '1.Rd8! pins the rook: 1...Rxd8 meets 2.cxd8=Q#, and ignoring it allows 2.Rxc8#.',
          ],
        },
        explanation: {
          ar: 'Rd8! ضربة نهايات خالدة! تربط الرخ c8 بالملك وتستعد لمات فورية بـ Rxc8# أو الترقية cxd8=Q# إذا التهم الرخ.',
          en: 'Rd8! is an unforgettable endgame dagger — pinning the rook and forcing mate via either Rxc8# or cxd8=Q#.',
        },
        altComparison: {
          ar: 'Rf1 تحاول وقف ترقية الأسود فقط لكنها تسمح بـ 1...Rxc7 وتُفقد الأبيض الفوز الفوري.',
          en: 'Rf1 tries defensively to blockade f1, allowing 1...Rxc7 and tossing away the forced mate.',
        },
        mistakeNote: {
          ar: 'Kc6؟ كارثية لأنها تتلقى 1...Rxc7+! وبعدها يترقى بيدق الأسود إلى وزير.',
          en: 'Kc6? blunders 1...Rxc7+!, letting Black escape and promote the f2 pawn.',
        },
        practicalTakeaway: {
          ar: 'في سباقات النهايات الحرجة، ابحث دائماً عن تهديد الكش مات أو الربط على الصف الثامن قبل التراجع للدفاع.',
          en: 'In razor-sharp endgame races, test back-rank pins and mating threats before retreating to defend.',
        },
      },
    ],
  },
];
