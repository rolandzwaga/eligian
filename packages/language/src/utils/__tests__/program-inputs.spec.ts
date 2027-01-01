/** Which output would replace a file of the program itself */
import * as path from 'node:path';
import { describe, expect, it } from 'vitest';
import { programFileIn } from '../program-files.js';

const at = (name: string) => path.resolve('/talks', name);
const FILES = new Map(
  Object.entries({
    'talk.eligian': `locales "./talk.json"
import { a } from "./lib.eligian"
// compiled to "./out.json" /* not a comment: "./not.json"
action f() [ log("https://a.b//c") loadJson("./data.json", "d") ]`,
    'lib.eligian': 'library l /* see "./seen.json" */',
    'talk.json': '{ "en-US": { "$ref": "./en.json" } }',
    'en.json': '{}',
    'data.json': '{}',
    'out.json': '{}',
    'not.json': '{}',
    'seen.json': '{}',
  }).map(([name, text]) => [at(name), text])
);
const own = (output: string) =>
  programFileIn(at('talk.eligian'), [at('new.json'), at(output)], file => FILES.get(file));

describe('programFileIn', () => {
  it.each(['talk.eligian', 'talk.json', 'en.json', 'data.json', 'lib.eligian'])(
    '%s is a file of the program',
    name => expect(own(name)).toBe(at(name))
  );

  it.each(['out.json', 'not.json', 'seen.json'])('%s is only in a comment', name =>
    expect(own(name)).toBeUndefined()
  );
});
