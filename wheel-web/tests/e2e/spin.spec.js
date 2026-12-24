import { expect, listed, paste, people, setSeconds, spinToWinner, test, underPointer } from './helpers.js';

for (const count of [1, 2, 7, 25, 250, 251, 300, 600, 1500]) {
  test(`${count} names: the winner shown is the name under the pointer`, async ({ app }) => {
    await paste(app, people(count));
    await setSeconds(app, 3);
    for (let i = 0; i < 2; i++) {
      const winner = await spinToWinner(app);
      const seen = await underPointer(app);
      expect(winner).toBe(seen.name);
      expect(await app.locator('#current').textContent()).toBe(winner);
      expect(Math.abs(seen.pointer)).toBeLessThan(1);
      expect(Math.abs(seen.gap)).toBeLessThan(0.06);
      await app.click('#winner-keep');
      await expect(app.locator('#winner')).toBeHidden();
    }
  });
}

test('the colours drawn on the wheel line up with the list', async ({ app }) => {
  await paste(app, people(300));
  const bad = await app.evaluate(() => {
    const face = document.getElementById('face');
    const ctx = face.getContext('2d');
    const swatches = [...document.querySelectorAll('#list .swatch')].map((s) => s.style.background.match(/\d+/g).map(Number));
    const r = face.width / 2;
    return swatches.filter((want, i) => {
      const a = ((i + 0.5) / swatches.length) * Math.PI * 2;
      const got = ctx.getImageData(Math.round(r + Math.cos(a) * r * 0.55), Math.round(r + Math.sin(a) * r * 0.55), 1, 1).data;
      return want.some((v, c) => Math.abs(v - got[c]) > 6);
    }).length;
  });
  expect(bad).toBe(0);
});

test('taking winners off, one after another, never picks the same person twice', async ({ app }) => {
  await paste(app, people(260));
  await setSeconds(app, 3);
  const winners = [];
  for (let i = 1; i <= 6; i++) {
    winners.push(await spinToWinner(app));
    await app.click('#winner-remove');
    await expect(app.locator('#names-badge')).toHaveText(String(260 - i));
  }
  expect(new Set(winners).size).toBe(6);
  const left = await listed(app);
  for (const w of winners) expect(left).not.toContain(w);
  await app.click('#tab-winners');
  expect(await app.locator('#history .who').allTextContents()).toEqual(winners.reverse());
  await app.locator('#history button').first().click();
  await expect(app.locator('#names-badge')).toHaveText('255');
});

test('the space bar spins, and pressing it again does not dismiss the winner', async ({ app }) => {
  await paste(app, people(40));
  await setSeconds(app, 3);
  await app.locator('h1').click();
  await spinToWinner(app, () => app.keyboard.press('Space'));
  await app.keyboard.press('Space');
  await app.keyboard.press('Enter');
  await expect(app.locator('#winner')).toBeVisible();
  await app.keyboard.press('Escape');
  await expect(app.locator('#winner')).toBeHidden();
  await expect(app.locator('#names-badge')).toHaveText('40');
});

test('clicking Spin repeatedly runs one spin, and the list is locked meanwhile', async ({ app }) => {
  await paste(app, people(300));
  await setSeconds(app, 3);
  const hub = await app.locator('#spin').boundingBox();
  for (let i = 0; i < 6; i++) await app.mouse.click(hub.x + hub.width / 2, hub.y + hub.height / 2);
  expect(await app.locator('#panel').evaluate((p) => p.inert)).toBe(true);
  await expect(app.locator('#winner')).toBeVisible();
  await app.click('#winner-keep');
  await expect(app.locator('#winners-badge')).toHaveText('1');
  // The browser reports the card closed a moment after it closes, so wait for it.
  await expect(app.locator('#panel')).toHaveJSProperty('inert', false);
});

test('resizing in the middle of a spin still ends on the right name', async ({ app }) => {
  await paste(app, people(300));
  await setSeconds(app, 4);
  const winner = await spinToWinner(app, async () => {
    await app.click('#spin');
    await app.waitForTimeout(700);
    await app.setViewportSize({ width: 1920, height: 1080 });
    await app.waitForTimeout(500);
    await app.setViewportSize({ width: 900, height: 1300 });
  });
  const seen = await underPointer(app);
  expect(Math.round(seen.pointer)).toBe(90);
  expect(Math.abs(seen.gap)).toBeLessThan(0.06);
  expect(seen.name).toBe(winner);
});

test('“always take off” removes the winner when the card closes', async ({ app }) => {
  await paste(app, people(30));
  await app.click('#tab-settings');
  await app.check('input[name=after][value=remove]');
  await setSeconds(app, 3);
  const winner = await spinToWinner(app);
  await app.click('#winner-close');
  await app.click('#tab-names');
  await expect(app.locator('#names-badge')).toHaveText('29');
  expect(await listed(app)).not.toContain(winner);
});

test('reduced motion turns the wheel gently, without confetti', async ({ app }) => {
  await app.emulateMedia({ reducedMotion: 'reduce' });
  await paste(app, people(300));
  await setSeconds(app, 3);
  const winner = await spinToWinner(app);
  expect((await underPointer(app)).name).toBe(winner);
  expect(await app.locator('#confetti').evaluate((c) => c.width)).toBe(300);
});
