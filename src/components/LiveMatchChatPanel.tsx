import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Castle,
  ChevronDown,
  ChevronUp,
  Crown,
  Flame,
  Loader2,
  MessageCircle,
  Send,
  Shield,
  Smile,
  Sparkles,
  Swords,
  Target,
  Zap,
} from 'lucide-react';
import { ChessPieceSvg, type PieceCode } from './ChessPieces.tsx';
import { getCountryByCode } from '../data/countries.ts';
import type { OnlineRoomChatMessage } from '../types/onlineChess.ts';

interface LiveMatchChatPanelProps {
  matchKey: string;
  messages: OnlineRoomChatMessage[];
  activePlayerId: string;
  playerSide: 'w' | 'b' | null;
  roomStatus: 'waiting' | 'playing' | 'finished';
  canSend: boolean;
  isBotMatch?: boolean;
  opponentName?: string;
  onSendMessage: (text: string) => Promise<boolean>;
}

type PickerTab = 'none' | 'phrases' | 'emojis' | 'pieces';

interface QuickPhraseItem {
  id: string;
  text: string;
  tag?: string;
}

interface PiecePresetItem {
  id: string;
  symbol: string;
  pieceType: 'K' | 'Q' | 'R' | 'B' | 'N' | 'P';
  label: string;
  quickText: string;
}

interface MoveIconItem {
  id: string;
  label: string;
  emoji: string;
  quickText: string;
  tone: 'attack' | 'defense' | 'royal' | 'tactic';
  Icon: React.ComponentType<{ className?: string }>;
}

const QUICK_REACTIONS = [
  { id: 'wave', label: 'تحية', text: '👋 بالتوفيق!' },
  { id: 'clap', label: 'نقلة رائعة', text: '👏 نقلة رائعة!' },
  { id: 'fire', label: 'مشتعل', text: '🔥 مباراة قوية!' },
  { id: 'knight', label: 'قفزة حصان', text: '♘ قفزة حصان ذكية!' },
  { id: 'check', label: 'كش', text: '⚔️ كش ملك!' },
  { id: 'gg', label: 'شكراً', text: '🤝 أحسنت اللعب!' },
];

const READY_PHRASES: QuickPhraseItem[] = [
  { id: 'gl', text: 'بالتوفيق في المباراة! 🤝' },
  { id: 'great', text: 'نقلة رائعة جداً! 👏' },
  { id: 'smart', text: 'تفكير ممتاز! 🧠' },
  { id: 'bold', text: 'تضحية جريئة! 💥' },
  { id: 'wow', text: 'يا لها من مفاجأة! 😮' },
  { id: 'fun', text: 'مباراة ممتعة ومثيرة! 🔥' },
  { id: 'turn', text: 'دورك الآن ⏳' },
  { id: 'pressure', text: 'الوضع يزداد حماساً! ⚡' },
  { id: 'rematch', text: 'هل نلعب جولة أخرى؟ 🔄' },
  { id: 'thanks', text: 'شكراً على المباراة الرائعة! 🏆' },
];

const EMOJI_PALETTE = [
  '👋',
  '👏',
  '🔥',
  '😎',
  '🤔',
  '😮',
  '😅',
  '😂',
  '🤝',
  '🏆',
  '⚡',
  '💪',
  '🎯',
  '👑',
  '💥',
  '🛡️',
  '⏳',
  '❤️',
  '♟️',
  '🫡',
  '🧠',
  '👀',
  '✨',
  '🔄',
];

const PIECE_PRESETS: PiecePresetItem[] = [
  { id: 'king', symbol: '♔', pieceType: 'K', label: 'الملك', quickText: '♔ أمان الملك أولاً!' },
  { id: 'queen', symbol: '♕', pieceType: 'Q', label: 'الوزير', quickText: '♕ هجوم بالوزير!' },
  { id: 'rook', symbol: '♖', pieceType: 'R', label: 'الرخ', quickText: '♖ سيطرة على العمود!' },
  { id: 'bishop', symbol: '♗', pieceType: 'B', label: 'الفيل', quickText: '♗ وتر قاتل بالفيل!' },
  { id: 'knight', symbol: '♘', pieceType: 'N', label: 'الحصان', quickText: '♘ مناورة بالحصان!' },
  { id: 'pawn', symbol: '♙', pieceType: 'P', label: 'البيدق', quickText: '♙ تقدم البيدق!' },
];

const MOVE_ICON_PRESETS: MoveIconItem[] = [
  {
    id: 'check',
    label: 'كش!',
    emoji: '⚔️',
    quickText: '⚔️ كش! انتبه لملكك',
    tone: 'attack',
    Icon: Swords,
  },
  {
    id: 'castle',
    label: 'تبييت',
    emoji: '🏰',
    quickText: '🏰 تبييت وتحصين!',
    tone: 'defense',
    Icon: Castle,
  },
  {
    id: 'promo',
    label: 'ترقية',
    emoji: '👑',
    quickText: '👑 في طريق الترقية!',
    tone: 'royal',
    Icon: Crown,
  },
  {
    id: 'sac',
    label: 'تضحية',
    emoji: '💥',
    quickText: '💥 تضحية تكتيكية!',
    tone: 'attack',
    Icon: Flame,
  },
  {
    id: 'defense',
    label: 'دفاع صلب',
    emoji: '🛡️',
    quickText: '🛡️ دفاع محكم!',
    tone: 'defense',
    Icon: Shield,
  },
  {
    id: 'blitz',
    label: 'نقلة سريعة',
    emoji: '⚡',
    quickText: '⚡ نقلة خاطفة!',
    tone: 'tactic',
    Icon: Zap,
  },
  {
    id: 'endgame',
    label: 'نهاية حاسمة',
    emoji: '🎯',
    quickText: '🎯 نهاية دقيقة!',
    tone: 'tactic',
    Icon: Target,
  },
  {
    id: 'brilliant',
    label: 'نقلة عبقرية',
    emoji: '✨',
    quickText: '✨ يا لها من نقلة عبقرية!',
    tone: 'royal',
    Icon: Sparkles,
  },
];

const PIECE_SYMBOL_TO_CODE: Record<string, PieceCode> = {
  '♔': 'wK',
  '♕': 'wQ',
  '♖': 'wR',
  '♗': 'wB',
  '♘': 'wN',
  '♙': 'wP',
  '♚': 'bK',
  '♛': 'bQ',
  '♜': 'bR',
  '♝': 'bB',
  '♞': 'bN',
  '♟': 'bP',
};

const MOVE_EMOJI_BADGE_MAP: Record<
  string,
  { label: string; badgeClass: string; Icon: React.ComponentType<{ className?: string }> }
> = {
  '⚔️': {
    label: 'هجوم',
    badgeClass: 'bg-rose-500/20 border-rose-400/40 text-rose-200',
    Icon: Swords,
  },
  '🏰': {
    label: 'تبييت',
    badgeClass: 'bg-sky-500/20 border-sky-400/40 text-sky-200',
    Icon: Castle,
  },
  '👑': {
    label: 'ترقية',
    badgeClass: 'bg-amber-500/20 border-amber-400/40 text-amber-200',
    Icon: Crown,
  },
  '💥': {
    label: 'تضحية',
    badgeClass: 'bg-orange-500/20 border-orange-400/40 text-orange-200',
    Icon: Flame,
  },
  '🛡️': {
    label: 'دفاع',
    badgeClass: 'bg-emerald-500/20 border-emerald-400/40 text-emerald-200',
    Icon: Shield,
  },
  '⚡': {
    label: 'سرعة',
    badgeClass: 'bg-yellow-500/20 border-yellow-400/40 text-yellow-200',
    Icon: Zap,
  },
  '🎯': {
    label: 'دقة',
    badgeClass: 'bg-cyan-500/20 border-cyan-400/40 text-cyan-200',
    Icon: Target,
  },
  '✨': {
    label: 'عبقرية',
    badgeClass: 'bg-violet-500/20 border-violet-400/40 text-violet-200',
    Icon: Sparkles,
  },
};

const TOKEN_SPLIT_REGEX = /(♔|♕|♖|♗|♘|♙|♚|♛|♜|♝|♞|♟|⚔️|🏰|👑|💥|🛡️|⚡|🎯|✨)/g;

const renderRichChatText = (text: string): React.ReactNode => {
  const parts = text.split(TOKEN_SPLIT_REGEX);
  return parts.map((part, index) => {
    if (!part) return null;
    const pieceCode = PIECE_SYMBOL_TO_CODE[part];
    if (pieceCode) {
      return (
        <span
          key={`piece-${index}`}
          className="inline-flex items-center justify-center align-middle mx-0.5 w-5 h-5 rounded bg-[#363431] border border-white/15 shadow-xs"
        >
          <ChessPieceSvg piece={pieceCode} className="w-4 h-4" />
        </span>
      );
    }

    const moveBadge = MOVE_EMOJI_BADGE_MAP[part];
    if (moveBadge) {
      const IconComp = moveBadge.Icon;
      return (
        <span
          key={`move-${index}`}
          className={`inline-flex items-center justify-center align-middle mx-0.5 w-5 h-5 rounded border ${moveBadge.badgeClass}`}
          title={moveBadge.label}
        >
          <IconComp className="w-3.5 h-3.5" />
        </span>
      );
    }

    return <React.Fragment key={`txt-${index}`}>{part}</React.Fragment>;
  });
};

const formatMessageTime = (timestamp: number): string => {
  if (!timestamp || !Number.isFinite(timestamp)) return '';
  try {
    return new Date(timestamp).toLocaleTimeString('ar-EG', {
      hour: '2-digit',
      minute: '2-digit',
    });
  } catch {
    return '';
  }
};

export const LiveMatchChatPanel: React.FC<LiveMatchChatPanelProps> = ({
  matchKey,
  messages,
  activePlayerId,
  playerSide,
  roomStatus,
  canSend,
  isBotMatch = false,
  opponentName,
  onSendMessage,
}) => {
  const [isCollapsed, setIsCollapsed] = useState<boolean>(false);
  const [activeTab, setActiveTab] = useState<PickerTab>('none');
  const [instantReactionMode, setInstantReactionMode] = useState<boolean>(true);
  const [draft, setDraft] = useState<string>('');
  const [isSending, setIsSending] = useState<boolean>(false);
  const [unreadCount, setUnreadCount] = useState<number>(0);

  const listRef = useRef<HTMLDivElement | null>(null);
  const inputRef = useRef<HTMLInputElement | null>(null);
  const seenIdsRef = useRef<Set<string>>(new Set());
  const prevMatchKeyRef = useRef<string>('');

  const pieceColorPrefix: 'w' | 'b' = playerSide === 'b' ? 'b' : 'w';

  useEffect(() => {
    if (prevMatchKeyRef.current !== matchKey) {
      prevMatchKeyRef.current = matchKey;
      seenIdsRef.current = new Set();
      setDraft('');
      setActiveTab('none');
      setUnreadCount(0);
    }
  }, [matchKey]);

  useEffect(() => {
    if (!isCollapsed) {
      for (const msg of messages) {
        seenIdsRef.current.add(msg.id);
      }
      setUnreadCount(0);
      return;
    }

    let nextUnread = 0;
    for (const msg of messages) {
      if (msg.playerId === activePlayerId) {
        seenIdsRef.current.add(msg.id);
      } else if (!seenIdsRef.current.has(msg.id)) {
        nextUnread += 1;
      }
    }
    setUnreadCount(nextUnread);
  }, [activePlayerId, isCollapsed, messages]);

  useEffect(() => {
    if (isCollapsed) return;
    const el = listRef.current;
    if (el) {
      el.scrollTop = el.scrollHeight;
    }
  }, [isCollapsed, messages.length]);

  const sendTextDirect = useCallback(
    async (rawText: string, clearDraftOnSuccess: boolean) => {
      const cleaned = rawText.replace(/[\r\n\t]/g, ' ').trim().slice(0, 180);
      if (!cleaned || isSending || !canSend) return;
      setIsSending(true);
      try {
        const ok = await onSendMessage(cleaned);
        if (ok && clearDraftOnSuccess) {
          setDraft('');
        }
      } finally {
        setIsSending(false);
      }
    },
    [canSend, isSending, onSendMessage]
  );

  const appendToDraft = useCallback((token: string) => {
    setDraft((prev) => {
      const needsSpace = prev.length > 0 && !prev.endsWith(' ');
      const next = `${prev}${needsSpace ? ' ' : ''}${token}`;
      return next.slice(0, 180);
    });
    inputRef.current?.focus();
  }, []);

  const handleSubmit = (event: React.FormEvent) => {
    event.preventDefault();
    void sendTextDirect(draft, true);
  };

  const handleQuickTokenAction = (instantText: string, insertToken: string) => {
    if (!canSend) return;
    if (instantReactionMode && !draft.trim()) {
      void sendTextDirect(instantText, false);
    } else {
      appendToDraft(insertToken);
    }
  };

  const toggleTab = (tab: Exclude<PickerTab, 'none'>) => {
    if (isCollapsed) {
      setIsCollapsed(false);
    }
    setActiveTab((prev) => (prev === tab ? 'none' : tab));
  };

  const whitePiecesForPicker = useMemo(
    () =>
      PIECE_PRESETS.map((item) => {
        const pieceCode = `${pieceColorPrefix}${item.pieceType}` as PieceCode;
        const colorAwareSymbol =
          pieceColorPrefix === 'b'
            ? ({ K: '♚', Q: '♛', R: '♜', B: '♝', N: '♞', P: '♟' }[item.pieceType] ?? item.symbol)
            : item.symbol;
        const colorAwareText =
          pieceColorPrefix === 'b'
            ? item.quickText.replace(item.symbol, colorAwareSymbol)
            : item.quickText;
        return {
          ...item,
          pieceCode,
          symbol: colorAwareSymbol,
          quickText: colorAwareText,
        };
      }),
    [pieceColorPrefix]
  );

  return (
    <section
      aria-label="دردشة المباراة المباشرة"
      className="w-full mt-2 rounded-xl bg-[#21201d] border border-white/[0.08] shadow-lg overflow-hidden"
    >
      {/* Header */}
      <div className="flex items-center justify-between gap-2 px-3 py-2 bg-[#262421] border-b border-white/[0.08]">
        <button
          type="button"
          onClick={() => setIsCollapsed((prev) => !prev)}
          className="flex items-center gap-2 min-w-0 text-right cursor-pointer touch-manipulation min-h-[36px]"
        >
          <span className="w-7 h-7 rounded-lg bg-[#81b64c]/20 border border-[#81b64c]/40 flex items-center justify-center shrink-0">
            <MessageCircle className="w-4 h-4 text-[#81b64c]" />
          </span>
          <div className="min-w-0">
            <div className="flex items-center gap-1.5">
              <h3 className="text-xs sm:text-sm font-extrabold text-white truncate">
                دردشة المباراة
              </h3>
              {messages.length > 0 && (
                <span className="px-1.5 py-0.5 rounded bg-[#363431] text-[10px] font-mono font-bold text-[#d5d2cc] tabular-nums">
                  {messages.length}
                </span>
              )}
              {isCollapsed && unreadCount > 0 && (
                <span className="px-1.5 py-0.5 rounded bg-rose-600 text-white text-[10px] font-mono font-extrabold tabular-nums">
                  +{unreadCount}
                </span>
              )}
            </div>
            <p className="text-[11px] text-[#9b9894] truncate">
              {isBotMatch
                ? `محادثة تفاعلية مع ${opponentName || 'المحرك'}`
                : roomStatus === 'waiting'
                ? 'أرسل تحية بانتظار انضمام خصمك'
                : 'تواصل بالإيموجي والعبارات وأيقونات الشطرنج'}
            </p>
          </div>
        </button>

        <button
          type="button"
          onClick={() => setIsCollapsed((prev) => !prev)}
          aria-expanded={!isCollapsed}
          aria-label={isCollapsed ? 'إظهار الدردشة' : 'تصغير الدردشة'}
          className="min-h-[36px] min-w-[36px] px-2 rounded-lg bg-[#363431] hover:bg-[#44413d] text-[#d5d2cc] flex items-center justify-center gap-1 text-xs font-bold whitespace-nowrap cursor-pointer touch-manipulation shrink-0"
        >
          {isCollapsed ? (
            <>
              <span>فتح</span>
              <ChevronDown className="w-4 h-4" />
            </>
          ) : (
            <ChevronUp className="w-4 h-4" />
          )}
        </button>
      </div>

      {!isCollapsed && (
        <>
          {/* Live Message Stream */}
          <div
            ref={listRef}
            className="h-[156px] sm:h-[180px] overflow-y-auto px-3 py-2.5 space-y-2 bg-[#191815] scroll-smooth"
          >
            {messages.length === 0 ? (
              <div className="h-full flex flex-col items-center justify-center text-center px-4 gap-1.5">
                <p className="text-xs font-bold text-[#a8a5a0]">
                  لا توجد رسائل بعد — ابدأ بتحية أو نقلة تعبيرية!
                </p>
                <p className="text-[11px] text-[#7c7974]">
                  اضغط على أي عبارة سريعة أو رمز قطعة لإرساله فوراً
                </p>
              </div>
            ) : (
              messages.map((msg) => {
                const isSelf = msg.playerId === activePlayerId;
                const isBotSender = msg.playerId.startsWith('bot:');
                const country = getCountryByCode(msg.country);
                const formattedTime = formatMessageTime(msg.timestamp);

                return (
                  <div
                    key={msg.id}
                    className={`flex flex-col ${isSelf ? 'items-end' : 'items-start'}`}
                  >
                    <div
                      className={`max-w-[88%] rounded-xl px-3 py-1.5 text-xs sm:text-[13px] leading-relaxed border ${
                        isSelf
                          ? 'bg-[#81b64c]/20 border-[#81b64c]/45 text-[#f4f9ef]'
                          : 'bg-[#2a2824] border-white/[0.08] text-[#eceae6]'
                      }`}
                    >
                      <div className="flex items-center justify-between gap-2 mb-0.5 text-[10px]">
                        <span className="inline-flex items-center gap-1 font-bold">
                          <span aria-hidden="true">{isBotSender ? '🤖' : country.flag}</span>
                          <span className={isSelf ? 'text-[#a9d977]' : 'text-[#e6b450]'}>
                            {isSelf ? 'أنت' : msg.name}
                          </span>
                        </span>
                        {formattedTime && (
                          <span className="text-[#88857f] font-mono tabular-nums">
                            {formattedTime}
                          </span>
                        )}
                      </div>
                      <p className="break-words whitespace-pre-wrap flex flex-wrap items-center gap-0.5">
                        {renderRichChatText(msg.text)}
                      </p>
                    </div>
                  </div>
                );
              })
            )}
          </div>

          {/* 1-Tap Expressive Bar (Always visible for fast blitz reactions) */}
          <div className="px-2.5 py-2 bg-[#23211e] border-t border-white/[0.06] flex items-center gap-1.5 overflow-x-auto [scrollbar-width:none] [&::-webkit-scrollbar]:hidden touch-pan-x">
            {QUICK_REACTIONS.map((reaction) => (
              <button
                key={reaction.id}
                type="button"
                disabled={!canSend || isSending}
                onClick={() => void sendTextDirect(reaction.text, false)}
                className="min-h-[34px] px-2.5 rounded-lg bg-[#312f2b] hover:bg-[#3f3c37] active:scale-[0.97] disabled:opacity-45 border border-white/[0.08] text-xs font-bold text-[#eae7e1] whitespace-nowrap inline-flex items-center gap-1.5 shrink-0 cursor-pointer touch-manipulation transition-transform"
              >
                {renderRichChatText(reaction.text)}
              </button>
            ))}
          </div>

          {/* Picker Tabs: Ready Phrases | Emojis | Pieces & Moves */}
          <div className="px-2.5 py-1.5 bg-[#1e1d1a] border-t border-white/[0.06] flex flex-wrap items-center justify-between gap-1.5">
            <div className="flex items-center gap-1.5 flex-wrap">
              <button
                type="button"
                onClick={() => toggleTab('phrases')}
                className={`min-h-[36px] px-2.5 rounded-lg text-xs font-bold whitespace-nowrap inline-flex items-center gap-1.5 border cursor-pointer touch-manipulation transition-colors ${
                  activeTab === 'phrases'
                    ? 'bg-[#81b64c] border-[#96ca62] text-white'
                    : 'bg-[#2c2a26] hover:bg-[#373530] border-white/[0.08] text-[#dcd9d4]'
                }`}
              >
                <MessageCircle className="w-3.5 h-3.5 shrink-0" />
                <span>عبارات جاهزة</span>
              </button>

              <button
                type="button"
                onClick={() => toggleTab('emojis')}
                className={`min-h-[36px] px-2.5 rounded-lg text-xs font-bold whitespace-nowrap inline-flex items-center gap-1.5 border cursor-pointer touch-manipulation transition-colors ${
                  activeTab === 'emojis'
                    ? 'bg-[#81b64c] border-[#96ca62] text-white'
                    : 'bg-[#2c2a26] hover:bg-[#373530] border-white/[0.08] text-[#dcd9d4]'
                }`}
              >
                <Smile className="w-3.5 h-3.5 shrink-0" />
                <span>إيموجي</span>
              </button>

              <button
                type="button"
                onClick={() => toggleTab('pieces')}
                className={`min-h-[36px] px-2.5 rounded-lg text-xs font-bold whitespace-nowrap inline-flex items-center gap-1.5 border cursor-pointer touch-manipulation transition-colors ${
                  activeTab === 'pieces'
                    ? 'bg-[#81b64c] border-[#96ca62] text-white'
                    : 'bg-[#2c2a26] hover:bg-[#373530] border-white/[0.08] text-[#dcd9d4]'
                }`}
              >
                <Swords className="w-3.5 h-3.5 shrink-0" />
                <span>القطع والحركات</span>
              </button>
            </div>

            {(activeTab === 'emojis' || activeTab === 'pieces') && (
              <button
                type="button"
                onClick={() => setInstantReactionMode((prev) => !prev)}
                className={`min-h-[32px] px-2 rounded-md text-[11px] font-bold whitespace-nowrap border cursor-pointer touch-manipulation ${
                  instantReactionMode
                    ? 'bg-[#81b64c]/20 border-[#81b64c]/50 text-[#b4e484]'
                    : 'bg-[#2c2a26] border-white/10 text-[#b8b5b0]'
                }`}
                title="تبديل بين الإرسال الفوري بنقرة واحدة أو الإدراج في النص"
              >
                {instantReactionMode ? '⚡ إرسال فوري' : '✏️ إدراج بالنص'}
              </button>
            )}
          </div>

          {/* Expandable Tray: Canned Phrases */}
          {activeTab === 'phrases' && (
            <div className="p-2.5 bg-[#1b1a17] border-t border-white/[0.06] grid grid-cols-2 sm:grid-cols-2 gap-1.5 max-h-[164px] overflow-y-auto">
              {READY_PHRASES.map((phrase) => (
                <button
                  key={phrase.id}
                  type="button"
                  disabled={!canSend || isSending}
                  onClick={() => void sendTextDirect(phrase.text, false)}
                  className="min-h-[38px] px-2.5 py-1.5 rounded-lg bg-[#2a2824] hover:bg-[#363430] active:scale-[0.98] disabled:opacity-45 border border-white/[0.07] text-xs font-bold text-[#eeece8] text-right flex items-center justify-between gap-1.5 cursor-pointer touch-manipulation"
                >
                  <span className="truncate">{phrase.text}</span>
                </button>
              ))}
            </div>
          )}

          {/* Expandable Tray: Emojis */}
          {activeTab === 'emojis' && (
            <div className="p-2.5 bg-[#1b1a17] border-t border-white/[0.06]">
              <div className="grid grid-cols-6 sm:grid-cols-8 gap-1.5">
                {EMOJI_PALETTE.map((emoji) => (
                  <button
                    key={emoji}
                    type="button"
                    disabled={!canSend || isSending}
                    onClick={() => handleQuickTokenAction(emoji, emoji)}
                    className="min-h-[40px] rounded-lg bg-[#2a2824] hover:bg-[#383631] active:scale-95 disabled:opacity-45 border border-white/[0.06] text-lg flex items-center justify-center cursor-pointer touch-manipulation"
                    aria-label={`إرسال ${emoji}`}
                  >
                    {emoji}
                  </button>
                ))}
              </div>
            </div>
          )}

          {/* Expandable Tray: Expressive Chess Pieces & Tactical Moves */}
          {activeTab === 'pieces' && (
            <div className="p-2.5 bg-[#1b1a17] border-t border-white/[0.06] space-y-2.5 max-h-[220px] overflow-y-auto">
              <div>
                <p className="text-[11px] font-bold text-[#9e9b95] mb-1.5">أيقونات القطع</p>
                <div className="grid grid-cols-3 sm:grid-cols-6 gap-1.5">
                  {whitePiecesForPicker.map((item) => (
                    <button
                      key={item.id}
                      type="button"
                      disabled={!canSend || isSending}
                      onClick={() => handleQuickTokenAction(item.quickText, item.symbol)}
                      className="min-h-[42px] px-2 py-1.5 rounded-lg bg-[#2a2824] hover:bg-[#373430] active:scale-95 disabled:opacity-45 border border-white/[0.08] flex items-center justify-center gap-1.5 text-xs font-bold text-[#f0ede8] cursor-pointer touch-manipulation"
                    >
                      <ChessPieceSvg piece={item.pieceCode} className="w-5 h-5 shrink-0" />
                      <span className="whitespace-nowrap">{item.label}</span>
                    </button>
                  ))}
                </div>
              </div>

              <div>
                <p className="text-[11px] font-bold text-[#9e9b95] mb-1.5">أيقونات الحركات والتكتيك</p>
                <div className="grid grid-cols-2 sm:grid-cols-4 gap-1.5">
                  {MOVE_ICON_PRESETS.map((moveItem) => {
                    const IconComp = moveItem.Icon;
                    const toneStyle =
                      moveItem.tone === 'attack'
                        ? 'text-rose-300 bg-rose-500/15 border-rose-400/35'
                        : moveItem.tone === 'defense'
                        ? 'text-emerald-300 bg-emerald-500/15 border-emerald-400/35'
                        : moveItem.tone === 'royal'
                        ? 'text-amber-300 bg-amber-500/15 border-amber-400/35'
                        : 'text-cyan-300 bg-cyan-500/15 border-cyan-400/35';

                    return (
                      <button
                        key={moveItem.id}
                        type="button"
                        disabled={!canSend || isSending}
                        onClick={() =>
                          handleQuickTokenAction(moveItem.quickText, `${moveItem.emoji} ${moveItem.label}`)
                        }
                        className="min-h-[40px] px-2.5 py-1.5 rounded-lg bg-[#2a2824] hover:bg-[#373430] active:scale-95 disabled:opacity-45 border border-white/[0.08] flex items-center justify-start gap-2 text-xs font-bold text-[#f0ede8] cursor-pointer touch-manipulation"
                      >
                        <span
                          className={`w-6 h-6 rounded-md border flex items-center justify-center shrink-0 ${toneStyle}`}
                        >
                          <IconComp className="w-3.5 h-3.5" />
                        </span>
                        <span className="truncate">{moveItem.label}</span>
                      </button>
                    );
                  })}
                </div>
              </div>
            </div>
          )}

          {/* Composer */}
          <form
            onSubmit={handleSubmit}
            className="p-2.5 bg-[#21201d] border-t border-white/[0.08] flex items-center gap-2"
          >
            <input
              ref={inputRef}
              type="text"
              maxLength={180}
              disabled={!canSend}
              value={draft}
              onChange={(e) => setDraft(e.target.value)}
              placeholder={
                canSend
                  ? 'اكتب رسالة أو اختر إيموجي / قطعة...'
                  : roomStatus === 'finished'
                  ? 'أُغلقت الغرفة بعد انتهاء المباراة'
                  : 'انضم للمباراة لتفعيل الدردشة'
              }
              className="flex-1 min-w-0 min-h-[42px] px-3 py-2 rounded-xl bg-[#161512] border border-white/12 text-xs sm:text-sm text-white placeholder:text-[#7f7c77] focus:outline-none focus:border-[#81b64c] disabled:opacity-50"
            />
            <button
              type="submit"
              disabled={!canSend || !draft.trim() || isSending}
              aria-label="إرسال الرسالة"
              className="min-h-[42px] min-w-[46px] px-3.5 rounded-xl bg-[#81b64c] hover:bg-[#93c55f] disabled:opacity-45 text-white text-xs font-extrabold inline-flex items-center justify-center gap-1.5 whitespace-nowrap cursor-pointer touch-manipulation shrink-0 transition-colors"
            >
              {isSending ? (
                <Loader2 className="w-4 h-4 animate-spin" />
              ) : (
                <>
                  <Send className="w-4 h-4" />
                  <span className="hidden sm:inline">إرسال</span>
                </>
              )}
            </button>
          </form>
        </>
      )}
    </section>
  );
};
