/**
 * Connects a page of `eligian present` to the server (spec 067, phase 5). Built as
 * `dist/present-page.js` and served in front of the bundle: a `BroadcastChannel` of Eligius, or of
 * the speaker view, then reaches the other devices.
 *
 * Down it uses server-sent events, up `POST`. A phone that slept or lost the network connects
 * again and says what it had last.
 */
import type { Line } from '../room.js';

const RETRY_MS = 2000;
/** The server says something every 10 seconds; after this silence the connection is gone */
const MAX_SILENCE_MS = 25_000;
/** A message waits this many times for the network to come back */
const MAX_TRIES = 15;

interface RelayedChannel {
  readonly name: string;
  readonly line: Line;
  onmessage: ((event: { readonly data: unknown }) => void) | null;
}

function connectToRelay(script: HTMLScriptElement): void {
  const { role } = script.dataset;
  const address = (name: string) => new URL(name, script.src);
  const page = Array.from(crypto.getRandomValues(new Uint32Array(4)), part =>
    part.toString(36)
  ).join('-');
  const channels = new Set<RelayedChannel>();
  if (role === 'speaker') Object.assign(window, { __eligianRemote: true });

  let last: string | undefined;
  let heard = Date.now();
  let events: EventSource | undefined;
  let retry: ReturnType<typeof setTimeout> | undefined;
  let connected = () => {};
  /** One after the other, so that they arrive in order; the first waits for the connection */
  let posted = new Promise<void>(resolve => {
    connected = resolve;
  });

  const connect = () => {
    clearTimeout(retry);
    heard = Date.now();
    events?.close();
    const url = address('events');
    url.searchParams.set('page', page);
    if (last !== undefined) url.searchParams.set('last', last);
    events = new EventSource(url);
    events.addEventListener('ready', event => {
      heard = Date.now();
      last = (event as MessageEvent).lastEventId;
      connected();
    });
    events.addEventListener('alive', () => {
      heard = Date.now();
    });
    events.addEventListener('message', event => {
      heard = Date.now();
      last = event.lastEventId;
      const { line, data } = JSON.parse(event.data);
      for (const channel of channels) if (channel.line === line) channel.onmessage?.({ data });
    });
    events.addEventListener('error', () => {
      // The browser tries again by itself, but not after an answer such as 503
      if (events?.readyState === EventSource.CLOSED) retry = setTimeout(connect, RETRY_MS);
    });
  };
  // A phone that lost the network, or slept, does not always notice that its connection is gone
  const check = () => {
    if (document.visibilityState === 'visible' && Date.now() - heard > MAX_SILENCE_MS) connect();
  };
  document.addEventListener('visibilitychange', check);
  setInterval(check, 5000);

  const post = async (line: Line, data: unknown) => {
    const url = address('messages');
    url.searchParams.set('page', page);
    const request = {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ line, data }),
    };
    for (let tries = 1; ; tries++) {
      try {
        const response = await fetch(url, request);
        if (!response.ok) console.warn(`A message was not passed on: ${await response.text()}`);
        return;
      } catch (error) {
        // What the speaker view asks is old by then
        if (line === 'speaker' || tries === MAX_TRIES) throw error;
        await new Promise(resolve => setTimeout(resolve, 1000));
      }
    }
  };

  const lineOf = (name: string): Line | undefined =>
    name.startsWith('eligius:')
      ? 'messages'
      : name.startsWith('eligian-speaker:') && script.dataset.speaker !== undefined
        ? 'speaker'
        : undefined;
  const NativeChannel = window.BroadcastChannel;
  // Called with `new`, so not an arrow function
  function RelayingChannel(name: string) {
    const line = lineOf(String(name));
    if (!line) return new NativeChannel(name);
    const channel = {
      name,
      line,
      onmessage: null,
      postMessage: (data: unknown) => {
        posted = posted
          .then(() => post(line, data))
          .catch(() => console.warn('A message was not passed on: no connection'));
      },
      close: () => void channels.delete(channel),
    };
    channels.add(channel);
    return channel;
  }
  if (NativeChannel) RelayingChannel.prototype = NativeChannel.prototype;
  Object.assign(window, { BroadcastChannel: RelayingChannel });
  connect();
}

connectToRelay(document.currentScript as HTMLScriptElement);
