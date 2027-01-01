// @vitest-environment jsdom
// jsdom: the compiled configuration runs on the real Eligius engine.
/**
 * An action parameter may have any name, also that of an input of an operation, whether that
 * operation is written in the source or added by the compiler (`with`, `if`, `for`, `const`,
 * string concatenation, action calls). The same action is run with a parameter of every such
 * name and must leave the same page as with a name that no operation uses.
 */
import { Effect } from 'effect';
import { EligiusResourceImporter, EngineFactory, type IEngineConfiguration } from 'eligius';
import { EmptyFileSystem } from 'langium';
import { parseHelper } from 'langium/test';
import { describe, expect, test, vi } from 'vitest';
import { createEligianServices } from '../../eligian-module.js';
import type { Program } from '../../generated/ast.js';
import { getAllOperations } from '../operations/index.js';
import { emitJSON, optimize, transformAST, typeCheck } from '../pipeline.js';

const parse = parseHelper<Program>(createEligianServices(EmptyFileSystem).Eligian);

const LAYOUT = `<div id="stage">${['a', 'b', 'v1', 'v2', 'inner', 'last', 'done']
  .map(id => `<p id="${id}"></p>`)
  .join('')}</div>`;

/** Runs `source` to the start of its first event; the page and the errors of the engine. */
async function run(source: string) {
  document.body.innerHTML = '<div id="app"></div>';
  const doc = await parse(source);
  expect(doc.parseResult.parserErrors).toEqual([]);
  const config = await Effect.runPromise(
    transformAST(doc.parseResult.value).pipe(
      Effect.flatMap(typeCheck),
      Effect.flatMap(optimize),
      Effect.flatMap(emitJSON)
    )
  );
  const { engine } = new EngineFactory(new EligiusResourceImporter(), window).createEngine({
    ...config,
    containerSelector: '#app',
    layoutTemplate: LAYOUT,
  } as unknown as IEngineConfiguration);
  const errors: string[] = [];
  engine.on('error', error => errors.push(String((error as { error?: unknown }).error ?? error)));
  await engine.init();
  await engine.seek(0);
  await vi
    .waitFor(() => expect(document.getElementById('done')?.className).toBe('done'), 500)
    .catch(() => undefined);
  const page = document.getElementById('stage')?.innerHTML;
  await engine.destroy();
  return { page, errors };
}

const probe = (name: string) => `
action inner(${name}: string) [ selectElement("#inner") setElementContent("in " + ${name}) ]
action probe(${name}: string) [
  with "#a" { setElementContent(${name}) }
  if (${name} == "v") { addClass("then") } else { addClass("else") }
  const text = "x" + ${name}
  for (i in ["1", "2"]) {
    selectElement("#" + ${name} + @@i)
    setElementContent(@text + "-" + ${name})
    if (${name} == "v") { addClass("in-loop") }
  }
  inner(${name})
  inner("other " + ${name})
  selectElement("#last")
  setElementContent(${name})
  selectElement("#b")
  addClass(${name})
  selectElement("#done")
  addClass("done")
]
timeline "t" in "#stage" using raf { at 0s..1s probe("v") }`;

const EXPECTED =
  '<p id="a" class="then">v</p><p id="b" class="v"></p>' +
  '<p id="v1" class="in-loop">xv-v</p><p id="v2" class="in-loop">xv-v</p>' +
  '<p id="inner">in other v</p><p id="last">v</p><p id="done" class="done"></p>';

const inputNames = [
  ...new Set(getAllOperations().flatMap(operation => operation.parameters.map(p => p.name))),
].sort();

describe('a parameter with the name of an operation input', () => {
  test('the probe itself', async () => {
    expect(await run(probe('neutral'))).toEqual({ page: EXPECTED, errors: [] });
  });

  test.each(inputNames)('%s', async name => {
    expect(await run(probe(name))).toEqual({ page: EXPECTED, errors: [] });
  });
});

describe('an optional input that is left out stays empty (F051)', () => {
  const page = async (actions: string, call: string) => {
    const result = await run(`${actions}
action finish() [ selectElement("#done") addClass("done") ]
timeline "t" in "#stage" using raf { at 0s..1s ${call} at 0s..1s finish() }`);
    expect(result.errors).toEqual([]);
    return result.page;
  };
  const SPAN = `createElement("span") selectElement("#a") setElementContent($operationdata.template)`;

  test('with a parameter of that name, which is there again afterwards', async () => {
    const html = await page(
      `action f(text: string) [ ${SPAN} selectElement("#b") setElementContent(text) ]`,
      'f("x")'
    );
    expect(html).toContain('<p id="a"><span></span></p><p id="b">x</p>');
  });

  test('with a parameter of the caller, or of its caller', async () => {
    const html = await page(
      `action badge() [ ${SPAN} ]
       action between() [ badge() ]
       action f(text: string) [ between() selectElement("#b") setElementContent(text) ]`,
      'f("x")'
    );
    expect(html).toContain('<p id="a"><span></span></p><p id="b">x</p>');
  });

  test('the parameter is still an argument of the call, and input that is given is used', async () => {
    const html = await page(
      `action badge(label: string) [
         createElement("span", label) selectElement("#a") setElementContent($operationdata.template)
         ${SPAN.replace('#a', '#b')}
       ]
       action f(text: string) [ badge(text) ]`,
      'f("x")'
    );
    expect(html).toContain('<p id="a"><span>x</span></p><p id="b"><span></span></p>');
  });

  test('a called action still relies on its caller for what it reads itself', async () => {
    const html = await page(
      `action badge() [ selectElement("#a") setElementContent($operationdata.text) ]
       action f(text: string) [ badge() ]`,
      'f("x")'
    );
    expect(html).toContain('<p id="a">x</p>');
  });
});

describe('parameters that a statement head reads itself', () => {
  const program = (action: string, call: string) => `${action}
action finish() [ selectElement("#done") addClass("done") ]
timeline "t" in "#stage" using raf { at 0s..1s ${call} at 0s..1s finish() }`;

  test('with selector, twice and in its own body', async () => {
    const { page, errors } = await run(
      program(
        `action f(selector: string) [
          with selector { addClass("one") setElementContent(selector) }
          with selector { addClass("two") }
        ]`,
        'f("#a")'
      )
    );
    expect(errors).toEqual([]);
    expect(page).toContain('<p id="a" class="one two">#a</p>');
  });

  test('for (x in collection), twice and in its own body', async () => {
    const { page, errors } = await run(
      program(
        `action f(collection: array, itemName: string) [
          for (x in collection) { selectElement(@@x) addClass(itemName) }
          for (x in collection) { selectElement(@@x) for (y in collection) { addClass("again") } }
        ]`,
        'f(["#a", "#b"], "on")'
      )
    );
    expect(errors).toEqual([]);
    expect(page).toContain('<p id="a" class="on again"></p><p id="b" class="on again"></p>');
  });

  test('if (expression), with it in both branches and after the if', async () => {
    const source = (value: string) =>
      program(
        `action f(expression: string) [
          selectElement("#a")
          if (expression == "yes") { addClass(expression) } else { addClass("not-" + expression) }
          if (expression == "yes") { addClass("second") }
          setElementContent(expression)
        ]`,
        `f("${value}")`
      );
    expect((await run(source('yes'))).page).toContain('<p id="a" class="yes second">yes</p>');
    expect((await run(source('no'))).page).toContain('<p id="a" class="not-no">no</p>');
  });
});

describe('loop items', () => {
  const program = (event: string) => `
action finish() [ selectElement("#done") addClass("done") ]
action label(text: string, position: number) [ selectElement("#last") setElementContent(text) ]
${event.startsWith('action') ? event : ''}
timeline "t" in "#stage" using raf {
  ${event.startsWith('action') ? 'at 0s..1s f("x")' : event}
  at 0s..1s finish()
}`;

  test('an inner loop reads the item of the outer one, also after its own loop', async () => {
    const { page, errors } = await run(
      program(`action f(name: string) [
        for (id in ["#a", "#b"]) {
          for (cls in ["one", "two"]) {
            selectElement(@@id)
            addClass(@@cls)
            if (@@id == "#a") { addClass("first-" + @@cls) }
          }
          selectElement(@@id)
          setElementContent(@@id + name)
        }
      ]`)
    );
    expect(errors).toEqual([]);
    expect(page).toContain('<p id="a" class="one first-one two first-two">#ax</p>');
    expect(page).toContain('<p id="b" class="one two">#bx</p>');
  });

  test('three loops deep, over objects and with the same name again', async () => {
    const { page, errors } = await run(
      program(`action f(value: string) [
        for (o in [{ id: "#a", list: ["1", "2"] }, { id: "#b", list: ["3"] }]) {
          for (n in @@o.list) {
            for (n in ["z"]) {
              for (m in [1]) { selectElement(@@o.id) addClass(@@n + value) }
            }
            selectElement(@@o.id)
            addClass("n" + @@n)
          }
        }
      ]`)
    );
    expect(errors).toEqual([]);
    expect(page).toContain('<p id="a" class="zx n1 n2"></p><p id="b" class="zx n3"></p>');
  });

  test('a stagger folds its item in conditions and strings, and in a loop inside it', async () => {
    const { page, errors } = await run(
      program(`stagger 0s ["a", "b"] at 0s for 1s [
        selectElement("#" + @@item)
        setElementContent("n" + @@loopIndex)
        if (@@item == "a") { addClass("is-a") } else { addClass("is-b") }
        for (c in ["1", "2"]) { addClass("" + @@item + @@c) }
      ] [ selectElement("#" + @@item) ]`)
    );
    expect(errors).toEqual([]);
    expect(page).toContain(
      '<p id="a" class="is-a a1 a2">n0</p><p id="b" class="is-b b1 b2">n1</p>'
    );
  });
});
