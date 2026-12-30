/**
 * PreviewPanel regression tests (2026-10-22 audit, medium findings):
 *
 * - #44 localResourceRoots omitted the document directory (loose files, no
 *   workspace) and any directory outside the workspace that media or CSS url()
 *   assets live in, so the webview silently refused to load them.
 * - #47 CSS removed from the .eligian source stayed injected in the preview
 *   (removeCSS had no caller) and stayed watched for hot-reload.
 * - #49 Overlapping compiles applied results out of order: an older compile
 *   that finished last overwrote the newer config.
 */

import * as fs from 'node:fs';
import * as os from 'node:os';
import * as path from 'node:path';
import { fileURLToPath } from 'node:url';
import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';

interface MockUri {
  scheme: string;
  fsPath: string;
  path: string;
  toString(): string;
}

interface CompileResult {
  success: boolean;
  config: Record<string, unknown> | null;
  errors: Array<{ message: string; severity: 'error' | 'warning' }>;
  timestamp: number;
  host?: {
    path: string;
    operations: string[];
    controllers: string[];
    functions: string[];
    renderers: string[];
    choreographies: string[];
    setup: boolean;
  };
  templates?: Record<string, string>;
}

interface PendingCompile {
  resolve(result: CompileResult): void;
}

type PanelEvent =
  | { kind: 'message'; message: { type: string; payload?: any } }
  | { kind: 'options'; roots: string[] };

interface MockWebview {
  options: { localResourceRoots?: MockUri[] };
  events: PanelEvent[];
  messages(): Array<{ type: string; payload?: any }>;
}

const h = vi.hoisted(() => ({
  workspaceFolders: undefined as undefined | Array<{ uri: { fsPath: string } }>,
  webviews: [] as MockWebview[],
  pendingCompiles: [] as PendingCompile[],
  watcherChangeHandlers: [] as Array<(uri: { fsPath: string }) => void>,
  trusted: true as boolean,
  warnings: [] as string[],
  watches: new Set<string>(),
  onFileChange: (): void => {},
}));

vi.mock('vscode', async () => {
  const nodePath = await import('node:path');

  const file = (p: string): MockUri => ({
    scheme: 'file',
    fsPath: p,
    path: p,
    toString: () => `file:///${p.replace(/\\/g, '/')}`,
  });

  const createWebviewPanel = (
    _viewType: string,
    _title: string,
    _column: number,
    initialOptions: { localResourceRoots?: MockUri[] }
  ) => {
    const events: PanelEvent[] = [];
    let options = initialOptions;
    const webview = {
      html: '',
      cspSource: 'vscode-resource:',
      events,
      get options() {
        return options;
      },
      set options(next: { localResourceRoots?: MockUri[] }) {
        options = next;
        events.push({
          kind: 'options',
          roots: (next.localResourceRoots ?? []).map(uri => uri.fsPath),
        });
      },
      messages: () =>
        events
          .filter((e): e is Extract<PanelEvent, { kind: 'message' }> => e.kind === 'message')
          .map(e => e.message),
      asWebviewUri: (uri: MockUri): MockUri => ({
        scheme: 'vscode-webview',
        fsPath: uri.fsPath,
        path: uri.fsPath,
        toString: () => `vscode-webview://test/${encodeURIComponent(uri.fsPath)}`,
      }),
      postMessage: async (message: { type: string }) => {
        events.push({ kind: 'message', message });
        return true;
      },
      onDidReceiveMessage: () => ({ dispose: () => {} }),
    };
    h.webviews.push(webview);
    const disposeCallbacks: Array<() => void> = [];
    return {
      webview,
      onDidDispose: (cb: () => void) => {
        disposeCallbacks.push(cb);
        return { dispose: () => {} };
      },
      reveal: () => {},
      dispose: () => {
        for (const cb of disposeCallbacks) cb();
      },
    };
  };

  return {
    Uri: {
      file,
      joinPath: (base: MockUri, ...parts: string[]) => file(nodePath.join(base.fsPath, ...parts)),
    },
    ViewColumn: { Beside: 2 },
    RelativePattern: class {
      constructor(
        public base: string,
        public pattern: string
      ) {}
    },
    window: {
      createWebviewPanel,
      showWarningMessage: (text: string) => {
        h.warnings.push(text);
        return Promise.resolve(undefined);
      },
      showErrorMessage: () => Promise.resolve(undefined),
    },
    workspace: {
      get workspaceFolders() {
        return h.workspaceFolders;
      },
      get isTrusted() {
        return h.trusted;
      },
      getWorkspaceFolder: () => undefined,
      createFileSystemWatcher: () => ({
        onDidCreate: () => ({ dispose: () => {} }),
        onDidChange: (handler: (uri: { fsPath: string }) => void) => {
          h.watcherChangeHandlers.push(handler);
          return { dispose: () => {} };
        },
        onDidDelete: () => ({ dispose: () => {} }),
        dispose: () => {},
      }),
    },
    languages: {
      createDiagnosticCollection: () => ({ set: () => {}, dispose: () => {} }),
    },
    Range: class {},
    Diagnostic: class {},
    DiagnosticSeverity: { Error: 0, Warning: 1 },
  };
});

vi.mock('../CompilationService.js', () => ({
  CompilationService: class {
    compile(): Promise<CompileResult> {
      return new Promise(resolve => {
        h.pendingCompiles.push({ resolve });
      });
    }
  },
}));

vi.mock('../FileWatcher.js', () => ({
  FileWatcher: class {
    constructor(onChange: () => void) {
      h.onFileChange = onChange;
    }
    watch(files: Iterable<string>): void {
      h.watches = new Set(files);
    }
    dispose(): void {
      h.watches.clear();
    }
  },
}));

import * as vscode from 'vscode';
import { generateCSSId } from '../../css-loader.js';
import { HostBundler } from '../host-bundler.js';
import { PreviewPanel } from '../PreviewPanel.js';
import { isPathWithin } from '../resource-roots.js';

// Package root: the panel reads src/extension/preview/templates/preview.html from it
const extensionRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../../..');

let tmp: string;
let projectDir: string;
let documentPath: string;
let panel: PreviewPanel | undefined;

function okResult(config: Record<string, unknown>): CompileResult {
  return { success: true, config, errors: [], timestamp: Date.now() };
}

function openPanel(): MockWebview {
  panel = new PreviewPanel(
    vscode.Uri.file(documentPath) as unknown as vscode.Uri,
    vscode.Uri.file(extensionRoot) as unknown as vscode.Uri
  );
  return h.webviews[h.webviews.length - 1];
}

// A compile reaches the webview only after real file I/O (the CSS files are
// read from a fresh temp dir). Under the parallel `pnpm test` run that can take
// longer than vi.waitFor's 1 s default, which made this spec flaky; the waits
// get 5 s and the tests room for several of them.
const IO_WAIT = { timeout: 5000 };
vi.setConfig({ testTimeout: 20_000 });

/** Resolve the n-th compile request (0-based) and wait until `isDone` holds. */
async function finishCompile(
  webview: MockWebview,
  index: number,
  result: CompileResult,
  isDone: (webview: MockWebview) => boolean
): Promise<void> {
  await vi.waitFor(() => expect(h.pendingCompiles.length).toBeGreaterThan(index), IO_WAIT);
  h.pendingCompiles[index].resolve(result);
  await vi.waitFor(() => expect(isDone(webview)).toBe(true), IO_WAIT);
}

function rootsOf(webview: MockWebview): string[] {
  return (webview.options.localResourceRoots ?? []).map(uri => uri.fsPath);
}

function covered(roots: readonly string[], filePath: string): boolean {
  return roots.some(root => isPathWithin(filePath, root));
}

function cssLoadIds(webview: MockWebview): string[] {
  return webview
    .messages()
    .filter(m => m.type === 'css-load')
    .map(m => m.payload.cssId);
}

function cssRemoveIds(webview: MockWebview): string[] {
  return webview
    .messages()
    .filter(m => m.type === 'css-remove')
    .map(m => m.payload.cssId);
}

function initializeCount(webview: MockWebview): number {
  return webview.messages().filter(m => m.type === 'initialize').length;
}

beforeEach(() => {
  tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'eligian-preview-'));
  projectDir = path.join(tmp, 'project');
  fs.mkdirSync(projectDir, { recursive: true });
  documentPath = path.join(projectDir, 'story.eligian');
  fs.writeFileSync(documentPath, '');
  h.workspaceFolders = undefined;
  h.webviews.length = 0;
  h.pendingCompiles.length = 0;
  h.watcherChangeHandlers.length = 0;
  h.watches.clear();
});

afterEach(() => {
  panel?.dispose();
  panel = undefined;
  vi.useRealTimers();
  fs.rmSync(tmp, { recursive: true, force: true });
});

describe('PreviewPanel localResourceRoots (#44)', () => {
  test('includes the document directory when no workspace folder is open', () => {
    const webview = openPanel();
    const roots = rootsOf(webview);

    expect(roots).toContain(extensionRoot);
    expect(covered(roots, documentPath)).toBe(true);
  });

  test('keeps workspace folders and does not duplicate a contained document directory', () => {
    h.workspaceFolders = [{ uri: { fsPath: tmp } }];
    const webview = openPanel();

    expect(rootsOf(webview)).toEqual([extensionRoot, tmp]);
  });

  test('extends roots to cover CSS files, their url() assets and media outside the roots, before posting the config', async () => {
    h.workspaceFolders = [{ uri: { fsPath: projectDir } }];
    const sharedDir = path.join(tmp, 'shared');
    fs.mkdirSync(sharedDir);
    const cssPath = path.join(sharedDir, 'theme.css');
    fs.writeFileSync(cssPath, ".bg { background: url('../fonts/brand.woff2'); }");
    const fontPath = path.join(tmp, 'fonts', 'brand.woff2');

    const webview = openPanel();
    await finishCompile(
      webview,
      0,
      okResult({
        id: 'cfg',
        cssFiles: ['../shared/theme.css'],
        timelines: [{ positionSource: { sources: [{ src: '../../media/clip.mp4' }] } }],
      }),
      w => cssLoadIds(w).length === 1
    );

    const optionsIndex = webview.events.findIndex(e => e.kind === 'options');
    const updateIndex = webview.events.findIndex(
      e => e.kind === 'message' && e.message.type === 'updateConfig'
    );
    expect(optionsIndex).toBeGreaterThanOrEqual(0);
    // Assigning options reloads the webview, so it must precede the config
    expect(optionsIndex).toBeLessThan(updateIndex);

    const roots = rootsOf(webview);
    expect(covered(roots, cssPath)).toBe(true);
    expect(covered(roots, fontPath)).toBe(true);

    // The url() asset is posted as a webview URI, not a file:// URL the webview refuses
    const cssLoad = webview.messages().find(m => m.type === 'css-load');
    expect(cssLoad?.payload.content).toContain('vscode-webview://test/');
    expect(cssLoad?.payload.content).not.toContain('file://');

    // Whatever local file the resolved config points at must be loadable too
    const update = webview.messages().find(m => m.type === 'updateConfig');
    const mediaUri: string = update?.payload.config.timelines[0].positionSource.sources[0].src;
    const mediaPath = decodeURIComponent(mediaUri.replace('vscode-webview://test/', ''));
    expect(covered(roots, mediaPath)).toBe(true);
  });

  test('does not touch webview options when everything is already covered', async () => {
    fs.writeFileSync(path.join(projectDir, 'local.css'), '.a { color: red; }');
    const webview = openPanel();
    await finishCompile(
      webview,
      0,
      okResult({ id: 'cfg', cssFiles: ['./local.css'] }),
      w => cssLoadIds(w).length === 1
    );

    expect(webview.events.some(e => e.kind === 'options')).toBe(false);
  });
});

describe('PreviewPanel CSS set follows the source (#47)', () => {
  test('removes stylesheets dropped from the source, including when none remain', async () => {
    const aPath = path.join(projectDir, 'a.css');
    const bPath = path.join(projectDir, 'b.css');
    fs.writeFileSync(aPath, '.a { color: red; }');
    fs.writeFileSync(bPath, '.b { color: blue; }');
    const aId = generateCSSId(aPath);
    const bId = generateCSSId(bPath);

    const webview = openPanel();
    await finishCompile(
      webview,
      0,
      okResult({ id: 'cfg1', cssFiles: ['./a.css', './b.css'] }),
      w => cssLoadIds(w).length === 2
    );
    expect(cssLoadIds(webview)).toEqual([aId, bId]);
    expect(cssRemoveIds(webview)).toEqual([]);

    // Recompile without b.css
    (panel as any).compileAndUpdate();
    await finishCompile(
      webview,
      1,
      okResult({ id: 'cfg2', cssFiles: ['./a.css'] }),
      w => cssLoadIds(w).length === 3
    );
    expect(cssRemoveIds(webview)).toEqual([bId]);

    // Recompile with no CSS at all
    (panel as any).compileAndUpdate();
    await finishCompile(webview, 2, okResult({ id: 'cfg3' }), w => cssRemoveIds(w).length === 2);
    expect(cssRemoveIds(webview)).toEqual([bId, aId]);
  });

  test('stops hot-reloading a stylesheet once it is no longer imported', async () => {
    const aPath = path.join(projectDir, 'a.css');
    const bPath = path.join(projectDir, 'b.css');
    fs.writeFileSync(aPath, '.a { color: red; }');
    fs.writeFileSync(bPath, '.b { color: blue; }');

    const webview = openPanel();
    await finishCompile(
      webview,
      0,
      okResult({ id: 'cfg1', cssFiles: ['./a.css', './b.css'] }),
      w => cssLoadIds(w).length === 2
    );
    (panel as any).compileAndUpdate();
    await finishCompile(
      webview,
      1,
      okResult({ id: 'cfg2', cssFiles: ['./a.css'] }),
      w => cssRemoveIds(w).length === 1
    );

    vi.useFakeTimers();
    const handlers = [...h.watcherChangeHandlers];
    for (const handler of handlers) {
      handler({ fsPath: bPath });
      handler({ fsPath: aPath });
    }
    vi.advanceTimersByTime(1000);
    vi.useRealTimers();

    // Positive control: the still-imported file hot-reloads
    await vi.waitFor(
      () => expect(webview.messages().some(m => m.type === 'css-reload')).toBe(true),
      IO_WAIT
    );
    const reloaded = webview
      .messages()
      .filter(m => m.type === 'css-reload')
      .map(m => m.payload.sourceFile);
    expect(reloaded).toContain(aPath);
    expect(reloaded).not.toContain(bPath);
  });
});

describe('PreviewPanel overlapping compiles (#49)', () => {
  test('an older compile that finishes last does not overwrite the newer config', async () => {
    const webview = openPanel();
    await vi.waitFor(() => expect(h.pendingCompiles.length).toBe(1), IO_WAIT);

    // Second compile (e.g. save or Retry) starts while the first is still running
    (panel as any).compileAndUpdate();
    await vi.waitFor(() => expect(h.pendingCompiles.length).toBe(2), IO_WAIT);

    // Newer compile finishes first
    h.pendingCompiles[1].resolve(okResult({ id: 'newer' }));
    await vi.waitFor(() => expect(initializeCount(webview)).toBe(1), IO_WAIT);

    // Older compile finishes afterwards: its results must be discarded
    h.pendingCompiles[0].resolve(okResult({ id: 'older' }));
    await new Promise(resolve => setTimeout(resolve, 20));

    const configIds = webview
      .messages()
      .filter(m => m.type === 'updateConfig' || m.type === 'initialize')
      .map(m => m.payload.config.id);
    expect(configIds).toEqual(['newer', 'newer']);
  });

  test('a stale failed compile does not replace a newer successful preview with errors', async () => {
    const webview = openPanel();
    await vi.waitFor(() => expect(h.pendingCompiles.length).toBe(1), IO_WAIT);
    (panel as any).compileAndUpdate();
    await vi.waitFor(() => expect(h.pendingCompiles.length).toBe(2), IO_WAIT);

    h.pendingCompiles[1].resolve(okResult({ id: 'newer' }));
    await vi.waitFor(() => expect(initializeCount(webview)).toBe(1), IO_WAIT);
    h.pendingCompiles[0].resolve({
      success: false,
      config: null,
      errors: [{ message: 'old error', severity: 'error' }],
      timestamp: Date.now(),
    });
    await new Promise(resolve => setTimeout(resolve, 20));

    expect(webview.messages().some(m => m.type === 'showError')).toBe(false);
  });

  test('a compile finishing after the panel was disposed posts nothing', async () => {
    const webview = openPanel();
    await vi.waitFor(() => expect(h.pendingCompiles.length).toBe(1), IO_WAIT);
    panel?.dispose();
    const before = webview.messages().length;

    h.pendingCompiles[0].resolve(okResult({ id: 'late' }));
    await new Promise(resolve => setTimeout(resolve, 20));

    expect(webview.messages().slice(before)).toEqual([]);
  });
});

describe('host renderers (spec 060 phase 3)', () => {
  test('untrusted: payload renderers, stub, notice names renderers', async () => {
    h.trusted = false;
    h.warnings.length = 0;
    (PreviewPanel as unknown as { untrustedHostNoticeShown: boolean }).untrustedHostNoticeShown =
      false;
    try {
      const webview = openPanel();
      await finishCompile(
        webview,
        0,
        {
          ...okResult({ id: 'cfg' }),
          host: {
            path: './host.ts',
            operations: [],
            controllers: [],
            functions: [],
            renderers: ['Globe'],
            choreographies: [],
            setup: false,
          },
        },
        w => initializeCount(w) === 1
      );

      const initialize = webview.messages().find(m => m.type === 'initialize');
      expect(initialize?.payload.host.renderers).toEqual(['Globe']);
      expect(initialize?.payload.host.stub).toBe(true);
      expect(h.warnings.some(w => w.includes('renderers'))).toBe(true);
    } finally {
      h.trusted = true;
    }
  });
});

describe('GSAP of the project (Eligius 4.7)', () => {
  const TWEENING = {
    ...okResult({
      id: 'cfg',
      actions: [
        { id: 'a', startOperations: [{ id: 'o', systemName: 'tween', operationData: {} }] },
      ],
    }),
  };

  afterEach(() => {
    vi.restoreAllMocks();
  });

  test('trusted: bundled from the directory of the program, without a host module', async () => {
    const bundle = vi
      .spyOn(HostBundler.prototype, 'bundle')
      .mockResolvedValue({ file: path.join(path.dirname(documentPath), 'gsap.js') });
    const webview = openPanel();
    await finishCompile(webview, 0, TWEENING, w => initializeCount(w) === 1);

    expect(bundle).toHaveBeenCalledWith(undefined, path.dirname(documentPath));
    const host = webview.messages().find(m => m.type === 'initialize')?.payload.host;
    expect(host).toMatchObject({ operations: [], choreographies: [], setup: false });
    expect(host?.stub).toBeUndefined();
  });

  test('a program without a GSAP operation bundles nothing', async () => {
    const bundle = vi.spyOn(HostBundler.prototype, 'bundle');
    const webview = openPanel();
    await finishCompile(webview, 0, okResult({ id: 'cfg' }), w => initializeCount(w) === 1);

    expect(bundle).not.toHaveBeenCalled();
    expect(webview.messages().find(m => m.type === 'initialize')?.payload.host).toBeUndefined();
  });

  test('untrusted: a notice, and nothing runs', async () => {
    const bundle = vi.spyOn(HostBundler.prototype, 'bundle');
    h.trusted = false;
    h.warnings.length = 0;
    (PreviewPanel as unknown as { untrustedHostNoticeShown: boolean }).untrustedHostNoticeShown =
      false;
    try {
      const webview = openPanel();
      await finishCompile(webview, 0, TWEENING, w => initializeCount(w) === 1);

      expect(bundle).not.toHaveBeenCalled();
      expect(webview.messages().find(m => m.type === 'initialize')?.payload.host.stub).toBe(true);
      expect(h.warnings).toEqual([expect.stringContaining('GSAP')]);
    } finally {
      h.trusted = true;
    }
  });
});

describe('shader templates (spec 060 phase 4)', () => {
  function shaderResult(templates: Record<string, string>): CompileResult {
    return { ...okResult({ id: 'cfg' }), templates };
  }

  async function openWithTemplates(templates: Record<string, string>): Promise<MockWebview> {
    const webview = openPanel();
    await finishCompile(webview, 0, shaderResult(templates), w => initializeCount(w) === 1);
    return webview;
  }

  test('initialize carries templates', async () => {
    const webview = await openWithTemplates({ 'shader/a.frag': 'x' });

    const initialize = webview.messages().find(m => m.type === 'initialize');
    expect(initialize?.payload.templates).toEqual({ 'shader/a.frag': 'x' });
  });
});

describe('the preview follows the files of the program', () => {
  const inProject = (file: string) => path.join(projectDir, file);
  const write = (file: string, text: string) => fs.writeFileSync(inProject(file), text);
  const names = () => [...h.watches].map(file => path.basename(file)).sort();

  beforeEach(() => {
    write(
      'story.eligian',
      `layout "./layout.html"
styles "./page.css"
import { show } from "./lib.eligian"
extensions "./host.ts" { setup }`
    );
    write('layout.html', '<img src="logo.png">');
    write('logo.png', '');
    write('page.css', '');
    write('lib.eligian', 'library lib');
    write('host.ts', "import './panel.js';");
    write('panel.ts', '');
  });

  test('all but the stylesheets, and a change of one compiles again', async () => {
    const webview = openPanel();
    expect(names()).toEqual(['story.eligian']);
    await finishCompile(webview, 0, okResult({ id: 'a' }), w => initializeCount(w) === 1);
    expect(names()).toEqual([
      'host.ts',
      'layout.html',
      'lib.eligian',
      'logo.png',
      'panel.ts',
      'story.eligian',
    ]);

    write('story.eligian', 'layout "./layout.html"');
    h.onFileChange();
    await finishCompile(webview, 1, okResult({ id: 'b' }), w => initializeCount(w) === 2);
    expect(names()).toEqual(['layout.html', 'logo.png', 'story.eligian']);

    panel?.dispose();
    expect(names()).toEqual([]);
  });

  test('the stylesheets too while it does not compile: they may be what is wrong', async () => {
    const webview = openPanel();
    await finishCompile(
      webview,
      0,
      {
        success: false,
        config: null,
        errors: [{ message: 'no', severity: 'error' }],
        timestamp: 0,
      },
      w => w.messages().some(m => m.type === 'showError')
    );
    expect(names()).toContain('page.css');
  });
});
