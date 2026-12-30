/**
 * Addresses in a stylesheet, a layout and a config follow the same rules (F019, F149, F150):
 * the collector finds the file, and the bundle has its new address.
 */
import * as fs from 'node:fs/promises';
import * as os from 'node:os';
import * as path from 'node:path';
import { Effect } from 'effect';
import { afterEach, beforeEach, describe, expect, test } from 'vitest';
import { collectAssets, rewriteConfigAssetRefs } from '../../bundler/asset-collector.js';
import { inlineCssImports } from '../../bundler/css-imports.js';
import { rewriteCSSUrls } from '../../bundler/css-processor.js';
import { rewriteHTMLUrls } from '../../bundler/html-generator.js';
import { canInline, getFileType, getMimeType } from '../../bundler/types.js';
import { contentType } from '../../serve-file.js';

let dir: string;
beforeEach(async () => {
  dir = await fs.mkdtemp(path.join(os.tmpdir(), 'eligian-addresses-'));
});
afterEach(() => fs.rm(dir, { recursive: true, force: true }));

const configOf = (...sources: string[]) =>
  ({
    timelines: [{ positionSource: { sources: sources.map(src => ({ src })) } }],
  }) as never;

/** The stylesheet, layout and config of a bundle with the `files` (each has some bytes) */
async function bundled(
  files: readonly string[],
  { css = '', html = '', sources = [] as string[], inlineThreshold = 0 }
) {
  for (const file of files) await fs.writeFile(path.join(dir, file), 'x');
  const cssFile = path.join(dir, 'main.css');
  const layoutTemplatePath = path.join(dir, 'layout.html');
  await fs.writeFile(cssFile, css);
  const manifest = await Effect.runPromise(
    collectAssets(configOf(...sources), [cssFile], dir, {
      inlineThreshold,
      layoutTemplate: html,
      layoutTemplatePath,
    })
  );
  return {
    files: [...manifest.assets.keys()].map(file => path.basename(file)),
    css: rewriteCSSUrls(css, cssFile, manifest),
    html: rewriteHTMLUrls(html, layoutTemplatePath, manifest),
    config: rewriteConfigAssetRefs(configOf(...sources), manifest, dir),
  };
}

describe('a stylesheet', () => {
  test('an SVG data URI with a url() in it stays as it is', async () => {
    const css = `a { background: url('data:image/svg+xml,<svg><rect fill="url(%23g)"/></svg>') }`;
    expect(await bundled([], { css })).toMatchObject({ files: [], css });
  });

  test('a file name with parentheses, a quote or a # in it', async () => {
    const result = await bundled(['photo (1).png', "it's.png", 'a#1.png'], {
      css: `a { b: url("photo (1).png"), url("it's.png"), url(a%231.png?v=2) }`,
    });
    expect(result.files).toEqual(['photo (1).png', "it's.png", 'a#1.png']);
    expect(result.css).toBe(
      `a { b: url('assets/photo (1).png'), url('assets/it%27s.png'), url('assets/a%231.png?v=2') }`
    );
  });

  test('the import of such a file is written out', async () => {
    await fs.writeFile(path.join(dir, 'theme (1).css'), '.zed {}');
    await fs.writeFile(path.join(dir, 'main.css'), '@import url("theme%20(1).css"); .a {}');
    expect((await inlineCssImports(path.join(dir, 'main.css'))).css).toBe('.zed {} .a {}');
  });
});

test('a layout and a config: escapes, query and fragment', async () => {
  const result = await bundled(['my photo.png', 'icons.svg', 'my clip.mp4', 'talk.mp4'], {
    html: '<img src="my%20photo.png?v=1"><img src="icons.svg#home">',
    sources: ['./my%20clip.mp4', './talk.mp4#t=10', 'HTTPS://example.com/a.mp4', 'blob:x'],
  });
  expect(result.html).toBe('<img src="assets/my photo.png?v=1"><img src="assets/icons.svg#home">');
  expect(result.config).toEqual(
    configOf('assets/my clip.mp4', 'assets/talk.mp4#t=10', 'HTTPS://example.com/a.mp4', 'blob:x')
  );
});

test('a small video in a layout is copied, whatever its extension', async () => {
  const html = '<video src="a.ogv"></video><video src="b.m4v"></video>';
  const result = await bundled(['a.ogv', 'b.m4v'], { html, inlineThreshold: 1000 });
  expect(result.html).toBe('<video src="assets/a.ogv"></video><video src="assets/b.m4v"></video>');
});

test.each(['.m4v', '.ogv', '.oga', '.aac', '.flac', '.mkv', '.mp3', '.ogg'])(
  '%s: the bundler and the server agree that it is played',
  extension => {
    expect(canInline(extension)).toBe(false);
    expect(getFileType(extension)).toBe('media');
    expect(contentType(`a${extension}`)).toBe(getMimeType(extension));
    expect(contentType(`a${extension}`)).toMatch(/^(audio|video)\//);
  }
);
