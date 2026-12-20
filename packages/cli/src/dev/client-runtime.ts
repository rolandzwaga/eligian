/**
 * The browser side of `eligian dev` (audit idea #23), served at
 * `/__eligian/client.js` and added to the bundle's index.html.
 *
 * Server-sent events from `/__eligian/events`:
 * - `reload`: the program changed. The current timeline, position and play
 *   state are kept in sessionStorage, the page reloads, and the new engine
 *   (`window.EligiusBundled.ready`) is switched / seeked back there.
 * - `css` (`{ css }`): only stylesheets changed, so the page's <style> is
 *   replaced in place; the presentation keeps running.
 * - `build-error` (`{ message }`): the build failed; an overlay shows why
 *   until the next successful build (`ok`).
 *
 * Runtime reports, posted to `/__eligian/runtime` with the page's `buildId`
 * (the `data-build-id` of the client's script tag; spec 058 phase 4, FR-016 /
 * FR-039), at most 50 per page load and then one notice:
 * - `engine-error`: an engine `error` event, through a `window.__eligianDevHooks`
 *   hook the bundle runs before `engine.init()`; printed here once, because
 *   subscribing stops Eligius' own logging of it. The same hook wraps
 *   `engine.init()`: a rejection (an init operation failed, spec 060 FR-022) is
 *   posted once as an `engine-error` without `actionId`, and is not posted again
 *   as a `console-error` or `unhandled-rejection`.
 * - `console-error` / `console-warn`: every `console.error` / `console.warn`
 *   call (still passed through); Eligius' selector warning as `selector-miss`.
 * - `window-error` / `unhandled-rejection`: `window` `error` and
 *   `unhandledrejection` events.
 */
import { SELECTOR_MISS } from '../smoke/engine-error-format.js';

export const DEV_CLIENT_SCRIPT = `(() => {
  const KEY = 'eligian-dev-playhead';
  const OVERLAY = 'eligian-dev-overlay';

  // Runtime reports to the dev server
  const BUILD = ((document.currentScript || document.querySelector('script[data-build-id]')) || {}).dataset?.buildId || '';
  const RUNTIME = '/__eligian/runtime';
  const MAX_REPORTS = 50;
  const SELECTOR_MISS = /${SELECTOR_MISS.source}/;
  let reports = 0;
  let posting = false;

  function describe(value) {
    if (value instanceof Error) return value.message;
    return typeof value === 'string' ? value : String(value);
  }

  function post(report) {
    if (posting || reports > MAX_REPORTS) return;
    posting = true;
    try {
      reports++;
      const sent = reports > MAX_REPORTS
        ? { kind: 'console-error', message: 'eligian dev: more errors not forwarded' }
        : report;
      const body = JSON.stringify({ ...sent, buildId: BUILD });
      if (typeof navigator.sendBeacon === 'function') navigator.sendBeacon(RUNTIME, body);
      else fetch(RUNTIME, { method: 'POST', body, keepalive: true }).catch(() => {});
    } catch {
      // a failing poster never throws into the page, and never reports itself
    } finally {
      posting = false;
    }
  }

  // Errors already posted as an engine-error (a rejected engine.init()) are not posted again
  const reported = new WeakSet();
  const isReported = value => !!value && typeof value === 'object' && reported.has(value);

  const original = { error: console.error, warn: console.warn };
  console.error = (...args) => {
    if (!args.some(isReported)) post({ kind: 'console-error', message: args.map(describe).join(' ') });
    return original.error.apply(console, args);
  };
  console.warn = (...args) => {
    const message = args.map(describe).join(' ');
    const miss = SELECTOR_MISS.exec(message);
    post(miss ? { kind: 'selector-miss', message, selector: miss[1] } : { kind: 'console-warn', message });
    return original.warn.apply(console, args);
  };
  window.addEventListener('error', event => post({
    kind: 'window-error',
    message: event.message || describe(event.error),
    source: event.filename,
    line: event.lineno,
    column: event.colno,
  }));
  window.addEventListener('unhandledrejection', event => {
    if (isReported(event.reason)) return;
    post({ kind: 'unhandled-rejection', message: describe(event.reason) });
  });
  (window.__eligianDevHooks = window.__eligianDevHooks || []).push(engine => {
    // A failing init operation (the init block, spec 060) rejects engine.init() instead of
    // emitting 'error': posted here once, without an actionId (the server locates it)
    const init = typeof engine.init === 'function' ? engine.init.bind(engine) : undefined;
    if (init) engine.init = () => init().catch(error => {
      if (error && typeof error === 'object') reported.add(error);
      post({
        kind: 'engine-error',
        message: describe(error),
        phase: 'start',
        operationSystemName: error?.operationSystemName,
        operationIndex: error?.operationIndex,
        operationPath: error?.operationPath,
        timelineUri: engine.currentTimelineUri,
        position: engine.position,
      });
      throw error;
    });
    engine.on('error', error => {
      // Subscribing stops Eligius' own logging, so the error is printed here (not posted again)
      original.error.call(console, '[eligian dev] ' + error.message, error.cause);
      const cause = error.cause;
      post({
        kind: 'engine-error',
        message: (cause instanceof Error ? cause.message : String(cause ?? '')) || error.message,
        actionId: error.actionId,
        actionName: error.actionName,
        phase: error.phase,
        operationSystemName: error.operationSystemName,
        operationIndex: error.operationIndex,
        operationPath: error.operationPath,
        timelineUri: engine.currentTimelineUri,
        position: engine.position,
      });
    });
  });

  function showError(message) {
    let overlay = document.getElementById(OVERLAY);
    if (!overlay) {
      overlay = document.createElement('div');
      overlay.id = OVERLAY;
      overlay.style.cssText = 'position:fixed;inset:0;z-index:2147483647;overflow:auto;padding:24px;background:rgba(20,20,24,0.94);color:#f8f8f2;font:13px/1.5 ui-monospace,Consolas,monospace';
      document.body.appendChild(overlay);
    }
    overlay.innerHTML = '';
    const title = document.createElement('div');
    title.textContent = 'eligian dev: the build failed (fix the file to continue)';
    title.style.cssText = 'color:#ff6b6b;font-weight:bold;margin-bottom:12px';
    const text = document.createElement('pre');
    text.textContent = message;
    text.style.cssText = 'white-space:pre-wrap;margin:0';
    overlay.append(title, text);
  }

  function hideError() {
    document.getElementById(OVERLAY)?.remove();
  }

  async function engine() {
    const bundled = window.EligiusBundled;
    return bundled && bundled.ready ? bundled.ready.catch(() => undefined) : undefined;
  }

  // Back to where the previous page was
  const saved = sessionStorage.getItem(KEY);
  if (saved) {
    sessionStorage.removeItem(KEY);
    const resume = async () => {
      const current = await engine();
      if (!current) return;
      const { uri, position, playing } = JSON.parse(saved);
      try {
        if (uri && uri !== current.currentTimelineUri) await current.switchTimeline(uri, position);
        else await current.seek(position);
        if (!playing) current.pause();
        console.info('[eligian dev] resumed at ' + uri + ' ' + position + 's');
      } catch (error) {
        console.warn('[eligian dev] could not resume:', error);
      }
    };
    if (document.readyState === 'loading') {
      document.addEventListener('DOMContentLoaded', () => setTimeout(resume, 0));
    } else {
      setTimeout(resume, 0);
    }
  }

  const events = new EventSource('/__eligian/events');
  events.addEventListener('reload', async () => {
    const current = await engine();
    if (current) {
      sessionStorage.setItem(KEY, JSON.stringify({
        uri: current.currentTimelineUri,
        position: current.position,
        playing: current.playState === 'playing',
      }));
    }
    location.reload();
  });
  events.addEventListener('css', event => {
    const style = document.querySelector('head style');
    if (style) style.textContent = JSON.parse(event.data).css;
    hideError();
  });
  events.addEventListener('build-error', event => showError(JSON.parse(event.data).message));
  events.addEventListener('ok', hideError);
})();
`;
