/**
 * LANGUAGE_SPEC.md: every `eligian` block with a timeline parses, and what the event and
 * controller sections count is what the installed Eligius has.
 */
import { beforeAll, describe, expect, it } from 'vitest';
import { CONTROLLERS } from '../completion/metadata/controllers.generated.js';
import { TIMELINE_EVENTS } from '../completion/metadata/timeline-events.generated.js';
import { eligianBlocks, fencesOf, isProgram, SPEC, sectionOf } from './language-spec.js';
import { createTestContext, type TestContext } from './test-helpers.js';

const PROGRAMS = eligianBlocks(SPEC)
  .filter(isProgram)
  .map(block => [SPEC.slice(0, SPEC.indexOf(block)).split('\n').length, block] as const);

describe('the programs', () => {
  let ctx: TestContext;

  beforeAll(() => {
    ctx = createTestContext();
  });

  it.each(PROGRAMS)('at line %i parses', async (_line, program) => {
    const { parseResult } = await ctx.parse(program);
    expect(parseResult.lexerErrors.map(e => e.message)).toEqual([]);
    expect(parseResult.parserErrors.map(e => e.message)).toEqual([]);
  });
});

describe('the events (§5.10)', () => {
  const section = sectionOf(SPEC, '### 5.10');

  it('are all of the installed Eligius, and no others', () => {
    const list = fencesOf(section).find(({ lang }) => lang === '')!.body;
    const listed = list
      // The headings of the groups, and the arguments
      .replace(/^\S.*:$/gm, '')
      .replace(/\([^)]*\)/g, '')
      .split(/[\s,]+/)
      .filter(Boolean);
    expect(listed.sort()).toEqual(TIMELINE_EVENTS.map(({ name }) => name).sort());
  });
});

it('names only controllers that Eligius has (§5.12)', () => {
  const names = sectionOf(SPEC, '### 5.12').match(/\b[A-Z]\w+Controller\b/g)!;
  const known = new Set(CONTROLLERS.map(({ name }) => name));
  expect(names.filter(name => !known.has(name))).toEqual([]);
});
