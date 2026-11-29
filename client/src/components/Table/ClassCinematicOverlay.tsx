import { useEffect, useRef, type CSSProperties } from 'react';
import { CLASSES, type ClassId } from '@crimson-holdem/shared';
import { CLASS_VFX_ASSETS, soundManager } from '../../utils/soundManager';
import { CLASS_VFX_THEMES } from '../ShowdownModal/VictoryFinisher';
import { PlayerNameTag } from '../shared/PlayerNameTag';

export type CinematicTriggerType = 'knockout' | 'round_victory' | 'match_victory';

export interface ClassCinematicState {
  key: number;
  classId: ClassId;
  trigger: CinematicTriggerType;
  actorName: string;
  headline: string;
  subtitle?: string;
  eliminatedNames?: string[];
  /** Target overlay duration in ms (clamped cleanly to 1600–2200ms). */
  durationMs?: number;
}

export const CINEMATIC_VFX_STORAGE_KEY = 'crimson_holdem_cinematic_vfx';

export function loadCinematicVfxEnabled(): boolean {
  try {
    if (typeof window === 'undefined' || !window.localStorage) return true;
    const raw = window.localStorage.getItem(CINEMATIC_VFX_STORAGE_KEY);
    if (raw === null) return true;
    return raw !== 'false' && raw !== '0';
  } catch {
    return true;
  }
}

export function saveCinematicVfxEnabled(enabled: boolean): void {
  try {
    if (typeof window === 'undefined' || !window.localStorage) return;
    window.localStorage.setItem(CINEMATIC_VFX_STORAGE_KEY, enabled ? 'true' : 'false');
  } catch {
    // Ignore storage quota or restricted context errors
  }
}

interface ClassCinematicOverlayProps {
  cinematic: ClassCinematicState | null;
  onComplete: () => void;
}

const CLASS_FINISHER_META: Record<
  ClassId,
  {
    codename: string;
    cardBg: string;
    vignetteBg: string;
    accentTag: string;
  }
> = {
  pyromancer: {
    codename: 'INFERNO ERUPTION',
    cardBg: 'linear-gradient(180deg, rgba(58,15,10,0.97) 0%, rgba(28,9,8,0.98) 60%, rgba(16,6,6,0.99) 100%)',
    vignetteBg: 'radial-gradient(circle at 50% 48%, rgba(255,98,20,0.34) 0%, rgba(40,9,8,0.88) 58%, rgba(10,5,6,0.96) 100%)',
    accentTag: 'BURN SURGE',
  },
  warlock: {
    codename: 'SOUL ECLIPSE',
    cardBg: 'linear-gradient(180deg, rgba(40,12,56,0.97) 0%, rgba(22,8,34,0.98) 60%, rgba(12,5,20,0.99) 100%)',
    vignetteBg: 'radial-gradient(circle at 50% 48%, rgba(168,85,247,0.34) 0%, rgba(34,8,38,0.88) 58%, rgba(8,4,14,0.96) 100%)',
    accentTag: 'CURSE DRAIN',
  },
  rogue: {
    codename: 'SHADOW EXECUTION',
    cardBg: 'linear-gradient(180deg, rgba(44,12,20,0.97) 0%, rgba(20,10,18,0.98) 60%, rgba(10,7,14,0.99) 100%)',
    vignetteBg: 'radial-gradient(circle at 50% 48%, rgba(239,68,68,0.3) 0%, rgba(22,8,16,0.88) 58%, rgba(7,5,10,0.97) 100%)',
    accentTag: 'SHADOW CRIT!',
  },
  trickster: {
    codename: 'PHANTOM MIRAGE',
    cardBg: 'linear-gradient(180deg, rgba(48,12,42,0.97) 0%, rgba(20,14,38,0.98) 60%, rgba(10,9,22,0.99) 100%)',
    vignetteBg: 'radial-gradient(circle at 50% 48%, rgba(236,72,153,0.32) 0%, rgba(24,10,36,0.88) 58%, rgba(8,6,18,0.97) 100%)',
    accentTag: 'MIRAGE CRIT!',
  },
  vanguard: {
    codename: 'AEGIS IMPACT',
    cardBg: 'linear-gradient(180deg, rgba(48,35,12,0.97) 0%, rgba(24,22,20,0.98) 60%, rgba(14,13,16,0.99) 100%)',
    vignetteBg: 'radial-gradient(circle at 50% 48%, rgba(250,204,21,0.3) 0%, rgba(28,22,12,0.88) 58%, rgba(10,9,10,0.97) 100%)',
    accentTag: 'IRON AEGIS',
  },
  chronomancer: {
    codename: 'TEMPORAL SHATTER',
    cardBg: 'linear-gradient(180deg, rgba(12,34,54,0.97) 0%, rgba(14,20,44,0.98) 60%, rgba(8,11,26,0.99) 100%)',
    vignetteBg: 'radial-gradient(circle at 50% 48%, rgba(56,189,248,0.32) 0%, rgba(18,18,48,0.88) 58%, rgba(6,9,20,0.97) 100%)',
    accentTag: 'TIME FREEZE',
  },
};

const TRIGGER_BADGE: Record<
  CinematicTriggerType,
  { label: string; bg: string; border: string; text: string }
> = {
  knockout: {
    label: '⚡ KNOCKOUT FINISHER ⚡',
    bg: '#5B0F18',
    border: '#EF4444',
    text: '#FECACA',
  },
  match_victory: {
    label: '★ CHAMPION VICTORY ★',
    bg: '#4A2B08',
    border: '#FFE45E',
    text: '#FFE45E',
  },
  round_victory: {
    label: '✦ ROUND VICTORY ✦',
    bg: '#133126',
    border: '#4ADE80',
    text: '#86EFAC',
  },
};

// Precomputed 60fps particle vectors (zero runtime allocation inside render)
const PYRO_BURST_EMBERS = [
  { dx: '-150px', dy: '-95px', size: 'w-2.5 h-2.5', color: '#FFE45E', delay: '40ms' },
  { dx: '-110px', dy: '-130px', size: 'w-2 h-2', color: '#FF7A1A', delay: '90ms' },
  { dx: '125px', dy: '-118px', size: 'w-2.5 h-2.5', color: '#FFE45E', delay: '50ms' },
  { dx: '155px', dy: '-70px', size: 'w-2 h-2', color: '#FF3B1F', delay: '120ms' },
  { dx: '-165px', dy: '26px', size: 'w-2 h-2', color: '#FF5719', delay: '70ms' },
  { dx: '165px', dy: '34px', size: 'w-2.5 h-2.5', color: '#FFB703', delay: '110ms' },
  { dx: '-88px', dy: '88px', size: 'w-2 h-2', color: '#EF4444', delay: '140ms' },
  { dx: '96px', dy: '92px', size: 'w-2 h-2', color: '#FF7A1A', delay: '80ms' },
] as const;

const PYRO_RISING_EMBERS = [
  { left: '12%', bottom: '12%', drift: '14px', color: '#FFE45E', delay: '0ms' },
  { left: '26%', bottom: '10%', drift: '-12px', color: '#FF7A1A', delay: '220ms' },
  { left: '42%', bottom: '14%', drift: '10px', color: '#FF3B1F', delay: '110ms' },
  { left: '60%', bottom: '11%', drift: '-16px', color: '#FFB703', delay: '320ms' },
  { left: '75%', bottom: '15%', drift: '14px', color: '#FF7A1A', delay: '160ms' },
  { left: '88%', bottom: '12%', drift: '-10px', color: '#FFE45E', delay: '280ms' },
] as const;

const WARLOCK_SOUL_WISPS = [
  { sx: '-170px', sy: '-105px', color: '#C084FC', delay: '0ms' },
  { sx: '175px', sy: '-95px', color: '#EF4444', delay: '140ms' },
  { sx: '-185px', sy: '45px', color: '#A855F7', delay: '280ms' },
  { sx: '180px', sy: '60px', color: '#F43F5E', delay: '210ms' },
  { sx: '-90px', sy: '-145px', color: '#E9D5FF', delay: '90ms' },
  { sx: '95px', sy: '130px', color: '#C084FC', delay: '340ms' },
] as const;

const WARLOCK_RUNES = [
  { glyph: '◈', left: '16%', top: '26%', color: '#C084FC', delay: '0ms' },
  { glyph: '✦', left: '82%', top: '28%', color: '#F43F5E', delay: '180ms' },
  { glyph: '❖', left: '14%', top: '68%', color: '#EF4444', delay: '320ms' },
  { glyph: '◈', left: '84%', top: '66%', color: '#E9D5FF', delay: '120ms' },
] as const;

const TRICKSTER_MIRAGE_SHARDS = [
  { dx: '-155px', dy: '-90px', rot: '-32deg', sym: '♠', bg: '#EC4899', delay: '40ms' },
  { dx: '155px', dy: '-86px', rot: '28deg', sym: '♦', bg: '#38BDF8', delay: '90ms' },
  { dx: '-140px', dy: '78px', rot: '-24deg', sym: '♣', bg: '#38BDF8', delay: '140ms' },
  { dx: '148px', dy: '82px', rot: '35deg', sym: '♥', bg: '#EC4899', delay: '180ms' },
] as const;

const VANGUARD_IMPACT_SPARKS = [
  { dx: '-175px', dy: '-22px', color: '#FDE047', delay: '140ms' },
  { dx: '175px', dy: '-18px', color: '#FDE047', delay: '140ms' },
  { dx: '-145px', dy: '48px', color: '#E2E8F0', delay: '190ms' },
  { dx: '145px', dy: '52px', color: '#E2E8F0', delay: '190ms' },
  { dx: '-120px', dy: '-74px', color: '#F59E0B', delay: '220ms' },
  { dx: '120px', dy: '-72px', color: '#F59E0B', delay: '220ms' },
] as const;

const CHRONO_FREEZE_SHARDS = [
  { dx: '-155px', dy: '-92px', color: '#E0F2FE', delay: '80ms' },
  { dx: '155px', dy: '-90px', color: '#7DD3FC', delay: '110ms' },
  { dx: '-170px', dy: '18px', color: '#818CF8', delay: '140ms' },
  { dx: '170px', dy: '22px', color: '#38BDF8', delay: '140ms' },
  { dx: '-108px', dy: '104px', color: '#7DD3FC', delay: '170ms' },
  { dx: '112px', dy: '100px', color: '#C4B5FD', delay: '170ms' },
] as const;

/**
 * Per-class native 16-bit pixel-art VFX stage rendered behind & around the finisher crest.
 * Strictly GPU-composited (`transform` & `opacity`) for locked 60fps on desktop and mobile.
 */
function ClassChoreographyLayer({ classId }: { classId: ClassId }) {
  if (classId === 'pyromancer') {
    return (
      <div className="pointer-events-none fixed inset-0 overflow-hidden" aria-hidden="true">
        {/* Vertical heat-flame pillar eruption */}
        <div
          className="absolute left-1/2 top-[12%] h-[76%] w-40 sm:w-56 animate-cine-pyro-pillar"
          style={{
            background:
              'linear-gradient(180deg, rgba(255,228,94,0) 0%, rgba(255,122,26,0.42) 32%, rgba(239,68,68,0.68) 65%, rgba(255,228,94,0.85) 100%)',
          }}
        />
        {/* Twin expanding heat shockwave rings */}
        <div
          className="absolute left-1/2 top-[48%] h-44 w-44 sm:h-64 sm:w-64 rounded-full border-[5px] border-[#FF7A1A] animate-cine-pyro-wave"
        />
        <div
          className="absolute left-1/2 top-[48%] h-36 w-36 sm:h-52 sm:w-52 rounded-full border-[4px] border-[#FFE45E] animate-cine-pyro-wave"
          style={{ animationDelay: '160ms' }}
        />
        {/* Radial molten ember explosion */}
        {PYRO_BURST_EMBERS.map((ember, idx) => (
          <span
            key={`burst-${idx}`}
            className={`absolute left-1/2 top-[48%] ${ember.size} animate-cine-ember-burst`}
            style={
              {
                backgroundColor: ember.color,
                animationDelay: ember.delay,
                ['--dx' as string]: ember.dx,
                ['--dy' as string]: ember.dy,
              } as CSSProperties
            }
          />
        ))}
        {/* Rising pixel ember sparks */}
        {PYRO_RISING_EMBERS.map((ember, idx) => (
          <span
            key={`rise-${idx}`}
            className="absolute w-2 h-2 animate-cine-ember-rise"
            style={
              {
                left: ember.left,
                bottom: ember.bottom,
                backgroundColor: ember.color,
                animationDelay: ember.delay,
                ['--drift-x' as string]: ember.drift,
              } as CSSProperties
            }
          />
        ))}
      </div>
    );
  }

  if (classId === 'warlock') {
    return (
      <div className="pointer-events-none fixed inset-0 overflow-hidden" aria-hidden="true">
        {/* Stepped 16-bit dark arcane vortex SVG */}
        <svg
          viewBox="0 0 64 64"
          shapeRendering="crispEdges"
          className="absolute left-1/2 top-[48%] w-72 h-72 sm:w-[420px] sm:h-[420px] pixelated animate-cine-warlock-vortex"
        >
          <path
            fill="#7E22CE"
            d="M22 4h20v2H22zM14 8h8v2h-8zM42 8h8v2h-8zM8 14h6v2H8zM50 14h6v2h-6zM4 22h2v20H4zM58 22h2v20h-2zM8 48h6v2H8zM50 48h6v2h-6zM14 54h8v2h-8zM42 54h8v2h-8zM22 58h20v2H22z"
          />
          <path
            fill="#DC2626"
            d="M24 12h16v2H24zM16 16h8v2h-8zM40 16h8v2h-8zM12 24h2v16h-2zM50 24h2v16h-2zM16 46h8v2h-8zM40 46h8v2h-8zM24 50h16v2H24z"
          />
          <path
            fill="#C084FC"
            d="M30 8h4v6h-4zM30 50h4v6h-4zM8 30h6v4H8zM50 30h6v4h-6z"
          />
        </svg>

        {/* Pulsing dark curse runes in the 4 quadrants */}
        {WARLOCK_RUNES.map((rune, idx) => (
          <span
            key={idx}
            className="absolute font-pixel-title text-lg sm:text-2xl animate-cine-rune-pulse"
            style={{
              left: rune.left,
              top: rune.top,
              color: rune.color,
              animationDelay: rune.delay,
              textShadow: '2px 2px 0 #09060E',
            }}
          >
            {rune.glyph}
          </span>
        ))}

        {/* Inward soul-siphon aura pull */}
        {WARLOCK_SOUL_WISPS.map((wisp, idx) => (
          <span
            key={`soul-${idx}`}
            className="absolute left-1/2 top-[48%] w-2.5 h-2.5 animate-cine-soul-pull"
            style={
              {
                backgroundColor: wisp.color,
                animationDelay: wisp.delay,
                ['--sx' as string]: wisp.sx,
                ['--sy' as string]: wisp.sy,
              } as CSSProperties
            }
          />
        ))}
      </div>
    );
  }

  if (classId === 'rogue') {
    return (
      <div className="pointer-events-none fixed inset-0 overflow-hidden" aria-hidden="true">
        {/* Dual razor shadow cross-slashes */}
        <div
          className="absolute left-1/2 top-[46%] h-6 sm:h-8 w-[128%] animate-cine-slash-a"
          style={{
            background:
              'linear-gradient(90deg, rgba(185,28,28,0) 0%, #991B1B 16%, #FEF08A 48%, #FFFFFF 54%, #EF4444 82%, rgba(185,28,28,0) 100%)',
          }}
        />
        <div
          className="absolute left-1/2 top-[50%] h-5 sm:h-7 w-[128%] animate-cine-slash-b"
          style={{
            animationDelay: '150ms',
            background:
              'linear-gradient(90deg, rgba(255,228,94,0) 0%, #EF4444 18%, #FFFFFF 50%, #FFE45E 64%, rgba(255,228,94,0) 100%)',
          }}
        />
        {/* Shadow dagger accent sparks */}
        <div
          className="absolute left-[14%] sm:left-[22%] top-[24%] bg-[#3B0A12] border-2 border-[#FFE45E] px-2 py-0.5 font-pixel-title text-[10px] sm:text-xs text-[#FFE45E] animate-cine-crit-pop"
          style={{ animationDelay: '180ms' }}
        >
          CRIT!
        </div>
        <div
          className="absolute right-[12%] sm:right-[22%] bottom-[24%] bg-[#180C18] border-2 border-[#EF4444] px-2 py-0.5 font-pixel-title text-[9px] sm:text-[11px] text-[#FCA5A5] animate-cine-crit-pop"
          style={{ animationDelay: '300ms' }}
        >
          ⚡ LETHAL
        </div>
      </div>
    );
  }

  if (classId === 'trickster') {
    return (
      <div className="pointer-events-none fixed inset-0 overflow-hidden" aria-hidden="true">
        {/* Fast chromatic magenta + cyan illusion slashes */}
        <div
          className="absolute left-1/2 top-[44%] h-5 sm:h-7 w-[124%] animate-cine-slash-a"
          style={{
            background:
              'linear-gradient(90deg, rgba(236,72,153,0) 0%, #EC4899 24%, #FDF2F8 52%, #38BDF8 78%, rgba(56,189,248,0) 100%)',
          }}
        />
        <div
          className="absolute left-1/2 top-[53%] h-4 sm:h-6 w-[124%] animate-cine-slash-b"
          style={{
            animationDelay: '130ms',
            background:
              'linear-gradient(90deg, rgba(56,189,248,0) 0%, #38BDF8 24%, #FFFFFF 50%, #F472B6 76%, rgba(244,114,182,0) 100%)',
          }}
        />
        {/* Spinning 16-bit mirage card shards */}
        {TRICKSTER_MIRAGE_SHARDS.map((card, idx) => (
          <div
            key={idx}
            className="absolute left-1/2 top-[48%] w-7 h-9 sm:w-8 sm:h-11 border-2 border-[#090B12] bg-[#161026] flex items-center justify-center font-pixel-title text-xs sm:text-sm animate-cine-mirage-card"
            style={
              {
                color: card.bg,
                boxShadow: `inset 0 0 0 1px ${card.bg}`,
                animationDelay: card.delay,
                ['--dx' as string]: card.dx,
                ['--dy' as string]: card.dy,
                ['--rot' as string]: card.rot,
              } as CSSProperties
            }
          >
            {card.sym}
          </div>
        ))}
        <div
          className="absolute right-[14%] sm:right-[22%] top-[24%] bg-[#3A0C32] border-2 border-[#38BDF8] px-2 py-0.5 font-pixel-title text-[9px] sm:text-xs text-[#FBCFE8] animate-cine-crit-pop"
          style={{ animationDelay: '160ms' }}
        >
          MIRAGE!
        </div>
      </div>
    );
  }

  if (classId === 'vanguard') {
    return (
      <div className="pointer-events-none fixed inset-0 overflow-hidden" aria-hidden="true">
        {/* Heavy downward golden-steel hammer/shield slam column */}
        <div
          className="absolute left-1/2 top-[6%] h-[58%] w-24 sm:w-36 animate-cine-vanguard-slam"
          style={{
            background:
              'linear-gradient(180deg, rgba(253,224,71,0) 0%, rgba(226,232,240,0.55) 40%, rgba(250,204,21,0.88) 100%)',
          }}
        />
        {/* Twin steel-gold octagonal/square fortress shockwaves */}
        <div
          className="absolute left-1/2 top-[48%] h-48 w-48 sm:h-68 sm:w-68 border-[5px] border-[#FDE047] animate-cine-aegis-shock"
          style={{ animationDelay: '120ms' }}
        />
        <div
          className="absolute left-1/2 top-[48%] h-40 w-40 sm:h-56 sm:w-56 border-[4px] border-[#E2E8F0] animate-cine-aegis-shock"
          style={{ animationDelay: '220ms' }}
        />
        {/* Steadfast pixel shield fortress aura behind crest */}
        <svg
          viewBox="0 0 32 32"
          shapeRendering="crispEdges"
          className="absolute left-1/2 top-[48%] w-64 h-64 sm:w-88 sm:h-88 pixelated animate-cine-fortress-aura opacity-40"
        >
          <path
            fill="#FACC15"
            d="M6 3h20v2H6zM4 5h2v12H4zM26 5h2v12h-2zM6 17h2v4H6zM24 17h2v4h-2zM8 21h3v3H8zM21 21h3v3h-3zM11 24h3v2h-3zM18 24h3v2h-3zM14 26h4v2h-4z"
          />
          <path fill="#E2E8F0" d="M15 7h2v16h-2zM9 12h14v2H9z" />
        </svg>
        {/* Horizontal forged-metal impact sparks */}
        {VANGUARD_IMPACT_SPARKS.map((spark, idx) => (
          <span
            key={idx}
            className="absolute left-1/2 top-[48%] w-2.5 h-1.5 animate-cine-ember-burst"
            style={
              {
                backgroundColor: spark.color,
                animationDelay: spark.delay,
                ['--dx' as string]: spark.dx,
                ['--dy' as string]: spark.dy,
              } as CSSProperties
            }
          />
        ))}
      </div>
    );
  }

  // CHRONOMANCER: time-fracture dial + blue-violet pulse + freeze-burst crystal shards
  return (
    <div className="pointer-events-none fixed inset-0 overflow-hidden" aria-hidden="true">
      {/* Stepped pixel clock & hourglass fracture dial */}
      <svg
        viewBox="0 0 64 64"
        shapeRendering="crispEdges"
        className="absolute left-1/2 top-[48%] w-72 h-72 sm:w-[420px] sm:h-[420px] pixelated animate-cine-chrono-dial"
      >
        {/* Outer pixel clock ring */}
        <path
          fill="#38BDF8"
          d="M22 4h20v2H22zM14 8h8v2h-8zM42 8h8v2h-8zM8 14h6v2H8zM50 14h6v2h-6zM4 22h2v20H4zM58 22h2v20h-2zM8 48h6v2H8zM50 48h6v2h-6zM14 54h8v2h-8zM42 54h8v2h-8zM22 58h20v2H22z"
        />
        {/* 12/3/6/9 clock ticks + hourglass cross fractures */}
        <path
          fill="#818CF8"
          d="M31 7h2v7h-2zM31 50h2v7h-2zM7 31h7v2H7zM50 31h7v2h-7zM18 16h28v2H18zM18 46h28v2H18z"
        />
        <path
          fill="#E0F2FE"
          d="M22 18h4v4h-4zM38 18h4v4h-4zM26 24h4v4h-4zM34 24h4v4h-4zM30 30h4v4h-4zM26 36h4v4h-4zM34 36h4v4h-4zM22 42h4v4h-4zM38 42h4v4h-4z"
        />
      </svg>

      {/* Blue-violet temporal pulse rings */}
      <div className="absolute left-1/2 top-[48%] h-44 w-44 sm:h-64 sm:w-64 rounded-full border-[4px] border-[#38BDF8] animate-cine-chrono-pulse" />
      <div
        className="absolute left-1/2 top-[48%] h-36 w-36 sm:h-52 sm:w-52 rounded-full border-[4px] border-[#818CF8] animate-cine-chrono-pulse"
        style={{ animationDelay: '180ms' }}
      />

      {/* Freeze-burst crystal diamond shards */}
      {CHRONO_FREEZE_SHARDS.map((shard, idx) => (
        <span
          key={idx}
          className="absolute left-1/2 top-[48%] w-2.5 h-2.5 sm:w-3 sm:h-3 border border-[#090B12] animate-cine-freeze-shard"
          style={
            {
              backgroundColor: shard.color,
              animationDelay: shard.delay,
              ['--dx' as string]: shard.dx,
              ['--dy' as string]: shard.dy,
            } as CSSProperties
          }
        />
      ))}
    </div>
  );
}

export function ClassCinematicOverlay({
  cinematic,
  onComplete,
}: ClassCinematicOverlayProps) {
  const completedRef = useRef(false);
  const onCompleteRef = useRef(onComplete);
  onCompleteRef.current = onComplete;

  // Strictly short ~1.6s–2.2s native pixel-art choreography duration
  const durationMs = Math.min(2200, Math.max(1600, cinematic?.durationMs ?? 1900));

  const finishOnce = (playSkipClick = false) => {
    if (completedRef.current) return;
    completedRef.current = true;
    if (playSkipClick) {
      soundManager.play('card_deal', { volume: 0.5, pitchJitter: 0.05 });
    }
    onCompleteRef.current();
  };

  useEffect(() => {
    if (!cinematic) return;
    completedRef.current = false;

    const autoEndTimer = window.setTimeout(() => {
      finishOnce(false);
    }, durationMs);

    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape' || e.key === ' ' || e.key === 'Enter') {
        e.preventDefault();
        finishOnce(true);
      }
    };
    window.addEventListener('keydown', onKeyDown);

    return () => {
      window.clearTimeout(autoEndTimer);
      window.removeEventListener('keydown', onKeyDown);
    };
  }, [cinematic?.key, durationMs]);

  if (!cinematic) return null;

  const classDef = CLASSES[cinematic.classId];
  const theme = CLASS_VFX_THEMES[cinematic.classId];
  const meta = CLASS_FINISHER_META[cinematic.classId];
  const badge = TRIGGER_BADGE[cinematic.trigger];
  const isShadowClass = cinematic.classId === 'rogue' || cinematic.classId === 'trickster';

  const progressStyle: CSSProperties = {
    ['--cinematic-duration' as string]: `${durationMs}ms`,
  };

  return (
    <div
      key={`class-cinematic-${cinematic.key}`}
      role="dialog"
      aria-modal="true"
      aria-label={`${classDef.name} ${cinematic.headline}`}
      onClick={() => finishOnce(true)}
      className="fixed inset-0 z-[60] flex flex-col items-center justify-center overflow-hidden cursor-pointer select-none animate-cinematic-backdrop"
    >
      {/* Class-specific dark-fantasy radial atmosphere + brief impact flash */}
      <div
        className="pointer-events-none absolute inset-0"
        style={{ background: meta.vignetteBg }}
      />
      <div
        className="pointer-events-none absolute inset-0 animate-impact-flash"
        style={{ background: theme.flashBg }}
      />

      {/* Bespoke 60fps 16-bit Pixel-Art Class Choreography Layer */}
      <ClassChoreographyLayer classId={cinematic.classId} />

      {/* Retro 16-bit Cinema Letterbox Bars */}
      <div className="pointer-events-none fixed inset-x-0 top-0 z-20 h-9 sm:h-11 bg-[#07050A] border-b-[3px] border-[#F2B84B]/85 shadow-[0_4px_14px_rgba(0,0,0,0.85)] animate-cinematic-bar-top flex items-center justify-between px-3 sm:px-6">
        <span
          className="font-pixel-title text-[8px] sm:text-[10px] tracking-[0.18em] truncate"
          style={{ color: theme.accentText }}
        >
          {classDef.name.toUpperCase()} · {meta.codename}
        </span>
        <span
          className="border border-[#323A52] bg-[#121626] px-2 py-0.5 font-pixel-title text-[7px] sm:text-[8px] tracking-widest shrink-0"
          style={{ color: theme.accentText }}
        >
          {meta.accentTag}
        </span>
      </div>

      <div className="pointer-events-none fixed inset-x-0 bottom-0 z-20 h-14 sm:h-16 bg-[#07050A] border-t-[3px] border-[#F2B84B]/85 shadow-[0_-4px_14px_rgba(0,0,0,0.85)] animate-cinematic-bar-bottom" />

      {/* Center 16-Bit Pixel-Art Finisher Crest */}
      <div className="relative z-10 w-full max-w-[480px] px-3 sm:px-5 animate-cinematic-stage">
        <div
          className="relative w-full border-[4px] px-4 py-4 sm:px-6 sm:py-5 text-center overflow-hidden"
          style={{
            background: meta.cardBg,
            borderColor: theme.ringBorder,
            boxShadow: `inset 0 0 0 2px #090B12, 0 0 32px ${theme.glowColor}, 0 8px 0 #07060B`,
          }}
        >
          {/* Trigger Ribbon (KNOCKOUT / ROUND VICTORY / CHAMPION VICTORY) */}
          <div className="flex justify-center mb-3">
            <span
              className="inline-block border-2 px-3 py-1 font-pixel-title text-[9px] sm:text-[11px] tracking-[0.16em] shadow-[0_3px_0_#000]"
              style={{
                backgroundColor: badge.bg,
                borderColor: badge.border,
                color: badge.text,
              }}
            >
              {badge.label}
            </span>
          </div>

          {/* Center Visual Row: Glowing Class Portrait (+ Shadow Afterimage for Rogue/Trickster) + Signature VFX Sprite */}
          <div className="relative flex flex-row items-center justify-center gap-4 sm:gap-6 my-1.5">
            <div className="relative shrink-0">
              {isShadowClass && (
                <>
                  <div
                    className={`pointer-events-none absolute inset-0 border-2 opacity-60 animate-cine-shadow-echo ${
                      cinematic.classId === 'rogue' ? 'border-[#EF4444]/75' : 'border-[#EC4899]/75'
                    }`}
                    style={{ ['--echo-x' as string]: '-22px' } as CSSProperties}
                  >
                    <img
                      src={`/assets/portraits/${cinematic.classId}.png`}
                      alt=""
                      draggable={false}
                      className="h-full w-full object-cover pixelated opacity-55"
                    />
                  </div>
                  <div
                    className={`pointer-events-none absolute inset-0 border-2 opacity-60 animate-cine-shadow-echo ${
                      cinematic.classId === 'rogue' ? 'border-[#FFE45E]/70' : 'border-[#38BDF8]/75'
                    }`}
                    style={
                      {
                        animationDelay: '100ms',
                        ['--echo-x' as string]: '22px',
                      } as CSSProperties
                    }
                  >
                    <img
                      src={`/assets/portraits/${cinematic.classId}.png`}
                      alt=""
                      draggable={false}
                      className="h-full w-full object-cover pixelated opacity-55"
                    />
                  </div>
                </>
              )}

              <div
                className="relative z-10 p-1 bg-gradient-to-b from-[#FFE45E] via-[#D99124] to-[#7C4A12] border-[3px] border-[#090B12]"
                style={{ boxShadow: `0 0 20px ${theme.glowColor}, 0 4px 0 #090B12` }}
              >
                <div className="w-20 h-20 sm:w-24 sm:h-24 bg-[#120C14] border-2 border-[#090B12] overflow-hidden">
                  <img
                    src={`/assets/portraits/${cinematic.classId}.png`}
                    alt={classDef.name}
                    draggable={false}
                    className="h-full w-full object-cover pixelated animate-portrait-breathe"
                  />
                </div>
              </div>
            </div>

            <div className="relative z-10 shrink-0 w-24 h-24 sm:w-28 sm:h-28 flex items-center justify-center">
              <img
                src={CLASS_VFX_ASSETS[cinematic.classId]}
                alt={`${classDef.name} Finisher VFX`}
                draggable={false}
                className="w-24 h-24 sm:w-28 sm:h-28 object-contain pixelated animate-vfx-idle-pulse"
                style={{ filter: `drop-shadow(0 0 18px ${theme.glowColor})` }}
              />
            </div>
          </div>

          {/* Finisher Headline, Actor Badge, Subtitle, & KO Victim Pills */}
          <div className="relative z-10 mt-3 flex flex-col items-center gap-2">
            <div
              className="font-pixel-title text-lg sm:text-2xl text-[#FFE45E] tracking-[0.14em] leading-tight"
              style={{
                textShadow:
                  '3px 0 0 #090B12, -3px 0 0 #090B12, 0 3px 0 #090B12, 0 -3px 0 #090B12, 0 5px 0 #7C2D12',
              }}
            >
              {cinematic.headline}
            </div>

            <PlayerNameTag
              nickname={cinematic.actorName}
              classId={cinematic.classId}
              size="md"
              highlight
            />

            {cinematic.subtitle && (
              <div className="bg-[#0E1322] border-2 border-[#323A52] px-3 py-1 font-pixel-title text-[9px] sm:text-[10px] text-[#F1F5F9] tracking-wider shadow-[0_2px_0_#000]">
                {cinematic.subtitle}
              </div>
            )}

            {cinematic.eliminatedNames && cinematic.eliminatedNames.length > 0 && (
              <div className="flex flex-wrap items-center justify-center gap-1.5 mt-0.5">
                {cinematic.eliminatedNames.map((victim) => (
                  <span
                    key={victim}
                    className="inline-flex items-center gap-1 bg-[#4A0E17] border-2 border-[#EF4444] px-2.5 py-0.5 font-pixel-title text-[8px] sm:text-[9px] text-[#FECACA] shadow-[0_2px_0_#000]"
                  >
                    <span className="text-[#FFE45E]">K.O.</span>
                    <span>{victim.toUpperCase()}</span>
                  </span>
                ))}
              </div>
            )}
          </div>
        </div>
      </div>

      {/* Bottom Controls inside Letterbox Bar: GPU Progress Bar + Dedicated SKIP Button */}
      <div
        className="fixed inset-x-0 bottom-0 z-30 h-14 sm:h-16 px-3 sm:px-6 flex items-center justify-between gap-3"
        style={{ paddingBottom: 'env(safe-area-inset-bottom, 0px)' }}
      >
        <div className="flex flex-col gap-1 min-w-0 flex-1 max-w-xs">
          <div className="w-full bg-[#121626] border-2 border-[#2C354D] p-0.5 shadow-[0_2px_0_#000] overflow-hidden">
            <div
              style={progressStyle}
              className="h-1.5 w-full bg-gradient-to-r from-[#D97706] via-[#F59E0B] to-[#FFE45E] animate-cinematic-progress"
            />
          </div>
          <span className="font-pixel-ui text-[9px] sm:text-[10px] text-[#CBD5E1] truncate">
            Klik layar / tekan ESC untuk lewati
          </span>
        </div>

        <button
          type="button"
          onClick={(e) => {
            e.stopPropagation();
            finishOnce(true);
          }}
          className="shrink-0 pixel-btn bg-[#D99124] border-[#FFE45E] min-h-[38px] sm:min-h-[40px] px-4 sm:px-5 py-1.5 font-pixel-title text-[10px] sm:text-xs text-[#FFFBEB] tracking-widest shadow-[0_0_16px_rgba(255,228,94,0.45),0_3px_0_#000]"
        >
          <span className="pixel-text-outline">SKIP ▸</span>
        </button>
      </div>
    </div>
  );
}
