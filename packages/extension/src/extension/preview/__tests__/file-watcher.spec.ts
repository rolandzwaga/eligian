/** The files the preview watches (FileWatcher.ts), with a stand-in for `vscode`. */
import * as path from 'node:path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

type Handler = () => void;

const h = vi.hoisted(() => ({
  watchers: new Map<string, () => void>(),
  save: (_file: string): void => {},
}));

vi.mock('vscode', () => {
  const file = (fsPath: string) => ({ fsPath, toString: () => `file://${fsPath}` });
  return {
    Uri: { file },
    RelativePattern: class {
      constructor(
        public base: { fsPath: string },
        public pattern: string
      ) {}
    },
    workspace: {
      onDidSaveTextDocument: (handler: (document: unknown) => void) => {
        h.save = saved => handler({ uri: file(saved) });
        return { dispose: () => {} };
      },
      createFileSystemWatcher: ({ base, pattern }: any) => {
        const key = `${base.fsPath}|${pattern}`;
        const on = (handler: Handler) => {
          h.watchers.set(key, handler);
          return { dispose: () => {} };
        };
        return {
          onDidCreate: on,
          onDidChange: on,
          onDidDelete: on,
          dispose: () => h.watchers.delete(key),
        };
      },
    },
  };
});

import { FileWatcher } from '../FileWatcher.js';

const at = (name: string) => path.resolve('/p', name);
const directory = path.resolve('/p');

describe('FileWatcher', () => {
  const onChange = vi.fn();
  let watcher: FileWatcher;

  beforeEach(() => {
    vi.useFakeTimers();
    onChange.mockClear();
    watcher = new FileWatcher(onChange);
  });
  afterEach(() => {
    watcher.dispose();
    vi.useRealTimers();
  });

  it('calls back once for changes that come together, on the disk and by a save', () => {
    watcher.watch([at('a.html'), at('b.json')]);
    h.watchers.get(`${directory}|a.html`)?.();
    vi.advanceTimersByTime(200);
    h.save(at('b.json'));
    h.save(at('other.txt'));
    vi.advanceTimersByTime(299);
    expect(onChange).not.toHaveBeenCalled();
    vi.advanceTimersByTime(1);
    expect(onChange).toHaveBeenCalledTimes(1);
  });

  it('watches exactly the files of the last call, and none after dispose', () => {
    watcher.watch([at('a.html'), at('[id].html')]);
    expect([...h.watchers.keys()]).toEqual([`${directory}|a.html`, `${directory}|[[]id[]].html`]);
    watcher.watch([at('b.html')]);
    expect([...h.watchers.keys()]).toEqual([`${directory}|b.html`]);
    h.save(at('b.html'));
    watcher.dispose();
    vi.advanceTimersByTime(1000);
    expect(onChange).not.toHaveBeenCalled();
    expect(h.watchers.size).toBe(0);
  });
});
