/**
 * Messages between presentations (spec 067): `message`, `channel`, `send` and `on message`,
 * what they compile to and what is checked.
 */
import { Effect } from 'effect';
import type { LangiumDocument } from 'langium';
import { beforeAll, describe, expect, it } from 'vitest';
import { transformAST } from '../compiler/ast-transformer.js';
import type { Program } from '../generated/ast.js';
import { messageText } from '../utils/diagnostic-message.js';
import {
  createTestContextWithMockFS,
  DiagnosticSeverity,
  setupDocuments,
  type TestContext,
} from './test-helpers.js';

const QUIZ = `library quiz

message vote(answer: string)
message question(index: number) kept
message reset

action ask(index: number) [
  send question(index)
]
action write(text: string) [
  selectElement("div")
  setElementContent(text, "overwrite")
]
action pass(text: string) [
  write("<b>" + text)
]
`;

const TIMELINE = 'timeline "t" in "div" using raf { at 0s..1s [ selectElement("div") ] }';

describe('messages (spec 067)', () => {
  let ctx: TestContext;
  let counter = 0;

  beforeAll(() => {
    ctx = createTestContextWithMockFS();
  });

  /** A program next to the library `quiz.eligian`, in a directory of its own. */
  const load = async (source: string, library = QUIZ) => {
    counter += 1;
    const dir = `file:///messages-${counter}`;
    const documents = await setupDocuments(ctx, [
      { uri: `${dir}/quiz.eligian`, content: library },
      { uri: `${dir}/main.eligian`, content: source },
    ]);
    return {
      main: documents.get(`${dir}/main.eligian`)!,
      quiz: documents.get(`${dir}/quiz.eligian`)!,
    };
  };

  const found = (document: LangiumDocument) =>
    [
      ...document.parseResult.lexerErrors.map(error => ({ at: '', text: error.message })),
      ...document.parseResult.parserErrors.map(error => ({ at: '', text: error.message })),
    ].concat(
      (document.diagnostics ?? [])
        .filter(({ severity }) => severity !== DiagnosticSeverity.Information)
        .map(({ range, message, code }) => ({
          at: document.textDocument.getText(range),
          text: messageText(message),
          code,
        }))
    ) as { at: string; text: string; code?: string }[];

  const check = async (source: string, library?: string) =>
    found((await load(source, library)).main);
  const codes = async (source: string, library?: string) =>
    (await check(source, library)).map(({ code }) => code);
  const compile = async (source: string) => {
    const { main, quiz } = await load(source);
    expect(found(quiz)).toEqual([]);
    expect(found(main)).toEqual([]);
    return (await Effect.runPromise(transformAST(main.parseResult.value as Program))).config;
  };

  describe('compiles', () => {
    it('the channel with the messages, and a send with its arguments', async () => {
      const config = await compile(`
        channel "night"
        message vote(answer: string, sure: boolean)
        message slide(index: number) kept
        message reset
        action a(answer: string) [ send vote(answer, true) send reset() ]
        on message vote action count(answer) [ selectElement("div") setElementText(answer) ]
        on message slide action go(index: number) [ selectElement("div") ]
        ${TIMELINE}`);
      expect(config.messages).toEqual({
        channel: 'night',
        declarations: [
          { name: 'vote', argumentTypes: ['string', 'boolean'] },
          { name: 'slide', argumentTypes: ['number'], kept: true },
          { name: 'reset' },
        ],
      });
      expect(config.actions[0].startOperations.map(o => [o.systemName, o.operationData])).toEqual([
        ['sendMessage', { messageName: 'vote', messageArgs: ['$operationdata.answer', true] }],
        ['sendMessage', { messageName: 'reset' }],
      ]);
      const [count] = config.eventActions ?? [];
      expect([count.eventName, count.eventTopic]).toEqual(['message', 'vote']);
      expect(count.startOperations[1].operationData).toEqual({
        properties: { text: '$operationData.eventArgs.0' },
      });
    });

    it('a concatenation in a send', async () => {
      const config = await compile(`
        channel "night"
        message vote(answer: string)
        action a(answer: string) [ send vote("my " + answer) ]
        ${TIMELINE}`);
      const operations = config.actions[0].startOperations;
      expect(operations.map(o => o.systemName)).toEqual([
        'setOperationData',
        'concatenateStrings',
        'sendMessage',
      ]);
      expect(operations[2].operationData).toEqual({
        messageName: 'vote',
        messageArgs: ['$operationdata.result'],
      });
    });

    it('one action per message for the sends of listeners', async () => {
      const config = await compile(`
        channel "night"
        message vote(answer: string)
        timeline "t" in "div" using raf {
          on enter [ on click "div" send vote("A") on click "div" send vote("B") ]
          at 0s..1s [ selectElement("div") ]
        }`);
      expect(config.actions.map(({ name }) => name)).toEqual(['__send__vote']);
      expect(config.actions[0].startOperations[0].operationData).toEqual({
        messageName: 'vote',
        messageArgs: ['$operationdata.arg0'],
      });
      const [lifecycle] = config.timelines[0].timelineActions;
      const listeners = lifecycle.startOperations.filter(
        ({ systemName }) => systemName === 'addControllerToElement'
      );
      expect(listeners.map(({ operationData }) => operationData)).toEqual(
        ['A', 'B'].map(arg0 =>
          expect.objectContaining({ actions: ['__send__vote'], actionOperationData: { arg0 } })
        )
      );
    });

    it('the messages of a library under their own names, also the ones it does not use', async () => {
      const config = await compile(`
        import { vote as answer } from "./quiz.eligian"
        channel "night"
        action a() [ send answer("A") ]
        on message answer action count(text) [ selectElement("div") ]
        ${TIMELINE}`);
      expect(config.messages?.declarations.map(({ name }) => name)).toEqual([
        'vote',
        'question',
        'reset',
      ]);
      expect(config.actions[0].startOperations[0].operationData?.messageName).toBe('vote');
      expect(config.eventActions?.[0].eventTopic).toBe('vote');
    });

    it('the messages that a library action sends', async () => {
      const config = await compile(`
        import { ask } from "./quiz.eligian"
        channel "night"
        ${TIMELINE.replace('selectElement("div")', 'ask(1)')}`);
      expect(config.messages?.declarations).toHaveLength(3);
      expect(config.actions[0].startOperations[0].operationData?.messageName).toBe('question');
    });

    it('nothing for a program without messages', async () => {
      expect(await compile(TIMELINE)).not.toHaveProperty('messages');
    });
  });

  it('the words stay usable as names', async () => {
    expect(
      await check(`
        const message = "div"
        action send(channel: string, kept: number) [ selectElement(channel) ]
        action kept(message: string) [ send(message, 1) send(message, 2) ]
        timeline "t" in "div" using raf {
          mark channel at 1s
          at 0s..channel as message [ kept(@message) selectElement(@message) ]
        }`)
    ).toEqual([]);
  });

  describe('checks', () => {
    const program = (body: string) =>
      `import { vote, question, ask } from "./quiz.eligian"\nchannel "night"\n${body}\n${TIMELINE}`;

    it('an unknown message, with a suggestion', async () => {
      expect(await check(program('action a() [ send vot("A") ]'))).toEqual([
        {
          at: 'vot',
          text: "No message is named 'vot'. Did you mean: vote?",
          code: 'unresolved-reference',
        },
      ]);
      expect(await check(program('on message party action p() [ selectElement("div") ]'))).toEqual([
        {
          at: 'party',
          text: "No message is named 'party'. Declare it (message party) or import it from the library that does",
          code: 'unresolved-reference',
        },
      ]);
    });

    it('the arguments, also of listeners and through constants and parameters', async () => {
      expect(await check(program('action a() [ send vote() ]'))).toEqual([
        {
          at: 'vote()',
          text: 'Message vote(answer: string) takes 1 argument, but got 0',
          code: 'message-argument-count',
        },
      ]);
      for (const wrong of ['1', '1 + 1', '@n', 'p', 'null', '["A"]']) {
        expect(
          await check(program(`const n = 5\naction a(p: number) [ send vote(${wrong}) ]`)),
          wrong
        ).toMatchObject([{ at: wrong, code: 'message-argument-type' }]);
      }
      for (const right of ['"A"', '"A" + 1', '@s', 'p', 'q', '$globaldata.x']) {
        expect(
          await check(
            program(
              `const s = "A"\naction a(p: string, q) [ setData({ "$globaldata.x": p }) send vote(${right}) ]`
            )
          ),
          right
        ).toEqual([]);
      }
    });

    it('a runtime value in the send of a listener', async () => {
      expect(
        await check(program('action a(p: string) [ on click "div" send vote(p) ]'))
      ).toMatchObject([{ at: 'p', code: 'send-runtime-argument' }]);
    });

    it('a program without a channel', async () => {
      expect(
        await codes(`message hi
          action a() [ send hi() on click "div" send hi() ]
          on message hi action b() [ selectElement("div") ]
          ${TIMELINE}`)
      ).toEqual(Array(3).fill('message-without-channel'));
      expect(await check(`import { ask } from "./quiz.eligian"\n${TIMELINE}`)).toMatchObject([
        {
          at: 'ask',
          text: expect.stringContaining("Action 'ask' (./quiz.eligian) sends 'question'."),
          code: 'message-without-channel',
        },
      ]);
    });

    it('more than one channel, and one without a name', async () => {
      expect(await codes(`channel "a"\nchannel "b"\n${TIMELINE}`)).toEqual(['channel-duplicate']);
      expect(await codes(`channel ""\n${TIMELINE}`)).toEqual(['channel-name-empty']);
    });

    it('names that are taken', async () => {
      expect(await codes(program('message hi\nmessage hi\naction a() [ send hi() ]'))).toEqual([
        'message-duplicate',
      ]);
      expect(await codes(program('message hi\naction hi() [ send hi() ]'))).toEqual([
        'message-duplicate',
      ]);
      expect(await codes(program('message vote\naction a() [ send vote() ]'))).toContain(
        'import_name_collision'
      );
    });

    it('two messages with one name on the channel', async () => {
      expect(
        await check(`import { ask } from "./quiz.eligian"
          channel "night"
          message question
          action a() [ send question() ]
          ${TIMELINE}`)
      ).toMatchObject([{ at: 'ask', code: 'message-name-conflict' }]);
    });

    it('a message that nothing uses', async () => {
      expect(await check(program('message lonely'))).toMatchObject([
        { at: 'lonely', code: 'message-unused' },
      ]);
    });

    it('the parameters of a handler', async () => {
      expect(
        await check(
          program('on message vote action b(x: number, sender, y) [ selectElement("div") ]')
        )
      ).toMatchObject([
        { at: 'y', code: 'event_argument_count_mismatch' },
        { at: 'number', code: 'event_type_mismatch' },
      ]);
      // Without an annotation it has the type of the declaration
      expect(
        await check(program('on message question action b(i) [ send vote(i) ]'))
      ).toMatchObject([{ at: 'i', code: 'message-argument-type' }]);
    });

    it('a list of values (spec 070)', async () => {
      const own = (statements: string) =>
        `channel "x"\nmessage pick(answer: "A" | "B")\non message pick action got(answer) [ log(answer) ]\n${statements}\n` +
        'timeline "t" in "div" using raf { at 0s..1s [ log("x") ] }';
      expect(await check(own('action a() [ send pick("A") ]'))).toEqual([]);
      const wrong = await check(own('action a() [ send pick("C") send pick(5) ]'));
      expect(wrong.map(({ at, text }) => `${at}: ${text}`)).toEqual([
        '"C": Parameter \'answer\' of message \'pick\' expects one of: A, B; got "C"',
        "5: Parameter 'answer' of message 'pick' expects one of: A, B; got 5",
      ]);
      expect(
        await check(own('action a() [ log("x") ]').replace('"A" | "B"', '{ a: string }'))
      ).toMatchObject([{ at: '{ a: string }', code: 'message-argument-type' }]);
    });

    it('the sender after the arguments of the message', async () => {
      const handler = (parameters: string, body = '') =>
        check(
          program(`on message question action b(${parameters}) [ selectElement("div") ${body} ]`)
        );
      expect(await handler('i, sender', 'send vote(sender)')).toEqual([]);
      expect(await handler('i, sender: number')).toMatchObject([
        { at: 'number', text: expect.stringContaining('the sender'), code: 'event_type_mismatch' },
      ]);
      expect(await handler('i, sender', 'setElementContent(sender, "overwrite")')).toMatchObject([
        { at: 'sender', code: 'message-as-html' },
      ]);
    });

    it('an imported name that the library does not have', async () => {
      expect(await check(`import { votes } from "./quiz.eligian"\n${TIMELINE}`)).toMatchObject([
        { at: 'votes', text: "No action or message to import is named 'votes'." },
        { at: 'votes', text: expect.stringContaining('Did you mean: vote') },
      ]);
    });
  });

  describe('the text of a message as HTML', () => {
    const handler = (body: string, name = 'vote', parameter = 'answer') =>
      `import { vote, question, write, pass } from "./quiz.eligian"
       channel "night"
       action plain(text: string) [ selectElement("div") setElementText(text) ]
       on message ${name} action b(${parameter}) [ selectElement("div") ${body} ]
       ${TIMELINE}`;

    it.each([
      ['directly', 'setElementContent(answer, "overwrite")', 'answer'],
      ['in a concatenation', 'setElementContent("<b>" + answer, "overwrite")', '"<b>" + answer'],
      ['through a constant', 'const x = "a" + answer setElementContent(@x, "overwrite")', '@x'],
      ['in a block', 'if (answer != "no") { setElementContent(answer, "overwrite") }', 'answer'],
      ['through an action', 'write(answer)', 'answer'],
      [
        'through an operation that makes a text',
        'concatenateStrings(["Says: ", answer]) setElementContent($operationdata.result, "overwrite")',
        '$operationdata.result',
      ],
      [
        'through the operation data',
        'setOperationData({t: {u: answer}}) setElementContent($operationdata.t.u, "overwrite")',
        '$operationdata.t.u',
      ],
      [
        'as the input that is left out',
        'setOperationData({template: answer}) setElementContent()',
        'setElementContent()',
      ],
      [
        'through a loop over an array',
        'for (x in ["a", answer]) { setElementContent(@@x, "overwrite") }',
        '@@x',
      ],
      [
        'through an earlier turn of a loop',
        `for (x in ["a", "b"]) {
          if (@@x == "b") { setElementContent($operationdata.t, "overwrite") }
          setOperationData({t: answer})
        }`,
        '$operationdata.t',
      ],
      ['through two actions', 'pass(answer)', 'answer'],
    ])('%s', async (_, body, at) => {
      expect(await check(handler(body))).toMatchObject([{ at, code: 'message-as-html' }]);
    });

    it('names the actions in between', async () => {
      const [{ text }] = await check(handler('pass(answer)'));
      expect(text).toContain("through 'pass' and 'write'");
    });

    it('not for plain text, a number or another value', async () => {
      expect(await check(handler('setElementText(answer) plain(answer)'))).toEqual([]);
      expect(
        await check(
          handler(
            `setOperationData({t: answer}) setOperationData({t: "x"})
             setElementContent($operationdata.t, "overwrite")
             concatenateStrings([answer]) concatenateStrings(["y"])
             setElementContent($operationdata.result, "overwrite")
             for (x in [answer]) { setElementText(@@x) }
             for (x in ["z"]) { setElementContent(@@x, "overwrite") }`
          )
        )
      ).toEqual([]);
      expect(
        await check(handler('setElementContent("" + i, "overwrite") write("hi")', 'question', 'i'))
      ).toEqual([]);
    });
  });
});
