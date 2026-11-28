import type { ClassId } from '@crimson-holdem/shared';

interface SpritePortraitProps {
  classId: ClassId;
  hit?: boolean;
  eliminated?: boolean;
  sizeClass?: string;
}

export function SpritePortrait({
  classId,
  hit = false,
  eliminated = false,
  sizeClass = 'w-12 h-12 sm:w-14 sm:h-14',
}: SpritePortraitProps) {
  const src = `/assets/portraits/${classId}.png`;

  return (
    <div
      className={`relative shrink-0 overflow-hidden bg-[#120C14] border-2 border-[#0A0A10] shadow-[inset_0_0_0_1px_#3A3A4F] ${sizeClass}`}
    >
      <img
        src={src}
        alt={classId}
        draggable={false}
        className={`h-full w-full object-cover pixelated ${
          eliminated
            ? 'grayscale brightness-50'
            : hit
              ? 'animate-portrait-hit-shake'
              : 'animate-portrait-breathe'
        }`}
      />
      {hit && !eliminated && (
        <div className="pointer-events-none absolute inset-0 bg-[#FF2A2A]/40 mix-blend-screen" />
      )}
    </div>
  );
}
