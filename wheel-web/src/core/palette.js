// Colours taken from the original app's wave background. Every one of them
// carries INK text at 4.5:1 or better.
export const INK = '#0b2c45';
export const PALETTE = ['#49dffa', '#2f9fdb', '#ff5e27', '#ff8b1b', '#ffb52e', '#ffd84e', '#f5e5ae', '#8fe9e0'];
const CONTRAST_ORDER = ['#ffd84e', '#2f9fdb', '#ff8b1b', '#49dffa', '#ff5e27', '#f5e5ae'];

/** Above this many names, colours switch from one-per-slice to wide bands. */
export const BAND_FROM = 25;

function lighten(hex, amount) {
  const n = parseInt(hex.slice(1), 16);
  const mix = (v) => Math.round(v + (255 - v) * amount);
  const rgb = (mix(n >> 16) << 16) | (mix((n >> 8) & 255) << 8) | mix(n & 255);
  return `#${rgb.toString(16).padStart(6, '0')}`;
}

/**
 * One colour per slice. Short lists cycle through contrasting colours. Long
 * lists get wide bands of colour with alternating tints: hundreds of thin
 * cycling slices turn to noise, and at speed they strobe or seem to run
 * backwards because the pattern repeats faster than the screen refreshes.
 */
export function sliceColors(count) {
  if (count < BAND_FROM) {
    const p = CONTRAST_ORDER.length;
    const colors = Array.from({ length: count }, (_, i) => CONTRAST_ORDER[i % p]);
    if (count > p && count % p === 1) colors[count - 1] = CONTRAST_ORDER[2];
    return colors;
  }
  const tints = PALETTE.map((c) => [c, lighten(c, 0.32)]);
  return Array.from({ length: count }, (_, i) => tints[Math.floor((i * PALETTE.length) / count)][i % 2]);
}
