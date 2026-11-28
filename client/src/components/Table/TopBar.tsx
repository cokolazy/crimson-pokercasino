import { useEffect, useRef, useState } from 'react';
import {
  CLASSES,
  HAND_BASE_DAMAGE,
  type ClassId,
  type GamePhase,
} from '@crimson-holdem/shared';
import { soundManager, type ActionSfxType } from '../../utils/soundManager';

const SFX_PREVIEW_ACTIONS: ReadonlyArray<{
  id: ActionSfxType;
  label: string;
  btnClass: string;
}> = [
  { id: 'fold', label: 'FOLD', btnClass: 'bg-[#7A202B] text-[#FECACA]' },
  { id: 'check', label: 'CHECK', btnClass: 'bg-[#463626] text-[#FDE68A]' },
  { id: 'call', label: 'CALL', btnClass: 'bg-[#265638] text-[#BBF7D0]' },
  { id: 'raise', label: 'RAISE', btnClass: 'bg-[#8C5F1B] text-[#FEF08A]' },
  { id: 'skill', label: 'SKILL', btnClass: 'bg-[#176480] text-[#CFFAFE]' },
];

interface TopBarProps {
  phase: GamePhase;
  roomCode: string;
  muted: boolean;
  bgmVolume: number;
  sfxVolume: number;
  onToggleMute: () => void;
  onChangeBgmVolume: (volume: number) => void;
  onChangeSfxVolume: (volume: number) => void;
  onBackToLobby?: () => void;
  devControls?: {
    currentClass: ClassId;
    onNextPhase: () => void;
    onTestVfx: () => void;
    onCycleClass: () => void;
  };
}

const PHASE_LABELS: Record<GamePhase, string> = {
  lobby: 'LOBBY',
  class_roll: 'CLASS ROLL',
  preflop: 'PREFLOP',
  flop: 'FLOP',
  turn: 'TURN',
  river: 'RIVER',
  showdown: 'SHOWDOWN',
  game_over: 'GAME OVER',
};

const HAND_TIERS: Array<{ tier: number; name: string }> = [
  { tier: 8, name: 'Straight Flush' },
  { tier: 7, name: 'Four of a Kind' },
  { tier: 6, name: 'Full House' },
  { tier: 5, name: 'Flush' },
  { tier: 4, name: 'Straight' },
  { tier: 3, name: 'Three of a Kind' },
  { tier: 2, name: 'Two Pair' },
  { tier: 1, name: 'One Pair' },
  { tier: 0, name: 'High Card' },
];

export function TopBar({
  phase,
  roomCode,
  muted,
  bgmVolume,
  sfxVolume,
  onToggleMute,
  onChangeBgmVolume,
  onChangeSfxVolume,
  onBackToLobby,
  devControls,
}: TopBarProps) {
  const [copied, setCopied] = useState(false);
  const [showGuide, setShowGuide] = useState(false);
  const [showDevMenu, setShowDevMenu] = useState(false);
  const [showAudioPopover, setShowAudioPopover] = useState(false);
  const [activePreviewSfx, setActivePreviewSfx] = useState<ActionSfxType | null>(null);
  const audioMenuRef = useRef<HTMLDivElement | null>(null);
  const previewTimerRef = useRef<number | null>(null);

  useEffect(() => {
    return () => {
      if (previewTimerRef.current) window.clearTimeout(previewTimerRef.current);
    };
  }, []);

  const handlePreviewActionSfx = (action: ActionSfxType) => {
    if (previewTimerRef.current) window.clearTimeout(previewTimerRef.current);
    setActivePreviewSfx(action);
    soundManager.playAction(action, { volume: 0.9 });
    previewTimerRef.current = window.setTimeout(() => {
      setActivePreviewSfx((cur) => (cur === action ? null : cur));
    }, 320);
  };

  useEffect(() => {
    if (!showAudioPopover) return;
    const onPointerDown = (e: PointerEvent) => {
      if (audioMenuRef.current && !audioMenuRef.current.contains(e.target as Node)) {
        setShowAudioPopover(false);
      }
    };
    document.addEventListener('pointerdown', onPointerDown);
    return () => document.removeEventListener('pointerdown', onPointerDown);
  }, [showAudioPopover]);

  const bgmPct = Math.round(bgmVolume * 100);
  const sfxPct = Math.round(sfxVolume * 100);

  const handleCopy = async () => {
    try {
      await navigator.clipboard.writeText(roomCode);
    } catch {
      // Fallback ignored in restricted contexts
    }
    setCopied(true);
    window.setTimeout(() => setCopied(false), 1400);
  };

  return (
    <>
      <header className="relative z-40 flex items-center justify-between gap-2 bg-[#141826]/95 border-b-[3px] border-[#090B12] shadow-[inset_0_-2px_0_#2C354D,0_3px_0_rgba(0,0,0,0.45)] px-2.5 py-1.5 sm:px-4 sm:py-1.5">
        {/* Left: Compact Back-to-Lobby + optional Dev Drawer */}
        <div className="relative flex items-center gap-1 sm:gap-1.5 min-w-0 shrink-0">
          {onBackToLobby && (
            <button
              type="button"
              onClick={onBackToLobby}
              title="Kembali ke Lobby"
              className="pixel-btn bg-[#242B3E] px-1.5 sm:px-2.5 py-1 font-pixel-title text-[8px] sm:text-[9px] text-[#FFE45E] whitespace-nowrap"
            >
              <span className="sm:hidden">←</span>
              <span className="hidden sm:inline">← LOBBY</span>
            </button>
          )}
          {devControls && (
            <>
              <button
                type="button"
                onClick={() => setShowDevMenu((v) => !v)}
                className="pixel-btn bg-[#242433]/90 px-2 py-1 text-[9px] sm:text-[10px] font-pixel-ui text-[#94A3B8] hover:text-[#FFE45E]"
              >
                DEV {showDevMenu ? '▲' : '▼'}
              </button>
              {showDevMenu && (
                <div className="absolute left-0 top-full mt-1.5 z-50 pixel-panel p-2 flex flex-col gap-1.5 w-40">
                  <button
                    type="button"
                    onClick={devControls.onNextPhase}
                    className="pixel-btn bg-[#272738] px-2 py-1 text-[10px] font-pixel-ui text-[#FFE45E] text-left"
                  >
                    NEXT PHASE
                  </button>
                  <button
                    type="button"
                    onClick={devControls.onTestVfx}
                    className="pixel-btn bg-[#272738] px-2 py-1 text-[10px] font-pixel-ui text-[#7DD3FC] text-left"
                  >
                    TEST VFX
                  </button>
                  <button
                    type="button"
                    onClick={devControls.onCycleClass}
                    className="pixel-btn bg-[#272738] px-2 py-1 text-[10px] font-pixel-ui text-[#F472B6] text-left"
                  >
                    CLASS: {devControls.currentClass.toUpperCase()}
                  </button>
                </div>
              )}
            </>
          )}
        </div>

        {/* Center Phase Badge + Title */}
        <div className="flex items-center gap-1 sm:gap-3 min-w-0">
          <span className="pixel-panel px-1.5 sm:px-2.5 py-1 text-[8px] sm:text-xs font-pixel-title text-[#FFE45E] tracking-wider whitespace-nowrap">
            {PHASE_LABELS[phase]}
          </span>
          <h1 className="hidden sm:block pixel-panel px-3 py-1 text-sm md:text-base font-pixel-title text-[#F8F9FA] tracking-widest truncate">
            CRIMSON HOLD&apos;EM
          </h1>
        </div>

        {/* Right Controls: Room Code, Audio Settings Popover, Guide */}
        <div className="flex items-center gap-1.5 sm:gap-2">
          <button
            type="button"
            onClick={handleCopy}
            title="Copy Room Code"
            className="pixel-btn bg-[#242433] px-2 sm:px-2.5 py-1 text-[10px] sm:text-xs font-pixel-ui text-[#F8F9FA] hover:text-[#FFE45E]"
          >
            {copied ? 'COPIED!' : `#${roomCode}`}
          </button>

          {/* AudioSettingsPopover Trigger & Dropdown */}
          <div ref={audioMenuRef} className="relative">
            <button
              type="button"
              onClick={() => setShowAudioPopover((v) => !v)}
              title="Pengaturan Audio (BGM & SFX)"
              aria-label="Pengaturan Audio"
              aria-expanded={showAudioPopover}
              className={`pixel-btn px-2 py-1 text-xs sm:text-sm font-pixel-ui flex items-center gap-1 ${
                muted
                  ? 'bg-[#5C1F26] text-[#FCA5A5]'
                  : showAudioPopover
                    ? 'bg-[#364266] text-[#FFE45E]'
                    : 'bg-[#242433] text-[#F8F9FA]'
              }`}
            >
              <span>{muted ? '🔇' : '🔊'}</span>
              <span className="hidden sm:inline text-[10px] opacity-85">⚙</span>
            </button>

            {showAudioPopover && (
              <div className="absolute right-0 top-full mt-2 z-50 w-72 max-w-[calc(100vw-1rem)] pixel-panel p-3.5 text-[#F8F9FA] shadow-[0_12px_28px_rgba(0,0,0,0.85)]">
                <div className="flex items-center justify-between border-b-2 border-[#323A52] pb-2 mb-3">
                  <span className="font-pixel-title text-[9px] sm:text-[10px] text-[#FFE45E] tracking-wider">
                    AUDIO SETTINGS
                  </span>
                  <button
                    type="button"
                    onClick={() => setShowAudioPopover(false)}
                    className="pixel-chip-btn bg-[#334155] px-1.5 py-0.5 font-pixel-title text-[8px] text-[#F8FAFC]"
                  >
                    ✕
                  </button>
                </div>

                {/* BGM Music Volume Slider */}
                <div className="mb-3">
                  <div className="flex items-center justify-between mb-1.5">
                    <label
                      htmlFor="bgm-volume-slider"
                      className="font-pixel-title text-[8px] sm:text-[9px] text-[#7DD3FC]"
                    >
                      BGM MUSIC
                    </label>
                    <span className="font-pixel-ui text-[11px] font-bold text-[#FFE45E]">
                      {muted ? 'MUTED' : `${bgmPct}%`}
                    </span>
                  </div>
                  <input
                    id="bgm-volume-slider"
                    type="range"
                    min={0}
                    max={100}
                    step={1}
                    value={bgmPct}
                    onPointerDown={() => soundManager.ensureBgmStarted()}
                    onChange={(e) => onChangeBgmVolume(Number(e.target.value) / 100)}
                    className="pixel-slider"
                    style={{
                      background: `linear-gradient(90deg, #2574DB 0%, #38BDF8 ${bgmPct}%, #0D101A ${bgmPct}%, #0D101A 100%)`,
                    }}
                  />
                </div>

                {/* Sound Effects (SFX) Volume Slider */}
                <div className="mb-3.5">
                  <div className="flex items-center justify-between mb-1.5">
                    <label
                      htmlFor="sfx-volume-slider"
                      className="font-pixel-title text-[8px] sm:text-[9px] text-[#86EFAC]"
                    >
                      SOUND FX (SFX)
                    </label>
                    <span className="font-pixel-ui text-[11px] font-bold text-[#FFE45E]">
                      {muted ? 'MUTED' : `${sfxPct}%`}
                    </span>
                  </div>
                  <input
                    id="sfx-volume-slider"
                    type="range"
                    min={0}
                    max={100}
                    step={1}
                    value={sfxPct}
                    onChange={(e) => onChangeSfxVolume(Number(e.target.value) / 100)}
                    onPointerUp={() => {
                      if (!muted && sfxVolume > 0) {
                        soundManager.playAction('call', { volume: 0.8 });
                      }
                    }}
                    className="pixel-slider"
                    style={{
                      background: `linear-gradient(90deg, #2F7A46 0%, #4ADE80 ${sfxPct}%, #0D101A ${sfxPct}%, #0D101A 100%)`,
                    }}
                  />
                </div>

                {/* Action SFX Preview Buttons (Fold / Check / Call / Raise / Skill) */}
                <div className="mb-3.5 border-t border-[#2A3248] pt-2.5">
                  <div className="flex items-center justify-between mb-1.5">
                    <span className="font-pixel-title text-[8px] text-[#FFE45E] tracking-wider">
                      PREVIEW SFX AKSI
                    </span>
                    {(muted || sfxVolume <= 0) && (
                      <span className="font-pixel-ui text-[9px] text-[#FCA5A5]">
                        {muted ? 'MUTED' : 'SFX 0%'}
                      </span>
                    )}
                  </div>
                  <div className="grid grid-cols-5 gap-1">
                    {SFX_PREVIEW_ACTIONS.map((item) => (
                      <button
                        key={item.id}
                        type="button"
                        disabled={muted || sfxVolume <= 0}
                        onClick={() => handlePreviewActionSfx(item.id)}
                        title={`Tes suara ${item.label}`}
                        className={`pixel-chip-btn py-1.5 px-0.5 font-pixel-title text-[7px] tracking-tight text-center ${item.btnClass} ${
                          activePreviewSfx === item.id ? 'ring-2 ring-[#FFE45E] brightness-125' : ''
                        }`}
                      >
                        {item.label}
                      </button>
                    ))}
                  </div>
                </div>

                {/* Quick Mute All Toggle */}
                <button
                  type="button"
                  onClick={onToggleMute}
                  className={`w-full pixel-btn py-2 font-pixel-title text-[9px] sm:text-[10px] tracking-wider ${
                    muted
                      ? 'bg-[#2F7A46] text-[#F0FFF4]'
                      : 'bg-[#962834] text-[#FFF5F5]'
                  }`}
                >
                  <span className="pixel-text-outline">
                    {muted ? '🔊 UNMUTE ALL' : '🔇 MUTE ALL'}
                  </span>
                </button>
              </div>
            )}
          </div>

          <button
            type="button"
            onClick={() => setShowGuide(true)}
            title="Poker & Class Guide"
            aria-label="Open Guide"
            className="pixel-btn bg-[#242433] px-2.5 py-1 text-xs sm:text-sm font-pixel-title text-[#FFE45E]"
          >
            ?
          </button>
        </div>
      </header>

      {/* Guide Modal */}
      {showGuide && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-3"
          onClick={() => setShowGuide(false)}
        >
          <div
            className="pixel-panel w-full max-w-2xl max-h-[86vh] overflow-y-auto p-4 sm:p-5 text-[#F8F9FA]"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between border-b-2 border-[#3C3C52] pb-2.5 mb-3">
              <h2 className="font-pixel-title text-xs sm:text-sm text-[#FFE45E]">
                CRIMSON HOLD&apos;EM — PANDUAN
              </h2>
              <button
                type="button"
                onClick={() => setShowGuide(false)}
                className="pixel-btn bg-[#9E1B24] px-2.5 py-1 text-xs font-pixel-title text-white"
              >
                X
              </button>
            </div>

            {/* Poker Hand Base Damage */}
            <div className="mb-4">
              <h3 className="text-xs font-pixel-title text-[#38BDF8] mb-2">
                KOMBINASI POKER &amp; BASE DAMAGE
              </h3>
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-1.5 text-[11px]">
                {HAND_TIERS.map(({ tier, name }) => (
                  <div
                    key={tier}
                    className="flex items-center justify-between bg-[#14141D] border-2 border-[#323246] px-2 py-1"
                  >
                    <span className="text-[#E2E8F0]">{name}</span>
                    <span className="font-bold text-[#F2B84B]">{HAND_BASE_DAMAGE[tier]} DMG</span>
                  </div>
                ))}
              </div>
              <p className="mt-2 text-[11px] text-[#CBD5E1]">
                Total Damage = Base Damage + (25% × Pot Energi) + Class Modifier − Armor Target.
              </p>
            </div>

            {/* 6 Character Classes */}
            <div>
              <h3 className="text-xs font-pixel-title text-[#FF6B6B] mb-2">6 KELAS KARAKTER</h3>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                {(Object.keys(CLASSES) as ClassId[]).map((cid) => {
                  const def = CLASSES[cid];
                  return (
                    <div
                      key={cid}
                      className="bg-[#14141D] border-2 border-[#323246] p-2 flex flex-col gap-1"
                    >
                      <div className="flex items-center justify-between">
                        <span className="font-pixel-title text-[10px] text-[#FFE45E]">
                          {def.name.toUpperCase()}
                        </span>
                        <span className="text-[10px] text-[#94A3B8]">
                          HP {def.baseHp} · MP {def.baseMana} · ARM {def.baseArmor}
                        </span>
                      </div>
                      <div className="text-[11px] text-[#38BDF8]">
                        Skill: {def.skillName} ({def.skillManaCost} MP · CD {def.skillCooldown})
                      </div>
                      <p className="text-[10px] text-[#CBD5E1] leading-snug">{def.description}</p>
                    </div>
                  );
                })}
              </div>
            </div>
          </div>
        </div>
      )}
    </>
  );
}
