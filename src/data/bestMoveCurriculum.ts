import type { SupportedLanguage } from '../i18n/translations.ts';

export interface BilingualText {
  ar: string;
  en: string;
}

export type TrainingLevel = 'foundation' | 'tactical' | 'mastery';

export interface BestMoveLesson {
  id: string;
  stageId: string;
  orderInStage: number;
  level: TrainingLevel;
  fen: string;
  orientation: 'white' | 'black';
  bestMoveUci: string;
  bestMoveSan: string;
  altMoveUci: string;
  altMoveSan: string;
  mistakeUci: string;
  mistakeSan: string;
  followUpLine: string;
  title: BilingualText;
  conceptTag: BilingualText;
  corePrinciple: BilingualText;
  objective: BilingualText;
  thinkingChecklist: {
    ar: [string, string, string];
    en: [string, string, string];
  };
  bestMoveExplanation: BilingualText;
  altMoveComparison: BilingualText;
  mistakeWarning: BilingualText;
  practicalTakeaway: BilingualText;
}

export interface BestMoveStage {
  id: string;
  stageNumber: number;
  categoryLabel: BilingualText;
  title: BilingualText;
  subtitle: BilingualText;
  methodologyTitle: BilingualText;
  methodologySummary: BilingualText;
  ruleChecklist: {
    ar: string[];
    en: string[];
  };
  lessons: BestMoveLesson[];
}

export function pickLessonText(text: BilingualText, lang: SupportedLanguage): string {
  return lang === 'ar' ? text.ar : text.en;
}

export const BEST_MOVE_STAGES: BestMoveStage[] = [
  {
    id: 'stage-1',
    stageNumber: 1,
    categoryLabel: {
      ar: 'الأساس التكتيكي',
      en: 'Tactical Foundation',
    },
    title: {
      ar: 'المرحلة ١: فحص النقلات الإجبارية',
      en: 'Stage 1: Forcing Moves Scan',
    },
    subtitle: {
      ar: 'الكش، الأسر، التهديد المزدوج، الكش المكشوف، والكش المزدوج',
      en: 'Checks, captures, double threats, discovered check, and double check',
    },
    methodologyTitle: {
      ar: 'منهجية المرحلة الأولى: قاعدة C-C-T وتوسيع مسح الإجبار',
      en: 'Stage 1 Method: The Complete C-C-T Forcing Scan',
    },
    methodologySummary: {
      ar: 'أسرع طريق لاكتشاف النقلة المثالية هو مسح النقلات الإجبارية بالترتيب الصارم: الكش أولاً (بما فيه الكش المكشوف والمزدوج)، ثم عمليات الأسر الرابحة وإزالة المدافع، ثم التهديدات التي تصنع هدفين معاً لا يمكن صدهما بنقلة واحدة.',
      en: 'The fastest way to find the best move is scanning forcing moves in strict order: Checks first (including discovered and double checks), then profitable Captures and defender removal, then direct Threats attacking two targets at once.',
    },
    ruleChecklist: {
      ar: [
        '١. افحص كل نقلة تعطي كشاً للملك حتى لو كانت قطعتك مهددة أو غير محمية.',
        '٢. قارن ترتيب الأسر قبل التنفيذ واكتشف المدافع المثقل بواجبات متعارضة.',
        '٣. ابحث عن نقلة تصنع تهديدين خطيرين معاً (مات + قطعة مكشوفة).',
        '٤. الكش المزدوج يُجبر الملك وحده على الحركة ويحرم الخصم من أسر القطعة المهاجمة.',
      ],
      en: [
        '1. Scan every checking move first, even while your own piece is under attack.',
        '2. Verify capture order and test whether enemy defenders are overloaded.',
        '3. Look for dual threats combining checkmate pressure with an undefended piece.',
        '4. Double check forces the King to move and cannot be captured or blocked.',
      ],
    },
    lessons: [
      {
        id: 's1_check_fork',
        stageId: 'stage-1',
        orderInStage: 1,
        level: 'foundation',
        fen: '5rk1/5p1p/2q3p1/3N3Q/8/8/5PPP/6K1 w - - 0 1',
        orientation: 'white',
        bestMoveUci: 'd5e7',
        bestMoveSan: 'Ne7+',
        altMoveUci: 'h5e5',
        altMoveSan: 'Qe5',
        mistakeUci: 'h5g5',
        mistakeSan: 'Qg5',
        followUpLine: '1. Ne7+ Kg7 2. Nxc6',
        title: {
          ar: 'ابدأ بالكش حتى لو كانت قطعتك مهددة',
          en: 'Check First Even Under Attack',
        },
        conceptTag: {
          ar: 'كش + شوكة ملكية',
          en: 'Checking Fork',
        },
        corePrinciple: {
          ar: 'الكش يوقف تهديد الخصم مؤقتاً ويجبره على الرد؛ لذلك تفحص الكش دائماً قبل سحب القطعة المهددة.',
          en: 'A check overrides opponent threats for one tempo; always calculate checks before retreating an attacked piece.',
        },
        objective: {
          ar: 'وزيرك على h5 مهدد بالبيدق g6 — لا تتراجع تلقائياً بل ابحث عن النقلة الإجبارية التي تربح فوراً.',
          en: 'Your Queen on h5 is attacked by the g6 pawn — do not reflexively retreat; find the forcing move that wins on the spot.',
        },
        thinkingChecklist: {
          ar: [
            'لاحظ أن البيدق g6 يهدد وزيرك، لكن الخصم لا يستطيع أسره إذا كان ملكه في حالة كش.',
            'افحص نقلات الحصان المتاحة: المربع e7 يربط الملك في g8 والوزير في c6 معاً.',
            'بعد Ne7+ يُجبر الملك على التحرك، فتأخذ الوزير في c6 وتنقذ موقفك بمكسب حاسم.',
          ],
          en: [
            'Notice g6 attacks your Queen, yet Black cannot capture it while in check.',
            'Scan all knight checks: square e7 hits both the King on g8 and Queen on c6.',
            'After Ne7+ the King must move, letting White capture Nxc6 cleanly.',
          ],
        },
        bestMoveExplanation: {
          ar: 'النقلة المثالية هي Ne7+ (السهم الأخضر): كش ملك وشوكة مزدوجة بين الملك والوزير! لأن الكش إجباري، يُرغم الأسود على تحريك ملكه (Kg7 أو Kh8)، ثم تأسر الوزير الأسود بـ Nxc6 بمكسب قطعة كاملة دون أن تخسر وزيرك.',
          en: 'Ne7+ (green arrow) is the ideal move: a forcing knight fork against the King and Queen. Because check must be answered first, Black moves the King and White plays Nxc6 to win a full Queen.',
        },
        altMoveComparison: {
          ar: 'النقلة البديلة Qe5 (السهم الأزرق) تُنقذ الوزير وتتمركز في الوسط، لكنها تمنح الأسود وقتاً للدفاع عبر Re8 أو f6 ويضيع الفوز الساحق.',
          en: 'Alternative Qe5 (blue arrow) saves the Queen actively, yet allows Black to defend with Re8 or f6 and throws away the immediate win.',
        },
        mistakeWarning: {
          ar: 'التراجع السلبي مثل Qg5 يحمي الوزير فقط لكنه يتجاهل الشوكة الملكية في e7 ويترك الأفضلية للأسود.',
          en: 'Retreating passively with Qg5 misses the e7 royal fork completely and hands the initiative back to Black.',
        },
        practicalTakeaway: {
          ar: 'كلما هوجمت قطعتك الكبيرة، ابحث عن كش مضاد قبل أن تنفق نقلة في التراجع.',
          en: 'Whenever a major piece is attacked, check for a counter-check before spending a tempo retreating.',
        },
      },
      {
        id: 's1_capture_defender',
        stageId: 'stage-1',
        orderInStage: 2,
        level: 'foundation',
        fen: '3r2k1/p1qb1ppp/2n5/1B6/8/8/PPPQ1PPP/3R2K1 w - - 0 18',
        orientation: 'white',
        bestMoveUci: 'b5c6',
        bestMoveSan: 'Bxc6',
        altMoveUci: 'd2c3',
        altMoveSan: 'Qc3',
        mistakeUci: 'd2d7',
        mistakeSan: 'Qxd7',
        followUpLine: '1. Bxc6 Bxc6 2. Qxd8+ Qxd8 3. Rxd8#',
        title: {
          ar: 'إزالة المدافع المثقل قبل الهجوم على العمود',
          en: 'Eliminate the Overloaded Defender',
        },
        conceptTag: {
          ar: 'تصفية المدافع',
          en: 'Removing the Defender',
        },
        corePrinciple: {
          ar: 'عندما يحمل مدافع واجبين متزامنين (حماية قطعة + حراسة خط أو مربع)، أزله أو اشغله قبل تنفيذ الضربة الرئيسية.',
          en: 'When a defender carries two duties at once, capture or distract it before executing the main strike.',
        },
        objective: {
          ar: 'عمود d مضغوط بالوزير والقلعة ضد فيل d7 وقلعة d8 — ما ترتيب الأسر المثالي لكسب قطعة؟',
          en: 'The d-file is loaded against Bd7 and Rd8 — find the exact capture order that wins material cleanly.',
        },
        thinkingChecklist: {
          ar: [
            'تأكد من المدافعين عن الرخ في d8: الفيل في d7 والوزير في c7 يراقبان التوازن.',
            'جرّب التضحية المؤقتة Qxd7 لترى أنها تخسر الوزير مقابل قلعة وفيل فقط.',
            'افحص Bxc6 أولاً: إذا استعاد بالفيل Bxc6 يترك عمود d فينهار بـ Qxd8+ ثم Rxd8#، وإذا استعاد بالوزير Qxc6 يخسر قلعة d8 فوراً.',
          ],
          en: [
            'Count defenders along the d-file: Bd7 and Qc7 hold Rd8 together.',
            'Reject Qxd7 immediately since Rxd7 Rxd7 Qxd7 loses the Queen for Rook and Bishop.',
            'Test Bxc6 first: 1...Bxc6 drops Rd8 to 2. Qxd8+ Qxd8 3. Rxd8#, while 1...Qxc6 allows 2. Qxd8+ winning a full Rook.',
          ],
        },
        bestMoveExplanation: {
          ar: 'النقلة المثالية هي Bxc6 (السهم الأخضر): تزيل الحصان وتُجبر الأسود على معضلة مستحيلة! إذا أخذ 1...Bxc6 يرد الأبيض بـ 2. Qxd8+ Qxd8 3. Rxd8# مات، وإذا أخذ 1...Qxc6 يسقط الرخ 2. Qxd8+، وإذا لم يستعد يخسر حصاناً مجاناً.',
          en: 'Bxc6 (green arrow) wins a piece or forces mate: after 1...Bxc6, 2. Qxd8+ Qxd8 3. Rxd8# is checkmate; after 1...Qxc6, 2. Qxd8+ wins the Rook cleanly.',
        },
        altMoveComparison: {
          ar: 'النقلة البديلة Qc3 (السهم الأزرق) تُبقي الضغط على الحصان c6 والوتر، لكنها تمنح الأسود فرصة فك الارتباط بنقلات دفاعية مثل Be8 أو f6.',
          en: 'Alternative Qc3 (blue arrow) keeps pressure on c6, but gives Black time to untangle with Be8 or f6.',
        },
        mistakeWarning: {
          ar: 'الأسر المتسرع Qxd7 يخسر الوزير مقابل قلعة وفيل بعد 1...Rxd7 2. Rxd7 Qxd7.',
          en: 'Capturing immediately with Qxd7 loses the Queen for only a Rook and Bishop after 1...Rxd7 2. Rxd7 Qxd7.',
        },
        practicalTakeaway: {
          ar: 'في معارك الأعمدة المفتوحة، اسأل دائماً: أي مدافع يمكن إزالته أولاً لكسر التوازن؟',
          en: 'In battles on open files, always check which defender can be eliminated first to collapse the balance.',
        },
      },
      {
        id: 's1_double_threat',
        stageId: 'stage-1',
        orderInStage: 3,
        level: 'tactical',
        fen: 'r5k1/p4ppp/8/n7/8/3Q4/PPB2PPP/6K1 w - - 0 24',
        orientation: 'white',
        bestMoveUci: 'd3e4',
        bestMoveSan: 'Qe4',
        altMoveUci: 'd3h7',
        altMoveSan: 'Qxh7+',
        mistakeUci: 'd3b5',
        mistakeSan: 'Qb5',
        followUpLine: '1. Qe4 g6 2. Qxa8+',
        title: {
          ar: 'صناعة التهديد المزدوج: مات + قطعة مكشوفة',
          en: 'Double Threat: Mate + Hanging Rook',
        },
        conceptTag: {
          ar: 'تهديد مزدوج',
          en: 'Double Threat',
        },
        corePrinciple: {
          ar: 'النقلة التي تهدد المات وتضرب قطعة غير محمية في وقت واحد تُرغم الخصم على خسارة قطعة لإنقاذ الملك.',
          en: 'A move combining a mate threat with an attack on an undefended piece forces the opponent to drop material to survive.',
        },
        objective: {
          ar: 'القلعة السوداء في a8 بلا حماية وملك الأسود مكشوف على الوتر b1–h7. جد النقلة التي تضرب الهدفين معاً.',
          en: 'Black’s Rook on a8 is undefended and the b1–h7 diagonal aims at h7. Find the move hitting both targets at once.',
        },
        thinkingChecklist: {
          ar: [
            'لا تتسرع بكش Qxh7+ قبل فحص وجود مكسب أكبر من مجرد بيدق.',
            'راقب الوتر الطويل a8–h1: أي مربع يسمح للوزير بتهديد Qxh7# وفي الوقت ذاته مهاجمة Ra8؟',
            'المربع e4 يجمع التهديدين معاً؛ إذا دافع الأسود عن المات بـ g6 أو f5 تسقط قلعته في a8 فوراً.',
          ],
          en: [
            'Do not settle for 1. Qxh7+ (just a pawn) before checking bigger targets.',
            'Look at the a8–h1 diagonal: which square attacks Ra8 while keeping the battery on h7?',
            'Square e4 hits both targets: once Black stops Qxh7# with g6 or f5, 2. Qxa8+ wins a full Rook.',
          ],
        },
        bestMoveExplanation: {
          ar: 'النقلة المثالية هي Qe4 (السهم الأخضر): تحافظ على بطارية الفيل والوزير لتهديد كش مات Qxh7#، وفي الوقت نفسه تضرب القلعة المكشوفة في a8! لا يستطيع الأسود حماية المات والقلعة معاً، فبعد g6 أو f5 تأخذ Qxa8+ بمكسب قلعة كاملة.',
          en: 'Qe4 (green arrow) forms a lethal double threat: checkmate via Qxh7# and capture of the undefended Rook on a8. Black must stop mate (g6 or f5), losing the Rook to Qxa8+.',
        },
        altMoveComparison: {
          ar: 'النقلة البديلة Qxh7+ (السهم الأزرق) تكسب بيدقين فقط بعد Kf8 وQh8+ Ke7 وتسمح للأسود بالبقاء في المباراة بدلاً من كسب قلعة كاملة.',
          en: 'Alternative Qxh7+ (blue arrow) wins only pawns after Kf8 Qh8+ Ke7, missing the clean capture of the Rook.',
        },
        mistakeWarning: {
          ar: 'الهجوم المباشر على الحصان مثل Qb5 يسمح للأسود بحمايته بـ Nc6 أو b6 ويضيّع التهديد المزدوج.',
          en: 'Attacking only the Knight with Qb5 lets Black defend with Nc6 or b6 and escape.',
        },
        practicalTakeaway: {
          ar: 'راقب القطع غير المحمية (LPDO) واربط الهجوم عليها بتهديد مات على الجناح المقابل.',
          en: 'Spot undefended pieces across the board and combine attacking them with a mate threat on the opposite wing.',
        },
      },
      {
        id: 's1_discovered_check',
        stageId: 'stage-1',
        orderInStage: 4,
        level: 'tactical',
        fen: '4k3/pp3ppp/8/1q6/4B3/8/PP3PPP/4R1K1 w - - 0 22',
        orientation: 'white',
        bestMoveUci: 'e4d3',
        bestMoveSan: 'Bd3+',
        altMoveUci: 'e4b7',
        altMoveSan: 'Bxb7+',
        mistakeUci: 'b2b3',
        mistakeSan: 'b3',
        followUpLine: '1. Bd3+ Kd8 2. Bxb5',
        title: {
          ar: 'الكش المكشوف القاتل لاقتناص الوزير',
          en: 'Winning the Queen via Discovered Check',
        },
        conceptTag: {
          ar: 'كش مكشوف',
          en: 'Discovered Check',
        },
        corePrinciple: {
          ar: 'عندما تقف قلعتك خلف قطعتك على خط الملك، تستطيع القطعة الأمامية القفز لأي مربع مهاجِمةً أهدافاً كبرى بينما يعطي السلاح الخلفي كشاً إجبارياً.',
          en: 'When a slider stands behind your piece aligned with the enemy King, the front piece can jump to attack high-value targets with tempo.',
        },
        objective: {
          ar: 'قلعتك على e1 تصطف خلف الفيل e4 نحو الملك e8، والوزير الأسود في b5 غير محمي. استغل المحور فوراً.',
          en: 'Your Re1 lines up behind Be4 toward Ke8 while Black’s Qb5 sits unprotected. Exploit the alignment immediately.',
        },
        thinkingChecklist: {
          ar: [
            'أي حركة للفيل e4 تفتح كشاً تلقائياً من القلعة e1 على الملك e8.',
            'افحص المربعات التي تجعل الفيل يهاجم الوزير b5 في الوقت ذاته: مربع d3 مثالي!',
            'بعد Bd3+ لا يستطيع الوزير الأسود أخذ الفيل لأن ملكه في حالة كش، فيضطر الملك للهرب ويسقط الوزير.',
          ],
          en: [
            'Any bishop move from e4 discovers check from Re1 against Ke8.',
            'Check which diagonal square attacks Qb5 at the same time: d3 hits Qb5 directly.',
            'After Bd3+, Black cannot play Qxd3 because Ke8 is in check, so Bxb5 wins the Queen.',
          ],
        },
        bestMoveExplanation: {
          ar: 'النقلة المثالية هي Bd3+ (السهم الأخضر): كش مكشوف قاتل! القلعة e1 تجبر الملك الأسود على معالجة الكش (مثل Kd8 أو Kf8)، فلا يملك الوزير في b5 فرصة أخذ الفيل في d3، ليأخذ الأبيض Bxb5 بمكسب وزير كامل.',
          en: 'Bd3+ (green arrow) wins the Black Queen cleanly: Re1 delivers discovered check to Ke8, making ...Qxd3 illegal, and after Kd8 or Kf8 White captures Bxb5.',
        },
        altMoveComparison: {
          ar: 'النقلة البديلة Bxb7+ (السهم الأزرق) تعطي كشاً مكشوفاً وتلتقط بيدقاً فقط، لكنها تترك الوزير الأسود يهرب بأمان بعد Kf8.',
          en: 'Alternative Bxb7+ (blue arrow) discovers check and takes only a pawn, letting Black’s Queen escape after Kf8.',
        },
        mistakeWarning: {
          ar: 'الدفاع الهادئ عن b2 مثل b3 يتجاهل الكش المكشوف تماماً ويمنح الأسود وقتاً للهرب أو التبديل.',
          en: 'Defending b2 quietly with b3 misses the discovered check completely and gives Black time to escape.',
        },
        practicalTakeaway: {
          ar: 'كلما رأيت قطعتين لك والملك الخصم على خط واحد، افحص فوراً أقوى وجهة للقطعة الأمامية.',
          en: 'Whenever two of your pieces align with the enemy King, check every destination of the front piece.',
        },
      },
      {
        id: 's1_double_check',
        stageId: 'stage-1',
        orderInStage: 5,
        level: 'mastery',
        fen: '3k1b1r/ppp2ppp/8/4q3/8/8/PPPB1PPP/2KR3R w - - 0 11',
        orientation: 'white',
        bestMoveUci: 'd2g5',
        bestMoveSan: 'Bg5+',
        altMoveUci: 'd2c3',
        altMoveSan: 'Bc3+',
        mistakeUci: 'h2h3',
        mistakeSan: 'h3',
        followUpLine: '1. Bg5+ Ke8 2. Rd8#',
        title: {
          ar: 'قوة الكش المزدوج في إنهاء المباراة (مات الأوبرا)',
          en: 'The Unstoppable Double Check Finish',
        },
        conceptTag: {
          ar: 'كش مزدوج قاتل',
          en: 'Double Check',
        },
        corePrinciple: {
          ar: 'الكش المزدوج لا يُرد بالأسر ولا بالتغطية؛ الرد الوحيد الممكن هو حركة الملك، مما يفتح الطريق لمات إجباري.',
          en: 'Against a double check, neither capturing nor blocking is legal — only King moves are allowed, often walking straight into mate.',
        },
        objective: {
          ar: 'القلعة d1 والفيل d2 على نفس محور الملك d8. جد الكش المزدوج الذي يصنع كش مات إجبارياً في نقلتين.',
          en: 'Rd1 and Bd2 sit on the d-file facing Kd8. Find the double check that forces checkmate in two moves.',
        },
        thinkingChecklist: {
          ar: [
            'قارن بين Bc3+ (كش أحادي من القلعة فقط) و Bg5+ (كش مزدوج من الفيل والقلعة معاً).',
            'بعد Bc3+ يستطيع الأسود تغطية الكش بـ Bd6 أو Qd6 لينقذ المات.',
            'بعد Bg5+ يُرغم الملك على التحرك إلى e8 أو c8، وفي الحالتين تأتي Rd8# كش مات نظيف!',
          ],
          en: [
            'Compare Bc3+ (single discovered check) against Bg5+ (double check by both Bishop and Rook).',
            'After Bc3+ Black can block on d6 with Bd6 or Qd6 and avoid mate.',
            'After Bg5+ Black must step to e8 or c8, and Rd8# delivers immediate checkmate.',
          ],
        },
        bestMoveExplanation: {
          ar: 'النقلة المثالية هي Bg5+ (السهم الأخضر): كش مزدوج ساحق! لأن الملك في d8 يتعرض لهجوم من الفيل على وتر d8–h4 والقلعة على عمود d، لا يمكن لوزير الأسود التدخل في d6 ولا أخذ الفيل، فيتحرك الملك إجبارياً إلى e8 أو c8 وتنهي Rd8# المباراة فوراً.',
          en: 'Bg5+ (green arrow) is a lethal double check. Neither capturing nor blocking is legal, so Ke8 or Kc8 is forced and 2. Rd8# is checkmate.',
        },
        altMoveComparison: {
          ar: 'النقلة البديلة Bc3+ (السهم الأزرق) تهاجم الوزير e5 بكش مكشوف وتكسب أفضلية، لكنها تسمح بـ Bd6 لتفادي الكش مات الفوري.',
          en: 'Alternative Bc3+ (blue arrow) wins material via discovered attack on Qe5, yet allows Bd6 to survive checkmate.',
        },
        mistakeWarning: {
          ar: 'أي نقلة هادئة مثل h3 تسمح للأسود بالهروب بالملك إلى c8 وربط قطعه.',
          en: 'Slow moves like h3 let Black escape with Kc8 and consolidate.',
        },
        practicalTakeaway: {
          ar: 'عند توافر خيارين للكش المكشوف، قدّم دائماً الخيار الذي يصنع كشاً مزدوجاً لحرمان الخصم من التغطية.',
          en: 'When choosing between discovered checks, always prioritize double check to eliminate all blocking defenses.',
        },
      },
    ],
  },
  {
    id: 'stage-2',
    stageNumber: 2,
    categoryLabel: {
      ar: 'التكتيك المنهجي',
      en: 'Structured Tactics',
    },
    title: {
      ar: 'المرحلة ٢: تصفية المرشحات والنقلة البينية',
      en: 'Stage 2: Candidate Moves & Core Motifs',
    },
    subtitle: {
      ar: 'النقلة البينية، التشتيت، التضحية، إخلاء المربعات، وفخ الجذب',
      en: 'Zwischenzug, deflection, sacrifice, clearance, and decoy traps',
    },
    methodologyTitle: {
      ar: 'منهجية المرحلة الثانية: مقارنة النقلات المرشحة الثلاث',
      en: 'Stage 2 Method: Shortlist & Verify 3 Candidate Moves',
    },
    methodologySummary: {
      ar: 'في المواقف المتشابكة لا تلعب أول نقلة معقولة؛ بل ضع ٣ مرشحات واحسب كل واحدة حتى يستقر الموقف. غالباً ما تكون النقلة البينية (Zwischenzug) أو إخلاء مربع مفتاحي أو جذب الملك لمربع خاطئ هي مفتاح التفوق الحاسم.',
      en: 'In tactical positions, shortlist 3 candidates and calculate each to a quiet conclusion. An intermediate move (Zwischenzug), a square-clearance tempo, or a decoy sacrifice often transforms an ordinary trade into a crushing win.',
    },
    ruleChecklist: {
      ar: [
        '١. لا تفترض أن استعادة القطعة التلقائية هي الرد الإجباري — اختبر النقلة البينية أولاً.',
        '٢. حدّد القطعة الوحيدة التي تمسك خط الدفاع الأخير وشتّتها بتهديد أكبر.',
        '٣. عندما تسد قطعة صديقة خطاً حاسماً لوزيرك، حركها بتيمبو (كش أو تهديد).',
        '٤. التضحيات الجاذبة تنجح عندما تضع الملك الخصم على شوكة تالية محسوبة بدقة.',
      ],
      en: [
        '1. Never recapture reflexively before checking for a forcing intermediate move.',
        '2. Identify the single overburdened defender and deflect it with a bigger threat.',
        '3. When your own piece blocks a winning battery, clear it with check or tempo.',
        '4. Decoy sacrifices work when they drag the enemy King straight into a calculated fork.',
      ],
    },
    lessons: [
      {
        id: 's2_zwischenzug',
        stageId: 'stage-2',
        orderInStage: 1,
        level: 'foundation',
        fen: '3r1rk1/pp1q1ppp/4b3/8/Q1B5/5N2/PPP2PPP/3R2K1 w - - 0 18',
        orientation: 'white',
        bestMoveUci: 'd1d7',
        bestMoveSan: 'Rxd7',
        altMoveUci: 'a4d7',
        altMoveSan: 'Qxd7',
        mistakeUci: 'c4e6',
        mistakeSan: 'Bxe6',
        followUpLine: '1. Rxd7 Rxd7 2. Bxe6 fxe6 3. Qxd7',
        title: {
          ar: 'الترتيب القاتل والنقلة البينية لإزالة الحماية',
          en: 'Zwischenzug Order Overturning Trades',
        },
        conceptTag: {
          ar: 'نقلة بينية + تشتيت',
          en: 'Zwischenzug Order',
        },
        corePrinciple: {
          ar: 'عكس ترتيب الأخذ مع إدخال نقلة بينية يقلب تبادلاً متكافئاً إلى مكسب مادي حاسم.',
          en: 'Reversing capture order and inserting an in-between move turns a routine exchange into a forced material gain.',
        },
        objective: {
          ar: 'الوزير الأسود في d7 محمي بالقلعة d8 والفيل e6. قارن بين الأخذ بالقلعة والأخذ بالوزير والأخذ في e6.',
          en: 'Black’s Queen on d7 is guarded by Rd8 and Be6. Compare Rxd7, Qxd7, and Bxe6 carefully.',
        },
        thinkingChecklist: {
          ar: [
            'إذا لعبت Bxe6 فوراً تخسر وزيرك في a4 فوراً بعد Qxa4.',
            'إذا أخذت Qxd7 يرد الأسود Rxd7 ثم Rxd7 Bxd7 وينتهي الموقف بتكافؤ تام.',
            'فكّر في Rxd7: إذا أخذ Bxd7 يخسر الوزير مقابل قلعة، وإذا أخذ Rxd7 تلعب النقلة البينية Bxe6! لتربح قطعة كاملة.',
          ],
          en: [
            'Playing 1. Bxe6? immediately drops the undefended Queen on a4 to 1...Qxa4.',
            'Playing 1. Qxd7 exchanges everything into equality after 1...Rxd7 2. Rxd7 Bxd7.',
            'Test 1. Rxd7!: 1...Bxd7 loses Queen for Rook, while 1...Rxd7 allows the intermediate 2. Bxe6! winning decisively.',
          ],
        },
        bestMoveExplanation: {
          ar: 'النقلة المثالية هي Rxd7 (السهم الأخضر): تبدو كأنها تبديل عادي، لكن بعد الرد الإجباري 1...Rxd7 (لأن 1...Bxd7 يخسر الوزير مقابل قلعة) تظهر النقلة البينية الحاسمة 2. Bxe6! التي تزيل حارس d7 مع تهديد Rf8، وبعد 2...fxe6 تأخذ 3. Qxd7 بمكسب حاسم.',
          en: 'Rxd7 (green arrow) wins cleanly: 1...Bxd7 loses Queen for Rook, so 1...Rxd7 is forced, unlocking the deadly in-between move 2. Bxe6! followed by 3. Qxd7.',
        },
        altMoveComparison: {
          ar: 'النقلة البديلة Qxd7 (السهم الأزرق) آمنة لكنها تُبقي الموقف متعادلاً تماماً بعد 1...Rxd7 2. Rxd7 Bxd7 وتضيّع الفوز التكتيكي.',
          en: 'Alternative Qxd7 (blue arrow) only achieves an equal endgame after 1...Rxd7 2. Rxd7 Bxd7.',
        },
        mistakeWarning: {
          ar: 'تجنب أخذ الفيل مباشرة بـ Bxe6 لأنه يترك الوزير في a4 بلا حماية أمام Qxa4.',
          en: 'Do not take Bxe6 first — your Queen on a4 hangs immediately to 1...Qxa4.',
        },
        practicalTakeaway: {
          ar: 'قبل مبادلة قطعتين متساويتين، جرب عكس ترتيب الأسر وابحث عن نقلة بينية بين الأخذتين.',
          en: 'Before executing a multi-piece trade, test reversing the capture order for an intermediate shot.',
        },
      },
      {
        id: 's2_deflection',
        stageId: 'stage-2',
        orderInStage: 2,
        level: 'tactical',
        fen: 'r3r1k1/1pQ2ppp/p7/1q6/4R3/P6P/1P3PP1/4R1K1 w - - 0 24',
        orientation: 'white',
        bestMoveUci: 'c7b7',
        bestMoveSan: 'Qxb7',
        altMoveUci: 'c7c4',
        altMoveSan: 'Qc4',
        mistakeUci: 'e4e8',
        mistakeSan: 'Rxe8+',
        followUpLine: '1. Qxb7 Qxb7 2. Rxe8+ Rxe8 3. Rxe8#',
        title: {
          ar: 'التشتيت الكلاسيكي على الصف الأخير',
          en: 'Classic Back-Rank Deflection',
        },
        conceptTag: {
          ar: 'تشتيت المدافع',
          en: 'Deflection',
        },
        corePrinciple: {
          ar: 'إذا كانت قطعة واحدة فقط تمنع الكش مات على الصف الأخير، هاجمها أو اغرِها بقطعة مساوية فتترك موقعها الدفاعي.',
          en: 'If one piece holds back-rank mate together, lure or attack it with a stronger threat so it abandons the key square.',
        },
        objective: {
          ar: 'الوزير الأسود في b5 يدافع عن القلعة e8 وملكه محصور في الصف الأخير. جد التضحية التي تشتّت دفاعه فوراً.',
          en: 'Black’s Queen on b5 defends e8 while the King lacks back-rank luft. Find the deflection strike.',
        },
        thinkingChecklist: {
          ar: [
            'لاحظ أن Rxe8+ مباشرة لا تربح شيئاً لأن Qxe8 يحمي الصف الأخير.',
            'ابحث عن مربع يهاجم الوزير الأسود والقلعة a8 في آن واحد مع تقديم الوزير كطُعم.',
            'بعد Qxb7 إذا أخذ Qxb7 ينكشف e8 لمات حتمي 2. Rxe8+ Rxe8 3. Rxe8#، وإذا هربت القلعة يسقط الأسود.',
          ],
          en: [
            'Direct 1. Rxe8+ achieves nothing because 1...Qxe8 keeps e8 defended.',
            'Look for a square hitting both Qb5 and Ra8 while offering the Queen as bait.',
            'After 1. Qxb7!: 1...Qxb7 leaves e8 undefended for mate (2. Rxe8+ Rxe8 3. Rxe8#), and 1...Rxe4 loses Ra8 with mate.',
          ],
        },
        bestMoveExplanation: {
          ar: 'النقلة المثالية هي Qxb7 (السهم الأخضر — مستوحاة من التكتيك الخالد لأدامز ضد توري): تضغط على القلعة a8 وتستفز الوزير في b5! إذا أخذ 1...Qxb7 يفقد حماية e8 فتُنهي المباراة بـ 2. Rxe8+ Rxe8 3. Rxe8# مات، وإذا أخذ 1...Rxe4 تخطف 2. Qxa8+ ثم مات على الصف الأخير.',
          en: 'Qxb7 (green arrow — the famous Adams–Torre motif) attacks Ra8 and offers the Queen. Taking 1...Qxb7 abandons e8 to forced mate (2. Rxe8+ Rxe8 3. Rxe8#).',
        },
        altMoveComparison: {
          ar: 'النقلة البديلة Qc4 (السهم الأزرق) تنسق الوزير وتضغط على f7 بهدوء، لكنها تفوّت الفرصة الفورية الحاسمة.',
          en: 'Alternative Qc4 (blue arrow) builds gentle pressure on f7 without forcing the immediate knockout.',
        },
        mistakeWarning: {
          ar: 'استعجال التبادل بـ Rxe8+ يفرّغ التوتر على الصف الأخير ويسمح للأسود بالتعادل بعد Qxe8.',
          en: 'Trading prematurely with Rxe8+ lets Black stabilize easily via Qxe8.',
        },
        practicalTakeaway: {
          ar: 'احفظ نمط التشتيت (Adams–Torre): استدرج حارس الصف الأخير بعيداً عن الوتر أو الصف الذي يحرسه.',
          en: 'Remember the Adams–Torre pattern: drag the back-rank guardian off its defensive diagonal or rank.',
        },
      },
      {
        id: 's2_sacrifice',
        stageId: 'stage-2',
        orderInStage: 3,
        level: 'tactical',
        fen: 'r1bq1rk1/pppn1ppp/4p3/3pP3/3P4/3B1N2/PPP2PPP/R1BQ1RK1 w - - 0 9',
        orientation: 'white',
        bestMoveUci: 'd3h7',
        bestMoveSan: 'Bxh7+',
        altMoveUci: 'c2c3',
        altMoveSan: 'c3',
        mistakeUci: 'f3g5',
        mistakeSan: 'Ng5',
        followUpLine: '1. Bxh7+ Kxh7 2. Ng5+ Kg8 3. Qh5',
        title: {
          ar: 'التضحية الكلاسيكية لكسر قلعة الملك (هدية الإغريق)',
          en: 'Classic King-Side Sacrifice (Greek Gift)',
        },
        conceptTag: {
          ar: 'تضحية هجومية',
          en: 'Greek Gift Sacrifice',
        },
        corePrinciple: {
          ar: 'تنجح تضحية Bxh7+ عندما يغيب الحصان الأسود عن f6 ويمتلك الأبيض فيل d3 وحصان f3 ووزير جاهز لـ h5.',
          en: 'The Greek Gift sacrifice succeeds when Black lacks a knight on f6 and White brings Bd3, Nf3, and Qd1-h5 together.',
        },
        objective: {
          ar: 'البيدق في e5 يمنع حصان الأسود من الدفاع في f6، ومربع h7 مكشوف تماماً لفيليك وحصانك ووزيرك.',
          en: 'Your e5 pawn keeps Black’s knights off f6 while Bd3, Nf3, and Qd1 are aimed at h7.',
        },
        thinkingChecklist: {
          ar: [
            'تأكد من الشروط الأربعة: لا يوجد مدافع على f6، وفيل d3، وحصان f3، والوزير جاهز للقفز إلى h5.',
            'تحقّق لماذا تفشل Ng5 مباشرة: لأن الأسود يلعب h6 ويطرد الحصان بسهولة.',
            'بعد Bxh7+ Kxh7 تتبعها مباشرة بـ Ng5+ ثم Qh5 بتهديد مات لا يُرد إلا بخسارة فادحة.',
          ],
          en: [
            'Verify all conditions: no defender on f6, and Bd3 + Nf3 + Qd1 can reach h7/g5/h5.',
            'Note why 1. Ng5? fails right away: Black plays 1...h6 and kicks your Knight back.',
            'With 1. Bxh7+ Kxh7 2. Ng5+, Black faces an overwhelming attack after Qh5.',
          ],
        },
        bestMoveExplanation: {
          ar: 'النقلة المثالية هي Bxh7+ (السهم الأخضر): التضحية الشهيرة لكشف الملك! بعد 1...Kxh7 2. Ng5+ (وإذا عاد 2...Kg8 يأتي 3. Qh5 ليهدد Qh7# وQxf7+) وإن صعد 2...Kg6 تتقدم h4 أو Qd3+ بهجوم ساحق.',
          en: 'Bxh7+ (green arrow) initiates the classic Greek Gift sacrifice. After 1...Kxh7 2. Ng5+ Kg8 3. Qh5, White’s Queen, Bishop, and Rook overwhelm Black’s exposed King.',
        },
        altMoveComparison: {
          ar: 'النقلة البديلة c3 (السهم الأزرق) تدعم مركز البيادق وتمنح تفوقاً طفيفاً هادئاً، لكنها تؤجل الهجوم الساحق.',
          en: 'Alternative c3 (blue arrow) reinforces d4 solidly, keeping a modest edge while missing the decisive attack.',
        },
        mistakeWarning: {
          ar: 'تقديم الحصان أولاً بـ Ng5 قبل التضحية يعطي الأسود نقلة h6 ويغلق باب الهجوم تماماً.',
          en: 'Jumping 1. Ng5? without sacrificing on h7 first allows 1...h6, blunting the attack.',
        },
        practicalTakeaway: {
          ar: 'احفظ شروط هدية الإغريق الـ ٤ قبل التضحية: غياب مدافع f6، فيل على d3، حصان على f3، ووزير حر نحو h5.',
          en: 'Check the 4 Greek Gift criteria: no defender on f6, bishop on d3, knight on f3, and free queen access to h5.',
        },
      },
      {
        id: 's2_clearance',
        stageId: 'stage-2',
        orderInStage: 4,
        level: 'mastery',
        fen: '3q1rk1/pp3ppp/2p5/8/4B3/3Q4/PP3PPP/4R1K1 w - - 0 24',
        orientation: 'white',
        bestMoveUci: 'e4h7',
        bestMoveSan: 'Bxh7+',
        altMoveUci: 'd3d8',
        altMoveSan: 'Qxd8',
        mistakeUci: 'e4c6',
        mistakeSan: 'Bxc6',
        followUpLine: '1. Bxh7+ Kh8 2. Qh3 g6 3. Bxg6+',
        title: {
          ar: 'إخلاء المربع والوتر بتيمبو (Clearance Tempo)',
          en: 'Diagonal Clearance with Tempo',
        },
        conceptTag: {
          ar: 'إخلاء خط الهجوم',
          en: 'Line Clearance',
        },
        corePrinciple: {
          ar: 'أحياناً تكون قطعتك نفسها هي التي تسد طريق وزيرك؛ تخلص من العائق بنقلة كش أو أسر لكسب تيمبو فوري.',
          en: 'Sometimes your own piece blocks your Queen’s winning line; evacuate the blocking piece with check so the Queen attacks for free.',
        },
        objective: {
          ar: 'فيلك في e4 يقف مباشرة في طريق وزيرك d3 المتجه إلى h7 والملك g8. أخلِ المربع بأقوى تيمبو ممكن.',
          en: 'Your Be4 blocks Qd3 along the b1–h7 diagonal while Black’s King lacks defenders. Clear e4 with maximum tempo.',
        },
        thinkingChecklist: {
          ar: [
            'لاحظ أن Qd3 و Be4 مصفوفان على نفس الوتر نحو h7، وأن Qd8 يواجه وزيرك على عمود d.',
            'أي نقلة للفيل خارج الوتر مثل Bxc6 تخسر الوزير فوراً أمام 1...Qxd3!',
            'أما Bxh7+ فتُخلي مربع e4 بكش إجباري، وبعد Kh8 تأتي Qh3! بتهديد كش مكشوف مميت لا يصد.',
          ],
          en: [
            'Notice Be4 blocks Qd3 toward h7, while Black’s Qd8 already eyes your Qd3.',
            'Moving Be4 off the diagonal quietly with Bxc6?? drops your Queen to 1...Qxd3.',
            'Play 1. Bxh7+! to clear e4 with check; after 1...Kh8, 2. Qh3 threatens lethal discovered checks along the h-file.',
          ],
        },
        bestMoveExplanation: {
          ar: 'النقلة المثالية هي Bxh7+ (السهم الأخضر): تُخلي مربع e4 بكسب بيدق وكش إجباري، فلا يستطيع الأسود أخذ وزيرك في d3! بعد 1...Kh8 ينتقل الوزير بهدوء وقوة إلى 2. Qh3 ليهدد بكش مكشوف قاتل عبر Bxg6+ أو Bf5+.',
          en: 'Bxh7+ (green arrow) clears e4 with check, preventing ...Qxd3, wins a pawn, and sets up 2. Qh3 with an unstoppable discovered-check attack.',
        },
        altMoveComparison: {
          ar: 'النقلة البديلة Qxd8 (السهم الأزرق) تبدّل الوزراء نحو نهاية متكافئة وتفوت الهجوم الخاطف بالكامل.',
          en: 'Alternative Qxd8 (blue arrow) simplifies into an equal endgame and lets Black off the hook.',
        },
        mistakeWarning: {
          ar: 'تجنب أخذ بيدق c6 بـ Bxc6 لأنك تترك الوزير d3 مكشوفاً أمام الوزير الأسود Qxd3.',
          en: 'Avoid grabbing Bxc6 — your Queen on d3 hangs immediately to 1...Qxd3.',
        },
        practicalTakeaway: {
          ar: 'اسأل دائماً: أي قطعة صديقة تعيق مسار قطعتي الأقوى، وهل تستطيع التحرك بكش؟',
          en: 'Always check if one of your own pieces blocks a stronger piece and whether it can jump out with check.',
        },
      },
      {
        id: 's2_decoy',
        stageId: 'stage-2',
        orderInStage: 5,
        level: 'mastery',
        fen: '3qk2r/pp3ppp/8/4N3/8/8/PP3PPP/3Q2K1 w k - 0 20',
        orientation: 'white',
        bestMoveUci: 'd1d8',
        bestMoveSan: 'Qxd8+',
        altMoveUci: 'd1a4',
        altMoveSan: 'Qa4+',
        mistakeUci: 'e5f7',
        mistakeSan: 'Nxf7',
        followUpLine: '1. Qxd8+ Kxd8 2. Nxf7+ Ke7 3. Nxh8',
        title: {
          ar: 'فخ الجذب: استدراج الملك إلى مربع الشوكة',
          en: 'The Decoy Fork: Luring the King to d8',
        },
        conceptTag: {
          ar: 'جذب الملك للشوكة',
          en: 'Decoy + Fork',
        },
        corePrinciple: {
          ar: 'تبديل الوزراء قد يبدو غير منطقي، لكنه يصبح ضربة قاضية إذا سحب الملك إلى مربع تتبعه شوكة حصان على قلعة غير محمية.',
          en: 'Trading Queens becomes a deadly tactic when the forced recapture drags the enemy King onto a Knight fork against an undefended Rook.',
        },
        objective: {
          ar: 'القلعة h8 لا تزال في مكانها والملك في e8. كيف تجبر الملك على دخول مربع شوكة الحصان f7؟',
          en: 'Black’s Rh8 and Ke8 sit nicely for a knight fork if only the King were on d8. Force it there!',
        },
        thinkingChecklist: {
          ar: [
            'تأكد من مربعات الشوكة: الحصان من f7 يضرب مربع d8 ومربع h8 معاً!',
            'إذا لعبت Nxf7 مباشرة، يأخذ الوزير الأسود وزيرك في d1 (Qxd1# أو Qxd1+)!',
            'بالمقابل، 1. Qxd8+ تجبر الملك على الأخذ في d8، ثم 2. Nxf7+ تربح قلعة كاملة في h8!',
          ],
          en: [
            'Check the geometry: a knight on f7 forks d8 and h8 simultaneously.',
            'Playing 1. Nxf7?? immediately fails to 1...Qxd1+ winning your Queen.',
            'Instead, 1. Qxd8+ Kxd8 decoys the King onto d8, allowing 2. Nxf7+ Ke7 3. Nxh8 winning a full Rook.',
          ],
        },
        bestMoveExplanation: {
          ar: 'النقلة المثالية هي Qxd8+ (السهم الأخضر): جذب متقن للملك! يبدو كتبديل وزراء بريء، لكن الملك مُجبر على 1...Kxd8، ليدخل طوعاً في مرمى الشوكة 2. Nxf7+ التي تصطاد القلعة في h8 وتترك الأبيض متفوقاً بقلعة وبيدق.',
          en: 'Qxd8+ (green arrow) lures the Black King straight onto the fork square: after 1...Kxd8, 2. Nxf7+ wins Rh8 and converts into a crushing endgame.',
        },
        altMoveComparison: {
          ar: 'النقلة البديلة Qa4+ (السهم الأزرق) تعطي كشاً نشطاً وتُبقي التعقيد، لكنها تسمح بـ Nc6 أو c6 ولا تفرض كسب القلعة الفوري.',
          en: 'Alternative Qa4+ (blue arrow) keeps Queens on with initiative, yet allows Black to parry with c6 and survive.',
        },
        mistakeWarning: {
          ar: 'الهجوم المبكر بـ Nxf7 دون تبديل الوزراء أولاً يترك ظهرك مكشوفاً فتخسر وزيرك أمام Qxd1+.',
          en: 'Do not jump Nxf7 first — your Queen on d1 falls immediately to 1...Qxd1+.',
        },
        practicalTakeaway: {
          ar: 'في نهاية وسط اللعب، ابحث دائماً عمّا إذا كان تبديل القطع الكبيرة يجر الملك إلى شوكة الحصان.',
          en: 'Before declining a Queen trade, check if the forced recapture places the enemy King onto a knight fork.',
        },
      },
    ],
  },
  {
    id: 'stage-3',
    stageNumber: 3,
    categoryLabel: {
      ar: 'التكتيك المتقدم',
      en: 'Advanced Tactics',
    },
    title: {
      ar: 'المرحلة ٣: التكتيكات المتقدمة والتضحيات المركبة',
      en: 'Stage 3: Pins, Skewers, Interference & X-Rays',
    },
    subtitle: {
      ar: 'استغلال الربط، السيخ الهندسي، الاعتراض التكتيكي، الأشعة السينية، وتضحية الفيلين',
      en: 'Exploiting pins, skewers, interference, X-rays, and the double bishop sacrifice',
    },
    methodologyTitle: {
      ar: 'منهجية المرحلة الثالثة: استثمار الهندسة التكتيكية العميقة',
      en: 'Stage 3 Method: Exploiting Deep Tactical Geometry',
    },
    methodologySummary: {
      ar: 'الفرق بين اللاعب الجيد واللاعب القوي يكمن في استغلال التكتيكات الهندسية: لا تستعجل أخذ القطعة المربوطة بل ضاعف الضغط عليها، ابحث عن السيخ الخلفي بعد الكش، اعترض خط الاتصال بين مدافعين، واقرأ الأشعة السينية خلف القطع.',
      en: 'Strong tacticians look beyond simple forks: pile up on pinned pieces instead of trading early, hunt for skewers along open diagonals, intersect defensive lines with interference, and spot X-ray defenses through enemy pieces.',
    },
    ruleChecklist: {
      ar: [
        '١. قاعدة PP on the PP: ضاعف الضغط على القطعة المربوطة ولا تبدّل الربط مجاناً.',
        '٢. الكش المائل في النهايات كثيراً ما يُنتج سيخاً (Skewer) يصطاد الملك ومن خلفه الوزير.',
        '٣. الاعتراض (Interference): ضع قطعة في نقطة تقاطع مدافعين لتفصل بينهما بنقلة واحدة.',
        '٤. الأشعة السينية (X-Ray): احسب دعم قطعتك عبر قطعة الخصم الواقفة على نفس المحور.',
      ],
      en: [
        '1. Put Pressure on the Pinned Piece rather than resolving the pin too early.',
        '2. Check open long diagonals for hidden King-and-Queen skewers.',
        '3. Use Interference by placing a piece between two defenders to cut both lines at once.',
        '4. Read X-Ray attacks where your heavy piece defends an invasion square through an enemy piece.',
      ],
    },
    lessons: [
      {
        id: 's3_pin_exploit',
        stageId: 'stage-3',
        orderInStage: 1,
        level: 'foundation',
        fen: 'r1bq1rk1/ppp2ppp/2np1n2/2b1p1B1/2B1P3/2NP1N2/PPP2PPP/R2Q1RK1 w - - 0 8',
        orientation: 'white',
        bestMoveUci: 'c3d5',
        bestMoveSan: 'Nd5',
        altMoveUci: 'h2h3',
        altMoveSan: 'h3',
        mistakeUci: 'g5f6',
        mistakeSan: 'Bxf6',
        followUpLine: '1. Nd5 Be6 2. Nxf6+ gxf6 3. Bh4',
        title: {
          ar: 'مضاعفة الضغط على القطعة المربوطة (PP on the PP)',
          en: 'Pile Up on the Pinned Piece',
        },
        conceptTag: {
          ar: 'استغلال الربط',
          en: 'Pin Exploitation',
        },
        corePrinciple: {
          ar: 'القطعة المربوطة لا تتحرك — لذلك لا تأخذها مبكراً، بل زد عدد المهاجمين عليها بحصان أو بيدق.',
          en: 'A pinned piece cannot run away — instead of capturing early, add another attacker to shatter the defender’s pawn shield.',
        },
        objective: {
          ar: 'الحصان الأسود في f6 مربوط بشدة ضد الوزير d8 بفيلك g5. كيف تستثمر هذا الربط بأقصى قوة؟',
          en: 'Black’s Nf6 is pinned to Qd8 by your Bg5. Exploit the pin immediately before Black unpins.',
        },
        thinkingChecklist: {
          ar: [
            'إذا أخذت Bxf6 فوراً، يستعيد الوزير الأسود Qxf6 ويزول الربط دون أي ضعف هيكلي.',
            'إذا لعبت h3 بطيئاً، يلعب الأسود Be6 أو h6 ويفك الضغط.',
            'بقفز الحصان إلى Nd5، تهاجم الحصان المربوط مرتين وتُجبر الأسود إما على تحطيم بيادقه بـ gxf6 أو خسارة مادة.',
          ],
          en: [
            'Capturing Bxf6 immediately lets Black recapture 1...Qxf6 comfortably with zero pawn damage.',
            'Slow moves like h3 let Black untangle with ...Be6 or ...h6.',
            'Jumping 1. Nd5! attacks the pinned Nf6 a second time, forcing ruined kingside pawns after 1...Be6 2. Nxf6+ gxf6.',
          ],
        },
        bestMoveExplanation: {
          ar: 'النقلة المثالية هي Nd5 (السهم الأخضر): تطبيق كلاسيكي لقاعدة الضغط على القطعة المربوطة! لأن الحصان f6 عاجز عن الحركة بسبب الوزير في d8، لا يجد الأسود دفاعاً يحفظ هيكل بيادقه، وبعد 1...Be6 2. Nxf6+ gxf6 ينفتح ملكه تماماً أمام هجوم كاسح.',
          en: 'Nd5 (green arrow) exemplifies "Put Pressure on the Pinned Piece": Nf6 is paralyzed, forcing Black’s kingside pawn structure to collapse after Nxf6+ gxf6.',
        },
        altMoveComparison: {
          ar: 'النقلة البديلة h3 (السهم الأزرق) تحمي g4 وتحافظ على التوازن، لكنها تمنح الأسود وقتاً للعب Be6 وكسر حدة الهجوم.',
          en: 'Alternative h3 (blue arrow) is solid prophylaxis, yet gives Black time to meet the threat with ...Be6.',
        },
        mistakeWarning: {
          ar: 'تبادل Bxf6 قبل وقته يُهدي الأسود ثنائية الفيلة ويفك الربط مجاناً بعد Qxf6.',
          en: 'Trading Bxf6 prematurely hands over the bishop pair and resolves the pin for free via Qxf6.',
        },
        practicalTakeaway: {
          ar: 'القاعدة الذهبية مع الربط: لا تكسر الربط بنفسك بل أضف مهاجماً جديداً عليه.',
          en: 'Golden rule for pins: never relieve the pin early — add another attacker onto the frozen piece.',
        },
      },
      {
        id: 's3_skewer',
        stageId: 'stage-3',
        orderInStage: 2,
        level: 'foundation',
        fen: '7q/5p1p/8/4k3/8/8/5PPP/4B1K1 w - - 0 28',
        orientation: 'white',
        bestMoveUci: 'e1c3',
        bestMoveSan: 'Bc3+',
        altMoveUci: 'g1f1',
        altMoveSan: 'Kf1',
        mistakeUci: 'f2f4',
        mistakeSan: 'f4+',
        followUpLine: '1. Bc3+ Ke6 2. Bxh8',
        title: {
          ar: 'السيخ القاتل على الوتر الطويل (Skewer)',
          en: 'Long-Diagonal King-to-Queen Skewer',
        },
        conceptTag: {
          ar: 'سيخ هندسي',
          en: 'Skewer',
        },
        corePrinciple: {
          ar: 'السيخ هو عكس الربط: تهاجم القطعة الأعلى قيمةً (الملك) فتُجبر على الهروب تاركةً قطعة كبيرة خلفها.',
          en: 'A skewer is the reverse pin: attack the King along an open line, forcing it aside to capture the high-value piece behind it.',
        },
        objective: {
          ar: 'ملك الأسود في e5 ووزيره في h8 يقفان على نفس الوتر الطويل a1–h8. اصطد الوزير بنقلة واحدة.',
          en: 'Black’s Ke5 and Qh8 sit on the exact same long diagonal a1–h8. Win the Queen cleanly.',
        },
        thinkingChecklist: {
          ar: [
            'تتبع الوتر الطويل a1–h8 لترى أن e5 و h8 خاليان تماماً بينهما.',
            'تجنب الكش العشوائي f4+ لأنه يسمح للملك بأخذ البيدق Kxf4 والهروب من الوتر القاتل!',
            'بعد Bc3+ يُرغم الملك على التنحي، فتلتهم Bxh8 الوزير وتتحول إلى وضع رابح تماماً.',
          ],
          en: [
            'Trace the a1–h8 diagonal: Ke5 and Qh8 are aligned with empty squares between them.',
            'Avoid the spite check 1. f4+?? because 1...Kxf4 lets Black escape the deadly diagonal.',
            '1. Bc3+! forces the King off e5 and wins the Queen cleanly via 2. Bxh8.',
          ],
        },
        bestMoveExplanation: {
          ar: 'النقلة المثالية هي Bc3+ (السهم الأخضر): سيخ نموذجي لا فكاك منه! الملك في e5 مجبر على الابتعاد (مثل Ke6 أو Kd5 أو Kf5)، لتأسر في النقلة التالية Bxh8 وتقتنص الوزير كاملاً.',
          en: 'Bc3+ (green arrow) delivers an unavoidable skewer: once Black’s King steps off e5, 2. Bxh8 captures the Queen outright.',
        },
        altMoveComparison: {
          ar: 'النقلة البديلة Kf1 (السهم الأزرق) تحرّك الملك فقط دون كسب تيمبو وتُفلت فرصة اقتناص الوزير في الحال.',
          en: 'Alternative Kf1 (blue arrow) wastes a tempo and allows Black’s Queen or King to step off the diagonal.',
        },
        mistakeWarning: {
          ar: 'الكش المتسرع f4+ كارثي هنا لأنه يساعد الملك الأسود على الخروج من السيخ عبر Kxf4 ويفوز الأسود.',
          en: 'Never give a meaningless check like f4+ that helps Black’s King step off the skewer line via Kxf4!',
        },
        practicalTakeaway: {
          ar: 'عندما ترى الملك وقطعة كبيرة على نفس الوتر أو العمود، افحص فوراً كش السيخ قبل أي كش بيدق.',
          en: 'Whenever an enemy King aligns with a heavy piece, check for a skewer before touching any pawn check.',
        },
      },
      {
        id: 's3_interference',
        stageId: 'stage-3',
        orderInStage: 3,
        level: 'tactical',
        fen: 'r3r2k/pp3p1p/7B/8/5BQ1/8/Pq3PPP/3RR1K1 w - - 0 24',
        orientation: 'white',
        bestMoveUci: 'f4e5',
        bestMoveSan: 'Be5+',
        altMoveUci: 'd1d7',
        altMoveSan: 'Rd7',
        mistakeUci: 'e1e8',
        mistakeSan: 'Rxe8+',
        followUpLine: '1. Be5+ Rxe5 2. Qg7#',
        title: {
          ar: 'الاعتراض الهندسي لقطع حماية المات (Interference)',
          en: 'Interference: Severing the Queen’s Defense',
        },
        conceptTag: {
          ar: 'اعتراض تكتيكي',
          en: 'Interference',
        },
        corePrinciple: {
          ar: 'الاعتراض يعني إسقاط قطعة على مربع تقاطع مدافع الخصم لتُغلق بيده طريق الدفاع نحو مربع المات.',
          en: 'Interference plants a piece directly onto a defender’s line so whichever way the opponent captures, a mate line gets blocked.',
        },
        objective: {
          ar: 'تهدد Qg7#، لكن الوزير الأسود في b2 يحمي g7 عبر الوتر b2–g7. ما النقلة التي تقطع هذا الوتر بكش حتمي؟',
          en: 'You threaten Qg7#, but Qb2 guards g7 along the b2–g7 diagonal. Cut that diagonal with a forcing check!',
        },
        thinkingChecklist: {
          ar: [
            'تجنب Rxe8+ لأنه يبدّل قلعة مهاجمة بدون مكسب ويسمح للأسود بالدفاع.',
            'انظر إلى المربع e5: يقف على وتر b2–g7 ووتر a1–h8 المتجه للملك h8 في وقت واحد!',
            'بعد Be5+!: إن أخذ Rxe5 أغلق القلعة طريق Qb2 فتنهي بـ Qg7#، وإن أخذ Qxe5 تأتي Rxe5 Rxe5 ثم Qg7#!',
          ],
          en: [
            'Reject 1. Rxe8+? because 1...Rxe8 simply trades off an attacking rook.',
            'Look at square e5: it lies directly on Black’s Qb2–g7 defense line AND aims at Kh8.',
            'After 1. Be5+!: 1...Rxe5 blocks Qb2 allowing 2. Qg7#, and 1...Qxe5 falls to 2. Rxe5 Rxe5 3. Qg7#.',
          ],
        },
        bestMoveExplanation: {
          ar: 'النقلة المثالية هي Be5+ (السهم الأخضر): اعتراض هندسي خالص! تعترض القلعة في e8 والوزير في b2 معاً بكش ملك. إذا أخذ 1...Rxe5 تسد قلعتُه نفسها وتر Qb2 فتضرب 2. Qg7#، وإذا أخذ 1...Qxe5 تأتي 2. Rxe5 ثم 3. Qg7# مات.',
          en: 'Be5+ (green arrow) is pure interference: after 1...Rxe5, Black’s own Rook blocks Qb2 from g7 allowing 2. Qg7#, while 1...Qxe5 drops to 2. Rxe5 Rxe5 3. Qg7#.',
        },
        altMoveComparison: {
          ar: 'النقلة البديلة Rd7 (السهم الأزرق) تضغط على الصف السابع لكنها تسمح للوزير بالعودة إلى الدفاع عبر Qg7 أو Rxe1+.',
          en: 'Alternative Rd7 (blue arrow) invades the 7th rank, yet allows ...Rxe1+ or ...Qb6.',
        },
        mistakeWarning: {
          ar: 'تبديل القلعة مباشرة بـ Rxe8+ يبدد الضغط الهجومي بعد Rxe8.',
          en: 'Exchanging rooks with Rxe8+ lets Black trade off danger cleanly after 1...Rxe8.',
        },
        practicalTakeaway: {
          ar: 'عندما يحرس وزير الخصم مربع المات من بعيد عبر وتر طويل، ابحث عن نقلة تعترض هذا الوتر بكش.',
          en: 'When an enemy Queen guards mate from afar along an open diagonal, test dropping a piece onto that diagonal with check.',
        },
      },
      {
        id: 's3_xray',
        stageId: 'stage-3',
        orderInStage: 4,
        level: 'tactical',
        fen: '4r1k1/pp1q1ppp/8/8/Q7/8/PP3PPP/4R1K1 w - - 0 24',
        orientation: 'white',
        bestMoveUci: 'e1e8',
        bestMoveSan: 'Rxe8+',
        altMoveUci: 'h2h3',
        altMoveSan: 'h3',
        mistakeUci: 'a4d7',
        mistakeSan: 'Qxd7',
        followUpLine: '1. Rxe8+ Qxe8 2. Qxe8#',
        title: {
          ar: 'الأشعة السينية عبر قطعة الخصم (X-Ray Tactics)',
          en: 'X-Ray Attack Through the Enemy Queen',
        },
        conceptTag: {
          ar: 'أشعة سينية',
          en: 'X-Ray Attack',
        },
        corePrinciple: {
          ar: 'القطعة بعيدة المدى تحمي ما بعد القطعة الخصمية على نفس الخط؛ وتضحية أول قطعة تجعل القطعة الخلفية تلتهم المربع.',
          en: 'A long-range piece defends squares right through an enemy piece on the same line, unlocking forced back-rank mates.',
        },
        objective: {
          ar: 'الوزير d7 تبدو كأنها مكشوفة، لكن احذر فخ الصف الأخير! جد الضربة التي تستغل الأشعة السينية نحو e8.',
          en: 'Black’s Qd7 looks hanging, yet your own back rank is vulnerable! Spot the X-ray move onto e8.',
        },
        thinkingChecklist: {
          ar: [
            'تأكد أولاً لماذا تخسر Qxd7 فوراً: لأن الأسود يرد بـ 1...Rxe1# كش مات على الصف الأخير!',
            'انظر إلى خط Qa4 – Qd7 – e8: وزيرك في a4 يخترق d7 بالأشعة السينية ليحمي مربع e8!',
            'لذلك 1. Rxe8+ تجبر 1...Qxe8، لتسقط في 2. Qxe8# كش مات!',
          ],
          en: [
            'First spot why 1. Qxd7?? blunders: Black replies 1...Rxe1# back-rank checkmate!',
            'Trace Qa4–Qd7–e8: your Queen X-rays square e8 right through Black’s Queen on d7.',
            'Thus 1. Rxe8+! forces 1...Qxe8, walking into 2. Qxe8# checkmate.',
          ],
        },
        bestMoveExplanation: {
          ar: 'النقلة المثالية هي Rxe8+ (السهم الأخضر): أروع تطبيق للأشعة السينية! يبدو مربع e8 محمياً بوزير الأسود، لكن وزيرك في a4 يدعم e8 عبر d7 نفسها؛ فبعد 1...Qxe8 الإجبارية تنفّذ 2. Qxe8# كش مات نظيفاً.',
          en: 'Rxe8+ (green arrow) uses X-ray support: although Qd7 guards e8, your Qa4 defends e8 through Qd7, forcing 1...Qxe8 2. Qxe8# checkmate.',
        },
        altMoveComparison: {
          ar: 'النقلة البديلة h3 (السهم الأزرق) تصنع متنفساً للملك وتُبقي الموقف، لكنها تترك الأسود يتفادى المات بنقلة Qc6 أو Rxe1+.',
          en: 'Alternative h3 (blue arrow) creates back-rank luft safely, yet misses the forced mate in two.',
        },
        mistakeWarning: {
          ar: 'الجشع بأسر الوزير Qxd7 مباشرٌ ومميت لأنك تترك الصف الأول بلا حماية أمام 1...Rxe1#!',
          en: 'Grabbing 1. Qxd7?? is a lethal blunder because 1...Rxe1# checkmates your King on the back rank!',
        },
        practicalTakeaway: {
          ar: 'لا تتوقف عند القطعة الأولى على الخط — تتبع ما وراءها فقد تكون قطعتك تحمي المربع الأخير بالأشعة السينية.',
          en: 'Look past the first enemy piece on a diagonal or rank — your Queen may secretly guard the square behind it.',
        },
      },
      {
        id: 's3_double_bishop',
        stageId: 'stage-3',
        orderInStage: 5,
        level: 'mastery',
        fen: 'r2q1rk1/ppp2ppp/2n5/3p4/2P5/3B4/PB3PPP/R2QR1K1 w - - 0 13',
        orientation: 'white',
        bestMoveUci: 'd3h7',
        bestMoveSan: 'Bxh7+',
        altMoveUci: 'c4d5',
        altMoveSan: 'cxd5',
        mistakeUci: 'd1h5',
        mistakeSan: 'Qh5',
        followUpLine: '1. Bxh7+ Kxh7 2. Qh5+ Kg8 3. Bxg7 Kxg7',
        title: {
          ar: 'تضحية الفيلين الخالدة (تضحية لاسكر التاريخية)',
          en: 'The Immortal Double Bishop Sacrifice (Lasker)',
        },
        conceptTag: {
          ar: 'تضحية الفيلين',
          en: 'Double Bishop Sacrifice',
        },
        corePrinciple: {
          ar: 'عندما يوجّه فيلاك إلى h7 و g7 مع وجود القلعة والوزير جاهزين للرفع، يمكن تمزيق درع الملك كاملاً بتضحية الفيلين معاً.',
          en: 'When both Bishops pierce h7 and g7 while the Queen and Rook stand ready to lift, sacrificing both Bishops strips the King completely bare.',
        },
        objective: {
          ar: 'فيل d3 يضرب h7 وفيل b2 يصوّب على g7 دون مدافعين كافين في جناح الملك. ابدأ التوليفة الكلاسيكية.',
          en: 'Bd3 targets h7 and Bb2 rakes the long diagonal toward g7 with no defenders nearby. Launch the classic sacrifice.',
        },
        thinkingChecklist: {
          ar: [
            'تأكد من غياب القطع المدافعة في جناح الملك الأسود: لا يوجد حصان f6 ولا فيل على المربعات البيضاء أو السوداء.',
            'إذا لعبت Qh5 أولاً قبل التضحية، يصد الأسود ببساطة بـ g6 أو f5 ويغلق الأوتار.',
            'بعد 1. Bxh7+ Kxh7 2. Qh5+ Kg8 تنفجر الضربة الثانية 3. Bxg7! فتكسر الغطاء وتدخل القلعة via Re3–Rh3.',
          ],
          en: [
            'Notice Black’s kingside lacks defenders: no Nf6, no fianchetto bishop, and Queen far on d8.',
            'Playing 1. Qh5? first allows 1...g6 or 1...f5, shutting down both diagonals immediately.',
            '1. Bxh7+! Kxh7 2. Qh5+ Kg8 sets up 3. Bxg7! Kxg7 4. Qg4+ Kh7 5. Re3 with an unstoppable attack.',
          ],
        },
        bestMoveExplanation: {
          ar: 'النقلة المثالية هي Bxh7+ (السهم الأخضر): بداية تضحية لاسكر الأسطورية! بعد 1...Kxh7 2. Qh5+ Kg8 يأتي الفيل الثاني 3. Bxg7 Kxg7 ليُجرّد الملك تماماً أمام 4. Qg4+ ثم رفع القلعة 5. Re3–Rh3 أو Rg3.',
          en: 'Bxh7+ (green arrow) starts Lasker’s famous Double Bishop Sacrifice. After 1...Kxh7 2. Qh5+ Kg8, White follows with 3. Bxg7!, tearing away all king shelter.',
        },
        altMoveComparison: {
          ar: 'النقلة البديلة cxd5 (السهم الأزرق) تحسم التوتر في الوسط بهدوء، لكنها تدع الأسود يدعم دفاعه بـ Nxd5 أو Re8 ويطفئ الهجوم الحاسم.',
          en: 'Alternative cxd5 (blue arrow) resolves central tension quietly, yet gives Black time to stabilize via ...Nxd5 or ...Re8.',
        },
        mistakeWarning: {
          ar: 'تجنب Qh5 قبل Bxh7+ لأن الأسود يلعب g6 ويطرد الوزير مع إغلاق الوتر b2–g7 نهائياً.',
          en: 'Do not play Qh5 before Bxh7+ — Black plays ...g6 and slams the door on both bishops.',
        },
        practicalTakeaway: {
          ar: 'حين ترى فيليك متقاطعين على h7 و g7 بلا حصان في f6، اختبر فوراً التضحية المزدوجة.',
          en: 'Whenever both bishops aim at h7 and g7 against an undefended castled King, always calculate the double sacrifice.',
        },
      },
    ],
  },
  {
    id: 'stage-4',
    stageNumber: 4,
    categoryLabel: {
      ar: 'مبادئ الافتتاح',
      en: 'Opening Mastery',
    },
    title: {
      ar: 'المرحلة ٤: إتقان الافتتاحيات والانتشار المبكر',
      en: 'Stage 4: Opening Principles & Early Initiative',
    },
    subtitle: {
      ar: 'إحباط الفخاخ المبكرة، كسب التيمبو، ضربة الوسط، ومعاقبة تأخير التبييت',
      en: 'Refuting early raids, tempo development, center control, punishing uncastled kings, and central breaks',
    },
    methodologyTitle: {
      ar: 'منهجية المرحلة الرابعة: كيف تجد أفضل نقلة في الافتتاح؟',
      en: 'Stage 4 Method: Finding the Ideal Move in the Opening',
    },
    methodologySummary: {
      ar: 'في الافتتاح لا تحفظ النقلات آلياً — اسأل: هل أنشر قطعة بتهديد (تيمبو)؟ هل أستطيع كسر الوسط بينما ملك خصمي لا يزال في المنتصف؟ وهل هناك فخ ساذج مثل تهديد f7 يحتاج رداً يطرد القطعة ويكسب وقتاً؟',
      en: 'In the opening, think in principles rather than blind memorization: develop with tempo against exposed pieces, strike the center before your opponent castles, and neutralize premature wing raids while gaining development.',
    },
    ruleChecklist: {
      ar: [
        '١. رد على الهجوم المبكر بالوزير بنقلة تطرده وتساعد انتشارك أو تحمي نقطة الضعف.',
        '٢. انشر قطعك الخفيفة بمهاجمة قطع الخصم المكشوفة لكسب تيمبو مجاني.',
        '٣. عندما يتأخر الخصم في التبييت، افتح الأعمدة الوسطية بـ d4 أو e5 فوراً.',
        '٤. لا تقبل إضعاف المركز أو سقوط البيدق؛ نفّذ الضربة المركزية التحريرية في وقتها.',
      ],
      en: [
        '1. Meet premature queen raids by developing with defense and kicking the Queen.',
        '2. Develop knights and bishops with direct threats against exposed enemy pieces.',
        '3. When your opponent delays castling, rip open central files before they shelter.',
        '4. Strike with central counter-breaks (...d5) on time instead of allowing a cramped bind.',
      ],
    },
    lessons: [
      {
        id: 's4_punish_scholars',
        stageId: 'stage-4',
        orderInStage: 1,
        level: 'foundation',
        fen: 'r1bqkbnr/pppp1ppp/2n5/4p2Q/2B1P3/8/PPPP1PPP/RNB1K1NR b KQkq - 3 3',
        orientation: 'black',
        bestMoveUci: 'g7g6',
        bestMoveSan: 'g6',
        altMoveUci: 'd8e7',
        altMoveSan: 'Qe7',
        mistakeUci: 'g8f6',
        mistakeSan: 'Nf6',
        followUpLine: '1... g6 2. Qf3 Nf6',
        title: {
          ar: 'إحباط فخ مات الراعي بكسب التيمبو',
          en: 'Refuting Scholar’s Mate with Tempo',
        },
        conceptTag: {
          ar: 'الدفاع بالهجوم المضاد',
          en: 'Opening Defense + Tempo',
        },
        corePrinciple: {
          ar: 'لا تدافع عن f7 بنقلة تغلق قطعك (مثل Qe7) ولا تندفع قبل إزالة التهديد؛ دافع وطرد الوزير في آنٍ واحد.',
          en: 'Do not block your own pieces to defend f7, and never miss a mate threat — defend while kicking the Queen.',
        },
        objective: {
          ar: 'الوزير الأبيض في h5 والفيل c4 يهددان Qxf7# و Qxe5+. جد النقلة التي تنهي الخطر وتكسب زمام المبادرة.',
          en: 'White’s Qh5 and Bc4 threaten Qxf7# and Qxe5+. Neutralize the raid while gaining tempo.',
        },
        thinkingChecklist: {
          ar: [
            'انتبه: بيدق e5 محمي بالحصان c6، لذا المهدد الآن هو نقطة f7 فقط!',
            'تجنب Nf6 فوراً لأنها تترك f7 بلا حماية وتؤدي لـ Qxf7# كش مات في ٣ نقلات!',
            'النقلة g6 تغلق طريق الوزير نحو f7 وتطرده من h5، لتلعب بعدها Nf6 وأنت متقدم بالانتشار.',
          ],
          en: [
            'Check e5 first: Nc6 already defends e5, so only f7 is threatened right now.',
            'Reject 3...Nf6?? immediately — it ignores f7 and walks straight into 4. Qxf7# checkmate.',
            'Play 3...g6! to block the f7 attack and chase the Queen off h5 before developing ...Nf6.',
          ],
        },
        bestMoveExplanation: {
          ar: 'النقلة المثالية هي g6 (السهم الأخضر): تدافع عن المات في f7 بذكاء وتطرد الوزير الأبيض من موقعه الهجومي! وعندما يتراجع إلى Qf3 يستعد الأسود بـ Nf6 ثم Bg7 وتبييت مريح بتفوق ملموس في الانتشار.',
          en: 'g6 (green arrow) shuts down Qxf7# and forces White’s Queen to retreat, allowing Black to develop ...Nf6 and ...Bg7 with superior tempo.',
        },
        altMoveComparison: {
          ar: 'النقلة البديلة Qe7 (السهم الأزرق) تحمي f7 وتسمح بالبقاء، لكنها تسد مسار الفيل f8 وتُقيّد حركة الوزير الأسود.',
          en: 'Alternative Qe7 (blue arrow) prevents mate passively while blocking Black’s own dark-squared bishop.',
        },
        mistakeWarning: {
          ar: 'الاندفاع الطبيعي Nf6 يبدو انتشاراً ذكياً لكنه يتجاهل تهديد المات المباشر في f7 فينتهي بـ Qxf7#!',
          en: 'Developing naturally with Nf6?? drops immediate checkmate to 4. Qxf7#!',
        },
        practicalTakeaway: {
          ar: 'تأكد قبل كل نقلة افتتاحية من أمن نقطتي f7/f2 بعد خروج الفيل والوزير المبكر.',
          en: 'Always double-check f7/f2 safety whenever an enemy Bishop and Queen target them early.',
        },
      },
      {
        id: 's4_tempo_gain',
        stageId: 'stage-4',
        orderInStage: 2,
        level: 'foundation',
        fen: 'rnb1kbnr/ppp1pppp/8/3q4/8/8/PPPP1PPP/RNBQKBNR w KQkq - 0 2',
        orientation: 'white',
        bestMoveUci: 'b1c3',
        bestMoveSan: 'Nc3',
        altMoveUci: 'd2d4',
        altMoveSan: 'd4',
        mistakeUci: 'd1f3',
        mistakeSan: 'Qf3',
        followUpLine: '1. Nc3 Qa5 2. d4 Nf6',
        title: {
          ar: 'الانتشار بتيمبو ضد الوزير المكشوف مبكراً',
          en: 'Developing with Tempo vs. an Early Queen',
        },
        conceptTag: {
          ar: 'انتشار بتيمبو',
          en: 'Tempo Development',
        },
        corePrinciple: {
          ar: 'إذا أخرج الخصم وزيره مبكراً إلى الوسط، انشر قطعة خفيفة تهاجمه مباشرة لتكسب نقلة مجانية في السباق.',
          en: 'When the opponent brings their Queen out early, develop minor pieces by attacking it to gain free development tempos.',
        },
        objective: {
          ar: 'في الدفاع الإسكندنافي أخذ الوزير الأسود في d5 مبكراً. ما أفضل نقلة لمعاقبة هذا الخروج المبكر؟',
          en: 'Black recaptured early with Qxd5 in the Scandinavian Defense. Punish the exposed Queen right away.',
        },
        thinkingChecklist: {
          ar: [
            'تجنب إخراج وزيرك مبكراً بـ Qf3 لأنه يبدّد تيمبو الانتشار بعد Qxf3 أو Nc6.',
            'd4 نقلة جيدة لكنها تترك الوزير الأسود مرتاحاً في d5 دون ضغط مباشر.',
            'Nc3 تطوّر الحصان نحو الوسط وتُجبر الوزير الأسود على الهروب فوراً، مما يمنحك قيادة مريحة.',
          ],
          en: [
            'Avoid bringing your own Queen out with Qf3, allowing ...Qxf3 Nxf3 or ...Nc6 with tempo.',
            'Playing d4 grabs space yet leaves Black’s Queen sitting comfortably on d5.',
            'Nc3 develops a knight toward the center while forcing Black’s Queen to retreat immediately.',
          ],
        },
        bestMoveExplanation: {
          ar: 'النقلة المثالية هي Nc3 (السهم الأخضر): قاعدة ذهبية في الشطرنج — انتشر بتهديد قطعة الخصم الثمينة! يُرغم الأسود على قضاء نقلة إضافية لتحريك الوزير (Qa5 أو Qd8 أو Qd6)، بينما يتبع الأبيض بـ d4 و Nf3 بفارق انتشار واضح.',
          en: 'Nc3 (green arrow) follows a classic opening rule: develop while chasing the early Queen. Black must spend another tempo retreating while White builds the center with d4.',
        },
        altMoveComparison: {
          ar: 'النقلة البديلة d4 (السهم الأزرق) تحتل الوسط مباشرة لكنها تُضيع فرصة تطوير الحصان c3 بالتيمبو الحتمي.',
          en: 'Alternative d4 (blue arrow) claims space calmly, yet misses the forcing tempo hit on Qd5.',
        },
        mistakeWarning: {
          ar: 'إخراج الوزير بـ Qf3 يضيّع المبادرة الافتتاحية للأبيض ويساعد الأسود على الانتشار السهل.',
          en: 'Trading or challenging early with Qf3 gives up White’s natural opening initiative.',
        },
        practicalTakeaway: {
          ar: 'في الافتتاح، كل نقلة تجمع بين تطوير قطعة وتهديد قطعة أخرى للخصم تساوي ذهباً.',
          en: 'In the opening, prioritize developing moves that simultaneously force an opponent piece to move again.',
        },
      },
      {
        id: 's4_center_strike',
        stageId: 'stage-4',
        orderInStage: 3,
        level: 'tactical',
        fen: 'r1bqk2r/pppp1ppp/2n2n2/2b1p3/2B1P3/2P2N2/PP1P1PPP/RNBQK2R w KQkq - 4 5',
        orientation: 'white',
        bestMoveUci: 'd2d4',
        bestMoveSan: 'd4',
        altMoveUci: 'd2d3',
        altMoveSan: 'd3',
        mistakeUci: 'f3g5',
        mistakeSan: 'Ng5',
        followUpLine: '1. d4 exd4 2. cxd4 Bb4+ 3. Bd2',
        title: {
          ar: 'ضربة المركز المثالية وبناء ثنائي البيادق (الإيطالي)',
          en: 'Classical Italian Center Strike (c3 + d4)',
        },
        conceptTag: {
          ar: 'بناء المركز الكلاسيكي',
          en: 'Center Expansion',
        },
        corePrinciple: {
          ar: 'لُعبت c3 تمهيداً لدفع d4 بتيمبو على الفيل c5؛ نفّذ الخطة فور اكتمال تحضيرها قبل أن يغلق الخصم الوسط.',
          en: 'c3 was played specifically to support d4 with tempo against Bc5 — execute the central strike once prepared.',
        },
        objective: {
          ar: 'أنت جاهز لدعم مربع d4 بـ c3 و Nf3. حدد النقلة التي تصنع أفضل ثنائي بيادق في الوسط.',
          en: 'You prepared d4 with c3 and Nf3. Choose the move that immediately seizes central control with tempo.',
        },
        thinkingChecklist: {
          ar: [
            'تجنب القفزة غير الناضجة Ng5 لأن الأسود قد بيت فعلياً بـ O-O فتفقد المبادرة.',
            'd3 خيار متماسك ولكنه سلبي ويتخلى عن الميزة التي صنعتها نقلة c3.',
            'دفع d4 يهاجم الفيل في c5 والمركز في e5 معاً، وبعد exd4 cxd4 تبني وسطاً مسيطراً.',
          ],
          en: [
            'Avoid 5. Ng5? because Black easily castles 5...O-O, defending f7 cleanly.',
            '5. d3 is playable and solid, yet gives up the aggressive purpose of playing c3 earlier.',
            '5. d4! hits both Bc5 and e5, establishing a dominant center after 5...exd4 6. cxd4.',
          ],
        },
        bestMoveExplanation: {
          ar: 'النقلة المثالية هي d4 (السهم الأخضر): جوهر الافتتاح الإيطالي! بعد 1...exd4 2. cxd4 يضطر الفيل للتراجع (Bb4+ أو Bb6) بينما يمتلك الأبيض ثنائي بيادق مركزي رائع (d4 + e4) ومربعات مفتوحة لكل قطعه.',
          en: 'd4 (green arrow) strikes the center with tempo against Bc5. After 1...exd4 2. cxd4, White enjoys a strong e4+d4 pawn center and open lines.',
        },
        altMoveComparison: {
          ar: 'النقلة البديلة d3 (السهم الأزرق) تؤدي إلى أسلوب هادئ (Giuoco Pianissimo)، لكنها لا تضغط على بنية الأسود بالحدة المطلوبة.',
          en: 'Alternative d3 (blue arrow) leads to a slower positional game instead of seizing immediate central space.',
        },
        mistakeWarning: {
          ar: 'قفزة Ng5 بعد انتشار Nf6 و Bc5 غير فعالة لأن 1...O-O تحمي f7 وتترك الحصان ضائعاً على الحافة.',
          en: 'Jumping Ng5 fails cleanly to 1...O-O, leaving the Knight misplaced on the edge.',
        },
        practicalTakeaway: {
          ar: 'اربط نقلاتك التحضيرية ببعضها: إذا لعبت c3 لتحضير d4، فاكمل الخطة عند أول فرصة ملائمة.',
          en: 'Follow through on your preparatory moves: if you play c3 to back d4, launch d4 as soon as conditions allow.',
        },
      },
      {
        id: 's4_uncastled_king',
        stageId: 'stage-4',
        orderInStage: 4,
        level: 'tactical',
        fen: 'r1bqk2r/ppp2pp1/2n2n1p/2b1p3/2B1P3/2P2N2/PP1P1PPP/RNBQR1K1 w kq - 0 7',
        orientation: 'white',
        bestMoveUci: 'd2d4',
        bestMoveSan: 'd4',
        altMoveUci: 'b2b4',
        altMoveSan: 'b4',
        mistakeUci: 'f3e5',
        mistakeSan: 'Nxe5',
        followUpLine: '1. d4 exd4 2. e5 Nh7 3. cxd4',
        title: {
          ar: 'فتح الخطوط ضد الملك العالق في الوسط',
          en: 'Blasting Open Lines vs. an Uncastled King',
        },
        conceptTag: {
          ar: 'معاقبة تأخير التبييت',
          en: 'Punishing Uncastled King',
        },
        corePrinciple: {
          ar: 'إذا أضاع خصمك وقتاً في الافتتاح (مثل h6) وتأخر عن التبييت، افتح العمودين الوسطيين e و d فوراً حتى لو ضحيت ببيدق.',
          en: 'When an opponent wastes an opening move and leaves their King in the center, rip open the central files immediately.',
        },
        objective: {
          ar: 'الأسود لم يبيّت بعد وأضاع نقلة على h6، بينما ملكك آمن وقلعتك في e1. افتح الوسط فوراً!',
          en: 'Your King is castled and Re1 lines up toward Ke8 while Black wasted a tempo on ...h6. Break open the center.',
        },
        thinkingChecklist: {
          ar: [
            'تجنب Nxe5 مباشرة: بعد 1...Nxe5 2. d4 Nxc4 تخسر قطعتين دون تعويض كافٍ!',
            'b4 تمدد جناح الوزير وتدفع الفيل، لكنها تسمح للأسود بالتبييت وتأمين ملكه.',
            'دفع d4 يفتح الوسط بالقوة ويعد بـ e5 وعواصف على e8 قبل أن يهرب الملك للتبييت.',
          ],
          en: [
            'Reject 1. Nxe5?? because 1...Nxe5 2. d4 Nxc4 drops two minor pieces cleanly.',
            '1. b4 chases the Bishop on the flank, giving Black time to castle after ...Bb6.',
            '1. d4! breaks the center open right away, threatening e5 and e-file devastation before Black castles.',
          ],
        },
        bestMoveExplanation: {
          ar: 'النقلة المثالية هي d4 (السهم الأخضر): القاعدة الاستراتيجية الذهبية ضد الملك غير المبيّت! بعد 1...exd4 2. e5! يتزعزع حصان الأسود وينفتح العمود e تماماً أمام القلعة e1 قبل أن ينجح الأسود في التبييت.',
          en: 'd4 (green arrow) obeys Steinitz’s rule: attack an uncastled King by breaking open the center. After 1...exd4 2. e5, Black faces chaos down the e-file.',
        },
        altMoveComparison: {
          ar: 'النقلة البديلة b4 (السهم الأزرق) تكسب مساحة في الجناح، لكنها غير عاجلة وتترك الأسود يبيّت بعد Bb6 و O-O.',
          en: 'Alternative b4 (blue arrow) expands on the wing, letting Black castle peacefully after ...Bb6 and ...O-O.',
        },
        mistakeWarning: {
          ar: 'التضحية المتهورة Nxe5 خطأ تكتيكي لأن d4 لا تستعيد إلا قطعة واحدة بعد Nxc4.',
          en: 'Do not sacrifice with Nxe5 — after 1...Nxe5 2. d4 Nxc4, White simply loses material.',
        },
        practicalTakeaway: {
          ar: 'عندما تتقدم في التبييت بنقلتين، افتح الوسط قبل الجناحين لمعاقبة تأخر الخصم.',
          en: 'Whenever you castle while your opponent stays on e8/e1, immediately look for central pawn breaks.',
        },
      },
      {
        id: 's4_central_break',
        stageId: 'stage-4',
        orderInStage: 5,
        level: 'mastery',
        fen: 'r1bq1rk1/pp1pbppp/2n1pn2/8/3NP3/2N1B3/PPP1BPPP/R2Q1RK1 b - - 2 9',
        orientation: 'black',
        bestMoveUci: 'd7d5',
        bestMoveSan: 'd5',
        altMoveUci: 'e6e5',
        altMoveSan: 'e5',
        mistakeUci: 'f6e4',
        mistakeSan: 'Nxe4',
        followUpLine: '1... d5 2. exd5 Nxd5 3. Nxd5 Qxd5',
        title: {
          ar: 'الكسر المركزي التحريري (تحرير الدفاع الصقلي)',
          en: 'The Liberating Central Counter-Break (...d5!)',
        },
        conceptTag: {
          ar: 'تحرير مركزي',
          en: 'Central Counter-Break',
        },
        corePrinciple: {
          ar: 'في الدفاعات المغلقة وشبه المفتوحة، النقلة ...d5 هي الضربة التحريرية التي تفك الاختناق وتحقق المساواة الفورية متى كانت مدعومة.',
          en: 'In cramped structures like the Sicilian, pushing the freeing ...d5 break when supported equalizes immediately.',
        },
        objective: {
          ar: 'لعب الأسود ...e6 وتأهب للتبييت؛ حان وقت تفكيك مركز الأبيض e4 بنقلة محررة بدلاً من ترك فجوة في d5.',
          en: 'Black is castled and ready. Strike White’s e4 center with the classic freeing break instead of creating permanent holes.',
        },
        thinkingChecklist: {
          ar: [
            'تجنب خدعة Nxe4؟ لأن الأبيض لا يأخذ بـ Nxc6 فقط بل بعد 2. Nxc6 bxc6 3. Nxe4 تخسر قطعة كاملة!',
            'دفع e5 يدع مربع d5 ثغرة أبدية للأحصنة البيضاء ويبقي بيدق d7 متأخراً.',
            'النقلة ...d5 مدعومة بالحصان f6 والوزير d8 والبيدق e6، فتُفكك وسط الأبيض بنظافة.',
          ],
          en: [
            'Reject 1...Nxe4?? because after 2. Nxc6 bxc6 3. Nxe4 White wins a full piece!',
            '1...e5 creates a permanent hole on d5 and leaves d7 backward.',
            '1...d5! is backed by e6, Nf6, and Qd8, immediately challenging e4 and equalizing.',
          ],
        },
        bestMoveExplanation: {
          ar: 'النقلة المثالية هي d5 (السهم الأخضر): أسمى أهداف الدفاع الصقلي الاستراتيجية! تنشّط الفيلين وتحرر كل قطع الأسود وتكسر تفوق الأبيض في المساحة بعد 2. exd5 Nxd5 أو 2. e5 Nd7.',
          en: 'd5 (green arrow) achieves the dream Sicilian freeing break, activating Black’s bishops and eliminating White’s spatial edge.',
        },
        altMoveComparison: {
          ar: 'النقلة البديلة e5 (السهم الأزرق) تكسب تيمبو بطرد الحصان d4، لكنها تمنح الأبيض مربع d5 مدى الحياة.',
          en: 'Alternative e5 (blue arrow) kicks Nd4 with tempo, yet surrenders the d5 outpost permanently.',
        },
        mistakeWarning: {
          ar: 'أخذ البيدق e4 بـ Nxe4 فخ حسابي شائع يُفقد الأسود حصاناً كاملاً بعد 2. Nxc6 bxc6 3. Nxe4.',
          en: 'Capturing ...Nxe4?? walks into the zwischenzug 2. Nxc6 bxc6 3. Nxe4, losing a whole Knight.',
        },
        practicalTakeaway: {
          ar: 'تعلّم متى تكسر الوسط بنقلة ...d5 في الصقلي — ولا تقبل خلق فجوة d5 دون ضرورة تكتيكية.',
          en: 'Always calculate the ...d5 freeing break before committing to ...e5 and leaving a hole on d5.',
        },
      },
    ],
  },
  {
    id: 'stage-5',
    stageNumber: 5,
    categoryLabel: {
      ar: 'الاستراتيجية والموضعية',
      en: 'Positional Strategy',
    },
    title: {
      ar: 'المرحلة ٥: السيطرة الموضعية والهيكل الاستراتيجي',
      en: 'Stage 5: Positional Mastery & Pawn Structures',
    },
    subtitle: {
      ar: 'المربع الأمامي، التفكير الوقائي، هجوم الأقلية، استبدال الفيل السيئ، وغزو الصف السابع',
      en: 'Outposts, prophylaxis, minority attacks, trading bad bishops, and 7th-rank invasion',
    },
    methodologyTitle: {
      ar: 'منهجية المرحلة الخامسة: الأسئلة الاستراتيجية الخمسة',
      en: 'Stage 5 Method: Grandmaster Positional Questions',
    },
    methodologySummary: {
      ar: 'حين لا يوجد تكتيك مباشر، يسأل الأساتذة الكبار خمسة أسئلة حاسمة: أين المربع الأبدي لقطعتي؟ ماذا يريد خصمي في نقلته القادمة؟ أين أوجّه كسر البيادق؟ كيف أتخلص من أسوأ قطعة لدي؟ وكيف أستولي على العمود المفتوح والصف السابع؟',
      en: 'In quiet positions with no immediate tactic, ask five grandmaster questions: Where is an eternal outpost? What is my opponent’s next plan? Which pawn break creates chronic weaknesses? Can I trade my worst piece? And can I seize the 7th rank?',
    },
    ruleChecklist: {
      ar: [
        '١. احتل المربع الأمامي (Outpost) الذي لم تعد بيادق الخصم قادرة على طرد قطعتك منه.',
        '٢. مارس الوقاية (Prophylaxis): امنع نقلة الخصم التحريرية قبل أن يخطط لها.',
        '٣. وجّه هجوم الأقلية نحو سلسلة بيادق الخصم الثابتة لتترك له بيدقاً معزولاً.',
        '٤. استبدل فيلك السيئ المحبوس خلف بيادقك بفيل الخصم النشيط، واستولِ على الصف السابع.',
      ],
      en: [
        '1. Claim permanent outposts where enemy pawns can no longer kick your minor pieces.',
        '2. Practice Prophylaxis by halting opponent flank breaks before starting your own attack.',
        '3. Push Minority Attacks to saddle the opponent with backward or isolated pawns.',
        '4. Trade off your own bad bishop against the opponent’s good bishop, and seize the 7th rank.',
      ],
    },
    lessons: [
      {
        id: 's3_outpost',
        stageId: 'stage-5',
        orderInStage: 1,
        level: 'foundation',
        fen: 'r2q1rk1/pp1nbppp/3pb3/2p1p3/4P3/2NP1N2/PPP1BPPP/R1BQ1RK1 w - - 0 10',
        orientation: 'white',
        bestMoveUci: 'c3d5',
        bestMoveSan: 'Nd5',
        altMoveUci: 'c1e3',
        altMoveSan: 'Be3',
        mistakeUci: 'f3g5',
        mistakeSan: 'Ng5',
        followUpLine: '1. Nd5 Bxd5 2. exd5 f5',
        title: {
          ar: 'احتلال المربع الأمامي الأبدي (Outpost Control)',
          en: 'Seizing the Eternal Outpost',
        },
        conceptTag: {
          ar: 'مربع استراتيجي',
          en: 'Outpost',
        },
        corePrinciple: {
          ar: 'المربع الذي تجاوزه بيدقا العمودين المجاورين للخصم يصبح نقطة ارتكاز أبدية لا يُطرد منها الحصان أبداً.',
          en: 'A central square no enemy pawn can attack becomes an eternal outpost that paralyzes the opponent’s camp.',
        },
        objective: {
          ar: 'بيادق الأسود في c5 وe5 وd6 تركت فجوة دائمة في المربع d5. كيف تستثمر هذا الضعف بأقصى قوة؟',
          en: 'Black’s pawns on c5, d6, and e5 have left a permanent hole on d5. How do you exploit it immediately?',
        },
        thinkingChecklist: {
          ar: [
            'تأكد من البيادق السوداء في العمودين c وe: كلاهما تجاوز المربع d5 للأبد.',
            'راقب أن الأسود قد يلعب Nb6 أو Bxd5 لاحقاً — إذا بدّل الفيل ستفتح عمود e وتحصل على بيدق أمامي قوي في d5.',
            'احتلال d5 فوراً بـ Nd5 يشل حركة قطع الأسود ويؤمّن سيطرة مركزية كاملة.',
          ],
          en: [
            'Check Black’s c- and e-pawns: both have moved past d5 and can never chase a piece from d5.',
            'If Black trades 1...Bxd5, 2. exd5 grants you central space and an open e-file.',
            'Placing Nd5 immediately clamps the center before Black prepares counterplay.',
          ],
        },
        bestMoveExplanation: {
          ar: 'النقلة المثالية هي Nd5 (السهم الأخضر): احتلال فوري للمربع الأمامي المحصّن d5! لا يمكن لأي بيدق أسود طرد هذا الحصان، وإذا استبدله الأسود بالفيل 1...Bxd5 2. exd5 يربح الأبيض مساحة هائلة وعمود e شبه مفتوح مع بيدق e5 مقيد.',
          en: 'Nd5 (green arrow) plants a knight on a permanent central outpost. No enemy pawn can ever kick it away, and trading 1...Bxd5 2. exd5 leaves White with a spatial bind.',
        },
        altMoveComparison: {
          ar: 'النقلة البديلة Be3 (السهم الأزرق) نقلة انتشار طبيعية وسليمة، لكنها تمنح الأسود فرصة تحسين قطعه أو تحضير Nb6.',
          en: 'Alternative Be3 (blue arrow) develops calmly, but delays claiming the d5 outpost.',
        },
        mistakeWarning: {
          ar: 'اندفاع Ng5 يسمح للأسود باللعب Bxg5 فيبادل فيله الضعيف ويُخلّص نفسه من الضغط دون مكسب لك.',
          en: 'Jumping Ng5 allows 1...Bxg5, happily trading off Black’s passive bishop.',
        },
        practicalTakeaway: {
          ar: 'متى ما رأيت بيدقي الخصم تجاوزا مربعاً مركزياً مثل d5/d4، اغرس حصانك فيه قبل أن يُغلق!',
          en: 'Whenever two neighboring enemy pawns advance past a central square, plant a knight there right away.',
        },
      },
      {
        id: 's3_prophylaxis',
        stageId: 'stage-5',
        orderInStage: 2,
        level: 'foundation',
        fen: '2rq1rk1/1p2bppp/p2ppn2/8/3NP3/1BN1B3/PPP2PPP/R2Q1RK1 w - - 0 13',
        orientation: 'white',
        bestMoveUci: 'a2a4',
        bestMoveSan: 'a4',
        altMoveUci: 'f2f4',
        altMoveSan: 'f4',
        mistakeUci: 'd1d3',
        mistakeSan: 'Qd3',
        followUpLine: '1. a4 Qc7 2. f4',
        title: {
          ar: 'الوقاية الاستباقية لمنع توسع الخصم (Prophylaxis)',
          en: 'Prophylaxis: Stopping Enemy Counterplay',
        },
        conceptTag: {
          ar: 'تفكير وقائي',
          en: 'Prophylaxis',
        },
        corePrinciple: {
          ar: 'الوقاية تسبق الهجوم: إيقاف خطة الخصم المضادة بنقلة هادئة يجعل هجومك القادم دون مخاطر.',
          en: 'Stopping your opponent’s main counterplay first ensures your subsequent attack runs unchallenged.',
        },
        objective: {
          ar: 'في الدفاع الصقلي، يجهز الأسود لنقلة التوسع b5 لطرد الفيل والبدء بالهجوم المضاد. كيف توقف خطته قبل أن تبدأ؟',
          en: 'In this Sicilian structure, Black wants ...b5 to gain queenside space and challenge your pieces. Stop that plan before attacking.',
        },
        thinkingChecklist: {
          ar: [
            'اسأل أولاً: ماذا يريد الأسود في نقلته القادمة؟ يريد دفع b5 ثم b4 لطرد الحصان c3.',
            'رغم إغراء الهجوم المباشر بـ f4، فإن b5 يمنح الأسود لعباً مضاداً سريعاً.',
            'دفع a4 يُجمّد جناح الوزير الأسود تماماً ويثبّت البيدق b7 كهدف ضعيف لاحقاً.',
          ],
          en: [
            'Ask what Black wants next: ...b5 and ...b4 to harass Nc3 and activate the queenside.',
            'While f4 is aggressive, allowing ...b5 gives Black fast counterplay.',
            'Playing a4 clamps the b5 square completely and fixes Black’s queenside pawns as future targets.',
          ],
        },
        bestMoveExplanation: {
          ar: 'النقلة المثالية هي a4 (السهم الأخضر): وقاية احترافية نموذجية! تمنع نقلة b5 المزعجة، وتُثبّت الجناح الأيسر للأسود، وتحمي فيلك وحصانك لتتفرغ بعدها لهجوم جناح الملك بـ f4 بأمان تام.',
          en: 'a4 (green arrow) is textbook grandmaster prophylaxis: it shuts down ...b5 before Black can launch queenside counterplay, preparing f4 under total control.',
        },
        altMoveComparison: {
          ar: 'النقلة البديلة f4 (السهم الأزرق) تبدأ الهجوم في جناح الملك بسرعة، لكنها تسمح للأسود بالرد النشط 1...b5 مع احتكاك قوي في الجناح المقابل.',
          en: 'Alternative f4 (blue arrow) starts a kingside push right away, yet allows Black immediate queenside counterplay with 1...b5.',
        },
        mistakeWarning: {
          ar: 'التمركز البطيء مثل Qd3 لا يخلق تهديداً حقيقياً ويترك للأسود حرية أخذ المساحة بـ b5.',
          en: 'Slow moves like Qd3 let Black grab easy queenside space with 1...b5.',
        },
        practicalTakeaway: {
          ar: 'قبل إطلاق هجومك، اسأل دوماً: ما النقلة التي يتمنى خصمي تنفيذها الآن؟ ثم امنعها إذا أمكن.',
          en: 'Before launching your own attack, always ask what counter-break your opponent wants next.',
        },
      },
      {
        id: 's3_pawn_break',
        stageId: 'stage-5',
        orderInStage: 3,
        level: 'tactical',
        fen: 'r2q1rk1/pp1nbppp/2p1pn2/3p4/1P1P4/P1NBPN2/2Q2PPP/1R3RK1 w - - 0 13',
        orientation: 'white',
        bestMoveUci: 'b4b5',
        bestMoveSan: 'b5',
        altMoveUci: 'f3e5',
        altMoveSan: 'Ne5',
        mistakeUci: 'd3h7',
        mistakeSan: 'Bxh7+',
        followUpLine: '1. b5 cxb5 2. Nxb5 a6 3. Nc3',
        title: {
          ar: 'هجوم الأقلية وكسر هيكل بيادق الخصم',
          en: 'Minority Attack Pawn Break',
        },
        conceptTag: {
          ar: 'تكسير استراتيجي',
          en: 'Minority Attack',
        },
        corePrinciple: {
          ar: 'أقلية بيادق مدعومة بقلعة تضرب سلسلة بيادق الخصم فتُنتج إما بيدقاً متأخراً أو بيدقاً معزولاً يُهاجم طوال النهاية.',
          en: 'Pushing fewer pawns supported by Rooks into an opponent’s pawn chain creates permanent backward or isolated pawn targets.',
        },
        objective: {
          ar: 'القلعة في b1 والبيدق في b4 جاهزان للاصطدام بسلسلة بيادق الأسود في جناح الوزير لصناعة ضعف دائم.',
          en: 'Your Rook on b1 and pawn on b4 are lined up for the classic Carlsbad queenside break. Execute the key move.',
        },
        thinkingChecklist: {
          ar: [
            'تأكد لماذا لا تصلح Bxh7+ هنا: لأن الحصان الأسود في f6 يحمي h7 ويأسر فيلك مجاناً.',
            'افحص وضع البيادق: الأسود لديه c6 وd5، وأنت تملك a3 وb4 ومدفعية b1.',
            'دفع b5 يكسر البيدق c6 ويترك للأسود إما بيدقاً متأخراً في c6 أو بيدقاً معزولاً في d5.',
          ],
          en: [
            'Notice Bxh7+? fails immediately because Nf6 guards h7 and wins your bishop.',
            'Compare the pawn structure: White’s b4 push hits c6 directly with Rb1 backing it up.',
            'Playing b5 creates a permanent structural weakness on c6 or d5.',
          ],
        },
        bestMoveExplanation: {
          ar: 'النقلة المثالية هي b5 (السهم الأخضر): جوهر هجوم الأقلية الاستراتيجي! تصطدم بالبيدق c6، فإذا بادل الأسود cxb5 تبقى c6 مفتوحة أمام القلعة، وإذا لم يبادل تأخذ bxc6 لتترك للأسود بيدقاً ضعيفاً معزولاً طوال المباراة.',
          en: 'b5 (green arrow) executes the classic minority attack: crashing into c6 to open the b-file and leave Black with a chronic backward or isolated pawn weakness.',
        },
        altMoveComparison: {
          ar: 'النقلة البديلة Ne5 (السهم الأزرق) تمركز نشط وقوي للحصان في الوسط، لكنها تؤجل الضغط الهيكلي الحقيقي في جناح الوزير.',
          en: 'Alternative Ne5 (blue arrow) centralizes well, yet delays the thematic queenside structural attack.',
        },
        mistakeWarning: {
          ar: 'انتبه دائماً للقطع المدافعة: التسرع بـ Bxh7+ يخسر فيلاً كاملاً أمام Nxh7.',
          en: 'Always verify defenders before sacrificing: Bxh7+ simply drops a full piece to Nxh7.',
        },
        practicalTakeaway: {
          ar: 'في هيكل كارلسباد، خطتك الاستراتيجية الثابتة هي تجهيز a3 و Rb1 ثم دفع b4–b5.',
          en: 'In Carlsbad pawn structures, your long-term strategic plan is preparing Rb1 and advancing b4–b5.',
        },
      },
      {
        id: 's5_bad_bishop',
        stageId: 'stage-5',
        orderInStage: 4,
        level: 'tactical',
        fen: 'r2q1rk1/pp1nbppp/2p1pn2/3p4/2PP4/1P2PN2/P4PPP/RNBQ1RK1 w - - 0 9',
        orientation: 'white',
        bestMoveUci: 'c1a3',
        bestMoveSan: 'Ba3',
        altMoveUci: 'b1c3',
        altMoveSan: 'Nc3',
        mistakeUci: 'c4d5',
        mistakeSan: 'cxd5',
        followUpLine: '1. Ba3 Bxa3 2. Nxa3',
        title: {
          ar: 'تبديل الفيل السيئ بالفيل الجيد للخصم',
          en: 'Trading the Bad Bishop for the Good One',
        },
        conceptTag: {
          ar: 'تبادل استراتيجي ذكي',
          en: 'Bad Bishop Trade',
        },
        corePrinciple: {
          ar: 'عندما تُحبس قطعتك خلف بيادقك على نفس لونها، اعرض استبدالها بأقوى قطعة مشابهة لدى الخصم.',
          en: 'When your bishop is hemmed in behind your own pawns of the same color, offer to trade it for the opponent’s active bishop.',
        },
        objective: {
          ar: 'في هذا الهيكل من جامبيت الوزير، بيدقا d4 و e3 يحبسان فيلك c1 الأسود المربعات. كيف تتخلص منه بربح استراتيجي؟',
          en: 'Your pawns on d4 and e3 restrict your dark-squared Bc1. Upgrade your position with a classic strategic exchange.',
        },
        thinkingChecklist: {
          ar: [
            'لاحظ أن البيادق الثابتة على d4 و e3 تجعل Bc1 سيئاً بينما فيل الأسود e7 يراقب المربعات السوداء جيداً.',
            'أخذ cxd5 يحرر فيل الأسود c8 بعد 1...exd5 دون أن يحل مشكلة فيلك c1.',
            'بعد 1. Ba3! إما يبادل الأسود Bxa3 فتطور حصانك Nxa3 وإما يتراجع لتسيطر على الوتر a3–f8.',
          ],
          en: [
            'White’s pawns sit on dark squares (d4, e3), leaving Bc1 passive while Black’s Be7 is useful.',
            'Capturing cxd5? resolves tension early and unlocks Black’s c8-bishop after 1...exd5.',
            '1. Ba3! forces the trade of White’s worst piece for Black’s strong Be7 or grabs the a3–f8 diagonal.',
          ],
        },
        bestMoveExplanation: {
          ar: 'النقلة المثالية هي Ba3 (السهم الأخضر): مناورة استراتيجية رفيعة! بما أن بيدقي d4 و e3 يغلقان الوتر أمام الفيل c1، يُرغم الفيل عبر Ba3 على مبادلة الفيل النشط للأسود e7، مما يمنح الأبيض سيطرة ناعمة على المربعات السوداء وحصاناً حراً في a3 ثم c2/b1.',
          en: 'Ba3 (green arrow) is a textbook positional maneuver: White trades off his hemmed-in dark-squared bishop for Black’s healthy Be7, improving piece quality immediately.',
        },
        altMoveComparison: {
          ar: 'النقلة البديلة Nc3 (السهم الأزرق) انتشار طبيعي وسليم، لكنها تسمح للأسود بتبديل الأوضاع أو إبعاد التبادل بـ Re8.',
          en: 'Alternative Nc3 (blue arrow) develops cleanly, yet gives Black time to avoid the favorable bishop trade.',
        },
        mistakeWarning: {
          ar: 'فك التوتر بـ cxd5 خطأ موضعي شائع يفتح الطريق لفيل الأسود المحبوس c8 بعد exd5.',
          en: 'Releasing central tension with cxd5? activates Black’s blocked light-squared bishop via 1...exd5.',
        },
        practicalTakeaway: {
          ar: 'البيادق التي تحدد قيمة الفيل: إذا وُضعت بيادقك على لون فيلك، ابحث عن مربع Ba3 أو Bf4 لاستبداله.',
          en: 'When your central pawns stand on your bishop’s color, look for Ba3/Ba6 or Bf4/Bg5 to trade it off.',
        },
      },
      {
        id: 's5_seventh_rank',
        stageId: 'stage-5',
        orderInStage: 5,
        level: 'mastery',
        fen: '3r2k1/p4ppp/1p6/3p4/3P4/8/PP3PPP/2R3K1 w - - 0 24',
        orientation: 'white',
        bestMoveUci: 'c1c7',
        bestMoveSan: 'Rc7',
        altMoveUci: 'g1f1',
        altMoveSan: 'Kf1',
        mistakeUci: 'b2b4',
        mistakeSan: 'b4',
        followUpLine: '1. Rc7 a5 2. Kf1',
        title: {
          ar: 'السيطرة على العمود المفتوح وغزو الصف السابع',
          en: 'Open File Control & 7th-Rank Invasion',
        },
        conceptTag: {
          ar: 'الصف السابع',
          en: '7th Rank Invasion',
        },
        corePrinciple: {
          ar: 'من يمتلك العمود المفتوح الوحيد يجب أن يغزو به الصف السابع فوراً ليشل بيادق الخصم ويحبس ملكه في الصف الثامن.',
          en: 'When you own the only open file, penetrate immediately to the 7th rank to tie down enemy pawns and trap the King.',
        },
        objective: {
          ar: 'عمود c هو العمود المفتوح الوحيد، وقلعة الأسود في d8 قد تتحداه بـ Rc8. ما النقلة التي تحسم الصراع على العمود؟',
          en: 'The c-file is the sole open file and Rd8 threatens ...Rc8. Seize full control before Black contests it.',
        },
        thinkingChecklist: {
          ar: [
            'تأكد من خطة الخصم: إذا لعبت نقلة بطيئة مثل b4 أو حتى Kf1، يلعب الأسود Rc8 ويطرد احتكارك للعمود.',
            'بالمقابل، القفز مباشرة إلى Rc7 يغلق c8 ويهاجم بيدق a7 ويشل حركة القلعة السوداء في الدفاع.',
            'تحافظ Rc7 على حبس الملك الأسود في الصف الثامن لتعبر أنت بملكك إلى الوسط براحة.',
          ],
          en: [
            'Spot Black’s plan: after b4 or Kf1, Black immediately plays ...Rc8 to neutralize the open c-file.',
            'Playing 1. Rc7! seizes the 7th rank first, stops ...Rc8, and attacks a7.',
            'With Black’s Rook tied down to a7 and the 8th rank cut off, your King marches forward effortlessly.',
          ],
        },
        bestMoveExplanation: {
          ar: 'النقلة المثالية هي Rc7 (السهم الأخضر): احتلال حاسم للصف السابع! تمنع الأسود من تحدي العمود بـ Rc8، وتضرب a7، وتحاصر الملك الأسود في الصف الأخير بحيث تصبح القلعة البيضاء تساوي ثروة استراتيجية كاملة.',
          en: 'Rc7 (green arrow) invades the 7th rank with maximum impact, preventing ...Rc8, targeting a7, and cutting off the enemy King.',
        },
        altMoveComparison: {
          ar: 'النقلة البديلة Kf1 (السهم الأزرق) خطوة سليمة لتحسين الملك في النهاية، لكنها تسمح للأسود بمنازعتك على العمود عبر Rc8.',
          en: 'Alternative Kf1 (blue arrow) centralizes the King well, yet allows Black to challenge the file via ...Rc8.',
        },
        mistakeWarning: {
          ar: 'دفع b4 يُضعف البيدق c3/المساحة ويسمح مباشرة بـ Rc8 فيفقد الأبيض ميزة العمود المفتوح.',
          en: 'Pushing b4 weakens queenside squares and yields the open file to 1...Rc8.',
        },
        practicalTakeaway: {
          ar: 'لا تُعِر العمود المفتوح لخصمك ثانية واحدة — انزل بالقلعة إلى الصف السابع فور فتح الطريق.',
          en: 'Never surrender an uncontested open file — invade the 7th rank before the opponent can oppose rooks.',
        },
      },
    ],
  },
  {
    id: 'stage-6',
    stageNumber: 6,
    categoryLabel: {
      ar: 'الهجوم والدفاع والتبادل',
      en: 'Attack, Defense & Trades',
    },
    title: {
      ar: 'المرحلة ٦: خطط الهجوم والدفاع وإدارة التبادل',
      en: 'Stage 6: Attack Races, Active Defense & Exchanges',
    },
    subtitle: {
      ar: 'عاصفة التبييت المعاكس، تضحية الجودة الموضعية، الدفاع النشط، التبسيط عند التفوق، ورفض التبادل الضار',
      en: 'Opposite-side pawn storms, positional exchange sacrifices, active rook defense, simplifying ahead, and dynamic flank breaks',
    },
    methodologyTitle: {
      ar: 'منهجية المرحلة السادسة: إدارة المعركة والدفاع والتبديلات',
      en: 'Stage 6 Method: Managing Attacks, Active Defense & Exchanges',
    },
    methodologySummary: {
      ar: 'القوة العملية في منتصف اللعب تعتمد على معرفة متى تهاجم بلا تردد (في التبييت المعاكس)، ومتى تدافع بالهجوم المضاد بدل السلبية، ومتى تسعى لتبادل القطع الكبيرة لحسم تفوقك المادي، أو ترفض التبادل لتفتح خطوطاً بهجومك.',
      en: 'Practical mastery means knowing when to race with pawns in opposite-side castling, when to sacrifice an exchange for structural destruction, when active rook counterplay beats passive defense, and when to trade down or keep pieces on.',
    },
    ruleChecklist: {
      ar: [
        '١. في التبييت المتعاكس: انطلق بعاصفة البيادق فوراً نحو ملك الخصم فالسرعة أهم من الأمان المبالغ فيه.',
        '٢. تضحية الجودة الموضعية (...Rxc3) تدمر غطاء الملك وتقتنص البيادق الوسطية والمربعات السوداء.',
        '٣. قلعة الدفاع يجب أن تكون نشطة وتهاجم بيادق الخصم لا أن تنكمش في مربع سلبي.',
        '٤. إذا كنت متقدماً مادياً بادل القلاع والوزراء لتقتل اللعب المضاد، واذا كنت تهاجم فافتح الخطوط.',
      ],
      en: [
        '1. In opposite-side castling, launch your pawn storm first — speed decides the race.',
        '2. Thematic exchange sacrifices (...Rxc3) shatter the enemy King’s shelter for lasting dark-square play.',
        '3. Choose active rook counterattack over passive defense along the back rank.',
        '4. Trade heavy pieces when ahead in material; keep pieces on and push flank breaks when attacking.',
      ],
    },
    lessons: [
      {
        id: 's6_opposite_storm',
        stageId: 'stage-6',
        orderInStage: 1,
        level: 'foundation',
        fen: 'r2q1rk1/pp1nbppp/3p1n2/2p1p3/4P3/2NPBP2/PPPQ2PP/2KR1B1R w - - 0 10',
        orientation: 'white',
        bestMoveUci: 'g2g4',
        bestMoveSan: 'g4',
        altMoveUci: 'c1b1',
        altMoveSan: 'Kb1',
        mistakeUci: 'f3f4',
        mistakeSan: 'f4',
        followUpLine: '1. g4 Nb6 2. g5 Nfd7',
        title: {
          ar: 'عاصفة البيادق في التبييت المتعاكس',
          en: 'Opposite-Side Castling Pawn Storm',
        },
        conceptTag: {
          ar: 'سباق التبييت المتعاكس',
          en: 'Opposite-Side Storm',
        },
        corePrinciple: {
          ar: 'عندما يبيّت كل ملك في جهة مختلفة، يتحول اللعب إلى سباق سرعة: افتح خطوط القلاع على ملك خصمك بعاصفة البيادق.',
          en: 'With Kings on opposite wings, the game becomes a race: push flank pawns fast to pry open files onto the enemy King.',
        },
        objective: {
          ar: 'ملكت التبييت الطويل O-O-O بينما بيّت الأسود O-O. أطلق الهجوم الساحق على جناح الملك فوراً.',
          en: 'You castled queenside while Black castled kingside. Launch the classic kingside pawn storm.',
        },
        thinkingChecklist: {
          ar: [
            'لاحظ f3 يدعم e4 ويمهّد لتقدم البيدق g2 نحو g4–g5 لكسر مربع الحصان f6.',
            'تجنب f4 لأنها تفتح الوسط وتعرض الفيل e3 لهجوم الحصان بعد Ng4!',
            'بينما تحمي Kb1 الملك ببطء، تنطلق g4 فوراً لمهاجمة غطاء الملك الأسود بالسرعة القصوى.',
          ],
          en: [
            'White already played f3 specifically to guard e4 and support the pawn advance g4–g5.',
            'Avoid 1. f4? which exposes Be3 to 1...Ng4 and weakens e4.',
            '1. g4! starts the pawn storm immediately, threatening g5 and h4 to rip open the kingside.',
          ],
        },
        bestMoveExplanation: {
          ar: 'النقلة المثالية هي g4 (السهم الأخضر): بداية عاصفة البيادق الكلاسيكية في التبييت المتعاكس! تهدف إلى دفع g5 ثم h4–h5 لفتح عمودي g و h مباشرة أمام القلعة h1 نحو ملك الأسود.',
          en: 'g4 (green arrow) initiates the opposite-side castling storm, aiming for g5 and h4–h5 to tear open the g- and h-files.',
        },
        altMoveComparison: {
          ar: 'النقلة البديلة Kb1 (السهم الأزرق) نقلة احترازية مفيدة للملك على المدى البعيد، لكنها تخسر نقلة في سباق الهجوم.',
          en: 'Alternative Kb1 (blue arrow) tucks the King away safely, yet sacrifices a crucial tempo in the pawn race.',
        },
        mistakeWarning: {
          ar: 'دفع f4 يكسر حماية e4 ويفتح الطريق أمام Ng4 لمضايقة فيلك في e3 فوراً.',
          en: 'Pushing f4 weakens e4 and allows Black immediate counterplay with 1...Ng4 hitting Be3.',
        },
        practicalTakeaway: {
          ar: 'في التبييت المتعاكس: انطلق ببيدق g و h معاً لفتح خطوط القلعة، ولا تفتح المركز على ملكك دون داعٍ.',
          en: 'In opposite-side castling, push your wing pawns aggressively toward the enemy King while keeping the center stable.',
        },
      },
      {
        id: 's6_active_defense',
        stageId: 'stage-6',
        orderInStage: 2,
        level: 'foundation',
        fen: '6k1/pp3pp1/7p/8/8/6P1/PPr2P1P/3R2K1 w - - 0 24',
        orientation: 'white',
        bestMoveUci: 'd1d7',
        bestMoveSan: 'Rd7',
        altMoveUci: 'd1d8',
        altMoveSan: 'Rd8+',
        mistakeUci: 'd1b1',
        mistakeSan: 'Rb1',
        followUpLine: '1. Rd7 Rxb2 2. Rxb7',
        title: {
          ar: 'القاعدة الذهبية: الدفاع النشط بالقلعة بدل الدفاع السلبي',
          en: 'Active Counterattack Beats Passive Rook Defense',
        },
        conceptTag: {
          ar: 'دفاع نشط',
          en: 'Active Rook Defense',
        },
        corePrinciple: {
          ar: 'القلاع تموت من الدفاع السلبي في الصف الأول! عند تهديد أحد بيادقك، هاجم بيادق الخصم على الصف السابع.',
          en: 'Rooks are miserable passive defenders; when a flank pawn is attacked, counterattack the opponent’s 7th rank instead.',
        },
        objective: {
          ar: 'قلعة الأسود في c2 تهاجم بيدق b2. هل تحبِس قلعتك في b1 أم تفرض هجوماً مضاداً على الصف السابع؟',
          en: 'Black’s Rc2 attacks your b2 pawn. Choose between passive defense and active 7th-rank counterplay.',
        },
        thinkingChecklist: {
          ar: [
            'تجنب تماماً 1. Rb1؟ لأنها تسجن قلعتك في مربع ميت طوال النهاية بينما يتقدم ملك الأسود وبيادقه.',
            'انتبه للفارق الدقيق بين Rd8+ و Rd7: الكش Rd8+ يدفع ملك الأسود مجاناً إلى h7 ليقترب من الوسط!',
            'أما 1. Rd7! فتضغط فوراً على b7 و f7 معاً وتُبقي الملك الأسود محاصراً في g8!',
          ],
          en: [
            'Reject 1. Rb1? completely — tying your Rook passively to b2 invites a slow positional bind.',
            'Notice the fine difference between Rd8+ and Rd7: checking lets Black’s King step actively toward h7–g6.',
            '1. Rd7! hits b7 and f7 simultaneously while keeping Black’s King cut off on g8.',
          ],
        },
        bestMoveExplanation: {
          ar: 'النقلة المثالية هي Rd7 (السهم الأخضر): أرقى مبادئ نهايات القلاع! تتجاهل حماية b2 السلبية وتغزو الصف السابع لضرب b7 و f7 معاً؛ فإذا أخذ الأسود 1...Rxb2 تلتقط 2. Rxb7 مع تفوق واضح في نشاط القلعة.',
          en: 'Rd7 (green arrow) counterattacks b7 and f7 actively. After 1...Rxb2, 2. Rxb7 keeps White’s Rook active and leaves Black’s King trapped on the 8th rank.',
        },
        altMoveComparison: {
          ar: 'النقلة البديلة Rd8+ (السهم الأزرق) تصل إلى الصف السابع لاحقاً لكنها تمنح الأسود تيمبو مجانياً لتقريب ملكه نحو h7–g6.',
          en: 'Alternative Rd8+ (blue arrow) still leads to Rd7, yet helps Black bring his King closer via 1...Kh7.',
        },
        mistakeWarning: {
          ar: 'الدفاع السلبي بـ Rb1 خطيئة استراتيجية في نهايات القلاع لأنها تُلغي نشاط أقوى قطعة لديك.',
          en: 'Passive defense with Rb1 paralyzes your Rook and hands all endgame initiative to Black.',
        },
        practicalTakeaway: {
          ar: 'في نهايات القلاع، نشاط القلعة يساوي بيدقاً كاملاً: لا تحبس قلعتك للدفاع عن بيدق جناح.',
          en: 'In rook endgames, rook activity is worth at least a pawn — counterattack instead of babysitting a pawn.',
        },
      },
      {
        id: 's6_simplify_ahead',
        stageId: 'stage-6',
        orderInStage: 3,
        level: 'foundation',
        fen: '3qr1k1/pp3ppp/8/3p4/3P4/8/PP1B1PPP/3QR1K1 w - - 0 24',
        orientation: 'white',
        bestMoveUci: 'e1e8',
        bestMoveSan: 'Rxe8+',
        altMoveUci: 'd1b3',
        altMoveSan: 'Qb3',
        mistakeUci: 'd2g5',
        mistakeSan: 'Bg5',
        followUpLine: '1. Rxe8+ Qxe8 2. Qb3',
        title: {
          ar: 'التبسيط الذكي عند التقدم المادي',
          en: 'Simplifying Safely When Up Material',
        },
        conceptTag: {
          ar: 'تبسيط للتفوق',
          en: 'Simplification',
        },
        corePrinciple: {
          ar: 'عندما تتقدم بقطعة كاملة، مبادلة القلاع على العمود المفتوح تقتل فرص الخصم التكتيكية وتقربك من الفوز البسيط.',
          en: 'When ahead a full piece, trade heavy pieces on open files to eliminate counterplay and convert cleanly.',
        },
        objective: {
          ar: 'أنت متفوق بفيل كامل (d2)، ولكن القلعة السوداء على e8 نشطة. جد التبادل الآمن دون الوقوع في خدعة تكتيكية.',
          en: 'You are up a full Bishop (d2), but Black’s Re8 controls the file. Simplify cleanly without blundering.',
        },
        thinkingChecklist: {
          ar: [
            'انتبه للفخ الخفي خلف Bg5؟؟ لأنها تترك القلعة e1 مثقلة فيسقط الوزير بعد 1...Rxe1+ 2. Qxe1 Qxg5 فتخسر فيلك!',
            'بيدق b7 و d5 يمكن استهدافهما، لكن وجود قلعتين متقابلتين يخلق فرصاً عكسية.',
            'بالمقابل 1. Rxe8+ Qxe8 تبدّل القلعة بكش، لتتحول إلى نهاية بوزير وفيل ضد وزير بلا أي خطر!',
          ],
          en: [
            'Spot the trap behind 1. Bg5??: Black plays 1...Rxe1+ 2. Qxe1 Qxg5 and wins your extra Bishop!',
            'Leaving rooks on with Qb3 preserves your edge yet lets Black seek back-rank tactics.',
            '1. Rxe8+! forces 1...Qxe8, removing Black’s active rook and leaving an effortless extra-piece win.',
          ],
        },
        bestMoveExplanation: {
          ar: 'النقلة المثالية هي Rxe8+ (السهم الأخضر): تبسيط نموذجياً للتقدم المادي! تتخلص من آخر قلعة نشطة للأسود بكش إجباري، وبعد 1...Qxe8 يتفرغ الأبيض بـ 2. Qb3 أو Bc3 لتحويل تفوق الفيل إلى فوز سهل خالٍ من المخاطر.',
          en: 'Rxe8+ (green arrow) is textbook conversion: trading off Black’s active Rook with check removes counterplay and leaves White up a clean Bishop.',
        },
        altMoveComparison: {
          ar: 'النقلة البديلة Qb3 (السهم الأزرق) تهاجم b7 و d5 بنشاط لكنها تُبقي القلاع على الرقعة وتمنح الأسود فرصة تشويش على عمود e.',
          en: 'Alternative Qb3 (blue arrow) creates pawn pressure, yet leaves Black’s Rook active along the e-file.',
        },
        mistakeWarning: {
          ar: 'الهجوم المبهرج بـ Bg5 خطأ فادح يغفل عن كش الصف الأخير 1...Rxe1+ 2. Qxe1 Qxg5 ويُفقدك الفيل الإضافي!',
          en: 'Do not jump Bg5?? — 1...Rxe1+ 2. Qxe1 Qxg5 drops your extra Bishop immediately.',
        },
        practicalTakeaway: {
          ar: 'إذا كنت متفوقاً بقطعة كاملة، ابحث عن التبادلات الإجبارية للقطع الثقيلة لا عن التكتيكات المعقدة.',
          en: 'When ahead a piece, seek forcing trades of heavy pieces to strip away your opponent’s tactical hopes.',
        },
      },
      {
        id: 's6_exchange_sac',
        stageId: 'stage-6',
        orderInStage: 4,
        level: 'tactical',
        fen: '2r2rk1/1p2bppp/p2ppn2/q7/4P3/2NB1P2/PPP1QBPP/2KR3R b - - 0 13',
        orientation: 'black',
        bestMoveUci: 'c8c3',
        bestMoveSan: 'Rxc3',
        altMoveUci: 'd6d5',
        altMoveSan: 'd5',
        mistakeUci: 'f6e4',
        mistakeSan: 'Nxe4',
        followUpLine: '1... Rxc3 2. bxc3 Qxa2',
        title: {
          ar: 'تضحية الجودة الصقلية لتحطيم غطاء الملك (...Rxc3)',
          en: 'The Classic Sicilian Exchange Sacrifice (...Rxc3!)',
        },
        conceptTag: {
          ar: 'تضحية الجودة الموضعية',
          en: 'Exchange Sacrifice',
        },
        corePrinciple: {
          ar: 'خسارة نقطتين ماديتين (قلعة مقابل حصان) قد تمنحك فوزاً ساحقاً إذا دمرت درع الملك وكسبت بيدقاً ومربعات داكنة دائمة.',
          en: 'Giving up the exchange (Rook for Knight) is crushing when it shatters the enemy King’s pawn shelter and wins pawns on weak squares.',
        },
        objective: {
          ar: 'ملك الأبيض في c1 ووزيره في e2 لا يدافع عن c3 إلا البيدق b2. فجّر جناح الوزير الأبيض بأشهر تضحية في الصقلي.',
          en: 'White’s King sits on c1 and only the b2 pawn can recapture on c3. Unleash the signature Sicilian exchange sacrifice.',
        },
        thinkingChecklist: {
          ar: [
            'تحقّق أولاً لماذا تفشل ...Nxe4: لأن بيدق f3 أو الفيل d3 يلتهم الحصان ببساطة.',
            'دفع ...d5 نقلة مركزية سليمة، لكنها تترك غطاء الملك في a2–b2–c3 سليماً تماماً.',
            'بالمقابل، 1...Rxc3! 2. bxc3 Qxa2 تحطم قلعة الملك الأبيض وتفتح خطوطاً مميتة عبر a1 و Qa3+.',
          ],
          en: [
            'Reject 1...Nxe4?? immediately because White simply recaptures with fxe4 or Bxe4.',
            '1...d5 is sound central counterplay, yet leaves White’s queenside pawn shelter intact.',
            '1...Rxc3! 2. bxc3 Qxa2 destroys the pawn shield around Kc1 with crushing threats of ...Qa3+ and ...d5.',
          ],
        },
        bestMoveExplanation: {
          ar: 'النقلة المثالية هي Rxc3 (السهم الأخضر): تضحية الجودة الأشهر في الدفاع الصقلي! بعد 2. bxc3 الإجبارية ينقضّ الوزير 2...Qxa2 محطّماً آخر دفاع أمام الملك الأبيض ومستعيداً البيدق مع تهديدات فورية عبر Qa1+ و d5 و Be6.',
          en: 'Rxc3 (green arrow) is the hallmark Sicilian positional exchange sacrifice. After 2. bxc3, 2...Qxa2 leaves Kc1 completely exposed with massive compensation.',
        },
        altMoveComparison: {
          ar: 'النقلة البديلة d5 (السهم الأزرق) تحاول فتح الوسط بكسر تقليدي جيد، لكنها أبطأ من تمزيق غطاء الملك مباشرة عبر c3.',
          en: 'Alternative d5 (blue arrow) breaks in the center cleanly, yet lacks the devastating punch of ...Rxc3.',
        },
        mistakeWarning: {
          ar: 'تجنب التضحية الوهمية Nxe4 لأنها تمنح الأبيض قطعة مجانية بعد fxe4.',
          en: 'Avoid 1...Nxe4?? — it simply loses a full Knight to 2. fxe4.',
        },
        practicalTakeaway: {
          ar: 'إذا بيّت الخصم طويلاً وحمى حصان c3 بالبيدق b2 فقط، اجعل ...Rxc3 خيارك الأول للمعاينة.',
          en: 'Against white queenside castling in the Sicilian, always check whether ...Rxc3 rips open the King’s fortress.',
        },
      },
      {
        id: 's6_refuse_trade',
        stageId: 'stage-6',
        orderInStage: 5,
        level: 'mastery',
        fen: 'r2q1rk1/pp1nbppp/3p4/2pPp3/4P3/2P2N2/PPB2PPP/R1BQ1RK1 b - - 0 12',
        orientation: 'black',
        bestMoveUci: 'f7f5',
        bestMoveSan: 'f5',
        altMoveUci: 'e7g5',
        altMoveSan: 'Bg5',
        mistakeUci: 'f7f6',
        mistakeSan: 'f6',
        followUpLine: '1... f5 2. exf5 Nf6',
        title: {
          ar: 'رفض التبادل السلبي وشن الهجوم المعاكس على الجناح (...f5!)',
          en: 'Dynamic Flank Counter-Break Over Passive Trading',
        },
        conceptTag: {
          ar: 'توقيت الهجوم الجانبي',
          en: 'King’s Indian Break',
        },
        corePrinciple: {
          ar: 'عندما يُغلق المركز وتتجه سلسلة بيادقك نحو جناح الملك، لا تضِع وقتاً في تبادل القطع — فجّر البيدق ...f5 لفتح عمود f.',
          en: 'In closed centers pointing toward the kingside, launch the thematic flank break (...f5) instead of trading pieces meekly.',
        },
        objective: {
          ar: 'سلسلة بيادق الأسود تشير نحو جناح الملك والمركز مغلق. ما النقلة الاستراتيجية الحاسمة لصناعة مبادرة حقيقية؟',
          en: 'The center is locked and your pawn chain points toward White’s King. Find the thematic break to ignite counterplay.',
        },
        thinkingChecklist: {
          ar: [
            'تذكر القاعدة: هاجم في الجهة التي تشير إليها سلسلة بيادقك (سلسلة e5–d6 تشير نحو جناح الملك).',
            'تبديل الفيلين عبر Bg5 يخفف الزحام قليلاً لكنه يريح الأبيض من الضغط الهجومي ويهدر القوة المهاجمة.',
            'دفع 1...f5! يفتح عمود القلعة f8 أو يسمح بتقدم ...f4، ويعيد النشاط فوراً للأسود.',
          ],
          en: [
            'Recall the chain rule: attack on the side your pawn chain points toward (White’s f-side).',
            'Playing 1...Bg5 trades off Black’s bishop for free, relieving White of kingside pressure.',
            '1...f5! strikes e4 directly, opening the f-file for Rf8 or pushing ...f4 with dynamic counterplay.',
          ],
        },
        bestMoveExplanation: {
          ar: 'النقلة المثالية هي f5 (السهم الأخضر): شريان الحياة في دفاع الهندي الملكي! تضرب البيدق e4 مباشرة؛ فإن أخذ 2. exf5 يتحرر حصان d7 نحو f6 وتفتح القلعة عمود f، وإن لم يأخذ يتقدم الأسود بـ f4 نحو عاصفة بيادق على ملك الأبيض.',
          en: 'f5 (green arrow) is the signature King’s Indian break: it undermines e4, frees Nf6/Rf8 after 2. exf5, or sets up ...f4 to storm White’s King.',
        },
        altMoveComparison: {
          ar: 'النقلة البديلة Bg5 (السهم الأزرق) تعالج مشكلة الفيل السيئ، لكنها تخفف الضغط وتتنازل عن ديناميكية الهجوم في جناح الملك.',
          en: 'Alternative Bg5 (blue arrow) resolves the dark-squared bishop peacefully, yet gives up Black’s kingside initiative.',
        },
        mistakeWarning: {
          ar: 'دفع f6 نقلة خانقة تسد طريق قلعتك f8 وحصانك نحو f6 وتترك الأبيض يحاصر جناح الوزير بلا مقاومة.',
          en: 'Playing 1...f6 clogs your own f-file and traps your minor pieces passively.',
        },
        practicalTakeaway: {
          ar: 'انظر لاتجاه سهم سلسلة بيادقك في الوسط: هناك تقع المعركة التي يجب أن تدفع فيها البيدق المفتاحي.',
          en: 'Follow the arrow formed by your central pawns — that flank is where you must break with pawns.',
        },
      },
    ],
  },
  {
    id: 'stage-7',
    stageNumber: 7,
    categoryLabel: {
      ar: 'دقة النهايات',
      en: 'Endgame Precision',
    },
    title: {
      ar: 'المرحلة ٧: دقة النهايات العملية',
      en: 'Stage 7: Practical Endgame Mastery',
    },
    subtitle: {
      ar: 'اختراق البيادق، قاعدة تاراش، النقلة الصامتة، التقابل المباشر، وجسر لوتشينا',
      en: 'Pawn breakthroughs, Tarrasch rule, quiet mating moves, king opposition, and the Lucena bridge',
    },
    methodologyTitle: {
      ar: 'منهجية المرحلة السابعة: القواعد الحديدية في النهايات',
      en: 'Stage 7 Method: Concrete Endgame Techniques',
    },
    methodologySummary: {
      ar: 'النهايات تفوز بالمعرفة الدقيقة لا بالحدس التقريبي: تعلّم متى تضحي ببيدق وسط لصنع بيدق سالك لا يُلحق، لماذا تقف القلعة خلف البيدق السالك، كيف تفوز بالمربعات الحاسمة بالتقابل المباشر، وكيف تبني جسر لوتشينا أمام القلعة المدافعة.',
      en: 'Endgames reward exact technique: calculate 3-vs-3 breakthroughs concretely, keep Rooks behind passed pawns (Tarrasch), win key squares via King Opposition, find quiet mating nets, and build the Lucena Bridge to force promotion.',
    },
    ruleChecklist: {
      ar: [
        '١. في سباقات البيادق ٣ ضد ٣، تضحية البيدق الأوسط g6 تصنع سالكاً إجبارياً.',
        '٢. قاعدة تاراش: القلعة خلف البيدق السالك تتزايد قوتها مع كل خطوة نحو الترقية.',
        '٣. التقابل المباشر (Opposition): ضع ملكك أمام الملك الخصم بفاصل مربع واحد لتحجز المربعات الأمامية.',
        '٤. موضع لوتشينا: ابنِ الجسر على الصف الرابع (Re4) لصد كشّات قلعة الخصم وإنجاح الترقية.',
      ],
      en: [
        '1. In 3-vs-3 races, sacrifice the center pawn first to unleash an unstoppable wing passer.',
        '2. Tarrasch Rule: place Rooks behind passed pawns so activity grows as the pawn advances.',
        '3. Direct Opposition: stand face-to-face one square apart to seize the critical outflanking squares.',
        '4. Lucena Position: build the 4th-rank Rook bridge (Re4) to shield your King against endless checks.',
      ],
    },
    lessons: [
      {
        id: 's4_breakthrough',
        stageId: 'stage-7',
        orderInStage: 1,
        level: 'foundation',
        fen: '8/5ppp/k7/5PPP/8/6K1/8/8 w - - 0 1',
        orientation: 'white',
        bestMoveUci: 'g5g6',
        bestMoveSan: 'g6',
        altMoveUci: 'g3f4',
        altMoveSan: 'Kf4',
        mistakeUci: 'f5f6',
        mistakeSan: 'f6',
        followUpLine: '1. g6 hxg6 2. f6 gxf6 3. h6',
        title: {
          ar: 'الاختراق الخالد في نهايات البيادق (٣ ضد ٣)',
          en: 'The Classic 3-vs-3 Pawn Breakthrough',
        },
        conceptTag: {
          ar: 'اختراق بيادق',
          en: 'Pawn Breakthrough',
        },
        corePrinciple: {
          ar: 'عند تواجه ٣ بيادق متقدمة ضد ٣ بيادق، التضحية المزدوجة انطلاقاً من البيدق الأوسط تضمن ترقية أحد الجناحين.',
          en: 'In a 3-vs-3 breakthrough setup, sacrificing the middle pawn first guarantees one flank pawn will promote.',
        },
        objective: {
          ar: 'ملك الأسود بعيد في a6. أي نقلة تفتح الطريق نحو الترقية الإجبارية فوراً قبل أن يعود الملك الأسود؟',
          en: 'Black’s King is far away on a6. Calculate the only pawn sacrifice that guarantees an unstoppable promotion.',
        },
        thinkingChecklist: {
          ar: [
            'تحريك الملك Kf4 يضيع تمبو ثميناً فيلحق الملك الأسود عبر Kb6 ويفرض التعادل.',
            'تقديم f6 مباشرة يسمح للأسود بـ gxf6 ثم التراجع لوقف البيدق.',
            'جرب التضحية الوسطية g6!: إن أخذ fxg6 ترد بـ h6! ليترقى بيدق f، وإن أخذ hxg6 ترد بـ f6! ليترقى بيدق h.',
          ],
          en: [
            'Slowly walking with Kf4 lets Black rush back via Kb6 and hold a draw.',
            'Pushing 1. f6? allows 1...gxf6 and Black catches the survivors.',
            'Push 1. g6! in the middle: 1...fxg6 2. h6! promotes the f-pawn, and 1...hxg6 2. f6! promotes the h-pawn.',
          ],
        },
        bestMoveExplanation: {
          ar: 'النقلة المثالية هي g6 (السهم الأخضر): الاختراق الميكانيكي الأشهر في الشطرنج! إذا أخذ 1...hxg6 تدفع 2. f6! فيسابق البيدق h للترقية، وإذا أخذ 1...fxg6 تدفع 2. h6! ولا يستطيع الملك الأسود في a6 اللحاق بالبيدق أبداً.',
          en: 'g6 (green arrow) is the iconic breakthrough: after 1...hxg6 2. f6! (or 1...fxg6 2. h6!), one White pawn races to promotion long before Black’s King arrives from a6.',
        },
        altMoveComparison: {
          ar: 'النقلة البديلة Kf4 (السهم الأزرق) تبدو منطقية لتحسين الملك، لكنها تمنح ملك الأسود الوقت للعودة إلى مربع التربيع وتضيع الفوز.',
          en: 'Alternative Kf4 (blue arrow) loses crucial tempo, letting Black’s King return into the square of the pawns.',
        },
        mistakeWarning: {
          ar: 'دفع الجناح أولاً مثل f6 يمنح الأسود 1...gxf6 فيتحكم بالمربعات ويفشل الاختراق.',
          en: 'Pushing a flank pawn first with f6 fails to 1...gxf6, allowing Black to blockade.',
        },
        practicalTakeaway: {
          ar: 'احفظ قاعدة g6 ثم f6/h6: التضحية المزدوجة في منتصف سلسلة ٣ ضد ٣ سلاح حاسم في نهايات البيادق.',
          en: 'Memorize the 3-vs-3 formula: sacrifice the middle pawn (g6), then push the wing pawn on the opposite capture side.',
        },
      },
      {
        id: 's7_opposition',
        stageId: 'stage-7',
        orderInStage: 2,
        level: 'foundation',
        fen: '8/8/4k3/8/3K4/4P3/8/8 w - - 0 1',
        orientation: 'white',
        bestMoveUci: 'd4e4',
        bestMoveSan: 'Ke4',
        altMoveUci: 'e3e4',
        altMoveSan: 'e4',
        mistakeUci: 'd4c5',
        mistakeSan: 'Kc5',
        followUpLine: '1. Ke4 Kf6 2. Kd5 Ke7 3. Ke5',
        title: {
          ar: 'التقابل المباشر للملوك والاستيلاء على المربعات الحاسمة',
          en: 'Direct King Opposition in Pawn Endgames',
        },
        conceptTag: {
          ar: 'تقابل الملوك',
          en: 'King Opposition',
        },
        corePrinciple: {
          ar: 'اربح التقابل بوضع ملكك أمام الملك الخصم مباشرة (بفاصل مربع واحد)، ولا تدفع البيدق إلا حين يضمن التقابل تقدم ملكك.',
          en: 'Keep your King ahead of your pawn and seize direct opposition before pushing — premature pawn advances surrender the draw.',
        },
        objective: {
          ar: 'ملكك في d4 أمامه بيدق e3 والملك الأسود في e6. ما النقلة الوحيدة التي تفوز إجبارياً بالتقابل المباشر؟',
          en: 'Black’s Ke6 tries to blockade your e3 pawn. Find the single move that wins by taking direct opposition.',
        },
        thinkingChecklist: {
          ar: [
            'تجنب ترك البيدق مكشوفاً بـ Kc5؟؟ لأن الأسود يرد بـ Ke5 ويفوز ببيدقك أو يفرض التعادل فوراً!',
            'دفع 1. e4؟ مباشرة خطأ شائع يسمح للأسود بـ 1...Kd6 ثم أخذ التقابل وتطبيق التعادل النظري.',
            'أما 1. Ke4! فتأخذ التقابل المباشر، وبعد 1...Kf6 تدخل بـ 2. Kd5! نحو المربع الحاسم.',
          ],
          en: [
            'Avoid 1. Kc5?? because 1...Ke5 hits e3 and ruins White’s winning structure.',
            'Pushing 1. e4? prematurely allows 1...Kd6 where Black secures opposition and draws.',
            '1. Ke4! claims direct opposition: if 1...Kf6, 2. Kd5! outflanks cleanly and wins.',
          ],
        },
        bestMoveExplanation: {
          ar: 'النقلة المثالية هي Ke4 (السهم الأخضر): أخذ التقابل المباشر في الصف الرابع! أي حركة للأسود (1...Kf6 أو 1...Kd6) تفتح الطريق لملكك للالتفاف عبر الجناح المقابل (Kd5 أو Kf5) والوصول إلى الصف السادس أمام البيدق لضمان الترقية.',
          en: 'Ke4 (green arrow) takes direct opposition. Whichever side Black yields (1...Kf6 or 1...Kd6), White’s King outflanks toward the 6th rank in front of the pawn and promotes.',
        },
        altMoveComparison: {
          ar: 'النقلة البديلة e4 (السهم الأزرق) خطأ كلاسيكي شائع: تدفع البيدق مبكراً فتسمح لملك الأسود بالوقوف أمامه على الخطوط الصحيحة لتحقيق التعادل.',
          en: 'Alternative e4 (blue arrow) advances the pawn too soon, letting Black’s King maintain opposition and hold a draw.',
        },
        mistakeWarning: {
          ar: 'ترك حماية البيدق بـ Kc5 يفقد البيدق أمام Ke5 فوراً.',
          en: 'Walking away with Kc5 drops your e3 pawn to 1...Ke5.',
        },
        practicalTakeaway: {
          ar: 'قاعدة نهايات البيادق: الملك يتقدم أولاً لاحتلال التقابل والمربعات الحاسمة، والبيدق يتبعه لاحقاً.',
          en: 'Endgame golden rule: lead with your King to seize opposition; push the pawn only once the King controls the key squares.',
        },
      },
      {
        id: 's4_active_rook',
        stageId: 'stage-7',
        orderInStage: 3,
        level: 'tactical',
        fen: '5k2/5pp1/r6p/P7/8/8/5PPP/4R1K1 w - - 0 30',
        orientation: 'white',
        bestMoveUci: 'e1a1',
        bestMoveSan: 'Ra1',
        altMoveUci: 'e1e5',
        altMoveSan: 'Re5',
        mistakeUci: 'f2f4',
        mistakeSan: 'f4',
        followUpLine: '1. Ra1 Ke7 2. Kf1 Kd6 3. Ke2',
        title: {
          ar: 'قاعدة تاراش: القلعة خلف البيدق السالك',
          en: 'Tarrasch Rule: Rook Behind the Passed Pawn',
        },
        conceptTag: {
          ar: 'نشاط القلعة',
          en: 'Rook Endgame Principle',
        },
        corePrinciple: {
          ar: 'ضع قلعتك دائماً خلف البيدق السالك لتزيد حريتها كلما اقترب من الترقية وتجمّد قلعة الخصم أمامه.',
          en: 'Always place Rooks behind passed pawns — your Rook gains scope as the pawn marches while trapping the enemy Rook in front.',
        },
        objective: {
          ar: 'بيدقك السالك في a5 مُحاصر بقلعة الأسود من الأمام. كيف تحرر ملكك وتطبّق قاعدة تاراش المثالية؟',
          en: 'Your passed a5 pawn is blockaded from the front by Ra6. Apply Tarrasch’s golden rule cleanly.',
        },
        thinkingChecklist: {
          ar: [
            'تذكر أن الدفاع عن البيدق بيدوياً من الجانب مثل Re5 يجعل قلعتك عرضة للطرد بـ f6 أو Rc6.',
            'إذا تجاهلت البيدق مثل f4 تسقط a5 مجاناً لقلعة الأسود Rxa5.',
            'وضع القلعة خلف البيدق مباشرة بـ Ra1 يجمّد قلعة الأسود في a6 ويحرر ملكك للتقدم ودعم البيدق.',
          ],
          en: [
            'Side-defense via Re5 exposes your Rook to ...f6 or active counterplay like ...Rc6.',
            'Ignoring a5 with a move like f4 simply drops the passed pawn to Rxa5.',
            'Playing Ra1 places your Rook behind your pawn, tying Ra6 down permanently while your King marches over.',
          ],
        },
        bestMoveExplanation: {
          ar: 'النقلة المثالية هي Ra1 (السهم الأخضر): تطبيق مباشر لقاعدة تاراش الذهبية! وضع القلعة خلف البيدق السالك يزيد قوتها كلما تقدم البيدق، ويجبر قلعة الأسود على البقاء مشلولة أمامه بينما يتقدم ملكك لدعم الفوز.',
          en: 'Ra1 (green arrow) applies the Tarrasch Rule: placing the Rook behind your passed pawn freezes Black’s Rook passively in front while freeing your King to march up the board.',
        },
        altMoveComparison: {
          ar: 'النقلة البديلة Re5 (السهم الأزرق) تحمي البيدق أيضاً لكنها تترك القلعة مكشوفة في الوسط أمام f6 والعمود c.',
          en: 'Alternative Re5 (blue arrow) defends a5 from the side, leaving the Rook exposed to tempo attacks like ...f6.',
        },
        mistakeWarning: {
          ar: 'تجاهل حماية البيدق المتقدم بنقلة مثل f4 يفقد بيدق a5 فوراً أمام Rxa5.',
          en: 'Neglecting the passed pawn with f4 drops it immediately to 1...Rxa5.',
        },
        practicalTakeaway: {
          ar: 'لا تدافع عن بيدقك السالك من الجانب؛ انقله ليحتمي بالقلعة من خلفه ثم احشد ملكك.',
          en: 'Support passed pawns from behind with your Rook so your King is free to walk across the board.',
        },
      },
      {
        id: 's4_quiet_move',
        stageId: 'stage-7',
        orderInStage: 4,
        level: 'tactical',
        fen: '4r1k1/qp3p1p/p2p2p1/8/8/2B2Q1P/PP3PP1/6K1 w - - 0 26',
        orientation: 'white',
        bestMoveUci: 'f3f6',
        bestMoveSan: 'Qf6',
        altMoveUci: 'g1h2',
        altMoveSan: 'Kh2',
        mistakeUci: 'f3b7',
        mistakeSan: 'Qxb7',
        followUpLine: '1. Qf6 Re5 2. Bxe5 dxe5 3. Qd8+',
        title: {
          ar: 'النقلة الصامتة القاتلة (بدون كش!)',
          en: 'The Quiet Winning Move (No Check)',
        },
        conceptTag: {
          ar: 'نقلة صامتة حاسمة',
          en: 'Quiet Winning Move',
        },
        corePrinciple: {
          ar: 'النقلة الصامتة قد تكون أشد فتكاً من الكش عندما تغلق كل المربعات وتخلق تهديد مات غير قابل للصد.',
          en: 'A quiet non-checking move often defeats all defenses by weaving an inescapable mating net.',
        },
        objective: {
          ar: 'أنت متأخر مادياً (قلعة ضد فيل)، لكن الفيل في c3 يصوّب نحو g7 وh8. جد النقلة الهادئة التي تحسم المباراة.',
          en: 'You are down an exchange, yet Bc3 slices toward g7 and h8. Find the quiet move that finishes the game.',
        },
        thinkingChecklist: {
          ar: [
            'تأكد من الأسر المغري Qxb7: الوزير في a7 يحمي b7 فيفقدك الوزير فوراً!',
            'الحركات الدفاعية البطيئة مثل Kh2 تترك الأسود متفوقاً بالقلعة.',
            'النقلة الصامتة Qf6 لا تعطي كشاً لكنها تهدد Qg7# وQh8# معاً، وإن اعترض الأسود بـ Re5 تلتهم القلعة بـ Bxe5.',
          ],
          en: [
            'Never touch b7 with Qxb7? — Black’s Queen on a7 recaptures your Queen for free!',
            'Quiet waiting moves like Kh2 leave Black comfortably ahead an exchange.',
            'Step quietly onto f6 with Qf6!: it threatens Qg7# and Qh8# simultaneously, and 1...Re5 drops the Rook to 2. Bxe5.',
          ],
        },
        bestMoveExplanation: {
          ar: 'النقلة المثالية هي Qf6 (السهم الأخضر): أروع مثال على النقلة الصامتة في الشطرنج! بدون كش أو أسر، يتسلل الوزير إلى f6 ليشكّل شبكة مات مزدوجة على g7 وh8. دفاع الأسود الوحيد المؤقت هو 1...Re5 الذي يخسر القلعة بعد 2. Bxe5 مع استمرار التهديد المميت.',
          en: 'Qf6 (green arrow) is a textbook quiet winning move: no check, no capture, yet an unstoppable double mate threat on g7 and h8. Only 1...Re5 delays mate at the cost of a full Rook after 2. Bxe5.',
        },
        altMoveComparison: {
          ar: 'النقلة البديلة Kh2 (السهم الأزرق) تحسن أمان الملك فقط، وتترك الأسود محافظاً على تفوقه المادي.',
          en: 'Alternative Kh2 (blue arrow) improves king safety passively while Black remains ahead in material.',
        },
        mistakeWarning: {
          ar: 'الجشع نحو Qxb7 يقع مباشرة في فخ الوزير المحمي في a7.',
          en: 'Do not grab Qxb7? — Black’s Queen on a7 captures your Queen on b7 for free.',
        },
        practicalTakeaway: {
          ar: 'عندما تحكم المربعات الملونة حول ملك الخصم، جرّب تسلل الوزير بنقلة صامتة قبل البحث عن كش عقيم.',
          en: 'When your Bishop slices open squares near the enemy King, look for a quiet Queen infiltration rather than random checks.',
        },
      },
      {
        id: 's7_lucena_bridge',
        stageId: 'stage-7',
        orderInStage: 5,
        level: 'mastery',
        fen: '1K6/1P3k2/8/8/8/8/4R3/2r5 w - - 0 1',
        orientation: 'white',
        bestMoveUci: 'e2e4',
        bestMoveSan: 'Re4',
        altMoveUci: 'b8a7',
        altMoveSan: 'Ka7',
        mistakeUci: 'e2d2',
        mistakeSan: 'Rd2',
        followUpLine: '1. Re4 Rc2 2. Ka7 Ra2+ 3. Kb6 Rb2+ 4. Ka6 Ra2+ 5. Kb5 Rb2+ 6. Rb4',
        title: {
          ar: 'موضع لوتشينا التاريخي: بناء الجسر على الصف الرابع',
          en: 'The Lucena Position: Building the Bridge',
        },
        conceptTag: {
          ar: 'جسر لوتشينا',
          en: 'Lucena Bridge',
        },
        corePrinciple: {
          ar: 'لإخراج ملكك من أمام بيدق السابع في نهايات القلاع، أبقِ ملك الخصم مقطوعاً وابنِ الجسر بقلعتك على الصف الرابع.',
          en: 'To unstick your King from in front of a 7th-rank pawn, maintain the file cutoff and place your Rook on the 4th rank to shield checks.',
        },
        objective: {
          ar: 'قلعتك على عمود e تعزل الملك الأسود في f7، لكن ملكك في b8 يسد الترقية. جد النقلة الميكانيكية الوحيدة للفوز الحاسم.',
          en: 'Re2 cuts off Kf7 by two files while Kb8 blocks promotion. Execute the exact Lucena technique.',
        },
        thinkingChecklist: {
          ar: [
            'تجنب 1. Rd2؟؟ لأنك تترك العمود e مفتوحاً لعودة الملك الأسود إلى e7–d7 وإحباط الفوز!',
            'الخروج الفوري بـ 1. Ka7 يسمح بـ Ra1+ متواصلة بلا مأوى من الكش.',
            'بالمقابل 1. Re4! تحافظ على قطع الملك عن b7 وتبني الجسر على الصف الرابع لصد الكش الأخير بـ Rb4.',
          ],
          en: [
            'Avoid 1. Rd2? — abandoning the e-file allows Black’s King to walk back via ...Ke6–d7.',
            'Playing 1. Ka7 directly exposes your King to endless checks after 1...Ra1+.',
            '1. Re4! maintains the cutoff and builds the 4th-rank bridge so your King walks out to b5 and blocks with Rb4.',
          ],
        },
        bestMoveExplanation: {
          ar: 'النقلة المثالية هي Re4 (السهم الأخضر): بناء جسر لوتشينا الخالد! تمنع ملك الأسود من الاقتراب عبر e7، ثم يخرج الملك الأبيض عبر a7–b6–a6–b5 ليحتمي أخيراً بتغطية القلعة 6. Rb4 فيترقى البيدق b8=Q.',
          en: 'Re4 (green arrow) builds the iconic Lucena Bridge: it keeps Kf7 cut off and waits on the 4th rank until the King reaches b5, shielding the final check with Rb4.',
        },
        altMoveComparison: {
          ar: 'النقلة البديلة Ka7 (السهم الأزرق) لا تخسر الوضع، لكنها تضيع وقتاً تحت الكش المتكرر لأن الجسر لم يُبنَ بعد في e4.',
          en: 'Alternative Ka7 (blue arrow) forces your King back or forces you to build the bridge later anyway.',
        },
        mistakeWarning: {
          ar: 'تحريك القلعة عن عمود e نحو d2 فخ قاتل يفرّط في العزل ويسمح للملك الأسود بالتعادل بعد Ke7.',
          en: 'Stepping to Rd2 drops the file cutoff, allowing Black’s King to run over and secure a draw.',
        },
        practicalTakeaway: {
          ar: 'احفظ موضع لوتشينا عن ظهر قلب: العمود يقطع الملك + القلعة على الصف الرابع ثم خروج الملك خطوة بخطوة.',
          en: 'Every endgame player must memorize Lucena: Rook to the 4th rank, march the King out, shield on the 4th rank.',
        },
      },
    ],
  },
  {
    id: 'stage-8',
    stageNumber: 8,
    categoryLabel: {
      ar: 'الحساب الاحترافي',
      en: 'Master Calculation',
    },
    title: {
      ar: 'المرحلة ٨: التحديات الاحترافية والحساب العميق',
      en: 'Stage 8: Grandmaster Calculation & Deep Strategy',
    },
    subtitle: {
      ar: 'هندسة ريتي المذهلة، النقلات متعددة الأهداف، تقويض قاعدة السلسلة، توليفة الترتيب، والترقية الحصانية',
      en: 'Réti endgame geometry, multi-purpose GM moves, undermining pawn chains, exact capture sequences, and knight underpromotion',
    },
    methodologyTitle: {
      ar: 'منهجية المرحلة الثامنة: التفكير بمستوى الأساتذة الكبار',
      en: 'Stage 8 Method: Thinking Like a Grandmaster',
    },
    methodologySummary: {
      ar: 'في المستويات العليا تتجاوز الحلول القواعد المألوفة: تقرأ الهندسة المزدوجة للملك (فكرة ريتي)، تجمع ٣ أهداف دفاعية وهجومية في نقلة واحدة، تهاجم رأس/قاعدة سلسلة البيادق، تحسب تسلسل الأسر الدقيق، وتفحص الترقية لحصان بدل الوزير لتفادي المات أو الشوكة!',
      en: 'Master-level play goes beyond surface heuristics: combining dual King goals (Réti geometry), folding prophylaxis + development into one move, undermining pawn chains with ...f6, calculating exact sacrifice order, and spotting knight underpromotions.',
    },
    ruleChecklist: {
      ar: [
        '١. هندسة النهايات: الملك يتحرك قطرياً ليجمع بين هدفين متباعدين على الرقعة.',
        '٢. النقلة الاحترافية متعددة المهام تجمع الدفاع والمنع والتحضير في خطوة واحدة.',
        '٣. كسر السلسلة: اضرب قاعدة أو رأس سلسلة البيادق (مثل ...f6 في الفرنسي) فور استقرار الوسط.',
        '٤. قبل الترقية التلقائية إلى وزير، تأكد من أمان صفك الأول وفحص ترقية الحصان بالكش!',
      ],
      en: [
        '1. Move the King diagonally in endgames to pursue two distant targets simultaneously.',
        '2. Seek multi-purpose quiet moves that defend, restrict opponent knights, and enable castling.',
        '3. Challenge closed pawn chains at their tension point (...f6 in the French) instead of drifting.',
        '4. Always inspect knight underpromotions when an automatic Queen promotion walks into mate.',
      ],
    },
    lessons: [
      {
        id: 's8_reti_geometry',
        stageId: 'stage-8',
        orderInStage: 1,
        level: 'tactical',
        fen: '7K/8/k1P5/7p/8/8/8/8 w - - 0 1',
        orientation: 'white',
        bestMoveUci: 'h8g7',
        bestMoveSan: 'Kg7',
        altMoveUci: 'h8g8',
        altMoveSan: 'Kg8',
        mistakeUci: 'c6c7',
        mistakeSan: 'c7',
        followUpLine: '1. Kg7 Kb6 2. Kf6 Kxc6 3. Kg5',
        title: {
          ar: 'هندسة ريتي المعجزة: ملك واحد يلاحق هدفين معاً',
          en: 'Réti’s Impossible Endgame Geometry (1921)',
        },
        conceptTag: {
          ar: 'هندسة ريتي',
          en: 'Réti Geometry',
        },
        corePrinciple: {
          ar: 'تحرّك الملك بالقطر يمنحه المسافة نفسها أفقياً ورأسياً في خطوة واحدة، فيدرك مستحيلاً بدمج خطتين في آن معاً.',
          en: 'Diagonal King steps cover vertical and horizontal distance at once, letting one King chase two mutually exclusive goals simultaneously.',
        },
        objective: {
          ar: 'بيدق الأسود h5 يبدو خارج متناول ملكك، والملك الأسود قريب من بيدقك c6. جد النقلة السحرية الوحيدة للتعادل!',
          en: 'Black’s h5 pawn seems uncatchable while Ka6 guards c6. Find the single miracle move that saves the draw.',
        },
        thinkingChecklist: {
          ar: [
            'تذكر لماذا تفشل c7؟ لأن الملك يرد بـ Kb7 فتخسر البيدق، ويستحيل لحاق بيدق h5.',
            'التقدم نحو Kg7 يحقق المعجزة الهندسية: يقترب من حراسة c6 عبر f6–e7، وفي الوقت نفسه يقترب من مسار h5–h1!',
            'إذا تقدم الأسود بـ 1...h4 تواصل 2. Kf6 وإن أخذ 1...Kb6 2. Kf6 Kxc6 تأتي 3. Kg5 فتدخل مربع البيدق!',
          ],
          en: [
            'Reject 1. c7?? immediately — 1...Kb7 catches your pawn while h5 queens easily.',
            '1. Kg7! advances diagonally toward BOTH the h-pawn and your own c6 pawn at full speed.',
            'If 1...h4 2. Kf6 (threatening Ke7 to back up c6), and if 1...Kb6 2. Kf6 Kxc6 3. Kg5 catches the h-pawn!',
          ],
        },
        bestMoveExplanation: {
          ar: 'النقلة المثالية هي Kg7 (السهم الأخضر): أشهر دراسة نهايات في تاريخ الشطرنج (ريتشارد ريتي ١٩٢١)! كل خطوة قطرية لملكك تقرّبك من بيدقك c6 وتُدخِلك في مربع البيدق الأسود h5 معاً! فيضطر الأسود للتعادل مهما اختار.',
          en: 'Kg7 (green arrow) unlocks Richard Réti’s immortal 1921 study: moving diagonally allows the White King to threaten supporting c6 while catching Black’s h-pawn in time.',
        },
        altMoveComparison: {
          ar: 'النقلة البديلة Kg8 (السهم الأزرق) لا تقترب من مربع التربيع بالقطر الكافي فتتأخر خطوة قاتلة أمام 1...Kb6 و h4.',
          en: 'Alternative Kg8 (blue arrow) stays too high on the 8th rank, falling one crucial tempo short.',
        },
        mistakeWarning: {
          ar: 'دفع البيدق مباشرة بـ c7 يسلم البيدق بعد Kb7 ويفقد آخر أمل للتعادل.',
          en: 'Pushing 1. c7?? immediately runs straight into 1...Kb7 and loses effortlessly.',
        },
        practicalTakeaway: {
          ar: 'في النهايات، الحركة القطرية للملك أسرع من الخط المستقيم لأنها تغطي محورين معاً.',
          en: 'Always check diagonal King marches in pawn endgames — one King can threaten two tasks at once.',
        },
      },
      {
        id: 's8_multipurpose',
        stageId: 'stage-8',
        orderInStage: 2,
        level: 'tactical',
        fen: 'r1bq1rk1/1p2bppp/p2p1n2/2n1p3/4P3/1NN1B3/PPPQ1PPP/R3K2R w KQ - 0 12',
        orientation: 'white',
        bestMoveUci: 'f2f3',
        bestMoveSan: 'f3',
        altMoveUci: 'e1c1',
        altMoveSan: 'O-O-O',
        mistakeUci: 'b3c5',
        mistakeSan: 'Nxc5',
        followUpLine: '1. f3 Be6 2. O-O-O',
        title: {
          ar: 'النقلة متعددة الأهداف بأسلوب كاربوف (حماية + منع + تمهيد)',
          en: 'Grandmaster Multi-Purpose Move (f3)',
        },
        conceptTag: {
          ar: 'نقلة متعددة الأهداف',
          en: 'Multi-Purpose GM Move',
        },
        corePrinciple: {
          ar: 'النقلات الصامتة العظيمة تحقق ٣ فوائد في نقلة واحدة: تحمي نقطة وسطية، تمنع قفزة مزعجة، وتحضّر للهجوم أو التبييت.',
          en: 'Great positional moves accomplish three tasks at once: overprotecting the center, restricting enemy knights, and preparing a pawn storm.',
        },
        objective: {
          ar: 'بيدق e4 مضغوط والفيل e3 مهدد بمضايقة الحصان f6 إلى g4. جد النقلة الوقائية الذكية التي تحل كل المشكلات قبل O-O-O.',
          en: 'White wants to castle queenside and launch g4, yet e4 and Be3 face ...Ng4 pressure. Find the multi-purpose positional move.',
        },
        thinkingChecklist: {
          ar: [
            'تجنب 1. Nxc5؟ لأن 1...dxc5 يصلح هيكل الأسود ويمنحه عمود d مفتوحاً مجاناً!',
            'التبييت المباشر O-O-O سريع لكنه يفتح الباب فوراً أمام 1...Ng4 أو ...Nxb3+.',
            'أما 1. f3! فتحمي e4 بصلابة، وتمنع Ng4 للأبد، وتمهّد لتبييت هادئ مع هجوم g4 لاحقاً!',
          ],
          en: [
            'Reject 1. Nxc5? — 1...dxc5 repairs Black’s backward d6-pawn and opens the d-file for Black!',
            'Playing 1. O-O-O directly invites 1...Ng4 harassing your strong dark-squared bishop on e3.',
            '1. f3! overprotects e4, permanently bans ...Ng4, and prepares a clean O-O-O + g4 storm.',
          ],
        },
        bestMoveExplanation: {
          ar: 'النقلة المثالية هي f3 (السهم الأخضر): أسلوب أناتولي كاربوف في إحكام الخناق الموضعي! تدعم e4 دون إشغال أي قطعة ثقيلة، تغلق مربع g4 في وجه الحصان الأسود لحماية الفيل e3، وتمهّد لانطلاق عاصفة g4 بعد O-O-O.',
          en: 'f3 (green arrow) is pure Karpovian strategy: one quiet pawn push fortifies e4, denies ...Ng4 to keep Be3 intact, and paves the way for O-O-O and g4.',
        },
        altMoveComparison: {
          ar: 'النقلة البديلة O-O-O (السهم الأزرق) منطقية وتتمم الانتشار، لكنها تعطي الأسود فرصة اقتناص فيل e3 عبر Ng4 أو تعكير الأوضاع.',
          en: 'Alternative O-O-O (blue arrow) castles fast, yet gives Black active counter-chances via ...Ng4.',
        },
        mistakeWarning: {
          ar: 'تبادل Nxc5 هدية استراتيجية كبرى للأسود لأن dxc5 تزيل ضعف البيدق المتأخر d6 وتفتح عموداً له.',
          en: 'Trading 1. Nxc5? helps Black immediately: 1...dxc5 fixes the backward d-pawn and opens the d-file.',
        },
        practicalTakeaway: {
          ar: 'في الدفاع الصقلي، لا تبدّل حصان c5 من دون مقابل وادعم e4 بـ f3 قبل أن تفقد فيلك على e3.',
          en: 'Avoid helping your opponent fix their backward d6 pawn; consolidate with f3 before launching your queenside castling.',
        },
      },
      {
        id: 's8_undermine_base',
        stageId: 'stage-8',
        orderInStage: 3,
        level: 'tactical',
        fen: 'r1bq1rk1/pp2bppp/2n1p3/2ppP3/3P4/2P2N2/PP3PPP/RNBQKB1R b KQ - 0 7',
        orientation: 'black',
        bestMoveUci: 'f7f6',
        bestMoveSan: 'f6',
        altMoveUci: 'c5d4',
        altMoveSan: 'cxd4',
        mistakeUci: 'c8d7',
        mistakeSan: 'Bd7',
        followUpLine: '1... f6 2. exf6 Bxf6 3. Be2',
        title: {
          ar: 'تقويض سلسلة البيادق الوسطية من طرفها المتقدم (...f6!)',
          en: 'Undermining the Pawn Chain Tip (...f6 in French)',
        },
        conceptTag: {
          ar: 'تقويض سلسلة البيادق',
          en: 'Pawn Chain Undermining',
        },
        corePrinciple: {
          ar: 'في الهياكل المغلقة مثل الفرنسي، الهجوم المزدوج على القاعدة (...c5) ثم قمة السلسلة (...f6) يفكك مركز الخصم بأكمله.',
          en: 'Once you hit the base (...c5) of a closed pawn chain, strike the head (...f6) right away to collapse the center.',
        },
        objective: {
          ar: 'بعد ...c5 الذي هاجم d4، ما الضربة المزدوجة التي تفكك السفين الأبيض المتقدم في e5 وتنشّط قطعك؟',
          en: 'You already challenged d4 with ...c5. Now execute the classic second lever that demolishes White’s e5 wedge.',
        },
        thinkingChecklist: {
          ar: [
            'تجنب السلبية بـ Bd7 التي تترك الأبيض يثبّت تفوقه بـ Bd3 و O-O ويهيئ هجوم h7.',
            'الأخذ المبكر cxd4 يحرر حصان c3 ويفتح مربع c3 دون تحدي البيدق المقيد e5.',
            'دفع 1...f6! يفتح عمود f للقلعة f8، يفكك سيطرة e5 على مربعات جناح الملك، ويفعّل الفيل e7.',
          ],
          en: [
            'Slow moves like 1...Bd7 allow White 2. Bd3 and 3. O-O with a crushing kingside grip.',
            'Early 1...cxd4 relieves pressure on d4 without ever challenging the cramping e5 pawn.',
            '1...f6! directly undermines e5, activates Rf8/Be7 after 2. exf6 Bxf6, and grabs central counterplay.',
          ],
        },
        bestMoveExplanation: {
          ar: 'النقلة المثالية هي f6 (السهم الأخضر): مبدأ آرون نيمزوفيتش في تدمير سلاسل البيادق! بعد الضغط على القاعدة بـ c5 تأتي ضربة f6 لتصطدم بالرأس e5، فإذا أخذ الأبيض 2. exf6 يأخذ الأسود بالقلعة أو الفيل 2...Bxf6 محرراً فيله وعمود f بنشاط مركز رائع.',
          en: 'f6 (green arrow) completes the two-front attack on White’s pawn chain, breaking the e5 bind and unleashing Rf8 and Be7.',
        },
        altMoveComparison: {
          ar: 'النقلة البديلة cxd4 (السهم الأزرق) تحسن بعض الخطوط لكنها تُعيد بناء وسط أبيض متماسك دون حل أزمة البيدق e5.',
          en: 'Alternative cxd4 (blue arrow) releases tension prematurely and leaves White’s e5 spear intact.',
        },
        mistakeWarning: {
          ar: 'التراجع السلبي مثل Bd7 يسمح للأبيض ببناء هجوم كلاسيكي عبر Bd3 و O-O ضد جناح ملكك المقيد.',
          en: 'Passive development with Bd7 leaves e5 unchallenged while White rolls up your kingside.',
        },
        practicalTakeaway: {
          ar: 'عند مواجهة سلسلة بيادق معقدة في الوسط، تذكّر سلاحاً مزدوجاً: قاعدة السلسلة أولاً (...c5) ثم رأسها (...f6).',
          en: 'Against locked central chains, strike the base first (...c5) and the spearhead second (...f6).',
        },
      },
      {
        id: 's8_gm_combo',
        stageId: 'stage-8',
        orderInStage: 4,
        level: 'mastery',
        fen: '3r1rk1/pp3ppp/2pq4/8/2B5/5Q2/PP3PPP/3RR1K1 w - - 0 20',
        orientation: 'white',
        bestMoveUci: 'c4f7',
        bestMoveSan: 'Bxf7+',
        altMoveUci: 'h2h3',
        altMoveSan: 'h3',
        mistakeUci: 'f3f7',
        mistakeSan: 'Qxf7+',
        followUpLine: '1. Bxf7+ Rxf7 2. Re8+ Rxe8 3. Qxf7+ Kh8 4. Qxe8+ Qf8 5. Qxf8#',
        title: {
          ar: 'توليفة حسابية عميقة: ترتيب التضحية في ٤ نقلات للمات',
          en: 'Deep 4-Move Calculation & Sacrifice Order',
        },
        conceptTag: {
          ar: 'حساب عميق',
          en: 'Deep Calculation',
        },
        corePrinciple: {
          ar: 'عند التضحية بقطعتين على مربع محمي كـ f7، ابدأ بالقطعة الأقل قيمة لتحتفظ بالوزير للمات النهائي على الصف الأخير!',
          en: 'When sacrificing on a key square like f7, lead with the Bishop so your Queen survives to deliver back-rank mate.',
        },
        objective: {
          ar: 'هل تبدأ بالوزير Qxf7+ أم بالفيل Bxf7+؟ احسب الردود على الصف الأخير e8 حتى النهاية قبل أن تقرر!',
          en: 'Compare 1. Qxf7+ vs. 1. Bxf7+ carefully — calculate the exact back-rank mating net before touching a piece.',
        },
        thinkingChecklist: {
          ar: [
            'تأكد من خطأ 1. Qxf7+؟؟: بعد 1...Rxf7 2. Bxf7+ Kxf7 3. Rxd6 Rxd6 يخسر الأبيض قطعة كاملة!',
            'احسب 1. Bxf7+! أولاً: إذا تراجع 1...Kh8 تسقط 2. Rxd6، وإذا أخذ 1...Rxf7 تفقد القلعة حماية e8!',
            'لذلك بعد 1...Rxf7 تأتي 2. Re8+! Rxe8 (أو Rf8 3. Rxf8+) 3. Qxf7+ Kh8 4. Qxe8+ Qf8 5. Qxf8# مات!',
          ],
          en: [
            'Check 1. Qxf7+??: after 1...Rxf7 2. Bxf7+ Kxf7 3. Rxd6 Rxd6, White simply loses a whole piece!',
            'Calculate 1. Bxf7+!: if 1...Kh8, 2. Rxd6 wins the Queen; if 1...Rxf7, Black’s f8-Rook abandons the back rank.',
            'After 1. Bxf7+ Rxf7, 2. Re8+! Rxe8 3. Qxf7+ Kh8 4. Qxe8+ Qf8 5. Qxf8# is forced mate!',
          ],
        },
        bestMoveExplanation: {
          ar: 'النقلة المثالية هي Bxf7+ (السهم الأخضر): تحفة في ترتيب الحساب العميق! جرّت القلعة إلى f7 وتركت e8 غير محمي إلا بقلعة d8، فتندفع 2. Re8+ Rxe8 3. Qxf7+ Kh8 4. Qxe8+ Qf8 5. Qxf8# بكش مات إجباري!',
          en: 'Bxf7+ (green arrow) wins by forced mate in 5: 1...Rxf7 abandons e8, letting 2. Re8+! Rxe8 3. Qxf7+ Kh8 4. Qxe8+ Qf8 5. Qxf8# close the game.',
        },
        altMoveComparison: {
          ar: 'النقلة البديلة h3 (السهم الأزرق) تؤمن متنفساً للملك وتحافظ على وضع طبيعي، لكنها تُضيّع توليفة الفوز القسري.',
          en: 'Alternative h3 (blue arrow) creates harmless luft and lets Black organize defense.',
        },
        mistakeWarning: {
          ar: 'عكس الترتيب بالبدء بـ Qxf7+ يخسر التوليفة وقطعة كاملة بعد 1...Rxf7 2. Bxf7+ Kxf7 3. Rxd6 Rxd6.',
          en: 'Reversing the order with Qxf7+?? blunders a full piece after 1...Rxf7 2. Bxf7+ Kxf7 3. Rxd6 Rxd6.',
        },
        practicalTakeaway: {
          ar: 'في التضحيات المركبة، جرّب كلتا القطعتين أولاً حتى ترى أيهما يجب أن يبقى حياً لإنهاء المات.',
          en: 'In dual-attacker sacrifices, test both capture orders — usually the minor piece sacrifices first so the Queen finishes the mate.',
        },
      },
      {
        id: 's8_underpromotion',
        stageId: 'stage-8',
        orderInStage: 5,
        level: 'mastery',
        fen: '8/ppq1Ppkp/6p1/8/8/8/PP4PP/7K w - - 0 38',
        orientation: 'white',
        bestMoveUci: 'e7e8n',
        bestMoveSan: 'e8=N+',
        altMoveUci: 'g2g3',
        altMoveSan: 'g3',
        mistakeUci: 'e7e8q',
        mistakeSan: 'e8=Q',
        followUpLine: '1. e8=N+ Kg8 2. Nxc7',
        title: {
          ar: 'الترقية الأسطورية إلى حصان لتجنب المات واقتناص الوزير',
          en: 'Underpromotion to a Knight (e8=N+) Avoiding Mate',
        },
        conceptTag: {
          ar: 'ترقية فرعية ذكية',
          en: 'Knight Underpromotion',
        },
        corePrinciple: {
          ar: 'قبل الترقية التلقائية إلى وزير، افحص إن كانت تتركك بلا كش أمام مات مضاد — فقد تمنحك الترقية لحصان كشاً وشوكة قاتلة!',
          en: 'Before auto-promoting to a Queen, verify whether your King faces back-rank mate — underpromoting to a Knight can win with a checking fork.',
        },
        objective: {
          ar: 'البيدق e7 على أعتاب الترقية، لكن الوزير الأسود c7 يترصد صفك الأول c1! جد الترقية الوحيدة التي تربح المباراة.',
          en: 'Your e7 pawn is ready to promote, yet Qc7 eyes back-rank mate on c1! Find the single winning promotion.',
        },
        thinkingChecklist: {
          ar: [
            'تأكد من الكارثة وراء 1. e8=Q؟؟: الوزير الأبيض الجديد لا يعطي كشاً، فيرد الأسود بـ 1...Qc1+ 2. Qe1 Qxe1# مات!',
            'حماية الصف الأول بـ 1. g3 تضحي ببيدق الترقية الثمين أمام 1...Qxe7 فتفقد الفوز.',
            'أما 1. e8=N+! فترقي حصاناً يعطي كشاً إجبارياً وشوكة ملكية على Kg7 و Qc7 في النقلة نفسها!',
          ],
          en: [
            'Spot the fatal trap in 1. e8=Q??: it gives NO check, so Black immediately plays 1...Qc1+ 2. Qe1 Qxe1# mate!',
            'Creating luft with 1. g3 avoids mate yet drops your e7 passed pawn to 1...Qxe7.',
            '1. e8=N+! underpromotes with a royal knight fork against Kg7 and Qc7, winning the Queen!',
          ],
        },
        bestMoveExplanation: {
          ar: 'النقلة المثالية هي e8=N+ (السهم الأخضر): أروع لحظة حسابية في الشطرنج! الترقية إلى وزير تخسر بالصف الأخير، لكن الترقية لحصان تعطي كشاً فورياً للملك g7 وتهاجم الوزير c7؛ فيُجبر الملك على الهرب وتلتهم 2. Nxc7 الوزير كاملاً!',
          en: 'e8=N+ (green arrow) is one of chess’s ultimate tactics: while e8=Q?? walks into back-rank mate, promoting to a Knight checks Kg7 and forks Qc7 simultaneously.',
        },
        altMoveComparison: {
          ar: 'النقلة البديلة g3 (السهم الأزرق) تتجنب كش مات الصف الأخير بأمان، لكنها تخسر البيدق e7 مجاناً بعد Qxe7.',
          en: 'Alternative g3 (blue arrow) prevents back-rank mate safely, yet drops your prized e7 passed pawn to 1...Qxe7.',
        },
        mistakeWarning: {
          ar: 'الترقية التلقائية إلى وزير e8=Q فخ خاسر ينتهي بكش مات إجباري بعد 1...Qc1+ 2. Qe1 Qxe1#!',
          en: 'Auto-queening with e8=Q?? loses on the spot to 1...Qc1+ 2. Qe1 Qxe1#!',
        },
        practicalTakeaway: {
          ar: 'لا تُفعّل الترقية التلقائية لوزير في المواقف الحادة؛ افحص أولاً هجمات الخصم ومربعات شوكة الحصان.',
          en: 'Never auto-queen in sharp endgames — always check whether a Knight underpromotion wins with a forcing check.',
        },
      },
    ],
  },
];
