// @vitest-environment jsdom
// jsdom: the compiled configurations run on the real Eligius engine.
/**
 * Spec 067: two programs that share a library with messages, compiled and played by two
 * engines on one transport. What one sends arrives at the other, a kept message also later.
 */
import { Effect } from 'effect';
import {
  EligiusResourceImporter,
  EngineFactory,
  type IEngineConfiguration,
  type IMessageTransport,
} from 'eligius';
import { afterEach, beforeAll, beforeEach, expect, test, vi } from 'vitest';
import {
  createTestContextWithMockFS,
  setupDocuments,
  type TestContext,
} from '../../__tests__/test-helpers.js';
import type { Program } from '../../generated/ast.js';
import { emitJSON, optimize, transformAST, typeCheck } from '../pipeline.js';

const LIBRARY = `library quiz
message vote(answer: string)
message question(index: number) kept
action ask(index: number) [ send question(index) ]`;

const STAGE = `import { vote, ask } from "./quiz.eligian"
channel "night"
on message vote action count(answer) [
  selectElement("#votes")
  setElementText("got " + answer)
]
timeline "Stage" in "#stage" using raf {
  on enter [ on click "#ask" run ask(7) ]
  at 0s..1s [ selectElement("#stage") ] [ selectElement("#stage") ]
}`;

const PHONE = `import { vote as answer, question } from "./quiz.eligian"
channel "night"
on message question action show(index) [
  selectElement("#q")
  setElementText("question " + index)
]
timeline "Phone" in "#phone" using raf {
  on enter [ on click "#a" send answer("<b>A</b>") ]
  at 0s..1s [ selectElement("#phone") ] [ selectElement("#phone") ]
}`;

let ctx: TestContext;
let engines: { destroy(): Promise<unknown> }[] = [];

beforeAll(() => {
  ctx = createTestContextWithMockFS();
});

beforeEach(() => {
  document.body.innerHTML = '<div id="one"></div><div id="two"></div>';
});

afterEach(async () => {
  await Promise.all(engines.map(engine => engine.destroy()));
  engines = [];
});

/** Transports of one channel: each gets what the others send. */
const createWire = () => {
  const handlers = new Set<(data: unknown) => void>();
  return (): IMessageTransport => {
    let own: ((data: unknown) => void) | undefined;
    return {
      send: data => {
        for (const handler of handlers) if (handler !== own) handler(structuredClone(data));
      },
      onReceive: handler => {
        own = handler;
        handlers.add(handler);
      },
      close: () => {
        if (own) handlers.delete(own);
      },
    };
  };
};

const play = async (
  source: string,
  containerSelector: string,
  layoutTemplate: string,
  transport: () => IMessageTransport
) => {
  const directory = `file:///messages-engine-${containerSelector.slice(1)}`;
  const documents = await setupDocuments(ctx, [
    { uri: `${directory}/quiz.eligian`, content: LIBRARY },
    { uri: `${directory}/main.eligian`, content: source },
  ]);
  const main = documents.get(`${directory}/main.eligian`)!;
  expect(main.parseResult.parserErrors).toEqual([]);
  const config = await Effect.runPromise(
    transformAST(main.parseResult.value as Program).pipe(
      Effect.flatMap(typeCheck),
      Effect.flatMap(optimize),
      Effect.flatMap(emitJSON)
    )
  );
  const { engine } = new EngineFactory(new EligiusResourceImporter(), window, {
    messages: { transport },
  }).createEngine({
    ...config,
    containerSelector,
    layoutTemplate,
  } as unknown as IEngineConfiguration);
  engines.push(engine);
  await engine.init();
  await engine.seek(0);
};

const click = (id: string) =>
  document.getElementById(id)?.dispatchEvent(new MouseEvent('click', { bubbles: true }));
const text = (id: string) => document.getElementById(id)?.textContent;

test('two compiled programs talk, and a kept message reaches the one that opens later', async () => {
  const transport = createWire();
  await play(
    STAGE,
    '#one',
    '<div id="stage"><button id="ask"></button><p id="votes"></p></div>',
    transport
  );
  await vi.waitFor(() => expect(document.getElementById('ask')).not.toBeNull());
  click('ask');

  await play(
    PHONE,
    '#two',
    '<div id="phone"><p id="q"></p><button id="a"></button></div>',
    transport
  );
  await vi.waitFor(() => expect(text('q')).toBe('question 7'));

  // The text of another page stays text
  click('a');
  await vi.waitFor(() => expect(text('votes')).toBe('got <b>A</b>'));
  expect(document.querySelector('#votes b')).toBeNull();
});
