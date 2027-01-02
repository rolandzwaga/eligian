/**
 * Spec 060 phase 4 (FR-010, FR-015): the templates of a compile and the D4 sidecar.
 *
 * `compileFile` carries the shader texts of a program's shader imports as
 * `templates` (`shader/<path>` → text), never inside the configuration, and
 * has no `templates` key when the program imports no shader.
 */
import { spawnSync } from 'node:child_process';
import * as fs from 'node:fs';
import * as os from 'node:os';
import * as path from 'node:path';
import { afterAll, describe, expect, it } from 'vitest';
import { templatesPath } from '../cli-options.js';
import { compileFile } from '../compile-file.js';
import { builtCli } from './fresh-bundle.js';

const FIXTURES = path.join(__dirname, '__fixtures__');

const tempDirs: string[] = [];

afterAll(() => {
  for (const dir of tempDirs) fs.rmSync(dir, { recursive: true, force: true });
});

/** A fresh copy of a fixture directory; returns its main.eligian path. */
function copyFixture(name: string): string {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'eligian-shader-sidecar-'));
  tempDirs.push(dir);
  fs.cpSync(path.join(FIXTURES, name), dir, { recursive: true });
  return path.join(dir, 'main.eligian');
}

describe('compileFile templates', () => {
  it('carries the templates', async () => {
    const main = copyFixture('shaders-smoke');
    const dots = fs.readFileSync(path.join(path.dirname(main), 'dots.frag'), 'utf8');
    const result = await compileFile(main);
    expect(result.templates).toEqual({ 'shader/dots.frag': dots });
  });

  it('compileFile: no templates key without a shader', async () => {
    const main = copyFixture('renderers-smoke');
    const result = await compileFile(main);
    expect('templates' in result).toBe(false);
  });
});

/** Runs the real entry in `cwd`. */
function cli(cwd: string, args: readonly string[]) {
  return spawnSync('node', [builtCli(), ...args], { cwd, encoding: 'utf-8' });
}

/** Every file under `dir`, relative, sorted. */
function listFiles(dir: string): string[] {
  return (fs.readdirSync(dir, { recursive: true }) as string[])
    .filter(entry => fs.statSync(path.join(dir, entry)).isFile())
    .sort();
}

/** The `*.templates.json` files anywhere under `dir`. */
function sidecarsUnder(dir: string): string[] {
  return listFiles(dir).filter(file => file.endsWith('.templates.json'));
}

/** A fresh copy of `shaders-smoke` with an `out/` directory, and its shader text. */
function shaderProject(): { dir: string; text: string } {
  const dir = path.dirname(copyFixture('shaders-smoke'));
  fs.mkdirSync(path.join(dir, 'out'));
  return { dir, text: fs.readFileSync(path.join(dir, 'dots.frag'), 'utf8') };
}

describe('templatesPath', () => {
  it.each([
    ['story.json', 'story.templates.json'],
    ['story.JSON', 'story.templates.json'],
    ['story.out', 'story.out.templates.json'],
  ])('%s -> %s', (output, expected) => {
    expect(templatesPath(output)).toBe(expected);
  });
});

describe('the templates sidecar of a plain compile', () => {
  it('-o out/story.json writes story.templates.json', () => {
    const { dir, text } = shaderProject();
    const run = cli(dir, ['compile', 'main.eligian', '-o', 'out/story.json']);
    expect(run.status, run.stderr).toBe(0);
    expect(fs.existsSync(path.join(dir, 'out', 'story.json'))).toBe(true);
    const sidecar = fs.readFileSync(path.join(dir, 'out', 'story.templates.json'), 'utf8');
    expect(JSON.parse(sidecar)).toEqual({ 'shader/dots.frag': text });
    expect(run.stderr).toContain('story.templates.json');
    expect(run.stderr).toContain('templates');
    expect(run.stdout).not.toContain('// dots.frag: the fixture shader');
  });

  it('--minify: compact', () => {
    const { dir } = shaderProject();
    const run = cli(dir, ['compile', 'main.eligian', '-o', 'out/story.json', '--minify']);
    expect(run.status, run.stderr).toBe(0);
    const sidecar = fs.readFileSync(path.join(dir, 'out', 'story.templates.json'), 'utf8');
    expect(JSON.stringify(JSON.parse(sidecar))).toBe(sidecar);
  });

  it('-o -: stdout is the config, nothing written', () => {
    const { dir } = shaderProject();
    const run = cli(dir, ['compile', 'main.eligian', '-o', '-']);
    expect(run.status, run.stderr).toBe(0);
    expect(JSON.parse(run.stdout)).toHaveProperty('timelines');
    expect(run.stderr).toContain('not written');
    expect(sidecarsUnder(dir)).toEqual([]);
  });

  it('--check writes nothing', () => {
    const { dir } = shaderProject();
    const before = listFiles(dir);
    const run = cli(dir, ['compile', 'main.eligian', '--check']);
    expect(run.status, run.stderr).toBe(0);
    expect(listFiles(dir)).toEqual(before);
  });

  it('no shader: no sidecar, no note', () => {
    const dir = path.dirname(copyFixture('renderers-smoke'));
    fs.mkdirSync(path.join(dir, 'out'));
    const run = cli(dir, ['compile', 'main.eligian', '-o', 'out/plain.json']);
    expect(run.status, run.stderr).toBe(0);
    expect(fs.existsSync(path.join(dir, 'out', 'plain.json'))).toBe(true);
    expect(fs.existsSync(path.join(dir, 'out', 'plain.templates.json'))).toBe(false);
    expect(run.stderr).not.toContain('templates');
  });

  it('the BOM is stripped in the sidecar', () => {
    const { dir, text } = shaderProject();
    fs.writeFileSync(path.join(dir, 'dots.frag'), `\uFEFF${text}`);
    const run = cli(dir, ['compile', 'main.eligian', '-o', 'out/story.json']);
    expect(run.status, run.stderr).toBe(0);
    const sidecar = JSON.parse(
      fs.readFileSync(path.join(dir, 'out', 'story.templates.json'), 'utf8')
    );
    expect(sidecar['shader/dots.frag']).toBe(text);
  });

  it('--quiet: sidecar written, nothing about templates on stderr', () => {
    const { dir, text } = shaderProject();
    const run = cli(dir, ['compile', 'main.eligian', '-o', 'out/story.json', '--quiet']);
    expect(run.status, run.stderr).toBe(0);
    const sidecar = fs.readFileSync(path.join(dir, 'out', 'story.templates.json'), 'utf8');
    expect(JSON.parse(sidecar)).toEqual({ 'shader/dots.frag': text });
    expect(run.stderr).not.toContain('templates');
  });

  it('-o - --quiet: no not-written note', () => {
    const { dir } = shaderProject();
    const run = cli(dir, ['compile', 'main.eligian', '-o', '-', '--quiet']);
    expect(run.status, run.stderr).toBe(0);
    expect(JSON.parse(run.stdout)).toHaveProperty('timelines');
    expect(run.stderr).not.toContain('not written');
    expect(sidecarsUnder(dir)).toEqual([]);
  });
});

/** A fresh copy of `shaders-missing`; returns its directory. */
function missingShaderProject(): string {
  return path.dirname(copyFixture('shaders-missing'));
}

describe('a missing shader through the real entry', () => {
  const NOT_FOUND = 'Asset file not found: ./missing.frag';

  it('check', () => {
    const dir = missingShaderProject();
    const run = cli(dir, ['check', 'missing-shader.eligian']);
    expect(run.status).not.toBe(0);
    expect(run.stdout).toContain('shader-import-error');
  });

  it('compile', () => {
    const dir = missingShaderProject();
    const run = cli(dir, ['compile', 'missing-shader.eligian']);
    expect(run.status).toBe(1);
    expect(run.stdout + run.stderr).toContain(NOT_FOUND);
  });

  it('compile --bundle', () => {
    const dir = missingShaderProject();
    const run = cli(dir, [
      'compile',
      'missing-shader.eligian',
      '--bundle',
      '-o',
      path.join(dir, 'out'),
    ]);
    expect(run.status).not.toBe(0);
    expect(run.stdout + run.stderr).toContain(NOT_FOUND);
  });

  it('smoke', () => {
    const dir = missingShaderProject();
    const run = cli(dir, ['smoke', 'missing-shader.eligian']);
    expect(run.status).not.toBe(0);
    expect(run.stdout + run.stderr).toMatch(
      /shader-import-error|Asset file not found: \.\/missing\.frag/
    );
  });
});

describe('a misspelt template through the real entry', () => {
  it('eligian check prints one unknown-template', () => {
    const dir = path.dirname(copyFixture('shaders-lint'));
    const run = cli(dir, ['check', 'main.eligian']);
    expect(run.status).not.toBe(0);
    expect(run.stdout.match(/unknown-template/g), run.stdout).toHaveLength(1);
  });
});
