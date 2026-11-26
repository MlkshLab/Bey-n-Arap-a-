import type { ArabicToken, CEFRLevel, DialogueLine, DialogueTopic } from '../types/arabic';

const t = (
  id: string,
  surface: string,
  pos: 'isim' | 'fiil' | 'harf',
  phonetic: string,
  root: string,
  pattern: string,
  meaningTr: string,
  opts?: {
    stem?: string;
    attachedPronoun?: string;
    attachedPronounMeaning?: string;
  }
): ArabicToken => ({
  id,
  surface,
  stem: opts?.stem ?? surface,
  attachedPronoun: opts?.attachedPronoun,
  attachedPronounMeaning: opts?.attachedPronounMeaning,
  pos,
  phonetic,
  root,
  pattern,
  meaningTr,
});

interface DialoguePatch {
  level: CEFRLevel;
  keyExpressions: Array<{ arabic: string; meaningTr: string }>;
  extraLines: DialogueLine[];
}

const DIALOGUE_PATCHES: Record<string, DialoguePatch> = {
  'dlg-greeting': {
    level: 'A1',
    keyExpressions: [
      { arabic: 'كَيْفَ حَالُكَ؟', meaningTr: 'Nasılsın?' },
      { arabic: 'أَنَا بِخَيْرٍ وَالحَمْدُ لِلَّهِ', meaningTr: 'İyiyim, elhamdülillah' },
      { arabic: 'تَشَرَّفْتُ بِمَعْرِفَتِكَ', meaningTr: 'Tanıştığımıza memnun oldum' },
    ],
    extraLines: [
      {
        id: 'dg-4',
        speaker: 'كَرِيمٌ',
        speakerTr: 'Kerîm',
        arabic: 'وَأَنَا كَرِيمٌ، أَهْلًا وَسَهْلًا بِكَ. إِلَى اللِّقَاءِ قَرِيبًا إِنْ شَاءَ اللَّهُ.',
        translationTr: 'Ben de Kerîm, hoş geldin. İnşallah yakında görüşmek üzere.',
        tokens: [
          t('dg4-1', 'وَأَنَا', 'isim', 've enâ', '-', 'ضَمِيرٌ مُنْفَصِلٌ', 've ben'),
          t('dg4-2', 'كَرِيمٌ', 'isim', 'kerîmun', 'ك - ر - م', 'فَعِيلٌ', 'Kerîm'),
          t('dg4-3', 'أَهْلًا', 'isim', 'ehlen', 'أ - ه - ل', 'فَعْلًا', 'hoş geldin'),
          t('dg4-4', 'وَسَهْلًا', 'isim', 've sehlen', 'س - ه - ل', 'فَعْلًا', 've sefa geldin'),
          t('dg4-5', 'بِكَ', 'harf', 'bike', '-', 'حَرْفُ جَرٍّ + ضَمِيرٌ', 'sana / seninle'),
          t('dg4-6', 'إِلَى', 'harf', 'ilâ', '-', 'حَرْفُ جَرٍّ', '-e kadar'),
          t('dg4-7', 'اللِّقَاءِ', 'isim', 'el-likâi', 'ل - ق - ي', 'فِعَالٌ', 'görüşme / buluşma'),
          t('dg4-8', 'قَرِيبًا', 'isim', 'karîben', 'ق - ر - ب', 'فَعِيلٌ', 'yakında'),
          t('dg4-9', 'إِنْ', 'harf', 'in', '-', 'حَرْفُ شَرْطٍ', 'eğer'),
          t('dg4-10', 'شَاءَ', 'fiil', 'şâe', 'ش - ي - أ', 'فَعَلَ', 'dilerse'),
          t('dg4-11', 'اللَّهُ', 'isim', 'Allâhu', 'أ - ل - ه', 'لَفْظُ الجَلَالَةِ', 'Allah'),
        ],
      },
    ],
  },
  'dlg-travel': {
    level: 'A2',
    keyExpressions: [
      { arabic: 'جَوَازُ السَّفَرِ', meaningTr: 'Pasaport' },
      { arabic: 'مَتَى تَنْطَلِقُ الطَّائِرَةُ؟', meaningTr: 'Uçak ne zaman kalkıyor?' },
      { arabic: 'بِطَاقَةُ الصُّعُودِ', meaningTr: 'Biniş kartı' },
    ],
    extraLines: [
      {
        id: 'dt-3',
        speaker: 'المُوَظَّفُ',
        speakerTr: 'Görevli',
        arabic: 'تَنْطَلِقُ بَعْدَ سَاعَةٍ مِنَ البَوَّابَةِ الرَّابِعَةِ. هَذِهِ بِطَاقَةُ الصُّعُودِ.',
        translationTr: 'Bir saat sonra dördüncü kapıdan kalkıyor. İşte biniş kartınız.',
        tokens: [
          t('dt3-1', 'تَنْطَلِقُ', 'fiil', 'tentaliku', 'ط - ل - ق', 'تَنْفَعِلُ', 'kalkıyor'),
          t('dt3-2', 'بَعْدَ', 'isim', 'ba’de', 'ب - ع - د', 'ظَرْفُ زَمَانٍ', 'sonra'),
          t('dt3-3', 'سَاعَةٍ', 'isim', 'sâ’atin', 'س - و - ع', 'فَعَلَةٌ', 'bir saat'),
          t('dt3-4', 'مِنَ', 'harf', 'mine', '-', 'حَرْفُ جَرٍّ', '-den'),
          t('dt3-5', 'البَوَّابَةِ', 'isim', 'el-bevvâbeti', 'ب - و - ب', 'فَعَّالَةٌ', 'kapı'),
          t('dt3-6', 'الرَّابِعَةِ', 'isim', 'er-râbi’ati', 'ر - ب - ع', 'فَاعِلَةٌ', 'dördüncü'),
          t('dt3-7', 'هَذِهِ', 'isim', 'hâzihî', '-', 'اِسْمُ إِشَارَةٍ', 'bu'),
          t('dt3-8', 'بِطَاقَةُ', 'isim', 'bitâkatu', 'ب - ط - ق', 'فِعَالَةٌ', 'kartı'),
          t('dt3-9', 'الصُّعُودِ', 'isim', 'es-su’ûdi', 'ص - ع - د', 'فُعُولٌ', 'biniş'),
        ],
      },
      {
        id: 'dt-4',
        speaker: 'المُسَافِرُ',
        speakerTr: 'Yolcu',
        arabic: 'شُكْرًا جَزِيلًا عَلَى مُسَاعَدَتِكَ، بَارَكَ اللَّهُ فِيكَ.',
        translationTr: 'Yardımınız için çok teşekkür ederim, Allah sizden razı olsun.',
        tokens: [
          t('dt4-1', 'شُكْرًا', 'isim', 'şukren', 'ش - ك - ر', 'فُعْلًا', 'teşekkürler'),
          t('dt4-2', 'جَزِيلًا', 'isim', 'cezîlen', 'ج - ز - ل', 'فَعِيلًا', 'çok / bol'),
          t('dt4-3', 'عَلَى', 'harf', 'alâ', '-', 'حَرْفُ جَرٍّ', 'için / üzerine'),
          t('dt4-4', 'مُسَاعَدَتِكَ', 'isim', 'musâ’adetike', 'س - ع - د', 'مُفَاعَلَةٌ', 'yardımın', {
            stem: 'مُسَاعَدَتِ',
            attachedPronoun: 'كَ',
            attachedPronounMeaning: '-ke (senin)',
          }),
          t('dt4-5', 'بَارَكَ', 'fiil', 'bârake', 'ب - ر - ك', 'فَاعَلَ', 'bereket versin'),
          t('dt4-6', 'اللَّهُ', 'isim', 'Allâhu', 'أ - ل - ه', 'لَفْظُ الجَلَالَةِ', 'Allah'),
          t('dt4-7', 'فِيكَ', 'harf', 'fîke', '-', 'حَرْفُ جَرٍّ + ضَمِيرٌ', 'sana'),
        ],
      },
    ],
  },
  'dlg-market': {
    level: 'A2',
    keyExpressions: [
      { arabic: 'لَوْ سَمَحْتَ', meaningTr: 'Affedersiniz' },
      { arabic: 'بِكَمْ هَذَا؟', meaningTr: 'Bu ne kadar?' },
      { arabic: 'هَلْ يُوجَدُ اللَّوْنُ الأَزْرَقُ؟', meaningTr: 'Mavi rengi var mı?' },
    ],
    extraLines: [
      {
        id: 'dm-3',
        speaker: 'المُشْتَرِي',
        speakerTr: 'Müşteri',
        arabic: 'جَمِيلٌ جِدًّا! هَلْ يُوجَدُ مِنْهُ اللَّوْنُ الأَزْرَقُ؟',
        translationTr: 'Çok güzel! Bunun mavi rengi var mı?',
        tokens: [
          t('dm3-1', 'جَمِيلٌ', 'isim', 'cemîlun', 'ج - م - ل', 'فَعِيلٌ', 'güzel'),
          t('dm3-2', 'جِدًّا', 'isim', 'cidden', 'ج - د - د', 'فِعْلًا', 'çok'),
          t('dm3-3', 'هَلْ', 'harf', 'hel', '-', 'حَرْفُ اسْتِفْهَامٍ', 'mı / mi'),
          t('dm3-4', 'يُوجَدُ', 'fiil', 'yûcedu', 'و - ج - د', 'يُفْعَلُ', 'vardır / bulunur'),
          t('dm3-5', 'مِنْهُ', 'harf', 'minhu', '-', 'حَرْفُ جَرٍّ + ضَمِيرٌ', 'ondan'),
          t('dm3-6', 'اللَّوْنُ', 'isim', 'el-levnu', 'ل - و - ن', 'فَعْلٌ', 'renk'),
          t('dm3-7', 'الأَزْرَقُ', 'isim', 'el-ezraku', 'ز - ر - ق', 'أَفْعَلُ', 'mavi'),
        ],
      },
      {
        id: 'dm-4',
        speaker: 'البَائِعُ',
        speakerTr: 'Satıcı',
        arabic: 'نَعَمْ بِالتَّأْكِيدِ، تَفَضَّلْ لِتُجَرِّبَ المَقَاسَ المُنَاسِبَ.',
        translationTr: 'Evet elbette, uygun bedeni denemek için buyurun.',
        tokens: [
          t('dm4-1', 'نَعَمْ', 'harf', 'ne’am', '-', 'حَرْفُ جَوَابٍ', 'evet'),
          t('dm4-2', 'بِالتَّأْكِيدِ', 'isim', 'bit-te’kîdi', 'أ - ك - د', 'تَفْعِيلٌ', 'elbette'),
          t('dm4-3', 'تَفَضَّلْ', 'fiil', 'tefaddal', 'ف - ض - ل', 'تَفَعَّلْ', 'buyurun'),
          t('dm4-4', 'لِتُجَرِّبَ', 'fiil', 'li-tucerribe', 'ج - ر - ب', 'تُفَعِّلَ', 'denemen için'),
          t('dm4-5', 'المَقَاسَ', 'isim', 'el-mekâse', 'ق - ي - س', 'مَفْعَلٌ', 'beden / ölçü'),
          t('dm4-6', 'المُنَاسِبَ', 'isim', 'el-munâsibe', 'ن - س - ب', 'مُفَاعِلٌ', 'uygun'),
        ],
      },
    ],
  },
  'dlg-restaurant': {
    level: 'A1',
    keyExpressions: [
      { arabic: 'مَاذَا تُحِبُّ أَنْ تَطْلُبَ؟', meaningTr: 'Ne sipariş etmek istersiniz?' },
      { arabic: 'مِنْ فَضْلِكَ', meaningTr: 'Lütfen' },
      { arabic: 'الحِسَابَ مِنْ فَضْلِكَ', meaningTr: 'Hesabı alabilir miyim lütfen' },
    ],
    extraLines: [
      {
        id: 'dr-3',
        speaker: 'النَّادِلُ',
        speakerTr: 'Garson',
        arabic: 'حَاضِرٌ، سَيَكُونُ الطَّعَامُ جَاهِزًا خِلَالَ عَشْرِ دَقَائِقَ. هَلْ تُرِيدُ شَايًا؟',
        translationTr: 'Hay hay, yemek on dakika içinde hazır olacak. Çay ister misiniz?',
        tokens: [
          t('dr3-1', 'حَاضِرٌ', 'isim', 'hâdirun', 'ح - ض - ر', 'فَاعِلٌ', 'hay hay / hazır'),
          t('dr3-2', 'سَيَكُونُ', 'fiil', 'se-yekûnu', 'ك - و - ن', 'يَفْعُلُ', 'olacak'),
          t('dr3-3', 'الطَّعَامُ', 'isim', 'et-ta’âmu', 'ط - ع - م', 'فَعَالٌ', 'yemek'),
          t('dr3-4', 'جَاهِزًا', 'isim', 'câhizen', 'ج - ه - ز', 'فَاعِلًا', 'hazır'),
          t('dr3-5', 'خِلَالَ', 'isim', 'hilâle', 'خ - ل - ل', 'ظَرْفُ زَمَانٍ', 'içinde'),
          t('dr3-6', 'عَشْرِ', 'isim', 'aşri', 'ع - ش - ر', 'فَعْلٌ', 'on'),
          t('dr3-7', 'دَقَائِقَ', 'isim', 'dekâika', 'د - ق - ق', 'فَعَائِلُ', 'dakika'),
          t('dr3-8', 'هَلْ', 'harf', 'hel', '-', 'حَرْفُ اسْتِفْهَامٍ', 'mı / mi'),
          t('dr3-9', 'تُرِيدُ', 'fiil', 'turîdu', 'ر - و - د', 'تُفْعِلُ', 'ister misin'),
          t('dr3-10', 'شَايًا', 'isim', 'şâyen', '-', 'اِسْمٌ', 'çay'),
        ],
      },
      {
        id: 'dr-4',
        speaker: 'الزَّبُونُ',
        speakerTr: 'Müşteri',
        arabic: 'نَعَمْ، كُوبَ شَايٍ سَاخِنٍ مَعَ الحِسَابِ مِنْ فَضْلِكَ.',
        translationTr: 'Evet, hesapla birlikte bir bardak sıcak çay lütfen.',
        tokens: [
          t('dr4-1', 'نَعَمْ', 'harf', 'ne’am', '-', 'حَرْفُ جَوَابٍ', 'evet'),
          t('dr4-2', 'كُوبَ', 'isim', 'kûbe', 'ك - و - ب', 'فُعْلٌ', 'bir bardak'),
          t('dr4-3', 'شَايٍ', 'isim', 'şâyin', '-', 'اِسْمٌ', 'çay'),
          t('dr4-4', 'سَاخِنٍ', 'isim', 'sâhinin', 'س - خ - ن', 'فَاعِلٌ', 'sıcak'),
          t('dr4-5', 'مَعَ', 'isim', 'me’a', '-', 'ظَرْفٌ', 'ile birlikte'),
          t('dr4-6', 'الحِسَابِ', 'isim', 'el-hisâbi', 'ح - س - ب', 'فِعَالٌ', 'hesap'),
          t('dr4-7', 'مِنْ', 'harf', 'min', '-', 'حَرْفُ جَرٍّ', '-den'),
          t('dr4-8', 'فَضْلِكَ', 'isim', 'fadlike', 'ف - ض - ل', 'فَعْلٌ', 'lütfen'),
        ],
      },
    ],
  },
  'dlg-daily': {
    level: 'A2',
    keyExpressions: [
      { arabic: 'مَا رَأْيُكِ فِي...؟', meaningTr: '... hakkında ne dersin?' },
      { arabic: 'فِكْرَةٌ رَائِعَةٌ!', meaningTr: 'Harika bir fikir!' },
      { arabic: 'فِي أَيِّ سَاعَةٍ نَلْتَقِي؟', meaningTr: 'Saat kaçta buluşalım?' },
    ],
    extraLines: [
      {
        id: 'dd-3',
        speaker: 'لَيْلَى',
        speakerTr: 'Leylâ',
        arabic: 'مُمْتَازٌ! فِي أَيِّ سَاعَةٍ نَلْتَقِي أَمَامَ الحَدِيقَةِ؟',
        translationTr: 'Mükemmel! Parkın önünde saat kaçta buluşalım?',
        tokens: [
          t('dd3-1', 'مُمْتَازٌ', 'isim', 'mumtâzun', 'م - ي - ز', 'مُفْتَعَلٌ', 'mükemmel'),
          t('dd3-2', 'فِي', 'harf', 'fî', '-', 'حَرْفُ جَرٍّ', '-de'),
          t('dd3-3', 'أَيِّ', 'isim', 'eyyi', '-', 'اِسْمُ اسْتِفْهَامٍ', 'hangi'),
          t('dd3-4', 'سَاعَةٍ', 'isim', 'sâ’atin', 'س - و - ع', 'فَعَلَةٌ', 'saatte'),
          t('dd3-5', 'نَلْتَقِي', 'fiil', 'neltekî', 'ل - ق - ي', 'نَفْتَعِلُ', 'buluşalım'),
          t('dd3-6', 'أَمَامَ', 'isim', 'emâme', 'أ - م - م', 'ظَرْفُ مَكَانٍ', 'önünde'),
          t('dd3-7', 'الحَدِيقَةِ', 'isim', 'el-hadîkati', 'ح - د - ق', 'فَعِيلَةٌ', 'park / bahçe'),
        ],
      },
      {
        id: 'dd-4',
        speaker: 'سَارَةُ',
        speakerTr: 'Sâra',
        arabic: 'نَلْتَقِي فِي السَّاعَةِ الرَّابِعَةِ عَصْرًا، سَأَكُونُ هُنَاكَ فِي المَوْعِدِ.',
        translationTr: 'İkindin saat dörtte buluşalım, tam vaktinde orada olacağım.',
        tokens: [
          t('dd4-1', 'نَلْتَقِي', 'fiil', 'neltekî', 'ل - ق - ي', 'نَفْتَعِلُ', 'buluşalım'),
          t('dd4-2', 'فِي', 'harf', 'fî', '-', 'حَرْفُ جَرٍّ', '-de'),
          t('dd4-3', 'السَّاعَةِ', 'isim', 'es-sâ’ati', 'س - و - ع', 'فَعَلَةٌ', 'saat'),
          t('dd4-4', 'الرَّابِعَةِ', 'isim', 'er-râbi’ati', 'ر - ب - ع', 'فَاعِلَةٌ', 'dört'),
          t('dd4-5', 'عَصْرًا', 'isim', 'asren', 'ع - ص - ر', 'فَعْلًا', 'ikindin'),
          t('dd4-6', 'سَأَكُونُ', 'fiil', 'se-ekûnu', 'ك - و - ن', 'أَفْعُلُ', 'olacağım'),
          t('dd4-7', 'هُنَاكَ', 'isim', 'hunâke', '-', 'ظَرْفُ مَكَانٍ', 'orada'),
          t('dd4-8', 'فِي', 'harf', 'fî', '-', 'حَرْفُ جَرٍّ', '-de'),
          t('dd4-9', 'المَوْعِدِ', 'isim', 'el-mev’idi', 'و - ع - د', 'مَفْعِلٌ', 'vakit / randevu'),
        ],
      },
    ],
  },
  'dlg-knowledge': {
    level: 'B1',
    keyExpressions: [
      { arabic: 'يُسَاعِدُنِي عَلَى فَهْمِ...', meaningTr: '... anlamama yardımcı oluyor' },
      { arabic: 'هَلْ تَنْصَحُنِي بِهِ؟', meaningTr: 'Onu bana tavsiye eder misin?' },
      { arabic: 'يُمْكِنُنَا مُذَاكَرَتُهُ مَعًا', meaningTr: 'Onu birlikte müzakere edebiliriz' },
    ],
    extraLines: [
      {
        id: 'dk-3',
        speaker: 'عُمَرُ',
        speakerTr: 'Ömer',
        arabic: 'هَلْ تَنْصَحُنِي بِهِ لِلْمُبْتَدِئِينَ، وَأَيْنَ أَجِدُ نُسْخَةً مِنْهُ؟',
        translationTr: 'Yeni başlayanlar için onu bana tavsiye eder misin ve bir nüshasını nerede bulabilirim?',
        tokens: [
          t('dk3-1', 'هَلْ', 'harf', 'hel', '-', 'حَرْفُ اسْتِفْهَامٍ', 'mı / mi'),
          t('dk3-2', 'تَنْصَحُنِي', 'fiil', 'tensahunî', 'ن - ص - ح', 'تَفْعَلُ', 'bana tavsiye eder misin', {
            stem: 'تَنْصَحُ',
            attachedPronoun: 'نِي',
            attachedPronounMeaning: '-nî (bana)',
          }),
          t('dk3-3', 'بِهِ', 'harf', 'bihî', '-', 'حَرْفُ جَرٍّ + ضَمِيرٌ', 'onu'),
          t('dk3-4', 'لِلْمُبْتَدِئِينَ', 'isim', 'lil-mubtediîne', 'ب - د - أ', 'مُفْتَعِلِينَ', 'yeni başlayanlar için'),
          t('dk3-5', 'وَأَيْنَ', 'isim', 've eyne', '-', 'اِسْمُ اسْتِفْهَامٍ', 've nerede'),
          t('dk3-6', 'أَجِدُ', 'fiil', 'ecidu', 'و - ج - د', 'أَفْعِلُ', 'bulurum'),
          t('dk3-7', 'نُسْخَةً', 'isim', 'nushaten', 'ن - س - خ', 'فُعْلَةٌ', 'bir nüsha'),
          t('dk3-8', 'مِنْهُ', 'harf', 'minhu', '-', 'حَرْفُ جَرٍّ + ضَمِيرٌ', 'ondan'),
        ],
      },
      {
        id: 'dk-4',
        speaker: 'يُوسُفُ',
        speakerTr: 'Yusuf',
        arabic: 'نَعَمْ، أُسْلُوبُهُ وَاضِحٌ جِدًّا. تَجِدُهُ فِي مَكْتَبَةِ الجَامِعَةِ وَيُمْكِنُنَا مُذَاكَرَتُهُ مَعًا.',
        translationTr: 'Evet, üslubu çok açık. Üniversite kütüphanesinde bulabilirsin; birlikte de müzakere edebiliriz.',
        tokens: [
          t('dk4-1', 'نَعَمْ', 'harf', 'ne’am', '-', 'حَرْفُ جَوَابٍ', 'evet'),
          t('dk4-2', 'أُسْلُوبُهُ', 'isim', 'uslûbuhû', 'س - ل - ب', 'أُفْعُولٌ', 'üslubu', {
            stem: 'أُسْلُوبُ',
            attachedPronoun: 'هُ',
            attachedPronounMeaning: '-hu (onun)',
          }),
          t('dk4-3', 'وَاضِحٌ', 'isim', 'vâdihun', 'و - ض - ح', 'فَاعِلٌ', 'açık / net'),
          t('dk4-4', 'جِدًّا', 'isim', 'cidden', 'ج - د - د', 'فِعْلًا', 'çok'),
          t('dk4-5', 'تَجِدُهُ', 'fiil', 'teciduhû', 'و - ج - د', 'تَفْعِلُ', 'onu bulursun', {
            stem: 'تَجِدُ',
            attachedPronoun: 'هُ',
            attachedPronounMeaning: '-hu (onu)',
          }),
          t('dk4-6', 'فِي', 'harf', 'fî', '-', 'حَرْفُ جَرٍّ', '-de'),
          t('dk4-7', 'مَكْتَبَةِ', 'isim', 'mektebeti', 'ك - ت - ب', 'مَفْعَلَةٌ', 'kütüphanesi'),
          t('dk4-8', 'الجَامِعَةِ', 'isim', 'el-câmi’ati', 'ج - م - ع', 'فَاعِلَةٌ', 'üniversite'),
          t('dk4-9', 'وَيُمْكِنُنَا', 'fiil', 've yumkinunâ', 'م - ك - ن', 'يُفْعِلُ', 'mümkün olur', {
            stem: 'وَيُمْكِنُ',
            attachedPronoun: 'نَا',
            attachedPronounMeaning: '-nâ (bize)',
          }),
          t('dk4-10', 'مُذَاكَرَتُهُ', 'isim', 'muzâkeratuhû', 'ذ - ك - ر', 'مُفَاعَلَةٌ', 'onu müzakere etmek', {
            stem: 'مُذَاكَرَتُ',
            attachedPronoun: 'هُ',
            attachedPronounMeaning: '-hu (onu)',
          }),
          t('dk4-11', 'مَعًا', 'isim', 'me’an', '-', 'حَالٌ', 'birlikte'),
        ],
      },
    ],
  },
};

export const EXTRA_CURATED_DIALOGUES: DialogueTopic[] = [
  {
    id: 'dlg-pharmacy',
    category: 'Sağlık',
    level: 'B1',
    title: 'Sağlık & Eczane',
    titleAr: 'الصِّحَّةُ وَالصَّيْدَلِيَّةُ',
    subtitle: 'Şikâyet bildirme, ilaç tarifi ve geçmiş olsun temennisi',
    keyExpressions: [
      { arabic: 'أَشْعُرُ بِصُدَاعٍ شَدِيدٍ', meaningTr: 'Şiddetli baş ağrısı hissediyorum' },
      { arabic: 'شَفَاكَ اللَّهُ', meaningTr: 'Allah şifa versin' },
      { arabic: 'مَرَّتَيْنِ فِي اليَوْمِ', meaningTr: 'Günde iki kez' },
    ],
    lines: [
      {
        id: 'dp-1',
        speaker: 'المَرِيضُ',
        speakerTr: 'Hasta',
        arabic: 'السَّلَامُ عَلَيْكُمْ، أَشْعُرُ بِصُدَاعٍ شَدِيدٍ مُنْذُ الصَّبَاحِ.',
        translationTr: 'Selamünaleyküm, sabahtan beri şiddetli bir baş ağrısı hissediyorum.',
        tokens: [
          t('dp1-1', 'السَّلَامُ', 'isim', 'es-selâmu', 'س - ل - م', 'فَعَالٌ', 'selam'),
          t('dp1-2', 'عَلَيْكُمْ', 'harf', 'aleykum', '-', 'حَرْفُ جَرٍّ + ضَمِيرٌ', 'üzerinize olsun'),
          t('dp1-3', 'أَشْعُرُ', 'fiil', 'eş’uru', 'ش - ع - ر', 'أَفْعُلُ', 'hissediyorum'),
          t('dp1-4', 'بِصُدَاعٍ', 'isim', 'bi-sudâ’in', 'ص - د - ع', 'فُعَالٌ', 'baş ağrısı'),
          t('dp1-5', 'شَدِيدٍ', 'isim', 'şedîdin', 'ش - د - د', 'فَعِيلٌ', 'şiddetli'),
          t('dp1-6', 'مُنْذُ', 'harf', 'munzu', '-', 'حَرْفُ جَرٍّ', '-den beri'),
          t('dp1-7', 'الصَّبَاحِ', 'isim', 'es-sabâhi', 'ص - ب - ح', 'فَعَالٌ', 'sabah'),
        ],
      },
      {
        id: 'dp-2',
        speaker: 'الصَّيْدَلِيُّ',
        speakerTr: 'Eczacı',
        arabic: 'شَفَاكَ اللَّهُ! هَلْ عِنْدَكَ حُمَّى أَوْ سُعَالٌ أَيْضًا؟',
        translationTr: 'Allah şifa versin! Ateşiniz veya öksürüğünüz de var mı?',
        tokens: [
          t('dp2-1', 'شَفَاكَ', 'fiil', 'şefâke', 'ش - ف - ي', 'فَعَلَ', 'sana şifa versin', {
            stem: 'شَفَا',
            attachedPronoun: 'كَ',
            attachedPronounMeaning: '-ke (sana)',
          }),
          t('dp2-2', 'اللَّهُ', 'isim', 'Allâhu', 'أ - ل - ه', 'لَفْظُ الجَلَالَةِ', 'Allah'),
          t('dp2-3', 'هَلْ', 'harf', 'hel', '-', 'حَرْفُ اسْتِفْهَامٍ', 'mı / mi'),
          t('dp2-4', 'عِنْدَكَ', 'isim', 'indeke', 'ع - ن - د', 'ظَرْفٌ + ضَمِيرٌ', 'sende var mı', {
            stem: 'عِنْدَ',
            attachedPronoun: 'كَ',
            attachedPronounMeaning: '-ke (sende)',
          }),
          t('dp2-5', 'حُمَّى', 'isim', 'hummâ', 'ح - م - م', 'فُعْلَى', 'ateş'),
          t('dp2-6', 'أَوْ', 'harf', 'ev', '-', 'حَرْفُ عَطْفٍ', 'veya'),
          t('dp2-7', 'سُعَالٌ', 'isim', 'su’âlun', 'س - ع - ل', 'فُعَالٌ', 'öksürük'),
          t('dp2-8', 'أَيْضًا', 'isim', 'eydan', 'أ - ي - ض', 'مَصْدَرٌ', 'ayrıca'),
        ],
      },
      {
        id: 'dp-3',
        speaker: 'المَرِيضُ',
        speakerTr: 'Hasta',
        arabic: 'لَا، صُدَاعٌ فَقَطْ. كَيْفَ أَسْتَعْمِلُ هَذَا الدَّوَاءَ؟',
        translationTr: 'Hayır, sadece baş ağrısı. Bu ilacı nasıl kullanmalıyım?',
        tokens: [
          t('dp3-1', 'لَا', 'harf', 'lâ', '-', 'حَرْفُ جَوَابٍ', 'hayır'),
          t('dp3-2', 'صُدَاعٌ', 'isim', 'sudâ’un', 'ص - د - ع', 'فُعَالٌ', 'baş ağrısı'),
          t('dp3-3', 'فَقَطْ', 'harf', 'fekat', '-', 'حَصْرٌ', 'sadece'),
          t('dp3-4', 'كَيْفَ', 'isim', 'keyfe', '-', 'اِسْمُ اسْتِفْهَامٍ', 'nasıl'),
          t('dp3-5', 'أَسْتَعْمِلُ', 'fiil', 'esta’milu', 'ع - م - ل', 'أَسْتَفْعِلُ', 'kullanırım'),
          t('dp3-6', 'هَذَا', 'isim', 'hâzâ', '-', 'اِسْمُ إِشَارَةٍ', 'bu'),
          t('dp3-7', 'الدَّوَاءَ', 'isim', 'ed-devâe', 'د - و - ي', 'فَعَالٌ', 'ilaç'),
        ],
      },
      {
        id: 'dp-4',
        speaker: 'الصَّيْدَلِيُّ',
        speakerTr: 'Eczacı',
        arabic: 'خُذْ حَبَّةً وَاحِدَةً بَعْدَ الطَّعَامِ مَرَّتَيْنِ فِي اليَوْمِ، وَاشْرَبْ كَثِيرًا مِنَ المَاءِ.',
        translationTr: 'Günde iki kez yemekten sonra bir tablet alın ve bol su için.',
        tokens: [
          t('dp4-1', 'خُذْ', 'fiil', 'huz', 'أ - خ - ذ', 'فُعْلْ', 'al (emir)'),
          t('dp4-2', 'حَبَّةً', 'isim', 'habbeten', 'ح - ب - ب', 'فَعْلَةٌ', 'bir tablet'),
          t('dp4-3', 'وَاحِدَةً', 'isim', 'vâhideten', 'و - ح - د', 'فَاعِلَةٌ', 'bir'),
          t('dp4-4', 'بَعْدَ', 'isim', 'ba’de', 'ب - ع - د', 'ظَرْفُ زَمَانٍ', 'sonra'),
          t('dp4-5', 'الطَّعَامِ', 'isim', 'et-ta’âmi', 'ط - ع - م', 'فَعَالٌ', 'yemek'),
          t('dp4-6', 'مَرَّتَيْنِ', 'isim', 'merrateyni', 'م - ر - ر', 'فَعْلَتَيْنِ', 'iki kez'),
          t('dp4-7', 'فِي', 'harf', 'fî', '-', 'حَرْفُ جَرٍّ', '-de'),
          t('dp4-8', 'اليَوْمِ', 'isim', 'el-yevmi', 'ي - و - م', 'فَعْلٌ', 'gün'),
          t('dp4-9', 'وَاشْرَبْ', 'fiil', 'veşrab', 'ش - ر - ب', 'اِفْعَلْ', 've iç'),
          t('dp4-10', 'كَثِيرًا', 'isim', 'kesîren', 'ك - ث - ر', 'فَعِيلًا', 'bol / çok'),
          t('dp4-11', 'مِنَ', 'harf', 'mine', '-', 'حَرْفُ جَرٍّ', '-den'),
          t('dp4-12', 'المَاءِ', 'isim', 'el-mâi', 'م - و - ه', 'فَعْلٌ', 'su'),
        ],
      },
    ],
  },
];

export function enrichCuratedDialogues(base: DialogueTopic[]): DialogueTopic[] {
  const enriched = base.map((topic) => {
    const patch = DIALOGUE_PATCHES[topic.id];
    if (!patch) return topic;
    return {
      ...topic,
      level: topic.level ?? patch.level,
      keyExpressions: topic.keyExpressions ?? patch.keyExpressions,
      lines: [...topic.lines, ...patch.extraLines],
    };
  });
  return [...enriched, ...EXTRA_CURATED_DIALOGUES];
}
