/** The fields of objects and the items of lists: in annotations, literals, constants and loops. */

import { AstUtils } from 'langium';
import { describe, expect, test } from 'vitest';
import { createTestContext, DiagnosticSeverity } from '../../__tests__/test-helpers.js';
import { isParameter } from '../../generated/ast.js';
import { messageText } from '../../utils/diagnostic-message.js';
import { annotated, showAnnotation, showType } from '../types.js';

const ctx = createTestContext();
const CODES: ReadonlySet<unknown> = new Set(['parameter_type', 'unknown-field', 'syntax-error']);

const validate = (statements: string, body = 'at 0s..1s [ ] [ ]') =>
  ctx.parseAndValidate(`${statements}\ntimeline "t" in "#stage" using raf { ${body} }`);

async function findings(statements: string, body?: string): Promise<string[]> {
  const { document, diagnostics } = await validate(statements, body);
  return diagnostics
    .filter(({ code }) => CODES.has(code))
    .map(
      ({ severity, message, range }) =>
        `${severity === DiagnosticSeverity.Error ? 'error' : 'warning'} ${document.textDocument.getText(range)}: ${messageText(message)}`
    );
}

const CARD = 'action card(item: {title: string, year?: number}) [ log(item) ]\n';

describe('annotations', () => {
  test.each([
    ['string', 'string'],
    ['"append" | "prepend"', '"append" | "prepend"'],
    ['1 | 2', '1 | 2'],
    ['string | number', 'string | number'],
    ['string[]', 'string[]'],
    ['string[][]', 'string[][]'],
    ['("a" | "b")[]', '("a" | "b")[]'],
    ['(string)', 'string'],
    ['{}', '{}'],
    ['{title: string, year?: number}', '{ title: string, year?: number }'],
    ['{ "data-id" : string , in : array }[]', '{ "data-id": string, in: array }[]'],
    ['{a: {b: "x" | "y"}[]}', '{ a: { b: "x" | "y" }[] }'],
  ])('%s', async (written, shown) => {
    const { program, diagnostics } = await validate(`action f(a: ${written}, b) [ log(a) log(b) ]`);
    expect(diagnostics.filter(({ code }) => code === 'syntax-error')).toEqual([]);
    const [parameter] = AstUtils.streamAllContents(program).filter(isParameter);
    expect(showAnnotation(parameter.type)).toBe(shown);
  });

  test('a type that is not finished has no findings of its own', () => {
    expect(showType(annotated(undefined))).toBe('any');
  });
});

describe('the argument for a parameter with fields', () => {
  test.each([
    ['fits', 'card({title: "x", year: 1999})'],
    ['without the optional field', 'card({title: "x"})'],
    ['a value that is only known while playing', 'card({title: $globaldata.title})'],
    ['something unknown', 'card($globaldata.card)'],
  ])('%s', async (_what, call) => {
    expect(await findings(CARD, `at 0s..1s ${call}`)).toEqual([]);
  });

  test('a field that is written wrong is one finding, at the field', async () => {
    expect(await findings(CARD, 'at 0s..1s card({titel: "x"})')).toEqual([
      "warning titel: Parameter 'item' of action 'card' takes no field 'titel'. Did you mean: title?",
    ]);
  });

  test('a missing field, a wrong field and a field too many', async () => {
    expect(await findings(CARD, 'at 0s..1s card({year: "x", size: 5})')).toEqual([
      "warning {year: \"x\", size: 5}: Parameter 'item' of action 'card' has no field 'title'",
      "warning size: Parameter 'item' of action 'card' takes no field 'size'",
      'warning "x": Parameter \'item.year\' of action \'card\' expects number; got "x"',
    ]);
  });

  test('a constant may have more fields than the action asks for, not fewer', async () => {
    const consts = 'const MORE = {title: "x", size: 5}\nconst LESS = {titel: "x"}\n';
    expect(await findings(consts + CARD, 'at 0s..1s card(@MORE)')).toEqual([]);
    expect(await findings(consts + CARD, 'at 0s..1s card(@LESS)')).toEqual([
      "warning @LESS: Parameter 'item' of action 'card' has no field 'title'. Did you mean: title?",
    ]);
  });

  test('the items of a list', async () => {
    const cards = 'action cards(all: {title: string}[]) [ log(all) ]';
    expect(await findings(cards, 'at 0s..1s cards([{title: "a"}, {titel: "b"}, 5])')).toEqual([
      "warning titel: Parameter 'all[1]' of action 'cards' takes no field 'titel'. Did you mean: title?",
      "warning 5: Parameter 'all[2]' of action 'cards' expects { title: string }; got 5",
    ]);
  });

  test('a list of values', async () => {
    const put = 'action put(mode: "append" | "prepend") [ log(mode) ]';
    expect(await findings(put, 'at 0s..1s put("apend")')).toEqual([
      'error "apend": Parameter \'mode\' of action \'put\' expects one of: append, prepend; got "apend". Did you mean: append?',
    ]);
  });
});

describe('reading a field', () => {
  const show = (collection: string, field: string, parameters = '') =>
    `action show(${parameters}) [ for (c in ${collection}) { selectElement("#a") setElementContent(@@c.${field}) } ]`;
  const TITEL = "warning titel: There is no field 'titel' in this value. Did you mean: title?";

  test.each([
    ['a literal list', '', '[{title: "a"}, {title: "b"}]', ''],
    ['a constant', 'const CARDS = [{title: "a"}]\n', '@CARDS', ''],
    ['a parameter with a type', '', 'cards', 'cards: {title: string}[]'],
  ])('of an item of %s', async (_what, before, collection, parameters) => {
    expect(await findings(before + show(collection, 'titel', parameters))).toEqual([TITEL]);
    expect(await findings(before + show(collection, 'title', parameters))).toEqual([]);
  });

  test('of a parameter', async () => {
    const show = (field: string) =>
      `action show(card: {title: string}) [ selectElement("#a") setElementContent($operationdata.card.${field}) ]`;
    expect(await findings(show('titel'))).toEqual([TITEL]);
    expect(await findings(show('title'))).toEqual([]);
  });

  test('a field deeper in the value, and the item of a list in an item', async () => {
    const list = '[{author: {name: "x"}, tags: [{id: "a"}]}]';
    expect(
      await findings(
        `action show() [ for (c in ${list}) { log(@@c.author.nam) for (t in @@c.tags) { log(@@t.ix) log(@@c.tags) } } ]`
      )
    ).toEqual([
      "warning nam: There is no field 'nam' in this value. Did you mean: name?",
      "warning ix: There is no field 'ix' in this value. Did you mean: id?",
    ]);
  });

  test.each([
    ['only some items have it', '[{title: "a"}, {titel: "b"}]', ''],
    ['the list is not known', 'cards', 'cards'],
    ['any object', 'cards', 'cards: object[]'],
  ])('silent when %s', async (_what, collection, parameters) => {
    expect(await findings(show(collection, 'titel', parameters))).toEqual([]);
  });

  test('in a stagger', async () => {
    expect(
      await findings(
        '',
        'stagger 100ms [{id: "a"}, {id: "b"}] for 1s [ selectElement("#" + @@item.ix) ] [ ]'
      )
    ).toEqual([expect.stringContaining("There is no field 'ix'")]);
  });
});

describe('what an action reads of a parameter without an annotation', () => {
  const ALL =
    'action all(cards) [ for (c in cards) { selectElement("#a") setElementText(@@c.title) addClass(@@c.look) } ]';

  test('asks for the same', async () => {
    expect(
      await findings(ALL, 'at 0s..1s all([{title: "a", look: "on"}, {titel: "b", look: 5}])')
    ).toEqual([
      "warning titel: Parameter 'cards[1]' of action 'all' has no field 'title', which 'text' of 'setElementText' reads. Did you mean: title?",
      "warning 5: Parameter 'cards[1].look' of action 'all' gets 5, but 'className' of 'addClass' expects string",
    ]);
  });

  test('not when the action looks first', async () => {
    const careful =
      'action all(cards) [ for (c in cards) { if (@@c.look != null) { selectElement("#a") addClass(@@c.look) } } ]';
    expect(await findings(careful, 'at 0s..1s all([{title: "a"}])')).toEqual([]);
  });

  test('not for an input that may be left out', async () => {
    const move =
      'action move(step) [ selectElement("#a") animate({ opacity: 1 }, 500, $operationdata.step.easing) ]';
    expect(await findings(move, 'at 0s..1s move({title: "a"})')).toEqual([]);
  });
});
