import { useEffect, useRef, useState } from 'react';
import {
  CLASSES,
  SMALL_BLIND_COST,
  TURN_TIMER_SECONDS,
  type ChatMessagePayload,
  type ClassId,
  type EmoteId,
  type PlayerActionType,
  type PlayerState,
} from '@crimson-holdem/shared';
import { SpritePortrait } from '../shared/SpritePortrait';
import { PixelCard } from '../shared/PixelCard';
import { EMOTE_MAP, type PlayerChatBubble } from '../shared/emoteConfig';
import { ChatEmotePanel } from '../Table/ChatEmotePanel';
import type { FloatingCombatText } from '../Opponents/OpponentPanel';
import type { HandOddsResult } from '../../utils/handOdds';
import { soundManager } from '../../utils/soundManager';

interface PlayerHudProps {
  player: PlayerState;
  isMyTurn: boolean;
  isAllInRunout?: boolean;
  isWinner?: boolean;
  secondsLeft: number;
  callAmount: number;
  isHit?: boolean;
  floatingText?: FloatingCombatText | null;
  chatBubble?: PlayerChatBubble | null;
  chatMessages?: ChatMessagePayload[];
  handOdds?: HandOddsResult | null;
  skillTargetingActive: boolean;
  onAction: (action: PlayerActionType, amount?: number) => void;
  onToggleSkillTarget: () => void;
  onSendChat?: (payload: { text?: string; emote?: EmoteId }) => void;
  onBackToLobby?: () => void;
}

const QUICK_RAISE_PRESETS: ReadonlyArray<{
  amount: number;
  idleBg: string;
  activeBg: string;
}> = [
  { amount: 5, idleBg: 'bg-[#294166] text-[#E2E8F0]', activeBg: 'bg-[#3B82F6] text-white ring-2 ring-[#BAE6FD]' },
  { amount: 10, idleBg: 'bg-[#26533B] text-[#E2E8F0]', activeBg: 'bg-[#22C55E] text-[#052E16] ring-2 ring-[#BBF7D0]' },
  { amount: 20, idleBg: 'bg-[#73501E] text-[#FEF3C7]', activeBg: 'bg-[#F59E0B] text-[#1C0F04] ring-2 ring-[#FDE68A]' },
];

const SKILL_TOOLTIP_SUMMARY: Record<ClassId, string> = {
  pyromancer: 'Bakar target (Burn -8 HP/ronde)',
  rogue: 'Intip 1 hole card lawan',
  vanguard: 'Tambah +8 Shield pertahanan',
  chronomancer: 'Kunci 1 community card',
  warlock: 'Serap HP lawan (damage + heal)',
  trickster: 'Tukar 1 hole card dari deck',
};

export function PlayerHud({
  player,
  isMyTurn,
  isAllInRunout = false,
  isWinner = false,
  secondsLeft,
  callAmount,
  isHit = false,
  floatingText = null,
  chatBubble = null,
  chatMessages = [],
  handOdds = null,
  skillTargetingActive,
  onAction,
  onToggleSkillTarget,
  onSendChat,
  onBackToLobby,
}: PlayerHudProps) {
  const [raiseArmed, setRaiseArmed] = useState(false);
  const [raiseAmount, setRaiseAmount] = useState(10);
  const [showCustomPopup, setShowCustomPopup] = useState(false);
  const [customSliderValue, setCustomSliderValue] = useState(10);
  const [flashingBtn, setFlashingBtn] = useState<'fold' | 'call' | 'raise' | 'skill' | null>(null);
  const [flashingPreset, setFlashingPreset] = useState<number | 'max' | 'custom' | null>(null);
  const [trayFlashKey, setTrayFlashKey] = useState(0);
  const [showSkillTooltip, setShowSkillTooltip] = useState(false);
  const btnTimerRef = useRef<number | null>(null);
  const presetTimerRef = useRef<number | null>(null);
  const skillPressTimerRef = useRef<number | null>(null);
  const skillHideTimerRef = useRef<number | null>(null);
  const skillLongPressTriggeredRef = useRef(false);

  useEffect(() => {
    return () => {
      if (btnTimerRef.current) window.clearTimeout(btnTimerRef.current);
      if (presetTimerRef.current) window.clearTimeout(presetTimerRef.current);
      if (skillPressTimerRef.current) window.clearTimeout(skillPressTimerRef.current);
      if (skillHideTimerRef.current) window.clearTimeout(skillHideTimerRef.current);
    };
  }, []);

  const classId: ClassId = player.classId ?? 'rogue';
  const classDef = CLASSES[classId];
  const hpPct = Math.max(0, Math.min(100, (player.hp / Math.max(1, player.maxHp)) * 100));
  const mpPct = Math.max(0, Math.min(100, (player.mana / Math.max(1, classDef.baseMana)) * 100));
  const maxShield = Math.max(classDef.baseArmor, player.armor, 1);
  const shieldPct = Math.max(0, Math.min(100, (player.armor / maxShield) * 100));
  const timerPct = Math.max(0, Math.min(100, (secondsLeft / TURN_TIMER_SECONDS) * 100));
  const isUrgent = secondsLeft <= 5;

  const isKO = player.status === 'eliminated' || player.hp <= 0;
  const isFolded = player.status === 'folded';
  const isAllIn = !isKO && !isFolded && player.hp <= 1;
  const canAct = isMyTurn && !isAllInRunout && !isAllIn && player.status === 'active' && !isKO;
  const skillOnCooldown = player.skillCooldownLeft > 0;
  const notEnoughMana = player.mana < classDef.skillManaCost;
  const canUseSkill = canAct && !skillOnCooldown && !notEnoughMana;
  const showOdds = Boolean(handOdds && !isKO && !isFolded);
  const maxTotalPayable = Math.max(0, player.hp - 1);
  const maxRaise = Math.max(SMALL_BLIND_COST, maxTotalPayable - callAmount);
  const minRaise = Math.min(SMALL_BLIND_COST, maxRaise);
  const canRaise = canAct && maxTotalPayable > callAmount;

  // Tutup popup custom otomatis bila giliran berakhir atau tidak bisa bertaruh lagi
  useEffect(() => {
    if (!canRaise && showCustomPopup) {
      setShowCustomPopup(false);
    }
  }, [canRaise, showCustomPopup]);

  const flashActionButton = (btn: 'fold' | 'call' | 'raise' | 'skill') => {
    if (btnTimerRef.current) window.clearTimeout(btnTimerRef.current);
    setFlashingBtn(null);
    window.requestAnimationFrame(() => {
      setFlashingBtn(btn);
      btnTimerRef.current = window.setTimeout(() => setFlashingBtn(null), 280);
    });
  };

  const flashPresetChip = (preset: number | 'max' | 'custom') => {
    if (presetTimerRef.current) window.clearTimeout(presetTimerRef.current);
    setFlashingPreset(null);
    setTrayFlashKey((k) => k + 1);
    window.requestAnimationFrame(() => {
      setFlashingPreset(preset);
      presetTimerRef.current = window.setTimeout(() => setFlashingPreset(null), 260);
    });
  };

  const handleSelectQuickRaise = (amount: number, presetKey: number | 'max' = amount) => {
    if (!canRaise) return;
    const clamped = Math.max(minRaise, Math.min(maxRaise, amount));
    setRaiseAmount(clamped);
    setCustomSliderValue(clamped);
    setRaiseArmed(true);
    setShowCustomPopup(false);
    flashPresetChip(presetKey);
    soundManager.play('chip_clink', {
      volume: presetKey === 'max' ? 0.72 : 0.56,
      pitchJitter: 0.08,
    });
  };

  const handleOpenCustomPopup = () => {
    if (!canRaise) return;
    const clamped = Math.max(minRaise, Math.min(maxRaise, raiseAmount));
    setCustomSliderValue(clamped);
    setShowCustomPopup(true);
    flashPresetChip('custom');
    soundManager.play('chip_clink', { volume: 0.52, pitchJitter: 0.05 });
  };

  const handleConfirmCustomRaise = () => {
    if (!canRaise) return;
    const clamped = Math.max(minRaise, Math.min(maxRaise, Math.round(customSliderValue)));
    setShowCustomPopup(false);
    setRaiseArmed(false);
    setRaiseAmount(clamped);
    flashActionButton('raise');
    onAction('raise', clamped);
  };

  const handleConfirmRaise = () => {
    if (!canRaise) return;
    const clamped = Math.max(minRaise, Math.min(maxRaise, raiseAmount));
    setShowCustomPopup(false);
    flashActionButton('raise');
    onAction('raise', clamped);
    setRaiseArmed(false);
  };

  const sliderSpan = Math.max(1, maxRaise - minRaise);
  const sliderPct = Math.max(0, Math.min(100, ((customSliderValue - minRaise) / sliderSpan) * 100));
  const customIsAllIn = customSliderValue >= maxRaise;
  const customTotalCost = Math.min(maxTotalPayable, callAmount + customSliderValue);

  const oddsBadgeClasses =
    handOdds?.strength === 'high'
      ? 'bg-[#0B3B21] text-[#4ADE80] border-[#4ADE80] animate-odds-high-pulse'
      : handOdds?.strength === 'mid'
        ? 'bg-[#322309] text-[#FFE45E] border-[#F2B84B] shadow-[0_0_12px_rgba(242,184,75,0.45),0_3px_0_#000]'
        : 'bg-[#1B2232] text-[#F1F5F9] border-[#64748B] shadow-[0_3px_0_#000]';

  return (
    <footer
      className={`relative z-40 w-full bg-[#131724] border-t-[4px] border-[#080A11] shadow-[inset_0_3px_0_#2D364F,0_-8px_22px_rgba(0,0,0,0.76)] px-2 py-2 sm:px-4 sm:py-2.5 ${
        onSendChat ? 'md:pr-[108px]' : ''
      }`}
    >
      <div className="mx-auto w-full max-w-[1480px] flex flex-col md:flex-row items-stretch md:items-end justify-between gap-2 sm:gap-3.5">
        {/* LEFT + CENTER-LEFT GROUP: Status Panel + Fanned Hole Cards */}
        <div className="flex items-end justify-between md:justify-start gap-1.5 sm:gap-4 md:gap-4 lg:gap-5">
          {/* 1. Player Status Panel (Bottom-Left) with clean separated Countdown Bar on top */}
          <div className="relative flex-1 min-w-0 max-w-[275px] sm:max-w-[336px] md:w-[274px] lg:w-[328px] xl:w-[352px] flex flex-col gap-1.5">
            {/* Brief 16-bit Chat / Emote Bubble above Player Avatar */}
            {chatBubble && (() => {
              const em = chatBubble.emote ? EMOTE_MAP[chatBubble.emote] : null;
              return (
                <div
                  key={`hud-bubble-${chatBubble.key}`}
                  className="pointer-events-none absolute left-0 -top-11 sm:-top-13 z-50 max-w-[220px] border-[3px] px-2.5 py-1 shadow-[0_4px_0_#000] animate-showdown-card-in"
                  style={{
                    backgroundColor: em ? em.bg : '#191E30',
                    borderColor: em ? em.border : '#FFE45E',
                  }}
                >
                  <div className="flex items-center gap-1.5 leading-tight">
                    {em && (
                      <span
                        className="font-pixel-title text-[10px] sm:text-xs shrink-0"
                        style={{ color: em.text }}
                      >
                        {em.face}
                      </span>
                    )}
                    <span className="font-pixel-ui text-[9px] sm:text-[10px] font-bold text-[#F8FAFC] break-words">
                      {chatBubble.text ?? em?.label}
                    </span>
                  </div>
                </div>
              );
            })()}

            {/* Floating Damage / Heal / Skill / ELIMINATED Callout */}
            {floatingText && (
              <div
                key={`hud-float-${floatingText.key}`}
                className={`pointer-events-none absolute left-1/2 -top-8 z-50 font-pixel-title whitespace-nowrap animate-float-damage ${
                  floatingText.tone === 'eliminated'
                    ? 'bg-[#991B1B] border-[3px] border-[#090B12] px-2.5 py-0.5 text-xs text-[#FFF5F5] shadow-[0_3px_0_#000]'
                    : floatingText.tone === 'damage'
                      ? 'pixel-text-outline text-sm sm:text-base text-[#FF4D4D] drop-shadow-[0_0_8px_rgba(255,77,77,0.75)]'
                      : floatingText.tone === 'heal'
                        ? 'pixel-text-outline text-sm sm:text-base text-[#4ADE80] drop-shadow-[0_0_10px_rgba(74,222,128,0.85)]'
                        : 'pixel-text-outline text-xs sm:text-sm text-[#38BDF8]'
                }`}
              >
                {floatingText.text}
              </div>
            )}

            {/* Turn Countdown Bar cleanly separated above Player Panel (hidden during All-In Runout) */}
            {isMyTurn && !isAllInRunout && !isAllIn && !isKO && (
              <div
                className={`relative -mt-5 sm:-mt-7 h-[20px] sm:h-[22px] w-full bg-[#101420] border-[3px] border-[#080A10] shadow-[inset_0_0_0_1px_#3A435E,0_3px_0_rgba(0,0,0,0.85)] overflow-hidden ${
                  isUrgent ? 'animate-timer-urgent-shake' : ''
                }`}
              >
                <div
                  className={`h-full transition-all duration-300 ${
                    isUrgent
                      ? 'animate-timer-urgent'
                      : 'bg-gradient-to-r from-[#C87D20] via-[#E89D2C] to-[#FFE45E]'
                  }`}
                  style={{ width: `${timerPct}%` }}
                />
                <span className="pixel-text-outline absolute inset-0 flex items-center justify-center font-pixel-title text-[9px] sm:text-[10px] text-white tracking-wider">
                  {isUrgent ? `! ${secondsLeft}s !` : `${secondsLeft}s`}
                </span>
              </div>
            )}

            {/* Main Player Status Box (generous bottom padding so SHD bar never clips against gold border) */}
            <div
              className={`relative px-2 pt-2 pb-2.5 sm:px-2.5 sm:pt-2.5 sm:pb-3 flex items-center gap-1.5 sm:gap-3 ${
                isMyTurn && !isKO
                  ? `pixel-panel-active ${isUrgent ? 'animate-timer-urgent-shake' : ''}`
                  : 'pixel-panel'
              } ${isKO ? 'opacity-75 saturate-50' : isFolded ? 'opacity-75' : ''}`}
            >
              <SpritePortrait
                classId={classId}
                hit={isHit}
                eliminated={isKO}
                sizeClass="w-11 h-11 sm:w-[68px] sm:h-[68px] lg:w-[72px] lg:h-[72px]"
              />

              <div className="min-w-0 flex-1 flex flex-col gap-1 sm:gap-1.5">
                {/* Player Nickname directly above Class Name + Status Icons */}
                <div className="flex items-start justify-between gap-1 min-w-0">
                  <div className="min-w-0 flex-1 flex flex-col leading-tight gap-0.5">
                    <span className="pixel-text-outline font-pixel-ui text-[10px] sm:text-xs font-bold text-[#F8F9FA] tracking-normal sm:tracking-wide truncate">
                      {player.nickname}
                    </span>
                    <span className="pixel-text-outline font-pixel-title text-[8px] sm:text-xs text-[#FFE45E] tracking-normal sm:tracking-wide truncate">
                      {classDef.name.toUpperCase()}
                    </span>
                  </div>

                  <div className="flex items-center gap-1 shrink-0">
                    {/* Desktop quick Shield pill (hidden on <640px so player name has full width; full SHD bar is right below) */}
                    <span
                      title={`Shield / Armor: ${player.armor}/${maxShield}`}
                      className={`hidden sm:inline-flex items-center gap-0.5 px-1.5 py-0.5 border font-pixel-title text-[8px] leading-none shadow-[0_2px_0_#000] ${
                        player.armor > 0
                          ? 'bg-[#162942] border-[#6392C6] text-[#DCEEFF]'
                          : 'bg-[#171C28] border-[#334155] text-[#64748B]'
                      }`}
                    >
                      <img
                        src="/assets/ui/icon_armor.png"
                        alt="Shield"
                        draggable={false}
                        className="w-3 h-3 pixelated"
                      />
                      {player.armor}
                    </span>
                    {isAllIn && (
                      <span className="bg-[#991B1B] border border-[#FFE45E] px-1 sm:px-1.5 py-0.5 font-pixel-title text-[7px] sm:text-[8px] text-[#FFE45E] tracking-wider shadow-[0_2px_0_#000]">
                        ALL-IN
                      </span>
                    )}
                    {player.burnDamage > 0 && (
                      <span
                        title={`Burn -${player.burnDamage}`}
                        className="pixel-text-outline flex items-center gap-0.5 text-[9px] sm:text-xs font-bold text-[#FF6B1A]"
                      >
                        <img
                          src="/assets/ui/icon_burn.png"
                          alt="Burn"
                          draggable={false}
                          className="w-3.5 h-3.5 sm:w-5 sm:h-5 pixelated"
                        />
                        -{player.burnDamage}
                      </span>
                    )}
                  </div>
                </div>

                {/* Thick HP Bar */}
                <div className="flex items-center gap-1.5 shrink-0">
                  <span className="pixel-text-outline hidden sm:inline-block font-pixel-title text-[8px] text-[#FF6B6B] w-7 shrink-0">
                    HP
                  </span>
                  <img
                    src="/assets/ui/icon_hp.png"
                    alt="HP"
                    draggable={false}
                    className="sm:hidden w-3.5 h-3.5 pixelated shrink-0"
                  />
                  <div className="relative h-3.5 sm:h-[16px] flex-1 bg-[#0C0E16] border-2 border-[#06070C]">
                    <div
                      className="h-full bg-[#D92525] shadow-[inset_0_2px_0_#FF6B6B,inset_0_-2px_0_#8F1414]"
                      style={{ width: `${hpPct}%` }}
                    />
                    <span className="pixel-text-outline absolute inset-0 flex items-center justify-center text-[9px] sm:text-[11px] leading-none font-bold text-white whitespace-nowrap">
                      {player.hp}/{player.maxHp}
                    </span>
                  </div>
                </div>

                {/* Thick MP Bar */}
                <div className="flex items-center gap-1.5 shrink-0">
                  <span className="pixel-text-outline hidden sm:inline-block font-pixel-title text-[8px] text-[#7AD7FF] w-7 shrink-0">
                    MP
                  </span>
                  <img
                    src="/assets/ui/icon_mp.png"
                    alt="MP"
                    draggable={false}
                    className="sm:hidden w-3.5 h-3.5 pixelated shrink-0"
                  />
                  <div className="relative h-3.5 sm:h-[16px] flex-1 bg-[#0C0E16] border-2 border-[#06070C]">
                    <div
                      className="h-full bg-[#2574DB] shadow-[inset_0_2px_0_#7AD7FF,inset_0_-2px_0_#16488C]"
                      style={{ width: `${mpPct}%` }}
                    />
                    <span className="pixel-text-outline absolute inset-0 flex items-center justify-center text-[9px] sm:text-[11px] leading-none font-bold text-white whitespace-nowrap">
                      {player.mana}/{classDef.baseMana}
                    </span>
                  </div>
                </div>

                {/* Dedicated Silver-Blue Shield / Armor Bar */}
                <div className="flex items-center gap-1.5 shrink-0" title={`Shield ${player.armor}/${maxShield}`}>
                  <img
                    src="/assets/ui/icon_armor.png"
                    alt="Shield"
                    draggable={false}
                    className="w-3.5 h-3.5 sm:w-4 sm:h-4 pixelated shrink-0"
                  />
                  <span className="pixel-text-outline hidden sm:inline-block font-pixel-title text-[8px] text-[#CFE4FF] shrink-0">
                    SHD
                  </span>
                  <div className="relative h-3.5 sm:h-[16px] flex-1 bg-[#0C0E16] border-2 border-[#06070C]">
                    <div
                      className={`h-full transition-all duration-300 ${
                        player.armor > 0
                          ? 'bg-[#6392C6] shadow-[inset_0_2px_0_#DCEEFF,inset_0_-2px_0_#2F4F76]'
                          : 'bg-[#1E2433]'
                      }`}
                      style={{ width: `${shieldPct}%` }}
                    />
                    <span
                      className={`pixel-text-outline absolute inset-0 flex items-center justify-center text-[9px] sm:text-[11px] leading-none font-bold whitespace-nowrap ${
                        player.armor > 0 ? 'text-[#F0F7FF]' : 'text-[#94A3B8]'
                      }`}
                    >
                      {player.armor}/{maxShield}
                    </span>
                  </div>
                </div>
              </div>

              {/* Clear K.O. / Eliminated or Folded Stamp */}
              {isKO && (
                <div className="pointer-events-none absolute inset-0 z-20 flex items-center justify-center bg-black/60">
                  <span className="-rotate-8 bg-[#B81D24] text-[#FFF5F5] border-[3px] border-[#090B12] px-3 py-1 font-pixel-title text-[10px] sm:text-sm tracking-widest shadow-[0_4px_0_#000] animate-eliminated-stamp">
                    ELIMINATED
                  </span>
                </div>
              )}
              {!isKO && isFolded && (
                <div className="pointer-events-none absolute inset-0 z-20 flex items-center justify-center bg-[#090C14]/40">
                  <span className="-rotate-12 bg-[#CBD5E1] text-[#11141E] border-[3px] border-[#0A0C12] px-3 py-0.5 font-pixel-title text-xs sm:text-sm tracking-widest shadow-[0_3px_0_#000]">
                    FOLD
                  </span>
                </div>
              )}
            </div>
          </div>

          {/* 2. Prominent Enlarged Fanned Hole Cards + Win Odds Badge rising cleanly above HUD bar */}
          <div className="relative z-50 flex flex-col items-center gap-1.5 sm:gap-2 -mt-10 sm:-mt-16 md:-mt-18 mb-1 md:mb-0 shrink-0">
            {showOdds && handOdds && (
              <div
                className={`px-2 py-0.5 sm:px-4 sm:py-1.5 border-2 sm:border-[3px] font-pixel-title text-[8px] sm:text-xs md:text-sm tracking-wide sm:tracking-wider whitespace-nowrap ${oddsBadgeClasses}`}
              >
                <span className="pixel-text-outline">
                  {handOdds.handName} · <span className="font-bold">{handOdds.winPercent}% WIN</span>
                </span>
              </div>
            )}

            <div
              className={`flex items-end -space-x-2 sm:-space-x-3 pt-0.5 ${
                isKO ? 'opacity-45 grayscale' : isFolded ? 'opacity-60' : isWinner ? 'animate-winner-cards' : ''
              }`}
            >
              {(player.holeCards ?? [null, null]).map((card, idx) => (
                <div
                  key={idx}
                  className={`transition-transform duration-150 ${
                    !isKO && !isFolded ? 'hover:-translate-y-3 hover:z-20' : ''
                  } ${idx === 0 ? '-rotate-6' : 'rotate-6 translate-y-1'}`}
                >
                  <PixelCard
                    card={card}
                    faceDown={!card}
                    size="lg"
                    animate="deal"
                    className="!w-[68px] !h-[96px] sm:!w-[94px] sm:!h-[132px] md:!w-[92px] md:!h-[130px] lg:!w-[108px] lg:!h-[152px]"
                  />
                </div>
              ))}
            </div>
          </div>
        </div>

        {/* 3. RIGHT: Spectator Bar when ELIMINATED, otherwise Quick-Raise Tray + 4 Action Buttons */}
        {isKO ? (
          <div className="w-full md:w-auto flex flex-col sm:flex-row items-center justify-between md:justify-end gap-2 bg-[#1A1018] border-[3px] border-[#B81D24] px-3 py-2.5 sm:px-4 sm:py-3 shadow-[inset_0_0_0_1px_#4A141C,0_4px_0_#090A10]">
            <div className="flex items-center gap-2 text-center sm:text-left">
              <span className="inline-block w-2.5 h-2.5 bg-[#EF4444] animate-pulse shrink-0" />
              <span className="pixel-text-outline font-pixel-title text-[9px] sm:text-xs text-[#FCA5A5] tracking-wider leading-snug">
                ELIMINATED — MENONTON PERTANDINGAN
              </span>
            </div>
            <div className="w-full sm:w-auto flex items-center justify-between sm:justify-end gap-2">
              {onSendChat && (
                <ChatEmotePanel
                  messages={chatMessages}
                  localPlayerId={player.id}
                  onSendChat={onSendChat}
                />
              )}
              {onBackToLobby && (
                <button
                  type="button"
                  onClick={() => {
                    soundManager.play('card_deal', { volume: 0.55 });
                    onBackToLobby();
                  }}
                  className="flex-1 sm:flex-none pixel-btn bg-[#C48A2B] px-4 py-2 font-pixel-title text-[9px] sm:text-[10px] text-[#FFFBEB] tracking-wider shrink-0"
                >
                  <span className="pixel-text-outline">KEMBALI KE LOBBY</span>
                </button>
              )}
            </div>
          </div>
        ) : (
        <div className="relative w-full md:w-auto flex flex-col items-stretch md:items-end gap-1.5 sm:gap-2">
          {/* 16-bit Pixel Art Custom Bet / Raise Slider Popup */}
          {showCustomPopup && canRaise && (
            <div
              className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-3 md:static md:inset-auto md:bg-transparent md:p-0"
              onClick={() => setShowCustomPopup(false)}
            >
              <div
                onClick={(e) => e.stopPropagation()}
                className="w-full max-w-[330px] md:absolute md:bottom-[calc(100%+12px)] md:right-0 md:w-[320px] z-50 bg-[#161B2B]/98 border-[3px] border-[#F2B84B] p-3.5 text-[#F8F9FA] shadow-[inset_0_0_0_2px_#7C4A12,0_0_26px_rgba(242,184,75,0.45),0_7px_0_#090A10] animate-showdown-card-in"
              >
                {/* Popup Header */}
                <div className="flex items-center justify-between border-b-2 border-[#313A54] pb-2 mb-3">
                  <div className="flex items-center gap-1.5">
                    <img
                      src="/assets/ui/chip_stack.png"
                      alt="Chips"
                      draggable={false}
                      className="w-5 h-4 pixelated"
                    />
                    <span className="font-pixel-title text-[9px] sm:text-[10px] text-[#FFE45E] tracking-wider">
                      CUSTOM RAISE
                    </span>
                  </div>
                  <button
                    type="button"
                    onClick={() => {
                      setShowCustomPopup(false);
                      soundManager.play('card_deal', { volume: 0.45 });
                    }}
                    className="pixel-chip-btn bg-[#334155] px-1.5 py-0.5 font-pixel-title text-[8px] text-[#F8FAFC]"
                  >
                    ✕
                  </button>
                </div>

                {/* Real-time Selected Nominal Display */}
                <div className="bg-[#0D101B] border-2 border-[#313A54] px-3 py-2 mb-3 flex flex-col items-center gap-1">
                  <div className="flex items-center gap-2">
                    <span
                      className={`font-pixel-title text-lg sm:text-xl tracking-wider ${
                        customIsAllIn ? 'text-[#FF6B6B]' : 'text-[#FFE45E]'
                      }`}
                    >
                      +{customSliderValue}
                    </span>
                    {customIsAllIn && (
                      <span className="bg-[#991B1B] border border-[#FFE45E] px-1.5 py-0.5 font-pixel-title text-[8px] text-[#FFE45E]">
                        ALL-IN!
                      </span>
                    )}
                  </div>
                  <span className="font-pixel-ui text-[10px] text-[#94A3B8]">
                    {callAmount > 0
                      ? `CALL ${callAmount} + RAISE ${customSliderValue} = TOTAL ${customTotalCost} HP`
                      : `TARUHAN: ${customTotalCost} HP (SISA ${Math.max(1, player.hp - customTotalCost)} HP)`}
                  </span>
                </div>

                {/* 16-bit Pixel Range Slider */}
                <div className="mb-3">
                  <input
                    type="range"
                    aria-label="Nominal Raise Custom"
                    min={minRaise}
                    max={maxRaise}
                    step={1}
                    value={customSliderValue}
                    onChange={(e) => setCustomSliderValue(Number(e.target.value))}
                    className="pixel-slider"
                    style={{
                      background: customIsAllIn
                        ? `linear-gradient(90deg, #B91C1C 0%, #EF4444 ${sliderPct}%, #0D101A ${sliderPct}%, #0D101A 100%)`
                        : `linear-gradient(90deg, #C87D20 0%, #FFE45E ${sliderPct}%, #0D101A ${sliderPct}%, #0D101A 100%)`,
                    }}
                  />
                  <div className="mt-1 flex items-center justify-between font-pixel-title text-[8px] text-[#94A3B8]">
                    <span>MIN {minRaise}</span>
                    <span>MAX {maxRaise}</span>
                  </div>
                </div>

                {/* Quick Fraction Jump Chips */}
                <div className="grid grid-cols-5 gap-1 mb-3">
                  {[
                    { label: 'MIN', val: minRaise },
                    { label: '25%', val: Math.max(minRaise, Math.round(maxRaise * 0.25)) },
                    { label: '50%', val: Math.max(minRaise, Math.round(maxRaise * 0.5)) },
                    { label: '75%', val: Math.max(minRaise, Math.round(maxRaise * 0.75)) },
                    { label: 'MAX', val: maxRaise },
                  ].map(({ label, val }) => {
                    const active = customSliderValue === val;
                    return (
                      <button
                        key={label}
                        type="button"
                        onClick={() => {
                          setCustomSliderValue(val);
                          soundManager.play('chip_clink', { volume: 0.45, pitchJitter: 0.08 });
                        }}
                        className={`pixel-chip-btn py-1 font-pixel-title text-[8px] ${
                          active
                            ? 'bg-[#F59E0B] text-[#1C0F04]'
                            : label === 'MAX'
                              ? 'bg-[#731D28] text-[#FFE45E]'
                              : 'bg-[#222B42] text-[#E2E8F0]'
                        }`}
                      >
                        {label}
                      </button>
                    );
                  })}
                </div>

                {/* Confirm / Cancel Buttons */}
                <div className="grid grid-cols-2 gap-2">
                  <button
                    type="button"
                    onClick={() => {
                      setShowCustomPopup(false);
                      soundManager.play('card_deal', { volume: 0.45 });
                    }}
                    className="pixel-btn bg-[#962834] py-2 font-pixel-title text-[9px] sm:text-[10px] text-[#FFF5F5] tracking-wider"
                  >
                    <span className="pixel-text-outline">BATAL</span>
                  </button>
                  <button
                    type="button"
                    onClick={handleConfirmCustomRaise}
                    className="pixel-btn bg-[#2F7A46] py-2 font-pixel-title text-[9px] sm:text-[10px] text-[#F0FFF4] tracking-wider"
                  >
                    <span className="pixel-text-outline">KONFIRMASI</span>
                  </button>
                </div>
              </div>
            </div>
          )}

          {/* Top Utility Row above action buttons: thumb-friendly Chat on mobile left + Quick-Raise Tray on right (Chat pins to bottom-right on md+) */}
          <div className="w-full md:w-auto flex items-center justify-between md:justify-end gap-1.5">
            {onSendChat && (
              <ChatEmotePanel
                messages={chatMessages}
                localPlayerId={player.id}
                onSendChat={onSendChat}
              />
            )}

            {/* Framed 16-bit Quick-Raise Tray perched cleanly above the action buttons */}
            <div
              key={`tray-${trayFlashKey}`}
              className={`md:-mt-8 ml-auto pixel-quick-tray px-1.5 py-1 sm:px-2.5 sm:py-1.5 flex flex-wrap items-center justify-end gap-1 sm:gap-1.5 ${
                trayFlashKey > 0 ? 'animate-tray-pop' : ''
              } ${raiseArmed && canRaise ? 'border-[#FFE45E] shadow-[inset_0_0_0_2px_#A16207,0_0_14px_rgba(255,228,94,0.5),0_4px_0_rgba(0,0,0,0.78)]' : ''}`}
            >
            {raiseArmed && canRaise && (
              <span className="hidden sm:inline-block font-pixel-title text-[9px] text-[#FFE45E] tracking-wider pr-0.5 pixel-text-outline">
                RAISE
              </span>
            )}
            {QUICK_RAISE_PRESETS.map(({ amount, idleBg, activeBg }) => {
              const selected = raiseArmed && raiseAmount === amount;
              const isFlashing = flashingPreset === amount;
              return (
                <button
                  key={amount}
                  type="button"
                  disabled={!canRaise}
                  onClick={() => handleSelectQuickRaise(amount, amount)}
                  className={`pixel-chip-btn min-w-[36px] sm:min-w-[44px] px-1.5 py-1 sm:px-2.5 sm:py-1 text-[9px] sm:text-xs font-pixel-title tracking-tight ${
                    selected ? activeBg : idleBg
                  } ${isFlashing ? 'animate-chip-flash' : ''}`}
                >
                  +{amount}
                </button>
              );
            })}

            <button
              type="button"
              disabled={!canRaise}
              onClick={() => handleSelectQuickRaise(maxRaise, 'max')}
              className={`pixel-chip-btn min-w-[40px] sm:min-w-[50px] px-1.5 py-1 sm:px-2.5 sm:py-1 text-[9px] sm:text-xs font-pixel-title tracking-tight ${
                raiseArmed && raiseAmount === maxRaise
                  ? 'bg-[#EF4444] text-[#FEF08A] ring-2 ring-[#FECACA]'
                  : 'bg-[#731D28] text-[#FFE45E]'
              } ${flashingPreset === 'max' ? 'animate-chip-flash' : ''}`}
            >
              MAX
            </button>

            <button
              type="button"
              disabled={!canRaise}
              onClick={handleOpenCustomPopup}
              title="Pilih Nominal Raise Custom"
              className={`pixel-chip-btn px-2 py-1 sm:px-2.5 sm:py-1 text-[9px] sm:text-xs font-pixel-title tracking-tight ${
                showCustomPopup
                  ? 'bg-[#A855F7] text-white ring-2 ring-[#E9D5FF]'
                  : 'bg-[#3B235A] text-[#E9D5FF]'
              } ${flashingPreset === 'custom' ? 'animate-chip-flash' : ''}`}
            >
              CUSTOM
            </button>

            {raiseArmed && canRaise && (
              <button
                type="button"
                title="Batal Raise"
                onClick={() => {
                  setRaiseArmed(false);
                  soundManager.play('card_deal', { volume: 0.45, pitchJitter: 0.06 });
                }}
                className="pixel-chip-btn bg-[#334155] px-2 py-1 text-[10px] font-pixel-title text-[#F8FAFC]"
              >
                ✕
              </button>
            )}
            </div>
          </div>

          {/* 4 Chunky Arcade-Bevel Action Buttons (generous vertical padding so labels never touch borders) */}
          <div className="grid grid-cols-4 gap-1.5 sm:gap-2.5 w-full md:w-auto">
            {/* FOLD */}
            <button
              type="button"
              disabled={!canAct}
              onClick={() => {
                setRaiseArmed(false);
                setShowCustomPopup(false);
                flashActionButton('fold');
                onAction('fold');
              }}
              className={`pixel-btn min-h-[54px] sm:min-h-[60px] md:min-w-[86px] lg:min-w-[106px] xl:min-w-[118px] bg-[#962834] px-1.5 sm:px-3 py-2.5 font-pixel-title text-[10px] sm:text-sm md:text-sm lg:text-base text-[#FFF5F5] tracking-wider ${
                flashingBtn === 'fold' ? 'animate-btn-pixel-flash' : ''
              }`}
            >
              <span className="pixel-text-outline">FOLD</span>
            </button>

            {/* CALL / CHECK */}
            <button
              type="button"
              disabled={!canAct}
              onClick={() => {
                setRaiseArmed(false);
                setShowCustomPopup(false);
                flashActionButton('call');
                onAction(callAmount > 0 ? 'call' : 'check');
              }}
              className={`pixel-btn min-h-[54px] sm:min-h-[60px] md:min-w-[90px] lg:min-w-[110px] xl:min-w-[124px] bg-[#366948] px-1.5 sm:px-3 py-2.5 font-pixel-title text-[10px] sm:text-sm md:text-sm lg:text-base text-[#F0FFF4] tracking-wider ${
                flashingBtn === 'call' ? 'animate-btn-pixel-flash' : ''
              }`}
            >
              <span className="pixel-text-outline">
                {callAmount > 0 ? `CALL ${callAmount}` : 'CHECK'}
              </span>
            </button>

            {/* RAISE */}
            <button
              type="button"
              disabled={!canRaise}
              onClick={() => {
                if (raiseArmed) {
                  handleConfirmRaise();
                } else {
                  flashActionButton('raise');
                  handleOpenCustomPopup();
                }
              }}
              className={`pixel-btn min-h-[54px] sm:min-h-[60px] md:min-w-[88px] lg:min-w-[108px] xl:min-w-[122px] px-1.5 sm:px-3 py-2.5 font-pixel-title text-[10px] sm:text-sm md:text-sm lg:text-base tracking-wider ${
                raiseArmed
                  ? 'bg-[#E5A93B] text-[#1C0F04] ring-2 ring-[#FEF08A] shadow-[inset_3px_3px_0_rgba(255,255,255,0.5),0_0_18px_rgba(255,228,94,0.75),0_5px_0_#090A10]'
                  : 'bg-[#8C6326] text-[#FFFBEB]'
              } ${flashingBtn === 'raise' ? 'animate-btn-pixel-flash' : ''}`}
            >
              <span className={raiseArmed ? '' : 'pixel-text-outline'}>
                {raiseArmed ? `+${raiseAmount} OK` : 'RAISE'}
              </span>
            </button>

            {/* SKILL (Glowing Cyan + 1-line hover/long-press tooltip showing name, MP cost, and effect) */}
            <div
              className="relative flex"
              onMouseEnter={() => {
                if (skillHideTimerRef.current) window.clearTimeout(skillHideTimerRef.current);
                setShowSkillTooltip(true);
              }}
              onMouseLeave={() => {
                if (skillPressTimerRef.current) window.clearTimeout(skillPressTimerRef.current);
                setShowSkillTooltip(false);
              }}
              onPointerDown={(e) => {
                if (e.pointerType !== 'touch') return;
                skillLongPressTriggeredRef.current = false;
                if (skillPressTimerRef.current) window.clearTimeout(skillPressTimerRef.current);
                if (skillHideTimerRef.current) window.clearTimeout(skillHideTimerRef.current);

                if (!canUseSkill) {
                  setShowSkillTooltip(true);
                  skillHideTimerRef.current = window.setTimeout(() => setShowSkillTooltip(false), 2600);
                  return;
                }

                skillPressTimerRef.current = window.setTimeout(() => {
                  skillLongPressTriggeredRef.current = true;
                  setShowSkillTooltip(true);
                  skillHideTimerRef.current = window.setTimeout(() => setShowSkillTooltip(false), 2800);
                }, 320);
              }}
              onPointerUp={() => {
                if (skillPressTimerRef.current) {
                  window.clearTimeout(skillPressTimerRef.current);
                  skillPressTimerRef.current = null;
                }
              }}
              onPointerCancel={() => {
                if (skillPressTimerRef.current) {
                  window.clearTimeout(skillPressTimerRef.current);
                  skillPressTimerRef.current = null;
                }
              }}
            >
              {showSkillTooltip && (
                <div
                  role="tooltip"
                  className="pointer-events-none fixed left-1/2 -translate-x-1/2 bottom-[112px] sm:absolute sm:left-auto sm:translate-x-0 sm:right-0 sm:bottom-[calc(100%+10px)] z-[65] max-w-[calc(100vw-1rem)] sm:max-w-[390px] whitespace-nowrap truncate bg-[#0E1629]/98 border-2 border-[#38BDF8] px-2.5 py-1 font-pixel-ui text-[10px] sm:text-[11px] text-[#E0F2FE] shadow-[0_0_16px_rgba(56,189,248,0.55),0_4px_0_#090A10]"
                >
                  <span className="font-pixel-title text-[8px] sm:text-[9px] text-[#FFE45E] mr-1">
                    ⚡ {classDef.skillName.toUpperCase()} ({classDef.skillManaCost} MP)
                  </span>
                  <span className="text-[#BAE6FD]">— {SKILL_TOOLTIP_SUMMARY[classId]}</span>
                </div>
              )}

              <button
                type="button"
                disabled={!canUseSkill}
                onFocus={() => setShowSkillTooltip(true)}
                onBlur={() => setShowSkillTooltip(false)}
                onClick={() => {
                  if (skillLongPressTriggeredRef.current) {
                    skillLongPressTriggeredRef.current = false;
                    return;
                  }
                  setShowSkillTooltip(false);
                  setRaiseArmed(false);
                  setShowCustomPopup(false);
                  flashActionButton('skill');
                  onToggleSkillTarget();
                }}
                title={`${classDef.skillName} (${classDef.skillManaCost} MP) — ${SKILL_TOOLTIP_SUMMARY[classId]}`}
                className={`w-full pixel-btn min-h-[54px] sm:min-h-[60px] md:min-w-[90px] lg:min-w-[110px] xl:min-w-[126px] px-1.5 sm:px-3 py-2.5 flex flex-col items-center justify-center gap-1 leading-none ${
                  skillTargetingActive
                    ? 'bg-[#38BDF8] text-[#082032] border-[#E0F2FE] shadow-[0_0_22px_rgba(56,189,248,1),0_5px_0_#090A10]'
                    : canUseSkill
                      ? 'bg-[#228FB0] text-[#ECFEFF] border-[#67E8F9] shadow-[inset_3px_3px_0_rgba(255,255,255,0.48),inset_-3px_-5px_0_rgba(0,0,0,0.45),0_0_18px_rgba(56,189,248,0.85),0_5px_0_#090A10]'
                      : 'bg-[#2A2F40] text-[#94A3B8]'
                } ${flashingBtn === 'skill' ? 'animate-btn-pixel-flash' : ''}`}
              >
                {skillOnCooldown ? (
                  <span className="pixel-text-outline flex items-center gap-1 font-pixel-title text-[9px] sm:text-xs leading-none">
                    <img src="/assets/ui/icon_lock.png" alt="CD" className="w-3 h-3 sm:w-3.5 sm:h-3.5 pixelated" />
                    CD {player.skillCooldownLeft}
                  </span>
                ) : notEnoughMana ? (
                  <>
                    <span className="pixel-text-outline font-pixel-title text-[9px] sm:text-xs leading-none">LOW MP</span>
                    <span className="text-[8px] sm:text-[9px] font-pixel-ui opacity-85 leading-none">
                      {classDef.skillManaCost} MP
                    </span>
                  </>
                ) : skillTargetingActive ? (
                  <span className="font-pixel-title text-[10px] sm:text-sm tracking-wider leading-none">CANCEL</span>
                ) : (
                  <>
                    <span className="pixel-text-outline font-pixel-title text-[10px] sm:text-sm md:text-base tracking-wider leading-none">
                      SKILL
                    </span>
                    <span className="pixel-text-outline text-[8px] sm:text-[9px] font-pixel-ui text-[#CFFAFE] leading-none">
                      {classDef.skillManaCost} MP
                    </span>
                  </>
                )}
              </button>
            </div>
          </div>
        </div>
        )}
      </div>
    </footer>
  );
}
