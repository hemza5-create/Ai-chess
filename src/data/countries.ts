import type { SupportedLanguage } from '../i18n/translations.ts';

export interface CountryOption {
  code: string;
  flag: string;
  names: Record<SupportedLanguage, string>;
}

export const COUNTRY_OPTIONS: CountryOption[] = [
  {
    code: 'DZ',
    flag: '🇩🇿',
    names: {
      ar: 'الجزائر', en: 'Algeria', ru: 'Алжир', zh: '阿尔及利亚', fr: 'Algérie',
      pt: 'Argélia', hi: 'अल्जीरिया', id: 'Aljazair', es: 'Argelia', tr: 'Cezayir', de: 'Algerien', it: 'Algeria', fa: 'الجزایر',
    },
  },
  {
    code: 'SA',
    flag: '🇸🇦',
    names: {
      ar: 'السعودية', en: 'Saudi Arabia', ru: 'Саудовская Аравия', zh: '沙特阿拉伯', fr: 'Arabie saoudite',
      pt: 'Arábia Saudita', hi: 'सऊदी अरब', id: 'Arab Saudi', es: 'Arabia Saudita', tr: 'Suudi Arabistan', de: 'Saudi-Arabien', it: 'Arabia Saudita', fa: 'عربستان سعودی',
    },
  },
  {
    code: 'EG',
    flag: '🇪🇬',
    names: {
      ar: 'مصر', en: 'Egypt', ru: 'Египет', zh: '埃及', fr: 'Égypte',
      pt: 'Egito', hi: 'मिस्र', id: 'Mesir', es: 'Egipto', tr: 'Mısır', de: 'Ägypten', it: 'Egitto', fa: 'مصر',
    },
  },
  {
    code: 'MA',
    flag: '🇲🇦',
    names: {
      ar: 'المغرب', en: 'Morocco', ru: 'Марокко', zh: '摩洛哥', fr: 'Maroc',
      pt: 'Marrocos', hi: 'मोरक्को', id: 'Maroko', es: 'Marruecos', tr: 'Fas', de: 'Marokko', it: 'Marocco', fa: 'مراکش',
    },
  },
  {
    code: 'TN',
    flag: '🇹🇳',
    names: {
      ar: 'تونس', en: 'Tunisia', ru: 'Тунис', zh: '突尼斯', fr: 'Tunisie',
      pt: 'Tunísia', hi: 'ट्यूनीशिया', id: 'Tunisia', es: 'Túnez', tr: 'Tunus', de: 'Tunesien', it: 'Tunisia', fa: 'تونس',
    },
  },
  {
    code: 'AE',
    flag: '🇦🇪',
    names: {
      ar: 'الإمارات', en: 'UAE', ru: 'ОАЭ', zh: '阿联酋', fr: 'Émirats arabes unis',
      pt: 'Emirados Árabes Unidos', hi: 'संयुक्त अरब अमीरात', id: 'UEA', es: 'Emiratos Árabes Unidos', tr: 'BAE', de: 'Vereinigte Arabische Emirate', it: 'Emirati Arabi Uniti', fa: 'امارات متحده عربی',
    },
  },
  {
    code: 'QA',
    flag: '🇶🇦',
    names: {
      ar: 'قطر', en: 'Qatar', ru: 'Катар', zh: '卡塔尔', fr: 'Qatar',
      pt: 'Catar', hi: 'कतर', id: 'Qatar', es: 'Catar', tr: 'Katar', de: 'Katar', it: 'Qatar', fa: 'قطر',
    },
  },
  {
    code: 'KW',
    flag: '🇰🇼',
    names: {
      ar: 'الكويت', en: 'Kuwait', ru: 'Кувейт', zh: '科威特', fr: 'Koweït',
      pt: 'Kuwait', hi: 'कुवैत', id: 'Kuwait', es: 'Kuwait', tr: 'Kuveyt', de: 'Kuwait', it: 'Kuwait', fa: 'کویت',
    },
  },
  {
    code: 'JO',
    flag: '🇯🇴',
    names: {
      ar: 'الأردن', en: 'Jordan', ru: 'Иордания', zh: '约旦', fr: 'Jordanie',
      pt: 'Jordânia', hi: 'जॉर्डन', id: 'Yordania', es: 'Jordania', tr: 'Ürdün', de: 'Jordanien', it: 'Giordania', fa: 'اردن',
    },
  },
  {
    code: 'IQ',
    flag: '🇮🇶',
    names: {
      ar: 'العراق', en: 'Iraq', ru: 'Ирак', zh: '伊拉克', fr: 'Irak',
      pt: 'Iraque', hi: 'इराक', id: 'Irak', es: 'Irak', tr: 'Irak', de: 'Irak', it: 'Iraq', fa: 'عراق',
    },
  },
  {
    code: 'LB',
    flag: '🇱🇧',
    names: {
      ar: 'لبنان', en: 'Lebanon', ru: 'Ливан', zh: '黎巴嫩', fr: 'Liban',
      pt: 'Líbano', hi: 'लेबनान', id: 'Lebanon', es: 'Líbano', tr: 'Lübnan', de: 'Libanon', it: 'Libano', fa: 'لبنان',
    },
  },
  {
    code: 'US',
    flag: '🇺🇸',
    names: {
      ar: 'الولايات المتحدة', en: 'United States', ru: 'США', zh: '美国', fr: 'États-Unis',
      pt: 'Estados Unidos', hi: 'संयुक्त राज्य अमेरिका', id: 'Amerika Serikat', es: 'Estados Unidos', tr: 'Amerika Birleşik Devletleri', de: 'Vereinigte Staaten', it: 'Stati Uniti', fa: 'ایالات متحده',
    },
  },
  {
    code: 'GB',
    flag: '🇬🇧',
    names: {
      ar: 'المملكة المتحدة', en: 'United Kingdom', ru: 'Великобритания', zh: '英国', fr: 'Royaume-Uni',
      pt: 'Reino Unido', hi: 'यूनाइटेड किंगडम', id: 'Britania Raya', es: 'Reino Unido', tr: 'Birleşik Krallık', de: 'Vereinigtes Königreich', it: 'Regno Unito', fa: 'بریتانیا',
    },
  },
  {
    code: 'FR',
    flag: '🇫🇷',
    names: {
      ar: 'فرنسا', en: 'France', ru: 'Франция', zh: '法国', fr: 'France',
      pt: 'França', hi: 'फ़्रांस', id: 'Prancis', es: 'Francia', tr: 'Fransa', de: 'Frankreich', it: 'Francia', fa: 'فرانسه',
    },
  },
  {
    code: 'DE',
    flag: '🇩🇪',
    names: {
      ar: 'ألمانيا', en: 'Germany', ru: 'Германия', zh: '德国', fr: 'Allemagne',
      pt: 'Alemanha', hi: 'जर्मनी', id: 'Jerman', es: 'Alemania', tr: 'Almanya', de: 'Deutschland', it: 'Germania', fa: 'آلمان',
    },
  },
  {
    code: 'ES',
    flag: '🇪🇸',
    names: {
      ar: 'إسبانيا', en: 'Spain', ru: 'Испания', zh: '西班牙', fr: 'Espagne',
      pt: 'Espanha', hi: 'स्पेन', id: 'Spanyol', es: 'España', tr: 'İspanya', de: 'Spanien', it: 'Spagna', fa: 'اسپانیا',
    },
  },
  {
    code: 'IT',
    flag: '🇮🇹',
    names: {
      ar: 'إيطاليا', en: 'Italy', ru: 'Италия', zh: '意大利', fr: 'Italie',
      pt: 'Itália', hi: 'इटली', id: 'Italia', es: 'Italia', tr: 'İtalya', de: 'Italien', it: 'Italia', fa: 'ایتالیا',
    },
  },
  {
    code: 'RU',
    flag: '🇷🇺',
    names: {
      ar: 'روسيا', en: 'Russia', ru: 'Россия', zh: '俄罗斯', fr: 'Russie',
      pt: 'Rússia', hi: 'रूस', id: 'Rusia', es: 'Rusia', tr: 'Rusya', de: 'Russland', it: 'Russia', fa: 'روسیه',
    },
  },
  {
    code: 'CN',
    flag: '🇨🇳',
    names: {
      ar: 'الصين', en: 'China', ru: 'Китай', zh: '中国', fr: 'Chine',
      pt: 'China', hi: 'चीन', id: 'Tiongkok', es: 'China', tr: 'Çin', de: 'China', it: 'Cina', fa: 'چین',
    },
  },
  {
    code: 'IN',
    flag: '🇮🇳',
    names: {
      ar: 'الهند', en: 'India', ru: 'Индия', zh: '印度', fr: 'Inde',
      pt: 'Índia', hi: 'भारत', id: 'India', es: 'India', tr: 'Hindistan', de: 'Indien', it: 'India', fa: 'هند',
    },
  },
  {
    code: 'TR',
    flag: '🇹🇷',
    names: {
      ar: 'تركيا', en: 'Turkey', ru: 'Турция', zh: '土耳其', fr: 'Turquie',
      pt: 'Turquia', hi: 'तुर्किये', id: 'Turki', es: 'Turquía', tr: 'Türkiye', de: 'Türkei', it: 'Turchia', fa: 'ترکیه',
    },
  },
  {
    code: 'BR',
    flag: '🇧🇷',
    names: {
      ar: 'البرازيل', en: 'Brazil', ru: 'Бразилия', zh: '巴西', fr: 'Brésil',
      pt: 'Brasil', hi: 'ब्राज़ील', id: 'Brasil', es: 'Brasil', tr: 'Brezilya', de: 'Brasilien', it: 'Brasile', fa: 'برزیل',
    },
  },
  {
    code: 'CA',
    flag: '🇨🇦',
    names: {
      ar: 'كندا', en: 'Canada', ru: 'Канада', zh: '加拿大', fr: 'Canada',
      pt: 'Canadá', hi: 'कनाडा', id: 'Kanada', es: 'Canadá', tr: 'Kanada', de: 'Kanada', it: 'Canada', fa: 'کانادا',
    },
  },
  {
    code: 'NO',
    flag: '🇳🇴',
    names: {
      ar: 'النرويج', en: 'Norway', ru: 'Норвегия', zh: '挪威', fr: 'Norvège',
      pt: 'Noruega', hi: 'नॉर्वे', id: 'Norwegia', es: 'Noruega', tr: 'Norveç', de: 'Norwegen', it: 'Norvegia', fa: 'نروژ',
    },
  },
  {
    code: 'UZ',
    flag: '🇺🇿',
    names: {
      ar: 'أوزبكستان', en: 'Uzbekistan', ru: 'Узбекистан', zh: '乌兹别克斯坦', fr: 'Ouzbékistan',
      pt: 'Uzbequistão', hi: 'उज़्बेकिस्तान', id: 'Uzbekistan', es: 'Uzbekistán', tr: 'Özbekistan', de: 'Usbekistan', it: 'Uzbekistan', fa: 'ازبکستان',
    },
  },
  {
    code: 'JP',
    flag: '🇯🇵',
    names: {
      ar: 'اليابان', en: 'Japan', ru: 'Япония', zh: '日本', fr: 'Japon',
      pt: 'Japão', hi: 'जापान', id: 'Jepang', es: 'Japón', tr: 'Japonya', de: 'Japan', it: 'Giappone', fa: 'ژاپن',
    },
  },
  {
    code: 'INTL',
    flag: '🌐',
    names: {
      ar: 'دولي', en: 'International', ru: 'Международный', zh: '国际', fr: 'International',
      pt: 'Internacional', hi: 'अंतर्राष्ट्रीय', id: 'Internasional', es: 'Internacional', tr: 'Uluslararası', de: 'International', it: 'Internazionale', fa: 'بین‌المللی',
    },
  },
];

export function getCountryByCode(code: string | undefined | null): CountryOption {
  const normalized = (code ?? '').trim().toUpperCase();
  return (
    COUNTRY_OPTIONS.find((c) => c.code === normalized) ??
    COUNTRY_OPTIONS[COUNTRY_OPTIONS.length - 1]
  );
}
