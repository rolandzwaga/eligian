/**
 * Spec 058 Phase 1 (FR-004, FR-006, SC-002, SC-019): an MCP server over stdio writes nothing
 * to stdout but protocol frames. `redirectConsoleToStderr` captures the original
 * `process.stdout.write` for the transport and routes every other writer to stderr.
 *
 * The unit tests stub the streams and `console` with recorders and restore them in
 * `finally`, so vitest's own console is untouched after each test. The noise and crash runs
 * spawn `bin/cli.js mcp` with a preload (`__fixtures__/mcp/noise.mjs`, `crash.mjs`) that
 * fires once the trigger file exists; they need the built CLI. The defect run is in-process:
 * a compiler lock whose `run` dies makes `eligian_check` hit the tool boundary (plan C10).
 * Spec 058 Phase 2 (SC-008(5)): an `eligian_smoke` call through the spawned server, with the
 * default `cliPath`, leaves stdout pure NDJSON.
 * Spec 059 Phase 1 (SC-009, FR-035): `eligian_brief` `status` and `answer` through the spawned
 * server leave stdout pure as well.
 * Spec 059 Phase 2 (SC-014): with a client that announces form elicitation, a refused gated
 * call, `confirm` and `approve-storyboard` (each `elicitation/create` answered) leave it pure.
 */
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { Effect, Layer, Stdio, Stream } from 'effect';
import { afterAll, describe, expect, it, test, vi } from 'vitest';
import { CompilerLock } from '../mcp/compiler-lock.js';
import { layerNodeStdio, redirectConsoleToStderr, stderrLoggerLayer } from '../mcp/stdio.js';
import { evaluateBriefFile, storyboardFor } from './brief-helpers.js';
import { loadPersona, runPersona, type Step } from './brief-persona-driver.js';
import { spawnServer, startInMemoryServer } from './mcp-test-client.js';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const FIXTURES = path.join(HERE, '__fixtures__', 'mcp');
const NOISE_PROJECT = path.join(FIXTURES, 'noise-project');
const SMOKE_PROJECT = path.join(FIXTURES, 'smoke-tool');
/** Spec 059 Phase 2: a program for the refused gated call (copied after the start scan). */
const GATE_PROGRAM = path.join(FIXTURES, 'brief', 'gate', 'program');
/** Spec 060 phase 4: a program with one shader import (copied before the server starts). */
const SHADERS_PROJECT = path.join(HERE, '__fixtures__', 'shaders-smoke');
const built = fs.existsSync(path.resolve(HERE, '..', '..', 'dist', 'cli.mjs'));

const NOISE_SENTINELS = [
  'NOISE-SENTINEL-console.log',
  'NOISE-SENTINEL-console.info',
  'NOISE-SENTINEL-console.debug',
  'NOISE-SENTINEL-stdout.write',
];
const INITIALIZE = {
  protocolVersion: '2025-11-25',
  capabilities: {},
  clientInfo: { name: 'mcp-stdout-spec', version: '0' },
};
/** SC-019 (spec 059 FR-026, P18): the header names the CLI version of `package.json` */
const CLI_VERSION = (
  JSON.parse(fs.readFileSync(path.resolve(HERE, '..', '..', 'package.json'), 'utf-8')) as {
    readonly version: string;
  }
).version;
const escapeRegExp = (text: string): string => text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
const HEADER = new RegExp(
  `^eligian ${escapeRegExp(CLI_VERSION)} · eligius \\d+\\.\\d+\\.\\d+ · eligian_check · `
);
/** Spec 059: the terse persona supplies the idea and one answer for the brief run. */
const TERSE = loadPersona('terse');

const tempDirs: string[] = [];
/** A path in a new temp dir; the test creates the file (the preloads' trigger). */
const triggerPath = (): string => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'eligian-noise-'));
  tempDirs.push(dir);
  return path.join(dir, 'trigger');
};

afterAll(() => {
  for (const dir of tempDirs) fs.rmSync(dir, { recursive: true, force: true });
});

/** Every line of `stdout` is a JSON-RPC 2.0 frame, and no line is left unterminated. */
function expectOnlyFrames(stdout: string): void {
  expect(stdout === '' || stdout.endsWith('\n')).toBe(true);
  for (const line of stdout.split('\n').filter(l => l.trim() !== '')) {
    let frame: unknown;
    expect(() => {
      frame = JSON.parse(line);
    }, line).not.toThrow();
    expect((frame as { jsonrpc?: unknown }).jsonrpc, line).toBe('2.0');
  }
}

/** The spawned child's raw stdout, and a promise for its streams having closed. */
function recordStdout(child: ReturnType<typeof spawnServer>['child']) {
  let stdout = '';
  child.stdout.on('data', (chunk: string) => {
    stdout += chunk;
  });
  const closed = new Promise<void>(resolve => child.on('close', () => resolve()));
  return { stdout: () => stdout, closed };
}

type Writer = typeof process.stdout.write;
const CONSOLE_METHODS = ['log', 'info', 'debug', 'warn', 'error'] as const;

/** Replaces both stream writers and the console methods with recorders, runs `body`, restores. */
function withRecordedStreams(body: (stdout: string[], stderr: string[]) => void): void {
  const stdout: string[] = [];
  const stderr: string[] = [];
  const originalStdoutWrite = process.stdout.write;
  const originalStderrWrite = process.stderr.write;
  const originalConsole = CONSOLE_METHODS.map(method => console[method]);
  const recorder = (into: string[]): Writer =>
    ((chunk: string | Uint8Array) => {
      into.push(typeof chunk === 'string' ? chunk : Buffer.from(chunk).toString('utf-8'));
      return true;
    }) as Writer;
  process.stdout.write = recorder(stdout);
  process.stderr.write = recorder(stderr);
  try {
    body(stdout, stderr);
  } finally {
    process.stdout.write = originalStdoutWrite;
    process.stderr.write = originalStderrWrite;
    CONSOLE_METHODS.forEach((method, i) => {
      console[method] = originalConsole[i];
    });
  }
}

describe('stdout carries only protocol frames', () => {
  it('redirectConsoleToStderr routes every writer', () => {
    withRecordedStreams((stdout, stderr) => {
      const captured = redirectConsoleToStderr();

      console.log('L');
      console.info('I');
      console.debug('D');
      console.warn('W');
      console.error('E');
      process.stdout.write('S');

      const err = stderr.join('');
      for (const sentinel of ['L', 'I', 'D', 'W', 'E', 'S']) {
        expect(err).toContain(sentinel);
      }
      expect(stdout).toEqual([]);

      captured.write('F');
      expect(stdout).toEqual(['F']);
      expect(err).not.toContain('F');

      // Idempotent: a second call returns a writer to the same original stdout.
      redirectConsoleToStderr().write('G');
      expect(stdout).toEqual(['F', 'G']);
      console.log('H');
      expect(stdout).toEqual(['F', 'G']);
      expect(stderr.join('')).toContain('H');
    });
  });

  it('layerNodeStdio writes stdout to the captured writer and stderr to process.stderr', async () => {
    const frames: string[] = [];
    const stderr: string[] = [];
    const originalStderrWrite = process.stderr.write;
    process.stderr.write = ((chunk: string | Uint8Array) => {
      stderr.push(String(chunk));
      return true;
    }) as Writer;
    try {
      const program = Effect.gen(function* () {
        const stdio = yield* Stdio.Stdio;
        yield* Stream.run(Stream.make('frame-1\n', 'frame-2\n'), stdio.stdout());
        yield* Stream.run(Stream.make('log\n'), stdio.stderr());
        return yield* stdio.args;
      });
      const args = await Effect.runPromise(
        program.pipe(
          Effect.provide(
            layerNodeStdio({
              write: chunk => {
                frames.push(String(chunk));
                return true;
              },
            })
          )
        )
      );
      expect(frames).toEqual(['frame-1\n', 'frame-2\n']);
      expect(stderr).toEqual(['log\n']);
      expect(args).toEqual(process.argv.slice(2));
    } finally {
      process.stderr.write = originalStderrWrite;
    }
  });

  it('stderrLoggerLayer logs through console.error, never console.log', async () => {
    const errors: unknown[][] = [];
    const logs: unknown[][] = [];
    const originalError = console.error;
    const originalLog = console.log;
    console.error = (...args: unknown[]) => {
      errors.push(args);
    };
    console.log = (...args: unknown[]) => {
      logs.push(args);
    };
    try {
      await Effect.runPromise(
        Effect.logError('stderr-sentinel').pipe(Effect.provide(stderrLoggerLayer))
      );
    } finally {
      console.error = originalError;
      console.log = originalLog;
    }
    expect(logs).toEqual([]);
    expect(errors.map(args => args.join(' ')).join('\n')).toContain('stderr-sentinel');
  });
});

describe('stdout carries only protocol frames (server runs)', () => {
  test.skipIf(!built)(
    'with console noise after initialize',
    async () => {
      const trigger = triggerPath();
      const server = spawnServer({
        preload: path.join(FIXTURES, 'noise.mjs'),
        env: { ...process.env, ELIGIAN_NOISE_TRIGGER: trigger },
        cwd: NOISE_PROJECT,
      });
      const recorded = recordStdout(server.child);
      try {
        const initialize = await server.request('initialize', INITIALIZE);
        expect(initialize.result).toBeDefined();

        // the redirect is installed by now: the preload writes once the trigger exists
        fs.writeFileSync(trigger, '');
        await vi.waitFor(
          () => {
            for (const sentinel of NOISE_SENTINELS) expect(server.stderr()).toContain(sentinel);
          },
          { timeout: 10_000, interval: 50 }
        );

        server.notify('notifications/initialized');
        const tools = await server.request('tools/list');
        expect(tools.error).toBeUndefined();

        // Phase 4 SC-013: the resource and prompt methods answer in frames too
        const resources = await server.request('resources/list');
        expect(resources.error).toBeUndefined();
        expect(JSON.stringify(resources.result)).toContain('eligian://docs/storyboard');
        const storyboard = await server.request('resources/read', {
          uri: 'eligian://docs/storyboard',
        });
        expect(storyboard.error).toBeUndefined();
        const missing = await server.request('resources/read', { uri: 'eligian://docs/nope' });
        expect(missing.error).toBeDefined();
        const prompt = await server.request('prompts/get', {
          name: 'new-presentation',
          arguments: { idea: 'x' },
        });
        expect(prompt.error).toBeUndefined();

        const check = await server.request('tools/call', {
          name: 'eligian_check',
          arguments: { paths: [NOISE_PROJECT] },
        });
        expect(check.error).toBeUndefined();
        const result = check.result as { content: { text: string }[]; isError?: boolean };
        const text = result.content[0].text;
        const payload = JSON.parse(text);
        expect(result.isError, text).not.toBe(true);
        // the fixture ran through Langium, Typir, the Eligius lint and the review pass
        const codes = (payload.diagnostics as { code: string }[]).map(d => d.code);
        expect(codes).toContain('controller-imbalance');
        expect(codes.some(code => code.startsWith('eligius-'))).toBe(true);

        await server.close();
        await recorded.closed;

        expectOnlyFrames(recorded.stdout());
        for (const sentinel of NOISE_SENTINELS) {
          expect(recorded.stdout()).not.toContain(sentinel);
          expect(server.stderr()).toContain(sentinel);
        }
        const telemetry = server
          .stderr()
          .split('\n')
          .filter(line => line.startsWith('{"t":'))
          .map(line => JSON.parse(line) as { tool: string });
        expect(telemetry.some(line => line.tool === 'eligian_check')).toBe(true);

        // SC-019: the header carries the CLI version of package.json
        expect(payload.header).toMatch(HEADER);
        expect(text.startsWith(`{"header":"eligian ${CLI_VERSION} · `)).toBe(true);
      } finally {
        server.child.kill();
      }
    },
    60_000
  );

  // SC-008(5): the smoke child's stdout is read by the tool, never passed through
  test.skipIf(!built)(
    'stdout stays pure NDJSON during an eligian_smoke call (default cliPath)',
    async () => {
      const server = spawnServer({ cwd: SMOKE_PROJECT });
      const recorded = recordStdout(server.child);
      try {
        const initialize = await server.request('initialize', INITIALIZE);
        expect(initialize.result).toBeDefined();
        server.notify('notifications/initialized');

        const smoke = await server.request('tools/call', {
          name: 'eligian_smoke',
          arguments: { paths: [path.join(SMOKE_PROJECT, 'a', 'main.eligian')] },
        });
        expect(smoke.error).toBeUndefined();
        const result = smoke.result as { content: { text: string }[]; isError?: boolean };
        const text = result.content[0].text;
        expect(result.isError, text).not.toBe(true);
        // a timeline came back: the default cliPath (the bundle's bin/cli.js) resolved
        const payload = JSON.parse(text) as { files: { timelines: unknown[] }[] };
        const timelines = payload.files.flatMap(file => file.timelines);
        expect(timelines.length, text).toBeGreaterThanOrEqual(1);

        await server.close();
        await recorded.closed;

        expectOnlyFrames(recorded.stdout());
      } finally {
        server.child.kill();
      }
    },
    60_000
  );

  // Spec 060 phase 4 SC-018: the shader templates travel in the result frame, nowhere else
  test.skipIf(!built)(
    'eligian_compile full returns templates in frames only',
    async () => {
      const project = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), 'eligian-shaders-')));
      tempDirs.push(project);
      fs.cpSync(SHADERS_PROJECT, project, { recursive: true });
      const server = spawnServer({ cwd: project });
      const recorded = recordStdout(server.child);
      try {
        const initialize = await server.request('initialize', INITIALIZE);
        expect(initialize.result).toBeDefined();
        server.notify('notifications/initialized');

        const compile = await server.request('tools/call', {
          name: 'eligian_compile',
          arguments: { path: 'main.eligian', view: 'full' },
        });
        expect(compile.error, server.stderr()).toBeUndefined();
        const result = compile.result as {
          content: { text: string }[];
          isError?: boolean;
          structuredContent?: { templates?: Record<string, string> };
        };
        const text = result.content[0].text;
        expect(result.isError, text).not.toBe(true);
        const shader = fs.readFileSync(path.join(project, 'dots.frag'), 'utf8');
        expect(result.structuredContent?.templates).toEqual({ 'shader/dots.frag': shader });
        expect(JSON.parse(text).templates).toEqual({ 'shader/dots.frag': shader });

        await server.close();
        await recorded.closed;

        expectOnlyFrames(recorded.stdout());
      } finally {
        server.child.kill();
      }
    },
    60_000
  );

  // Spec 059 SC-009 (FR-035): the brief interview writes BRIEF.md, never stdout
  test.skipIf(!built)(
    'eligian_brief over the spawned server leaves stdout pure',
    async () => {
      const project = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), 'eligian-brief-')));
      tempDirs.push(project);
      const server = spawnServer({ cwd: project });
      const recorded = recordStdout(server.child);
      try {
        const initialize = await server.request('initialize', INITIALIZE);
        expect(initialize.result).toBeDefined();
        server.notify('notifications/initialized');

        const call = async (args: Record<string, unknown>) => {
          const response = await server.request('tools/call', {
            name: 'eligian_brief',
            arguments: args,
          });
          expect(response.error, server.stderr()).toBeUndefined();
          const result = response.result as { content: { text: string }[]; isError?: boolean };
          const text = result.content[0].text;
          expect(result.isError, text).not.toBe(true);
          return JSON.parse(text) as {
            round: { id: string }[];
            rejected: unknown[];
            file: string;
          };
        };

        const status = await call({ action: 'status', idea: TERSE.idea });
        expect(status.round.length).toBeGreaterThan(0);
        const id = status.round[0].id;
        const entry = TERSE.answers[id];
        if (entry === undefined) throw new Error(`the terse persona has no answer for ${id}`);
        const one = 'values' in entry ? entry.values[0] : entry;
        const answered = await call({
          action: 'answer',
          answers: [
            { id, value: one.value, ...(one.delegated === true ? { delegated: true } : {}) },
          ],
        });
        expect(answered.rejected).toEqual([]);
        expect(fs.existsSync(answered.file)).toBe(true);

        await server.close();
        await recorded.closed;

        expectOnlyFrames(recorded.stdout());
      } finally {
        server.child.kill();
      }
    },
    60_000
  );

  // Spec 059 Phase 2 SC-014: elicitation requests are server request frames on stdout
  test.skipIf(!built)(
    'elicitation frames keep stdout pure',
    async () => {
      const project = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), 'eligian-elicit-')));
      const stateDir = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), 'eligian-state-')));
      tempDirs.push(project, stateDir);
      const server = spawnServer({
        cwd: project,
        env: { ...process.env, ELIGIAN_STATE_DIR: stateDir },
      });
      const recorded = recordStdout(server.child);
      const elicited: string[] = [];
      server.onFrame(frame => {
        const request = frame as {
          id?: string | number;
          method?: unknown;
          params?: { requestedSchema?: { properties?: Record<string, unknown> } };
        };
        if (request.method !== 'elicitation/create' || request.id === undefined) return;
        // the one required boolean: `confirmed` for confirm, `approved` for approve-storyboard
        const field = Object.keys(request.params?.requestedSchema?.properties ?? {})[0];
        elicited.push(field);
        server.send({
          jsonrpc: '2.0',
          id: request.id,
          result: { action: 'accept', content: { [field]: true } },
        });
      });
      try {
        const initialize = await server.request('initialize', {
          ...INITIALIZE,
          capabilities: { elicitation: { form: {} } },
        });
        expect(initialize.result).toBeDefined();
        server.notify('notifications/initialized');

        const call = async (name: string, args: Record<string, unknown>) => {
          const response = await server.request('tools/call', { name, arguments: args });
          expect(response.error, server.stderr()).toBeUndefined();
          const result = response.result as { content: { text: string }[]; isError?: boolean };
          return { isError: result.isError === true, payload: JSON.parse(result.content[0].text) };
        };
        const brief = async (args: Record<string, unknown>) => {
          const result = await call('eligian_brief', args);
          expect(result.isError, JSON.stringify(result.payload)).toBe(false);
          return result.payload;
        };

        const run = await runPersona(
          TERSE,
          async answers => (await brief({ action: 'answer', answers })) as Step,
          async () => (await brief({ action: 'status', idea: TERSE.idea })) as Step
        );
        expect(run.final.state).toBe('complete');

        // a gated call refused: the program's directory has a complete, unconfirmed brief
        fs.cpSync(GATE_PROGRAM, project, { recursive: true });
        const refused = await call('eligian_check', { paths: ['main.eligian'] });
        expect(refused.isError, JSON.stringify(refused.payload)).toBe(true);
        expect(refused.payload.error.kind).toBe('gate');
        expect(refused.payload.error.gate.code).toBe('brief-not-confirmed');

        const confirmed = await brief({ action: 'confirm' });
        expect(confirmed.state).toBe('confirmed');
        expect(confirmed.signoff).toEqual({ mode: 'elicitation' });

        fs.writeFileSync(
          path.join(project, 'STORYBOARD.md'),
          storyboardFor(await evaluateBriefFile(project, { stateDir }))
        );
        const approved = await brief({ action: 'approve-storyboard' });
        expect(approved.state).toBe('approved');
        expect(approved.signoff).toEqual({ mode: 'elicitation' });

        await server.close();
        await recorded.closed;

        expect(elicited).toEqual(['confirmed', 'approved']);
        const requests = server
          .frames()
          .filter(
            frame =>
              (frame as { method?: unknown }).method === 'elicitation/create' &&
              (frame as { id?: unknown }).id !== undefined
          );
        expect(requests.length).toBeGreaterThanOrEqual(1);
        expectOnlyFrames(recorded.stdout());
        expectOnlyFrames(
          server
            .stdoutLines()
            .map(line => `${line}\n`)
            .join('')
        );
      } finally {
        server.child.kill();
      }
    },
    120_000
  );

  test.skipIf(!built)(
    'an uncaught exception goes to stderr',
    async () => {
      const trigger = triggerPath();
      const server = spawnServer({
        preload: path.join(FIXTURES, 'crash.mjs'),
        env: { ...process.env, ELIGIAN_NOISE_TRIGGER: trigger },
        cwd: NOISE_PROJECT,
      });
      const recorded = recordStdout(server.child);
      try {
        const initialize = await server.request('initialize', INITIALIZE);
        expect(initialize.result).toBeDefined();

        fs.writeFileSync(trigger, '');
        const exit = await server.exited;
        await recorded.closed;

        expect(exit.code).not.toBeNull();
        expect(exit.code).not.toBe(0);
        expect(server.stderr()).toContain('CRASH-SENTINEL uncaught exception from the preload');
        expect(recorded.stdout()).not.toContain('CRASH-SENTINEL');
        expectOnlyFrames(recorded.stdout());
      } finally {
        server.child.kill();
      }
    },
    60_000
  );

  it('a tool defect is logged to stderr and answered as kind internal', async () => {
    const dyingLock = Layer.succeed(
      CompilerLock,
      CompilerLock.of({ run: () => Effect.die(new Error('LOCK-DEFECT-SENTINEL')) })
    );
    const error = vi.spyOn(console, 'error').mockImplementation(() => {});
    const log = vi.spyOn(console, 'log').mockImplementation(() => {});
    const server = await startInMemoryServer({
      cwd: NOISE_PROJECT,
      docsRoot: path.join(FIXTURES, 'docs-mini'),
      lock: dyingLock,
    });
    try {
      const result = await server.callTool('eligian_check', {
        paths: [path.join(NOISE_PROJECT, 'main.eligian')],
      });

      // (a) a declared failure of kind internal, in FR-005's shape
      const raw = result.raw as { content: { text: string }[] };
      expect(result.isError).toBe(true);
      expect(raw.content[0].text.startsWith('{"header":')).toBe(true);
      expect(result.payload.error.kind).toBe('internal');
      expect(result.payload.error.message).toContain('LOCK-DEFECT-SENTINEL');

      // (b) the recorded stdout holds JSON-RPC frames only
      const frames = server.frames();
      expect(frames.length).toBeGreaterThan(0);
      for (const frame of frames) {
        expect(typeof frame).toBe('object');
        expect((frame as { jsonrpc?: unknown }).jsonrpc).toBe('2.0');
      }

      // (c) the defect reached console.error (stderr), and console.log was never called
      const logged = error.mock.calls
        .map(args => args.map(arg => (arg instanceof Error ? arg.stack : String(arg))).join(' '))
        .join('\n');
      expect(logged).toContain('LOCK-DEFECT-SENTINEL');
      expect(log).not.toHaveBeenCalled();
    } finally {
      await server.close();
      error.mockRestore();
      log.mockRestore();
    }
  });
});
