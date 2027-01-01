/**
 * What a library action takes from the program that uses it: the timeline it navigates to, and the
 * function of the host module that it calls. Both are checked by that program, at its import.
 */
import { beforeAll, describe, expect, it } from 'vitest';
import { messageText } from '../utils/diagnostic-message.js';
import { createTestContextWithMockFS, setupDocuments, type TestContext } from './test-helpers.js';

const CODES = ['unknown_navigate_target', 'unknown_host_function'];

describe('what library actions take from the program', () => {
  let ctx: TestContext;
  let counter = 0;
  beforeAll(() => {
    ctx = createTestContextWithMockFS();
  });

  /** The findings of a library with these actions, and of a program that imports `go` */
  const findings = async (actions: string, extensions = '') => {
    const dir = `file:///library-navigate-${counter++}`;
    const documents = await setupDocuments(ctx, [
      { uri: `${dir}/lib.eligian`, content: `library lib\n${actions}` },
      {
        uri: `${dir}/main.eligian`,
        content: `import { go } from "./lib.eligian"\n${extensions}
timeline "Hub" in "div" using raf { at 0s..1s go() }`,
      },
    ]);
    return ['lib', 'main'].map(name =>
      (documents.get(`${dir}/${name}.eligian`)?.diagnostics ?? [])
        .filter(d => CODES.includes((d.data as { code?: string } | undefined)?.code ?? ''))
        .map(d => `${d.range.start.line}: ${messageText(d.message)}`)
    );
  };

  it('a timeline that the program has', async () => {
    expect(await findings('action go() [ on click "#a" navigate "Hub" ]')).toEqual([[], []]);
  });

  it('a timeline that it does not have, once, also through another action', async () => {
    const actions = `action go() [ on click "#a" navigate "Gone" on click "#b" navigate "Gone" deep() ]
private action deep() [ on click "#a" navigate "Lost" ]`;
    expect(await findings(actions)).toEqual([
      [],
      [
        "0: Unknown navigate target: 'Gone' in action 'go' (./lib.eligian). No timeline with this name exists. Available timelines: 'Hub'.",
        "0: Unknown navigate target: 'Lost' in action 'deep' (./lib.eligian). No timeline with this name exists. Available timelines: 'Hub'.",
      ],
    ]);
  });

  it('a function that the program declares', async () => {
    const extensions = 'extensions "./host.ts" { function fmt }';
    expect(await findings('action go() [ customFunction("fmt") ]', extensions)).toEqual([[], []]);
  });

  it('a function that it does not declare', async () => {
    const extensions = 'extensions "./host.ts" { function other }';
    expect(await findings('action go() [ customFunction("fmt") ]', extensions)).toEqual([
      [],
      [
        "0: Unknown function 'fmt' in action 'go' (./lib.eligian): the extensions import declares 'other'.",
      ],
    ]);
  });
});
