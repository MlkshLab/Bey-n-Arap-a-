export type PartOfSpeech = 'isim' | 'fiil' | 'harf';

export type CEFRLevel = 'A1' | 'A2' | 'B1' | 'B2';

export interface AlternativeReading {
  vocalizedAr: string;
  phonetic: string;
  pos: PartOfSpeech;
  pattern: string;
  babNameTr: string;
  siga?: string;
  meaningTr: string;
  explanationTr: string;
}

export interface ArabicToken {
  id: string;
  surface: string;
  stem: string;
  attachedPronoun?: string;
  attachedPronounMeaning?: string;
  pos: PartOfSpeech;
  phonetic: string;
  root: string;
  pattern: string;
  siga?: string;
  meaningTr: string;
  grammarNote?: string;
  alternativeReadings?: AlternativeReading[];
}

export interface ArabicSentence {
  id: string;
  arabic: string;
  translationTr: string;
  grammarFocus?: string;
  tokens: ArabicToken[];
}

export interface LeveledStory {
  id: string;
  level: CEFRLevel;
  title: string;
  titleTr: string;
  topic: string;
  readMinutes: number;
  isCustom?: boolean;
  sentences: ArabicSentence[];
}

export interface DialogueLine {
  id: string;
  speaker: string;
  speakerTr: string;
  arabic: string;
  translationTr: string;
  tokens: ArabicToken[];
}

export interface DialogueTopic {
  id: string;
  category: string;
  level?: CEFRLevel;
  title: string;
  titleAr: string;
  subtitle: string;
  isCustom?: boolean;
  keyExpressions?: Array<{
    arabic: string;
    meaningTr: string;
  }>;
  lines: DialogueLine[];
}

export interface ExerciseWord {
  id: string;
  text: string;
  pos: PartOfSpeech;
  phonetic: string;
}

export interface SentenceExercise {
  id: string;
  level: CEFRLevel;
  grammarTopic: string;
  promptTr: string;
  correctArabic: string;
  words: ExerciseWord[];
  grammarHintTr: string;
}

export interface VocabularyCard {
  id: string;
  ownerId: string;
  arabic: string;
  arabicBare: string;
  phonetic: string;
  root: string;
  pattern: string;
  pos: PartOfSpeech;
  attachedPronoun: string;
  meaningTr: string;
  exampleSentence: string;
  easeFactor: number;
  intervalDays: number;
  repetitions: number;
  nextReviewAt: number;
  lastReviewedAt: number;
}

export interface AppSettings {
  theme: 'light' | 'dark';
  arabicFont: 'scheherazade' | 'amiri';
  fontSize: 'md' | 'lg' | 'xl';
  showColorCoding: boolean;
  showHarakat: boolean;
  playbackSpeed: 'normal' | 'slow';
  ttsMode: 'auto' | 'studio' | 'browser';
}

export interface UserStats {
  storiesCompleted: number;
  sentencesSolved: number;
  wordsReviewed: number;
  streakDays: number;
  lastActiveDate: string;
}

export type ActiveModule = 'sarf' | 'stories' | 'dialogues' | 'classical' | 'workshop';

export type ClassicalTrack = 'sarf' | 'nahiv' | 'belagat';

export interface ClassicalRuleItem {
  titleTr: string;
  summaryTr: string;
  arabicExample: string;
  translationTr: string;
}

export interface ClassicalParadigmRow {
  labelTr: string;
  arabic: string;
  phonetic: string;
  pattern: string;
  meaningTr: string;
}

export interface ClassicalIrabWord {
  word: string;
  roleTr: string;
  caseTr: string;
  signTr: string;
}

export interface ClassicalSentenceExample {
  id: string;
  arabic: string;
  translationTr: string;
  sourceNote: string;
  tokens: ArabicToken[];
  irabBreakdown: ClassicalIrabWord[];
}

export interface ClassicalQuizQuestion {
  id: string;
  questionTr: string;
  arabicPrompt?: string;
  options: string[];
  correctIndex: number;
  explanationTr: string;
}

export interface ClassicalAmelVariant {
  id: string;
  labelTr: string;
  arabic: string;
  translationTr: string;
  explanationTr: string;
  roles: Array<{
    word: string;
    roleTr: string;
    vowelTr: string;
  }>;
}

export interface ClassicalLesson {
  id: string;
  order: number;
  track: ClassicalTrack;
  bookRef: string;
  titleTr: string;
  titleAr: string;
  subtitleTr: string;
  durationMinutes: number;
  level: CEFRLevel;
  rules: ClassicalRuleItem[];
  paradigmTitleTr: string;
  paradigm: ClassicalParadigmRow[];
  amelSimulator?: {
    titleTr: string;
    subtitleTr: string;
    variants: ClassicalAmelVariant[];
  };
  examples: ClassicalSentenceExample[];
  quiz: ClassicalQuizQuestion[];
}

export type ClassicalBookId =
  | 'kitap_emsile'
  | 'kitap_bina'
  | 'kitap_maksud'
  | 'kitap_izzi'
  | 'kitap_avamil'
  | 'kitap_tedric';

export interface ClassicalMatnIrabItem {
  segmentAr: string;
  irabTr: string;
}

export interface ClassicalMatnTable {
  titleTr: string;
  headers: [string, string, string, string];
  rows: Array<[string, string, string, string]>;
}

export interface ClassicalBookLine {
  id: string;
  lineNumber: number;
  chapterGroupTr: string;
  sectionTitleTr: string;
  arabicMatn: string;
  translationTr: string;
  hocaCommentaryTr: string;
  keyTakeawayTr: string;
  irabAnalysis: ClassicalMatnIrabItem[];
  summaryTable?: ClassicalMatnTable;
  tokens: ArabicToken[];
}

export interface ClassicalBook {
  id: ClassicalBookId;
  order: number;
  titleTr: string;
  titleAr: string;
  authorTr: string;
  disciplineTr: string;
  summaryTr: string;
  lines: ClassicalBookLine[];
}

export interface Emsile24Entry {
  order: number;
  sigaNameTr: string;
  sigaNameAr: string;
  arabic: string;
  phonetic: string;
  meaningTr: string;
  ruleSummaryTr: string;
  pos: PartOfSpeech;
  root: string;
  pattern: string;
}

export interface EmsileRootPreset {
  id: string;
  root: string;
  babLabelTr: string;
  baseArabic: string;
  baseMeaningTr: string;
  entries: Emsile24Entry[];
}

export interface MuttarideRow {
  order: number;
  personTr: string;
  pronounAr: string;
  maziAr: string;
  maziMeaningTr: string;
  muzariAr: string;
  muzariMeaningTr: string;
}

export interface WordMuttarideItem {
  pronounAr: string;
  sigaLabelTr: string;
  maziAr: string;
  maziMechulAr?: string;
  muzariAr: string;
  muzariMechulAr?: string;
  emirAr: string;
  meaningTr: string;
}

export interface WordMuhtelifeItem {
  order?: number;
  kalipNameTr: string;
  arabic: string;
  phonetic: string;
  pattern: string;
  meaningTr: string;
  usageNoteTr?: string;
}

export interface WordBabDerivativeItem {
  babOrFormTr: string;
  arabic: string;
  pattern: string;
  meaningTr: string;
}

export interface WordTasrifResult {
  word: string;
  root: string;
  babNameTr: string;
  aksamTr: string;
  summaryNoteTr: string;
  verificationSummaryTr?: string;
  alternativeReadings?: AlternativeReading[];
  muttaride: WordMuttarideItem[];
  muhtelife: WordMuhtelifeItem[];
  derivatives: WordBabDerivativeItem[];
}

export type IrabCase = 'merfu' | 'mansub' | 'mecrur' | 'meczum' | 'mebni' | 'mahalli';

export type IrabCategory = 'ayet' | 'hadis' | 'klasik' | 'ozel';

export interface IrabWordAnalysis {
  id: string;
  surface: string;
  bare: string;
  pos: PartOfSpeech;
  meaningTr: string;
  root?: string;
  pattern?: string;
  roleTr: string;
  irabCase: IrabCase;
  irabStateLabelTr: string;
  signTr: string;
  amilWordId: string | null;
  amilLabelTr: string;
  amilRelationTr: string;
  mamulWordIds: string[];
  arabicIrab: string;
  turkishExplanation: string;
}

export interface IrabSentenceAnalysis {
  id: string;
  arabic: string;
  translationTr: string;
  sentenceTypeTr: string;
  sentenceMahalTr: string;
  nahivNoteTr?: string;
  words: IrabWordAnalysis[];
}

export interface IrabDocument {
  id: string;
  titleTr: string;
  sourceRefTr?: string;
  category: IrabCategory;
  isPreset: boolean;
  createdAt: number;
  rawArabic: string;
  translationTr: string;
  sentences: IrabSentenceAnalysis[];
}

export type TashkeelMode = 'full' | 'ending';

export type TashkeelWordStatus = 'correct' | 'partial' | 'wrong' | 'skipped';

export interface TashkeelWordAnalysis {
  index: number;
  bare: string;
  correctVocalized: string;
  alternativeVocalized?: string;
  punctuationBefore?: string;
  punctuationAfter?: string;
  pos: PartOfSpeech;
  root?: string;
  pattern?: string;
  meaningTr: string;
  irabRoleTr: string;
  sarfNoteTr: string;
  explanationTr: string;
}

export interface TashkeelAnalysisDocument {
  id: string;
  titleTr: string;
  sourceNoteTr?: string;
  rawBareText: string;
  vocalizedText: string;
  translationTr: string;
  grammarSummaryTr: string;
  words: TashkeelWordAnalysis[];
  createdAt: number;
}

export interface TashkeelArchiveItem {
  id: string;
  titleTr: string;
  rawText: string;
  mode: TashkeelMode;
  scorePct?: number;
  createdAt: number;
  userWords?: string[];
  analysis?: TashkeelAnalysisDocument;
}

export type CollocationKind = 'kalip' | 'harf_i_cer';

export interface DetectedCollocation {
  id: string;
  arabic: string;
  phonetic: string;
  meaningTr: string;
  kind: CollocationKind;
  pos: PartOfSpeech;
  usageTemplateTr: string;
  noteTr: string;
  matchedTokenIndices: number[];
}

export interface WordContextExplanation {
  source: 'local' | 'ai';
  whyHereTr: string;
  irabRoleTr: string;
  harakaReasonTr: string;
  governorAr?: string;
  governorRelationTr?: string;
  collocation?: DetectedCollocation | null;
}





