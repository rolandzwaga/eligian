/** What a browser makes of HTML in another way than it is written (spec 072). */
import { describe, expect, test } from 'vitest';
import { htmlProblems } from '../html-syntax.js';

const found = (html: string, parent?: string) =>
  htmlProblems(html, parent).map(
    ({ message, start, end }) => `${html.slice(start, end)}: ${message}`
  );

describe('what comes out differently', () => {
  test.each([
    [
      '<div><b>x</div></b>',
      '<b: <b> is still open at the </div> that comes after it: close it first',
    ],
    ['<section><p>x', '<section: <section> is never closed'],
    ['</span>', '</span>: </span> closes nothing'],
    ['<div>x</span></div>', '</span>: </span> closes nothing: the last one that is open is <div>'],
    [
      '<div/>x',
      '<div: <div/> is not closed, because in HTML the / does nothing: write <div></div>',
    ],
    ['<p><div>x</div></p>', '<div: a <div> cannot be in a <p>: the browser ends the <p> before it'],
    ['<ul><div>x</div></ul>', '<div: a <ul> only takes <li>, and not a <div>'],
    [
      '<table><p>x</p></table>',
      '<p: a <table> only takes <caption>, <colgroup>, <col>, <thead>, <tbody>, <tfoot>, <tr>, and not a <p>: the browser puts it before the table',
    ],
    [
      '<div><li>x</li></div>',
      '<li: a <li> only goes in <ul>, <ol>, <menu>, and this one is in a <div>',
    ],
    [
      '<div><td>x</td></div>',
      '<td: a <td> only goes in <tr>, and this one is in a <div>: the browser leaves it out',
    ],
    ['<a href="x"><a>y</a></a>', '<a: an <a> cannot be in another <a>'],
  ])('%s', (html, problem) => {
    expect(found(html)[0]).toBe(problem);
  });

  test('in the element that it goes into', () => {
    expect(found('<div>x</div>', 'ul')).toHaveLength(1);
    expect(found('<li>x</li>', 'ul')).toEqual([]);
    expect(found('<button>x</button>', 'button')).toHaveLength(1);
  });
});

describe('what is right', () => {
  test.each([
    '<p>a<p>b',
    '<ul><li><p>a<li>b</ul>',
    '<ul><li>a<ul><li>b</ul><li>c</ul>',
    '<dl><dt>a<dd>b<dt>c</dl>',
    '<table><caption>c</caption><tr><td>1<td>2<tr><th>3</table>',
    '<table><tbody><tr><td>1<tbody><tr><td>2</table>',
    '<select><option>a<option>b</select>',
    '<br/><img src="a"><input>',
    '<svg viewBox="0 0 1 1"><path d="x"/><g><a/></g></svg>',
    '<script>if (a<b) "</div>"</script><style>a>b{}</style>',
    '<!-- <div> --><b title="<i>">a < b</b>',
    '<textarea><div></textarea>',
    '<DIV><Span>x</SPAN></div>',
    '<ul><template><li>x</li></template><script></script></ul>',
    '<ul><my-item></my-item></ul>',
    '<!doctype html><html><head><title>a<b</title><meta charset="utf-8"><body><main></main></html>',
    '',
  ])('%s', html => {
    expect(found(html)).toEqual([]);
  });
});
