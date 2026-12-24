/** Which files outside the program's directory `eligian dev` watches. */
import * as path from 'node:path';
import { describe, expect, it } from 'vitest';
import { isInside, outsideFiles } from '../dev/outside-files.js';

const EXAMPLES = path.resolve(import.meta.dirname, '../../../../examples');

describe('outsideFiles', () => {
  it('the shared controls of an example: the library and what it uses', async () => {
    const files = await outsideFiles(path.join(EXAMPLES, 'race', 'film.eligian'));
    const names = [...files].map(file => path.relative(EXAMPLES, file).replace(/\\/g, '/'));
    expect(names).toEqual(
      expect.arrayContaining([
        'controls/controls.eligian',
        'controls/controls.css',
        'controls/controls.html',
      ])
    );
    expect(names.filter(name => name.startsWith('race/'))).toEqual([]);
  });

  it('a program of its own directory uses none', async () => {
    const files = await outsideFiles(path.join(EXAMPLES, 'eligian-tour', 'tour.eligian'));
    expect([...files]).toEqual([]);
  });

  it('isInside', () => {
    const at = path.resolve('a', 'b');
    expect(isInside(at, path.join(at, 'c', 'd.css'))).toBe(true);
    expect(isInside(at, path.join(at, '..x.css'))).toBe(true);
    expect(isInside(at, path.resolve('a', 'c.css'))).toBe(false);
    expect(isInside(at, path.resolve('a', 'bc', 'd.css'))).toBe(false);
  });
});
