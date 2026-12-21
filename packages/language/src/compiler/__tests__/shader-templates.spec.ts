/**
 * Spec 060 phase 4 (FR-010, FR-029; SC-005): the shader templates of a compile.
 *
 * A shader import compiles to its `template:shader/<path>` placeholder in the
 * renderer options, and the compile result carries the shader texts once, as
 * `templates` (`shader/<path>` → text, one leading BOM stripped), never inside
 * the configuration. Every case compiles a temp copy of `__fixtures__/shaders`.
 */
import { cpSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import * as path from 'node:path';
import { fileURLToPath } from 'node:url';
import { Effect } from 'effect';
import type { IEngineConfiguration } from 'eligius';
import { EmptyFileSystem, URI } from 'langium';
import { parseHelper } from 'langium/test';
import { afterAll, describe, expect, it } from 'vitest';
import { createEligianServices } from '../../eligian-module.js';
import type { Program } from '../../generated/ast.js';
import { compileProgramWithMap, compileWithMap, tryCompileProgramWithMap } from '../pipeline.js';

const FIXTURE = path.join(path.dirname(fileURLToPath(import.meta.url)), '__fixtures__', 'shaders');

const EXPECTED_OPTIONS = {
  fragmentShader: 'template:shader/globe.frag',
  nested: { vertex: ['template:shader/shaders/sky.vert'] },
};

const tempDirs: string[] = [];

afterAll(() => {
  for (const dir of tempDirs) rmSync(dir, { recursive: true, force: true });
});

/** A fresh copy of the fixture; returns its directory and its main.eligian path. */
function copyFixture(): { dir: string; main: string } {
  const dir = mkdtempSync(path.join(tmpdir(), 'eligian-shader-templates-'));
  tempDirs.push(dir);
  cpSync(FIXTURE, dir, { recursive: true });
  return { dir, main: path.join(dir, 'main.eligian') };
}

const compileAt = (source: string, sourceUri?: string) =>
  Effect.runPromise(compileWithMap(source, sourceUri ? { sourceUri } : {}));

function rendererOptionsOf(config: IEngineConfiguration): unknown {
  const init = (config.initActions ?? []).filter(action => action.name === 'init');
  expect(init).toHaveLength(1);
  const add = init[0].startOperations.filter(op => op.systemName === 'addControllerToElement');
  expect(add).toHaveLength(1);
  return (add[0].operationData as { rendererOptions?: unknown }).rendererOptions;
}

const services = createEligianServices(EmptyFileSystem).Eligian;
const parse = parseHelper<Program>(services);

async function parseAt(source: string, sourcePath: string): Promise<Program> {
  const document = await parse(source, { documentUri: URI.file(sourcePath).toString() });
  return document.parseResult.value;
}

/** A program with the given imports and options on a CanvasController of the renderer Globe. */
const program = (imports: string, options: string) =>
  `styles "./styles.css"

extensions "./host.ts" {
  renderer Globe
}

${imports}

init [
  selectElement("#stage")
  addController("CanvasController", "Globe", "globe", ${options})
]

timeline "t" in "#stage" using raf {
  at 0s..1s [
    selectElement("#stage")
  ]
}
`;

describe('shader templates in the compile result (spec 060 phase 4)', () => {
  it('placeholders in rendererOptions', async () => {
    const { main } = copyFixture();
    const { config } = await compileAt(readFileSync(main, 'utf8'), main);
    expect(rendererOptionsOf(config)).toEqual(EXPECTED_OPTIONS);
  });

  it('templates equal the files', async () => {
    const { dir, main } = copyFixture();
    const globe = path.join(dir, 'globe.frag');
    writeFileSync(globe, readFileSync(globe, 'utf8').replace(/\r?\n/g, '\r\n'));
    const result = await compileAt(readFileSync(main, 'utf8'), main);
    expect(readFileSync(globe, 'utf8')).toContain('\r\n');
    expect(result.templates).toEqual({
      'shader/globe.frag': readFileSync(globe, 'utf8'),
      'shader/shaders/sky.vert': readFileSync(path.join(dir, 'shaders', 'sky.vert'), 'utf8'),
      'shader/shaders/unused.glsl': readFileSync(path.join(dir, 'shaders', 'unused.glsl'), 'utf8'),
    });
  });

  it('one leading BOM is stripped', async () => {
    const { dir, main } = copyFixture();
    const globe = path.join(dir, 'globe.frag');
    const text = readFileSync(globe, 'utf8');
    writeFileSync(globe, `\uFEFF${text}`);
    const result = await compileAt(readFileSync(main, 'utf8'), main);
    expect(result.templates?.['shader/globe.frag']).toBe(text);
  });

  it('two BOMs keep one; an inner BOM stays', async () => {
    const { dir, main } = copyFixture();
    const globe = path.join(dir, 'globe.frag');
    const text = readFileSync(globe, 'utf8');
    writeFileSync(globe, `\uFEFF\uFEFF${text}`);
    writeFileSync(path.join(dir, 'shaders', 'sky.vert'), 'a\uFEFFb');
    const result = await compileAt(readFileSync(main, 'utf8'), main);
    expect(result.templates?.['shader/globe.frag']).toBe(`\uFEFF${text}`);
    expect(result.templates?.['shader/shaders/sky.vert']).toBe('a\uFEFFb');
  });

  it('the configuration holds no shader text', async () => {
    const { main } = copyFixture();
    const result = await compileAt(readFileSync(main, 'utf8'), main);
    const json = JSON.stringify(result.config);
    expect(json).not.toContain('// globe.frag first line');
    expect(json).not.toContain('// sky.vert first line');
  });

  it('no source path: placeholders, no templates', async () => {
    // Without a source path no CSS file is read: `./styles.css` resolves to the
    // test stylesheet of the compiler's services (pipeline/services.ts), which
    // declares `#container`, not the fixture's `#stage`.
    const source = readFileSync(path.join(FIXTURE, 'main.eligian'), 'utf8').replace(
      /"#stage"/g,
      '"#container"'
    );
    const result = await compileAt(source);
    expect(rendererOptionsOf(result.config)).toEqual(EXPECTED_OPTIONS);
    expect('templates' in result).toBe(false);
  });

  it('no shader import: no templates key', async () => {
    const { dir } = copyFixture();
    const main = path.join(dir, 'plain.eligian');
    const source = program('', '{ mode: "day" }');
    writeFileSync(main, source);
    const withMap = await compileAt(source, main);
    expect('templates' in withMap).toBe(false);
    const fromProgram = await Effect.runPromise(
      compileProgramWithMap(await parseAt(source, main), main)
    );
    expect('templates' in fromProgram).toBe(false);
  });

  it('two paths, one name: one entry', async () => {
    const { dir } = copyFixture();
    mkdirSync(path.join(dir, 'x'));
    const main = path.join(dir, 'two-paths.eligian');
    const source = program(
      'import a from "./globe.frag"\nimport b from "./x/../globe.frag"',
      '{ a: @a, b: @b }'
    );
    writeFileSync(main, source);
    const result = await compileAt(source, main);
    expect(Object.keys(result.templates!)).toEqual(['shader/globe.frag']);
  });

  it('two names, one path: one entry', async () => {
    const { dir } = copyFixture();
    const main = path.join(dir, 'two-names.eligian');
    const source = program(
      'import a from "./globe.frag"\nimport b from "./globe.frag"',
      '{ a: @a, b: @b }'
    );
    writeFileSync(main, source);
    const result = await compileAt(source, main);
    expect(Object.keys(result.templates!)).toEqual(['shader/globe.frag']);
  });

  it.each([
    ['layout', 'layout'],
    ['provider', 'provider'],
  ])('a shader named %s beside a %s import keeps its own text', async name => {
    const { dir } = copyFixture();
    writeFileSync(path.join(dir, 'layout.html'), '<div id="stage"></div>');
    writeFileSync(path.join(dir, 'v.mp4'), '');
    const defaultImport = name === 'layout' ? 'layout "./layout.html"' : 'provider "./v.mp4"';
    const main = path.join(dir, `${name}.eligian`);
    // The shader import comes first, so a name-keyed store would be overwritten.
    const source = program(
      `import ${name} from "./globe.frag"\n${defaultImport}`,
      `{ a: @${name} }`
    );
    writeFileSync(main, source);
    const result = await compileAt(source, main);
    expect(result.templates!['shader/globe.frag']).toBe(
      readFileSync(path.join(dir, 'globe.frag'), 'utf8')
    );
  });

  it('tryCompileProgramWithMap carries templates', async () => {
    const { main } = copyFixture();
    const source = readFileSync(main, 'utf8');
    const expected = (await compileAt(source, main)).templates;
    expect(expected).toBeDefined();
    const result = tryCompileProgramWithMap(await parseAt(source, main), main);
    expect(result?.templates).toEqual(expected);
  });
});
