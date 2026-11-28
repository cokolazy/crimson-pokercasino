import { useEffect, useRef } from 'react';

const NATIVE_W = 320;
const NATIVE_H = 180;

interface FloorMote {
  x: number;
  y: number;
  vx: number;
  vy: number;
  size: number;
  color: string;
  phase: number;
  speed: number;
}

interface CandleSpot {
  x: number;
  y: number;
  radius: number;
  phase: number;
  speed: number;
  color: [number, number, number];
}

function hash2d(x: number, y: number): number {
  const n = Math.sin(x * 127.1 + y * 311.7) * 43758.5453123;
  return n - Math.floor(n);
}

/**
 * Pre-render tekstur lantai kayu gelap, ubin batu tua, dan tepi karpet kasino 16-bit
 * sekali saja ke offscreen canvas agar loop 60fps sangat ringan di HP maupun desktop.
 */
function buildStaticFloorCanvas(): HTMLCanvasElement {
  const off = document.createElement('canvas');
  off.width = NATIVE_W;
  off.height = NATIVE_H;
  const ctx = off.getContext('2d');
  if (!ctx) return off;

  // 1. Base aged dark tavern oak planks (top-down view)
  const plankH = 12;
  for (let row = 0; row < Math.ceil(NATIVE_H / plankH); row++) {
    const y0 = row * plankH;
    const seamOffset = (row % 2) * 34 + Math.floor(hash2d(row, 3) * 14);

    for (let x = 0; x < NATIVE_W; x += 2) {
      const plankIdx = Math.floor((x + seamOffset) / 68);
      const tone = hash2d(plankIdx, row);
      const baseR = 30 + Math.floor(tone * 14);
      const baseG = 19 + Math.floor(tone * 9);
      const baseB = 13 + Math.floor(tone * 6);

      ctx.fillStyle = `rgb(${baseR},${baseG},${baseB})`;
      ctx.fillRect(x, y0, 2, plankH);

      // Subtle wood grain streaks
      for (let gy = 2; gy < plankH - 1; gy += 3) {
        const g = hash2d(x * 0.3, y0 + gy);
        if (g > 0.74) {
          ctx.fillStyle = `rgba(12, 7, 5, 0.32)`;
          ctx.fillRect(x, y0 + gy, 2, 1);
        } else if (g < 0.14) {
          ctx.fillStyle = `rgba(88, 56, 32, 0.22)`;
          ctx.fillRect(x, y0 + gy, 2, 1);
        }
      }
    }

    // Horizontal dark plank gap
    ctx.fillStyle = '#0D0806';
    ctx.fillRect(0, y0, NATIVE_W, 1);
    ctx.fillStyle = 'rgba(92, 60, 34, 0.18)';
    ctx.fillRect(0, y0 + 1, NATIVE_W, 1);

    // Vertical plank joints + pixel nail heads
    for (let jx = -seamOffset; jx < NATIVE_W; jx += 68) {
      if (jx < 0) continue;
      ctx.fillStyle = '#0D0806';
      ctx.fillRect(jx, y0, 1, plankH);
      ctx.fillStyle = '#4B3629';
      ctx.fillRect(jx + 2, y0 + 3, 1, 1);
      ctx.fillRect(jx + 2, y0 + plankH - 3, 1, 1);
    }
  }

  // 2. Aged dark slate stone border tiles along top & bottom edges
  const tileSize = 18;
  for (let ty = 0; ty < NATIVE_H; ty += tileSize) {
    for (let tx = 0; tx < NATIVE_W; tx += tileSize) {
      const isOuterRing =
        tx < tileSize ||
        tx >= NATIVE_W - tileSize * 1.4 ||
        ty < tileSize ||
        ty >= NATIVE_H - tileSize * 1.2;
      if (!isOuterRing) continue;
      const n = hash2d(tx, ty);
      const s = 26 + Math.floor(n * 12);
      ctx.fillStyle = `rgb(${s + 4}, ${s}, ${s + 2})`;
      ctx.fillRect(tx + 1, ty + 1, tileSize - 2, tileSize - 2);
      ctx.fillStyle = 'rgba(255, 224, 178, 0.06)';
      ctx.fillRect(tx + 1, ty + 1, tileSize - 2, 1);
      ctx.fillStyle = '#0B090C';
      ctx.fillRect(tx, ty, tileSize, 1);
      ctx.fillRect(tx, ty, 1, tileSize);
    }
  }

  // 3. Muted Crimson-Velvet & Faded Emerald Casino Rug framing the table silhouette
  const rugX = 24;
  const rugY = 18;
  const rugW = NATIVE_W - 48;
  const rugH = NATIVE_H - 36;

  // Outer dark gold carpet hem
  ctx.fillStyle = '#14090B';
  ctx.fillRect(rugX - 2, rugY - 2, rugW + 4, rugH + 4);
  ctx.fillStyle = '#6E4C1B';
  ctx.fillRect(rugX, rugY, rugW, rugH);

  // Crimson-burgundy carpet body
  ctx.fillStyle = '#3B1117';
  ctx.fillRect(rugX + 3, rugY + 3, rugW - 6, rugH - 6);

  // Subtle faded emerald inner runner border
  ctx.fillStyle = '#183329';
  ctx.fillRect(rugX + 9, rugY + 8, rugW - 18, rugH - 16);

  // Deep muted velvet center under table
  ctx.fillStyle = '#2B0E14';
  ctx.fillRect(rugX + 13, rugY + 11, rugW - 26, rugH - 22);

  // Subtle woven diamond pixel weave on rug border
  ctx.fillStyle = 'rgba(214, 165, 72, 0.24)';
  for (let x = rugX + 5; x < rugX + rugW - 6; x += 6) {
    ctx.fillRect(x, rugY + 5, 2, 1);
    ctx.fillRect(x, rugY + rugH - 6, 2, 1);
  }
  for (let y = rugY + 5; y < rugY + rugH - 6; y += 6) {
    ctx.fillRect(rugX + 5, y, 1, 2);
    ctx.fillRect(rugX + rugW - 6, y, 1, 2);
  }

  // Corner brass filigree accents
  const corners: Array<[number, number]> = [
    [rugX + 4, rugY + 4],
    [rugX + rugW - 10, rugY + 4],
    [rugX + 4, rugY + rugH - 10],
    [rugX + rugW - 10, rugY + rugH - 10],
  ];
  ctx.fillStyle = '#9D7128';
  for (const [cx, cy] of corners) {
    ctx.fillRect(cx, cy, 6, 1);
    ctx.fillRect(cx, cy, 1, 6);
    ctx.fillRect(cx + 2, cy + 2, 2, 2);
  }

  // 4. Deep soft elliptical drop shadow directly beneath the poker table silhouette
  ctx.save();
  ctx.translate(NATIVE_W / 2, NATIVE_H * 0.56);
  ctx.scale(1, 0.58);
  const shadowGrad = ctx.createRadialGradient(0, 0, 48, 0, 0, 152);
  shadowGrad.addColorStop(0, 'rgba(3, 2, 5, 0.88)');
  shadowGrad.addColorStop(0.68, 'rgba(5, 3, 6, 0.62)');
  shadowGrad.addColorStop(1, 'rgba(5, 3, 6, 0)');
  ctx.fillStyle = shadowGrad;
  ctx.beginPath();
  ctx.arc(0, 0, 152, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();

  return off;
}

export function LiveFloorBackdrop() {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const staticFloor = buildStaticFloorCanvas();

    // 4 gentle corner candlelight reflections on the tavern floor
    const candles: CandleSpot[] = [
      { x: 34, y: 26, radius: 66, phase: 0.4, speed: 1.5, color: [255, 168, 66] },
      { x: NATIVE_W - 34, y: 26, radius: 66, phase: 2.1, speed: 1.35, color: [255, 156, 56] },
      { x: 26, y: NATIVE_H - 28, radius: 58, phase: 4.0, speed: 1.2, color: [242, 130, 48] },
      { x: NATIVE_W - 26, y: NATIVE_H - 28, radius: 58, phase: 5.2, speed: 1.4, color: [242, 138, 52] },
    ];

    // Sparse delicate gold dust motes & tiny embers drifting slowly around edges
    const motes: FloorMote[] = Array.from({ length: 16 }, (_, i) => {
      const isEmber = i % 4 === 0;
      return {
        x: hash2d(i, 11) * NATIVE_W,
        y: hash2d(i, 23) * NATIVE_H,
        vx: (hash2d(i, 37) - 0.5) * 0.09,
        vy: isEmber ? -(0.045 + hash2d(i, 41) * 0.05) : (hash2d(i, 47) - 0.5) * 0.04,
        size: isEmber ? 1.5 : 1,
        color: isEmber ? '#FF8C3A' : '#FFE48A',
        phase: hash2d(i, 53) * Math.PI * 2,
        speed: 0.9 + hash2d(i, 61) * 1.3,
      };
    });

    let rafId = 0;
    let lastTs = performance.now();
    const prefersReducedMotion =
      typeof window !== 'undefined' &&
      window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;

    const renderFrame = (now: number, staticOnly = false) => {
      if (!staticOnly) {
        rafId = window.requestAnimationFrame((ts) => renderFrame(ts));
      }
      if (document.hidden) {
        lastTs = now;
        return;
      }

      const dt = Math.min(0.05, (now - lastTs) / 1000);
      lastTs = now;
      const t = now * 0.001;

      // Blit pre-rendered pixel floor
      ctx.drawImage(staticFloor, 0, 0);

      // Subtle warm amber candlelight pulses at floor corners
      ctx.save();
      ctx.globalCompositeOperation = 'lighter';
      for (const c of candles) {
        const flicker = staticOnly
          ? 0.12
          : 0.11 +
            0.035 * Math.sin(t * c.speed + c.phase) +
            0.014 * Math.sin(t * c.speed * 2.7 + c.phase * 1.4);
        const grad = ctx.createRadialGradient(c.x, c.y, 4, c.x, c.y, c.radius);
        grad.addColorStop(0, `rgba(${c.color[0]}, ${c.color[1]}, ${c.color[2]}, ${flicker.toFixed(3)})`);
        grad.addColorStop(0.55, `rgba(${c.color[0]}, ${c.color[1]}, ${c.color[2]}, ${(flicker * 0.35).toFixed(3)})`);
        grad.addColorStop(1, 'rgba(0, 0, 0, 0)');
        ctx.fillStyle = grad;
        ctx.fillRect(c.x - c.radius, c.y - c.radius, c.radius * 2, c.radius * 2);
      }
      ctx.restore();

      // Sparse floating gold dust & faint embers
      for (const m of motes) {
        if (!staticOnly) {
          m.x += m.vx * (dt * 60);
          m.y += m.vy * (dt * 60);

          if (m.x < -4) m.x = NATIVE_W + 2;
          if (m.x > NATIVE_W + 4) m.x = -2;
          if (m.y < -4) m.y = NATIVE_H + 2;
          if (m.y > NATIVE_H + 4) m.y = -2;
        }

        const alpha = staticOnly
          ? 0.28
          : 0.16 + 0.34 * (0.5 + 0.5 * Math.sin(t * m.speed + m.phase));
        ctx.fillStyle = m.color;
        ctx.globalAlpha = alpha;
        ctx.fillRect(Math.round(m.x), Math.round(m.y), Math.round(m.size), Math.round(m.size));
      }
      ctx.globalAlpha = 1;
    };

    if (prefersReducedMotion) {
      renderFrame(performance.now(), true);
      return;
    }

    rafId = window.requestAnimationFrame((ts) => renderFrame(ts));
    return () => window.cancelAnimationFrame(rafId);
  }, []);

  return (
    <div
      className="pointer-events-none select-none fixed inset-0 z-0 overflow-hidden bg-[#120A08]"
      aria-hidden="true"
    >
      <canvas
        ref={canvasRef}
        width={NATIVE_W}
        height={NATIVE_H}
        className="pointer-events-none h-full w-full object-cover pixelated"
      />
      {/* Lightweight CSS warm candlelight corner glows (zero layout impact) */}
      <div
        className="pointer-events-none absolute -left-16 -top-16 h-64 w-64 sm:h-80 sm:w-80 rounded-full bg-[radial-gradient(circle,rgba(255,176,68,0.22)_0%,rgba(234,116,32,0.08)_45%,transparent_72%)] animate-floor-candle-glow"
      />
      <div
        className="pointer-events-none absolute -right-16 -top-16 h-64 w-64 sm:h-80 sm:w-80 rounded-full bg-[radial-gradient(circle,rgba(255,166,58,0.2)_0%,rgba(234,116,32,0.07)_45%,transparent_72%)] animate-floor-candle-glow"
        style={{ animationDelay: '1.7s' }}
      />
      {/* Gentle atmospheric tavern vignette keeping eyes locked on the poker table */}
      <div className="pointer-events-none absolute inset-0 bg-[radial-gradient(ellipse_at_center,transparent_36%,rgba(8,4,6,0.62)_100%)]" />
    </div>
  );
}
