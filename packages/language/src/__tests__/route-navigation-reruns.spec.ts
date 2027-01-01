/**
 * `route-navigation-reruns` (spec 061 phase 2, FR-029, SC-013): a warning on
 * every `navigateToRoute` the engine runs on its own, on each seek and deep
 * link. The parity block holds the walk to Eligius' own (`eligius/lint` W331).
 */
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import * as path from 'node:path';
import { fileURLToPath } from 'node:url';
import { Effect } from 'effect';
import { lintConfiguration } from 'eligius/lint';
import { afterEach, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import type { Diagnostic } from 'vscode-languageserver';
import { locateConfigPath } from '../compiler/eligian-map.js';
import { compileWithMap } from '../compiler/index.js';
import { checkFiles } from '../compiler/pipeline/check.js';
import {
  createTestContext,
  createTestContextWithMockFS,
  DiagnosticSeverity,
  setupCSSRegistry,
  setupDocuments,
  type TestContext,
} from './test-helpers.js';

const CODE = 'route-navigation-reruns';
const CSS = '.on {} #stage {} #x {}';
const CALL = 'navigateToRoute("a")';
// Checking and compiling from disk is slow under the full suite's load
const FILE_TIMEOUT = 30_000;

const EVENT = 'at 0s..2s [ selectElement("#x") ] []';

/** `prelude`, then one timeline with the routes `a` and `b` and `body`. */
const program = (body: string, prelude = ''): string => `styles "./s.css"
${prelude}
timeline "Main" in "#stage" using raf {
  route "a" at 0s
  route "b" at 2s
  ${body}
}
`;

const GO = `action go() [\n  ${CALL}\n]`;
const onEvent = (event: string, name: string, body: string): string =>
  `on event ${event} action ${name}() [\n  ${body}\n]`;
const ENDABLE = `endable action fade() [\n  selectElement("#x")\n] [\n  ${CALL}\n]`;

const NOOP = 'action go2() [ selectElement("#x") ]';
const STAGGERED = `endable action show(sel) [\n  selectElement(sel)\n] [\n  ${CALL}\n]`;

/** One navigation the engine runs on its own in each. */
const POSITIVE: [name: string, source: string][] = [
  ["a timeline event's start block", program(`at 0s..2s [\n  ${CALL}\n] []`)],
  ["a timeline event's end block", program(`at 0s..2s [ selectElement("#x") ] [\n  ${CALL}\n]`)],
  ['an open event', program(`at 0s.. [\n  ${CALL}\n]\n${EVENT}`)],
  ['on enter', program(`on enter [\n  ${CALL}\n]\n${EVENT}`)],
  ['on leave', program(`on leave [\n  ${CALL}\n]\n${EVENT}`)],
  ['the init start block', program(EVENT, `init [\n  ${CALL}\n] [\n  selectElement("#x")\n]`)],
  ['the init end block', program(EVENT, `init [\n  selectElement("#x")\n] [\n  ${CALL}\n]`)],
  ...[
    'timeline-time',
    'timeline-route-change',
    'timeline-current-timeline-change',
    'timeline-firstframe',
  ].map((event): [string, string] => [
    `an event action on ${event}`,
    program(EVENT, onEvent(`"${event}"`, 'handler', CALL)),
  ]),
  ['an action a timeline event calls', program('at 0s..2s go()', GO)],
  [
    'an action a timeline event calls in an if',
    program('at 0s..2s [ if (1 < 2) { go() } ] []', GO),
  ],
  [
    'an action an action called from on enter calls',
    program(`on enter [ outer() ]\n${EVENT}`, `action outer() [ go() ]\n${GO}`),
  ],
  [
    'an event action on an event a timeline event broadcasts',
    program(
      'at 0s..2s [ broadcastEvent([], "my-event") ] []',
      onEvent('"my-event"', 'handler', CALL)
    ),
  ],
  [
    'an event action at the end of a chain of broadcasts',
    program(
      'at 0s..2s [ broadcastEvent([], "first") ] []',
      `${onEvent('"first"', 'one', 'broadcastEvent([], "second")')}\n${onEvent('"second"', 'two', CALL)}`
    ),
  ],
  [
    'an event action on a topic that is broadcast',
    program(
      'at 0s..2s [ broadcastEvent([], "e", "t") ] []',
      onEvent('"e" topic "t"', 'handler', CALL)
    ),
  ],
  [
    'the end block of an endable action an end block calls',
    program('at 0s..2s [ selectElement("#x") ] [ fade() ]', ENDABLE),
  ],
  ['the end block of an endable action an event runs', program('at 0s..2s fade()', ENDABLE)],
  ['an action an end block calls', program('at 0s..2s [ selectElement("#x") ] [ go() ]', GO)],
  [
    'an action requested by name and started',
    program('at 0s..2s [ requestAction("go") startAction() ] []', GO),
  ],
  [
    'an endable action requested by name and ended',
    program('at 0s..2s [ requestAction("fade") endAction() ] []', ENDABLE),
  ],
  // The walk sees the names the compiler folds
  [
    'an action requested by a constant expression and started',
    program('at 0s..2s [ requestAction(@name) startAction() ] []', `const name = "g" + "o"\n${GO}`),
  ],
  [
    'an event action on an event broadcast by a constant expression',
    program(
      'at 0s..2s [ broadcastEvent([], @evt) ] []',
      `const evt = "timeline-" + "complete"\n${onEvent('"timeline-complete"', 'handler', CALL)}`
    ),
  ],
  [
    'an event action on an event broadcast by a concatenation of literals',
    program(
      'at 0s..2s [ broadcastEvent([], "timeline-" + "complete") ] []',
      onEvent('"timeline-complete"', 'handler', CALL)
    ),
  ],
  [
    'an event action on a topic that a constant expression names',
    program(
      'at 0s..2s [ broadcastEvent([], "e", @topic) ] []',
      `const part = "t"\nconst topic = @part + 1\n${onEvent('"e" topic "t1"', 'handler', CALL)}`
    ),
  ],
  ['a sequence item', program(`sequence { for 1s [\n  ${CALL}\n] go2() for 2s }`, NOOP)],
  ['a sequence prelude', program(`sequence each [\n  ${CALL}\n] { go2() for 2s }`, NOOP)],
  [
    'a sequence postlude',
    program(`sequence each [ go2() ] then [\n  ${CALL}\n] { go2() for 2s }`, NOOP),
  ],
  ['an endable action a sequence runs', program('sequence { fade() for 2s }', ENDABLE)],
  [
    'an endable action a stagger runs',
    program('stagger 1s ["#x", "#stage"] with show() for 1s', STAGGERED),
  ],
  [
    'a stagger end block',
    program(`stagger 1s ["#x"] for 2s [ selectElement(@@item) ] [\n  ${CALL}\n]`),
  ],
];

/** Navigations only the user, or the natural end of playback, starts. */
const NEGATIVE: [name: string, source: string][] = [
  ['the verb in on enter', program(`on enter [ on click "#x" navigate to route "a" ]\n${EVENT}`)],
  ['an action a click runs', program(`on enter [ on click "#x" run go() ]\n${EVENT}`, GO)],
  [
    'an event action on timeline-complete',
    program(EVENT, onEvent('"timeline-complete"', 'handler', CALL)),
  ],
  ['an action nothing calls', program(EVENT, GO)],
  [
    // An engine event: a custom name nothing broadcasts is an error (unknown_event_name)
    'an event action on an event nothing broadcasts',
    program(EVENT, onEvent('"timeline-pause"', 'handler', CALL)),
  ],
  [
    'an event action on an event only a click broadcasts',
    program(
      `on enter [ on click "#x" run send() ]\n${EVENT}`,
      `action send() [ broadcastEvent([], "my-event") ]\n${onEvent('"my-event"', 'handler', CALL)}`
    ),
  ],
  [
    'an event action on a topic when the broadcast has none',
    program('at 0s..2s [ broadcastEvent([], "e") ] []', onEvent('"e" topic "t"', 'handler', CALL)),
  ],
  [
    'an event action on another topic than the constant expression names',
    program(
      'at 0s..2s [ broadcastEvent([], "e", "t" + 2) ] []',
      onEvent('"e" topic "t"', 'handler', CALL)
    ),
  ],
  [
    'the end block of an endable action a start block calls',
    program('at 0s..2s [ fade() ] []', ENDABLE),
  ],
  [
    'an action requested by name but replaced by another call',
    program('at 0s..2s [ requestAction("go") go2() ] []', `${GO}\n${NOOP}`),
  ],
];

/** The 1-based line of the only `navigateToRoute("a")` in `source`. */
function callLine(source: string): number {
  const lines = source.split('\n').flatMap((line, i) => (line.includes(CALL) ? [i + 1] : []));
  expect(lines).toHaveLength(1);
  return lines[0];
}

const codeOf = (d: Diagnostic): unknown =>
  d.code ?? (d.data as { code?: string } | undefined)?.code;
const errorsIn = (diagnostics: readonly Diagnostic[]): string[] =>
  diagnostics.filter(d => d.severity === DiagnosticSeverity.Error).map(d => String(d.message));

const LIBRARY = `library lib\n${GO}\n`;
const IMPORTING = program('at 0s..2s go()', 'import { go } from "./lib.eligian"');

describe('route-navigation-reruns', () => {
  let ctx: TestContext;

  beforeAll(() => {
    ctx = createTestContext();
  });

  beforeEach(() => {
    setupCSSRegistry(ctx, 'file:///s.css', { classes: ['on'], ids: ['stage', 'x'] });
  });

  /** The re-run warnings of a program that parses and has no error. */
  async function reruns(source: string): Promise<Diagnostic[]> {
    const { document, diagnostics } = await ctx.parseAndValidate(source);
    expect(document.parseResult.parserErrors.map(e => e.message)).toEqual([]);
    expect(errorsIn(diagnostics)).toEqual([]);
    return diagnostics.filter(d => codeOf(d) === CODE);
  }

  it.each(POSITIVE)('warns on the call in %s', async (_name, source) => {
    const warnings = await reruns(source);

    expect(warnings).toHaveLength(1);
    expect(warnings[0].severity).toBe(DiagnosticSeverity.Warning);
    expect(warnings[0].range.start.line + 1).toBe(callLine(source));
  });

  it.each(NEGATIVE)('does not warn on %s', async (_name, source) => {
    expect(await reruns(source)).toEqual([]);
  });

  it('two paths, one warning', async () => {
    const warnings = await reruns(program('on enter [ go() ]\nat 0s..2s go()', GO));

    expect(warnings).toHaveLength(1);
  });

  it('a handler of a message that the program broadcasts itself (F150)', async () => {
    const handler = `message vote(answer: string)\non message vote action got(answer) [ ${CALL} ]`;
    const own = program('at 0s..2s [ broadcastEvent(["x"], "message", "vote") ] []', handler);

    expect(await reruns(`channel "room"\n${own}`)).toHaveLength(1);
  });

  it('says where the call is and where to navigate from', async () => {
    const [warning] = await reruns(program(EVENT, onEvent('"timeline-time"', 'handler', CALL)));

    expect(warning.message).toBe(
      'navigateToRoute in an event action on timeline-time runs again on every seek and deep link and overrides where the user navigated. Navigate from a click (on click "<sel>" navigate to route "<name>") or from an event action on timeline-complete.'
    );
  });

  it('actions that call each other are walked once', async () => {
    const source = program(
      'at 0s..2s [ broadcastEvent([], "ping") ] []',
      `${onEvent('"ping"', 'ping', 'broadcastEvent([], "pong")')}\n${onEvent('"pong"', 'pong', `broadcastEvent([], "ping")\n  ${CALL}`)}`
    );

    expect(await reruns(source)).toHaveLength(1);
  });

  it('library call reported in the library', async () => {
    const mock = createTestContextWithMockFS();
    const docs = await setupDocuments(mock, [
      { uri: 'file:///reruns/lib.eligian', content: LIBRARY },
      // Without the stylesheet, which the mock file system does not have
      { uri: 'file:///reruns/main.eligian', content: IMPORTING.replace('styles "./s.css"', '') },
    ]);
    const warningsOf = (file: string): Diagnostic[] =>
      (docs.get(`file:///reruns/${file}`)!.diagnostics ?? []).filter(d => codeOf(d) === CODE);

    expect(warningsOf('main.eligian')).toEqual([]);
    const warnings = warningsOf('lib.eligian');
    expect(warnings).toHaveLength(1);
    expect(warnings[0].severity).toBe(DiagnosticSeverity.Warning);
    expect(warnings[0].range.start.line + 1).toBe(callLine(LIBRARY));
    expect(warnings[0].message).toContain('main.eligian');
  });

  it('the navigateToRoute card probe has no route warning (A-7)', async () => {
    const card = readFileSync(
      fileURLToPath(
        new URL(
          '../../../cli/src/mcp/knowledge/curriculum/operations/navigateToRoute.md',
          import.meta.url
        )
      ),
      'utf8'
    ).replace(/\r\n/g, '\n');
    // The fences of generate-knowledge.ts: PROBE_OPEN, FENCE_CLOSE
    const probes = [...card.matchAll(/^```eligian probe\s*?\n([\s\S]*?)^```\s*?$/gm)];
    expect(probes).toHaveLength(1);
    const probe = probes[0][1];
    expect(probe).toContain('navigateToRoute(');
    expect(probe).toContain('route "appendix"');

    const { document, diagnostics } = await ctx.parseAndValidate(probe);

    expect(document.parseResult.parserErrors).toEqual([]);
    expect(diagnostics.filter(d => [CODE, 'route-unknown'].includes(String(codeOf(d))))).toEqual(
      []
    );
  });
});

describe('parity with eligius/lint W331', () => {
  let dir: string;

  beforeEach(() => {
    dir = mkdtempSync(path.join(tmpdir(), 'eligian-reruns-'));
    writeFileSync(path.join(dir, 's.css'), CSS);
  });

  afterEach(() => {
    rmSync(dir, { recursive: true, force: true });
  });

  const FIXTURES: [name: string, source: string, library?: string][] = [
    ...POSITIVE,
    ...NEGATIVE,
    ['an action of a library', IMPORTING, LIBRARY],
    [
      'a private action of a library, with an alias on the way',
      program('at 0s..2s start()', 'import { outer as start } from "./lib.eligian"'),
      `library lib\naction outer() [ go() ]\nprivate ${GO}\n`,
    ],
    [
      'a library action a click runs',
      program(
        `on enter [ on click "#x" run go() ]\n${EVENT}`,
        'import { go } from "./lib.eligian"'
      ),
      LIBRARY,
    ],
    [
      'a library action that nothing calls',
      program(EVENT, 'import { go } from "./lib.eligian"'),
      LIBRARY,
    ],
  ];

  it.each(FIXTURES)(
    '%s',
    async (_name, source, library) => {
      const file = path.join(dir, 'main.eligian');
      writeFileSync(file, source);
      if (library !== undefined) writeFileSync(path.join(dir, 'lib.eligian'), library);

      const diagnostics = (await Effect.runPromise(checkFiles([file]))).flatMap(
        result => result.diagnostics
      );
      expect(diagnostics.filter(d => d.severity === 'error')).toEqual([]);
      const { config, map } = await Effect.runPromise(compileWithMap(source, { sourceUri: file }));
      const lines = lintConfiguration(config, {})
        .filter(finding => finding.code === 'W331')
        .map(finding => {
          const location = locateConfigPath(map, config, finding.path);
          return `${path.basename(location?.file ?? file)}:${location?.line}`;
        });

      expect(
        new Set(
          diagnostics.filter(d => d.code === CODE).map(d => `${path.basename(d.file)}:${d.line}`)
        )
      ).toEqual(new Set(lines));
    },
    FILE_TIMEOUT
  );
});
