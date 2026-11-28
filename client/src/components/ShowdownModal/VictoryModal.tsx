import {
  CLASSES,
  type ClassId,
  type CombatResult,
  type PlayerState,
} from '@crimson-holdem/shared';
import { CLASS_VFX_ASSETS, soundManager } from '../../utils/soundManager';
import { PixelCard } from '../shared/PixelCard';
import { PlayerNameTag } from '../shared/PlayerNameTag';
import { CLASS_VFX_THEMES } from './VictoryFinisher';

interface VictoryModalProps {
  winner: PlayerState | null;
  players: PlayerState[];
  roundNumber: number;
  potEnergy: number;
  lastCombatResult: CombatResult | null;
  canRestart: boolean;
  onRestart: () => void;
  onBackToLobby: () => void;
}

export function VictoryModal({
  winner,
  players,
  roundNumber,
  potEnergy,
  lastCombatResult,
  canRestart,
  onRestart,
  onBackToLobby,
}: VictoryModalProps) {
  const winnerClass: ClassId = winner?.classId ?? 'rogue';
  const classDef = CLASSES[winnerClass];
  const theme = CLASS_VFX_THEMES[winnerClass];
  const holeCards = winner?.holeCards ?? null;
  const rawSum = lastCombatResult
    ? lastCombatResult.baseDamage + lastCombatResult.potBonusDamage
    : 0;
  const classBonus = lastCombatResult ? lastCombatResult.totalDamage - rawSum : 0;
  const totalHpDealt = lastCombatResult
    ? Object.entries(lastCombatResult.targetDamages).reduce((sum, [pid, dmg]) => {
        const shd = lastCombatResult.shieldDamages?.[pid] ?? 0;
        return sum + (lastCombatResult.hpDamages?.[pid] ?? Math.max(0, dmg - shd));
      }, 0)
    : 0;
  const totalShieldBroken = lastCombatResult
    ? Object.values(lastCombatResult.shieldDamages ?? {}).reduce((sum, val) => sum + val, 0)
    : 0;
  const totalHealApplied = lastCombatResult
    ? Object.values(lastCombatResult.healAmounts).reduce((sum, val) => sum + Math.max(0, val), 0)
    : 0;

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 p-2.5 sm:p-4">
      <div className="relative pixel-panel-active w-full max-w-md max-h-[92dvh] overflow-y-auto p-3.5 sm:p-6 text-center flex flex-col items-center gap-2.5 sm:gap-3 animate-showdown-card-in">
        {/* Top Radial Class Flare */}
        <div
          className="pointer-events-none absolute -top-16 left-1/2 h-48 w-80 -translate-x-1/2 rounded-full blur-2xl opacity-50 animate-champion-halo"
          style={{ backgroundColor: theme.ringBorder }}
        />

        {/* Grand VICTORY Title + Class Ribbon */}
        <div className="relative z-10 flex flex-col items-center">
          <div
            className="font-pixel-title text-xl sm:text-3xl text-[#FFE45E] tracking-[0.16em] leading-none"
            style={{
              textShadow:
                '3px 0 0 #090B12, -3px 0 0 #090B12, 0 3px 0 #090B12, 0 -3px 0 #090B12, 0 5px 0 #7C2D12, 0 0 18px rgba(255,228,94,0.65)',
            }}
          >
            VICTORY
          </div>
          <div
            className="mt-1.5 sm:mt-2 inline-block border-2 border-[#0A0C12] px-3 sm:px-3.5 py-1 font-pixel-title text-[10px] sm:text-xs tracking-widest shadow-[0_3px_0_#000]"
            style={{
              backgroundColor: theme.badgeBg,
              color: theme.accentText,
            }}
          >
            {classDef.name.toUpperCase()} WINS!
          </div>
        </div>

        {/* Rich 16-bit Champion Show-Off Stage (fills modal center with portrait + persistent VFX + side-by-side cards on mobile & desktop) */}
        <div
          className="relative z-10 w-full bg-[#111524]/90 border-[3px] border-[#0A0C12] px-2.5 py-3 sm:px-4 sm:py-4 overflow-hidden"
          style={{
            boxShadow: `inset 0 0 0 2px #343E5C, inset 0 0 32px ${theme.flashBg}, 0 4px 0 #08090F`,
          }}
        >
          {/* Corner Pixel Sparkle Stars */}
          <span
            className="pointer-events-none absolute left-2.5 sm:left-3 top-2 sm:top-2.5 font-pixel-title text-xs text-[#FFE45E] animate-sparkle-twinkle"
            style={{ animationDelay: '0ms' }}
          >
            ✦
          </span>
          <span
            className="pointer-events-none absolute right-2.5 sm:right-3 top-2.5 sm:top-3 font-pixel-title text-sm animate-sparkle-twinkle"
            style={{ color: theme.accentText, animationDelay: '350ms' }}
          >
            ✦
          </span>
          <span
            className="pointer-events-none absolute left-4 sm:left-5 bottom-2.5 sm:bottom-3 font-pixel-title text-[10px] animate-sparkle-twinkle"
            style={{ color: theme.accentText, animationDelay: '700ms' }}
          >
            ✦
          </span>
          <span
            className="pointer-events-none absolute right-4 sm:right-5 bottom-2 sm:bottom-2.5 font-pixel-title text-xs text-[#FFE45E] animate-sparkle-twinkle"
            style={{ animationDelay: '1050ms' }}
          >
            ✦
          </span>

          {/* Persistent Pulsing Class VFX Aura behind Portrait + Side-by-Side Winning Cards (mobile & desktop) */}
          <div className="relative flex flex-row items-center justify-center gap-3.5 sm:gap-5">
            <div className="relative shrink-0 flex items-center justify-center">
              <img
                src={CLASS_VFX_ASSETS[winnerClass]}
                alt={`${classDef.name} aura`}
                draggable={false}
                className="pointer-events-none absolute w-28 h-28 sm:w-40 sm:h-40 object-contain pixelated animate-vfx-idle-pulse"
                style={{
                  filter: `drop-shadow(0 0 20px ${theme.glowColor})`,
                }}
              />

              {/* Ornate Glowing Champion Portrait Medallion */}
              <div
                className="relative z-10 p-1 bg-gradient-to-b from-[#FFE45E] via-[#D99124] to-[#7C4A12] border-[3px] border-[#090B12]"
                style={{
                  boxShadow: `0 0 22px ${theme.glowColor}, 0 4px 0 #090B12`,
                }}
              >
                <div className="w-[78px] h-[78px] sm:w-26 sm:h-26 bg-[#120C14] border-2 border-[#090B12] overflow-hidden">
                  <img
                    src={`/assets/portraits/${winnerClass}.png`}
                    alt={classDef.name}
                    draggable={false}
                    className="h-full w-full object-cover pixelated animate-portrait-breathe"
                  />
                </div>
                <span className="absolute -bottom-2.5 left-1/2 -translate-x-1/2 bg-[#7C2D12] border-2 border-[#FFE45E] px-1.5 sm:px-2 py-0.5 font-pixel-title text-[7px] sm:text-[8px] text-[#FFE45E] tracking-widest whitespace-nowrap shadow-[0_2px_0_#000]">
                  CHAMPION
                </span>
              </div>
            </div>

            {/* Winning Hole Cards + Hand Combination beside Portrait */}
            {holeCards && holeCards.length > 0 && (
              <div className="relative z-10 flex flex-col items-center justify-center gap-1.5 min-w-0 shrink-0">
                <div className="flex items-end -space-x-2 animate-winner-cards">
                  {holeCards.slice(0, 2).map((card, idx) => (
                    <div
                      key={idx}
                      className={idx === 0 ? '-rotate-6' : 'rotate-6 translate-y-0.5'}
                    >
                      <PixelCard
                        card={card}
                        size="sm"
                        className="!w-[46px] !h-[66px] sm:!w-[58px] sm:!h-[82px]"
                      />
                    </div>
                  ))}
                </div>
                {lastCombatResult && (
                  <span className="bg-[#2C1418] border-2 border-[#D92525] px-1.5 sm:px-2 py-0.5 font-pixel-title text-[7px] sm:text-[9px] text-[#FFF5F5] whitespace-nowrap max-w-[144px] sm:max-w-none truncate shadow-[0_2px_0_#000]">
                    {lastCombatResult.handName.toUpperCase()}
                  </span>
                )}
              </div>
            )}
          </div>

          {/* Champion Nickname Badge + Skill Signature (no repeated class pill — class already shown in header) */}
          <div className="relative z-10 mt-4 flex flex-col items-center gap-1 sm:gap-1.5 w-full">
            {winner ? (
              <div className="flex flex-wrap items-center justify-center gap-1.5 sm:gap-2 max-w-full">
                <PlayerNameTag
                  nickname={winner.nickname}
                  prefix="PLAYER"
                  size="md"
                  highlight
                />
                <span className="pixel-text-outline font-pixel-title text-[11px] sm:text-sm text-[#FFE45E] tracking-wider">
                  MENANG!
                </span>
              </div>
            ) : (
              <h2 className="pixel-text-outline font-pixel-title text-sm sm:text-base text-[#FFE45E] tracking-wide">
                GAME OVER
              </h2>
            )}
            <p className="font-pixel-ui text-[10px] sm:text-xs text-[#CBD5E1] leading-snug">
              Skill: {classDef.skillName}
            </p>
          </div>
        </div>

        {/* Compact Decisive Round Combat Summary (Winning Hand + DMG / SHIELD / HEAL breakdown) */}
        {lastCombatResult && (
          <div className="relative z-10 w-full bg-[#121624] border-2 border-[#323A52] p-2 sm:p-2.5 text-left">
            <div className="flex flex-wrap items-center justify-between gap-1.5 border-b border-[#2A3248] pb-1.5 mb-1.5 sm:mb-2">
              <span className="font-pixel-title text-[8px] sm:text-[9px] text-[#38BDF8] tracking-wider">
                KOMBINASI PEMENANG
              </span>
              <span className="bg-[#2C1418] border border-[#D92525] px-1.5 sm:px-2 py-0.5 font-pixel-title text-[8px] sm:text-[9px] text-[#FFF5F5] leading-tight">
                {lastCombatResult.handName.toUpperCase()} · {lastCombatResult.totalDamage} DMG
              </span>
            </div>

            <div className="text-[9px] sm:text-[10px] font-pixel-ui text-[#CBD5E1] leading-relaxed mb-1.5 sm:mb-2">
              BASE {lastCombatResult.baseDamage} + POT BONUS {lastCombatResult.potBonusDamage}
              {classBonus > 0 ? ` + CLASS ${classBonus}` : ''} ={' '}
              <span className="text-[#FFE45E] font-bold">{lastCombatResult.totalDamage} DMG</span>
            </div>

            <div className="grid grid-cols-3 gap-1.5 mb-2 text-center">
              <div className="bg-[#1C1118] border border-[#7F1D1D] px-1.5 py-1">
                <div className="font-pixel-title text-[7px] text-[#FCA5A5]">HP DMG</div>
                <div className="font-pixel-title text-[9px] sm:text-[10px] text-[#FF4D4D]">
                  {totalHpDealt > 0 ? `-${totalHpDealt}` : '0'}
                </div>
              </div>
              <div className="bg-[#111C2D] border border-[#4B79AC] px-1.5 py-1">
                <div className="font-pixel-title text-[7px] text-[#BFDBFE]">SHIELD</div>
                <div className="font-pixel-title text-[9px] sm:text-[10px] text-[#DCEEFF]">
                  {totalShieldBroken > 0 ? `-${totalShieldBroken}` : '0'}
                </div>
              </div>
              <div className="bg-[#0E2419] border border-[#2F7A46] px-1.5 py-1">
                <div className="font-pixel-title text-[7px] text-[#86EFAC]">HEAL</div>
                <div className="font-pixel-title text-[9px] sm:text-[10px] text-[#4ADE80]">
                  {totalHealApplied > 0 ? `+${totalHealApplied}` : '0'}
                </div>
              </div>
            </div>

            <div className="flex flex-col gap-1.5 max-h-28 overflow-y-auto pr-0.5">
              {Object.entries(lastCombatResult.healAmounts).map(([pid, heal]) => {
                if (heal <= 0) return null;
                const target = players.find((p) => p.id === pid);
                return (
                  <div
                    key={`heal-${pid}`}
                    className="flex flex-wrap items-center justify-between gap-1.5 bg-[#0D2118] border border-[#2F7A46] px-2 py-1.5"
                  >
                    <PlayerNameTag
                      nickname={target ? target.nickname : pid}
                      prefix="WIN"
                      highlight
                    />
                    <span className="flex items-center gap-0.5 font-pixel-title text-[8px] sm:text-[9px] text-[#4ADE80] shrink-0">
                      <img src="/assets/ui/icon_hp.png" alt="HP" className="w-3 h-3 pixelated" />
                      +{heal} HP
                    </span>
                  </div>
                );
              })}

              {Object.entries(lastCombatResult.targetDamages).map(([pid, totalDmg]) => {
                const target = players.find((p) => p.id === pid);
                const shieldLost = lastCombatResult.shieldDamages?.[pid] ?? 0;
                const hpLost =
                  lastCombatResult.hpDamages?.[pid] ?? Math.max(0, totalDmg - shieldLost);
                const isKO =
                  lastCombatResult.eliminatedIds.includes(pid) ||
                  (target ? target.hp <= 0 : false);

                return (
                  <div
                    key={pid}
                    className="flex flex-wrap items-center justify-between gap-1.5 bg-[#0D101B] border border-[#252D42] px-2 py-1.5"
                  >
                    <div className="flex flex-wrap items-center gap-1.5 min-w-0">
                      <PlayerNameTag nickname={target ? target.nickname : pid} />
                      {isKO && (
                        <span className="bg-[#B81D24] px-1 py-0.5 font-pixel-title text-[7px] text-white">
                          K.O.
                        </span>
                      )}
                    </div>
                    <div className="flex flex-wrap items-center justify-end gap-1.5 sm:gap-2 shrink-0">
                      {shieldLost > 0 && (
                        <span className="flex items-center gap-0.5 font-pixel-title text-[8px] sm:text-[9px] text-[#CFE4FF] whitespace-nowrap">
                          <img src="/assets/ui/icon_armor.png" alt="SHD" className="w-3 h-3 pixelated" />
                          -{shieldLost} SHD
                        </span>
                      )}
                      {hpLost > 0 && (
                        <span className="flex items-center gap-0.5 font-pixel-title text-[8px] sm:text-[9px] text-[#FF4D4D] whitespace-nowrap">
                          <img src="/assets/ui/icon_hp.png" alt="HP" className="w-3 h-3 pixelated" />
                          -{hpLost} HP
                        </span>
                      )}
                      {shieldLost === 0 && hpLost === 0 && (
                        <span className="font-pixel-title text-[8px] text-[#94A3B8]">0 DMG</span>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        )}

        {/* Compact 3-Column Match Stats Summary */}
        {winner && (
          <div className="relative z-10 grid grid-cols-3 gap-1.5 sm:gap-2 w-full">
            <div className="bg-[#141826] border-2 border-[#323A52] px-1.5 sm:px-2 py-1.5 flex flex-col items-center gap-0.5 min-w-0">
              <span className="font-pixel-title text-[7px] sm:text-[8px] text-[#94A3B8]">
                RONDE
              </span>
              <span className="font-pixel-title text-[9px] sm:text-xs text-[#FFE45E] whitespace-nowrap">
                #{Math.max(1, roundNumber)}
              </span>
            </div>

            <div className="bg-[#141826] border-2 border-[#323A52] px-1.5 sm:px-2 py-1.5 flex flex-col items-center gap-0.5 min-w-0">
              <span className="font-pixel-title text-[7px] sm:text-[8px] text-[#94A3B8]">
                SISA HP
              </span>
              <span className="flex items-center gap-1 font-pixel-title text-[9px] sm:text-xs text-[#FF6B6B] whitespace-nowrap">
                <img src="/assets/ui/icon_hp.png" alt="HP" className="w-3 h-3 sm:w-3.5 sm:h-3.5 pixelated shrink-0" />
                {winner.hp}/{winner.maxHp}
              </span>
            </div>

            <div className="bg-[#141826] border-2 border-[#323A52] px-1.5 sm:px-2 py-1.5 flex flex-col items-center gap-0.5 min-w-0">
              <span className="font-pixel-title text-[7px] sm:text-[8px] text-[#94A3B8]">
                {winner.armor > 0 ? 'SHIELD' : 'FINAL POT'}
              </span>
              <span className="flex items-center gap-1 font-pixel-title text-[9px] sm:text-xs text-[#F2B84B] whitespace-nowrap">
                <img
                  src={winner.armor > 0 ? '/assets/ui/icon_armor.png' : '/assets/ui/chip_stack.png'}
                  alt={winner.armor > 0 ? 'Shield' : 'Pot'}
                  className="w-3 h-3 sm:w-3.5 sm:h-3.5 pixelated shrink-0"
                />
                {winner.armor > 0 ? winner.armor : potEnergy}
              </span>
            </div>
          </div>
        )}

        {/* Responsive Action Buttons (equal-height, comfortable tap target on mobile & desktop) */}
        <div className="relative z-10 flex items-stretch justify-center gap-2 sm:gap-3 w-full mt-0.5 sm:mt-1">
          {canRestart && (
            <button
              type="button"
              onClick={() => {
                soundManager.play('turn_notify', { volume: 0.65 });
                onRestart();
              }}
              className="flex-1 flex items-center justify-center min-h-[44px] pixel-btn bg-[#2F7A46] px-2.5 sm:px-4 py-2.5 font-pixel-title text-[9px] sm:text-xs leading-snug text-center text-white tracking-wider"
            >
              <span className="pixel-text-outline">MAIN LAGI</span>
            </button>
          )}
          <button
            type="button"
            onClick={() => {
              soundManager.play('card_deal', { volume: 0.55 });
              onBackToLobby();
            }}
            className="flex-1 flex items-center justify-center min-h-[44px] pixel-btn bg-[#C48A2B] px-2.5 sm:px-4 py-2.5 font-pixel-title text-[9px] sm:text-xs leading-snug text-center text-[#FFFBEB] tracking-wider"
          >
            <span className="pixel-text-outline">KEMBALI KE LOBBY</span>
          </button>
        </div>
      </div>
    </div>
  );
}
