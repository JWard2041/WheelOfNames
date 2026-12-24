import test from 'node:test';
import assert from 'node:assert/strict';
import { guessColumns, namesFromTable, namesFromText, parseTable, toIsoDate } from '../../src/core/table.js';

test('parseTable handles quotes, commas, line breaks and Windows endings', () => {
  assert.deepEqual(parseTable('a,"b, c","say ""hi"""\r\n"line\nbreak",2,\r\n\r\n'), [['a', 'b, c', 'say "hi"'], ['line\nbreak', '2', '']]);
  assert.deepEqual(parseTable('\ufeffName\nAnn'), [['Name'], ['Ann']]);
  assert.deepEqual(parseTable('Ann\tyes\nBo\tno'), [['Ann', 'yes'], ['Bo', 'no']]);
  assert.deepEqual(parseTable(''), []);
});

test('toIsoDate reads the ways a sheet shows a timestamp', () => {
  assert.equal(toIsoDate('12/24/2026 19:05:33'), '2026-12-24');
  assert.equal(toIsoDate('1/2/2025'), '2025-01-02');
  assert.equal(toIsoDate('1/2/2025', true), '2025-02-01');
  assert.equal(toIsoDate('2025-01-02 09:00'), '2025-01-02');
  assert.equal(toIsoDate('24.12.26', true), '2026-12-24');
  for (const bad of ['', 'Ann', '13/45/2025', '2025-02-30', null]) assert.equal(toIsoDate(bad), null);
});

const FORM = [
  ['Timestamp', 'Name', 'Want to play?', 'Phone'],
  ['12/17/2026 19:01:00', 'Old Entry', 'Yes', '555'],
  ['12/24/2026 19:01:00', 'Ann Lee', 'Yes', '555'],
  ['12/24/2026 19:02:00', 'Bo Diaz', 'no', '555'],
  ['12/24/2026 23:59:59', 'Cy Young', 'YES', '555'],
];

test('a contact-card form is filtered by date and by the yes column', () => {
  const { names, columns, headers } = namesFromTable(FORM, { date: '2026-12-24' });
  assert.deepEqual(names, ['Ann Lee', 'Cy Young']);
  assert.deepEqual(columns, { name: 1, last: -1, date: 0, eligible: 2 });
  assert.equal(headers[2], 'Want to play?');
  assert.deepEqual(namesFromTable(FORM).names, ['Old Entry', 'Ann Lee', 'Cy Young']);
  assert.equal(namesFromTable(FORM, { columns: { eligible: -1 } }).names.length, 4);
});

test('day-first sheets are recognised from the column as a whole', () => {
  const rows = [['Date', 'Name'], ['03/04/2026', 'Ann'], ['25/04/2026', 'Bo']];
  assert.deepEqual(namesFromTable(rows, { date: '2026-04-03' }).names, ['Ann']);
});

test('separate first and last name columns are joined', () => {
  const rows = [['First Name', 'Last Name', 'Email'], ['Ann', 'Lee', 'a@x.com'], ['Bo', '', 'b@x.com']];
  assert.deepEqual(namesFromTable(rows).names, ['Ann Lee', 'Bo']);
});

test('two yes/no columns are ambiguous, so neither filters', () => {
  const rows = [['Name', 'New here?', 'Play?'], ['Ann', 'yes', 'no'], ['Bo', 'no', 'yes']];
  assert.equal(guessColumns(rows).columns.eligible, -1);
  assert.equal(namesFromTable(rows).names.length, 2);
});

test('a bare column of names has no header to skip', () => {
  assert.deepEqual(namesFromTable([['Ann'], ['Bo']]).names, ['Ann', 'Bo']);
  assert.deepEqual(namesFromTable([['12/24/2026', 'Ann'], ['12/24/2026', 'Bo']]).names, ['Ann', 'Bo']);
});

test('pasted text: lines, one comma-separated line, and copied cells', () => {
  assert.deepEqual(namesFromText('Ann\r\n\n  Bo  \nCy'), ['Ann', 'Bo', 'Cy']);
  assert.deepEqual(namesFromText('Ann, Bo, Cy'), ['Ann', 'Bo', 'Cy']);
  assert.deepEqual(namesFromText('Lee, Ann\nDiaz, Bo'), ['Lee, Ann', 'Diaz, Bo']);
  assert.deepEqual(namesFromText('Timestamp\tName\n12/24/2026\tAnn'), ['Ann']);
  assert.deepEqual(namesFromText('  \n '), []);
});
