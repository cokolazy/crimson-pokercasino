import { useEffect, useState } from 'react';
import {
  CLASSES,
  type ClassId,
  type CombatResult,
  type NextRoundReadyState,
  type PlayerState,
} from '@crimson-holdem/shared';
import { CLASS_VFX_ASSETS, soundManager } from '../../utils/soundManager';
import { PlayerNameTag } from '../shared/PlayerNameTag';
import { CLASS_VFX_THEMES } from './VictoryFinisher';

interface ShowdownOverlayProps {
  result: CombatResult | null;
  players: PlayerState[];
  localPlayerId?: string | null;
  nextRoundReady?: NextRoundReadyState | null;
  skipIntro?: boolean;
  onClose: () => void;
}

const FINISHER_REVEAL_DELAY_MS = 2000;

export function ShowdownOverlay({
  result,
  players,
  localPlayerId = null,
  nextRoundReady = null,
  skipIntro = false,
  onClose,
}: ShowdownOverlayProps) {
  const [showBreakdown, setShowBreakdown] = useState(skipIntro);
  const [nextRoundSecondsLeft, setNextRoundSecondsLeft] = useState<number | null>(null);

  useEffect(() => {
    if (!result) {
      setShowBreakdown(false);
      return;
    }
    if (skipIntro) {
      setShowBreakdown(true);
      return;
    }
    setShowBreakdown(false);
    const timer = window.setTimeout(() => {
      setShowBreakdown(true);
    }, FINISHER_REVEAL_DELAY_MS);
    return () => window.clearTimeout(timer);
  }, [result, skipIntro]);

  useEffect(() => {
    if (!result || !nextRoundReady) {
      setNextRoundSecondsLeft(null);
      return;
    }

    const updateRemaining = () => {
      const remaining = Math.max(0, Math.ceil((nextRoundReady.deadline - Date.now()) / 1000));
      setNextRoundSecondsLeft(remaining);
    };

    updateRemaining();
    const timerId = window.setInterval(updateRemaining, 250);
    return () => window.clearInterval(timerId);
  }, [result, nextRoundReady]);

  if (!result) return null;

  const isLocalReady = Boolean(
    nextRoundReady && localPlayerId && nextRoundReady.readyPlayerIds.includes(localPlayerId)
  );
  const readySuffix = nextRoundReady
    ? ` (${nextRoundReady.readyCount}/${nextRoundReady.totalCount} · ${nextRoundSecondsLeft ?? 0}s)`
    : '';
  const actionButtonLabel = nextRoundReady
    ? isLocalReady
      ? `MENUNGGU PEMAIN LAIN${readySuffix}`
      : `LANJUT RONDE${readySuffix}`
    : 'LANJUT RONDE';

  const winners = players.filter((p) => result.winnerIds.includes(p.id));
  const primaryWinner = winners[0];
  const winnerClass: ClassId = primaryWinner?.classId ?? 'rogue';
  const winnerTheme = CLASS_VFX_THEMES[winnerClass];
  const winnerClassLabel = CLASSES[winnerClass].name.toUpperCase();
  const rawSum = result.baseDamage + result.potBonusDamage;
  const classBonus = result.totalDamage - rawSum;
  const totalHpDealt = Object.entries(result.targetDamages).reduce((sum, [pid, dmg]) => {
    const shd = result.shieldDamages?.[pid] ?? 0;
    return sum + (result.hpDamages?.[pid] ?? Math.max(0, dmg - shd));
  }, 0);
  const totalShieldBroken = Object.values(result.shieldDamages ?? {}).reduce((sum, val) => sum + val, 0);
  const totalHealApplied = Object.values(result.healAmounts).reduce((sum, val) => sum + Math.max(0, val), 0);

  const headline =
    winners.length > 1
      ? winners.map((w) => CLASSES[w.classId ?? 'rogue'].name.toUpperCase()).join(' & ') + ' WIN!'
      : `${winnerClassLabel} WINS!`;

  // Stage 1 (0–2s): Live VictoryFinisher shines on the table with a prominent center-bottom CTA button + 2s auto-continue bar.
  if (!showBreakdown) {
    return (
      <div
        className="fixed inset-0 z-50 flex flex-col items-center justify-end pb-16 sm:pb-20 bg-black/18 cursor-pointer"
        style={{ paddingBottom: 'calc(4rem + env(safe-area-inset-bottom, 0px))' }}
        onClick={() => {
          soundManager.play('card_deal', { volume: 0.55, pitchJitter: 0.05 });
          setShowBreakdown(true);
        }}
      >
        <div
          className="flex flex-col items-center gap-2"
          onClick={(e) => {
            e.stopPropagation();
            soundManager.play('card_deal', { volume: 0.55, pitchJitter: 0.05 });
            setShowBreakdown(true);
          }}
        >
          <button
            type="button"
            className="pixel-btn bg-[#D99124] border-[#FFE45E] px-7 py-3 sm:px-9 sm:py-3.5 font-pixel-title text-xs sm:text-sm text-[#FFFBEB] tracking-widest shadow-[0_0_26px_rgba(255,228,94,0.9),0_5px_0_#090A10] animate-odds-high-pulse"
          >
            <span className="pixel-text-outline">KLIK UNTUK LANJUT ▸</span>
          </button>

          <div className="w-52 sm:w-60 bg-[#101420]/95 border-2 border-[#080A10] p-0.5 shadow-[0_3px_0_#000]">
            <div className="h-1.5 bg-gradient-to-r from-[#F59E0B] to-[#FFE45E] animate-showdown-auto" />
          </div>
          <span className="pixel-text-outline font-pixel-ui text-[10px] text-[#E2E8F0]">
            Auto lanjut dalam 2 detik...
          </span>
        </div>
      </div>
    );
  }

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/72 p-3"
      onClick={() => {
        if (!isLocalReady) onClose();
      }}
    >
      <div
        className="relative pixel-panel-active w-full max-w-lg max-h-[90dvh] overflow-y-auto p-4 sm:p-5 text-center animate-showdown-card-in"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Subtle class-themed radial victory flare */}
        <div
          className="pointer-events-none absolute -top-16 left-1/2 h-44 w-72 -translate-x-1/2 rounded-full blur-2xl opacity-45"
          style={{ backgroundColor: winnerTheme.ringBorder }}
        />

        {/* Grand VICTORY Banner Header */}
        <div className="relative z-10 mb-2 flex flex-col items-center gap-1.5">
          <div
            className="font-pixel-title text-lg sm:text-2xl text-[#FFE45E] tracking-[0.16em] leading-none"
            style={{
              textShadow:
                '2px 0 0 #090B12, -2px 0 0 #090B12, 0 2px 0 #090B12, 0 -2px 0 #090B12, 0 4px 0 #7C2D12',
            }}
          >
            VICTORY
          </div>
          <div
            className="inline-block border-2 border-[#0A0C12] px-3 py-0.5 font-pixel-title text-[10px] sm:text-xs tracking-widest shadow-[0_3px_0_#000]"
            style={{
              backgroundColor: winnerTheme.badgeBg,
              color: winnerTheme.accentText,
            }}
          >
            {headline}
          </div>
          {winners.length > 0 && (
            <div className="flex flex-wrap items-center justify-center gap-1.5 mt-0.5">
              {winners.map((w) => (
                <PlayerNameTag
                  key={w.id}
                  nickname={w.nickname}
                  prefix="PLAYER"
                  size="md"
                  highlight
                />
              ))}
            </div>
          )}
        </div>

        {/* Persistent Class Portrait + Pulsing Finisher VFX Emblem (never vanishes to empty space) */}
        <div className="relative z-10 mx-auto my-2 flex items-center justify-center">
          <img
            src={CLASS_VFX_ASSETS[winnerClass]}
            alt={`${winnerClassLabel} attack vfx`}
            draggable={false}
            className="pointer-events-none absolute w-28 h-28 sm:w-34 sm:h-34 object-contain pixelated animate-vfx-idle-pulse"
            style={{
              filter: `drop-shadow(0 0 18px ${winnerTheme.glowColor})`,
            }}
          />
          <div
            className="relative z-10 p-1 bg-gradient-to-b from-[#FFE45E] to-[#925412] border-[3px] border-[#090B12]"
            style={{ boxShadow: `0 0 18px ${winnerTheme.glowColor}, 0 3px 0 #000` }}
          >
            <div className="w-16 h-16 sm:w-20 sm:h-20 bg-[#120C14] border-2 border-[#090B12] overflow-hidden">
              <img
                src={`/assets/portraits/${winnerClass}.png`}
                alt={winnerClassLabel}
                draggable={false}
                className="h-full w-full object-cover pixelated animate-portrait-breathe"
              />
            </div>
          </div>
        </div>

        <div className="relative z-10 inline-block bg-[#2C1418] border-2 border-[#D92525] px-3 py-1 font-pixel-title text-[10px] sm:text-xs text-[#FFF5F5] mb-2 shadow-[0_3px_0_#000]">
          {result.handName.toUpperCase()} — {result.totalDamage} DMG
        </div>

        {/* Exact Damage Formula Breakdown */}
        <div className="relative z-10 text-[10px] sm:text-[11px] font-pixel-ui text-[#CBD5E1] mb-2.5">
          BASE {result.baseDamage} + POT BONUS {result.potBonusDamage}
          {classBonus > 0 ? ` + CLASS BONUS ${classBonus}` : ''} ={' '}
          <span className="text-[#FFE45E] font-bold">{result.totalDamage} DMG</span>
        </div>

        {/* At-a-glance Round Delta Summary: DMG / SHIELD / HEAL */}
        <div className="relative z-10 grid grid-cols-3 gap-1.5 mb-3">
          <div className="bg-[#1C1118] border-2 border-[#7F1D1D] px-2 py-1 flex flex-col items-center">
            <span className="font-pixel-title text-[7px] text-[#FCA5A5]">HP DMG</span>
            <span className="font-pixel-title text-[10px] sm:text-xs text-[#FF4D4D]">
              {totalHpDealt > 0 ? `-${totalHpDealt}` : '0'}
            </span>
          </div>
          <div className="bg-[#111C2D] border-2 border-[#4B79AC] px-2 py-1 flex flex-col items-center">
            <span className="font-pixel-title text-[7px] text-[#BFDBFE]">SHIELD</span>
            <span className="font-pixel-title text-[10px] sm:text-xs text-[#DCEEFF]">
              {totalShieldBroken > 0 ? `-${totalShieldBroken}` : '0'}
            </span>
          </div>
          <div className="bg-[#0E2419] border-2 border-[#2F7A46] px-2 py-1 flex flex-col items-center">
            <span className="font-pixel-title text-[7px] text-[#86EFAC]">HEAL</span>
            <span className="font-pixel-title text-[10px] sm:text-xs text-[#4ADE80]">
              {totalHealApplied > 0 ? `+${totalHealApplied}` : '0'}
            </span>
          </div>
        </div>

        {/* Exact Shield & HP Loss / Winner Recovery / ELIMINATED Breakdown per Player */}
        <div className="relative z-10 grid grid-cols-1 gap-2 mb-4 text-left max-h-[34vh] overflow-y-auto pr-0.5">
          {Object.entries(result.healAmounts).map(([pid, heal]) => {
            if (heal <= 0) return null;
            const target = players.find((p) => p.id === pid);
            return (
              <div
                key={`heal-${pid}`}
                className="flex flex-wrap items-center justify-between gap-2 bg-[#10261C] border-2 border-[#2F7A46] px-3 py-2"
              >
                <PlayerNameTag
                  nickname={target ? target.nickname : pid}
                  prefix="WIN"
                  highlight
                />
                <span className="flex items-center gap-1 font-pixel-title text-[10px] sm:text-xs text-[#4ADE80] shrink-0">
                  <img src="/assets/ui/icon_hp.png" alt="HP" className="w-3.5 h-3.5 pixelated" />
                  +{heal} HP
                </span>
              </div>
            );
          })}

          {Object.entries(result.targetDamages).map(([pid, totalDmg]) => {
            const target = players.find((p) => p.id === pid);
            const shieldLost = result.shieldDamages?.[pid] ?? 0;
            const hpLost = result.hpDamages?.[pid] ?? Math.max(0, totalDmg - shieldLost);
            const isKO = result.eliminatedIds.includes(pid) || (target ? target.hp <= 0 : false);

            return (
              <div
                key={pid}
                className="flex flex-wrap items-center justify-between gap-2 bg-[#141724] border-2 border-[#323A52] px-3 py-2"
              >
                <div className="flex flex-wrap items-center gap-2 min-w-0">
                  <PlayerNameTag
                    nickname={target ? target.nickname : pid}
                  />
                  {isKO && (
                    <span className="bg-[#B81D24] border border-[#0A0C12] px-1.5 py-0.5 font-pixel-title text-[8px] sm:text-[9px] text-white tracking-wider">
                      ELIMINATED
                    </span>
                  )}
                </div>

                <div className="flex items-center gap-2 shrink-0">
                  {shieldLost > 0 && (
                    <span className="flex items-center gap-1 font-pixel-title text-[10px] sm:text-xs text-[#DCEEFF]">
                      <img src="/assets/ui/icon_armor.png" alt="Shield" className="w-3.5 h-3.5 pixelated" />
                      -{shieldLost} SHD
                    </span>
                  )}
                  {hpLost > 0 && (
                    <span className="flex items-center gap-1 font-pixel-title text-[10px] sm:text-xs text-[#FF4D4D]">
                      <img src="/assets/ui/icon_hp.png" alt="HP" className="w-3.5 h-3.5 pixelated" />
                      -{hpLost} HP
                    </span>
                  )}
                  {shieldLost === 0 && hpLost === 0 && (
                    <span className="font-pixel-title text-[10px] text-[#94A3B8]">0 DMG</span>
                  )}
                </div>
              </div>
            );
          })}
        </div>

        <div className="relative z-10 flex flex-col items-center gap-1.5 w-full">
          <button
            type="button"
            disabled={isLocalReady}
            aria-live="polite"
            onClick={() => {
              if (isLocalReady) return;
              soundManager.play('card_deal', { volume: 0.6, pitchJitter: 0.05 });
              onClose();
            }}
            className={`w-full sm:w-auto min-h-[44px] pixel-btn px-4 sm:px-6 py-2.5 font-pixel-title text-[10px] sm:text-xs leading-snug text-center tracking-wider transition-colors ${
              isLocalReady
                ? 'bg-[#1D3B2C] border-[#4ADE80] text-[#DCFCE7] cursor-default opacity-95'
                : 'bg-[#C48A2B] text-[#FFFBEB]'
            }`}
          >
            <span className="pixel-text-outline">{actionButtonLabel}</span>
          </button>
          {nextRoundReady && (
            <p className="font-pixel-ui text-[9px] sm:text-[10px] text-[#94A3B8] leading-snug">
              {isLocalReady
                ? 'Siap tercatat — ronde lanjut otomatis saat semua siap atau timer habis.'
                : 'Semua pemain perlu konfirmasi atau ronde lanjut otomatis saat timer habis.'}
            </p>
          )}
        </div>
      </div>
    </div>
  );
}
