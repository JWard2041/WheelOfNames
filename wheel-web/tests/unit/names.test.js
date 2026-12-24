import test from 'node:test';
import assert from 'node:assert/strict';
import { MAX_NAME, cleanName, extraCopies, makeEntries, mergeSheet, onWheel, replaceSheet } from '../../src/core/names.js';
import { sampleNames } from '../../src/core/samples.js';

const namesOf = (entries) => entries.map((e) => e.name);

test('cleanName tidies spacing and hidden characters but keeps real names intact', () => {
  assert.equal(cleanName('  Ty   ty\thall \r\n'), 'Ty ty hall');
  assert.equal(cleanName('Zoe\u0308'), 'Zoë');
  assert.equal(cleanName('\ufeffCami\u200b'), 'Cami');
  assert.equal(cleanName('\u202eevil'), 'evil');
  assert.equal(cleanName('Nguyễn Văn Ánh'), 'Nguyễn Văn Ánh');
  assert.equal(cleanName("O'Brien-Smith 👩‍🎤"), "O'Brien-Smith 👩‍🎤");
  assert.equal(cleanName(null), '');
  assert.equal(cleanName(42), '42');
  assert.equal(Array.from(cleanName('👩'.repeat(200))).length, MAX_NAME);
});

test('blank rows never become a slice', () => {
  assert.deepEqual(namesOf(makeEntries(['Ann', '', '   ', null, 'Bo'], 'sheet')), ['Ann', 'Bo']);
});

test('ids are unique across a big list', () => {
  assert.equal(new Set(makeEntries(sampleNames(1600), 'sheet').map((e) => e.id)).size, 1600);
});

test('a refresh adds new rows at the end and keeps order, winners off and typed names', () => {
  let entries = [...makeEntries(['Ann', 'Bo', 'Cy'], 'sheet'), ...makeEntries(['Walk-in'], 'manual')].reverse();
  entries.find((e) => e.name === 'Bo').out = 'winner';
  const ids = entries.map((e) => e.id);
  const next = mergeSheet(entries, ['Ann', 'Bo', 'Cy', 'Di']);
  assert.deepEqual(namesOf(next.entries), ['Walk-in', 'Cy', 'Bo', 'Ann', 'Di']);
  assert.deepEqual(next.entries.slice(0, 4).map((e) => e.id), ids);
  assert.equal(next.entries.find((e) => e.name === 'Bo').out, 'winner');
  assert.deepEqual([next.added, next.dropped], [1, 0]);
});

test('a refresh drops names deleted from the sheet, but not typed ones', () => {
  const entries = [...makeEntries(['Ann', 'Bo'], 'sheet'), ...makeEntries(['Bo'], 'manual')];
  const next = mergeSheet(entries, ['Ann']);
  assert.deepEqual(next.entries.map((e) => [e.name, e.source]), [['Ann', 'sheet'], ['Bo', 'manual']]);
  assert.equal(next.dropped, 1);
});

test('two people with the same name both stay, and removing one does not bring it back', () => {
  let { entries } = replaceSheet([], ['Cami', 'Cami', 'Bo']);
  assert.equal(onWheel(entries).length, 3);
  assert.equal(extraCopies(entries).length, 1);
  extraCopies(entries)[0].out = 'duplicate';
  entries = mergeSheet(entries, ['Cami', 'Cami', 'Bo']).entries;
  assert.equal(onWheel(entries).length, 2);
  const third = mergeSheet(entries, ['Cami', 'cami ', 'Bo', 'CAMI']);
  assert.equal(third.added, 1);
});

test('replaceSheet swaps sheet names and leaves typed names', () => {
  const entries = [...makeEntries(['Old'], 'sheet'), ...makeEntries(['Walk-in'], 'manual')];
  assert.deepEqual(namesOf(replaceSheet(entries, ['New']).entries), ['Walk-in', 'New']);
});

test('merging 2,000 names is quick', () => {
  const names = sampleNames(2000);
  const { entries } = replaceSheet([], names);
  const start = performance.now();
  const next = mergeSheet(entries, [...names, 'Late Arrival']);
  assert.ok(performance.now() - start < 250);
  assert.deepEqual([next.added, next.dropped, next.entries.length], [1, 0, 2001]);
});

test('sample names do not repeat', () => {
  for (const n of [300, 1600, 2000]) assert.equal(new Set(sampleNames(n)).size, n);
});
