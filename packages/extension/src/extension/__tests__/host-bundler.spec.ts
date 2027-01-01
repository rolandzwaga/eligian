/**
 * The preview's host-module bundler (audit idea #24): esbuild-wasm in a
 * worker thread. Runs the built worker (`out/`), so it is skipped before the
 * extension was built (CI builds first).
 */
import * as fs from 'node:fs';
import * as os from 'node:os';
import * as path from 'node:path';
import { fileURLToPath } from 'node:url';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { HostBundler } from '../preview/host-bundler.js';

const extensionPath = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../..');
const built =
  fs.existsSync(path.join(extensionPath, 'out', 'esbuild.wasm')) &&
  fs.existsSync(path.join(extensionPath, 'out', 'extension', 'preview', 'host-bundler-worker.cjs'));

describe.skipIf(!built)('HostBundler', () => {
  let dir: string;
  let bundler: HostBundler;

  beforeAll(() => {
    dir = fs.mkdtempSync(path.join(os.tmpdir(), 'eligian-host-bundler-'));
    fs.mkdirSync(path.join(dir, 'lib'));
    // An npm package, resolved from the importing file
    fs.mkdirSync(path.join(dir, 'node_modules', 'tiny-currency'), { recursive: true });
    fs.writeFileSync(
      path.join(dir, 'node_modules', 'tiny-currency', 'package.json'),
      JSON.stringify({ name: 'tiny-currency', main: 'index.js' })
    );
    fs.writeFileSync(
      path.join(dir, 'node_modules', 'tiny-currency', 'index.js'),
      "exports.euro = n => 'EUR ' + n;\n"
    );
    fs.writeFileSync(
      path.join(dir, 'lib', 'format.ts'),
      'export const twoDecimals = (n: number): string => n.toFixed(2);\n'
    );
    fs.writeFileSync(
      path.join(dir, 'host.ts'),
      `import { twoDecimals } from './lib/format';
import { euro } from 'tiny-currency';
interface Data { eventName: string }
export const operations = { trackEvent(data: Data) { return data; } };
export const functions = { formatPrice: (n: number) => euro(twoDecimals(n)) };
`
    );
    // A stand-in for the GSAP a project installs
    const gsap = path.join(dir, 'node_modules', 'gsap');
    fs.mkdirSync(gsap);
    fs.writeFileSync(
      path.join(gsap, 'package.json'),
      JSON.stringify({ name: 'gsap', main: 'index.js' })
    );
    fs.writeFileSync(path.join(gsap, 'index.js'), "export const gsap = { from: 'the project' };\n");
    fs.writeFileSync(
      path.join(dir, 'animated.ts'),
      "import { gsap } from 'gsap';\nexport const functions = { mine: () => gsap };\n"
    );
    fs.writeFileSync(path.join(dir, 'broken.ts'), 'export const operations = { a( { } };\n');
    bundler = new HostBundler(extensionPath, path.join(dir, 'out'));
  });

  afterAll(() => {
    bundler.dispose();
    fs.rmSync(dir, { recursive: true, force: true });
  });

  it('the packages of the engine come from the preview when the project has none (F143)', async () => {
    const entry = path.join(dir, 'engine.ts');
    fs.writeFileSync(
      entry,
      "import $, { jQuery } from 'jquery';\nimport { Eventbus } from 'eligius';\nexport const functions = { mine: () => [$, jQuery, Eventbus] };\n"
    );
    const result = await bundler.bundle(entry);
    if ('errors' in result) throw new Error(result.errors.join());
    const packages = { jquery: () => {}, eligius: { Eventbus: class {} } };
    (globalThis as Record<string, unknown>).__eligianPackages = packages;
    const code = fs.readFileSync(result.file, 'utf-8');
    const module = await import(`data:text/javascript,${encodeURIComponent(code)}`);
    expect(module.functions.mine()).toEqual([
      packages.jquery,
      packages.jquery,
      packages.eligius.Eventbus,
    ]);
  });

  it('bundles TypeScript with its relative imports into a content-addressed file', async () => {
    const first = await bundler.bundle(path.join(dir, 'host.ts'));
    expect(first).toEqual({ file: expect.any(String) });
    const file = (first as { file: string }).file;
    const code = fs.readFileSync(file, 'utf-8');
    expect(code).toContain('trackEvent');
    expect(code).toContain('toFixed(2)');
    expect(code).toContain('EUR ');
    expect(code).not.toContain('interface Data');
    // Same code, same file
    expect(await bundler.bundle(path.join(dir, 'host.ts'))).toEqual({ file });
  }, 30000);

  it("exports the project's GSAP: the copy of the host module, or alone", async () => {
    const load = async (entry: string | undefined) => {
      const { file } = (await bundler.bundle(entry, dir)) as { file: string };
      // Imported as a data URL: vitest resolves no file URLs outside the project
      const code = fs.readFileSync(file, 'utf-8');
      return (await import(`data:text/javascript,${encodeURIComponent(code)}`)) as {
        __eligianGsap?: unknown;
        functions?: { mine(): unknown };
      };
    };
    const animated = await load(path.join(dir, 'animated.ts'));
    expect(animated.__eligianGsap).toEqual({ from: 'the project' });
    expect(animated.functions?.mine()).toBe(animated.__eligianGsap);
    expect((await load(undefined)).__eligianGsap).toEqual({ from: 'the project' });
  }, 30000);

  it('a project without GSAP still bundles, without it', async () => {
    const elsewhere = fs.mkdtempSync(path.join(os.tmpdir(), 'eligian-no-gsap-'));
    try {
      const { file } = (await bundler.bundle(path.join(dir, 'host.ts'), elsewhere)) as {
        file: string;
      };
      expect(fs.readFileSync(file, 'utf-8')).not.toContain('__eligianGsap');
      expect(await bundler.bundle(undefined, elsewhere)).toEqual({ file: expect.any(String) });
    } finally {
      fs.rmSync(elsewhere, { recursive: true, force: true });
    }
  }, 30000);

  it('resolves what the CLI resolves: `.js` for TypeScript, and packages by their conditions', async () => {
    const write = (file: string, text: string) => {
      const at = path.join(dir, file);
      fs.mkdirSync(path.dirname(at), { recursive: true });
      fs.writeFileSync(at, text);
    };
    const manifest = (name: string, fields: object) =>
      write(`node_modules/${name}/package.json`, JSON.stringify({ name, ...fields }));
    write('panel.ts', "export const panel = 'panel.ts';");
    manifest('only-import', { type: 'module', exports: { '.': { import: './i.js' } } });
    write('node_modules/only-import/i.js', "export default 'only import';");
    manifest('@scope/parts', {
      exports: { './lib/*': { types: './x.d.ts', browser: './b/*.js', default: './n/*.js' } },
    });
    write('node_modules/@scope/parts/b/a.js', "export default 'for a browser';");
    manifest('with-module', { main: './main.js', module: './module' });
    write('node_modules/with-module/main.js', "module.exports = 'main';");
    write('node_modules/with-module/module.js', "export default 'module';");
    manifest('closed', { exports: { '.': './i.js' } });
    write('node_modules/closed/hidden.js', '');
    write(
      'cases.ts',
      `import { panel } from './panel.js';
import only from 'only-import';
import part from '@scope/parts/lib/a';
import withModule from 'with-module';
export const functions = { all: () => [panel, only, part, withModule] };`
    );
    write('closed.ts', "import 'closed/hidden.js';");

    const { file } = (await bundler.bundle(path.join(dir, 'cases.ts'))) as { file: string };
    const code = fs.readFileSync(file, 'utf-8');
    const { functions } = (await import(`data:text/javascript,${encodeURIComponent(code)}`)) as {
      functions: { all(): string[] };
    };
    expect(functions.all()).toEqual(['panel.ts', 'only import', 'for a browser', 'module']);
    expect(await bundler.bundle(path.join(dir, 'closed.ts'))).toEqual({
      errors: [expect.stringContaining("Cannot find package 'closed/hidden.js'")],
    });
  }, 30000);

  it('reports a syntax error with its file and line', async () => {
    const result = await bundler.bundle(path.join(dir, 'broken.ts'));
    expect(result).toEqual({
      errors: [expect.stringMatching(/broken\.ts:1: Expected "\)" but found "\}"/)],
    });
  }, 30000);
});
