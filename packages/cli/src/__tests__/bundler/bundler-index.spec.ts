/** `createBundle`: what it writes, where, and when it refuses. */

import * as fs from 'node:fs/promises';
import * as os from 'node:os';
import * as path from 'node:path';
import { Cause, Effect, Exit } from 'effect';
import { afterEach, beforeEach, describe, expect, test } from 'vitest';
import { createBundle, OutputExistsError } from '../../bundler/index.js';
import type { BundleOptions } from '../../bundler/types.js';

const PROGRAM = `styles "./styles.css"
timeline "Test Presentation" in "body" using raf {
  at 0s..1s [ selectElement(".slide") ] [ ]
}
`;

describe('createBundle', () => {
  let dir: string;

  beforeEach(async () => {
    dir = await fs.mkdtemp(path.join(os.tmpdir(), 'eligian-bundler-test-'));
    await fs.writeFile(path.join(dir, 'styles.css'), '.slide { background: #fff; }');
  });
  afterEach(() => fs.rm(dir, { recursive: true, force: true }));

  const write = async (name: string, content: string = PROGRAM): Promise<string> => {
    const file = path.join(dir, name);
    await fs.writeFile(file, content);
    return file;
  };
  const bundle = (file: string, options?: BundleOptions) =>
    Effect.runPromise(createBundle(file, options));
  const read = (outputDir: string, name: string) =>
    fs.readFile(path.join(outputDir, name), 'utf-8');

  test('writes the page and its script next to the program, and reports them', async () => {
    const { outputDir, files, stats } = await bundle(await write('talk.eligian'));

    expect(outputDir).toBe(path.join(dir, 'talk.bundle'));
    expect(files.map(file => [file.path, file.type])).toEqual(
      expect.arrayContaining([
        ['index.html', 'html'],
        ['bundle.js', 'javascript'],
      ])
    );
    expect(stats).toMatchObject({ fileCount: files.length, cssFilesCombined: 1 });
    expect(stats.totalSize).toBe(files.reduce((sum, file) => sum + file.size, 0));
    const html = await read(outputDir, 'index.html');
    expect(html).toContain('<!DOCTYPE html>');
    expect(html).toContain('<title>Test Presentation</title>');
    expect(html).toContain('background: #fff');
    expect(await read(outputDir, 'bundle.js')).toContain('Test Presentation');
  });

  test('puts the captions of a video in the configuration', async () => {
    const vtt = 'WEBVTT\n\n00:00.000 --> 00:01.000\nHello\n';
    await write('film.mp4', 'x');
    await write('film.vtt', vtt);
    const file = await write(
      'film.eligian',
      `timeline "Film" in "body" using video from "./film.mp4" {
  captions { "en-US" "./film.vtt" }
  at 0s..1s [ log("x") ]
}
`
    );

    const { outputDir } = await bundle(file);

    expect(await read(outputDir, 'bundle.js')).toContain(
      `data:text/vtt;base64,${Buffer.from(vtt).toString('base64')}`
    );
    expect(await fs.readdir(path.join(outputDir, 'assets'))).toEqual(['film.mp4']);
  });

  test('a directory that exists is refused without force', async () => {
    const file = await write('talk.eligian');
    const outputDir = path.join(dir, 'out');
    await fs.mkdir(outputDir);

    const refused = await Effect.runPromiseExit(createBundle(file, { outputDir }));
    expect(Exit.isFailure(refused) && Cause.squash(refused.cause)).toBeInstanceOf(
      OutputExistsError
    );
    expect((await bundle(file, { outputDir, force: true })).outputDir).toBe(outputDir);
  });

  test('minify makes the script smaller, sourcemap puts the map in it', async () => {
    const file = await write('talk.eligian');
    const scriptOf = async (name: string, options: BundleOptions) =>
      read(
        (await bundle(file, { ...options, outputDir: path.join(dir, name) })).outputDir,
        'bundle.js'
      );

    const plain = await scriptOf('plain', {});
    expect((await scriptOf('small', { minify: true })).length).toBeLessThan(plain.length);
    expect(plain).not.toContain('//# sourceMappingURL=data:');
    expect(await scriptOf('mapped', { sourcemap: true })).toContain('//# sourceMappingURL=data:');
  });

  test('fails on a program that is not there, or that does not compile', async () => {
    const files = [path.join(dir, 'missing.eligian'), await write('bad.eligian', 'not eligian')];
    for (const file of files) {
      expect(Exit.isFailure(await Effect.runPromiseExit(createBundle(file)))).toBe(true);
    }
  });
});
