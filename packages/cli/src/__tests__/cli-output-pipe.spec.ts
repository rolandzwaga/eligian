/** What a command prints arrives whole when stdout is a pipe with a slow reader. */
import { spawn } from 'node:child_process';
import * as fs from 'node:fs';
import * as os from 'node:os';
import * as path from 'node:path';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';

const CLI = path.join(__dirname, '../../bin/cli.js');

describe('long output through a pipe', () => {
  let dir: string;
  beforeAll(() => {
    dir = fs.mkdtempSync(path.join(os.tmpdir(), 'eligian-pipe-'));
    const calls = Array.from(
      { length: 700 },
      (_, i) => `   unknownOperation${i}( "${'x'.repeat(40)}" )`
    );
    fs.writeFileSync(path.join(dir, 'many.eligian'), `action a() [\n${calls.join('\n')}\n]\n`);
  });
  afterAll(() => fs.rmSync(dir, { recursive: true, force: true }));

  const run = (args: string[], read: (child: ReturnType<typeof spawn>) => void) =>
    new Promise<{ code: number | null; stderr: string }>(resolve => {
      const child = spawn(process.execPath, [CLI, ...args], { cwd: dir });
      let stderr = '';
      child.stderr.setEncoding('utf8').on('data', chunk => {
        stderr += chunk;
      });
      child.on('close', code => resolve({ code, stderr }));
      read(child);
    });

  it.each([
    ['check', 'many.eligian', '--format', 'json'],
    ['fmt', 'many.eligian'],
  ])(
    '%s',
    async (...args) => {
      let text = '';
      const { code } = await run(args, ({ stdout }) => {
        stdout?.setEncoding('utf8').on('data', chunk => {
          text += chunk;
          stdout.pause();
          setTimeout(() => stdout.resume(), 20);
        });
      });
      expect(code).toBe(1);
      expect(text.length).toBeGreaterThan(70_000);
      if (args[0] === 'check') expect(JSON.parse(text).summary.errors).toBeGreaterThan(699);
      else expect(text).toContain('1 file would be reformatted');
    },
    60_000
  );

  it('ends without an error when the reader stops', async () => {
    const { stderr } = await run(['check', 'many.eligian', '--format', 'json'], child => {
      child.stdout?.once('data', () => child.stdout?.destroy());
    });
    expect(stderr).toBe('');
  }, 60_000);
});
