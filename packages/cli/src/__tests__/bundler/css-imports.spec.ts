/** `@import` in the stylesheets of a bundle: local ones are written out in their place. */
import * as fs from 'node:fs/promises';
import * as os from 'node:os';
import * as path from 'node:path';
import { Effect } from 'effect';
import type { IEngineConfiguration } from 'eligius';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { collectAssets } from '../../bundler/asset-collector.js';
import {
  findCssImports,
  inlineCssImports,
  maskLocalCssImports,
} from '../../bundler/css-imports.js';
import { processCSS } from '../../bundler/css-processor.js';

let dir: string;
beforeEach(async () => {
  dir = await fs.mkdtemp(path.join(os.tmpdir(), 'eligian-css-imports-'));
});
afterEach(() => fs.rm(dir, { recursive: true, force: true }));

const write = async (files: Record<string, string>) => {
  for (const [name, content] of Object.entries(files)) {
    const file = path.join(dir, name);
    await fs.mkdir(path.dirname(file), { recursive: true });
    await fs.writeFile(file, content);
  }
};
const squeeze = (css: string) => css.replace(/\s+/g, ' ').trim();
const inline = async (file = 'main.css') => {
  const { css, remoteImports, files } = await inlineCssImports(path.join(dir, file));
  return {
    css: squeeze(css),
    remoteImports,
    files: files.map(f => path.relative(dir, f).split(path.sep).join('/')),
  };
};

describe('findCssImports', () => {
  it('reads every way to write an address, and the conditions', () => {
    const css =
      '@charset "utf-8"; @layer a, b;\n@import "a.css"; @import \'b.css\' screen; @import url(c.css) layer(b); @import url("d.css");';

    expect(findCssImports(css).map(({ url, conditions }) => [url, conditions])).toEqual([
      ['a.css', ''],
      ['b.css', 'screen'],
      ['c.css', 'layer(b)'],
      ['d.css', ''],
    ]);
  });

  it('ignores an import in a comment or after a rule, as a browser does', () => {
    expect(findCssImports('/* @import "a.css"; */ p {} @import "b.css";')).toEqual([]);
  });
});

describe('maskLocalCssImports', () => {
  it('blanks the local ones and keeps every other character in its place', () => {
    const css = '@import url(a.css);\n@import url(https://x.y/z.css);\np { color: red; }';
    const masked = maskLocalCssImports(css);

    expect(masked).toHaveLength(css.length);
    expect(masked).not.toContain('a.css');
    expect(masked.indexOf('https://x.y')).toBe(css.indexOf('https://x.y'));
  });
});

describe('inlineCssImports', () => {
  it('writes imports out before the rules of the file, through any depth', async () => {
    await write({
      'main.css': '@import "./shared/a.css";\n.main {}',
      'shared/a.css': '@import "b.css";\n.a {}',
      'shared/b.css': '.b {}',
    });

    expect(await inline()).toEqual({
      css: '.b {} .a {} .main {}',
      remoteImports: [],
      files: ['shared/b.css', 'shared/a.css', 'main.css'],
    });
  });

  it('keeps the conditions of an import', async () => {
    await write({
      'main.css':
        '@import "a.css" screen and (min-width: 1px); @import "a.css" layer(base) supports(display: grid); @import "a.css" layer;',
      'a.css': '.a {}',
    });

    expect((await inline()).css).toBe(
      '@media screen and (min-width: 1px) { .a {} } @supports (display: grid) { @layer base { .a {} } } @layer { .a {} }'
    );
  });

  it('cuts a cycle', async () => {
    await write({ 'main.css': '@import "a.css"; .main {}', 'a.css': '@import "main.css"; .a {}' });

    expect((await inline()).css).toBe('.a {} .main {}');
  });

  it('takes the byte order mark off every file (F055)', async () => {
    await write({ 'main.css': '\uFEFF@import "a.css"; .main {}', 'a.css': '\uFEFF.a {}' });

    expect((await inline()).css).toBe('.a {} .main {}');
  });

  it('names the importer of a file that is not there', async () => {
    await write({ 'main.css': '@import "gone.css";' });

    await expect(inline()).rejects.toThrow(/gone\.css \(imported by .*main\.css\)/);
  });
});

describe('in a bundle', () => {
  it('assets are relative to the imported stylesheet, and remote imports come first', async () => {
    await write({
      'main.css': '@import "./shared/a.css";\n@import "https://x.y/font.css";\n.main {}',
      'shared/a.css': '.a { background: url("./dot.png"); }',
      'shared/dot.png': 'png',
    });
    const main = path.join(dir, 'main.css');
    const { files } = await inlineCssImports(main);
    const manifest = await Effect.runPromise(
      collectAssets({} as IEngineConfiguration, [...files], dir, { inlineThreshold: 0 })
    );
    const css = await Effect.runPromise(processCSS([main], manifest, dir));

    expect([...manifest.assets.keys()]).toEqual([path.join(dir, 'shared', 'dot.png')]);
    expect(css.startsWith('@import "https://x.y/font.css";')).toBe(true);
    expect(css).toContain("url('assets/dot.png')");
    expect(css).not.toContain('shared/a.css');
  });
});
