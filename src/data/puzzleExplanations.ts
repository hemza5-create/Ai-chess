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
  ar: { p: 'البيدق', n: 'الحصان', b: 'الفيل', r: 'الرخ', q: 'الوزير', k: 'الملك' },
  en: { p: 'Pawn', n: 'Knight', b: 'Bishop', r: 'Rook', q: 'Queen', k: 'King' },
  ru: { p: 'пешка', n: 'конь', b: 'слон', r: 'ладья', q: 'ферзь', k: 'король' },
  zh: { p: '兵', n: '马', b: '象', r: '车', q: '后', k: '王' },
  fr: { p: 'Pion', n: 'Cavalier', b: 'Fou', r: 'Tour', q: 'Dame', k: 'Roi' },
  pt: { p: 'Peão', n: 'Cavalo', b: 'Bispo', r: 'Torre', q: 'Dama', k: 'Rei' },
  hi: { p: 'प्यादा', n: 'घोड़ा', b: 'ऊँट', r: 'हाथी', q: 'वज़ीर', k: 'राजा' },
  id: { p: 'Bidak', n: 'Kuda', b: 'Gajah', r: 'Benteng', q: 'Menteri', k: 'Raja' },
  es: { p: 'Peón', n: 'Caballo', b: 'Alfil', r: 'Torre', q: 'Dama', k: 'Rey' },
  tr: { p: 'Piyon', n: 'At', b: 'Fil', r: 'Kale', q: 'Vezir', k: 'Şah' },
  de: { p: 'Bauer', n: 'Springer', b: 'Läufer', r: 'Turm', q: 'Dame', k: 'König' },
  it: { p: 'Pedone', n: 'Cavallo', b: 'Alfiere', r: 'Torre', q: 'Regina', k: 'Re' },
  fa: { p: 'سرباز', n: 'اسب', b: 'فیل', r: 'رخ', q: 'وزیر', k: 'شاه' },
};

const SIDE_LABELS: Record<SupportedLanguage, { w: string; b: string }> = {
  ar: { w: 'الأبيض', b: 'الأسود' },
  en: { w: 'White', b: 'Black' },
  ru: { w: 'Белые', b: 'Чёрные' },
  zh: { w: '白方', b: '黑方' },
  fr: { w: 'Les Blancs', b: 'Les Noirs' },
  pt: { w: 'As Brancas', b: 'As Pretas' },
  hi: { w: 'सफ़ेद', b: 'काला' },
  id: { w: 'Putih', b: 'Hitam' },
  es: { w: 'Las blancas', b: 'Las negras' },
  tr: { w: 'Beyaz', b: 'Siyah' },
  de: { w: 'Weiß', b: 'Schwarz' },
  it: { w: 'Il Bianco', b: 'Il Nero' },
  fa: { w: 'سفید', b: 'سیاه' },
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
      pt: 'Mate Árabe — Coordenação de Torre e Cavalo',
      hi: 'अरेबियन मेट — हाथी और घोड़े का तालमेल',
      id: 'Mat Arab — Koordinasi Benteng & Kuda di Sudut',
      es: 'Mate Árabe — Coordinación de Torre y Caballo',
      tr: 'Arap Matı — Kale ve At İş Birliği',
      de: 'Arabisches Matt — Zusammenspiel von Turm und Springer',
      it: 'Matto Arabo — Coordinazione Torre e Cavallo',
      fa: 'مات عربی — هماهنگی رخ و اسب در گوشه',
    },
    anastasiaMate: {
      ar: 'كش مات أناستازيا — حصار الحافة وضربة الرخ',
      en: "Anastasia's Mate — Knight Rim Trap + File Rook",
      ru: 'Мат Анастасии — блокировка конём и удар ладьёй',
      zh: '阿纳斯塔西亚杀 —— 马封边线与车绝杀',
      fr: "Mat d'Anastasia — Piège du Cavalier et Tour",
      pt: 'Mate de Anastasia — Cavalo e Torre na Coluna',
      hi: 'एनास्तासिया मेट — घोड़े की घेराबंदी और हाथी का वार',
      id: 'Mat Anastasia — Perangkap Kuda & Benteng',
      es: 'Mate de Anastasia — Caballo y Torre en Columna',
      tr: 'Anastasia Matı — At Kapanı ve Kale Vuruşu',
      de: 'Anastasias Matt — Springerfalle und Turm auf der Linie',
      it: 'Matto di Anastasia — Trappola di Cavallo e Torre',
      fa: 'مات آناستازیا — حصار اسب و ضربه رخ',
    },
    smotheredMate1: {
      ar: 'كش مات مخنوقة بالحصان — استغلال ازدحام القطع حول الملك',
      en: 'Smothered Mate — Knight Delivers Mate Against Boxed King',
      ru: 'Спёртый мат конём — использование запертого короля',
      zh: '闷杀战术 —— 跳马绝杀被困王',
      fr: 'Mat à l’étouffée — Coup fatal du Cavalier',
      pt: 'Mate Sufocado — Cavalo dá Mate no Rei Preso',
      hi: 'स्मदर्ड मेट — घिरे हुए राजा पर घोड़े से शहमात',
      id: 'Mat Tercekik — Kuda Mengakhiri Raja yang Terkepung',
      es: 'Mate de la Coz — El Caballo da Mate al Rey Encerrado',
      tr: 'Boğmaca Matı — Sıkışmış Şaha At Matı',
      de: 'Ersticktes Matt — Springer setzt eingeschlossenen König matt',
      it: 'Matto Affogato — Il Cavallo dà Matto al Re Chiuso',
      fa: 'مات خفه با اسب — بهره‌برداری از حبس شاه',
    },
    batteryMate1: {
      ar: 'بطارية الوزير والفيل على القطر الطويل',
      en: 'Queen & Bishop Diagonal Battery Checkmate',
      ru: 'Батарея ферзя и слона по ключевой диагонали',
      zh: '后象斜线电池连攻杀王',
      fr: 'Batterie Dame + Fou sur la grande diagonale',
      pt: 'Bateria de Dama e Bispo na Grande Diagonal',
      hi: 'वज़ीर और ऊँट की विकर्ण बैटरी से शहमात',
      id: 'Baterai Menteri & Gajah di Diagonal Utama',
      es: 'Batería de Dama y Alfil en la Gran Diagonal',
      tr: 'Vezir ve Fil Çapraz Batarya Matı',
      de: 'Dame-Läufer-Batterie auf der langen Diagonale',
      it: 'Batteria Donna e Alfiere sulla Grande Diagonale',
      fa: 'باتری وزیر و فیل روی قطر بلند',
    },
    smotheredMate2: {
      ar: 'إرث فيليدور (Philidor Smothered Mate) — تضحية الوزير وكش مات بالحصان',
      en: "Philidor's Legacy — Queen Sacrifice into Smothered Mate",
      ru: 'Спёртый мат Филидора — жертва ферзя и мат конём',
      zh: '菲利多尔闷杀 —— 弃后迫堵后的跳马绝杀',
      fr: 'Héritage de Philidor — Sacrifice de Dame et mat étouffé',
      pt: 'Legado de Philidor — Sacrifício de Dama para Mate Sufocado',
      hi: 'फिलिडोर की विरासत — वज़ीर बलिदान और घोड़े से स्मदर्ड मेट',
      id: 'Warisan Philidor — Pengorbanan Menteri menuju Mat Tercekik',
      es: 'Legado de Philidor — Sacrificio de Dama y Mate de la Coz',
      tr: 'Philidor Mirası — Vezir Fedası ile Boğmaca Matı',
      de: 'Philidors Vermächtnis — Damenopfer zum erstickten Matt',
      it: 'Eredità di Philidor — Sacrificio di Donna e Matto Affogato',
      fa: 'میراث فیلیدور — قربانی وزیر و مات خفه با اسب',
    },
    bodenMate2: {
      ar: 'كش مات بودن (Boden Mate) — تضحية الوزير لفيلين متقاطعين',
      en: "Boden's Mate — Queen Sacrifice for Criss-Cross Bishops",
      ru: 'Мат Бодена — жертва ферзя под перекрёстные слоны',
      zh: '博登杀 —— 弃后清线成双象交叉杀',
      fr: 'Mat de Boden — Sacrifice de Dame pour les deux Fous',
      pt: 'Mate de Boden — Sacrifício de Dama para Bispos Cruzados',
      hi: 'बोडेन मेट — क्रॉस ऊँटों के लिए वज़ीर बलिदान',
      id: 'Mat Boden — Pengorbanan Menteri untuk Sepasang Gajah',
      es: 'Mate de Boden — Sacrificio de Dama para Alfiles Cruzados',
      tr: 'Boden Matı — Çapraz Filler için Vezir Fedası',
      de: 'Bodens Matt — Damenopfer für kreuzende Läufer',
      it: 'Matto di Boden — Sacrificio di Donna per Alfieri Incrociati',
      fa: 'مات بودن — قربانی وزیر برای دو فیل متقاطع',
    },
    rookSacAnastasia2: {
      ar: 'تضحية الرخ الجاذبة + كش مات على عمود الحافة',
      en: 'Attraction Rook Sacrifice into Edge-File Mate',
      ru: 'Завлекающая жертва ладьи с матом по краю доски',
      zh: '弃车引离王位后的边线后杀',
      fr: 'Sacrifice d’attraction de Tour vers mat de bord',
      pt: 'Sacrifício de Atração de Torre para Mate na Borda',
      hi: 'आकर्षण हाथी बलिदान और किनारे पर शहमात',
      id: 'Pengorbanan Benteng Penarik menuju Mat di Tepi',
      es: 'Sacrificio de Atracción de Torre hacia Mate Lateral',
      tr: 'Çekici Kale Fedası ile Kenar Hattı Matı',
      de: 'Hinlenkungs-Turmopfer zum Randlinienmatt',
      it: 'Sacrificio di Attrazione di Torre verso Matto Laterale',
      fa: 'قربانی رخ جاذب و مات در ستون کناری',
    },
    promoDeflect2: {
      ar: 'ترقية البيدق التكتيكية وتشتيت المدافع عن الصف الأخير',
      en: 'Tactical Promotion Decoy & Back-Rank Finish',
      ru: 'Тактическое превращение пешки с отвлечением',
      zh: '升变诱离与底线收官绝杀',
      fr: 'Promotion tactique et déviation sur la dernière rangée',
      pt: 'Promoção Tática e Desvio na Oitava Fileira',
      hi: 'रणनीतिक प्यादा प्रमोशन और बैक-रैंक समाप्ति',
      id: 'Promosi Taktis Pengalih & Mat Baris Belakang',
      es: 'Promoción Táctica de Distracción y Mate de Pasillo',
      tr: 'Taktik Piyon Terfisi ile Son Yatay Matı',
      de: 'Taktische Bauernumwandlung und Grundreihenmatt',
      it: 'Promozione Tattica di Deviazione e Matto in Ottava',
      fa: 'ترفیع تاکتیکی پیاده و منحرف‌سازی مدافع عرض آخر',
    },
    backRankBattery2: {
      ar: 'تشتيت المدافع عن الصف الأخير بالبطارية الثقيلة',
      en: 'Heavy-Piece Battery Deflection on the Back Rank',
      ru: 'Отвлечение защитника по последней горизонтали',
      zh: '重子纵队引离与底线绝杀',
      fr: 'Déviation par batterie lourde sur la dernière rangée',
      pt: 'Desvio com Bateria Pesada na Oitava Fileira',
      hi: 'भारी मोहरों की बैटरी से बैक रैंक रक्षक को हटाना',
      id: 'Pengalihan Penjaga Baris Belakang dengan Baterai Berat',
      es: 'Desviación con Batería Pesada en la Última Fila',
      tr: 'Ağır Taş Bataryası ile Son Yatay Saptırması',
      de: 'Schwerfiguren-Batterie zur Grundreihen-Ablenkung',
      it: 'Deviazione con Batteria Pesante sull’Ultima Traversa',
      fa: 'منحرف‌سازی مدافع عرض آخر با باتری سنگین',
    },
    sacrificeFork2: {
      ar: 'تضحية جاذبة تقود إلى شوكة ملكية بالحصان',
      en: 'Attraction Sacrifice into Royal Knight Fork',
      ru: 'Жертва-завлечение под королевскую вилку конём',
      zh: '弃子吸引接皇家马捉双',
      fr: 'Sacrifice d’attraction vers une fourchette royale',
      pt: 'Sacrifício de Atração para Garfo Real de Cavalo',
      hi: 'आकर्षण बलिदान से शाही घोड़ा फ़ॉर्क',
      id: 'Pengorbanan Penarik menuju Garpu Kuda Kerajaan',
      es: 'Sacrificio de Atracción hacia Horquilla Real de Caballo',
      tr: 'Çekici Feda ile Şah-Vezir Çatalı',
      de: 'Hinlenkungsopfer in eine König-Dame-Springergabel',
      it: 'Sacrificio di Attrazione verso Forchetta Reale di Cavallo',
      fa: 'قربانی جاذب به سوی چنگال شاهانه با اسب',
    },
    royalKnightFork: {
      ar: 'شوكة ملكية بالحصان — تهديد مزدوج على الملك وقطعة ثمينة',
      en: 'Royal Knight Fork — Simultaneous Check & Piece Attack',
      ru: 'Королевская вилка конём — шах и нападение на фигуру',
      zh: '皇家捉双 —— 马同时将军并攻击大子',
      fr: 'Fourchette royale du Cavalier — Échec et attaque double',
      pt: 'Garfo Real de Cavalo — Xeque e Ataque Simultâneo',
      hi: 'शाही घोड़ा फ़ॉर्क — एक साथ शह और बड़े मोहरे पर हमला',
      id: 'Garpu Kuda Kerajaan — Skak Sekaligus Serangan Ganda',
      es: 'Horquilla Real de Caballo — Jaque y Ataque Doble',
      tr: 'Şah Çatalı — Aynı Anda Şah ve Taş Tehdidi',
      de: 'Königliche Springergabel — Schach und Doppelangriff',
      it: 'Forchetta Reale di Cavallo — Scacco e Attacco Doppio',
      fa: 'چنگال شاهانه با اسب — کیش و حمله هم‌زمان به مهره ارزشمند',
    },
    discoveredCheckAttack: {
      ar: 'كشف هجوم مع كش مكشوف على الملك لاقتناص قطعة غير محمية',
      en: 'Discovered Check Winning an Unprotected Target',
      ru: 'Вскрытый шах с выигрышем незащищённой фигуры',
      zh: '闪击将军顺手吃掉无保护大子',
      fr: 'Échec à la découverte gagnant une pièce sans défense',
      pt: 'Xeque Descoberto Ganhando Peça Indefesa',
      hi: 'डिस्कवर्ड शह से असुरक्षित मोहरे की जीत',
      id: 'Skak Terbuka Memenangkan Buah Tak Terjaga',
      es: 'Jaque a la Descubierta Ganando Pieza Indefensa',
      tr: 'Açarak Şah ile Korumasız Taşı Kazanma',
      de: 'Abzugsschach mit Gewinn einer ungedeckten Figur',
      it: 'Scacco di Scoperta per Vincere un Pezzo Indifeso',
      fa: 'کیش کشفی با کسب مهره بی‌دفاع حریف',
    },
    skewerAttack: {
      ar: 'سيخ تكتيكي بعيد المدى — إجبار الملك على الانسحاب وكسب القطعة خلفه',
      en: 'Long-Range Skewer — Forcing the King Off the Line',
      ru: 'Сквозной удар — вынужденный отход короля с потерей фигуры',
      zh: '串击战术 —— 逼王躲避并赢得后方子力',
      fr: 'Enfilade à longue portée — Le Roi doit céder la ligne',
      pt: 'Espeto à Longa Distância — Forçando o Rei a Sair da Linha',
      hi: 'लंबी दूरी का स्क्यूअर — राजा को हटने पर मजबूर कर पीछे का मोहरा जीतना',
      id: 'Tusuk Sate Jarak Jauh — Memaksa Raja Minggir',
      es: 'Pincho de Largo Alcance — Forzando al Rey a Apartarse',
      tr: 'Uzun Menzilli Şiş — Şahı Çekerek Arkadaki Taşı Alma',
      de: 'Fernangriff-Spieß — König muss die Linie räumen',
      it: 'Infilata a Lunga Gittata — Il Re Deve Lasciare la Linea',
      fa: 'سیخ‌کباب دوربرد — وادار کردن شاه به کنار رفتن',
    },
    absolutePin: {
      ar: 'ربط مطلق على عمود الملك — شل حركة القطعة الثمينة',
      en: 'Absolute Pin Against the King',
      ru: 'Абсолютная связка по линии короля',
      zh: '绝对牵制 —— 将大子钉死在王前',
      fr: 'Clouage absolu sur la colonne du Roi',
      pt: 'Cravada Absoluta Contra o Rei',
      hi: 'राजा के सामने पूर्ण पिन — मोहरे की चाल बंद',
      id: 'Pin Mutlak Terhadap Raja',
      es: 'Clavada Absoluta Contra el Rey',
      tr: 'Şaha Karşı Mutlak Açmaz',
      de: 'Absolute Fesselung gegen den König',
      it: 'Inchiodatura Assoluta sul Re',
      fa: 'آچمز مطلق روی خط شاه',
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
      pt: 'Mate em 1 — Golpe Decisivo Direto',
      hi: '1 चाल में शहमात — सीधा निर्णायक प्रहार',
      id: 'Mat dalam 1 — Penyelesaian Langsung',
      es: 'Mate en 1 — Remate Decisivo Directo',
      tr: '1 Hamlede Mat — Doğrudan Bitirici Vuruş',
      de: 'Matt in 1 — Direkter Entscheidungsschlag',
      it: 'Matto in 1 — Colpo Decisivo Diretto',
      fa: 'مات در ۱ حرکت — ضربه نهایی مستقیم',
    },
    backRank: {
      ar: 'مات الصف الأخير — استغلال غياب متنفس الملك',
      en: 'Back-Rank Mate — Exploiting Lack of Luft',
      ru: 'Мат по последней горизонтали — отсутствие форточки',
      zh: '底线杀 —— 利用王翼缺少透气格',
      fr: 'Mat du couloir — Exploitation du manque d’air',
      pt: 'Mate do Corredor — Falta de Fuga do Rei',
      hi: 'बैक-रैंक मेट — राजा के लिए हवा की कमी का फायदा',
      id: 'Mat Baris Belakang — Memanfaatkan Ruang Terjebak',
      es: 'Mate del Pasillo — Falta de Escape del Rey',
      tr: 'Son Yatay Matı — Hava Deliği Eksikliği',
      de: 'Grundreihenmatt — Fehlendes Luftloch ausnutzen',
      it: 'Matto del Corridoio — Mancanza di Respiro del Re',
      fa: 'مات عرض آخر — استفاده از نبود خانه فرار',
    },
    fork: {
      ar: 'شوكة تكتيكية — هجوم مزدوج على هدفين في وقت واحد',
      en: 'Tactical Fork — Double Attack on Two Targets',
      ru: 'Тактическая вилка — двойной удар',
      zh: '捉双战术 —— 一招攻击两个目标',
      fr: 'Fourchette tactique — Double attaque simultanée',
      pt: 'Garfo Tático — Ataque Duplo Simultâneo',
      hi: 'रणनीतिक फ़ॉर्क — दो लक्ष्यों पर एक साथ हमला',
      id: 'Garpu Taktis — Serangan Ganda Sekaligus',
      es: 'Horquilla Táctica — Ataque Doble Simultáneo',
      tr: 'Taktik Çatal — İki Hedefe Çifte Saldırı',
      de: 'Taktische Gabel — Doppelangriff auf zwei Ziele',
      it: 'Forchetta Tattica — Attacco Doppio Simultaneo',
      fa: 'چنگال تاکتیکی — حمله هم‌زمان به دو هدف',
    },
    pin: {
      ar: 'ربط تكتيكي — تقييد المدافع أمام الملك أو قطعة أعلى قيمة',
      en: 'Tactical Pin — Immobilizing the Key Piece',
      ru: 'Связка — ограничение подвижности фигуры',
      zh: '牵制战术 —— 锁死对方关键子力',
      fr: 'Clouage tactique — Immobilisation d’une pièce clé',
      pt: 'Cravada Tática — Imobilizando a Peça-Chave',
      hi: 'रणनीतिक पिन — मुख्य मोहरे को जकड़ना',
      id: 'Pin Taktis — Melumpuhkan Buah Kunci',
      es: 'Clavada Táctica — Inmovilizar la Pieza Clave',
      tr: 'Taktik Açmaz — Kilit Taşı Hareketsiz Bırakma',
      de: 'Taktische Fesselung — Schlüsselfigur lähmen',
      it: 'Inchiodatura Tattica — Immobilizzare il Pezzo Chiave',
      fa: 'آچمز تاکتیکی — قفل کردن مهره کلیدی',
    },
    discovered: {
      ar: 'كشف هجوم — فتح الخط بتحريك القطعة الحاجبة',
      en: 'Discovered Attack — Unleashing a Masked Piece',
      ru: 'Вскрытое нападение — открытие линии скрытой фигуре',
      zh: '闪击战术 —— 移开遮挡子发动双重威胁',
      fr: 'Attaque à la découverte — Libération d’une ligne cachée',
      pt: 'Ataque Descoberto — Liberando Linha Oculta',
      hi: 'डिस्कवर्ड हमला — छिपे हुए मोहरे की रेखा खोलना',
      id: 'Serangan Terbuka — Membuka Jalur Tersembunyi',
      es: 'Ataque a la Descubierta — Liberar Línea Oculta',
      tr: 'Açarak Saldırı — Gizli Hattı Açma',
      de: 'Abzugsangriff — Verdeckte Linie freigeben',
      it: 'Attacco di Scoperta — Liberare una Linea Nascosta',
      fa: 'حمله کشفی — گشودن خط مهره پنهان',
    },
    skewer: {
      ar: 'سيخ تكتيكي — مهاجمة القطعة الأمامية لاقتناص ما خلفها',
      en: 'Tactical Skewer — Piercing Through Aligned Targets',
      ru: 'Сквозной удар — атака выстроенных по линии фигур',
      zh: '串击战术 —— 穿透同线高价值子力',
      fr: 'Enfilade — Pénétration sur une ligne alignée',
      pt: 'Espeto Tático — Atravessando Peças Alinhadas',
      hi: 'रणनीतिक स्क्यूअर — आगे के बड़े मोहरे के पीछे वार',
      id: 'Tusuk Sate Taktis — Menembus Buah Sejajar',
      es: 'Pincho Táctico — Atravesar Piezas Alineadas',
      tr: 'Taktik Şiş — Hizalanmış Taşları Delme',
      de: 'Taktischer Spieß — Aufgereihte Figuren durchstoßen',
      it: 'Infilata Tattica — Colpire Pezzi Allineati',
      fa: 'سیخ‌کباب تاکتیکی — نفوذ از پشت مهره جلویی',
    },
    sacrifice: {
      ar: 'تضحية حاسمة — التنازل عن قطعة لهدم دفاعات الملك',
      en: 'Decisive Sacrifice — Breaking the Defensive Shield',
      ru: 'Решающая жертва — разрушение обороны короля',
      zh: '决定性弃子 —— 摧毁对手防守屏障',
      fr: 'Sacrifice décisif — Destruction du bouclier défensif',
      pt: 'Sacrifício Decisivo — Quebrando o Escudo Defensivo',
      hi: 'निर्णायक बलिदान — सुरक्षा कवच तोड़ना',
      id: 'Pengorbanan Penentu — Menghancurkan Perisai Raja',
      es: 'Sacrificio Decisivo — Romper el Escudo Defensivo',
      tr: 'Belirleyici Feda — Savunma Kalkanını Yıkma',
      de: 'Entscheidendes Opfer — Schutzschild brechen',
      it: 'Sacrificio Decisivo — Abbattere lo Scudo Difensivo',
      fa: 'قربانی تعیین‌کننده — درهم شکستن سپر دفاعی',
    },
    mateIn2: {
      ar: 'مات في نقلتين — مناورة إجبارية مترابطة',
      en: 'Mate in 2 — Forced Two-Move Combination',
      ru: 'Мат в 2 хода — форсированная комбинация',
      zh: '两步杀 —— 连续强制杀棋组合',
      fr: 'Mat en 2 coups — Combinaison forcée',
      pt: 'Mate em 2 — Combinação Forçada',
      hi: '2 चाल में शहमात — बाध्यकारी संयोजन',
      id: 'Mat dalam 2 — Kombinasi Paksa Dua Langkah',
      es: 'Mate en 2 — Combinación Forzada',
      tr: '2 Hamlede Mat — Zorunlu Kombinasyon',
      de: 'Matt in 2 — Erzwungene Kombination',
      it: 'Matto in 2 — Combinazione Forzata',
      fa: 'مات در ۲ حرکت — ترکیب اجباری دوحرکتی',
    },
    deflection: {
      ar: 'تشتيت المدافع — سحب القطعة الحامية بعيداً عن واجبها',
      en: 'Deflection — Drawing the Overloaded Defender Away',
      ru: 'Отвлечение — устранение перегруженного защитника',
      zh: '引离战术 —— 将超负荷防守子调离要害',
      fr: 'Déviation — Éloigner le défenseur surchargé',
      pt: 'Desvio — Afastando o Defensor Sobrecarregado',
      hi: 'डिफ्लेक्शन — अतिभारित रक्षक को हटाना',
      id: 'Pengalihan — Menarik Penjaga yang Kelebihan Beban',
      es: 'Desviación — Alejar al Defensor Sobrecargado',
      tr: 'Saptırma — Aşırı Yüklü Savunmacıyı Çekme',
      de: 'Ablenkung — Überlasteten Verteidiger weglocken',
      it: 'Deviazione — Allontanare il Difensore Sovraccarico',
      fa: 'منحرف‌سازی — دور کردن مدافع پربار از وظیفه',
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
  const sidePair = SIDE_LABELS[lang];
  const attackerLabel = turn === 'w' ? sidePair.w : sidePair.b;
  const defenderLabel = turn === 'w' ? sidePair.b : sidePair.w;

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

  const motifLabel = getMotifHeading(puzzle.theme, subtype, lang);
  const strategicByLang: Record<SupportedLanguage, string> = {
    ar: ideasAr[puzzle.theme],
    en: ideasEn[puzzle.theme],
    ru: `Позиция короля соперника (${enemyKingSq}) уязвима к мотиву «${motifLabel}». ${attackerLabel} использует координацию фигур и форсированные угрозы (шах, связка или отвлечение), чтобы мгновенно решить исход партии.`,
    zh: `对手位于 ${enemyKingSq} 的王暴露在战术打击范围内。${attackerLabel}应利用子力协同与强制手段（将军、牵制或引离）直接打破防线并锁定胜局。`,
    fr: `Le Roi adverse en ${enemyKingSq} souffre d'une vulnérabilité tactique exploitable immédiatement par ${attackerLabel} grâce à une coordination précise et des coups forcés.`,
    pt: `O Rei adversário em ${enemyKingSq} está exposto ao motivo «${motifLabel}». ${attackerLabel} aproveita a coordenação das peças com lances forçados para decidir a posição imediatamente.`,
    hi: `${enemyKingSq} पर स्थित प्रतिद्वंद्वी के राजा पर «${motifLabel}» लागू होता है। ${attackerLabel} सटीक मोहरा तालमेल और बाध्यकारी चालों से तुरंत निर्णायक बढ़त हासिल करता है।`,
    id: `Raja lawan di ${enemyKingSq} rentan terhadap motif «${motifLabel}». ${attackerLabel} memanfaatkan koordinasi buah dan langkah paksa untuk menuntaskan posisi seketika.`,
    es: `El Rey rival en ${enemyKingSq} queda expuesto al motivo «${motifLabel}». ${attackerLabel} aprovecha la coordinación de piezas con jugadas forzadas para decidir al instante.`,
    tr: `${enemyKingSq} karesindeki rakip şahı «${motifLabel}» temasına açık durumda. ${attackerLabel}, taş uyumu ve zorunlu tehditlerle konumu hemen kazanca taşır.`,
    de: `Der gegnerische König auf ${enemyKingSq} ist anfällig für «${motifLabel}». ${attackerLabel} nutzt präzises Zusammenspiel und erzwungene Züge zum sofortigen Gewinn.`,
    it: `Il Re avversario in ${enemyKingSq} è vulnerabile al tema «${motifLabel}». ${attackerLabel} sfrutta la coordinazione dei pezzi con mosse forzate per chiudere subito la partita.`,
    fa: `شاه حریف در خانه ${enemyKingSq} در معرض الگوی «${motifLabel}» قرار دارد. ${attackerLabel} با هماهنگی مهره‌ها و ضربات اجباری فوراً وضعیت را به سود خود یکسره می‌کند.`,
  };

  const counterplayByLang: Record<SupportedLanguage, string> = {
    ar: 'أي نقلة هادئة أو غير إجبارية تمنح الخصم وقتاً لفتح متنفس للملك أو تفعيل قطعه الثقيلة للدفاع، لذا يجب اختيار الضربة الإجبارية التي تقيد خيارات الخصم تماماً.',
    en: 'Quiet moves give the defender tempo to create luft, interpose, or counterattack; only the forcing tactical sequence leaves zero defensive resources.',
    ru: 'Тихий ход даст сопернику темп для защиты и создания форточки; только форсированный удар лишает его контригры.',
    zh: '缓着会让防守方获得喘息并组织反击，唯有强制着法才能彻底剥夺对手的防守资源。',
    fr: 'Un coup calme laisserait le temps à l’adversaire de se dégager ; seule la séquence forcée neutralise toute défense.',
    pt: 'Lances passivos dão tempo ao defensor para escapar ou contra-atacar; apenas a sequência forçada elimina toda defesa.',
    hi: 'धीमी चाल प्रतिद्वंद्वी को बचाव का समय दे देती है; केवल बाध्यकारी रणनीति ही सभी रक्षात्मक विकल्प समाप्त करती है।',
    id: 'Langkah pasif memberi lawan waktu bertahan; hanya rangkaian taktik memaksa yang menutup semua opsi pertahanan.',
    es: 'Las jugadas pasivas dan tiempo al defensor; solo la secuencia forzada anula todo recurso defensivo.',
    tr: 'Sakin hamleler rakibe savunma ve nefes alanı bırakır; yalnızca zorunlu taktik seri tüm savunmayı çökertir.',
    de: 'Ruhige Züge geben dem Verteidiger Zeit zur Gegenwehr; nur die erzwungene Folge lässt keinerlei Verteidigung zu.',
    it: 'Le mosse tranquille concedono tempo alla difesa; solo la sequenza forzata annulla ogni risorsa avversaria.',
    fa: 'حرکات آرام به مدافع فرصت فرار یا ضدحمله می‌دهند؛ تنها سلسله حرکات اجباری تمامی راه‌های دفاع را می‌بندد.',
  };

  const keyPrincipleByTheme: Record<PuzzleTheme, Record<SupportedLanguage, string>> = {
    mateIn1: {
      ar: 'مبدأ التنسيق الإجباري: تقييد منافذ الملك قبل الضربة الأخيرة.',
      en: 'Mating Net Principle: Seal every escape square with coordinated pieces.',
      ru: 'Принцип матовой сети: перекрытие всех полей отступления.',
      zh: '杀网原则：用协同子力封锁所有逃跑格。',
      fr: 'Principe du filet de mat : contrôler chaque case de fuite.',
      pt: 'Princípio da Rede de Mate: vede cada casa de fuga com peças coordenadas.',
      hi: 'मेटिंग नेट सिद्धांत: तालमेल वाले मोहरों से राजा के हर भागने के वर्ग को बंद करें।',
      id: 'Prinsip Jaring Mat: tutup seluruh petak pelarian dengan koordinasi buah.',
      es: 'Principio de Red de Mate: sella cada casilla de escape coordinando piezas.',
      tr: 'Mat Ağı İlkesi: Tüm kaçış karelerini uyumlu taşlarla kapatın.',
      de: 'Mattnetz-Prinzip: Jedes Fluchtfeld durch koordiniertes Zusammenspiel abriegeln.',
      it: 'Principio della Rete di Matto: controlla ogni casa di fuga.',
      fa: 'اصل تور مات: تمامی خانه‌های فرار را با هماهنگی مهره‌ها ببندید.',
    },
    backRank: {
      ar: 'مبدأ الصف الأخير: المعاقبة الفورية لغياب متنفس الملك.',
      en: 'Back-Rank Principle: Punish an unventilated back rank with heavy pieces.',
      ru: 'Принцип последней линии: наказание за отсутствие форточки.',
      zh: '底线原则：重子惩罚无透气格的底线王。',
      fr: 'Principe du couloir : punir l’absence d’air sur la dernière rangée.',
      pt: 'Princípio da Oitava Fileira: puna a falta de saída com peças pesadas.',
      hi: 'बैक-रैंक सिद्धांत: बिना हवा वाले अंतिम रैंक को भारी मोहरों से दंडित करें।',
      id: 'Prinsip Baris Belakang: hukum raja tanpa celah udara dengan buah berat.',
      es: 'Principio del Pasillo: castiga la falta de aire con piezas pesadas.',
      tr: 'Son Yatay İlkesi: Hava deliği olmayan son yatayı ağır taşlarla cezalandırın.',
      de: 'Grundreihen-Prinzip: Ein fehlendes Luftloch sofort mit Schwerfiguren bestrafen.',
      it: 'Principio dell’Ottava Traversa: punisci la mancanza di respiro con i pezzi pesanti.',
      fa: 'اصل عرض آخر: نبود خانه تنفس را بلافاصله با مهره‌های سنگین مجازات کنید.',
    },
    fork: {
      ar: 'مبدأ الشوكة: مهاجمة هدفين متزامنين لا يمكن حمايتهما معاً.',
      en: 'Double-Attack Principle: Two simultaneous threats beat a single defense.',
      ru: 'Принцип вилки: две одновременные угрозы сильнее одной защиты.',
      zh: '捉双原则：双重同步威胁无法同时化解。',
      fr: 'Principe de double attaque : deux menaces simultanées sont imparables.',
      pt: 'Princípio do Ataque Duplo: duas ameaças simultâneas superam uma defesa.',
      hi: 'दोहरे हमले का सिद्धांत: एक साथ दो ख़तरों से एक रक्षा हार जाती है।',
      id: 'Prinsip Serangan Ganda: dua ancaman serentak tak bisa ditahan sekaligus.',
      es: 'Principio de Ataque Doble: dos amenazas simultáneas superan una defensa.',
      tr: 'Çifte Saldırı İlkesi: Aynı anda iki tehdit tek savunmayı aşar.',
      de: 'Doppelangriffs-Prinzip: Zwei gleichzeitige Drohungen überfordern die Verteidigung.',
      it: 'Principio del Doppio Attacco: due minacce simultanee battono una sola difesa.',
      fa: 'اصل حمله دوگانه: دو تهدید هم‌زمان از یک دفاع عبور می‌کنند.',
    },
    pin: {
      ar: 'مبدأ الربط: الخط المستقيم يحول القطعة المربوطة إلى هدف عاجز.',
      en: 'Pinning Principle: A pinned piece is only an illusion of defense.',
      ru: 'Принцип связки: связанная фигура не способна полноценно защищать.',
      zh: '牵制原则：被绝对牵制的子力无法发挥防守作用。',
      fr: 'Principe du clouage : une pièce clouée ne peut plus défendre efficacement.',
      pt: 'Princípio da Cravada: uma peça cravada é apenas ilusão de defesa.',
      hi: 'पिन सिद्धांत: पिन हुआ मोहरा केवल दिखावटी रक्षा करता है।',
      id: 'Prinsip Pin: buah yang terpin tidak mampu bertahan secara efektif.',
      es: 'Principio de Clavada: una pieza clavada es una falsa defensa.',
      tr: 'Açmaz İlkesi: Açmazdaki taş gerçek bir savunma sağlayamaz.',
      de: 'Fesselungs-Prinzip: Eine gefesselte Figur verteidigt nur scheinbar.',
      it: 'Principio dell’Inchiodatura: un pezzo inchiodato non difende davvero.',
      fa: 'اصل آچمز: مهره آچمز شده تنها توهم دفاع دارد.',
    },
    discovered: {
      ar: 'مبدأ الكشف: اجعل القطعة المغادرة تهدد هدفاً آخر أثناء فتح الخط.',
      en: 'Discovered Tempo Principle: Combine an uncovered line with a secondary threat.',
      ru: 'Принцип вскрытого удара: освобождение линии с созданием новой угрозы.',
      zh: '闪击原则：让让路子与后方子同时制造威胁。',
      fr: 'Principe de découverte : libérer une ligne tout en créant une seconde menace.',
      pt: 'Princípio Descoberto: abra a linha criando uma segunda ameaça.',
      hi: 'डिस्कवर्ड टेम्पो सिद्धांत: छिपी रेखा खोलते हुए दूसरा ख़तरा पैदा करें।',
      id: 'Prinsip Tempo Terbuka: buka garis sekaligus ciptakan ancaman kedua.',
      es: 'Principio a la Descubierta: abre una línea generando una segunda amenaza.',
      tr: 'Açarak Saldırı İlkesi: Hattı açarken ikinci bir tehdit oluşturun.',
      de: 'Abzugs-Prinzip: Eine verdeckte Linie öffnen und zugleich eine zweite Drohung schaffen.',
      it: 'Principio di Scoperta: libera una linea creando una seconda minaccia.',
      fa: 'اصل حمله کشفی: با باز کردن خط، تهدید دومی نیز ایجاد کنید.',
    },
    skewer: {
      ar: 'مبدأ السيخ: هاجم القطعة الأعلى قيمة أولاً لتجبرها على كشف ما خلفها.',
      en: 'Skewer Principle: Strike the front high-value piece to claim what hides behind.',
      ru: 'Принцип сквозного удара: удар по ценной фигуре впереди ради добычи позади.',
      zh: '串击原则：先攻前方高价子力，迫使其暴露后方目标。',
      fr: 'Principe d’enfilade : attaquer la pièce de tête pour capturer celle derrière.',
      pt: 'Princípio do Espeto: ataque a peça valiosa da frente para capturar a de trás.',
      hi: 'स्क्यूअर सिद्धांत: आगे के कीमती मोहरे पर वार कर पीछे छिपे मोहरे को जीतें।',
      id: 'Prinsip Tusuk Sate: serang buah bernilai tinggi di depan untuk merebut yang di belakang.',
      es: 'Principio del Pincho: ataca la pieza valiosa delantera para capturar la trasera.',
      tr: 'Şiş İlkesi: Öndeki değerli taşa saldırıp arkasındakini kazanın.',
      de: 'Spieß-Prinzip: Die vordere wertvolle Figur angreifen, um die dahinter zu gewinnen.',
      it: 'Principio dell’Infilata: colpisci il pezzo davanti per catturare quello dietro.',
      fa: 'اصل سیخ‌کباب: به مهره ارزشمند جلویی حمله کنید تا مهره عقبی را بگیرید.',
    },
    sacrifice: {
      ar: 'مبدأ التضحية التكتيكية: تدمير البنية الدفاعية أهم من الحفاظ على المادة.',
      en: 'Destruction Principle: King safety and tempo outweigh temporary material.',
      ru: 'Принцип жертвы: атака на короля важнее временного материала.',
      zh: '弃子原则：王的安全与先手价值高于暂时的子力得失。',
      fr: 'Principe de sacrifice : l’attaque sur le Roi prime sur le matériel temporaire.',
      pt: 'Princípio do Sacrifício: segurança do Rei e iniciativa valem mais que material temporário.',
      hi: 'बलिदान सिद्धांत: राजा पर हमला और टेम्पो अस्थायी सामग्री से अधिक महत्वपूर्ण हैं।',
      id: 'Prinsip Pengorbanan: keamanan raja dan tempo lebih berharga dari materi sementara.',
      es: 'Principio de Destrucción: el ataque al Rey vale más que el material temporal.',
      tr: 'Feda İlkesi: Şah güvenliği ve tempo geçici materyalden önemlidir.',
      de: 'Opfer-Prinzip: Königsangriff und Tempo wiegen schwerer als vorübergehendes Material.',
      it: 'Principio del Sacrificio: l’attacco al Re vale più del materiale temporaneo.',
      fa: 'اصل قربانی: حمله به شاه و ابتکار عمل از مهره موقت باارزش‌تر است.',
    },
    mateIn2: {
      ar: 'مبدأ النقلات الإجبارية: احسب رد الخصم الوحيد قبل التضحية.',
      en: 'Forcing Calculation: Verify every forced reply before committing.',
      ru: 'Форсированный расчёт: проверяйте единственный ответ соперника до конца.',
      zh: '强制计算：在走子前算清对手的唯一强制应着。',
      fr: 'Calcul forcé : vérifiez l’unique réplique adverse jusqu’au mat.',
      pt: 'Cálculo Forçado: confirme toda resposta obrigatória antes de sacrificar.',
      hi: 'बाध्यकारी गणना: बलिदान से पहले प्रतिद्वंद्वी के हर मजबूर उत्तर की जाँच करें।',
      id: 'Kalkulasi Paksa: pastikan setiap balasan paksa lawan sebelum melangkah.',
      es: 'Cálculo Forzado: verifica cada respuesta única antes de ejecutar.',
      tr: 'Zorunlu Hesaplama: Oynamadan önce rakibin zorunlu yanıtını doğrulayın.',
      de: 'Forcierte Berechnung: Jede erzwungene Antwort bis zum Matt vorausberechnen.',
      it: 'Calcolo Forzato: verifica ogni risposta obbligata fino allo scacco matto.',
      fa: 'محاسبه اجباری: پیش از اجرا، تنها پاسخ اجباری حریف را تا مات بررسی کنید.',
    },
    deflection: {
      ar: 'مبدأ التشتيت: القطعة المثقلة بمهمتين تنهار عند سحبها لإحداهما.',
      en: 'Overload Principle: One defender cannot guard two vital tasks simultaneously.',
      ru: 'Принцип перегрузки: одна фигура не выдерживает двойной нагрузки.',
      zh: '过载引离原则：单一防守子无法同时兼顾两项重任。',
      fr: 'Principe de surcharge : un défenseur unique cède sous deux responsabilités.',
      pt: 'Princípio da Sobrecarga: um único defensor não sustenta duas tarefas vitais.',
      hi: 'ओवरलोड सिद्धांत: एक रक्षक एक साथ दो महत्वपूर्ण जिम्मेदारियां नहीं निभा सकता।',
      id: 'Prinsip Beban Berlebih: satu penjaga tidak mampu mengawal dua tugas vital sekaligus.',
      es: 'Principio de Sobrecarga: un solo defensor no puede cubrir dos tareas vitales.',
      tr: 'Aşırı Yük İlkesi: Tek bir savunma taşı aynı anda iki kritik görevi üstlenemez.',
      de: 'Überlastungs-Prinzip: Ein Verteidiger kann nicht zwei lebenswichtige Aufgaben gleichzeitig erfüllen.',
      it: 'Principio del Sovraccarico: un solo difensore non può assolvere due compiti vitali.',
      fa: 'اصل اضافه‌بار: یک مدافع نمی‌تواند هم‌زمان دو وظیفه حیاتی را انجام دهد.',
    },
  };

  return {
    strategicIdea: strategicByLang[lang],
    counterplayNote: counterplayByLang[lang],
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
      const promoClause = moveObj.promotion ? ` مع الترقية إلى ${pieceNames[moveObj.promotion]}` : '';
      const outcomeClause = isCheckmate
        ? ' — محققاً كش مات حاسمة!'
        : isCheck
        ? ' مع كش مباشر للملك يُقيّد خيارات الرد.'
        : isSolverMove
        ? ' لفرض تهديد مزدوج حاسم أو شل حركة الخصم.'
        : ' مما يفتح الطريق أمام الضربة الحاسمة التالية.';
      note = `${actionVerb} ${actor} من ${from} إلى ${to} (${moveObj.san})${captureClause}${promoClause}${outcomeClause}`;
    } else if (language === 'fa') {
      const lead = isSolverMove ? 'حرکت' : 'پاسخ اجباری:';
      const cap = capturedName ? ` و گرفتن ${capturedName}` : '';
      const outcome = isCheckmate ? ' — کیش و مات قطعی!' : isCheck ? ' با کیش مستقیم.' : '.';
      note = `${lead} ${actor} از ${from} به ${to} (${moveObj.san})${cap}${outcome}`;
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
    } else if (language === 'fr') {
      const lead = isSolverMove ? 'Jouez' : 'Réponse forcée :';
      const cap = capturedName ? ` en capturant (${capturedName})` : '';
      const outcome = isCheckmate ? ' — échec et mat !' : isCheck ? ' avec échec.' : '.';
      note = `${lead} ${actor} ${from} → ${to} (${moveObj.san})${cap}${outcome}`;
    } else if (language === 'pt') {
      const lead = isSolverMove ? 'Jogue' : 'Resposta forçada:';
      const cap = capturedName ? ` capturando (${capturedName})` : '';
      const outcome = isCheckmate ? ' — xeque-mate!' : isCheck ? ' com xeque.' : '.';
      note = `${lead} ${actor} ${from} → ${to} (${moveObj.san})${cap}${outcome}`;
    } else if (language === 'hi') {
      const lead = isSolverMove ? 'चाल' : 'बाध्य उत्तर:';
      const cap = capturedName ? ` (${capturedName} को मारते हुए)` : '';
      const outcome = isCheckmate ? ' — शहमात!' : isCheck ? ' (शह)।' : '।';
      note = `${lead} ${actor} ${from} → ${to} (${moveObj.san})${cap}${outcome}`;
    } else if (language === 'id') {
      const lead = isSolverMove ? 'Mainkan' : 'Balasan paksa:';
      const cap = capturedName ? ` menangkap (${capturedName})` : '';
      const outcome = isCheckmate ? ' — skakmat!' : isCheck ? ' dengan skak.' : '.';
      note = `${lead} ${actor} ${from} → ${to} (${moveObj.san})${cap}${outcome}`;
    } else if (language === 'es') {
      const lead = isSolverMove ? 'Juega' : 'Respuesta forzada:';
      const cap = capturedName ? ` capturando (${capturedName})` : '';
      const outcome = isCheckmate ? ' — ¡jaque mate!' : isCheck ? ' con jaque.' : '.';
      note = `${lead} ${actor} ${from} → ${to} (${moveObj.san})${cap}${outcome}`;
    } else if (language === 'tr') {
      const lead = isSolverMove ? 'Oyna' : 'Zorunlu yanıt:';
      const cap = capturedName ? ` (${capturedName} alarak)` : '';
      const outcome = isCheckmate ? ' — şah mat!' : isCheck ? ' şah ile.' : '.';
      note = `${lead} ${actor} ${from} → ${to} (${moveObj.san})${cap}${outcome}`;
    } else if (language === 'de') {
      const lead = isSolverMove ? 'Zug' : 'Erzwungene Antwort:';
      const cap = capturedName ? ` schlägt (${capturedName})` : '';
      const outcome = isCheckmate ? ' — Schachmatt!' : isCheck ? ' mit Schach.' : '.';
      note = `${lead} ${actor} ${from} → ${to} (${moveObj.san})${cap}${outcome}`;
    } else if (language === 'it') {
      const lead = isSolverMove ? 'Gioca' : 'Risposta forzata:';
      const cap = capturedName ? ` catturando (${capturedName})` : '';
      const outcome = isCheckmate ? ' — scacco matto!' : isCheck ? ' con scacco.' : '.';
      note = `${lead} ${actor} ${from} → ${to} (${moveObj.san})${cap}${outcome}`;
    } else {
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
