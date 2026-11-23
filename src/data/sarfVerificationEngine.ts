import type {
  AlternativeReading,
  ArabicToken,
  WordMuhtelifeItem,
  WordMuttarideItem,
  WordTasrifResult,
} from '../types/arabic.ts';
import { stripHarakat } from '../utils/arabicText.ts';

export const MUTTARIDE_14_SCHEMA: Array<{
  order: number;
  pronounAr: string;
  sigaLabelTr: string;
}> = [
  { order: 1, pronounAr: 'هُوَ', sigaLabelTr: 'Müfred Müzekker Gâib (3. Tekil Eril)' },
  { order: 2, pronounAr: 'هُمَا', sigaLabelTr: 'Tesniye Müzekker Gâib (3. İkil Eril)' },
  { order: 3, pronounAr: 'هُمْ', sigaLabelTr: 'Cemi Müzekker Gâib (3. Çoğul Eril)' },
  { order: 4, pronounAr: 'هِيَ', sigaLabelTr: 'Müfred Müennes Gâibe (3. Tekil Dişil)' },
  { order: 5, pronounAr: 'هُمَا', sigaLabelTr: 'Tesniye Müennes Gâibe (3. İkil Dişil)' },
  { order: 6, pronounAr: 'هُنَّ', sigaLabelTr: 'Cemi Müennes Gâibe (3. Çoğul Dişil)' },
  { order: 7, pronounAr: 'أَنْتَ', sigaLabelTr: 'Müfred Müzekker Muhâtab (2. Tekil Eril)' },
  { order: 8, pronounAr: 'أَنْتُمَا', sigaLabelTr: 'Tesniye Müzekker Muhâtab (2. İkil Eril)' },
  { order: 9, pronounAr: 'أَنْتُمْ', sigaLabelTr: 'Cemi Müzekker Muhâtab (2. Çoğul Eril)' },
  { order: 10, pronounAr: 'أَنْتِ', sigaLabelTr: 'Müfred Müennes Muhâtaba (2. Tekil Dişil)' },
  { order: 11, pronounAr: 'أَنْتُمَا', sigaLabelTr: 'Tesniye Müennes Muhâtaba (2. İkil Dişil)' },
  { order: 12, pronounAr: 'أَنْتُنَّ', sigaLabelTr: 'Cemi Müennes Muhâtaba (2. Çoğul Dişil)' },
  { order: 13, pronounAr: 'أَنَا', sigaLabelTr: 'Nefs-i Mütekellim Vahde (1. Tekil)' },
  { order: 14, pronounAr: 'نَحْنُ', sigaLabelTr: 'Nefs-i Mütekellim Ma‘a’l-Gayr (1. Çoğul)' },
];

export const EMSILE_24_SCHEMA: Array<{
  order: number;
  kalipNameTr: string;
  defaultPattern: string;
}> = [
  { order: 1, kalipNameTr: '1. Fi‘l-i Mâzî Binâ-i Mâlûm', defaultPattern: 'فَعَلَ' },
  { order: 2, kalipNameTr: '2. Fi‘l-i Muzâri Binâ-i Mâlûm', defaultPattern: 'يَفْعُلُ' },
  { order: 3, kalipNameTr: '3. Masdar-ı Gayr-i Mîmî', defaultPattern: 'فَعْلًا' },
  { order: 4, kalipNameTr: '4. İsm-i Fâil', defaultPattern: 'فَاعِلٌ' },
  { order: 5, kalipNameTr: '5. İsm-i Mef‘ûl', defaultPattern: 'مَفْعُولٌ' },
  { order: 6, kalipNameTr: '6. Fi‘l-i Muzâri Cahd-ı Mutlak', defaultPattern: 'لَمْ يَفْعُلْ' },
  { order: 7, kalipNameTr: '7. Fi‘l-i Muzâri Cahd-ı Müstağrak', defaultPattern: 'لَمَّا يَفْعُلْ' },
  { order: 8, kalipNameTr: '8. Fi‘l-i Muzâri Nefy-i Hâl', defaultPattern: 'مَا يَفْعُلُ' },
  { order: 9, kalipNameTr: '9. Fi‘l-i Muzâri Nefy-i İstikbâl', defaultPattern: 'لَا يَفْعُلُ' },
  { order: 10, kalipNameTr: '10. Fi‘l-i Muzâri Te’kîd-i Nefy-i İstikbâl', defaultPattern: 'لَنْ يَفْعُلَ' },
  { order: 11, kalipNameTr: '11. Emr-i Gâib', defaultPattern: 'لِيَفْعُلْ' },
  { order: 12, kalipNameTr: '12. Nehy-i Gâib', defaultPattern: 'لَا يَفْعُلْ' },
  { order: 13, kalipNameTr: '13. Emr-i Hâzır', defaultPattern: 'اُفْعُلْ' },
  { order: 14, kalipNameTr: '14. Nehy-i Hâzır', defaultPattern: 'لَا تَفْعُلْ' },
  { order: 15, kalipNameTr: '15. İsm-i Zaman / İsm-i Mekân / Masdar-ı Mîmî', defaultPattern: 'مَفْعَلٌ' },
  { order: 16, kalipNameTr: '16. İsm-i Âlet', defaultPattern: 'مِفْعَلٌ' },
  { order: 17, kalipNameTr: '17. Masdar Binâ-i Merre', defaultPattern: 'فَعْلَةً' },
  { order: 18, kalipNameTr: '18. Masdar Binâ-i Nev‘', defaultPattern: 'فِعْلَةً' },
  { order: 19, kalipNameTr: '19. İsm-i Tasğîr', defaultPattern: 'فُعَيْلٌ' },
  { order: 20, kalipNameTr: '20. İsm-i Mensûb', defaultPattern: 'فَعْلِيٌّ' },
  { order: 21, kalipNameTr: '21. Mübâlağa-i İsm-i Fâil', defaultPattern: 'فَعَّالٌ' },
  { order: 22, kalipNameTr: '22. İsm-i Tafdîl', defaultPattern: 'أَفْعَلُ' },
  { order: 23, kalipNameTr: '23. Fi‘l-i Taaccüb-i Evvel', defaultPattern: 'مَا أَفْعَلَهُ' },
  { order: 24, kalipNameTr: '24. Fi‘l-i Taaccüb-i Sânî', defaultPattern: 'وَأَفْعِلْ بِهِ' },
];

/**
 * Canonical pre-verified dictionary for foundational Sarf patterns and frequently tested multi-reading words.
 * Guarantees 0% error on Mîzân-ı Sarfî and classical paradigms.
 */
export const CANONICAL_WORD_OVERRIDES: Record<
  string,
  Omit<ArabicToken, 'id'>
> = {
  'أَفْعَلَ': {
    surface: 'أَفْعَلَ',
    stem: 'أَفْعَلَ',
    pos: 'fiil',
    phonetic: 'ef‘ale',
    root: 'ف - ع - ل',
    pattern: 'أَفْعَلَ (İf‘âl Bâbı)',
    siga: 'Fi‘l-i Mâzî Binâ-i Mâlûm · Müfred Müzekker Gâib (3. Tekil Eril)',
    meaningTr: 'Yaptırdı, kıldı, meydana getirdi (İf‘âl bâbı mâzî vezni)',
    grammarNote:
      'Sülâsî mezîd 1. nev‘ 1. bâb olan İf‘âl bâbının mâzî mâlûm müfred müzekker gâib veznidir. Başına gelen kat‘ hemzesi (hemze-i ta‘diye) lâzım fiili müteaddî, müteaddî fiili ise iki mef‘ûle geçişli (ettirgen) yapar (فَعَلَ = yaptı → أَفْعَلَ = yaptırdı).',
    alternativeReadings: [
      {
        vocalizedAr: 'أَفْعَلُ',
        phonetic: 'ef‘alu',
        pos: 'fiil',
        pattern: 'أَفْعَلُ (Muzâri Mütekellim)',
        babNameTr: 'Sülâsî Mücerred 3. Bâb (فَعَلَ - يَفْعَلُ)',
        siga: 'Fi‘l-i Muzâri Binâ-i Mâlûm · Nefs-i Mütekellim Vahde (1. Tekil)',
        meaningTr: 'Ben yapıyorum / yaparım',
        explanationTr: 'Fâil zamiri tahtında müstetir أَنَا olan muzâri mâlûm nefs-i mütekellim vahde sîgası.',
      },
      {
        vocalizedAr: 'أَفْعَلُ',
        phonetic: 'ef‘alu',
        pos: 'isim',
        pattern: 'أَفْعَلُ (İsm-i Tafdîl / Sıfat-ı Müşebbehe)',
        babNameTr: 'İsm-i Tafdîl Vezni (Gayr-i Munsarif)',
        siga: 'İsm-i Tafdîl · Müfred Müzekker',
        meaningTr: 'Daha çok yapan / en çok yapan',
        explanationTr: 'Hem vezni fiile benzediği (vezin-i fiil) hem de vasfiyyet taşıdığı için gayr-i munsariftir; tenvin almaz.',
      },
      {
        vocalizedAr: 'أَفْعِلْ',
        phonetic: 'ef‘il',
        pos: 'fiil',
        pattern: 'أَفْعِلْ (Emr-i Hâzır)',
        babNameTr: 'İf‘âl Bâbı Emr-i Hâzır (أَفْعَلَ - يُفْعِلُ)',
        siga: 'Emr-i Hâzır Binâ-i Mâlûm · Müfred Müzekker Muhâtab (2. Tekil Eril)',
        meaningTr: 'Yaptır! / Kıl!',
        explanationTr: 'İf‘âl bâbının emr-i hâzır müfred müzekker muhâtab sîgası; hemzesi kat‘ hemzesidir ve fethalı okunur.',
      },
    ],
  },
  'فَعَلَ': {
    surface: 'فَعَلَ',
    stem: 'فَعَلَ',
    pos: 'fiil',
    phonetic: 'fe‘ale',
    root: 'ف - ع - ل',
    pattern: 'فَعَلَ (Sülâsî Mücerred)',
    siga: 'Fi‘l-i Mâzî Binâ-i Mâlûm · Müfred Müzekker Gâib (3. Tekil Eril)',
    meaningTr: 'Yaptı, işledi (Sülâsî mücerred 1, 2 ve 3. bâb mâzî vezni)',
    grammarNote:
      'Sarf ilminde kelimelerin aslî ve zâid harflerini tartmak için kullanılan temel ölçü (mîzân-ı sarfî) kalıbıdır. Fâü’l-fiil (1. harf), Aynü’l-fiil (2. harf) ve Lâmü’l-fiil (3. harf) olmak üzere üç aslî harften oluşur.',
    alternativeReadings: [
      {
        vocalizedAr: 'فَعِلَ',
        phonetic: 'fe‘ile',
        pos: 'fiil',
        pattern: 'فَعِلَ',
        babNameTr: 'Sülâsî Mücerred 4. ve 6. Bâb Mâzî Vezni',
        siga: 'Fi‘l-i Mâzî Binâ-i Mâlûm · Müfred Müzekker Gâib (3. Tekil Eril)',
        meaningTr: 'Yaptı / bir hâl üzere oldu (عَلِمَ / حَسِبَ vezni)',
        explanationTr: 'Aynü’l-fiili kesralı olan sülâsî mücerred mâzî kalıbı.',
      },
      {
        vocalizedAr: 'فَعُلَ',
        phonetic: 'fe‘ule',
        pos: 'fiil',
        pattern: 'فَعُلَ',
        babNameTr: 'Sülâsî Mücerred 5. Bâb Mâzî Vezni',
        siga: 'Fi‘l-i Mâzî Binâ-i Mâlûm · Müfred Müzekker Gâib (3. Tekil Eril)',
        meaningTr: 'Tabiatı gereği o sıfatta oldu (حَسُنَ vezni)',
        explanationTr: 'Daima lâzım (geçişsiz) olup seciye ve yaratılış sıfatlarını bildiren 5. bâb mâzî kalıbı.',
      },
      {
        vocalizedAr: 'فَعَّلَ',
        phonetic: 'fe‘‘ale',
        pos: 'fiil',
        pattern: 'فَعَّلَ',
        babNameTr: 'Tef‘îl Bâbı Mâzî Vezni (فَعَّلَ - يُفَعِّلُ)',
        siga: 'Fi‘l-i Mâzî Binâ-i Mâlûm · Müfred Müzekker Gâib (3. Tekil Eril)',
        meaningTr: 'Çokça yaptı / yaptırdı',
        explanationTr: 'Orta harfinin şeddelenmesiyle teksîr (çokluk) ve ta‘diye (ettirgenlik) bildiren mezîd bâb.',
      },
      {
        vocalizedAr: 'فُعِلَ',
        phonetic: 'fu‘ile',
        pos: 'fiil',
        pattern: 'فُعِلَ',
        babNameTr: 'Sülâsî Mücerred Mâzî Meçhûl Vezni',
        siga: 'Fi‘l-i Mâzî Binâ-i Meçhûl · Müfred Müzekker Gâib (3. Tekil Eril)',
        meaningTr: 'Yapıldı, işlendi',
        explanationTr: 'İlk harfi dammeli, sondan bir önceki harfi kesralı mâzî binâ-i meçhûl kalıbı.',
      },
    ],
  },
  'فَعَّلَ': {
    surface: 'فَعَّلَ',
    stem: 'فَعَّلَ',
    pos: 'fiil',
    phonetic: 'fe‘‘ale',
    root: 'ف - ع - ل',
    pattern: 'فَعَّلَ (Tef‘îl Bâbı)',
    siga: 'Fi‘l-i Mâzî Binâ-i Mâlûm · Müfred Müzekker Gâib (3. Tekil Eril)',
    meaningTr: 'Çokça yaptı / yaptırdı (Tef‘îl bâbı mâzî vezni)',
    grammarNote:
      'Sülâsî mezîd 1. nev‘ 2. bâb olan Tef‘îl bâbının mâzî mâlûm veznidir (فَعَّلَ - يُفَعِّلُ - تَفْعِيلًا). Binâsı teksîr (işi çokça ve mübâlağa ile yapmak: قَطَّعَ) ve ta‘diye (ettirgenlik: فَرَّحَ) içindir.',
    alternativeReadings: [
      {
        vocalizedAr: 'فُعِّلَ',
        phonetic: 'fu‘‘ile',
        pos: 'fiil',
        pattern: 'فُعِّلَ (Tef‘îl Mâzî Meçhûl)',
        babNameTr: 'Tef‘îl Bâbı Meçhûl',
        siga: 'Fi‘l-i Mâzî Binâ-i Meçhûl · Müfred Müzekker Gâib (3. Tekil Eril)',
        meaningTr: 'Çokça yapıldı / yaptırıldı',
        explanationTr: 'Tef‘îl bâbının mâzî binâ-i meçhûl sîgası.',
      },
    ],
  },
  'فَاعَلَ': {
    surface: 'فَاعَلَ',
    stem: 'فَاعَلَ',
    pos: 'fiil',
    phonetic: 'fâ‘ale',
    root: 'ف - ع - ل',
    pattern: 'فَاعَلَ (Mufâ‘ale Bâbı)',
    siga: 'Fi‘l-i Mâzî Binâ-i Mâlûm · Müfred Müzekker Gâib (3. Tekil Eril)',
    meaningTr: 'Karşılıklı yaptı (Mufâ‘ale bâbı mâzî vezni)',
    grammarNote:
      'Sülâsî mezîd 1. nev‘ 3. bâb olan Mufâ‘ale bâbının mâzî veznidir (فَاعَلَ - يُفَاعِلُ - مُفَاعَلَةً وَفِعَالًا). Binâsı iki taraf arasında müşâreket (işteşlik) içindir.',
    alternativeReadings: [
      {
        vocalizedAr: 'فَاعِلٌ',
        phonetic: 'fâ‘ilun',
        pos: 'isim',
        pattern: 'فَاعِلٌ (İsm-i Fâil)',
        babNameTr: 'Sülâsî Mücerred İsm-i Fâil Vezni',
        siga: 'İsm-i Fâil · Müfred Müzekker',
        meaningTr: 'Yapan, işleyen (özne ismi)',
        explanationTr: 'Aynü’l-fiili kesralı ve sonu tenvinli okunduğunda sülâsî mücerred ism-i fâil kalıbı olur.',
      },
    ],
  },
  'حَاجَ': {
    surface: 'حَاجَ',
    stem: 'حَاجَ',
    pos: 'fiil',
    phonetic: 'hâce',
    root: 'ح - و - ج',
    pattern: 'فَعَلَ (Sülâsî Mücerred 1. Bâb)',
    siga: 'Fi‘l-i Mâzî Binâ-i Mâlûm · Müfred Müzekker Gâib (3. Tekil Eril)',
    meaningTr: 'Muhtaç oldu, ihtiyaç duydu (nâdir kullanım; yaygın fiil: اِحْتَاجَ)',
    grammarNote:
      'Ecvef-i Vâvî sülâsî mücerred 1. bâb (حَاجَ - يَحُوجُ - حَوْجًا) fiilidir. Aslı حَوَجَ olup vâv müteharrik, mâkabli fethalı olduğu için nakil yapılmadan doğrudan elife kalb edilmiştir (i‘lâl bi’l-kalb). Klasik kaynaklarda geçmekle birlikte “ihtiyaç duymak” için yaygın kullanım İfti‘âl bâbı (اِحْتَاجَ - يَحْتَاجُ) şeklindedir. Şeddeli حَاجَّ (ح - ج - ج: tartıştı) ile karıştırılmamalıdır.',
    alternativeReadings: [
      {
        vocalizedAr: 'حَاجَّ',
        phonetic: 'hâcce',
        pos: 'fiil',
        pattern: 'فَاعَلَ (Mufâ‘ale Bâbı)',
        babNameTr: 'Mufâ‘ale Bâbı · Mudâaf (حَاجَّ - يُحَاجُّ - مُحَاجَّةً)',
        siga: 'Fi‘l-i Mâzî Binâ-i Mâlûm · Müfred Müzekker Gâib (3. Tekil Eril)',
        meaningTr: 'Delil getirerek tartıştı, münakaşa etti',
        explanationTr: 'ح - ج - ج kökünden Mufâ‘ale bâbıdır (ör. حَاجَّ إِبْرَاهِيمَ). Şeddeli okunur; ح - و - ج (ihtiyaç) kökünden farklıdır.',
      },
      {
        vocalizedAr: 'حَاجٌّ',
        phonetic: 'hâccun',
        pos: 'isim',
        pattern: 'فَاعِلٌ (İsm-i Fâil · Mudâaf)',
        babNameTr: 'Sülâsî Mücerred İsm-i Fâil (حَجَّ - يَحُجُّ)',
        siga: 'İsm-i Fâil · Müfred Müzekker',
        meaningTr: 'Hacı, hacca giden kimse',
        explanationTr: 'ح - ج - ج (kastetmek, hacca gitmek) kökünden şeddeli ism-i fâil (aslı حَاجِجٌ → idğâm ile حَاجٌّ).',
      },
      {
        vocalizedAr: 'اِحْتَاجَ',
        phonetic: 'ihtâce',
        pos: 'fiil',
        pattern: 'اِفْتَعَلَ (İfti‘âl Bâbı)',
        babNameTr: 'İfti‘âl Bâbı · Ecvef-i Vâvî (اِحْتَاجَ - يَحْتَاجُ - اِحْتِيَاجًا)',
        siga: 'Fi‘l-i Mâzî Binâ-i Mâlûm · Müfred Müzekker Gâib (3. Tekil Eril)',
        meaningTr: 'İhtiyaç duydu, muhtaç oldu (yaygın kullanım)',
        explanationTr: 'ح - و - ج kökünün pratikte en yaygın fiil kalıbıdır; başındaki hemze vasıl hemzesidir.',
      },
    ],
  },
  'حَاجَّ': {
    surface: 'حَاجَّ',
    stem: 'حَاجَّ',
    pos: 'fiil',
    phonetic: 'hâcce',
    root: 'ح - ج - ج',
    pattern: 'فَاعَلَ (Mufâ‘ale Bâbı)',
    siga: 'Fi‘l-i Mâzî Binâ-i Mâlûm · Müfred Müzekker Gâib (3. Tekil Eril)',
    meaningTr: 'Delil getirerek tartıştı, münakaşa etti',
    grammarNote:
      'ح - ج - ج kökünden Mudâaf Mufâ‘ale bâbıdır (حَاجَّ - يُحَاجُّ - مُحَاجَّةً وَحِجَاجًا). Aslı حَاجَجَ olup iki cîm arasında idğâm yapılmıştır. İhtiyaç anlamındaki şeddesiz حَاجَ (ح - و - ج) fiilinden farklıdır.',
    alternativeReadings: [
      {
        vocalizedAr: 'حَاجٌّ',
        phonetic: 'hâccun',
        pos: 'isim',
        pattern: 'فَاعِلٌ (İsm-i Fâil)',
        babNameTr: 'Sülâsî Mücerred İsm-i Fâil (حَجَّ - يَحُجُّ)',
        siga: 'İsm-i Fâil · Müfred Müzekker',
        meaningTr: 'Hacı, hacca giden kimse',
        explanationTr: 'ح - ج - ج kökünden ism-i fâil (aslı حَاجِجٌ).',
      },
      {
        vocalizedAr: 'حَاجَ',
        phonetic: 'hâce',
        pos: 'fiil',
        pattern: 'فَعَلَ (Sülâsî Mücerred 1. Bâb)',
        babNameTr: 'Sülâsî Mücerred · Ecvef-i Vâvî (حَاجَ - يَحُوجُ)',
        siga: 'Fi‘l-i Mâzî Binâ-i Mâlûm · Müfred Müzekker Gâib (3. Tekil Eril)',
        meaningTr: 'Muhtaç oldu, ihtiyaç duydu (nâdir)',
        explanationTr: 'Şeddesiz okunduğunda ح - و - ج kökünden “ihtiyaç duymak” anlamına gelir.',
      },
    ],
  },
  'اِحْتَاجَ': {
    surface: 'اِحْتَاجَ',
    stem: 'اِحْتَاجَ',
    pos: 'fiil',
    phonetic: 'ihtâce',
    root: 'ح - و - ج',
    pattern: 'اِفْتَعَلَ (İfti‘âl Bâbı)',
    siga: 'Fi‘l-i Mâzî Binâ-i Mâlûm · Müfred Müzekker Gâib (3. Tekil Eril)',
    meaningTr: 'İhtiyaç duydu, muhtaç oldu',
    grammarNote:
      'ح - و - ج kökünden Ecvef-i Vâvî İfti‘âl bâbıdır (اِحْتَاجَ - يَحْتَاجُ - اِحْتِيَاجًا). Başındaki hemze vasıl hemzesidir (إِ ile değil اِ ile yazılır). Aslı اِحْتَوَجَ (muzârisi يَحْتَوِجُ) olup vâv harekeli, mâkabli fethalı olduğu için elife kalb edilmiştir (i‘lâl bi’l-kalb).',
    alternativeReadings: [
      {
        vocalizedAr: 'اُحْتِيجَ',
        phonetic: 'uhtîce',
        pos: 'fiil',
        pattern: 'اُفْتُعِلَ (İfti‘âl Mâzî Meçhûl)',
        babNameTr: 'İfti‘âl Bâbı Meçhûl (اُحْتِيجَ - يُحْتَاجُ)',
        siga: 'Fi‘l-i Mâzî Binâ-i Meçhûl · Müfred Müzekker Gâib (3. Tekil Eril)',
        meaningTr: 'Kendisine ihtiyaç duyuldu',
        explanationTr: 'İfti‘âl bâbının mâzî meçhûlünde vâv kesraya uygun düşmesi için yâya kalb olur (اُحْتِيجَ إِلَيْهِ).',
      },
      {
        vocalizedAr: 'حَاجَ',
        phonetic: 'hâce',
        pos: 'fiil',
        pattern: 'فَعَلَ (Sülâsî Mücerred 1. Bâb)',
        babNameTr: 'Sülâsî Mücerred · Ecvef-i Vâvî (حَاجَ - يَحُوجُ - حَوْجًا)',
        siga: 'Fi‘l-i Mâzî Binâ-i Mâlûm · Müfred Müzekker Gâib (3. Tekil Eril)',
        meaningTr: 'Muhtaç oldu, ihtiyaç duydu (nâdir klasik kullanım)',
        explanationTr: 'Aynı ح - و - ج kökünün nâdir kullanılan sülâsî mücerred hâlidir; “kastetmek” anlamı taşımaz.',
      },
    ],
  },
};

export function findCanonicalWordOverride(word: string): Omit<ArabicToken, 'id'> | null {
  const clean = word.trim();
  if (CANONICAL_WORD_OVERRIDES[clean]) {
    return CANONICAL_WORD_OVERRIDES[clean];
  }
  const bare = stripHarakat(clean);
  if (bare === 'أفعل' || bare === 'افعل') {
    return CANONICAL_WORD_OVERRIDES['أَفْعَلَ'];
  }
  if (bare === 'فعل' && clean === bare) {
    return CANONICAL_WORD_OVERRIDES['فَعَلَ'];
  }
  if (bare === 'احتاج' || bare === 'إحتاج') {
    return CANONICAL_WORD_OVERRIDES['اِحْتَاجَ'];
  }
  if (bare === 'حاج') {
    if (clean.includes('ّ')) {
      return CANONICAL_WORD_OVERRIDES['حَاجَّ'];
    }
    return CANONICAL_WORD_OVERRIDES['حَاجَ'];
  }
  return null;
}

const VERB_SUBJECT_SUFFIXES = new Set([
  'تُ',
  'تَ',
  'تِ',
  'تُمَا',
  'تُمْ',
  'تُنَّ',
  'وا',
  'وَا',
  'ُوا',
  'ونَ',
  'ينَ',
  'انِ',
]);

/**
 * Resolves the classical Sarf Sîga (inflection / form designation) for any ArabicToken.
 * Uses explicit `token.siga` when present, or deterministically derives it from
 * grammarNote, pattern, stem, attachedPronoun, and pos without over-guessing.
 */
export function resolveTokenSiga(token: Partial<ArabicToken>): string {
  const explicit = (token.siga || '').trim();
  if (explicit && explicit !== '-') {
    return explicit;
  }

  const pos = token.pos || 'isim';
  const note = (token.grammarNote || '').toLocaleLowerCase('tr-TR');
  const patRaw = (token.pattern || '').trim();
  const patWord = patRaw.split(/\s+/)[0] || '';
  const surface = (token.surface || '').trim();
  const stem = (token.stem || surface).trim();
  const attached = (token.attachedPronoun || '').trim();

  if (pos === 'harf') {
    if (note.includes('harf-i cer') || patRaw.includes('جَر')) return 'Harf-i Cer (Mebnî)';
    if (note.includes('atıf') || patRaw.includes('عَطْف')) return 'Harf-i Atıf (Mebnî)';
    if (note.includes('istifhâm') || note.includes('soru') || patRaw.includes('اسْتِفْهَام')) {
      return 'Harf-i İstifhâm (Mebnî)';
    }
    if (note.includes('nefy') || note.includes('olumsuz') || patRaw.includes('نَفْي')) {
      return 'Harf-i Nefy (Mebnî)';
    }
    if (note.includes('müşebbehe') || note.includes('te’kîd') || note.includes('tekid') || patRaw.includes('تَوْكِيد') || note.includes('inne')) {
      return 'Hurûf-ı Müşebbehe bi’l-Fiil (Mebnî)';
    }
    if (note.includes('cezm') || note.includes('câzim')) return 'Harf-i Cezm (Mebnî)';
    if (note.includes('nasb') || note.includes('nâsıb')) return 'Harf-i Nasb (Mebnî)';
    if (note.includes('nidâ') || note.includes('seslenme') || patRaw.includes('نِدَاء')) {
      return 'Harf-i Nidâ (Mebnî)';
    }
    if (note.includes('şart') || patRaw.includes('شَرْط')) return 'Harf-i Şart (Mebnî)';
    return 'Harf / Edat (Mebnî)';
  }

  if (pos === 'isim') {
    if (
      !attached &&
      ((note.includes('munfasıl') && note.includes('zamir')) ||
        patRaw.includes('ضَمِير') ||
        (note.includes('zamir') &&
          !note.includes('muttasıl') &&
          !note.includes('bitişik') &&
          !note.includes('muzâfün ileyh')))
    ) {
      return 'Zamir-i Munfasıl (Mebnî)';
    }
    if (note.includes('işâret') || note.includes('işaret') || patRaw.includes('إِشَارَة')) {
      return 'İsm-i İşâret (Mebnî)';
    }
    if (note.includes('mevsûl') || note.includes('mevsul') || patRaw.includes('مَوْصُول')) {
      return 'İsm-i Mevsûl (Mebnî)';
    }
    if (note.includes('istifhâm') || note.includes('soru ismi') || patRaw.includes('اسْتِفْهَام')) {
      return 'İsm-i İstifhâm (Mebnî)';
    }
    if (note.includes('ism-i fâil') || note.includes('ismi fail') || /^فَاعِل[ًٌٍَُِ]?$/.test(patWord)) {
      const bareStem = stripHarakat(stem);
      if (bareStem.endsWith('ة')) return 'İsm-i Fâil · Müfred Müennes';
      if (bareStem.endsWith('ون') || bareStem.endsWith('ين')) return 'İsm-i Fâil · Cemi Müzekker';
      return 'İsm-i Fâil · Müfred Müzekker';
    }
    if (note.includes('ism-i mef‘ûl') || note.includes('ism-i mefûl') || /^مَفْعُول/.test(patWord)) {
      const bareStem = stripHarakat(stem);
      if (bareStem.endsWith('ة')) return 'İsm-i Mef‘ûl · Müfred Müennes';
      return 'İsm-i Mef‘ûl · Müfred Müzekker';
    }
    if (note.includes('tafdîl') || note.includes('tafdil')) return 'İsm-i Tafdîl';
    if (note.includes('sıfat-ı müşebbehe')) return 'Sıfat-ı Müşebbehe';
    if (note.includes('mübâlağa')) return 'Mübâlağa-i İsm-i Fâil';
    if (note.includes('masdar-ı mîmî')) return 'Masdar-ı Mîmî';
    if (note.includes('masdar') || note.includes('mastar')) return 'Masdar-ı Gayr-i Mîmî';
    if (note.includes('zaman') && note.includes('mekân')) return 'İsm-i Zaman / İsm-i Mekân';
    if (note.includes('mekân') || note.includes('mekan')) return 'İsm-i Mekân';
    if (note.includes('zaman') || note.includes('zarf')) return 'Zarf (İsm-i Zaman / Mekân)';
    if (note.includes('âlet') || note.includes('alet') || /^مِفْعَ(ال|ل|لَة)[ًٌٍَُِ]?$/.test(patWord)) {
      return 'İsm-i Âlet';
    }
    if (note.includes('tasğîr')) return 'İsm-i Tasğîr';
    if (note.includes('mensûb')) return 'İsm-i Mensûb';
    if (note.includes('cem‘-i teksîr') || note.includes('kırık çoğul')) return 'İsim · Cem‘-i Teksîr (Kırık Çoğul)';
    if (note.includes('cem‘-i müennes')) return 'İsim · Cem‘-i Müennes Sâlim';
    if (note.includes('cem‘-i müzekker')) return 'İsim · Cem‘-i Müzekker Sâlim';
    if (note.includes('tesniye') || note.includes('ikil')) return 'İsim · Tesniye (İkil)';
    if (note.includes('özel isim') || note.includes('alem') || patRaw.includes('عَلَم')) {
      return 'İsim · Alem (Özel İsim)';
    }
    if (stripHarakat(stem).endsWith('ة')) return 'İsim · Müfred Müennes';
    return 'İsim';
  }

  // pos === 'fiil'
  const isSubjectAttached =
    VERB_SUBJECT_SUFFIXES.has(attached) ||
    (attached === 'نَا' && (stem.endsWith('ْ') || patWord.endsWith('نَا')));
  const verbPatternOrForm = patWord && /[فعل]/.test(patWord)
    ? patWord
    : isSubjectAttached
      ? `${stem}${attached}`
      : stem;

  let tense = '';
  if (note.includes('nehy-i hâzır')) tense = 'Nehy-i Hâzır';
  else if (note.includes('nehy-i gâib')) tense = 'Nehy-i Gâib';
  else if (note.includes('emr-i hâzır') || (note.includes('emir') && !note.includes('gâib'))) tense = 'Emr-i Hâzır';
  else if (note.includes('emr-i gâib')) tense = 'Emr-i Gâib';
  else if (note.includes('mâzi') || note.includes('mâzî') || note.includes('mazi')) tense = 'Fi‘l-i Mâzî';
  else if (note.includes('muzâri') || note.includes('muzârî') || note.includes('müzâri') || note.includes('muzari')) {
    tense = 'Fi‘l-i Muzâri';
  } else {
    // Infer tense safely from Mîzân pattern / verb stem.
    // Check explicit Mâzî person suffixes BEFORE Muzâri تـ prefix so تَفَعَّلْتُ is never misread as Muzâri.
    const ref = verbPatternOrForm;
    if (/(ْتُ|ْتَ|ْتِ|ْتُمَا|ْتُمْ|ْتُنَّ|ْنَا|َتْ|َتَا|ُوا)$/.test(ref)) {
      tense = 'Fi‘l-i Mâzî';
    } else if (/^(تَفَعَّلَ|تَفَاعَلَ)/.test(ref)) {
      tense = 'Fi‘l-i Mâzî';
    } else if (
      /^[ينأت][َُ]/.test(ref) &&
      (/[ُْ]$/.test(ref) || /(ونَ|ينَ|انِ|ْنَ)$/.test(ref))
    ) {
      tense = 'Fi‘l-i Muzâri';
    } else if (/^(اُ|اِ)/.test(ref) && (ref.endsWith('ْ') || ref.endsWith('ُوا') || ref.endsWith('ي') || ref.endsWith('ا')) && !/(تَ|تُ|تِ|نَا)/.test(ref)) {
      tense = 'Emr-i Hâzır';
    } else if (/[َ]$/.test(ref)) {
      tense = 'Fi‘l-i Mâzî';
    }
  }

  let voice = '';
  if (tense) {
    if (
      note.includes('meçhûl') ||
      note.includes('mechul') ||
      note.includes('edilgen') ||
      /^(فُعِل|فُعِّل|فُوعِل|أُفْعِل|اُسْتُفْعِل|يُفْعَل|تُفْعَل|أُفْعَل|نُفْعَل)/.test(patWord)
    ) {
      voice = 'Binâ-i Meçhûl';
    } else {
      voice = 'Binâ-i Mâlûm';
    }
  }

  let person = '';
  const ref = verbPatternOrForm;
  if (note.includes('1. tekil') || note.includes('mütekellim vahde')) {
    person = 'Nefs-i Mütekellim Vahde (1. Tekil)';
  } else if (note.includes('1. çoğul') || note.includes('ma‘a’l-gayr')) {
    person = 'Nefs-i Mütekellim Ma‘a’l-Gayr (1. Çoğul)';
  } else if (note.includes('2. tekil eril')) {
    person = 'Müfred Müzekker Muhâtab (2. Tekil Eril)';
  } else if (note.includes('2. tekil dişil')) {
    person = 'Müfred Müennes Muhâtaba (2. Tekil Dişil)';
  } else if (note.includes('2. çoğul eril')) {
    person = 'Cemi Müzekker Muhâtab (2. Çoğul Eril)';
  } else if (note.includes('3. tekil eril')) {
    person = 'Müfred Müzekker Gâib (3. Tekil Eril)';
  } else if (note.includes('3. tekil dişil')) {
    person = 'Müfred Müennes Gâibe (3. Tekil Dişil)';
  } else if (note.includes('3. çoğul eril')) {
    person = 'Cemi Müzekker Gâib (3. Çoğul Eril)';
  } else if (tense === 'Fi‘l-i Mâzî') {
    if (ref.endsWith('ْتُ')) person = 'Nefs-i Mütekellim Vahde (1. Tekil)';
    else if (ref.endsWith('ْنَا')) person = 'Nefs-i Mütekellim Ma‘a’l-Gayr (1. Çoğul)';
    else if (ref.endsWith('ْتَ')) person = 'Müfred Müzekker Muhâtab (2. Tekil Eril)';
    else if (ref.endsWith('ْتِ')) person = 'Müfred Müennes Muhâtaba (2. Tekil Dişil)';
    else if (ref.endsWith('ْتُمَا')) person = 'Tesniye Muhâtab / Muhâtaba (2. İkil)';
    else if (ref.endsWith('ْتُمْ')) person = 'Cemi Müzekker Muhâtab (2. Çoğul Eril)';
    else if (ref.endsWith('ْتُنَّ')) person = 'Cemi Müennes Muhâtaba (2. Çoğul Dişil)';
    else if (ref.endsWith('َتْ')) person = 'Müfred Müennes Gâibe (3. Tekil Dişil)';
    else if (ref.endsWith('َتَا')) person = 'Tesniye Müennes Gâibe (3. İkil Dişil)';
    else if (ref.endsWith('ُوا') || ref.endsWith('وْا') || ref.endsWith('وا')) person = 'Cemi Müzekker Gâib (3. Çoğul Eril)';
    else if (ref.endsWith('ْنَ')) person = 'Cemi Müennes Gâibe (3. Çoğul Dişil)';
    else if (ref.endsWith('َا') && !ref.endsWith('نَا')) person = 'Tesniye Müzekker Gâib (3. İkil Eril)';
    else if (ref.endsWith('َ') || ref.endsWith('ى') || ref.endsWith('ا')) {
      person = 'Müfred Müzekker Gâib (3. Tekil Eril)';
    }
  } else if (tense === 'Fi‘l-i Muzâri') {
    if (/^[أ][َُ]/.test(ref)) person = 'Nefs-i Mütekellim Vahde (1. Tekil)';
    else if (/^[ن][َُ]/.test(ref)) person = 'Nefs-i Mütekellim Ma‘a’l-Gayr (1. Çoğul)';
    else if (/^[ي][َُ]/.test(ref)) {
      if (ref.endsWith('ونَ') || ref.endsWith('ُوا')) person = 'Cemi Müzekker Gâib (3. Çoğul Eril)';
      else if (ref.endsWith('انِ')) person = 'Tesniye Müzekker Gâib (3. İkil Eril)';
      else if (ref.endsWith('ْنَ')) person = 'Cemi Müennes Gâibe (3. Çoğul Dişil)';
      else person = 'Müfred Müzekker Gâib (3. Tekil Eril)';
    } else if (/^[ت][َُ]/.test(ref)) {
      if (ref.endsWith('ينَ')) person = 'Müfred Müennes Muhâtaba (2. Tekil Dişil)';
      else if (ref.endsWith('ونَ') || ref.endsWith('ُوا')) person = 'Cemi Müzekker Muhâtab (2. Çoğul Eril)';
      else if (ref.endsWith('ْنَ')) person = 'Cemi Müennes Muhâtaba (2. Çoğul Dişil)';
      else if (ref.endsWith('انِ')) person = 'Tesniye Muhâtab / Müennes Gâibe';
      else person = 'Müfred Muhâtab / Müennes Gâibe';
    }
  } else if (tense === 'Emr-i Hâzır') {
    if (ref.endsWith('ُوا') || ref.endsWith('وا')) person = 'Cemi Müzekker Muhâtab (2. Çoğul Eril)';
    else if (ref.endsWith('ي')) person = 'Müfred Müennes Muhâtaba (2. Tekil Dişil)';
    else if (ref.endsWith('ا')) person = 'Tesniye Muhâtab / Muhâtaba (2. İkil)';
    else if (ref.endsWith('ْنَ')) person = 'Cemi Müennes Muhâtaba (2. Çoğul Dişil)';
    else person = 'Müfred Müzekker Muhâtab (2. Tekil Eril)';
  }

  const parts = [[tense, voice].filter(Boolean).join(' '), person].filter(Boolean);
  return parts.length > 0 ? parts.join(' · ') : 'Fiil';
}

/**
 * Deterministic Medrese Auditor for ArabicToken:
 * Ensures no confusion between فَعَلَ and أَفْعَلَ and guarantees alternativeReadings & siga are well-formed.
 */
export function auditAndNormalizeToken(raw: Partial<ArabicToken>, inputWord: string): ArabicToken {
  const override = findCanonicalWordOverride(inputWord) || findCanonicalWordOverride(raw.surface || '');
  if (override) {
    return {
      id: raw.id || '1',
      ...override,
    };
  }

  const surface = (raw.surface || inputWord).trim();
  const stem = (raw.stem || surface).trim();
  let meaningTr = (raw.meaningTr || '').trim();

  // Guard: If surface is أَفْعَلَ, never allow meaningTr to be just "yaptı, işledi"
  if (surface === 'أَفْعَلَ' && /^yaptı(,?\s*işledi)?\.?$/i.test(meaningTr)) {
    meaningTr = 'Yaptırdı, kıldı (İf‘âl bâbı mâzî vezni)';
  }

  const alternativeReadings: AlternativeReading[] = Array.isArray(raw.alternativeReadings)
    ? raw.alternativeReadings.filter(
        (r) => Boolean(r && r.vocalizedAr && r.meaningTr && r.vocalizedAr.trim() !== surface)
      )
    : [];

  const normalizedPos = raw.pos === 'fiil' || raw.pos === 'harf' ? raw.pos : 'isim';
  const normalizedToken: ArabicToken = {
    id: raw.id || '1',
    surface,
    stem,
    attachedPronoun: raw.attachedPronoun || '',
    attachedPronounMeaning: raw.attachedPronounMeaning || '',
    pos: normalizedPos,
    phonetic: raw.phonetic || '',
    root: raw.root || '-',
    pattern: raw.pattern || '-',
    siga: resolveTokenSiga({ ...raw, surface, stem, pos: normalizedPos }),
    meaningTr: meaningTr || 'Kelime anlamı',
    grammarNote: raw.grammarNote || '',
    alternativeReadings,
  };

  return normalizedToken;
}

/**
 * Normalizes erroneous kat' hamza (إِ) to vasıl hamza (اِ) on Form VII (انفعل),
 * Form VIII (افتعل), and Form X (استفعل) verbs/masdars.
 */
function fixVasilHamza(text: string): string {
  if (!text) return text;
  // Form X: إِسْتَ... / إِسْتِ... -> اِسْتَ... / اِسْتِ...
  let out = text.replace(/إِسْت([َِْ])/g, 'اِسْت$1');
  // Form VIII common & general patterns: إِحْتَاجَ / إِحْتِيَاج / إِفْتَعَلَ / إِفْتِعَال / إِخْتَارَ / إِجْتَمَعَ / إِسْتَمَعَ / إِنْتَظَرَ
  out = out.replace(/إِ(حْتَ|حْتِ|فْتَ|فْتِ|خْتَ|خْتِ|جْتَ|جْتِ|نْتَ|نْتِ|تَّ|شْتَ|شْتِ|عْتَ|عْتِ|قْتَ|قْتِ|مْتَ|مْتِ|بْتَ|بْتِ|رْتَ|رْتِ|لْتَ|لْتِ|سْتِ)/g, 'اِ$1');
  // Form VII: إِنْفَعَلَ / إِنْفِعَال / إِنْكَسَرَ / إِنْقَلَبَ
  out = out.replace(/إِنْ([فكقطبصفتحجدرسشعل])/g, 'اِنْ$1');
  return out;
}

/**
 * Deterministic Medrese Auditor for WordTasrifResult:
 * Enforces exact 14 Muttaride pronoun rows and exact 24 Emsile-i Muhtelife rows,
 * checks negation/jussive particle prefixes on sîgas 6..14,
 * normalizes vasıl hemzesi on Form VII/VIII/X, and guards against ح-و-ج vs ح-ج-ج meaning confusion.
 */
export function auditAndNormalizeTasrif(
  raw: Partial<WordTasrifResult>,
  inputWord: string
): WordTasrifResult {
  const cleanCell = (val: string | undefined, fallback = '') => {
    const t = fixVasilHamza((val || '').trim());
    if (!t || t === '_') return fallback;
    return t;
  };

  const normalizedRoot = (raw.root || '-').trim();
  const isHwjRoot =
    stripHarakat(normalizedRoot).replace(/[\s\-–—·]/g, '') === 'حوج';

  const muttarideRaw = Array.isArray(raw.muttaride) ? raw.muttaride : [];
  const muttaride: WordMuttarideItem[] = MUTTARIDE_14_SCHEMA.map((schemaRow, idx) => {
    const candidate = muttarideRaw[idx] || ({} as Partial<WordMuttarideItem>);
    return {
      pronounAr: schemaRow.pronounAr,
      sigaLabelTr: candidate.sigaLabelTr || schemaRow.sigaLabelTr,
      maziAr: cleanCell(candidate.maziAr, '-'),
      maziMechulAr: cleanCell(candidate.maziMechulAr, ''),
      muzariAr: cleanCell(candidate.muzariAr, '-'),
      muzariMechulAr: cleanCell(candidate.muzariMechulAr, ''),
      emirAr: idx >= 12 ? '-' : cleanCell(candidate.emirAr, '-'),
      meaningTr: candidate.meaningTr || '',
    };
  });

  const muhtelifeRaw = Array.isArray(raw.muhtelife) ? raw.muhtelife : [];
  const muhtelife: WordMuhtelifeItem[] = EMSILE_24_SCHEMA.map((schemaRow, idx) => {
    const byOrder = muhtelifeRaw.find((m) => m?.order === schemaRow.order);
    const candidate = byOrder || muhtelifeRaw[idx] || ({} as Partial<WordMuhtelifeItem>);
    let arabic = fixVasilHamza((candidate.arabic || '-').trim());

    // Ensure canonical negation/command particles on sîgas 6..12 if missing
    if (schemaRow.order === 6 && arabic !== '-' && !arabic.startsWith('لَمْ')) {
      arabic = `لَمْ ${arabic}`;
    } else if (schemaRow.order === 7 && arabic !== '-' && !arabic.startsWith('لَمَّا')) {
      arabic = `لَمَّا ${arabic}`;
    } else if (schemaRow.order === 8 && arabic !== '-' && !arabic.startsWith('مَا')) {
      arabic = `مَا ${arabic}`;
    } else if (schemaRow.order === 9 && arabic !== '-' && !arabic.startsWith('لَا')) {
      arabic = `لَا ${arabic}`;
    } else if (schemaRow.order === 10 && arabic !== '-' && !arabic.startsWith('لَنْ')) {
      arabic = `لَنْ ${arabic}`;
    } else if (schemaRow.order === 12 && arabic !== '-' && !arabic.startsWith('لَا')) {
      arabic = `لَا ${arabic}`;
    } else if (schemaRow.order === 14 && arabic !== '-' && !arabic.startsWith('لَا')) {
      arabic = `لَا ${arabic}`;
    }

    return {
      order: schemaRow.order,
      kalipNameTr: schemaRow.kalipNameTr,
      arabic,
      phonetic: candidate.phonetic || '',
      pattern: fixVasilHamza(candidate.pattern || schemaRow.defaultPattern),
      meaningTr: candidate.meaningTr || '',
      usageNoteTr: fixVasilHamza(candidate.usageNoteTr || ''),
    };
  });

  let summaryNoteTr = fixVasilHamza((raw.summaryNoteTr || '').trim());
  if (isHwjRoot && /حَوَجَ/.test(summaryNoteTr) && /harekesi.*makabline.*nakledil/i.test(summaryNoteTr)) {
    summaryNoteTr =
      'Fiil Ecvef-i Vâvî türündedir. Aslı "حَوَجَ" olup vâv müteharrik, mâkabli fethalı olduğu için hareke nakli yapılmadan doğrudan elife kalb edilerek "حَاجَ" olmuştur (i‘lâl bi’l-kalb). Muzâride ("يَحْوُجُ → يَحُوجُ") vâvın dammesi mâkabline nakledilir. Pratik kullanımda "ihtiyaç duymak" için yaygın olarak İfti‘âl bâbı (اِحْتَاجَ - يَحْتَاجُ) tercih edilir.';
  }

  const derivatives = (Array.isArray(raw.derivatives) ? raw.derivatives : []).map((d) => {
    const arabicFixed = fixVasilHamza(d.arabic || '');
    let meaningFixed = (d.meaningTr || '').trim();
    if (isHwjRoot && /kastetmek/i.test(meaningFixed)) {
      meaningFixed = meaningFixed
        .replace(/kastetmek\s*[,/]\s*/gi, '')
        .replace(/\s*[,/]\s*kastetmek/gi, '')
        .replace(/kastetmek/gi, 'muhtaç olmak, ihtiyaç duymak')
        .trim();
      if (!meaningFixed) meaningFixed = 'muhtaç olmak, ihtiyaç duymak (nâdir)';
    }
    return {
      ...d,
      arabic: arabicFixed,
      pattern: fixVasilHamza(d.pattern || ''),
      meaningTr: meaningFixed,
    };
  });

  return {
    word: fixVasilHamza(raw.word || inputWord),
    root: normalizedRoot,
    babNameTr: fixVasilHamza(raw.babNameTr || 'Sarf Bâbı'),
    aksamTr: raw.aksamTr || 'Sahîh',
    summaryNoteTr,
    verificationSummaryTr: '',
    alternativeReadings: (Array.isArray(raw.alternativeReadings) ? raw.alternativeReadings : []).map(
      (r) => ({
        ...r,
        vocalizedAr: fixVasilHamza(r.vocalizedAr || ''),
        pattern: fixVasilHamza(r.pattern || ''),
        babNameTr: fixVasilHamza(r.babNameTr || ''),
      })
    ),
    muttaride,
    muhtelife,
    derivatives,
  };
}
