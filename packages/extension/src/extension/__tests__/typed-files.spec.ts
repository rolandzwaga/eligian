import { afterEach, beforeEach, expect, test, vi } from 'vitest';

type Listener = (uri: { fsPath: string }) => void;

const h = vi.hoisted(() => ({
  trusted: true,
  changed: [] as Listener[],
  granted: [] as (() => void)[],
}));

vi.mock('vscode', async importOriginal => {
  const disposable = { dispose: vi.fn() };
  const into =
    <T>(listeners: T[]) =>
    (listener: T) => {
      listeners.push(listener);
      return disposable;
    };
  return {
    ...(await importOriginal<typeof import('vscode')>()),
    Disposable: { from: () => disposable },
    workspace: {
      get isTrusted() {
        return h.trusted;
      },
      createFileSystemWatcher: () => ({
        onDidChange: (listener: Listener) => into(h.changed)(listener),
        onDidCreate: () => disposable,
        onDidDelete: () => disposable,
        dispose: vi.fn(),
      }),
      onDidGrantWorkspaceTrust: (listener: () => void) => into(h.granted)(listener),
    },
  };
});

const { registerTypedFiles } = await import('../typed-files.js');

const sendNotification = vi.fn(async (_type: unknown) => {});
const change = (fsPath: string) => h.changed[0]({ fsPath });

beforeEach(() => {
  vi.useFakeTimers();
  h.trusted = true;
  h.changed = [];
  h.granted = [];
  sendNotification.mockClear();
});
afterEach(() => vi.useRealTimers());

test('a trusted workspace: at the start, and once after changes of modules', () => {
  registerTypedFiles({ sendNotification });
  expect(sendNotification).toHaveBeenCalledTimes(1);
  change('/w/host.ts');
  change('/w/data.ts');
  vi.runAllTimers();
  expect(sendNotification).toHaveBeenCalledTimes(2);
  change('/w/node_modules/x/index.js');
  vi.runAllTimers();
  expect(sendNotification).toHaveBeenCalledTimes(2);
  expect(sendNotification).toHaveBeenLastCalledWith('eligian/hostTypes');
});

test('a JSON file, also in an untrusted workspace', () => {
  h.trusted = false;
  registerTypedFiles({ sendNotification });
  h.changed[1]({ fsPath: '/w/race.json' });
  vi.runAllTimers();
  expect(sendNotification.mock.calls).toEqual([['eligian/dataFiles']]);
});

test('an untrusted workspace: not before it is trusted', () => {
  h.trusted = false;
  registerTypedFiles({ sendNotification });
  change('/w/host.ts');
  vi.runAllTimers();
  expect(sendNotification).not.toHaveBeenCalled();
  h.trusted = true;
  h.granted[0]();
  expect(sendNotification).toHaveBeenCalledTimes(1);
});
