/**
 * The CLI in a child process, for the tools that play a program or open a browser: neither runs in
 * the server. The child's stderr goes to the server's stderr with the command in front; nothing
 * reaches the server's stdout.
 */
import { type ChildProcess, spawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { Effect } from 'effect';
import { type ToolError, toToolError } from './errors.js';

/** The `bin/cli.js` beside the running bundle (`dist/cli.mjs` → `bin/cli.js`). */
export const defaultCliPath = (): string =>
  fileURLToPath(new URL('../bin/cli.js', import.meta.url));

export interface CliOutcome {
  readonly exitCode: number | null;
  readonly timedOut: boolean;
  /** After a timeout the last line can be cut off */
  readonly stdout: string;
  readonly stderr: string;
}

/** Kills the child (unless it already exited) and resolves once it has exited. */
const killAndWait = (child: ChildProcess): Promise<void> =>
  new Promise(resolve => {
    if (child.exitCode !== null || child.signalCode !== null) {
      resolve();
      return;
    }
    child.once('exit', () => resolve());
    child.kill();
  });

export const toServerLog = (command: string, text: string): void => {
  process.stderr.write(text.replace(/^(?=.)/gm, `${command}: `));
};

/** `eligian <args>` as a child; interrupting the call stops it and waits until it is gone. */
export const runCli = (
  cliPath: string,
  args: readonly string[],
  options: {
    readonly cwd: string;
    readonly timeoutMs: number;
    readonly env?: NodeJS.ProcessEnv;
    readonly onSpawn?: (pid: number) => void;
  }
): Effect.Effect<CliOutcome, ToolError> =>
  Effect.callback<CliOutcome, ToolError>(resume => {
    let stdout = '';
    let stderr = '';
    let logged = 0;
    let timedOut = false;
    /** Whole lines only: a piece of the stream can end in the middle of one. */
    const log = (end: number) => {
      toServerLog(args[0], stderr.slice(logged, end));
      logged = end;
    };
    const child = spawn(process.execPath, [cliPath, ...args], {
      cwd: options.cwd,
      env: options.env,
      shell: false,
      stdio: ['ignore', 'pipe', 'pipe'],
    });
    child.stdout.setEncoding('utf8').on('data', (chunk: string) => {
      stdout += chunk;
    });
    child.stderr.setEncoding('utf8').on('data', (chunk: string) => {
      stderr += chunk;
      if (chunk.includes('\n')) log(stderr.lastIndexOf('\n') + 1);
    });
    const timer = setTimeout(() => {
      timedOut = true;
      child.kill();
    }, options.timeoutMs);
    child.once('error', error => {
      clearTimeout(timer);
      resume(Effect.fail(toToolError('read', cliPath)(error)));
    });
    child.once('close', exitCode => {
      clearTimeout(timer);
      if (logged < stderr.length) {
        log(stderr.length);
        process.stderr.write('\n');
      }
      resume(Effect.succeed({ exitCode, timedOut, stdout, stderr }));
    });
    if (child.pid !== undefined) options.onSpawn?.(child.pid);
    return Effect.promise(() => {
      clearTimeout(timer);
      return killAndWait(child);
    });
  });
