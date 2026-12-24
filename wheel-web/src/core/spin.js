/**
 * Spin maths. No DOM, no clock: every function is a pure function of its input,
 * so a dropped frame can never change how long a spin lasts or who wins.
 *
 * Angles are degrees, clockwise. `angle` is how far the wheel has turned
 * relative to the pointer. Slice i covers [i, i+1) * 360/count of the wheel's
 * own face, so turning the wheel clockwise walks the pointer back through the
 * slices.
 */

/** Share of the spin spent speeding up. */
const RAMP = 0.08;
/** Slices are landed on away from their edges, so the result is never a photo finish. */
const EDGE = 0.18;
const TURNS_PER_SECOND = 0.75;

const mod = (a, n) => ((a % n) + n) % n;

// Speed rises linearly over RAMP, then falls as (1-x)^2. AREA is the integral of
// that curve, used to scale distance to 1.
const TAIL = 1 - RAMP;
const AREA = RAMP / 2 + TAIL / 3;

/** Fraction of the distance covered after fraction u of the time. */
export function progress(u) {
  if (u <= 0) return 0;
  if (u >= 1) return 1;
  if (u < RAMP) return (u * u) / (2 * RAMP) / AREA;
  const left = (1 - u) / TAIL;
  return 1 - ((TAIL / 3) * left ** 3) / AREA;
}

/** Derivative of progress(). */
export function progressRate(u) {
  if (u <= 0 || u >= 1) return 0;
  if (u < RAMP) return u / RAMP / AREA;
  return ((1 - u) / TAIL) ** 2 / AREA;
}

/** Position under the pointer measured in slices: 3.5 is the middle of slice 3. */
export function slicePosition(angle, count) {
  return (mod(-angle, 360) / 360) * count;
}

/** Index of the slice under the pointer. */
export function sliceAt(angle, count) {
  return Math.min(count - 1, Math.floor(slicePosition(angle, count)));
}

/**
 * Plan a spin that ends with the pointer on slice `winner`.
 * @param {{from:number, count:number, winner:number, seconds:number, gentle?:boolean, offset?:number}} o
 *   offset: where in the slice to stop, 0..1. gentle: one slow turn, for people
 *   who ask their system for less motion.
 */
export function planSpin({ from, count, winner, seconds, gentle = false, offset = Math.random() }) {
  const start = mod(from, 360);
  const within = EDGE + offset * (1 - 2 * EDGE);
  const rest = mod(-((winner + within) * 360) / count, 360);
  const turns = gentle ? 1 : Math.max(2, Math.round(seconds * TURNS_PER_SECOND));
  return { from: start, to: start + turns * 360 + mod(rest - start, 360), ms: seconds * 1000, winner };
}

export function angleAt(plan, elapsedMs) {
  return plan.from + (plan.to - plan.from) * progress(elapsedMs / plan.ms);
}

/** Degrees per second. */
export function speedAt(plan, elapsedMs) {
  return ((plan.to - plan.from) * progressRate(elapsedMs / plan.ms) * 1000) / plan.ms;
}
