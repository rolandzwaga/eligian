/**
 * Compilations share their services, and with them the CSS registry: what one program imports must
 * not count for another, nor for a later compilation of the same file (feature 019).
 */
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import * as os from 'node:os';
import * as path from 'node:path';
import { Effect } from 'effect';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { parseSource } from '../compiler/pipeline.js';

const programWith = (className: string): string => `
styles "./styles.css"

timeline "Test" in "#box" using raf {
  at 0s..1s target "#box" [ addClass("${className}") ] []
}
`;

const VALID = 'valid';
const unknownClass = (name: string) => expect.stringContaining(`Unknown CSS class: '${name}'`);

let directory: string;

beforeEach(() => {
  directory = mkdtempSync(path.join(os.tmpdir(), 'eligian-isolation-'));
  for (const [name, className] of [
    ['a', 'button'],
    ['b', 'card'],
  ]) {
    mkdirSync(path.join(directory, name));
    writeFileSync(path.join(directory, name, 'styles.css'), `#box {} .${className} {}`);
  }
});
afterEach(() => rmSync(directory, { recursive: true, force: true }));

/** Compile `source` as `main.eligian` in `a` or `b`: `VALID` or the message of its error */
const parse = (folder: string, source: string): Promise<string> =>
  Effect.runPromise(
    parseSource(source, path.join(directory, folder, 'main.eligian')).pipe(
      Effect.match({ onSuccess: () => VALID, onFailure: ({ message }) => message })
    )
  );

describe('CSS State Isolation', () => {
  it('a program does not see the stylesheet of the one before it', async () => {
    expect(await parse('a', programWith('button'))).toBe(VALID);
    expect(await parse('b', programWith('button'))).toEqual(unknownClass('button'));
    expect(await parse('b', programWith('card'))).toBe(VALID);
    expect(await parse('a', programWith('card'))).toEqual(unknownClass('card'));
  });

  it('the same program gives the same error every time', async () => {
    const source = programWith('missing');
    const results = [];
    for (let i = 0; i < 3; i++) results.push(await parse('a', source));

    expect(results[0]).toEqual(unknownClass('missing'));
    expect(new Set(results).size).toBe(1);
  });

  it('a file that no longer imports a stylesheet no longer sees it', async () => {
    const source = programWith('button');
    expect(await parse('a', source)).toBe(VALID);
    expect(await parse('a', source.replace('styles "./styles.css"', ''))).toEqual(
      expect.stringContaining("Unknown CSS ID in timeline container selector: 'box'")
    );
  });
});
