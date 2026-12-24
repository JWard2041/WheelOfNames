/** Labels smaller than this (CSS px) are left off the wheel; the sign shows the name instead. */
export const MIN_LABEL = 4.5;
/** Line height a label needs, relative to its font size. */
const LEADING = 1.06;

/**
 * Size every label so neighbours never collide. Text runs along the radius,
 * starting at `outer` and heading for the hub, and the slice gets narrower the
 * further in it goes, so a longer name needs a smaller size.
 *
 * @param {{count:number, outer:number, inner:number, widths:number[], cap:number}} o
 *   widths: each name's width at a font size of 1.
 * @returns {{size:number, max:number}[]} max: longest width, in multiples of size,
 *   before the text hits the hub or its neighbours. Longer names must be cut to it.
 */
export function labelSizes({ count, outer, inner, widths, cap }) {
  const angle = Math.min((2 * Math.PI) / count, Math.PI / 3);
  const room = outer - inner;
  const best = widths.map((w) => Math.min(cap, (angle * outer) / (LEADING + angle * w), room / w));
  // One shared size looks calmer than hundreds of slightly different ones, so
  // most names use a common size and only the longest are set smaller.
  const common = [...best].sort((a, b) => a - b)[Math.floor(best.length * 0.12)] ?? cap;
  const floor = common * 0.62;
  return best.map((ideal) => {
    const size = Math.max(floor, Math.min(common, ideal));
    return { size, max: (outer - Math.max(inner, (size * LEADING) / angle)) / size };
  });
}
