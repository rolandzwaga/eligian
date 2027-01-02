// @vitest-environment jsdom
// jsdom: the compiled configuration runs on the real Eligius engine.
/** Expressions with values that are only known while playing (`points + 1`, `!visible`). */
import { Effect } from 'effect';
import { EligiusResourceImporter, EngineFactory, type IEngineConfiguration } from 'eligius';
import { lintConfiguration } from 'eligius/lint';
import { EmptyFileSystem } from 'langium';
import { parseHelper } from 'langium/test';
import { describe, expect, test } from 'vitest';
import { createEligianServices } from '../../eligian-module.js';
import type { Program } from '../../generated/ast.js';
import { emitJSON, optimize, transformAST, typeCheck } from '../pipeline.js';

async function compiled(source: string): Promise<IEngineConfiguration> {
  const parse = parseHelper<Program>(createEligianServices(EmptyFileSystem).Eligian);
  const doc = await parse(source);
  expect(doc.parseResult.parserErrors).toEqual([]);
  const config = await Effect.runPromise(
    transformAST(doc.parseResult.value).pipe(
      Effect.flatMap(typeCheck),
      Effect.flatMap(optimize),
      Effect.flatMap(emitJSON)
    )
  );
  return config as unknown as IEngineConfiguration;
}

/** What `act(...)` has put in the elements after it ran, by their ids */
async function played(actions: string, call: string): Promise<Record<string, string>> {
  const config = {
    ...(await compiled(`${actions}
      action put(id: string, value) [ selectElement("#" + id) setElementText(value) ]
      timeline "t" in "#stage" using raf { at 0s..1s ${call} }`)),
    containerSelector: '#app',
    layoutTemplate: `<div id="stage">${['a', 'b', 'c', 'd'].map(id => `<p id="${id}"></p>`).join('')}</div>`,
  } as unknown as IEngineConfiguration;
  expect(lintConfiguration(config).filter(({ severity }) => severity === 'error')).toEqual([]);

  document.body.innerHTML = '<div id="app"></div>';
  const { engine } = new EngineFactory(new EligiusResourceImporter(), window).createEngine(config);
  const errors: unknown[] = [];
  engine.on('error', error => errors.push(error));
  await engine.init();
  await engine.seek(0);
  const texts = () =>
    Object.fromEntries(
      [...document.querySelectorAll('p')].flatMap(({ id, textContent }) =>
        textContent ? [[id, textContent]] : []
      )
    );
  // The end: nothing changes any more
  let before = '';
  for (let now = JSON.stringify(texts()); now !== before; now = JSON.stringify(texts())) {
    before = now;
    await new Promise(resolve => setTimeout(resolve, 20));
  }
  expect(errors).toEqual([]);
  const result = texts();
  await engine.destroy();
  return result;
}

describe('on the engine', () => {
  test('arithmetic has the precedence of the source', async () => {
    expect(
      await played(
        `action act(n: number) [
          put("a", n - (1 - n) * 2)
          put("b", -(n + 1) ** 2 % 7)
          put("c", 2 ** -n + 10 / (n * 5))
          put("d", -(-n) - -1)
        ]`,
        'act(2)'
      )
    ).toEqual({ a: '4', b: '-2', c: '1.25', d: '3' });
  });

  test('a value keeps counting in $globaldata', async () => {
    expect(
      await played(
        `action act() [
          setData({ "$globaldata.points": 4 })
          setData({ "$globaldata.points": $globaldata.points + 1, "$globaldata.next": $globaldata.points + 2 })
          put("a", $globaldata.points)
          put("b", $globaldata.next)
        ]`,
        'act()'
      )
    ).toEqual({ a: '5', b: '6' });
  });

  test('comparisons, negation and a default, in a const and in an argument', async () => {
    expect(
      await played(
        `action act(n: number, name: string) [
          const many = n > 3 && !(n == 5)
          put("a", @many)
          put("b", !@many)
          put("c", $globaldata.nobody || "nobody")
          put("d", name == "it's \\"me\\" ' x")
        ]`,
        `act(4, "it's \\"me\\" ' x")`
      )
    ).toEqual({ a: 'true', b: 'false', c: 'nobody', d: 'true' });
  });

  test('an expression in a text, in a condition and in a loop', async () => {
    expect(
      await played(
        `action act(n: number, id: string) [
          put("a", "Lap " + (n + 1) + " of " + n * 2)
          if (n + 1 > 2 && "x" + id == "xb") { put("b", "yes") } else { put("b", "no") }
          for (step in [1, 2, 3]) { put("c", @@step * n + @@loopIndex) }
        ]`,
        'act(2, "b")'
      )
    ).toEqual({ a: 'Lap 3 of 4', b: 'yes', c: '8' });
  });

  test('parameters with the names of inputs, and several expressions in one call', async () => {
    expect(
      await played(
        `action show(text, selector, expressions) [
          selectElement(selector)
          setElementText(text + expressions)
          selectElement("#b")
          setElementText(text * 2)
        ]
        action act(text: number) [ show(text + 1, "#" + "a", text - 1) put("c", text) ]`,
        'act(5)'
      )
    ).toEqual({ a: '10', b: '12', c: '5' });
  });
});

describe('the operations', () => {
  const operations = async (body: string) =>
    (
      await compiled(
        `action act(n: number) [ selectElement("p") ${body} ] timeline "t" in "#s" using raf { at 0s..1s act(1) }`
      )
    ).actions[0].startOperations
      .slice(1)
      .map(({ systemName, operationData }) => [systemName, operationData]);

  test('evaluate puts a value where the operation looks for it', async () => {
    expect(await operations('setElementText(n + 1)')).toEqual([
      ['evaluate', { expressions: { text: '$operationdata.n + 1' } }],
      ['setElementText', undefined],
    ]);
  });

  test('a value inside an object goes through a name of its own', async () => {
    expect(await operations('setData({ "$globaldata.a": n + 1 })')).toEqual([
      ['evaluate', { expressions: { __eligianValue0: '$operationdata.n + 1' } }],
      ['setData', { properties: { '$globaldata.a': '$operationdata.__eligianValue0' } }],
      ['removePropertiesFromOperationData', { propertyNames: ['__eligianValue0'] }],
    ]);
  });

  test('a constant part is worked out', async () => {
    expect(await operations('setElementText(n * (60 * 60))')).toEqual([
      ['evaluate', { expressions: { text: '$operationdata.n * 3600' } }],
      ['setElementText', undefined],
    ]);
  });
});
