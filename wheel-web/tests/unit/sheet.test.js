import test from 'node:test';
import assert from 'node:assert/strict';
import { SheetError, fetchNames, parseSource, rowsFromGoogleTable, scriptUrl } from '../../src/core/sheet.js';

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
  assert.equal(scriptUrl(script, '2025-01-02'), `${EXEC}?date=2025-01-02`);
  assert.equal(scriptUrl(script, null), EXEC);
  assert.equal(scriptUrl(parseSource(`${EXEC}?key=pw`), '2025-01-02'), `${EXEC}?key=pw&date=2025-01-02`);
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
  await failsWith(fetchNames(script, { fetchImpl: async () => { throw new TypeError('Failed to fetch'); } }), /set to Anyone/);
  const hang = (_, { signal }) => new Promise((_, no) => signal.addEventListener('abort', () => no(signal.reason)));
  // The timer behind AbortSignal.timeout doesn't keep Node running by itself.
  const alive = setInterval(() => {}, 10);
  await failsWith(fetchNames(script, { fetchImpl: hang, timeoutMs: 20 }), /too long/);
  clearInterval(alive);
});

const reply = (cols, rows) => ({ status: 'ok', table: { cols: cols.map((label) => ({ label })), rows: rows.map((r) => ({ c: r.map((v) => (v === null ? null : { v })) })) } });

test('reads a plain sheet link, using exact dates', async () => {
  const source = parseSource('https://docs.google.com/spreadsheets/d/abc/edit#gid=5');
  const data = reply(['Timestamp', 'Name', 'Play?', '', ''], [
    ['Date(2026,11,24,19,0,0)', 'Lee, Ann', 'Yes', null, null],
    ['Date(2026,11,24,19,1,0)', 'Bo', 'No', null, null],
    ['Date(2026,11,17,19,1,0)', 'Cy', 'Yes', null, null],
    [null, null, null, null, null],
  ]);
  let asked;
  const result = await fetchNames(source, { date: '2026-12-24', loadTable: async (urlFor) => { asked = urlFor('cb'); return data; } });
  assert.equal(asked, 'https://docs.google.com/spreadsheets/d/abc/gviz/tq?tqx=out:json;responseHandler:cb&headers=1&gid=5');
  assert.deepEqual(result.names, ['Lee, Ann']);
  assert.deepEqual(result.headers, ['Timestamp', 'Name', 'Play?']);
});

test('a sheet with no header row keeps its first name, and tick boxes count as yes or no', () => {
  assert.deepEqual(rowsFromGoogleTable(reply(['Ann'], [['Bo']]).table), [['Ann'], ['Bo']]);
  assert.deepEqual(rowsFromGoogleTable(reply(['Name', 'Play?'], [['Ann', true], ['Bo', false]]).table), [['Name', 'Play?'], ['Ann', 'true'], ['Bo', 'false']]);
});

test('sheet problems are explained', async () => {
  const source = parseSource('https://docs.google.com/spreadsheets/d/abc/edit');
  const error = (reason) => async () => ({ status: 'error', errors: [{ reason, message: 'Nope' }] });
  await failsWith(fetchNames(source, { loadTable: error('access_denied') }), /private/);
  await failsWith(fetchNames(source, { loadTable: error('invalid_query') }), /Nope/);
  await failsWith(fetchNames(source, { loadTable: async () => { throw new TypeError('x'); } }), /shared with/);
});
