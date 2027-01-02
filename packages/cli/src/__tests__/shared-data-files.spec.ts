/** Global data and events over more than one file: library actions, the host module (spec 072). */
import * as fs from 'node:fs';
import * as os from 'node:os';
import * as path from 'node:path';
import { afterAll, beforeAll, expect, test } from 'vitest';
import { checkPaths } from '../check/check-command.js';

let directory: string;
beforeAll(() => {
  directory = fs.mkdtempSync(path.join(os.tmpdir(), 'eligian-shared-data-'));
});
afterAll(() => fs.rmSync(directory, { recursive: true, force: true }));

const TIMELINE = (operations: string) =>
  `timeline "t" in "body" using raf { at 0s..1s [ ${operations} ] [] }`;

async function found(
  name: string,
  files: Readonly<Record<string, string>>,
  of = 'global-data-not-set'
): Promise<string[]> {
  const folder = path.join(directory, name);
  fs.mkdirSync(folder);
  for (const [file, text] of Object.entries(files)) fs.writeFileSync(path.join(folder, file), text);
  const [result] = await checkPaths([path.join(folder, 'main.eligian')], {
    lint: true,
    review: true,
  });
  return (result?.diagnostics ?? [])
    .filter(({ code }) => code === of)
    .map(({ line, severity, message }) => `${line} ${severity}: ${message}`);
}

const LIBRARY = `library l
action show() [ selectElement("body") setElementText($globaldata.score) ]
action store() [ setData({ "$globaldata.score": 1 }) ]
`;

test('a library action that reads what the program does not set, at its import', async () => {
  const files = {
    'l.eligian': LIBRARY,
    'main.eligian': `import { show } from "./l.eligian"\n${TIMELINE('show()')}`,
  };
  expect(await found('read', files)).toEqual([
    "1 error: Nothing in this program sets '$globaldata.score', which action 'show' (./l.eligian) reads. Set it with setData({ \"$globaldata.score\": … })",
  ]);
});

test('a library action that sets it', async () => {
  const main = `import { show, store } from "./l.eligian"\n${TIMELINE('store() show()')}`;
  expect(await found('set', { 'l.eligian': LIBRARY, 'main.eligian': main })).toEqual([]);
});

test('a host module that has the name, and one that does not', async () => {
  const main = `extensions "./host.ts" { operation go() }\n${TIMELINE('go() log($globaldata.score)')}`;
  const host = (body: string) => `export function go() { ${body} }`;
  expect(
    await found('host', { 'main.eligian': main, 'host.ts': host('setGlobals({ score: 1 })') })
  ).toEqual([]);
  expect(
    await found('other', { 'main.eligian': main, 'host.ts': host('return {};') })
  ).toHaveLength(1);
});

test('an event that a library action broadcasts, and that only a host module hears', async () => {
  const library = 'library l\naction tell() [ broadcastEvent([1], "told") ]\n';
  const main = (before = '') =>
    `${before}import { tell } from "./l.eligian"\n${TIMELINE('tell()')}`;
  const extensions = 'extensions "./host.ts" { operation go() }\n';
  const host = "export const go = () => bus.on('told', () => {});";
  expect(
    await found('deaf', { 'l.eligian': library, 'main.eligian': main() }, 'event-not-heard')
  ).toEqual([
    "1 warning: Nothing listens to event 'told': no 'on event' has it, and it is no event of Eligius (in an action of the library)",
  ]);
  const files = { 'l.eligian': library, 'main.eligian': main(extensions), 'host.ts': host };
  expect(await found('heard', files, 'event-not-heard')).toEqual([]);
});
