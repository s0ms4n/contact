import { useEffect, useRef } from 'react';
import { useLocation } from 'react-router';
import { useSettings } from '../lib/store';

/** Cheap smooth "noise": layered sines. Good enough for a drifting flow field and has no dependencies. */
const field = (x: number, y: number, t: number) =>
  Math.sin(x * 1.7 + t) + Math.cos(y * 1.3 - t * 0.8) + Math.sin((x + y) * 0.9 + t * 0.5) * 0.7;

/** Animated flow-field background. Pauses when the tab is hidden; off with the setting or reduced motion. */
export function FlowField() {
  // the table has its own plain background; the moving one would only distract there
  const on = useSettings((s) => s.background) && useLocation().pathname !== '/table';
  const canvas = useRef<HTMLCanvasElement>(null);

  useEffect(() => {
    const c = canvas.current;
    const ctx = c?.getContext('2d');
    if (!c || !ctx) return;
    const reduced = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    let w = 0;
    let h = 0;
    let pts: { x: number; y: number; life: number }[] = [];
    const resize = () => {
      w = c.width = Math.ceil(window.innerWidth / 2);
      h = c.height = Math.ceil(window.innerHeight / 2);
      const n = Math.min(420, Math.floor((w * h) / 900));
      pts = Array.from({ length: n }, () => ({
        x: Math.random() * w,
        y: Math.random() * h,
        life: Math.random() * 200,
      }));
      ctx.fillStyle = '#0a0a14';
      ctx.fillRect(0, 0, w, h);
    };
    resize();
    window.addEventListener('resize', resize);

    let t = 0;
    let frame = 0;
    let last = 0;
    const draw = (now: number) => {
      frame = requestAnimationFrame(draw);
      if (document.hidden || now - last < 33) return; // ~30 fps is plenty for a background
      last = now;
      t += 0.004;
      ctx.fillStyle = 'rgba(10,10,20,0.07)';
      ctx.fillRect(0, 0, w, h);
      ctx.lineWidth = 1;
      for (const p of pts) {
        const a = field(p.x * 0.006, p.y * 0.006, t) * 1.6;
        const nx = p.x + Math.cos(a) * 1.3;
        const ny = p.y + Math.sin(a) * 1.3;
        const hue = 250 + (Math.sin(a) * 0.5 + 0.5) * 100; // violet to cyan
        ctx.strokeStyle = `hsla(${hue},85%,62%,0.35)`;
        ctx.beginPath();
        ctx.moveTo(p.x, p.y);
        ctx.lineTo(nx, ny);
        ctx.stroke();
        p.x = nx;
        p.y = ny;
        if (--p.life < 0 || nx < 0 || ny < 0 || nx > w || ny > h) {
          p.x = Math.random() * w;
          p.y = Math.random() * h;
          p.life = 120 + Math.random() * 200;
        }
      }
    };
    if (on) {
      if (reduced)
        for (let i = 0; i < 200; i++) draw(i * 40); // a static picture instead of motion
      else frame = requestAnimationFrame(draw);
    }
    return () => {
      cancelAnimationFrame(frame);
      window.removeEventListener('resize', resize);
    };
  }, [on]);

  if (!on) return null;
  return (
    <canvas
      ref={canvas}
      aria-hidden
      className="pointer-events-none fixed inset-0 -z-10 h-full w-full opacity-60"
    />
  );
}
