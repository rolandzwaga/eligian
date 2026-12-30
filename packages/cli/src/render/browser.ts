/**
 * The installed Chrome or Edge for `eligian render` (spec 063), without a window, over its DevTools
 * protocol. Over a pipe: an open debugging port would let every program on the computer in.
 */
import { type ChildProcess, spawn } from 'node:child_process';
import { existsSync } from 'node:fs';
import * as fs from 'node:fs/promises';
import * as os from 'node:os';
import * as path from 'node:path';
import type { Readable, Writable } from 'node:stream';

export class BrowserError extends Error {
  override readonly name = 'BrowserError';
}

export interface Tab {
  readonly send: <T = unknown>(method: string, params?: object) => Promise<T>;
  /** The value of an expression in the page; a promise is awaited */
  readonly evaluate: <T>(expression: string) => Promise<T>;
  readonly once: (method: string) => Promise<unknown>;
  readonly on: (method: string, listener: (params: unknown) => void) => void;
}

export interface Browser {
  readonly openTab: () => Promise<Tab>;
  readonly close: () => Promise<void>;
}

/** Where the installers put them, the first that exists */
export function browserCandidates(
  platform: NodeJS.Platform = process.platform,
  env: NodeJS.ProcessEnv = process.env
): string[] {
  if (platform === 'win32') {
    const roots = [env.PROGRAMFILES, env['PROGRAMFILES(X86)'], env.LOCALAPPDATA];
    return ['Google\\Chrome\\Application\\chrome.exe', 'Microsoft\\Edge\\Application\\msedge.exe']
      .flatMap(file => roots.map(root => root && path.win32.join(root, file)))
      .filter((file): file is string => !!file);
  }
  if (platform === 'darwin') {
    return ['Google Chrome', 'Microsoft Edge', 'Chromium'].flatMap(name =>
      ['/Applications', path.posix.join(env.HOME ?? '/', 'Applications')].map(
        root => `${root}/${name}.app/Contents/MacOS/${name}`
      )
    );
  }
  const directories = (env.PATH ?? '').split(':').filter(Boolean);
  return [
    'google-chrome',
    'google-chrome-stable',
    'microsoft-edge',
    'microsoft-edge-stable',
    'chromium',
    'chromium-browser',
  ].flatMap(name => directories.map(directory => path.posix.join(directory, name)));
}

export function findBrowser(wanted?: string): string {
  if (wanted !== undefined) {
    if (existsSync(wanted)) return wanted;
    throw new BrowserError(`--browser: there is no file ${wanted}`);
  }
  const found = browserCandidates().find(file => existsSync(file));
  if (found) return found;
  throw new BrowserError(
    'no Chrome or Edge found. Install one, or name another Chromium browser with --browser <path>'
  );
}

const FLAGS = [
  '--headless=new',
  '--remote-debugging-pipe',
  '--no-first-run',
  '--no-default-browser-check',
  '--disable-extensions',
  '--disable-background-networking',
  '--disable-sync',
  '--hide-scrollbars',
  '--mute-audio',
  '--force-color-profile=srgb',
  // Without a GPU (a CI machine), Chrome gives a canvas no WebGL unless this allows it in software.
  // Unsafe is for pages of others: this browser opens the user's own presentation only
  '--enable-unsafe-swiftshader',
  // Two tabs work at the same time, and only one of them can be in front
  '--disable-background-timer-throttling',
  '--disable-backgrounding-occluded-windows',
  '--disable-renderer-backgrounding',
];

/** What the browser says when it cannot start: the last lines of its output */
const OUTPUT_LINES = 5;
const CLOSE_LIMIT_MS = 5000;

interface Message {
  readonly id?: number;
  readonly sessionId?: string;
  readonly method?: string;
  readonly params?: unknown;
  readonly result?: unknown;
  readonly error?: { readonly message: string };
}

interface Evaluated {
  readonly result: { readonly value?: unknown };
  readonly exceptionDetails?: {
    readonly text: string;
    readonly exception?: { readonly description?: string };
  };
}

export async function launchBrowser(executable: string): Promise<Browser> {
  const profile = await fs.mkdtemp(path.join(os.tmpdir(), 'eligian-browser-'));
  const child = spawn(executable, [...FLAGS, `--user-data-dir=${profile}`, 'about:blank'], {
    stdio: ['ignore', 'ignore', 'pipe', 'pipe', 'pipe'],
  });
  const connection = connect(child);
  const stopped = new Promise<void>(resolve => {
    child.once('exit', () => resolve());
    child.once('error', () => resolve());
  });

  const close = async () => {
    void connection.send('Browser.close').catch(() => {});
    let timer: ReturnType<typeof setTimeout> | undefined;
    const limit = new Promise<void>(resolve => {
      timer = setTimeout(resolve, CLOSE_LIMIT_MS);
    });
    await Promise.race([stopped, limit]);
    clearTimeout(timer);
    child.kill();
    // Windows keeps the files of a process for a moment after its end
    await fs.rm(profile, { recursive: true, force: true, maxRetries: 10 }).catch(() => {});
  };

  try {
    await connection.send('Browser.getVersion');
  } catch (error) {
    await close();
    throw error;
  }

  return {
    close,
    openTab: async () => {
      const { targetId } = await connection.send<{ targetId: string }>('Target.createTarget', {
        url: 'about:blank',
        newWindow: true,
      });
      const { sessionId } = await connection.send<{ sessionId: string }>('Target.attachToTarget', {
        targetId,
        flatten: true,
      });
      const send = <T>(method: string, params?: object) =>
        connection.send<T>(method, params, sessionId);
      const on = (method: string, listener: (params: unknown) => void) =>
        connection.listen(sessionId, method, listener);
      await send('Page.enable');
      await send('Runtime.enable');
      return {
        send,
        on,
        once: method => connection.once(sessionId, method),
        evaluate: async <T>(expression: string) => {
          const { result, exceptionDetails } = await send<Evaluated>('Runtime.evaluate', {
            expression,
            awaitPromise: true,
            returnByValue: true,
          });
          if (exceptionDetails) {
            throw new BrowserError(
              exceptionDetails.exception?.description ?? exceptionDetails.text
            );
          }
          return result.value as T;
        },
      };
    },
  };
}

/** The protocol over the pipe: JSON messages that end with a zero byte */
function connect(child: ChildProcess) {
  const [, , errors, input, output] = child.stdio as unknown as [
    null,
    null,
    Readable,
    Writable,
    Readable,
  ];
  let nextId = 1;
  let ended: BrowserError | undefined;
  const calls = new Map<
    number,
    { readonly resolve: (value: never) => void; readonly reject: (error: Error) => void }
  >();
  const listeners = new Map<string, Set<(params: unknown) => void>>();
  const waiting = new Set<(error: Error) => void>();

  let said = '';
  errors.setEncoding('utf8').on('data', (text: string) => {
    said = (said + text).slice(-4000);
  });

  const end = (reason: string) => {
    if (ended) return;
    const lines = said.trim().split('\n').slice(-OUTPUT_LINES).join('\n');
    ended = new BrowserError(`the browser ${reason}${lines ? `:\n${lines}` : ''}`);
    for (const { reject } of calls.values()) reject(ended);
    for (const reject of waiting) reject(ended);
    calls.clear();
    waiting.clear();
  };
  child.once('error', error => end(`did not start (${error.message})`));
  child.once('exit', () => end('stopped'));
  // A write to a browser that is gone; `exit` tells the rest
  input.on('error', () => {});
  output.on('error', () => {});

  const receive = (text: string) => {
    const message = JSON.parse(text) as Message;
    if (message.id !== undefined) {
      const call = calls.get(message.id);
      calls.delete(message.id);
      if (message.error) call?.reject(new BrowserError(message.error.message));
      else call?.resolve(message.result as never);
      return;
    }
    for (const listener of listeners.get(`${message.sessionId} ${message.method}`) ?? []) {
      listener(message.params);
    }
  };

  let parts: Buffer[] = [];
  output.on('data', (data: Buffer) => {
    let start = 0;
    for (let zero = data.indexOf(0); zero >= 0; zero = data.indexOf(0, start)) {
      parts.push(data.subarray(start, zero));
      const text = Buffer.concat(parts).toString('utf8');
      parts = [];
      start = zero + 1;
      receive(text);
    }
    if (start < data.length) parts.push(data.subarray(start));
  });

  const listen = (sessionId: string, method: string, listener: (params: unknown) => void) => {
    const key = `${sessionId} ${method}`;
    const known = listeners.get(key) ?? new Set();
    listeners.set(key, known.add(listener));
    return () => void known.delete(listener);
  };

  return {
    listen: (sessionId: string, method: string, listener: (params: unknown) => void) => {
      listen(sessionId, method, listener);
    },
    once: (sessionId: string, method: string) =>
      new Promise<unknown>((resolve, reject) => {
        if (ended) return reject(ended);
        waiting.add(reject);
        const remove = listen(sessionId, method, params => {
          remove();
          waiting.delete(reject);
          resolve(params);
        });
      }),
    send: <T>(method: string, params: object = {}, sessionId?: string) =>
      new Promise<T>((resolve, reject) => {
        if (ended) return reject(ended);
        const id = nextId++;
        calls.set(id, { resolve: resolve as (value: never) => void, reject });
        input.write(`${JSON.stringify({ id, method, params, sessionId })}\0`);
      }),
  };
}
