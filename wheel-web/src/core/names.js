/**
 * @typedef {{id:string, name:string, source:'sheet'|'manual', out:null|'winner'|'duplicate'|'removed'}} Entry
 * An entry with `out` set is off the wheel but remembered, so the next sheet
 * refresh does not bring it back.
 */

export const MAX_NAME = 80;

// Control characters, zero-width space, BOM and bidi overrides. Joiners
// (U+200C/D) stay: some scripts and emoji need them.
const JUNK = /[\u0000-\u001f\u007f-\u009f\u200b\u200e\u200f\u2028-\u202e\u2060-\u2069\ufeff]/g;

export function cleanName(value) {
  const name = String(value ?? '').normalize('NFC').replace(JUNK, ' ').replace(/\s+/g, ' ').trim();
  const chars = Array.from(name);
  return chars.length > MAX_NAME ? chars.slice(0, MAX_NAME).join('').trim() : name;
}

export const cleanNames = (values) => values.map(cleanName).filter(Boolean);

export const nameKey = (name) => cleanName(name).toLocaleLowerCase();

let counter = 0;
const newId = () => `${Date.now().toString(36)}-${(counter++).toString(36)}-${Math.floor(Math.random() * 1e6).toString(36)}`;

/** @returns {Entry[]} */
export const makeEntries = (names, source) => cleanNames(names).map((name) => ({ id: newId(), name, source, out: null }));

export const onWheel = (entries) => entries.filter((e) => !e.out);

/**
 * Bring the sheet's names up to date without disturbing anything else: order,
 * removed winners and hand-typed names are kept, new rows go on the end, rows
 * deleted from the sheet disappear. Repeated names are matched one for one.
 */
export function mergeSheet(entries, fetched) {
  const waiting = new Map();
  for (const name of cleanNames(fetched)) {
    const key = nameKey(name);
    if (!waiting.has(key)) waiting.set(key, []);
    waiting.get(key).push(name);
  }
  const kept = [];
  let dropped = 0;
  for (const entry of entries) {
    if (entry.source !== 'sheet') {
      kept.push(entry);
    } else if (waiting.get(nameKey(entry.name))?.length) {
      waiting.get(nameKey(entry.name)).shift();
      kept.push(entry);
    } else {
      dropped++;
    }
  }
  const fresh = [];
  for (const name of cleanNames(fetched)) {
    const left = waiting.get(nameKey(name));
    if (left.length) fresh.push(left.shift());
  }
  return { entries: [...kept, ...makeEntries(fresh, 'sheet')], added: fresh.length, dropped };
}

/** Swap every sheet name for a new set (different date or different sheet). */
export function replaceSheet(entries, fetched) {
  const fresh = makeEntries(fetched, 'sheet');
  return {
    entries: [...entries.filter((e) => e.source !== 'sheet'), ...fresh],
    added: fresh.length,
    dropped: entries.filter((e) => e.source === 'sheet').length,
  };
}

/** Entries on the wheel that repeat a name already on it. */
export function extraCopies(entries) {
  const seen = new Set();
  return onWheel(entries).filter((e) => {
    const key = nameKey(e.name);
    if (seen.has(key)) return true;
    seen.add(key);
    return false;
  });
}
