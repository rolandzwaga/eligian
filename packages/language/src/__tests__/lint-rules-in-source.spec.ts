/**
 * The rules of Eligius' lint that Eligian checks in the source: what the lint finds in the compiled
 * config is reported at its place, and what the engine takes stays silent.
 */
import { beforeAll, describe, expect, it } from 'vitest';
import { createTestContextWithMockFS, setupDocuments, type TestContext } from './test-helpers.js';

const LIBRARY = `library helpers
message vote(answer: string)
action fade() [ log("x") ]
action ask() [ fade() sendMessage("vote", [1]) sendMessage("nope", []) requestAction("nope") ]
action quit() [ breakForEach() ]
`;

const CODES: ReadonlySet<unknown> = new Set([
  'break-outside-loop',
  'continue-outside-loop',
  'event_action_name_conflict',
  'forbidden-property',
  'invalid_setdata_target',
  'invalid-condition',
  'message-argument-count',
  'message-argument-type',
  'operation-data-not-set',
  'parameter_type',
  'unknown-choreography',
  'unknown-message',
  'unknown-requested-action',
  'unknown-scope-name',
  'unknown-template',
]);

const inEvent = (operations: string) =>
  `timeline "t" in "div" using raf { at 0s..1s [ ${operations} ] }`;

describe("the rules of Eligius' lint in the source", () => {
  let ctx: TestContext;
  let counter = 0;

  beforeAll(() => {
    ctx = createTestContextWithMockFS();
  });

  /** `<code> <the text it is at>` of each finding in `main` next to the library */
  const found = async (source: string, file: 'lib' | 'main' = 'main') => {
    counter += 1;
    const dir = `file:///lint-rules-${counter}`;
    const documents = await setupDocuments(ctx, [
      { uri: `${dir}/lib.eligian`, content: LIBRARY },
      { uri: `${dir}/main.eligian`, content: source },
    ]);
    const document = documents.get(`${dir}/${file}.eligian`)!;
    expect(document.parseResult.parserErrors).toEqual([]);
    return (document.diagnostics ?? [])
      .map(({ code, data, range }) => ({
        code: code ?? data?.code,
        at: document.textDocument.getText(range),
      }))
      .filter(({ code }) => CODES.has(code))
      .map(({ code, at }) => `${code} ${at}`);
  };

  const cases: readonly (readonly [string, string, readonly string[]])[] = [
    // E101
    ['a break outside a loop', inEvent('breakForEach()'), ['break-outside-loop breakForEach()']],
    [
      'a continue in an if outside a loop',
      inEvent('if (1 == 1) { continueForEach() }'),
      ['continue-outside-loop continueForEach()'],
    ],
    [
      'a break after a raw loop',
      inEvent('forEach([1]) if (1 == 1) { breakForEach() } endForEach() breakForEach()'),
      ['break-outside-loop breakForEach()'],
    ],
    ['a break in a loop', inEvent('for (x in [1]) { if (@@x == 1) { breakForEach() } }'), []],
    // E130, E131
    [
      'the text of a raw when',
      inEvent(
        `when("1==1)") endWhen() when("foo == 1") endWhen() when("$globaldata.a == 'b'") endWhen()`
      ),
      ['invalid-condition "1==1)"', 'invalid-condition "foo == 1"'],
    ],
    [
      'the chains in the text of a raw when',
      inEvent(`when("$scope.constructor+a == 1 && 'x' == '$scope.prototype.b'") endWhen()`),
      [`forbidden-property "$scope.constructor+a == 1 && 'x' == '$scope.prototype.b'"`],
    ],
    [
      'what a raw when reads, as an if does',
      `action a(label: string) [ when("$operationdata.label == 'a'") endWhen() ]\n${inEvent('when("$operationdata.nope == 1") endWhen() a("b") selectElement("div") when("$operationdata.selectedElement") endWhen()')}`,
      ['operation-data-not-set "$operationdata.nope == 1"'],
    ],
    [
      'the texts of a raw evaluate, whose names are known after it',
      inEvent(
        `evaluate({ next: "$globaldata.n + 1", bad: "n + 1", none: "$operationdata.nope" }) log($operationdata.next) log($operationdata.other)`
      ),
      [
        'operation-data-not-set "$operationdata.nope"',
        'operation-data-not-set other',
        'invalid-condition "n + 1"',
      ],
    ],
    // E140
    [
      'a chain through constructor',
      inEvent('log($globaldata.a.constructor)'),
      ['forbidden-property $globaldata.a.constructor'],
    ],
    ['a name on the scope', inEvent('log(@@prototype)'), ['forbidden-property @@prototype']],
    [
      'a text that is a chain, also in an object',
      inEvent('log({ a: ["$globaldata.__proto__.x"] })'),
      ['forbidden-property "$globaldata.__proto__.x"'],
    ],
    [
      'a target of setData, by its own check',
      inEvent('setData({ "$globaldata.constructor.x": 1 })'),
      ['invalid_setdata_target "$globaldata.constructor.x"'],
    ],
    [
      'no chain',
      `const unused = "$scope.constructor"\n${inEvent('log("the $scope.constructor") log($globaldata.constructors)')}`,
      [],
    ],
    // E310
    [
      'an action that is not there',
      `action fadeIn() [ log("x") ]\n${inEvent('requestAction("fadeInn")')}`,
      ['unknown-requested-action "fadeInn"'],
    ],
    [
      'the name that the import gives an action, not its own',
      `import { fade as soft } from "./lib.eligian"\n${inEvent('requestAction("soft") requestAction("fade")')}`,
      ['unknown-requested-action "fade"'],
    ],
    [
      'an event action, and the name of a library action',
      `import { ask } from "./lib.eligian"\non event "timeline-play" action go() [ log("x") ]\n${inEvent('requestAction("go") requestAction("helpers.fade") ask()')}`,
      [],
    ],
    // E321
    [
      'a choreography from a constant',
      `const c = "Hpo"\nextensions "./host.ts" { choreography Hop }\n${inEvent('runChoreography(@c)')}`,
      ['unknown-choreography @c'],
    ],
    // E341
    [
      'a tween without a duration in an open event',
      'timeline "t" in "div" using raf { at 0s.. target "div" [ tween({ x: 1 }, { x: 5 }) ] }',
      ['parameter_type { x: 5 }'],
    ],
    [
      'the same in on enter, and in an open stagger',
      'timeline "t" in "div" using raf { on enter [ selectElement("div") tween({ x: 1 }, null) ] stagger 1s ["div"] at 0s.. [ selectElement(@@item) tween(null, { x: 2 }) ] }',
      ['parameter_type { x: 1 }', 'parameter_type { x: 2 }'],
    ],
    [
      'with a duration, or in an event that ends',
      'timeline "t" in "div" using raf { at 0s..1s target "div" [ tween(null, { x: 5 }) ] at 1s.. target "div" [ tween(null, { x: 5, duration: 1 }) ] }',
      [],
    ],
    // E350, E351, W352
    [
      'a message that is not there, or under its alias',
      `import { vote as v } from "./lib.eligian"\nchannel "c"\n${inEvent('sendMessage("v", []) sendMessage("vote", ["a"])')}`,
      ['unknown-message "v"'],
    ],
    [
      'the arguments of a raw message',
      `message go(n: number)\nchannel "c"\nconst m = "go"\n${inEvent('sendMessage(@m, ["x"]) sendMessage("go", [1, 2])')}`,
      ['message-argument-type "x"', 'message-argument-count [1, 2]'],
    ],
    [
      'an event action on no message',
      `message go()\nchannel "c"\non event "message" action a() [ log("x") ]\non event "message" topic "og" action b() [ log("x") ]\non event "message" topic "go" action d() [ log("x") ]\n${inEvent('send go()')}`,
      ['unknown-message "message"', 'unknown-message "og"'],
    ],
    // E001
    [
      'a template that is not there',
      inEvent('log("template:nope") log({ a: "template:b" }) log("a template:c")'),
      ['unknown-template "template:nope"', 'unknown-template "template:b"'],
    ],
    [
      'an event action with the name of an action',
      `action go() [ log("x") ]\non event "timeline-play" action go() [ log("x") ]\n${inEvent('go()')}`,
      ['event_action_name_conflict go'],
    ],
  ];

  it.each(cases)('%s', async (_, source, expected) => {
    expect(await found(source)).toEqual(expected);
  });

  it('a library: only what does not depend on the program', async () => {
    const source = `import { ask } from "./lib.eligian"\n${inEvent('ask()')}`;
    expect(await found(source, 'lib')).toEqual([
      'message-argument-type 1',
      'break-outside-loop breakForEach()',
    ]);
  });
});
