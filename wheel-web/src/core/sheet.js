import { cleanNames } from './names.js';
import { namesFromTable, parseTable } from './table.js';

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

export function requestUrl(source, date) {
  if (source.kind === 'script') {
    const url = new URL(source.url);
    if (date) url.searchParams.set('date', date);
    return url.href;
  }
  return `https://docs.google.com/spreadsheets/d/${source.id}/gviz/tq?tqx=out:csv&headers=1&gid=${source.gid}`;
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

/**
 * Fetch names from Google.
 * @param {ReturnType<typeof parseSource>} source
 * @param {{date?:string|null, columns?:object, signal?:AbortSignal, timeoutMs?:number, fetchImpl?:typeof fetch}} o
 * @returns {Promise<{names:string[], headers?:string[], columns?:object}>}
 */
export async function fetchNames(source, { date, columns, signal, timeoutMs = 30000, fetchImpl = fetch } = {}) {
  const timer = AbortSignal.timeout(timeoutMs);
  let response;
  let body;
  try {
    // No cookies: being signed in to several Google accounts breaks web app links.
    response = await fetchImpl(requestUrl(source, date), {
      credentials: 'omit',
      cache: 'no-store',
      signal: signal ? AbortSignal.any([signal, timer]) : timer,
    });
    body = await response.text();
  } catch (err) {
    if (signal?.aborted) throw err;
    if (timer.aborted) throw new SheetError('Google took too long to answer. Try again.');
    throw new SheetError(
      source.kind === 'script'
        ? 'Couldn’t reach the sheet. Check the internet connection, and that the web app’s access is set to Anyone.'
        : 'Couldn’t reach the sheet. Check the internet connection, and that the sheet is shared with “Anyone with the link”.',
    );
  }
  if (response.status === 404) throw new SheetError('Google can’t find that link. It may have been deleted or copied incompletely.');
  if (response.status === 429) throw new SheetError('Google is limiting requests right now. Wait a minute and try again.');
  if (!response.ok) throw new SheetError(`Google returned an error (${response.status}). Try again in a moment.`);
  if (source.kind === 'script') return { names: readScriptReply(body) };
  if (/^\s*</.test(body)) throw new SheetError('That sheet is private. Share it with “Anyone with the link”, or use the Apps Script instead.');
  const { names, headers, columns: used } = namesFromTable(parseTable(body, ','), { columns, date });
  return { names, headers, columns: used };
}
