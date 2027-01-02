/** `on event` with an event of the program's own: who broadcasts it may be in several places. */
import { URI } from 'langium';
import { beforeAll, describe, expect, it } from 'vitest';
import { createTestContext, DiagnosticSeverity, type TestContext } from './test-helpers.js';

const program = (rest: string) => `${rest}
on event "my-done" action done() [ log("done") ]
timeline "t" in "main" using raf { at 0s..2s [ log("a") ] }`;

describe('the broadcast of a custom event', () => {
  let ctx: TestContext;
  beforeAll(async () => {
    ctx = createTestContext();
    const { LangiumDocumentFactory, LangiumDocuments, DocumentBuilder } =
      ctx.services.shared.workspace;
    const library = LangiumDocumentFactory.fromString(
      `library shouting
private action whisper() [ broadcastEvent([], "my-done") ]
action shout() [ whisper() ]
action other() [ log("x") ]`,
      URI.parse('file:///shouting.eligian')
    );
    LangiumDocuments.addDocument(library);
    await DocumentBuilder.build([library]);
  });

  const { Error: ERROR, Warning: WARNING } = DiagnosticSeverity;
  it.each([
    ['a literal', 'action p() [ broadcastEvent([], "my-done") ]', undefined],
    ['a constant', 'const ev = "my-" + "done"\naction p() [ broadcastEvent([], @ev) ]', undefined],
    ['a library action', 'import { shout } from "./shouting.eligian"', undefined],
    ['nothing', '', ERROR],
    ['another event', 'action p() [ broadcastEvent([], "my-end") ]', ERROR],
    ['a library action that is not used', 'import { other } from "./shouting.eligian"', ERROR],
    ['a name from a parameter', 'action p(ev: string) [ broadcastEvent([], ev) ]', WARNING],
    ['a host module that cannot be read', 'extensions "./host.ts" { operation say() }', undefined],
  ])('%s', async (_name, rest, severity) => {
    const { LangiumDocumentFactory, DocumentBuilder } = ctx.services.shared.workspace;
    const document = LangiumDocumentFactory.fromString(
      program(rest),
      URI.parse('file:///main.eligian')
    );
    await DocumentBuilder.build([document], { validation: true });
    const diagnostics = document.diagnostics ?? [];
    expect(diagnostics.filter(({ code }) => code === 'syntax-error')).toEqual([]);
    const found = diagnostics.filter(({ code }) => code === 'unknown_event_name');
    expect(found.map(d => d.severity)).toEqual(severity === undefined ? [] : [severity]);
  });
});
