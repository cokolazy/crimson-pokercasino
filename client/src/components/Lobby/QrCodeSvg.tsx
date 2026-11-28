import { useMemo } from 'react';
import { generateQrMatrix } from '../../utils/qrCode';

interface QrCodeSvgProps {
  value: string;
  sizeClass?: string;
}

/**
 * Razor-sharp pixel-art QR Code SVG with 4-module white quiet zone for instant mobile scanning.
 */
export function QrCodeSvg({ value, sizeClass = 'w-32 h-32 sm:w-36 sm:h-36' }: QrCodeSvgProps) {
  const matrix = useMemo(() => generateQrMatrix(value), [value]);
  const quiet = 4;
  const total = matrix.length + quiet * 2;

  return (
    <svg
      viewBox={`0 0 ${total} ${total}`}
      shapeRendering="crispEdges"
      role="img"
      aria-label={`QR Code untuk ${value}`}
      className={`pixelated bg-white border-[3px] border-[#0B0D14] shadow-[0_4px_0_rgba(0,0,0,0.75)] ${sizeClass}`}
    >
      <rect x={0} y={0} width={total} height={total} fill="#FFFFFF" />
      {matrix.map((row, r) =>
        row.map((dark, c) =>
          dark ? (
            <rect
              key={`${r}-${c}`}
              x={c + quiet}
              y={r + quiet}
              width={1}
              height={1}
              fill="#0B0D14"
            />
          ) : null
        )
      )}
    </svg>
  );
}
