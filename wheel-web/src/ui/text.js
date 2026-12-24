export const LABEL_FONT = '"Barlow Condensed", "Arial Narrow", sans-serif';

const ctx = document.createElement('canvas').getContext('2d');
const cache = new Map();

/** Width of text at a font size of 1px. */
export function unitWidth(text) {
  let width = cache.get(text);
  if (width === undefined) {
    ctx.font = `600 100px ${LABEL_FONT}`;
    width = ctx.measureText(text).width / 100;
    if (cache.size > 20000) cache.clear();
    cache.set(text, width);
  }
  return width;
}

/** Cut text with an ellipsis so it fits in maxUnits (width at 1px). */
export function shorten(text, maxUnits) {
  if (unitWidth(text) <= maxUnits) return text;
  const chars = Array.from(text);
  let low = 0;
  let high = chars.length;
  while (low < high) {
    const mid = (low + high + 1) >> 1;
    if (unitWidth(`${chars.slice(0, mid).join('').trimEnd()}…`) <= maxUnits) low = mid;
    else high = mid - 1;
  }
  return `${chars.slice(0, low).join('').trimEnd()}…`;
}

/** Load the font files these characters need, then forget widths measured with a fallback. */
export async function loadFontsFor(text) {
  const font = '600 20px "Barlow Condensed"';
  if (document.fonts.check(font, text)) return;
  await document.fonts.load(font, text).catch(() => {});
  cache.clear();
}
