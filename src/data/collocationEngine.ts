import type {
  ArabicToken,
  CollocationKind,
  DetectedCollocation,
  PartOfSpeech,
  WordContextExplanation,
} from '../types/arabic';
import { normalizeArabicForCompare, stripHarakat } from '../utils/arabicText';

interface CollocationPatternDef {
  id: string;
  arabic: string;
  phonetic: string;
  meaningTr: string;
  kind: CollocationKind;
  pos: PartOfSpeech;
  usageTemplateTr: string;
  noteTr: string;
  /** Ordered matchers for tokens in the collocation */
  matchers: Array<(norm: string, rawBare: string) => boolean>;
  /** Max allowed intervening words between matcher[i] and matcher[i+1]. Defaults to 0 (strictly adjacent). */
  maxGap?: number;
  /** Explanation tailored when the user clicks the preposition/last token vs the head token */
  whyPrepositionTr: string;
  whyHeadTr: string;
  irabPrepositionTr?: string;
  harakaPrepositionTr?: string;
}

function normWord(text: string): string {
  return normalizeArabicForCompare(text)
    .replace(/ى/g, 'ي')
    .replace(/ة/g, 'ه');
}

function stripOptionalConjunction(norm: string): string {
  if (norm.length >= 3 && (norm.startsWith('و') || norm.startsWith('ف'))) {
    return norm.slice(1);
  }
  return norm;
}

function exactOrConj(targets: string[]): (norm: string) => boolean {
  const set = new Set(targets.map((t) => normWord(t)));
  return (norm: string) => set.has(norm) || set.has(stripOptionalConjunction(norm));
}

function startsWithAny(prefixes: string[]): (norm: string) => boolean {
  const normPrefixes = prefixes.map((p) => normWord(p));
  return (norm: string) => {
    const bare = stripOptionalConjunction(norm);
    return normPrefixes.some((p) => norm.startsWith(p) || bare.startsWith(p));
  };
}

function containsRootSkeleton(stems: string[]): (norm: string) => boolean {
  const normStems = stems.map((s) => normWord(s));
  return (norm: string) => {
    const bare = stripOptionalConjunction(norm);
    return normStems.some((s) => bare === s || bare.startsWith(s) || bare.includes(s));
  };
}

function matchesAttachedBi(norm: string, rawBare: string): boolean {
  if (norm === 'ب' || norm === 'به' || norm === 'بها' || norm === 'بهم' || norm === 'بك' || norm === 'بي' || norm === 'بنا') {
    return true;
  }
  const bare = stripOptionalConjunction(rawBare.trim());
  return bare.startsWith('بال') || (bare.startsWith('ب') && bare.length >= 3 && !bare.startsWith('بح') && !bare.startsWith('بع') && !bare.startsWith('بي'));
}

const COLLOCATION_PATTERNS: CollocationPatternDef[] = [
  {
    id: 'col_ma_rayuka_fi',
    arabic: 'مَا رَأْيُكَ فِي',
    phonetic: "mâ re'yuke fî",
    meaningTr: '... hakkında ne dersin / fikrin nedir?',
    kind: 'kalip',
    pos: 'isim',
    usageTemplateTr: 'مَا رَأْيُكَ/رَأْيُكِ فِي + [Mecrûr İsim]',
    noteTr:
      'Öneri veya fikir sorarken kullanılan yerleşik bir Arapça kalıptır. "رَأْي" kelimesi "فِي" harf-i ceri ile birlikte kullanılır.',
    matchers: [exactOrConj(['ما']), startsWithAny(['راي']), exactOrConj(['في'])],
    maxGap: 0,
    whyPrepositionTr:
      'Buradaki "فِي" kelimesi tek başına "-de, içinde" anlamı için değil, hemen öncesindeki "مَا رَأْيُكِ" (fikrin nedir) yapısının ayrılmaz kalıp eki olarak gelmiştir ("... konusunda / hakkında ne dersin?").',
    whyHeadTr:
      '"مَا رَأْيُكَ/رَأْيُكِ فِي" kalıbının kurucu unsurudur; ardından mutlaka "فِي" harf-i ceri ve mecrûr bir isim alarak öneri veya görüş sorar.',
    irabPrepositionTr: 'Harf-i Cer (مَا رَأْيُكَ فِي kalıbının parçası)',
    harakaPrepositionTr: 'Harf-i cer olduğundan sükûn üzere mebnîdir; ardından gelen ismi kesre ile mecrûr yapar.',
  },
  {
    id: 'col_la_budda_min',
    arabic: 'لَا بُدَّ مِنْ',
    phonetic: 'lâ budde min',
    meaningTr: '... gerekir, kaçınılmazdır',
    kind: 'kalip',
    pos: 'harf',
    usageTemplateTr: 'لَا بُدَّ مِنْ + [Mecrûr İsim / Mastar]',
    noteTr: 'Gereklilik ve zorunluluk bildiren çok yaygın bir kalıptır; her zaman "مِنْ" harf-i ceri ile bağlanır.',
    matchers: [exactOrConj(['لا']), exactOrConj(['بد']), exactOrConj(['من'])],
    maxGap: 0,
    whyPrepositionTr:
      '"مِنْ" harf-i ceri burada "-den" ayrılma anlamıyla değil, "لَا بُدَّ مِنْ" (kaçınılmazdır / şarttır) gereklilik kalıbını tamamlamak için gelmiştir.',
    whyHeadTr:
      'Gereklilik bildiren "لَا بُدَّ مِنْ" kalıbının parçasıdır; kendisinden sonra "مِنْ" ile mecrûr isim/mastar alır.',
  },
  {
    id: 'col_la_basa_bi',
    arabic: 'لَا بَأْسَ بِـ',
    phonetic: "lâ be'se bi",
    meaningTr: 'sorun değil, fena değil, sakıncası yok',
    kind: 'kalip',
    pos: 'harf',
    usageTemplateTr: 'لَا بَأْسَ بِـ + [Mecrûr İsim]',
    noteTr: 'Onay, teselli veya "bir sakıncası yok" anlamı verir; "بِـ" harf-i ceri ile tamamlanır.',
    matchers: [exactOrConj(['لا']), exactOrConj(['باس']), matchesAttachedBi],
    maxGap: 0,
    whyPrepositionTr:
      '"بِـ" harf-i ceri burada "لَا بَأْسَ بِـ" (sakıncası yok) kalıbının zorunlu tamamlayıcısıdır.',
    whyHeadTr: '"لَا بَأْسَ بِـ" kalıp ifadesinin ana unsurudur.',
  },
  {
    id: 'col_min_fadlika',
    arabic: 'مِنْ فَضْلِكَ',
    phonetic: 'min fadlike',
    meaningTr: 'lütfen, rica etsem',
    kind: 'kalip',
    pos: 'isim',
    usageTemplateTr: 'مِنْ فَضْلِكَ / مِنْ فَضْلِكِ',
    noteTr: 'Nezaket kalıbıdır; lafzen "lütfundan" anlamına gelir ve "فَضْل" kelimesi "مِنْ" yüzünden mecrûr olur.',
    matchers: [exactOrConj(['من']), startsWithAny(['فضل'])],
    maxGap: 0,
    whyPrepositionTr:
      '"مِنْ" harf-i ceri "فَضْل" kelimesiyle birleşerek nezaket kalıbı ("lütfen") kurar ve "فَضْلِ" kelimesini kesre ile mecrûr yapar.',
    whyHeadTr:
      'Nezaket ifade eden "مِنْ فَضْلِكَ" (lütfen) kalıbının parçasıdır; "مِنْ" harf-i cerinden dolayı mecrûr okunur.',
  },
  {
    id: 'col_min_ajli',
    arabic: 'مِنْ أَجْلِ',
    phonetic: 'min ecli',
    meaningTr: '... için, uğruna, sebebiyle',
    kind: 'kalip',
    pos: 'harf',
    usageTemplateTr: 'مِنْ أَجْلِ + [Muzâfun İleyh / Mecrûr]',
    noteTr: 'Amaç veya sebep bildiren bileşik edat kalıbıdır.',
    matchers: [exactOrConj(['من']), exactOrConj(['اجل'])],
    maxGap: 0,
    whyPrepositionTr:
      '"مِنْ" ve "أَجْلِ" birlikte tek bir amaç edatı ("... için") oluşturur; ardından gelen isim muzâfun ileyh olarak mecrûr olur.',
    whyHeadTr: 'Amaç/sebep bildiren "مِنْ أَجْلِ" kalıbının kurucu unsurudur.',
  },
  {
    id: 'col_ala_ar_raghmi_min',
    arabic: 'عَلَى الرَّغْمِ مِنْ',
    phonetic: 'ale’r-rağmi min',
    meaningTr: '...-e rağmen',
    kind: 'kalip',
    pos: 'harf',
    usageTemplateTr: 'عَلَى الرَّغْمِ مِنْ + [Mecrûr İsim]',
    noteTr: 'Zıtlık/karşıtlık bildiren yerleşik üçlü kalıptır.',
    matchers: [exactOrConj(['علي']), exactOrConj(['الرغم', 'رغم']), exactOrConj(['من'])],
    maxGap: 0,
    whyPrepositionTr:
      '"عَلَى الرَّغْمِ مِنْ" (...-e rağmen) üçlü kalıbının parçasıdır; tek başına değil bütün olarak zıtlık anlamı verir.',
    whyHeadTr: '"عَلَى الرَّغْمِ مِنْ" (...-e rağmen) kalıp ifadesinin unsurudur.',
  },
  {
    id: 'col_bi_nisba_ila',
    arabic: 'بِالنِّسْبَةِ إِلَى',
    phonetic: 'bi’n-nisbeti ilâ',
    meaningTr: '...-e göre, ... bakımından',
    kind: 'kalip',
    pos: 'harf',
    usageTemplateTr: 'بِالنِّسْبَةِ إِلَى + [Mecrûr İsim]',
    noteTr: 'Bakış açısı veya kıyaslama bildiren yerleşik kalıptır.',
    matchers: [exactOrConj(['بالنسبه', 'بالنسبة']), exactOrConj(['الي', 'ل'])],
    maxGap: 0,
    whyPrepositionTr:
      '"إِلَى" burada yönelme değil, "بِالنِّسْبَةِ إِلَى" (...-e göre / ... açısından) kalıbının tamamlayıcı harf-i ceridir.',
    whyHeadTr: '"بِالنِّسْبَةِ إِلَى" (...-e göre) kalıbının kurucu unsurudur.',
  },
  {
    id: 'col_bil_idafa_ila',
    arabic: 'بِالإِضَافَةِ إِلَى',
    phonetic: 'bi’l-idâfeti ilâ',
    meaningTr: '...-e ek olarak, bunun yanı sıra',
    kind: 'kalip',
    pos: 'harf',
    usageTemplateTr: 'بِالإِضَافَةِ إِلَى + [Mecrûr İsim]',
    noteTr: 'Ek bilgi bağlayan yerleşik ifade kalıbıdır.',
    matchers: [exactOrConj(['بالاضافه', 'بالاضافة']), exactOrConj(['الي'])],
    maxGap: 0,
    whyPrepositionTr:
      '"إِلَى" burada "بِالإِضَافَةِ إِلَى" (...-e ek olarak) kalıbını tamamlar ve sonrasındaki ismi mecrûr kılar.',
    whyHeadTr: '"بِالإِضَافَةِ إِلَى" kalıbının parçasıdır.',
  },
  {
    id: 'col_ila_janibi',
    arabic: 'إِلَى جَانِبِ',
    phonetic: 'ilâ cânibi',
    meaningTr: '... yanında, yanı sıra',
    kind: 'kalip',
    pos: 'harf',
    usageTemplateTr: 'إِلَى جَانِبِ + [Muzâfun İleyh]',
    noteTr: 'Hem yer ("yanında") hem soyut ekleme ("yanı sıra") anlamıyla kalıp hâlinde kullanılır.',
    matchers: [exactOrConj(['الي']), exactOrConj(['جانب'])],
    maxGap: 0,
    whyPrepositionTr: '"إِلَى جَانِبِ" kalıbının bir parçası olarak "yanında / yanı sıra" anlamı verir.',
    whyHeadTr: '"إِلَى جَانِبِ" kalıbının unsurudur; "إِلَى" harf-i ceri "جَانِبِ" ismini mecrûr yapar.',
  },
  {
    id: 'col_fi_al_haqiqa',
    arabic: 'فِي الحَقِيقَةِ',
    phonetic: 'fi’l-hakîkati',
    meaningTr: 'aslında, gerçekte',
    kind: 'kalip',
    pos: 'isim',
    usageTemplateTr: 'فِي الحَقِيقَةِ',
    noteTr: 'Sözü pekiştiren veya açıklayan yerleşik zarf kalıbıdır.',
    matchers: [exactOrConj(['في']), exactOrConj(['الحقيقه', 'الحقيقة'])],
    maxGap: 0,
    whyPrepositionTr: '"فِي" harf-i ceri "الحَقِيقَةِ" ile birleşerek "gerçekte / aslında" kalıp zarfını oluşturur.',
    whyHeadTr: '"فِي الحَقِيقَةِ" (gerçekte) kalıbının parçasıdır; "فِي" harf-i ceri ile mecrûr olur.',
  },
  {
    id: 'col_ala_kulli_hal',
    arabic: 'عَلَى كُلِّ حَالٍ',
    phonetic: 'alâ külli hâlin',
    meaningTr: 'her hâlükârda, ne olursa olsun',
    kind: 'kalip',
    pos: 'isim',
    usageTemplateTr: 'عَلَى كُلِّ حَالٍ',
    noteTr: 'Konuşma ve yazı dilinde sık kullanılan kalıp geçiş ifadesidir.',
    matchers: [exactOrConj(['علي']), exactOrConj(['كل']), exactOrConj(['حال'])],
    maxGap: 0,
    whyPrepositionTr: '"عَلَى كُلِّ حَالٍ" (her hâlükârda) üçlü kalıbının parçasıdır.',
    whyHeadTr: '"عَلَى كُلِّ حَالٍ" kalıbının kurucu ögesidir.',
  },
  {
    id: 'col_maa_al_asaf',
    arabic: 'مَعَ الأَسَفِ',
    phonetic: 'mea’l-esefi',
    meaningTr: 'maalesef, ne yazık ki',
    kind: 'kalip',
    pos: 'isim',
    usageTemplateTr: 'مَعَ الأَسَفِ',
    noteTr: 'Üzüntü bildiren kalıp ifadedir; "مَعَ" zarfından sonra gelen "الأَسَفِ" muzâfun ileyh olarak mecrûr olur.',
    matchers: [exactOrConj(['مع']), exactOrConj(['الاسف'])],
    maxGap: 0,
    whyPrepositionTr: '"مَعَ الأَسَفِ" (maalesef) kalıp ifadesinin unsurudur.',
    whyHeadTr: '"مَعَ الأَسَفِ" (maalesef) kalıbının parçasıdır; muzâfun ileyh olarak kesre ile mecrûr olur.',
  },
  {
    id: 'col_in_shaa_allah',
    arabic: 'إِنْ شَاءَ اللَّهُ',
    phonetic: 'in şâellâh',
    meaningTr: 'inşallah, Allah dilerse',
    kind: 'kalip',
    pos: 'fiil',
    usageTemplateTr: 'إِنْ شَاءَ اللَّهُ',
    noteTr: 'Geleceğe dair temenni ve şart kalıbıdır.',
    matchers: [exactOrConj(['ان']), exactOrConj(['شاء']), exactOrConj(['الله'])],
    maxGap: 0,
    whyPrepositionTr: '"إِنْ شَاءَ اللَّهُ" (Allah dilerse) kalıp şart cümlesinin parçasıdır.',
    whyHeadTr: '"إِنْ شَاءَ اللَّهُ" kalıp ifadesinin unsurudur.',
  },
  {
    id: 'col_min_jadid',
    arabic: 'مِنْ جَدِيدٍ',
    phonetic: 'min cedîdin',
    meaningTr: 'yeniden, tekrar',
    kind: 'kalip',
    pos: 'isim',
    usageTemplateTr: 'مِنْ جَدِيدٍ',
    noteTr: '"مِنْ" ve "جَدِيد" birlikte "yeniden, baştan" anlamında kalıp zarf oluşturur.',
    matchers: [exactOrConj(['من']), exactOrConj(['جديد'])],
    maxGap: 0,
    whyPrepositionTr: '"مِنْ" harf-i ceri "جَدِيدٍ" ile birleşerek "yeniden / tekrar" kalıbını kurar.',
    whyHeadTr: '"مِنْ جَدِيدٍ" (yeniden) kalıbının parçasıdır; "مِنْ" harf-i cerinden dolayı tenvîn-i kesre ile mecrûr olur.',
  },
  {
    id: 'col_fi_al_bidaya',
    arabic: 'فِي البِدَايَةِ',
    phonetic: 'fi’l-bidâyeti',
    meaningTr: 'başlangıçta, ilk başta',
    kind: 'kalip',
    pos: 'isim',
    usageTemplateTr: 'فِي البِدَايَةِ',
    noteTr: 'Anlatı akışında sık geçen zaman/sıralama kalıbıdır.',
    matchers: [exactOrConj(['في']), exactOrConj(['البدايه', 'البداية'])],
    maxGap: 0,
    whyPrepositionTr: '"فِي" harf-i ceri "البِدَايَةِ" ile birleşerek "başlangıçta" anlamında zaman kalıbı oluşturur.',
    whyHeadTr: '"فِي البِدَايَةِ" kalıbının parçasıdır; "فِي" ile kesre üzere mecrûr olur.',
  },
  {
    id: 'col_fi_an_nihaya',
    arabic: 'فِي النِّهَايَةِ',
    phonetic: 'fi’n-nihâyeti',
    meaningTr: 'sonunda, nihayetinde',
    kind: 'kalip',
    pos: 'isim',
    usageTemplateTr: 'فِي النِّهَايَةِ',
    noteTr: 'Sonuç bildiren yaygın kalıp ifadedir.',
    matchers: [exactOrConj(['في']), exactOrConj(['النهايه', 'النهاية'])],
    maxGap: 0,
    whyPrepositionTr: '"فِي" harf-i ceri "النِّهَايَةِ" ile birleşerek "sonunda" kalıbını kurar.',
    whyHeadTr: '"فِي النِّهَايَةِ" kalıbının parçasıdır; "فِي" ile mecrûr olur.',
  },
  // --- Harf-i Cerli Fiiller (Verb + Preposition Collocations) ---
  {
    id: 'col_bahatha_an',
    arabic: 'بَحَثَ عَنْ',
    phonetic: 'behase an',
    meaningTr: 'aramak, araştırmak',
    kind: 'harf_i_cer',
    pos: 'fiil',
    usageTemplateTr: 'بَحَثَ / يَبْحَثُ + عَنْ + [Mecrûr]',
    noteTr: 'Arapçada "aramak" fiili nesnesini doğrudan değil, mutlaka "عَنْ" harf-i ceriyle alır.',
    matchers: [containsRootSkeleton(['بحث', 'يبحث', 'تبحث', 'ابحث', 'نبحث']), exactOrConj(['عن'])],
    maxGap: 2,
    whyPrepositionTr:
      '"عَنْ" burada "-den hakkında" değil, öncesindeki "بَحَثَ" (aramak) fiilinin zorunlu harf-i ceri olarak gelmiştir. Bu fiil aranan şeye her zaman "عَنْ" ile bağlanır.',
    whyHeadTr:
      '"بَحَثَ" fiili harf-i cerli (müteaddî bi-harfi’l-cer) bir fiildir; neyi aradığını belirtmek için "عَنْ" harf-i ceriyle birlikte kullanılır.',
  },
  {
    id: 'col_dhahaba_ila',
    arabic: 'ذَهَبَ إِلَى',
    phonetic: 'zehebe ilâ',
    meaningTr: '-e gitmek',
    kind: 'harf_i_cer',
    pos: 'fiil',
    usageTemplateTr: 'ذَهَبَ / يَذْهَبُ + إِلَى + [Yer İsmi]',
    noteTr: '"ذَهَبَ" fiili gidilen yönü/yeri göstermek için "إِلَى" harf-i ceri ile kullanılır.',
    matchers: [containsRootSkeleton(['ذهب', 'يذهب', 'تذهب', 'اذهب', 'نذهب']), exactOrConj(['الي'])],
    maxGap: 2,
    whyPrepositionTr:
      '"إِلَى" harf-i ceri, öncesindeki "ذَهَبَ" (gitmek) fiilinin yöneldiği hedefi belirtmek için gelmiştir ("-e/-a gitmek").',
    whyHeadTr: '"ذَهَبَ" fiili yönelme bildirdiğinden hedefini "إِلَى" harf-i ceri ile alır.',
  },
  {
    id: 'col_hasala_ala',
    arabic: 'حَصَلَ عَلَى',
    phonetic: 'hasale alâ',
    meaningTr: 'elde etmek, kazanmak, sahip olmak',
    kind: 'harf_i_cer',
    pos: 'fiil',
    usageTemplateTr: 'حَصَلَ / يَحْصُلُ + عَلَى + [Mecrûr]',
    noteTr: '"حَصَلَ" tek başına "olmak/gerçekleşmek" demektir; "عَلَى" ile birleştiğinde "elde etmek" anlamı kazanır.',
    matchers: [containsRootSkeleton(['حصل', 'يحصل', 'تحصل', 'احصل', 'نحصل']), exactOrConj(['علي'])],
    maxGap: 2,
    whyPrepositionTr:
      '"عَلَى" burada "üzerinde" anlamında değildir; "حَصَلَ" fiiliyle kalıp kurarak fiilin anlamını "olmak"tan "elde etmek / kazanmak"a dönüştürür.',
    whyHeadTr:
      '"حَصَلَ" fiili "عَلَى" harf-i ceri ile kullanıldığında "elde etmek" anlamını kazanır.',
  },
  {
    id: 'col_fakkara_fi',
    arabic: 'فَكَّرَ فِي',
    phonetic: 'fekkere fî',
    meaningTr: 'hakkında düşünmek',
    kind: 'harf_i_cer',
    pos: 'fiil',
    usageTemplateTr: 'فَكَّرَ / يُفَكِّرُ + فِي + [Mecrûr]',
    noteTr: 'Bir konu üzerine düşünmek anlamında "فَكَّرَ" fiili daima "فِي" harf-i ceri ister.',
    matchers: [containsRootSkeleton(['فكر', 'يفكر', 'تفكر', 'افكر', 'نفكر']), exactOrConj(['في'])],
    maxGap: 2,
    whyPrepositionTr:
      '"فِي" burada yer bildirmez; öncesindeki "فَكَّرَ" (düşünmek) fiilinin konusunu bağlamak için zorunlu harf-i cer olarak gelmiştir.',
    whyHeadTr: '"فَكَّرَ" fiili düşünülen konuya "فِي" harf-i ceri ile bağlanır.',
  },
  {
    id: 'col_raghiba_fi',
    arabic: 'رَغِبَ فِي',
    phonetic: 'rağibe fî',
    meaningTr: 'istemek, arzulamak, rağbet etmek',
    kind: 'harf_i_cer',
    pos: 'fiil',
    usageTemplateTr: 'رَغِبَ / يَرْغَبُ + فِي + [Mecrûr]',
    noteTr: 'Dikkat: "رَغِبَ فِي" istemek, "رَغِبَ عَنْ" ise tam tersi yüz çevirmek/istememek demektir.',
    matchers: [containsRootSkeleton(['رغب', 'يرغب', 'ترغب', 'ارغب', 'نرغب']), exactOrConj(['في'])],
    maxGap: 2,
    whyPrepositionTr:
      '"فِي" harf-i ceri burada çok kritiktir: "رَغِبَ" fiiline "istemek / arzulamak" anlamını verir (eğer "عَنْ" gelseydi anlam tam tersine "yüz çevirmek" olurdu).',
    whyHeadTr: '"رَغِبَ" fiili aldığı harf-i cere göre anlam değiştirir; "فِي" ile "istemek" anlamındadır.',
  },
  {
    id: 'col_raghiba_an',
    arabic: 'رَغِبَ عَنْ',
    phonetic: 'rağibe an',
    meaningTr: 'yüz çevirmek, istememek',
    kind: 'harf_i_cer',
    pos: 'fiil',
    usageTemplateTr: 'رَغِبَ / يَرْغَبُ + عَنْ + [Mecrûr]',
    noteTr: '"رَغِبَ" fiili "عَنْ" harf-i ceriyle birleşince "uzak durmak, yüz çevirmek" anlamı kazanır.',
    matchers: [containsRootSkeleton(['رغب', 'يرغب', 'ترغب', 'ارغب', 'نرغب']), exactOrConj(['عن'])],
    maxGap: 2,
    whyPrepositionTr:
      '"عَنْ" harf-i ceri öncesindeki "رَغِبَ" fiilinin anlamını belirler: "عَنْ" ile kullanıldığında "yüz çevirmek / istememek" anlamı doğar.',
    whyHeadTr: '"رَغِبَ عَنْ" harf-i cerli fiil kalıbıdır ve "yüz çevirmek" anlamına gelir.',
  },
  {
    id: 'col_shaara_bi',
    arabic: 'شَعَرَ بِـ',
    phonetic: 'şa‘ara bi',
    meaningTr: 'hissetmek, farkına varmak',
    kind: 'harf_i_cer',
    pos: 'fiil',
    usageTemplateTr: 'شَعَرَ / يَشْعُرُ + بِـ + [Mecrûr]',
    noteTr: 'Duygu veya his belirtirken "شَعَرَ" fiili nesnesini "بِـ" harf-i ceriyle alır.',
    matchers: [containsRootSkeleton(['شعر', 'يشعر', 'تشعر', 'اشعر', 'نشعر']), matchesAttachedBi],
    maxGap: 2,
    whyPrepositionTr:
      '"بِـ" harf-i ceri öncesindeki "شَعَرَ" (hissetmek) fiilinin hissettiği şeyi bağlayan kalıp harf-i ceridir.',
    whyHeadTr: '"شَعَرَ" fiili hissedilen duygu veya duruma "بِـ" harf-i ceriyle bağlanır.',
  },
  {
    id: 'col_ahassa_bi',
    arabic: 'أَحَسَّ بِـ',
    phonetic: 'ehasse bi',
    meaningTr: 'hissetmek, sezmek',
    kind: 'harf_i_cer',
    pos: 'fiil',
    usageTemplateTr: 'أَحَسَّ / يُحِسُّ + بِـ + [Mecrûr]',
    noteTr: '"أَحَسَّ" fiili (İf‘âl bâbı) hissedilen şeye sıklıkla "بِـ" harf-i ceri ile geçer.',
    matchers: [containsRootSkeleton(['احس', 'يحس', 'تحس', 'نحس']), matchesAttachedBi],
    maxGap: 2,
    whyPrepositionTr:
      '"بِـ" harf-i ceri öncesindeki "أَحَسَّ" (hissetmek/sezmek) fiilini nesnesine bağlamak için kalıp olarak gelmiştir.',
    whyHeadTr: '"أَحَسَّ" fiili "بِـ" harf-i ceriyle birlikte "bir şeyi hissetmek / fark etmek" anlamında kullanılır.',
  },
  {
    id: 'col_qama_bi',
    arabic: 'قَامَ بِـ',
    phonetic: 'kâme bi',
    meaningTr: 'yapmak, yerine getirmek, gerçekleştirmek',
    kind: 'harf_i_cer',
    pos: 'fiil',
    usageTemplateTr: 'قَامَ / يَقُومُ + بِـ + [Mastar]',
    noteTr: '"قَامَ" tek başına "kalkmak"tır; "بِـ + mastar" ile birleştiğinde "o işi yapmak" anlamına gelir.',
    matchers: [containsRootSkeleton(['قام', 'قمت', 'قمنا', 'يقوم', 'تقوم', 'اقوم', 'نقوم']), matchesAttachedBi],
    maxGap: 2,
    whyPrepositionTr:
      '"بِـ" harf-i ceri öncesindeki "قَامَ" fiilinin anlamını "ayağa kalkmak"tan "bir işi gerçekleştirmek / yapmak"a dönüştürür.',
    whyHeadTr: '"قَامَ بِـ" kalıbı modern ve klasik Arapçada mastarla birleşerek "yapmak, icra etmek" anlamı verir.',
  },
  {
    id: 'col_saala_an',
    arabic: 'سَأَلَ عَنْ',
    phonetic: 'seele an',
    meaningTr: 'bir kimseyi/şeyi sormak, hâlini hatırını sormak',
    kind: 'harf_i_cer',
    pos: 'fiil',
    usageTemplateTr: 'سَأَلَ / يَسْأَلُ + عَنْ + [Mecrûr]',
    noteTr: 'Hakkında bilgi almak veya birini sormak için "سَأَلَ" fiili "عَنْ" ile kullanılır.',
    matchers: [containsRootSkeleton(['سال', 'يسال', 'تسال', 'اسال', 'نسال']), exactOrConj(['عن'])],
    maxGap: 2,
    whyPrepositionTr:
      '"عَنْ" harf-i ceri, öncesindeki "سَأَلَ" (sormak) fiilinin sorulan konusunu veya kişisini belirtmek için gelmiştir.',
    whyHeadTr: '"سَأَلَ" fiili sorulan konuyu "عَنْ" harf-i ceri ile bağlar.',
  },
  {
    id: 'col_tahaddatha_an',
    arabic: 'تَحَدَّثَ عَنْ',
    phonetic: 'tehaddese an',
    meaningTr: 'hakkında konuşmak, bahsetmek',
    kind: 'harf_i_cer',
    pos: 'fiil',
    usageTemplateTr: 'تَحَدَّثَ / يَتَحَدَّثُ + عَنْ + [Mecrûr]',
    noteTr: 'Konuşulan mevzu "عَنْ" harf-i ceriyle verilir.',
    matchers: [containsRootSkeleton(['تحدث', 'يتحدث', 'اتحدث', 'نتحدث', 'تكلم', 'يتكلم', 'اتكلم', 'نتكلم']), exactOrConj(['عن'])],
    maxGap: 2,
    whyPrepositionTr:
      '"عَنْ" harf-i ceri, öncesindeki konuşma fiilinin ("تَحَدَّثَ / تَكَلَّمَ") hangi konu hakkında olduğunu ("... hakkında") belirtmek için gelmiştir.',
    whyHeadTr: 'Konuşulan konuyu belirtmek için "عَنْ" harf-i ceriyle kalıp oluşturur.',
  },
  {
    id: 'col_ihtamma_bi',
    arabic: 'اِهْتَمَّ بِـ',
    phonetic: 'ihtemme bi',
    meaningTr: 'ilgilenmek, önem vermek',
    kind: 'harf_i_cer',
    pos: 'fiil',
    usageTemplateTr: 'اِهْتَمَّ / يَهْتَمُّ + بِـ + [Mecrûr]',
    noteTr: '"اِهْتَمَّ" fiili daima "بِـ" harf-i ceriyle kullanılır.',
    matchers: [containsRootSkeleton(['اهتم', 'يهتم', 'تهتم', 'نهتم']), matchesAttachedBi],
    maxGap: 2,
    whyPrepositionTr:
      '"بِـ" harf-i ceri, öncesindeki "اِهْتَمَّ" (ilgilenmek / önem vermek) fiilinin zorunlu harf-i ceridir.',
    whyHeadTr: '"اِهْتَمَّ" fiili ilgilenilen konuyu her zaman "بِـ" harf-i ceriyle alır.',
  },
  {
    id: 'col_ihtaja_ila',
    arabic: 'اِحْتَاجَ إِلَى',
    phonetic: 'ihtâce ilâ',
    meaningTr: '-e ihtiyaç duymak',
    kind: 'harf_i_cer',
    pos: 'fiil',
    usageTemplateTr: 'اِحْتَاجَ / يَحْتَاجُ + إِلَى + [Mecrûr]',
    noteTr: 'Fasîh Arapçada "اِحْتَاجَ" fiili ihtiyaç duyulan şeye "إِلَى" harf-i ceri ile bağlanır.',
    matchers: [containsRootSkeleton(['احتاج', 'يحتاج', 'تحتاج', 'نحتاج']), exactOrConj(['الي'])],
    maxGap: 2,
    whyPrepositionTr:
      '"إِلَى" harf-i ceri, öncesindeki "اِحْتَاجَ" (ihtiyaç duymak) fiilinin fasîh kullanımındaki zorunlu harf-i ceridir.',
    whyHeadTr: '"اِحْتَاجَ" fiili ihtiyaç duyulan şeyi "إِلَى" harf-i ceri ile alır.',
  },
  {
    id: 'col_nazara_ila',
    arabic: 'نَظَرَ إِلَى',
    phonetic: 'nezara ilâ',
    meaningTr: '-e bakmak',
    kind: 'harf_i_cer',
    pos: 'fiil',
    usageTemplateTr: 'نَظَرَ / يَنْظُرُ + إِلَى + [Mecrûr]',
    noteTr: '"نَظَرَ إِلَى" bakmak demektir ("نَظَرَ فِي" ise incelemek/düşünmek anlamına gelir).',
    matchers: [containsRootSkeleton(['نظر', 'ينظر', 'تنظر', 'انظر', 'ننظر']), exactOrConj(['الي'])],
    maxGap: 2,
    whyPrepositionTr:
      '"إِلَى" harf-i ceri, öncesindeki "نَظَرَ" fiiline "-e bakmak" anlamını verir ve bakılan yönü bağlar.',
    whyHeadTr: '"نَظَرَ" fiili "إِلَى" harf-i ceri ile "-e bakmak" kalıbını oluşturur.',
  },
  {
    id: 'col_istamaa_ila',
    arabic: 'اِسْتَمَعَ إِلَى',
    phonetic: 'istemea ilâ',
    meaningTr: 'dinlemek, kulak vermek',
    kind: 'harf_i_cer',
    pos: 'fiil',
    usageTemplateTr: 'اِسْتَمَعَ / يَسْتَمِعُ + إِلَى + [Mecrûr]',
    noteTr: '"سَمِعَ" doğrudan nesne alırken, dikkatle dinlemek anlamındaki "اِسْتَمَعَ" fiili "إِلَى" harf-i ceri alır.',
    matchers: [containsRootSkeleton(['استمع', 'يستمع', 'تستمع', 'نستمع']), exactOrConj(['الي'])],
    maxGap: 2,
    whyPrepositionTr:
      '"إِلَى" harf-i ceri, öncesindeki "اِسْتَمَعَ" (dinlemek) fiilinin dinlenilen şeyi bağlamak için kullandığı kalıp harf-i ceridir.',
    whyHeadTr: '"اِسْتَمَعَ" fiili dikkatle dinlenen şeye "إِلَى" harf-i ceriyle geçer.',
  },
  {
    id: 'col_wasala_ila',
    arabic: 'وَصَلَ إِلَى',
    phonetic: 'vasale ilâ',
    meaningTr: '-e ulaşmak, varmak',
    kind: 'harf_i_cer',
    pos: 'fiil',
    usageTemplateTr: 'وَصَلَ / يَصِلُ + إِلَى + [Yer/Hedef]',
    noteTr: 'Ulaşılan yer veya sonuç "إِلَى" harf-i ceriyle belirtilir.',
    matchers: [containsRootSkeleton(['وصل', 'يصل', 'تصل', 'اصل', 'نصل']), exactOrConj(['الي'])],
    maxGap: 2,
    whyPrepositionTr:
      '"إِلَى" harf-i ceri, öncesindeki "وَصَلَ" (ulaşmak) fiilinin varış noktasını belirtir.',
    whyHeadTr: '"وَصَلَ" fiili varılan hedefi "إِلَى" harf-i ceri ile bağlar.',
  },
  {
    id: 'col_rajia_ila',
    arabic: 'رَجَعَ إِلَى',
    phonetic: 'recea ilâ',
    meaningTr: '-e dönmek',
    kind: 'harf_i_cer',
    pos: 'fiil',
    usageTemplateTr: 'رَجَعَ / يَرْجِعُ + إِلَى + [Yer]',
    noteTr: 'Dönülen yer "إِلَى" harf-i ceriyle gösterilir.',
    matchers: [containsRootSkeleton(['رجع', 'يرجع', 'ترجع', 'ارجع', 'نرجع', 'عاد', 'يعود', 'تعود', 'اعود', 'نعود']), exactOrConj(['الي'])],
    maxGap: 2,
    whyPrepositionTr: '"إِلَى" harf-i ceri, dönme fiilinin ("رَجَعَ / عَادَ") yöneldiği yeri bağlar.',
    whyHeadTr: 'Dönülen yeri belirtmek için "إِلَى" harf-i ceriyle kalıp oluşturur.',
  },
  {
    id: 'col_kharaja_min',
    arabic: 'خَرَجَ مِنْ',
    phonetic: 'harece min',
    meaningTr: '-den çıkmak',
    kind: 'harf_i_cer',
    pos: 'fiil',
    usageTemplateTr: 'خَرَجَ / يَخْرُجُ + مِنْ + [Yer]',
    noteTr: 'Çıkılan yer "مِنْ" harf-i ceriyle belirtilir.',
    matchers: [containsRootSkeleton(['خرج', 'يخرج', 'تخرج', 'اخرج', 'نخرج']), exactOrConj(['من'])],
    maxGap: 2,
    whyPrepositionTr: '"مِنْ" harf-i ceri, öncesindeki "خَرَجَ" (çıkmak) fiilinin çıkış noktasını ("-den") belirtir.',
    whyHeadTr: '"خَرَجَ" fiili çıkılan yeri "مِنْ" harf-i ceriyle alır.',
  },
  {
    id: 'col_iatamada_ala',
    arabic: 'اِعْتَمَدَ عَلَى',
    phonetic: 'i‘temede alâ',
    meaningTr: '-e dayanmak, güvenmek, bağlı olmak',
    kind: 'harf_i_cer',
    pos: 'fiil',
    usageTemplateTr: 'اِعْتَمَدَ / يَعْتَمِدُ + عَلَى + [Mecrûr]',
    noteTr: 'Dayanma/güvenme bildiren "اِعْتَمَدَ" fiili her zaman "عَلَى" ile kullanılır.',
    matchers: [containsRootSkeleton(['اعتمد', 'يعتمد', 'تعتمد', 'نعتمد']), exactOrConj(['علي'])],
    maxGap: 2,
    whyPrepositionTr:
      '"عَلَى" harf-i ceri, öncesindeki "اِعْتَمَدَ" (dayanmak/güvenmek) fiilinin zorunlu harf-i ceridir.',
    whyHeadTr: '"اِعْتَمَدَ" fiili dayandığı unsuru "عَلَى" harf-i ceriyle bağlar.',
  },
  {
    id: 'col_taarrafa_ala',
    arabic: 'تَعَرَّفَ عَلَى',
    phonetic: 'te‘arrafe alâ',
    meaningTr: 'tanımak, tanışmak',
    kind: 'harf_i_cer',
    pos: 'fiil',
    usageTemplateTr: 'تَعَرَّفَ / يَتَعَرَّفُ + عَلَى + [Mecrûr]',
    noteTr: 'Tanışmak veya bir şeyi yakından tanımak için "عَلَى" harf-i ceri kullanılır.',
    matchers: [containsRootSkeleton(['تعرف', 'يتعرف', 'اتعرف', 'نتعرف']), exactOrConj(['علي'])],
    maxGap: 2,
    whyPrepositionTr:
      '"عَلَى" harf-i ceri, öncesindeki "تَعَرَّفَ" (tanışmak/tanımak) fiilinin kalıp harf-i ceridir.',
    whyHeadTr: '"تَعَرَّفَ" fiili tanışılan kişi veya konuya "عَلَى" harf-i ceriyle bağlanır.',
  },
  {
    id: 'col_hafaza_ala',
    arabic: 'حَافَظَ عَلَى',
    phonetic: 'hâfeza alâ',
    meaningTr: 'korumak, muhafaza etmek',
    kind: 'harf_i_cer',
    pos: 'fiil',
    usageTemplateTr: 'حَافَظَ / يُحَافِظُ + عَلَى + [Mecrûr]',
    noteTr: 'Korunan şey "عَلَى" harf-i ceriyle verilir.',
    matchers: [containsRootSkeleton(['حافظ', 'يحافظ', 'تحافظ', 'احافظ', 'نحافظ']), exactOrConj(['علي'])],
    maxGap: 2,
    whyPrepositionTr:
      '"عَلَى" harf-i ceri, öncesindeki "حَافَظَ" (korumak/muhafaza etmek) fiilinin ayrılmaz harf-i ceridir.',
    whyHeadTr: '"حَافَظَ" fiili koruduğu şeyi "عَلَى" harf-i ceriyle alır.',
  },
  {
    id: 'col_sharaka_fi',
    arabic: 'شَارَكَ فِي',
    phonetic: 'şâreke fî',
    meaningTr: '-e katılmak, iştirak etmek',
    kind: 'harf_i_cer',
    pos: 'fiil',
    usageTemplateTr: 'شَارَكَ / يُشَارِكُ + فِي + [Mecrûr]',
    noteTr: 'Katılınan etkinlik veya iş "فِي" harf-i ceri ile bağlanır.',
    matchers: [containsRootSkeleton(['شارك', 'يشارك', 'تشارك', 'اشارك', 'نشارك']), exactOrConj(['في'])],
    maxGap: 2,
    whyPrepositionTr:
      '"فِي" harf-i ceri, öncesindeki "شَارَكَ" (katılmak) fiilinin katılınan etkinliği göstermesi için kalıp olarak gelmiştir.',
    whyHeadTr: '"شَارَكَ" fiili katılınan işi "فِي" harf-i ceriyle alır.',
  },
  {
    id: 'col_amana_bi',
    arabic: 'آمَنَ بِـ',
    phonetic: 'âmene bi',
    meaningTr: 'iman etmek, inanmak',
    kind: 'harf_i_cer',
    pos: 'fiil',
    usageTemplateTr: 'آمَنَ / يُؤْمِنُ + بِـ + [Mecrûr]',
    noteTr: 'İman edilen şey her zaman "بِـ" harf-i ceri ile bağlanır.',
    matchers: [containsRootSkeleton(['امن', 'يومن', 'تومن', 'اومن', 'نومن']), matchesAttachedBi],
    maxGap: 2,
    whyPrepositionTr:
      '"بِـ" harf-i ceri, öncesindeki "آمَنَ" (iman etmek) fiilinin zorunlu harf-i ceridir.',
    whyHeadTr: '"آمَنَ" fiili inanılan şeye "بِـ" harf-i ceriyle bağlanır.',
  },
  {
    id: 'col_yajibu_ala',
    arabic: 'يَجِبُ عَلَى',
    phonetic: 'yecibu alâ',
    meaningTr: '... üzerine gerekir, -meli/-malı',
    kind: 'harf_i_cer',
    pos: 'fiil',
    usageTemplateTr: 'يَجِبُ عَلَى + [Kişi/Zamir] + أَنْ + [Fiil]',
    noteTr: 'Gereklilik ve zorunluluk bildirir; sorumluluk yüklenen kişi "عَلَى" ile bağlanır.',
    matchers: [containsRootSkeleton(['يجب', 'وجب']), exactOrConj(['علي', 'عليك', 'عليكم', 'عليه', 'عليها', 'علينا', 'عليهم'])],
    maxGap: 1,
    whyPrepositionTr:
      '"عَلَى" burada "üzerinde" değil, "يَجِبُ عَلَى" (...-e gerekir / -meli) zorunluluk kalıbında sorumluluğun kime ait olduğunu göstermek için gelmiştir.',
    whyHeadTr: '"يَجِبُ عَلَى" gereklilik bildiren temel kalıptır.',
  },
  {
    id: 'col_ajaba_an',
    arabic: 'أَجَابَ عَنْ',
    phonetic: 'ecâbe an',
    meaningTr: 'cevaplamak, yanıt vermek',
    kind: 'harf_i_cer',
    pos: 'fiil',
    usageTemplateTr: 'أَجَابَ / يُجِيبُ + عَنْ + [Soru]',
    noteTr: 'Bir soruyu yanıtlamak anlamında fasîh kullanımda "عَنْ" harf-i ceri tercih edilir.',
    matchers: [containsRootSkeleton(['اجاب', 'يجيب', 'تجيب', 'اجيب', 'نجيب']), exactOrConj(['عن'])],
    maxGap: 2,
    whyPrepositionTr:
      '"عَنْ" harf-i ceri, öncesindeki "أَجَابَ" (cevaplamak) fiilinin yanıtladığı soruyu bağlamak için gelmiştir.',
    whyHeadTr: '"أَجَابَ" fiili yanıtlanan soruyu "عَنْ" harf-i ceriyle alır.',
  },
  {
    id: 'col_istamarra_fi',
    arabic: 'اِسْتَمَرَّ فِي',
    phonetic: 'istemerre fî',
    meaningTr: '-e devam etmek, sürdürmek',
    kind: 'harf_i_cer',
    pos: 'fiil',
    usageTemplateTr: 'اِسْتَمَرَّ / يَسْتَمِرُّ + فِي + [Mecrûr]',
    noteTr: 'Devam edilen eylem "فِي" harf-i ceriyle bağlanır.',
    matchers: [containsRootSkeleton(['استمر', 'يستمر', 'تستمر', 'نستمر']), exactOrConj(['في'])],
    maxGap: 2,
    whyPrepositionTr:
      '"فِي" harf-i ceri, öncesindeki "اِسْتَمَرَّ" (devam etmek) fiilinin sürdürdüğü işi bağlar.',
    whyHeadTr: '"اِسْتَمَرَّ" fiili devam edilen işe "فِي" harf-i ceriyle bağlanır.',
  },
  {
    id: 'col_tawaqqafa_an',
    arabic: 'تَوَقَّفَ عَنْ',
    phonetic: 'tevakkafe an',
    meaningTr: 'bırakmak, durdurmak, vazgeçmek',
    kind: 'harf_i_cer',
    pos: 'fiil',
    usageTemplateTr: 'تَوَقَّفَ / يَتَوَقَّفُ + عَنْ + [Mecrûr]',
    noteTr: 'Bir işi bırakmak anlamında "عَنْ" harf-i ceriyle kullanılır ("تَوَقَّفَ عَلَى" ise "-e bağlı olmak" demektir).',
    matchers: [containsRootSkeleton(['توقف', 'يتوقف', 'اتوقف', 'نتوقف']), exactOrConj(['عن'])],
    maxGap: 2,
    whyPrepositionTr:
      '"عَنْ" harf-i ceri, öncesindeki "تَوَقَّفَ" fiiline "bir işi bırakmak / son vermek" anlamını kazandırır.',
    whyHeadTr: '"تَوَقَّفَ عَنْ" bir eylemden vazgeçmek/durmak anlamında harf-i cerli fiil kalıbıdır.',
  },
  {
    id: 'col_ind_idafa',
    arabic: 'عِنْدَ + [İsim]',
    phonetic: 'inde',
    meaningTr: '... yanında / kenarında / esnasında',
    kind: 'kalip',
    pos: 'isim',
    usageTemplateTr: 'عِنْدَ + [Muzâfun İleyh (Mecrûr)]',
    noteTr: '"عِنْدَ" mekân veya zaman zarfıdır; daima muzâf olur ve kendisinden sonra gelen ismi muzâfun ileyh olarak mecrûr yapar.',
    matchers: [exactOrConj(['عند'])],
    maxGap: 0,
    whyPrepositionTr:
      '"عِنْدَ" burada mekân/zaman zarfıdır (zarfiyet üzere fetha ile mansûbtur) ve hemen ardından gelen ismi muzâfun ileyh olarak kesre ile mecrûr yapar.',
    whyHeadTr:
      '"عِنْدَ" mekân veya zaman bildiren bir zarftır; her zaman izâfet kurarak sonraki ismi mecrûr kılar.',
  },
];

// Exclude single-token zarf patterns from multi-word sentence collocation underline (keep those for WordInspector context only)
const MULTI_WORD_PATTERNS = COLLOCATION_PATTERNS.filter((p) => p.matchers.length >= 2);

const STANDALONE_HARF_CER = new Set(
  ['في', 'من', 'الي', 'علي', 'عن', 'حتي', 'مع', 'عند', 'بين', 'امام', 'خلف', 'تحت', 'فوق', 'قبل', 'بعد'].map(
    (w) => normWord(w)
  )
);

export function detectSentenceCollocations(tokens: ArabicToken[]): DetectedCollocation[] {
  if (!tokens || tokens.length < 2) return [];
  const norms = tokens.map((t) => normWord(t.surface));
  const rawBares = tokens.map((t) => stripHarakat(t.surface));
  const usedIndices = new Set<number>();
  const matches: DetectedCollocation[] = [];

  for (let i = 0; i < tokens.length; i++) {
    if (usedIndices.has(i)) continue;

    for (const pattern of MULTI_WORD_PATTERNS) {
      if (!pattern.matchers[0](norms[i], rawBares[i])) continue;

      const maxGap = pattern.maxGap ?? 0;
      const matchedIndices = [i];
      let cursor = i;
      let ok = true;

      for (let mIdx = 1; mIdx < pattern.matchers.length; mIdx++) {
        let foundNext = -1;
        const limit = Math.min(tokens.length - 1, cursor + 1 + maxGap);
        for (let probe = cursor + 1; probe <= limit; probe++) {
          if (usedIndices.has(probe)) continue;
          if (pattern.matchers[mIdx](norms[probe], rawBares[probe])) {
            foundNext = probe;
            break;
          }
        }
        if (foundNext === -1) {
          ok = false;
          break;
        }
        matchedIndices.push(foundNext);
        cursor = foundNext;
      }

      if (ok) {
        matchedIndices.forEach((idx) => usedIndices.add(idx));
        matches.push({
          id: `${pattern.id}_${i}`,
          arabic: pattern.arabic,
          phonetic: pattern.phonetic,
          meaningTr: pattern.meaningTr,
          kind: pattern.kind,
          pos: pattern.pos,
          usageTemplateTr: pattern.usageTemplateTr,
          noteTr: pattern.noteTr,
          matchedTokenIndices: matchedIndices,
        });
        break;
      }
    }
  }

  return matches;
}

function tokenizeSimpleSentence(sentence: string): ArabicToken[] {
  return sentence
    .trim()
    .split(/\s+/)
    .filter(Boolean)
    .map((surface, idx) => ({
      id: `ctx_tok_${idx}`,
      surface,
      stem: surface,
      pos: 'isim',
      phonetic: '',
      root: '',
      pattern: '',
      meaningTr: '',
    }));
}

export function resolveTokenIndexInSentence(
  token: ArabicToken,
  contextSentence: string,
  providedIndex?: number | null,
  sentenceTokens?: ArabicToken[]
): { index: number; tokens: ArabicToken[] } {
  const tokens =
    sentenceTokens && sentenceTokens.length > 0
      ? sentenceTokens
      : tokenizeSimpleSentence(contextSentence);

  if (
    typeof providedIndex === 'number' &&
    providedIndex >= 0 &&
    providedIndex < tokens.length
  ) {
    return { index: providedIndex, tokens };
  }

  const targetNorm = normWord(token.surface);
  const byId = tokens.findIndex((t) => t.id === token.id);
  if (byId >= 0) return { index: byId, tokens };

  const bySurface = tokens.findIndex((t) => normWord(t.surface) === targetNorm);
  return { index: bySurface, tokens };
}

export function resolveLocalWordContext(
  token: ArabicToken,
  contextSentence: string,
  providedIndex?: number | null,
  sentenceTokens?: ArabicToken[]
): WordContextExplanation | null {
  const cleanSentence = contextSentence.trim();
  if (!cleanSentence) return null;

  const { index, tokens } = resolveTokenIndexInSentence(
    token,
    cleanSentence,
    providedIndex,
    sentenceTokens
  );
  if (tokens.length < 2 || index < 0) return null;

  const detected = detectSentenceCollocations(tokens);
  const matchedCol = detected.find((c) => c.matchedTokenIndices.includes(index));

  if (matchedCol) {
    const baseId = matchedCol.id.replace(/_\d+$/, '');
    const def = COLLOCATION_PATTERNS.find((p) => p.id === baseId);
    const isLastInCol =
      matchedCol.matchedTokenIndices[matchedCol.matchedTokenIndices.length - 1] === index;
    const isFirstInCol = matchedCol.matchedTokenIndices[0] === index;
    const prevToken = index > 0 ? tokens[index - 1] : null;
    const nextToken = index < tokens.length - 1 ? tokens[index + 1] : null;

    if (def) {
      let whyHereTr = isLastInCol && !isFirstInCol ? def.whyPrepositionTr : def.whyHeadTr;
      let irabRoleTr =
        isLastInCol && def.irabPrepositionTr
          ? def.irabPrepositionTr
          : token.pos === 'harf'
            ? `Harf-i Cer (${def.arabic} kalıbı)`
            : token.pos === 'fiil'
              ? `Fiil (${def.arabic} harf-i cerli yapı)`
              : `Kalıp İfade Ögesi (${def.arabic})`;

      let harakaReasonTr =
        isLastInCol && def.harakaPrepositionTr
          ? def.harakaPrepositionTr
          : token.pos === 'harf'
            ? 'Harfler mebnîdir (son harekesi değişmez); kendisinden sonra gelen ismi mecrûr yapar.'
            : token.pos === 'fiil'
              ? 'Cümledeki kip ve zamanına göre çekimlenmiş, harf-i ceriyle birlikte tek anlam birimi kurmuştur.'
              : 'Kalıp yapının parçası olarak cümledeki nahiv konumuna göre hareke alır.';

      // Enrich dynamically with the actual next word if this token is a preposition at the end of a collocation!
      if (isLastInCol && token.pos === 'harf' && nextToken) {
        whyHereTr = `${whyHereTr} Hemen ardından gelen "${nextToken.surface}" ismini mecrûr yaparak anlamı tamamlar.`;
        harakaReasonTr = `Mebnî harf-i cerdir; kendisinden sonraki "${nextToken.surface}" kelimesini kesre ile mecrûr kılar.`;
      }

      const governorToken =
        isLastInCol && matchedCol.matchedTokenIndices.length >= 2
          ? tokens[matchedCol.matchedTokenIndices[matchedCol.matchedTokenIndices.length - 2]]
          : prevToken;

      return {
        source: 'local',
        whyHereTr,
        irabRoleTr,
        harakaReasonTr,
        governorAr: isLastInCol
          ? matchedCol.matchedTokenIndices
              .slice(0, -1)
              .map((idx) => tokens[idx]?.surface)
              .filter(Boolean)
              .join(' ')
          : governorToken?.surface || def.arabic,
        governorRelationTr:
          def.kind === 'harf_i_cer'
            ? `${def.arabic} harf-i cerli fiil uyumu`
            : `${def.arabic} yerleşik kalıp bağlantısı`,
        collocation: matchedCol,
      };
    }
  }

  // Case 2: Clicked word is immediately preceded by a harf-i cer or zarf (e.g. نُزْهَةٍ after فِي, or البَحْرِ after عِنْدَ)
  if (index > 0) {
    const prev = tokens[index - 1];
    const prevNorm = normWord(prev.surface);

    // Check if prev belongs to a collocation (like فِي in مَا رَأْيُكِ فِي نُزْهَةٍ)
    const prevCol = detected.find((c) => c.matchedTokenIndices.includes(index - 1));

    if (prevNorm === normWord('عند') || prevNorm === normWord('مع') || prevNorm === normWord('امام') || prevNorm === normWord('خلف') || prevNorm === normWord('تحت') || prevNorm === normWord('فوق') || prevNorm === normWord('بين') || prevNorm === normWord('قبل') || prevNorm === normWord('بعد')) {
      return {
        source: 'local',
        whyHereTr: `"${token.surface}" kelimesi, hemen öncesindeki "${prev.surface}" zarfına tamlama (izâfet) yoluyla bağlanarak yer veya zamanı belirginleştirir.`,
        irabRoleTr: `Muzâfun İleyh ("${prev.surface}" zarfının tamlayanı)`,
        harakaReasonTr: `Arapçada zarflardan ("${prev.surface}") sonra gelen isimler muzâfun ileyh olduğu için mecrûr (kesre ile) okunur.`,
        governorAr: prev.surface,
        governorRelationTr: `"${prev.surface}" zarfıyla izâfet (tamlama) ilişkisi`,
        collocation: null,
      };
    }

    if (STANDALONE_HARF_CER.has(prevNorm) && token.pos === 'isim') {
      const colExtra = prevCol
        ? ` Üstelik "${prev.surface}" burada "${prevCol.arabic}" (${prevCol.meaningTr}) kalıbının parçası olduğu için "${token.surface}" bu kalıbın konusu/nesnesi konumundadır.`
        : '';
      return {
        source: 'local',
        whyHereTr: `"${token.surface}" ismi, öncesindeki "${prev.surface}" harf-i cerinin tamamlayıcısı (mecrûru) olarak cümlede yer alır.${colExtra}`,
        irabRoleTr: `İsm-i Mecrûr ("${prev.surface}" harf-i ceri ile)`,
        harakaReasonTr: `Öncesinde "${prev.surface}" harf-i ceri bulunduğu için son harekesi cer (kesre veya tenvîn-i kesre) alır.`,
        governorAr: prevCol ? prevCol.arabic : prev.surface,
        governorRelationTr: prevCol
          ? `${prevCol.arabic} kalıbının mecrûr tamamlayıcısı`
          : `"${prev.surface}" harf-i cerinin mecrûru`,
        collocation: prevCol || null,
      };
    }
  }

  // Case 3: Clicked word is a zarf like عِنْدَ followed by a noun (e.g. عِنْدَ البَحْرِ)
  const currNorm = normWord(token.surface);
  const next = index < tokens.length - 1 ? tokens[index + 1] : null;
  if (currNorm === normWord('عند') && next) {
    return {
      source: 'local',
      whyHereTr: `"${token.surface}" burada mekân/zaman bildiren bir zarftır; ardından gelen "${next.surface}" ismiyle izâfet kurarak "${next.surface} yanında / kenarında" anlamını verir.`,
      irabRoleTr: 'Zarf-ı Mekân / Mef‘ûlün fîh (Muzâf)',
      harakaReasonTr: `Zarf olduğu için fetha ile mansûbtur; muzâf konumunda olduğu için ardından gelen "${next.surface}" ismini kesre ile mecrûr yapar.`,
      governorAr: `${token.surface} ${next.surface}`,
      governorRelationTr: 'Zarf + Muzâfun ileyh tamlaması',
      collocation: null,
    };
  }

  return null;
}
