import { beforeAll, describe, expect, test } from 'vitest';
import { UNKNOWN_SCOPE_NAME_CODE } from '../validators/expression-validator.js';
import { createTestContext, DiagnosticSeverity, type TestContext } from './test-helpers.js';

describe('@@names that nothing sets', () => {
  let ctx: TestContext;
  beforeAll(() => {
    ctx = createTestContext();
  });

  const findings = async (body: string, event = 'at 0s..1s f()') =>
    (
      await ctx.parseAndValidate(`action f() [ ${body} ]
action show(id: string, text: string) [ selectElement(id) setElementContent(text) ]
timeline "t" in "#app" using raf { ${event} }`)
    ).diagnostics.filter(d => d.data?.code === UNKNOWN_SCOPE_NAME_CODE);

  test('a name that is no loop variable is a warning that says which name is there', async () => {
    const [finding, ...more] = await findings('for (id in ["#a"]) { selectElement(@@item) }');
    expect(more).toEqual([]);
    expect(finding.severity).toBe(DiagnosticSeverity.Warning);
    expect(finding.message).toContain("'@@item'");
    expect(finding.message).toContain("'@@id'");
  });

  test('outside its loop, and in the collection of the loop itself', async () => {
    expect(await findings('for (id in ["#a"]) { log(@@id) } log(@@id)')).toHaveLength(1);
    expect(await findings('for (id in @@id) { log(@@id) }')).toHaveLength(1);
  });

  test('loop variables, also of an outer loop, and names of the engine are fine', async () => {
    expect(
      await findings(
        'for (a in ["x"]) { for (b in ["y"]) { log(@@a) log(@@b) log(@@currentItem) log(@@loopIndex) } } log(@@currentIndex)'
      )
    ).toEqual([]);
  });

  test('@@item in both forms of a stagger', async () => {
    expect(
      await findings(
        'log("x")',
        `stagger 1s ["#a"] for 1s [ selectElement(@@item) ] [ selectElement(@@item) ]
         stagger 1s ["#a"] with show(@@item) for 1s`
      )
    ).toEqual([]);
  });
});
