import { PALETTE } from '../core/palette.js';

/** Throw confetti for about four seconds. Returns a function that stops it. */
export function throwConfetti(canvas) {
  const ctx = canvas.getContext('2d');
  const w = (canvas.width = innerWidth);
  const h = (canvas.height = innerHeight);
  const pieces = Array.from({ length: 180 }, (_, i) => {
    const left = i % 2 === 0;
    const tilt = (left ? -1 : 1) * (0.25 + Math.random() * 0.9);
    const force = h * (1 + Math.random() * 0.75);
    return {
      x: left ? 0 : w,
      y: h * 0.86,
      vx: -Math.sin(tilt) * force * 0.62,
      vy: -Math.cos(tilt) * force,
      spin: (Math.random() - 0.5) * 12,
      size: 7 + Math.random() * 9,
      phase: Math.random() * 6,
      color: PALETTE[i % PALETTE.length],
    };
  });
  let running = true;
  let start;
  let last;
  const frame = (now) => {
    start ??= now;
    const dt = Math.min(0.05, (now - (last ?? now)) / 1000);
    last = now;
    ctx.clearRect(0, 0, w, h);
    const t = (now - start) / 1000;
    if (!running || t > 4.2) return;
    ctx.globalAlpha = Math.min(1, (4.2 - t) / 0.8);
    for (const p of pieces) {
      p.vx *= 1 - 1.1 * dt;
      p.vy = p.vy * (1 - 1.1 * dt) + h * 1.5 * dt;
      p.x += p.vx * dt;
      p.y += p.vy * dt;
      ctx.save();
      ctx.translate(p.x, p.y);
      ctx.rotate(p.phase + p.spin * t);
      ctx.scale(1, Math.cos(p.phase + t * 9));
      ctx.fillStyle = p.color;
      ctx.fillRect(-p.size / 2, -p.size / 3, p.size, p.size * 0.66);
      ctx.restore();
    }
    requestAnimationFrame(frame);
  };
  requestAnimationFrame(frame);
  return () => { running = false; };
}
