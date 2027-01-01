/**
 * One check for the class names and selectors of every place that has them (audit 2027-01-01, B3).
 */
import * as fs from 'node:fs';
import * as os from 'node:os';
import * as path from 'node:path';
import { Effect } from 'effect';
import { afterAll, beforeAll, describe, expect, test } from 'vitest';
import { checkFiles } from '../../compiler/pipeline/check.js';

describe('the check of class names and selectors', () => {
  let dir: string;
  const write = (name: string, text: string) => {
    const file = path.join(dir, name);
    fs.writeFileSync(file, text);
    return file;
  };
  const check = async (text: string, options: Parameters<typeof checkFiles>[1] = {}) => {
    const [result] = await Effect.runPromise(checkFiles([write('main.eligian', text)], options));
    return result.diagnostics;
  };

  beforeAll(() => {
    dir = fs.mkdtempSync(path.join(os.tmpdir(), 'eligian-css-strings-'));
    write('l.html', '<div id="stage"><p id="text"></p></div>');
    write('s.css', '.on {} #stage { overflow: auto } #runtime { overflow: auto }');
  });
  afterAll(() => fs.rmSync(dir, { recursive: true, force: true }));

  const HEAD = 'layout "./l.html"\nstyles "./s.css"\n';

  test('each place marks the string only, and suggests', async () => {
    const source = `${HEAD}timeline "t" in "#stag" using scroll "#stge" duration 3s {
  on enter [ on click "#tex" play ]
  at 0s..1s target "#txt" [ with "#texts" { addClass("onn") } ] [ ]
}
`;
    const lines = source.split('\n');
    const found = (await check(source)).filter(d => d.severity === 'error');
    expect(
      found.map(d => [
        lines[d.line - 1].slice(d.column - 1, d.endColumn - 1),
        d.code,
        d.data?.suggestions?.[0],
      ])
    ).toEqual([
      ['"#stag"', 'unknown_css_id_in_selector', 'stage'],
      ['"#stge"', 'unknown_css_id_in_selector', 'stage'],
      ['"#tex"', 'unknown_css_id_in_selector', 'text'],
      ['"#txt"', 'unknown_css_id_in_selector', 'text'],
      ['"#texts"', 'unknown_css_id_in_selector', 'text'],
      ['"onn"', 'unknown_css_class', 'on'],
    ]);
  });

  test('a selector that cannot be read has one code everywhere', async () => {
    const found = await check(
      `${HEAD}timeline "t" in "#stage[" using raf { at 0s..1s target "#text[" [ addClass("on") ] [ ] }\n`
    );
    expect(found.filter(d => d.severity === 'error').map(d => d.code)).toEqual([
      'invalid_css_selector',
      'invalid_css_selector',
    ]);
  });

  test('selectorNotInLayout counts for the scroll container too', async () => {
    const found = await check(
      `${HEAD}timeline "t" in "#stage" using scroll "#runtime" duration 3s { at 0s..1s target "#text" [ addClass("on") ] [ ] }\n`,
      { selectorNotInLayout: 'ids' }
    );
    expect(found.map(d => [d.code, d.column])).toEqual([['selector_not_in_layout', 39]]);
  });

  test('those of a library action are a warning at the import, once each', async () => {
    write(
      'inner.eligian',
      'library inner\naction deep() [ selectElement("#text") addClass("onn") ]\n'
    );
    write(
      'lib.eligian',
      `library lib
import { deep } from "./inner.eligian"
private action show(selector: string) [ selectElement(selector) addClass("on") ]
action go() [ show("#txt") show("#txt") deep() ]
action fine() [ show("#text") ]
`
    );
    const found = await check(
      `${HEAD}import { go, fine } from "./lib.eligian"
timeline "t" in "#stage" using raf { at 0s..1s go() at 1s..2s fine() }
`
    );
    expect(found.map(d => [d.severity, d.code, d.line, d.column, d.message])).toEqual([
      [
        'warning',
        'unknown_css_id_in_selector',
        3,
        10,
        "Unknown CSS ID in selector: 'txt', in action 'go' (./lib.eligian). Did you mean: text?",
      ],
      [
        'warning',
        'unknown_css_class',
        3,
        10,
        "Unknown CSS class: 'onn', in action 'deep' (./inner.eligian). Did you mean: on?",
      ],
    ]);
  });
});
