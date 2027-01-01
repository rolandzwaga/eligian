/**
 * Spec 068 phase 1: the language server of the extension and the compiler in a web worker, in a
 * real browser. A program has to compile to what the CLI makes of it, and the server has to
 * answer as in VS Code. Needs the build (dist/worker.js) and a Chrome or Edge; without a browser
 * it is skipped, but not in CI, whose runners have one.
 */
import { existsSync, readdirSync, readFileSync } from 'node:fs';
import * as http from 'node:http';
import type { AddressInfo } from 'node:net';
import { join, relative, resolve, sep } from 'node:path';
import { gzipSync } from 'node:zlib';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import type { Diagnostic } from 'vscode-languageserver';
import { compileFile } from '../../../cli/src/compile-file.js';
import {
  type Browser,
  browserCandidates,
  findBrowser,
  launchBrowser,
  type Tab,
} from '../../../cli/src/render/browser.js';

const WORKER = resolve(import.meta.dirname, '../../dist/worker.js');
const EXAMPLES = resolve(import.meta.dirname, '../../../../examples');
const hasBrowser = browserCandidates().some(file => existsSync(file)) || !!process.env.CI;

/** Every file of the examples, by its path in the playground */
const files: ReadonlyMap<string, string> = new Map(
  readdirSync(EXAMPLES, { recursive: true, withFileTypes: true })
    .filter(entry => entry.isFile())
    .map(entry => join(entry.parentPath, entry.name))
    .map(file => [`/examples/${relative(EXAMPLES, file).split(sep).join('/')}`, file] as const)
    .filter(([path]) => !/\/(node_modules|dist|errors)\/|\.bundle\//.test(path))
);
const textOf = (path: string) => readFileSync(files.get(path)!, 'utf8').replaceAll('\r\n', '\n');
const isProgram = (path: string) =>
  path.endsWith('.eligian') && !/^\s*library\s/m.test(textOf(path));
/** Imports that go round, on purpose */
const CYCLE = '/examples/libraries/nested/cycle-test.eligian';
const programs = [...files.keys()].filter(isProgram).filter(path => path !== CYCLE);

/**
 * The page's side: `files`, `compile`, and the language server protocol as `request` and `notify`.
 * `diagnostics(uri)` gives the last ones, undefined before the first.
 */
const CLIENT = `
  const worker = new Worker('/worker.js');
  const waiting = new Map();
  const reported = new Map();
  const failures = [];
  let ids = 0;
  worker.onerror = event => failures.push(event.message);
  worker.onmessage = ({ data }) => {
    if (data.playground || (data.id !== undefined && !data.method)) {
      waiting.get(data.id)?.(data.playground ? data : (data.error ?? data.result));
      waiting.delete(data.id);
    } else if (data.id !== undefined) {
      // What the server asks of the editor: no settings of its own, and yes to the rest
      const result = data.method === 'workspace/configuration' ? data.params.items.map(() => null) : null;
      worker.postMessage({ jsonrpc: '2.0', id: data.id, result });
    } else if (data.method === 'textDocument/publishDiagnostics') {
      reported.set(data.params.uri, data.params.diagnostics);
    }
  };
  const ask = message => new Promise(done => {
    waiting.set(++ids, done);
    worker.postMessage({ ...message, id: ids });
  });
  window.playground = {
    failures,
    files: message => worker.postMessage({ playground: 'files', ...message }),
    compile: path => ask({ playground: 'compile', path }),
    /** As the page asks: what comes back is for the frame */
    own: set => {
      worker.postMessage({ playground: 'files', set });
      return ask({ playground: 'compile', path: '/own/main.eligian', media: '/media' });
    },
    request: (method, params) => ask({ jsonrpc: '2.0', method, params }),
    notify: (method, params) => worker.postMessage({ jsonrpc: '2.0', method, params }),
    diagnostics: uri => reported.get(uri),
  };
`;

let server: http.Server;
let browser: Browser;
let tab: Tab;

/** An error of the page, without its stack: Vitest looks for the files in it */
const call = <T>(name: string, ...args: unknown[]) =>
  tab
    .evaluate<T>(`playground.${name}(${args.map(arg => JSON.stringify(arg)).join(', ')})`)
    .catch((error: Error) => expect.unreachable(error.message.split('\n')[0]));

async function openPage() {
  tab = await browser.openTab();
  const loaded = tab.once('Page.loadEventFired');
  await tab.send('Page.navigate', {
    url: `http://127.0.0.1:${(server.address() as AddressInfo).port}/`,
  });
  await loaded;
  // Bytes, as a browser gets them: a media file is not text
  await tab.evaluate(`Promise.all(${JSON.stringify([...files.keys()])}.map(async path => {
    playground.files({ set: { [path]: new Uint8Array(await (await fetch(path)).arrayBuffer()) } });
  }))`);
}

/** Actions have a random id */
const withoutIds = (config: unknown, root: string) =>
  JSON.parse(
    JSON.stringify(config)
      .replace(/[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}/g, 'id')
      .replaceAll(root, '/examples')
  );

describe('the download', () => {
  it('stays small enough for a phone', () => {
    expect(gzipSync(readFileSync(WORKER)).length).toBeLessThan(800 * 1024);
  });
});

describe.skipIf(!hasBrowser)('the playground worker in a browser', () => {
  beforeAll(async () => {
    server = http.createServer((request, response) => {
      const path = decodeURIComponent(request.url ?? '/');
      const file = path === '/worker.js' ? WORKER : files.get(path);
      if (path === '/') {
        response.setHeader('Content-Type', 'text/html');
        response.end(`<!doctype html><script>${CLIENT}</script>`);
      } else if (file) {
        if (path === '/worker.js') response.setHeader('Content-Type', 'text/javascript');
        response.end(readFileSync(file));
      } else response.writeHead(404).end();
    });
    await new Promise<void>(done => server.listen(0, '127.0.0.1', done));
    browser = await launchBrowser(findBrowser());
    await openPage();
  });

  afterAll(async () => {
    await browser?.close();
    server?.close();
    server?.closeAllConnections();
  });

  it('has programs to compile', () => {
    expect(programs.length).toBeGreaterThan(10);
  });

  it.each(programs)('compiles %s to the configuration of the CLI', async path => {
    const answer = await call<{ compiled?: { config: unknown }; error?: string }>('compile', path);
    expect(answer.error).toBeUndefined();
    const { config } = await compileFile(files.get(path)!);
    const root = JSON.stringify(EXAMPLES).slice(1, -1);
    expect(withoutIds(answer.compiled?.config, root)).toEqual(withoutIds(config, root));
  });

  it('says why a program does not compile', async () => {
    const { compiled, error } = await call<{ compiled?: unknown; error?: string }>(
      'compile',
      CYCLE
    );
    expect(compiled).toBeUndefined();
    expect(error).toContain('Circular dependency');
    expect((await call<{ error?: string }>('compile', '/none.eligian')).error).toContain('ENOENT');
  });

  const compileOwn = (program: string, more: Readonly<Record<string, string>>) => {
    const set = { '/own/main.eligian': program, ...more };
    return call<{ compiled?: object; css?: string[]; hostProblem?: object }>('own', set);
  };

  it('answers also when an address names a directory (F105)', async () => {
    const { compiled, css } = await compileOwn(
      'layout "./page.html"\nstyles "./page.css"\ntimeline "a" in "#a" using raf { at 0s..1s [ selectElement("#a") ] }',
      {
        '/own/page.html': '<div id="a"><img src="./pics"><img src="./"></div>',
        '/own/page.css': '#a { background: url("./pics") }',
        '/own/pics/a.png': 'x',
      }
    );
    expect(compiled).toBeDefined();
    expect(css).toHaveLength(1);
  });

  it('takes the imports of a host module from its code, not from comments and texts (F108)', async () => {
    const program =
      'extensions "./host.ts" { operation hello() }\ntimeline "a" in "body" using raf { at 0s..1s [ hello() ] }';
    const host = (code: string) => ({
      '/own/host.ts': `${code}\nexport const operations = { hello: (data: object) => data };`,
    });
    const mentioned = '// was: const d3 = require("d3")\nconst help = \'use require("d3")\';';
    expect(await compileOwn(program, host(mentioned))).toMatchObject({ host: {} });
    expect(await compileOwn(program, host('import "d3";'))).toMatchObject({
      hostProblem: { message: expect.stringContaining('"d3"') },
    });
  });

  it('answers as the language server in VS Code', async () => {
    const path = '/examples/quiz/main.eligian';
    const uri = `file://${path}`;
    const text = textOf(path);
    const reports = (expected: unknown) =>
      vi.waitFor(
        async () => {
          const diagnostics = await call<Diagnostic[] | undefined>('diagnostics', uri);
          expect(diagnostics?.map(({ message }) => message)).toEqual(expected);
        },
        { timeout: 20_000 }
      );
    const change = async (version: number, changed: string) => {
      await call('files', { set: { [path]: changed } });
      await call('notify', 'textDocument/didChange', {
        textDocument: { uri, version },
        contentChanges: [{ text: changed }],
      });
    };

    const folder = { uri: 'file:///examples/quiz', name: 'quiz' };
    const { capabilities } = await call<{ capabilities: object }>('request', 'initialize', {
      processId: null,
      rootUri: folder.uri,
      capabilities: {},
      workspaceFolders: [folder],
    });
    expect(capabilities).toMatchObject({ hoverProvider: true, renameProvider: expect.anything() });
    await call('notify', 'initialized', {});
    await call('notify', 'textDocument/didOpen', {
      textDocument: { uri, languageId: 'eligian', version: 1, text },
    });
    await reports([]);

    // The class comes from the stylesheet, so this one needs the files too
    expect(text).toContain('addClass("on")');
    await change(2, text.replace('addClass("on")', 'addClass("nope")'));
    await reports([expect.stringContaining("Unknown CSS class: 'nope'")]);
    await change(3, text);
    await reports([]);

    const line = text.split('\n').findIndex(each => each.includes('addClass('));
    const at = { line, character: text.split('\n')[line].indexOf('addClass(') };
    const where = { textDocument: { uri }, position: at };
    const { items } = await call<{ items: { label: string }[] }>(
      'request',
      'textDocument/completion',
      where
    );
    expect(items.map(({ label }) => label)).toContain('addClass (operation)');
    expect(JSON.stringify(await call('request', 'textDocument/hover', where))).toContain(
      'addClass'
    );

    expect(await tab.evaluate('playground.failures')).toEqual([]);
  });
});
