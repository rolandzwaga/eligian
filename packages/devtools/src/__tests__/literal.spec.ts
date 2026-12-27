import { expect, test } from 'vitest';
import { literal } from '../panel/connection.js';

test('a value goes into code whole, also in a script element', () => {
  const value = { text: '</script><!-- "quoted" \\ \u2028\u2029', list: [1, null] };
  const code = literal(value);

  expect(code).not.toMatch(/[<>\u2028\u2029]/);
  expect(new Function(`return ${code}`)()).toEqual(value);
  const text = JSON.stringify(value);
  expect(new Function(`return ${literal(text)}`)()).toBe(text);
});
