/** The HTML check (spec 072): the layout, the HTML imports and the texts of `setElementContent`. */
import * as fs from 'node:fs';
import * as os from 'node:os';
import * as path from 'node:path';
import { EmptyFileSystem, URI } from 'langium';
import { afterEach, beforeEach, describe, expect, test } from 'vitest';
import { createEligianServices } from '../../eligian-module.js';
import type { Program } from '../../generated/ast.js';
import { checkProgramHtml } from '../html-check.js';

const { LangiumDocumentFactory, DocumentBuilder } =
  createEligianServices(EmptyFileSystem).shared.workspace;

let dir: string;
beforeEach(() => {
  dir = fs.mkdtempSync(path.join(os.tmpdir(), 'eligian-html-'));
});
afterEach(() => fs.rmSync(dir, { recursive: true, force: true }));

const LAYOUT = '<div id="a"><b id="in">x</b></div>\n<ul id="list"></ul>';

async function found(operations: string, layout = LAYOUT, before = '', card = '') {
  fs.writeFileSync(path.join(dir, 'layout.html'), layout);
  fs.writeFileSync(path.join(dir, 'card.html'), card);
  const file = path.join(dir, 'main.eligian');
  const document = LangiumDocumentFactory.fromString<Program>(
    `layout "./layout.html"\n${before}\ntimeline "t" in "#a" using raf {\n  at 0s..1s [\n${operations}\n  ] []\n}`,
    URI.file(file)
  );
  await DocumentBuilder.build([document]);
  return checkProgramHtml(document.parseResult.value, file).map(
    ({ file, line, column, code, message }) =>
      `${path.basename(file)}:${line}:${column} ${code} ${message}`
  );
}

test('the layout and an HTML import, at the tag', async () => {
  expect(
    await found('log(1)', '\uFEFF<div>\n  <b>x</div>', 'import card from "./card.html"', '<i>x')
  ).toEqual([
    'layout.html:2:3 html-invalid <b> is still open at the </div> that comes after it: close it first',
    'card.html:1:1 html-invalid <i> is never closed',
  ]);
});

describe('a text of setElementContent', () => {
  test('that is invalid, or is for its element', async () => {
    expect(
      await found(
        'selectElement("#a") setElementContent("<i>x")\nselectElement("#list") setElementContent("<p>x</p>")'
      )
    ).toEqual([
      'main.eligian:5:39 html-invalid <i> is never closed',
      'main.eligian:6:42 html-invalid a <ul> only takes <li>, and not a <p>',
    ]);
  });

  test('through an action, at the call', async () => {
    const action = 'action put(html) [ selectElement("#a") setElementContent(html) ]';
    expect(await found('put("<i>x") put("<i>x</i>")', LAYOUT, action)).toEqual([
      'main.eligian:5:5 html-invalid <i> is never closed',
    ]);
  });

  test('with an id that the layout has', async () => {
    const put = (id: string, rest = '') =>
      `selectElement("#a") setElementContent("<b id='${id}'>x</b>"${rest})`;
    expect(await found(put('list'))).toEqual([
      expect.stringContaining(
        "html-duplicate-id The layout has an element with the id 'list' already"
      ),
    ]);
    // This one is replaced
    expect(await found(put('in'))).toEqual([]);
    expect(await found(put('in', ', "append"'))).toHaveLength(1);
    expect(await found(put('new'))).toEqual([]);
  });

  test('with a script that runs', async () => {
    const put = (type: string) =>
      found(`selectElement("#a") setElementContent("<script${type}>x</script>")`);
    expect(await put('')).toEqual([expect.stringContaining('html-script')]);
    expect(await put(" type='module'")).toHaveLength(1);
    expect(await put(" type='application/json'")).toEqual([]);
  });

  test('not one that is partly unknown', async () => {
    expect(
      await found('selectElement("#a") setElementContent("<i>" + $globaldata.x + "</i>")')
    ).toEqual([]);
  });
});
