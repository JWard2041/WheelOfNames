import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import vm from 'node:vm';

const code = readFileSync(new URL('../../google-apps-script/Code.gs', import.meta.url), 'utf8');

/** Run Code.gs against stand-ins for the Google services it uses. */
function run(rows, parameter, { settings = '', timeZone = 'America/New_York', tab = 'Form Responses 1' } = {}) {
  const context = vm.createContext({
    SpreadsheetApp: {
      getActiveSpreadsheet: () => ({
        getSpreadsheetTimeZone: () => timeZone,
        getSheetByName: (name) => (name === tab ? { getDataRange: () => ({ getValues: () => rows }) } : null),
      }),
    },
    Utilities: {
      formatDate: (d, tz) => new Intl.DateTimeFormat('en-CA', { timeZone: tz, year: 'numeric', month: '2-digit', day: '2-digit' }).format(d),
    },
    ContentService: { MimeType: { JSON: 'json' }, createTextOutput: (text) => ({ text, setMimeType() { return this; } }) },
    Date, // so that instanceof works on the dates made out here
  });
  vm.runInContext(`${code}\n${settings}`, context);
  context.event = parameter && { parameter };
  return JSON.parse(vm.runInContext('doGet(event)', context).text);
}

const HEADER = ['Timestamp', 'Name', 'Play?', 'Phone'];
const ROWS = [
  HEADER,
  // 7:30 pm in Knoxville on the 24th is already the 25th in UTC.
  [new Date('2026-12-25T00:30:00Z'), 'Ann Lee', 'Yes', '555-0100'],
  [new Date('2026-12-25T00:31:00Z'), ' Bo Diaz ', 'yes ', '555-0101'],
  [new Date('2026-12-25T00:32:00Z'), 'Cy Young', 'No', '555-0102'],
  [new Date('2026-12-18T00:32:00Z'), 'Last Week', 'Yes', '555-0103'],
];

test('sends that date’s yes answers, in the sheet’s time zone', () => {
  assert.deepEqual(run(ROWS, { date: '2026-12-24' }), ['Ann Lee', 'Bo Diaz']);
  assert.deepEqual(run(ROWS, { date: '2026-12-25' }), []);
});

test('sends every date when none is given', () => {
  assert.deepEqual(run(ROWS, {}), ['Ann Lee', 'Bo Diaz', 'Last Week']);
  assert.deepEqual(run(ROWS, undefined), ['Ann Lee', 'Bo Diaz', 'Last Week']);
});

test('odd rows are skipped instead of failing the whole request', () => {
  const odd = [...ROWS, ['', '', '', ''], ['not a date', 'X', 'Yes', ''], [new Date('2026-12-25T00:40:00Z'), 'Checkbox', true, ''], [new Date('2026-12-25T00:41:00Z'), 'Number', 5, ''], [new Date('2026-12-25T00:42:00Z'), '', 'Yes', '']];
  assert.deepEqual(run(odd, { date: '2026-12-24' }), ['Ann Lee', 'Bo Diaz', 'Checkbox']);
});

test('nothing but names ever leaves the sheet', () => {
  assert.ok(!JSON.stringify(run(ROWS, {})).includes('555'));
});

test('a password is enforced when set', () => {
  const settings = "ACCESS_KEY = 'pw';";
  assert.match(run(ROWS, { date: '2026-12-24' }, { settings }).error, /key/);
  assert.match(run(ROWS, { date: '2026-12-24', key: 'nope' }, { settings }).error, /key/);
  assert.equal(run(ROWS, { date: '2026-12-24', key: 'pw' }, { settings }).length, 2);
});

test('mistakes in the setup are named', () => {
  assert.match(run(ROWS, {}, { tab: 'Sheet1' }).error, /no tab called "Form Responses 1"/);
  assert.match(run(ROWS, { date: '1/2/2025' }).error, /2025-01-02/);
});

test('columns can be moved or switched off', () => {
  const rows = [['Who'], ['Ann'], ['Bo']];
  assert.deepEqual(run(rows, { date: '2026-12-24' }, { settings: 'DATE_COLUMN = 0; NAME_COLUMN = 1; YES_COLUMN = 0;' }), ['Ann', 'Bo']);
});

test('300 responses in one evening', () => {
  const rows = [HEADER, ...Array.from({ length: 300 }, (_, i) => [new Date(Date.UTC(2026, 11, 25, 0, 0, i)), `Person ${i}`, 'Yes', ''])];
  assert.equal(run(rows, { date: '2026-12-24' }).length, 300);
});
