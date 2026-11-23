import type { ArabicToken, PartOfSpeech } from '../types/arabic';
import { stripHarakat } from '../utils/arabicText';

export interface LexiconEntry {
  pos: PartOfSpeech;
  phonetic: string;
  root: string;
  pattern: string;
  meaningTr: string;
  grammarNote?: string;
  stem?: string;
  attachedPronoun?: string;
  attachedPronounMeaning?: string;
}

export type InlineWordMap = Record<
  string,
  | string
  | {
      meaningTr: string;
      pos?: PartOfSpeech;
      phonetic?: string;
      root?: string;
      pattern?: string;
      grammarNote?: string;
      stem?: string;
      attachedPronoun?: string;
    }
>;

export const CLASSICAL_LEXICON: Record<string, LexiconEntry> = {
  // Mîzân-ı Sarfî (Vezin ve Bâb Ölçü Kalıpları)
  'فَعَلَ': {
    pos: 'fiil',
    phonetic: 'fe‘ale',
    root: 'ف - ع - ل',
    pattern: 'فَعَلَ',
    meaningTr: 'yaptı, işledi (Sülâsî Mücerred 1, 2 ve 3. bâb mâzî vezni)',
    grammarNote: 'Sülâsî mücerred mâzî mâlûm müfred müzekker gâib; sarf ilminde temel ölçü (mîzân) kalıbıdır.',
  },
  'أَفْعَلَ': {
    pos: 'fiil',
    phonetic: 'ef‘ale',
    root: 'ف - ع - ل',
    pattern: 'أَفْعَلَ',
    meaningTr: 'yaptırdı, kıldı (İf‘âl bâbı mâzî vezni)',
    grammarNote:
      'Sülâsî mezîd 1. nev‘ 1. bâb (İf‘âl bâbı) mâzî mâlûm vezni; baştaki kat‘ hemzesi ta‘diye (ettirgenlik) bildirir (فَعَلَ = yaptı → أَفْعَلَ = yaptırdı). Harekesiz أَفْعَلُ okunursa: 1) Muzâri nefs-i mütekellim vahde ("ben yaparım"), 2) İsm-i tafdîl ("daha/en çok yapan") olur.',
  },
  'يُفْعِلُ': {
    pos: 'fiil',
    phonetic: 'yuf‘ilu',
    root: 'ف - ع - ل',
    pattern: 'يُفْعِلُ',
    meaningTr: 'yaptırıyor / yaptırır (İf‘âl bâbı muzâri vezni)',
    grammarNote: 'İf‘âl bâbı muzâri mâlûm vezni; rubâî (4 harfli) olduğu için muzâraat harfi dammelidir.',
  },
  'إِفْعَالًا': {
    pos: 'isim',
    phonetic: 'if‘âlen',
    root: 'ف - ع - ل',
    pattern: 'إِفْعَالًا',
    meaningTr: 'yaptırmak (İf‘âl bâbı masdar vezni)',
    grammarNote: 'İf‘âl bâbının kıyâsî masdar ölçüsüdür (مَوْزُونُهُ: إِكْرَامًا).',
  },
  'فَعَّلَ': {
    pos: 'fiil',
    phonetic: 'fe‘‘ale',
    root: 'ف - ع - ل',
    pattern: 'فَعَّلَ',
    meaningTr: 'çokça yaptı / yaptırdı (Tef‘îl bâbı mâzî vezni)',
    grammarNote: 'Sülâsî mezîd 1. nev‘ 2. bâb (Tef‘îl bâbı) mâzî vezni; teksîr (çokluk) ve ta‘diye (ettirgenlik) ifade eder.',
  },
  'فَاعَلَ': {
    pos: 'fiil',
    phonetic: 'fâ‘ale',
    root: 'ف - ع - ل',
    pattern: 'فَاعَلَ',
    meaningTr: 'karşılıklı yaptı (Mufâ‘ale bâbı mâzî vezni)',
    grammarNote: 'Sülâsî mezîd 1. nev‘ 3. bâb (Mufâ‘ale bâbı) mâzî vezni; iki kişi arasında müşâreket (işteşlik) ifade eder.',
  },
  'اِنْفَعَلَ': {
    pos: 'fiil',
    phonetic: 'infe‘ale',
    root: 'ف - ع - ل',
    pattern: 'اِنْفَعَلَ',
    meaningTr: 'yapıldı, etkilendi (İnfi‘âl bâbı mâzî vezni)',
    grammarNote: 'Sülâsî mezîd 2. nev‘ 1. bâb (İnfi‘âl bâbı) mâzî vezni; mutâvaat (dönüşlülük) bildirir ve daima lâzımdır.',
  },
  'اِفْتَعَلَ': {
    pos: 'fiil',
    phonetic: 'ifte‘ale',
    root: 'ف - ع - ل',
    pattern: 'اِفْتَعَلَ',
    meaningTr: 'özenle yaptı / edindi (İfti‘âl bâbı mâzî vezni)',
    grammarNote: 'Sülâsî mezîd 2. nev‘ 2. bâb (İfti‘âl bâbı) mâzî vezni; mutâvaat, ittihâz veya gayret bildirir.',
  },
  'تَفَعَّلَ': {
    pos: 'fiil',
    phonetic: 'tefe‘‘ale',
    root: 'ف - ع - ل',
    pattern: 'تَفَعَّلَ',
    meaningTr: 'peyderpey yaptı / külfetle edindi (Tefa‘‘ul bâbı mâzî vezni)',
    grammarNote: 'Sülâsî mezîd 2. nev‘ 4. bâb (Tefa‘‘ul bâbı) mâzî vezni; Tef‘îl bâbının mutâvaatı ve tekellüf bildirir.',
  },
  'تَفَاعَلَ': {
    pos: 'fiil',
    phonetic: 'tefâ‘ale',
    root: 'ف - ع - ل',
    pattern: 'تَفَاعَلَ',
    meaningTr: 'birlikte/karşılıklı yaptı veya öyle göründü (Tefâ‘ul bâbı mâzî vezni)',
    grammarNote: 'Sülâsî mezîd 2. nev‘ 5. bâb (Tefâ‘ul bâbı) mâzî vezni; müşâreket veya izhâr (olmadığı hâlde öyle görünme) bildirir.',
  },
  'اِسْتَفْعَلَ': {
    pos: 'fiil',
    phonetic: 'istef‘ale',
    root: 'ف - ع - ل',
    pattern: 'اِسْتَفْعَلَ',
    meaningTr: 'yapılmasını istedi / öyle buldu (İstif‘âl bâbı mâzî vezni)',
    grammarNote: 'Sülâsî mezîd 3. nev‘ 1. bâb (İstif‘âl bâbı) mâzî vezni; talep (istek), husbân ve tahavvül bildirir.',
  },
  // Temel Fiil ve Emir Kalıpları
  'اِعْلَمْ': {
    pos: 'fiil',
    phonetic: 'i‘lem',
    root: 'ع - ل - م',
    pattern: 'اِفْعَلْ',
    meaningTr: 'bil ki!',
    grammarNote: '4. bâbdan emr-i hâzır; sükûn üzere mebnî, fâili gizli أَنْتَ zamiridir.',
  },
  'فَاعْلَمْ': {
    pos: 'fiil',
    phonetic: 'fe‘lem',
    root: 'ع - ل - م',
    pattern: 'فَـ + اِفْعَلْ',
    meaningTr: 'o hâlde bil ki!',
    grammarNote: 'Fâ-i fasîha ve emr-i hâzır.',
  },
  'نَصَرَ': {
    pos: 'fiil',
    phonetic: 'nasara',
    root: 'ن - ص - ر',
    pattern: 'فَعَلَ',
    meaningTr: 'yardım etti',
    grammarNote: '1. bâbdan mâzi mâlûm müfred müzekker gâib.',
  },
  'يَنْصُرُ': {
    pos: 'fiil',
    phonetic: 'yensuru',
    root: 'ن - ص - ر',
    pattern: 'يَفْعُلُ',
    meaningTr: 'yardım ediyor / eder',
    grammarNote: '1. bâbdan muzâri mâlûm; damme ile merfû.',
  },
  'نَصْرًا': {
    pos: 'isim',
    phonetic: 'nasran',
    root: 'ن - ص - ر',
    pattern: 'فَعْلًا',
    meaningTr: 'yardım etmek',
    grammarNote: 'Masdar-ı gayr-i mîmî; mef‘ûl-i mutlak olarak mansub.',
  },
  'نَاصِرٌ': {
    pos: 'isim',
    phonetic: 'nâsirun',
    root: 'ن - ص - ر',
    pattern: 'فَاعِلٌ',
    meaningTr: 'yardım eden',
    grammarNote: 'Sülâsî mücerred ism-i fâil.',
  },
  'مَنْصُورٌ': {
    pos: 'isim',
    phonetic: 'mensûrun',
    root: 'ن - ص - ر',
    pattern: 'مَفْعُولٌ',
    meaningTr: 'yardım olunan',
    grammarNote: 'Sülâsî mücerred ism-i mef‘ûl.',
  },
  'نُصِرَ': {
    pos: 'fiil',
    phonetic: 'nusira',
    root: 'ن - ص - ر',
    pattern: 'فُعِلَ',
    meaningTr: 'yardım olundu',
    grammarNote: 'Fi‘l-i mâzi binâ-i meçhûl.',
  },
  'يُنْصَرُ': {
    pos: 'fiil',
    phonetic: 'yunsaru',
    root: 'ن - ص - ر',
    pattern: 'يُفْعَلُ',
    meaningTr: 'yardım olunuyor / olunur',
    grammarNote: 'Fi‘l-i muzâri binâ-i meçhûl.',
  },
  'ضَرَبَ': {
    pos: 'fiil',
    phonetic: 'darabe',
    root: 'ض - ر - ب',
    pattern: 'فَعَلَ',
    meaningTr: 'vurdu / örnek verdi',
    grammarNote: '2. bâbdan mâzi fiil.',
  },
  'يَضْرِبُ': {
    pos: 'fiil',
    phonetic: 'yadribu',
    root: 'ض - ر - ب',
    pattern: 'يَفْعِلُ',
    meaningTr: 'vuruyor / vurur',
    grammarNote: '2. bâbdan muzâri fiil (aynü’l-fiil kesralı).',
  },
  'فَتَحَ': {
    pos: 'fiil',
    phonetic: 'feteha',
    root: 'ف - ت - ح',
    pattern: 'فَعَلَ',
    meaningTr: 'açtı',
    grammarNote: '3. bâbdan mâzi fiil.',
  },
  'يَفْتَحُ': {
    pos: 'fiil',
    phonetic: 'yeftehu',
    root: 'ف - ت - ح',
    pattern: 'يَفْعَلُ',
    meaningTr: 'açıyor / açar',
    grammarNote: '3. bâbdan muzâri fiil (boğaz harfi sebebiyle fethalı).',
  },
  'عَلِمَ': {
    pos: 'fiil',
    phonetic: 'alime',
    root: 'ع - ل - م',
    pattern: 'فَعِلَ',
    meaningTr: 'bildi',
    grammarNote: '4. bâbdan mâzi fiil (aynü’l-fiil kesralı).',
  },
  'يَعْلَمُ': {
    pos: 'fiil',
    phonetic: 'ya‘lemu',
    root: 'ع - ل - م',
    pattern: 'يَفْعَلُ',
    meaningTr: 'biliyor / bilir',
    grammarNote: '4. bâbdan muzâri fiil (aynü’l-fiil fethalı).',
  },
  'حَسُنَ': {
    pos: 'fiil',
    phonetic: 'hasune',
    root: 'ح - س - ن',
    pattern: 'فَعُلَ',
    meaningTr: 'güzel oldu',
    grammarNote: '5. bâbdan lâzım mâzi fiil.',
  },
  'يَحْسُنُ': {
    pos: 'fiil',
    phonetic: 'yahsunu',
    root: 'ح - س - ن',
    pattern: 'يَفْعُلُ',
    meaningTr: 'güzel oluyor / olur',
    grammarNote: '5. bâbdan muzâri fiil (iki dammeli bâb).',
  },
  'حَسِبَ': {
    pos: 'fiil',
    phonetic: 'hasibe',
    root: 'ح - س - ب',
    pattern: 'فَعِلَ',
    meaningTr: 'zannetti / saydı',
    grammarNote: '6. bâbdan mâzi fiil.',
  },
  'يَحْسِبُ': {
    pos: 'fiil',
    phonetic: 'yahsibu',
    root: 'ح - س - ب',
    pattern: 'يَفْعِلُ',
    meaningTr: 'zannediyor / zanneder',
    grammarNote: '6. bâbdan muzâri fiil (iki kesralı bâb).',
  },

  // Harfler, Edatlar ve Zamirler
  'أَنَّ': {
    pos: 'harf',
    phonetic: 'enne',
    root: '-',
    pattern: 'حَرْفٌ مُشَبَّهٌ بِالفِعْلِ',
    meaningTr: 'şüphesiz ki / ...dığını',
    grammarNote: 'İsmini nasb, haberini ref‘ eden te’kîd ve masdar harfi.',
  },
  'إِنَّ': {
    pos: 'harf',
    phonetic: 'inne',
    root: '-',
    pattern: 'حَرْفٌ مُشَبَّهٌ بِالفِعْلِ',
    meaningTr: 'muhakkak ki / şüphesiz',
    grammarNote: 'İsmini nasb, haberini ref‘ eden tahkîk harfi.',
  },
  'فِي': {
    pos: 'harf',
    phonetic: 'fî',
    root: '-',
    pattern: 'حَرْفُ جَرٍّ',
    meaningTr: 'içinde / -de / hakkında',
    grammarNote: 'Zarfiyyet bildiren harf-i cer.',
  },
  'مِنْ': {
    pos: 'harf',
    phonetic: 'min',
    root: '-',
    pattern: 'حَرْفُ جَرٍّ',
    meaningTr: '-den / -dan',
    grammarNote: 'İbtidâ ve teb‘îz bildiren harf-i cer.',
  },
  'مِنَ': {
    pos: 'harf',
    phonetic: 'mine',
    root: '-',
    pattern: 'حَرْفُ جَرٍّ',
    meaningTr: '-den / -dan',
    grammarNote: 'Sâkinle karşılaşma sebebiyle fethalanmış مِنْ harf-i ceri.',
  },
  'إِلَى': {
    pos: 'harf',
    phonetic: 'ilâ',
    root: '-',
    pattern: 'حَرْفُ جَرٍّ',
    meaningTr: '-e / -a doğru / kadar',
    grammarNote: 'İntihâ-i gâyet bildiren harf-i cer.',
  },
  'عَلَى': {
    pos: 'harf',
    phonetic: 'alâ',
    root: '-',
    pattern: 'حَرْفُ جَرٍّ',
    meaningTr: 'üzerine / göre',
    grammarNote: 'İsti‘lâ bildiren harf-i cer.',
  },
  'عَنْ': {
    pos: 'harf',
    phonetic: 'an',
    root: '-',
    pattern: 'حَرْفُ جَرٍّ',
    meaningTr: '-den / hakkında',
    grammarNote: 'Mücâvezet (uzaklaşma) bildiren harf-i cer.',
  },
  'ثُمَّ': {
    pos: 'harf',
    phonetic: 'sümme',
    root: '-',
    pattern: 'حَرْفُ عَطْفٍ',
    meaningTr: 'sonra',
    grammarNote: 'Tertip ve zaman aralığı (terâhî) bildiren atıf harfi.',
  },
  'أَوْ': {
    pos: 'harf',
    phonetic: 'ev',
    root: '-',
    pattern: 'حَرْفُ عَطْفٍ',
    meaningTr: 'veya / yahut',
    grammarNote: 'Taksim veya muhayyerlik bildiren atıf harfi.',
  },
  'إِمَّا': {
    pos: 'harf',
    phonetic: 'immâ',
    root: '-',
    pattern: 'حَرْفُ تَفْصِيلٍ',
    meaningTr: 'ya ...',
    grammarNote: 'Taksim ve tafsil edatı.',
  },
  'وَإِمَّا': {
    pos: 'harf',
    phonetic: 've-immâ',
    root: '-',
    pattern: 'وَ + حَرْفُ تَفْصِيلٍ',
    meaningTr: 'veya / ya da',
    grammarNote: 'İkinci ihtimali bildiren taksim edatı.',
  },
  'إِذَا': {
    pos: 'isim',
    phonetic: 'izâ',
    root: '-',
    pattern: 'ظَرْفُ شَرْطٍ',
    meaningTr: 'ne zaman ki / -dığında / eğer',
    grammarNote: 'Şart anlamı taşıyan zaman zarfı.',
  },
  'إِنْ': {
    pos: 'harf',
    phonetic: 'in',
    root: '-',
    pattern: 'حَرْفُ شَرْطٍ وَجَزْمٍ',
    meaningTr: 'eğer / şayet',
    grammarNote: 'İki muzâri fiili cezm eden temel şart harfi.',
  },
  'لَمْ': {
    pos: 'harf',
    phonetic: 'lem',
    root: '-',
    pattern: 'حَرْفُ جَزْمٍ وَقَلْبٍ',
    meaningTr: '...madı (kesin geçmiş)',
    grammarNote: 'Muzâriyi cezm edip manasını mâzi olumsuza çeviren harf.',
  },
  'لَمَّا': {
    pos: 'harf',
    phonetic: 'lemmâ',
    root: '-',
    pattern: 'حَرْفُ جَزْمٍ',
    meaningTr: 'henüz ...madı',
    grammarNote: 'Konuşma ânına dek süren olumsuzluğu bildiren cezm harfi.',
  },
  'لَنْ': {
    pos: 'harf',
    phonetic: 'len',
    root: '-',
    pattern: 'حَرْفُ نَصْبٍ وَاسْتِقْبَالٍ',
    meaningTr: 'asla ...mayacak',
    grammarNote: 'Muzâriyi fetha ile nasb eden te’kîd-i nefy-i istikbâl harfi.',
  },
  'لَا': {
    pos: 'harf',
    phonetic: 'lâ',
    root: '-',
    pattern: 'حَرْفُ نَفْيٍ أَوْ نَهْيٍ',
    meaningTr: 'hayır / ...maz / ...masın',
    grammarNote: 'Bağlama göre nefy (olumsuzluk) veya nehiy (yasaklama) harfi.',
  },
  'مَا': {
    pos: 'isim',
    phonetic: 'mâ',
    root: '-',
    pattern: 'اِسْمٌ مَوْصُولٌ أَوْ حَرْفُ نَفْيٍ',
    meaningTr: 'o şey ki / ...mıyor',
    grammarNote: 'İsm-i mevsûl ("o şey ki") veya nefy-i hâl edatı.',
  },
  'هُوَ': {
    pos: 'isim',
    phonetic: 'huve',
    root: '-',
    pattern: 'ضَمِيرٌ مُنْفَصِلٌ',
    meaningTr: 'o (müzekker)',
    grammarNote: 'Müfred müzekker gâib munfasıl zamiri veya fasıl zamiri.',
  },
  'وَهُوَ': {
    pos: 'isim',
    phonetic: 've-huve',
    root: '-',
    pattern: 'وَ + ضَمِيرٌ',
    meaningTr: 've o',
    grammarNote: 'Atıf/hâl vâvı ve mübtedâ zamiri.',
  },
  'فَهُوَ': {
    pos: 'isim',
    phonetic: 'fe-huve',
    root: '-',
    pattern: 'فَـ + ضَمِيرٌ',
    meaningTr: 'işte o',
    grammarNote: 'Tefrî‘ fâ’sı ve mübtedâ zamiri.',
  },
  'هِيَ': {
    pos: 'isim',
    phonetic: 'hiye',
    root: '-',
    pattern: 'ضَمِيرٌ مُنْفَصِلٌ',
    meaningTr: 'o (müennes / onlar)',
    grammarNote: 'Müfred müennes veya cemi gayr-i âkil zamiri.',
  },
  'وَهِيَ': {
    pos: 'isim',
    phonetic: 've-hiye',
    root: '-',
    pattern: 'وَ + ضَمِيرٌ',
    meaningTr: 've o / onlar',
    grammarNote: 'Müennes veya gayr-i âkil çoğula dönen mübtedâ zamiri.',
  },
  'نَحْوُ': {
    pos: 'isim',
    phonetic: 'nahvu',
    root: 'ن - ح - و',
    pattern: 'فَعْلٌ',
    meaningTr: 'örneği / gibi',
    grammarNote: 'Mahzuf mübtedânın haberi (مِثَالُهُ نَحْوُ...) ve muzâf.',
  },
  'مِثْلُ': {
    pos: 'isim',
    phonetic: 'mislu',
    root: 'م - ث - ل',
    pattern: 'فِعْلٌ',
    meaningTr: 'gibi / benzeri',
    grammarNote: 'Örnek verirken kullanılan muzâf isim.',
  },
  'فَقَطْ': {
    pos: 'harf',
    phonetic: 'fekat',
    root: '-',
    pattern: 'فَـ + قَطْ',
    meaningTr: 'yalnızca / sadece',
    grammarNote: 'Sınırlandırma (hasr) ve yeterlilik bildiren edat.',
  },
};

const BARE_LEXICON: Record<string, LexiconEntry> = (() => {
  const map: Record<string, LexiconEntry> = {};
  for (const [k, v] of Object.entries(CLASSICAL_LEXICON)) {
    const bare = stripHarakat(k);
    if (!map[bare]) {
      map[bare] = v;
    }
  }
  return map;
})();

/**
 * Splits a fully vocalized classical Arabic matn line into clickable ArabicTokens,
 * resolving meanings, roots, patterns, and grammar notes from line-level custom glosses
 * and the classical medrese lexicon.
 */
export function buildMatnTokens(
  lineId: string,
  arabicMatn: string,
  customGloss: InlineWordMap = {}
): ArabicToken[] {
  const rawWords = arabicMatn
    .replace(/[،؛:.!؟"«»()\[\]]/g, ' ')
    .trim()
    .split(/\s+/)
    .filter(Boolean);

  // Build bare lookup for customGloss too
  const bareCustom: Record<string, InlineWordMap[string]> = {};
  for (const [k, v] of Object.entries(customGloss)) {
    bareCustom[stripHarakat(k)] = v;
  }

  return rawWords.map((surface, idx) => {
    const bare = stripHarakat(surface);
    const customHit = customGloss[surface] ?? bareCustom[bare];
    const lexHit = CLASSICAL_LEXICON[surface] ?? BARE_LEXICON[bare];

    if (typeof customHit === 'string') {
      return {
        id: `${lineId}_t${idx + 1}`,
        surface,
        stem: lexHit?.stem || surface,
        attachedPronoun: lexHit?.attachedPronoun,
        attachedPronounMeaning: lexHit?.attachedPronounMeaning,
        pos: lexHit?.pos || guessPos(surface),
        phonetic: lexHit?.phonetic || transliterateArabic(surface),
        root: lexHit?.root || '',
        pattern: lexHit?.pattern || '',
        meaningTr: customHit,
        grammarNote:
          lexHit?.grammarNote ||
          'Klasik medrese ibaresi.',
      };
    }

    if (customHit && typeof customHit === 'object') {
      return {
        id: `${lineId}_t${idx + 1}`,
        surface,
        stem: customHit.stem || lexHit?.stem || surface,
        attachedPronoun: customHit.attachedPronoun || lexHit?.attachedPronoun,
        pos: customHit.pos || lexHit?.pos || guessPos(surface),
        phonetic:
          customHit.phonetic || lexHit?.phonetic || transliterateArabic(surface),
        root: customHit.root || lexHit?.root || '',
        pattern: customHit.pattern || lexHit?.pattern || '',
        meaningTr: customHit.meaningTr,
        grammarNote:
          customHit.grammarNote ||
          lexHit?.grammarNote ||
          'Klasik medrese ibaresi.',
      };
    }

    if (lexHit) {
      return {
        id: `${lineId}_t${idx + 1}`,
        surface,
        stem: lexHit.stem || surface,
        attachedPronoun: lexHit.attachedPronoun,
        attachedPronounMeaning: lexHit.attachedPronounMeaning,
        pos: lexHit.pos,
        phonetic: lexHit.phonetic,
        root: lexHit.root,
        pattern: lexHit.pattern,
        meaningTr: lexHit.meaningTr,
        grammarNote: lexHit.grammarNote,
      };
    }

    return {
      id: `${lineId}_t${idx + 1}`,
      surface,
      stem: surface,
      pos: guessPos(surface),
      phonetic: transliterateArabic(surface),
      root: '',
      pattern: '',
      meaningTr: 'Kelime tahlili',
      grammarNote: 'Klasik ibare kelimesi.',
    };
  });
}

function guessPos(surface: string): PartOfSpeech {
  const bare = stripHarakat(surface);
  if (
    ['في', 'من', 'إلى', 'على', 'عن', 'لم', 'لما', 'لن', 'لا', 'إن', 'أن', 'ثم', 'أو', 'قد', 'بل', 'حتى'].includes(
      bare
    )
  ) {
    return 'harf';
  }
  if (
    bare.startsWith('ال') ||
    bare.startsWith('وال') ||
    bare.startsWith('فال') ||
    bare.startsWith('بال') ||
    bare.startsWith('لل') ||
    surface.includes('ٌ') ||
    surface.includes('ً') ||
    surface.includes('ٍ') ||
    bare.endsWith('ة')
  ) {
    return 'isim';
  }
  if (
    bare.startsWith('ي') ||
    bare.startsWith('ت') ||
    bare.startsWith('ن') ||
    bare.startsWith('وي') ||
    bare.startsWith('وت')
  ) {
    return 'fiil';
  }
  return 'isim';
}

function transliterateArabic(text: string): string {
  const map: Record<string, string> = {
    'ا': 'a',
    'أ': 'e',
    'إ': 'i',
    'آ': 'â',
    'ب': 'b',
    'ت': 't',
    'ث': 's',
    'ج': 'c',
    'ح': 'h',
    'خ': 'h',
    'د': 'd',
    'ذ': 'z',
    'ر': 'r',
    'ز': 'z',
    'س': 's',
    'ش': 'ş',
    'ص': 's',
    'ض': 'd',
    'ط': 't',
    'ظ': 'z',
    'ع': '‘',
    'غ': 'ğ',
    'ف': 'f',
    'ق': 'k',
    'ك': 'k',
    'ل': 'l',
    'م': 'm',
    'ن': 'n',
    'ه': 'h',
    'ة': 't',
    'و': 'v',
    'ي': 'y',
    'ى': 'â',
    'ء': '’',
    'َ': 'e',
    'ِ': 'i',
    'ُ': 'u',
    'ً': 'en',
    'ٍ': 'in',
    'ٌ': 'un',
    'ْ': '',
    'ّ': '',
  };
  let out = '';
  for (const ch of text) {
    out += map[ch] ?? '';
  }
  return out || 'ar';
}
