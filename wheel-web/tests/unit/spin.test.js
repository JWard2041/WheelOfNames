import test from 'node:test';
import assert from 'node:assert/strict';
import { angleAt, planSpin, progress, progressRate, sliceAt, slicePosition, speedAt } from '../../src/core/spin.js';
import { randomInt, shuffled } from '../../src/core/random.js';

const COUNTS = [1, 2, 3, 7, 24, 25, 100, 249, 250, 251, 256, 300, 333, 500, 999, 1000, 2000, 5000];

test('the wheel always stops on the chosen name, well inside its slice', () => {
  for (const count of COUNTS) {
    for (let k = 0; k < 400; k++) {
      const winner = Math.floor(Math.random() * count);
      const offset = [0, 1, Math.random()][k % 3];
      const plan = planSpin({ from: Math.random() * 720 - 360, count, winner, seconds: 3 + (k % 28), offset });
      const end = plan.to % 360;
      assert.equal(sliceAt(end, count), winner, `count ${count}, winner ${winner}`);
      const within = slicePosition(end, count) - winner;
      assert.ok(within > 0.17 && within < 0.83, `stopped ${within} into the slice`);
    }
  }
});

test('every one of 300 names can be landed on from every starting name', () => {
  for (let from = 0; from < 300; from += 7) {
    for (let winner = 0; winner < 300; winner++) {
      const plan = planSpin({ from: from * 1.2, count: 300, winner, seconds: 8 });
      assert.equal(sliceAt(angleAt(plan, plan.ms), 300), winner);
    }
  }
});

test('motion never goes backwards or jumps, and eases to a stop', () => {
  let last = 0;
  let lastRate = 0;
  for (let i = 0; i <= 10000; i++) {
    const p = progress(i / 10000);
    const r = progressRate(i / 10000);
    assert.ok(p >= last, 'moved backwards');
    if (i > 0 && i < 10000) assert.ok(Math.abs(r - lastRate) < 0.01, `speed jumped at ${i}`);
    [last, lastRate] = [p, r];
  }
  assert.equal(progress(0), 0);
  assert.equal(progress(1), 1);
  assert.ok(progressRate(0.999) < 0.001, 'still moving at the end');
});

test('reported speed matches the actual change in angle', () => {
  const plan = planSpin({ from: 10, count: 300, winner: 42, seconds: 8 });
  for (let t = 50; t < 7900; t += 50) {
    const measured = ((angleAt(plan, t + 0.5) - angleAt(plan, t - 0.5)) / 1) * 1000;
    assert.ok(Math.abs(measured - speedAt(plan, t)) < 2.5, `at ${t}ms`);
  }
});

test('late or skipped frames cannot change where the wheel stops', () => {
  const plan = planSpin({ from: 0, count: 300, winner: 123, seconds: 5 });
  assert.equal(angleAt(plan, 5000), plan.to);
  assert.equal(angleAt(plan, 60000), plan.to);
  assert.equal(speedAt(plan, 60000), 0);
});

test('spins last as long as asked, and reduced motion gets a single turn', () => {
  assert.equal(planSpin({ from: 0, count: 5, winner: 1, seconds: 12 }).ms, 12000);
  const gentle = planSpin({ from: 0, count: 5, winner: 1, seconds: 8, gentle: true });
  assert.ok(gentle.to - gentle.from < 720);
  const normal = planSpin({ from: 0, count: 5, winner: 1, seconds: 8 });
  assert.ok(normal.to - normal.from >= 6 * 360);
});

test('the draw is even: 600,000 draws over 300 names pass a chi-squared test', () => {
  const n = 300;
  const draws = 600_000;
  const counts = new Array(n).fill(0);
  for (let i = 0; i < draws; i++) counts[randomInt(n)]++;
  const expected = draws / n;
  const chi = counts.reduce((sum, c) => sum + (c - expected) ** 2 / expected, 0);
  // 299 degrees of freedom: mean 299, standard deviation 24.5. Six deviations out is about one in a billion.
  assert.ok(chi < 299 + 6 * 24.5, `chi-squared ${chi.toFixed(1)}`);
  assert.ok(Math.min(...counts) > 0);
});

test('randomInt throws away the uneven tail and rejects bad input', () => {
  const feed = [0xffffffff, 7];
  assert.equal(randomInt(10, (a) => { a[0] = feed.shift(); }), 7);
  assert.equal(feed.length, 0);
  assert.equal(randomInt(1), 0);
  for (const bad of [0, -1, 1.5, NaN]) assert.throws(() => randomInt(bad), RangeError);
});

test('shuffling keeps everyone and leaves the original alone', () => {
  const list = Array.from({ length: 300 }, (_, i) => i);
  const mixed = shuffled(list);
  assert.notDeepEqual(mixed, list);
  assert.deepEqual([...mixed].sort((a, b) => a - b), list);
  assert.equal(list[0], 0);
});
