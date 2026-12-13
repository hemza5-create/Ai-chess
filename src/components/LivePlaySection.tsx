import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Chess } from 'chess.js';
import {
  ArrowLeft,
  ArrowRight,
  Bot,
  Check,
  ChevronDown,
  Clock,
  Copy,
  Crown,
  Flag,
  Handshake,
  KeyRound,
  Lightbulb,
  Loader2,
  LogIn,
  Play,
  RefreshCw,
  RotateCcw,
  Settings2,
  Swords,
  Undo2,
  Users,
  X,
} from 'lucide-react';
import {
  doc,
  getDoc,
  onSnapshot,
  serverTimestamp,
  updateDoc,
  writeBatch,
} from 'firebase/firestore';
import { TacticalBoard } from './TacticalBoard.tsx';
import { DualChessClock } from './DualChessClock.tsx';
import { localStockfishEngine } from '../engine/localStockfishEngine.ts';
import { useFirebase } from '../firebase/FirebaseContext.tsx';
import { getDb, handleFirestoreError, OperationType } from '../firebase/firebaseApp.ts';
import {
  createChessMatch,
  detectBrowserCountryCode,
  detectClientPlatform,
  fetchPlayerRankingElo,
  sanitizeMatchCountryCode,
  sanitizeMatchPlayerName,
  STARTING_CHESS_FEN,
  type CloudFriendMatchDoc,
  type TimeControlId,
} from '../firebase/matchService.ts';
import { useLanguage } from '../i18n/LanguageContext.tsx';
import {
  getLocalizedGameOverReason,
  resolveLocalized,
  type BaseLocalizedMap,
  type GameOverKey,
} from '../i18n/translations.ts';
import { playMoveTapSound, playTimeoutFlagSound, unlockAudioContext } from '../utils/soundEffects.ts';
import {
  useFullscreenBodyScrollLock,
  usePersistedBoardFullscreen,
} from '../utils/boardFullscreenState.ts';
import type { BoardOrientation, StockfishAnalysisResult } from '../types/chess.ts';

type MenuView = 'home' | 'friend' | 'bot';
type FriendMode = 'local' | 'online';
type BotTierId = 'weak' | 'beginner' | 'intermediate' | 'advanced' | 'master';
type SidePreference = 'w' | 'b' | 'random';
type MatchPhase = 'menu' | 'waiting_room' | 'playing';

interface TimeControlOption {
  id: TimeControlId;
  minutes: number;
  incrementSec: number;
  initialMs: number;
  incrementMs: number;
  categoryKey: 'bullet' | 'blitz' | 'rapid';
}

const TIME_CONTROL_OPTIONS: TimeControlOption[] = [
  { id: '1+0', minutes: 1, incrementSec: 0, initialMs: 60_000, incrementMs: 0, categoryKey: 'bullet' },
  { id: '3+0', minutes: 3, incrementSec: 0, initialMs: 180_000, incrementMs: 0, categoryKey: 'blitz' },
  { id: '3+2', minutes: 3, incrementSec: 2, initialMs: 180_000, incrementMs: 2_000, categoryKey: 'blitz' },
  { id: '5+0', minutes: 5, incrementSec: 0, initialMs: 300_000, incrementMs: 0, categoryKey: 'blitz' },
  { id: '10+0', minutes: 10, incrementSec: 0, initialMs: 600_000, incrementMs: 0, categoryKey: 'rapid' },
  { id: '15+10', minutes: 15, incrementSec: 10, initialMs: 900_000, incrementMs: 10_000, categoryKey: 'rapid' },
];

interface BotTierConfig {
  id: BotTierId;
  elo: number;
  depth: number;
  multiPv: number;
}

const BOT_TIERS: BotTierConfig[] = [
  { id: 'weak', elo: 500, depth: 1, multiPv: 3 },
  { id: 'beginner', elo: 1000, depth: 4, multiPv: 3 },
  { id: 'intermediate', elo: 1500, depth: 7, multiPv: 2 },
  { id: 'advanced', elo: 2000, depth: 11, multiPv: 2 },
  { id: 'master', elo: 2500, depth: 15, multiPv: 3 },
];

const STARTING_FEN = STARTING_CHESS_FEN;

interface LivePlayText {
  menuTitle: string;
  vsFriendBtn: string;
  vsBotBtn: string;
  startPlayBtn: string;
  creatingRoomBtn: string;
  timeLabelFormat: (minutes: number, inc: number) => string;
  categories: Record<'bullet' | 'blitz' | 'rapid', string>;
  friendSubmodeLabel: string;
  friendLocalBtn: string;
  friendOnlineBtn: string;
  botStrengthLabel: string;
  sideLabel: string;
  sideWhite: string;
  sideRandom: string;
  sideBlack: string;
  joinCodeLabel: string;
  joinCodePlaceholder: string;
  joinCodeBtn: string;
  joiningBtn: string;
  authNoticeTitle: string;
  signInBtn: string;
  guestSignInBtn: string;
  waitingTitle: string;
  waitingDesc: string;
  roomCodeTitle: string;
  copyCodeBtn: string;
  copiedBtn: string;
  cancelRoomBtn: string;
  autoFlipLabel: string;
  backToSetupBtn: string;
  newMatchBtn: string;
  resignBtn: string;
  offerDrawBtn: string;
  drawOfferedByYou: string;
  drawOfferedToYou: string;
  acceptDrawBtn: string;
  declineDrawBtn: string;
  claimTimeoutBtn: string;
  hintBtn: string;
  undoBtn: string;
  movesTitle: string;
  noMovesYet: string;
  botThinking: string;
  yourTurn: string;
  opponentTurn: string;
  turnWhite: string;
  turnBlack: string;
  youLabel: string;
  friendLabel: string;
  playerOneLabel: string;
  playerTwoLabel: string;
  clockLabel: string;
  lowTimeLabel: string;
  timeOutLabel: string;
  startClockLabel: string;
  pauseClockLabel: string;
  resetClockLabel: string;
  soundOnTooltip: string;
  soundOffTooltip: string;
  resignedWhite: string;
  resignedBlack: string;
  timeoutWhiteWin: string;
  timeoutBlackWin: string;
  drawAgreementLabel: string;
  errorRoomNotFound: string;
  errorRoomNotWaiting: string;
  errorOwnRoom: string;
  errorInvalidCode: string;
  errorFirestoreAction: string;
}

const LIVE_PLAY_COPY: BaseLocalizedMap<LivePlayText> = {
  ar: {
    menuTitle: 'مباراة جديدة',
    vsFriendBtn: 'اللعب مع صديق',
    vsBotBtn: 'اللعب ضد البوت',
    startPlayBtn: 'بدء اللعب',
    creatingRoomBtn: 'جاري إنشاء الغرفة...',
    timeLabelFormat: (m, inc) => (inc > 0 ? `${m} د | +${inc} ث (${m}+${inc})` : `${m} دقائق (${m}+0)`),
    categories: { bullet: 'طلقة', blitz: 'خاطف', rapid: 'سريع' },
    friendSubmodeLabel: 'اختر طريقة اللعب مع صديق',
    friendLocalBtn: 'على نفس الجهاز',
    friendOnlineBtn: 'غرفة أونلاين بكود',
    botStrengthLabel: 'مستوى قوة البوت',
    sideLabel: 'لون القطع',
    sideWhite: 'الأبيض',
    sideRandom: 'عشوائي',
    sideBlack: 'الأسود',
    joinCodeLabel: 'أو انضم لغرفة صديق بالكود',
    joinCodePlaceholder: 'كود من 6 أحرف',
    joinCodeBtn: 'انضمام',
    joiningBtn: 'جاري الانضمام...',
    authNoticeTitle: 'سجّل الدخول أو ادخل كضيف لإنشاء غرفة أونلاين',
    signInBtn: 'تسجيل الدخول',
    guestSignInBtn: 'دخول كضيف',
    waitingTitle: 'في انتظار انضمام صديقك',
    waitingDesc: 'شارك هذا الكود مع صديقك ليبدأ اللعب معك مباشرة',
    roomCodeTitle: 'كود الغرفة',
    copyCodeBtn: 'نسخ الكود',
    copiedBtn: 'تم النسخ',
    cancelRoomBtn: 'إلغاء الغرفة',
    autoFlipLabel: 'تدوير الرقعة تلقائياً بعد كل نقلة',
    backToSetupBtn: 'القائمة الرئيسية',
    newMatchBtn: 'مباراة جديدة',
    resignBtn: 'استسلام',
    offerDrawBtn: 'عرض تعادل',
    drawOfferedByYou: 'تم إرسال عرض التعادل',
    drawOfferedToYou: 'صديقك يعرض التعادل',
    acceptDrawBtn: 'قبول',
    declineDrawBtn: 'رفض',
    claimTimeoutBtn: 'إنهاء بالوقت',
    hintBtn: 'تلميح',
    undoBtn: 'تراجع',
    movesTitle: 'سجل النقلات',
    noMovesYet: 'ابدأ أول نقلة على الرقعة',
    botThinking: 'البوت يفكر...',
    yourTurn: 'دورك للعب',
    opponentTurn: 'بانتظار نقلة الخصم',
    turnWhite: 'دور الأبيض',
    turnBlack: 'دور الأسود',
    youLabel: 'أنت',
    friendLabel: 'صديق',
    playerOneLabel: 'اللاعب 1 (أبيض)',
    playerTwoLabel: 'اللاعب 2 (أسود)',
    clockLabel: 'ساعة المباراة',
    lowTimeLabel: 'الوقت ينفد',
    timeOutLabel: 'انتهى الوقت',
    startClockLabel: 'تشغيل',
    pauseClockLabel: 'إيقاف مؤقت',
    resetClockLabel: 'إعادة ضبط',
    soundOnTooltip: 'إيقاف صوت الساعة',
    soundOffTooltip: 'تفعيل صوت الساعة',
    resignedWhite: 'فاز الأسود باستسلام الأبيض',
    resignedBlack: 'فاز الأبيض باستسلام الأسود',
    timeoutWhiteWin: 'فاز الأبيض بانتهاء وقت الأسود',
    timeoutBlackWin: 'فاز الأسود بانتهاء وقت الأبيض',
    drawAgreementLabel: 'تعادل بالاتفاق',
    errorRoomNotFound: 'لم يتم العثور على غرفة بهذا الكود.',
    errorRoomNotWaiting: 'هذه الغرفة بدأت بالفعل أو انتهت.',
    errorOwnRoom: 'لا يمكنك الانضمام إلى غرفتك نفسها.',
    errorInvalidCode: 'أدخل كود غرفة صحيحاً من 6 أحرف أو أرقام.',
    errorFirestoreAction: 'تعذّر الاتصال السحابي. تحقق من تسجيل الدخول ثم أعد المحاولة.',
  },
  en: {
    menuTitle: 'New Game',
    vsFriendBtn: 'Play a Friend',
    vsBotBtn: 'Play Bots',
    startPlayBtn: 'Start Playing',
    creatingRoomBtn: 'Creating room...',
    timeLabelFormat: (m, inc) => (inc > 0 ? `${m} min | +${inc}s` : `${m} min`),
    categories: { bullet: 'Bullet', blitz: 'Blitz', rapid: 'Rapid' },
    friendSubmodeLabel: 'Choose friend match mode',
    friendLocalBtn: 'Same Device',
    friendOnlineBtn: 'Online Room Code',
    botStrengthLabel: 'Bot Strength',
    sideLabel: 'Play As',
    sideWhite: 'White',
    sideRandom: 'Random',
    sideBlack: 'Black',
    joinCodeLabel: 'Or join a friend room with code',
    joinCodePlaceholder: '6-char code',
    joinCodeBtn: 'Join',
    joiningBtn: 'Joining...',
    authNoticeTitle: 'Sign in or continue as guest for online rooms',
    signInBtn: 'Sign In',
    guestSignInBtn: 'Guest',
    waitingTitle: 'Waiting for your friend to join',
    waitingDesc: 'Share this room code with your friend to begin immediately',
    roomCodeTitle: 'Room Code',
    copyCodeBtn: 'Copy Code',
    copiedBtn: 'Copied',
    cancelRoomBtn: 'Cancel Room',
    autoFlipLabel: 'Auto-flip board after move',
    backToSetupBtn: 'Menu',
    newMatchBtn: 'New Match',
    resignBtn: 'Resign',
    offerDrawBtn: 'Offer Draw',
    drawOfferedByYou: 'Draw offer sent',
    drawOfferedToYou: 'Your friend offered a draw',
    acceptDrawBtn: 'Accept',
    declineDrawBtn: 'Decline',
    claimTimeoutBtn: 'Claim Timeout',
    hintBtn: 'Hint',
    undoBtn: 'Undo',
    movesTitle: 'Move History',
    noMovesYet: 'Make the first move on the board',
    botThinking: 'Bot is thinking...',
    yourTurn: 'Your turn',
    opponentTurn: "Opponent's turn",
    turnWhite: 'White to move',
    turnBlack: 'Black to move',
    youLabel: 'You',
    friendLabel: 'Friend',
    playerOneLabel: 'Player 1 (White)',
    playerTwoLabel: 'Player 2 (Black)',
    clockLabel: 'Match Clock',
    lowTimeLabel: 'Low Time',
    timeOutLabel: 'Time Out',
    startClockLabel: 'Resume',
    pauseClockLabel: 'Pause',
    resetClockLabel: 'Reset',
    soundOnTooltip: 'Mute clock alerts',
    soundOffTooltip: 'Enable clock alerts',
    resignedWhite: 'Black wins · White resigned',
    resignedBlack: 'White wins · Black resigned',
    timeoutWhiteWin: 'White wins on time',
    timeoutBlackWin: 'Black wins on time',
    drawAgreementLabel: 'Draw by agreement',
    errorRoomNotFound: 'No room found for this code.',
    errorRoomNotWaiting: 'This room has already started or finished.',
    errorOwnRoom: 'You cannot join your own room.',
    errorInvalidCode: 'Please enter a valid 6-character room code.',
    errorFirestoreAction: 'Cloud sync failed. Please check sign-in and try again.',
  },
  fr: {
    menuTitle: 'Nouvelle partie',
    vsFriendBtn: 'Jouer avec un ami',
    vsBotBtn: 'Jouer contre un Bot',
    startPlayBtn: 'Commencer',
    creatingRoomBtn: 'Création...',
    timeLabelFormat: (m, inc) => (inc > 0 ? `${m} min | +${inc}s` : `${m} min`),
    categories: { bullet: 'Bullet', blitz: 'Blitz', rapid: 'Rapide' },
    friendSubmodeLabel: 'Mode entre amis',
    friendLocalBtn: 'Même appareil',
    friendOnlineBtn: 'Salon en ligne',
    botStrengthLabel: 'Niveau du Bot',
    sideLabel: 'Couleur',
    sideWhite: 'Blancs',
    sideRandom: 'Aléatoire',
    sideBlack: 'Noirs',
    joinCodeLabel: 'Ou rejoindre avec un code',
    joinCodePlaceholder: 'Code à 6 caractères',
    joinCodeBtn: 'Rejoindre',
    joiningBtn: 'Connexion...',
    authNoticeTitle: 'Connectez-vous ou continuez en invité',
    signInBtn: 'Connexion',
    guestSignInBtn: 'Invité',
    waitingTitle: 'En attente de votre ami',
    waitingDesc: 'Partagez ce code pour démarrer immédiatement',
    roomCodeTitle: 'Code du salon',
    copyCodeBtn: 'Copier',
    copiedBtn: 'Copié',
    cancelRoomBtn: 'Annuler',
    autoFlipLabel: 'Retourner l’échiquier automatiquement',
    backToSetupBtn: 'Menu',
    newMatchBtn: 'Nouvelle partie',
    resignBtn: 'Abandonner',
    offerDrawBtn: 'Proposer nulle',
    drawOfferedByYou: 'Offre envoyée',
    drawOfferedToYou: 'Votre ami propose la nulle',
    acceptDrawBtn: 'Accepter',
    declineDrawBtn: 'Refuser',
    claimTimeoutBtn: 'Temps écoulé',
    hintBtn: 'Indice',
    undoBtn: 'Annuler',
    movesTitle: 'Coups joués',
    noMovesYet: 'Jouez le premier coup',
    botThinking: 'Le bot réfléchit...',
    yourTurn: 'À votre tour',
    opponentTurn: 'Tour adverse',
    turnWhite: 'Trait aux Blancs',
    turnBlack: 'Trait aux Noirs',
    youLabel: 'Vous',
    friendLabel: 'Ami',
    playerOneLabel: 'Joueur 1 (Blancs)',
    playerTwoLabel: 'Joueur 2 (Noirs)',
    clockLabel: 'Pendule',
    lowTimeLabel: 'Temps faible',
    timeOutLabel: 'Temps écoulé',
    startClockLabel: 'Reprendre',
    pauseClockLabel: 'Pause',
    resetClockLabel: 'Réinitialiser',
    soundOnTooltip: 'Couper le son',
    soundOffTooltip: 'Activer le son',
    resignedWhite: 'Les Noirs gagnent par abandon',
    resignedBlack: 'Les Blancs gagnent par abandon',
    timeoutWhiteWin: 'Les Blancs gagnent au temps',
    timeoutBlackWin: 'Les Noirs gagnent au temps',
    drawAgreementLabel: 'Nulle par accord',
    errorRoomNotFound: 'Salon introuvable.',
    errorRoomNotWaiting: 'Ce salon a déjà commencé.',
    errorOwnRoom: 'Impossible de rejoindre votre propre salon.',
    errorInvalidCode: 'Code à 6 caractères invalide.',
    errorFirestoreAction: 'Erreur de synchronisation cloud.',
  },
  ru: {
    menuTitle: 'Новая игра',
    vsFriendBtn: 'Сыграть с другом',
    vsBotBtn: 'Играть с ботом',
    startPlayBtn: 'Начать игру',
    creatingRoomBtn: 'Создание...',
    timeLabelFormat: (m, inc) => (inc > 0 ? `${m} мин | +${inc}с` : `${m} мин`),
    categories: { bullet: 'Пуля', blitz: 'Блиц', rapid: 'Рапид' },
    friendSubmodeLabel: 'Режим с другом',
    friendLocalBtn: 'На одном экране',
    friendOnlineBtn: 'Комната по коду',
    botStrengthLabel: 'Уровень бота',
    sideLabel: 'Цвет фигур',
    sideWhite: 'Белые',
    sideRandom: 'Случайно',
    sideBlack: 'Чёрные',
    joinCodeLabel: 'Или войти по коду комнаты',
    joinCodePlaceholder: '6 символов',
    joinCodeBtn: 'Войти',
    joiningBtn: 'Вход...',
    authNoticeTitle: 'Войдите в аккаунт или как гость для онлайн-комнаты',
    signInBtn: 'Войти',
    guestSignInBtn: 'Гость',
    waitingTitle: 'Ожидание друга',
    waitingDesc: 'Отправьте этот код другу для начала партии',
    roomCodeTitle: 'Код комнаты',
    copyCodeBtn: 'Копировать',
    copiedBtn: 'Скопировано',
    cancelRoomBtn: 'Отмена',
    autoFlipLabel: 'Автоповорот доски',
    backToSetupBtn: 'Меню',
    newMatchBtn: 'Новая игра',
    resignBtn: 'Сдаться',
    offerDrawBtn: 'Ничья',
    drawOfferedByYou: 'Предложение отправлено',
    drawOfferedToYou: 'Друг предлагает ничью',
    acceptDrawBtn: 'Принять',
    declineDrawBtn: 'Отклонить',
    claimTimeoutBtn: 'Просрочка времени',
    hintBtn: 'Подсказка',
    undoBtn: 'Отменить',
    movesTitle: 'История ходов',
    noMovesYet: 'Сделайте первый ход',
    botThinking: 'Бот думает...',
    yourTurn: 'Ваш ход',
    opponentTurn: 'Ход соперника',
    turnWhite: 'Ход белых',
    turnBlack: 'Ход чёрных',
    youLabel: 'Вы',
    friendLabel: 'Друг',
    playerOneLabel: 'Игрок 1 (Белые)',
    playerTwoLabel: 'Игрок 2 (Чёрные)',
    clockLabel: 'Часы',
    lowTimeLabel: 'Мало времени',
    timeOutLabel: 'Время вышло',
    startClockLabel: 'Старт',
    pauseClockLabel: 'Пауза',
    resetClockLabel: 'Сброс',
    soundOnTooltip: 'Отключить звук',
    soundOffTooltip: 'Включить звук',
    resignedWhite: 'Чёрные победили (сдача белых)',
    resignedBlack: 'Белые победили (сдача чёрных)',
    timeoutWhiteWin: 'Белые победили по времени',
    timeoutBlackWin: 'Чёрные победили по времени',
    drawAgreementLabel: 'Ничья по соглашению',
    errorRoomNotFound: 'Комната не найдена.',
    errorRoomNotWaiting: 'Комната уже занята или завершена.',
    errorOwnRoom: 'Нельзя войти в собственную комнату.',
    errorInvalidCode: 'Введите 6-значный код.',
    errorFirestoreAction: 'Ошибка подключения.',
  },
  zh: {
    menuTitle: '新对局',
    vsFriendBtn: '与好友对战',
    vsBotBtn: '对战电脑',
    startPlayBtn: '开始游戏',
    creatingRoomBtn: '正在创建...',
    timeLabelFormat: (m, inc) => (inc > 0 ? `${m} 分钟 | +${inc}秒` : `${m} 分钟`),
    categories: { bullet: '超快棋', blitz: '快棋', rapid: '慢快棋' },
    friendSubmodeLabel: '选择好友对战模式',
    friendLocalBtn: '同机对战',
    friendOnlineBtn: '在线房间码',
    botStrengthLabel: '电脑强度',
    sideLabel: '执子颜色',
    sideWhite: '白棋',
    sideRandom: '随机',
    sideBlack: '黑棋',
    joinCodeLabel: '或输入好友邀请码加入',
    joinCodePlaceholder: '6位房间码',
    joinCodeBtn: '加入',
    joiningBtn: '正在加入...',
    authNoticeTitle: '请先登录或访客进入以创建在线房间',
    signInBtn: '登录',
    guestSignInBtn: '访客',
    waitingTitle: '等待好友加入',
    waitingDesc: '分享此房间码即可立即开始',
    roomCodeTitle: '房间码',
    copyCodeBtn: '复制',
    copiedBtn: '已复制',
    cancelRoomBtn: '取消房间',
    autoFlipLabel: '自动翻转棋盘',
    backToSetupBtn: '菜单',
    newMatchBtn: '新对局',
    resignBtn: '认输',
    offerDrawBtn: '提和',
    drawOfferedByYou: '已发送和棋请求',
    drawOfferedToYou: '好友请求和棋',
    acceptDrawBtn: '同意',
    declineDrawBtn: '拒绝',
    claimTimeoutBtn: '判超时',
    hintBtn: '提示',
    undoBtn: '悔棋',
    movesTitle: '棋步记录',
    noMovesYet: '走第一步开始对局',
    botThinking: '电脑思考中...',
    yourTurn: '轮到您',
    opponentTurn: '等待对手',
    turnWhite: '白方回合',
    turnBlack: '黑方回合',
    youLabel: '您',
    friendLabel: '好友',
    playerOneLabel: '玩家 1 (白)',
    playerTwoLabel: '玩家 2 (黑)',
    clockLabel: '棋钟',
    lowTimeLabel: '时间紧张',
    timeOutLabel: '超时',
    startClockLabel: '继续',
    pauseClockLabel: '暂停',
    resetClockLabel: '重置',
    soundOnTooltip: '静音',
    soundOffTooltip: '开启声音',
    resignedWhite: '白方认输 · 黑方胜',
    resignedBlack: '黑方认输 · 白方胜',
    timeoutWhiteWin: '白方超时胜',
    timeoutBlackWin: '黑方超时胜',
    drawAgreementLabel: '协议和棋',
    errorRoomNotFound: '未找到该房间。',
    errorRoomNotWaiting: '该房间已开始或结束。',
    errorOwnRoom: '不能加入自己创建的房间。',
    errorInvalidCode: '请输入6位房间码。',
    errorFirestoreAction: '云端连接失败。',
  },
  es: {
    menuTitle: 'Nueva partida',
    vsFriendBtn: 'Jugar con un amigo',
    vsBotBtn: 'Jugar contra Bots',
    startPlayBtn: 'Empezar a jugar',
    creatingRoomBtn: 'Creando sala...',
    timeLabelFormat: (m, inc) => (inc > 0 ? `${m} min | +${inc}s` : `${m} min`),
    categories: { bullet: 'Bala', blitz: 'Blitz', rapid: 'Rápida' },
    friendSubmodeLabel: 'Modo con amigo',
    friendLocalBtn: 'Mismo dispositivo',
    friendOnlineBtn: 'Sala con código',
    botStrengthLabel: 'Fuerza del Bot',
    sideLabel: 'Tu color',
    sideWhite: 'Blancas',
    sideRandom: 'Aleatorio',
    sideBlack: 'Negras',
    joinCodeLabel: 'O únete con un código',
    joinCodePlaceholder: 'Código de 6',
    joinCodeBtn: 'Unirse',
    joiningBtn: 'Entrando...',
    authNoticeTitle: 'Inicia sesión o entra como invitado para salas online',
    signInBtn: 'Iniciar sesión',
    guestSignInBtn: 'Invitado',
    waitingTitle: 'Esperando a tu amigo',
    waitingDesc: 'Comparte este código para comenzar al instante',
    roomCodeTitle: 'Código de sala',
    copyCodeBtn: 'Copiar',
    copiedBtn: 'Copiado',
    cancelRoomBtn: 'Cancelar',
    autoFlipLabel: 'Girar tablero automáticamente',
    backToSetupBtn: 'Menú',
    newMatchBtn: 'Nueva partida',
    resignBtn: 'Rendirse',
    offerDrawBtn: 'Ofrecer tablas',
    drawOfferedByYou: 'Oferta enviada',
    drawOfferedToYou: 'Tu amigo ofrece tablas',
    acceptDrawBtn: 'Aceptar',
    declineDrawBtn: 'Rechazar',
    claimTimeoutBtn: 'Reclamar tiempo',
    hintBtn: 'Pista',
    undoBtn: 'Deshacer',
    movesTitle: 'Jugadas',
    noMovesYet: 'Haz la primera jugada',
    botThinking: 'El bot está pensando...',
    yourTurn: 'Tu turno',
    opponentTurn: 'Turno del oponente',
    turnWhite: 'Turno de Blancas',
    turnBlack: 'Turno de Negras',
    youLabel: 'Tú',
    friendLabel: 'Amigo',
    playerOneLabel: 'Jugador 1 (Blancas)',
    playerTwoLabel: 'Jugador 2 (Negras)',
    clockLabel: 'Reloj',
    lowTimeLabel: 'Poco tiempo',
    timeOutLabel: 'Tiempo agotado',
    startClockLabel: 'Reanudar',
    pauseClockLabel: 'Pausar',
    resetClockLabel: 'Reiniciar',
    soundOnTooltip: 'Silenciar',
    soundOffTooltip: 'Sonido',
    resignedWhite: 'Ganan Negras por abandono',
    resignedBlack: 'Ganan Blancas por abandono',
    timeoutWhiteWin: 'Ganan Blancas por tiempo',
    timeoutBlackWin: 'Ganan Negras por tiempo',
    drawAgreementLabel: 'Tablas por acuerdo',
    errorRoomNotFound: 'Sala no encontrada.',
    errorRoomNotWaiting: 'Sala ya iniciada o finalizada.',
    errorOwnRoom: 'No puedes unirte a tu propia sala.',
    errorInvalidCode: 'Código de 6 caracteres inválido.',
    errorFirestoreAction: 'Error de conexión.',
  },
  de: {
    menuTitle: 'Neue Partie',
    vsFriendBtn: 'Mit Freund spielen',
    vsBotBtn: 'Gegen Bots spielen',
    startPlayBtn: 'Spiel starten',
    creatingRoomBtn: 'Erstelle Raum...',
    timeLabelFormat: (m, inc) => (inc > 0 ? `${m} Min | +${inc}s` : `${m} Min`),
    categories: { bullet: 'Bullet', blitz: 'Blitz', rapid: 'Schnell' },
    friendSubmodeLabel: 'Freundesmodus wählen',
    friendLocalBtn: 'Selbes Gerät',
    friendOnlineBtn: 'Online-Raumcode',
    botStrengthLabel: 'Bot-Stärke',
    sideLabel: 'Farbe',
    sideWhite: 'Weiß',
    sideRandom: 'Zufall',
    sideBlack: 'Schwarz',
    joinCodeLabel: 'Oder mit Code beitreten',
    joinCodePlaceholder: '6-stelliger Code',
    joinCodeBtn: 'Beitreten',
    joiningBtn: 'Trete bei...',
    authNoticeTitle: 'Anmelden oder als Gast fortfahren für Online-Räume',
    signInBtn: 'Anmelden',
    guestSignInBtn: 'Gast',
    waitingTitle: 'Warte auf deinen Freund',
    waitingDesc: 'Teile diesen Code, damit die Partie sofort startet',
    roomCodeTitle: 'Raumcode',
    copyCodeBtn: 'Kopieren',
    copiedBtn: 'Kopiert',
    cancelRoomBtn: 'Abbrechen',
    autoFlipLabel: 'Brett automatisch drehen',
    backToSetupBtn: 'Menü',
    newMatchBtn: 'Neue Partie',
    resignBtn: 'Aufgeben',
    offerDrawBtn: 'Remis',
    drawOfferedByYou: 'Angebot gesendet',
    drawOfferedToYou: 'Freund bietet Remis an',
    acceptDrawBtn: 'Annehmen',
    declineDrawBtn: 'Ablehnen',
    claimTimeoutBtn: 'Zeit ablaufen',
    hintBtn: 'Hinweis',
    undoBtn: 'Zurück',
    movesTitle: 'Zugliste',
    noMovesYet: 'Ersten Zug ausführen',
    botThinking: 'Bot denkt...',
    yourTurn: 'Du bist dran',
    opponentTurn: 'Gegner am Zug',
    turnWhite: 'Weiß am Zug',
    turnBlack: 'Schwarz am Zug',
    youLabel: 'Du',
    friendLabel: 'Freund',
    playerOneLabel: 'Spieler 1 (Weiß)',
    playerTwoLabel: 'Spieler 2 (Schwarz)',
    clockLabel: 'Uhr',
    lowTimeLabel: 'Wenig Zeit',
    timeOutLabel: 'Zeit abgelaufen',
    startClockLabel: 'Start',
    pauseClockLabel: 'Pause',
    resetClockLabel: 'Reset',
    soundOnTooltip: 'Ton aus',
    soundOffTooltip: 'Ton an',
    resignedWhite: 'Schwarz gewinnt durch Aufgabe',
    resignedBlack: 'Weiß gewinnt durch Aufgabe',
    timeoutWhiteWin: 'Weiß gewinnt auf Zeit',
    timeoutBlackWin: 'Schwarz gewinnt auf Zeit',
    drawAgreementLabel: 'Remis durch Einigung',
    errorRoomNotFound: 'Raum nicht gefunden.',
    errorRoomNotWaiting: 'Raum läuft bereits.',
    errorOwnRoom: 'Eigener Raum nicht beitretbar.',
    errorInvalidCode: 'Ungültiger 6-stelliger Code.',
    errorFirestoreAction: 'Cloud-Fehler.',
  },
  it: {
    menuTitle: 'Nuova partita',
    vsFriendBtn: 'Gioca con un amico',
    vsBotBtn: 'Gioca contro i Bot',
    startPlayBtn: 'Inizia a giocare',
    creatingRoomBtn: 'Creazione...',
    timeLabelFormat: (m, inc) => (inc > 0 ? `${m} min | +${inc}s` : `${m} min`),
    categories: { bullet: 'Bullet', blitz: 'Blitz', rapid: 'Rapida' },
    friendSubmodeLabel: 'Modalità con amico',
    friendLocalBtn: 'Stesso dispositivo',
    friendOnlineBtn: 'Stanza con codice',
    botStrengthLabel: 'Forza Bot',
    sideLabel: 'Colore',
    sideWhite: 'Bianco',
    sideRandom: 'Casuale',
    sideBlack: 'Nero',
    joinCodeLabel: 'Oppure unisciti con codice',
    joinCodePlaceholder: 'Codice 6 car.',
    joinCodeBtn: 'Entra',
    joiningBtn: 'Accesso...',
    authNoticeTitle: 'Accedi o continua come ospite per stanze online',
    signInBtn: 'Accedi',
    guestSignInBtn: 'Ospite',
    waitingTitle: 'In attesa del tuo amico',
    waitingDesc: 'Condividi questo codice per iniziare',
    roomCodeTitle: 'Codice stanza',
    copyCodeBtn: 'Copia',
    copiedBtn: 'Copiato',
    cancelRoomBtn: 'Annulla',
    autoFlipLabel: 'Ruota scacchiera automaticamente',
    backToSetupBtn: 'Menu',
    newMatchBtn: 'Nuova partita',
    resignBtn: 'Abbandona',
    offerDrawBtn: 'Offri patta',
    drawOfferedByYou: 'Offerta inviata',
    drawOfferedToYou: 'Il tuo amico offre patta',
    acceptDrawBtn: 'Accetta',
    declineDrawBtn: 'Rifiuta',
    claimTimeoutBtn: 'Tempo scaduto',
    hintBtn: 'Suggerimento',
    undoBtn: 'Annulla',
    movesTitle: 'Mosse',
    noMovesYet: 'Fai la prima mossa',
    botThinking: 'Il bot sta pensando...',
    yourTurn: 'Tocca a te',
    opponentTurn: 'Turno avversario',
    turnWhite: 'Bianco',
    turnBlack: 'Nero',
    youLabel: 'Tu',
    friendLabel: 'Amico',
    playerOneLabel: 'Giocatore 1 (Bianco)',
    playerTwoLabel: 'Giocatore 2 (Nero)',
    clockLabel: 'Orologio',
    lowTimeLabel: 'Poco tempo',
    timeOutLabel: 'Tempo scaduto',
    startClockLabel: 'Riprendi',
    pauseClockLabel: 'Pausa',
    resetClockLabel: 'Reimposta',
    soundOnTooltip: 'Muto',
    soundOffTooltip: 'Audio',
    resignedWhite: 'Vince il Nero per abbandono',
    resignedBlack: 'Vince il Bianco per abbandono',
    timeoutWhiteWin: 'Vince il Bianco per tempo',
    timeoutBlackWin: 'Vince il Nero per tempo',
    drawAgreementLabel: 'Patta per accordo',
    errorRoomNotFound: 'Stanza non trovata.',
    errorRoomNotWaiting: 'Stanza già avviata o conclusa.',
    errorOwnRoom: 'Non puoi entrare nella tua stanza.',
    errorInvalidCode: 'Codice non valido.',
    errorFirestoreAction: 'Errore cloud.',
  },
  pt: {
    menuTitle: 'Nova partida',
    vsFriendBtn: 'Jogar com amigo',
    vsBotBtn: 'Jogar contra Bots',
    startPlayBtn: 'Começar a jogar',
    creatingRoomBtn: 'Criando...',
    timeLabelFormat: (m, inc) => (inc > 0 ? `${m} min | +${inc}s` : `${m} min`),
    categories: { bullet: 'Bullet', blitz: 'Blitz', rapid: 'Rápido' },
    friendSubmodeLabel: 'Modo com amigo',
    friendLocalBtn: 'Mesmo dispositivo',
    friendOnlineBtn: 'Sala com código',
    botStrengthLabel: 'Força do Bot',
    sideLabel: 'Cor',
    sideWhite: 'Brancas',
    sideRandom: 'Aleatório',
    sideBlack: 'Pretas',
    joinCodeLabel: 'Ou entre com o código',
    joinCodePlaceholder: 'Código 6 car.',
    joinCodeBtn: 'Entrar',
    joiningBtn: 'Entrando...',
    authNoticeTitle: 'Entre ou continue como convidado',
    signInBtn: 'Entrar',
    guestSignInBtn: 'Convidado',
    waitingTitle: 'Aguardando seu amigo',
    waitingDesc: 'Compartilhe este código para iniciar',
    roomCodeTitle: 'Código da sala',
    copyCodeBtn: 'Copiar',
    copiedBtn: 'Copiado',
    cancelRoomBtn: 'Cancelar',
    autoFlipLabel: 'Girar tabuleiro automaticamente',
    backToSetupBtn: 'Menu',
    newMatchBtn: 'Nova partida',
    resignBtn: 'Desistir',
    offerDrawBtn: 'Empate',
    drawOfferedByYou: 'Proposta enviada',
    drawOfferedToYou: 'Amigo propôs empate',
    acceptDrawBtn: 'Aceitar',
    declineDrawBtn: 'Recusar',
    claimTimeoutBtn: 'Tempo esgotado',
    hintBtn: 'Dica',
    undoBtn: 'Desfazer',
    movesTitle: 'Lances',
    noMovesYet: 'Faça o primeiro lance',
    botThinking: 'Bot pensando...',
    yourTurn: 'Sua vez',
    opponentTurn: 'Vez do oponente',
    turnWhite: 'Brancas',
    turnBlack: 'Pretas',
    youLabel: 'Você',
    friendLabel: 'Amigo',
    playerOneLabel: 'Jogador 1 (Brancas)',
    playerTwoLabel: 'Jogador 2 (Pretas)',
    clockLabel: 'Relógio',
    lowTimeLabel: 'Tempo baixo',
    timeOutLabel: 'Esgotado',
    startClockLabel: 'Retomar',
    pauseClockLabel: 'Pausar',
    resetClockLabel: 'Reiniciar',
    soundOnTooltip: 'Silenciar',
    soundOffTooltip: 'Ativar som',
    resignedWhite: 'Pretas vencem por desistência',
    resignedBlack: 'Brancas vencem por desistência',
    timeoutWhiteWin: 'Brancas vencem no tempo',
    timeoutBlackWin: 'Pretas vencem no tempo',
    drawAgreementLabel: 'Empate por acordo',
    errorRoomNotFound: 'Sala não encontrada.',
    errorRoomNotWaiting: 'Sala já iniciada.',
    errorOwnRoom: 'Não pode entrar na própria sala.',
    errorInvalidCode: 'Código inválido.',
    errorFirestoreAction: 'Erro de conexão.',
  },
  tr: {
    menuTitle: 'Yeni Oyun',
    vsFriendBtn: 'Arkadaşla Oyna',
    vsBotBtn: 'Botlara Karşı Oyna',
    startPlayBtn: 'Oyuna Başla',
    creatingRoomBtn: 'Oluşturuluyor...',
    timeLabelFormat: (m, inc) => (inc > 0 ? `${m} dk | +${inc}sn` : `${m} dk`),
    categories: { bullet: 'Bullet', blitz: 'Yıldırım', rapid: 'Hızlı' },
    friendSubmodeLabel: 'Arkadaşla oyun modu',
    friendLocalBtn: 'Aynı Cihaz',
    friendOnlineBtn: 'Çevrimiçi Oda',
    botStrengthLabel: 'Bot Gücü',
    sideLabel: 'Taş Rengi',
    sideWhite: 'Beyaz',
    sideRandom: 'Rastgele',
    sideBlack: 'Siyah',
    joinCodeLabel: 'Veya oda koduyla katıl',
    joinCodePlaceholder: '6 haneli kod',
    joinCodeBtn: 'Katıl',
    joiningBtn: 'Katılıyor...',
    authNoticeTitle: 'Çevrimiçi oda için giriş yapın veya misafir olarak devam edin',
    signInBtn: 'Giriş Yap',
    guestSignInBtn: 'Misafir',
    waitingTitle: 'Arkadaşınız bekleniyor',
    waitingDesc: 'Başlamak için bu kodu paylaşın',
    roomCodeTitle: 'Oda Kodu',
    copyCodeBtn: 'Kopyala',
    copiedBtn: 'Kopyalandı',
    cancelRoomBtn: 'İptal',
    autoFlipLabel: 'Tahtayı otomatik çevir',
    backToSetupBtn: 'Menü',
    newMatchBtn: 'Yeni Oyun',
    resignBtn: 'Terk Et',
    offerDrawBtn: 'Beraberlik',
    drawOfferedByYou: 'Teklif gönderildi',
    drawOfferedToYou: 'Arkadaşınız beraberlik teklif etti',
    acceptDrawBtn: 'Kabul Et',
    declineDrawBtn: 'Reddet',
    claimTimeoutBtn: 'Süre Doldu',
    hintBtn: 'İpucu',
    undoBtn: 'Geri Al',
    movesTitle: 'Hamleler',
    noMovesYet: 'İlk hamleyi yapın',
    botThinking: 'Bot düşünüyor...',
    yourTurn: 'Sıra sizde',
    opponentTurn: 'Rakibin sırası',
    turnWhite: 'Beyaz',
    turnBlack: 'Siyah',
    youLabel: 'Siz',
    friendLabel: 'Arkadaş',
    playerOneLabel: 'Oyuncu 1 (Beyaz)',
    playerTwoLabel: 'Oyuncu 2 (Siyah)',
    clockLabel: 'Oyun Saati',
    lowTimeLabel: 'Süre Azaldı',
    timeOutLabel: 'Süre Doldu',
    startClockLabel: 'Devam',
    pauseClockLabel: 'Duraklat',
    resetClockLabel: 'Sıfırla',
    soundOnTooltip: 'Sesi kapat',
    soundOffTooltip: 'Sesi aç',
    resignedWhite: 'Siyah kazandı · Beyaz terk etti',
    resignedBlack: 'Beyaz kazandı · Siyah terk etti',
    timeoutWhiteWin: 'Beyaz süreyle kazandı',
    timeoutBlackWin: 'Siyah süreyle kazandı',
    drawAgreementLabel: 'Anlaşmalı beraberlik',
    errorRoomNotFound: 'Oda bulunamadı.',
    errorRoomNotWaiting: 'Oda zaten başlamış.',
    errorOwnRoom: 'Kendi odanıza katılamazsınız.',
    errorInvalidCode: 'Geçersiz 6 haneli kod.',
    errorFirestoreAction: 'Bağlantı hatası.',
  },
  id: {
    menuTitle: 'Laga Baru',
    vsFriendBtn: 'Main dengan Teman',
    vsBotBtn: 'Lawan Bot',
    startPlayBtn: 'Mulai Bermain',
    creatingRoomBtn: 'Membuat ruang...',
    timeLabelFormat: (m, inc) => (inc > 0 ? `${m} mnt | +${inc}d` : `${m} menit`),
    categories: { bullet: 'Bullet', blitz: 'Blitz', rapid: 'Rapid' },
    friendSubmodeLabel: 'Mode bersama teman',
    friendLocalBtn: 'Perangkat Sama',
    friendOnlineBtn: 'Kode Ruang Daring',
    botStrengthLabel: 'Kekuatan Bot',
    sideLabel: 'Warna Bidak',
    sideWhite: 'Putih',
    sideRandom: 'Acak',
    sideBlack: 'Hitam',
    joinCodeLabel: 'Atau gabung dengan kode',
    joinCodePlaceholder: 'Kode 6 huruf',
    joinCodeBtn: 'Gabung',
    joiningBtn: 'Bergabung...',
    authNoticeTitle: 'Masuk atau lanjut sebagai tamu',
    signInBtn: 'Masuk',
    guestSignInBtn: 'Tamu',
    waitingTitle: 'Menunggu teman',
    waitingDesc: 'Bagikan kode ini untuk segera mulai',
    roomCodeTitle: 'Kode Ruang',
    copyCodeBtn: 'Salin',
    copiedBtn: 'Tersalin',
    cancelRoomBtn: 'Batal',
    autoFlipLabel: 'Putar papan otomatis',
    backToSetupBtn: 'Menu',
    newMatchBtn: 'Laga Baru',
    resignBtn: 'Menyerah',
    offerDrawBtn: 'Tawar Seri',
    drawOfferedByYou: 'Tawaran terkirim',
    drawOfferedToYou: 'Teman menawarkan seri',
    acceptDrawBtn: 'Terima',
    declineDrawBtn: 'Tolak',
    claimTimeoutBtn: 'Klaim Waktu',
    hintBtn: 'Petunjuk',
    undoBtn: 'Urungkan',
    movesTitle: 'Riwayat Langkah',
    noMovesYet: 'Lakukan langkah pertama',
    botThinking: 'Bot berpikir...',
    yourTurn: 'Giliran Anda',
    opponentTurn: 'Giliran lawan',
    turnWhite: 'Putih',
    turnBlack: 'Hitam',
    youLabel: 'Anda',
    friendLabel: 'Teman',
    playerOneLabel: 'Pemain 1 (Putih)',
    playerTwoLabel: 'Pemain 2 (Hitam)',
    clockLabel: 'Jam Catur',
    lowTimeLabel: 'Waktu Menipis',
    timeOutLabel: 'Waktu Habis',
    startClockLabel: 'Lanjut',
    pauseClockLabel: 'Jeda',
    resetClockLabel: 'Reset',
    soundOnTooltip: 'Bisukan',
    soundOffTooltip: 'Suara',
    resignedWhite: 'Hitam menang · Putih menyerah',
    resignedBlack: 'Putih menang · Hitam menyerah',
    timeoutWhiteWin: 'Putih menang waktu',
    timeoutBlackWin: 'Hitam menang waktu',
    drawAgreementLabel: 'Seri disepakati',
    errorRoomNotFound: 'Ruang tidak ditemukan.',
    errorRoomNotWaiting: 'Ruang sudah dimulai.',
    errorOwnRoom: 'Tidak bisa masuk ruang sendiri.',
    errorInvalidCode: 'Kode 6 karakter tidak valid.',
    errorFirestoreAction: 'Gagal terhubung ke cloud.',
  },
  hi: {
    menuTitle: 'नया खेल',
    vsFriendBtn: 'मित्र के साथ खेलें',
    vsBotBtn: 'बॉट से खेलें',
    startPlayBtn: 'खेलना शुरू करें',
    creatingRoomBtn: 'रूम बन रहा है...',
    timeLabelFormat: (m, inc) => (inc > 0 ? `${m} मि | +${inc}से` : `${m} मिनट`),
    categories: { bullet: 'बुलेट', blitz: 'ब्लिट्ज़', rapid: 'रैपिड' },
    friendSubmodeLabel: 'मित्र मोड चुनें',
    friendLocalBtn: 'एक ही डिवाइस',
    friendOnlineBtn: 'ऑनलाइन रूम कोड',
    botStrengthLabel: 'बॉट क्षमता',
    sideLabel: 'मोहरों का रंग',
    sideWhite: 'सफ़ेद',
    sideRandom: 'रैंडम',
    sideBlack: 'काला',
    joinCodeLabel: 'या कोड से जुड़ें',
    joinCodePlaceholder: '6-अक्षर कोड',
    joinCodeBtn: 'जुड़ें',
    joiningBtn: 'जुड़ रहा है...',
    authNoticeTitle: 'ऑनलाइन रूम के लिए साइन इन करें या अतिथि चुनें',
    signInBtn: 'साइन इन',
    guestSignInBtn: 'अतिथि',
    waitingTitle: 'मित्र की प्रतीक्षा',
    waitingDesc: 'मैच शुरू करने के लिए कोड साझा करें',
    roomCodeTitle: 'रूम कोड',
    copyCodeBtn: 'कॉपी',
    copiedBtn: 'कॉपी हुआ',
    cancelRoomBtn: 'रद्द करें',
    autoFlipLabel: 'बोर्ड स्वतः घुमाएँ',
    backToSetupBtn: 'मेनू',
    newMatchBtn: 'नया मैच',
    resignBtn: 'हार मानें',
    offerDrawBtn: 'ड्रॉ प्रस्ताव',
    drawOfferedByYou: 'प्रस्ताव भेजा गया',
    drawOfferedToYou: 'मित्र ने ड्रॉ का प्रस्ताव दिया',
    acceptDrawBtn: 'स्वीकार',
    declineDrawBtn: 'अस्वीकार',
    claimTimeoutBtn: 'समय समाप्त',
    hintBtn: 'संकेत',
    undoBtn: 'वापस',
    movesTitle: 'चालें',
    noMovesYet: 'पहली चाल चलें',
    botThinking: 'बॉट सोच रहा है...',
    yourTurn: 'आपकी बारी',
    opponentTurn: 'प्रतिद्वंद्वी की बारी',
    turnWhite: 'सफ़ेद',
    turnBlack: 'काला',
    youLabel: 'आप',
    friendLabel: 'मित्र',
    playerOneLabel: 'खिलाड़ी 1 (सफ़ेद)',
    playerTwoLabel: 'खिलाड़ी 2 (काला)',
    clockLabel: 'घड़ी',
    lowTimeLabel: 'कम समय',
    timeOutLabel: 'समय समाप्त',
    startClockLabel: 'चलाएँ',
    pauseClockLabel: 'रोकें',
    resetClockLabel: 'रीसेट',
    soundOnTooltip: 'म्यूट',
    soundOffTooltip: 'ध्वनि',
    resignedWhite: 'काला जीता',
    resignedBlack: 'सफ़ेद जीता',
    timeoutWhiteWin: 'सफ़ेद समय से जीता',
    timeoutBlackWin: 'काला समय से जीता',
    drawAgreementLabel: 'सहमति से ड्रॉ',
    errorRoomNotFound: 'रूम नहीं मिला।',
    errorRoomNotWaiting: 'रूम पहले से शुरू है।',
    errorOwnRoom: 'अपने रूम में नहीं जुड़ सकते।',
    errorInvalidCode: 'सही 6-अक्षर कोड दर्ज करें।',
    errorFirestoreAction: 'क्लाउड कनेक्शन विफल।',
  },
  fa: {
    menuTitle: 'بازی جدید',
    vsFriendBtn: 'بازی با دوست',
    vsBotBtn: 'بازی با ربات',
    startPlayBtn: 'شروع بازی',
    creatingRoomBtn: 'در حال ساخت اتاق...',
    timeLabelFormat: (m, inc) => (inc > 0 ? `${m} د | +${inc}ث` : `${m} دقیقه`),
    categories: { bullet: 'بولت', blitz: 'بلیتز', rapid: 'سریع' },
    friendSubmodeLabel: 'حالت بازی با دوست',
    friendLocalBtn: 'روی همین دستگاه',
    friendOnlineBtn: 'اتاق آنلاین با کد',
    botStrengthLabel: 'قدرت ربات',
    sideLabel: 'رنگ مهره‌ها',
    sideWhite: 'سفید',
    sideRandom: 'تصادفی',
    sideBlack: 'سیاه',
    joinCodeLabel: 'یا با کد وارد شوید',
    joinCodePlaceholder: 'کد ۶ کاراکتری',
    joinCodeBtn: 'ورود',
    joiningBtn: 'در حال ورود...',
    authNoticeTitle: 'برای اتاق آنلاین وارد شوید یا مهمان ادامه دهید',
    signInBtn: 'ورود',
    guestSignInBtn: 'مهمان',
    waitingTitle: 'در انتظار دوست شما',
    waitingDesc: 'این کد را برای دوست خود ارسال کنید',
    roomCodeTitle: 'کد اتاق',
    copyCodeBtn: 'کپی',
    copiedBtn: 'کپی شد',
    cancelRoomBtn: 'لغو',
    autoFlipLabel: 'چرخش خودکار صفحه',
    backToSetupBtn: 'منو',
    newMatchBtn: 'بازی جدید',
    resignBtn: 'تسلیم',
    offerDrawBtn: 'تساوی',
    drawOfferedByYou: 'پیشنهاد ارسال شد',
    drawOfferedToYou: 'دوست شما پیشنهاد تساوی داد',
    acceptDrawBtn: 'قبول',
    declineDrawBtn: 'رد',
    claimTimeoutBtn: 'اتمام زمان',
    hintBtn: 'راهنما',
    undoBtn: 'برگشت',
    movesTitle: 'حرکات',
    noMovesYet: 'اولین حرکت را انجام دهید',
    botThinking: 'ربات در حال فکر...',
    yourTurn: 'نوبت شما',
    opponentTurn: 'نوبت حریف',
    turnWhite: 'سفید',
    turnBlack: 'سیاه',
    youLabel: 'شما',
    friendLabel: 'دوست',
    playerOneLabel: 'بازیکن ۱ (سفید)',
    playerTwoLabel: 'بازیکن ۲ (سیاه)',
    clockLabel: 'ساعت',
    lowTimeLabel: 'کمبود زمان',
    timeOutLabel: 'اتمام زمان',
    startClockLabel: 'ادامه',
    pauseClockLabel: 'توقف',
    resetClockLabel: 'بازنشانی',
    soundOnTooltip: 'بی‌صدا',
    soundOffTooltip: 'صدا',
    resignedWhite: 'سیاه برنده شد',
    resignedBlack: 'سفید برنده شد',
    timeoutWhiteWin: 'سفید با زمان برنده شد',
    timeoutBlackWin: 'سیاه با زمان برنده شد',
    drawAgreementLabel: 'تساوی با توافق',
    errorRoomNotFound: 'اتاق پیدا نشد.',
    errorRoomNotWaiting: 'این اتاق قبلاً شروع شده است.',
    errorOwnRoom: 'نمی‌توانید وارد اتاق خود شوید.',
    errorInvalidCode: 'کد ۶ کاراکتری معتبر وارد کنید.',
    errorFirestoreAction: 'خطای اتصال.',
  },
};

function selectBotMoveForTier(
  fen: string,
  analysis: StockfishAnalysisResult,
  tier: BotTierId,
  turn: 'w' | 'b'
): string | null {
  const best = analysis.bestMove;
  if (!best) return null;
  const lines = analysis.lines;

  if (tier === 'weak') {
    try {
      const temp = new Chess(fen);
      const legal = temp.moves({ verbose: true });
      if (legal.length > 0 && Math.random() < 0.62) {
        const pick = legal[Math.floor(Math.random() * legal.length)];
        return `${pick.from}${pick.to}${pick.promotion ?? ''}`;
      }
    } catch {
      // fallback
    }
    if (lines && lines.length >= 3 && lines[2].pvUci[0]) return lines[2].pvUci[0];
    if (lines && lines.length >= 2 && lines[1].pvUci[0]) return lines[1].pvUci[0];
    return best;
  }

  if (!lines || lines.length <= 1) return best;

  const normalizeForMover = (scoreType: 'cp' | 'mate', val: number): number => {
    const absScore = scoreType === 'mate' ? (val > 0 ? 10000 : -10000) : val;
    return turn === 'w' ? absScore : -absScore;
  };

  if (tier === 'beginner') {
    const roll = Math.random();
    if (roll < 0.48 && lines.length >= 3 && lines[2].pvUci[0]) return lines[2].pvUci[0];
    if (roll < 0.78 && lines.length >= 2 && lines[1].pvUci[0]) return lines[1].pvUci[0];
    return best;
  }

  if (tier === 'intermediate') {
    const topLine = lines[0];
    const secondLine = lines[1];
    if (topLine && secondLine && secondLine.pvUci[0]) {
      const s1 = normalizeForMover(topLine.scoreType, topLine.scoreValue);
      const s2 = normalizeForMover(secondLine.scoreType, secondLine.scoreValue);
      if (s1 - s2 <= 130 && Math.random() < 0.25) {
        return secondLine.pvUci[0];
      }
    }
    return best;
  }

  return best;
}

function resolveEndOutcome(chess: Chess): {
  winner: 'w' | 'b' | 'draw';
  endReason: string;
  gameOverKey: GameOverKey;
} | null {
  if (!chess.isGameOver()) return null;
  if (chess.isCheckmate()) {
    const winner = chess.turn() === 'w' ? 'b' : 'w';
    return {
      winner,
      endReason: 'checkmate',
      gameOverKey: winner === 'w' ? 'checkmate_white' : 'checkmate_black',
    };
  }
  if (chess.isStalemate()) return { winner: 'draw', endReason: 'stalemate', gameOverKey: 'stalemate' };
  if (chess.isThreefoldRepetition()) {
    return { winner: 'draw', endReason: 'threefold', gameOverKey: 'threefold' };
  }
  if (chess.isInsufficientMaterial()) {
    return { winner: 'draw', endReason: 'insufficient', gameOverKey: 'insufficient' };
  }
  return { winner: 'draw', endReason: 'fivefold_or_fifty', gameOverKey: 'draw' };
}

function safeReportFirestoreError(error: unknown, operationType: OperationType, path: string | null): void {
  try {
    handleFirestoreError(error, operationType, path);
  } catch {
    // handleFirestoreError logs structured error diagnostics
  }
}

interface LivePlaySectionProps {
  onOpenAuthModal: () => void;
}

export const LivePlaySection: React.FC<LivePlaySectionProps> = ({ onOpenAuthModal }) => {
  const { language, meta, t } = useLanguage();
  const copy = useMemo(() => resolveLocalized(LIVE_PLAY_COPY, language), [language]);
  const { user, signInAsGuest, authBusy } = useFirebase();

  // Menu & configuration state (defaults to 10+0 matching the screenshot's "10 min")
  const [phase, setPhase] = useState<MatchPhase>('menu');
  const [menuView, setMenuView] = useState<MenuView>('home');
  const [showTimeMenu, setShowTimeMenu] = useState<boolean>(false);
  const [timeControlId, setTimeControlId] = useState<TimeControlId>('10+0');

  // Sub-options for Friend & Bot
  const [friendMode, setFriendMode] = useState<FriendMode>('local');
  const [botTier, setBotTier] = useState<BotTierId>('intermediate');
  const [sidePref, setSidePref] = useState<SidePreference>('w');
  const [autoFlipLocal, setAutoFlipLocal] = useState<boolean>(false);

  // Online friend room state
  const [joinCodeInput, setJoinCodeInput] = useState<string>('');
  const [cloudBusy, setCloudBusy] = useState<boolean>(false);
  const [cloudError, setCloudError] = useState<string | null>(null);
  const [copiedCode, setCopiedCode] = useState<boolean>(false);
  const [activeCloudMatchId, setActiveCloudMatchId] = useState<string | null>(null);
  const [cloudMatch, setCloudMatch] = useState<CloudFriendMatchDoc | null>(null);

  // Active game state
  const [activeMatchKind, setActiveMatchKind] = useState<'bot' | 'local_friend' | 'online_friend'>('bot');
  const [humanBotSide, setHumanBotSide] = useState<'w' | 'b'>('w');
  const [orientation, setOrientation] = useState<BoardOrientation>('white');
  const chessRef = useRef<Chess>(new Chess());
  const sessionSeqRef = useRef<number>(1);
  const botTimerRef = useRef<ReturnType<typeof globalThis.setTimeout> | null>(null);

  const [fen, setFen] = useState<string>(STARTING_FEN);
  const [movesSan, setMovesSan] = useState<string[]>([]);
  const [lastMove, setLastMove] = useState<{ from: string; to: string } | null>(null);
  const [hintMove, setHintMove] = useState<{ from: string; to: string } | null>(null);
  const [isRequestingHint, setIsRequestingHint] = useState<boolean>(false);
  const [isBotThinking, setIsBotThinking] = useState<boolean>(false);
  const [evalResult, setEvalResult] = useState<StockfishAnalysisResult | null>(null);

  const [customResultText, setCustomResultText] = useState<string | null>(null);
  const [gameOverKey, setGameOverKey] = useState<GameOverKey | null>(null);

  const activeTimeControl = useMemo(
    () => TIME_CONTROL_OPTIONS.find((opt) => opt.id === timeControlId) ?? TIME_CONTROL_OPTIONS[4],
    [timeControlId]
  );
  const [whiteMs, setWhiteMs] = useState<number>(activeTimeControl.initialMs);
  const [blackMs, setBlackMs] = useState<number>(activeTimeControl.initialMs);
  const [clockRunning, setClockRunning] = useState<boolean>(false);
  const [clockPausedByUser, setClockPausedByUser] = useState<boolean>(false);
  const [soundEnabled, setSoundEnabled] = useState<boolean>(true);
  const [timedOutSide, setTimedOutSide] = useState<'w' | 'b' | null>(null);

  const whiteMsRef = useRef<number>(whiteMs);
  const blackMsRef = useRef<number>(blackMs);
  const lastClockTickRef = useRef<number>(Date.now());
  whiteMsRef.current = whiteMs;
  blackMsRef.current = blackMs;

  const [isFullscreenBoard, setIsFullscreenBoard, toggleFullscreenBoard] =
    usePersistedBoardFullscreen('livePlay');
  useFullscreenBodyScrollLock(isFullscreenBoard);

  useEffect(() => {
    if (!isFullscreenBoard) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setIsFullscreenBoard(false);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [isFullscreenBoard, setIsFullscreenBoard]);

  const clearBotTimer = useCallback(() => {
    if (botTimerRef.current !== null) {
      globalThis.clearTimeout(botTimerRef.current);
      botTimerRef.current = null;
    }
  }, []);

  useEffect(() => {
    return () => {
      sessionSeqRef.current += 1;
      clearBotTimer();
    };
  }, [clearBotTimer]);

  const currentTurn: 'w' | 'b' = useMemo(() => {
    if (activeMatchKind === 'online_friend' && cloudMatch) {
      return cloudMatch.turn;
    }
    return fen.split(' ')[1] === 'b' ? 'b' : 'w';
  }, [activeMatchKind, cloudMatch, fen]);

  const isMatchEnded = Boolean(
    customResultText ||
      gameOverKey ||
      timedOutSide ||
      (activeMatchKind === 'online_friend' && cloudMatch?.status === 'finished')
  );

  // Wall-clock chess timer
  useEffect(() => {
    if (phase !== 'playing' || !clockRunning || isMatchEnded) return;
    if (activeMatchKind === 'online_friend' && cloudMatch?.status !== 'playing') return;

    lastClockTickRef.current = Date.now();
    const intervalId = globalThis.setInterval(() => {
      const now = Date.now();
      const delta = Math.max(0, now - lastClockTickRef.current);
      lastClockTickRef.current = now;

      if (currentTurn === 'w') {
        const nextW = Math.max(0, whiteMsRef.current - delta);
        whiteMsRef.current = nextW;
        setWhiteMs(nextW);
        if (nextW === 0) {
          setTimedOutSide('w');
          setClockRunning(false);
          setCustomResultText(copy.timeoutBlackWin);
          clearBotTimer();
          if (soundEnabled) playTimeoutFlagSound();
        }
      } else {
        const nextB = Math.max(0, blackMsRef.current - delta);
        blackMsRef.current = nextB;
        setBlackMs(nextB);
        if (nextB === 0) {
          setTimedOutSide('b');
          setClockRunning(false);
          setCustomResultText(copy.timeoutWhiteWin);
          clearBotTimer();
          if (soundEnabled) playTimeoutFlagSound();
        }
      }
    }, 100);

    return () => globalThis.clearInterval(intervalId);
  }, [
    activeMatchKind,
    clearBotTimer,
    clockRunning,
    cloudMatch?.status,
    copy.timeoutBlackWin,
    copy.timeoutWhiteWin,
    currentTurn,
    isMatchEnded,
    phase,
    soundEnabled,
  ]);

  const triggerBotTurn = useCallback(
    (targetFen: string, sessionId: number, activeTier: BotTierConfig, incrementMs: number) => {
      clearBotTimer();
      setIsBotThinking(true);

      botTimerRef.current = globalThis.setTimeout(async () => {
        if (sessionSeqRef.current !== sessionId) return;
        try {
          const startedAt = Date.now();
          const res = await localStockfishEngine.analyze(
            targetFen,
            activeTier.depth,
            activeTier.multiPv,
            activeTier.elo,
            false
          );
          if (sessionSeqRef.current !== sessionId) return;

          const game = chessRef.current;
          const aiColor = game.turn();
          const chosenUci = selectBotMoveForTier(targetFen, res, activeTier.id, aiColor);
          if (!chosenUci) {
            setIsBotThinking(false);
            return;
          }

          const from = chosenUci.slice(0, 2);
          const to = chosenUci.slice(2, 4);
          const promo = chosenUci.length > 4 ? chosenUci[4] : undefined;
          const move = game.move({ from, to, promotion: promo });
          if (!move) {
            setIsBotThinking(false);
            return;
          }

          const thinkDelta = Math.max(0, Date.now() - startedAt);
          if (aiColor === 'w') {
            const nextW = Math.max(0, whiteMsRef.current - thinkDelta) + incrementMs;
            whiteMsRef.current = nextW;
            setWhiteMs(nextW);
          } else {
            const nextB = Math.max(0, blackMsRef.current - thinkDelta) + incrementMs;
            blackMsRef.current = nextB;
            setBlackMs(nextB);
          }
          lastClockTickRef.current = Date.now();

          setEvalResult(res);
          setFen(game.fen());
          setMovesSan(game.history());
          setLastMove({ from: move.from, to: move.to });
          setHintMove(null);
          if (soundEnabled) playMoveTapSound(Boolean(move.captured));

          const outcome = resolveEndOutcome(game);
          if (outcome) {
            setGameOverKey(outcome.gameOverKey);
            setClockRunning(false);
          } else if (!clockPausedByUser) {
            setClockRunning(true);
          }
        } catch {
          // keep playable
        } finally {
          if (sessionSeqRef.current === sessionId) {
            setIsBotThinking(false);
          }
        }
      }, 380);
    },
    [clearBotTimer, clockPausedByUser, soundEnabled]
  );

  const startLocalOrBotGame = useCallback(
    (kind: 'bot' | 'local_friend') => {
      unlockAudioContext();
      clearBotTimer();
      const nextSession = ++sessionSeqRef.current;
      const fresh = new Chess();
      chessRef.current = fresh;
      const tc = TIME_CONTROL_OPTIONS.find((opt) => opt.id === timeControlId) ?? TIME_CONTROL_OPTIONS[4];

      setActiveMatchKind(kind);
      setActiveCloudMatchId(null);
      setCloudMatch(null);
      setCloudError(null);
      setShowTimeMenu(false);
      setFen(fresh.fen());
      setMovesSan([]);
      setLastMove(null);
      setHintMove(null);
      setEvalResult(null);
      setCustomResultText(null);
      setGameOverKey(null);
      setTimedOutSide(null);
      setClockPausedByUser(false);
      setIsBotThinking(false);
      setWhiteMs(tc.initialMs);
      setBlackMs(tc.initialMs);
      whiteMsRef.current = tc.initialMs;
      blackMsRef.current = tc.initialMs;
      lastClockTickRef.current = Date.now();

      if (kind === 'bot') {
        const chosenColor: 'w' | 'b' =
          sidePref === 'random' ? (Math.random() < 0.5 ? 'w' : 'b') : sidePref;
        setHumanBotSide(chosenColor);
        setOrientation(chosenColor === 'b' ? 'black' : 'white');
        setPhase('playing');

        if (chosenColor === 'b') {
          setClockRunning(true);
          const tierCfg = BOT_TIERS.find((item) => item.id === botTier) ?? BOT_TIERS[2];
          triggerBotTurn(fresh.fen(), nextSession, tierCfg, tc.incrementMs);
        } else {
          setClockRunning(false);
        }
      } else {
        setOrientation('white');
        setClockRunning(false);
        setPhase('playing');
      }
    },
    [botTier, clearBotTimer, sidePref, timeControlId, triggerBotTurn]
  );

  const handleCreateOnlineFriendRoom = useCallback(async () => {
    if (!user) {
      setCloudError(copy.authNoticeTitle);
      return;
    }
    unlockAudioContext();
    setCloudBusy(true);
    setCloudError(null);

    try {
      const created = await createChessMatch({
        uid: user.uid,
        name: user.displayName || user.email?.split('@')[0] || 'Player',
        country: detectBrowserCountryCode(),
        platform: detectClientPlatform(),
        timeControlId,
      });

      chessRef.current = new Chess();
      setActiveMatchKind('online_friend');
      setActiveCloudMatchId(created.matchId);
      setOrientation('white');
      setFen(STARTING_FEN);
      setMovesSan([]);
      setLastMove(null);
      setCustomResultText(null);
      setGameOverKey(null);
      setTimedOutSide(null);
      setWhiteMs(created.initialMs);
      setBlackMs(created.initialMs);
      setClockRunning(false);
      setPhase('waiting_room');
    } catch {
      setCloudError(copy.errorFirestoreAction);
    } finally {
      setCloudBusy(false);
    }
  }, [copy.authNoticeTitle, copy.errorFirestoreAction, timeControlId, user]);

  const handleJoinOnlineFriendRoom = useCallback(async () => {
    if (!user) {
      setCloudError(copy.authNoticeTitle);
      return;
    }
    const cleanCode = joinCodeInput.trim().toUpperCase();
    if (!/^[A-Z0-9]{6}$/.test(cleanCode)) {
      setCloudError(copy.errorInvalidCode);
      return;
    }

    unlockAudioContext();
    setCloudBusy(true);
    setCloudError(null);

    const db = getDb();
    const uid = user.uid;

    try {
      const codeSnap = await getDoc(doc(db, 'roomCodes', cleanCode));
      if (!codeSnap.exists()) {
        setCloudError(copy.errorRoomNotFound);
        return;
      }
      const targetMatchId = String(codeSnap.data()?.matchId || '');
      if (!targetMatchId) {
        setCloudError(copy.errorRoomNotFound);
        return;
      }

      const matchSnap = await getDoc(doc(db, 'matches', targetMatchId));
      if (!matchSnap.exists()) {
        setCloudError(copy.errorRoomNotFound);
        return;
      }

      const matchData = matchSnap.data() as CloudFriendMatchDoc;
      if (matchData.whiteUid === uid || matchData.blackUid === uid) {
        if (matchData.status === 'waiting') {
          setCloudError(copy.errorOwnRoom);
          return;
        }
      } else {
        if (matchData.status !== 'waiting') {
          setCloudError(copy.errorRoomNotWaiting);
          return;
        }
        const blackElo = await fetchPlayerRankingElo(uid);
        const safeBlackName = sanitizeMatchPlayerName(user.displayName || user.email?.split('@')[0]);
        const safeBlackCountry = sanitizeMatchCountryCode(detectBrowserCountryCode());
        const platform = detectClientPlatform();

        await updateDoc(doc(db, 'matches', targetMatchId), {
          blackUid: uid,
          blackName: safeBlackName,
          blackCountry: safeBlackCountry,
          blackPlatform: platform,
          blackElo,
          status: 'playing',
          updatedAt: serverTimestamp(),
        });
      }

      setActiveMatchKind('online_friend');
      setActiveCloudMatchId(targetMatchId);
      setOrientation(matchData.whiteUid === uid ? 'white' : 'black');
      setPhase('playing');
    } catch (err) {
      safeReportFirestoreError(err, OperationType.UPDATE, `roomCodes/${cleanCode}`);
      setCloudError(copy.errorFirestoreAction);
    } finally {
      setCloudBusy(false);
    }
  }, [
    copy.authNoticeTitle,
    copy.errorFirestoreAction,
    copy.errorInvalidCode,
    copy.errorOwnRoom,
    copy.errorRoomNotFound,
    copy.errorRoomNotWaiting,
    joinCodeInput,
    user,
  ]);

  useEffect(() => {
    if (!activeCloudMatchId || !user) return;
    const db = getDb();
    const matchPath = `matches/${activeCloudMatchId}`;

    const unsubscribe = onSnapshot(
      doc(db, 'matches', activeCloudMatchId),
      (snapshot) => {
        if (!snapshot.exists()) {
          setActiveCloudMatchId(null);
          setCloudMatch(null);
          setPhase('menu');
          return;
        }

        const data = snapshot.data() as CloudFriendMatchDoc;
        setCloudMatch(data);

        try {
          chessRef.current = new Chess(data.fen || STARTING_FEN);
        } catch {
          chessRef.current = new Chess();
        }

        setFen(data.fen || STARTING_FEN);
        setMovesSan(Array.isArray(data.movesSan) ? data.movesSan : []);
        setLastMove(
          data.lastMoveFrom && data.lastMoveTo
            ? { from: data.lastMoveFrom, to: data.lastMoveTo }
            : null
        );
        setOrientation(data.whiteUid === user.uid ? 'white' : 'black');

        const updatedMs =
          data.updatedAt && typeof data.updatedAt.toMillis === 'function'
            ? data.updatedAt.toMillis()
            : Date.now();
        const elapsedSinceUpdate =
          data.status === 'playing' && data.moveCount > 0 ? Math.max(0, Date.now() - updatedMs) : 0;

        const computedWhiteMs =
          data.status === 'playing' && data.turn === 'w'
            ? Math.max(0, data.whiteTimeMs - elapsedSinceUpdate)
            : data.whiteTimeMs;
        const computedBlackMs =
          data.status === 'playing' && data.turn === 'b'
            ? Math.max(0, data.blackTimeMs - elapsedSinceUpdate)
            : data.blackTimeMs;

        setWhiteMs(computedWhiteMs);
        setBlackMs(computedBlackMs);
        whiteMsRef.current = computedWhiteMs;
        blackMsRef.current = computedBlackMs;
        lastClockTickRef.current = Date.now();

        if (data.status === 'waiting') {
          setClockRunning(false);
          setPhase('waiting_room');
        } else if (data.status === 'playing') {
          setPhase('playing');
          setCustomResultText(null);
          setGameOverKey(null);
          setTimedOutSide(null);
          setClockRunning(data.moveCount > 0);
        } else if (data.status === 'finished') {
          setPhase('playing');
          setClockRunning(false);
          if (data.endReason === 'resignation') {
            setCustomResultText(data.winner === 'w' ? copy.resignedBlack : copy.resignedWhite);
          } else if (data.endReason === 'timeout') {
            setCustomResultText(data.winner === 'w' ? copy.timeoutWhiteWin : copy.timeoutBlackWin);
          } else if (data.endReason === 'draw_agreement') {
            setCustomResultText(copy.drawAgreementLabel);
          } else if (data.endReason === 'checkmate') {
            setGameOverKey(data.winner === 'w' ? 'checkmate_white' : 'checkmate_black');
          } else if (data.endReason === 'stalemate') {
            setGameOverKey('stalemate');
          } else if (data.endReason === 'threefold') {
            setGameOverKey('threefold');
          } else if (data.endReason === 'insufficient') {
            setGameOverKey('insufficient');
          } else {
            setGameOverKey('draw');
          }
        }
      },
      (err) => {
        safeReportFirestoreError(err, OperationType.GET, matchPath);
        setCloudError(copy.errorFirestoreAction);
      }
    );

    return unsubscribe;
  }, [
    activeCloudMatchId,
    copy.drawAgreementLabel,
    copy.errorFirestoreAction,
    copy.resignedBlack,
    copy.resignedWhite,
    copy.timeoutBlackWin,
    copy.timeoutWhiteWin,
    user,
  ]);

  const handleCancelWaitingRoom = useCallback(async () => {
    if (!activeCloudMatchId || !cloudMatch) {
      setPhase('menu');
      return;
    }
    const db = getDb();
    try {
      const batch = writeBatch(db);
      batch.delete(doc(db, 'matches', activeCloudMatchId));
      if (cloudMatch.code) {
        batch.delete(doc(db, 'roomCodes', cloudMatch.code));
      }
      await batch.commit();
    } catch (err) {
      safeReportFirestoreError(err, OperationType.DELETE, `matches/${activeCloudMatchId}`);
    } finally {
      setActiveCloudMatchId(null);
      setCloudMatch(null);
      setPhase('menu');
    }
  }, [activeCloudMatchId, cloudMatch]);

  const handleStartFromMenu = useCallback(() => {
    if (menuView === 'friend') {
      if (friendMode === 'local') {
        startLocalOrBotGame('local_friend');
      } else {
        void handleCreateOnlineFriendRoom();
      }
      return;
    }
    startLocalOrBotGame('bot');
  }, [friendMode, handleCreateOnlineFriendRoom, menuView, startLocalOrBotGame]);

  const myCloudSide: 'w' | 'b' | null = useMemo(() => {
    if (activeMatchKind !== 'online_friend' || !cloudMatch || !user) return null;
    if (cloudMatch.whiteUid === user.uid) return 'w';
    if (cloudMatch.blackUid === user.uid) return 'b';
    return null;
  }, [activeMatchKind, cloudMatch, user]);

  const handleMoveAttempt = useCallback(
    (from: string, to: string, promotion?: string): boolean => {
      if (phase !== 'playing' || isMatchEnded) return false;
      if (activeMatchKind === 'bot' && (isBotThinking || currentTurn !== humanBotSide)) {
        return false;
      }
      if (
        activeMatchKind === 'online_friend' &&
        (!cloudMatch || cloudMatch.status !== 'playing' || myCloudSide !== cloudMatch.turn)
      ) {
        return false;
      }

      unlockAudioContext();
      const game = chessRef.current;
      const moverSide = game.turn();

      let move;
      try {
        move = game.move({ from, to, promotion });
      } catch {
        return false;
      }
      if (!move) return false;

      const nextFen = game.fen();
      const nextHistory = game.history();
      const nextTurn: 'w' | 'b' = game.turn();
      const outcome = resolveEndOutcome(game);

      const tc =
        TIME_CONTROL_OPTIONS.find(
          (opt) =>
            opt.id === (activeMatchKind === 'online_friend' && cloudMatch ? cloudMatch.timeControlId : timeControlId)
        ) ?? activeTimeControl;

      const now = Date.now();
      const elapsed = clockRunning ? Math.max(0, now - lastClockTickRef.current) : 0;
      lastClockTickRef.current = now;

      let updatedWhiteMs = whiteMsRef.current;
      let updatedBlackMs = blackMsRef.current;
      if (moverSide === 'w') {
        updatedWhiteMs = Math.max(0, whiteMsRef.current - elapsed) + tc.incrementMs;
        whiteMsRef.current = updatedWhiteMs;
        setWhiteMs(updatedWhiteMs);
      } else {
        updatedBlackMs = Math.max(0, blackMsRef.current - elapsed) + tc.incrementMs;
        blackMsRef.current = updatedBlackMs;
        setBlackMs(updatedBlackMs);
      }

      if (activeMatchKind === 'online_friend' && cloudMatch && activeCloudMatchId) {
        const db = getDb();
        const safeWhiteMs =
          moverSide === 'w'
            ? Math.min(cloudMatch.whiteTimeMs + 15_000, updatedWhiteMs)
            : cloudMatch.whiteTimeMs;
        const safeBlackMs =
          moverSide === 'b'
            ? Math.min(cloudMatch.blackTimeMs + 15_000, updatedBlackMs)
            : cloudMatch.blackTimeMs;

        setFen(nextFen);
        setMovesSan(nextHistory);
        setLastMove({ from: move.from, to: move.to });
        if (soundEnabled) playMoveTapSound(Boolean(move.captured));

        void updateDoc(doc(db, 'matches', activeCloudMatchId), {
          fen: nextFen,
          turn: nextTurn,
          whiteTimeMs: safeWhiteMs,
          blackTimeMs: safeBlackMs,
          lastMoveFrom: move.from,
          lastMoveTo: move.to,
          lastMoveSan: move.san,
          moveCount: cloudMatch.moveCount + 1,
          movesSan: nextHistory.slice(0, 300),
          drawOfferBy: '',
          status: outcome ? 'finished' : 'playing',
          winner: outcome ? outcome.winner : '',
          endReason: outcome ? outcome.endReason : '',
          updatedAt: serverTimestamp(),
        }).catch((err) => {
          safeReportFirestoreError(err, OperationType.UPDATE, `matches/${activeCloudMatchId}`);
          setCloudError(copy.errorFirestoreAction);
        });
        return true;
      }

      setFen(nextFen);
      setMovesSan(nextHistory);
      setLastMove({ from: move.from, to: move.to });
      setHintMove(null);
      if (soundEnabled) playMoveTapSound(Boolean(move.captured));

      if (outcome) {
        setGameOverKey(outcome.gameOverKey);
        setClockRunning(false);
        return true;
      }

      if (!clockPausedByUser) {
        setClockRunning(true);
      }

      if (activeMatchKind === 'local_friend' && autoFlipLocal) {
        setOrientation(nextTurn === 'b' ? 'black' : 'white');
      }

      if (activeMatchKind === 'bot') {
        const tierCfg = BOT_TIERS.find((item) => item.id === botTier) ?? BOT_TIERS[2];
        triggerBotTurn(nextFen, sessionSeqRef.current, tierCfg, tc.incrementMs);
      }

      return true;
    },
    [
      activeCloudMatchId,
      activeMatchKind,
      activeTimeControl,
      autoFlipLocal,
      botTier,
      clockPausedByUser,
      clockRunning,
      cloudMatch,
      copy.errorFirestoreAction,
      currentTurn,
      humanBotSide,
      isBotThinking,
      isMatchEnded,
      myCloudSide,
      phase,
      soundEnabled,
      timeControlId,
      triggerBotTurn,
    ]
  );

  const handleRequestHint = useCallback(async () => {
    if (activeMatchKind !== 'bot' || isBotThinking || isRequestingHint || isMatchEnded) return;
    if (currentTurn !== humanBotSide) return;
    unlockAudioContext();
    const sessionId = sessionSeqRef.current;
    setIsRequestingHint(true);
    try {
      const res = await localStockfishEngine.analyze(chessRef.current.fen(), 10, 1, 2100, false);
      if (sessionSeqRef.current !== sessionId) return;
      setEvalResult(res);
      if (res.bestMove && res.bestMove.length >= 4) {
        setHintMove({
          from: res.bestMove.slice(0, 2),
          to: res.bestMove.slice(2, 4),
        });
      }
    } catch {
      // ignore
    } finally {
      if (sessionSeqRef.current === sessionId) {
        setIsRequestingHint(false);
      }
    }
  }, [activeMatchKind, currentTurn, humanBotSide, isBotThinking, isMatchEnded, isRequestingHint]);

  const handleUndoLocal = useCallback(() => {
    if (activeMatchKind === 'online_friend' || isBotThinking || movesSan.length === 0 || isMatchEnded) {
      return;
    }
    const game = chessRef.current;
    clearBotTimer();
    sessionSeqRef.current += 1;

    if (activeMatchKind === 'bot') {
      if (game.turn() === humanBotSide && game.history().length >= 2) {
        game.undo();
        game.undo();
      } else {
        game.undo();
      }
    } else {
      game.undo();
    }

    setFen(game.fen());
    setMovesSan(game.history());
    setLastMove(null);
    setHintMove(null);
    if (activeMatchKind === 'local_friend' && autoFlipLocal) {
      setOrientation(game.turn() === 'b' ? 'black' : 'white');
    }
  }, [activeMatchKind, autoFlipLocal, clearBotTimer, humanBotSide, isBotThinking, isMatchEnded, movesSan.length]);

  const handleResign = useCallback(async () => {
    if (isMatchEnded) return;
    clearBotTimer();
    setClockRunning(false);

    if (activeMatchKind === 'online_friend' && activeCloudMatchId && cloudMatch && myCloudSide) {
      const db = getDb();
      const winnerSide = myCloudSide === 'w' ? 'b' : 'w';
      try {
        await updateDoc(doc(db, 'matches', activeCloudMatchId), {
          status: 'finished',
          winner: winnerSide,
          endReason: 'resignation',
          drawOfferBy: '',
          updatedAt: serverTimestamp(),
        });
      } catch (err) {
        safeReportFirestoreError(err, OperationType.UPDATE, `matches/${activeCloudMatchId}`);
        setCloudError(copy.errorFirestoreAction);
      }
      return;
    }

    if (activeMatchKind === 'bot') {
      setCustomResultText(humanBotSide === 'w' ? copy.resignedWhite : copy.resignedBlack);
    } else {
      setCustomResultText(currentTurn === 'w' ? copy.resignedWhite : copy.resignedBlack);
    }
  }, [
    activeCloudMatchId,
    activeMatchKind,
    clearBotTimer,
    cloudMatch,
    copy.errorFirestoreAction,
    copy.resignedBlack,
    copy.resignedWhite,
    currentTurn,
    humanBotSide,
    isMatchEnded,
    myCloudSide,
  ]);

  const handleOfferOrRespondDraw = useCallback(
    async (action: 'offer' | 'accept' | 'decline') => {
      if (isMatchEnded) return;
      if (activeMatchKind !== 'online_friend' || !activeCloudMatchId || !myCloudSide) {
        clearBotTimer();
        setClockRunning(false);
        setCustomResultText(copy.drawAgreementLabel);
        return;
      }

      const db = getDb();
      try {
        if (action === 'offer') {
          await updateDoc(doc(db, 'matches', activeCloudMatchId), {
            drawOfferBy: myCloudSide,
            updatedAt: serverTimestamp(),
          });
        } else if (action === 'decline') {
          await updateDoc(doc(db, 'matches', activeCloudMatchId), {
            drawOfferBy: '',
            updatedAt: serverTimestamp(),
          });
        } else {
          await updateDoc(doc(db, 'matches', activeCloudMatchId), {
            status: 'finished',
            winner: 'draw',
            endReason: 'draw_agreement',
            drawOfferBy: '',
            updatedAt: serverTimestamp(),
          });
        }
      } catch (err) {
        safeReportFirestoreError(err, OperationType.UPDATE, `matches/${activeCloudMatchId}`);
        setCloudError(copy.errorFirestoreAction);
      }
    },
    [
      activeCloudMatchId,
      activeMatchKind,
      clearBotTimer,
      copy.drawAgreementLabel,
      copy.errorFirestoreAction,
      isMatchEnded,
      myCloudSide,
    ]
  );

  const handleClaimCloudTimeout = useCallback(async () => {
    if (
      activeMatchKind !== 'online_friend' ||
      !activeCloudMatchId ||
      !cloudMatch ||
      cloudMatch.status !== 'playing' ||
      !timedOutSide
    ) {
      return;
    }
    const db = getDb();
    try {
      await updateDoc(doc(db, 'matches', activeCloudMatchId), {
        status: 'finished',
        winner: timedOutSide === 'w' ? 'b' : 'w',
        endReason: 'timeout',
        drawOfferBy: '',
        whiteTimeMs: timedOutSide === 'w' ? 0 : cloudMatch.whiteTimeMs,
        blackTimeMs: timedOutSide === 'b' ? 0 : cloudMatch.blackTimeMs,
        updatedAt: serverTimestamp(),
      });
    } catch (err) {
      safeReportFirestoreError(err, OperationType.UPDATE, `matches/${activeCloudMatchId}`);
      setCloudError(copy.errorFirestoreAction);
    }
  }, [activeCloudMatchId, activeMatchKind, cloudMatch, copy.errorFirestoreAction, timedOutSide]);

  const handleBackToMenu = useCallback(() => {
    clearBotTimer();
    sessionSeqRef.current += 1;
    setClockRunning(false);
    setActiveCloudMatchId(null);
    setCloudMatch(null);
    setCloudError(null);
    setPhase('menu');
  }, [clearBotTimer]);

  const handleCopyRoomCode = useCallback(() => {
    if (!cloudMatch?.code) return;
    void navigator.clipboard?.writeText(cloudMatch.code).then(() => {
      setCopiedCode(true);
      globalThis.setTimeout(() => setCopiedCode(false), 1800);
    });
  }, [cloudMatch?.code]);

  const movePairs = useMemo(() => {
    const pairs: { moveNum: number; white: string; black?: string }[] = [];
    for (let i = 0; i < movesSan.length; i += 2) {
      pairs.push({
        moveNum: Math.floor(i / 2) + 1,
        white: movesSan[i],
        black: movesSan[i + 1],
      });
    }
    return pairs;
  }, [movesSan]);

  const whitePlayerLabel = useMemo(() => {
    if (activeMatchKind === 'online_friend' && cloudMatch) {
      return cloudMatch.whiteName || copy.youLabel;
    }
    if (activeMatchKind === 'bot') {
      return humanBotSide === 'w' ? copy.youLabel : `Stockfish · ${t.playAiLevels[botTier]}`;
    }
    return copy.playerOneLabel;
  }, [activeMatchKind, botTier, cloudMatch, copy.playerOneLabel, copy.youLabel, humanBotSide, t.playAiLevels]);

  const blackPlayerLabel = useMemo(() => {
    if (activeMatchKind === 'online_friend' && cloudMatch) {
      return cloudMatch.blackName || copy.friendLabel;
    }
    if (activeMatchKind === 'bot') {
      return humanBotSide === 'b' ? copy.youLabel : `Stockfish · ${t.playAiLevels[botTier]}`;
    }
    return copy.playerTwoLabel;
  }, [activeMatchKind, botTier, cloudMatch, copy.friendLabel, copy.playerTwoLabel, copy.youLabel, humanBotSide, t.playAiLevels]);

  const resolvedResultText = customResultText ?? (gameOverKey ? getLocalizedGameOverReason(language, gameOverKey) : null);

  const activeIncrementSec = useMemo(() => {
    const tcId = activeMatchKind === 'online_friend' && cloudMatch ? cloudMatch.timeControlId : timeControlId;
    const found = TIME_CONTROL_OPTIONS.find((opt) => opt.id === tcId);
    return found ? found.incrementSec : 0;
  }, [activeMatchKind, cloudMatch, timeControlId]);

  const turnStatusLabel = useMemo(() => {
    if (resolvedResultText) return resolvedResultText;
    if (activeMatchKind === 'bot') {
      if (isBotThinking) return copy.botThinking;
      return currentTurn === humanBotSide ? copy.yourTurn : copy.opponentTurn;
    }
    if (activeMatchKind === 'online_friend') {
      return myCloudSide === currentTurn ? copy.yourTurn : copy.opponentTurn;
    }
    return currentTurn === 'w' ? copy.turnWhite : copy.turnBlack;
  }, [
    activeMatchKind,
    copy.botThinking,
    copy.opponentTurn,
    copy.turnBlack,
    copy.turnWhite,
    copy.yourTurn,
    currentTurn,
    humanBotSide,
    isBotThinking,
    myCloudSide,
    resolvedResultText,
  ]);

  const BackIcon = meta.dir === 'rtl' ? ArrowRight : ArrowLeft;

  // ============================================================================
  // Render: New Game Menu (matches screenshot structure cleanly)
  // ============================================================================
  if (phase === 'menu') {
    const headerTitle =
      menuView === 'friend'
        ? copy.vsFriendBtn
        : menuView === 'bot'
        ? copy.vsBotBtn
        : copy.menuTitle;

    return (
      <section
        aria-label={headerTitle}
        className="w-full max-w-lg mx-auto rounded-2xl border border-slate-700/75 bg-[#1B1C20]/90 backdrop-blur-md shadow-2xl p-4 sm:p-6 space-y-4"
      >
        {/* Top Title Bar */}
        <div className="relative flex items-center justify-center min-h-[36px]">
          {menuView !== 'home' && (
            <button
              type="button"
              onClick={() => {
                setMenuView('home');
                setCloudError(null);
              }}
              aria-label={copy.backToSetupBtn}
              className="absolute start-0 p-2 rounded-xl text-slate-300 hover:text-white hover:bg-white/10 transition-colors cursor-pointer"
            >
              <BackIcon className="w-5 h-5" />
            </button>
          )}
          <div className="flex items-center gap-2 text-lg sm:text-xl font-extrabold text-white tracking-tight">
            <Swords className="w-5 h-5 text-[#81B64C] shrink-0" />
            <span>{headerTitle}</span>
          </div>
        </div>

        {/* 1. Time Control Dropdown Selector */}
        <div className="space-y-2">
          <button
            type="button"
            data-testid="time-control-selector"
            onClick={() => setShowTimeMenu((prev) => !prev)}
            aria-expanded={showTimeMenu}
            className="w-full min-h-[52px] px-4 py-3 rounded-xl bg-[#2A2B30] hover:bg-[#32343A] border border-white/10 flex items-center justify-between gap-3 text-white font-bold text-sm sm:text-base transition-colors cursor-pointer"
          >
            <span className="w-5 shrink-0" aria-hidden="true" />
            <span className="inline-flex items-center gap-2.5 tabular-nums">
              <span className="inline-flex items-center justify-center w-6 h-6 rounded-full bg-[#81B64C]/20 text-[#81B64C]">
                <Clock className="w-4 h-4" />
              </span>
              <span>
                {copy.timeLabelFormat(activeTimeControl.minutes, activeTimeControl.incrementSec)}
              </span>
            </span>
            <ChevronDown
              className={`w-5 h-5 text-slate-300 shrink-0 transition-transform duration-150 ${
                showTimeMenu ? 'rotate-180' : ''
              }`}
            />
          </button>

          {showTimeMenu && (
            <div className="grid grid-cols-3 gap-2 p-2.5 rounded-xl bg-[#222328] border border-white/10">
              {TIME_CONTROL_OPTIONS.map((opt) => {
                const active = timeControlId === opt.id;
                return (
                  <button
                    key={opt.id}
                    type="button"
                    data-testid={`time-control-${opt.id}`}
                    onClick={() => {
                      setTimeControlId(opt.id);
                      setShowTimeMenu(false);
                    }}
                    className={`flex flex-col items-center justify-center px-2 py-2.5 rounded-lg border transition-colors cursor-pointer min-h-[50px] ${
                      active
                        ? 'bg-[#81B64C] text-white border-[#97cf5e] font-bold shadow-sm'
                        : 'bg-[#2C2D33] hover:bg-[#35373E] text-slate-200 border-white/5'
                    }`}
                  >
                    <span dir="ltr" className="font-mono text-sm font-extrabold tabular-nums">
                      {opt.id}
                    </span>
                    <span className={`text-[11px] mt-0.5 ${active ? 'text-white/95' : 'text-slate-400'}`}>
                      {copy.categories[opt.categoryKey]}
                    </span>
                  </button>
                );
              })}
            </div>
          )}
        </div>

        {/* Sub-view specific controls when inside Play a Friend or Play Bots */}
        {menuView === 'friend' && (
          <div className="space-y-3 p-3.5 rounded-xl bg-[#24262B] border border-white/10">
            <div className="text-xs font-bold text-slate-300">{copy.friendSubmodeLabel}</div>
            <div className="grid grid-cols-2 gap-2">
              <button
                type="button"
                onClick={() => {
                  setFriendMode('local');
                  setCloudError(null);
                }}
                className={`min-h-[42px] px-3 py-2 rounded-lg text-xs sm:text-sm font-bold border transition-colors cursor-pointer ${
                  friendMode === 'local'
                    ? 'bg-[#81B64C] text-white border-[#97cf5e]'
                    : 'bg-[#2F3137] hover:bg-[#383B42] text-slate-200 border-white/5'
                }`}
              >
                {copy.friendLocalBtn}
              </button>
              <button
                type="button"
                onClick={() => {
                  setFriendMode('online');
                  setCloudError(null);
                }}
                className={`min-h-[42px] px-3 py-2 rounded-lg text-xs sm:text-sm font-bold border transition-colors cursor-pointer ${
                  friendMode === 'online'
                    ? 'bg-[#81B64C] text-white border-[#97cf5e]'
                    : 'bg-[#2F3137] hover:bg-[#383B42] text-slate-200 border-white/5'
                }`}
              >
                {copy.friendOnlineBtn}
              </button>
            </div>

            {friendMode === 'local' && (
              <label className="inline-flex items-center gap-2 text-xs text-slate-200 cursor-pointer select-none pt-1">
                <input
                  type="checkbox"
                  checked={autoFlipLocal}
                  onChange={(e) => setAutoFlipLocal(e.target.checked)}
                  className="w-4 h-4 rounded accent-[#81B64C]"
                />
                <span>{copy.autoFlipLabel}</span>
              </label>
            )}

            {friendMode === 'online' && !user && (
              <div className="flex flex-wrap items-center justify-between gap-2 p-2.5 rounded-lg bg-amber-500/15 border border-amber-400/40 text-xs text-amber-100">
                <span>{copy.authNoticeTitle}</span>
                <div className="flex items-center gap-1.5">
                  <button
                    type="button"
                    disabled={authBusy}
                    onClick={() => void signInAsGuest()}
                    className="px-2.5 py-1 rounded bg-slate-800 hover:bg-slate-700 text-white font-bold cursor-pointer"
                  >
                    {copy.guestSignInBtn}
                  </button>
                  <button
                    type="button"
                    onClick={onOpenAuthModal}
                    className="inline-flex items-center gap-1 px-2.5 py-1 rounded bg-[#81B64C] hover:bg-[#8ec456] text-white font-bold cursor-pointer"
                  >
                    <LogIn className="w-3.5 h-3.5" />
                    <span>{copy.signInBtn}</span>
                  </button>
                </div>
              </div>
            )}
          </div>
        )}

        {menuView === 'bot' && (
          <div className="space-y-3 p-3.5 rounded-xl bg-[#24262B] border border-white/10">
            <div className="space-y-2">
              <div className="text-xs font-bold text-slate-300">{copy.botStrengthLabel}</div>
              <div className="grid grid-cols-2 sm:grid-cols-3 gap-2">
                {BOT_TIERS.map((tier) => {
                  const active = botTier === tier.id;
                  return (
                    <button
                      key={tier.id}
                      type="button"
                      onClick={() => setBotTier(tier.id)}
                      className={`flex flex-col items-start justify-center px-3 py-2 rounded-lg border text-start transition-colors cursor-pointer min-h-[44px] ${
                        active
                          ? 'bg-[#81B64C] text-white border-[#97cf5e] shadow-sm'
                          : 'bg-[#2F3137] hover:bg-[#383B42] text-white border-white/5'
                      }`}
                    >
                      <span className="text-xs font-bold flex items-center gap-1.5">
                        {tier.id === 'master' ? (
                          <Crown className="w-3.5 h-3.5 shrink-0" />
                        ) : (
                          <Bot className="w-3.5 h-3.5 shrink-0" />
                        )}
                        <span>{t.playAiLevels[tier.id]}</span>
                      </span>
                      <span dir="ltr" className="text-[11px] font-mono tabular-nums opacity-90 mt-0.5">
                        {tier.elo} Elo
                      </span>
                    </button>
                  );
                })}
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-2.5 pt-1">
              <span className="text-xs font-bold text-slate-300">{copy.sideLabel}</span>
              <div className="inline-flex items-center gap-1 p-1 rounded-lg bg-[#1A1B1F] border border-white/10">
                {(['w', 'random', 'b'] as SidePreference[]).map((pref) => {
                  const label =
                    pref === 'w' ? copy.sideWhite : pref === 'b' ? copy.sideBlack : copy.sideRandom;
                  return (
                    <button
                      key={pref}
                      type="button"
                      onClick={() => setSidePref(pref)}
                      className={`px-3 py-1.5 text-xs font-bold rounded-md transition-colors cursor-pointer ${
                        sidePref === pref
                          ? 'bg-[#81B64C] text-white'
                          : 'text-slate-300 hover:bg-white/10'
                      }`}
                    >
                      {label}
                    </button>
                  );
                })}
              </div>
            </div>
          </div>
        )}

        {cloudError && (
          <div
            role="alert"
            className="flex items-center justify-between gap-2 p-3 rounded-xl border border-rose-400/55 bg-rose-950/60 text-xs sm:text-sm text-rose-100"
          >
            <span>{cloudError}</span>
            <button
              type="button"
              onClick={() => setCloudError(null)}
              aria-label="Close"
              className="p-1 rounded-lg hover:bg-rose-900/60 cursor-pointer"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        )}

        {/* 2. Prominent Green "بدء اللعب" Primary CTA Button */}
        <button
          type="button"
          data-testid="start-live-play-button"
          disabled={cloudBusy}
          onClick={handleStartFromMenu}
          className="w-full min-h-[56px] px-6 py-3.5 rounded-xl bg-[#81B64C] hover:bg-[#8DC356] active:translate-y-[1px] disabled:opacity-60 border-b-4 border-[#5C8932] text-white font-extrabold text-lg sm:text-xl tracking-wide shadow-lg flex items-center justify-center gap-2.5 transition-all cursor-pointer"
        >
          {cloudBusy ? (
            <Loader2 className="w-5 h-5 animate-spin shrink-0" />
          ) : (
            <Play className="w-5 h-5 fill-current shrink-0" />
          )}
          <span>{cloudBusy ? copy.creatingRoomBtn : copy.startPlayBtn}</span>
        </button>

        {/* Optional Join Friend Room by Code inside Friend sub-view */}
        {menuView === 'friend' && friendMode === 'online' && (
          <div className="pt-2 space-y-2 border-t border-white/10">
            <label
              htmlFor="live-join-room-code"
              className="text-xs font-semibold text-slate-300 flex items-center gap-1.5"
            >
              <KeyRound className="w-3.5 h-3.5 text-[#81B64C] shrink-0" />
              <span>{copy.joinCodeLabel}</span>
            </label>
            <div className="flex items-center gap-2">
              <input
                id="live-join-room-code"
                type="text"
                maxLength={6}
                dir="ltr"
                value={joinCodeInput}
                onChange={(e) => setJoinCodeInput(e.target.value.toUpperCase().replace(/[^A-Z0-9]/g, ''))}
                placeholder={copy.joinCodePlaceholder}
                className="flex-1 min-w-0 px-3 py-2.5 rounded-xl bg-[#2A2B30] border border-white/10 text-sm font-mono font-bold tracking-widest text-white placeholder:text-slate-500 uppercase focus:outline-none focus:border-[#81B64C]"
              />
              <button
                type="button"
                disabled={cloudBusy || joinCodeInput.trim().length !== 6}
                onClick={() => void handleJoinOnlineFriendRoom()}
                className="min-h-[42px] px-5 py-2 rounded-xl bg-[#2A2B30] hover:bg-[#35373E] disabled:opacity-50 text-white text-sm font-bold border border-white/10 transition-colors cursor-pointer"
              >
                {cloudBusy ? copy.joiningBtn : copy.joinCodeBtn}
              </button>
            </div>
          </div>
        )}

        {/* 3. Stacked Action Options (Play a Friend & Play Bots) on Home Menu */}
        {menuView === 'home' && (
          <div className="space-y-2.5 pt-2">
            <button
              type="button"
              data-testid="mode-vs-friend"
              onClick={() => {
                setMenuView('friend');
                setShowTimeMenu(false);
                setCloudError(null);
              }}
              className="w-full min-h-[54px] px-5 py-3.5 rounded-xl bg-[#2A2B30] hover:bg-[#33353C] border border-white/10 flex items-center justify-center gap-3 text-white font-bold text-base transition-colors cursor-pointer"
            >
              <Users className="w-5 h-5 text-sky-400 shrink-0" />
              <span>{copy.vsFriendBtn}</span>
            </button>

            <button
              type="button"
              data-testid="mode-vs-bot"
              onClick={() => {
                setMenuView('bot');
                setShowTimeMenu(false);
                setCloudError(null);
              }}
              className="w-full min-h-[54px] px-5 py-3.5 rounded-xl bg-[#2A2B30] hover:bg-[#33353C] border border-white/10 flex items-center justify-center gap-3 text-white font-bold text-base transition-colors cursor-pointer"
            >
              <Bot className="w-5 h-5 text-cyan-300 shrink-0" />
              <span>{copy.vsBotBtn}</span>
            </button>
          </div>
        )}
      </section>
    );
  }

  // ============================================================================
  // Render: Waiting Room for Online Friend
  // ============================================================================
  if (phase === 'waiting_room') {
    return (
      <section
        aria-label={copy.waitingTitle}
        className="w-full max-w-lg mx-auto rounded-2xl border border-slate-700/75 bg-[#1B1C20]/90 backdrop-blur-md shadow-2xl p-6 text-center space-y-5"
      >
        <div className="space-y-1.5">
          <div className="inline-flex items-center justify-center w-11 h-11 rounded-xl bg-[#81B64C]/20 text-[#81B64C] mx-auto">
            <Loader2 className="w-6 h-6 animate-spin" />
          </div>
          <h2 className="text-lg sm:text-xl font-bold text-white">{copy.waitingTitle}</h2>
          <p className="text-xs sm:text-sm text-slate-300">{copy.waitingDesc}</p>
        </div>

        <div className="p-4 rounded-xl border border-white/10 bg-[#25262B] space-y-2">
          <div className="text-xs font-semibold text-slate-400">{copy.roomCodeTitle}</div>
          <div
            dir="ltr"
            className="font-mono text-3xl sm:text-4xl font-extrabold tracking-[0.28em] text-[#81B64C] tabular-nums select-all"
          >
            {cloudMatch?.code || '------'}
          </div>
          <div className="text-xs text-slate-400 font-mono tabular-nums" dir="ltr">
            {cloudMatch?.timeControlId ?? timeControlId}
          </div>
        </div>

        <div className="flex flex-wrap items-center justify-center gap-2.5">
          <button
            type="button"
            onClick={handleCopyRoomCode}
            className="min-h-[44px] inline-flex items-center gap-1.5 px-5 py-2 rounded-xl bg-[#81B64C] hover:bg-[#8DC356] text-white text-xs sm:text-sm font-bold cursor-pointer"
          >
            {copiedCode ? <Check className="w-4 h-4" /> : <Copy className="w-4 h-4" />}
            <span>{copiedCode ? copy.copiedBtn : copy.copyCodeBtn}</span>
          </button>

          <button
            type="button"
            onClick={() => void handleCancelWaitingRoom()}
            className="min-h-[44px] inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-[#2A2B30] hover:bg-[#35373E] text-slate-100 border border-white/10 text-xs sm:text-sm font-bold cursor-pointer"
          >
            <X className="w-4 h-4" />
            <span>{copy.cancelRoomBtn}</span>
          </button>
        </div>
      </section>
    );
  }

  // ============================================================================
  // Render: Active Match Board + Dual Clocks + Move History
  // ============================================================================
  const boardDisabled =
    isMatchEnded ||
    (activeMatchKind === 'bot' && (isBotThinking || currentTurn !== humanBotSide)) ||
    (activeMatchKind === 'online_friend' &&
      (!cloudMatch || cloudMatch.status !== 'playing' || myCloudSide !== cloudMatch.turn));

  const incomingDrawOffer =
    activeMatchKind === 'online_friend' &&
    cloudMatch?.status === 'playing' &&
    Boolean(cloudMatch.drawOfferBy) &&
    cloudMatch.drawOfferBy !== myCloudSide;

  const sentDrawOffer =
    activeMatchKind === 'online_friend' &&
    cloudMatch?.status === 'playing' &&
    Boolean(cloudMatch.drawOfferBy) &&
    cloudMatch.drawOfferBy === myCloudSide;

  return (
    <section aria-label={copy.menuTitle} className="space-y-4">
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 items-start">
        <div className="lg:col-span-7 xl:col-span-8 rounded-2xl border border-slate-700/75 bg-[#0D1119]/75 backdrop-blur-md shadow-xl overflow-hidden">
          <DualChessClock
            whiteMs={whiteMs}
            blackMs={blackMs}
            activeTurn={currentTurn}
            isRunning={clockRunning}
            orientation={orientation}
            timedOutSide={timedOutSide}
            incrementSec={activeIncrementSec}
            soundEnabled={soundEnabled}
            onToggleSound={() => setSoundEnabled((prev) => !prev)}
            onToggleRunning={
              activeMatchKind === 'online_friend'
                ? undefined
                : () => {
                    if (isMatchEnded) return;
                    setClockRunning((prev) => {
                      const next = !prev;
                      setClockPausedByUser(!next);
                      lastClockTickRef.current = Date.now();
                      return next;
                    });
                  }
            }
            onResetClock={
              activeMatchKind === 'online_friend'
                ? undefined
                : () => startLocalOrBotGame(activeMatchKind === 'bot' ? 'bot' : 'local_friend')
            }
            labels={{
              clockSourceLabel: `${copy.clockLabel} · ${
                activeMatchKind === 'online_friend' && cloudMatch ? cloudMatch.timeControlId : timeControlId
              }`,
              whiteLabel: whitePlayerLabel,
              blackLabel: blackPlayerLabel,
              lowTimeAlertLabel: copy.lowTimeLabel,
              timeOutLabel: copy.timeOutLabel,
              startLabel: copy.startClockLabel,
              pauseLabel: copy.pauseClockLabel,
              resetLabel: copy.resetClockLabel,
              soundOnTooltip: copy.soundOnTooltip,
              soundOffTooltip: copy.soundOffTooltip,
            }}
          />

          <div className="p-2.5 sm:p-4 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2 pb-2 border-b border-slate-800/80">
              <div className="flex items-center gap-2 text-xs sm:text-sm font-bold text-white">
                {isBotThinking && <Loader2 className="w-4 h-4 text-[#81B64C] animate-spin shrink-0" />}
                <span className={resolvedResultText ? 'text-amber-300' : 'text-white'}>
                  {turnStatusLabel}
                </span>
              </div>

              {activeMatchKind === 'local_friend' && (
                <label className="inline-flex items-center gap-1.5 text-xs text-slate-300 cursor-pointer select-none">
                  <input
                    type="checkbox"
                    checked={autoFlipLocal}
                    onChange={(e) => setAutoFlipLocal(e.target.checked)}
                    className="w-3.5 h-3.5 rounded accent-[#81B64C]"
                  />
                  <span>{copy.autoFlipLabel}</span>
                </label>
              )}
            </div>

            <TacticalBoard
              fen={fen}
              orientation={orientation}
              boardSize="large"
              fullscreenPersistKey="livePlay"
              isFullscreen={isFullscreenBoard}
              onToggleFullscreen={toggleFullscreenBoard}
              onFlipBoard={() => setOrientation((prev) => (prev === 'white' ? 'black' : 'white'))}
              flipBoardLabel={t.coachFlipBtn}
              lastMove={lastMove}
              hintSquares={hintMove}
              whitePlayerName={whitePlayerLabel}
              blackPlayerName={blackPlayerLabel}
              evaluationLabel={evalResult?.evaluationLabel ?? '0.00'}
              winProbabilityWhite={evalResult?.winProbabilityWhite ?? 50}
              showEvalBar={activeMatchKind === 'bot'}
              disabled={boardDisabled}
              onMoveAttempt={handleMoveAttempt}
              bottomControls={
                <div className="flex flex-wrap items-center gap-2">
                  {activeMatchKind === 'bot' && (
                    <button
                      type="button"
                      onClick={() => void handleRequestHint()}
                      disabled={isBotThinking || isRequestingHint || isMatchEnded || currentTurn !== humanBotSide}
                      className="min-h-[40px] inline-flex items-center gap-1.5 px-3 py-2 text-xs font-bold rounded-md bg-amber-500/20 hover:bg-amber-500/30 text-amber-200 border border-amber-400/55 disabled:opacity-45 cursor-pointer"
                    >
                      {isRequestingHint ? (
                        <Loader2 className="w-3.5 h-3.5 animate-spin shrink-0" />
                      ) : (
                        <Lightbulb className="w-3.5 h-3.5 shrink-0" />
                      )}
                      <span>{copy.hintBtn}</span>
                    </button>
                  )}

                  {activeMatchKind !== 'online_friend' && (
                    <button
                      type="button"
                      onClick={handleUndoLocal}
                      disabled={isBotThinking || movesSan.length === 0 || isMatchEnded}
                      className="min-h-[40px] inline-flex items-center gap-1.5 px-3 py-2 text-xs font-bold rounded-md bg-slate-900/65 hover:bg-slate-800 text-white border border-slate-600/70 disabled:opacity-45 cursor-pointer"
                    >
                      <Undo2 className="w-3.5 h-3.5 shrink-0" />
                      <span>{copy.undoBtn}</span>
                    </button>
                  )}

                  {!isMatchEnded && (
                    <button
                      type="button"
                      onClick={() => void handleResign()}
                      className="min-h-[40px] inline-flex items-center gap-1.5 px-3 py-2 text-xs font-bold rounded-md bg-rose-500/15 hover:bg-rose-500/25 text-rose-200 border border-rose-400/50 cursor-pointer"
                    >
                      <Flag className="w-3.5 h-3.5 shrink-0" />
                      <span>{copy.resignBtn}</span>
                    </button>
                  )}

                  {!isMatchEnded && activeMatchKind === 'online_friend' && !incomingDrawOffer && (
                    <button
                      type="button"
                      disabled={sentDrawOffer}
                      onClick={() => void handleOfferOrRespondDraw('offer')}
                      className="min-h-[40px] inline-flex items-center gap-1.5 px-3 py-2 text-xs font-bold rounded-md bg-slate-900/65 hover:bg-slate-800 text-slate-200 border border-slate-600/70 disabled:opacity-55 cursor-pointer"
                    >
                      <Handshake className="w-3.5 h-3.5 shrink-0" />
                      <span>{sentDrawOffer ? copy.drawOfferedByYou : copy.offerDrawBtn}</span>
                    </button>
                  )}

                  {activeMatchKind === 'online_friend' &&
                    timedOutSide &&
                    cloudMatch?.status === 'playing' && (
                      <button
                        type="button"
                        onClick={() => void handleClaimCloudTimeout()}
                        className="min-h-[40px] inline-flex items-center gap-1.5 px-3 py-2 text-xs font-bold rounded-md bg-amber-400 hover:bg-amber-300 text-slate-950 cursor-pointer"
                      >
                        <Clock className="w-3.5 h-3.5 shrink-0" />
                        <span>{copy.claimTimeoutBtn}</span>
                      </button>
                    )}

                  <button
                    type="button"
                    onClick={handleBackToMenu}
                    className="min-h-[40px] inline-flex items-center gap-1.5 px-3 py-2 text-xs font-bold rounded-md bg-slate-900/65 hover:bg-slate-800 text-slate-200 border border-slate-600/70 cursor-pointer"
                  >
                    <Settings2 className="w-3.5 h-3.5 shrink-0" />
                    <span>{copy.backToSetupBtn}</span>
                  </button>
                </div>
              }
            />
          </div>
        </div>

        {/* Right Sidebar */}
        <div className="lg:col-span-5 xl:col-span-4 space-y-4">
          {incomingDrawOffer && (
            <div className="rounded-xl border border-cyan-400/60 bg-cyan-500/15 p-4 space-y-3">
              <div className="text-sm font-bold text-white">{copy.drawOfferedToYou}</div>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => void handleOfferOrRespondDraw('accept')}
                  className="px-4 py-1.5 rounded-lg bg-[#81B64C] hover:bg-[#8DC356] text-white text-xs font-bold cursor-pointer"
                >
                  {copy.acceptDrawBtn}
                </button>
                <button
                  type="button"
                  onClick={() => void handleOfferOrRespondDraw('decline')}
                  className="px-4 py-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-white text-xs font-bold cursor-pointer"
                >
                  {copy.declineDrawBtn}
                </button>
              </div>
            </div>
          )}

          {resolvedResultText && (
            <div className="rounded-2xl border border-amber-400/65 bg-amber-500/15 p-4 space-y-3">
              <div className="text-sm sm:text-base font-bold text-white">{resolvedResultText}</div>
              <div className="flex flex-wrap items-center gap-2">
                {activeMatchKind !== 'online_friend' && (
                  <button
                    type="button"
                    onClick={() => startLocalOrBotGame(activeMatchKind)}
                    className="min-h-[40px] inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-[#81B64C] hover:bg-[#8DC356] text-white text-xs sm:text-sm font-bold cursor-pointer"
                  >
                    <RefreshCw className="w-4 h-4" />
                    <span>{copy.newMatchBtn}</span>
                  </button>
                )}
                <button
                  type="button"
                  onClick={handleBackToMenu}
                  className="min-h-[40px] inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-slate-800 hover:bg-slate-700 text-white text-xs sm:text-sm font-bold border border-slate-600 cursor-pointer"
                >
                  <RotateCcw className="w-4 h-4" />
                  <span>{copy.backToSetupBtn}</span>
                </button>
              </div>
            </div>
          )}

          {cloudError && (
            <div className="rounded-xl border border-rose-400/55 bg-rose-950/60 p-3 text-xs text-rose-100">
              {cloudError}
            </div>
          )}

          <div className="rounded-2xl border border-slate-700/75 bg-[#0D1119]/75 backdrop-blur-md shadow-xl p-4 space-y-3">
            <div className="flex items-center justify-between pb-2 border-b border-slate-800/80">
              <h3 className="text-xs sm:text-sm font-bold text-white">{copy.movesTitle}</h3>
              <span className="text-xs font-mono text-slate-300 tabular-nums">
                {t.moveCount(movesSan.length)}
              </span>
            </div>

            {movePairs.length === 0 ? (
              <p className="text-xs sm:text-sm text-slate-400 py-2">{copy.noMovesYet}</p>
            ) : (
              <div className="max-h-80 overflow-y-auto pr-1 space-y-1" dir="ltr">
                {movePairs.map((row) => (
                  <div
                    key={row.moveNum}
                    className="grid grid-cols-12 items-center px-2.5 py-1.5 rounded bg-slate-900/50 text-xs font-mono tabular-nums"
                  >
                    <span className="col-span-2 text-slate-400 font-bold">{row.moveNum}.</span>
                    <span className="col-span-5 text-white font-semibold">{row.white}</span>
                    <span className="col-span-5 text-cyan-200 font-semibold">{row.black ?? ''}</span>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      </div>
    </section>
  );
};
