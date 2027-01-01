// @vitest-environment jsdom
// jsdom: the compiled configuration runs on the real Eligius engine.
/**
 * On the real engine: the parameters of an event action are still there after an operation that
 * takes `eventArgs`, and a loop over an array literal runs over the values in it.
 */
import { Effect } from 'effect';
import { EligiusResourceImporter, EngineFactory, type IEngineConfiguration } from 'eligius';
import { EmptyFileSystem } from 'langium';
import { parseHelper } from 'langium/test';
import { describe, expect, test, vi } from 'vitest';
import { createEligianServices } from '../../eligian-module.js';
import type { Program } from '../../generated/ast.js';
import { emitJSON, optimize, transformAST, typeCheck } from '../pipeline.js';

/** What the elements `a` to `d` say after `source` was played from its start. */
async function play(source: string) {
  document.body.innerHTML = '<div id="app"></div>';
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
  const ids = ['a', 'b', 'c', 'd'];
  const { engine } = new EngineFactory(new EligiusResourceImporter(), window).createEngine({
    ...config,
    containerSelector: '#app',
    layoutTemplate: `<div id="stage">${ids.map(id => `<div id="${id}"></div>`).join('')}</div>`,
  } as unknown as IEngineConfiguration);
  const errors: unknown[] = [];
  engine.on('error', error => errors.push(error));
  await engine.init();
  await engine.seek(0);
  await vi.waitFor(() => expect(document.getElementById('d')?.textContent).toBe('done'));
  const texts = ids.slice(0, 3).map(id => document.getElementById(id)?.textContent);
  await engine.destroy();
  expect(errors).toEqual([]);
  return texts;
}

const WRITE = 'action write(to: string, text: string) [ selectElement(to) setElementText(text) ]';

test('an event action keeps its parameters', async () => {
  const texts = await play(`${WRITE}
    on event "ping" action first(one: string, two: string) [
      broadcastEvent([two, one], "pong")
      for (x in ["x"]) { broadcastEvent([two + @@x], "end") }
      write("#a", one)
    ]
    on event "pong" action second(one: string, two: string) [
      clearOperationData()
      selectElement("#b") setElementText(one + two)
    ]
    on event "end" action third(text: string) [ write("#c", text) ]
    timeline "t" in "#stage" using raf {
      at 0s..1s [ broadcastEvent(["1", "2"], "ping") write("#d", "done") ] []
    }`);
  expect(texts).toEqual(['1', '21', '2x']);
});

test('a loop over an array literal runs over the values of its parameters', async () => {
  const texts = await play(`${WRITE}
    action add(to: string, text: string) [
      selectElement(to) getTextContent() setElementText($operationdata.textContent + text)
    ]
    action show(first: string, second: string) [
      for (x in [first, second]) { add("#a", @@x) for (y in [@@x, "-"]) { add("#b", @@y) } }
      for (z in [{ v: first }, { v: second }]) { add("#c", @@z.v) }
      write("#d", "done")
    ]
    timeline "t" in "#stage" using raf { at 0s..1s show("1", "2") }`);
  expect(texts).toEqual(['12', '1-2-', '12']);
});

describe('a const in an inner block leaves the one around it alone (F050)', () => {
  const inner = (block: string) => `${WRITE}
    action show(t: string) [
      const v = t
      ${block}
      write("#b", @v)
      write("#d", "done")
    ]
    timeline "t" in "#stage" using raf { at 0s..1s [ const g = "g" show("outer") ] [] }`;

  test.each([
    ['for', 'for (i in ["inner"]) { const v = @@i write("#a", @v) }'],
    ['if', 'if (t == "outer") { const v = "in" + t write("#a", @v) }'],
    ['with', 'with "#a" { const v = "in" + t setElementText(@v) }'],
  ])('%s', async (_name, block) => {
    const texts = await play(inner(block));
    expect(texts[0]).toMatch(/^in/);
    expect(texts[1]).toBe('outer');
  });

  test('a const that is known already, in a with', async () => {
    const texts = await play(`${WRITE}
      action show() [
        const v = "outer"
        with "#a" { const v = "inner" setElementText(@v) }
        write("#b", @v)
        write("#d", "done")
      ]
      timeline "t" in "#stage" using raf { at 0s..1s show() }`);
    expect(texts.slice(0, 2)).toEqual(['inner', 'outer']);
  });
});
