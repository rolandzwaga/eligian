/** The text scan (program-scan.ts); that it agrees with the parser: `brief-known-programs.spec.ts`. */
import { describe, expect, it } from 'vitest';
import { blankComments, scanProgram, stringsAfter, timelineHeader } from '../src/program-scan.js';

describe('scanProgram', () => {
  it('the layout and the interactions, not those in a comment or a string', () => {
    const program = (body: string) => scanProgram(`layout './a.html'\n${body}`);
    expect(program('').layout).toBe('./a.html');
    expect(program(`on enter [ on click "#a" toggle ]`).interactions).toBe(true);
    expect(program(`on key 'ArrowRight' toggle`).interactions).toBe(true);
    expect(program(`on event "x" action a() []`).interactions).toBe(false);
    expect(program(`// on click "#a"\nlog("on click '#a'")`).interactions).toBe(false);
  });
});

it('blankComments keeps every offset, line and string', () => {
  const source = `a "//x" 'it\\'s /* y' // it's\r\n/* "\n */ b`;
  expect(blankComments(source)).toBe(`a "//x" 'it\\'s /* y'${' '.repeat(8)}\r\n    \n    b`);
});

it('stringsAfter gives the strings with their place', () => {
  const source = `// locales "no"\nlocales /* x */ './a.json'`;
  const [found, ...others] = stringsAfter(source, 'locales');
  expect(others).toEqual([]);
  expect(source.slice(found!.start, found!.end)).toBe("'./a.json'");
});

it('timelineHeader finds a name with an escape', () => {
  const source = `// timeline "a"\ntimeline "a\\"b" in "#s" using raf {}`;
  const header = timelineHeader(source, 'a"b')!;
  expect(source.slice(header.start, header.end)).toBe('timeline "a\\"b"');
  expect(timelineHeader(source, 'a')).toBeUndefined();
});

it('blankComments leaves what follows an unterminated string, and is quick on many quotes', () => {
  expect(blankComments('a // x\nb "c // d')).toBe('a     \nb "c // d');
  const long = `"${'\\"'.repeat(50_000)}`;
  const start = performance.now();
  expect(blankComments(long)).toBe(long);
  expect(performance.now() - start).toBeLessThan(1000);
});
