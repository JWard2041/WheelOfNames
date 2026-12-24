let requests = 0;

/**
 * Load a table from Google Sheets as a script that calls back with the data.
 * fetch() would be simpler, but Google refuses it from a page opened from disk,
 * which is how this page is normally used.
 * @param {(callback:string) => string} urlFor builds the address, given the callback's name
 */
export function loadGoogleTable(urlFor, signal) {
  return new Promise((resolve, reject) => {
    const callback = `wheelReply${++requests}`;
    const script = document.createElement('script');
    const finish = (settle, value) => {
      script.remove();
      // Left in place as a no-op, so an answer that turns up late isn't an error.
      window[callback] = () => {};
      settle(value);
    };
    window[callback] = (data) => finish(resolve, data);
    script.onerror = () => finish(reject, new TypeError('The sheet did not load'));
    script.onload = () => finish(reject, new TypeError('The sheet sent no data'));
    signal.addEventListener('abort', () => finish(reject, signal.reason), { once: true });
    script.referrerPolicy = 'no-referrer';
    script.src = urlFor(callback);
    document.head.append(script);
  });
}
