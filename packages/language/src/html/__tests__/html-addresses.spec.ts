/** The addresses of files in HTML: which ones count, and how they are replaced. */
import { describe, expect, test } from 'vitest';
import { rewriteHtmlAddresses } from '../html-addresses.js';

const addressesOf = (html: string): string[] => {
  const found: string[] = [];
  rewriteHtmlAddresses(html, address => {
    found.push(address);
    return undefined;
  });
  return found;
};
const withX = (html: string): string => rewriteHtmlAddresses(html, () => 'x.png');

describe('which addresses', () => {
  test.each([
    ['<img src="./a.png" alt="A">', ['./a.png']],
    ["<img src='./a.png'>", ['./a.png']],
    ['<img src=a.png alt=x>', ['a.png']],
    ['<IMG\n SRC = " a.png ">', ['a.png']],
    ['<video src="v.mp4" poster="p.png"></video>', ['v.mp4', 'p.png']],
    [
      '<video><source src="v.webm"><track kind="captions" src="c.vtt"></video>',
      ['v.webm', 'c.vtt'],
    ],
    ['<audio src="s.mp3"></audio>', ['s.mp3']],
    ['<svg><image href="b.png"/><use xlink:href="i.svg#home"/></svg>', ['b.png', 'i.svg#home']],
    ['<img src="f.png" srcset="a.png 1x, b.png 2x">', ['f.png', 'a.png', 'b.png']],
    ['<source srcset="a.png, b.png 480w,c.png 800w">', ['a.png', 'b.png', 'c.png']],
    ['<img srcset="data:image/png;base64,AA 1x, b.png 2x">', ['data:image/png;base64,AA', 'b.png']],
    ['<p style="background: url(\'a.png\')">x</p>', ['a.png']],
    ['<style>/* url(no.png) */ .a { background: url(a.png) }</style>', ['a.png']],
    ['<img src="a&amp;b.png">', ['a&b.png']],
  ])('%s', (html, addresses) => {
    expect(addressesOf(html)).toEqual(addresses);
    expect(rewriteHtmlAddresses(html, () => undefined)).toBe(html);
  });

  test.each([
    '',
    '<div class="a">src="a.png"</div>',
    '<img data-src="a.png" alt="src=\'a.png\'">',
    '<!-- <img src="a.png"> -->',
    '<script>const html = "<img src=\'a.png\'>"</script>',
    '<a href="a.png">a</a>',
    '<img src="" alt=""><img src>',
  ])('none: %s', html => expect(addressesOf(html)).toEqual([]));
});

describe('replacing', () => {
  test.each([
    ['<img data-src="a.png" src="b.png">', '<img data-src="a.png" src="x.png">'],
    ["<img  src = 'a.png' />", "<img  src = 'x.png' />"],
    ['<img src=a.png alt=x>', '<img src="x.png" alt=x>'],
    ['<img srcset="a.png 1x,  b.png 2x">', '<img srcset="x.png 1x,  x.png 2x">'],
    [
      '<style>.a { background: url(a.png) no-repeat }</style>',
      "<style>.a { background: url('x.png') no-repeat }</style>",
    ],
    [
      '<p style="color:red;background:url(a.png)">',
      `<p style="color:red;background:url('x.png')">`,
    ],
    ["<p style='background:url(a.png)'>", "<p style='background:url(&#39;x.png&#39;)'>"],
  ])('%s', (html, expected) => expect(withX(html)).toBe(expected));

  test('escapes what would end the attribute, and a space in a srcset', () => {
    expect(rewriteHtmlAddresses('<img src="a.png">', () => 'a"&.png')).toBe(
      '<img src="a&quot;&amp;.png">'
    );
    expect(rewriteHtmlAddresses('<img srcset="a.png 2x">', () => 'b c.png')).toBe(
      '<img srcset="b%20c.png 2x">'
    );
  });

  test('gives the place of the attribute', () => {
    const html = '<p>\n<img alt="" src="a.png">';
    rewriteHtmlAddresses(html, (_address, at) => {
      expect(html.slice(at, at + 3)).toBe('src');
      return undefined;
    });
  });
});
