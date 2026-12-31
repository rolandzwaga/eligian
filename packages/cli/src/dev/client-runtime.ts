/**
 * The browser side of `eligian dev` (audit idea #23), served at
 * `/__eligian/client.js` and added to the bundle's index.html.
 *
 * Server-sent events from `/__eligian/events?build=<buildId>`:
 * - `reload`: the program changed, or the page has a build that this server does not know (a tab
 *   that stayed open while `eligian dev` was started again). The current timeline, position and play
 *   state are kept in sessionStorage, the page reloads, and the new engine
 *   (`window.EligiusBundled.ready`) is switched / seeked back there.
 *   The kept playhead wins over a route hash (`#/name`; spec 061 phase 3, FR-010): the hash is
 *   taken away before the engine reads it, and afterwards the URL names the current route or none.
 *   When the playhead cannot be restored (FR-016): a timeline that is gone goes to the route the
 *   hash named, or stays at the start; an engine that failed to start keeps the playhead and the
 *   hash for the next reload. Without a kept playhead the URL is left alone (FR-011).
 * - `css` (`{ css }`): only stylesheets changed, so the page's <style> is
 *   replaced in place; the presentation keeps running.
 * - `build-error` (`{ message }`): the build failed; an overlay shows why
 *   until the next successful build (`ok`).
 * - `message` (`{ channel, data }`): what another presentation sent (spec 067). Here a channel of
 *   Eligius goes through the server, so that it also reaches the other programs of this command,
 *   which have another address: what the page sends is posted to `/__eligian/messages`, in order,
 *   once the events arrive (the answer to a post must not be missed).
 * - `inspect` / `inspect-keep`: requests of `eligian_inspect`, for `page-agent.ts`.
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
 *
 * `console-error`, `console-warn` and `unhandled-rejection` also carry the cause and the failing
 * operation of an error (spec 061 phase 3, FR-012): `details` has the contract of `errorDetails`
 * (`smoke/engine-error-format.ts`), written again because the page cannot import it. Both run the
 * cases of `__tests__/error-details-cases.ts`.
 */

import { SELECTOR_MISS } from '../smoke/engine-error-format.js';
import { PLAYHEAD_KEY } from './inspect-messages.js';

export const DEV_CLIENT_SCRIPT = `(() => {
  const KEY = '${PLAYHEAD_KEY}';
  const OVERLAY = 'eligian-dev-overlay';

  // Runtime reports to the dev server
  const BUILD = ((document.currentScript || document.querySelector('script[data-build-id]')) || {}).dataset?.buildId || '';
  const RUNTIME = '/__eligian/runtime';
  const MAX_REPORTS = 50;
  const SELECTOR_MISS = /${SELECTOR_MISS.source}/;
  let reports = 0;
  let posting = false;

  function describe(value) {
    try {
      return value instanceof Error ? String(value.message) : String(value);
    } catch {
      return Object.prototype.toString.call(value);
    }
  }

  // What the Errors among the values carry beyond the message (JSON leaves out the undefined fields)
  function details(values, message) {
    const seen = new Set();
    const texts = [];
    let operation;
    for (const value of values) {
      let current = value;
      while (current instanceof Error && !seen.has(current)) {
        seen.add(current);
        if (!operation && typeof current.operationSystemName === 'string') operation = current;
        current = current.cause;
        const text = current instanceof Error ? current.message : current;
        if (typeof text === 'string' && ![message, ...texts].some(taken => taken.includes(text))) texts.push(text);
      }
    }
    return {
      cause: texts.length > 0 ? texts.join(': ') : undefined,
      operationSystemName: operation?.operationSystemName,
      operationIndex: operation?.operationIndex,
      operationPath: operation?.operationPath,
    };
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
    const message = args.map(describe).join(' ');
    if (!args.some(isReported)) post({ kind: 'console-error', message, ...details(args, message) });
    return original.error.apply(console, args);
  };
  console.warn = (...args) => {
    const message = args.map(describe).join(' ');
    const miss = SELECTOR_MISS.exec(message);
    post(miss ? { kind: 'selector-miss', message, selector: miss[1] } : { kind: 'console-warn', message, ...details(args, message) });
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
    const message = describe(event.reason);
    post({ kind: 'unhandled-rejection', message, ...details([event.reason], message) });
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
        message: describe(cause ?? '') || error.message,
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

  const isRouteHash = () => location.hash.startsWith('#/');
  const setHash = hash => history.replaceState(history.state, '', location.pathname + location.search + hash);

  // Back to where the previous page was
  const saved = sessionStorage.getItem(KEY);
  if (saved) {
    sessionStorage.removeItem(KEY);
    // Now, not in resume(): the bundle's deferred module has not run yet, so its engine never reads the hash
    const removed = isRouteHash() ? location.hash : '';
    if (removed) setHash('');
    const resume = async () => {
      const current = await engine();
      if (!current) {
        // The engine failed to start: the reload after the fix resumes here
        sessionStorage.setItem(KEY, saved);
        if (removed || isRouteHash()) setHash(removed);
        return;
      }
      const { uri, position, playing } = JSON.parse(saved);
      try {
        if (uri && uri !== current.currentTimelineUri) await current.switchTimeline(uri, position);
        else await current.seek(position);
        if (!playing) current.pause();
        console.info('[eligian dev] resumed at ' + uri + ' ' + position + 's');
      } catch (error) {
        console.warn('[eligian dev] could not resume:', error);
        const route = removed.slice(2).split('/')[0];
        if (route && (current.routes || []).some(candidate => candidate.name === route)) {
          await current.navigate(route, { history: 'replace' })
            .catch(failure => console.warn('[eligian dev] could not resume:', failure));
        }
        if (!playing) current.pause();
      }
      // Eligius does not write the URL for "no route": the hash its init() wrote would stay
      if (current.currentRoute === undefined && isRouteHash()) setHash('');
    };
    if (document.readyState === 'loading') {
      document.addEventListener('DOMContentLoaded', () => setTimeout(resume, 0));
    } else {
      setTimeout(resume, 0);
    }
  }

  const PAGE = Array.from(crypto.getRandomValues(new Uint32Array(4)), part => part.toString(36)).join('-');
  const events = new EventSource('/__eligian/events?build=' + BUILD + '&page=' + PAGE);
  const channels = new Set();
  let posted = new Promise(resolve => events.addEventListener('open', resolve, { once: true }));
  const NativeChannel = window.BroadcastChannel;
  window.BroadcastChannel = function (name) {
    if (!String(name).startsWith('eligius:')) return new NativeChannel(name);
    const channel = {
      name,
      onmessage: null,
      postMessage(data) {
        const body = JSON.stringify({ from: PAGE, channel: name, data });
        posted = posted
          .then(() => fetch('/__eligian/messages', { method: 'POST', body }))
          .catch(() => {});
      },
      close: () => channels.delete(channel),
    };
    channels.add(channel);
    return channel;
  };
  if (NativeChannel) window.BroadcastChannel.prototype = NativeChannel.prototype;
  events.addEventListener('message', event => {
    const { channel, data } = JSON.parse(event.data);
    for (const open of channels) if (open.name === channel) open.onmessage?.({ data });
  });
  events.addEventListener('reload', async () => {
    // An engine that has not started has no playhead to keep, and may never start
    const current = await Promise.race([engine(), new Promise(resolve => setTimeout(resolve, 0))]);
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
  // eligian_inspect (page-agent.ts, served in front of this script)
  events.addEventListener('inspect', event => window.__eligianInspect?.answer(JSON.parse(event.data)));
  events.addEventListener('inspect-keep', () => window.__eligianInspect?.keep());
})();
`;
