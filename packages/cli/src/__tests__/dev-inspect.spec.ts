/**
 * Spec 062 phase 5: `eligian_inspect` through `eligian dev` to a page and back. The page is a jsdom
 * window that runs what the server serves (the page agent of the build, the dev client, the bundle),
 * with an EventSource and a fetch over real HTTP.
 */
import * as fs from 'node:fs';
import * as http from 'node:http';
import * as os from 'node:os';
import * as path from 'node:path';
import { fileURLToPath } from 'node:url';
import { Effect } from 'effect';
import { JSDOM, VirtualConsole } from 'jsdom';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { type DevServer, startDevServer } from '../dev/dev-server.js';
import { readDevServerRecord } from '../dev/dev-server-record.js';
import { handle, type Parameters } from '../mcp/tools/inspect.js';
import { stubMissingBrowserApis } from '../smoke/dom-environment.js';
import { requireFreshBundle } from './fresh-bundle.js';

const FIXTURE = path.join(
  path.dirname(fileURLToPath(import.meta.url)),
  '__fixtures__',
  'lost-selection'
);

/** Nothing takes the class away: it is not there after a jump past its event. */
const LEAKY = `layout "./layout.html"
styles "./styles.css"

timeline "Show" in "#stage" using raf {
  route "late" at 3s
  at 1s..2s [ selectElement("#title") addClass("lit") ]
  at 3s..4s [ selectElement("#title") setElementContent("Late") ] [ selectElement("#title") setElementContent("Title") ]
}

timeline "Clean" in "#stage" using raf {
  at 0s..1s [ selectElement("#title") addClass("lit") ] [ selectElement("#title") removeClass("lit") ]
}
`;

interface Sent {
  readonly method?: string;
  readonly headers?: http.OutgoingHttpHeaders;
  readonly body?: string;
}

const send = (url: string, { method = 'GET', headers = {}, body }: Sent = {}) =>
  new Promise<{ status: number; text: string }>((resolve, reject) => {
    const request = http.request(url, { method, headers }, response => {
      let text = '';
      response.setEncoding('utf8');
      response.on('data', chunk => {
        text += chunk;
      });
      response.on('end', () => resolve({ status: response.statusCode ?? 0, text }));
    });
    request.on('error', reject);
    request.end(body);
  });

/** The browser: one tab with the page of the dev server. */
class Tab {
  loads = 0;
  private dom!: JSDOM;
  private stream: http.ClientRequest | undefined;
  private kept: Record<string, string> = {};

  constructor(private readonly url: string) {}

  async load(): Promise<void> {
    this.loads++;
    const { url } = this;
    const [page, client, bundle] = await Promise.all(
      ['', '__eligian/client.js', 'bundle.js'].map(async file => (await send(url + file)).text)
    );
    this.dom = new JSDOM(page, {
      runScripts: 'outside-only',
      pretendToBeVisual: true,
      url,
      virtualConsole: new VirtualConsole(),
    });
    const window = this.dom.window as unknown as Window & typeof globalThis;
    await vi.waitFor(() => expect(window.document.readyState).toBe('complete'));
    stubMissingBrowserApis(window);
    for (const [key, value] of Object.entries(this.kept)) window.sessionStorage.setItem(key, value);
    const listeners = new Map<string, (event: { data: string }) => void>();
    const globals = window as unknown as Record<string, unknown>;
    globals.EventSource = class {
      addEventListener = listeners.set.bind(listeners);
    };
    globals.fetch = (address: string, init: Sent) =>
      send(new URL(address, url).href, { ...init, headers: { origin: new URL(url).origin } });
    (window.navigator as unknown as { sendBeacon: () => boolean }).sendBeacon = () => true;
    window.eval(client);
    window.eval(bundle);
    window.document.dispatchEvent(new window.Event('DOMContentLoaded'));

    this.stream = http.get(`${url}__eligian/events`, response => {
      let text = '';
      response.setEncoding('utf8');
      response.on('data', async (chunk: string) => {
        text += chunk;
        const events = text.split('\n\n');
        text = events.pop() ?? '';
        for (const event of events) {
          const [, name, data] = /^event: (.*)\ndata: (.*)$/.exec(event) ?? [];
          if (!name) continue;
          listeners.get(name)?.({ data });
          // jsdom cannot navigate: the page asks for its reload once it has answered
          const message = JSON.parse(data);
          if (name === 'inspect' && ('reload' in message || 'check' in message))
            setTimeout(() => this.reload(), 50);
        }
      });
      response.on('error', () => {});
    });
    this.stream.on('error', () => {});
  }

  private async reload(): Promise<void> {
    this.kept = { ...this.dom.window.sessionStorage };
    this.close();
    await this.load();
  }

  close(): void {
    this.stream?.destroy();
    this.dom.window.close();
  }
}

describe('eligian_inspect', () => {
  let directory: string;
  let server: DevServer;
  let tab: Tab;

  const inspect = async (
    params: Omit<typeof Parameters.Type, 'path'> = {},
    file = 'main.eligian'
  ) =>
    Effect.runPromise(
      handle(
        { path: file, ...params },
        {
          ai: await import('effect/ai'),
          cwd: directory,
          versions: { compiler: '0', eligius: '0' },
        }
      )
    );

  beforeAll(async () => {
    requireFreshBundle();
    directory = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), 'eligian-inspect-')));
    fs.cpSync(FIXTURE, directory, { recursive: true });
    fs.writeFileSync(path.join(directory, 'leaky.eligian'), LEAKY);
    server = await startDevServer(path.join(directory, 'main.eligian'), { port: 0 });
    tab = new Tab(server.url);
  }, 30_000);

  afterAll(async () => {
    tab.close();
    await server.close();
    fs.rmSync(directory, { recursive: true, force: true });
  });

  it('says what to do without a dev server, and without a page', async () => {
    await expect(inspect({}, 'lib.eligian')).rejects.toMatchObject({
      _tag: 'ToolNotFound',
      message: expect.stringContaining('npx eligian dev lib.eligian'),
    });
    await expect(inspect()).rejects.toMatchObject({
      message: expect.stringContaining(`open ${server.url} in a browser`),
    });
  });

  it('records from the first operation after a reload, and finds what lost the selection', async () => {
    await tab.load();
    const first = await inspect();
    expect(first.notes[0]).toContain('The recording starts with this call');

    await inspect({ do: { reload: true } });
    const result = await inspect({ do: { seek: 3 }, trace: { failed: true } });

    expect(result.state).toMatchObject({ timeline: 'Show', duration: 6 });
    expect(result.failedOperations).toBe(1);
    expect(result.trace?.operations).toEqual([
      expect.objectContaining({
        operation: 'addClass',
        at: 'lib.eligian:4:3',
        selectionLostBy: expect.objectContaining({
          operation: 'clearOperationData',
          at: 'main.eligian:8:3',
        }),
      }),
    ]);
  }, 30_000);

  it('has the history of an element and the events', async () => {
    const { trace, events } = await inspect({ trace: { element: '#title' }, events: { limit: 1 } });

    expect(trace?.elements?.[0].history).toContainEqual(
      expect.objectContaining({ operation: 'addClass', changes: ['class: +lit'] })
    );
    expect(events?.shown).toHaveLength(1);
    expect(events?.total).toBeGreaterThan(1);
  });

  it('steps, and passes on what the presentation refuses', async () => {
    await inspect({ do: { seek: 1 } });
    const { state } = await inspect({ do: { step: 'next' } });
    expect(state).toMatchObject({ position: 2, playState: 'paused' });

    await expect(inspect({ do: { route: 'nowhere' } })).rejects.toMatchObject({
      message: expect.stringContaining("navigate('nowhere')"),
    });
  });

  it('answers only who has the secret, and believes only its own page', async () => {
    const { port, secret } = (await readDevServerRecord(path.join(directory, 'main.eligian')))!;
    const address = `${server.url}__eligian/inspect`;
    const status = async (url: string, headers: http.OutgoingHttpHeaders) =>
      (await send(url, { method: 'POST', headers, body: '{"reload":true}' })).status;
    const authorization = `Bearer ${secret}`;

    expect(await status(address, {})).toBe(403);
    expect(await status(address, { authorization: 'Bearer x' })).toBe(403);
    // Not from a website, and not under another host name
    expect(await status(address, { authorization, origin: 'http://evil.example' })).toBe(403);
    expect(await status(address, { authorization, host: `evil.example:${port}` })).toBe(403);
    expect(await status(`${address}/answer`, {})).toBe(403);
    expect(await status(`${address}/answer`, { origin: 'http://evil.example' })).toBe(403);
  });

  describe('the seek check', () => {
    let leaky: DevServer;
    let page: Tab;
    const check = (timeline?: string) =>
      inspect({ do: { seekCheck: true, ...(timeline ? { timeline } : {}) } }, 'leaky.eligian');

    beforeAll(async () => {
      leaky = await startDevServer(path.join(directory, 'leaky.eligian'), { port: 0 });
      page = new Tab(leaky.url);
      await page.load();
    }, 30_000);

    afterAll(async () => {
      page.close();
      await leaky.close();
    });

    it('names what a jump does not show, with the operation, and puts the page back', async () => {
      await inspect({ do: { pause: true } }, 'leaky.eligian');
      await inspect({ do: { seek: 1.5 } }, 'leaky.eligian');
      const loads = page.loads;

      const { seekCheck, state, notes } = await check();

      expect(seekCheck).toMatchObject({ timeline: 'Show', positions: 5, elements: 2, total: 1 });
      expect(seekCheck?.differences).toEqual([
        {
          element: '#title',
          what: 'class lit',
          position: 4,
          earlierPositions: [3, 2, 0],
          values: [
            {
              when: 'After playing',
              value: 'there',
              by: expect.objectContaining({ operation: 'addClass', at: 'leaky.eligian:6:39' }),
            },
            { when: 'After a jump from the start', value: 'not there' },
            { when: 'After a jump back from the end', value: 'not there' },
          ],
        },
      ]);
      // Three paths, the route, and once to put it back
      expect(page.loads - loads).toBe(5);
      expect(notes).toEqual([expect.stringContaining('loaded the page 4 times')]);
      expect(state).toMatchObject({ timeline: 'Show', playState: 'paused' });
      expect(state.position).toBeCloseTo(1.5, 1);
    }, 60_000);

    it('checks another timeline than the one that is open, and says which there are', async () => {
      const { seekCheck, state } = await check('Clean');
      expect(seekCheck).toMatchObject({ timeline: 'Clean', total: 0, differences: [] });
      expect(state.timeline).toBe('Show');

      await expect(check('Nowhere')).rejects.toMatchObject({
        message: expect.stringContaining('no timeline "Nowhere", only Show, Clean'),
      });
    }, 60_000);

    it('asks for one open page', async () => {
      const other = new Tab(leaky.url);
      await other.load();
      try {
        await expect(check()).rejects.toMatchObject({
          message: expect.stringContaining('close the other tabs'),
        });
      } finally {
        other.close();
      }
    }, 30_000);
  });

  it('forgets the secret when the server stops', async () => {
    const entry = path.join(directory, 'other.eligian');
    fs.copyFileSync(path.join(directory, 'main.eligian'), entry);
    const other = await startDevServer(entry, { port: 0 });
    expect(await readDevServerRecord(entry)).toBeDefined();

    await other.close();

    expect(await readDevServerRecord(entry)).toBeUndefined();
  }, 30_000);
});
