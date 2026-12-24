import { expect, paste, people, setSeconds, test } from './helpers.js';

/**
 * Spin once and record, for each frame, how long the app's own code ran and how
 * far the wheel moved. Paint time depends on the machine's graphics, so it is
 * reported by `npm run bench` and only loosely checked here.
 */
async function record(page, count) {
  await paste(page, people(count));
  await setSeconds(page, 4);
  await page.waitForTimeout(300);
  return page.evaluate(
    () =>
      new Promise((resolve) => {
        const frames = [];
        const real = window.requestAnimationFrame.bind(window);
        const disc = document.getElementById('disc');
        let last;
        const angle = () => Number(disc.style.transform.match(/-?[\d.]+(?=deg)/)[0]);
        let from = angle();
        window.requestAnimationFrame = (callback) =>
          real((now) => {
            const start = performance.now();
            callback(now);
            const work = performance.now() - start;
            const to = angle();
            frames.push({ gap: last ? now - last : 0, work, moved: (((to - from) % 360) + 360) % 360 });
            [last, from] = [now, to];
          });
        const longTasks = [];
        new PerformanceObserver((list) => longTasks.push(...list.getEntries().map((e) => e.duration))).observe({ entryTypes: ['longtask'] });
        document.getElementById('spin').click();
        const poll = setInterval(() => {
          if (!document.getElementById('winner-name').textContent) return;
          clearInterval(poll);
          window.requestAnimationFrame = real;
          resolve({ frames, longTasks });
        }, 100);
      }),
  );
}

const at = (list, q) => list.toSorted((a, b) => a - b)[Math.floor((list.length - 1) * q)];

const typical = {};
for (const count of [10, 260, 300, 500, 1000, 2000]) {
  test(`${count} names: each frame takes a sliver of the 16.7 ms budget`, async ({ app }) => {
    const { frames } = await record(app, count);
    // Confetti starts after the wheel stops; only look at frames where it turned.
    const spin = frames.filter((f) => f.moved > 0);
    const work = spin.map((f) => f.work);
    typical[count] = at(work, 0.5);
    expect(spin.length).toBeGreaterThan(60);
    expect(at(work, 0.95)).toBeLessThan(4);
    expect(at(spin.map((f) => f.gap), 0.95)).toBeLessThan(70);
    // Never visibly backwards: a forward step past half a turn would look like one.
    expect(Math.max(...spin.map((f) => f.moved))).toBeLessThan(180);
  });
}

test('2,000 names cost no more per frame than 10', () => {
  test.skip(!typical[10] || !typical[2000], 'needs the tests above');
  expect(typical[2000]).toBeLessThan(typical[10] + 1);
});
