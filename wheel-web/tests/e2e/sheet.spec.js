import { connect, expect, listed, paste, people, setSeconds, spinToWinner, test } from './helpers.js';

const localDate = (page) => page.evaluate(() => {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
});

test('pulls 312 names for today from the sheet', async ({ app, google }) => {
  google.names = people(312);
  await connect(app, google);
  await expect(app.locator('#tally')).toHaveText('312 names on the wheel');
  await expect(app.locator('#sheet-status')).toContainText('312 names for');
  expect(google.dates).toEqual([await localDate(app)]);
  expect(await listed(app)).toEqual(google.names);
});

test('another date replaces the sheet names and keeps typed ones', async ({ app, google }) => {
  google.names = people(5);
  await connect(app, google);
  await app.fill('#add', 'Walk-in');
  await app.keyboard.press('Enter');
  await expect(app.locator('#names-badge')).toHaveText('6');
  google.names = ['New Person'];
  await app.fill('#date', '2026-01-08');
  await expect(app.locator('#sheet-status')).toContainText('Choose Get names to change the date');
  await app.click('#load');
  await expect(app.locator('#names-badge')).toHaveText('2');
  expect(await listed(app)).toEqual(['Walk-in', 'New Person']);
  expect(google.dates[1]).toBe('2026-01-08');
});

test('“All dates” sends no date', async ({ app, google }) => {
  google.names = people(3);
  await app.check('#all-dates');
  await connect(app, google);
  await expect(app.locator('#names-badge')).toHaveText('3');
  expect(google.dates).toEqual([null]);
});

test('checks for new names by itself, without bringing winners back', async ({ page, google }) => {
  await page.clock.install();
  await page.goto(new URL('../../WheelOfNames.html', import.meta.url).href);
  google.names = people(260);
  await page.fill('#link', google.link);
  await page.check('#auto-check');
  await expect(page.locator('#names-badge')).toHaveText('260');
  await page.locator('#list button', { hasText: 'Remove' }).first().click();
  await expect(page.locator('#names-badge')).toHaveText('259');
  google.names = [...people(260), 'Late Arrival'];
  await page.clock.runFor(31_000);
  await expect(page.locator('#names-badge')).toHaveText('260');
  const names = await listed(page);
  expect(names.at(-1)).toBe('Late Arrival');
  expect(names).not.toContain('Person 1');
  await expect(page.locator('#sheet-status')).toContainText('1 new.');

  google.down = true;
  await page.clock.runFor(31_000);
  await expect(page.locator('#sheet-status')).toContainText('The last check failed');
  await expect(page.locator('#names-badge')).toHaveText('260');
});

test('names that arrive during a spin wait until the winner card closes', async ({ app, google }) => {
  google.names = people(250);
  await connect(app, google);
  await expect(app.locator('#names-badge')).toHaveText('250');
  await setSeconds(app, 3);
  google.names = [...people(250), 'Late Arrival'];
  google.delay = 1500;
  await app.click('#load');
  const winner = await spinToWinner(app);
  await expect(app.locator('#names-badge')).toHaveText('250');
  await app.click('#winner-remove');
  await expect(app.locator('#names-badge')).toHaveText('250');
  const names = await listed(app);
  expect(names).toContain('Late Arrival');
  expect(names).not.toContain(winner);
});

test('problems are explained and leave the wheel as it was', async ({ app, google }) => {
  await paste(app, people(10));
  const status = app.locator('#sheet-status');
  await app.click('#load');
  await expect(status).toHaveText('Paste your Google link first.');
  await app.fill('#link', 'https://example.com/x');
  await app.click('#load');
  await expect(status).toContainText('isn’t a Google Sheets or Apps Script link');
  google.reply = { error: 'There is no tab called "X" in the spreadsheet.' };
  await connect(app, google);
  await expect(status).toContainText('no tab called "X"');
  google.reply = '<html>Sign in</html>';
  await app.click('#load');
  await expect(status).toContainText('Who has access');
  google.down = true;
  await app.click('#load');
  await expect(status).toContainText('Google didn’t let this page read the script');
  await expect(app.locator('#names-badge')).toHaveText('10');
  await expect(app.locator('#load')).toBeEnabled();
});

test('a date with no responses says so and empties the wheel instead of crashing', async ({ app, google }) => {
  google.names = [];
  await connect(app, google);
  await expect(app.locator('#sheet-status')).toContainText('no names for');
  await expect(app.locator('#empty')).toBeVisible();
  await app.keyboard.press('Space');
  await expect(app.locator('#winner')).toBeHidden();
});

test('a plain sheet link works, with a choice of columns', async ({ app }) => {
  const rows = people(280).map((n, i) => ({ c: [{ v: `Date(2026,11,24,19,${i % 60},0)` }, { v: n }, { v: i % 4 ? 'Yes' : 'No' }] }));
  await app.route('https://docs.google.com/**', (route) => {
    const callback = route.request().url().match(/responseHandler:(\w+)/)[1];
    const table = { cols: [{ label: 'Timestamp' }, { label: 'Name' }, { label: 'Play?' }], rows };
    route.fulfill({ contentType: 'application/javascript', body: `/*O_o*/\n${callback}(${JSON.stringify({ status: 'ok', table })});` });
  });
  await app.fill('#link', 'https://docs.google.com/spreadsheets/d/abc123/edit#gid=0');
  await app.fill('#date', '2026-12-24');
  await app.click('#load');
  await expect(app.locator('#names-badge')).toHaveText('210');
  await app.selectOption('#col-eligible', { label: 'No filter' });
  await expect(app.locator('#names-badge')).toHaveText('280');
});

test('a private sheet, which Google answers with a sign-in page, is explained', async ({ app }) => {
  await app.route('https://docs.google.com/**', (route) => route.fulfill({ status: 401, contentType: 'text/html', body: '<html>Sign in</html>' }));
  await app.fill('#link', 'https://docs.google.com/spreadsheets/d/abc123/edit');
  await app.click('#load');
  await expect(app.locator('#sheet-status')).toContainText('shared with “Anyone with the link”');
});

test('the page refuses to send anything to a site other than Google', async ({ page }) => {
  await page.goto(new URL('../../WheelOfNames.html', import.meta.url).href);
  await page.route('https://example.com/**', (route) => route.fulfill({ headers: { 'access-control-allow-origin': '*' }, body: 'ok' }));
  const result = await page.evaluate(() => fetch('https://example.com/collect').then(() => 'sent', () => 'blocked'));
  expect(result).toBe('blocked');
});
