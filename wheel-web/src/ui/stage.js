import { INK } from '../core/palette.js';
import { MIN_LABEL, labelSizes } from '../core/labels.js';
import { angleAt, sliceAt, slicePosition, speedAt } from '../core/spin.js';
import { LABEL_FONT, shorten, unitWidth } from './text.js';

const TAU = Math.PI * 2;
const MAX_CANVAS = 2600;
const SMEAR_SIZE = 720;
const SMEAR_DEGREES = 11;

const clamp01 = (x) => Math.max(0, Math.min(1, x));
const smoothstep = (from, to, x) => {
  const t = clamp01((x - from) / (to - from));
  return t * t * (3 - 2 * t);
};

/** Make the reel settle on each name and step briskly to the next, like a real one. */
const detent = (position) => {
  const middle = Math.floor(position) + 0.5;
  return middle + 4 * (position - middle) ** 3;
};

/**
 * The wheel, its pointer sign and the reel of upcoming names.
 *
 * The wheel face is painted once, whenever the names or size change. Spinning
 * only turns that finished picture with a CSS transform, so a frame costs the
 * same for 10 names as for 2,000.
 */
export class Stage {
  names = [];
  colors = [];
  angle = 0;
  spinning = false;

  #el = (id) => document.getElementById(id);
  #floor = this.#el('floor');
  #disc = this.#el('disc');
  #face = this.#el('face');
  #smear = this.#el('smear');
  #reel = this.#el('reel');
  #rows = this.#el('rows');
  #sign = this.#el('sign');
  #current = this.#el('current');
  #box = { d: 0 };
  #repaintQueued = false;
  #stretched = false;
  #shown = -1;
  #shownAt = 0;
  #kick = 0;

  constructor() {
    new ResizeObserver(() => this.#queueRepaint()).observe(this.#floor);
    matchMedia(`(resolution: ${devicePixelRatio}dppx)`).addEventListener('change', () => this.#queueRepaint());
  }

  setNames(names, colors) {
    this.names = names;
    this.colors = colors;
    // Rest on the middle of a slice, not on a line between two names.
    if (names.length) this.angle = (-(sliceAt(this.angle, names.length) + 0.5) * 360) / names.length;
    this.repaint();
  }

  #queueRepaint() {
    if (this.#repaintQueued) return;
    this.#repaintQueued = true;
    requestAnimationFrame(() => {
      this.#repaintQueued = false;
      // Mid-spin the finished picture is just stretched; it is redrawn sharp when the wheel stops.
      if (this.spinning) {
        this.#measure();
        this.#stretched = true;
      } else this.repaint();
    });
  }

  #measure() {
    const style = getComputedStyle(this.#floor);
    const d = this.#disc.offsetWidth;
    const reel = this.#reel.getBoundingClientRect();
    const signHeight = this.#sign.offsetHeight;
    const upright = Number(style.getPropertyValue('--pointer')) === 90;
    this.#box = {
      d,
      pointer: upright ? 90 : 0,
      reelWidth: reel.width,
      reelHeight: reel.height,
      signHeight,
      signRoom: upright ? reel.width - 40 : this.#sign.offsetWidth - signHeight * 0.58 - 8,
      signSize: upright ? (signHeight - 18) * 0.66 : signHeight * 0.64,
      // How far the reel may reach left, over the wheel's curve.
      reach: upright ? 0 : Math.round(d * 0.2),
    };
    const { reach } = this.#box;
    const scale = Math.min(2, Math.max(1, devicePixelRatio));
    const w = Math.round((reel.width + reach) * scale);
    const h = Math.round(reel.height * scale);
    if (this.#rows.width !== w || this.#rows.height !== h) {
      this.#rows.width = w;
      this.#rows.height = h;
      this.#rows.style.width = `${reel.width + reach}px`;
    }
    this.#box.scale = scale;
  }

  repaint() {
    this.#stretched = false;
    this.#measure();
    if (!this.#box.d || !this.names.length) return;
    this.#paintFace();
    this.#shown = -1;
    this.show(this.angle, 0, performance.now());
  }

  #paintFace() {
    const { d } = this.#box;
    // Painted at twice the size it is shown, so turning it doesn't soften the text.
    const px = Math.min(MAX_CANVAS, Math.round(d * Math.max(2, devicePixelRatio)));
    const canvas = this.#face;
    canvas.width = px;
    canvas.height = px;
    const ctx = canvas.getContext('2d');
    const count = this.names.length;
    const step = TAU / count;
    const r = d / 2;
    const rim = Math.max(3, d * 0.009);
    const edge = r - rim;
    ctx.scale(px / d, px / d);
    ctx.translate(r, r);

    ctx.fillStyle = '#fff';
    ctx.beginPath();
    ctx.arc(0, 0, r - 0.5, 0, TAU);
    ctx.fill();

    // Each slice runs slightly under the next one, so no background shows through the seams.
    const overlap = count > 1 ? Math.min(step * 0.5, 0.8 / edge) : 0;
    for (let i = 0; i < count; i++) {
      ctx.fillStyle = this.colors[i];
      ctx.beginPath();
      ctx.moveTo(0, 0);
      ctx.arc(0, 0, edge, i * step, (i + 1) * step + (i < count - 1 ? overlap : 0));
      ctx.fill();
    }
    if (count > 1 && count < 25) {
      ctx.strokeStyle = '#fff';
      ctx.lineWidth = Math.max(1.5, d * 0.003);
      ctx.beginPath();
      for (let i = 0; i < count; i++) {
        ctx.moveTo(0, 0);
        ctx.lineTo(edge * Math.cos(i * step), edge * Math.sin(i * step));
      }
      ctx.stroke();
    }

    // Taken before the names go on: smeared text only adds a grubby ring.
    this.#paintSmear();

    const outer = edge - d * 0.014;
    const inner = d * 0.112;
    const sizes = labelSizes({ count, outer, inner, widths: this.names.map(unitWidth), cap: d * 0.068 });
    this.labelled = sizes.some(({ size }) => size >= MIN_LABEL);
    if (!this.labelled) return;
    ctx.fillStyle = INK;
    ctx.textAlign = 'right';
    ctx.textBaseline = 'alphabetic';
    sizes.forEach(({ size, max }, i) => {
      ctx.save();
      ctx.rotate((i + 0.5) * step);
      ctx.font = `600 ${size}px ${LABEL_FONT}`;
      ctx.fillText(shorten(this.names[i], max + 0.01), outer, size * 0.34);
      ctx.restore();
    });
  }

  /** A turned-and-averaged copy of the colours, faded in at speed as motion blur. */
  #paintSmear() {
    const canvas = this.#smear;
    canvas.width = SMEAR_SIZE;
    canvas.height = SMEAR_SIZE;
    const ctx = canvas.getContext('2d');
    const steps = 14;
    ctx.translate(SMEAR_SIZE / 2, SMEAR_SIZE / 2);
    for (let k = 0; k < steps; k++) {
      ctx.save();
      ctx.globalAlpha = 1 / (k + 1);
      ctx.rotate(((k / (steps - 1) - 0.5) * SMEAR_DEGREES * Math.PI) / 180);
      ctx.drawImage(this.#face, -SMEAR_SIZE / 2, -SMEAR_SIZE / 2, SMEAR_SIZE, SMEAR_SIZE);
      ctx.restore();
    }
  }

  /** Put one frame on screen. speed is in degrees per second. */
  show(angle, speed, now) {
    this.angle = angle;
    const { pointer } = this.#box;
    const count = this.names.length;
    const perSecond = (speed / 360) * count;
    this.#disc.style.transform = `rotate(${(angle % 360) + pointer}deg)`;
    // Only one of the two pictures is on screen except during a short crossfade.
    // Without a graphics card, painting both is what costs frames.
    const blur = smoothstep(230, 400, speed);
    this.#smear.style.opacity = blur.toFixed(3);
    this.#smear.style.visibility = blur > 0 ? 'visible' : 'hidden';
    this.#face.style.visibility = blur < 1 ? 'visible' : 'hidden';

    const index = sliceAt(angle, count);
    if (index !== this.#shown) {
      if (this.#shown >= 0 && this.spinning) this.#kick = 1;
      // Past about 12 names a second nobody can read them, so stop trying.
      if (perSecond < 12 || now - this.#shownAt > 80 || this.#shown < 0) {
        this.#shown = index;
        this.#shownAt = now;
        const name = this.names[index];
        this.#current.textContent = name;
        this.#current.style.fontSize = `${Math.min(this.#box.signSize, this.#box.signRoom / unitWidth(name)).toFixed(2)}px`;
      }
    }
    this.#current.style.opacity = (1 - 0.72 * smoothstep(10, 36, perSecond)).toFixed(2);
    this.#kick *= 0.8;
    const nudge = this.#kick < 0.02 ? 0 : this.#kick * this.#box.signHeight * 0.05;
    this.#sign.style.transform = pointer ? `translateY(${nudge.toFixed(2)}px)` : `translateX(${nudge.toFixed(2)}px)`;
    if (!pointer) this.#paintRows(detent(slicePosition(angle, count)), perSecond);
  }

  /** Names just above and below the pointer, following the wheel's curve. */
  #paintRows(position, perSecond) {
    const { d, reach, reelWidth, reelHeight, signHeight, scale } = this.#box;
    const ctx = this.#rows.getContext('2d');
    const count = this.names.length;
    ctx.setTransform(scale, 0, 0, scale, 0, 0);
    ctx.clearRect(0, 0, reelWidth + reach, reelHeight);
    if (count < 3) return;
    const middle = reelHeight / 2;
    const row = Math.max(30, Math.min(64, signHeight * 0.5));
    const lift = (signHeight - row) / 2;
    const span = Math.min(Math.ceil((middle - lift) / row) + 1, Math.floor((count - 1) / 2));
    const radius = d / 2;
    const size = row * 0.56;
    const ink = 1 - smoothstep(14, 45, perSecond);
    ctx.font = `600 ${size}px ${LABEL_FONT}`;
    ctx.textBaseline = 'alphabetic';
    const base = Math.floor(position);
    for (let k = -span; k <= span; k++) {
      const offset = base + k + 0.5 - position;
      const y = middle + offset * row + Math.max(-1, Math.min(1, offset)) * lift;
      const away = Math.abs(y - middle);
      const fade = clamp01((middle - away) / (middle * 0.55));
      if (fade <= 0) continue;
      const i = (((base + k) % count) + count) % count;
      const x = reach - (radius - Math.sqrt(Math.max(0, radius * radius - away * away))) + d * 0.022;
      const width = Math.min(reelWidth * 0.94, 560) + reach - x;
      ctx.globalAlpha = fade;
      ctx.fillStyle = this.colors[i];
      ctx.fillRect(x, y - row / 2 + 1.5, width, row - 3);
      if (ink > 0.02) {
        ctx.globalAlpha = fade * ink;
        ctx.fillStyle = INK;
        ctx.fillText(shorten(this.names[i], (width - size * 0.9) / size), x + size * 0.45, y + size * 0.34);
      }
    }
    ctx.globalAlpha = 1;
  }

  /**
   * Run a planned spin. Position comes from the clock, not from counting
   * frames, so slow machines drop frames instead of slowing the wheel.
   * @param {(speed:number) => void} onTick called when a new name reaches the pointer
   * @returns {Promise<void>} resolves when the wheel has stopped
   */
  spin(plan, onTick) {
    this.spinning = true;
    return new Promise((resolve) => {
      let start;
      let last = sliceAt(plan.from, this.names.length);
      const frame = (now) => {
        start ??= now;
        const t = now - start;
        const done = t >= plan.ms;
        const speed = done ? 0 : speedAt(plan, t);
        this.show(done ? plan.to % 360 : angleAt(plan, t), speed, now);
        const index = sliceAt(this.angle, this.names.length);
        if (index !== last) onTick(speed);
        last = index;
        if (!done) return requestAnimationFrame(frame);
        this.spinning = false;
        if (this.#stretched) this.repaint();
        resolve();
      };
      requestAnimationFrame(frame);
    });
  }
}
