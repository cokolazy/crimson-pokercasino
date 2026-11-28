import type { CSSProperties } from 'react';
import { CLASSES, type ClassId } from '@crimson-holdem/shared';
import { CLASS_VFX_ASSETS } from '../../utils/soundManager';

export interface ClassVfxTheme {
  beamGradient: string;
  flashBg: string;
  ringBorder: string;
  glowColor: string;
  accentText: string;
  badgeBg: string;
}

export const CLASS_VFX_THEMES: Record<ClassId, ClassVfxTheme> = {
  pyromancer: {
    beamGradient: 'linear-gradient(90deg, rgba(255,80,10,0) 0%, #FF4500 22%, #FFB703 52%, #FFF7AE 72%, rgba(255,80,10,0) 100%)',
    flashBg: 'rgba(255, 110, 28, 0.42)',
    ringBorder: '#FF7A1A',
    glowColor: 'rgba(255, 115, 25, 0.95)',
    accentText: '#FFD166',
    badgeBg: '#5C180B',
  },
  rogue: {
    beamGradient: 'linear-gradient(90deg, rgba(255,196,0,0) 0%, #EF4444 18%, #FACC15 50%, #FEF9C3 74%, rgba(255,196,0,0) 100%)',
    flashBg: 'rgba(255, 214, 70, 0.38)',
    ringBorder: '#FFE45E',
    glowColor: 'rgba(255, 200, 60, 0.95)',
    accentText: '#FFE45E',
    badgeBg: '#4A121C',
  },
  vanguard: {
    beamGradient: 'linear-gradient(90deg, rgba(250,204,21,0) 0%, #D97706 20%, #FDE047 52%, #FFFFFF 75%, rgba(250,204,21,0) 100%)',
    flashBg: 'rgba(253, 224, 71, 0.42)',
    ringBorder: '#FDE047',
    glowColor: 'rgba(253, 224, 71, 0.95)',
    accentText: '#FEF08A',
    badgeBg: '#3D2B07',
  },
  chronomancer: {
    beamGradient: 'linear-gradient(90deg, rgba(56,189,248,0) 0%, #0284C7 20%, #38BDF8 50%, #E0F2FE 75%, rgba(56,189,248,0) 100%)',
    flashBg: 'rgba(56, 189, 248, 0.42)',
    ringBorder: '#38BDF8',
    glowColor: 'rgba(56, 189, 248, 0.95)',
    accentText: '#7DD3FC',
    badgeBg: '#0B2D3D',
  },
  warlock: {
    beamGradient: 'linear-gradient(90deg, rgba(168,85,247,0) 0%, #7E22CE 20%, #C084FC 50%, #F5D0FE 75%, rgba(168,85,247,0) 100%)',
    flashBg: 'rgba(168, 85, 247, 0.42)',
    ringBorder: '#C084FC',
    glowColor: 'rgba(192, 132, 252, 0.95)',
    accentText: '#E9D5FF',
    badgeBg: '#32104F',
  },
  trickster: {
    beamGradient: 'linear-gradient(90deg, rgba(244,114,182,0) 0%, #EC4899 20%, #38BDF8 52%, #FDF2F8 76%, rgba(244,114,182,0) 100%)',
    flashBg: 'rgba(236, 72, 153, 0.38)',
    ringBorder: '#F472B6',
    glowColor: 'rgba(244, 114, 182, 0.95)',
    accentText: '#FBCFE8',
    badgeBg: '#4A1038',
  },
};

export interface VictoryFinisherState {
  winnerClass: ClassId;
  winnerHeadline: string;
  winnerPlayerName?: string;
  winnerSubtitle: string;
  winnerIds: string[];
  key: number;
}

interface VictoryFinisherProps {
  finisher: VictoryFinisherState | null;
}

const VICTORY_CHIP_BURST: ReadonlyArray<{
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
  { sx: '-12px', sy: '16px', mx: '-115px', my: '-42px', ex: '-175px', ey: '-18px', rot: '-140deg', rotEnd: '-260deg', delay: 40 },
  { sx: '12px', sy: '14px', mx: '110px', my: '-46px', ex: '170px', ey: '-22px', rot: '150deg', rotEnd: '280deg', delay: 75 },
  { sx: '-6px', sy: '8px', mx: '-68px', my: '-92px', ex: '-115px', ey: '-122px', rot: '-180deg', rotEnd: '-320deg', delay: 110 },
  { sx: '8px', sy: '8px', mx: '72px', my: '-88px', ex: '120px', ey: '-118px', rot: '175deg', rotEnd: '310deg', delay: 135 },
  { sx: '-16px', sy: '22px', mx: '-140px', my: '12px', ex: '-205px', ey: '42px', rot: '-110deg', rotEnd: '-210deg', delay: 160 },
  { sx: '16px', sy: '22px', mx: '145px', my: '10px', ex: '205px', ey: '38px', rot: '120deg', rotEnd: '230deg', delay: 185 },
];

export function VictoryFinisher({ finisher }: VictoryFinisherProps) {
  if (!finisher) return null;

  const theme = CLASS_VFX_THEMES[finisher.winnerClass];
  const className = CLASSES[finisher.winnerClass].name.toUpperCase();

  return (
    <div
      key={`victory-finisher-${finisher.key}`}
      className="pointer-events-none fixed inset-0 z-40 overflow-hidden"
      aria-hidden="true"
    >
      {/* Screen-wide brief class impact flash */}
      <div
        className="absolute inset-0 animate-impact-flash"
        style={{ background: theme.flashBg }}
      />

      {/* Primary Diagonal Sweeping Energy Beam (matching reference slash trajectory) */}
      <div
        className="absolute left-[-10%] top-[44%] h-14 sm:h-20 w-[125%] animate-victory-beam"
        style={{
          background: theme.beamGradient,
          boxShadow: `0 0 36px ${theme.glowColor}, 0 0 72px ${theme.glowColor}`,
        }}
      />

      {/* Secondary Counter-Slash Energy Streak */}
      <div
        className="absolute left-[-12%] top-[52%] h-5 sm:h-7 w-[120%] animate-victory-beam"
        style={{
          background: theme.beamGradient,
          animationDelay: '95ms',
          boxShadow: `0 0 24px ${theme.glowColor}`,
        }}
      />

      {/* Central Shockwave Rings + Scaled Class Finisher VFX Sprite */}
      <div className="absolute left-1/2 top-[48%] -translate-x-1/2 -translate-y-1/2">
        <div
          className="absolute left-1/2 top-1/2 h-44 w-44 sm:h-64 sm:w-64 rounded-full border-[5px] animate-energy-wave"
          style={{
            borderColor: theme.ringBorder,
            boxShadow: `0 0 28px ${theme.glowColor}, inset 0 0 20px ${theme.glowColor}`,
          }}
        />
        <div
          className="absolute left-1/2 top-1/2 h-32 w-32 sm:h-48 sm:w-48 rounded-full border-[4px] animate-energy-wave"
          style={{
            borderColor: '#FFFFFF',
            animationDelay: '110ms',
            boxShadow: `0 0 22px ${theme.glowColor}`,
          }}
        />

        <img
          src={CLASS_VFX_ASSETS[finisher.winnerClass]}
          alt={`${className} Victory Finisher`}
          draggable={false}
          className="relative w-44 h-44 sm:w-64 sm:h-64 md:w-72 md:h-72 object-contain pixelated animate-victory-vfx-sweep"
          style={{
            filter: `drop-shadow(0 0 28px ${theme.glowColor})`,
          }}
        />

        {/* Bursting Pixel Chips scattering from the pot */}
        {VICTORY_CHIP_BURST.map((chip, idx) => {
          const style: CSSProperties = {
            ['--chip-start-x' as string]: chip.sx,
            ['--chip-start-y' as string]: chip.sy,
            ['--chip-mid-x' as string]: chip.mx,
            ['--chip-mid-y' as string]: chip.my,
            ['--chip-end-x' as string]: chip.ex,
            ['--chip-end-y' as string]: chip.ey,
            ['--chip-rot' as string]: chip.rot,
            ['--chip-rot-end' as string]: chip.rotEnd,
            animationDelay: `${chip.delay}ms`,
          };
          return (
            <img
              key={idx}
              src="/assets/ui/chip_stack.png"
              alt=""
              draggable={false}
              style={style}
              className="absolute left-1/2 top-1/2 -ml-4 -mt-3 w-7 h-6 sm:w-9 sm:h-8 pixelated animate-flying-chip drop-shadow-[0_2px_0_#000]"
            />
          );
        })}
      </div>

      {/* Grand Top-Center VICTORY + <CLASS> WINS! Ribbon Banner */}
      <div className="absolute left-1/2 top-14 sm:top-16 -translate-x-1/2 flex flex-col items-center animate-victory-banner">
        <div
          className="relative px-6 py-2 sm:px-9 sm:py-2.5 border-[4px] border-[#0A0C12] text-center"
          style={{
            background:
              'linear-gradient(180deg, #4B2C0A 0%, #241307 52%, #140A04 100%)',
            boxShadow: `inset 0 0 0 2px #F2B84B, 0 0 28px ${theme.glowColor}, 0 6px 0 #090A10`,
          }}
        >
          <div
            className="font-pixel-title text-xl sm:text-3xl md:text-4xl text-[#FFE45E] tracking-[0.14em] leading-none"
            style={{
              textShadow:
                '3px 0 0 #0A0C12, -3px 0 0 #0A0C12, 0 3px 0 #0A0C12, 0 -3px 0 #0A0C12, 0 5px 0 #7C2D12, 0 0 18px rgba(255,228,94,0.85)',
            }}
          >
            VICTORY
          </div>

          <div className="mt-1.5 flex flex-wrap items-center justify-center gap-1.5">
            {finisher.winnerPlayerName && (
              <span className="inline-flex items-center gap-1 bg-[#10182E] border-2 border-[#FFE45E] px-2 py-0.5 font-pixel-title text-[9px] sm:text-xs text-white shadow-[0_3px_0_#000]">
                <span className="text-[#FFE45E] text-[7px] sm:text-[8px]">PLAYER</span>
                <span className="pixel-text-outline">{finisher.winnerPlayerName}</span>
              </span>
            )}
            <div
              className="inline-block border-2 border-[#0A0C12] px-3 py-0.5 font-pixel-title text-[10px] sm:text-sm tracking-widest shadow-[0_3px_0_#000]"
              style={{
                backgroundColor: theme.badgeBg,
                color: theme.accentText,
              }}
            >
              {finisher.winnerHeadline}
            </div>
          </div>

          {finisher.winnerSubtitle && (
            <div className="mt-1 font-pixel-ui text-[10px] sm:text-xs font-bold text-[#F8FAFC] tracking-wide pixel-text-outline">
              {finisher.winnerSubtitle}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
