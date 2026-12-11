import { PT_TRANSLATIONS } from './locales/pt.ts';
import { HI_TRANSLATIONS } from './locales/hi.ts';
import { ID_TRANSLATIONS } from './locales/id.ts';
import { ES_TRANSLATIONS } from './locales/es.ts';
import { TR_TRANSLATIONS } from './locales/tr.ts';
import { DE_TRANSLATIONS } from './locales/de.ts';
import { IT_TRANSLATIONS } from './locales/it.ts';
import { FA_TRANSLATIONS } from './locales/fa.ts';

export type SupportedLanguage =
  | 'ar'
  | 'en'
  | 'ru'
  | 'zh'
  | 'fr'
  | 'pt'
  | 'hi'
  | 'id'
  | 'es'
  | 'tr'
  | 'de'
  | 'it'
  | 'fa';

export type BaseLanguage = 'ar' | 'en' | 'ru' | 'zh' | 'fr';

export type BaseLocalizedMap<T> = Record<BaseLanguage, T> & Partial<Record<SupportedLanguage, T>>;

export function resolveLocalized<T>(map: BaseLocalizedMap<T>, lang: SupportedLanguage): T {
  return map[lang] ?? map.en ?? map.ar;
}

export interface LanguageMeta {
  code: SupportedLanguage;
  nativeName: string;
  shortCode: string;
  dir: 'rtl' | 'ltr';
  locale: string;
  aiLanguageName: string;
}

export const SUPPORTED_LANGUAGES: LanguageMeta[] = [
  {
    code: 'ar',
    nativeName: 'العربية',
    shortCode: 'AR',
    dir: 'rtl',
    locale: 'ar-EG',
    aiLanguageName: 'Arabic',
  },
  {
    code: 'en',
    nativeName: 'English',
    shortCode: 'EN',
    dir: 'ltr',
    locale: 'en-US',
    aiLanguageName: 'English',
  },
  {
    code: 'ru',
    nativeName: 'Русский',
    shortCode: 'RU',
    dir: 'ltr',
    locale: 'ru-RU',
    aiLanguageName: 'Russian',
  },
  {
    code: 'zh',
    nativeName: '中文',
    shortCode: 'ZH',
    dir: 'ltr',
    locale: 'zh-CN',
    aiLanguageName: 'Simplified Chinese',
  },
  {
    code: 'fr',
    nativeName: 'Français',
    shortCode: 'FR',
    dir: 'ltr',
    locale: 'fr-FR',
    aiLanguageName: 'French',
  },
  {
    code: 'pt',
    nativeName: 'Português',
    shortCode: 'PT',
    dir: 'ltr',
    locale: 'pt-PT',
    aiLanguageName: 'Portuguese',
  },
  {
    code: 'hi',
    nativeName: 'हिन्दी',
    shortCode: 'HI',
    dir: 'ltr',
    locale: 'hi-IN',
    aiLanguageName: 'Hindi',
  },
  {
    code: 'id',
    nativeName: 'Bahasa Indonesia',
    shortCode: 'ID',
    dir: 'ltr',
    locale: 'id-ID',
    aiLanguageName: 'Indonesian',
  },
  {
    code: 'es',
    nativeName: 'Español',
    shortCode: 'ES',
    dir: 'ltr',
    locale: 'es-ES',
    aiLanguageName: 'Spanish',
  },
  {
    code: 'tr',
    nativeName: 'Türkçe',
    shortCode: 'TR',
    dir: 'ltr',
    locale: 'tr-TR',
    aiLanguageName: 'Turkish',
  },
  {
    code: 'de',
    nativeName: 'Deutsch',
    shortCode: 'DE',
    dir: 'ltr',
    locale: 'de-DE',
    aiLanguageName: 'German',
  },
  {
    code: 'it',
    nativeName: 'Italiano',
    shortCode: 'IT',
    dir: 'ltr',
    locale: 'it-IT',
    aiLanguageName: 'Italian',
  },
  {
    code: 'fa',
    nativeName: 'فارسی',
    shortCode: 'FA',
    dir: 'rtl',
    locale: 'fa-IR',
    aiLanguageName: 'Persian',
  },
];

export function getLanguageMeta(code: SupportedLanguage): LanguageMeta {
  return SUPPORTED_LANGUAGES.find((item) => item.code === code) ?? SUPPORTED_LANGUAGES[0];
}

export interface TranslationDictionary {
  appTitle: string;
  brandName: string;
  brandLogoAlt: string;
  navVision: string;
  navBoard: string;
  navProfiler: string;
  navReference: string;
  startMonitoring: string;
  stopMonitoring: string;
  heroTitle: string;
  heroSubtitleBefore: string;
  heroSubtitleAfter: string;
  streamStatusLabel: string;
  streamActive: string;
  streamPaused: string;
  depthLabel: string;
  clearCache: string;
  clearingCache: string;
  clearCacheTooltip: string;
  cacheClearedCount: (count: number) => string;
  cacheClearedSuccess: string;
  offlineBanner: string;

  // Language switcher
  languageLabel: string;
  switchLanguageAria: string;

  // LiveVisionStage
  sourceVirtual: string;
  sourceCamera: string;
  sourceImage: string;
  startCapture: string;
  stopCapture: string;
  viewOriginal: string;
  viewGrayscale: string;
  viewCanny: string;
  viewHeatmap: string;
  scanAiBtn: string;
  scanningAiBtn: string;
  scanAiTooltip: string;
  detectionSoundBtn: string;
  detectionSoundTooltip: string;
  calibrateBaselineBtn: string;
  calibrateBaselineTooltip: string;
  resetRoiBtn: string;
  resetRoiTooltip: string;
  expandFullRoiBtn: string;
  expandFullRoiTooltip: string;
  widenFrameBtn: string;
  widenFrameRestoreBtn: string;
  captureImageBtn: string;
  analyzeImageBtn: string;
  analyzingImageBtn: string;
  capturedReadyBadge: string;
  roiGuideBefore: string;
  roiGuideAfter: string;
  retryBtn: string;
  cameraPausedMsg: string;
  uploadedImageAlt: string;
  cornerHandlePrefix: string;
  cornerLabels: [string, string, string, string];
  waitingForFrame: string;
  activeDetection: string;
  pausedLabel: string;
  manualModeStatus: string;
  capturePreviewBestMoveBtn: string;
  capturingPreviewBestMoveBtn: string;
  autoPlacePiecesBtn: string;
  autoPlacePiecesTooltip: string;
  autoPlaceActiveStatus: string;
  visionApiEndpointBtn: string;
  visionApiEndpointLabel: string;
  visionApiPlaceholder: string;
  saveEndpointBtn: string;
  activeEndpointLabel: string;
  opponentMoveOnlyBtn: string;
  opponentMoveOnlyTooltip: string;
  yourZoneLabel: string;
  whiteSideBtn: string;
  blackFlippedBtn: string;
  blackPerspectiveHint: string;
  whitePerspectiveHint: string;
  capturedPreviewAlt: string;
  capturedPreviewTitle: (time: string) => string;
  closePreviewAria: string;
  previewBlackFlipped: string;
  previewWhiteBottom: string;
  opponentMoveLabel: string;
  generatingUciReply: string;
  bestReplyUciLabel: string;
  applyMoveBtn: string;
  positionReadyLabel: string;
  virtualScenarioLabel: string;
  presetNames: Record<string, string>;
  lightingNoiseBtn: string;
  resetStreamBtn: string;
  stepVirtualMoveBtn: (step: number, total: number) => string;

  // DigitalBoard
  syncBoardTitle: string;
  turnPrefix: string;
  toggleTurnTooltip: string;
  whiteName: string;
  blackName: string;
  arrowBtn: string;
  arrowTooltip: string;
  flipBtn: string;
  flipTooltip: string;
  undoBtn: string;
  undoTooltip: string;
  resetBtn: string;
  resetTooltip: string;
  evalBarAria: (label: string) => string;
  squareAria: (sq: string) => string;
  analyzingStockfish: string;
  stockfishRecommendation: string;
  activeFenMatrix: string;
  editFenTooltip: string;
  fenPlaceholder: string;
  applyFenBtn: string;
  invalidFenError: string;
  clockSourceSystemLabel: string;
  clockLowTimeLabel: string;
  clockTimeOutLabel: string;
  clockStartLabel: string;
  clockPauseLabel: string;
  clockResetLabel: string;
  clockSoundOnTooltip: string;
  clockSoundOffTooltip: string;
  timerBtn: string;
  timerTooltip: string;
  bestMoveCardTitle: string;
  applySuggestedMoveBtn: string;
  expectedReplyLabel: string;
  localVisualMatchedSummary: (confidence: number, turnName: string, detectedSan: string | null) => string;
  hybridVisualMatchedSummary: (confidence: number, turnName: string, detectedSan: string | null) => string;

  // AnalysisAndVoicePanel
  engineTitle: string;
  depthShort: string;
  autoEloBtn: string;
  depthSliderLabel: string;
  engineRemoteConnected: string;
  engineOfflineLocal: string;
  engineLocalAsm: string;
  engineLocalWasm: string;
  stockfishWebsiteBtn: string;
  verifyLocalEngineBtn: string;
  verifyingLocalEngineBtn: string;
  autoUpdateStockfishBtn: string;
  updatingStockfishBtn: string;
  stockfishInstalledBadge: (version: string, officialTag?: string | null) => string;
  stockfishUpdateAvailableBadge: (latest: string) => string;
  stockfishUpdateSuccess: (version: string, filesCount: number) => string;
  stockfishUpdateFailed: (error: string) => string;
  stockfishAuthClaimTitle: string;
  stockfishAuthLoginTitle: string;
  stockfishAuthPasscodePlaceholder: string;
  stockfishAuthConfirmBtn: string;
  localEngineVerifiedOk: (backend: string, bestMove: string, latencyMs: number) => string;
  localEngineVerifyFailed: (error: string) => string;
  externalVisionConnectedBadge: string;
  checkingServer: string;
  checkServer: string;
  checkServerTooltip: string;
  hideUrl: string;
  externalServerBtn: string;
  serverUrlPlaceholder: string;
  externalServerIdLabel: string;
  externalServerIdPlaceholder: string;
  saveAndConnect: string;
  defaultServerBtn: string;
  serverHelpText: string;
  evaluationLabel: string;
  bestMoveLabel: string;
  applyBestMoveTooltip: string;
  searchSpeedLabel: string;
  topLinesTitle: string;
  applyLineBtn: string;
  emptyAnalysisHint: string;
  uciLogTitle: string;
  voiceCoachTitle: string;
  voiceCoachStoppedHint: string;
  autoSpeakBtn: string;
  powerOff: string;
  powerOn: string;
  generatingExplanation: string;
  voiceCoachEmptyText: string;
  explainAndSpeakBtn: string;
  stopAudioBtn: string;
  replayAudioBtn: string;
  moveLogTitle: string;
  moveCount: (count: number) => string;
  emptyMoveLog: string;
  sourceTagVision: string;
  sourceTagVirtual: string;
  sourceTagManual: string;

  // ResourceTradeoffConsole
  profilerTitle: string;
  pressureOverBudget: string;
  pressureMedium: string;
  pressureStable: string;
  scanResolutionLabel: string;
  targetFpsLabel: string;
  cannyThresholdLabel: string;
  motionSensitivityLabel: string;
  gaussianBlurLabel: string;
  playerEloLabel: string;
  eloSliderAria: string;
  eloPresets: { elo: number; label: string }[];
  autoDepthByEloLabel: string;
  frameTimeVsBudgetLabel: string;
  budgetSvgText: (ms: string) => string;
  stageCapture: string;
  stageBlur: string;
  stageCanny: string;
  stageMatrix: string;
  matrixDiffTitle: string;

  // Architecture & Python Reference
  archTitle: string;
  copyPythonBtn: string;
  copiedBtn: string;
  archStep1Title: string;
  archStep1DescBefore: string;
  archStep1DescMid: string;
  archStep1DescAfter: string;
  archStep2Title: string;
  archStep2DescBefore: string;
  archStep2DescAfter: string;
  archStep3Title: string;
  archStep3DescBefore: string;
  archStep3DescMid1: string;
  archStep3DescMid2: string;
  archStep3DescAfter: string;
  pythonSnippet: string;

  // Runtime messages & errors
  emptyServerResponse: (fallback: string, status: number) => string;
  cloudFeatureRequiresServer: string;
  invalidServerJson: (status: number) => string;
  voiceCloudRequired: string;
  voiceExplainFailed: string;
  voiceGenericError: string;
  stockfishAnalyzeFailed: string;
  stockfishStartFailed: string;
  cameraUnsupported: string;
  cameraDenied: string;
  cameraNotFound: string;
  cameraInUse: string;
  cameraAccessFailed: string;
  detectedMoveStatus: (san: string, uci: string, confidence: number) => string;
  noActiveFrameError: string;
  roiCaptureError: string;
  aiScanCloudRequired: string;
  aiScanReadFailed: string;
  illegalBoardPosition: string;
  perspectiveBlackFlipped: string;
  perspectiveWhiteBottom: string;
  scanReadSummary: (
    perspective: string,
    opponentSan: string | null,
    turnName: string
  ) => string;
  aiScanGenericFailed: string;
  baselineCalibratedStatus: string;

  // Workspace Tabs
  tabAnalyzer: string;
  tabCoach: string;
  tabPuzzles: string;
  tabTraps: string;
  tabTactics: string;
  tabBestMove: string;
  tabKeyVault: string;

  // Interactive Coach
  coachTitle: string;
  coachSubtitle: string;
  coachAllTactics: string;
  coachTactics: Record<'fork' | 'pin' | 'discovered' | 'mateIn1' | 'backRank', string>;
  coachHintBtn: string;
  coachPlayBestBtn: string;
  coachResetBtn: string;
  coachFlipBtn: string;
  coachGoalLabel: string;
  coachFeedbackTitle: string;
  coachEvalTitle: string;
  coachStatusReady: string;
  coachStatusCorrect: string;
  coachStatusWrong: string;
  coachStatusSolvedByCoach: string;
  coachPlayedMoveLabel: (san: string) => string;
  coachBetterMoveLabel: (san: string) => string;
  coachNextDrillBtn: string;
  coachDrillProgress: (index: number, total: number) => string;
  coachAnalyzingEval: string;
  coachStockfishBestLabel: string;
  coachWrongEvalNote: (playedSan: string, bestSan: string, evalAfter: string) => string;

  // 12,000+ Chess Puzzles & Comprehensive Stockfish Analysis
  puzzlesTitle: string;
  puzzlesSubtitle: string;
  puzzlesSolvedCountLabel: (solved: number, total: number) => string;
  puzzlesSolvedBadge: string;
  puzzlesDifficultyAll: string;
  puzzlesThemeAll: string;
  puzzlesDifficultyLabels: Record<'beginner' | 'intermediate' | 'advanced', string>;
  puzzlesThemeLabels: Record<
    'mateIn1' | 'backRank' | 'fork' | 'pin' | 'discovered' | 'skewer' | 'sacrifice' | 'mateIn2' | 'deflection',
    string
  >;
  puzzlesPrevBtn: string;
  puzzlesNextBtn: string;
  puzzlesRandomBtn: string;
  puzzlesJumpPlaceholder: string;
  puzzlesJumpBtn: string;
  puzzlesHintBtn: string;
  puzzlesResetBtn: string;
  puzzlesFlipBtn: string;
  puzzlesNumberLabel: (id: number, total: number) => string;
  puzzlesRatingLabel: (rating: number) => string;
  puzzlesTurnWhite: string;
  puzzlesTurnBlack: string;
  puzzlesStatusPrompt: string;
  puzzlesStatusOpponentReply: string;
  puzzlesStatusCorrectContinue: string;
  puzzlesStatusSolved: string;
  puzzlesStatusWrong: string;
  puzzlesHintActiveLabel: (from: string, to: string) => string;
  puzzlesEngineTitle: string;
  puzzlesEngineProfileFull: string;
  puzzlesEngineProfileLite: string;
  puzzlesEngineAnalyzeBtn: string;
  puzzlesEngineAnalyzing: string;
  puzzlesEngineDepthLabel: string;
  puzzlesEngineLinesLabel: string;
  puzzlesEngineArrowBtn: string;
  puzzlesExplanationTitle: string;
  puzzlesStrategicIdeaLabel: string;
  puzzlesCounterplayLabel: string;
  puzzlesPrincipleLabel: string;
  puzzlesSolutionPlanLabel: string;
  puzzlesRevealPlanBtn: string;
  puzzlesHidePlanBtn: string;
  puzzlesVariationsTitle: string;
  puzzlesVariationsSubtitle: (shown: number, legalTotal: number) => string;
  puzzlesVariationsEmpty: string;
  puzzlesPreviewingBanner: (san: string) => string;
  puzzlesReturnToPuzzleBtn: string;
  puzzlesBranchBestTag: string;
  puzzlesBranchStrongTag: string;
  puzzlesBranchAltTag: string;
  puzzlesBranchWeakTag: string;

  // Coach Play vs Stockfish
  coachModeTactics: string;
  coachModePlayAi: string;
  playAiTitle: string;
  playAiSubtitle: string;
  playAiDifficultyLabel: string;
  playAiLevels: Record<'weak' | 'beginner' | 'intermediate' | 'advanced' | 'master', string>;
  playAiLevelSubtitles: Record<'weak' | 'beginner' | 'intermediate' | 'advanced' | 'master', string>;
  playAiSideLabel: string;
  playAiNewBoardBtn: string;
  playAiUndoBtn: string;
  coachBestArrowBtn: string;
  playAiYourTurn: (sideName: string) => string;
  playAiThinking: string;
  playAiGameOverLabel: string;
  playAiPlayAgainBtn: string;
  playAiMovesTitle: string;
  playAiEmptyMoves: string;
  playAiCoachTipTitle: string;
  playAiHintMessage: (san: string, from: string, to: string) => string;
  playAiDefaultTip: string;
  playAiLastAiMove: (san: string) => string;

  // Chess Openings Learning Panel
  openingsTitle: string;
  openingsSubtitle: string;
  openingsCategoryAll: string;
  openingsCategories: Record<'open' | 'semiOpen' | 'closed' | 'indian' | 'flank', string>;
  openingsSelectLabel: string;
  openingsCountLabel: (count: number) => string;
  openingsResetBtn: string;
  openingsPrevBtn: string;
  openingsNextBtn: string;
  openingsAutoPlayBtn: string;
  openingsPauseBtn: string;
  openingsFlipBtn: string;
  openingsArrowBtn: string;
  openingsSummaryTitle: string;
  openingsWhitePlanLabel: string;
  openingsBlackPlanLabel: string;
  openingsMoveExplanationTitle: string;
  openingsStartHint: string;
  openingsCompletedNote: string;
  openingsExpectedNextLabel: (san: string) => string;
  openingsWrongInteractiveMove: (playedSan: string, expectedSan: string) => string;
  openingsMovesTimelineTitle: string;
  openingsStepCounter: (current: number, total: number) => string;

  // Cryptographic Key Vault & Anti-Reverse-Engineering Tab
  keyVaultTitle: string;
  keyVaultSubtitle: string;
  keyVaultAuthClaimTitle: string;
  keyVaultAuthClaimHint: string;
  keyVaultAuthLoginTitle: string;
  keyVaultAuthLoginHint: string;
  keyVaultPasscodePlaceholder: string;
  keyVaultClaimBtn: string;
  keyVaultUnlockBtn: string;
  keyVaultLockBtn: string;
  keyVaultUnlockedBadge: string;
  keyVaultLockedHint: string;
  keyVaultActiveEpochTitle: string;
  keyVaultKeyIdLabel: string;
  keyVaultAlgorithmLabel: string;
  keyVaultFingerprintLabel: string;
  keyVaultNextRotationLabel: string;
  keyVaultLineageLabel: string;
  keyVaultLineageGenesis: string;
  keyVaultLineageSignedBy: (prevKid: string) => string;
  keyVaultRotationControlsTitle: string;
  keyVaultRotateNowBtn: string;
  keyVaultRotatingBtn: string;
  keyVaultAutoRotateLabel: string;
  keyVaultIntervalLabel: string;
  keyVaultGraceLabel: string;
  keyVaultSavePolicyBtn: string;
  keyVaultPolicySaved: string;
  keyVaultTokenLabTitle: string;
  keyVaultIssueTokenBtn: string;
  keyVaultTamperBtn: string;
  keyVaultVerifyBtn: string;
  keyVaultTokenPlaceholder: string;
  keyVaultVerifiedValid: string;
  keyVaultVerifiedInvalid: string;
  keyVaultShieldTitle: string;
  keyVaultShieldItems: {
    memorySeal: string;
    nonExtractable: string;
    obfuscatedShards: string;
    antiReplay: string;
    runtimeIntegrity: string;
  };
  keyVaultStatusActive: string;
  keyVaultStatusGrace: string;
  keyVaultStatusRetired: string;
  keyVaultAuditTitle: string;
  boardZoomIn: string;
  boardZoomOut: string;
  boardZoomReset: string;
  bestMoveArrowLegend: string;
  alternativeMoveArrowLegend: string;
}

export const TRANSLATIONS: Record<SupportedLanguage, TranslationDictionary> = {
  ar: {
    appTitle: 'محلل الشطرنج الذكي — محرك Stockfish 19 UCI',
    brandName: 'محلل الشطرنج الذكي',
    brandLogoAlt: 'شعار محلل الشطرنج الذكي',
    navVision: 'الرقعة التفاعلية',
    navBoard: 'الرقعة وتحليل UCI',
    navProfiler: 'معايرة المحرك',
    navReference: 'مرجع Stockfish UCI',
    startMonitoring: 'تفعيل التحليل',
    stopMonitoring: 'إيقاف التحليل',
    heroTitle: 'الرقعة الرقمية المتزامنة وتحليل محرك Stockfish 19 عبر UCI',
    heroSubtitleBefore:
      'حلّل الوضعيات والنقلات مباشرة على الرقعة الرقمية الموسّعة عبر محرك',
    heroSubtitleAfter: '، مع تقييم فوري للتفريعات والشرح الصوتي بالذكاء الاصطناعي.',
    streamStatusLabel: 'حالة البث:',
    streamActive: '● رصد نشط',
    streamPaused: 'متوقف',
    depthLabel: 'Depth',
    clearCache: 'مسح الذاكرة المؤقتة',
    clearingCache: 'جاري المسح...',
    clearCacheTooltip:
      'تنظيف البيانات المؤقتة لتسريع التطبيق دون حذف أو مساس مكتبة Stockfish أو ملفات النظام الأساسية',
    cacheClearedCount: (count) =>
      `تم تنظيف البيانات المؤقتة (${count}) مع الحفاظ على Stockfish وملفات النظام`,
    cacheClearedSuccess:
      'تم تنظيف البيانات المؤقتة لتسريع التطبيق مع الحفاظ الكامل على Stockfish وملفات النظام',
    offlineBanner: 'وضع عدم الاتصال — يعمل محرك Stockfish محلياً عبر WebAssembly',

    languageLabel: 'اللغة',
    switchLanguageAria: 'تغيير لغة الواجهة',

    sourceVirtual: 'بث تفاعلي',
    sourceCamera: 'الكاميرا',
    sourceImage: 'رفع صورة',
    startCapture: 'بدء الالتقاط',
    stopCapture: 'إيقاف الالتقاط',
    viewOriginal: 'البث الأصلي + ROI',
    viewGrayscale: 'تدرج رمادي (Blur)',
    viewCanny: 'حواف Canny',
    viewHeatmap: 'فروقات المربعات 8×8',
    scanAiBtn: 'مسح الوضعية (AI)',
    scanningAiBtn: 'جاري القراءة...',
    scanAiTooltip: 'قراءة وضعية القطع الحالية من الإطار المحدد ومزامنة الرقعة الرقمية فوراً',
    detectionSoundBtn: 'صوت الرصد',
    detectionSoundTooltip: 'تفعيل أو كتم صوت التكة عند اكتشاف حركة قطعة',
    calibrateBaselineBtn: 'معايرة المرجع',
    calibrateBaselineTooltip: 'حفظ الإطار الحالي كمرجع لرصد النقلات القادمة',
    resetRoiBtn: 'ضبط ROI',
    resetRoiTooltip: 'إعادة ضبط زوايا الرقعة الأربع',
    expandFullRoiBtn: 'تغطية كامل الرقعة',
    expandFullRoiTooltip: 'توسيع نقاط المعايرة الأربع لتغطية كامل مساحة الرقعة في الإطار',
    widenFrameBtn: 'توسيع الإطار',
    widenFrameRestoreBtn: 'تصغير الإطار',
    captureImageBtn: 'التقاط الصورة',
    analyzeImageBtn: 'تحليل الصورة',
    analyzingImageBtn: 'جاري التحليل...',
    capturedReadyBadge: 'تم التقاط الصورة للمعالجة الفورية',
    roiGuideBefore: 'اسحب النقاط السماوية الأربع على حدود مربعات الرقعة الـ 8×8، وإذا كانت المباراة جارية بالفعل اضغط',
    roiGuideAfter: 'لقراءة القطع ومزامنة أفضل نقلة فوراً.',
    retryBtn: 'إعادة المحاولة',
    cameraPausedMsg: 'بث الكاميرا متوقف حالياً',
    uploadedImageAlt: 'صورة الرقعة المرفوعة',
    cornerHandlePrefix: 'مقبض زاوية',
    cornerLabels: ['أعلى يسار', 'أعلى يمين', 'أسفل يمين', 'أسفل يسار'],
    waitingForFrame: 'بانتظار الإطار',
    activeDetection: 'رصد نشط',
    pausedLabel: 'متوقف',
    manualModeStatus: 'التقاط وتحليل يدوي فقط',
    capturePreviewBestMoveBtn: 'التقاط صورة للمعاينة واستخراج أفضل نقلة',
    capturingPreviewBestMoveBtn: 'جاري التقاط المصفوفة واستخراج أفضل نقلة...',
    autoPlacePiecesBtn: 'تعيين القطع تلقائياً',
    autoPlacePiecesTooltip:
      'إرسال لقطات الرقعة تلقائياً إلى نقطة نهاية API الخارجية لتحليلها وتعيين القطع على الرقعة المتزامنة',
    autoPlaceActiveStatus: 'المزامنة التلقائية عبر API نشطة',
    visionApiEndpointBtn: 'رابط API اللقطات',
    visionApiEndpointLabel: 'نقطة نهاية API لتحليل لقطات الرقعة:',
    visionApiPlaceholder: 'https://your-server.com/api/v2/vision/scan-board',
    saveEndpointBtn: 'حفظ المسار',
    activeEndpointLabel: 'المسار النشط:',
    opponentMoveOnlyBtn: 'نقلة الخصم حصراً',
    opponentMoveOnlyTooltip:
      'تجاهل الحركات العشوائية وحصر التحليل بنقلة الخصم لتوليد الرد الأمثل عبر UCI',
    yourZoneLabel: 'منطقتك (النصف السفلي):',
    whiteSideBtn: 'الأبيض',
    blackFlippedBtn: 'الأسود (قلب المصفوفة)',
    blackPerspectiveHint: 'تُقلب مصفوفة 8×8 برمجياً لتحليل الموقف من منظور الأسود',
    whitePerspectiveHint: 'النصف السفلي للأبيض · تحليل مباشر عبر UCI',
    capturedPreviewAlt: 'معاينة الصورة الملتقطة للرقعة',
    capturedPreviewTitle: (time) => `معاينة الصورة الملتقطة (${time})`,
    closePreviewAria: 'إغلاق المعاينة',
    previewBlackFlipped: 'الأسود (النصف السفلي · مَقلوب 180°)',
    previewWhiteBottom: 'الأبيض (النصف السفلي)',
    opponentMoveLabel: 'نقلة الخصم:',
    generatingUciReply: 'جاري توليد الرد الأمثل عبر UCI...',
    bestReplyUciLabel: 'أفضل رد (UCI):',
    applyMoveBtn: 'تطبيق النقلة',
    positionReadyLabel: 'الموقف جاهز على الرقعة الرقمية',
    virtualScenarioLabel: 'سيناريو البث:',
    presetNames: {
      italian: 'الافتتاح الإيطالي (Giuoco Piano)',
      sicilian: 'الدفاع الصقلي (نايدورف)',
      queens_gambit: 'مناورة الوزير (Queen’s Gambit)',
    },
    lightingNoiseBtn: 'تشويش إضاءة الكاميرا',
    resetStreamBtn: 'تصفير البث',
    stepVirtualMoveBtn: (step, total) => `تنفيذ نقلة في البث (${step}/${total})`,

    syncBoardTitle: 'الرقعة المتزامنة',
    turnPrefix: 'الدور:',
    toggleTurnTooltip: 'اضغط لتبديل الدور الحالي بين الأبيض والأسود',
    whiteName: 'الأبيض',
    blackName: 'الأسود',
    arrowBtn: 'السهم',
    arrowTooltip: 'إظهار أو إخفاء سهم أفضل نقلة من Stockfish',
    flipBtn: 'عكس',
    flipTooltip: 'عكس اتجاه الرقعة',
    undoBtn: 'تراجع',
    undoTooltip: 'تراجع عن آخر نقلة',
    resetBtn: 'إعادة',
    resetTooltip: 'إعادة ضبط الوضعية الابتدائية',
    evalBarAria: (label) => `شريط تقييم Stockfish: ${label}`,
    squareAria: (sq) => `مربع ${sq}`,
    analyzingStockfish: 'جاري تحليل Stockfish...',
    stockfishRecommendation: 'توصية Stockfish:',
    activeFenMatrix: 'مصفوفة FEN النشطة',
    editFenTooltip: 'تعديل أو لصق وضعية FEN يدوياً',
    fenPlaceholder: 'ألصق نص FEN هنا...',
    applyFenBtn: 'تطبيق FEN',
    invalidFenError: 'تنسيق FEN غير صالح أو غير قانوني.',
    clockSourceSystemLabel: 'مؤقت الرقعة (توقيت النظام)',
    clockLowTimeLabel: 'وقت حرج',
    clockTimeOutLabel: 'انتهى الوقت',
    clockStartLabel: 'تشغيل',
    clockPauseLabel: 'إيقاف',
    clockResetLabel: 'تصفير',
    clockSoundOnTooltip: 'كتم تنبيهات انتهاء الوقت',
    clockSoundOffTooltip: 'تفعيل تنبيهات انتهاء الوقت',
    timerBtn: 'المؤقت',
    timerTooltip: 'إظهار أو إخفاء مؤقت المباراة الاختياري',
    bestMoveCardTitle: 'أفضل نقلة مقترحة',
    applySuggestedMoveBtn: 'تطبيق النقلة',
    expectedReplyLabel: 'الرد المتوقع:',
    localVisualMatchedSummary: (confidence, turnName, detectedSan) =>
      detectedSan
        ? `مطابقة بصرية دقيقة (${confidence}%) · نقلة ${detectedSan} · الدور: ${turnName}`
        : `مطابقة بصرية دقيقة للرقعة (${confidence}%) · الدور: ${turnName}`,
    hybridVisualMatchedSummary: (confidence, turnName, detectedSan) =>
      detectedSan
        ? `مطابقة هجينة (${confidence}%) · نقلة ${detectedSan} · الدور: ${turnName}`
        : `مطابقة هجينة مؤكدة (${confidence}%) · الدور: ${turnName}`,

    engineTitle: 'محرك Stockfish 19 UCI',
    depthShort: 'Depth',
    autoEloBtn: 'تلقائي (Elo)',
    depthSliderLabel: 'العمق:',
    engineRemoteConnected: 'خادم API الخارجي متصل (Stockfish محلي)',
    engineOfflineLocal: 'وضع عدم الاتصال · محرك WebAssembly محلي',
    engineLocalAsm: 'محرك Stockfish محلي (JS · يعمل بدون إنترنت)',
    engineLocalWasm: 'محرك Stockfish WebAssembly محلي (يعمل محلياً)',
    stockfishWebsiteBtn: 'موقع Stockfish',
    verifyLocalEngineBtn: 'فحص المحرك محلياً',
    verifyingLocalEngineBtn: 'جاري التحقق...',
    autoUpdateStockfishBtn: 'تحديث تلقائي Stockfish',
    updatingStockfishBtn: 'جاري التحديث...',
    stockfishInstalledBadge: (version, officialTag) =>
      officialTag
        ? `المثبّت: v${version} · الرسمي: ${officialTag}`
        : `الإصدار المثبّت: v${version}`,
    stockfishUpdateAvailableBadge: (latest) => `يتوفر تحديث رسمي: v${latest}`,
    stockfishUpdateSuccess: (version, filesCount) =>
      `تم جلب وتحديث محرك Stockfish (v${version} · ${filesCount} ملفات مُتحقق منها بـ SHA-512) وإعادة تشغيله بنجاح.`,
    stockfishUpdateFailed: (error) => `تعذر التحديث التلقائي: ${error}`,
    stockfishAuthClaimTitle: 'عيّن رمز أمان (8 أحرف فأكثر) لحماية تحديث ملفات المحرك:',
    stockfishAuthLoginTitle: 'أدخل رمز الأمان لتأكيد تحديث ملفات Stockfish تلقائياً:',
    stockfishAuthPasscodePlaceholder: 'رمز الأمان...',
    stockfishAuthConfirmBtn: 'تأكيد وتحديث',
    localEngineVerifiedOk: (backend, bestMove, latencyMs) =>
      `تم التحقق محلياً (${backend}) · نقلة اختبار: ${bestMove} (${latencyMs}ms)`,
    localEngineVerifyFailed: (error) => `فشل التحقق المحلي: ${error}`,
    externalVisionConnectedBadge: 'خادم API متصل للشرح الصوتي واللعب المباشر',
    checkingServer: 'جاري الفحص...',
    checkServer: 'فحص الخادم',
    checkServerTooltip: 'فحص الاتصال بالخادم الخارجي للشرح الصوتي واللعب المباشر',
    hideUrl: 'إخفاء الرابط',
    externalServerBtn: 'خادم API الخارجي',
    serverUrlPlaceholder: 'https://your-server.example.com (اختياري)',
    externalServerIdLabel: 'معرّف الخادم (Server ID):',
    externalServerIdPlaceholder: 'cvsu-uci-core-v2',
    saveAndConnect: 'حفظ واتصال',
    defaultServerBtn: 'افتراضي',
    serverHelpText:
      'يعمل محرك Stockfish محلياً دائماً عبر WebAssembly لتحليل النقلات دون اتصال، بينما يتصل التطبيق بالخادم الخارجي أعلاه للشرح الصوتي بالذكاء الاصطناعي والمباريات السحابية.',
    evaluationLabel: 'التقييم',
    bestMoveLabel: 'أفضل نقلة',
    applyBestMoveTooltip: 'تطبيق هذه النقلة على الرقعة',
    searchSpeedLabel: 'سرعة البحث',
    topLinesTitle: 'أفضل التفريعات المرشحة (MultiPV)',
    applyLineBtn: 'تطبيق',
    emptyAnalysisHint: 'قم بتحريك أي قطعة على الرقعة لتقييم الوضعية فوراً.',
    uciLogTitle: 'سجل بروتوكول UCI الخام',
    voiceCoachTitle: 'الشرح الصوتي بالذكاء الاصطناعي',
    voiceCoachStoppedHint: 'متوقف حالياً · شغّله عند الحاجة للشرح الصوتي',
    autoSpeakBtn: 'نطق تلقائي',
    powerOff: 'إيقاف',
    powerOn: 'تشغيل',
    generatingExplanation: 'جاري صياغة التحليل الاستراتيجي للنقلات...',
    voiceCoachEmptyText:
      'اضغط على «شرح ونطق القرار الآن» أو فعّل «نطق تلقائي» ليقوم النموذج اللغوي بتفسير قرار Stockfish وقراءته صوتياً.',
    explainAndSpeakBtn: 'شرح ونطق القرار الآن',
    stopAudioBtn: 'إيقاف الصوت',
    replayAudioBtn: 'إعادة الاستماع',
    moveLogTitle: 'سجل النقلات',
    moveCount: (count) => `${count} نقلة`,
    emptyMoveLog: 'لم يتم تسجيل أي نقلة بعد. حرّك قطعة على الرقعة للبدء.',
    sourceTagVision: 'محرك UCI',
    sourceTagVirtual: 'تفاعلي',
    sourceTagManual: 'يدوي',

    profilerTitle: 'معايرة مستوى Stockfish وأداء التحليل',
    pressureOverBudget: 'تجاوز ميزانية الإطار (تأخر محتمل)',
    pressureMedium: 'ضغط معالجة متوسط',
    pressureStable: 'أداء مستقر دون تأخر',
    scanResolutionLabel: 'دقة المسح (Scan Resolution)',
    targetFpsLabel: 'معدل تكرار الإطارات (Target FPS)',
    cannyThresholdLabel: 'عتبة حواف Canny',
    motionSensitivityLabel: 'حساسية تغير المربع',
    gaussianBlurLabel: 'تفعيل مرشح GaussianBlur (5×5) لتقليل ضوضاء الكاميرا',
    playerEloLabel: 'مستوى اللاعب / التقييم (Elo)',
    eloSliderAria: 'شريط تقييم اللاعب Elo',
    eloPresets: [
      { elo: 1000, label: 'مبتدئ 1000' },
      { elo: 1500, label: 'متوسط 1500' },
      { elo: 2000, label: 'متقدم 2000' },
      { elo: 2500, label: 'أستاذ 2500' },
    ],
    autoDepthByEloLabel: 'ضبط عمق بحث Stockfish تلقائياً حسب تقييم اللاعب',
    frameTimeVsBudgetLabel: 'زمن المعالجة الفعلي مقابل ميزانية الإطار',
    budgetSvgText: (ms) => `الميزانية ${ms}ms`,
    stageCapture: 'الالتقاط',
    stageBlur: 'Blur 5×5',
    stageCanny: 'Canny',
    stageMatrix: 'مصفوفة 8×8',
    matrixDiffTitle: 'مصفوفة الفروقات 8×8',

    archTitle: 'هيكلة النظام والمرجع البرمجي (Python OpenCV + Stockfish UCI)',
    copyPythonBtn: 'نسخ كود Python',
    copiedBtn: 'تم النسخ',
    archStep1Title: '01. التقاط الإطارات والمعالجة الأولية',
    archStep1DescBefore: 'تُحوّل الإطارات الملتقطة إلى التدرج الرمادي ثم يُطبّق مرشح ',
    archStep1DescMid: ' لتقليل تشويش الحساس قبل استخراج الحواف عبر ',
    archStep1DescAfter: '.',
    archStep2Title: '02. مطابقة المصفوفة 8×8 مع النقلات القانونية',
    archStep2DescBefore: 'تُقسّم منطقة الاهتمام (ROI) إلى 64 مربعاً لقياس تغيّر السطوع بين الإطارين وربطه بمصفوفة ',
    archStep2DescAfter: '.',
    archStep3Title: '03. مقايضة استهلاك الموارد وزمن الاستجابة',
    archStep3DescBefore: 'مضاعفة دقة المسح من ',
    archStep3DescMid1: ' إلى ',
    archStep3DescMid2: ' يزيد عدد البكسلات نحو 10 أضعاف، ما يضغط على ميزانية الإطار عند الترددات العالية إذا تجاوز زمن المعالجة حد ',
    archStep3DescAfter: ' ملي ثانية.',
    pythonSnippet: `import cv2
import numpy as np
import mss
import chess
import chess.engine

engine = chess.engine.SimpleEngine.from_uci("stockfish_path")
board = chess.Board()

def detect_move_from_frame(frame):
    gray = cv2.cvtColor(frame, cv2.COLOR_BGR2GRAY)
    blurred = cv2.GaussianBlur(gray, (5, 5), 0)
    edges = cv2.Canny(blurred, 50, 150)
    # استخراج مصفوفة 8x8 ومقارنة الإطار السابق بالحالي لتحديد النقلة
    return "e2e4"

def analyze_and_explain(uci_move):
    move = chess.Move.from_uci(uci_move)
    if move in board.legal_moves:
        board.push(move)
        info = engine.analyse(board, chess.engine.Limit(depth=15))
        print(f"النقلة: {uci_move} | أفضل رد: {info['pv'][0]} | التقييم: {info['score'].white()}")`,

    emptyServerResponse: (fallback, status) => `${fallback} (استجابة فارغة من الخادم: ${status})`,
    cloudFeatureRequiresServer:
      'هذه الميزة السحابية تتطلب اتصالاً بخادم التطبيق، بينما يعمل محرك Stockfish محلياً دون خادم.',
    invalidServerJson: (status) =>
      `استجاب الخادم بصيغة غير صالحة (ليست JSON). تأكد من تشغيل خادم التطبيق (${status}).`,
    voiceCloudRequired:
      'الشرح الصوتي السحابي يتطلب الاتصال بالخادم، بينما يعمل محرك Stockfish عبر WebAssembly محلياً دون إنترنت.',
    voiceExplainFailed: 'فشل توليد الشرح التحليلي.',
    voiceGenericError: 'حدث خطأ أثناء الشرح الصوتي.',
    stockfishAnalyzeFailed: 'فشل تحليل Stockfish.',
    stockfishStartFailed: 'تعذر تشغيل محرك Stockfish.',
    cameraUnsupported: 'هذه الوظيفة غير متاحة.',
    cameraDenied: 'هذه الوظيفة غير متاحة.',
    cameraNotFound: 'هذه الوظيفة غير متاحة.',
    cameraInUse: 'هذه الوظيفة غير متاحة.',
    cameraAccessFailed: 'هذه الوظيفة غير متاحة.',
    detectedMoveStatus: (san, uci, confidence) => `النقلة: ${san} (${uci}) · ${confidence}%`,
    noActiveFrameError: 'لا توجد وضعية صالحة للتحليل.',
    roiCaptureError: 'تعذر قراءة الوضعية.',
    aiScanCloudRequired: 'تتطلب هذه الميزة اتصالاً بالخادم.',
    aiScanReadFailed: 'تعذر قراءة وضعية الرقعة.',
    illegalBoardPosition: 'الوضعية المدخلة لم تجتز التحقق القانوني للشطرنج.',
    perspectiveBlackFlipped: 'الأسود (منظور مقلوب)',
    perspectiveWhiteBottom: 'الأبيض (المنظور القياسي)',
    scanReadSummary: (perspective, opponentSan, turnName) =>
      `${perspective}${opponentSan ? ` · ${opponentSan}` : ''} · الدور: ${turnName}`,
    aiScanGenericFailed: 'تعذر تحديث وضعية الرقعة.',
    baselineCalibratedStatus: 'تم تحديث الوضعية',

    tabAnalyzer: 'الرقعة والتحليل',
    tabCoach: 'المدرب',
    tabPuzzles: 'حل الألغاز',
    tabTraps: 'أفخاخ الشطرنج',
    tabTactics: 'تكتيك',
    tabBestMove: 'أفضل نقلة',
    tabKeyVault: 'مفاتيح التشفير',

    coachTitle: 'المدرب التفاعلي للتكتيكات',
    coachSubtitle: 'تدرّب على الشوكة والربط وكشف الهجوم ومات في نقلة ومات الصف الأخير مع تقييم Stockfish الفوري.',
    coachAllTactics: 'الكل',
    coachTactics: {
      fork: 'شوكة',
      pin: 'ربط',
      discovered: 'كشف هجوم',
      mateIn1: 'مات في نقلة واحدة',
      backRank: 'مات الصف الأخير',
    },
    coachHintBtn: 'تلميح المدرب',
    coachPlayBestBtn: 'نفّذ أفضل نقلة',
    coachResetBtn: 'إعادة الوضع',
    coachFlipBtn: 'قلب الرقعة',
    coachGoalLabel: 'المطلوب في هذا التمرين:',
    coachFeedbackTitle: 'شرح المدرب والتقييم',
    coachEvalTitle: 'تقييم Stockfish للموقف',
    coachStatusReady: 'اختر القطعة وحرّكها لتنفيذ التكتيك المطلوب.',
    coachStatusCorrect: 'نقلة صحيحة وموفقة!',
    coachStatusWrong: 'نقلة غير دقيقة — جرب مرة أخرى أو اطلب تلميح المدرب.',
    coachStatusSolvedByCoach: 'تم تنفيذ أفضل نقلة بواسطة المدرب',
    coachPlayedMoveLabel: (san) => `نقلتك: ${san}`,
    coachBetterMoveLabel: (san) => `أفضل نقلة: ${san}`,
    coachNextDrillBtn: 'التمرين التالي',
    coachDrillProgress: (index, total) => `تمرين ${index} / ${total}`,
    coachAnalyzingEval: 'جاري تقييم الموقف محلياً...',
    coachStockfishBestLabel: 'ترشيح Stockfish:',
    coachWrongEvalNote: (playedSan, bestSan, evalAfter) =>
      `لعبتَ ${playedSan} (التقييم بعد النقلة: ${evalAfter})، بينما النقلة الحاسمة هي ${bestSan} لأنها تحقق التفوق المباشر للتكتيك.`,

    puzzlesTitle: 'قسم حل الألغاز (12,000 لغز شطرنج)',
    puzzlesSubtitle: 'موسوعة ألغاز تكتيكية واستراتيجية شاملة مع محرك Stockfish 19 NNUE وشرح تفصيلي وكافة تفريعات النقلات.',
    puzzlesSolvedCountLabel: (solved, total) => `المحلولة: ${solved} / ${total}`,
    puzzlesSolvedBadge: 'تم الحل',
    puzzlesDifficultyAll: 'الكل (12,000)',
    puzzlesThemeAll: 'كل الأفكار التكتيكية',
    puzzlesDifficultyLabels: {
      beginner: 'مبتدئ',
      intermediate: 'متوسط',
      advanced: 'متقدم',
    },
    puzzlesThemeLabels: {
      mateIn1: 'مات في نقلة',
      backRank: 'مات الصف الأخير',
      fork: 'شوكة',
      pin: 'ربط',
      discovered: 'كشف هجوم',
      skewer: 'سيخ تكتيكي',
      sacrifice: 'تضحية حاسمة',
      mateIn2: 'مات في نقلتين',
      deflection: 'تشتيت المدافع',
    },
    puzzlesPrevBtn: 'السابق',
    puzzlesNextBtn: 'التالي',
    puzzlesRandomBtn: 'لغز عشوائي',
    puzzlesJumpPlaceholder: '1 - 12000',
    puzzlesJumpBtn: 'انتقال',
    puzzlesHintBtn: 'تلميح',
    puzzlesResetBtn: 'إعادة',
    puzzlesFlipBtn: 'قلب الرقعة',
    puzzlesNumberLabel: (id, total) => `لغز #${id} من ${total}`,
    puzzlesRatingLabel: (rating) => `تصنيف ${rating}`,
    puzzlesTurnWhite: 'الدور للأبيض — جد النقلة الأفضل',
    puzzlesTurnBlack: 'الدور للأسود — جد النقلة الأفضل',
    puzzlesStatusPrompt: 'حرّك القطعة لإيجاد الحل الأمثل.',
    puzzlesStatusOpponentReply: 'جاري تنفيذ رد الخصم...',
    puzzlesStatusCorrectContinue: 'ممتاز! أكمل النقلة التالية لإنهاء اللغز.',
    puzzlesStatusSolved: 'أحسنت! تم حل اللغز وتسجيله بنجاح.',
    puzzlesStatusWrong: 'ليست أفضل نقلة — حاول مجدداً أو استخدم زر «تلميح».',
    puzzlesHintActiveLabel: (from, to) => `تلميح: حرّك من ${from} إلى ${to}`,
    puzzlesEngineTitle: 'محرك Stockfish 19 الشامل',
    puzzlesEngineProfileFull: 'Stockfish 19 الكامل (NNUE)',
    puzzlesEngineProfileLite: 'Stockfish 19 السريع (WASM)',
    puzzlesEngineAnalyzeBtn: 'تحليل كافة التفريعات',
    puzzlesEngineAnalyzing: 'جاري تحليل جميع التفريعات...',
    puzzlesEngineDepthLabel: 'العمق:',
    puzzlesEngineLinesLabel: 'التفريعات:',
    puzzlesEngineArrowBtn: 'أفضل نقلة',
    puzzlesExplanationTitle: 'الشرح الاستراتيجي والتكتيكي المفصل',
    puzzlesStrategicIdeaLabel: 'الفكرة الاستراتيجية للوضعية',
    puzzlesCounterplayLabel: 'لماذا تفشل المحاولات البديلة للخصم؟',
    puzzlesPrincipleLabel: 'القاعدة الذهبية',
    puzzlesSolutionPlanLabel: 'تسلسل الحل خطوة بخطوة',
    puzzlesRevealPlanBtn: 'إظهار شرح خطوات الحل',
    puzzlesHidePlanBtn: 'إخفاء خطوات الحل',
    puzzlesVariationsTitle: 'كافة التفريعات المحتملة للنقلات (MultiPV)',
    puzzlesVariationsSubtitle: (shown, legalTotal) =>
      `يعرض أقوى ${shown} تفريعات من أصل ${legalTotal} نقلة قانونية — اضغط على أي نقلة لمعاينتها على الرقعة.`,
    puzzlesVariationsEmpty: 'اضغط «تحليل كافة التفريعات» لاستعراض جميع المسارات المحتملة من Stockfish 19.',
    puzzlesPreviewingBanner: (san) => `معاينة التفريع عند النقلة ${san}`,
    puzzlesReturnToPuzzleBtn: 'العودة لوضعية اللغز',
    puzzlesBranchBestTag: 'النقلة المثالية',
    puzzlesBranchStrongTag: 'تفريع قوي',
    puzzlesBranchAltTag: 'بديل متاح',
    puzzlesBranchWeakTag: 'تفريع أضعف',

    coachModeTactics: 'تدريب التكتيكات',
    coachModePlayAi: 'اللعب ضد Stockfish',
    playAiTitle: 'رقعة الشطرنج — اللعب ضد ذكاء Stockfish',
    playAiSubtitle: 'أنشئ رقعة لعب كاملة واختر مستوى الخصم من مبتدئ حتى أستاذ مع تحليل التقييم الفوري.',
    playAiDifficultyLabel: 'مستوى الذكاء الاصطناعي:',
    playAiLevels: {
      weak: 'ضعيف جداً',
      beginner: 'مبتدئ',
      intermediate: 'متوسط',
      advanced: 'متقدم',
      master: 'أستاذ',
    },
    playAiLevelSubtitles: {
      weak: '500 Elo · عمق 1',
      beginner: '1000 Elo · عمق 4',
      intermediate: '1500 Elo · عمق 7',
      advanced: '2000 Elo · عمق 11',
      master: '2500 Elo · عمق 15',
    },
    playAiSideLabel: 'اللون الخاص بك:',
    playAiNewBoardBtn: 'إنشاء رقعة جديدة',
    playAiUndoBtn: 'تراجع',
    coachBestArrowBtn: 'سهم أفضل نقلة',
    playAiYourTurn: (sideName) => `دورك الآن (${sideName})`,
    playAiThinking: 'Stockfish يفكّر في النقلة...',
    playAiGameOverLabel: 'انتهت المباراة',
    playAiPlayAgainBtn: 'العب مجدداً',
    playAiMovesTitle: 'سجل نقلات المباراة',
    playAiEmptyMoves: 'ابدأ بتحريك أي قطعة على الرقعة لبدء المباراة ضد Stockfish.',
    playAiCoachTipTitle: 'تحليل المدرب أثناء اللعب',
    playAiHintMessage: (san, from, to) =>
      `تلميح المدرب: النقلة المقترحة هي ${san} (من ${from} إلى ${to}).`,
    playAiDefaultTip: 'راقب شريط التقييم على جانب الرقعة أو اطلب «تلميح المدرب» في أي لحظة.',
    playAiLastAiMove: (san) => `لعب Stockfish نقلة ${san}.`,

    openingsTitle: 'موسوعة تعلّم افتتاحيات الشطرنج التفاعلية',
    openingsSubtitle:
      'اختر أي افتتاح من القائمة أو التصنيفات وتدرّج عبر نقلاته على الرقعة مع شرح مكتوب لخطة كل نقلة.',
    openingsCategoryAll: 'جميع الافتتاحيات',
    openingsCategories: {
      open: 'مفتوحة (1.e4 e5)',
      semiOpen: 'شبه مفتوحة (1.e4 ...)',
      closed: 'مغلقة (1.d4 d5)',
      indian: 'الدفاعات الهندية (1.d4 Nf6)',
      flank: 'الأجنحة (1.c4 / 1.Nf3)',
    },
    openingsSelectLabel: 'اختر الافتتاح للدراسة:',
    openingsCountLabel: (count) => `${count} افتتاحية`,
    openingsResetBtn: 'البداية',
    openingsPrevBtn: 'السابقة',
    openingsNextBtn: 'التالية',
    openingsAutoPlayBtn: 'تشغيل تلقائي',
    openingsPauseBtn: 'إيقاف مؤقت',
    openingsFlipBtn: 'قلب الرقعة',
    openingsArrowBtn: 'سهم النقلة',
    openingsSummaryTitle: 'الفكرة الاستراتيجية للافتتاح',
    openingsWhitePlanLabel: 'خطة الأبيض',
    openingsBlackPlanLabel: 'خطة الأسود',
    openingsMoveExplanationTitle: 'الشرح المكتوب للنقلة الحالية',
    openingsStartHint:
      'الرقعة جاهزة في الوضعية الابتدائية. اضغط «التالية» أو حرّك القطعة مباشرة لتعلّم النقلة الأولى من هذا الافتتاح.',
    openingsCompletedNote:
      'أحسنت! اكتمل الخط الرئيسي لهذا الافتتاح. يمكنك الرجوع لأي نقلة أدناه أو اختيار افتتاح جديد.',
    openingsExpectedNextLabel: (san) => `النقلة النظرية التالية: ${san}`,
    openingsWrongInteractiveMove: (playedSan, expectedSan) =>
      `لعبتَ ${playedSan}، والنقلة النظرية في هذا الافتتاح هي ${expectedSan}. يمكنك تفعيل «سهم النقلة» أو الضغط على «التالية».`,
    openingsMovesTimelineTitle: 'تسلسل نقلات الافتتاح (اضغط لأي نقلة)',
    openingsStepCounter: (current, total) => `النقلة ${current} من ${total}`,

    keyVaultTitle: 'نظام مفاتيح التشفير المقاوم للتزوير والهندسة العكسية',
    keyVaultSubtitle:
      'توليد مفاتيح Ed25519 غير قابلة للتزوير وتغليفها في ذاكرة الخادم بـ AES-256-GCM و HKDF-SHA512 مع تعتيم الشيفرة وتدوير دوري تلقائي وبرمجي.',
    keyVaultAuthClaimTitle: 'إعداد رمز مسؤول تدوير المفاتيح (للمرة الأولى)',
    keyVaultAuthClaimHint:
      'أنشئ رمز مرور قوياً (8 أحرف على الأقل) لحماية عمليات التدوير وتعديل السياسة، أو اضبط KEY_ADMIN_PASSCODE في إعدادات الخادم.',
    keyVaultAuthLoginTitle: 'فتح صلاحية إدارة وتدوير المفاتيح',
    keyVaultAuthLoginHint:
      'أدخل رمز المسؤول للحصول على جلسة Bearer مؤقتة في الذاكرة فقط (لا تُحفظ في المتصفح).',
    keyVaultPasscodePlaceholder: 'أدخل رمز مرور المسؤول...',
    keyVaultClaimBtn: 'تعيين الرمز والفتح',
    keyVaultUnlockBtn: 'فتح الإدارة',
    keyVaultLockBtn: 'قفل الجلسة',
    keyVaultUnlockedBadge: 'جلسة إدارة موثقة',
    keyVaultLockedHint: 'افتح صلاحية المسؤول أعلاه لتدوير المفاتيح أو تعديل فترة التحديث الدوري.',
    keyVaultActiveEpochTitle: 'المفتاح النشط الحالي (Active Epoch)',
    keyVaultKeyIdLabel: 'معرّف المفتاح (KID)',
    keyVaultAlgorithmLabel: 'حزمة التشفير والعزل',
    keyVaultFingerprintLabel: 'بصمة المفتاح العام (SHA-256)',
    keyVaultNextRotationLabel: 'التدوير التلقائي القادم خلال',
    keyVaultLineageLabel: 'سلسلة الإسناد غير القابلة للتزوير',
    keyVaultLineageGenesis: 'حقبة تأسيسية أولى (Genesis Epoch)',
    keyVaultLineageSignedBy: (prevKid) => `موقّع رقمياً بالمفتاح السابق ${prevKid}`,
    keyVaultRotationControlsTitle: 'التحديث والتغيير الدوري للمفاتيح (Rotation Policy)',
    keyVaultRotateNowBtn: 'تدوير المفاتيح الآن',
    keyVaultRotatingBtn: 'جاري التدوير...',
    keyVaultAutoRotateLabel: 'تفعيل التحديث الدوري التلقائي',
    keyVaultIntervalLabel: 'فترة تغيير المفتاح',
    keyVaultGraceLabel: 'فترة سماح المفتاح السابق',
    keyVaultSavePolicyBtn: 'حفظ سياسة التدوير',
    keyVaultPolicySaved: 'تم تحديث جدول التدوير الدوري بنجاح.',
    keyVaultTokenLabTitle: 'مختبر التوقيع وكشف التزوير (Anti-Forgery)',
    keyVaultIssueTokenBtn: 'إصدار رمز موقّع بـ Ed25519',
    keyVaultTamperBtn: 'محاكاة تزوير (تعديل حرف)',
    keyVaultVerifyBtn: 'التحقق من التوقيع',
    keyVaultTokenPlaceholder: 'اضغط «إصدار رمز موقّع» أو الصق رمزاً للتحقق من صحته...',
    keyVaultVerifiedValid: 'التوقيع صحيح وأصلي',
    keyVaultVerifiedInvalid: 'مرفوض — تزوير أو انتهاء صلاحية',
    keyVaultShieldTitle: 'طبقات التعتيم ومقاومة الهندسة العكسية النشطة',
    keyVaultShieldItems: {
      memorySeal: 'تغليف المفاتيح الخاصة في الخادم بـ AES-256-GCM + قناع XOR متطاير مع تصفير الذاكرة عند التقاعد',
      nonExtractable: 'مفتاح إثبات الحيازة WebCrypto ECDSA P-256 غير قابل للاستخراج (extractable=false)',
      obfuscatedShards: 'تفكيك ثوابت البروتوكول إلى شظايا مشفّرة بخوارزمية Affine + XOR تُركّب وقت التشغيل فقط',
      antiReplay: 'منع إعادة التشغيل (Nonce أحادي الاستخدام + نافذة زمنية صارمة ±120 ثانية)',
      runtimeIntegrity: 'فحص سلامة بيئة التشفير الأصلية وكشف التوقف/التلاعب وقت التشغيل',
    },
    keyVaultStatusActive: 'نشط',
    keyVaultStatusGrace: 'فترة سماح',
    keyVaultStatusRetired: 'متقاعد وممسوح',
    keyVaultAuditTitle: 'سجل حقب المفاتيح وسلسلة التدوير',
    boardZoomIn: 'تكبير الرقعة',
    boardZoomOut: 'تصغير الرقعة',
    boardZoomReset: 'إعادة ضبط الحجم',
    bestMoveArrowLegend: 'أخضر: أفضل نقلة',
    alternativeMoveArrowLegend: 'أزرق: النقلة البديلة',
  },

  en: {
    appTitle: 'Smart Chess Analyzer — Stockfish 19 UCI Engine',
    brandName: 'Smart Chess',
    brandLogoAlt: 'Smart Chess Logo',
    navVision: 'Digital Board',
    navBoard: 'Board & UCI',
    navProfiler: 'Engine Calibration',
    navReference: 'Stockfish UCI',
    startMonitoring: 'Start Analysis',
    stopMonitoring: 'Stop Analysis',
    heroTitle: 'Synchronized Chessboard & Stockfish 19 UCI Engine',
    heroSubtitleBefore:
      'Analyze positions, lines, and openings on an expanded digital chessboard powered by',
    heroSubtitleAfter: 'with instant local multi-PV evaluation and AI voice commentary.',
    streamStatusLabel: 'Stream:',
    streamActive: '● Active',
    streamPaused: 'Paused',
    depthLabel: 'Depth',
    clearCache: 'Clear Cache',
    clearingCache: 'Clearing...',
    clearCacheTooltip:
      'Clean temporary app data to speed up performance without touching Stockfish or core system files',
    cacheClearedCount: (count) =>
      `Temporary data cleaned (${count}) — Stockfish & core files preserved`,
    cacheClearedSuccess:
      'Temporary data cleaned to speed up the app — Stockfish & core system files preserved',
    offlineBanner: 'Offline Mode — Stockfish runs locally via WebAssembly',

    languageLabel: 'Language',
    switchLanguageAria: 'Change interface language',

    sourceVirtual: 'Interactive Stream',
    sourceCamera: 'Camera',
    sourceImage: 'Upload Image',
    startCapture: 'Start Capture',
    stopCapture: 'Stop Capture',
    viewOriginal: 'Original + ROI',
    viewGrayscale: 'Grayscale (Blur)',
    viewCanny: 'Canny Edges',
    viewHeatmap: '8×8 Square Delta',
    scanAiBtn: 'Scan Position (AI)',
    scanningAiBtn: 'Scanning...',
    scanAiTooltip: 'Read current piece placement from the selected ROI and sync the digital board',
    detectionSoundBtn: 'Move Sound',
    detectionSoundTooltip: 'Enable or mute tap audio when a piece move is detected',
    calibrateBaselineBtn: 'Calibrate Baseline',
    calibrateBaselineTooltip: 'Save the current frame as baseline for detecting upcoming moves',
    resetRoiBtn: 'Reset ROI',
    resetRoiTooltip: 'Reset the four board corner handles',
    expandFullRoiBtn: 'Full Board ROI',
    expandFullRoiTooltip: 'Expand all four calibration corners to cover the full board frame',
    widenFrameBtn: 'Widen Frame',
    widenFrameRestoreBtn: 'Standard Frame',
    captureImageBtn: 'Capture Image',
    analyzeImageBtn: 'Analyze Image',
    analyzingImageBtn: 'Analyzing...',
    capturedReadyBadge: 'Image captured & ready to analyze',
    roiGuideBefore:
      'Drag the four cyan handles onto the corners of the 8×8 board. If a game is already in progress, press',
    roiGuideAfter: 'to scan pieces and compute the best move immediately.',
    retryBtn: 'Retry',
    cameraPausedMsg: 'Camera stream is currently paused',
    uploadedImageAlt: 'Uploaded chessboard image',
    cornerHandlePrefix: 'Corner handle',
    cornerLabels: ['Top-Left', 'Top-Right', 'Bottom-Right', 'Bottom-Left'],
    waitingForFrame: 'Waiting for frame',
    activeDetection: 'Active detection',
    pausedLabel: 'Paused',
    manualModeStatus: 'Manual Capture & Analysis',
    capturePreviewBestMoveBtn: 'Capture Preview & Extract Best Move',
    capturingPreviewBestMoveBtn: 'Capturing matrix & computing best move...',
    autoPlacePiecesBtn: 'Auto-Place Pieces',
    autoPlacePiecesTooltip:
      'Automatically send board snapshots to the external API endpoint to analyze and set pieces on the synchronized board',
    autoPlaceActiveStatus: 'Auto API piece sync active',
    visionApiEndpointBtn: 'Snapshot API URL',
    visionApiEndpointLabel: 'External Snapshot Analysis API Endpoint:',
    visionApiPlaceholder: 'https://your-server.com/api/v2/vision/scan-board',
    saveEndpointBtn: 'Save Endpoint',
    activeEndpointLabel: 'Active endpoint:',
    opponentMoveOnlyBtn: 'Opponent Move Only',
    opponentMoveOnlyTooltip:
      'Ignore random movements and focus exclusively on opponent moves for UCI reply',
    yourZoneLabel: 'Your Side (Bottom Half):',
    whiteSideBtn: 'White',
    blackFlippedBtn: 'Black (Flip Matrix)',
    blackPerspectiveHint: '8×8 matrix is flipped programmatically for Black perspective',
    whitePerspectiveHint: 'Bottom half is White · direct UCI analysis',
    capturedPreviewAlt: 'Captured chessboard preview',
    capturedPreviewTitle: (time) => `Captured Preview (${time})`,
    closePreviewAria: 'Close preview',
    previewBlackFlipped: 'Black (Bottom Half · Flipped 180°)',
    previewWhiteBottom: 'White (Bottom Half)',
    opponentMoveLabel: 'Opponent Move:',
    generatingUciReply: 'Generating best UCI reply...',
    bestReplyUciLabel: 'Best Reply (UCI):',
    applyMoveBtn: 'Apply Move',
    positionReadyLabel: 'Position ready on the digital board',
    virtualScenarioLabel: 'Stream Scenario:',
    presetNames: {
      italian: 'Italian Game (Giuoco Piano)',
      sicilian: 'Sicilian Defense (Najdorf)',
      queens_gambit: "Queen's Gambit",
    },
    lightingNoiseBtn: 'Camera Lighting Noise',
    resetStreamBtn: 'Reset Stream',
    stepVirtualMoveBtn: (step, total) => `Play Stream Move (${step}/${total})`,

    syncBoardTitle: 'Synchronized Board',
    turnPrefix: 'Turn:',
    toggleTurnTooltip: 'Click to switch side to move between White and Black',
    whiteName: 'White',
    blackName: 'Black',
    arrowBtn: 'Arrow',
    arrowTooltip: 'Show or hide Stockfish best move arrow',
    flipBtn: 'Flip',
    flipTooltip: 'Flip board orientation',
    undoBtn: 'Undo',
    undoTooltip: 'Undo last move',
    resetBtn: 'Reset',
    resetTooltip: 'Reset to starting position',
    evalBarAria: (label) => `Stockfish evaluation bar: ${label}`,
    squareAria: (sq) => `Square ${sq}`,
    analyzingStockfish: 'Analyzing with Stockfish...',
    stockfishRecommendation: 'Stockfish Best:',
    activeFenMatrix: 'Active FEN Matrix',
    editFenTooltip: 'Edit or paste FEN string manually',
    fenPlaceholder: 'Paste FEN string...',
    applyFenBtn: 'Apply FEN',
    invalidFenError: 'Invalid or illegal FEN notation.',
    clockSourceSystemLabel: 'Board Clock (System Time)',
    clockLowTimeLabel: 'Low Time',
    clockTimeOutLabel: 'Time Out',
    clockStartLabel: 'Start',
    clockPauseLabel: 'Pause',
    clockResetLabel: 'Reset',
    clockSoundOnTooltip: 'Mute low-time alerts',
    clockSoundOffTooltip: 'Enable low-time alerts',
    timerBtn: 'Timer',
    timerTooltip: 'Show or hide optional match timer',
    bestMoveCardTitle: 'Suggested Best Move',
    applySuggestedMoveBtn: 'Play Move',
    expectedReplyLabel: 'Expected reply:',
    localVisualMatchedSummary: (confidence, turnName, detectedSan) =>
      detectedSan
        ? `Local visual match (${confidence}%) · Move ${detectedSan} · Turn: ${turnName}`
        : `Local visual board synced (${confidence}%) · Turn: ${turnName}`,
    hybridVisualMatchedSummary: (confidence, turnName, detectedSan) =>
      detectedSan
        ? `Hybrid visual match (${confidence}%) · Move ${detectedSan} · Turn: ${turnName}`
        : `Hybrid visual sync (${confidence}%) · Turn: ${turnName}`,

    engineTitle: 'Stockfish 19 UCI Engine',
    depthShort: 'Depth',
    autoEloBtn: 'Auto (Elo)',
    depthSliderLabel: 'Depth:',
    engineRemoteConnected: 'External API Connected (Local Stockfish)',
    engineOfflineLocal: 'Offline Mode · Local WebAssembly Engine',
    engineLocalAsm: 'Local Stockfish Engine (JS · Running Locally)',
    engineLocalWasm: 'Local Stockfish WebAssembly (Running Locally)',
    stockfishWebsiteBtn: 'Stockfish Website',
    verifyLocalEngineBtn: 'Verify Local Engine',
    verifyingLocalEngineBtn: 'Verifying...',
    autoUpdateStockfishBtn: 'Auto-Update Stockfish',
    updatingStockfishBtn: 'Updating...',
    stockfishInstalledBadge: (version, officialTag) =>
      officialTag
        ? `Installed: v${version} · Official: ${officialTag}`
        : `Installed: v${version}`,
    stockfishUpdateAvailableBadge: (latest) => `Official update available: v${latest}`,
    stockfishUpdateSuccess: (version, filesCount) =>
      `Stockfish updated from official release (v${version} · ${filesCount} SHA-512 verified files) and reloaded.`,
    stockfishUpdateFailed: (error) => `Auto-update failed: ${error}`,
    stockfishAuthClaimTitle: 'Set a passcode (8+ chars) to authorize engine file updates:',
    stockfishAuthLoginTitle: 'Enter admin passcode to authorize Stockfish auto-update:',
    stockfishAuthPasscodePlaceholder: 'Admin passcode...',
    stockfishAuthConfirmBtn: 'Verify & Update',
    localEngineVerifiedOk: (backend, bestMove, latencyMs) =>
      `Local verified (${backend}) · test move: ${bestMove} (${latencyMs}ms)`,
    localEngineVerifyFailed: (error) => `Local verification failed: ${error}`,
    externalVisionConnectedBadge: 'External API ready for AI voice & online play',
    checkingServer: 'Checking...',
    checkServer: 'Check Server',
    checkServerTooltip: 'Check connection to the external server for AI voice and online play',
    hideUrl: 'Hide URL',
    externalServerBtn: 'External API Server',
    serverUrlPlaceholder: 'https://your-server.example.com (optional)',
    externalServerIdLabel: 'Server ID:',
    externalServerIdPlaceholder: 'cvsu-uci-core-v2',
    saveAndConnect: 'Save & Connect',
    defaultServerBtn: 'Default',
    serverHelpText:
      'Stockfish always runs locally via WebAssembly in both browser and app, while optional AI voice commentary and multiplayer connect to the external server above.',
    evaluationLabel: 'Evaluation',
    bestMoveLabel: 'Best Move',
    applyBestMoveTooltip: 'Apply this move to the board',
    searchSpeedLabel: 'Search Speed',
    topLinesTitle: 'Top Candidate Lines (MultiPV)',
    applyLineBtn: 'Apply',
    emptyAnalysisHint: 'Move a piece on the board to evaluate the position.',
    uciLogTitle: 'Raw UCI Protocol Log',
    voiceCoachTitle: 'AI Voice Coach',
    voiceCoachStoppedHint: 'Currently off · Enable when voice coaching is needed',
    autoSpeakBtn: 'Auto Speak',
    powerOff: 'Turn Off',
    powerOn: 'Turn On',
    generatingExplanation: 'Composing strategic move analysis...',
    voiceCoachEmptyText:
      'Click "Explain & Speak Now" or enable "Auto Speak" to get spoken grandmaster commentary on Stockfish’s choice.',
    explainAndSpeakBtn: 'Explain & Speak Now',
    stopAudioBtn: 'Stop Audio',
    replayAudioBtn: 'Replay',
    moveLogTitle: 'Move History',
    moveCount: (count) => `${count} ${count === 1 ? 'move' : 'moves'}`,
    emptyMoveLog: 'No moves recorded yet. Move a piece on the board to begin.',
    sourceTagVision: 'UCI Engine',
    sourceTagVirtual: 'Interactive',
    sourceTagManual: 'Manual',

    profilerTitle: 'Stockfish Elo Calibration & Engine Performance',
    pressureOverBudget: 'Over frame budget (possible lag)',
    pressureMedium: 'Moderate processing load',
    pressureStable: 'Stable performance, zero lag',
    scanResolutionLabel: 'Scan Resolution',
    targetFpsLabel: 'Target FPS',
    cannyThresholdLabel: 'Canny Threshold',
    motionSensitivityLabel: 'Square Motion Sensitivity',
    gaussianBlurLabel: 'Enable GaussianBlur (5×5) to reduce camera sensor noise',
    playerEloLabel: 'Player Level / Rating (Elo)',
    eloSliderAria: 'Player Elo Rating Slider',
    eloPresets: [
      { elo: 1000, label: 'Beginner 1000' },
      { elo: 1500, label: 'Intermediate 1500' },
      { elo: 2000, label: 'Advanced 2000' },
      { elo: 2500, label: 'Master 2500' },
    ],
    autoDepthByEloLabel: 'Automatically map Stockfish search depth from player Elo',
    frameTimeVsBudgetLabel: 'Actual Frame Processing Time vs Budget',
    budgetSvgText: (ms) => `Budget ${ms}ms`,
    stageCapture: 'Capture',
    stageBlur: 'Blur 5×5',
    stageCanny: 'Canny',
    stageMatrix: '8×8 Matrix',
    matrixDiffTitle: '8×8 Delta Matrix',

    archTitle: 'System Architecture & Code Reference (Python OpenCV + Stockfish UCI)',
    copyPythonBtn: 'Copy Python Code',
    copiedBtn: 'Copied',
    archStep1Title: '01. Frame Capture & Preprocessing',
    archStep1DescBefore: 'Captured frames are converted to grayscale, then smoothed with ',
    archStep1DescMid: ' to suppress sensor noise before edge extraction via ',
    archStep1DescAfter: '.',
    archStep2Title: '02. Matching the 8×8 Matrix with Legal Moves',
    archStep2DescBefore:
      'The Region of Interest (ROI) is subdivided into 64 squares to measure inter-frame luminance delta and match it against ',
    archStep2DescAfter: '.',
    archStep3Title: '03. Resource vs. Latency Trade-off',
    archStep3DescBefore: 'Scaling resolution from ',
    archStep3DescMid1: ' to ',
    archStep3DescMid2:
      ' increases pixel count nearly 10×, pressuring the frame budget at high FPS if processing exceeds ',
    archStep3DescAfter: ' ms.',
    pythonSnippet: `import cv2
import numpy as np
import mss
import chess
import chess.engine

engine = chess.engine.SimpleEngine.from_uci("stockfish_path")
board = chess.Board()

def detect_move_from_frame(frame):
    gray = cv2.cvtColor(frame, cv2.COLOR_BGR2GRAY)
    blurred = cv2.GaussianBlur(gray, (5, 5), 0)
    edges = cv2.Canny(blurred, 50, 150)
    # Extract 8x8 matrix and compare previous vs current frame to detect move
    return "e2e4"

def analyze_and_explain(uci_move):
    move = chess.Move.from_uci(uci_move)
    if move in board.legal_moves:
        board.push(move)
        info = engine.analyse(board, chess.engine.Limit(depth=15))
        print(f"Move: {uci_move} | Best: {info['pv'][0]} | Eval: {info['score'].white()}")`,

    emptyServerResponse: (fallback, status) => `${fallback} (empty server response: ${status})`,
    cloudFeatureRequiresServer:
      'This cloud AI feature requires a server connection, while Stockfish works locally offline.',
    invalidServerJson: (status) =>
      `Server returned invalid format (not JSON). Ensure the app server is running (${status}).`,
    voiceCloudRequired:
      'Cloud AI voice commentary requires a server connection, while Stockfish WebAssembly runs offline.',
    voiceExplainFailed: 'Failed to generate tactical explanation.',
    voiceGenericError: 'An error occurred during voice commentary.',
    stockfishAnalyzeFailed: 'Stockfish analysis failed.',
    stockfishStartFailed: 'Unable to start Stockfish engine.',
    cameraUnsupported: 'Feature unavailable.',
    cameraDenied: 'Feature unavailable.',
    cameraNotFound: 'Feature unavailable.',
    cameraInUse: 'Feature unavailable.',
    cameraAccessFailed: 'Feature unavailable.',
    detectedMoveStatus: (san, uci, confidence) => `Move: ${san} (${uci}) · ${confidence}%`,
    noActiveFrameError: 'No active board position available.',
    roiCaptureError: 'Failed to read board position.',
    aiScanCloudRequired: 'Server connection required for this feature.',
    aiScanReadFailed: 'Failed to read board position.',
    illegalBoardPosition: 'Position failed legal chess validation.',
    perspectiveBlackFlipped: 'Black (Flipped)',
    perspectiveWhiteBottom: 'White (Bottom)',
    scanReadSummary: (perspective, opponentSan, turnName) =>
      `${perspective}${opponentSan ? ` · ${opponentSan}` : ''} · Turn: ${turnName}`,
    aiScanGenericFailed: 'Failed to update board position.',
    baselineCalibratedStatus: 'Position updated',

    tabAnalyzer: 'Board & Analysis',
    tabCoach: 'Coach',
    tabPuzzles: 'Solve Puzzles',
    tabTraps: 'Chess Traps',
    tabTactics: 'Tactics',
    tabBestMove: 'Best Move',
    tabKeyVault: 'Key Vault',

    coachTitle: 'Interactive Tactics Coach',
    coachSubtitle: 'Practice forks, pins, discovered attacks, mate in 1, and back-rank mates with instant Stockfish feedback.',
    coachAllTactics: 'All',
    coachTactics: {
      fork: 'Fork',
      pin: 'Pin',
      discovered: 'Discovered Attack',
      mateIn1: 'Mate in 1',
      backRank: 'Back Rank Mate',
    },
    coachHintBtn: 'Coach Hint',
    coachPlayBestBtn: 'Play Best Move',
    coachResetBtn: 'Reset Position',
    coachFlipBtn: 'Flip Board',
    coachGoalLabel: 'Drill Objective:',
    coachFeedbackTitle: 'Coach Explanation & Evaluation',
    coachEvalTitle: 'Stockfish Position Evaluation',
    coachStatusReady: 'Select and move a piece to execute the tactic.',
    coachStatusCorrect: 'Correct tactical strike!',
    coachStatusWrong: 'Suboptimal move — try again or ask for a Coach Hint.',
    coachStatusSolvedByCoach: 'Best move demonstrated by Coach',
    coachPlayedMoveLabel: (san) => `Your move: ${san}`,
    coachBetterMoveLabel: (san) => `Best move: ${san}`,
    coachNextDrillBtn: 'Next Drill',
    coachDrillProgress: (index, total) => `Drill ${index} / ${total}`,
    coachAnalyzingEval: 'Evaluating position locally...',
    coachStockfishBestLabel: 'Stockfish Top:',
    coachWrongEvalNote: (playedSan, bestSan, evalAfter) =>
      `You played ${playedSan} (eval: ${evalAfter}), whereas ${bestSan} wins cleanly by executing the tactical motif immediately.`,

    puzzlesTitle: 'Chess Puzzles Encyclopedia (12,000 Puzzles)',
    puzzlesSubtitle: 'Comprehensive tactical & strategic training powered by Stockfish 19 NNUE, written explanations, and full move-branch exploration.',
    puzzlesSolvedCountLabel: (solved, total) => `Solved: ${solved} / ${total}`,
    puzzlesSolvedBadge: 'Solved',
    puzzlesDifficultyAll: 'All (12,000)',
    puzzlesThemeAll: 'All Themes',
    puzzlesDifficultyLabels: {
      beginner: 'Beginner',
      intermediate: 'Intermediate',
      advanced: 'Advanced',
    },
    puzzlesThemeLabels: {
      mateIn1: 'Mate in 1',
      backRank: 'Back Rank Mate',
      fork: 'Fork',
      pin: 'Pin',
      discovered: 'Discovered Attack',
      skewer: 'Skewer',
      sacrifice: 'Tactical Sacrifice',
      mateIn2: 'Mate in 2',
      deflection: 'Deflection',
    },
    puzzlesPrevBtn: 'Previous',
    puzzlesNextBtn: 'Next',
    puzzlesRandomBtn: 'Random Puzzle',
    puzzlesJumpPlaceholder: '1 - 12000',
    puzzlesJumpBtn: 'Go',
    puzzlesHintBtn: 'Hint',
    puzzlesResetBtn: 'Reset',
    puzzlesFlipBtn: 'Flip Board',
    puzzlesNumberLabel: (id, total) => `Puzzle #${id} of ${total}`,
    puzzlesRatingLabel: (rating) => `Rating ${rating}`,
    puzzlesTurnWhite: 'White to move — Find the best move',
    puzzlesTurnBlack: 'Black to move — Find the best move',
    puzzlesStatusPrompt: 'Move a piece on the board to solve the puzzle.',
    puzzlesStatusOpponentReply: 'Playing opponent reply...',
    puzzlesStatusCorrectContinue: 'Nice! Find the follow-up move to finish.',
    puzzlesStatusSolved: 'Well done! Puzzle solved and saved.',
    puzzlesStatusWrong: 'Not the best move — try again or tap Hint.',
    puzzlesHintActiveLabel: (from, to) => `Hint: move ${from} → ${to}`,
    puzzlesEngineTitle: 'Comprehensive Stockfish 19 Engine',
    puzzlesEngineProfileFull: 'Stockfish 19 Full (NNUE)',
    puzzlesEngineProfileLite: 'Stockfish 19 Fast (WASM)',
    puzzlesEngineAnalyzeBtn: 'Analyze All Variations',
    puzzlesEngineAnalyzing: 'Calculating variations...',
    puzzlesEngineDepthLabel: 'Depth:',
    puzzlesEngineLinesLabel: 'Lines:',
    puzzlesEngineArrowBtn: 'Best Move',
    puzzlesExplanationTitle: 'Detailed Strategic & Tactical Explanation',
    puzzlesStrategicIdeaLabel: 'Strategic Idea',
    puzzlesCounterplayLabel: 'Why Passive Alternatives Fail',
    puzzlesPrincipleLabel: 'Core Principle',
    puzzlesSolutionPlanLabel: 'Step-by-Step Solution Breakdown',
    puzzlesRevealPlanBtn: 'Reveal Solution Breakdown',
    puzzlesHidePlanBtn: 'Hide Solution Breakdown',
    puzzlesVariationsTitle: 'All Possible Move Variations (MultiPV)',
    puzzlesVariationsSubtitle: (shown, legalTotal) =>
      `Showing top ${shown} variations of ${legalTotal} legal moves — click any move to preview on the board.`,
    puzzlesVariationsEmpty: 'Click Analyze All Variations to explore every candidate branch with Stockfish 19.',
    puzzlesPreviewingBanner: (san) => `Previewing branch at ${san}`,
    puzzlesReturnToPuzzleBtn: 'Return to Puzzle',
    puzzlesBranchBestTag: 'Best Line',
    puzzlesBranchStrongTag: 'Strong',
    puzzlesBranchAltTag: 'Alternative',
    puzzlesBranchWeakTag: 'Inferior',

    coachModeTactics: 'Tactics Drills',
    coachModePlayAi: 'Play vs Stockfish',
    playAiTitle: 'Chessboard — Play vs Stockfish AI',
    playAiSubtitle: 'Start a full chessboard match and select Beginner, Intermediate, Advanced, or Master strength.',
    playAiDifficultyLabel: 'Stockfish AI Level:',
    playAiLevels: {
      weak: 'Novice',
      beginner: 'Beginner',
      intermediate: 'Intermediate',
      advanced: 'Advanced',
      master: 'Master',
    },
    playAiLevelSubtitles: {
      weak: '500 Elo · Depth 1',
      beginner: '1000 Elo · Depth 4',
      intermediate: '1500 Elo · Depth 7',
      advanced: '2000 Elo · Depth 11',
      master: '2500 Elo · Depth 15',
    },
    playAiSideLabel: 'Your Color:',
    playAiNewBoardBtn: 'New Chessboard',
    playAiUndoBtn: 'Undo',
    coachBestArrowBtn: 'Best Move Arrow',
    playAiYourTurn: (sideName) => `Your turn (${sideName})`,
    playAiThinking: 'Stockfish is thinking...',
    playAiGameOverLabel: 'Game Over',
    playAiPlayAgainBtn: 'Play Again',
    playAiMovesTitle: 'Match Move History',
    playAiEmptyMoves: 'Move any piece on the chessboard to begin playing against Stockfish.',
    playAiCoachTipTitle: 'Live Coach Evaluation',
    playAiHintMessage: (san, from, to) =>
      `Coach Hint: Recommended move is ${san} (${from} → ${to}).`,
    playAiDefaultTip: 'Watch the evaluation bar alongside the board or tap Coach Hint anytime.',
    playAiLastAiMove: (san) => `Stockfish played ${san}.`,

    openingsTitle: 'Interactive Chess Openings Academy',
    openingsSubtitle:
      'Select any chess opening below and step through its main line on the board with written strategic and move-by-move explanations.',
    openingsCategoryAll: 'All Openings',
    openingsCategories: {
      open: 'Open (1.e4 e5)',
      semiOpen: 'Semi-Open (1.e4 ...)',
      closed: 'Closed (1.d4 d5)',
      indian: 'Indian Defenses (1.d4 Nf6)',
      flank: 'Flank (1.c4 / 1.Nf3)',
    },
    openingsSelectLabel: 'Choose an Opening to Learn:',
    openingsCountLabel: (count) => `${count} Openings`,
    openingsResetBtn: 'Start',
    openingsPrevBtn: 'Previous',
    openingsNextBtn: 'Next',
    openingsAutoPlayBtn: 'Auto-Play',
    openingsPauseBtn: 'Pause',
    openingsFlipBtn: 'Flip Board',
    openingsArrowBtn: 'Move Arrow',
    openingsSummaryTitle: 'Strategic Overview',
    openingsWhitePlanLabel: "White's Plan",
    openingsBlackPlanLabel: "Black's Plan",
    openingsMoveExplanationTitle: 'Written Explanation for Current Move',
    openingsStartHint:
      'Starting position ready. Press "Next" or move the piece directly on the board to practice the first move of this opening.',
    openingsCompletedNote:
      'Well done! You completed the main line of this opening. Click any move below to review or pick another opening.',
    openingsExpectedNextLabel: (san) => `Next theoretical move: ${san}`,
    openingsWrongInteractiveMove: (playedSan, expectedSan) =>
      `You played ${playedSan}, while the book move here is ${expectedSan}. Toggle "Move Arrow" or press "Next".`,
    openingsMovesTimelineTitle: 'Opening Move Sequence (click any step)',
    openingsStepCounter: (current, total) => `Step ${current} / ${total}`,

    keyVaultTitle: 'Unforgeable Key Vault & Anti-Reverse Shield',
    keyVaultSubtitle:
      'Ed25519 unforgeable signing keys sealed on the server with AES-256-GCM & HKDF-SHA512, paired with runtime obfuscation and automated periodic rotation.',
    keyVaultAuthClaimTitle: 'First-Run Key Admin Setup',
    keyVaultAuthClaimHint:
      'Set a strong passcode (min 8 chars) to authorize key rotations and schedule changes, or configure KEY_ADMIN_PASSCODE in server secrets.',
    keyVaultAuthLoginTitle: 'Unlock Key Rotation Controls',
    keyVaultAuthLoginHint:
      'Enter your admin passcode to obtain an in-memory Bearer session token (never stored in browser storage).',
    keyVaultPasscodePlaceholder: 'Enter admin passcode...',
    keyVaultClaimBtn: 'Claim & Unlock',
    keyVaultUnlockBtn: 'Unlock Admin',
    keyVaultLockBtn: 'Lock Session',
    keyVaultUnlockedBadge: 'Admin Session Active',
    keyVaultLockedHint: 'Unlock admin access above to rotate keys or adjust periodic rotation intervals.',
    keyVaultActiveEpochTitle: 'Current Active Key Epoch',
    keyVaultKeyIdLabel: 'Key ID (KID)',
    keyVaultAlgorithmLabel: 'Cryptographic Suite',
    keyVaultFingerprintLabel: 'Public Key Fingerprint (SHA-256)',
    keyVaultNextRotationLabel: 'Next Auto-Rotation In',
    keyVaultLineageLabel: 'Unforgeable Chain Proof',
    keyVaultLineageGenesis: 'Genesis Bootstrap Epoch',
    keyVaultLineageSignedBy: (prevKid) => `Cryptographically signed by ${prevKid}`,
    keyVaultRotationControlsTitle: 'Programmatic & Periodic Rotation Policy',
    keyVaultRotateNowBtn: 'Rotate Keys Now',
    keyVaultRotatingBtn: 'Rotating...',
    keyVaultAutoRotateLabel: 'Enable Periodic Auto-Rotation',
    keyVaultIntervalLabel: 'Rotation Interval',
    keyVaultGraceLabel: 'Previous Key Grace Window',
    keyVaultSavePolicyBtn: 'Update Rotation Policy',
    keyVaultPolicySaved: 'Rotation schedule updated successfully.',
    keyVaultTokenLabTitle: 'Unforgeable Signing & Anti-Tamper Lab',
    keyVaultIssueTokenBtn: 'Issue Ed25519 PoP Token',
    keyVaultTamperBtn: 'Simulate Forgery (Alter 1 Byte)',
    keyVaultVerifyBtn: 'Verify Signature',
    keyVaultTokenPlaceholder: 'Issue a signed token or paste one here to test verification...',
    keyVaultVerifiedValid: 'Authentic Signature Verified',
    keyVaultVerifiedInvalid: 'Rejected — Tampered or Expired',
    keyVaultShieldTitle: 'Active Obfuscation & Anti-Reverse-Engineering Layers',
    keyVaultShieldItems: {
      memorySeal: 'Server private keys sealed via AES-256-GCM + volatile XOR split mask with memory wiping on retirement',
      nonExtractable: 'Non-extractable WebCrypto ECDSA P-256 Proof-of-Possession key (extractable=false)',
      obfuscatedShards: 'Protocol constants split into affine + XOR obfuscated shards reconstructed only transiently',
      antiReplay: 'Single-use CSPRNG nonce tracking + strict ±120s timestamp window',
      runtimeIntegrity: 'Native SubtleCrypto integrity verification & debugger timing-anomaly detection',
    },
    keyVaultStatusActive: 'Active',
    keyVaultStatusGrace: 'Grace Window',
    keyVaultStatusRetired: 'Retired & Wiped',
    keyVaultAuditTitle: 'Key Rotation Lineage & Epoch Audit Log',
    boardZoomIn: 'Zoom In',
    boardZoomOut: 'Zoom Out',
    boardZoomReset: 'Reset Zoom',
    bestMoveArrowLegend: 'Green: Best Move',
    alternativeMoveArrowLegend: 'Blue: Alternative Move',
  },

  ru: {
    appTitle: 'Шахматный Анализатор — Stockfish 19 UCI',
    brandName: 'Шахматный Анализатор',
    brandLogoAlt: 'Логотип приложения',
    navVision: 'Доска',
    navBoard: 'Доска и UCI',
    navProfiler: 'Калибровка движка',
    navReference: 'Справка UCI',
    startMonitoring: 'Начать анализ',
    stopMonitoring: 'Остановить',
    heroTitle: 'Цифровая шахматная доска и движок Stockfish 19 UCI',
    heroSubtitleBefore:
      'Анализируйте позиции и дебюты на увеличенной цифровой доске на базе',
    heroSubtitleAfter: 'с мгновенной локальной оценкой и голосовым тренером ИИ.',
    streamStatusLabel: 'Поток:',
    streamActive: '● Активен',
    streamPaused: 'Остановлен',
    depthLabel: 'Глубина',
    clearCache: 'Очистить кэш',
    clearingCache: 'Очистка...',
    clearCacheTooltip:
      'Очистить только временные данные для ускорения работы, не затрагивая Stockfish и системные файлы',
    cacheClearedCount: (count) =>
      `Временные данные очищены (${count}) — Stockfish и системные файлы сохранены`,
    cacheClearedSuccess:
      'Временные данные очищены для ускорения приложения — Stockfish и системные файлы не затронуты',
    offlineBanner: 'Автономный режим — Stockfish работает локально через WebAssembly',

    languageLabel: 'Язык',
    switchLanguageAria: 'Изменить язык интерфейса',

    sourceVirtual: 'Вирт. поток',
    sourceCamera: 'Камера',
    sourceImage: 'Загрузить фото',
    startCapture: 'Начать захват',
    stopCapture: 'Стоп',
    viewOriginal: 'Оригинал + ROI',
    viewGrayscale: 'Ч/Б (Blur)',
    viewCanny: 'Границы Canny',
    viewHeatmap: 'Дельта 8×8',
    scanAiBtn: 'Сканировать (ИИ)',
    scanningAiBtn: 'Сканирование...',
    scanAiTooltip: 'Распознать текущую позицию из выделенной области и синхронизировать доску',
    detectionSoundBtn: 'Звук хода',
    detectionSoundTooltip: 'Включить или отключить звук при распознавании хода',
    calibrateBaselineBtn: 'Калибровка',
    calibrateBaselineTooltip: 'Сохранить текущий кадр как эталон для отслеживания ходов',
    resetRoiBtn: 'Сброс ROI',
    resetRoiTooltip: 'Сбросить четыре угла области доски',
    expandFullRoiBtn: 'Вся доска',
    expandFullRoiTooltip: 'Расширить четыре угла калибровки на всю область доски в кадре',
    widenFrameBtn: 'Расширить рамку',
    widenFrameRestoreBtn: 'Обычный вид',
    captureImageBtn: 'Снять кадр',
    analyzeImageBtn: 'Анализировать',
    analyzingImageBtn: 'Анализ...',
    capturedReadyBadge: 'Кадр снят и готов к анализу',
    roiGuideBefore:
      'Перетащите четыре голубые точки на углы доски 8×8. Если партия уже идёт, нажмите',
    roiGuideAfter: 'для мгновенного распознавания фигур и расчёта лучшего хода.',
    retryBtn: 'Повторить',
    cameraPausedMsg: 'Поток с камеры приостановлен',
    uploadedImageAlt: 'Загруженное изображение доски',
    cornerHandlePrefix: 'Угол',
    cornerLabels: ['Верхний левый', 'Верхний правый', 'Нижний правый', 'Нижний левый'],
    waitingForFrame: 'Ожидание кадра',
    activeDetection: 'Идёт распознавание',
    pausedLabel: 'Пауза',
    manualModeStatus: 'Ручной захват и анализ',
    capturePreviewBestMoveBtn: 'Сделать снимок и найти лучший ход',
    capturingPreviewBestMoveBtn: 'Считывание матрицы и поиск лучшего хода...',
    autoPlacePiecesBtn: 'Авто-расстановка',
    autoPlacePiecesTooltip:
      'Автоматически отправлять снимки доски на внешний API для распознавания и расстановки фигур',
    autoPlaceActiveStatus: 'Автосинхронизация API активна',
    visionApiEndpointBtn: 'URL API снимков',
    visionApiEndpointLabel: 'Конечная точка API для анализа снимков доски:',
    visionApiPlaceholder: 'https://your-server.com/api/v2/vision/scan-board',
    saveEndpointBtn: 'Сохранить URL',
    activeEndpointLabel: 'Активный путь:',
    opponentMoveOnlyBtn: 'Только ход соперника',
    opponentMoveOnlyTooltip:
      'Игнорировать случайные движения и анализировать только ход соперника для ответа UCI',
    yourZoneLabel: 'Ваша сторона (нижняя часть):',
    whiteSideBtn: 'Белые',
    blackFlippedBtn: 'Чёрные (переворот)',
    blackPerspectiveHint: 'Матрица 8×8 программно переворачивается для анализа за чёрных',
    whitePerspectiveHint: 'Нижняя половина за белых · прямой анализ UCI',
    capturedPreviewAlt: 'Снимок распознанной доски',
    capturedPreviewTitle: (time) => `Предпросмотр снимка (${time})`,
    closePreviewAria: 'Закрыть предпросмотр',
    previewBlackFlipped: 'Чёрные (нижняя часть · поворот 180°)',
    previewWhiteBottom: 'Белые (нижняя часть)',
    opponentMoveLabel: 'Ход соперника:',
    generatingUciReply: 'Поиск лучшего ответа по UCI...',
    bestReplyUciLabel: 'Лучший ответ (UCI):',
    applyMoveBtn: 'Применить ход',
    positionReadyLabel: 'Позиция готова на цифровой доске',
    virtualScenarioLabel: 'Сценарий:',
    presetNames: {
      italian: 'Итальянская партия (Giuoco Piano)',
      sicilian: 'Сицилианская защита (Найдорф)',
      queens_gambit: 'Ферзевый гамбит',
    },
    lightingNoiseBtn: 'Шум освещения',
    resetStreamBtn: 'Сбросить поток',
    stepVirtualMoveBtn: (step, total) => `Ход в потоке (${step}/${total})`,

    syncBoardTitle: 'Синхронная доска',
    turnPrefix: 'Ход:',
    toggleTurnTooltip: 'Нажмите, чтобы переключить очередь хода (белые/чёрные)',
    whiteName: 'Белые',
    blackName: 'Чёрные',
    arrowBtn: 'Стрелка',
    arrowTooltip: 'Показать или скрыть стрелку лучшего хода Stockfish',
    flipBtn: 'Перевернуть',
    flipTooltip: 'Перевернуть доску',
    undoBtn: 'Назад',
    undoTooltip: 'Отменить последний ход',
    resetBtn: 'Сброс',
    resetTooltip: 'Сбросить в начальную позицию',
    evalBarAria: (label) => `Шкала оценки Stockfish: ${label}`,
    squareAria: (sq) => `Поле ${sq}`,
    analyzingStockfish: 'Анализ Stockfish...',
    stockfishRecommendation: 'Совет Stockfish:',
    activeFenMatrix: 'Активная матрица FEN',
    editFenTooltip: 'Редактировать или вставить FEN вручную',
    fenPlaceholder: 'Вставьте строку FEN...',
    applyFenBtn: 'Применить FEN',
    invalidFenError: 'Неверный или некорректный формат FEN.',
    clockSourceSystemLabel: 'Шахматные часы (Системное время)',
    clockLowTimeLabel: 'Цейтнот',
    clockTimeOutLabel: 'Время вышло',
    clockStartLabel: 'Старт',
    clockPauseLabel: 'Пауза',
    clockResetLabel: 'Сброс',
    clockSoundOnTooltip: 'Отключить звуковые оповещения',
    clockSoundOffTooltip: 'Включить звуковые оповещения',
    timerBtn: 'Таймер',
    timerTooltip: 'Показать или скрыть необязательный таймер матча',
    bestMoveCardTitle: 'Рекомендуемый лучший ход',
    applySuggestedMoveBtn: 'Сделать ход',
    expectedReplyLabel: 'Ожидаемый ответ:',
    localVisualMatchedSummary: (confidence, turnName, detectedSan) =>
      detectedSan
        ? `Точное визуальное совпадение (${confidence}%) · Ход ${detectedSan} · Очередь: ${turnName}`
        : `Доска синхронизирована локально (${confidence}%) · Очередь: ${turnName}`,
    hybridVisualMatchedSummary: (confidence, turnName, detectedSan) =>
      detectedSan
        ? `Гибридное распознавание (${confidence}%) · Ход ${detectedSan} · Очередь: ${turnName}`
        : `Гибридная синхронизация (${confidence}%) · Очередь: ${turnName}`,

    engineTitle: 'Движок Stockfish 19 UCI',
    depthShort: 'Depth',
    autoEloBtn: 'Авто (Elo)',
    depthSliderLabel: 'Глубина:',
    engineRemoteConnected: 'Внешний API подключён (Stockfish локально)',
    engineOfflineLocal: 'Офлайн · Локальный движок WebAssembly',
    engineLocalAsm: 'Локальный движок Stockfish (JS · локально)',
    engineLocalWasm: 'Локальный Stockfish WebAssembly (работает локально)',
    stockfishWebsiteBtn: 'Сайт Stockfish',
    verifyLocalEngineBtn: 'Проверить локально',
    verifyingLocalEngineBtn: 'Проверка...',
    autoUpdateStockfishBtn: 'Автообновление Stockfish',
    updatingStockfishBtn: 'Обновление...',
    stockfishInstalledBadge: (version, officialTag) =>
      officialTag
        ? `Установлен: v${version} · Офиц.: ${officialTag}`
        : `Версия: v${version}`,
    stockfishUpdateAvailableBadge: (latest) => `Доступно обновление: v${latest}`,
    stockfishUpdateSuccess: (version, filesCount) =>
      `Stockfish обновлён с официального релиза (v${version} · ${filesCount} файлов SHA-512) и перезапущен.`,
    stockfishUpdateFailed: (error) => `Ошибка автообновления: ${error}`,
    stockfishAuthClaimTitle: 'Задайте код доступа (от 8 символов) для защиты обновления движка:',
    stockfishAuthLoginTitle: 'Введите код доступа для подтверждения обновления Stockfish:',
    stockfishAuthPasscodePlaceholder: 'Код доступа...',
    stockfishAuthConfirmBtn: 'Подтвердить',
    localEngineVerifiedOk: (backend, bestMove, latencyMs) =>
      `Проверено локально (${backend}) · тест: ${bestMove} (${latencyMs}мс)`,
    localEngineVerifyFailed: (error) => `Ошибка локальной проверки: ${error}`,
    externalVisionConnectedBadge: 'Внешний API готов для озвучки ИИ и онлайн-игры',
    checkingServer: 'Проверка...',
    checkServer: 'Проверить сервер',
    checkServerTooltip: 'Проверить подключение к внешнему серверу для озвучки ИИ и онлайн-игры',
    hideUrl: 'Скрыть URL',
    externalServerBtn: 'Внешний API сервер',
    serverUrlPlaceholder: 'https://your-server.example.com (необязательно)',
    externalServerIdLabel: 'ID сервера:',
    externalServerIdPlaceholder: 'cvsu-uci-core-v2',
    saveAndConnect: 'Сохранить',
    defaultServerBtn: 'По умолч.',
    serverHelpText:
      'Stockfish всегда работает локально через WebAssembly, а внешний сервер используется для голосовой озвучки ИИ и сетевых партий.',
    evaluationLabel: 'Оценка',
    bestMoveLabel: 'Лучший ход',
    applyBestMoveTooltip: 'Применить этот ход на доске',
    searchSpeedLabel: 'Скорость',
    topLinesTitle: 'Лучшие варианты (MultiPV)',
    applyLineBtn: 'Применить',
    emptyAnalysisHint: 'Сделайте ход на доске для мгновенной оценки позиции.',
    uciLogTitle: 'Журнал протокола UCI',
    voiceCoachTitle: 'Голосовой ИИ-тренер',
    voiceCoachStoppedHint: 'Отключён · Включите при необходимости озвучки',
    autoSpeakBtn: 'Автоозвучка',
    powerOff: 'Выключить',
    powerOn: 'Включить',
    generatingExplanation: 'Формирование стратегического объяснения...',
    voiceCoachEmptyText:
      'Нажмите «Объяснить и озвучить» или включите «Автоозвучка» для голосового комментария хода Stockfish.',
    explainAndSpeakBtn: 'Объяснить и озвучить',
    stopAudioBtn: 'Остановить',
    replayAudioBtn: 'Повторить',
    moveLogTitle: 'Журнал ходов',
    moveCount: (count) => `${count} ход.`,
    emptyMoveLog: 'Ходы ещё не записаны. Передвиньте фигуру на доске.',
    sourceTagVision: 'Stockfish UCI',
    sourceTagVirtual: 'Интерактив',
    sourceTagManual: 'Вручную',

    profilerTitle: 'Калибровка Elo и производительность Stockfish',
    pressureOverBudget: 'Превышение бюджета кадра (возможна задержка)',
    pressureMedium: 'Средняя нагрузка',
    pressureStable: 'Стабильная работа без задержек',
    scanResolutionLabel: 'Разрешение сканирования',
    targetFpsLabel: 'Целевой FPS',
    cannyThresholdLabel: 'Порог Canny',
    motionSensitivityLabel: 'Чувствительность клетки',
    gaussianBlurLabel: 'Фильтр GaussianBlur (5×5) для снижения шума камеры',
    playerEloLabel: 'Рейтинг игрока (Elo)',
    eloSliderAria: 'Ползунок рейтинга Elo',
    eloPresets: [
      { elo: 1000, label: 'Новичок 1000' },
      { elo: 1500, label: 'Средний 1500' },
      { elo: 2000, label: 'Продвин. 2000' },
      { elo: 2500, label: 'Мастер 2500' },
    ],
    autoDepthByEloLabel: 'Автоматически подбирать глубину Stockfish по рейтингу Elo',
    frameTimeVsBudgetLabel: 'Время обработки кадра и бюджет',
    budgetSvgText: (ms) => `Бюджет ${ms}мс`,
    stageCapture: 'Захват',
    stageBlur: 'Blur 5×5',
    stageCanny: 'Canny',
    stageMatrix: 'Матрица 8×8',
    matrixDiffTitle: 'Матрица изменений 8×8',

    archTitle: 'Архитектура системы и эталонный код (Python OpenCV + Stockfish UCI)',
    copyPythonBtn: 'Копировать Python',
    copiedBtn: 'Скопировано',
    archStep1Title: '01. Захват кадров и предобработка',
    archStep1DescBefore: 'Кадры переводятся в оттенки серого, затем сглаживаются фильтром ',
    archStep1DescMid: ' для подавления шума перед выделением контуров ',
    archStep1DescAfter: '.',
    archStep2Title: '02. Сопоставление матрицы 8×8 с легальными ходами',
    archStep2DescBefore:
      'Область интереса (ROI) делится на 64 клетки для измерения разницы яркости и сверки с ',
    archStep2DescAfter: '.',
    archStep3Title: '03. Компромисс ресурсов и задержки',
    archStep3DescBefore: 'Увеличение разрешения с ',
    archStep3DescMid1: ' до ',
    archStep3DescMid2:
      ' повышает число пикселей почти в 10 раз, нагружая бюджет кадра при высоком FPS свыше порога ',
    archStep3DescAfter: ' мс.',
    pythonSnippet: `import cv2
import numpy as np
import mss
import chess
import chess.engine

engine = chess.engine.SimpleEngine.from_uci("stockfish_path")
board = chess.Board()

def detect_move_from_frame(frame):
    gray = cv2.cvtColor(frame, cv2.COLOR_BGR2GRAY)
    blurred = cv2.GaussianBlur(gray, (5, 5), 0)
    edges = cv2.Canny(blurred, 50, 150)
    # Извлечение матрицы 8x8 и сравнение кадров для определения хода
    return "e2e4"

def analyze_and_explain(uci_move):
    move = chess.Move.from_uci(uci_move)
    if move in board.legal_moves:
        board.push(move)
        info = engine.analyse(board, chess.engine.Limit(depth=15))
        print(f"Ход: {uci_move} | Лучший: {info['pv'][0]} | Оценка: {info['score'].white()}")`,

    emptyServerResponse: (fallback, status) => `${fallback} (пустой ответ сервера: ${status})`,
    cloudFeatureRequiresServer:
      'Эта облачная функция требует подключения к серверу, но Stockfish работает локально офлайн.',
    invalidServerJson: (status) =>
      `Сервер вернул некорректный ответ (не JSON). Проверьте запуск сервера (${status}).`,
    voiceCloudRequired:
      'Голосовые комментарии ИИ требуют подключения к серверу, а движок Stockfish WebAssembly работает офлайн.',
    voiceExplainFailed: 'Не удалось создать объяснение позиции.',
    voiceGenericError: 'Произошла ошибка при озвучивании анализа.',
    stockfishAnalyzeFailed: 'Ошибка анализа Stockfish.',
    stockfishStartFailed: 'Не удалось запустить движок Stockfish.',
    cameraUnsupported: 'Функция недоступна.',
    cameraDenied: 'Функция недоступна.',
    cameraNotFound: 'Функция недоступна.',
    cameraInUse: 'Функция недоступна.',
    cameraAccessFailed: 'Функция недоступна.',
    detectedMoveStatus: (san, uci, confidence) => `Ход: ${san} (${uci}) · ${confidence}%`,
    noActiveFrameError: 'Нет активной позиции.',
    roiCaptureError: 'Не удалось прочитать позицию.',
    aiScanCloudRequired: 'Требуется подключение к серверу.',
    aiScanReadFailed: 'Не удалось распознать позицию на доске.',
    illegalBoardPosition: 'Позиция не прошла проверку правил шахмат.',
    perspectiveBlackFlipped: 'Чёрные',
    perspectiveWhiteBottom: 'Белые',
    scanReadSummary: (perspective, opponentSan, turnName) =>
      `${perspective}${opponentSan ? ` · ${opponentSan}` : ''} · Ход: ${turnName}`,
    aiScanGenericFailed: 'Не удалось обновить позицию.',
    baselineCalibratedStatus: 'Позиция обновлена',

    tabAnalyzer: 'Доска и анализ',
    tabCoach: 'Тренер',
    tabPuzzles: 'Задачи',
    tabTraps: 'Ловушки',
    tabTactics: 'Тактика',
    tabBestMove: 'Лучший ход',
    tabKeyVault: 'Крипто-ключи',

    coachTitle: 'Интерактивный тактический тренер',
    coachSubtitle: 'Тренируйте вилки, связки, вскрытые нападения, мат в 1 ход и мат по последней горизонтали с оценкой Stockfish.',
    coachAllTactics: 'Все',
    coachTactics: {
      fork: 'Вилка',
      pin: 'Связка',
      discovered: 'Вскрытое нападение',
      mateIn1: 'Мат в 1 ход',
      backRank: 'Мат по 8-й линии',
    },
    coachHintBtn: 'Подсказка тренера',
    coachPlayBestBtn: 'Сыграть лучший ход',
    coachResetBtn: 'Сбросить позицию',
    coachFlipBtn: 'Перевернуть доску',
    coachGoalLabel: 'Цель упражнения:',
    coachFeedbackTitle: 'Разбор и оценка тренера',
    coachEvalTitle: 'Оценка позиции Stockfish',
    coachStatusReady: 'Выберите фигуру и выполните нужный тактический приём.',
    coachStatusCorrect: 'Точный тактический удар!',
    coachStatusWrong: 'Неточный ход — попробуйте ещё раз или возьмите подсказку.',
    coachStatusSolvedByCoach: 'Лучший ход показан тренером',
    coachPlayedMoveLabel: (san) => `Ваш ход: ${san}`,
    coachBetterMoveLabel: (san) => `Лучший ход: ${san}`,
    coachNextDrillBtn: 'Следующее задание',
    coachDrillProgress: (index, total) => `Задание ${index} / ${total}`,
    coachAnalyzingEval: 'Локальная оценка позиции...',
    coachStockfishBestLabel: 'Выбор Stockfish:',
    coachWrongEvalNote: (playedSan, bestSan, evalAfter) =>
      `Вы сыграли ${playedSan} (оценка: ${evalAfter}), тогда как ${bestSan} немедленно решает задачу с решающим преимуществом.`,

    puzzlesTitle: 'Энциклопедия шахматных задач (12 000 задач)',
    puzzlesSubtitle: 'Полный тактический и стратегический тренажёр с Stockfish 19 NNUE, подробным разбором и всеми вариантами ходов.',
    puzzlesSolvedCountLabel: (solved, total) => `Решено: ${solved} / ${total}`,
    puzzlesSolvedBadge: 'Решено',
    puzzlesDifficultyAll: 'Все (12 000)',
    puzzlesThemeAll: 'Все темы',
    puzzlesDifficultyLabels: {
      beginner: 'Новичок',
      intermediate: 'Средний',
      advanced: 'Продвинутый',
    },
    puzzlesThemeLabels: {
      mateIn1: 'Мат в 1 ход',
      backRank: 'Мат по последней линии',
      fork: 'Вилка',
      pin: 'Связка',
      discovered: 'Вскрытое нападение',
      skewer: 'Сквозной удар',
      sacrifice: 'Жертва',
      mateIn2: 'Мат в 2 хода',
      deflection: 'Отвлечение',
    },
    puzzlesPrevBtn: 'Назад',
    puzzlesNextBtn: 'Вперёд',
    puzzlesRandomBtn: 'Случайная задача',
    puzzlesJumpPlaceholder: '1 - 12000',
    puzzlesJumpBtn: 'Перейти',
    puzzlesHintBtn: 'Подсказка',
    puzzlesResetBtn: 'Сброс',
    puzzlesFlipBtn: 'Перевернуть',
    puzzlesNumberLabel: (id, total) => `Задача #${id} из ${total}`,
    puzzlesRatingLabel: (rating) => `Рейтинг ${rating}`,
    puzzlesTurnWhite: 'Ход белых — найдите лучший ход',
    puzzlesTurnBlack: 'Ход чёрных — найдите лучший ход',
    puzzlesStatusPrompt: 'Сделайте ход на доске, чтобы решить задачу.',
    puzzlesStatusOpponentReply: 'Ответ соперника...',
    puzzlesStatusCorrectContinue: 'Отлично! Найдите следующий ход.',
    puzzlesStatusSolved: 'Браво! Задача решена и сохранена.',
    puzzlesStatusWrong: 'Не лучший ход — попробуйте снова или нажмите «Подсказка».',
    puzzlesHintActiveLabel: (from, to) => `Подсказка: ${from} → ${to}`,
    puzzlesEngineTitle: 'Расширенный движок Stockfish 19',
    puzzlesEngineProfileFull: 'Stockfish 19 Full (NNUE)',
    puzzlesEngineProfileLite: 'Stockfish 19 Быстрый (WASM)',
    puzzlesEngineAnalyzeBtn: 'Анализ всех вариантов',
    puzzlesEngineAnalyzing: 'Расчёт вариантов...',
    puzzlesEngineDepthLabel: 'Глубина:',
    puzzlesEngineLinesLabel: 'Линии:',
    puzzlesEngineArrowBtn: 'Лучший ход',
    puzzlesExplanationTitle: 'Подробный стратегический и тактический разбор',
    puzzlesStrategicIdeaLabel: 'Стратегическая идея',
    puzzlesCounterplayLabel: 'Почему проигрывают альтернативы',
    puzzlesPrincipleLabel: 'Ключевой принцип',
    puzzlesSolutionPlanLabel: 'Пошаговый план решения',
    puzzlesRevealPlanBtn: 'Показать пошаговый разбор',
    puzzlesHidePlanBtn: 'Скрыть разбор решения',
    puzzlesVariationsTitle: 'Все возможные варианты ходов (MultiPV)',
    puzzlesVariationsSubtitle: (shown, legalTotal) =>
      `Показано ${shown} лучших линий из ${legalTotal} легальных ходов — нажмите любой ход для просмотра.`,
    puzzlesVariationsEmpty: 'Нажмите «Анализ всех вариантов» для расчёта всех веток в Stockfish 19.',
    puzzlesPreviewingBanner: (san) => `Просмотр варианта на ходе ${san}`,
    puzzlesReturnToPuzzleBtn: 'Вернуться к задаче',
    puzzlesBranchBestTag: 'Лучший ход',
    puzzlesBranchStrongTag: 'Сильно',
    puzzlesBranchAltTag: 'Альтернатива',
    puzzlesBranchWeakTag: 'Слабее',

    coachModeTactics: 'Тактические задания',
    coachModePlayAi: 'Игра с Stockfish',
    playAiTitle: 'Шахматная доска — Игра против ИИ Stockfish',
    playAiSubtitle: 'Создайте полноценную доску и выберите уровень: Новичок, Средний, Продвинутый или Мастер.',
    playAiDifficultyLabel: 'Уровень ИИ Stockfish:',
    playAiLevels: {
      weak: 'Слабый',
      beginner: 'Новичок',
      intermediate: 'Средний',
      advanced: 'Продвинутый',
      master: 'Мастер',
    },
    playAiLevelSubtitles: {
      weak: '500 Elo · Глуб. 1',
      beginner: '1000 Elo · Глуб. 4',
      intermediate: '1500 Elo · Глуб. 7',
      advanced: '2000 Elo · Глуб. 11',
      master: '2500 Elo · Глуб. 15',
    },
    playAiSideLabel: 'Ваш цвет:',
    playAiNewBoardBtn: 'Новая доска',
    playAiUndoBtn: 'Назад',
    coachBestArrowBtn: 'Стрелка лучшего хода',
    playAiYourTurn: (sideName) => `Ваш ход (${sideName})`,
    playAiThinking: 'Stockfish думает...',
    playAiGameOverLabel: 'Партия завершена',
    playAiPlayAgainBtn: 'Сыграть снова',
    playAiMovesTitle: 'История ходов партии',
    playAiEmptyMoves: 'Сделайте ход любой фигурой на доске, чтобы начать партию против Stockfish.',
    playAiCoachTipTitle: 'Подсказка и оценка тренера',
    playAiHintMessage: (san, from, to) =>
      `Подсказка тренера: лучший ход ${san} (${from} → ${to}).`,
    playAiDefaultTip: 'Следите за шкалой оценки у края доски или нажмите «Подсказка тренера».',
    playAiLastAiMove: (san) => `Stockfish сыграл ${san}.`,

    openingsTitle: 'Интерактивный справочник шахматных дебютов',
    openingsSubtitle:
      'Выберите любой дебют и изучайте его ходы на доске с подробным текстовым объяснением каждого шага.',
    openingsCategoryAll: 'Все дебюты',
    openingsCategories: {
      open: 'Открытые (1.e4 e5)',
      semiOpen: 'Полуоткрытые (1.e4 ...)',
      closed: 'Закрытые (1.d4 d5)',
      indian: 'Индийские защиты (1.d4 Nf6)',
      flank: 'Фланговые (1.c4 / 1.Nf3)',
    },
    openingsSelectLabel: 'Выберите дебют для изучения:',
    openingsCountLabel: (count) => `${count} деб.`,
    openingsResetBtn: 'В начало',
    openingsPrevBtn: 'Назад',
    openingsNextBtn: 'Вперёд',
    openingsAutoPlayBtn: 'Автопоказ',
    openingsPauseBtn: 'Пауза',
    openingsFlipBtn: 'Перевернуть',
    openingsArrowBtn: 'Стрелка хода',
    openingsSummaryTitle: 'Стратегическая идея дебюта',
    openingsWhitePlanLabel: 'План белых',
    openingsBlackPlanLabel: 'План чёрных',
    openingsMoveExplanationTitle: 'Письменное объяснение текущего хода',
    openingsStartHint:
      'Начальная позиция готова. Нажмите «Вперёд» или сделайте первый ход на доске вручную.',
    openingsCompletedNote:
      'Отлично! Основная линия дебюта изучена. Выберите любой ход ниже или другой дебют.',
    openingsExpectedNextLabel: (san) => `Следующий ход по теории: ${san}`,
    openingsWrongInteractiveMove: (playedSan, expectedSan) =>
      `Вы сыграли ${playedSan}, но в этом дебюте теоретический ход — ${expectedSan}.`,
    openingsMovesTimelineTitle: 'Последовательность ходов дебюта',
    openingsStepCounter: (current, total) => `Ход ${current} из ${total}`,

    keyVaultTitle: 'Защищённая система криптографических ключей',
    keyVaultSubtitle:
      'Неподделываемые ключи Ed25519 на сервере с шифрованием памяти AES-256-GCM и HKDF-SHA512, обфускацией и автоматической периодической ротацией.',
    keyVaultAuthClaimTitle: 'Первичная настройка пароля администратора',
    keyVaultAuthClaimHint:
      'Задайте надёжный пароль (от 8 символов) для управления ротацией или укажите KEY_ADMIN_PASSCODE в переменных сервера.',
    keyVaultAuthLoginTitle: 'Разблокировка управления ключами',
    keyVaultAuthLoginHint:
      'Введите пароль администратора для получения токена сессии только в оперативной памяти.',
    keyVaultPasscodePlaceholder: 'Введите пароль администратора...',
    keyVaultClaimBtn: 'Установить и войти',
    keyVaultUnlockBtn: 'Войти',
    keyVaultLockBtn: 'Заблокировать',
    keyVaultUnlockedBadge: 'Доступ открыт',
    keyVaultLockedHint: 'Войдите выше, чтобы вращать ключи вручную или менять интервал ротации.',
    keyVaultActiveEpochTitle: 'Текущая активная эпоха ключа',
    keyVaultKeyIdLabel: 'Идентификатор ключа (KID)',
    keyVaultAlgorithmLabel: 'Криптографический стек',
    keyVaultFingerprintLabel: 'Отпечаток открытого ключа (SHA-256)',
    keyVaultNextRotationLabel: 'Следующая авторотация через',
    keyVaultLineageLabel: 'Цепочка подписи ротации',
    keyVaultLineageGenesis: 'Начальная эпоха (Genesis)',
    keyVaultLineageSignedBy: (prevKid) => `Подписано предыдущим ключом ${prevKid}`,
    keyVaultRotationControlsTitle: 'Политика периодической ротации ключей',
    keyVaultRotateNowBtn: 'Сменить ключи сейчас',
    keyVaultRotatingBtn: 'Ротация...',
    keyVaultAutoRotateLabel: 'Включить авторотацию по расписанию',
    keyVaultIntervalLabel: 'Интервал смены ключа',
    keyVaultGraceLabel: 'Окно совместимости старого ключа',
    keyVaultSavePolicyBtn: 'Сохранить расписание',
    keyVaultPolicySaved: 'Расписание ротации обновлено.',
    keyVaultTokenLabTitle: 'Лаборатория подписей и защиты от подделки',
    keyVaultIssueTokenBtn: 'Выпустить Ed25519 токен',
    keyVaultTamperBtn: 'Имитация подделки (1 байт)',
    keyVaultVerifyBtn: 'Проверить подпись',
    keyVaultTokenPlaceholder: 'Выпустите токен или вставьте сюда для проверки...',
    keyVaultVerifiedValid: 'Подлинная подпись подтверждена',
    keyVaultVerifiedInvalid: 'Отклонено — подделка или истёк срок',
    keyVaultShieldTitle: 'Механизмы обфускации и защиты от реверс-инжиниринга',
    keyVaultShieldItems: {
      memorySeal: 'Закрытые ключи на сервере запечатаны AES-256-GCM + XOR-маской с занулением буферов при выводе',
      nonExtractable: 'Неизвлекаемый ключ WebCrypto ECDSA P-256 (extractable=false)',
      obfuscatedShards: 'Константы протокола скрыты в аффинно-XOR фрагментах и собираются лишь в момент подписи',
      antiReplay: 'Одноразовые крипто-nonce + жёсткое окно времени ±120 сек',
      runtimeIntegrity: 'Проверка целостности нативного SubtleCrypto и контроль задержек отладчика',
    },
    keyVaultStatusActive: 'Активен',
    keyVaultStatusGrace: 'Переходный период',
    keyVaultStatusRetired: 'Уничтожен',
    keyVaultAuditTitle: 'Журнал эпох и цепочка ротации ключей',
    boardZoomIn: 'Увеличить',
    boardZoomOut: 'Уменьшить',
    boardZoomReset: 'Сброс масштаба',
    bestMoveArrowLegend: 'Зелёная: лучший ход',
    alternativeMoveArrowLegend: 'Синяя: альтернативный ход',
  },

  zh: {
    appTitle: '智能国际象棋分析器 — Stockfish 19 UCI 引擎',
    brandName: '智能象棋分析',
    brandLogoAlt: '智能象棋分析徽标',
    navVision: '数字棋盘',
    navBoard: '棋盘与 UCI',
    navProfiler: '引擎等级校准',
    navReference: 'UCI 协议',
    startMonitoring: '开始分析',
    stopMonitoring: '停止分析',
    heroTitle: '大尺寸同步棋盘与 Stockfish 19 UCI 引擎',
    heroSubtitleBefore: '在扩展的数字棋盘上即时分析着法、变例与开局，由本地',
    heroSubtitleAfter: '引擎提供多线路评估与 AI 语音讲解。',
    streamStatusLabel: '视频流:',
    streamActive: '● 检测中',
    streamPaused: '已暂停',
    depthLabel: '深度',
    clearCache: '清除缓存',
    clearingCache: '清除中...',
    clearCacheTooltip: '仅清理临时数据以加速应用，绝不删除或改动 Stockfish 库及核心系统文件',
    cacheClearedCount: (count) => `已清理临时数据 (${count}) — Stockfish 与系统核心文件已完整保留`,
    cacheClearedSuccess: '已清理临时数据以提升速度，Stockfish 与系统核心文件未受影响',
    offlineBanner: '离线模式 — Stockfish 正在本地通过 WebAssembly 运行',

    languageLabel: '语言',
    switchLanguageAria: '切换界面语言',

    sourceVirtual: '交互流',
    sourceCamera: '摄像头',
    sourceImage: '上传图片',
    startCapture: '开始捕捉',
    stopCapture: '停止捕捉',
    viewOriginal: '原画面 + ROI',
    viewGrayscale: '灰度 (Blur)',
    viewCanny: 'Canny 边缘',
    viewHeatmap: '8×8 格差热力图',
    scanAiBtn: 'AI 识别局面',
    scanningAiBtn: '识别中...',
    scanAiTooltip: '从选定区域读取当前棋子布局并立即同步数字棋盘',
    detectionSoundBtn: '落子音效',
    detectionSoundTooltip: '开启或静音棋子移动检测提示音',
    calibrateBaselineBtn: '校准基准帧',
    calibrateBaselineTooltip: '保存当前帧作为后续检测走法的基准',
    resetRoiBtn: '重置 ROI',
    resetRoiTooltip: '重置棋盘四个角点',
    expandFullRoiBtn: '覆盖全棋盘',
    expandFullRoiTooltip: '将四个校准角点扩展至覆盖画面中的整个棋盘区域',
    widenFrameBtn: '扩展检测框',
    widenFrameRestoreBtn: '恢复尺寸',
    captureImageBtn: '截取画面',
    analyzeImageBtn: '分析图像',
    analyzingImageBtn: '分析中...',
    capturedReadyBadge: '画面已截取，可立即分析',
    roiGuideBefore: '将四个青色控制点拖到 8×8 棋盘四角。若对局已在进行中，请点击',
    roiGuideAfter: '立即识别棋子并计算最佳着法。',
    retryBtn: '重试',
    cameraPausedMsg: '摄像头画面当前已暂停',
    uploadedImageAlt: '已上传的棋盘图片',
    cornerHandlePrefix: '角点控制',
    cornerLabels: ['左上', '右上', '右下', '左下'],
    waitingForFrame: '等待画面帧',
    activeDetection: '实时识别中',
    pausedLabel: '已暂停',
    manualModeStatus: '仅手动截图与分析',
    capturePreviewBestMoveBtn: '抓拍预览并提取最佳着法',
    capturingPreviewBestMoveBtn: '正在抓取矩阵并计算最佳着法...',
    autoPlacePiecesBtn: '自动放置棋子',
    autoPlacePiecesTooltip:
      '自动将棋盘截图发送到外部 API 端点进行识别，并自动同步棋子到数字棋盘',
    autoPlaceActiveStatus: 'API 自动摆棋同步中',
    visionApiEndpointBtn: '截图 API 端点',
    visionApiEndpointLabel: '棋盘截图识别外部 API 端点：',
    visionApiPlaceholder: 'https://your-server.com/api/v2/vision/scan-board',
    saveEndpointBtn: '保存接口',
    activeEndpointLabel: '当前接口:',
    opponentMoveOnlyBtn: '仅限对手走法',
    opponentMoveOnlyTooltip: '忽略杂乱动作，仅分析对手走法以通过 UCI 生成最佳应对',
    yourZoneLabel: '己方区域（下半部分）：',
    whiteSideBtn: '白方',
    blackFlippedBtn: '黑方（翻转矩阵）',
    blackPerspectiveHint: '系统会自动翻转 8×8 矩阵以从黑方视角分析局面',
    whitePerspectiveHint: '下半部分为白方 · 通过 UCI 直接分析',
    capturedPreviewAlt: '已抓拍的棋盘预览图',
    capturedPreviewTitle: (time) => `抓拍预览 (${time})`,
    closePreviewAria: '关闭预览',
    previewBlackFlipped: '黑方（下半部分 · 旋转 180°）',
    previewWhiteBottom: '白方（下半部分）',
    opponentMoveLabel: '对手着法:',
    generatingUciReply: '正在通过 UCI 计算最佳应对...',
    bestReplyUciLabel: '最佳应对 (UCI):',
    applyMoveBtn: '应用此着法',
    positionReadyLabel: '局面已在数字棋盘上就绪',
    virtualScenarioLabel: '演示开局:',
    presetNames: {
      italian: '意大利开局 (Giuoco Piano)',
      sicilian: '西西里防御 (纳道夫)',
      queens_gambit: '后翼弃兵 (Queen’s Gambit)',
    },
    lightingNoiseBtn: '模拟光照噪点',
    resetStreamBtn: '重置演示流',
    stepVirtualMoveBtn: (step, total) => `推进演示着法 (${step}/${total})`,

    syncBoardTitle: '同步数字棋盘',
    turnPrefix: '轮到:',
    toggleTurnTooltip: '点击切换当前行棋方（白方/黑方）',
    whiteName: '白方',
    blackName: '黑方',
    arrowBtn: '箭头',
    arrowTooltip: '显示或隐藏 Stockfish 最佳着法箭头',
    flipBtn: '翻转',
    flipTooltip: '翻转棋盘视角',
    undoBtn: '悔棋',
    undoTooltip: '撤销上一步',
    resetBtn: '重置',
    resetTooltip: '恢复初始开局局面',
    evalBarAria: (label) => `Stockfish 评估条: ${label}`,
    squareAria: (sq) => `棋格 ${sq}`,
    analyzingStockfish: 'Stockfish 正在分析...',
    stockfishRecommendation: 'Stockfish 推荐:',
    activeFenMatrix: '当前 FEN 矩阵',
    editFenTooltip: '手动编辑或粘贴 FEN 字符串',
    fenPlaceholder: '在此粘贴 FEN...',
    applyFenBtn: '应用 FEN',
    invalidFenError: '无效或不合法的 FEN 格式。',
    clockSourceSystemLabel: '棋钟（系统时间）',
    clockLowTimeLabel: '时间紧迫',
    clockTimeOutLabel: '超时',
    clockStartLabel: '开始',
    clockPauseLabel: '暂停',
    clockResetLabel: '重置',
    clockSoundOnTooltip: '静音低时间提醒',
    clockSoundOffTooltip: '开启低时间提醒',
    timerBtn: '计时器',
    timerTooltip: '显示或隐藏可选对局计时器',
    bestMoveCardTitle: '推荐最佳着法',
    applySuggestedMoveBtn: '走这一步',
    expectedReplyLabel: '预计应对:',
    localVisualMatchedSummary: (confidence, turnName, detectedSan) =>
      detectedSan
        ? `本地视觉精确匹配 (${confidence}%) · 着法 ${detectedSan} · 轮到 ${turnName}`
        : `本地视觉棋盘同步 (${confidence}%) · 轮到 ${turnName}`,
    hybridVisualMatchedSummary: (confidence, turnName, detectedSan) =>
      detectedSan
        ? `混合视觉匹配 (${confidence}%) · 着法 ${detectedSan} · 轮到 ${turnName}`
        : `混合视觉已校准 (${confidence}%) · 轮到 ${turnName}`,

    engineTitle: 'Stockfish 19 UCI 引擎',
    depthShort: 'Depth',
    autoEloBtn: '自动 (Elo)',
    depthSliderLabel: '深度:',
    engineRemoteConnected: '外部 API 已连接（Stockfish 本地运行）',
    engineOfflineLocal: '离线模式 · 本地 WebAssembly 引擎',
    engineLocalAsm: '本地 Stockfish 引擎 (JS · 本地运行)',
    engineLocalWasm: '本地 Stockfish WebAssembly (本地运行)',
    stockfishWebsiteBtn: 'Stockfish 官网',
    verifyLocalEngineBtn: '验证本地引擎',
    verifyingLocalEngineBtn: '验证中...',
    autoUpdateStockfishBtn: '自动更新 Stockfish',
    updatingStockfishBtn: '正在更新...',
    stockfishInstalledBadge: (version, officialTag) =>
      officialTag
        ? `当前: v${version} · 官方: ${officialTag}`
        : `已安装: v${version}`,
    stockfishUpdateAvailableBadge: (latest) => `有官方新版本: v${latest}`,
    stockfishUpdateSuccess: (version, filesCount) =>
      `已从官方源更新 Stockfish（v${version} · ${filesCount} 个 SHA-512 校验文件）并重新加载。`,
    stockfishUpdateFailed: (error) => `自动更新失败: ${error}`,
    stockfishAuthClaimTitle: '设置管理员口令（至少8位）以授权更新引擎文件：',
    stockfishAuthLoginTitle: '输入管理员口令以确认自动更新 Stockfish：',
    stockfishAuthPasscodePlaceholder: '管理员口令...',
    stockfishAuthConfirmBtn: '验证并更新',
    localEngineVerifiedOk: (backend, bestMove, latencyMs) =>
      `本地验证通过 (${backend}) · 测试着法: ${bestMove} (${latencyMs}ms)`,
    localEngineVerifyFailed: (error) => `本地验证失败: ${error}`,
    externalVisionConnectedBadge: '外部 API 已就绪，可用于语音讲解与在线对弈',
    checkingServer: '检测中...',
    checkServer: '检测服务器',
    checkServerTooltip: '检测用于 AI 语音与在线对弈的外部服务器连接',
    hideUrl: '隐藏地址',
    externalServerBtn: '外部 API 服务器',
    serverUrlPlaceholder: 'https://your-server.example.com (可选)',
    externalServerIdLabel: '服务器 ID：',
    externalServerIdPlaceholder: 'cvsu-uci-core-v2',
    saveAndConnect: '保存并连接',
    defaultServerBtn: '默认',
    serverHelpText:
      'Stockfish 始终在浏览器和应用内通过 WebAssembly 本地运行；可选语音讲解与在线对战将连接上方配置的外部服务器。',
    evaluationLabel: '局面评估',
    bestMoveLabel: '最佳着法',
    applyBestMoveTooltip: '在棋盘上走这一步',
    searchSpeedLabel: '搜索速度',
    topLinesTitle: '候选变化 (MultiPV)',
    applyLineBtn: '走此步',
    emptyAnalysisHint: '在棋盘上移动棋子以评估当前局面。',
    uciLogTitle: '原始 UCI 协议日志',
    voiceCoachTitle: 'AI 语音教练',
    voiceCoachStoppedHint: '当前已关闭 · 需要语音讲解时开启',
    autoSpeakBtn: '自动播报',
    powerOff: '关闭',
    powerOn: '开启',
    generatingExplanation: '正在生成战术局势分析...',
    voiceCoachEmptyText: '点击“立即讲解并播报”或开启“自动播报”，由大语言模型解析 Stockfish 决策并语音朗读。',
    explainAndSpeakBtn: '立即讲解并播报',
    stopAudioBtn: '停止播放',
    replayAudioBtn: '重新播放',
    moveLogTitle: '着法记录',
    moveCount: (count) => `${count} 步`,
    emptyMoveLog: '暂无着法记录。请在棋盘上移动棋子。',
    sourceTagVision: 'UCI 引擎',
    sourceTagVirtual: '交互',
    sourceTagManual: '手动',

    profilerTitle: 'Stockfish 等级分校准与引擎性能',
    pressureOverBudget: '超出帧预算（可能延迟）',
    pressureMedium: '中等处理负载',
    pressureStable: '性能稳定无延迟',
    scanResolutionLabel: '扫描分辨率 (Scan Resolution)',
    targetFpsLabel: '目标帧率 (Target FPS)',
    cannyThresholdLabel: 'Canny 边缘阈值',
    motionSensitivityLabel: '格区变化灵敏度',
    gaussianBlurLabel: '启用 GaussianBlur (5×5) 降低摄像头噪点',
    playerEloLabel: '棋手等级分 (Elo)',
    eloSliderAria: '棋手 Elo 等级分滑块',
    eloPresets: [
      { elo: 1000, label: '入门 1000' },
      { elo: 1500, label: '中级 1500' },
      { elo: 2000, label: '高级 2000' },
      { elo: 2500, label: '大师 2500' },
    ],
    autoDepthByEloLabel: '根据棋手等级分自动映射 Stockfish 搜索深度',
    frameTimeVsBudgetLabel: '实际帧处理耗时 vs 帧预算',
    budgetSvgText: (ms) => `预算 ${ms}ms`,
    stageCapture: '采集',
    stageBlur: 'Blur 5×5',
    stageCanny: 'Canny',
    stageMatrix: '8×8 矩阵',
    matrixDiffTitle: '8×8 差值矩阵',

    archTitle: '系统架构与代码参考 (Python OpenCV + Stockfish UCI)',
    copyPythonBtn: '复制 Python 代码',
    copiedBtn: '已复制',
    archStep1Title: '01. 帧捕捉与预处理',
    archStep1DescBefore: '捕捉到的图像转为灰度图后，使用 ',
    archStep1DescMid: ' 平滑传感器噪点，再通过 ',
    archStep1DescAfter: ' 提取棋盘边缘。',
    archStep2Title: '02. 8×8 矩阵与合法着法匹配',
    archStep2DescBefore: '将兴趣区域 (ROI) 划分为 64 个方格，计算相邻帧亮度差并与 ',
    archStep2DescAfter: ' 合法着法匹配。',
    archStep3Title: '03. 资源消耗与延迟权衡',
    archStep3DescBefore: '将扫描分辨率从 ',
    archStep3DescMid1: ' 提高到 ',
    archStep3DescMid2: ' 会使像素数量增加近 10 倍；在高帧率下若处理耗时超过 ',
    archStep3DescAfter: ' 毫秒，将超出每帧预算。',
    pythonSnippet: `import cv2
import numpy as np
import mss
import chess
import chess.engine

engine = chess.engine.SimpleEngine.from_uci("stockfish_path")
board = chess.Board()

def detect_move_from_frame(frame):
    gray = cv2.cvtColor(frame, cv2.COLOR_BGR2GRAY)
    blurred = cv2.GaussianBlur(gray, (5, 5), 0)
    edges = cv2.Canny(blurred, 50, 150)
    # 提取 8x8 矩阵并对比前后帧以检测走法
    return "e2e4"

def analyze_and_explain(uci_move):
    move = chess.Move.from_uci(uci_move)
    if move in board.legal_moves:
        board.push(move)
        info = engine.analyse(board, chess.engine.Limit(depth=15))
        print(f"走法: {uci_move} | 最佳应对: {info['pv'][0]} | 评估: {info['score'].white()}")`,

    emptyServerResponse: (fallback, status) => `${fallback} (服务器响应为空: ${status})`,
    cloudFeatureRequiresServer:
      '此云端 AI 功能需要连接服务器，而 Stockfish 可在本地完全离线运行。',
    invalidServerJson: (status) => `服务器返回格式无效（非 JSON），请检查服务器状态 (${status})。`,
    voiceCloudRequired:
      '云端 AI 语音讲解需要连接服务器，Stockfish WebAssembly 引擎可在无网络下本地运行。',
    voiceExplainFailed: '生成战术解析失败。',
    voiceGenericError: '语音讲解过程中发生错误。',
    stockfishAnalyzeFailed: 'Stockfish 分析失败。',
    stockfishStartFailed: '无法启动 Stockfish 引擎。',
    cameraUnsupported: '该功能不可用。',
    cameraDenied: '该功能不可用。',
    cameraNotFound: '该功能不可用。',
    cameraInUse: '该功能不可用。',
    cameraAccessFailed: '该功能不可用。',
    detectedMoveStatus: (san, uci, confidence) => `着法: ${san} (${uci}) · ${confidence}%`,
    noActiveFrameError: '当前没有活动棋局局面。',
    roiCaptureError: '无法读取棋局局面。',
    aiScanCloudRequired: '此功能需要连接服务器。',
    aiScanReadFailed: '无法读取棋盘局面。',
    illegalBoardPosition: '局面未通过国际象棋规则合法性校验。',
    perspectiveBlackFlipped: '黑方（翻转）',
    perspectiveWhiteBottom: '白方',
    scanReadSummary: (perspective, opponentSan, turnName) =>
      `${perspective}${opponentSan ? ` · ${opponentSan}` : ''} · 轮到: ${turnName}`,
    aiScanGenericFailed: '更新局面失败。',
    baselineCalibratedStatus: '局面已更新',

    tabAnalyzer: '棋盘与分析',
    tabCoach: '战术教练',
    tabPuzzles: '谜题训练',
    tabTraps: '战术陷阱',
    tabTactics: '战术训练',
    tabBestMove: '最佳着法',
    tabKeyVault: '密钥保险库',

    coachTitle: '交互式战术教练',
    coachSubtitle: '专项训练捉双、牵制、闪击、一步杀与底线杀，实时结合 Stockfish 局面评估。',
    coachAllTactics: '全部',
    coachTactics: {
      fork: '捉双',
      pin: '牵制',
      discovered: '闪击',
      mateIn1: '一步杀',
      backRank: '底线杀',
    },
    coachHintBtn: '教练提示',
    coachPlayBestBtn: '走出最佳着法',
    coachResetBtn: '重置局面',
    coachFlipBtn: '翻转棋盘',
    coachGoalLabel: '训练目标：',
    coachFeedbackTitle: '教练解析与评估',
    coachEvalTitle: 'Stockfish 局面评估',
    coachStatusReady: '点击棋子并走子以完成本局战术。',
    coachStatusCorrect: '战术着法精准！',
    coachStatusWrong: '这步不够精确 — 请重试或点击“教练提示”。',
    coachStatusSolvedByCoach: '教练已演示最佳着法',
    coachPlayedMoveLabel: (san) => `你的着法：${san}`,
    coachBetterMoveLabel: (san) => `最佳着法：${san}`,
    coachNextDrillBtn: '下一题',
    coachDrillProgress: (index, total) => `第 ${index} / ${total} 题`,
    coachAnalyzingEval: '正在本地评估局面...',
    coachStockfishBestLabel: 'Stockfish 推荐：',
    coachWrongEvalNote: (playedSan, bestSan, evalAfter) =>
      `你走了 ${playedSan}（局势评估：${evalAfter}），而最佳着法 ${bestSan} 能直接兑现战术优势。`,

    puzzlesTitle: '棋局战术大全（12,000 道精选谜题）',
    puzzlesSubtitle: '集成 Stockfish 19 NNUE 全面引擎、逐题战术战略精讲与全分支着法推演。',
    puzzlesSolvedCountLabel: (solved, total) => `已完成：${solved} / ${total}`,
    puzzlesSolvedBadge: '已解决',
    puzzlesDifficultyAll: '全部 (12,000)',
    puzzlesThemeAll: '全部主题',
    puzzlesDifficultyLabels: {
      beginner: '初级',
      intermediate: '中级',
      advanced: '高级',
    },
    puzzlesThemeLabels: {
      mateIn1: '一步杀',
      backRank: '底线杀',
      fork: '捉双',
      pin: '牵制',
      discovered: '闪击',
      skewer: '串击',
      sacrifice: '弃子战术',
      mateIn2: '两步杀',
      deflection: '引离战术',
    },
    puzzlesPrevBtn: '上一题',
    puzzlesNextBtn: '下一题',
    puzzlesRandomBtn: '随机一题',
    puzzlesJumpPlaceholder: '1 - 12000',
    puzzlesJumpBtn: '跳转',
    puzzlesHintBtn: '提示',
    puzzlesResetBtn: '重置',
    puzzlesFlipBtn: '翻转棋盘',
    puzzlesNumberLabel: (id, total) => `第 #${id} 题 / 共 ${total} 题`,
    puzzlesRatingLabel: (rating) => `等级分 ${rating}`,
    puzzlesTurnWhite: '轮到白方 — 寻找最佳着法',
    puzzlesTurnBlack: '轮到黑方 — 寻找最佳着法',
    puzzlesStatusPrompt: '在棋盘上走子完成解谜。',
    puzzlesStatusOpponentReply: '对手正在应着...',
    puzzlesStatusCorrectContinue: '走得好！继续完成后续着法。',
    puzzlesStatusSolved: '太棒了！已成功解决并保存进度。',
    puzzlesStatusWrong: '不是最佳选择 — 请再试一次或点击“提示”。',
    puzzlesHintActiveLabel: (from, to) => `提示：从 ${from} 走到 ${to}`,
    puzzlesEngineTitle: 'Stockfish 19 全面引擎',
    puzzlesEngineProfileFull: 'Stockfish 19 完整版 (NNUE)',
    puzzlesEngineProfileLite: 'Stockfish 19 极速版 (WASM)',
    puzzlesEngineAnalyzeBtn: '分析全部分支',
    puzzlesEngineAnalyzing: '正在计算全部分支...',
    puzzlesEngineDepthLabel: '深度：',
    puzzlesEngineLinesLabel: '分支数：',
    puzzlesEngineArrowBtn: '最佳着法',
    puzzlesExplanationTitle: '详细战术与战略文字解析',
    puzzlesStrategicIdeaLabel: '核心战略构想',
    puzzlesCounterplayLabel: '为何其他缓着会失败',
    puzzlesPrincipleLabel: '战术原则',
    puzzlesSolutionPlanLabel: '分步解答详解',
    puzzlesRevealPlanBtn: '查看分步讲解',
    puzzlesHidePlanBtn: '隐藏解答步骤',
    puzzlesVariationsTitle: '所有可能着法分支 (MultiPV)',
    puzzlesVariationsSubtitle: (shown, legalTotal) =>
      `展示前 ${shown} 条最优变化（共 ${legalTotal} 种合法走法）— 点击任意着法在棋盘推演。`,
    puzzlesVariationsEmpty: '点击“分析全部分支”查看 Stockfish 19 计算的全部候选变化。',
    puzzlesPreviewingBanner: (san) => `正在推演分支着法：${san}`,
    puzzlesReturnToPuzzleBtn: '返回谜题局面',
    puzzlesBranchBestTag: '最佳变化',
    puzzlesBranchStrongTag: '强手',
    puzzlesBranchAltTag: '备选',
    puzzlesBranchWeakTag: '劣着',

    coachModeTactics: '战术训练',
    coachModePlayAi: '对战 Stockfish',
    playAiTitle: '对弈棋盘 — 与 Stockfish AI 对战',
    playAiSubtitle: '创建完整棋盘，自由选择初级、中级、高级或大师难度与 Stockfish 实时对弈。',
    playAiDifficultyLabel: 'Stockfish AI 难度：',
    playAiLevels: {
      weak: '入门',
      beginner: '初级',
      intermediate: '中级',
      advanced: '高级',
      master: '大师',
    },
    playAiLevelSubtitles: {
      weak: '500 Elo · 深度 1',
      beginner: '1000 Elo · 深度 4',
      intermediate: '1500 Elo · 深度 7',
      advanced: '2000 Elo · 深度 11',
      master: '2500 Elo · 深度 15',
    },
    playAiSideLabel: '执子颜色：',
    playAiNewBoardBtn: '新建棋盘',
    playAiUndoBtn: '悔棋',
    coachBestArrowBtn: '最佳着法箭头',
    playAiYourTurn: (sideName) => `轮到你走（${sideName}）`,
    playAiThinking: 'Stockfish 正在思考...',
    playAiGameOverLabel: '对局结束',
    playAiPlayAgainBtn: '再来一局',
    playAiMovesTitle: '对局着法记录',
    playAiEmptyMoves: '在棋盘上移动任意棋子即可开始与 Stockfish 对弈。',
    playAiCoachTipTitle: '教练实时评估',
    playAiHintMessage: (san, from, to) => `教练提示：推荐着法为 ${san}（${from} → ${to}）。`,
    playAiDefaultTip: '关注棋盘侧面的局势评估条，或随时点击“教练提示”。',
    playAiLastAiMove: (san) => `Stockfish 走了 ${san}。`,

    openingsTitle: '国际象棋开局交互学习棋盘',
    openingsSubtitle: '选择任意开局，结合棋盘演练与逐招文字讲解系统掌握所有主要变化。',
    openingsCategoryAll: '全部开局',
    openingsCategories: {
      open: '开放性开局 (1.e4 e5)',
      semiOpen: '半开放开局 (1.e4 ...)',
      closed: '封闭性开局 (1.d4 d5)',
      indian: '印度防御体系 (1.d4 Nf6)',
      flank: '侧翼开局 (1.c4 / 1.Nf3)',
    },
    openingsSelectLabel: '选择要学习的开局：',
    openingsCountLabel: (count) => `共 ${count} 个开局`,
    openingsResetBtn: '回到起点',
    openingsPrevBtn: '上一步',
    openingsNextBtn: '下一步',
    openingsAutoPlayBtn: '自动演示',
    openingsPauseBtn: '暂停',
    openingsFlipBtn: '翻转棋盘',
    openingsArrowBtn: '提示箭头',
    openingsSummaryTitle: '开局核心战略思路',
    openingsWhitePlanLabel: '白方计划',
    openingsBlackPlanLabel: '黑方计划',
    openingsMoveExplanationTitle: '当前着法文字讲解',
    openingsStartHint: '已就绪。点击“下一步”或在棋盘上直接走棋来学习该开局第一招。',
    openingsCompletedNote: '太棒了！本开局主线已学习完毕，可点击下方着法复盘或切换其他开局。',
    openingsExpectedNextLabel: (san) => `下一标准着法：${san}`,
    openingsWrongInteractiveMove: (playedSan, expectedSan) =>
      `你走了 ${playedSan}，但该开局定式着法是 ${expectedSan}。可开启“提示箭头”或点击“下一步”。`,
    openingsMovesTimelineTitle: '开局着法序列（点击可跳转）',
    openingsStepCounter: (current, total) => `第 ${current} / ${total} 步`,

    keyVaultTitle: '防伪造与抗逆向加密密钥系统',
    keyVaultSubtitle:
      '服务端采用 Ed25519 不可伪造签名与 AES-256-GCM + HKDF-SHA512 内存封装，结合代码混淆和可编程定期轮换机制。',
    keyVaultAuthClaimTitle: '首次设置密钥管理员口令',
    keyVaultAuthClaimHint: '请设置至少 8 位的管理口令以授权密钥轮换，或在服务端环境变量中配置 KEY_ADMIN_PASSCODE。',
    keyVaultAuthLoginTitle: '解锁密钥轮换管理权限',
    keyVaultAuthLoginHint: '输入管理口令以获取仅存于内存的 Bearer 会话令牌。',
    keyVaultPasscodePlaceholder: '输入管理员口令...',
    keyVaultClaimBtn: '设置并解锁',
    keyVaultUnlockBtn: '解锁管理',
    keyVaultLockBtn: '锁定会话',
    keyVaultUnlockedBadge: '管理员已验证',
    keyVaultLockedHint: '请先在上方解锁管理员权限，再执行手动轮换或调整自动轮换周期。',
    keyVaultActiveEpochTitle: '当前活跃密钥纪元 (Active Epoch)',
    keyVaultKeyIdLabel: '密钥编号 (KID)',
    keyVaultAlgorithmLabel: '加密套件',
    keyVaultFingerprintLabel: '公钥指纹 (SHA-256)',
    keyVaultNextRotationLabel: '距下次自动轮换',
    keyVaultLineageLabel: '防伪轮换签名链',
    keyVaultLineageGenesis: '创世初始纪元 (Genesis)',
    keyVaultLineageSignedBy: (prevKid) => `已由上一代密钥 ${prevKid} 签名背书`,
    keyVaultRotationControlsTitle: '定期编程轮换策略',
    keyVaultRotateNowBtn: '立即轮换密钥',
    keyVaultRotatingBtn: '正在轮换...',
    keyVaultAutoRotateLabel: '启用定期自动轮换',
    keyVaultIntervalLabel: '密钥更换周期',
    keyVaultGraceLabel: '旧密钥宽限窗口',
    keyVaultSavePolicyBtn: '更新轮换策略',
    keyVaultPolicySaved: '定期轮换计划已更新。',
    keyVaultTokenLabTitle: '不可伪造签名与篡改检测实验室',
    keyVaultIssueTokenBtn: '签发 Ed25519 令牌',
    keyVaultTamperBtn: '模拟伪造（篡改 1 字节）',
    keyVaultVerifyBtn: '验证签名',
    keyVaultTokenPlaceholder: '签发令牌或粘贴令牌以测试密码学验证...',
    keyVaultVerifiedValid: '签名真实有效',
    keyVaultVerifiedInvalid: '验证拒绝 — 已篡改或已过期',
    keyVaultShieldTitle: '混淆与抗逆向工程防护层',
    keyVaultShieldItems: {
      memorySeal: '服务端私钥采用 AES-256-GCM + 易失性 XOR 分片掩码封装，退役时立即内存清零',
      nonExtractable: '浏览器持有不可导出 WebCrypto ECDSA P-256 持有证明密钥 (extractable=false)',
      obfuscatedShards: '核心协议常量以仿射+XOR混淆分片存储，仅在运行时瞬态还原',
      antiReplay: '一次性 CSPRNG Nonce 校验 + ±120 秒严格时间窗口防重放',
      runtimeIntegrity: '原生 SubtleCrypto 完整性校验与调试器停顿异常监测',
    },
    keyVaultStatusActive: '活跃',
    keyVaultStatusGrace: '宽限期',
    keyVaultStatusRetired: '已退役清零',
    keyVaultAuditTitle: '密钥纪元与轮换链审计记录',
    boardZoomIn: '放大棋盘',
    boardZoomOut: '缩小棋盘',
    boardZoomReset: '重置缩放',
    bestMoveArrowLegend: '绿色：最佳着法',
    alternativeMoveArrowLegend: '蓝色：备选着法',
  },

  fr: {
    appTitle: 'Analyseur d’Échecs — Moteur Stockfish 19 UCI',
    brandName: 'Analyseur d’Échecs',
    brandLogoAlt: 'Logo Analyseur d’Échecs',
    navVision: 'Échiquier',
    navBoard: 'Échiquier & UCI',
    navProfiler: 'Calibration moteur',
    navReference: 'Référence UCI',
    startMonitoring: 'Analyser',
    stopMonitoring: 'Pause',
    heroTitle: 'Échiquier numérique étendu et moteur Stockfish 19 UCI',
    heroSubtitleBefore:
      'Analysez vos positions, variantes et ouvertures sur un grand échiquier numérique propulsé par',
    heroSubtitleAfter: 'avec évaluation instantanée et coach vocal IA.',
    streamStatusLabel: 'Flux :',
    streamActive: '● Actif',
    streamPaused: 'En pause',
    depthLabel: 'Profondeur',
    clearCache: 'Vider le cache',
    clearingCache: 'Nettoyage...',
    clearCacheTooltip:
      'Nettoyer uniquement les données temporaires pour accélérer l’app sans toucher à Stockfish ni aux fichiers système',
    cacheClearedCount: (count) =>
      `Données temporaires nettoyées (${count}) — Stockfish et fichiers système préservés`,
    cacheClearedSuccess:
      'Données temporaires nettoyées — Stockfish et fichiers système intacts',
    offlineBanner: 'Mode hors ligne — Stockfish fonctionne localement via WebAssembly',

    languageLabel: 'Langue',
    switchLanguageAria: 'Changer la langue de l’interface',

    sourceVirtual: 'Flux interactif',
    sourceCamera: 'Caméra',
    sourceImage: 'Importer image',
    startCapture: 'Démarrer',
    stopCapture: 'Arrêter',
    viewOriginal: 'Original + ROI',
    viewGrayscale: 'Niveaux de gris',
    viewCanny: 'Contours Canny',
    viewHeatmap: 'Différences 8×8',
    scanAiBtn: 'Scanner (IA)',
    scanningAiBtn: 'Analyse...',
    scanAiTooltip: 'Lire la position des pièces depuis la zone sélectionnée et synchroniser',
    detectionSoundBtn: 'Son de détection',
    detectionSoundTooltip: 'Activer ou couper le son lors de la détection d’un coup',
    calibrateBaselineBtn: 'Calibrer référence',
    calibrateBaselineTooltip: 'Enregistrer l’image actuelle comme référence pour les coups suivants',
    resetRoiBtn: 'Réinit. ROI',
    resetRoiTooltip: 'Réinitialiser les quatre coins de l’échiquier',
    expandFullRoiBtn: 'Tout l’échiquier',
    expandFullRoiTooltip: 'Étendre les quatre repères de calibration sur tout l’échiquier',
    widenFrameBtn: 'Élargir le cadre',
    widenFrameRestoreBtn: 'Vue standard',
    captureImageBtn: 'Capturer l’image',
    analyzeImageBtn: 'Analyser l’image',
    analyzingImageBtn: 'Analyse...',
    capturedReadyBadge: 'Image capturée et prête à analyser',
    roiGuideBefore:
      'Glissez les quatre points cyan sur les coins de l’échiquier 8×8. Si une partie est en cours, cliquez sur',
    roiGuideAfter: 'pour lire les pièces et obtenir le meilleur coup immédiatement.',
    retryBtn: 'Réessayer',
    cameraPausedMsg: 'Le flux caméra est actuellement en pause',
    uploadedImageAlt: 'Image de l’échiquier importée',
    cornerHandlePrefix: 'Poignée de coin',
    cornerLabels: ['Haut-Gauche', 'Haut-Droit', 'Bas-Droit', 'Bas-Gauche'],
    waitingForFrame: 'En attente d’image',
    activeDetection: 'Détection active',
    pausedLabel: 'En pause',
    manualModeStatus: 'Capture et analyse manuelles',
    capturePreviewBestMoveBtn: 'Capturer pour aperçu et trouver le meilleur coup',
    capturingPreviewBestMoveBtn: 'Capture de la matrice et calcul du meilleur coup...',
    autoPlacePiecesBtn: 'Placement auto',
    autoPlacePiecesTooltip:
      'Envoyer automatiquement les captures d’échiquier à l’API externe pour analyser et placer les pièces',
    autoPlaceActiveStatus: 'Synchro auto par API active',
    visionApiEndpointBtn: 'URL API captures',
    visionApiEndpointLabel: 'Point de terminaison API pour les captures :',
    visionApiPlaceholder: 'https://your-server.com/api/v2/vision/scan-board',
    saveEndpointBtn: 'Enregistrer',
    activeEndpointLabel: 'URL active :',
    opponentMoveOnlyBtn: 'Coup adverse seul',
    opponentMoveOnlyTooltip:
      'Ignorer les mouvements aléatoires et analyser uniquement le coup adverse via UCI',
    yourZoneLabel: 'Votre camp (moitié basse) :',
    whiteSideBtn: 'Blancs',
    blackFlippedBtn: 'Noirs (Inverser)',
    blackPerspectiveHint: 'La matrice 8×8 est inversée par code pour le point de vue des Noirs',
    whitePerspectiveHint: 'Moitié basse pour les Blancs · analyse UCI directe',
    capturedPreviewAlt: 'Aperçu de l’échiquier capturé',
    capturedPreviewTitle: (time) => `Aperçu capturé (${time})`,
    closePreviewAria: 'Fermer l’aperçu',
    previewBlackFlipped: 'Noirs (Moitié basse · Rotation 180°)',
    previewWhiteBottom: 'Blancs (Moitié basse)',
    opponentMoveLabel: 'Coup adverse :',
    generatingUciReply: 'Calcul de la meilleure réponse UCI...',
    bestReplyUciLabel: 'Meilleure réponse (UCI) :',
    applyMoveBtn: 'Jouer le coup',
    positionReadyLabel: 'Position prête sur l’échiquier numérique',
    virtualScenarioLabel: 'Scénario :',
    presetNames: {
      italian: 'Partie Italienne (Giuoco Piano)',
      sicilian: 'Défense Sicilienne (Najdorf)',
      queens_gambit: 'Gambit Dame',
    },
    lightingNoiseBtn: 'Bruit d’éclairage',
    resetStreamBtn: 'Réinitialiser flux',
    stepVirtualMoveBtn: (step, total) => `Jouer coup du flux (${step}/${total})`,

    syncBoardTitle: 'Échiquier synchronisé',
    turnPrefix: 'Trait :',
    toggleTurnTooltip: 'Cliquer pour inverser le trait entre Blancs et Noirs',
    whiteName: 'Blancs',
    blackName: 'Noirs',
    arrowBtn: 'Flèche',
    arrowTooltip: 'Afficher ou masquer la flèche du meilleur coup Stockfish',
    flipBtn: 'Inverser',
    flipTooltip: 'Inverser l’orientation de l’échiquier',
    undoBtn: 'Annuler',
    undoTooltip: 'Annuler le dernier coup',
    resetBtn: 'Réinit.',
    resetTooltip: 'Réinitialiser la position de départ',
    evalBarAria: (label) => `Barre d’évaluation Stockfish : ${label}`,
    squareAria: (sq) => `Case ${sq}`,
    analyzingStockfish: 'Analyse Stockfish...',
    stockfishRecommendation: 'Conseil Stockfish :',
    activeFenMatrix: 'Matrice FEN active',
    editFenTooltip: 'Modifier ou coller une chaîne FEN manuellement',
    fenPlaceholder: 'Coller la chaîne FEN...',
    applyFenBtn: 'Appliquer FEN',
    invalidFenError: 'Format FEN invalide ou illégal.',
    clockSourceSystemLabel: 'Pendule (Heure système)',
    clockLowTimeLabel: 'Temps critique',
    clockTimeOutLabel: 'Temps écoulé',
    clockStartLabel: 'Démarrer',
    clockPauseLabel: 'Pause',
    clockResetLabel: 'Réinit.',
    clockSoundOnTooltip: 'Couper les alertes de temps',
    clockSoundOffTooltip: 'Activer les alertes de temps',
    timerBtn: 'Chrono',
    timerTooltip: 'Afficher ou masquer le chronomètre optionnel',
    bestMoveCardTitle: 'Meilleur coup suggéré',
    applySuggestedMoveBtn: 'Jouer le coup',
    expectedReplyLabel: 'Réponse attendue :',
    localVisualMatchedSummary: (confidence, turnName, detectedSan) =>
      detectedSan
        ? `Correspondance visuelle (${confidence}%) · Coup ${detectedSan} · Trait : ${turnName}`
        : `Échiquier synchronisé localement (${confidence}%) · Trait : ${turnName}`,
    hybridVisualMatchedSummary: (confidence, turnName, detectedSan) =>
      detectedSan
        ? `Synchronisation hybride (${confidence}%) · Coup ${detectedSan} · Trait : ${turnName}`
        : `Synchronisation hybride (${confidence}%) · Trait : ${turnName}`,

    engineTitle: 'Moteur Stockfish 19 UCI',
    depthShort: 'Depth',
    autoEloBtn: 'Auto (Elo)',
    depthSliderLabel: 'Prof. :',
    engineRemoteConnected: 'API externe connectée (Stockfish local)',
    engineOfflineLocal: 'Hors ligne · Moteur WebAssembly local',
    engineLocalAsm: 'Moteur Stockfish local (JS · local)',
    engineLocalWasm: 'Stockfish WebAssembly local (exécution locale)',
    stockfishWebsiteBtn: 'Site Stockfish',
    verifyLocalEngineBtn: 'Vérifier moteur local',
    verifyingLocalEngineBtn: 'Vérification...',
    autoUpdateStockfishBtn: 'Mise à jour auto Stockfish',
    updatingStockfishBtn: 'Mise à jour...',
    stockfishInstalledBadge: (version, officialTag) =>
      officialTag
        ? `Installé : v${version} · Officiel : ${officialTag}`
        : `Installé : v${version}`,
    stockfishUpdateAvailableBadge: (latest) => `Mise à jour officielle : v${latest}`,
    stockfishUpdateSuccess: (version, filesCount) =>
      `Stockfish mis à jour depuis la source officielle (v${version} · ${filesCount} fichiers vérifiés SHA-512) et rechargé.`,
    stockfishUpdateFailed: (error) => `Échec de mise à jour : ${error}`,
    stockfishAuthClaimTitle: 'Définissez un code (8+ caractères) pour autoriser la mise à jour :',
    stockfishAuthLoginTitle: 'Entrez le code administrateur pour lancer la mise à jour :',
    stockfishAuthPasscodePlaceholder: 'Code administrateur...',
    stockfishAuthConfirmBtn: 'Confirmer',
    localEngineVerifiedOk: (backend, bestMove, latencyMs) =>
      `Vérifié localement (${backend}) · coup test : ${bestMove} (${latencyMs}ms)`,
    localEngineVerifyFailed: (error) => `Échec de vérification locale : ${error}`,
    externalVisionConnectedBadge: 'API externe prête pour la voix IA et le jeu en ligne',
    checkingServer: 'Vérification...',
    checkServer: 'Tester serveur',
    checkServerTooltip: 'Tester la connexion au serveur externe pour la voix IA et le jeu en ligne',
    hideUrl: 'Masquer URL',
    externalServerBtn: 'Serveur API externe',
    serverUrlPlaceholder: 'https://votre-serveur.exemple.com (optionnel)',
    externalServerIdLabel: 'ID serveur :',
    externalServerIdPlaceholder: 'cvsu-uci-core-v2',
    saveAndConnect: 'Enregistrer',
    defaultServerBtn: 'Par défaut',
    serverHelpText:
      'Stockfish s’exécute toujours localement via WebAssembly dans le navigateur et l’application, tandis que le serveur externe ci-dessus gère le coach vocal IA et les parties en ligne.',
    evaluationLabel: 'Évaluation',
    bestMoveLabel: 'Meilleur coup',
    applyBestMoveTooltip: 'Appliquer ce coup sur l’échiquier',
    searchSpeedLabel: 'Vitesse',
    topLinesTitle: 'Meilleures variantes (MultiPV)',
    applyLineBtn: 'Jouer',
    emptyAnalysisHint: 'Déplacez une pièce sur l’échiquier pour évaluer la position.',
    uciLogTitle: 'Journal brut du protocole UCI',
    voiceCoachTitle: 'Coach vocal IA',
    voiceCoachStoppedHint: 'Désactivé · Activez-le pour les commentaires vocaux',
    autoSpeakBtn: 'Lecture auto',
    powerOff: 'Désactiver',
    powerOn: 'Activer',
    generatingExplanation: 'Rédaction de l’analyse stratégique...',
    voiceCoachEmptyText:
      'Cliquez sur « Expliquer et lire » ou activez « Lecture auto » pour obtenir un commentaire vocal sur le coup Stockfish.',
    explainAndSpeakBtn: 'Expliquer et lire',
    stopAudioBtn: 'Arrêter l’audio',
    replayAudioBtn: 'Réécouter',
    moveLogTitle: 'Historique des coups',
    moveCount: (count) => `${count} ${count <= 1 ? 'coup' : 'coups'}`,
    emptyMoveLog: 'Aucun coup enregistré. Déplacez une pièce sur l’échiquier.',
    sourceTagVision: 'Moteur UCI',
    sourceTagVirtual: 'Interactif',
    sourceTagManual: 'Manuel',

    profilerTitle: 'Calibration Elo & Performance Stockfish',
    pressureOverBudget: 'Budget d’image dépassé (latence possible)',
    pressureMedium: 'Charge de traitement modérée',
    pressureStable: 'Performances stables sans latence',
    scanResolutionLabel: 'Résolution d’analyse',
    targetFpsLabel: 'FPS cible',
    cannyThresholdLabel: 'Seuil Canny',
    motionSensitivityLabel: 'Sensibilité de case',
    gaussianBlurLabel: 'Activer GaussianBlur (5×5) pour réduire le bruit caméra',
    playerEloLabel: 'Niveau du joueur (Elo)',
    eloSliderAria: 'Curseur de classement Elo',
    eloPresets: [
      { elo: 1000, label: 'Débutant 1000' },
      { elo: 1500, label: 'Interm. 1500' },
      { elo: 2000, label: 'Avancé 2000' },
      { elo: 2500, label: 'Maître 2500' },
    ],
    autoDepthByEloLabel: 'Ajuster automatiquement la profondeur Stockfish selon l’Elo',
    frameTimeVsBudgetLabel: 'Temps de traitement réel vs budget',
    budgetSvgText: (ms) => `Budget ${ms}ms`,
    stageCapture: 'Capture',
    stageBlur: 'Blur 5×5',
    stageCanny: 'Canny',
    stageMatrix: 'Matrice 8×8',
    matrixDiffTitle: 'Matrice des écarts 8×8',

    archTitle: 'Architecture système & référence (Python OpenCV + Stockfish UCI)',
    copyPythonBtn: 'Copier code Python',
    copiedBtn: 'Copié',
    archStep1Title: '01. Capture d’images et prétraitement',
    archStep1DescBefore: 'Les images capturées sont converties en niveaux de gris puis filtrées via ',
    archStep1DescMid: ' pour réduire le bruit avant la détection des contours ',
    archStep1DescAfter: '.',
    archStep2Title: '02. Correspondance matrice 8×8 et coups légaux',
    archStep2DescBefore:
      'La zone d’intérêt (ROI) est divisée en 64 cases pour mesurer la variation de luminance et la relier à ',
    archStep2DescAfter: '.',
    archStep3Title: '03. Compromis ressources et latence',
    archStep3DescBefore: 'Passer la résolution de ',
    archStep3DescMid1: ' à ',
    archStep3DescMid2:
      ' multiplie le nombre de pixels par près de 10, sollicitant le budget par image au-delà de ',
    archStep3DescAfter: ' ms à haute fréquence.',
    pythonSnippet: `import cv2
import numpy as np
import mss
import chess
import chess.engine

engine = chess.engine.SimpleEngine.from_uci("stockfish_path")
board = chess.Board()

def detect_move_from_frame(frame):
    gray = cv2.cvtColor(frame, cv2.COLOR_BGR2GRAY)
    blurred = cv2.GaussianBlur(gray, (5, 5), 0)
    edges = cv2.Canny(blurred, 50, 150)
    # Extraction de la matrice 8x8 et comparaison des images pour détecter le coup
    return "e2e4"

def analyze_and_explain(uci_move):
    move = chess.Move.from_uci(uci_move)
    if move in board.legal_moves:
        board.push(move)
        info = engine.analyse(board, chess.engine.Limit(depth=15))
        print(f"Coup : {uci_move} | Meilleur : {info['pv'][0]} | Éval : {info['score'].white()}")`,

    emptyServerResponse: (fallback, status) => `${fallback} (réponse vide du serveur : ${status})`,
    cloudFeatureRequiresServer:
      'Cette fonctionnalité cloud nécessite un serveur connecté, tandis que Stockfish fonctionne hors ligne.',
    invalidServerJson: (status) =>
      `Réponse serveur invalide (non JSON). Vérifiez que le serveur est actif (${status}).`,
    voiceCloudRequired:
      'Le commentaire vocal cloud nécessite le serveur, alors que Stockfish WebAssembly fonctionne hors ligne.',
    voiceExplainFailed: 'Échec de génération de l’explication tactique.',
    voiceGenericError: 'Une erreur est survenue lors du commentaire vocal.',
    stockfishAnalyzeFailed: 'Échec de l’analyse Stockfish.',
    stockfishStartFailed: 'Impossible de démarrer le moteur Stockfish.',
    cameraUnsupported: 'Fonctionnalité indisponible.',
    cameraDenied: 'Fonctionnalité indisponible.',
    cameraNotFound: 'Fonctionnalité indisponible.',
    cameraInUse: 'Fonctionnalité indisponible.',
    cameraAccessFailed: 'Fonctionnalité indisponible.',
    detectedMoveStatus: (san, uci, confidence) => `Coup : ${san} (${uci}) · ${confidence}%`,
    noActiveFrameError: 'Aucune position active disponible.',
    roiCaptureError: 'Impossible de lire la position.',
    aiScanCloudRequired: 'Connexion au serveur requise.',
    aiScanReadFailed: 'Impossible de lire la position de l’échiquier.',
    illegalBoardPosition: 'La position n’est pas légale selon les règles des échecs.',
    perspectiveBlackFlipped: 'Noirs (Inversé)',
    perspectiveWhiteBottom: 'Blancs',
    scanReadSummary: (perspective, opponentSan, turnName) =>
      `${perspective}${opponentSan ? ` · ${opponentSan}` : ''} · Trait : ${turnName}`,
    aiScanGenericFailed: 'Impossible de mettre à jour la position.',
    baselineCalibratedStatus: 'Position mise à jour',

    tabAnalyzer: 'Échiquier & Analyse',
    tabCoach: 'Coach',
    tabPuzzles: 'Problèmes',
    tabTraps: 'Pièges d’échecs',
    tabTactics: 'Tactiques',
    tabBestMove: 'Meilleur Coup',
    tabKeyVault: 'Clés Crypto',

    coachTitle: 'Coach Tactique Interactif',
    coachSubtitle: 'Entraînez-vous aux fourchettes, clouages, découvertes, mats en 1 coup et mats du couloir avec Stockfish.',
    coachAllTactics: 'Tout',
    coachTactics: {
      fork: 'Fourchette',
      pin: 'Clouage',
      discovered: 'Attaque à la découverte',
      mateIn1: 'Mat en 1 coup',
      backRank: 'Mat du couloir',
    },
    coachHintBtn: 'Indice du coach',
    coachPlayBestBtn: 'Jouer le meilleur coup',
    coachResetBtn: 'Réinitialiser',
    coachFlipBtn: 'Inverser l’échiquier',
    coachGoalLabel: 'Objectif de l’exercice :',
    coachFeedbackTitle: 'Explication du coach & évaluation',
    coachEvalTitle: 'Évaluation Stockfish',
    coachStatusReady: 'Sélectionnez une pièce et jouez le coup tactique.',
    coachStatusCorrect: 'Coup tactique exact !',
    coachStatusWrong: 'Coup imprécis — réessayez ou demandez un indice.',
    coachStatusSolvedByCoach: 'Meilleur coup exécuté par le coach',
    coachPlayedMoveLabel: (san) => `Votre coup : ${san}`,
    coachBetterMoveLabel: (san) => `Meilleur coup : ${san}`,
    coachNextDrillBtn: 'Exercice suivant',
    coachDrillProgress: (index, total) => `Exercice ${index} / ${total}`,
    coachAnalyzingEval: 'Évaluation locale en cours...',
    coachStockfishBestLabel: 'Choix Stockfish :',
    coachWrongEvalNote: (playedSan, bestSan, evalAfter) =>
      `Vous avez joué ${playedSan} (éval : ${evalAfter}), alors que ${bestSan} concrétise immédiatement le motif tactique.`,

    puzzlesTitle: 'Encyclopédie de Problèmes (12 000 problèmes)',
    puzzlesSubtitle: 'Entraînement tactique et stratégique complet avec Stockfish 19 NNUE, explications détaillées et toutes les variantes.',
    puzzlesSolvedCountLabel: (solved, total) => `Résolus : ${solved} / ${total}`,
    puzzlesSolvedBadge: 'Résolu',
    puzzlesDifficultyAll: 'Tous (12 000)',
    puzzlesThemeAll: 'Tous les thèmes',
    puzzlesDifficultyLabels: {
      beginner: 'Débutant',
      intermediate: 'Intermédiaire',
      advanced: 'Avancé',
    },
    puzzlesThemeLabels: {
      mateIn1: 'Mat en 1 coup',
      backRank: 'Mat du couloir',
      fork: 'Fourchette',
      pin: 'Clouage',
      discovered: 'Découverte',
      skewer: 'Enfilade',
      sacrifice: 'Sacrifice décisif',
      mateIn2: 'Mat en 2 coups',
      deflection: 'Déviation',
    },
    puzzlesPrevBtn: 'Précédent',
    puzzlesNextBtn: 'Suivant',
    puzzlesRandomBtn: 'Aléatoire',
    puzzlesJumpPlaceholder: '1 - 12000',
    puzzlesJumpBtn: 'Aller',
    puzzlesHintBtn: 'Indice',
    puzzlesResetBtn: 'Réinit.',
    puzzlesFlipBtn: 'Inverser',
    puzzlesNumberLabel: (id, total) => `Problème #${id} sur ${total}`,
    puzzlesRatingLabel: (rating) => `Elo ${rating}`,
    puzzlesTurnWhite: 'Trait aux Blancs — Trouvez le meilleur coup',
    puzzlesTurnBlack: 'Trait aux Noirs — Trouvez le meilleur coup',
    puzzlesStatusPrompt: 'Déplacez une pièce pour résoudre le problème.',
    puzzlesStatusOpponentReply: 'Réponse adverse...',
    puzzlesStatusCorrectContinue: 'Bien joué ! Trouvez la suite pour conclure.',
    puzzlesStatusSolved: 'Bravo ! Problème résolu et enregistré.',
    puzzlesStatusWrong: 'Ce n’est pas le meilleur coup — réessayez ou utilisez Indice.',
    puzzlesHintActiveLabel: (from, to) => `Indice : ${from} → ${to}`,
    puzzlesEngineTitle: 'Moteur Stockfish 19 Complet',
    puzzlesEngineProfileFull: 'Stockfish 19 Complet (NNUE)',
    puzzlesEngineProfileLite: 'Stockfish 19 Rapide (WASM)',
    puzzlesEngineAnalyzeBtn: 'Analyser toutes les variantes',
    puzzlesEngineAnalyzing: 'Calcul des variantes...',
    puzzlesEngineDepthLabel: 'Prof. :',
    puzzlesEngineLinesLabel: 'Lignes :',
    puzzlesEngineArrowBtn: 'Meilleur coup',
    puzzlesExplanationTitle: 'Explication stratégique et tactique détaillée',
    puzzlesStrategicIdeaLabel: 'Idée stratégique',
    puzzlesCounterplayLabel: 'Pourquoi les coups passifs échouent',
    puzzlesPrincipleLabel: 'Principe clé',
    puzzlesSolutionPlanLabel: 'Séquence détaillée étape par étape',
    puzzlesRevealPlanBtn: 'Afficher le détail des coups',
    puzzlesHidePlanBtn: 'Masquer les étapes',
    puzzlesVariationsTitle: 'Toutes les variantes de coups possibles (MultiPV)',
    puzzlesVariationsSubtitle: (shown, legalTotal) =>
      `Top ${shown} variantes sur ${legalTotal} coups légaux — cliquez sur un coup pour prévisualiser.`,
    puzzlesVariationsEmpty: 'Cliquez sur « Analyser toutes les variantes » pour explorer chaque branche avec Stockfish 19.',
    puzzlesPreviewingBanner: (san) => `Aperçu de la variante sur ${san}`,
    puzzlesReturnToPuzzleBtn: 'Revenir au problème',
    puzzlesBranchBestTag: 'Meilleure ligne',
    puzzlesBranchStrongTag: 'Fort',
    puzzlesBranchAltTag: 'Alternative',
    puzzlesBranchWeakTag: 'Inférieur',

    coachModeTactics: 'Exercices tactiques',
    coachModePlayAi: 'Jouer contre Stockfish',
    playAiTitle: 'Échiquier — Jouer contre l’IA Stockfish',
    playAiSubtitle: 'Créez un échiquier complet et choisissez le niveau Débutant, Intermédiaire, Avancé ou Maître.',
    playAiDifficultyLabel: 'Niveau de Stockfish :',
    playAiLevels: {
      weak: 'Faible',
      beginner: 'Débutant',
      intermediate: 'Intermédiaire',
      advanced: 'Avancé',
      master: 'Maître',
    },
    playAiLevelSubtitles: {
      weak: '500 Elo · Prof. 1',
      beginner: '1000 Elo · Prof. 4',
      intermediate: '1500 Elo · Prof. 7',
      advanced: '2000 Elo · Prof. 11',
      master: '2500 Elo · Prof. 15',
    },
    playAiSideLabel: 'Votre camp :',
    playAiNewBoardBtn: 'Nouvel échiquier',
    playAiUndoBtn: 'Annuler',
    coachBestArrowBtn: 'Flèche meilleur coup',
    playAiYourTurn: (sideName) => `À vous de jouer (${sideName})`,
    playAiThinking: 'Stockfish réfléchit...',
    playAiGameOverLabel: 'Partie terminée',
    playAiPlayAgainBtn: 'Rejouer',
    playAiMovesTitle: 'Historique de la partie',
    playAiEmptyMoves: 'Déplacez une pièce sur l’échiquier pour commencer la partie contre Stockfish.',
    playAiCoachTipTitle: 'Évaluation en direct du coach',
    playAiHintMessage: (san, from, to) =>
      `Indice du coach : coup recommandé ${san} (${from} → ${to}).`,
    playAiDefaultTip: 'Observez la barre d’évaluation ou demandez un indice à tout moment.',
    playAiLastAiMove: (san) => `Stockfish a joué ${san}.`,

    openingsTitle: 'Académie interactive des ouvertures',
    openingsSubtitle:
      'Sélectionnez n’importe quelle ouverture et parcourez ses coups sur l’échiquier avec des explications écrites détaillées.',
    openingsCategoryAll: 'Toutes les ouvertures',
    openingsCategories: {
      open: 'Jeux ouverts (1.e4 e5)',
      semiOpen: 'Jeux semi-ouverts (1.e4 ...)',
      closed: 'Jeux fermés (1.d4 d5)',
      indian: 'Défenses indiennes (1.d4 Cf6)',
      flank: 'Ouvertures de flanc (1.c4 / 1.Cf3)',
    },
    openingsSelectLabel: 'Choisir une ouverture à étudier :',
    openingsCountLabel: (count) => `${count} ouvertures`,
    openingsResetBtn: 'Début',
    openingsPrevBtn: 'Précédent',
    openingsNextBtn: 'Suivant',
    openingsAutoPlayBtn: 'Lecture auto',
    openingsPauseBtn: 'Pause',
    openingsFlipBtn: 'Retourner',
    openingsArrowBtn: 'Flèche du coup',
    openingsSummaryTitle: 'Idée stratégique de l’ouverture',
    openingsWhitePlanLabel: 'Plan des Blancs',
    openingsBlackPlanLabel: 'Plan des Noirs',
    openingsMoveExplanationTitle: 'Explication écrite du coup actuel',
    openingsStartHint:
      'Position initiale prête. Cliquez sur « Suivant » ou jouez directement le premier coup sur l’échiquier.',
    openingsCompletedNote:
      'Bravo ! Ligne principale terminée. Cliquez sur un coup ci-dessous ou choisissez une autre ouverture.',
    openingsExpectedNextLabel: (san) => `Prochain coup théorique : ${san}`,
    openingsWrongInteractiveMove: (playedSan, expectedSan) =>
      `Vous avez joué ${playedSan}, mais le coup théorique est ${expectedSan}. Activez « Flèche du coup » ou cliquez sur « Suivant ».`,
    openingsMovesTimelineTitle: 'Séquence des coups (cliquez pour naviguer)',
    openingsStepCounter: (current, total) => `Coup ${current} / ${total}`,

    keyVaultTitle: 'Coffre de clés infalsifiable et anti-rétro-ingénierie',
    keyVaultSubtitle:
      'Clés Ed25519 infalsifiables scellées côté serveur (AES-256-GCM + HKDF-SHA512), combinées à l’obfuscation et à la rotation périodique automatisée.',
    keyVaultAuthClaimTitle: 'Configuration initiale du code administrateur',
    keyVaultAuthClaimHint:
      'Définissez un code secret robuste (8 caractères min.) ou configurez KEY_ADMIN_PASSCODE côté serveur.',
    keyVaultAuthLoginTitle: 'Déverrouiller la gestion et la rotation des clés',
    keyVaultAuthLoginHint:
      'Saisissez le code administrateur pour obtenir un jeton Bearer conservé uniquement en mémoire.',
    keyVaultPasscodePlaceholder: 'Code administrateur...',
    keyVaultClaimBtn: 'Définir et déverrouiller',
    keyVaultUnlockBtn: 'Déverrouiller',
    keyVaultLockBtn: 'Verrouiller',
    keyVaultUnlockedBadge: 'Session admin active',
    keyVaultLockedHint: 'Déverrouillez l’accès admin ci-dessus pour déclencher une rotation ou modifier la fréquence.',
    keyVaultActiveEpochTitle: 'Époque de clé active',
    keyVaultKeyIdLabel: 'Identifiant (KID)',
    keyVaultAlgorithmLabel: 'Suite cryptographique',
    keyVaultFingerprintLabel: 'Empreinte publique (SHA-256)',
    keyVaultNextRotationLabel: 'Prochaine rotation auto dans',
    keyVaultLineageLabel: 'Preuve de chaîne infalsifiable',
    keyVaultLineageGenesis: 'Époque initiale (Genesis)',
    keyVaultLineageSignedBy: (prevKid) => `Signée cryptographiquement par ${prevKid}`,
    keyVaultRotationControlsTitle: 'Politique de rotation périodique',
    keyVaultRotateNowBtn: 'Effectuer une rotation',
    keyVaultRotatingBtn: 'Rotation...',
    keyVaultAutoRotateLabel: 'Activer la rotation périodique automatique',
    keyVaultIntervalLabel: 'Intervalle de rotation',
    keyVaultGraceLabel: 'Fenêtre de grâce précédente',
    keyVaultSavePolicyBtn: 'Mettre à jour la politique',
    keyVaultPolicySaved: 'Calendrier de rotation mis à jour.',
    keyVaultTokenLabTitle: 'Laboratoire de signature et détection de falsification',
    keyVaultIssueTokenBtn: 'Émettre un jeton Ed25519',
    keyVaultTamperBtn: 'Simuler une falsification (1 octet)',
    keyVaultVerifyBtn: 'Vérifier la signature',
    keyVaultTokenPlaceholder: 'Émettez un jeton signé ou collez-en un ici pour vérifier son authenticité...',
    keyVaultVerifiedValid: 'Signature authentique vérifiée',
    keyVaultVerifiedInvalid: 'Rejeté — Falsifié ou expiré',
    keyVaultShieldTitle: 'Couches actives d’obfuscation et anti-rétro-ingénierie',
    keyVaultShieldItems: {
      memorySeal: 'Clés privées scellées en mémoire serveur par AES-256-GCM + masque XOR volatil avec mise à zéro',
      nonExtractable: 'Clé de preuve de possession WebCrypto ECDSA P-256 non extractible (extractable=false)',
      obfuscatedShards: 'Constantes de protocole fragmentées via transformation affine + XOR',
      antiReplay: 'Protection anti-rejeu par nonce CSPRNG unique et fenêtre stricte de ±120s',
      runtimeIntegrity: 'Vérification d’intégrité SubtleCrypto native et détection d’anomalie temporelle',
    },
    keyVaultStatusActive: 'Active',
    keyVaultStatusGrace: 'Période de grâce',
    keyVaultStatusRetired: 'Retirée et effacée',
    keyVaultAuditTitle: 'Journal des époques et chaîne de rotation',
    boardZoomIn: 'Zoom +',
    boardZoomOut: 'Zoom -',
    boardZoomReset: 'Réinitialiser le zoom',
    bestMoveArrowLegend: 'Vert : meilleur coup',
    alternativeMoveArrowLegend: 'Bleu : coup alternatif',
  },
  pt: PT_TRANSLATIONS,
  hi: HI_TRANSLATIONS,
  id: ID_TRANSLATIONS,
  es: ES_TRANSLATIONS,
  tr: TR_TRANSLATIONS,
  de: DE_TRANSLATIONS,
  it: IT_TRANSLATIONS,
  fa: FA_TRANSLATIONS,
};

export type GameOverKey =
  | 'checkmate_black'
  | 'checkmate_white'
  | 'stalemate'
  | 'threefold'
  | 'insufficient'
  | 'draw';

const GAME_OVER_LABELS: Record<SupportedLanguage, Record<GameOverKey, string>> = {
  ar: {
    checkmate_black: 'كش مات لصالح الأسود',
    checkmate_white: 'كش مات لصالح الأبيض',
    stalemate: 'تعادل بالردب (Stalemate)',
    threefold: 'تعادل بتكرار الوضعية ثلاث مرات',
    insufficient: 'تعادل لعدم كفاية القطع',
    draw: 'تعادل',
  },
  en: {
    checkmate_black: 'Checkmate — Black wins',
    checkmate_white: 'Checkmate — White wins',
    stalemate: 'Draw by Stalemate',
    threefold: 'Draw by Threefold Repetition',
    insufficient: 'Draw by Insufficient Material',
    draw: 'Draw',
  },
  ru: {
    checkmate_black: 'Мат — победа чёрных',
    checkmate_white: 'Мат — победа белых',
    stalemate: 'Ничья (Пат)',
    threefold: 'Ничья (троекратное повторение)',
    insufficient: 'Ничья (недостаточно материала)',
    draw: 'Ничья',
  },
  zh: {
    checkmate_black: '将杀 — 黑方胜',
    checkmate_white: '将杀 — 白方胜',
    stalemate: '逼和 (Stalemate)',
    threefold: '三次重复局面和棋',
    insufficient: '子力不足和棋',
    draw: '和棋',
  },
  fr: {
    checkmate_black: 'Échec et mat — Victoire des Noirs',
    checkmate_white: 'Échec et mat — Victoire des Blancs',
    stalemate: 'Nulle par Pat',
    threefold: 'Nulle par triple répétition',
    insufficient: 'Nulle par matériel insuffisant',
    draw: 'Partie nulle',
  },
  pt: {
    checkmate_black: 'Xeque-mate — Pretas vencem',
    checkmate_white: 'Xeque-mate — Brancas vencem',
    stalemate: 'Empate por Afogamento',
    threefold: 'Empate por Tripla Repetição',
    insufficient: 'Empate por Material Insuficiente',
    draw: 'Empate',
  },
  hi: {
    checkmate_black: 'शहमात — काला पक्ष जीता',
    checkmate_white: 'शहमात — सफ़ेद पक्ष जीता',
    stalemate: 'स्टेलमेट से ड्रॉ',
    threefold: 'तीन बार दोहराव से ड्रॉ',
    insufficient: 'अपर्याप्त मोहरों से ड्रॉ',
    draw: 'ड्रॉ',
  },
  id: {
    checkmate_black: 'Skakmat — Hitam menang',
    checkmate_white: 'Skakmat — Putih menang',
    stalemate: 'Seri karena Pat (Stalemate)',
    threefold: 'Seri karena Pengulangan Tiga Kali',
    insufficient: 'Seri karena Materi Tidak Cukup',
    draw: 'Seri',
  },
  es: {
    checkmate_black: 'Jaque mate — Ganan las negras',
    checkmate_white: 'Jaque mate — Ganan las blancas',
    stalemate: 'Tablas por Ahogado',
    threefold: 'Tablas por Triple Repetición',
    insufficient: 'Tablas por Material Insuficiente',
    draw: 'Tablas',
  },
  tr: {
    checkmate_black: 'Şah Mat — Siyah kazandı',
    checkmate_white: 'Şah Mat — Beyaz kazandı',
    stalemate: 'Pat nedeniyle Berabere',
    threefold: 'Üçlü Tekrar ile Berabere',
    insufficient: 'Yetersiz Materyal ile Berabere',
    draw: 'Berabere',
  },
  de: {
    checkmate_black: 'Schachmatt — Schwarz gewinnt',
    checkmate_white: 'Schachmatt — Weiß gewinnt',
    stalemate: 'Remis durch Patt',
    threefold: 'Remis durch dreifache Stellungswiederholung',
    insufficient: 'Remis durch unzureichendes Material',
    draw: 'Remis',
  },
  it: {
    checkmate_black: 'Scacco matto — Vince il Nero',
    checkmate_white: 'Scacco matto — Vince il Bianco',
    stalemate: 'Patta per Stallo',
    threefold: 'Patta per Triplice Ripetizione',
    insufficient: 'Patta per Materiale Insufficiente',
    draw: 'Patta',
  },
  fa: {
    checkmate_black: 'کیش و مات — سیاه برنده شد',
    checkmate_white: 'کیش و مات — سفید برنده شد',
    stalemate: 'تساوی با پات (Stalemate)',
    threefold: 'تساوی با تکرار سه‌باره وضعیت',
    insufficient: 'تساوی به دلیل کمبود مهره',
    draw: 'مساوی',
  },
};

export function getLocalizedGameOverReason(
  lang: SupportedLanguage,
  key: GameOverKey
): string {
  return GAME_OVER_LABELS[lang]?.[key] ?? GAME_OVER_LABELS.ar[key];
}
