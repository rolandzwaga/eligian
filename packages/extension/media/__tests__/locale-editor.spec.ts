/**
 * The locale editor with both halves: the webview script on its template, and the provider of the
 * extension on a document. Messages go from the one to the other as in VS Code.
 */
import * as fs from 'node:fs';
import * as path from 'node:path';
import { beforeAll, beforeEach, describe, expect, test, vi } from 'vitest';

const h = vi.hoisted(() => ({
  text: '',
  onChange: (_event: unknown): void => {},
  toExtension: (_message: unknown): void => {},
  /** Changes the document as an undo or a text editor does */
  changedOutside: (_text: string): void => {},
  warnings: [] as string[],
  errors: [] as string[],
}));

vi.mock('vscode', () => ({
  Uri: { joinPath: (base: { fsPath: string }) => base },
  Range: class {},
  WorkspaceEdit: class {
    replace = (_uri: unknown, _range: unknown, text: string) => {
      h.text = text;
    };
  },
  workspace: {
    applyEdit: async () => true,
    onDidChangeTextDocument: (listener: (event: unknown) => void) => {
      h.onChange = listener;
      return { dispose: () => {} };
    },
  },
  window: {
    showInformationMessage: vi.fn(),
    showWarningMessage: (message: string) => h.warnings.push(message),
    showErrorMessage: async (message: string) => {
      h.errors.push(message);
    },
  },
  commands: { executeCommand: vi.fn() },
}));
vi.mock('../../src/extension/locale-editor/LocaleFileWatcher.js', () => ({
  LocaleFileWatcher: class {
    dispose() {}
  },
}));

import { LocaleEditorProvider } from '../../src/extension/locale-editor/LocaleEditorProvider.js';

const packageRoot = path.resolve(__dirname, '..', '..');
const template = fs.readFileSync(
  path.join(packageRoot, 'src/extension/locale-editor/templates/locale-editor.html'),
  'utf-8'
);

const save = vi.fn(async () => true);
const dispose = vi.fn();

/** Opens the editor on a locales file; the document is `h.text`. */
async function open(content: unknown): Promise<void> {
  h.text = JSON.stringify(content);
  document.body.innerHTML = (/<body>([\s\S]*)<\/body>/.exec(template)?.[1] ?? '').replace(
    /<script[\s\S]*?<\/script>/g,
    ''
  );
  const uri = { toString: () => 'file:///p/locales.json', fsPath: '/p/locales.json' };
  const textDocument = { uri, getText: () => h.text, lineCount: 1, save };
  const panel = {
    webview: {
      postMessage: (data: unknown) => window.dispatchEvent(new MessageEvent('message', { data })),
      onDidReceiveMessage: (receive: (message: unknown) => void) => {
        h.toExtension = receive;
      },
      asWebviewUri: () => 'script.js',
    },
    onDidDispose: () => {},
    dispose,
  };
  const provider = new LocaleEditorProvider({ fsPath: packageRoot } as never);
  await provider.resolveCustomTextEditor(textDocument as never, panel as never, {} as never);
  h.changedOutside = text => {
    h.text = text;
    h.onChange({ document: textDocument, contentChanges: [{}] });
  };
  document.dispatchEvent(new Event('DOMContentLoaded'));
}

const click = (id: string) => document.getElementById(id)?.click();
const type = (id: string, value: string) => {
  (document.getElementById(id) as HTMLInputElement).value = value;
};
const leaves = () =>
  Array.from(document.querySelectorAll<HTMLElement>('.tree-leaf')).map(leaf => leaf.dataset.key);
const selected = () => document.querySelector<HTMLElement>('.tree-leaf.selected')?.dataset.key;
const columns = () =>
  Array.from(document.querySelectorAll('.locale-table th')).map(cell => cell.textContent);
const inputOf = (locale: string) =>
  document.querySelector<HTMLInputElement>(`.translation-input[data-locale="${locale}"]`)!;
const summary = () => document.getElementById('validation-summary')!;

function addKey(parent: string, segment: string): void {
  click('add-key-btn');
  type('add-key-parent', parent);
  type('add-key-segment', segment);
  click('add-key-confirm');
}

function addLocale(code: string): void {
  click('add-locale-btn');
  type('add-locale-code', code);
  click('add-locale-confirm');
}

const pressSave = async () => {
  document.dispatchEvent(new KeyboardEvent('keydown', { key: 's', ctrlKey: true }));
  await new Promise(resolve => setTimeout(resolve, 0));
};

beforeAll(async () => {
  Element.prototype.scrollIntoView = () => {};
  vi.stubGlobal('acquireVsCodeApi', () => ({
    postMessage: (message: unknown) => h.toExtension(message),
  }));
  await import('../locale-editor.js');
});

beforeEach(() => {
  h.warnings.length = 0;
  h.errors.length = 0;
  save.mockClear();
  dispose.mockClear();
});

describe('added keys and locales (F097)', () => {
  test('a new key appears, selected, and can be translated', async () => {
    await open({ 'en-US': { nav: { home: 'Home' } } });
    addKey('nav', 'about');

    expect(leaves()).toEqual(['nav.about', 'nav.home']);
    expect(selected()).toBe('nav.about');
    const input = inputOf('en-US');
    input.value = 'About';
    input.dispatchEvent(new Event('input', { bubbles: true }));
    input.dispatchEvent(new Event('blur'));
    expect(JSON.parse(h.text)).toEqual({ 'en-US': { nav: { home: 'Home', about: 'About' } } });
  });

  test('a new locale appears as a column of the selected key', async () => {
    await open({ 'en-US': { a: 'x' } });
    document.querySelector<HTMLElement>('.tree-leaf')?.click();
    addLocale('fil-PH');

    expect(selected()).toBe('a');
    expect(columns()).toEqual(['Key', 'en-US', 'fil-PH']);
    expect(JSON.parse(h.text)).toEqual({ 'en-US': { a: 'x' }, 'fil-PH': {} });
  });

  test('a renamed key stays selected', async () => {
    await open({ 'en-US': { a: 'x' } });
    h.toExtension({ type: 'rename-key', oldKey: 'a', newKey: 'b.c' });
    expect(leaves()).toEqual(['b.c']);
    expect(selected()).toBe('b.c');
  });

  test('undo takes the key away again', async () => {
    await open({ 'en-US': { a: 'x' } });
    const before = h.text;
    addKey('', 'b');
    await new Promise(resolve => setTimeout(resolve, 0)); // the edit is applied
    h.changedOutside(before);
    expect(leaves()).toEqual(['a']);
    expect(document.querySelector('.locale-table')).toBeNull();
  });

  test.each([
    ['a file without a locale', {}, () => addKey('', 'b'), /no locale/],
    [
      'an empty part of the parent',
      { 'en-US': {} },
      () => addKey('nav.', 'b'),
      /part of it is empty/,
    ],
    [
      'a locale that is in another file',
      { 'en-US': { $ref: './en.json' } },
      () => addLocale('en-US'),
      /already in the file/,
    ],
  ])('%s: a warning, and no change', async (_what, content, act, warning) => {
    await open(content);
    act();
    expect(h.warnings).toEqual([expect.stringMatching(warning)]);
    expect(JSON.parse(h.text)).toEqual(content);
  });
});

describe('validation errors (F100)', () => {
  test('empty translations are shown at their inputs and keys, and the file is saved', async () => {
    await open({ 'en-US': { a: 'x', b: '' }, 'nl-NL': { a: 'y', b: '' } });
    await pressSave();

    expect(save).toHaveBeenCalledTimes(1);
    expect(summary().textContent).toBe(
      'b (en-US): This translation is emptyb (nl-NL): This translation is empty'
    );
    expect(document.querySelector<HTMLElement>('.tree-leaf.error')?.dataset.key).toBe('b');

    document.querySelector<HTMLElement>('.tree-leaf.error')?.click();
    expect(inputOf('en-US').parentElement?.textContent).toBe('This translation is empty');
    expect(summary().style.display).toBe('none');

    const input = inputOf('en-US');
    input.value = 'B';
    input.dispatchEvent(new Event('input', { bubbles: true }));
    input.dispatchEvent(new Event('blur'));
    expect(input.classList.contains('error')).toBe(false);
    expect(inputOf('nl-NL').classList.contains('error')).toBe(true);
  });

  test('a wrong locale code is shown, and the file is not saved', async () => {
    await open({ english: { a: 'x' } });
    await pressSave();
    expect(save).not.toHaveBeenCalled();
    expect(summary().textContent).toMatch(/^english: Language code must match/);
  });
});

test('a file in the old label format: a message instead of an empty editor (F098)', async () => {
  await open([{ id: 'title', labels: [] }]);
  expect(h.errors).toEqual([expect.stringMatching(/old format that is no longer supported/)]);
  expect(dispose).toHaveBeenCalledTimes(1);
});
