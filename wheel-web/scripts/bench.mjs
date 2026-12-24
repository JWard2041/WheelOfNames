// Measures how smoothly the built page spins with different numbers of names.
// Runs at 1366x768, at full CPU speed and slowed 4x. Takes about a minute.
//   npm run bench
//   npm run bench -- 260 5000     choose your own list sizes
import { chromium } from '@playwright/test';
import { fileURLToPath } from 'node:url';

const page_url = new URL('../WheelOfNames.html', import.meta.url).href;
const asked = process.argv.slice(2).map(Number);
const COUNTS = asked.length ? asked : [10, 300, 1000, 2000];
const SECONDS = 5;

const browser = await chromium.launch();
console.log(`Chromium ${browser.version()}, ${fileURLToPath(page_url)}`);
console.log('names  cpu   fps   frame p95   frame max   script/frame   frames over 34 ms');
for (const slow of [1, 4]) {
  for (const count of COUNTS) {
    const page = await browser.newPage({ viewport: { width: 1366, height: 768 } });
    await page.goto(page_url);
    await page.evaluate(
      ([total, seconds]) => {
        const set = (id, value) => {
          const el = document.getElementById(id);
          el.value = value;
          el.dispatchEvent(new Event('input'));
        };
        set('set-seconds', seconds);
        document.getElementById('empty-paste').click();
        set('paste-text', Array.from({ length: total }, (_, i) => `Person Number${i + 1}`).join('\n'));
        document.getElementById('paste-add').click();
      },
      [count, SECONDS],
    );
    await page.waitForTimeout(400);
    const cdp = await page.context().newCDPSession(page);
    await cdp.send('Performance.enable');
    await cdp.send('Emulation.setCPUThrottlingRate', { rate: slow });
    const script = async () => (await cdp.send('Performance.getMetrics')).metrics.find((m) => m.name === 'ScriptDuration').value;
    const before = await script();
    const gaps = await page.evaluate(
      () =>
        new Promise((resolve) => {
          const out = [];
          let last;
          const disc = document.getElementById('disc');
          const watch = (now) => {
            if (last) out.push(now - last);
            last = now;
            if (document.getElementById('spin').getAttribute('aria-disabled') === 'true' && !document.getElementById('winner').open && out.length < 5000) {
              // The wheel rests for a moment before the winner shows; only count frames where it moved.
              if (watch.angle === disc.style.transform && out.length > 30) return resolve(out);
              watch.angle = disc.style.transform;
            }
            requestAnimationFrame(watch);
          };
          document.getElementById('spin').click();
          requestAnimationFrame(watch);
        }),
    );
    const spent = (await script()) - before;
    const sorted = gaps.toSorted((a, b) => a - b);
    const total = gaps.reduce((a, b) => a + b, 0);
    const cell = (v, w) => String(v).padStart(w);
    console.log(
      `${cell(count, 5)}  ${slow}x  ${cell(((gaps.length / total) * 1000).toFixed(1), 5)}  ${cell(sorted[Math.floor(sorted.length * 0.95)].toFixed(1), 7)} ms  ${cell(sorted.at(-1).toFixed(1), 7)} ms  ${cell(((spent * 1000) / gaps.length).toFixed(2), 9)} ms  ${cell(gaps.filter((g) => g > 34).length, 8)} of ${gaps.length}`,
    );
    await page.close();
  }
}
await browser.close();
