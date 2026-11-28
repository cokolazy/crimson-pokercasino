import type { Card, Rank, Suit } from '@crimson-holdem/shared';

interface PixelCardProps {
  card?: Card | null;
  faceDown?: boolean;
  locked?: boolean;
  selectable?: boolean;
  onClick?: () => void;
  size?: 'sm' | 'md' | 'lg';
  animate?: 'deal' | 'flip' | 'none';
  animDelayMs?: number;
  className?: string;
}

const RANK_LABELS: Record<Rank, string> = {
  2: '2',
  3: '3',
  4: '4',
  5: '5',
  6: '6',
  7: '7',
  8: '8',
  9: '9',
  10: '10',
  11: 'J',
  12: 'Q',
  13: 'K',
  14: 'A',
};

const COURT_ASSETS: Partial<Record<Rank, string>> = {
  11: '/assets/ui/court_jack.png',
  12: '/assets/ui/court_queen.png',
  13: '/assets/ui/court_king.png',
};

const SIZE_CLASSES: Record<'sm' | 'md' | 'lg', string> = {
  sm: 'w-10 h-[56px] sm:w-[50px] sm:h-[70px]',
  md: 'w-[58px] h-[84px] sm:w-[82px] sm:h-[118px] md:w-[92px] md:h-[132px] lg:w-[98px] lg:h-[140px]',
  lg: 'w-[74px] h-[106px] sm:w-[96px] sm:h-[136px] md:w-[112px] md:h-[158px]',
};

/**
 * Symmetrical casino playing-card pip coordinates [x%, y%, inverted?] for ranks 2..10.
 * Inset safely away from top-left and bottom-right corner indices.
 */
const PIP_LAYOUTS: Record<number, Array<[number, number, boolean?]>> = {
  2: [
    [50, 22],
    [50, 78, true],
  ],
  3: [
    [50, 20],
    [50, 50],
    [50, 80, true],
  ],
  4: [
    [35, 22],
    [65, 22],
    [35, 78, true],
    [65, 78, true],
  ],
  5: [
    [35, 22],
    [65, 22],
    [50, 50],
    [35, 78, true],
    [65, 78, true],
  ],
  6: [
    [35, 20],
    [65, 20],
    [35, 50],
    [65, 50],
    [35, 80, true],
    [65, 80, true],
  ],
  7: [
    [35, 20],
    [65, 20],
    [50, 35],
    [35, 50],
    [65, 50],
    [35, 80, true],
    [65, 80, true],
  ],
  8: [
    [35, 20],
    [65, 20],
    [50, 35],
    [35, 50],
    [65, 50],
    [50, 65, true],
    [35, 80, true],
    [65, 80, true],
  ],
  9: [
    [34, 19],
    [66, 19],
    [34, 39],
    [66, 39],
    [50, 50],
    [34, 61, true],
    [66, 61, true],
    [34, 81, true],
    [66, 81, true],
  ],
  10: [
    [34, 18],
    [66, 18],
    [50, 29],
    [34, 40],
    [66, 40],
    [34, 60, true],
    [66, 60, true],
    [50, 71, true],
    [34, 82, true],
    [66, 82, true],
  ],
};

/**
 * Razor-sharp 16-bit pixel-grid SVG suit glyph.
 */
function PixelSuitIcon({
  suit,
  className = 'w-3 h-3',
}: {
  suit: Suit;
  className?: string;
}) {
  const fill = suit === 'hearts' || suit === 'diamonds' ? '#D61F26' : '#141722';

  if (suit === 'spades') {
    return (
      <svg viewBox="0 0 9 9" shapeRendering="crispEdges" className={`pixelated ${className}`} aria-hidden="true">
        <path
          fill={fill}
          d="M4 0h1v1h1v1h1v1h1v2H7v1H6V5H5v2h1v1H3V7h1V5H3v1H2V5H1V3h1V2h1V1h1V0z"
        />
      </svg>
    );
  }
  if (suit === 'hearts') {
    return (
      <svg viewBox="0 0 9 9" shapeRendering="crispEdges" className={`pixelated ${className}`} aria-hidden="true">
        <path
          fill={fill}
          d="M1 1h2v1h1v1h1V2h1V1h2v1h1v2H8v1H7v1H6v1H5v1H4V7H3V6H2V5H1V4H0V2h1V1z"
        />
      </svg>
    );
  }
  if (suit === 'diamonds') {
    return (
      <svg viewBox="0 0 9 9" shapeRendering="crispEdges" className={`pixelated ${className}`} aria-hidden="true">
        <path
          fill={fill}
          d="M4 0h1v1h1v1h1v1h1v2H7v1H6v1H5v1H4V7H3V6H2V5H1V3h1V2h1V1h1V0z"
        />
      </svg>
    );
  }
  return (
    <svg viewBox="0 0 9 9" shapeRendering="crispEdges" className={`pixelated ${className}`} aria-hidden="true">
      <path
        fill={fill}
        d="M3 0h3v1h1v2H6v1h2v1h1v1H8v1H6V6H5v1h1v1H3V7h1V6H3v1H1V6H0V5h1V4h2V3H2V1h1V0z"
      />
    </svg>
  );
}

/**
 * Symmetrical casino pip field inside the center area of number cards (2..10).
 */
function NumberPipField({ rank, suit, size }: { rank: Rank; suit: Suit; size: 'sm' | 'md' | 'lg' }) {
  if (size === 'sm') {
    return (
      <div className="flex h-full w-full items-center justify-center">
        <PixelSuitIcon suit={suit} className="w-4 h-4 sm:w-5 sm:h-5" />
      </div>
    );
  }

  const coords = PIP_LAYOUTS[rank] ?? [[50, 50]];
  const pipSize =
    rank >= 9
      ? 'w-2 h-2 sm:w-3 sm:h-3'
      : rank >= 6
        ? 'w-2.5 h-2.5 sm:w-3.5 sm:h-3.5'
        : 'w-3 h-3 sm:w-4 sm:h-4';

  return (
    <div className="relative h-full w-full">
      {coords.map(([x, y, inverted], idx) => (
        <div
          key={idx}
          style={{ left: `${x}%`, top: `${y}%` }}
          className={`absolute -translate-x-1/2 -translate-y-1/2 ${inverted ? 'rotate-180' : ''}`}
        >
          <PixelSuitIcon suit={suit} className={pipSize} />
        </div>
      ))}
    </div>
  );
}

export function PixelCard({
  card,
  faceDown = false,
  locked = false,
  selectable = false,
  onClick,
  size = 'md',
  animate = 'none',
  animDelayMs = 0,
  className = '',
}: PixelCardProps) {
  const animClass =
    animate === 'deal' ? 'animate-card-deal' : animate === 'flip' ? 'animate-card-flip' : '';
  const animStyle = animDelayMs > 0 ? { animationDelay: `${animDelayMs}ms` } : undefined;

  const interactiveClass = selectable
    ? 'cursor-pointer ring-3 ring-cyan-300 shadow-[0_0_16px_rgba(34,211,238,0.95)] hover:-translate-y-1.5 transition-transform'
    : onClick
      ? 'cursor-pointer'
      : '';

  const showBack = faceDown || !card;

  if (showBack) {
    return (
      <button
        type="button"
        disabled={!onClick && !selectable}
        onClick={onClick}
        style={animStyle}
        className={`relative box-border shrink-0 overflow-hidden rounded-[2px] border-[3px] border-[#11131C] bg-[#162038] p-0 shadow-[inset_0_-3px_0_#334155,0_4px_0_rgba(0,0,0,0.72)] ${SIZE_CLASSES[size]} ${animClass} ${interactiveClass} ${locked ? 'animate-cyan-lock' : ''} ${className}`}
      >
        <img
          src="/assets/ui/card_back.png"
          alt="Card Back"
          draggable={false}
          className="h-full w-full object-fill pixelated"
        />
        {locked && <LockOverlay />}
      </button>
    );
  }

  const isRed = card.suit === 'hearts' || card.suit === 'diamonds';
  const colorClass = isRed ? 'text-[#D61F26]' : 'text-[#141722]';
  const rankText = RANK_LABELS[card.rank];
  const courtSrc = COURT_ASSETS[card.rank];
  const isAce = card.rank === 14;

  return (
    <button
      type="button"
      disabled={!onClick && !selectable}
      onClick={onClick}
      style={animStyle}
      className={`relative box-border shrink-0 overflow-hidden rounded-[2px] border-[3px] border-[#11131C] bg-[#FAF6EB] p-0 shadow-[inset_0_0_0_1px_#EDE5D2,inset_0_-3px_0_#CFC5AE,0_4px_0_rgba(0,0,0,0.72)] ${SIZE_CLASSES[size]} ${animClass} ${interactiveClass} ${locked ? 'animate-cyan-lock' : ''} ${className}`}
    >
      {/* Top-left corner index (rank + suit) */}
      <div
        className={`pointer-events-none absolute left-1 top-1 z-10 flex flex-col items-center leading-none font-bold ${colorClass}`}
      >
        <span
          className={`tracking-tighter font-pixel-title leading-none ${
            size === 'lg'
              ? 'text-xs sm:text-sm md:text-base'
              : rankText === '10'
                ? 'text-[8px] sm:text-[10px] md:text-[11px]'
                : 'text-[9px] sm:text-xs md:text-[13px]'
          }`}
        >
          {rankText}
        </span>
        <PixelSuitIcon
          suit={card.suit}
          className={size === 'lg' ? 'w-3 h-3 sm:w-3.5 sm:h-3.5 mt-0.5' : 'w-2 h-2 sm:w-2.5 sm:h-2.5 mt-0.5'}
        />
      </div>

      {/* Bottom-right mirrored corner index (rank + suit) */}
      <div
        className={`pointer-events-none absolute bottom-1.5 right-1 z-10 flex flex-col items-center leading-none font-bold rotate-180 ${colorClass}`}
      >
        <span
          className={`tracking-tighter font-pixel-title leading-none ${
            size === 'lg'
              ? 'text-xs sm:text-sm md:text-base'
              : rankText === '10'
                ? 'text-[8px] sm:text-[10px] md:text-[11px]'
                : 'text-[9px] sm:text-xs md:text-[13px]'
          }`}
        >
          {rankText}
        </span>
        <PixelSuitIcon
          suit={card.suit}
          className={size === 'lg' ? 'w-3 h-3 sm:w-3.5 sm:h-3.5 mt-0.5' : 'w-2 h-2 sm:w-2.5 sm:h-2.5 mt-0.5'}
        />
      </div>

      {/* Center Art Area (inset cleanly from corner indices) */}
      <div className="h-full w-full px-3 py-3 sm:px-4 sm:py-4">
        {courtSrc ? (
          <div
            className={`relative flex h-full w-full items-center justify-center border-2 p-0.5 ${
              isRed
                ? 'border-[#C2882B] bg-[#FFF8EE]'
                : 'border-[#C2882B] bg-[#F8FAFC]'
            }`}
          >
            {/* Mirrored mini suit pips inside royal frame corners */}
            <PixelSuitIcon
              suit={card.suit}
              className="pointer-events-none absolute left-0.5 top-0.5 w-2 h-2 sm:w-2.5 sm:h-2.5 opacity-90"
            />
            <PixelSuitIcon
              suit={card.suit}
              className="pointer-events-none absolute bottom-0.5 right-0.5 w-2 h-2 sm:w-2.5 sm:h-2.5 rotate-180 opacity-90"
            />
            <img
              src={courtSrc}
              alt={`${rankText} court`}
              draggable={false}
              className="h-full w-full object-contain pixelated"
            />
          </div>
        ) : isAce ? (
          <div className="flex h-full w-full items-center justify-center">
            <PixelSuitIcon
              suit={card.suit}
              className={
                size === 'sm'
                  ? 'w-5 h-5'
                  : size === 'lg'
                    ? 'w-10 h-10 sm:w-12 sm:h-12 md:w-14 md:h-14'
                    : 'w-7 h-7 sm:w-9 sm:h-9 md:w-10 md:h-10'
              }
            />
          </div>
        ) : (
          <NumberPipField rank={card.rank} suit={card.suit} size={size} />
        )}
      </div>

      {locked && <LockOverlay />}
    </button>
  );
}

function LockOverlay() {
  return (
    <div className="pointer-events-none absolute inset-0 z-20 overflow-hidden">
      <img
        src="/assets/ui/card_locked_overlay.png"
        alt="Temporal Lock"
        draggable={false}
        className="h-full w-full object-fill pixelated"
      />
    </div>
  );
}
