/** "Eligian: Render Video…" (spec 066): what it asks, and the `eligian render` it runs. */
import * as fs from 'node:fs';
import * as os from 'node:os';
import * as path from 'node:path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const ui = vi.hoisted(() => ({
  editor: undefined as unknown,
  folder: undefined as unknown,
  trusted: true,
  showQuickPick: vi.fn(),
  showSaveDialog: vi.fn(),
  showErrorMessage: vi.fn(),
  showInformationMessage: vi.fn(),
  executeTask: vi.fn(),
  sendText: vi.fn(),
}));

vi.mock('vscode', () => ({
  Uri: { file: (fsPath: string) => ({ scheme: 'file', fsPath }) },
  TaskRevealKind: { Always: 1 },
  TaskPanelKind: { Dedicated: 2 },
  ProcessExecution: class {
    constructor(
      readonly process: string,
      readonly args: string[],
      readonly options: unknown
    ) {}
  },
  Task: class {
    constructor(
      readonly definition: unknown,
      readonly scope: unknown,
      readonly name: string,
      readonly source: string,
      readonly execution: unknown
    ) {}
  },
  tasks: { executeTask: ui.executeTask },
  commands: { registerCommand: vi.fn() },
  workspace: {
    get isTrusted() {
      return ui.trusted;
    },
    getWorkspaceFolder: () => ui.folder,
    getConfiguration: () => ({ get: () => undefined }),
  },
  window: {
    get activeTextEditor() {
      return ui.editor;
    },
    showQuickPick: ui.showQuickPick,
    showSaveDialog: ui.showSaveDialog,
    showErrorMessage: ui.showErrorMessage,
    showInformationMessage: ui.showInformationMessage,
    createTerminal: () => ({ show: () => {}, sendText: ui.sendText }),
  },
}));

import { directoriesUpTo, renderVideo } from '../commands/render-video.js';

const ONE = 'timeline "film" in "#a" using raf { }';
const TWO = `${ONE}\ntimeline "credits" in "#a" using raf { }`;

let root: string;
let save: ReturnType<typeof vi.fn>;

const install = (directory: string, version: string) => {
  const target = path.join(directory, 'node_modules', 'eligian');
  fs.mkdirSync(path.join(target, 'bin'), { recursive: true });
  fs.writeFileSync(path.join(target, 'package.json'), JSON.stringify({ version }));
  fs.writeFileSync(path.join(target, 'bin', 'cli.js'), '');
  return path.join(target, 'bin', 'cli.js');
};

const program = () => path.join(root, 'my talks', 'main.eligian');

const open = (text: string, isDirty = false) => {
  ui.editor = {
    document: {
      languageId: 'eligian',
      uri: { scheme: 'file', fsPath: program(), toString: () => 'file:main' },
      getText: () => text,
      isDirty,
      save,
    },
  };
};

const at = (timelineUri: string, position: number) => () => ({ timelineUri, position });
const nowhere = () => undefined;

const ran = () => {
  expect(ui.executeTask).toHaveBeenCalledTimes(1);
  return ui.executeTask.mock.calls[0][0].execution as {
    process: string;
    args: string[];
    options: { cwd: string };
  };
};

beforeEach(() => {
  vi.resetAllMocks();
  root = fs.mkdtempSync(path.join(os.tmpdir(), 'eligian-render-command-'));
  fs.mkdirSync(path.join(root, 'my talks'));
  ui.folder = { uri: { scheme: 'file', fsPath: root }, name: 'work' };
  ui.trusted = true;
  save = vi.fn(async () => true);
  open(ONE);
  // The first choice of every list
  ui.showQuickPick.mockImplementation(async (items: unknown[]) => items[0]);
  ui.showSaveDialog.mockImplementation(async ({ defaultUri }) => defaultUri);
});

afterEach(() => fs.rmSync(root, { recursive: true, force: true }));

describe('Eligian: Render Video…', () => {
  it('asks for the size and the file, and runs the eligian of the project', async () => {
    const cli = install(root, '1.10.0');
    await renderVideo(nowhere);
    const video = path.join(root, 'my talks', 'main.mp4');
    expect(ui.showQuickPick).toHaveBeenCalledTimes(1);
    expect(ran()).toEqual({
      process: 'node',
      args: [
        ...[cli, 'render', program(), '--timeline', 'film'],
        ...['--size', '1920x1080', '--output', video, '--force'],
      ],
      options: { cwd: root },
    });
  });

  it('asks which timeline, and offers to start at the preview', async () => {
    install(root, '1.15.0');
    open(TWO);
    ui.showQuickPick
      .mockImplementationOnce(async (items: string[]) => items[1])
      .mockImplementationOnce(async (items: unknown[]) => items[1]);
    await renderVideo(at('credits', 12.3456));
    const { args } = ran();
    expect(args.slice(3, 7)).toEqual(['--timeline', 'credits', '--from', '12.35']);
  });

  it('a preview at the start, or of another timeline, asks nothing', async () => {
    install(root, '1.15.0');
    await renderVideo(at('film', 0));
    await renderVideo(at('credits', 5));
    expect(ui.showQuickPick).toHaveBeenCalledTimes(2);
    expect(ui.executeTask).toHaveBeenCalledTimes(2);
  });

  it('a name without .mp4 gets it, and then replaces nothing', async () => {
    install(root, '1.15.0');
    ui.showSaveDialog.mockResolvedValue({ fsPath: path.join(root, 'talk') });
    await renderVideo(nowhere);
    expect(ran().args.slice(-2)).toEqual(['--output', path.join(root, 'talk.mp4')]);
  });

  it('saves the program first, and stops when that fails', async () => {
    install(root, '1.15.0');
    open(ONE, true);
    await renderVideo(nowhere);
    expect(save).toHaveBeenCalledTimes(1);
    expect(ui.executeTask).toHaveBeenCalledTimes(1);

    save.mockResolvedValue(false);
    await renderVideo(nowhere);
    expect(ui.executeTask).toHaveBeenCalledTimes(1);
  });

  it('renders nothing when a question is dismissed', async () => {
    install(root, '1.15.0');
    ui.showSaveDialog.mockResolvedValue(undefined);
    await renderVideo(nowhere);
    ui.showQuickPick.mockResolvedValue(undefined);
    await renderVideo(nowhere);
    expect(ui.executeTask).not.toHaveBeenCalled();
  });

  it.each([
    ['library fx\naction a() [ ]', 'library'],
    ['action a() [ ]', 'no timeline'],
  ])('refuses %j', async (text, reason) => {
    install(root, '1.15.0');
    open(text);
    await renderVideo(nowhere);
    expect(ui.showErrorMessage).toHaveBeenCalledWith(expect.stringContaining(reason));
    expect(ui.showQuickPick).not.toHaveBeenCalled();
  });

  it('runs nothing in a workspace that is not trusted', async () => {
    install(root, '1.15.0');
    ui.trusted = false;
    await renderVideo(nowhere);
    expect(ui.showErrorMessage).toHaveBeenCalledWith(expect.stringContaining('trusted'));
    expect(ui.executeTask).not.toHaveBeenCalled();
  });

  it('offers to install eligian, and a newer one when it cannot render yet', async () => {
    fs.writeFileSync(path.join(root, 'pnpm-lock.yaml'), '');
    ui.showInformationMessage.mockResolvedValue('Install');
    await renderVideo(nowhere);
    expect(ui.sendText).toHaveBeenLastCalledWith('pnpm add -D eligian@^1.1');

    // The range admits a version that renders, the installed one is older
    const manifest = { devDependencies: { eligian: '^1.1.0' } };
    fs.writeFileSync(path.join(root, 'package.json'), JSON.stringify(manifest));
    install(root, '1.9.2');
    await renderVideo(nowhere);
    expect(ui.showInformationMessage).toHaveBeenLastCalledWith(
      expect.stringContaining('found 1.9.2'),
      'Install'
    );
    expect(ui.sendText).toHaveBeenLastCalledWith('pnpm add -D eligian@^1.10');
    expect(ui.executeTask).not.toHaveBeenCalled();
  });

  it('takes the eligian nearest to the program', async () => {
    install(root, '1.9.0');
    const near = install(path.join(root, 'my talks'), '1.15.0');
    await renderVideo(nowhere);
    expect(ran().args[0]).toBe(near);
  });

  it('directoriesUpTo: the nearest first, the folder last', () => {
    const file = path.join(root, 'a', 'b', 'main.eligian');
    expect(directoriesUpTo(root, file)).toEqual([
      path.join(root, 'a', 'b'),
      path.join(root, 'a'),
      root,
    ]);
    expect(directoriesUpTo(root, path.join(root, 'main.eligian'))).toEqual([root]);
  });
});
