import type { CSSProperties } from 'react';
import type { Card, ClassId } from '@crimson-holdem/shared';
import { PixelCard } from '../shared/PixelCard';
import { CLASS_VFX_ASSETS } from '../../utils/soundManager';
import { CLASS_VFX_THEMES } from '../ShowdownModal/VictoryFinisher';

export interface TableActionEffect {
  type: 'fold' | 'call' | 'raise' | 'skill';
  classId?: ClassId;
  amount?: number;
  callout?: string;
  key: number;
}

interface CenterTableProps {
  communityCards: Card[];
  potEnergy: number;
  potAnimKey?: number;
  localBet?: number;
  betAnimKey?: number;
  lockedCardIndex: number | null;
  selectableForSkill?: boolean;
  onSelectCommunityCard?: (index: number) => void;
  activeVfxClass?: ClassId | null;
  vfxKey?: number;
  tableCallout?: { text: string; key: number } | null;
  tableEffect?: TableActionEffect | null;
  isAllInRunout?: boolean;
  mobileToast?: string | null;
}

const POT_CHIP_ARCS: ReadonlyArray<{
  sx: string;
  sy: string;
  mx: string;
  my: string;
  ex: string;
  ey: string;
  rot: string;
  rotEnd: string;
  delay: number;
}> = [
  { sx: '-46px', sy: '118px', mx: '-24px', my: '12px', ex: '-12px', ey: '-68px', rot: '-120deg', rotEnd: '-220deg', delay: 0 },
  { sx: '0px', sy: '126px', mx: '0px', my: '4px', ex: '0px', ey: '-74px', rot: '140deg', rotEnd: '250deg', delay: 55 },
  { sx: '46px', sy: '118px', mx: '26px', my: '14px', ex: '14px', ey: '-66px', rot: '110deg', rotEnd: '210deg', delay: 110 },
  { sx: '-20px', sy: '132px', mx: '-10px', my: '22px', ex: '-6px', ey: '-62px', rot: '-160deg', rotEnd: '-270deg', delay: 155 },
];

export function CenterTable({
  communityCards,
  potEnergy,
  potAnimKey = 0,
  localBet = 0,
  betAnimKey = 0,
  lockedCardIndex,
  selectableForSkill = false,
  onSelectCommunityCard,
  activeVfxClass = null,
  vfxKey = 0,
  tableCallout = null,
  tableEffect = null,
  isAllInRunout = false,
  mobileToast = null,
}: CenterTableProps) {
  const slots = [0, 1, 2, 3, 4];
  const effectTheme = tableEffect?.classId ? CLASS_VFX_THEMES[tableEffect.classId] : null;
  const vfxTheme = activeVfxClass ? CLASS_VFX_THEMES[activeVfxClass] : null;
  const showFlyingChips =
    tableEffect && (tableEffect.type === 'raise' || (tableEffect.type === 'call' && (tableEffect.amount ?? 0) > 0));
  const chipArcCount = tableEffect?.type === 'raise' ? 4 : 2;

  return (
    <div className="relative flex flex-col items-center justify-center gap-2 sm:gap-2.5 px-2 py-1">
      {/* Pot Chip Cluster directly above Community Cards + Dark-Outlined POT Label */}
      <div className="flex flex-col items-center">
        <img
          key={`pot-chips-${potAnimKey}`}
          src="/assets/ui/pot_chips.png"
          alt="Pot Chips"
          draggable={false}
          className={`w-32 h-13 sm:w-44 sm:h-[68px] md:w-48 md:h-[74px] object-contain pixelated drop-shadow-[0_4px_0_rgba(0,0,0,0.75)] ${
            potAnimKey > 0 ? 'animate-chip-toss' : ''
          }`}
        />

        <div
          key={`pot-pill-${potAnimKey}`}
          className={`-mt-0.5 px-3 py-0.5 ${potAnimKey > 0 ? 'animate-pot-bump' : ''}`}
        >
          <span
            className="font-pixel-title text-xs sm:text-base md:text-lg text-[#FFF8E1] tracking-wider"
            style={{
              textShadow:
                '2px 0 0 #07140E, -2px 0 0 #07140E, 0 2px 0 #07140E, 0 -2px 0 #07140E, 2px 2px 0 #07140E, -2px 2px 0 #07140E, 2px -2px 0 #07140E, -2px -2px 0 #07140E, 0 3px 0 rgba(0,0,0,0.8)',
            }}
          >
            POT: <span className="text-[#FFE45E]">{potEnergy}</span>
          </span>
        </div>
      </div>

      {/* All-In Auto-Runout Status Banner */}
      {isAllInRunout && (
        <div className="flex items-center gap-1.5 bg-[#450A0A]/95 border-2 border-[#FFE45E] px-3 py-0.5 text-[9px] sm:text-xs font-pixel-title text-[#FFE45E] tracking-wider shadow-[0_0_16px_rgba(255,228,94,0.6),0_3px_0_#000] animate-pulse">
          <img src="/assets/ui/chip_stack.png" alt="All-In" className="w-4 h-3.5 pixelated" />
          ALL-IN RUNOUT — MEMBUKA KARTU...
        </div>
      )}

      {/* Skill targeting hint */}
      {selectableForSkill && !isAllInRunout && (
        <div className="flex items-center gap-1.5 bg-[#0B2D3D] border-2 border-[#38BDF8] px-3 py-0.5 text-[10px] sm:text-xs font-pixel-ui text-[#7DD3FC] animate-pulse">
          <img src="/assets/ui/icon_lock.png" alt="Lock" className="w-3.5 h-3.5 pixelated" />
          PILIH 1 COMMUNITY CARD UNTUK DIKUNCI
        </div>
      )}

      {/* 5 Community Card Slots — centered row, consistent gap, zero shift on lock */}
      <div className="flex items-center justify-center gap-1.5 sm:gap-2.5 md:gap-3.5">
        {slots.map((idx) => {
          const card = communityCards[idx] ?? null;
          const isLocked = lockedCardIndex === idx;
          return (
            <PixelCard
              key={`${idx}-${card ? `${card.rank}-${card.suit}` : 'back'}`}
              card={card}
              faceDown={!card}
              locked={isLocked}
              selectable={selectableForSkill}
              onClick={
                selectableForSkill && onSelectCommunityCard
                  ? () => onSelectCommunityCard(idx)
                  : undefined
              }
              size="md"
              animate={card ? 'flip' : 'none'}
              animDelayMs={card ? idx * 55 : 0}
            />
          );
        })}
      </div>

      {/* Local Player Table Chips + BET Label cleanly spaced below Community Cards */}
      {localBet > 0 && (
        <div
          key={`bet-${betAnimKey}`}
          className={`mt-1 flex items-center gap-2 bg-[#121724]/95 border-[3px] border-[#080A10] px-3 py-1 sm:px-3.5 sm:py-1 shadow-[inset_0_2px_0_#313A54,0_4px_0_rgba(0,0,0,0.8)] ${
            betAnimKey > 0 ? 'animate-chip-toss' : ''
          }`}
        >
          <img
            src="/assets/ui/chip_stack.png"
            alt="Your Bet"
            draggable={false}
            className="w-7 h-6 sm:w-8 sm:h-7 pixelated drop-shadow-[0_2px_0_#000]"
          />
          <span className="font-pixel-title text-[11px] sm:text-xs md:text-sm text-[#F8F9FA] tracking-wider drop-shadow-[0_2px_0_#000]">
            BET: <span className="text-[#FFE45E] text-xs sm:text-sm md:text-base">{localBet}</span>
          </span>
        </div>
      )}

      {/* Interactive Action Feedback Layer (chip toss arcs, energy pulse, framed callouts) */}
      {tableEffect && (
        <div
          key={`table-effect-${tableEffect.key}`}
          className="pointer-events-none absolute inset-0 z-30 overflow-visible"
        >
          {/* Expanding Energy Wave on Raise / Call / Skill / Fold */}
          <div
            className="absolute left-1/2 top-[34%] h-28 w-28 sm:h-40 sm:w-40 rounded-full border-[4px] animate-energy-wave"
            style={{
              borderColor:
                tableEffect.type === 'raise'
                  ? '#FFE45E'
                  : tableEffect.type === 'call'
                    ? '#4ADE80'
                    : tableEffect.type === 'fold'
                      ? '#F87171'
                      : effectTheme?.ringBorder ?? '#38BDF8',
              boxShadow:
                tableEffect.type === 'raise'
                  ? '0 0 22px rgba(255, 228, 94, 0.85)'
                  : tableEffect.type === 'call'
                    ? '0 0 18px rgba(74, 222, 128, 0.8)'
                    : tableEffect.type === 'fold'
                      ? '0 0 16px rgba(248, 113, 113, 0.7)'
                      : `0 0 24px ${effectTheme?.glowColor ?? 'rgba(56,189,248,0.85)'}`,
            }}
          />

          {/* Flying Pixelated Chips arcing from Player Bet into the Center Pot */}
          {showFlyingChips &&
            POT_CHIP_ARCS.slice(0, chipArcCount).map((arc, idx) => {
              const style: CSSProperties = {
                ['--chip-start-x' as string]: arc.sx,
                ['--chip-start-y' as string]: arc.sy,
                ['--chip-mid-x' as string]: arc.mx,
                ['--chip-mid-y' as string]: arc.my,
                ['--chip-end-x' as string]: arc.ex,
                ['--chip-end-y' as string]: arc.ey,
                ['--chip-rot' as string]: arc.rot,
                ['--chip-rot-end' as string]: arc.rotEnd,
                animationDelay: `${arc.delay}ms`,
              };
              return (
                <img
                  key={idx}
                  src="/assets/ui/chip_stack.png"
                  alt=""
                  draggable={false}
                  style={style}
                  className="absolute left-1/2 top-1/2 -ml-3.5 -mt-3 w-7 h-6 sm:w-8 sm:h-7 pixelated animate-flying-chip drop-shadow-[0_2px_0_#000]"
                />
              );
            })}

          {/* Crisp Framed Action Callout Badge — perched cleanly above POT on mobile so it never covers POT or cards */}
          {tableEffect.callout && (
            <div
              className="absolute left-1/2 -top-6 sm:top-[44%] z-40 whitespace-nowrap border-[3px] border-[#090B12] px-2.5 py-0.5 sm:px-3 sm:py-1 font-pixel-title text-[9px] sm:text-sm tracking-wider shadow-[0_4px_0_#000] animate-callout-badge"
              style={{
                backgroundColor:
                  tableEffect.type === 'raise'
                    ? '#6B3F09'
                    : tableEffect.type === 'call'
                      ? '#123C26'
                      : tableEffect.type === 'fold'
                        ? '#4A121C'
                        : effectTheme?.badgeBg ?? '#2E104E',
                color:
                  tableEffect.type === 'raise'
                    ? '#FFE45E'
                    : tableEffect.type === 'call'
                      ? '#86EFAC'
                      : tableEffect.type === 'fold'
                        ? '#FCA5A5'
                        : effectTheme?.accentText ?? '#E9D5FF',
                boxShadow:
                  tableEffect.type === 'skill' && effectTheme
                    ? `0 0 18px ${effectTheme.glowColor}, 0 4px 0 #000`
                    : '0 4px 0 #000',
              }}
            >
              <span className="pixel-text-outline">{tableEffect.callout}</span>
            </div>
          )}
        </div>
      )}

      {/* Floating Center Table Skill / Effect Callout */}
      {tableCallout && (!tableEffect || tableEffect.callout !== tableCallout.text) && (
        <div
          key={`callout-${tableCallout.key}`}
          className="pointer-events-none absolute left-1/2 -top-6 sm:top-1/2 z-40 border-[3px] border-[#090B12] bg-[#2D1048]/95 px-2.5 py-0.5 sm:px-3 sm:py-1 font-pixel-title text-[10px] sm:text-base text-[#F5D0FE] whitespace-nowrap shadow-[0_0_18px_rgba(192,132,252,0.85),0_4px_0_#000] animate-callout-badge"
        >
          <span className="pixel-text-outline">{tableCallout.text}</span>
        </div>
      )}

      {/* Mobile-only Action Toast tucked cleanly below BET / cards (never covering Opponents, POT, or cards) */}
      {mobileToast && (
        <div className="sm:hidden pointer-events-none absolute left-1/2 -bottom-7 z-40 -translate-x-1/2 pixel-panel-active px-2.5 py-0.5 font-pixel-title text-[8px] text-[#FFE45E] whitespace-nowrap max-w-[92vw] truncate">
          {mobileToast}
        </div>
      )}

      {/* Centered Single-Image Skill VFX Overlay + Class Energy Aura */}
      {activeVfxClass && (
        <div
          key={vfxKey}
          className="pointer-events-none absolute inset-0 z-30 flex items-center justify-center"
        >
          <div
            className="absolute left-1/2 top-1/2 h-36 w-36 sm:h-52 sm:w-52 rounded-full border-[4px] animate-energy-wave"
            style={{
              borderColor: vfxTheme?.ringBorder ?? '#FFE45E',
              boxShadow: `0 0 28px ${vfxTheme?.glowColor ?? 'rgba(255,220,120,0.9)'}`,
            }}
          />
          <img
            src={CLASS_VFX_ASSETS[activeVfxClass]}
            alt={`${activeVfxClass} skill effect`}
            draggable={false}
            className="relative w-40 h-40 sm:w-56 sm:h-56 object-contain pixelated animate-vfx-pop"
            style={{
              filter: `drop-shadow(0 0 24px ${vfxTheme?.glowColor ?? 'rgba(255,220,120,0.9)'})`,
            }}
          />
        </div>
      )}
    </div>
  );
}
