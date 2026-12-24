import { test as base, expect } from '@playwright/test';
import { createServer } from 'node:http';

export { expect };
export const PAGE = new URL('../../WheelOfNames.html', import.meta.url).href;
export const people = (n, prefix = 'Person') => Array.from({ length: n }, (_, i) => `${prefix} ${i + 1}`);

const listen = (handler) =>
  new Promise((resolve) => {
    const server = createServer(handler).listen(0, '127.0.0.1', () => resolve({ server, origin: `http://127.0.0.1:${server.address().port}` }));
  });

/**
 * A stand-in for an Apps Script web app. Like the real one, /exec answers with a
 * redirect to a different origin, and only the CORS header lets a page read it.
 */
async function fakeGoogle() {
  const google = { names: [], reply: null, delay: 0, dates: [], down: false };
  const content = await listen(async (req, res) => {
    await new Promise((r) => setTimeout(r, google.delay));
    res.writeHead(200, { 'access-control-allow-origin': '*', 'content-type': 'text/plain' });
    res.end(typeof google.reply === 'string' ? google.reply : JSON.stringify(google.reply ?? google.names));
  });
  const script = await listen((req, res) => {
    if (google.down) return req.socket.destroy();
    google.dates.push(new URL(req.url, 'http://x').searchParams.get('date'));
    res.writeHead(302, { 'access-control-allow-origin': '*', location: `${content.origin}/macros/echo` });
    res.end();
  });
  google.link = `${script.origin}/macros/s/test/exec`;
  google.close = () => [content, script].forEach(({ server }) => { server.closeAllConnections(); server.close(); });
  return google;
}

export const test = base.extend({
  google: async ({}, use) => {
    const google = await fakeGoogle();
    await use(google);
    google.close();
  },
  /** The built page, opened from disk the way a double-click opens it. Any error on it fails the test. */
  app: async ({ page }, use) => {
    const errors = [];
    page.on('pageerror', (e) => errors.push(e.message));
    page.on('console', (m) => m.type() === 'error' && !/ERR_|Failed to load resource/.test(m.text()) && errors.push(m.text()));
    await page.goto(PAGE);
    await use(page);
    expect(errors, 'errors on the page').toEqual([]);
  },
});

export async function paste(page, names) {
  await page.click('#open-paste');
  // Set directly: Playwright's fill() types line by line and takes 10 s for 2,000 names. A real paste takes 50 ms.
  await page.evaluate((text) => {
    const box = document.getElementById('paste-text');
    box.value = text;
    box.dispatchEvent(new Event('input'));
  }, names.join('\n'));
  await page.click('#paste-add');
  await expect(page.locator('#names-badge')).toHaveText(names.length.toLocaleString());
}

export async function connect(page, google) {
  await page.fill('#link', google.link);
  await page.click('#load');
}

export async function setSeconds(page, seconds) {
  await page.evaluate((s) => {
    const input = document.getElementById('set-seconds');
    input.value = s;
    input.dispatchEvent(new Event('input'));
  }, seconds);
}

/** Names on the wheel, in order, as listed in the panel. */
export const listed = (page) => page.locator('#list li:not(.off):not(.group) .who').allTextContents();

/**
 * Who the pointer is really on, worked out from the picture on screen and not
 * from anything the app says: the wheel's rendered rotation, the pointer's
 * position, and the order of the list.
 */
export async function underPointer(page) {
  const names = await listed(page);
  const where = await page.evaluate(() => {
    const m = new DOMMatrix(getComputedStyle(document.getElementById('disc')).transform);
    const turned = (Math.atan2(m.b, m.a) * 180) / Math.PI;
    const wheel = document.getElementById('wheel').getBoundingClientRect();
    const sign = document.getElementById('sign').getBoundingClientRect();
    const below = sign.top > wheel.top + wheel.height * 0.75;
    // Where the tip of the sign touches, as an angle clockwise from 3 o'clock.
    const tip = below ? [sign.left + sign.width / 2, sign.top] : [sign.left, sign.top + sign.height / 2];
    const pointer = (Math.atan2(tip[1] - (wheel.top + wheel.height / 2), tip[0] - (wheel.left + wheel.width / 2)) * 180) / Math.PI;
    // How far the tip is from the rim, as a share of the radius. It should just overlap it.
    const gap = Math.hypot(tip[0] - (wheel.left + wheel.width / 2), tip[1] - (wheel.top + wheel.height / 2)) / (wheel.width / 2) - 1;
    return { turned, pointer, gap };
  });
  const face = (((where.pointer - where.turned) % 360) + 360) % 360;
  return { name: names[Math.floor((face / 360) * names.length)], face, ...where, names };
}

export async function spinToWinner(page, start = () => page.click('#spin')) {
  await start();
  await expect(page.locator('#winner')).toBeVisible({ timeout: 45_000 });
  return page.locator('#winner-name').textContent();
}
