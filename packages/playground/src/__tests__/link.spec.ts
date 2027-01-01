/** Spec 068 phase 3: a link holds the whole program, and what somebody else put in one is checked */
import { deflateRawSync } from 'node:zlib';
import { describe, expect, it } from 'vitest';
import { readLink, writeLink } from '../page/link.js';

const PROJECT = {
  name: 'Een goed begin 🐢',
  program: 'race/main.eligian',
  files: { 'race/main.eligian': '// één\n', 'styles.css': 'p { color: red }' },
  media: ['race/race.mp4'],
};
const linkOf = (value: unknown) =>
  `1.${deflateRawSync(JSON.stringify(value)).toString('base64url')}`;

describe('the link of a program', () => {
  it('gives back what went in, with nothing that an address changes', async () => {
    const link = await writeLink(PROJECT);
    expect(link).toMatch(/^[\w.-]+$/);
    expect(await readLink(link)).toEqual(PROJECT);
    expect(await readLink(linkOf(PROJECT))).toEqual(PROJECT);
  });

  it('can have a second program, and say that it is a part', async () => {
    const files = { ...PROJECT.files, 'phone.eligian': '' };
    const project = { ...PROJECT, second: 'phone.eligian', isPart: true, files };
    expect(await readLink(await writeLink(project))).toEqual(project);
  });

  it.each([
    ['nothing', ''],
    ['another version', '2.abc'],
    ['no base64', '1.%%%'],
    ['no program', linkOf({ ...PROJECT, program: 'other.eligian' })],
    ['a program that is no program', linkOf({ ...PROJECT, program: 'styles.css' })],
    ['a second program that is not there', linkOf({ ...PROJECT, second: 'phone.eligian' })],
    ['a path out of the project', linkOf({ ...PROJECT, files: { ...PROJECT.files, '../a': '' } })],
    ['a path from the root', linkOf({ ...PROJECT, media: ['/etc/passwd'] })],
    ['an address as media', linkOf({ ...PROJECT, media: ['https://example.com/a.mp4'] })],
    ['a file without a text', linkOf({ ...PROJECT, files: { ...PROJECT.files, 'a.css': 1 } })],
    ['the property __proto__', linkOf(JSON.parse('{"__proto__":{"name":"x"}}'))],
    ['more than fits', linkOf({ ...PROJECT, name: 'a'.repeat(3_000_000) })],
  ])('refuses %s', async (_, link) => {
    expect(await readLink(link)).toBeUndefined();
  });

  it('refuses one that is cut off', async () => {
    expect(await readLink((await writeLink(PROJECT)).slice(0, -8))).toBeUndefined();
  });
});
