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
  ar: { p: 'البيدق', n: 'الحصان', b: 'الفيل', r: 'القلعة', q: 'الوزير', k: 'الملك' },
  en: { p: 'pawn', n: 'knight', b: 'bishop', r: 'rook', q: 'queen', k: 'king' },
  ru: { p: 'пешку', n: 'коня', b: 'слона', r: 'ладью', q: 'ферзя', k: 'короля' },
  zh: { p: '兵', n: '马', b: '象', r: '车', q: '后', k: '王' },
  fr: { p: 'pion', n: 'cavalier', b: 'fou', r: 'tour', q: 'dame', k: 'roi' },
  pt: { p: 'peão', n: 'cavalo', b: 'bispo', r: 'torre', q: 'dama', k: 'rei' },
  hi: { p: 'प्यादा', n: 'घोड़ा', b: 'ऊँट', r: 'हाथी', q: 'वज़ीर', k: 'राजा' },
  id: { p: 'bidak', n: 'kuda', b: 'gajah', r: 'benteng', q: 'menteri', k: 'raja' },
  es: { p: 'peón', n: 'caballo', b: 'alfil', r: 'torre', q: 'dama', k: 'rey' },
  tr: { p: 'piyon', n: 'at', b: 'fil', r: 'kale', q: 'vezir', k: 'şah' },
  de: { p: 'Bauer', n: 'Springer', b: 'Läufer', r: 'Turm', q: 'Dame', k: 'König' },
  it: { p: 'pedone', n: 'cavallo', b: 'alfiere', r: 'torre', q: 'regina', k: 're' },
  fa: { p: 'سرباز', n: 'اسب', b: 'فیل', r: 'رخ', q: 'وزیر', k: 'شاه' },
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

  if (language === 'pt' || language === 'hi' || language === 'id' || language === 'es' || language === 'tr' || language === 'de' || language === 'it' || language === 'fa') {
    const t = {
      pt: {
        mate: `Xeque-mate decisivo com ${move.san}! Fim de jogo.`,
        draw: `${move.san} leva a partida ao empate.`,
        coach: `O treinador joga ${move.san}`,
        best: `Excelente lance (${move.san}), escolha ideal da engine`,
        good: `Bom lance sólido (${move.san})`,
        inacc: `Ligeira imprecisão (${move.san})`,
        mist: `Erro tático (${move.san})`,
        kCastle: 'para proteger o rei com o roque pequeno e ativar a torre.',
        qCastle: 'para fazer o roque grande e colocar a torre na coluna d.',
        cap: `capturando ${capturedName} em ${move.to}.`,
        promo: `promovendo em ${move.to}.`,
        dev: `desenvolvendo ${pieceName} para ${move.to}.`,
        rook: `ativando a torre na coluna ${move.to[0]}.`,
        center: `disputando diretamente o centro em ${move.to}.`,
        move: `movendo ${pieceName} para ${move.to}.`,
        check: 'Aplica xeque e ganha um tempo.',
        alt: `Mais preciso era ${betterAlt}.`,
        next: `Continuação sugerida: ${nextPlan} (Aval: ${evalStr}).`,
        evalOnly: `(Aval: ${evalStr}).`,
      },
      hi: {
        mate: `${move.san} से निर्णायक शह और मात! खेल समाप्त।`,
        draw: `${move.san} से खेल ड्रॉ पर समाप्त होता है।`,
        coach: `कोच ने ${move.san} खेला`,
        best: `उत्कृष्ट चाल (${move.san}), इंजन की शीर्ष पसंद`,
        good: `मज़बूत और अच्छी चाल (${move.san})`,
        inacc: `हल्की अशुद्धि (${move.san})`,
        mist: `रणनीतिक चूक (${move.san})`,
        kCastle: 'छोटी कैसलिंग से राजा को सुरक्षित करने और हाथी सक्रिय करने के लिए।',
        qCastle: 'बड़ी कैसलिंग कर हाथी को d-फ़ाइल पर लाने के लिए।',
        cap: `${move.to} पर ${capturedName} को मारते हुए।`,
        promo: `${move.to} पर प्यादा प्रमोट करते हुए।`,
        dev: `${pieceName} को ${move.to} पर विकसित करते हुए।`,
        rook: `${move.to[0]}-फ़ाइल पर हाथी को सक्रिय करते हुए।`,
        center: `केंद्र के वर्ग ${move.to} पर सीधा नियंत्रण बनाने के लिए।`,
        move: `${pieceName} को ${move.to} पर ले जाते हुए।`,
        check: 'यह सीधे शह देता है और टेम्पो दिलाता है।',
        alt: `अधिक सटीक चाल ${betterAlt} थी।`,
        next: `सुझाई गई अगली चाल: ${nextPlan} (मूल्यांकन: ${evalStr})।`,
        evalOnly: `(मूल्यांकन: ${evalStr})।`,
      },
      id: {
        mate: `Skakmat penentu dengan ${move.san}! Permainan berakhir.`,
        draw: `${move.san} mengakhiri permainan dengan remis.`,
        coach: `Pelatih melangkah ${move.san}`,
        best: `Langkah luar biasa (${move.san}), pilihan utama mesin`,
        good: `Langkah solid (${move.san})`,
        inacc: `Sedikit kurang akurat (${move.san})`,
        mist: `Kesalahan taktis (${move.san})`,
        kCastle: 'untuk mengamankan raja lewat rokade pendek dan mengaktifkan benteng.',
        qCastle: 'untuk rokade panjang dan menempatkan benteng di lajur d.',
        cap: `memakan ${capturedName} di ${move.to}.`,
        promo: `promosi bidak di ${move.to}.`,
        dev: `mengembangkan ${pieceName} ke ${move.to}.`,
        rook: `mengaktifkan benteng di lajur ${move.to[0]}.`,
        center: `menguasai langsung petak pusat ${move.to}.`,
        move: `memindahkan ${pieceName} ke ${move.to}.`,
        check: 'Memberi skak sekaligus memperoleh tempo.',
        alt: `Pilihan lebih akurat adalah ${betterAlt}.`,
        next: `Kelanjutan yang disarankan: ${nextPlan} (Eval: ${evalStr}).`,
        evalOnly: `(Eval: ${evalStr}).`,
      },
      es: {
        mate: `¡Jaque mate decisivo con ${move.san}! Fin de la partida.`,
        draw: `${move.san} lleva la partida a tablas.`,
        coach: `El entrenador juega ${move.san}`,
        best: `Excelente jugada (${move.san}), la mejor opción del motor`,
        good: `Jugada sólida (${move.san})`,
        inacc: `Ligera imprecisión (${move.san})`,
        mist: `Error táctico (${move.san})`,
        kCastle: 'para resguardar al rey con el enroque corto y activar la torre.',
        qCastle: 'para enrocar largo y situar la torre en la columna d.',
        cap: `capturando ${capturedName} en ${move.to}.`,
        promo: `coronando en ${move.to}.`,
        dev: `desarrollando ${pieceName} hacia ${move.to}.`,
        rook: `activando la torre en la columna ${move.to[0]}.`,
        center: `luchando directamente por la casilla central ${move.to}.`,
        move: `llevando ${pieceName} a ${move.to}.`,
        check: 'Da jaque y gana un tiempo.',
        alt: `Más preciso era ${betterAlt}.`,
        next: `Continuación sugerida: ${nextPlan} (Eval: ${evalStr}).`,
        evalOnly: `(Eval: ${evalStr}).`,
      },
      tr: {
        mate: `${move.san} ile kesin şah mat! Oyun bitti.`,
        draw: `${move.san} oyunu beraberlikle sonuçlandırır.`,
        coach: `Antrenör ${move.san} oynadı`,
        best: `Mükemmel hamle (${move.san}), motorun en iyi tercihi`,
        good: `Sağlam hamle (${move.san})`,
        inacc: `Küçük bir dikkatsizlik (${move.san})`,
        mist: `Taktik hata (${move.san})`,
        kCastle: 'kısa rok ile şahı güvene alıp kaleyi oyuna sokmak için.',
        qCastle: 'uzun rok atıp kaleyi d dikeyine yerleştirmek için.',
        cap: `${move.to} karesinde ${capturedName} taşını alarak.`,
        promo: `${move.to} karesinde terfi ederek.`,
        dev: `${pieceName} taşını ${move.to} karesine geliştirerek.`,
        rook: `kaleyi ${move.to[0]} dikeyinde aktifleştirerek.`,
        center: `doğrudan merkezdeki ${move.to} karesini kontrol etmek için.`,
        move: `${pieceName} taşını ${move.to} karesine oynayarak.`,
        check: 'Şah çeker ve tempo kazandırır.',
        alt: `Daha doğru seçenek ${betterAlt} idi.`,
        next: `Önerilen devam yolu: ${nextPlan} (Değer: ${evalStr}).`,
        evalOnly: `(Değer: ${evalStr}).`,
      },
      de: {
        mate: `Entscheidendes Schachmatt mit ${move.san}! Partie beendet.`,
        draw: `${move.san} führt die Partie ins Remis.`,
        coach: `Der Trainer spielt ${move.san}`,
        best: `Ausgezeichneter Zug (${move.san}), Top-Empfehlung der Engine`,
        good: `Solider Zug (${move.san})`,
        inacc: `Leichte Ungenauigkeit (${move.san})`,
        mist: `Taktischer Fehler (${move.san})`,
        kCastle: 'um den König mit der kurzen Rochade zu sichern und den Turm zu aktivieren.',
        qCastle: 'für die lange Rochade und Druck auf der d-Linie.',
        cap: `und schlägt ${capturedName} auf ${move.to}.`,
        promo: `mit Umwandlung auf ${move.to}.`,
        dev: `und entwickelt ${pieceName} nach ${move.to}.`,
        rook: `und aktiviert den Turm auf der ${move.to[0]}-Linie.`,
        center: `um direkt das Zentrumsfeld ${move.to} zu kontrollieren.`,
        move: `und zieht ${pieceName} nach ${move.to}.`,
        check: 'Dies gibt Schach und gewinnt ein Tempo.',
        alt: `Genauer war ${betterAlt}.`,
        next: `Empfohlene Fortsetzung: ${nextPlan} (Bew.: ${evalStr}).`,
        evalOnly: `(Bew.: ${evalStr}).`,
      },
      it: {
        mate: `Scacco matto decisivo con ${move.san}! Partita finita.`,
        draw: `${move.san} porta la partita alla patta.`,
        coach: `L'allenatore gioca ${move.san}`,
        best: `Mossa eccellente (${move.san}), la migliore scelta del motore`,
        good: `Buona mossa solida (${move.san})`,
        inacc: `Leggera imprecisione (${move.san})`,
        mist: `Errore tattico (${move.san})`,
        kCastle: 'per mettere al sicuro il re con l’arrocco corto e attivare la torre.',
        qCastle: 'per arroccare lungo e portare la torre sulla colonna d.',
        cap: `catturando ${capturedName} in ${move.to}.`,
        promo: `promuovendo in ${move.to}.`,
        dev: `sviluppando ${pieceName} in ${move.to}.`,
        rook: `attivando la torre sulla colonna ${move.to[0]}.`,
        center: `per controllare direttamente la casa centrale ${move.to}.`,
        move: `spostando ${pieceName} in ${move.to}.`,
        check: 'Dà scacco e guadagna un tempo.',
        alt: `Più precisa era ${betterAlt}.`,
        next: `Continuazione consigliata: ${nextPlan} (Val.: ${evalStr}).`,
        evalOnly: `(Val.: ${evalStr}).`,
      },
      fa: {
        mate: `کیش و مات سرنوشت‌ساز با حرکت ${move.san}! بازی به پایان رسید.`,
        draw: `حرکت ${move.san} بازی را به تساوی می‌کشاند.`,
        coach: `مربی حرکت ${move.san} را بازی کرد`,
        best: `حرکت عالی (${move.san})، مطابق بهترین انتخاب موتور`,
        good: `حرکت خوب و محکم (${move.san})`,
        inacc: `کمی نادقیق (${move.san})`,
        mist: `اشتباه تاکتیکی (${move.san})`,
        kCastle: 'برای ایمن‌سازی شاه با قلعه کوچک و فعال‌سازی رخ.',
        qCastle: 'برای قلعه بزرگ و قرار دادن رخ در ستون d.',
        cap: `با زدن ${capturedName} در خانه ${move.to}.`,
        promo: `با ترفیع سرباز در خانه ${move.to}.`,
        dev: `با گسترش ${pieceName} به خانه ${move.to}.`,
        rook: `برای فعال کردن رخ در ستون ${move.to[0]}.`,
        center: `برای کنترل مستقیم خانه مرکزی ${move.to}.`,
        move: `با بردن ${pieceName} به خانه ${move.to}.`,
        check: 'این حرکت کیش می‌دهد و تمپو می‌گیرد.',
        alt: `انتخاب دقیق‌تر ${betterAlt} بود.`,
        next: `ادامه پیشنهادی: ${nextPlan} (ارزیابی: ${evalStr}).`,
        evalOnly: `(ارزیابی: ${evalStr}).`,
      },
    }[language];

    const parts: string[] = [];
    if (isCheckmate) return t.mate;
    if (isStalemate || isDraw) return t.draw;

    if (isCoachMove) parts.push(t.coach);
    else if (grade === 'best') parts.push(t.best);
    else if (grade === 'good') parts.push(t.good);
    else if (grade === 'inaccuracy') parts.push(t.inacc);
    else parts.push(t.mist);

    if (isKingsideCastle) parts.push(t.kCastle);
    else if (isQueensideCastle) parts.push(t.qCastle);
    else if (capturedName) parts.push(t.cap);
    else if (move.promotion) parts.push(t.promo);
    else if (isDevelopment) parts.push(t.dev);
    else if (isRookActivation) parts.push(t.rook);
    else if (isCentralSquare) parts.push(t.center);
    else parts.push(t.move);

    if (isCheck) parts.push(t.check);
    if (betterAlt) parts.push(t.alt);
    if (nextPlan) parts.push(t.next);
    else parts.push(t.evalOnly);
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

  if (language === 'pt' || language === 'hi' || language === 'id' || language === 'es' || language === 'tr' || language === 'de' || language === 'it' || language === 'fa') {
    const wCenter = stats.whiteCenterOcc.join(', ');
    const bCenter = stats.blackCenterOcc.join(', ');
    const moveArrow = fromSquare && toSquare ? ` (${fromSquare} → ${toSquare})` : '';
    const turnW = stats.turn === 'w';
    const d = Math.abs(diff);

    const loc = {
      pt: {
        eq: 'Equilíbrio material',
        wAdv: `Brancas à frente (+${diff})`,
        bAdv: `Pretas à frente (+${d})`,
        center: `Centro: Brancas em ${wCenter || 'alas'}; Pretas em ${bCenter || 'apoio'}.`,
        dev: `Desenvolvimento de peças menores: Brancas ${stats.whiteDevelopedMinors}/4, Pretas ${stats.blackDevelopedMinors}/4.`,
        king: `Rei branco em ${stats.whiteKingSquare} (${stats.whiteCastled ? 'rocado' : 'sem roque'}), Rei preto em ${stats.blackKingSquare} (${stats.blackCastled ? 'rocado' : 'sem roque'}).${stats.inCheck ? ' Xeque no tabuleiro!' : ''}`,
        head0: `Posição inicial — ${openingName}`,
        headN: `Posição ${ply}/${totalPlies}: ${moveLabel}${moveArrow}`,
        th0: `${openingSummary} Ambos os lados começam intactos; as Brancas iniciam.`,
        thN: `${moverIsWhite ? 'Brancas' : 'Pretas'} jogaram ${moveSan ?? ''}${moveArrow}. ${theoryNote}`,
        posPrefix: 'Avaliação do tabuleiro:',
        matPrefix: 'Material:',
        evalSuffix: evalLabel ? ` (Aval: ${evalLabel})` : '',
        fin: `Linha principal concluída. Plano das Brancas: ${whitePlan} Plano das Pretas: ${blackPlan}`,
        nxt: `Próximo lance esperado: ${nextExpectedSan} (${turnW ? 'Brancas jogam' : 'Pretas jogam'}; ${stats.legalMovesCount} lances legais).`,
      },
      hi: {
        eq: 'समान मोहरा संतुलन',
        wAdv: `सफ़ेद आगे (+${diff})`,
        bAdv: `काला आगे (+${d})`,
        center: `केंद्र नियंत्रण: सफ़ेद ${wCenter || 'किनارों पर'}; काला ${bCenter || 'सहायक वर्गों पर'}।`,
        dev: `छोटे मोहरों का विकास: सफ़ेद ${stats.whiteDevelopedMinors}/4, काला ${stats.blackDevelopedMinors}/4।`,
        king: `सफ़ेद राजा ${stats.whiteKingSquare} पर (${stats.whiteCastled ? 'कैसल्ड' : 'बिना कैसल'}), काला राजा ${stats.blackKingSquare} पर (${stats.blackCastled ? 'कैसल्ड' : 'बिना कैसल'})।${stats.inCheck ? ' अभी शह की स्थिति है!' : ''}`,
        head0: `प्रारंभिक स्थिति — ${openingName}`,
        headN: `स्थिति ${ply}/${totalPlies}: ${moveLabel}${moveArrow}`,
        th0: `${openingSummary} दोनों पक्ष पूरी सेना के साथ शुरुआत करते हैं; पहली चाल सफ़ेद की है।`,
        thN: `${moverIsWhite ? 'सफ़ेद' : 'काले'} ने ${moveSan ?? ''}${moveArrow} खेला। ${theoryNote}`,
        posPrefix: 'बिसात का आकलन:',
        matPrefix: 'मोहरा संतुलन:',
        evalSuffix: evalLabel ? ` (इंजन मूल्यांकन: ${evalLabel})` : '',
        fin: `मुख्य पंक्ति पूर्ण हुई। सफ़ेद की योजना: ${whitePlan} काले की योजना: ${blackPlan}`,
        nxt: `अगली अपेक्षित चाल: ${nextExpectedSan} (${turnW ? 'सफ़ेद की बारी' : 'काले की बारी'}; ${stats.legalMovesCount} वैध चालें)।`,
      },
      id: {
        eq: 'Materi seimbang',
        wAdv: `Putih unggul (+${diff})`,
        bAdv: `Hitam unggul (+${d})`,
        center: `Pusat papan: Putih di ${wCenter || 'sayap'}; Hitam di ${bCenter || 'petak pendukung'}.`,
        dev: `Pengembangan perwira minor: Putih ${stats.whiteDevelopedMinors}/4, Hitam ${stats.blackDevelopedMinors}/4.`,
        king: `Raja Putih di ${stats.whiteKingSquare} (${stats.whiteCastled ? 'sudah rokade' : 'belum rokade'}), Raja Hitam di ${stats.blackKingSquare} (${stats.blackCastled ? 'sudah rokade' : 'belum rokade'}).${stats.inCheck ? ' Sedang skak!' : ''}`,
        head0: `Posisi Awal — ${openingName}`,
        headN: `Posisi ${ply}/${totalPlies}: ${moveLabel}${moveArrow}`,
        th0: `${openingSummary} Kedua pihak mulai dengan formasi lengkap; Putih melangkah lebih dulu.`,
        thN: `${moverIsWhite ? 'Putih' : 'Hitam'} memainkan ${moveSan ?? ''}${moveArrow}. ${theoryNote}`,
        posPrefix: 'Analisis papan:',
        matPrefix: 'Materi:',
        evalSuffix: evalLabel ? ` (Eval: ${evalLabel})` : '',
        fin: `Jalur utama selesai. Rencana Putih: ${whitePlan} Rencana Hitam: ${blackPlan}`,
        nxt: `Langkah berikutnya: ${nextExpectedSan} (${turnW ? 'Giliran Putih' : 'Giliran Hitam'}; ${stats.legalMovesCount} langkah legal).`,
      },
      es: {
        eq: 'Igualdad de material',
        wAdv: `Ventaja blanca (+${diff})`,
        bAdv: `Ventaja negra (+${d})`,
        center: `Centro: Blancas en ${wCenter || 'flancos'}; Negras en ${bCenter || 'casillas de apoyo'}.`,
        dev: `Desarrollo de piezas menores: Blancas ${stats.whiteDevelopedMinors}/4, Negras ${stats.blackDevelopedMinors}/4.`,
        king: `Rey blanco en ${stats.whiteKingSquare} (${stats.whiteCastled ? 'enrocado' : 'sin enrocar'}), Rey negro en ${stats.blackKingSquare} (${stats.blackCastled ? 'enrocado' : 'sin enrocar'}).${stats.inCheck ? ' ¡Jaque en el tablero!' : ''}`,
        head0: `Posición inicial — ${openingName}`,
        headN: `Posición ${ply}/${totalPlies}: ${moveLabel}${moveArrow}`,
        th0: `${openingSummary} Ambos bandos comienzan intactos; juegan primero las Blancas.`,
        thN: `${moverIsWhite ? 'Las Blancas' : 'Las Negras'} jugaron ${moveSan ?? ''}${moveArrow}. ${theoryNote}`,
        posPrefix: 'Lectura del tablero:',
        matPrefix: 'Material:',
        evalSuffix: evalLabel ? ` (Eval: ${evalLabel})` : '',
        fin: `Línea principal completada. Plan blanco: ${whitePlan} Plan negro: ${blackPlan}`,
        nxt: `Siguiente jugada teórica: ${nextExpectedSan} (${turnW ? 'Turno de Blancas' : 'Turno de Negras'}; ${stats.legalMovesCount} jugadas legales).`,
      },
      tr: {
        eq: 'Eşit materyal',
        wAdv: `Beyaz önde (+${diff})`,
        bAdv: `Siyah önde (+${d})`,
        center: `Merkez: Beyaz ${wCenter || 'kanatlarda'}; Siyah ${bCenter || 'destek karelerinde'}.`,
        dev: `Hafif taş gelişimi: Beyaz ${stats.whiteDevelopedMinors}/4, Siyah ${stats.blackDevelopedMinors}/4.`,
        king: `Beyaz şah ${stats.whiteKingSquare} (${stats.whiteCastled ? 'rok atmış' : 'rok atmamış'}), Siyah şah ${stats.blackKingSquare} (${stats.blackCastled ? 'rok atmış' : 'rok atmamış'}).${stats.inCheck ? ' Tahtada şah var!' : ''}`,
        head0: `Başlangıç Konumu — ${openingName}`,
        headN: `Konum ${ply}/${totalPlies}: ${moveLabel}${moveArrow}`,
        th0: `${openingSummary} İki taraf da tam kadro başlar; ilk hamle Beyazın.`,
        thN: `${moverIsWhite ? 'Beyaz' : 'Siyah'} ${moveSan ?? ''}${moveArrow} oynadı. ${theoryNote}`,
        posPrefix: 'Tahta değerlendirmesi:',
        matPrefix: 'Materyal:',
        evalSuffix: evalLabel ? ` (Değer: ${evalLabel})` : '',
        fin: `Ana hat tamamlandı. Beyaz planı: ${whitePlan} Siyah planı: ${blackPlan}`,
        nxt: `Beklenen sıradaki hamle: ${nextExpectedSan} (${turnW ? 'Sıra Beyazda' : 'Sıra Siyahta'}; ${stats.legalMovesCount} yasal hamle).`,
      },
      de: {
        eq: 'Ausgeglichenes Material',
        wAdv: `Weiß im Vorteil (+${diff})`,
        bAdv: `Schwarz im Vorteil (+${d})`,
        center: `Zentrum: Weiß auf ${wCenter || 'Flügelfeldern'}; Schwarz auf ${bCenter || 'Stützfeldern'}.`,
        dev: `Leichtfiguren-Entwicklung: Weiß ${stats.whiteDevelopedMinors}/4, Schwarz ${stats.blackDevelopedMinors}/4.`,
        king: `Weißer König auf ${stats.whiteKingSquare} (${stats.whiteCastled ? 'rochiert' : 'unrochiert'}), Schwarzer König auf ${stats.blackKingSquare} (${stats.blackCastled ? 'rochiert' : 'unrochiert'}).${stats.inCheck ? ' Schach auf dem Brett!' : ''}`,
        head0: `Ausgangsstellung — ${openingName}`,
        headN: `Stellung ${ply}/${totalPlies}: ${moveLabel}${moveArrow}`,
        th0: `${openingSummary} Beide Seiten beginnen vollständig; Weiß zieht zuerst.`,
        thN: `${moverIsWhite ? 'Weiß' : 'Schwarz'} spielte ${moveSan ?? ''}${moveArrow}. ${theoryNote}`,
        posPrefix: 'Stellungsbewertung:',
        matPrefix: 'Material:',
        evalSuffix: evalLabel ? ` (Bew.: ${evalLabel})` : '',
        fin: `Hauptvariante abgeschlossen. Weißer Plan: ${whitePlan} Schwarzer Plan: ${blackPlan}`,
        nxt: `Nächster erwarteter Zug: ${nextExpectedSan} (${turnW ? 'Weiß am Zug' : 'Schwarz am Zug'}; ${stats.legalMovesCount} legale Züge).`,
      },
      it: {
        eq: 'Parità di materiale',
        wAdv: `Bianco in vantaggio (+${diff})`,
        bAdv: `Nero in vantaggio (+${d})`,
        center: `Centro: Bianco su ${wCenter || 'case laterali'}; Nero su ${bCenter || 'case di supporto'}.`,
        dev: `Sviluppo pezzi leggeri: Bianco ${stats.whiteDevelopedMinors}/4, Nero ${stats.blackDevelopedMinors}/4.`,
        king: `Re bianco in ${stats.whiteKingSquare} (${stats.whiteCastled ? 'arroccato' : 'non arroccato'}), Re nero in ${stats.blackKingSquare} (${stats.blackCastled ? 'arroccato' : 'non arroccato'}).${stats.inCheck ? ' Scacco sulla scacchiera!' : ''}`,
        head0: `Posizione iniziale — ${openingName}`,
        headN: `Posizione ${ply}/${totalPlies}: ${moveLabel}${moveArrow}`,
        th0: `${openingSummary} Entrambi gli schieramenti sono completi; muove per primo il Bianco.`,
        thN: `${moverIsWhite ? 'Il Bianco' : 'Il Nero'} ha giocato ${moveSan ?? ''}${moveArrow}. ${theoryNote}`,
        posPrefix: 'Valutazione scacchiera:',
        matPrefix: 'Materiale:',
        evalSuffix: evalLabel ? ` (Val.: ${evalLabel})` : '',
        fin: `Linea principale completata. Piano Bianco: ${whitePlan} Piano Nero: ${blackPlan}`,
        nxt: `Prossima mossa attesa: ${nextExpectedSan} (${turnW ? 'Tocca al Bianco' : 'Tocca al Nero'}; ${stats.legalMovesCount} mosse legali).`,
      },
      fa: {
        eq: 'توازن مهره‌ای برابر',
        wAdv: `برتری مهره سفید (+${diff})`,
        bAdv: `برتری مهره سیاه (+${d})`,
        center: `کنترل مرکز: سفید در ${wCenter || 'جناحین'}؛ سیاه در ${bCenter || 'خانه‌های پشتیبان'}.`,
        dev: `گسترش سوارهای سبک: سفید ${stats.whiteDevelopedMinors}/4، سیاه ${stats.blackDevelopedMinors}/4.`,
        king: `شاه سفید در ${stats.whiteKingSquare} (${stats.whiteCastled ? 'قلعه‌رفته' : 'بدون قلعه'})، شاه سیاه در ${stats.blackKingSquare} (${stats.blackCastled ? 'قلعه‌رفته' : 'بدون قلعه'}).${stats.inCheck ? ' هم‌اکنون کیش در صفحه برقرار است!' : ''}`,
        head0: `وضعیت آغازین — ${openingName}`,
        headN: `وضعیت ${ply} از ${totalPlies}: ${moveLabel}${moveArrow}`,
        th0: `${openingSummary} هر دو جناح با آرایش کامل آغاز می‌کنند و نوبت با سفید است.`,
        thN: `${moverIsWhite ? 'سفید' : 'سیاه'} حرکت ${moveSan ?? ''}${moveArrow} را انجام داد. ${theoryNote}`,
        posPrefix: 'ارزیابی صفحه:',
        matPrefix: 'مهره:',
        evalSuffix: evalLabel ? ` (ارزیابی موتور: ${evalLabel})` : '',
        fin: `خط اصلی به پایان رسید. طرح سفید: ${whitePlan} طرح سیاه: ${blackPlan}`,
        nxt: `حرکت مورد انتظار بعدی: ${nextExpectedSan} (${turnW ? 'نوبت سفید' : 'نوبت سیاه'}؛ ${stats.legalMovesCount} حرکت مجاز).`,
      },
    }[language];

    const materialLabel = diff === 0 ? loc.eq : diff > 0 ? loc.wAdv : loc.bAdv;
    return {
      headline: ply === 0 ? loc.head0 : loc.headN,
      theoryParagraph: ply === 0 ? loc.th0 : loc.thN,
      positionAnalysisParagraph: `${loc.posPrefix} ${loc.center} ${loc.dev} ${loc.king} ${loc.matPrefix} ${materialLabel}${loc.evalSuffix}.`,
      tacticalOutlookNote: isFinal ? loc.fin : nextExpectedSan ? loc.nxt : '',
      materialLabel,
      centerControlSummary: loc.center,
      developmentSummary: loc.dev,
      kingSafetySummary: loc.king,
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

  if (language === 'pt' || language === 'hi' || language === 'id' || language === 'es' || language === 'tr' || language === 'de' || language === 'it' || language === 'fa') {
    const d = Math.abs(diff);
    const turnW = stats.turn === 'w';
    const b = {
      pt: `${lastMoveSan ? `Último lance: ${lastMoveSan}. ` : ''}Vez das ${turnW ? 'Brancas' : 'Pretas'} (${stats.legalMovesCount} lances). Desenv.: B ${stats.whiteDevelopedMinors}/4, P ${stats.blackDevelopedMinors}/4. Balanço: ${diff === 0 ? 'igual' : diff > 0 ? `B +${diff}` : `P +${d}`}. Aval: ${evalLabel}${bestSan ? `, sugerido: ${bestSan}` : ''}.`,
      hi: `${lastMoveSan ? `पिछली चाल: ${lastMoveSan}। ` : ''}${turnW ? 'सफ़ेद' : 'काले'} की बारी (${stats.legalMovesCount} वैध चालें)। विकास: स ${stats.whiteDevelopedMinors}/4, क ${stats.blackDevelopedMinors}/4। संतुलन: ${diff === 0 ? 'बराबर' : diff > 0 ? `सफ़ेद +${diff}` : `काला +${d}`}। मूल्यांकन: ${evalLabel}${bestSan ? `, सुझाई चाल: ${bestSan}` : ''}।`,
      id: `${lastMoveSan ? `Langkah terakhir: ${lastMoveSan}. ` : ''}Giliran ${turnW ? 'Putih' : 'Hitam'} (${stats.legalMovesCount} langkah). Pengemb.: P ${stats.whiteDevelopedMinors}/4, H ${stats.blackDevelopedMinors}/4. Materi: ${diff === 0 ? 'seimbang' : diff > 0 ? `P +${diff}` : `H +${d}`}. Eval: ${evalLabel}${bestSan ? `, saran: ${bestSan}` : ''}.`,
      es: `${lastMoveSan ? `Última jugada: ${lastMoveSan}. ` : ''}Turno de ${turnW ? 'Blancas' : 'Negras'} (${stats.legalMovesCount} jugadas). Des.: B ${stats.whiteDevelopedMinors}/4, N ${stats.blackDevelopedMinors}/4. Balance: ${diff === 0 ? 'igual' : diff > 0 ? `B +${diff}` : `N +${d}`}. Eval: ${evalLabel}${bestSan ? `, sugerida: ${bestSan}` : ''}.`,
      tr: `${lastMoveSan ? `Son hamle: ${lastMoveSan}. ` : ''}Sıra ${turnW ? 'Beyazda' : 'Siyahta'} (${stats.legalMovesCount} hamle). Gelişim: B ${stats.whiteDevelopedMinors}/4, S ${stats.blackDevelopedMinors}/4. Denge: ${diff === 0 ? 'eşit' : diff > 0 ? `B +${diff}` : `S +${d}`}. Değer: ${evalLabel}${bestSan ? `, önerilen: ${bestSan}` : ''}.`,
      de: `${lastMoveSan ? `Letzter Zug: ${lastMoveSan}. ` : ''}${turnW ? 'Weiß' : 'Schwarz'} am Zug (${stats.legalMovesCount} Züge). Entw.: W ${stats.whiteDevelopedMinors}/4, S ${stats.blackDevelopedMinors}/4. Material: ${diff === 0 ? 'gleich' : diff > 0 ? `W +${diff}` : `S +${d}`}. Bew.: ${evalLabel}${bestSan ? `, Vorschlag: ${bestSan}` : ''}.`,
      it: `${lastMoveSan ? `Ultima mossa: ${lastMoveSan}. ` : ''}Tocca al ${turnW ? 'Bianco' : 'Nero'} (${stats.legalMovesCount} mosse). Sviluppo: B ${stats.whiteDevelopedMinors}/4, N ${stats.blackDevelopedMinors}/4. Bilancio: ${diff === 0 ? 'pari' : diff > 0 ? `B +${diff}` : `N +${d}`}. Val.: ${evalLabel}${bestSan ? `, consigliata: ${bestSan}` : ''}.`,
      fa: `${lastMoveSan ? `آخرین حرکت: ${lastMoveSan}. ` : ''}نوبت ${turnW ? 'سفید' : 'سیاه'} (${stats.legalMovesCount} حرکت مجاز). گسترش: س ${stats.whiteDevelopedMinors}/4، س ${stats.blackDevelopedMinors}/4. توازن: ${diff === 0 ? 'برابر' : diff > 0 ? `سفید +${diff}` : `سیاه +${d}`}. ارزیابی: ${evalLabel}${bestSan ? `، ادامه پیشنهادی: ${bestSan}` : ''}.`,
    }[language];
    return b;
  }

  const turnName = stats.turn === 'w' ? 'White' : 'Black';
  const mat = diff === 0 ? 'equal material' : diff > 0 ? `White +${diff}` : `Black +${Math.abs(diff)}`;
  return `${lastMoveSan ? `Last move: ${lastMoveSan}. ` : ''}${turnName} to move (${stats.legalMovesCount} legal options). Minor pieces developed: W ${stats.whiteDevelopedMinors}/4, B ${stats.blackDevelopedMinors}/4. Balance: ${mat}. Eval: ${evalLabel}${
    bestSan ? `, suggested continuation: ${bestSan}` : ''
  }.`;
}

