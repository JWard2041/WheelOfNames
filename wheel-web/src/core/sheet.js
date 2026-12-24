import { cleanNames } from './names.js';
import { namesFromTable } from './table.js';

/** An error whose message is written for the person running the wheel. */
export class SheetError extends Error {}

const LOCAL = /^(localhost|127\.0\.0\.1)$/;

/** Work out what kind of link was pasted, or explain what is wrong with it. */
export function parseSource(text) {
  const raw = String(text ?? '').trim();
  if (!raw) throw new SheetError('Paste your Google link first.');
  let url;
  try {
    url = new URL(/^[a-z]+:\/\//i.test(raw) ? raw : `https://${raw}`);
  } catch {
    throw new SheetError('That isn’t a complete web link. Copy the whole address and paste it again.');
  }
  if (url.protocol === 'http:' && LOCAL.test(url.hostname)) return { kind: 'script', url: url.href };
  if (url.protocol !== 'https:') throw new SheetError('The link needs to start with https://.');

  if (url.hostname === 'script.google.com') {
    if (/\/macros\/.*\/exec\/?$/.test(url.pathname)) return { kind: 'script', url: url.href };
    if (/\/dev\/?$/.test(url.pathname)) {
      throw new SheetError('That’s the test link, which only works for you. Use the one ending in /exec, under Deploy → Manage deployments.');
    }
    throw new SheetError('That’s the script editor. Use the web app link ending in /exec, under Deploy → Manage deployments.');
  }
  if (url.hostname === 'docs.google.com' && url.pathname.startsWith('/spreadsheets/')) {
    if (url.pathname.includes('/d/e/')) {
      throw new SheetError('That’s a “Publish to web” link. Use the sheet’s normal address, or the link from Share.');
    }
    const id = url.pathname.match(/\/d\/([\w-]+)/)?.[1];
    if (id) {
      const gid = (url.hash.match(/gid=(\d+)/) ?? url.search.match(/gid=(\d+)/))?.[1] ?? '0';
      return { kind: 'sheet', id, gid, url: url.href };
    }
  }
  throw new SheetError('That isn’t a Google Sheets or Apps Script link.');
}

export function scriptUrl(source, date) {
  const url = new URL(source.url);
  if (date) url.searchParams.set('date', date);
  return url.href;
}

export const sheetUrl = (source, callback) =>
  `https://docs.google.com/spreadsheets/d/${source.id}/gviz/tq?tqx=out:json;responseHandler:${callback}&headers=1&gid=${source.gid}`;

/** Google's table format as plain rows, header first. Dates arrive as "Date(2026,11,24,…)", month from 0. */
export function rowsFromGoogleTable({ cols, rows }) {
  const text = (cell) => {
    const value = cell?.v ?? '';
    const day = typeof value === 'string' && value.match(/^Date\((\d+),(\d+),(\d+)/);
    if (day) return `${day[1]}-${String(+day[2] + 1).padStart(2, '0')}-${day[3].padStart(2, '0')}`;
    return typeof value === 'number' ? (cell.f ?? String(value)) : String(value);
  };
  const table = [cols.map((c) => c.label ?? ''), ...rows.map((r) => cols.map((_, i) => text(r.c?.[i])))];
  // A sheet usually carries a run of unused columns on the right.
  const width = Math.max(0, ...table.map((r) => r.findLastIndex((c) => c.trim()) + 1));
  return table.map((r) => r.slice(0, width)).filter((r) => r.some((c) => c.trim()));
}

function readScriptReply(body) {
  let data;
  try {
    data = JSON.parse(body);
  } catch {
    throw new SheetError('Google sent back a web page instead of names. In Apps Script, set “Who has access” to Anyone and deploy again.');
  }
  if (Array.isArray(data)) return cleanNames(data);
  if (Array.isArray(data?.names)) return cleanNames(data.names);
  const reason = String(data?.error ?? '');
  if (/missing 'date'/i.test(reason)) throw new SheetError('This script needs a date. Turn off “All dates” and pick one.');
  if (reason) throw new SheetError(`The script reported a problem: ${reason}`);
  throw new SheetError('The script’s reply wasn’t a list of names.');
}

const PRIVATE = 'That sheet is private. Share it with “Anyone with the link”, or use the Apps Script instead.';

async function fromScript(source, date, signal, fetchImpl) {
  // No cookies: being signed in to several Google accounts breaks web app links.
  const response = await fetchImpl(scriptUrl(source, date), { credentials: 'omit', cache: 'no-store', signal });
  const body = await response.text();
  if (response.status === 404) throw new SheetError('Google can’t find that link. It may have been deleted or copied incompletely.');
  if (response.status === 429) throw new SheetError('Google is limiting requests right now. Wait a minute and try again.');
  if (!response.ok) throw new SheetError(`Google returned an error (${response.status}). Try again in a moment.`);
  return { names: readScriptReply(body) };
}

async function fromSheet(source, date, columns, signal, loadTable) {
  const data = await loadTable((callback) => sheetUrl(source, callback), signal);
  if (data.status === 'error') {
    const problem = data.errors?.[0] ?? {};
    if (/access_denied|user_not_authenticated/.test(problem.reason)) throw new SheetError(PRIVATE);
    throw new SheetError(`Google couldn’t read the sheet: ${problem.detailed_message ?? problem.message ?? 'unknown problem'}`);
  }
  const { names, headers, columns: used } = namesFromTable(rowsFromGoogleTable(data.table), { columns, date });
  return { names, headers, columns: used };
}

/**
 * Get names from Google.
 * @param {ReturnType<typeof parseSource>} source
 * @param {{date?:string|null, columns?:object, signal?:AbortSignal, timeoutMs?:number, fetchImpl?:typeof fetch, loadTable?:Function}} o
 *   loadTable: reads a plain sheet link; see ui/google-table.js.
 * @returns {Promise<{names:string[], headers?:string[], columns?:object}>}
 */
export async function fetchNames(source, { date, columns, signal, timeoutMs = 30000, fetchImpl = fetch, loadTable } = {}) {
  const timer = AbortSignal.timeout(timeoutMs);
  const either = signal ? AbortSignal.any([signal, timer]) : timer;
  try {
    return source.kind === 'script'
      ? await fromScript(source, date, either, fetchImpl)
      : await fromSheet(source, date, columns, either, loadTable);
  } catch (err) {
    if (err instanceof SheetError || signal?.aborted) throw err;
    if (timer.aborted) throw new SheetError('Google took too long to answer. Try again.');
    if (!(err instanceof TypeError)) throw err;
    throw new SheetError(
      source.kind === 'script'
        ? 'Google didn’t let this page read the script. Check the internet connection. If that’s fine, deploy the script again with “Who has access” set to Anyone.'
        : 'Couldn’t open the sheet. Check the internet connection, and that the sheet is shared with “Anyone with the link”.',
    );
  }
}
