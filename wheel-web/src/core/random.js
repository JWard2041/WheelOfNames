/**
 * Uniform random integer in [0, n), from the browser's cryptographic generator.
 * Values in the uneven tail of the 32-bit range are redrawn, so no name gets a
 * fractionally better chance than another.
 */
export function randomInt(n, fill = (a) => crypto.getRandomValues(a)) {
  if (!Number.isInteger(n) || n < 1) throw new RangeError('randomInt needs a positive whole number');
  const limit = Math.floor(2 ** 32 / n) * n;
  const buf = new Uint32Array(1);
  do fill(buf);
  while (buf[0] >= limit);
  return buf[0] % n;
}

/** Fisher–Yates. Returns a new array. */
export function shuffled(items, int = randomInt) {
  const out = items.slice();
  for (let i = out.length - 1; i > 0; i--) {
    const j = int(i + 1);
    [out[i], out[j]] = [out[j], out[i]];
  }
  return out;
}
