import { readFile } from 'node:fs/promises';
import { PAGE, expect, listed, paste, people, setSeconds, spinToWinner, test } from './helpers.js';

test('starts empty, and the sample button puts 300 names on', async ({ app }) => {
  await expect(app.locator('#empty')).toBeVisible();
  await app.click('#empty-sample');
  await expect(app.locator('#empty')).toBeHidden();
  await expect(app.locator('#names-badge')).toHaveText('300');
});

test('names, winners and settings survive a reload', async ({ app }) => {
  await paste(app, people(270));
  await setSeconds(app, 3);
  await app.click('#tab-settings');
  await app.fill('#set-heading', 'Dollar game');
  const winner = await spinToWinner(app);
  await app.click('#winner-remove');
  await app.reload();
  await expect(app.locator('#names-badge')).toHaveText('269');
  await expect(app.locator('#heading')).toHaveText('Dollar game');
  await expect(app.locator('#seconds-out')).toHaveText('3 seconds');
  await app.click('#tab-winners');
  await expect(app.locator('#history .who')).toHaveText([winner]);
});

test('add, find, remove, put back, sort, clear and undo', async ({ app }) => {
  await paste(app, ['Cy', 'ann', 'Bo', ...people(12)]);
  await app.fill('#search', 'ann');
  expect(await listed(app)).toEqual(['ann']);
  await app.getByRole('button', { name: 'Remove ann' }).click();
  await app.fill('#search', '');
  await expect(app.locator('#names-badge')).toHaveText('14');
  await app.getByRole('button', { name: 'Put back ann' }).click();
  await app.click('#sort');
  expect((await listed(app)).slice(0, 3)).toEqual(['ann', 'Bo', 'Cy']);
  await app.click('#shuffle');
  expect((await listed(app)).length).toBe(15);
  await app.click('#clear');
  await expect(app.locator('#empty')).toBeVisible();
  await app.locator('#notice button').click();
  await expect(app.locator('#names-badge')).toHaveText('15');
});

test('repeats are pointed out, and can be cut to one each', async ({ app }) => {
  await paste(app, ['Cami', 'Bo', 'cami', 'Cami']);
  await expect(app.locator('#duplicates')).toContainText('2 repeats');
  await app.locator('#duplicates button').click();
  await expect(app.locator('#names-badge')).toHaveText('2');
  await expect(app.locator('#duplicates')).toBeHidden();
});

test('a CSV file fills the wheel', async ({ app }) => {
  await app.click('#open-paste');
  const csv = `Timestamp,Name,Email\n${people(255).map((n) => `12/24/2026,${n},x@example.com`).join('\n')}`;
  await app.setInputFiles('#paste-file', { name: 'cards.csv', mimeType: 'text/csv', buffer: Buffer.from(csv) });
  await expect(app.locator('#paste-count')).toHaveText('Found 255 names.');
  await app.click('#paste-add');
  await expect(app.locator('#names-badge')).toHaveText('255');
  expect((await listed(app))[0]).toBe('Person 1');
});

test('names containing code are shown as plain text', async ({ app }) => {
  const nasty = '<img src=x onerror="document.title=\'hacked\'">';
  await paste(app, [nasty]);
  await setSeconds(app, 3);
  expect(await spinToWinner(app)).toBe(nasty);
  await expect(app).toHaveTitle('Wheel of Names');
  expect(await app.locator('#winner-name img, #list img').count()).toBe(0);
});

test('winners download as a spreadsheet file with formulas made safe', async ({ app }) => {
  await paste(app, ['=HYPERLINK("x")']);
  await setSeconds(app, 3);
  await spinToWinner(app);
  await app.click('#winner-keep');
  await app.click('#tab-winners');
  const [download] = await Promise.all([app.waitForEvent('download'), app.click('#download')]);
  const text = await readFile(await download.path(), 'utf8');
  expect(text).toMatch(/^\ufeffName,Picked at\r\n"'=HYPERLINK\(""x""\)",/);
});

test('very long names fit the sign and the winner card', async ({ app }) => {
  const long = 'Maximiliana-Alexandrina Featherstonehaugh-Cholmondeley Wolfeschlegelsteinhausen';
  await paste(app, [long]);
  await setSeconds(app, 3);
  const fits = (sel) => app.locator(sel).evaluate((el) => el.scrollWidth <= el.clientWidth + 1 && el.scrollHeight <= innerHeight);
  const sign = await app.evaluate(() => [document.getElementById('current').getBoundingClientRect().right, document.getElementById('sign').getBoundingClientRect().right]);
  expect(sign[0]).toBeLessThanOrEqual(sign[1]);
  await spinToWinner(app);
  expect(await fits('#winner-name')).toBe(true);
  const card = await app.locator('#winner-card').boundingBox();
  expect(card.y).toBeGreaterThanOrEqual(0);
  expect(card.y + card.height).toBeLessThanOrEqual(768);
});

for (const [label, size] of [['phone', [390, 844]], ['small laptop', [1280, 640]], ['1080p', [1920, 1080]], ['4K', [3840, 2160]]]) {
  test(`${label}: everything stays on screen`, async ({ page }) => {
    await page.setViewportSize({ width: size[0], height: size[1] });
    await page.goto(PAGE);
    await page.click('#empty-sample');
    await expect(page.locator('#names-badge')).toHaveText('300');
    const layout = await page.evaluate(() => {
      const box = (id) => document.getElementById(id).getBoundingClientRect();
      const stage = box('stage');
      const inside = (r) => r.left >= stage.left - 1 && r.right <= stage.right + 1 && r.top >= stage.top - 1 && r.bottom <= stage.bottom + 1;
      return {
        overflow: document.documentElement.scrollWidth > innerWidth,
        outside: ['wheel', 'sign', 'heading', 'tally', 'mute', 'present'].filter((id) => !inside(box(id))),
        wheel: box('wheel').width / Math.min(stage.width, stage.height),
      };
    });
    expect(layout.overflow).toBe(false);
    expect(layout.outside).toEqual([]);
    expect(layout.wheel).toBeGreaterThan(0.55);
  });
}

test('F hides the panel for the audience and brings it back', async ({ app }) => {
  await paste(app, people(300));
  await app.locator('h1').click();
  await app.keyboard.press('f');
  await expect(app.locator('#panel')).toBeHidden();
  await app.click('#present');
  await expect(app.locator('#panel')).toBeVisible();
});
