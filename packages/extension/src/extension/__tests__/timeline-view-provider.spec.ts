/**
 * The "Eligian Timeline" view provider (audit idea #20, phase 2): follows the
 * active .eligian editor, asks the language server for its timelines, goes to
 * the source of a clicked bar, previews from a double-clicked one, and passes
 * the preview's playhead on.
 */
import { beforeEach, describe, expect, it, vi } from 'vitest';

const listeners: Record<string, (arg: unknown) => void> = {};
const executeCommand = vi.fn();
const showTextDocument = vi.fn();
const revealRange = vi.fn();
const applyEdit = vi.fn();
const setStatusBarMessage = vi.fn();
let activeEditor: unknown;
let documentVersion = 7;

vi.mock('vscode', () => {
  class Range {
    constructor(
      public sl: number | { line: number },
      public sc: number | { line: number },
      public el?: number,
      public ec?: number
    ) {}
    get start() {
      return typeof this.sl === 'number' ? { line: this.sl, character: this.sc } : this.sl;
    }
  }
  const on = (name: string) => (listener: (arg: unknown) => void) => {
    listeners[name] = listener;
    return { dispose: vi.fn() };
  };
  class Position {
    constructor(
      public line: number,
      public character: number
    ) {}
  }
  class WorkspaceEdit {
    readonly replaced: unknown[] = [];
    replace(uri: unknown, at: Range, text: string) {
      this.replaced.push([String(uri), [at.sl, at.sc, at.el, at.ec], text]);
    }
  }
  return {
    Range,
    Position,
    WorkspaceEdit,
    workspace: {
      openTextDocument: async () => ({ version: documentVersion }),
      applyEdit: (...a: unknown[]) => applyEdit(...a),
    },
    TextEditorRevealType: { InCenterIfOutsideViewport: 2 },
    Uri: {
      joinPath: (base: { path: string }, ...parts: string[]) => ({
        path: [base.path, ...parts].join('/'),
      }),
    },
    window: {
      get activeTextEditor() {
        return activeEditor;
      },
      onDidChangeActiveTextEditor: on('editor'),
      get visibleTextEditors() {
        return [{ ...editor, revealRange }];
      },
      showTextDocument: (...a: unknown[]) => showTextDocument(...a),
      setStatusBarMessage: (...a: unknown[]) => setStatusBarMessage(...a),
    },
    languages: { onDidChangeDiagnostics: on('diagnostics') },
    commands: { executeCommand: (...a: unknown[]) => executeCommand(...a) },
  };
});

import { firePreviewPlayhead } from '../preview/playhead-events.js';
import { TimelineViewProvider } from '../timeline-view/TimelineViewProvider.js';

const docUri = { toString: () => 'file:///talk/main.eligian', fsPath: '/talk/main.eligian' };
const editor = { document: { languageId: 'eligian', uri: docUri } };
const timelines = [{ name: 'Main', uri: 'Main', bars: [] }];

function fakeView() {
  const posted: unknown[] = [];
  let onMessage: (m: unknown) => Promise<void> = async () => {};
  const view = {
    visible: true,
    webview: {
      options: {},
      html: '',
      cspSource: 'vscode-resource:',
      asWebviewUri: (uri: { path: string }) => ({ toString: () => uri.path }),
      postMessage: (m: unknown) => {
        posted.push(m);
        return Promise.resolve(true);
      },
      onDidReceiveMessage: (listener: (m: unknown) => Promise<void>) => {
        onMessage = listener;
        return { dispose: vi.fn() };
      },
    },
    onDidChangeVisibility: () => ({ dispose: vi.fn() }),
    onDidDispose: () => ({ dispose: vi.fn() }),
  };
  return { view, posted, send: (m: unknown) => onMessage(m) };
}

describe('TimelineViewProvider', () => {
  let sendRequest: ReturnType<typeof vi.fn>;

  beforeEach(() => {
    vi.clearAllMocks();
    activeEditor = editor;
    sendRequest = vi.fn().mockResolvedValue(timelines);
    showTextDocument.mockResolvedValue({ revealRange });
  });

  const create = () => {
    const provider = new TimelineViewProvider({ path: '/ext' } as never, { sendRequest } as never);
    const fake = fakeView();
    provider.resolveWebviewView(fake.view as never);
    return { provider, ...fake };
  };

  it('draws the timelines of the active .eligian editor', async () => {
    const { view, posted, send } = create();
    expect(view.webview.html).toContain('timeline-view.js');
    expect(view.webview.html).toContain("script-src 'nonce-");
    await send({ type: 'ready' });
    expect(sendRequest).toHaveBeenCalledWith('eligian/timelineGantt', {
      textDocument: { uri: 'file:///talk/main.eligian' },
      version: 7,
    });
    expect(posted).toContainEqual({
      type: 'update',
      documentUri: 'file:///talk/main.eligian',
      version: 7,
      fileName: 'main.eligian',
      timelines,
      playhead: undefined,
    });
  });

  it('goes to the source of a clicked bar and previews from a double-clicked one', async () => {
    const { send } = create();
    const range = { start: { line: 3, character: 2 }, end: { line: 3, character: 9 } };
    await send({ type: 'reveal', range, stay: false });
    await send({ type: 'reveal', range, stay: true });
    expect(showTextDocument.mock.calls.map(call => call[1].preserveFocus)).toEqual([false, true]);
    expect(revealRange).toHaveBeenCalled();
    await send({ type: 'preview', timelineUri: 'Main', seconds: 2.5 });
    expect(executeCommand).toHaveBeenCalledWith(
      'eligian.previewAt',
      'file:///talk/main.eligian',
      'Main',
      2.5
    );
  });

  describe('a dragged bar', () => {
    const at = { start: { line: 3, character: 5 }, end: { line: 3, character: 7 } };
    const grab = { timeline: 0, kind: 'bar', id: 2, drag: 'start' };
    const edit = { type: 'edit', version: 7, grab, by: 0.5 };
    const effects = { bars: [], routes: [], marks: [] };
    let answers: Record<string, unknown>;

    beforeEach(() => {
      documentVersion = 7;
      applyEdit.mockImplementation(async () => {
        documentVersion++;
        return true;
      });
      answers = {
        'eligian/timelineGantt': timelines,
        'eligian/timelineGrab': effects,
        'eligian/timelineEdit': [{ range: at, newText: '2.5s' }],
      };
      sendRequest.mockImplementation(async (method: string) => answers[method]);
    });

    it('tells the view what moves along, or draws it again when the source changed', async () => {
      const { posted, send } = create();
      await send({ type: 'grab', press: 4, version: 7, grab });
      expect(sendRequest).toHaveBeenCalledWith('eligian/timelineGrab', {
        textDocument: { uri: 'file:///talk/main.eligian' },
        version: 7,
        ...grab,
      });
      expect(posted).toEqual([{ type: 'grabbed', press: 4, effects }]);
      answers['eligian/timelineGrab'] = null;
      await send({ type: 'grab', press: 5, version: 7, grab });
      expect(posted[1]).toEqual({ type: 'grabbed', press: 5, effects: null });
      expect(posted[2]).toMatchObject({ type: 'update' });
    });

    it('changes the source in one edit, and gives the view the timelines of the new version', async () => {
      const { posted, send } = create();
      await send(edit);
      expect(sendRequest).toHaveBeenCalledWith('eligian/timelineEdit', {
        textDocument: { uri: 'file:///talk/main.eligian' },
        version: 7,
        ...grab,
        by: 0.5,
      });
      expect(applyEdit).toHaveBeenCalledTimes(1);
      expect(applyEdit.mock.calls[0][0].replaced).toEqual([
        ['file:///talk/main.eligian', [3, 5, 3, 7], '2.5s'],
      ]);
      expect(revealRange).toHaveBeenCalled();
      expect(showTextDocument).not.toHaveBeenCalled();
      expect(posted).toEqual([
        expect.objectContaining({ type: 'update', version: 8, isDropped: true }),
      ]);
    });

    it('leaves a source that changed in the meantime alone and draws the view again', async () => {
      const { posted, send } = create();
      documentVersion = 8;
      await send(edit);
      answers['eligian/timelineEdit'] = null;
      await send(edit);
      expect(applyEdit).not.toHaveBeenCalled();
      expect(setStatusBarMessage).toHaveBeenCalledTimes(2);
      expect(posted).toMatchObject([
        { type: 'update', isDropped: true },
        { type: 'update', isDropped: true },
      ]);
    });
  });

  it('undoes in the source, and has the focus again after it', async () => {
    const { send } = create();
    await send({ type: 'undo' });
    await send({ type: 'redo' });
    expect(showTextDocument).toHaveBeenCalledTimes(2);
    expect(showTextDocument.mock.calls[0][0]).toBe(docUri);
    expect(executeCommand.mock.calls.map(call => call[0])).toEqual([
      'undo',
      'eligian.timelineView.focus',
      'redo',
      'eligian.timelineView.focus',
    ]);
  });

  it("passes the preview's playhead on for its document only", () => {
    const { posted } = create();
    firePreviewPlayhead({
      documentUri: 'file:///talk/main.eligian',
      playhead: { timelineUri: 'Main', timelineNames: ['Main'], position: 4 },
    });
    firePreviewPlayhead({
      documentUri: 'file:///other.eligian',
      playhead: { timelineUri: 'X', timelineNames: ['X'], position: 1 },
    });
    expect(posted.filter(m => (m as { type: string }).type === 'playhead')).toEqual([
      {
        type: 'playhead',
        playhead: { timelineUri: 'Main', timelineNames: ['Main'], position: 4 },
      },
    ]);
  });

  it('shows a hint when no .eligian file was opened', async () => {
    activeEditor = undefined;
    const { posted, send } = create();
    await send({ type: 'ready' });
    expect(posted).toContainEqual({
      type: 'empty',
      message: 'Open an .eligian file to see its timelines.',
    });
    expect(sendRequest).not.toHaveBeenCalled();
  });
});
