import { CLASSES, type ClassId } from '@crimson-holdem/shared';
import { CLASS_VFX_THEMES } from '../ShowdownModal/VictoryFinisher';

interface PlayerNameTagProps {
  nickname: string;
  classId?: ClassId | null;
  prefix?: string;
  size?: 'sm' | 'md';
  highlight?: boolean;
}

/**
 * Badge nama pemain kontras tinggi bergaya 16-bit agar input nama singkat (misal "1")
 * maupun panjang selalu tampil tajam, jelas, dan terpisah rapi dari label kelas.
 */
export function PlayerNameTag({
  nickname,
  classId,
  prefix,
  size = 'sm',
  highlight = false,
}: PlayerNameTagProps) {
  const safeClass: ClassId | null = classId ?? null;
  const theme = safeClass ? CLASS_VFX_THEMES[safeClass] : null;
  const className = safeClass ? CLASSES[safeClass].name.toUpperCase() : null;

  const isMd = size === 'md';

  return (
    <span className="inline-flex flex-wrap items-center gap-1.5 min-w-0 max-w-full">
      <span
        className={`inline-flex items-center gap-1.5 border-2 shadow-[0_2px_0_#000] max-w-full ${
          highlight
            ? 'bg-[#10182E] border-[#FFE45E] text-[#FFFFFF]'
            : 'bg-[#1D253B] border-[#64748B] text-[#F8FAFC]'
        } ${isMd ? 'px-2.5 py-0.5' : 'px-2 py-0.5'}`}
      >
        {prefix && (
          <span
            className={`font-pixel-title tracking-wider shrink-0 ${
              highlight ? 'text-[#FFE45E]' : 'text-[#94A3B8]'
            } ${isMd ? 'text-[8px] sm:text-[9px]' : 'text-[7px] sm:text-[8px]'}`}
          >
            {prefix}
          </span>
        )}
        <span
          className={`pixel-text-outline font-pixel-title tracking-wide truncate ${
            isMd ? 'text-[10px] sm:text-xs min-w-[14px] text-center' : 'text-[9px] sm:text-[10px] min-w-[12px] text-center'
          }`}
        >
          {nickname}
        </span>
      </span>

      {className && theme && (
        <span
          className={`border-2 border-[#090B12] font-pixel-title tracking-wider shadow-[0_2px_0_#000] shrink-0 ${
            isMd ? 'px-2 py-0.5 text-[8px] sm:text-[10px]' : 'px-1.5 py-0.5 text-[7px] sm:text-[8px]'
          }`}
          style={{
            backgroundColor: theme.badgeBg,
            color: theme.accentText,
          }}
        >
          {className}
        </span>
      )}
    </span>
  );
}
