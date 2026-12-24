import test from 'node:test';
import assert from 'node:assert/strict';
import { SheetError, fetchNames, parseSource, requestUrl } from '../../src/core/sheet.js';

const EXEC = 'https://script.google.com/macros/s/AKfy_abc-123/exec';
const answer = (body, status = 200) => async () => new Response(typeof body === 'string' ? body : JSON.stringify(body), { status });
const script = parseSource(EXEC);
const failsWith = (promise, pattern) => assert.rejects(promise, (err) => err instanceof SheetError && pattern.test(err.message));

test('links are recognised, with or without https and account paths', () => {
  assert.equal(parseSource(` ${EXEC} `).kind, 'script');
  assert.equal(parseSource('script.google.com/macros/s/abc/exec').kind, 'script');
  assert.equal(parseSource('https://script.google.com/a/macros/school.edu/s/abc/exec?key=pw').kind, 'script');
  const sheet = parseSource('https://docs.google.com/spreadsheets/d/1aB_c-D/edit?usp=sharing#gid=77');
  assert.deepEqual([sheet.kind, sheet.id, sheet.gid], ['sheet', '1aB_c-D', '77']);
  assert.equal(parseSource('https://docs.google.com/spreadsheets/u/0/d/1aB/edit').id, '1aB');
});

test('wrong links say what to do instead', () => {
  const cases = [
    ['', /Paste your Google link/],
    ['https://script.google.com/macros/s/abc/dev', /ending in \/exec/],
    ['https://script.google.com/home/projects/abc/edit', /script editor/],
    ['https://docs.google.com/spreadsheets/d/e/2PACX/pub?output=csv', /Publish to web/],
    ['https://docs.google.com/document/d/abc', /isn’t a Google Sheets/],
    ['https://script.google.com.evil.test/macros/s/abc/exec', /isn’t a Google Sheets/],
    ['http://script.google.com/macros/s/abc/exec', /https/],
    ['javascript:alert(1)', /./],
  ];
  for (const [link, pattern] of cases) assert.throws(() => parseSource(link), (e) => e instanceof SheetError && pattern.test(e.message), link);
});

test('the request matches what the original script expects, and keeps a key', () => {
  assert.equal(requestUrl(script, '2025-01-02'), `${EXEC}?date=2025-01-02`);
  assert.equal(requestUrl(script, null), EXEC);
  assert.equal(requestUrl(parseSource(`${EXEC}?key=pw`), '2025-01-02'), `${EXEC}?key=pw&date=2025-01-02`);
});

test('reads the script’s list, dropping blanks', async () => {
  assert.deepEqual((await fetchNames(script, { fetchImpl: answer(['Ann ', '', null, 'Bo']) })).names, ['Ann', 'Bo']);
  assert.deepEqual((await fetchNames(script, { fetchImpl: answer([]) })).names, []);
});

test('failures are explained and never turned into names', async () => {
  await failsWith(fetchNames(script, { fetchImpl: answer({ error: "Missing 'date' parameter in the request" }) }), /needs a date/);
  await failsWith(fetchNames(script, { fetchImpl: answer({ error: 'boom' }) }), /boom/);
  await failsWith(fetchNames(script, { fetchImpl: answer('<!doctype html><title>Sign in</title>') }), /Who has access/);
  await failsWith(fetchNames(script, { fetchImpl: answer('"text"') }), /list of names/);
  await failsWith(fetchNames(script, { fetchImpl: answer('', 404) }), /can’t find/);
  await failsWith(fetchNames(script, { fetchImpl: answer('', 429) }), /limiting/);
  await failsWith(fetchNames(script, { fetchImpl: answer('', 503) }), /503/);
  await failsWith(fetchNames(script, { fetchImpl: async () => { throw new TypeError('Failed to fetch'); } }), /internet connection/);
  const hang = (_, { signal }) => new Promise((_, no) => signal.addEventListener('abort', () => no(signal.reason)));
  // The timer behind AbortSignal.timeout doesn't keep Node running by itself.
  const alive = setInterval(() => {}, 10);
  await failsWith(fetchNames(script, { fetchImpl: hang, timeoutMs: 20 }), /too long/);
  clearInterval(alive);
});

test('reads a plain sheet link as CSV', async () => {
  const csv = '"Timestamp","Name","Play?"\n"12/24/2026 19:00:00","Lee, Ann","Yes"\n"12/24/2026 19:01:00","Bo","No"\n"12/17/2026 19:01:00","Cy","Yes"\n';
  const source = parseSource('https://docs.google.com/spreadsheets/d/abc/edit#gid=5');
  let asked;
  const result = await fetchNames(source, { date: '2026-12-24', fetchImpl: async (url) => { asked = url; return new Response(csv); } });
  assert.equal(asked, 'https://docs.google.com/spreadsheets/d/abc/gviz/tq?tqx=out:csv&headers=1&gid=5');
  assert.deepEqual(result.names, ['Lee, Ann']);
  await failsWith(fetchNames(source, { fetchImpl: answer('<html>Sign in</html>') }), /private/);
});
