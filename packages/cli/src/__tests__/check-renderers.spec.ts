/**
 * `eligian check` on a renderer attached inside a library action (spec 060 phase 3, FR-027,
 * SC-025): the importing program reports `unknown-renderer` at its import entry, and the
 * Eligius lint's `eligius-E320` is not reported (FR-011).
 */
import { spawnSync } from 'node:child_process';
import * as fs from 'node:fs';
import * as path from 'node:path';
import { describe, expect, it } from 'vitest';

const CLI = path.resolve(__dirname, '..', '..', 'bin', 'cli.js');
const FIXTURE = path.join(__dirname, '__fixtures__', 'renderers-library');
const MAIN = path.join(FIXTURE, 'main.eligian');

/** 1-based line and column of the `a` entry inside `import { a }`. */
function importEntryPosition(text: string): { line: number; column: number } {
  const lines = text.split(/\r?\n/);
  const index = lines.findIndex(l => l.startsWith('import { a }'));
  return { line: index + 1, column: lines[index].indexOf('a }') + 1 };
}

describe('eligian check: library renderers (spec 060 phase 3)', () => {
  it('eligian check reports the library renderer at the program import', () => {
    const result = spawnSync(process.execPath, [CLI, 'check', MAIN], {
      cwd: FIXTURE,
      encoding: 'utf8',
    });
    const { line, column } = importEntryPosition(fs.readFileSync(MAIN, 'utf8'));

    expect(result.status).not.toBe(0);
    expect(result.stdout).toContain('unknown-renderer');
    // The pretty format: the file on its own line, then `line:column  error  message  code`.
    const lines = result.stdout.split(/\r?\n/);
    const heading = lines.findIndex(l => l.trim() === 'main.eligian');
    expect(heading).toBeGreaterThanOrEqual(0);
    const diagnostic = lines.slice(heading + 1).find(l => l.includes('unknown-renderer'));
    expect(diagnostic).toMatch(new RegExp(`^\\s*${line}:${column}\\s+error\\s`));
    expect(diagnostic).toContain("'Glob'");
    expect(result.stdout).not.toContain('eligius-E320');
  });
});
