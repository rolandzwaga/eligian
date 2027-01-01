/**
 * Tells the language server when it may read the types of host modules (`extensions "./host.ts"`):
 * in a trusted workspace, since that runs the TypeScript in its node_modules, and again when a
 * module, or a file that it may import, changes.
 */
import { HOST_TYPES_NOTIFICATION } from '@eligian/language';
import * as vscode from 'vscode';
import type { LanguageClient } from 'vscode-languageclient/node';

const DELAY_MS = 300;

export function registerHostTypes(
  client: Pick<LanguageClient, 'sendNotification'>
): vscode.Disposable {
  let timer: NodeJS.Timeout | undefined;
  const read = () => void client.sendNotification(HOST_TYPES_NOTIFICATION).catch(() => {});
  const readSoon = (uri: vscode.Uri) => {
    if (!vscode.workspace.isTrusted || /[\\/]node_modules[\\/]/.test(uri.fsPath)) return;
    clearTimeout(timer);
    timer = setTimeout(read, DELAY_MS);
  };
  if (vscode.workspace.isTrusted) read();
  const watcher = vscode.workspace.createFileSystemWatcher('**/*.{ts,mts,tsx,js,mjs,jsx}');
  return vscode.Disposable.from(
    watcher,
    watcher.onDidChange(readSoon),
    watcher.onDidCreate(readSoon),
    watcher.onDidDelete(readSoon),
    vscode.workspace.onDidGrantWorkspaceTrust(read),
    { dispose: () => clearTimeout(timer) }
  );
}
