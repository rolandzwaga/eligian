/** What a page names in HTML and CSS, in every form that a browser reads */
import * as path from 'node:path';
import { expect, it } from 'vitest';
import { programFiles } from '../program-files.js';

it('finds pictures in srcset, in an unquoted src, in image-set and in HTML of an operation', () => {
  const at = (name: string) => path.resolve('/talk', name);
  const files = new Map([
    [
      at('p.eligian'),
      `layout "./l.html"\nsetElementContent("<img srcset='./e.png 1x, f.svg 2x'>")`,
    ],
    [at('l.html'), '<link href="s.css"><img srcset="./a.png 1x, ./b.png 2x"><img src=./c.png>'],
    [at('s.css'), 'p { background: image-set("./d.png" 1x) }'],
    [at('f.svg'), '<svg></svg>'],
  ]);
  const found = [...programFiles(at('p.eligian'), file => files.get(file)).keys()];
  const names = [
    'a.png',
    'b.png',
    'c.png',
    'd.png',
    'e.png',
    'f.svg',
    'l.html',
    'p.eligian',
    's.css',
  ];
  expect(found.sort()).toEqual(names.map(at));
});
