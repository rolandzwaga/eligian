// @vitest-environment node
/** What the browser stores refuse, or show cut off. */
import { readFileSync } from 'node:fs';
import { describe, expect, test } from 'vitest';

const read = (path: string) => readFileSync(new URL(`../../${path}`, import.meta.url));
const json = (path: string) => JSON.parse(read(path).toString());

/** Width and height, from the header */
const sizeOf = (path: string) => {
  const png = read(path);
  expect(png.toString('latin1', 1, 4), path).toBe('PNG');
  return [png.readUInt32BE(16), png.readUInt32BE(20)];
};

describe('what the stores ask for', () => {
  const amo = json('store/amo.json');

  test('the version is one that every store takes', () => {
    // Edge and Chrome: one to four numbers, no "-beta"
    expect(json('package.json').version).toMatch(/^\d+(\.\d+){2}$/);
  });

  test('the texts have the length that the stores allow', () => {
    // Chrome cuts the short description of the manifest
    expect(json('package.json').description.length).toBeLessThanOrEqual(132);
    expect(amo.summary['en-US'].length).toBeLessThanOrEqual(250);
    expect(amo.description['en-US'].length).toBeGreaterThanOrEqual(250);
  });

  test('Chrome and Edge get the same description as Firefox', () => {
    expect(read('store/listing.md').toString()).toContain(amo.description['en-US']);
  });

  test('the icons and pictures have their sizes', () => {
    for (const size of [16, 32, 48, 128]) {
      expect(sizeOf(`public/icon/${size}.png`)).toEqual([size, size]);
    }
    expect(sizeOf('store/logo-300.png')).toEqual([300, 300]);
    expect(sizeOf('store/promo-440x280.png')).toEqual([440, 280]);
    expect(sizeOf('store/promo-1400x560.png')).toEqual([1400, 560]);
    for (const name of ['1-panel', '2-elements', '3-seek-check']) {
      expect(sizeOf(`store/screenshot-${name}.png`)).toEqual([1280, 800]);
    }
  });

  test('Mozilla gets the commands and versions of this repository', () => {
    const guide = read('store/SOURCE_CODE_REVIEW.md').toString();
    const root = json('../../package.json');
    expect(guide).toContain(`npm install --global ${root.packageManager}`);
    expect(guide).toContain(`pnpm ${root.packageManager.replace('pnpm@', '')}`);
  });
});
