/**
 * Regression (#61): when the document stops being valid JSON (e.g. a half-typed edit in a
 * side-by-side text editor) the cached config must be dropped, no reload may
 * be posted, and webview edits must be refused instead of overwriting the document with
 * the stale cached config.
 */

import type { ILocalesConfiguration } from 'eligius';
import { beforeEach, describe, expect, it, vi } from 'vitest';

const showWarningMessage = vi.fn();
const applyEdit = vi.fn().mockResolvedValue(true);
let changeListener: ((e: unknown) => void) | undefined;

vi.mock('vscode', async importOriginal => ({
  ...(await importOriginal<typeof import('vscode')>()),
  workspace: {
    applyEdit: (...a: unknown[]) => applyEdit(...a),
    onDidChangeTextDocument: (cb: (e: unknown) => void) => {
      changeListener = cb;
      return { dispose: () => {} };
    },
  },
  window: {
    showInformationMessage: vi.fn(),
    showWarningMessage: (...a: unknown[]) => showWarningMessage(...a),
    showErrorMessage: vi.fn(),
  },
  commands: { executeCommand: vi.fn() },
}));

vi.mock('../LocaleFileWatcher.js', () => ({
  LocaleFileWatcher: class {
    dispose() {}
  },
}));

import { handleWebviewMessage, type LocaleMessageDeps } from '../locale-message-handler.js';
import { setupEditor } from './editor-setup.js';

const VALID = JSON.stringify({ 'en-US': { a: 'A' } }, null, 2);
const INVALID = '{ "en-US": { "a": "A" } ';

function setup(initialText: string) {
  const editor = setupEditor(initialText);
  const { document, panel, provider } = editor;
  const documentConfigs = (
    provider as unknown as { documentConfigs: Map<string, ILocalesConfiguration> }
  ).documentConfigs;
  const deps = {
    documentConfigs,
    saveConfig: vi.fn(),
    trySaveDocument: vi.fn(),
    tryShowWarning: vi.fn(),
    checkLabelUsage: vi.fn(),
  } satisfies LocaleMessageDeps;
  const send = (message: Parameters<typeof handleWebviewMessage>[0]) =>
    handleWebviewMessage(message, document as never, panel as never, deps);
  return { ...editor, deps, send };
}

/** Simulate a text change that the provider treats as external. */
function externalChange(document: unknown) {
  changeListener?.({ document, contentChanges: [{}] });
}

describe('invalid JSON in the document', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    changeListener = undefined;
  });

  it('drops the cached config and posts no reload', async () => {
    const { state, document, postMessage, open, deps, send } = setup(VALID);
    await open();
    await send({ type: 'ready' });
    expect(deps.documentConfigs.size).toBe(1);
    postMessage.mockClear();

    state.text = INVALID;
    externalChange(document);

    expect(deps.documentConfigs.size).toBe(0);
    expect(postMessage).not.toHaveBeenCalled();
  });

  it('treats a file that became a legacy array like invalid JSON', async () => {
    const { state, document, postMessage, open, deps, send } = setup(VALID);
    await open();
    await send({ type: 'ready' });
    postMessage.mockClear();

    state.text = '[]';
    externalChange(document);

    expect(deps.documentConfigs.size).toBe(0);
    expect(postMessage).not.toHaveBeenCalled();
  });

  it('refuses webview edits instead of overwriting the document with stale state', async () => {
    const { state, document, open, deps, send } = setup(VALID);
    await open();
    await send({ type: 'ready' });
    expect(deps.documentConfigs.size).toBe(1);

    state.text = INVALID;
    externalChange(document);

    await send({ type: 'update-translation', key: 'a', locale: 'en-US', value: 'B' });
    await send({ type: 'add-key', parentKey: '', newSegment: 'b' });
    await send({ type: 'delete-key', key: 'a' });

    expect(deps.saveConfig).not.toHaveBeenCalled();
    expect(showWarningMessage).toHaveBeenCalledTimes(3);
    expect(showWarningMessage.mock.calls[0][0]).toMatch(/invalid JSON/);
  });

  it('does not keep a stale config when "ready" arrives for an invalid document', async () => {
    const { state, open, deps, send } = setup(VALID);
    await open();
    await send({ type: 'ready' });
    expect(deps.documentConfigs.size).toBe(1);

    state.text = INVALID;
    await send({ type: 'ready' });

    expect(deps.documentConfigs.size).toBe(0);
  });

  it('edits resume once the document is valid again', async () => {
    const { state, document, open, deps, send } = setup(VALID);
    await open();

    state.text = INVALID;
    externalChange(document);
    state.text = VALID;
    externalChange(document);

    await send({ type: 'update-translation', key: 'a', locale: 'en-US', value: 'B' });
    expect(deps.saveConfig).toHaveBeenCalledTimes(1);
  });
});

describe('reserved key segments in the message handler', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('refuses an add-key whose parent key is __proto__', async () => {
    const config = { 'en-US': { a: 'A' } } as unknown as ILocalesConfiguration;
    const deps = {
      documentConfigs: new Map([['file:///x.json', config]]),
      saveConfig: vi.fn(),
      trySaveDocument: vi.fn(),
      tryShowWarning: vi.fn(),
      checkLabelUsage: vi.fn(),
    } satisfies LocaleMessageDeps;
    const document = { uri: { toString: () => 'file:///x.json' }, getText: () => '{}' };

    await handleWebviewMessage(
      { type: 'add-key', parentKey: '__proto__', newSegment: 'polluted' },
      document as never,
      {} as never,
      deps
    );

    expect(deps.saveConfig).not.toHaveBeenCalled();
    expect(showWarningMessage).toHaveBeenCalledWith(expect.stringMatching(/reserved name/));
    expect(Object.getOwnPropertyDescriptor(Object.prototype, 'polluted') !== undefined).toBe(false);
  });
});
