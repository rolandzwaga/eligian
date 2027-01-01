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
  /** What a question is answered with, and the questions */
  answer: undefined as string | undefined,
  /** The programs of the workspace, by path */
  programs: {} as Record<string, string>,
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
    findFiles: async () => Object.keys(h.programs).map(fsPath => ({ fsPath })),
    openTextDocument: async ({ fsPath }: { fsPath: string }) => ({
      getText: () => h.programs[fsPath],
    }),
    onDidChangeTextDocument: (listener: (event: unknown) => void) => {
      h.onChange = listener;
      return { dispose: () => {} };
    },
  },
  window: {
    showInformationMessage: vi.fn(),
    showWarningMessage: async (message: string) => {
      h.warnings.push(message);
      return h.answer;
    },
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
  h.text = typeof content === 'string' ? content : JSON.stringify(content);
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
  document.querySelector<HTMLTextAreaElement>(`.translation-input[data-locale="${locale}"]`)!;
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

const settled = () => new Promise(resolve => setTimeout(resolve, 0));

const pressSave = async () => {
  document.dispatchEvent(new KeyboardEvent('keydown', { key: 's', ctrlKey: true }));
  await settled();
};

const selectFirst = () => document.querySelector<HTMLElement>('.tree-leaf')?.click();

function write(locale: string, text: string): void {
  const input = inputOf(locale);
  input.value = text;
  input.dispatchEvent(new Event('input', { bubbles: true }));
}

const pressKeyAction = async (label: string) => {
  const buttons = Array.from(document.querySelectorAll<HTMLElement>('.key-actions button'));
  buttons.find(button => button.textContent === label)?.click();
  await settled();
};

async function renameTo(name: string): Promise<void> {
  await pressKeyAction('Rename');
  type('rename-key-name', name);
  click('rename-key-confirm');
  await settled();
}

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
  h.answer = undefined;
  h.programs = {};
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
    selectFirst();
    await renameTo('b.c');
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

describe('deleting and renaming the selected key (D1)', () => {
  const TWO = { 'en-US': { a: 'x', b: 'y' }, 'nl-NL': { a: 'z' } };
  const USES_A = {
    '/p/main.eligian': 'timeline "t" in "#s" using raf { route "r" at 0s label key "a" }',
  };

  test('a key is deleted in every locale, after a question', async () => {
    await open(TWO);
    selectFirst();
    await pressKeyAction('Delete');
    expect(h.warnings).toEqual(["Delete translation key 'a'?"]);
    expect(JSON.parse(h.text)).toEqual(TWO);

    h.answer = 'Delete';
    await pressKeyAction('Delete');
    expect(JSON.parse(h.text)).toEqual({ 'en-US': { b: 'y' }, 'nl-NL': {} });
    expect(leaves()).toEqual(['b']);
    expect(document.querySelector('.locale-table')).toBeNull();
  });

  test.each([
    ['Delete', () => pressKeyAction('Delete')],
    ['Rename', () => renameTo('c')],
  ])('%s: the programs that use the key are in the question', async (action, act) => {
    h.programs = USES_A;
    await open(TWO);
    selectFirst();
    await act();
    expect(h.warnings).toEqual([expect.stringContaining('/p/main.eligian')]);
    expect(JSON.parse(h.text)).toEqual(TWO);

    h.answer = action;
    await act();
    expect(JSON.parse(h.text)['en-US']).not.toHaveProperty('a');
  });

  test('a name that is taken, or is no name, is refused in the dialog', async () => {
    await open(TWO);
    selectFirst();
    const error = () => document.getElementById('rename-key-error')!.textContent;
    await renameTo('b');
    expect(error()).toBe("Key 'b' is there already");
    await renameTo('b..c');
    expect(error()).toBe('Key segment cannot be empty');
    expect(JSON.parse(h.text)).toEqual(TWO);
  });
});

test('a translation keeps its line breaks (F093)', async () => {
  await open({ 'en-US': { a: 'Line one\nLine two' } });
  selectFirst();
  expect(inputOf('en-US').rows).toBe(2);
  write('en-US', `${inputOf('en-US').value}!`);
  inputOf('en-US').dispatchEvent(new Event('blur'));
  expect(JSON.parse(h.text)).toEqual({ 'en-US': { a: 'Line one\nLine two!' } });
});

test('Ctrl+S saves what was typed just before (F096)', async () => {
  await open({ 'en-US': { a: 'x' } });
  selectFirst();
  write('en-US', 'xyz');
  let saved = '';
  save.mockImplementationOnce(async () => {
    saved = h.text;
    return true;
  });
  await pressSave();
  expect(JSON.parse(saved)).toEqual({ 'en-US': { a: 'xyz' } });
});

test('one change keeps the indentation and the end of the file (F098)', async () => {
  const text = '{\n\t"en-US": {\n\t\t"a": "x",\n\t\t"b": "y"\n\t}\n}\n';
  await open(text);
  selectFirst();
  write('en-US', 'z');
  inputOf('en-US').dispatchEvent(new Event('blur'));
  expect(h.text).toBe(text.replace('"x"', '"z"'));
});

describe('what is no text (F095)', () => {
  test('a locale without texts is a message', async () => {
    await open({ 'en-US': null });
    expect(h.errors).toEqual([expect.stringContaining("'en-US' has no texts")]);
  });

  test('a null is a text to write; a list is no key, and the save says so', async () => {
    await open({ 'en-US': { a: null, b: ['x', 'y'], c: 'z' } });
    expect(leaves()).toEqual(['a', 'c']);
    await pressSave();
    expect(summary().textContent).toMatch(/b \(en-US\): This is not a text/);
    expect(save).not.toHaveBeenCalled();
  });
});
