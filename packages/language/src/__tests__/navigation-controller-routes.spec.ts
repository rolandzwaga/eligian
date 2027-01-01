/**
 * `navigation-controller-without-routes` (spec 061 phase 2, FR-030, SC-014): a
 * warning on `addController("NavigationController")` in a program that declares
 * no route, since the menu it renders is then empty.
 */
import * as fs from 'node:fs';
import * as os from 'node:os';
import * as path from 'node:path';
import { fileURLToPath } from 'node:url';
import { Effect } from 'effect';
import { type AstNode, AstUtils } from 'langium';
import { beforeAll, beforeEach, describe, expect, it } from 'vitest';
import type { Diagnostic } from 'vscode-languageserver';
import { checkFiles } from '../compiler/pipeline/check.js';
import { isOperationCall } from '../generated/ast.js';
import { getOperationCallName } from '../utils/operation-call-utils.js';
import {
  createTestContext,
  createTestContextWithMockFS,
  DiagnosticSeverity,
  setupCSSRegistry,
  setupDocuments,
  type TestContext,
} from './test-helpers.js';

const CODE = 'navigation-controller-without-routes';

/** The MCP server's curriculum: the overlay card with the probe, and the files it imports */
const CURRICULUM = fileURLToPath(
  new URL('../../../cli/src/mcp/knowledge/curriculum', import.meta.url)
);

/** A program with `prelude`, the timeline line `route` and `call` in its `on enter` block. */
const source = (call: string, { route = '', prelude = '' } = {}): string => `styles "./s.css"
${prelude}
timeline "Main" in "#stage" using raf {
  ${route}
  on enter [
    selectElement("#menu")
    ${call}
  ]
  at 0s..2s [ selectElement("#stage") ] []
}`;

/** The diagnostics with this code only: `addController(@c)` has an error of its own as well. */
function withoutRoutes(diagnostics: readonly Diagnostic[] = []): Diagnostic[] {
  return diagnostics.filter(
    d => (d.code ?? (d.data as { code?: string } | undefined)?.code) === CODE
  );
}

/** The range of the first argument of the `addController` call under `root`. */
function argumentRange(root: AstNode) {
  const call = AstUtils.streamAllContents(root)
    .filter(isOperationCall)
    .find(node => getOperationCallName(node) === 'addController');
  const range = call?.args[0]?.$cstNode?.range;
  if (!range) throw new Error('No addController argument in the source');
  return range;
}

describe(CODE, () => {
  let ctx: TestContext;

  beforeAll(() => {
    ctx = createTestContext();
  });

  beforeEach(() => {
    setupCSSRegistry(ctx, 'file:///styles.css', { classes: [], ids: ['stage', 'menu'] });
  });

  async function validate(code: string) {
    const { document, program, diagnostics } = await ctx.parseAndValidate(code);
    expect(document.parseResult.parserErrors).toEqual([]);
    return { program, found: withoutRoutes(diagnostics) };
  }

  it('is one warning on the controller name when the program has no routes', async () => {
    const { program, found } = await validate(source('addController("NavigationController")'));

    expect(found).toHaveLength(1);
    expect(found[0].severity).toBe(DiagnosticSeverity.Warning);
    expect(found[0].range).toEqual(argumentRange(program));
    expect(found[0].message).toContain('route "<name>" at <time>');
  });

  it.each([
    'const c = "NavigationController"',
    'const c = "Navigation" + "Controller"',
    'const part = "Navigation"\nconst c = @part + "Controller"',
  ])('is one warning on a constant that evaluates to the controller name: %s', async prelude => {
    const { program, found } = await validate(source('addController(@c)', { prelude }));

    expect(found).toHaveLength(1);
    expect(found[0].range).toEqual(argumentRange(program));
  });

  it.each([
    { call: 'addController("NavigationController")', prelude: '' },
    { call: 'addController(@c)', prelude: 'const c = "NavigationController"' },
  ])('is not reported for $call when the program declares a route', async ({ call, prelude }) => {
    const { found } = await validate(source(call, { prelude, route: 'route "intro" at 0s' }));

    expect(found).toEqual([]);
  });

  it('is not reported for another controller', async () => {
    const { found } = await validate(source('addController("LabelController", "title")'));

    expect(found).toEqual([]);
  });

  it('is not reported in a library, also when a program without routes imports it', async () => {
    const libraryUri = 'file:///navigation-controller/lib.eligian';
    const documents = await setupDocuments(createTestContextWithMockFS(), [
      {
        uri: libraryUri,
        content: `library lib
action menu() [
  selectElement("#menu")
  addController("NavigationController")
]`,
      },
      {
        uri: 'file:///navigation-controller/main.eligian',
        content: `import { menu } from "./lib.eligian"
${source('menu()').replace('styles "./s.css"\n', '')}`,
      },
    ]);

    for (const document of documents.values()) {
      expect(document.parseResult.parserErrors).toEqual([]);
      expect(document.diagnostics).toBeDefined();
      expect(withoutRoutes(document.diagnostics)).toEqual([]);
    }
  });

  // FR-020: read from the card itself, checked next to a copy of the probe assets
  it('the NavigationController probe has no warning', async () => {
    const card = fs.readFileSync(
      path.join(CURRICULUM, 'controllers', 'NavigationController.md'),
      'utf8'
    );
    const probe = /^```eligian probe\r?\n([\s\S]*?)^```/m.exec(card)?.[1];
    if (probe === undefined) throw new Error('NavigationController.md has no probe');
    expect(probe).toContain('label key "menu.chapter3"');

    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'eligian-navigation-controller-'));
    try {
      fs.cpSync(path.join(CURRICULUM, 'probe-assets'), dir, { recursive: true });
      const file = path.join(dir, 'probe.eligian');
      fs.writeFileSync(file, probe);

      const [{ diagnostics }] = await Effect.runPromise(checkFiles([file]));

      expect(diagnostics).toEqual([]);
    } finally {
      fs.rmSync(dir, { recursive: true, force: true });
    }
  });
});
