/**
 * Closing a record store's scope waits for its running scan (`makeRecordStore().start`,
 * spec 059 FR-003). The scan is held inside `ensureEligianDir`: past its abort check, about to
 * write `.eligian/`. Before the fix `Scope.close` resolved at once and that write landed after
 * it, so a caller that removed the root after closing the server raced the scan
 * (`ENOTEMPTY` in mcp-server.spec.ts's `afterEach` on CI, 2026-12-21).
 *
 * A file of its own: the `vi.mock` of `ensureEligianDir` would hold every scan of
 * brief-known-programs.spec.ts.
 */
import * as fs from 'node:fs';
import * as os from 'node:os';
import * as path from 'node:path';
import { Effect, Exit, Scope } from 'effect';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { makeRecordStore } from '../mcp/brief/known-programs.js';

const gate = vi.hoisted(() => ({
  /** Awaited by `ensureEligianDir` before the real one runs; open when undefined */
  hold: undefined as Promise<void> | undefined,
  entered: (): void => {},
}));

vi.mock('../dev/runtime-reports.js', async importOriginal => {
  const actual = await importOriginal<typeof import('../dev/runtime-reports.js')>();
  return {
    ...actual,
    ensureEligianDir: async (root: string): Promise<string> => {
      gate.entered();
      if (gate.hold !== undefined) await gate.hold;
      return actual.ensureEligianDir(root);
    },
  };
});

/** true when `promise` has not settled after `ms` */
async function pendingAfter(promise: Promise<unknown>, ms: number): Promise<boolean> {
  let settled = false;
  promise.then(
    () => {
      settled = true;
    },
    () => {
      settled = true;
    }
  );
  await new Promise(resolve => setTimeout(resolve, ms));
  return !settled;
}

describe('closing the record store scope', () => {
  let root: string;

  beforeEach(() => {
    root = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), 'eligian-record-close-')));
    fs.writeFileSync(path.join(root, 'a.eligian'), 'timeline "A" in "#s" using raf {}\n');
  });

  afterEach(() => {
    gate.hold = undefined;
    gate.entered = () => {};
    fs.rmSync(root, { recursive: true, force: true });
  });

  it('waits for a scan that is writing .eligian/, and nothing is written after it', async () => {
    let release = (): void => {};
    gate.hold = new Promise<void>(resolve => {
      release = resolve;
    });
    const entered = new Promise<void>(resolve => {
      gate.entered = resolve;
    });
    const store = makeRecordStore();
    const scope = Scope.makeUnsafe();
    await Effect.runPromise(Scope.provide(scope)(store.start(root)));
    await entered;

    const closing = Effect.runPromise(Scope.close(scope, Exit.void));
    expect(await pendingAfter(closing, 200)).toBe(true);

    release();
    await closing;
    // the aborted scan made .eligian/ but wrote no record; removing the root right after the
    // close is what mcp-server.spec.ts does, and it must not race a write
    expect(fs.existsSync(path.join(root, '.eligian', 'programs.json'))).toBe(false);
    fs.rmSync(root, { recursive: true });
    await new Promise(resolve => setTimeout(resolve, 100));
    expect(fs.existsSync(root)).toBe(false);
  });
});
