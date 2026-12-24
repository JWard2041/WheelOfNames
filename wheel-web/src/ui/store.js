const KEY = 'wheel-of-names/1';

const DEFAULTS = {
  entries: [],
  history: [],
  link: '',
  allDates: false,
  autoCheck: false,
  columns: null,
  /** What the sheet names on the wheel came from: {key, date, at}. */
  loaded: null,
  heading: 'Who will be picked?',
  seconds: 8,
  after: 'ask',
  sound: true,
  confetti: true,
};

const isEntry = (e) => e && typeof e.id === 'string' && typeof e.name === 'string' && e.name !== '';

/** Read saved state, falling back to the default for anything missing or damaged. */
export function load(storage = localStorage) {
  const state = structuredClone(DEFAULTS);
  let saved;
  try {
    saved = JSON.parse(storage.getItem(KEY)) ?? {};
  } catch {
    return state;
  }
  for (const key of Object.keys(DEFAULTS)) {
    const fallback = DEFAULTS[key];
    const value = saved[key];
    if (fallback === null ? value && typeof value === 'object' : typeof value === typeof fallback) state[key] = value;
  }
  state.entries = Array.isArray(state.entries) ? state.entries.filter(isEntry) : [];
  state.history = Array.isArray(state.history) ? state.history.filter(isEntry) : [];
  state.seconds = Math.min(30, Math.max(3, Math.round(state.seconds) || DEFAULTS.seconds));
  if (!['ask', 'remove', 'keep'].includes(state.after)) state.after = DEFAULTS.after;
  return state;
}

/** @returns {boolean} false when the browser refused to save. */
export function save(state, storage = localStorage) {
  try {
    storage.setItem(KEY, JSON.stringify(state));
    return true;
  } catch {
    return false;
  }
}

export function erase(storage = localStorage) {
  storage.removeItem(KEY);
}
