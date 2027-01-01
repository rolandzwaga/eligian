import { describe, expect, it } from 'vitest';
import { cssAddresses, readImportTarget, rewriteCssAddresses } from '../css-addresses.js';

const read = (css: string) => cssAddresses(css).map(({ address }) => address);

/** An SVG with a gradient, as many build tools and generators write it */
const SVG = `data:image/svg+xml,<svg xmlns="http://www.w3.org/2000/svg"><rect fill="url(%23g)"/></svg>`;

describe('cssAddresses', () => {
  it.each([
    ['the other quote and parentheses in a quoted address', `a { b: url('${SVG}') }`, [SVG]],
    ['parentheses in a file name', 'a { b: url("photo (1).png") }', ['photo (1).png']],
    ['an escaped quote', String.raw`a { b: url('it\'s.png') }`, ["it's.png"]],
    ['escapes without quotes', String.raw`a { b: url(a\ \28 1\29 .png) }`, ['a (1).png']],
    ['spaces and capitals', 'a { b: URL(  "x.png"  ) }', ['x.png']],
    [
      'what follows the string',
      'a { b: url("x.png" crossorigin(anonymous)), url(y) }',
      ['x.png', 'y'],
    ],
    ['several', 'a { b: url(a), url("b"), url(#c) }', ['a', 'b', '#c']],
    ['comments', '/* url(a) */ a { b: url(b) /* " */; c: url(c) }', ['b', 'c']],
    ['strings', 'a::before { content: "url(a) /*"; b: url(b) }', ['b']],
    ['a string that ends with the line', 'a { content: "x\n b: url(b) }', ['b']],
    ['another function', 'a { b: my-url(a), url(b) }', ['b']],
    ['a // or /* in an unquoted address', 'a { b: url(//x/*.png) }', ['//x/*.png']],
    ['an address no browser reads', `a { b: url(a b.png), url(a'b), url(c) }`, ['c']],
    [
      'an @import',
      '@import "a.css" screen; @IMPORT /* c */ url(b.css) layer(x);',
      ['a.css', 'b.css'],
    ],
    [
      'the strings of an image-set, not those of type()',
      'a { b: image-set("a.png" type("image/png") 1x, url(b.png) 2x), -webkit-image-set( \'c.png\' 1x); c: "d.png" }',
      ['a.png', 'b.png', 'c.png'],
    ],
    [
      'an image-set that is not closed',
      'a { b: image-set("a.png" 1x } c { content: "x" }',
      ['a.png'],
    ],
    ['@imported', '@important "a"; b { c: url(c) }', ['c']],
    ['no end', 'a { b: url(c', []],
    ['no end of a string', "a { b: url('c", []],
  ])('%s', (_what, css, expected) => expect(read(css)).toEqual(expected));

  it('is fast on a large stylesheet', () => {
    const css = `${'a { b: url("x.png") } '.repeat(20_000)}${'\\'.repeat(20_000)}url(${'('.repeat(20_000)}`;
    const start = performance.now();
    expect(read(css)).toHaveLength(20_000);
    expect(performance.now() - start).toBeLessThan(2000);
  });
});

describe('rewriteCssAddresses', () => {
  it('replaces only what has a replacement, escaped, and nothing around it', () => {
    const css = `@import"a.css" screen;\n/* url(a.css) */ a { b: url( "x.png" format(x)), url('${SVG}') }`;
    expect(
      rewriteCssAddresses(css, address =>
        address.startsWith('data:') ? undefined : `it's/${address}`
      )
    ).toBe(
      `@import'it\\'s/a.css' screen;\n/* url(a.css) */ a { b: url('it\\'s/x.png' format(x)), url('${SVG}') }`
    );
  });
});

it('keeps the quotes of a string in an image-set', () => {
  expect(rewriteCssAddresses('a { b: image-set("a.png" 1x) }', address => `x/${address}`)).toBe(
    "a { b: image-set('x/a.png' 1x) }"
  );
});

describe('readImportTarget', () => {
  it.each([
    ['"a (1).css" screen', 'a (1).css'],
    ['url("it\'s.css")', "it's.css"],
    ['screen', undefined],
  ])('%s', (params, address) => expect(readImportTarget(params)?.address).toBe(address));
});
