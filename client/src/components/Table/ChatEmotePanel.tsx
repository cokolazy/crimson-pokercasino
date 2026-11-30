import { useEffect, useRef, useState } from 'react';
import type { ChatMessagePayload, EmoteId } from '@crimson-holdem/shared';
import { EMOTE_LIST, EMOTE_MAP } from '../shared/emoteConfig';
import { soundManager } from '../../utils/soundManager';

interface ChatEmotePanelProps {
  messages: ChatMessagePayload[];
  localPlayerId: string | null;
  onSendChat: (payload: { text?: string; emote?: EmoteId }) => void;
}

export function ChatEmotePanel({
  messages,
  localPlayerId,
  onSendChat,
}: ChatEmotePanelProps) {
  const [open, setOpen] = useState(false);
  const [draft, setDraft] = useState('');
  const [unreadCount, setUnreadCount] = useState(0);
  const seenCountRef = useRef(messages.length);
  const panelRef = useRef<HTMLDivElement | null>(null);
  const logEndRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    if (open) {
      seenCountRef.current = messages.length;
      setUnreadCount(0);
      logEndRef.current?.scrollIntoView({ behavior: 'smooth' });
      return;
    }
    if (messages.length > seenCountRef.current) {
      setUnreadCount((c) => Math.min(9, c + (messages.length - seenCountRef.current)));
      seenCountRef.current = messages.length;
    } else if (messages.length < seenCountRef.current) {
      seenCountRef.current = messages.length;
      setUnreadCount(0);
    }
  }, [messages.length, open]);

  useEffect(() => {
    if (!open) return;
    const onPointerDown = (e: PointerEvent) => {
      if (panelRef.current && !panelRef.current.contains(e.target as Node)) {
        setOpen(false);
      }
    };
    document.addEventListener('pointerdown', onPointerDown);
    return () => document.removeEventListener('pointerdown', onPointerDown);
  }, [open]);

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const clean = draft.trim().slice(0, 80);
    if (!clean) return;
    soundManager.play('card_deal', { volume: 0.48, pitchJitter: 0.06 });
    onSendChat({ text: clean });
    setDraft('');
  };

  const handleSendEmote = (emote: EmoteId) => {
    onSendChat({ emote });
  };

  return (
    <div
      ref={panelRef}
      className="relative z-[55] shrink-0 md:fixed md:bottom-3 md:right-3 md:z-50"
    >
      {/* Thumb-friendly Chat & Emote Trigger: above action bar on mobile (<768px), bottom-right corner on desktop (>=768px) */}
      <button
        type="button"
        onClick={() => setOpen((v) => !v)}
        title="Chat & Emote"
        aria-label="Buka Chat dan Emote"
        aria-expanded={open}
        className={`relative pixel-btn px-2 py-1 sm:px-2.5 sm:py-1.5 md:px-3 md:py-2.5 md:min-h-[44px] text-[10px] sm:text-xs font-pixel-title flex items-center gap-1 shadow-[0_4px_0_#090A10] ${
          open
            ? 'bg-[#364266] text-[#FFE45E] ring-2 ring-[#FFE45E]/70'
            : 'bg-[#222B42] text-[#F8F9FA] hover:text-[#FFE45E]'
        }`}
      >
        <span className="text-xs sm:text-sm leading-none">💬</span>
        <span className="hidden sm:inline text-[8px] md:text-[10px] tracking-wider">CHAT</span>
        {unreadCount > 0 && !open && (
          <span className="absolute -right-1.5 -top-1.5 bg-[#DC2626] border-2 border-[#090B12] px-1 text-[8px] font-pixel-title text-white leading-tight shadow-[0_2px_0_#000] animate-bounce">
            {unreadCount}
          </span>
        )}
      </button>

      {/* Mobile (<768px): compact floating bottom-sheet drawer positioned above hole cards; Desktop (>=768px): opens upward from bottom-right */}
      {open && (
        <div className="fixed inset-x-2 bottom-[min(234px,34dvh)] z-[60] md:absolute md:inset-x-auto md:bottom-full md:right-0 md:mb-2.5 md:w-[340px] max-w-[calc(100vw-1rem)] pixel-panel bg-[#141826]/98 p-2.5 sm:p-3 text-[#F8F9FA] shadow-[0_14px_32px_rgba(0,0,0,0.9)] animate-showdown-card-in">
          {/* Header */}
          <div className="flex items-center justify-between border-b-2 border-[#313A54] pb-1.5 sm:pb-2 mb-2">
            <span className="font-pixel-title text-[8px] sm:text-[10px] text-[#FFE45E] tracking-wider">
              CHAT &amp; EMOTE MEJA
            </span>
            <button
              type="button"
              onClick={() => setOpen(false)}
              className="pixel-chip-btn bg-[#334155] px-1.5 py-0.5 font-pixel-title text-[8px] text-[#F8FAFC]"
            >
              ✕
            </button>
          </div>

          {/* 4 Quick Emote Buttons (Ejekan, Marah, Senyum, Tertawa) */}
          <div className="grid grid-cols-4 gap-1 sm:gap-1.5 mb-2">
            {EMOTE_LIST.map((em) => (
              <button
                key={em.id}
                type="button"
                onClick={() => handleSendEmote(em.id)}
                title={`${em.label} (${em.face})`}
                className="pixel-chip-btn py-1 sm:py-1.5 px-1 flex flex-col items-center justify-center gap-0.5 leading-none"
                style={{
                  backgroundColor: em.bg,
                  borderColor: em.border,
                  color: em.text,
                }}
              >
                <span className="font-pixel-title text-[10px] sm:text-xs tracking-tight">
                  {em.face}
                </span>
                <span className="font-pixel-title text-[6px] sm:text-[7px] opacity-90 tracking-wider">
                  {em.label}
                </span>
              </button>
            ))}
          </div>

          {/* Compact Chat Log (short on mobile so hole cards stay uncovered, taller on desktop) */}
          <div className="h-24 sm:h-28 md:h-44 max-h-[24dvh] md:max-h-none overflow-y-auto bg-[#0C0F1A] border-2 border-[#2A3248] p-1.5 sm:p-2 mb-2 flex flex-col gap-1.5">
            {messages.length === 0 ? (
              <div className="h-full flex items-center justify-center text-center font-pixel-ui text-[10px] text-[#64748B] px-2">
                Kirim pesan singkat atau pilih emote di atas untuk bereaksi di meja!
              </div>
            ) : (
              messages.map((msg) => {
                const isMine = msg.senderId === localPlayerId;
                const emoteMeta = msg.emote ? EMOTE_MAP[msg.emote] : null;
                return (
                  <div
                    key={msg.id}
                    className={`flex flex-col gap-0.5 px-2 py-1 border ${
                      isMine
                        ? 'bg-[#17243D] border-[#3B5998]'
                        : 'bg-[#141827] border-[#293148]'
                    }`}
                  >
                    <div className="flex items-center justify-between gap-1.5">
                      <span
                        className={`font-pixel-title text-[8px] truncate ${
                          isMine ? 'text-[#FFE45E]' : 'text-[#7DD3FC]'
                        }`}
                      >
                        {msg.senderName}
                      </span>
                      {emoteMeta && (
                        <span
                          className="border px-1.5 py-0.5 font-pixel-title text-[8px] leading-none shrink-0"
                          style={{
                            backgroundColor: emoteMeta.bg,
                            borderColor: emoteMeta.border,
                            color: emoteMeta.text,
                          }}
                        >
                          {emoteMeta.face} {emoteMeta.label}
                        </span>
                      )}
                    </div>
                    {msg.text && (
                      <p className="font-pixel-ui text-[10px] sm:text-[11px] text-[#F1F5F9] leading-snug break-words">
                        {msg.text}
                      </p>
                    )}
                  </div>
                );
              })
            )}
            <div ref={logEndRef} />
          </div>

          {/* Text Input + Send Button */}
          <form onSubmit={handleSubmit} className="flex items-center gap-1.5">
            <input
              type="text"
              maxLength={80}
              autoComplete="off"
              value={draft}
              onChange={(e) => setDraft(e.target.value)}
              onBlur={() => {
                window.setTimeout(() => {
                  window.scrollTo({ top: 0, left: 0, behavior: 'smooth' });
                }, 120);
              }}
              placeholder="Ketik pesan..."
              className="min-w-0 flex-1 bg-[#0B0E17] border-2 border-[#3B445E] px-2 py-1 sm:py-1.5 font-pixel-ui text-base sm:text-xs leading-tight text-[#F8FAFC] focus:border-[#FFE45E] focus:outline-none"
            />
            <button
              type="submit"
              disabled={draft.trim().length === 0}
              className="pixel-btn bg-[#2F7A46] px-2.5 py-1.5 font-pixel-title text-[8px] sm:text-[9px] text-white shrink-0"
            >
              KIRIM
            </button>
          </form>
        </div>
      )}
    </div>
  );
}
