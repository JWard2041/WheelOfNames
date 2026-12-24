import { cleanName, extraCopies, makeEntries, mergeSheet, onWheel, replaceSheet, nameKey } from './core/names.js';
import { sliceColors } from './core/palette.js';
import { randomInt, shuffled } from './core/random.js';
import { sampleNames } from './core/samples.js';
import { SheetError, fetchNames, parseSource } from './core/sheet.js';
import { planSpin } from './core/spin.js';
import { namesFromTable, namesFromText, parseTable } from './core/table.js';
import { throwConfetti } from './ui/confetti.js';
import { loadGoogleTable } from './ui/google-table.js';
import { Sounds } from './ui/sounds.js';
import { Stage } from './ui/stage.js';
import { erase, load, save } from './ui/store.js';
import { loadFontsFor, unitWidth } from './ui/text.js';

const $ = (id) => document.getElementById(id);
const CHECK_EVERY = 30_000;
/** A beat with the wheel at rest before the name goes up. */
const PAUSE = 650;

const state = load();
const stage = new Stage();
const sounds = new Sounds();
sounds.enabled = state.sound;

/** True from the click on Spin until the winner card is closed. */
let busy = false;
/** Sheet names that arrived while busy. */
let held = null;
let picked = null;
let stopConfetti = () => {};

const plural = (n, one, many = `${one}s`) => `${n.toLocaleString()} ${n === 1 ? one : many}`;
const today = () => {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
};
const longDate = (iso) => new Date(`${iso}T12:00`).toLocaleDateString(undefined, { weekday: 'short', month: 'short', day: 'numeric' });
const clock = (ms) => new Date(ms).toLocaleTimeString(undefined, { hour: 'numeric', minute: '2-digit' });

function persist() {
  if (!save(state)) notify('This browser is blocking saved data, so names will be lost when the page closes.');
}

// ---- Wheel ----------------------------------------------------------------

/** Entries as drawn. Always matches what the stage shows, which state.entries may briefly not. */
let wheel = [];
let refresh = 0;

async function refreshWheel() {
  const turn = ++refresh;
  const next = onWheel(state.entries);
  const names = next.map((e) => e.name);
  await loadFontsFor([...new Set(names.join(''))].join(''));
  if (turn !== refresh) return;
  wheel = next;
  $('stage').classList.toggle('is-empty', !names.length);
  $('empty').hidden = names.length > 0;
  stage.setNames(names, sliceColors(names.length));
}

function changed() {
  persist();
  renderNames();
  renderWinners();
  return refreshWheel();
}

function setBusy(on) {
  busy = on;
  $('panel').inert = on;
  $('spin').setAttribute('aria-disabled', String(on));
}

async function spin() {
  if (busy || !wheel.length) return;
  setBusy(true);
  sounds.unlock();
  // The winner is settled first, by an even draw. The animation only shows it.
  const winner = randomInt(wheel.length);
  const plan = planSpin({
    from: stage.angle,
    count: wheel.length,
    winner,
    seconds: state.seconds,
    gentle: matchMedia('(prefers-reduced-motion: reduce)').matches,
  });
  await stage.spin(plan, () => sounds.tick());
  picked = wheel[winner];
  state.history.unshift({ id: picked.id, name: picked.name, at: Date.now() });
  persist();
  renderWinners();
  await new Promise((r) => setTimeout(r, PAUSE));
  showWinner(stage.colors[winner]);
}

function showWinner(color) {
  $('winner-card').style.setProperty('--slice', color);
  $('winner-name').textContent = picked.name;
  $('winner-label').textContent = state.after === 'remove' ? 'Picked, and off the wheel' : 'Picked';
  $('winner-remove').hidden = $('winner-keep').hidden = state.after !== 'ask';
  $('winner-close').hidden = state.after === 'ask';
  $('winner').showModal();
  // Focus the card, not a button: a second press of the space bar shouldn't dismiss the winner.
  $('winner-card').focus();
  fitWinner();
  sounds.celebrate();
  if (state.confetti && !matchMedia('(prefers-reduced-motion: reduce)').matches) stopConfetti = throwConfetti($('confetti'));
}

/** As large as the name allows on one line, or on two when it has a space to break at. */
function fitWinner() {
  if (!picked) return;
  const el = $('winner-name');
  const room = el.clientWidth;
  const oneLine = room / unitWidth(picked.name);
  const words = picked.name.split(' ');
  let twoLines = 0;
  for (let i = 1; i < words.length; i++) {
    const widest = Math.max(unitWidth(words.slice(0, i).join(' ')), unitWidth(words.slice(i).join(' ')));
    twoLines = Math.max(twoLines, room / widest);
  }
  const size = Math.max(Math.min(oneLine, innerHeight * 0.34), Math.min(twoLines, innerHeight * 0.2));
  el.style.fontSize = `${Math.max(28, Math.min(size, 260) * 0.96)}px`;
}

$('winner').addEventListener('close', () => {
  stopConfetti();
  sounds.stop();
  if (state.after === 'remove') takeOff(picked.id, 'winner');
  picked = null;
  setBusy(false);
  if (held) {
    const { result, request } = held;
    held = null;
    applySheet(result, request);
  }
});
$('winner').addEventListener('click', (e) => {
  if (!e.target.closest('.card')) $('winner').close();
});
$('winner-keep').addEventListener('click', () => $('winner').close());
$('winner-close').addEventListener('click', () => $('winner').close());
$('winner-remove').addEventListener('click', () => {
  takeOff(picked.id, 'winner');
  $('winner').close();
});
$('spin').addEventListener('click', spin);
addEventListener('resize', fitWinner);

// ---- Names ----------------------------------------------------------------

function takeOff(id, why) {
  const entry = state.entries.find((e) => e.id === id);
  if (!entry) return;
  entry.out = why;
  changed();
}

function putBack(ids) {
  for (const entry of state.entries) if (ids.includes(entry.id)) entry.out = null;
  changed();
}

function addNames(names, replace = false) {
  const fresh = makeEntries(names, 'manual');
  if (!fresh.length) return 0;
  if (replace) snapshotBefore(`Replaced ${plural(state.entries.length, 'name')}.`);
  state.entries = replace ? fresh : [...state.entries, ...fresh];
  if (replace) state.loaded = null;
  changed();
  return fresh.length;
}

let undo = null;
function notify(message, action = null) {
  const box = $('notice');
  box.hidden = !message;
  box.querySelector('span').textContent = message;
  const button = box.querySelector('button');
  button.hidden = !action;
  button.textContent = 'Undo';
  undo = action;
}
$('notice').querySelector('button').addEventListener('click', () => {
  undo?.();
  notify('');
});

function snapshotBefore(message) {
  const { entries, loaded } = structuredClone({ entries: state.entries, loaded: state.loaded });
  if (!entries.length) return notify('');
  notify(message, () => {
    Object.assign(state, { entries, loaded });
    changed();
    renderSheetStatus();
  });
}

const WHY = { winner: 'Picked', duplicate: 'Repeat', removed: '' };

function row(tag, className, children) {
  const li = document.createElement(tag);
  li.className = className;
  li.append(...children);
  return li;
}
function textEl(className, text) {
  const span = document.createElement('span');
  span.className = className;
  span.textContent = text;
  return span;
}
function rowButton(label, id, action, name) {
  const button = document.createElement('button');
  button.type = 'button';
  button.textContent = label;
  if (name) button.setAttribute('aria-label', `${label} ${name}`);
  button.dataset.id = id;
  button.dataset.action = action;
  return button;
}

function renderNames() {
  const active = onWheel(state.entries);
  const off = state.entries.filter((e) => e.out);
  const query = nameKey($('search').value);
  const match = (e) => !query || nameKey(e.name).includes(query);
  const colors = sliceColors(active.length);
  const list = document.createDocumentFragment();
  active.forEach((entry, i) => {
    if (!match(entry)) return;
    const swatch = textEl('swatch', '');
    swatch.style.background = colors[i];
    list.append(row('li', '', [swatch, textEl('who', entry.name), rowButton('Remove', entry.id, 'remove', entry.name)]));
  });
  const offShown = off.filter(match);
  if (offShown.length) {
    list.append(row('li', 'group', [textEl('', `Off the wheel (${off.length})`), rowButton('Put everyone back', '', 'restore-all')]));
    for (const entry of offShown) {
      list.append(row('li', 'off', [textEl('who', entry.name), textEl('why', WHY[entry.out] ?? ''), rowButton('Put back', entry.id, 'restore', entry.name)]));
    }
  }
  if (query && !list.childNodes.length) list.append(row('li', '', [textEl('why', 'No one by that name.')]));
  $('list').replaceChildren(list);

  $('names-badge').textContent = active.length ? active.length.toLocaleString() : '';
  $('search').hidden = state.entries.length < 12 && !query;
  $('list-actions').hidden = !state.entries.length;
  $('tally').textContent = active.length ? `${plural(active.length, 'name')} on the wheel` : '';

  const copies = extraCopies(state.entries).length;
  $('duplicates').hidden = !copies;
  $('duplicates').querySelector('span').textContent = `${plural(copies, 'repeat')} of a name already on the wheel.`;
}

$('list').addEventListener('click', (e) => {
  const { action, id } = e.target.closest('button')?.dataset ?? {};
  if (action === 'remove') takeOff(id, 'removed');
  if (action === 'restore') putBack([id]);
  if (action === 'restore-all') putBack(state.entries.map((entry) => entry.id));
});
$('search').addEventListener('input', renderNames);
$('add-form').addEventListener('submit', (e) => {
  e.preventDefault();
  if (addNames([$('add').value])) $('add').value = '';
  $('add').focus();
});
$('duplicates').querySelector('button').addEventListener('click', () => {
  for (const entry of extraCopies(state.entries)) entry.out = 'duplicate';
  changed();
});
$('shuffle').addEventListener('click', () => {
  state.entries = shuffled(state.entries);
  changed();
});
$('sort').addEventListener('click', () => {
  state.entries = state.entries.slice().sort((a, b) => a.name.localeCompare(b.name, undefined, { sensitivity: 'base' }));
  changed();
});
$('clear').addEventListener('click', () => {
  snapshotBefore(`Cleared ${plural(state.entries.length, 'name')}.`);
  state.entries = [];
  state.loaded = null;
  $('search').value = '';
  changed();
  renderSheetStatus();
});

// ---- Paste a list ---------------------------------------------------------

let fromFile = null;
const pastedNames = () => fromFile ?? namesFromText($('paste-text').value);
function renderPaste() {
  const count = pastedNames().length;
  $('paste-count').textContent = count ? `Found ${plural(count, 'name')}.` : '';
  $('paste-add').disabled = $('paste-replace').disabled = !count;
  $('paste-replace').hidden = !state.entries.length;
}
function openPaste() {
  $('paste-text').value = '';
  $('paste-file').value = '';
  fromFile = null;
  renderPaste();
  $('paste').showModal();
  $('paste-text').focus();
}
$('open-paste').addEventListener('click', openPaste);
$('paste-text').addEventListener('input', () => {
  fromFile = null;
  $('paste-file').value = '';
  renderPaste();
});
$('paste-file').addEventListener('change', async () => {
  const file = $('paste-file').files[0];
  if (!file) return;
  const text = await file.text();
  $('paste-text').value = '';
  fromFile = /\.(csv|tsv)$/i.test(file.name) ? namesFromTable(parseTable(text)).names : namesFromText(text);
  renderPaste();
  if (!fromFile.length) $('paste-count').textContent = 'No names found in that file.';
});
$('paste-add').addEventListener('click', () => {
  notify('');
  addNames(pastedNames());
  $('paste').close();
});
$('paste-replace').addEventListener('click', () => {
  addNames(pastedNames(), true);
  renderSheetStatus();
  $('paste').close();
});
$('paste-cancel').addEventListener('click', () => $('paste').close());
$('paste-form').addEventListener('submit', (e) => e.preventDefault());

// ---- Google Sheet ---------------------------------------------------------

let request = null;

function sheetStatus(message, bad = false) {
  $('sheet-status').textContent = message;
  $('sheet-status').classList.toggle('bad', bad);
}

const wantedDate = () => (state.allDates ? null : $('date').value || today());

function renderSheetStatus(extra = '') {
  const { loaded } = state;
  if (!loaded) return sheetStatus(state.link ? '' : 'Paste your sheet link below to connect.');
  const count = state.entries.filter((e) => e.source === 'sheet').length;
  const when = loaded.date ? ` for ${longDate(loaded.date)}` : '';
  if (!count) return sheetStatus(`The sheet has no names${when} yet.`);
  const stale = loaded.date && loaded.date !== wantedDate() ? ' Choose Get names to change the date.' : '';
  sheetStatus(`${plural(count, 'name')}${when}, checked at ${clock(loaded.at)}.${extra}${stale}`);
}

/**
 * Ask Google for names. quiet is for the automatic check: it leaves the button
 * alone, and a failure is mentioned without clearing anything.
 */
async function getNames({ quiet = false } = {}) {
  let source;
  try {
    source = parseSource(state.link);
  } catch (err) {
    if (quiet) return;
    $('link-details').open = true;
    $('link').focus();
    return sheetStatus(err.message, true);
  }
  request?.abort();
  const controller = (request = new AbortController());
  const date = wantedDate();
  if (!quiet) {
    $('load').disabled = true;
    $('load').textContent = 'Getting names…';
    sheetStatus('Asking Google. This can take a few seconds.');
  }
  try {
    const result = await fetchNames(source, { date, columns: state.columns, signal: controller.signal, loadTable: loadGoogleTable });
    if (controller.signal.aborted) return;
    const details = { key: `${source.url}|${date ?? 'all'}|${JSON.stringify(state.columns)}`, date };
    if (busy) held = { result, request: details };
    else applySheet(result, details);
  } catch (err) {
    if (controller.signal.aborted) return;
    if (!(err instanceof SheetError)) console.error(err);
    const message = err instanceof SheetError ? err.message : 'Something went wrong reading the sheet. Try again.';
    sheetStatus(quiet ? `The last check failed. ${message} Trying again in 30 seconds.` : message, true);
  } finally {
    if (request === controller) {
      request = null;
      $('load').disabled = false;
      $('load').textContent = 'Get names';
    }
  }
}

function applySheet(result, { key, date }) {
  const same = state.loaded?.key === key;
  const before = state.loaded;
  const next = (same ? mergeSheet : replaceSheet)(state.entries, result.names);
  state.entries = next.entries;
  state.loaded = { key, date, at: Date.now() };
  if (result.headers) renderColumns(result);
  else $('link-details').open = false;
  // Nothing new: don't redraw a wheel people are looking at.
  if (same && !next.added && !next.dropped) persist();
  else changed();
  const news = [];
  if (same && before && next.added) news.push(` ${next.added} new.`);
  if (date && result.columns && result.columns.date < 0) news.push(' No date column found, so every row is included.');
  renderSheetStatus(news.join(''));
}

function renderColumns({ headers, columns }) {
  const fill = (select, value, none) => {
    const options = headers.map((h, i) => new Option(h, String(i)));
    if (none) options.unshift(new Option(none, '-1'));
    select.replaceChildren(...options);
    select.value = String(value);
  };
  fill($('col-name'), columns.name);
  fill($('col-date'), columns.date, 'None');
  fill($('col-eligible'), columns.eligible, 'No filter');
  $('columns').hidden = false;
}
$('columns').addEventListener('change', (e) => {
  const guessedLast = e.target.id === 'col-name' ? -1 : state.columns?.last;
  state.columns = {
    name: Number($('col-name').value),
    date: Number($('col-date').value),
    eligible: Number($('col-eligible').value),
    ...(guessedLast === undefined ? {} : { last: guessedLast }),
  };
  persist();
  getNames();
});

$('sheet-form').addEventListener('submit', (e) => {
  e.preventDefault();
  getNames();
});
$('link').addEventListener('input', () => {
  state.link = $('link').value.trim();
  state.columns = null;
  $('columns').hidden = true;
  persist();
});
$('date').addEventListener('change', () => renderSheetStatus());
$('all-dates').addEventListener('change', () => {
  state.allDates = $('all-dates').checked;
  $('date').disabled = state.allDates;
  persist();
});
$('auto-check').addEventListener('change', () => {
  state.autoCheck = $('auto-check').checked;
  persist();
  if (state.autoCheck) getNames();
});
setInterval(() => {
  if (state.autoCheck && state.loaded && !busy && !request && !document.hidden) getNames({ quiet: true });
}, CHECK_EVERY);

// ---- Winners --------------------------------------------------------------

function renderWinners() {
  const { history } = state;
  $('winners-badge').textContent = history.length || '';
  $('no-winners').hidden = history.length > 0;
  $('history').hidden = $('history-actions').hidden = !history.length;
  const off = new Map(state.entries.filter((e) => e.out === 'winner').map((e) => [e.id, e]));
  $('history').replaceChildren(
    ...history.map((h) =>
      row('li', '', [textEl('who', h.name), ...(off.has(h.id) ? [rowButton('Put back', h.id, 'restore', h.name)] : []), textEl('why', clock(h.at))]),
    ),
  );
}
$('history').addEventListener('click', (e) => {
  const button = e.target.closest('button');
  if (button) putBack([button.dataset.id]);
});
$('clear-history').addEventListener('click', () => {
  state.history = [];
  persist();
  renderWinners();
});
$('download').addEventListener('click', () => {
  // A leading apostrophe stops a spreadsheet running a name such as "=1+1" as a formula.
  const cell = (v) => `"${(/^[=+\-@]/.test(v) ? `'${v}` : v).replaceAll('"', '""')}"`;
  const lines = state.history.map((h) => [cell(h.name), cell(new Date(h.at).toLocaleString())].join(','));
  const link = document.createElement('a');
  link.href = URL.createObjectURL(new Blob(['\ufeffName,Picked at\r\n', lines.join('\r\n')], { type: 'text/csv' }));
  link.download = `winners-${today()}.csv`;
  link.click();
  setTimeout(() => URL.revokeObjectURL(link.href), 1000);
});

// ---- Settings -------------------------------------------------------------

function renderSettings() {
  $('heading').textContent = state.heading;
  $('set-heading').value = state.heading;
  $('set-seconds').value = state.seconds;
  $('seconds-out').textContent = `${state.seconds} seconds`;
  $('set-sound').checked = state.sound;
  $('set-confetti').checked = state.confetti;
  $('mute').textContent = state.sound ? 'Sound on' : 'Sound off';
  $('mute').setAttribute('aria-pressed', String(state.sound));
  document.querySelector(`input[name=after][value=${state.after}]`).checked = true;
  $('link').value = state.link;
  $('all-dates').checked = state.allDates;
  $('date').disabled = state.allDates;
  $('auto-check').checked = state.autoCheck;
}
$('set-heading').addEventListener('input', () => {
  state.heading = cleanName($('set-heading').value);
  $('heading').textContent = state.heading;
  persist();
});
$('set-seconds').addEventListener('input', () => {
  state.seconds = Number($('set-seconds').value);
  $('seconds-out').textContent = `${state.seconds} seconds`;
  persist();
});
document.querySelectorAll('input[name=after]').forEach((input) =>
  input.addEventListener('change', () => {
    state.after = input.value;
    persist();
  }),
);
function setSound(on) {
  state.sound = sounds.enabled = on;
  if (!on) sounds.stop();
  persist();
  renderSettings();
}
$('set-sound').addEventListener('change', () => setSound($('set-sound').checked));
$('mute').addEventListener('click', () => setSound(!state.sound));
$('set-confetti').addEventListener('change', () => {
  state.confetti = $('set-confetti').checked;
  persist();
});
$('reset').addEventListener('click', () => {
  if (!confirm('Erase the names, winners, sheet link and settings saved in this browser?')) return;
  erase();
  location.reload();
});

// ---- Tabs, full screen, keyboard ------------------------------------------

const TABS = ['names', 'winners', 'settings'];
function openTab(name, focus = false) {
  for (const tab of TABS) {
    $(`view-${tab}`).hidden = tab !== name;
    $(`tab-${tab}`).setAttribute('aria-selected', String(tab === name));
    $(`tab-${tab}`).tabIndex = tab === name ? 0 : -1;
  }
  if (focus) $(`tab-${name}`).focus();
}
TABS.forEach((name, i) => {
  $(`tab-${name}`).addEventListener('click', () => openTab(name));
  $(`tab-${name}`).addEventListener('keydown', (e) => {
    const step = { ArrowRight: 1, ArrowLeft: -1 }[e.key];
    if (step) openTab(TABS[(i + step + TABS.length) % TABS.length], true);
  });
});

function setPresenting(on) {
  document.body.classList.toggle('presenting', on);
  $('present').textContent = on ? 'Exit full screen' : 'Full screen';
}
function togglePresenting() {
  const on = !document.body.classList.contains('presenting');
  setPresenting(on);
  if (on) document.documentElement.requestFullscreen?.().catch(() => {});
  else if (document.fullscreenElement) document.exitFullscreen();
}
$('present').addEventListener('click', togglePresenting);
document.addEventListener('fullscreenchange', () => {
  if (!document.fullscreenElement) setPresenting(false);
});

document.addEventListener('keydown', (e) => {
  if (e.repeat || e.ctrlKey || e.metaKey || e.altKey) return;
  if (document.querySelector('dialog[open]') || e.target.closest('input, textarea, select, button, summary')) return;
  if (e.code === 'Space') {
    e.preventDefault();
    spin();
  } else if (e.key.toLowerCase() === 'f') togglePresenting();
  else if (e.key.toLowerCase() === 'm') setSound(!state.sound);
});

// ---- Empty wheel ----------------------------------------------------------

$('empty-sheet').addEventListener('click', () => {
  if (document.body.classList.contains('presenting')) togglePresenting();
  openTab('names');
  if (state.link) return getNames();
  $('link-details').open = true;
  $('link').focus();
  $('link').scrollIntoView({ block: 'center' });
});
$('empty-paste').addEventListener('click', openPaste);
$('empty-sample').addEventListener('click', () => addNames(sampleNames(300)));

// ---- Start ----------------------------------------------------------------

$('date').value = today();
$('link-details').open = !state.link;
openTab('names');
renderSettings();
renderNames();
renderWinners();
renderSheetStatus();
refreshWheel();
