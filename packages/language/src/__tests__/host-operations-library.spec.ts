/**
 * Host operations in library actions: a library declares none, so the calls are
 * checked by the programs that reach them, at the import entry.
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

const library = (call: string) =>
  `library lib\n\naction show(label: string) [\n  track(label)\n]\n\nprivate action track(label: string) [\n  selectElement("div")\n  ${call}\n]\n`;

const program = (extensions: string) =>
  `import { show } from "./lib.eligian"\n${extensions}\ntimeline "t" in "div" using raf {\n  at 0s..1s [\n    show("a")\n  ]\n}\n`;

const DECLARED = 'extensions "./host.ts" { operation trackEvent(name: string, value?: number) }';

describe('host operations in library actions', () => {
  let ctx: TestContext;
  let counter = 0;

  beforeAll(() => {
    ctx = createTestContextWithMockFS();
  });

  /** A program and its library in a directory of their own (the workspace is shared). */
  const load = async (call: string, extensions = '') => {
    counter += 1;
    const dir = `file:///host-operations-lib-${counter}`;
    const documents = await setupDocuments(ctx, [
      { uri: `${dir}/lib.eligian`, content: library(call) },
      { uri: `${dir}/main.eligian`, content: program(extensions) },
    ]);
    const main = documents.get(`${dir}/main.eligian`)!;
    return { lib: found(documents.get(`${dir}/lib.eligian`)!), main: found(main), program: main };
  };

  /** The diagnostics that a call causes: `severity`, the source text and the message. */
  const found = (document: LangiumDocument) =>
    (document.diagnostics ?? [])
      .filter(d => /operation|trackEvent/i.test(messageText(d.message)))
      .map(d => ({
        severity: d.severity,
        at: document.textDocument.getText(d.range),
        message: messageText(d.message),
      }));

  it('declared by the program: clean, in the library too, and compiled', async () => {
    const { lib, main, program: document } = await load('trackEvent(label, 5)', DECLARED);
    expect(lib).toEqual([]);
    expect(main).toEqual([]);

    const ir = await Effect.runPromise(transformAST(document.parseResult.value as Program));
    const json = JSON.stringify(ir.config.actions);
    expect(json).toContain('"systemName":"trackEvent"');
    expect(json).toContain('"value":5');
  });

  it('not declared: at the import entry, with the declaration to add', async () => {
    const { lib, main } = await load('trackEvent("a")');
    expect(lib).toEqual([]);
    expect(main).toHaveLength(1);
    expect(main[0].severity).toBe(DiagnosticSeverity.Error);
    expect(main[0].at).toBe('show');
    expect(main[0].message).toContain("Unknown operation 'trackEvent' in action 'track'");
    expect(main[0].message).toContain('operation trackEvent(…)');
  });

  it('suggests a declared operation', async () => {
    const { main } = await load('trackEvnt("a")', DECLARED);
    expect(main[0].message).toContain('Did you mean: trackEvent');
  });

  it.each([
    ['too few arguments', 'trackEvent()'],
    ['too many arguments', 'trackEvent("a", 1, 2)'],
    ['a wrong type', 'trackEvent(5)'],
  ])('%s: at the import entry', async (_, call) => {
    const { main } = await load(call, DECLARED);
    expect(main).toHaveLength(1);
    expect(main[0].at).toBe('show');
    expect(main[0].message).toContain("trackEvent(…) in action 'track' (./lib.eligian): ");
  });

  it('a name close to an Eligius operation is a warning in the library', async () => {
    const { lib, main } = await load('adClass("a")');
    expect(lib).toEqual([
      expect.objectContaining({
        severity: DiagnosticSeverity.Warning,
        message: expect.stringContaining('addClass'),
      }),
    ]);
    expect(main[0].severity).toBe(DiagnosticSeverity.Error);
  });

  it('run of an unknown action stays an error in the library', async () => {
    const { lib } = await load('on click "#a" run trackOperation()');
    expect(lib.map(d => d.severity)).toContain(DiagnosticSeverity.Error);
  });
});
