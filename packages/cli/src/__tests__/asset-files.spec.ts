/**
 * The files that a layout and operations refer to (audit F146, F056): `--bundle` has them, and
 * `eligian check` and the bundler warn about the ones that will be missing.
 */
import * as fs from 'node:fs';
import * as os from 'node:os';
import * as path from 'node:path';
import { Effect } from 'effect';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { createBundle } from '../bundler/index.js';
import { checkPaths } from '../check/check-command.js';

const PROGRAM = `layout "./layout.html"
styles "./styles.css"

action show(image: string) [
  selectElement("#photo")
  setElementAttributes({ src: image })
]

timeline "Photos" in "#stage" using raf {
  at 0s..1s show("./mill.png")
  at 1s..2s [
    selectElement("#photo")
    for (name in ["a", "b"]) { setElementAttributes({ src: "./img/" + @@name + ".png" }) }
  ]
  at 2s..3s show("./gone.png")
}
`;

let dir: string;

const write = (name: string, text: string) => fs.writeFileSync(path.join(dir, name), text);
const program = () => path.join(dir, 'main.eligian');

beforeEach(() => {
  dir = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), 'eligian-assets-')));
  write('main.eligian', PROGRAM);
  write('styles.css', '#stage { color: black }');
  write(
    'layout.html',
    '<div id="stage">\n  <!-- <img src="old.png"> -->\n  <img id="photo" data-src="no.png" src="./harbour%20view.png" alt="">\n</div>'
  );
  write('mill.png', 'mill');
  write('harbour view.png', 'harbour');
});
afterEach(() => {
  vi.restoreAllMocks();
  fs.rmSync(dir, { recursive: true, force: true });
});

const bundle = () =>
  Effect.runPromise(
    createBundle(program(), { outputDir: path.join(dir, 'out'), inlineThreshold: 0 })
  );

describe('eligian check', () => {
  const assetFindings = async () => {
    const results = await checkPaths([program()], {
      lint: false,
      review: true,
      a11y: false,
    });
    return results.flatMap(({ file, diagnostics }) =>
      diagnostics
        .filter(({ code }) => String(code).startsWith('asset-'))
        .map(({ code, line, column, severity }) => ({
          at: `${path.basename(file)}:${line}:${column}`,
          code,
          severity,
        }))
    );
  };

  it('warns at the operation and in the layout', async () => {
    fs.rmSync(path.join(dir, 'harbour view.png'));
    expect(await assetFindings()).toEqual(
      expect.arrayContaining([
        { at: 'main.eligian:13:32', code: 'asset-address-computed', severity: 'warning' },
        { at: 'main.eligian:15:13', code: 'asset-file-missing', severity: 'warning' },
        { at: 'layout.html:3:37', code: 'asset-file-missing', severity: 'warning' },
      ])
    );
    expect(await assetFindings()).toHaveLength(3);
  });
});

describe('--bundle', () => {
  it('has the picture an operation shows, and warns about what it does not have', async () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});

    await bundle();

    expect(fs.readdirSync(path.join(dir, 'out', 'assets')).sort()).toEqual([
      'harbour view.png',
      'mill.png',
    ]);
    const js = fs.readFileSync(path.join(dir, 'out', 'bundle.js'), 'utf-8');
    expect(js).toContain('"assets/mill.png"');
    expect(js).toContain('"./gone.png"');
    const html = fs.readFileSync(path.join(dir, 'out', 'index.html'), 'utf-8');
    expect(html).toContain('data-src="no.png" src="assets/harbour view.png"');
    expect(warn.mock.calls.flat()).toEqual([
      '⚠ Not in the bundle: ./gone.png does not exist',
      '⚠ Not in the bundle: ./img/….png, an address that is put together while the presentation plays',
    ]);
  }, 60_000);

  it('fails without a picture of the layout', async () => {
    fs.rmSync(path.join(dir, 'harbour view.png'));
    await expect(bundle()).rejects.toThrow(/Asset not found: .*harbour view\.png/);
  }, 60_000);
});

describe('a layout in another directory (audit F057)', () => {
  beforeEach(() => {
    fs.mkdirSync(path.join(dir, 'parts'));
    write('main.eligian', PROGRAM.replace('./layout.html', './parts/layout.html'));
    write(
      'parts/layout.html',
      '<div id="stage"><img src="../mill.png" alt=""><img id="photo" src="./harbour%20view.png" alt=""></div>'
    );
    write('parts/harbour view.png', 'the one next to the layout');
  });

  it('has the pictures next to that layout', async () => {
    vi.spyOn(console, 'warn').mockImplementation(() => {});
    await bundle();
    expect(fs.readFileSync(path.join(dir, 'out', 'assets', 'harbour view.png'), 'utf-8')).toBe(
      'the one next to the layout'
    );
  }, 60_000);

  it('eligian check names the address as the layout has it', async () => {
    fs.rmSync(path.join(dir, 'parts', 'harbour view.png'));
    const results = await checkPaths([program()], { lint: false, review: true, a11y: false });
    const found = results
      .filter(({ file }) => path.basename(file) === 'layout.html')
      .flatMap(({ diagnostics }) => diagnostics);
    expect(found).toEqual([expect.objectContaining({ line: 1, column: 63 })]);
    expect(found[0].message).toContain(
      `"./harbour%20view.png" does not exist: ${path.join(dir, 'parts', 'harbour view.png')}`
    );
  });
});
