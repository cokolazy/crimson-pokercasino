import { useEffect, useRef } from 'react';

interface EmberParticle {
  x: number;
  y: number;
  vx: number;
  vy: number;
  size: number;
  color: string;
  phase: number;
}

/**
 * Lightweight 16-bit dark-fantasy casino pixel-art animated canvas wallpaper.
 * Renders at native 240x135 resolution scaled with image-rendering: pixelated.
 */
export function CasinoWallpaper() {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const W = 240;
    const H = 135;
    canvas.width = W;
    canvas.height = H;
    ctx.imageSmoothingEnabled = false;

    const colors = ['#FFE45E', '#F59E0B', '#FB7185', '#FDE68A', '#EA580C'];
    const particles: EmberParticle[] = Array.from({ length: 34 }, (_, i) => ({
      x: (i * 19 + 7) % W,
      y: (i * 23 + 11) % H,
      vx: ((i % 3) - 1) * 0.08,
      vy: -(0.12 + (i % 5) * 0.05),
      size: i % 4 === 0 ? 2 : 1,
      color: colors[i % colors.length]!,
      phase: i * 0.7,
    }));

    const lanternXs = [28, 86, 154, 212];
    let frame = 0;
    let rafId = 0;
    let lastTick = 0;

    const draw = (now: number) => {
      rafId = window.requestAnimationFrame(draw);
      // Smooth ~20fps retro cadence for low CPU/battery on mobile
      if (now - lastTick < 50) return;
      lastTick = now;
      frame += 1;

      // 1. Deep dark-fantasy tavern sky/wall gradient bands
      ctx.fillStyle = '#120A14';
      ctx.fillRect(0, 0, W, H);
      ctx.fillStyle = '#1B0E1A';
      ctx.fillRect(0, 18, W, 88);
      ctx.fillStyle = '#25121C';
      ctx.fillRect(0, 44, W, 62);

      // 2. Gothic wooden pillars & velvet casino arches
      for (let x = 0; x < W; x += 48) {
        // Dark mahogany pillar
        ctx.fillStyle = '#2C150C';
        ctx.fillRect(x, 0, 8, H);
        ctx.fillStyle = '#452212';
        ctx.fillRect(x + 2, 0, 2, H);
        ctx.fillStyle = '#170905';
        ctx.fillRect(x + 7, 0, 1, H);

        // Crimson velvet drape top arch
        ctx.fillStyle = '#5B121D';
        ctx.fillRect(x + 8, 0, 40, 14);
        ctx.fillStyle = '#7C1A29';
        ctx.fillRect(x + 12, 0, 32, 10);
        // Gold trim along arch hem
        ctx.fillStyle = '#D98A2B';
        ctx.fillRect(x + 8, 14, 40, 2);
      }

      // 3. Distant casino floor / emerald felt horizon glow
      ctx.fillStyle = '#0D3B2C';
      ctx.fillRect(0, 106, W, 29);
      ctx.fillStyle = '#5A2B12';
      ctx.fillRect(0, 102, W, 4);
      ctx.fillStyle = '#8C4B20';
      ctx.fillRect(0, 102, W, 1);

      // 4. Flickering warm tavern sconces / lanterns
      for (let i = 0; i < lanternXs.length; i++) {
        const lx = lanternXs[i]!;
        const ly = 34;
        const flicker = Math.sin(frame * 0.18 + i * 1.9) * 3;
        const rOuter = Math.round(22 + flicker);
        const rInner = Math.round(11 + flicker * 0.5);

        // Outer warm amber halo
        ctx.fillStyle = 'rgba(234, 138, 36, 0.13)';
        ctx.beginPath();
        ctx.arc(lx, ly, rOuter, 0, Math.PI * 2);
        ctx.fill();

        // Inner glow
        ctx.fillStyle = 'rgba(255, 228, 94, 0.22)';
        ctx.beginPath();
        ctx.arc(lx, ly, rInner, 0, Math.PI * 2);
        ctx.fill();

        // Iron sconce bracket & flame pixel
        ctx.fillStyle = '#1A1E2B';
        ctx.fillRect(lx - 2, ly + 2, 5, 5);
        ctx.fillStyle = '#EA580C';
        ctx.fillRect(lx - 1, ly - 2, 3, 4);
        ctx.fillStyle = '#FEF08A';
        ctx.fillRect(lx, ly - 1, 1, 2);
      }

      // 5. Floating dust motes & warm casino embers
      for (const p of particles) {
        p.x += p.vx + Math.sin(frame * 0.06 + p.phase) * 0.08;
        p.y += p.vy;
        if (p.y < -4) {
          p.y = H + 2;
          p.x = (p.x + 37) % W;
        }
        if (p.x < 0) p.x = W - 1;
        if (p.x >= W) p.x = 0;

        const alpha = 0.45 + 0.45 * Math.sin(frame * 0.14 + p.phase);
        ctx.globalAlpha = alpha;
        ctx.fillStyle = p.color;
        ctx.fillRect(Math.floor(p.x), Math.floor(p.y), p.size, p.size);
      }
      ctx.globalAlpha = 1;
    };

    rafId = window.requestAnimationFrame(draw);
    return () => window.cancelAnimationFrame(rafId);
  }, []);

  return (
    <div
      className="pointer-events-none select-none fixed inset-0 z-0 overflow-hidden"
      aria-hidden="true"
    >
      <canvas
        ref={canvasRef}
        aria-hidden="true"
        className="pointer-events-none h-full w-full object-cover pixelated"
      />
      {/* Readable dark scrim over wallpaper so Lobby text & buttons stay razor-sharp */}
      <div className="pointer-events-none absolute inset-0 bg-[radial-gradient(ellipse_at_center,rgba(12,8,16,0.52)_0%,rgba(8,5,12,0.82)_100%)]" />
    </div>
  );
}
