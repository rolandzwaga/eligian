/**
 * Calls back when one of a set of files changes, once for changes that come together.
 *
 * On the disk as well as by a save in the editor: a coding agent or git also changes files, and a
 * save is heard at once, also where VS Code is told not to watch (`files.watcherExclude`).
 */

import * as path from 'node:path';
import * as vscode from 'vscode';

const DEBOUNCE_DELAY = 300; // milliseconds

export class FileWatcher {
  /** By the URI of the file */
  private readonly watchers = new Map<string, vscode.FileSystemWatcher>();
  private readonly saves: vscode.Disposable;
  private timer: ReturnType<typeof setTimeout> | undefined;

  constructor(private readonly onChange: () => void) {
    this.saves = vscode.workspace.onDidSaveTextDocument(document => {
      if (this.watchers.has(document.uri.toString())) this.changed();
    });
  }

  /** Watch exactly these files (absolute paths); one that is not there yet is seen when it comes. */
  public watch(files: Iterable<string>): void {
    const wanted = new Map([...files].map(file => [vscode.Uri.file(file).toString(), file]));
    for (const [key, watcher] of this.watchers) {
      if (wanted.has(key)) continue;
      watcher.dispose();
      this.watchers.delete(key);
    }
    for (const [key, file] of wanted) {
      if (this.watchers.has(key)) continue;
      const watcher = vscode.workspace.createFileSystemWatcher(
        new vscode.RelativePattern(vscode.Uri.file(path.dirname(file)), globOf(path.basename(file)))
      );
      watcher.onDidCreate(() => this.changed());
      watcher.onDidChange(() => this.changed());
      watcher.onDidDelete(() => this.changed());
      this.watchers.set(key, watcher);
    }
  }

  private changed(): void {
    clearTimeout(this.timer);
    this.timer = setTimeout(this.onChange, DEBOUNCE_DELAY);
  }

  public dispose(): void {
    clearTimeout(this.timer);
    this.saves.dispose();
    for (const watcher of this.watchers.values()) watcher.dispose();
    this.watchers.clear();
  }
}

/** The glob that fits only this file name: `[id].html` is a name as well. */
const globOf = (name: string): string => name.replace(/[[\]{}*?]/g, '[$&]');
