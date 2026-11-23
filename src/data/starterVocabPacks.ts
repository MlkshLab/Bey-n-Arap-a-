import type { PartOfSpeech } from '../types/arabic';

export interface StarterVocabSeed {
  arabic: string;
  phonetic: string;
  root: string;
  pattern: string;
  pos: PartOfSpeech;
  meaningTr: string;
  exampleSentence: string;
}

export interface StarterVocabPack {
  id: string;
  titleTr: string;
  subtitleTr: string;
  words: StarterVocabSeed[];
}

export const STARTER_VOCAB_PACKS: StarterVocabPack[] = [
  {
    id: 'pack_temel_fiiller',
    titleTr: 'Temel Fiiller',
    subtitleTr: 'En sık kullanılan 8 sülâsî mücerred fiil',
    words: [
      {
        arabic: 'كَتَبَ',
        phonetic: 'ketebe',
        root: 'ك - ت - ب',
        pattern: 'فَعَلَ',
        pos: 'fiil',
        meaningTr: 'yazdı',
        exampleSentence: 'كَتَبَ الطَّالِبُ الدَّرْسَ.',
      },
      {
        arabic: 'ذَهَبَ',
        phonetic: 'zehebe',
        root: 'ذ - ه - ب',
        pattern: 'فَعَلَ',
        pos: 'fiil',
        meaningTr: 'gitti',
        exampleSentence: 'ذَهَبَ أَحْمَدُ إِلَى الْمَدْرَسَةِ.',
      },
      {
        arabic: 'جَلَسَ',
        phonetic: 'celese',
        root: 'ج - ل - س',
        pattern: 'فَعَلَ',
        pos: 'fiil',
        meaningTr: 'oturdu',
        exampleSentence: 'جَلَسَ الطَّالِبُ فِي الصَّفِّ.',
      },
      {
        arabic: 'فَتَحَ',
        phonetic: 'feteha',
        root: 'ف - ت - ح',
        pattern: 'فَعَلَ',
        pos: 'fiil',
        meaningTr: 'açtı',
        exampleSentence: 'فَتَحَ الْمُعَلِّمُ الْكِتَابَ.',
      },
      {
        arabic: 'سَمِعَ',
        phonetic: 'semia',
        root: 'س - م - ع',
        pattern: 'فَعِلَ',
        pos: 'fiil',
        meaningTr: 'işitti, duydu',
        exampleSentence: 'سَمِعَ الطَّالِبُ الصَّوْتَ.',
      },
      {
        arabic: 'قَرَأَ',
        phonetic: 'karee',
        root: 'ق - ر - أ',
        pattern: 'فَعَلَ',
        pos: 'fiil',
        meaningTr: 'okudu',
        exampleSentence: 'قَرَأَ الطِّفْلُ قِصَّةً جَمِيلَةً.',
      },
      {
        arabic: 'نَظَرَ',
        phonetic: 'nezara',
        root: 'ن - ظ - ر',
        pattern: 'فَعَلَ',
        pos: 'fiil',
        meaningTr: 'baktı',
        exampleSentence: 'نَظَرَ الْمُسَافِرُ إِلَى السَّمَاءِ.',
      },
      {
        arabic: 'خَرَجَ',
        phonetic: 'harece',
        root: 'خ - ر - ج',
        pattern: 'فَعَلَ',
        pos: 'fiil',
        meaningTr: 'çıktı',
        exampleSentence: 'خَرَجَ الطُّلَّابُ مِنَ الصَّفِّ.',
      },
    ],
  },
  {
    id: 'pack_gunluk_isimler',
    titleTr: 'Günlük Hayat İsimleri',
    subtitleTr: 'Okul, ev ve günlük konuşmada geçen 8 temel isim',
    words: [
      {
        arabic: 'كِتَابٌ',
        phonetic: 'kitâbun',
        root: 'ك - ت - ب',
        pattern: 'فِعَالٌ',
        pos: 'isim',
        meaningTr: 'kitap',
        exampleSentence: 'هَذَا كِتَابٌ نَافِعٌ.',
      },
      {
        arabic: 'مَدْرَسَةٌ',
        phonetic: 'medresetun',
        root: 'د - ر - س',
        pattern: 'مَفْعَلَةٌ',
        pos: 'isim',
        meaningTr: 'okul',
        exampleSentence: 'الْمَدْرَسَةُ قَرِيبَةٌ مِنَ الْبَيْتِ.',
      },
      {
        arabic: 'صَدِيقٌ',
        phonetic: 'sadîkun',
        root: 'ص - د - ق',
        pattern: 'فَعِيلٌ',
        pos: 'isim',
        meaningTr: 'arkadaş, dost',
        exampleSentence: 'الصَّدِيقُ الصَّادِقُ كَنْزٌ.',
      },
      {
        arabic: 'بَيْتٌ',
        phonetic: 'beytun',
        root: 'ب - ي - ت',
        pattern: 'فَعْلٌ',
        pos: 'isim',
        meaningTr: 'ev',
        exampleSentence: 'بَيْتُنَا وَاسِعٌ وَنَظِيفٌ.',
      },
      {
        arabic: 'طَرِيقٌ',
        phonetic: 'tarîkun',
        root: 'ط - ر - ق',
        pattern: 'فَعِيلٌ',
        pos: 'isim',
        meaningTr: 'yol',
        exampleSentence: 'هَذَا الطَّرِيقُ يُؤَدِّي إِلَى السُّوقِ.',
      },
      {
        arabic: 'وَقْتٌ',
        phonetic: 'vaktun',
        root: 'و - ق - ت',
        pattern: 'فَعْلٌ',
        pos: 'isim',
        meaningTr: 'vakit, zaman',
        exampleSentence: 'الْوَقْتُ أَثْمَنُ مِنَ الذَّهَبِ.',
      },
      {
        arabic: 'قَلَمٌ',
        phonetic: 'kalemun',
        root: 'ق - ل - م',
        pattern: 'فَعَلٌ',
        pos: 'isim',
        meaningTr: 'kalem',
        exampleSentence: 'أَكْتُبُ الدَّرْسَ بِالْقَلَمِ.',
      },
      {
        arabic: 'مَاءٌ',
        phonetic: 'mâun',
        root: 'م - و - ه',
        pattern: 'فَعْلٌ',
        pos: 'isim',
        meaningTr: 'su',
        exampleSentence: 'شَرِبْتُ مَاءً بَارِدًا.',
      },
    ],
  },
  {
    id: 'pack_ilim_hikmet',
    titleTr: 'İlim & Klasik Metin',
    subtitleTr: 'Klasik Arapça metinlerde sık karşılaşılan 8 kavram',
    words: [
      {
        arabic: 'عِلْمٌ',
        phonetic: 'ilmun',
        root: 'ع - ل - م',
        pattern: 'فِعْلٌ',
        pos: 'isim',
        meaningTr: 'ilim, bilgi',
        exampleSentence: 'طَلَبُ الْعِلْمِ فَرِيضَةٌ.',
      },
      {
        arabic: 'حِكْمَةٌ',
        phonetic: 'hikmetun',
        root: 'ح - ك - م',
        pattern: 'فِعْلَةٌ',
        pos: 'isim',
        meaningTr: 'hikmet, bilgelik',
        exampleSentence: 'الْحِكْمَةُ ضَالَّةُ الْمُؤْمِنِ.',
      },
      {
        arabic: 'صَبْرٌ',
        phonetic: 'sabrun',
        root: 'ص - ب - ر',
        pattern: 'فَعْلٌ',
        pos: 'isim',
        meaningTr: 'sabır',
        exampleSentence: 'الصَّبْرُ مِفْتَاحُ الْفَرَجِ.',
      },
      {
        arabic: 'شُكْرٌ',
        phonetic: 'şukrun',
        root: 'ش - ك - ر',
        pattern: 'فُعْلٌ',
        pos: 'isim',
        meaningTr: 'şükür, teşekkür',
        exampleSentence: 'الشُّكْرُ يَزِيدُ النِّعْمَةَ.',
      },
      {
        arabic: 'قَلْبٌ',
        phonetic: 'kalbun',
        root: 'ق - ل - ب',
        pattern: 'فَعْلٌ',
        pos: 'isim',
        meaningTr: 'kalp, gönül',
        exampleSentence: 'الْقَلْبُ السَّلِيمُ نِعْمَةٌ عَظِيمَةٌ.',
      },
      {
        arabic: 'حَقٌّ',
        phonetic: 'hakkun',
        root: 'ح - ق - ق',
        pattern: 'فَعْلٌ',
        pos: 'isim',
        meaningTr: 'hak, gerçek',
        exampleSentence: 'قُلِ الْحَقَّ وَلَوْ كَانَ مُرًّا.',
      },
      {
        arabic: 'خَيْرٌ',
        phonetic: 'hayrun',
        root: 'خ - ي - ر',
        pattern: 'فَعْلٌ',
        pos: 'isim',
        meaningTr: 'hayır, iyilik',
        exampleSentence: 'خَيْرُ النَّاسِ أَنْفَعُهُمْ لِلنَّاسِ.',
      },
      {
        arabic: 'بَيَانٌ',
        phonetic: 'beyânun',
        root: 'ب - ي - ن',
        pattern: 'فَعَالٌ',
        pos: 'isim',
        meaningTr: 'beyân, açık anlatım',
        exampleSentence: 'الْبَيَانُ يُوَضِّحُ الْمَعْنَى.',
      },
    ],
  },
];

export const ALL_STARTER_SEEDS: StarterVocabSeed[] = STARTER_VOCAB_PACKS.flatMap((p) => p.words);
