import * as path from 'node:path';
import { expect, it } from 'vitest';
import { decodedPath, fileBelow } from '../serve-file.js';

const root = path.resolve('bundle');

it.each([
  ['/index.html', 'index.html'],
  ['assets/a.png', 'assets/a.png'],
  ['/..hidden/a.png', '..hidden/a.png'],
  ['/a/../b.png', 'b.png'],
])('%s is a file below the directory', (pathname, file) => {
  expect(fileBelow(root, pathname)).toBe(path.join(root, file));
});

it.each(['/../secret', '/a/../../secret', '/..', '/', '', '/a\0.png', '/../bundle-2/a.png'])(
  '%j is not',
  pathname => {
    expect(fileBelow(root, pathname)).toBeUndefined();
  }
);

it('an address that cannot be decoded has no path', () => {
  expect(decodedPath(new URL('http://localhost/a%20b'))).toBe('/a b');
  expect(decodedPath(new URL('http://localhost/%E0'))).toBeUndefined();
});
