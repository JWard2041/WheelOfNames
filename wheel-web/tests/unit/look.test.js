import test from 'node:test';
import assert from 'node:assert/strict';
import { MIN_LABEL, labelSizes } from '../../src/core/labels.js';
import { INK, PALETTE, sliceColors } from '../../src/core/palette.js';
import { load, save } from '../../src/ui/store.js';

test('no two neighbouring slices share a colour, all the way round', () => {
  for (let n = 2; n <= 1200; n++) {
    const colors = sliceColors(n);
    assert.equal(colors.length, n);
    colors.forEach((c, i) => assert.notEqual(c, colors[(i + 1) % n], `${n} names, slice ${i}`));
  }
});

test('ink text is readable on every slice colour', () => {
  const luminance = (hex) => {
    const [r, g, b] = [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255).map((v) => (v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4));
    return 0.2126 * r + 0.7152 * g + 0.0722 * b;
  };
  for (const c of [...PALETTE, ...sliceColors(300), ...sliceColors(20)]) {
    const ratio = (luminance(c) + 0.05) / (luminance(INK) + 0.05);
    assert.ok(ratio >= 4.5, `${c} is ${ratio.toFixed(2)}:1`);
  }
});

test('labels never overlap their neighbours or the hub', () => {
  for (const count of [1, 2, 5, 30, 100, 250, 300, 500, 1000]) {
    const outer = 480;
    const inner = 110;
    const widths = Array.from({ length: count }, (_, i) => 1.5 + (i % 40) * 0.4);
    labelSizes({ count, outer, inner, widths, cap: 55 }).forEach(({ size, max }, i) => {
      const innerEnd = outer - Math.min(widths[i], max) * size;
      assert.ok(innerEnd >= inner - 0.01, 'runs into the hub');
      const sliceWidth = innerEnd * Math.min((2 * Math.PI) / count, Math.PI / 3);
      assert.ok(sliceWidth >= size * 0.999, `${count} names: slice ${sliceWidth.toFixed(1)} wide, text ${size.toFixed(1)}`);
    });
  }
});

test('300 names still get labels on a 1080p projector', () => {
  const widths = new Array(300).fill(6);
  const { size } = labelSizes({ count: 300, outer: 495, inner: 115, widths, cap: 57 })[0];
  assert.ok(size > MIN_LABEL * 1.7, `${size.toFixed(1)}px`);
});

test('damaged or partial saved data falls back to defaults', () => {
  const box = (text) => ({ getItem: () => text, setItem() { throw new Error('full'); } });
  for (const text of [null, '', '{', '[]', '5', '{"entries":7,"seconds":"x","after":"zzz"}']) {
    const state = load(box(text));
    assert.deepEqual([state.entries, state.seconds, state.after], [[], 8, 'ask'], text);
  }
  const kept = load(box('{"entries":[{"id":"a","name":"Ann"},{"id":3},null],"seconds":99,"sound":false}'));
  assert.equal(kept.entries.length, 1);
  assert.equal(kept.seconds, 30);
  assert.equal(kept.sound, false);
  assert.equal(save(kept, box('')), false);
});
