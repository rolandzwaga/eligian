/** What is in `$operationdata` and on the `$scope` at each step of a block (spec 070, phase 5). */
import { describe, expect, test } from 'vitest';
import { createTestContext, DiagnosticSeverity } from '../../__tests__/test-helpers.js';
import { messageText } from '../../utils/diagnostic-message.js';

const ctx = createTestContext();
const CODES: ReadonlySet<unknown> = new Set([
  'parameter_type',
  'unknown-field',
  'operation-data-not-set',
  'operation-place',
  'invalid_setdata_target',
  'for-collection-not-array',
  'missing-dependency',
  'missing-action-dependency',
  'erased-property-access',
  'syntax-error',
]);

async function findings(source: string): Promise<string[]> {
  const { document, diagnostics } = await ctx.parseAndValidate(source);
  return diagnostics
    .filter(({ code, data }) => CODES.has(code ?? (data as { code?: string })?.code))
    .map(
      ({ severity, message, range }) =>
        `${severity === DiagnosticSeverity.Error ? 'error' : 'warning'} ${document.textDocument.getText(range)}: ${messageText(message)}`
    );
}

const timeline = (event: string) => `timeline "t" in "#stage" using raf { ${event} }`;
const inBlock = (operations: string) =>
  findings(timeline(`at 0s..1s [ selectElement("#a") ${operations} ] [ ]`));

describe('the type of a step', () => {
  test.each([
    ['a value that is set', 'setOperationData({n: "on"}) addClass($operationdata.n)'],
    ['what an operation leaves', 'getElementDimensions() log($operationdata.dimensions.width)'],
    ['a field of what can be anything', 'loadJson("./x.json") log($operationdata.json.a.b)'],
    [
      'one of two values, of which one fits',
      'if ($globaldata.a == 1) { setOperationData({n: "x"}) } else { setOperationData({n: 1}) } addClass($operationdata.n)',
    ],
    [
      'set on one path only, and read in an if',
      'if ($globaldata.a == 1) { setOperationData({n: "x"}) } if ($globaldata.a == 1) { addClass($operationdata.n) }',
    ],
    [
      'set on one path only, with another value for when it is absent',
      'if ($globaldata.a == 1) { setOperationData({n: "x"}) } log($operationdata.n || "none")',
    ],
    [
      'set in a loop over a list with items',
      'for (i in [1]) { setOperationData({n: "x"}) } addClass($operationdata.n)',
    ],
    [
      'another type in a later round',
      'setOperationData({a: 1, b: 1}) for (i in [1, 2, 3]) { addClass($operationdata.a) setOperationData({a: $operationdata.b}) setOperationData({b: "x"}) }',
    ],
    [
      'a field that is written later',
      'setOperationData({card: {title: "x"}}) setData({"$operationdata.card.year": 1999}) log($operationdata.card.year)',
    ],
    [
      'set in an earlier round of the loop',
      'for (i in [1, 2]) { if (@@i == 2) { addClass($operationdata.n) } setOperationData({n: "x"}) }',
    ],
    ['unknown data', 'setOperationData($globaldata.all) log($operationdata.anything)'],
    ['a global', 'addGlobalsToOperation(["score"]) log($operationdata.score)'],
    ['code of the host', 'customFunction("window.f") log($operationdata.score)'],
  ])('%s', async (_what, operations) => {
    expect(await inBlock(operations)).toEqual([]);
  });

  test.each([
    ['one path', 'if ($globaldata.a == 1) { setOperationData({n: "x"}) }'],
    ['a loop that may not run', 'for (i in $globaldata.list) { setOperationData({n: "x"}) }'],
  ])('only set on %s', async (_what, before) => {
    expect(await inBlock(`${before} addClass($operationdata.n)`)).toEqual([
      "warning n: '$operationdata.n' can have no value here: it is only set in an 'if' or 'for' before this",
    ]);
  });

  test('the items of a list', async () => {
    const list = 'setOperationData({arrayData: [{name: "a", n: 1}, {name: "b"}]})';
    expect(
      await inBlock(
        `${list} sortArray("name") filterArray("n", 1) for (i in $operationdata.filteredArray) { log(@@i.nme) }`
      )
    ).toEqual(["warning nme: There is no field 'nme' in this value. Did you mean: name?"]);
    expect(await inBlock(`${list} findInArray("nme", "a")`)).toEqual([
      'warning "nme": The items have no field \'nme\'. Did you mean: name?',
    ]);
  });

  test('a list of elements has only its elements and a length', async () => {
    expect(
      await inBlock(
        'log($operationdata.selectedElement.length) log($operationdata.selectedElement.offsetWidth)'
      )
    ).toEqual([
      "warning offsetWidth: There is no field 'offsetWidth' in this value (it has: length)",
    ]);
  });

  test('a value of the wrong type', async () => {
    expect(await inBlock('setOperationData({n: 5}) addClass($operationdata.n)')).toEqual([
      "warning $operationdata.n: Parameter 'className' of 'addClass' expects string; got 5",
    ]);
  });

  test('a field that the result of an operation does not have', async () => {
    expect(
      await inBlock('getElementDimensions() setElementText($operationdata.dimensions.widht)')
    ).toEqual(["warning widht: There is no field 'widht' in this value. Did you mean: width?"]);
  });

  test('a for over a number', async () => {
    expect(
      await inBlock('getScrollPosition() for (i in $operationdata.scrollX) { log(@@i) }')
    ).toEqual(["warning $operationdata.scrollX: A 'for' goes through a list; this is number"]);
  });

  test('the branch that a break ends does not count', async () => {
    expect(
      await inBlock(
        'for (i in [1, 2]) { if (@@i == 1) { setOperationData({n: 1}) break } else { setOperationData({n: "x"}) } addClass($operationdata.n) }'
      )
    ).toEqual([]);
    expect(
      await inBlock(
        'for (i in [1, 2]) { if (@@i == 1) { setOperationData({n: "x"}) break } else { setOperationData({n: 1}) } addClass($operationdata.n) }'
      )
    ).toEqual([
      "warning $operationdata.n: Parameter 'className' of 'addClass' expects string; got 1",
    ]);
  });
});

describe('a name that nothing sets', () => {
  test('in a block of an event', async () => {
    expect(await inBlock('getElementDimensions() log($operationdata.dimensons)')).toEqual([
      "warning dimensons: '$operationdata.dimensons' has no value here: no operation before it in this block sets it. Did you mean: dimensions?",
    ]);
  });

  test('that was erased', async () => {
    expect(
      await inBlock('setOperationData({n: 1}) clearOperationData(["n"]) log($operationdata.n)')
    ).toEqual([
      "warning n: '$operationdata.n' has no value here: it was erased by operation 'clearOperationData'",
    ]);
  });

  test('in the condition of an if', async () => {
    expect(await inBlock('if ($operationdata.ready == true) { addClass("x") }')).toHaveLength(1);
  });

  test('in an action: at the call, when the caller does not set it', async () => {
    const actions = `action show() [ log($operationdata.score) ]
action outer() [ show() ]
action gives() [ setOperationData({score: 1}) show() ]
`;
    expect(await findings(actions + timeline('at 0s..1s gives()'))).toEqual([]);
    expect(
      await findings(actions + timeline('at 0s..1s [ setOperationData({score: 2}) outer() ] [ ]'))
    ).toEqual([]);
    expect(await findings(actions + timeline('at 0s..1s outer()'))).toEqual([
      "warning outer: Action 'outer' reads '$operationdata.score', which has no value here",
    ]);
  });

  test('an operation that needs it as well: one error', async () => {
    expect(
      await findings(
        `action paint() [ log($operationdata.selectedElement) addClass("x") ]\n${timeline('at 0s..1s paint()')}`
      )
    ).toEqual([expect.stringMatching(/^error paint: Action 'paint' requires 'selectedElement'/)]);
  });

  test('a parameter and the arguments of an event are always there', async () => {
    expect(
      await findings(
        `action f(name) [ selectElement("#a") log($operationdata.name) ]
on event "x" action g() [ log($operationdata.eventArgs) ]
${timeline('at 0s..1s f("a")')}`
      )
    ).toEqual([]);
  });
});

describe('$scope', () => {
  test('the index of a loop is a number', async () => {
    expect(await inBlock('for (i in [1, 2]) { addClass(@@loopIndex) }')).toEqual([
      "warning @@loopIndex: Parameter 'className' of 'addClass' expects string; got a value of type number",
    ]);
  });

  test('a name that looks like one of Eligius', async () => {
    expect(await inBlock('log($scope.loopIndx) log($scope.mine)')).toEqual([
      "warning loopIndx: Nothing sets '$scope.loopIndx'. Did you mean: loopIndex?",
    ]);
  });

  test.each([
    ['"$scop.a"', 'error', 'is not recognised'],
    ['"$scope.action"', 'error', 'belongs to the run context'],
    ['"$scope.loopIndex"', 'warning', 'which the engine uses'],
  ])('setData writes %s', async (target, severity, why) => {
    const [finding, ...others] = await inBlock(`setData({${target}: 1})`);
    expect(others).toEqual([]);
    expect(finding).toMatch(new RegExp(`^${severity} ${target.replace(/\$/g, '\\$')}: .*${why}`));
  });

  test('setData writes what it can', async () => {
    expect(
      await inBlock('setData({"$scope.variables.a": 1, "$globaldata.b": 2, "$scope.newIndex": 3})')
    ).toEqual([]);
    expect(await inBlock('setData({"$operationdata.card.title": 1})')).toHaveLength(1);
  });
});

describe('where an operation works', () => {
  test('a tween in the start block of an event', async () => {
    expect(await inBlock('tween({x: 1})')).toEqual([]);
  });

  test.each([
    ['an action', `action f() [ selectElement("#a") tween({x: 1}) ]\n${timeline('at 0s..1s f()')}`],
    [
      'an init block',
      `init [ selectElement("#a") tween({x: 1}) ]\n${timeline('at 0s..1s [ ] [ ]')}`,
    ],
    ['an end block', timeline('at 0s..1s [ ] [ selectElement("#a") tween({x: 1}) ]')],
  ])('not in %s', async (_where, source) => {
    expect(await findings(source)).toEqual([expect.stringMatching(/^error tween: 'tween' /)]);
  });

  test('a tween needs a side', async () => {
    expect(await inBlock('tween(null, null)')).toEqual([
      "error tween: 'tween' needs 'from', 'to' or both, and gets neither",
    ]);
    expect(await inBlock('setOperationData({to: {x: 1}}) tween(null, null)')).toEqual([]);
  });
});
