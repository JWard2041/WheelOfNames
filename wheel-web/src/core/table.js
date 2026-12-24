import { cleanNames } from './names.js';

/** Parse CSV or tab-separated text (RFC 4180 quoting) into rows of strings. */
export function parseTable(text, delimiter = text.includes('\t') ? '\t' : ',') {
  const rows = [];
  let row = [];
  let cell = '';
  let quoted = false;
  const src = text.replace(/^\ufeff/, '');
  const endRow = () => {
    row.push(cell);
    if (row.some((c) => c.trim())) rows.push(row);
    row = [];
    cell = '';
  };
  for (let i = 0; i < src.length; i++) {
    const ch = src[i];
    if (quoted) {
      if (ch !== '"') cell += ch;
      else if (src[i + 1] === '"') cell += src[i++];
      else quoted = false;
    } else if (ch === '"' && cell === '') quoted = true;
    else if (ch === delimiter) {
      row.push(cell);
      cell = '';
    } else if (ch === '\n' || ch === '\r') {
      if (ch === '\r' && src[i + 1] === '\n') i++;
      endRow();
    } else cell += ch;
  }
  if (cell || row.length) endRow();
  return rows;
}

const YES = /^(yes|y|true|1|✓|✔|x)$/i;
const YES_OR_NO = /^(yes|no|true|false)$/i;
const NAME_HEADER = /^(full |first and last |your |guest |student |contact )?name$/i;
const HEADER_WORD = /name|date|timestamp|e-?mail|phone|yes\s*\/\s*no/i;

/** Turn a cell into YYYY-MM-DD, or null. dayFirst settles 03/04/2026. */
export function toIsoDate(value, dayFirst = false) {
  const s = String(value ?? '').trim();
  const iso = (y, m, d) => {
    const date = new Date(Date.UTC(y, m - 1, d));
    if (date.getUTCMonth() !== m - 1 || date.getUTCDate() !== d) return null;
    return date.toISOString().slice(0, 10);
  };
  let m = s.match(/^(\d{4})[-/.](\d{1,2})[-/.](\d{1,2})(?!\d)/);
  if (m) return iso(+m[1], +m[2], +m[3]);
  m = s.match(/^(\d{1,2})[-/.](\d{1,2})[-/.](\d{4}|\d{2})(?!\d)/);
  if (!m) return null;
  const year = m[3].length === 2 ? 2000 + +m[3] : +m[3];
  return dayFirst ? iso(year, +m[2], +m[1]) : iso(year, +m[1], +m[2]);
}

/** True when the column can only be read as day/month/year. */
const isDayFirst = (values) => values.some((v) => Number(String(v).match(/^(\d{1,2})[-/.]\d{1,2}[-/.]\d{2,4}/)?.[1]) > 12);

/**
 * Work out which columns matter. Column numbers are zero-based; -1 means none.
 * `last` is set when first and last names are in separate columns.
 */
export function guessColumns(rows) {
  const width = Math.max(0, ...rows.map((r) => r.length));
  const first = rows[0] ?? [];
  const hasHeader = first.some((c) => HEADER_WORD.test(c)) && !first.some((c) => toIsoDate(c));
  const headers = Array.from({ length: width }, (_, i) => (hasHeader && first[i]?.trim()) || `Column ${i + 1}`);
  const body = hasHeader ? rows.slice(1) : rows;
  const column = (i) => body.map((r) => (r[i] ?? '').trim()).filter(Boolean);
  const all = headers.map((_, i) => i);
  const find = (re) => (hasHeader ? headers.findIndex((h) => re.test(h.trim())) : -1);

  const isDate = (i) => column(i).length > 0 && column(i).every((v) => toIsoDate(v) || toIsoDate(v, true));
  const date = all.find(isDate) ?? -1;
  const yesNo = all.filter((i) => column(i).length > 0 && column(i).every((v) => YES_OR_NO.test(v)));
  // More than one yes/no column is ambiguous, so none is applied without being asked.
  const eligible = yesNo.length === 1 ? yesNo[0] : -1;

  let name = find(NAME_HEADER);
  let last = -1;
  if (name < 0) {
    const f = find(/^first\s*name$/i);
    const l = find(/^(last\s*name|surname)$/i);
    if (f >= 0) [name, last] = [f, l];
  }
  if (name < 0) name = find(/(?<!user\s?)name/i);
  if (name < 0) name = all.find((i) => i !== date && !yesNo.includes(i) && column(i).some((v) => /\p{L}/u.test(v) && !v.includes('@'))) ?? 0;
  return { hasHeader, headers, columns: { name, last, date, eligible } };
}

/** Pull the names out of a table, applying the date and yes/no filters. */
export function namesFromTable(rows, { columns, date } = {}) {
  const guess = guessColumns(rows);
  const use = { ...guess.columns, ...columns };
  const body = guess.hasHeader ? rows.slice(1) : rows;
  const dayFirst = use.date >= 0 && isDayFirst(body.map((r) => r[use.date] ?? ''));
  const picked = body.filter((r) => {
    if (date && use.date >= 0 && toIsoDate(r[use.date], dayFirst) !== date) return false;
    if (use.eligible >= 0 && !YES.test((r[use.eligible] ?? '').trim())) return false;
    return true;
  });
  const names = picked.map((r) => [r[use.name], use.last >= 0 ? r[use.last] : ''].filter(Boolean).join(' '));
  return { names: cleanNames(names), headers: guess.headers, columns: use, rowCount: body.length };
}

/** Names from pasted text: a list, one comma-separated line, or cells copied from a sheet. */
export function namesFromText(text) {
  if (text.includes('\t')) return namesFromTable(parseTable(text, '\t')).names;
  const lines = cleanNames(text.split(/\r\n|\r|\n/));
  if (lines.length === 1 && lines[0].split(',').length > 2) return cleanNames(text.split(','));
  return lines;
}
