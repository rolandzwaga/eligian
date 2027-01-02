/** The CSS in `setStyle`, `animate` and `tween` (spec 071, phase 6). */
import * as fs from 'node:fs';
import * as os from 'node:os';
import * as path from 'node:path';
import { Effect } from 'effect';
import { afterAll, beforeAll, describe, expect, test } from 'vitest';
import { checkProgram } from '../../analysis/program-checks.js';
import { compileWithProgram } from '../../compiler/pipeline.js';

describe('the CSS that operations set', () => {
  let dir: string;
  const write = (name: string, text: string) => {
    const file = path.join(dir, name);
    fs.writeFileSync(file, text);
    return file;
  };

  beforeAll(() => {
    dir = fs.mkdtempSync(path.join(os.tmpdir(), 'eligian-styles-'));
    write('s.css', '#stage, #a { top: 0 }');
    write(
      'lib.eligian',
      'library lib\naction glow(level: number) [ setStyle({ opacity: level, colr: "red" }) ]\n'
    );
  });
  afterAll(() => fs.rmSync(dir, { recursive: true, force: true }));

  /** `7 → message` for each finding, by the text that it marks */
  const check = async (source: string) => {
    const file = write('main.eligian', source);
    const compiled = await Effect.runPromise(compileWithProgram(source, { sourceUri: file }));
    return checkProgram({ file, compiled, cssFiles: [] }, ['css']).map(found => {
      const line = fs.readFileSync(found.file, 'utf8').split('\n')[found.line - 1];
      return {
        at: line.slice(found.column - 1, found.endColumn - 1),
        message: found.message,
        fix: found.data?.quickFix?.newText,
      };
    });
  };
  const inEvent = (steps: string) =>
    `styles "./s.css"\ntimeline "t" in "#stage" using raf { at 0s..2s target "#a" [ ${steps} ] [ ] }\n`;

  test.each([
    [
      'setStyle({ colr: "red" })',
      'colr',
      "Unknown CSS property 'colr': it has no effect. Did you mean: color?",
      'color',
    ],
    ['setStyle({ "font-sise": "2em" })', '"font-sise"', /Did you mean: font-size/, '"font-size"'],
    ['setStyle({ fontSise: "2em" })', 'fontSise', /Did you mean: fontSize/, 'fontSize'],
    [
      'setStyle({ opacity: 7 })',
      '7',
      "Invalid value '7' for 'opacity': it goes from 0 to 1, and browsers make it 1.",
      undefined,
    ],
    ['animate({ opacity: 7 }, 500)', '7', /goes from 0 to 1/, undefined],
    ['tween(null, { opacity: 7 })', '7', /goes from 0 to 1/, undefined],
    ['tween({ autoAlpha: 2 })', '2', /goes from 0 to 1/, undefined],
    ['tween(null, { colr: "red" })', 'colr', /Did you mean: color/, 'color'],
    ['tween(null, { keyframes: { "50%": { opacity: 7 } } })', '7', /goes from 0 to 1/, undefined],
    ['setStyle({ display: "blok" })', '"blok"', /^Invalid value 'blok' for 'display'/, undefined],
    [
      'setStyle({ fontSize: 20 })',
      '20',
      "Invalid value '20' for 'fontSize': browsers ignore a number without a unit here. Did you mean: 20px?",
      '"20px"',
    ],
    ['animate({ widht: 20 }, 500)', 'widht', /Did you mean: width/, 'width'],
  ])('%s', async (steps, at, message, fix) => {
    expect(await check(inEvent(steps))).toEqual([
      { at, message: typeof message === 'string' ? message : expect.stringMatching(message), fix },
    ]);
  });

  test.each([
    'setStyle({ width: 5, marginTop: -3, zIndex: 4, lineHeight: 1.5, borderWidth: 2 })',
    'setStyle({ "--level": 7, webkitBoxReflect: "x", color: "", cssFloat: "left" })',
    'setStyle({ left: "+=20", color: "var(--a, red)", transform: "scale(2)" })',
    'animate({ width: "toggle", left: "+=20", fontSize: 20, scrollTop: 300, volume: 0 }, 500)',
    'animate({ left: [50, "linear"] }, 500)',
    'tween({ x: 20, rotation: 90, autoAlpha: 0 }, { x: "+=20", fontSize: 20, ease: "power1.out", stagger: { amount: 1 } })',
    'loadJson("https://a.b/c.json") setData({ "$globaldata.level": $operationdata.json }) setStyle({ color: $operationdata.json, opacity: $globaldata.level })',
  ])('silent: %s', async steps => {
    expect(await check(inEvent(steps))).toEqual([]);
  });

  test('through the actions that are called, and in a library', async () => {
    const source = `styles "./s.css"
import { glow } from "./lib.eligian"
const bright = 7
action tint(color, when) [ if (when == "now") { setStyle({ color: color }) } ]
action paint(style) [ setStyle(style) ]
action deep(level) [ glow(level) ]
timeline "t" in "#stage" using raf {
  at 0s..1s target "#a" [ deep(@bright) tint("redd", "now") tint("redd", "never") paint({ colr: "red" }) ] [ ]
}
`;
    expect((await check(source)).map(({ at, message }) => `${at}: ${message}`)).toEqual([
      "@bright: Invalid value '7' for 'opacity': it goes from 0 to 1, and browsers make it 1. (for 'setStyle' in action 'deep')",
      expect.stringMatching(
        /^"redd": Invalid value 'redd' for 'color'.*\(for 'setStyle' in action 'tint'\)/
      ),
      expect.stringMatching(
        /^colr: Unknown CSS property 'colr'.*\(for 'setStyle' in action 'paint'\)/
      ),
      expect.stringMatching(
        /^colr: Unknown CSS property 'colr': it has no effect\. Did you mean: color\?$/
      ),
    ]);
  });
});
