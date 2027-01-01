/**
 * render-video.ts - "Eligian: Render Video…" (spec 066)
 *
 * Asks what the video shows and where it goes, and runs `eligian render` of the `eligian` that the
 * project has installed, as a task: its terminal shows the progress and the messages, and Ctrl+C
 * stops it. A task starts the program without a shell, so a path needs no quotes.
 */

import * as path from 'node:path';
import { scanProgram } from '@eligian/shared-utils/program-scan';
import * as vscode from 'vscode';
import {
  addCommand,
  installCommand,
  meetsMinimum,
  readEligianInstall,
} from '../mcp/install-state.js';
import { commandSetting, runInstall } from '../mcp/server-definition-provider.js';
import { onPreviewPlayhead, type PreviewPlayhead } from '../preview/playhead-events.js';

/** `eligian render` came with 1.10 */
const RENDER_MINOR = 10;

const TITLE = 'Eligian: Render Video';
const INSTALL = 'Install';

export const SIZES = [
  { label: '1920x1080', description: 'Full HD' },
  { label: '1280x720', description: 'HD, faster to make' },
  { label: '1080x1920', description: 'Portrait' },
  { label: '1080x1080', description: 'Square' },
] as const;

/**
 * Register the `eligian.renderVideo` command.
 *
 * @param previewed - The document of the preview that has the focus, if one has
 */
export function registerRenderVideoCommand(
  previewed: () => vscode.Uri | undefined
): vscode.Disposable {
  /** Of the previews that are open, by document */
  const playheads = new Map<string, PreviewPlayhead['playhead']>();
  const registrations = [
    onPreviewPlayhead(({ documentUri, playhead }) => {
      if (playhead) playheads.set(documentUri, playhead);
      else playheads.delete(documentUri);
    }),
    vscode.commands.registerCommand('eligian.renderVideo', async () => {
      const uri = previewed();
      const document = uri
        ? await vscode.workspace.openTextDocument(uri)
        : vscode.window.activeTextEditor?.document;
      await renderVideo(document, key => playheads.get(key));
    }),
  ];
  return {
    dispose() {
      for (const registration of registrations) registration.dispose();
    },
  };
}

export async function renderVideo(
  document: vscode.TextDocument | undefined,
  playheadOf: (documentUri: string) => PreviewPlayhead['playhead'] | undefined
): Promise<void> {
  if (document?.languageId !== 'eligian') {
    vscode.window.showErrorMessage('Please open an .eligian file to render.');
    return;
  }
  if (!vscode.workspace.isTrusted) {
    vscode.window.showErrorMessage(
      "Rendering runs the project's own eligian, so the workspace has to be trusted first."
    );
    return;
  }
  const folder = vscode.workspace.getWorkspaceFolder(document.uri);
  if (document.uri.scheme !== 'file' || !folder) {
    vscode.window.showErrorMessage(
      'Open the folder of the presentation to render it: the video is made by the eligian that is installed there.'
    );
    return;
  }
  const { library, timelines } = scanProgram(document.getText());
  if (library || timelines.length === 0) {
    vscode.window.showErrorMessage(
      library
        ? 'A library has no timeline to render. Open the program that uses it.'
        : 'This program has no timeline to render.'
    );
    return;
  }
  const cliPath = await findCli(folder.uri, document.uri.fsPath);
  if (cliPath === undefined) return;

  const timeline = await pickTimeline(timelines);
  if (timeline === undefined) return;
  const from = await pickStart(timeline, playheadOf(document.uri.toString()));
  if (from === undefined) return;
  const size = await vscode.window.showQuickPick(SIZES, {
    title: TITLE,
    placeHolder: 'The size of the video',
  });
  if (!size) return;
  const destination = await pickDestination(document.uri);
  if (!destination) return;
  // The command reads the file
  if (document.isDirty && !(await document.save())) return;

  const args = [
    cliPath,
    'render',
    document.uri.fsPath,
    '--timeline',
    timeline,
    ...(from > 0 ? ['--from', String(from)] : []),
    '--size',
    size.label,
    '--output',
    destination.file,
    ...(destination.replace ? ['--force'] : []),
  ];
  const task = new vscode.Task(
    { type: 'eligian-render', output: destination.file },
    folder,
    `render ${path.basename(destination.file)}`,
    'Eligian',
    new vscode.ProcessExecution(commandSetting(folder.uri), args, { cwd: folder.uri.fsPath }),
    []
  );
  task.presentationOptions = {
    reveal: vscode.TaskRevealKind.Always,
    panel: vscode.TaskPanelKind.Dedicated,
    clear: true,
  };
  await vscode.tasks.executeTask(task);
}

/** The directories from that of `file` up to `folder`. */
export function directoriesUpTo(folder: string, file: string): string[] {
  const directory = path.dirname(file);
  const steps = path.relative(folder, directory).split(path.sep).filter(Boolean);
  return [
    ...steps.map((_, index) => path.join(folder, ...steps.slice(0, index + 1))).reverse(),
  ].concat(folder);
}

/** The `eligian` nearest to the program; without one that renders, offers to install it. */
async function findCli(folder: vscode.Uri, file: string): Promise<string | undefined> {
  for (const directory of directoriesUpTo(folder.fsPath, file)) {
    const install = await readEligianInstall(directory);
    if (!install.ok && install.problem === 'missing') continue;
    if (install.ok && meetsMinimum(install.version, RENDER_MINOR)) return install.cliPath;
    await offerInstall(directory, install.version, () => addCommand(directory, RENDER_MINOR));
    return undefined;
  }
  await offerInstall(folder.fsPath, undefined, () => installCommand(folder.fsPath));
  return undefined;
}

async function offerInstall(
  directory: string,
  version: string | undefined,
  command: () => Promise<string>
): Promise<void> {
  const found = version === undefined ? '' : `; found ${version}`;
  const choice = await vscode.window.showInformationMessage(
    `Rendering a video needs \`eligian\` 1.${RENDER_MINOR} or later in this project (${path.basename(directory)}${found}).`,
    INSTALL
  );
  if (choice === INSTALL) runInstall(vscode.Uri.file(directory), await command());
}

async function pickTimeline(timelines: readonly string[]): Promise<string | undefined> {
  if (timelines.length === 1) return timelines[0];
  return vscode.window.showQuickPick([...timelines], {
    title: TITLE,
    placeHolder: 'The timeline to render',
  });
}

/** Where the video starts, in seconds; undefined when the user stops. */
async function pickStart(
  timeline: string,
  playhead: PreviewPlayhead['playhead'] | undefined
): Promise<number | undefined> {
  const position = playhead?.timelineNames.includes(timeline)
    ? Math.round(playhead.position * 100) / 100
    : 0;
  if (position <= 0) return 0;
  const picked = await vscode.window.showQuickPick(
    [
      { label: 'The whole timeline', from: 0 },
      {
        label: `From ${position}s to the end`,
        description: 'where the preview is',
        from: position,
      },
    ],
    { title: TITLE, placeHolder: 'What the video shows' }
  );
  return picked?.from;
}

/** The file for the video, and whether the user agreed to replace it. */
async function pickDestination(
  program: vscode.Uri
): Promise<{ readonly file: string; readonly replace: boolean } | undefined> {
  const { dir, name } = path.parse(program.fsPath);
  const uri = await vscode.window.showSaveDialog({
    title: TITLE,
    saveLabel: 'Render',
    defaultUri: vscode.Uri.file(path.join(dir, `${name}.mp4`)),
    filters: { Video: ['mp4'] },
  });
  if (!uri) return undefined;
  // The dialog asked about the name as it was typed; for another one the command refuses instead
  if (path.extname(uri.fsPath).toLowerCase() !== '.mp4') {
    return { file: `${uri.fsPath}.mp4`, replace: false };
  }
  return { file: uri.fsPath, replace: true };
}
