/**
 * @author Hemza Harigui
 * @fingerprint HH-CVSU-2026
 */
import React, { useCallback, useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { Loader2, MessageCircle, Send, X } from 'lucide-react';
import { getCountryByCode } from '../data/countries.ts';
import type { SupportedLanguage } from '../i18n/translations.ts';
import type { OnlineRoomChatMessage } from '../types/onlineChess.ts';

interface FloatingMatchChatBubbleProps {
  roomId: string;
  roomTitle: string;
  roomStatus: 'waiting' | 'playing' | 'finished';
  messages: OnlineRoomChatMessage[];
  activePlayerId: string;
  language: SupportedLanguage;
  dir: 'rtl' | 'ltr';
  labels: {
    roomChat: string;
    noChatMessages: string;
    chatPlaceholder: string;
    sendChat: string;
    joinBtn: string;
  };
  onSendMessage: (text: string) => Promise<boolean>;
  onJoinRematchCode?: (code: string) => void;
  isJoiningRoom?: boolean;
  isOpen?: boolean;
  onOpenChange?: (open: boolean) => void;
  onUnreadCountChange?: (count: number) => void;
  hideTrigger?: boolean;
  anchorPosition?: 'top' | 'bottom';
}

interface PinnedMatchChatButtonProps {
  label: string;
  language: SupportedLanguage;
  isOpen: boolean;
  unreadCount: number;
  compact?: boolean;
  onToggle: () => void;
}

const CLOSE_LABEL: Record<SupportedLanguage, string> = {
  ar: 'إغلاق المحادثة',
  en: 'Close chat',
  fr: 'Fermer le chat',
  ru: 'Закрыть чат',
  zh: '关闭聊天',
  pt: 'Fechar chat',
  hi: 'चैट बंद करें',
  id: 'Tutup obrolan',
  es: 'Cerrar chat',
  tr: 'Sohbeti kapat',
  de: 'Chat schließen',
  it: 'Chiudi chat',
  fa: 'بستن گفتگو',
};

const OPEN_LABEL: Record<SupportedLanguage, string> = {
  ar: 'فتح المحادثة المباشرة',
  en: 'Open match chat',
  fr: 'Ouvrir le chat du match',
  ru: 'Открыть чат матча',
  zh: '打开对局聊天',
  pt: 'Abrir chat da partida',
  hi: 'मैच चैट खोलें',
  id: 'Buka obrolan pertandingan',
  es: 'Abrir chat de la partida',
  tr: 'Maç sohbetini aç',
  de: 'Match-Chat öffnen',
  it: 'Apri chat della partita',
  fa: 'باز کردن گفتگوی بازی',
};

export const PinnedMatchChatButton: React.FC<PinnedMatchChatButtonProps> = ({
  label,
  language,
  isOpen,
  unreadCount,
  compact = false,
  onToggle,
}) => (
  <button
    type="button"
    data-testid="floating-chat-bubble"
    onClick={onToggle}
    aria-expanded={isOpen}
    aria-label={isOpen ? (CLOSE_LABEL[language] ?? CLOSE_LABEL.en) : (OPEN_LABEL[language] ?? OPEN_LABEL.en)}
    title={label}
    className={`relative inline-flex items-center justify-center gap-1.5 font-bold rounded-lg border whitespace-nowrap transition-colors duration-150 touch-manipulation cursor-pointer shrink-0 focus:outline-none focus-visible:ring-2 focus-visible:ring-emerald-300 ${
      compact ? 'min-h-[30px] px-2.5 text-[11px]' : 'min-h-[34px] px-3 text-xs'
    } ${
      isOpen
        ? 'bg-emerald-400 hover:bg-emerald-300 text-slate-950 border-emerald-200'
        : 'bg-emerald-600 hover:bg-emerald-500 text-white border-emerald-300/75 shadow-[0_6px_18px_-6px_rgba(16,185,129,0.75)]'
    }`}
  >
    <MessageCircle className="w-3.5 h-3.5 shrink-0" />
    <span>{label}</span>
    {unreadCount > 0 && !isOpen && (
      <span
        data-testid="unread-chat-badge"
        className="min-w-[18px] h-[18px] px-1 rounded-md bg-rose-600 text-white text-[10px] font-mono font-extrabold tabular-nums border border-rose-200/60 flex items-center justify-center leading-none"
      >
        {unreadCount > 99 ? '99+' : unreadCount}
      </span>
    )}
  </button>
);

export const FloatingMatchChatBubble: React.FC<FloatingMatchChatBubbleProps> = ({
  roomId,
  roomTitle,
  roomStatus,
  messages,
  activePlayerId,
  language,
  dir,
  labels,
  onSendMessage,
  onJoinRematchCode,
  isJoiningRoom = false,
  isOpen: controlledIsOpen,
  onOpenChange,
  onUnreadCountChange,
  hideTrigger = false,
  anchorPosition = 'bottom',
}) => {
  const [internalIsOpen, setInternalIsOpen] = useState(false);
  const [draft, setDraft] = useState('');
  const [isSending, setIsSending] = useState(false);
  const [unreadCount, setUnreadCount] = useState(0);

  const isControlled = typeof controlledIsOpen === 'boolean';
  const isOpen = isControlled ? controlledIsOpen : internalIsOpen;
  const setIsOpen = useCallback(
    (next: boolean) => {
      if (!isControlled) {
        setInternalIsOpen(next);
      }
      onOpenChange?.(next);
    },
    [isControlled, onOpenChange]
  );

  const seenIdsRef = useRef<Set<string>>(new Set());
  const activeRoomRef = useRef<string>('');
  const scrollContainerRef = useRef<HTMLDivElement | null>(null);
  const inputRef = useRef<HTMLInputElement | null>(null);

  // Reset per-room state when switching rooms
  useEffect(() => {
    if (activeRoomRef.current !== roomId) {
      activeRoomRef.current = roomId;
      seenIdsRef.current = new Set();
      setIsOpen(false);
      setDraft('');
      setUnreadCount(0);
    }
  }, [roomId, setIsOpen]);

  // Keep unread counter synced accurately against incoming messages
  useEffect(() => {
    if (isOpen) {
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
  }, [activePlayerId, isOpen, messages]);

  useEffect(() => {
    onUnreadCountChange?.(unreadCount);
  }, [onUnreadCountChange, unreadCount]);

  // Auto-scroll and focus input when opened or receiving messages while open
  useEffect(() => {
    if (!isOpen) return;
    const listEl = scrollContainerRef.current;
    if (listEl) {
      listEl.scrollTop = listEl.scrollHeight;
    }
  }, [isOpen, messages.length]);

  useEffect(() => {
    if (!isOpen) return;
    const timer = globalThis.setTimeout(() => {
      inputRef.current?.focus();
    }, 60);
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.stopPropagation();
        setIsOpen(false);
      }
    };
    window.addEventListener('keydown', onKeyDown, true);
    return () => {
      globalThis.clearTimeout(timer);
      window.removeEventListener('keydown', onKeyDown, true);
    };
  }, [isOpen, setIsOpen]);

  const handleOpenChat = () => {
    for (const msg of messages) {
      seenIdsRef.current.add(msg.id);
    }
    setUnreadCount(0);
    setIsOpen(true);
  };

  const handleCloseChat = () => {
    for (const msg of messages) {
      seenIdsRef.current.add(msg.id);
    }
    setUnreadCount(0);
    setIsOpen(false);
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const cleaned = draft.trim();
    if (!cleaned || isSending) return;

    setIsSending(true);
    try {
      const sent = await onSendMessage(cleaned);
      if (sent) {
        setDraft('');
      }
    } finally {
      setIsSending(false);
    }
  };

  if (!isOpen) {
    if (hideTrigger) {
      return null;
    }
    return (
      <button
        type="button"
        data-testid="floating-chat-bubble"
        onClick={handleOpenChat}
        aria-label={OPEN_LABEL[language] ?? OPEN_LABEL.en}
        className="fixed bottom-5 end-5 z-[60] w-14 h-14 sm:w-16 sm:h-16 rounded-full bg-emerald-600 hover:bg-emerald-500 active:scale-95 text-white border-2 border-emerald-300/85 shadow-[0_12px_30px_-6px_rgba(16,185,129,0.75)] flex items-center justify-center transition-all duration-150 cursor-pointer focus:outline-none focus-visible:ring-2 focus-visible:ring-emerald-300"
      >
        <MessageCircle className="w-6 h-6 sm:w-7 sm:h-7" />
        {unreadCount > 0 && (
          <span
            data-testid="unread-chat-badge"
            className="absolute -top-1 -end-1 min-w-[22px] h-[22px] px-1.5 rounded-full bg-rose-600 text-white text-[11px] font-mono font-extrabold tabular-nums border-2 border-[#0B0E14] flex items-center justify-center shadow-md"
          >
            {unreadCount > 99 ? '99+' : unreadCount}
          </span>
        )}
      </button>
    );
  }

  const dialogNode = (
    <div
      role="dialog"
      aria-label={labels.roomChat}
      dir={dir}
      data-testid="floating-chat-window"
      className={`fixed ${
        anchorPosition === 'top'
          ? 'top-14 sm:top-16 end-3 sm:end-5 max-h-[min(70dvh,500px)]'
          : 'bottom-4 end-4 max-h-[72dvh]'
      } z-[140] w-[calc(100vw-1.5rem)] sm:w-[376px] flex flex-col rounded-2xl border border-emerald-400/55 bg-[#0D131F]/96 backdrop-blur-md shadow-2xl overflow-hidden`}
    >
      {/* Window Header */}
      <div className="flex items-center justify-between gap-2 px-3.5 py-2.5 bg-emerald-950/60 border-b border-emerald-400/30 shrink-0">
        <div className="flex items-center gap-2 min-w-0">
          <span className="w-8 h-8 rounded-lg bg-emerald-500/25 border border-emerald-400/50 flex items-center justify-center shrink-0">
            <MessageCircle className="w-4 h-4 text-emerald-300" />
          </span>
          <div className="min-w-0">
            <h3 className="text-xs sm:text-sm font-bold text-white truncate">{labels.roomChat}</h3>
            <p className="text-[11px] text-emerald-200/80 truncate">{roomTitle}</p>
          </div>
        </div>

        <button
          type="button"
          data-testid="close-chat-window"
          onClick={handleCloseChat}
          aria-label={CLOSE_LABEL[language] ?? CLOSE_LABEL.en}
          className="min-h-[40px] min-w-[40px] inline-flex items-center justify-center rounded-xl bg-slate-900/90 hover:bg-slate-800 border border-slate-700 text-slate-200 transition-colors cursor-pointer"
        >
          <X className="w-4 h-4" />
        </button>
      </div>

      {/* Messages Stream */}
      <div
        ref={scrollContainerRef}
        className="flex-1 min-h-[210px] max-h-[340px] overflow-y-auto p-3 space-y-2.5 bg-slate-950/55"
      >
        {messages.length === 0 ? (
          <p className="text-xs text-slate-400 text-center py-10">{labels.noChatMessages}</p>
        ) : (
          messages.map((msg) => {
            const isSelf = msg.playerId === activePlayerId;
            const senderCountry = getCountryByCode(msg.country);
            const rematchCodeMatch = msg.text.match(/\b([A-HJ-NP-Z2-9]{6})\b/);
            const isRematchNotice =
              Boolean(rematchCodeMatch) &&
              !isSelf &&
              roomStatus === 'finished' &&
              msg.text.includes('🔄');

            return (
              <div
                key={msg.id}
                className={`flex flex-col ${isSelf ? 'items-end' : 'items-start'}`}
              >
                <div
                  className={`max-w-[85%] rounded-xl px-3 py-2 text-xs leading-relaxed border ${
                    isSelf
                      ? 'bg-emerald-600/25 border-emerald-400/45 text-emerald-50'
                      : 'bg-slate-900/90 border-slate-700/80 text-slate-100'
                  }`}
                >
                  <div className="flex items-center gap-1.5 mb-0.5 text-[11px]">
                    <span aria-hidden="true">{senderCountry.flag}</span>
                    <strong className={isSelf ? 'text-emerald-200' : 'text-cyan-200'}>
                      {msg.name}
                    </strong>
                  </div>
                  <p className="break-words whitespace-pre-wrap">{msg.text}</p>

                  {isRematchNotice && rematchCodeMatch && onJoinRematchCode && (
                    <button
                      type="button"
                      disabled={isJoiningRoom}
                      onClick={() => onJoinRematchCode(rematchCodeMatch[1])}
                      className="mt-2 px-2.5 py-1 text-[11px] font-bold bg-emerald-400 hover:bg-emerald-300 text-slate-950 rounded-md cursor-pointer"
                    >
                      {labels.joinBtn}
                    </button>
                  )}
                </div>
              </div>
            );
          })
        )}
      </div>

      {/* Message Input */}
      <form
        onSubmit={(e) => void handleSubmit(e)}
        className="p-2.5 bg-[#0D131F] border-t border-slate-800 flex items-center gap-2 shrink-0"
      >
        <input
          ref={inputRef}
          type="text"
          maxLength={180}
          value={draft}
          onChange={(e) => setDraft(e.target.value)}
          placeholder={labels.chatPlaceholder}
          className="flex-1 min-h-[40px] px-3 py-2 text-xs sm:text-sm text-white bg-slate-950/80 border border-slate-700/80 rounded-xl focus:outline-none focus:border-emerald-400"
        />
        <button
          type="submit"
          disabled={!draft.trim() || isSending}
          aria-label={labels.sendChat}
          className="min-h-[40px] min-w-[44px] inline-flex items-center justify-center px-3 py-2 text-xs font-bold text-slate-950 bg-emerald-400 hover:bg-emerald-300 disabled:opacity-50 rounded-xl transition-all duration-150 cursor-pointer"
        >
          {isSending ? <Loader2 className="w-4 h-4 animate-spin" /> : <Send className="w-4 h-4" />}
        </button>
      </form>
    </div>
  );

  if (typeof document !== 'undefined') {
    return createPortal(dialogNode, document.body);
  }

  return dialogNode;
};
