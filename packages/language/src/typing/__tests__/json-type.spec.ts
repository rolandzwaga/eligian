import * as fs from 'node:fs';
import * as os from 'node:os';
import * as path from 'node:path';
import { EmptyFileSystem } from 'langium';
import { afterAll, describe, expect, it } from 'vitest';
import { URI } from 'vscode-uri';
import { createEligianServices } from '../../eligian-module.js';
import { jsonValueType } from '../json-type.js';
import { showType } from '../types.js';

const folder = fs.mkdtempSync(path.join(os.tmpdir(), 'eligian-json-type-'));
afterAll(() => fs.rmSync(folder, { recursive: true, force: true }));

describe('the type of a JSON value', () => {
  it.each([
    [
      { title: 'x', size: 1, on: true, none: null },
      '{ title: string, size: number, on: boolean, none: any }',
    ],
    [[1, 2, 3], 'number[]'],
    [[], 'array'],
    [[1, 'a'], '(number | string)[]'],
    // Items are joined: what only some have is optional
    [[{ a: 1, b: 'x' }, { a: 2 }], '{ a: number, b?: string }[]'],
    [[{ a: { x: 1 } }, { a: { y: 2 } }], '{ a: { x?: number, y?: number } }[]'],
    [[{ a: [] }, { a: [{ x: 1 }] }, { a: [{ y: 1 }] }], '{ a: { x?: number, y?: number }[] }[]'],
    [[[1], []], 'number[][]'],
  ])('%j', (value, shown) => {
    expect(showType(jsonValueType(value))).toBe(shown);
  });
});

describe('loadJson', () => {
  const { shared } = createEligianServices(EmptyFileSystem);
  let programs = 0;

  async function messages(operations: string, before = '', kind = ''): Promise<string[]> {
    const text = kind
      ? `${kind}\n${before}`
      : `${before}\ntimeline "t" in "#app" using raf { at 0s..1s [ ${operations} ] [] }`;
    const uri = URI.file(path.join(folder, `p${programs++}.eligian`));
    const document = shared.workspace.LangiumDocumentFactory.fromString(text, uri);
    shared.workspace.LangiumDocuments.addDocument(document);
    await shared.workspace.DocumentBuilder.build([document], { validation: true });
    expect(document.parseResult.parserErrors).toEqual([]);
    return (document.diagnostics ?? [])
      .filter(({ severity }) => severity === 1 || severity === 2)
      .map(({ message }) => String(message))
      .filter(message => !/'app'/.test(message));
  }

  const write = (name: string, value: unknown) =>
    fs.writeFileSync(path.join(folder, name), JSON.stringify(value));

  write('race.json', { title: 'Race', minutes: [{ hare: 1, tortoise: 2 }, { hare: 3 }] });

  it('finds a typo in a field, also of an item', async () => {
    expect(
      await messages(`loadJson("./race.json") log($operationdata.json.titel)
        for (minute in $operationdata.json.minutes) { log(@@minute.hair) log(@@minute.tortoise) }`)
    ).toEqual([
      "There is no field 'titel' in this value. Did you mean: title?",
      "There is no field 'hair' in this value. Did you mean: hare?",
    ]);
  });

  it('finds it in the action that the file is given to', async () => {
    const draw = `action draw(race: object) [
      selectElement("body")
      for (minute in $operationdata.race.minutes) { setStyle({ height: @@minute.hair + "%" }) }
    ]`;
    expect(await messages('loadJson("./race.json") draw($operationdata.json)', draw)).toEqual([
      `Parameter 'race.minutes[]' of action 'draw' has no field 'hair' (it has 'hare'), which 'properties' of 'setStyle' reads`,
    ]);
  });

  it('a change of the file moves the finding', async () => {
    write('moving.json', { one: 1 });
    const read = 'loadJson("./moving.json") log($operationdata.json.two)';
    expect(await messages(read)).toHaveLength(1);
    write('moving.json', { two: 'longer' });
    expect(await messages(read)).toEqual([]);
  });

  it.each([
    ['a file from the web', 'loadJson("https://example.com/race.json")'],
    ['a file that is not there', 'loadJson("./none.json")'],
    [
      'an address that is not known',
      'setData({ "$globaldata.name": "a" }) loadJson("./" + $globaldata.name)',
    ],
  ])('is silent for %s', async (_what, load) => {
    expect(await messages(`${load} log($operationdata.json.any.thing)`)).toEqual([]);
  });

  it('is silent in a library: the address belongs to the program that imports it', async () => {
    const action = 'action load [ loadJson("./race.json") log($operationdata.json.titel) ]';
    expect(await messages('', action, 'library data')).toEqual([]);
  });

  it('knows an address in a constant', async () => {
    expect(
      await messages('loadJson(@file) log($operationdata.json.titel)', 'const file = "./race.json"')
    ).toHaveLength(1);
  });
});
