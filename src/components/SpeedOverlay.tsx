import React, { useEffect, useRef } from 'react';

interface SpeedOverlayProps {
  intensity: number; // 0..1 scaled by speed & motionBlur setting
}

/**
 * Lightweight peripheral radial speed-streak overlay.
 * Leaves the central road and twin analog meters 100% crisp & unobstructed.
 */
export const SpeedOverlay: React.FC<SpeedOverlayProps> = ({ intensity }) => {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const intensityRef = useRef(intensity);
  intensityRef.current = intensity;

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const streaks = Array.from({ length: 34 }, (_, i) => ({
      angle: (i / 34) * Math.PI * 2 + Math.random() * 0.14,
      offset: Math.random(),
      len: 0.14 + Math.random() * 0.22,
      speed: 0.8 + Math.random() * 1.4,
      width: 1 + Math.random() * 1.8,
    }));

    let raf = 0;
    let last = performance.now();

    const resize = () => {
      canvas.width = window.innerWidth;
      canvas.height = window.innerHeight;
    };
    resize();
    window.addEventListener('resize', resize);

    const draw = (now: number) => {
      const dt = Math.min(0.05, (now - last) / 1000);
      last = now;
      const a = intensityRef.current;
      ctx.clearRect(0, 0, canvas.width, canvas.height);

      if (a > 0.02) {
        const w = canvas.width;
        const h = canvas.height;
        const cx = w * 0.5;
        const cy = h * 0.44;
        const maxR = Math.hypot(w, h) * 0.62;

        ctx.save();
        // Subtle air-rush edge vignette (paired lightly with GPU filmic vignette)
        const vig = ctx.createRadialGradient(cx, cy, maxR * 0.42, cx, cy, maxR);
        vig.addColorStop(0, 'rgba(0,0,0,0)');
        vig.addColorStop(1, `rgba(10,12,16,${(a * 0.12).toFixed(3)})`);
        ctx.fillStyle = vig;
        ctx.fillRect(0, 0, w, h);

        // Peripheral radial air streaks outside central clear zone
        for (const s of streaks) {
          s.offset = (s.offset + dt * s.speed * (1.2 + a * 2.8)) % 1;
          const rStart = maxR * (0.50 + s.offset * 0.40);
          const rEnd = rStart + maxR * s.len * (0.4 + a * 0.7);
          const cos = Math.cos(s.angle);
          const sin = Math.sin(s.angle);
          const alpha = Math.sin(s.offset * Math.PI) * a * 0.24;
          if (alpha <= 0.01) continue;
          ctx.strokeStyle = `rgba(255,248,236,${alpha.toFixed(3)})`;
          ctx.lineWidth = s.width;
          ctx.beginPath();
          ctx.moveTo(cx + cos * rStart, cy + sin * rStart);
          ctx.lineTo(cx + cos * rEnd, cy + sin * rEnd);
          ctx.stroke();
        }
        ctx.restore();
      }
      raf = requestAnimationFrame(draw);
    };

    raf = requestAnimationFrame(draw);
    return () => {
      cancelAnimationFrame(raf);
      window.removeEventListener('resize', resize);
    };
  }, []);

  return (
    <canvas
      ref={canvasRef}
      className="fixed inset-0 z-[5] pointer-events-none w-full h-full"
      aria-hidden="true"
    />
  );
};
