/**
 * Tells the language server about the files that give types (spec 070), when they change: the JSON
 * that `loadJson` reads, and the host modules (`extensions "./host.ts"`) with what they import. The
 * modules only in a trusted workspace, since reading them runs the TypeScript in its node_modules.
 */
import { DATA_FILES_NOTIFICATION, HOST_TYPES_NOTIFICATION } from '@eligian/language';
import * as vscode from 'vscode';
import type { LanguageClient } from 'vscode-languageclient/node';

const DELAY_MS = 300;

/** Calls `changed` once after a series of changes */
function watch(glob: string, changed: () => void): vscode.Disposable {
  let timer: NodeJS.Timeout | undefined;
  const soon = (uri: vscode.Uri) => {
    if (/[\\/]node_modules[\\/]/.test(uri.fsPath)) return;
    clearTimeout(timer);
    timer = setTimeout(changed, DELAY_MS);
  };
  const watcher = vscode.workspace.createFileSystemWatcher(glob);
  return vscode.Disposable.from(
    watcher,
    watcher.onDidChange(soon),
    watcher.onDidCreate(soon),
    watcher.onDidDelete(soon),
    { dispose: () => clearTimeout(timer) }
  );
}

export function registerTypedFiles(
  client: Pick<LanguageClient, 'sendNotification'>
): vscode.Disposable {
  const send = (type: string) => void client.sendNotification(type).catch(() => {});
  const readModules = () => {
    if (vscode.workspace.isTrusted) send(HOST_TYPES_NOTIFICATION);
  };
  readModules();
  return vscode.Disposable.from(
    watch('**/*.{ts,mts,tsx,js,mjs,jsx}', readModules),
    watch('**/*.json', () => send(DATA_FILES_NOTIFICATION)),
    vscode.workspace.onDidGrantWorkspaceTrust(readModules)
  );
}
