/**
 * Under the debugger (F5) the extension host runs with --inspect-brk. A worker
 * that inherits the flag stops on its first line and never answers, so the
 * preview stayed on "Compiling timeline...".
 */
import { Worker } from 'node:worker_threads';
import { describe, expect, it, vi } from 'vitest';
import { HostBundler } from '../preview/host-bundler.js';

vi.mock('node:worker_threads', () => ({
  Worker: vi.fn(
    class {
      on() {}
      unref() {}
      postMessage() {}
      terminate() {}
    }
  ),
}));

describe('HostBundler under the debugger', () => {
  it("does not pass the extension host's own flags on to the worker", async () => {
    const bundler = new HostBundler('/extension');
    const pending = bundler.bundle('/host.ts');
    expect(vi.mocked(Worker).mock.calls[0][1]?.execArgv).toEqual([]);
    bundler.dispose();
    expect(await pending).toEqual({ errors: ['The preview closed'] });
  });
});
