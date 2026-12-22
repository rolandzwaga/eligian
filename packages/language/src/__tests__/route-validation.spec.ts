/**
 * Route validation (spec 061 phase 1, SC-007, SC-019 language half): names,
 * locale keys, times out of range, shared positions, one mistake one
 * diagnostic, and the home route.
 */
import { fileURLToPath } from 'node:url';
import { Effect } from 'effect';
import type { LangiumDocument } from 'langium';
import { beforeAll, beforeEach, describe, expect, it } from 'vitest';
import type { CodeAction, Diagnostic } from 'vscode-languageserver';
import { compile } from '../compiler/index.js';
import type { Program } from '../generated/ast.js';
import { isDiagnosticCode } from '../validators/codes.js';
import {
  createTestContext,
  getErrors,
  getWarnings,
  setupCSSRegistry,
  type TestContext,
} from './test-helpers.js';

/** A program next to the routes fixture's CSS (the source is given, the file need not exist) */
const HOME_ROUTE = fileURLToPath(
  new URL('../compiler/__tests__/__fixtures__/routes/home.eligian', import.meta.url)
);
// Compiling with a source path loads the fixture's assets; slow under the full suite's load
const COMPILE_TIMEOUT = 30_000;

const codeOf = (d: Diagnostic): unknown =>
  d.code ?? (d.data as { code?: string } | undefined)?.code;

const withCode = (diagnostics: readonly Diagnostic[], code: string): Diagnostic[] =>
  diagnostics.filter(d => codeOf(d) === code);

const count = (diagnostics: readonly Diagnostic[], code: string): number =>
  withCode(diagnostics, code).length;

const EVENT = 'at 0s..1s [ selectElement("#a") ] []';

/** A timeline with one event first, then `body` (one item per line). */
const timeline = (name: string, header: string, body: readonly string[]): string =>
  `timeline "${name}" in "#a" using ${header} {\n  ${EVENT}\n${body.map(line => `  ${line}`).join('\n')}\n}\n`;

/** A raf timeline of 30s. */
const raf = (name: string, body: readonly string[]): string =>
  timeline(name, 'raf duration 30s', body);

const program = (timelines: string, prelude = ''): string =>
  `styles "./styles.css"\n${prelude}\n${timelines}`;

describe('route validation (spec 061, SC-007)', () => {
  let ctx: TestContext;

  beforeAll(() => {
    ctx = createTestContext();
  });

  beforeEach(() => {
    setupCSSRegistry(ctx, 'file:///styles.css', { classes: [], ids: ['a'] });
  });

  /** The text a diagnostic covers. */
  const textOf = (document: LangiumDocument, d: Diagnostic): string =>
    document.textDocument.getText(d.range);

  describe('valid times', () => {
    it('times, constants and labels (earlier and later) give no error', async () => {
      const { errors, warnings } = await ctx.parseAndValidate(
        program(
          [
            'timeline "Main" in "#a" using raf duration 30s {',
            '  at 0s for 2s as intro [ selectElement("#a") ] []',
            '  route "a" at 5s',
            '  route "b" at @beat',
            '  route "c" at intro.end',
            '  route "d" at outro.start',
            '  at 20s..21s as outro [ selectElement("#a") ] []',
            '  route "e" at +2s',
            '}',
          ].join('\n'),
          'const beat = 7s'
        )
      );

      expect(errors).toEqual([]);
      expect(count(warnings, 'route-home-not-at-start')).toBe(1);
    });
  });

  describe('names', () => {
    it.each(['chapter 2', '-x', 'a/b', ''])('"%s" is not a valid route name', async name => {
      const { document, diagnostics } = await ctx.parseAndValidate(
        program(raf('Main', [`route "${name}" at 0s`]))
      );

      const invalid = withCode(diagnostics, 'route-name-invalid');
      expect(invalid).toHaveLength(1);
      expect(textOf(document, invalid[0])).toBe(`"${name}"`);
    });

    it('"Chapter-2.v1_~" is a valid route name', async () => {
      const { diagnostics } = await ctx.parseAndValidate(
        program(raf('Main', ['route "Chapter-2.v1_~" at 0s']))
      );

      expect(count(diagnostics, 'route-name-invalid')).toBe(0);
    });

    it('a name used on two timelines is a duplicate on the second', async () => {
      const { document, diagnostics } = await ctx.parseAndValidate(
        program(raf('A', ['route "x" at 0s']) + raf('B', ['route "x" at 1s']))
      );

      const duplicates = withCode(diagnostics, 'route-name-duplicate');
      expect(duplicates).toHaveLength(1);
      expect(duplicates[0].message).toMatch(/"A"/);
      expect(duplicates[0].range.start.line).toBe(
        document.textDocument
          .getText()
          .split('\n')
          .findIndex(line => line.includes('at 1s'))
      );
    });
  });

  describe('range', () => {
    it.each([
      { name: 'after the duration', time: '31s', expected: 1 },
      { name: 'at the duration', time: '30s', expected: 0 },
      { name: 'before the start', time: '0s - 1s', expected: 1 },
    ])('raf duration 30s, $name → $expected', async ({ time, expected }) => {
      const { diagnostics } = await ctx.parseAndValidate(
        program(raf('Main', ['route "a" at 0s', `route "x" at ${time}`]))
      );

      expect(count(diagnostics, 'route-time-out-of-range')).toBe(expected);
    });

    it('a scroll timeline of 10s: a route at 11s is out of range', async () => {
      const { diagnostics } = await ctx.parseAndValidate(
        program(timeline('S', 'scroll "#a" duration 10s', ['route "x" at 11s']))
      );

      expect(count(diagnostics, 'route-time-out-of-range')).toBe(1);
    });

    it('a video timeline has no duration check', async () => {
      const { diagnostics } = await ctx.parseAndValidate(
        program(timeline('V', 'video from "./v.mp4"', ['route "x" at 999s']))
      );

      expect(count(diagnostics, 'route-time-out-of-range')).toBe(0);
    });

    it('an explicit duration is checked although an event does not resolve', async () => {
      const { diagnostics } = await ctx.parseAndValidate(
        program(raf('Main', ['at $scope.t for 2s [ selectElement("#a") ] []', 'route "x" at 40s']))
      );

      expect(count(diagnostics, 'route-time-out-of-range')).toBe(1);
    });

    it('no explicit duration and an unresolved event: no duration check', async () => {
      const { diagnostics } = await ctx.parseAndValidate(
        program(
          timeline('Main', 'raf', [
            'at $scope.t for 1s [ selectElement("#a") ] []',
            'route "r" at 999s',
          ])
        )
      );

      expect(count(diagnostics, 'route-time-out-of-range')).toBe(0);
    });
  });

  describe('shared positions', () => {
    it('5s and @five on one timeline: one on the second', async () => {
      const { document, diagnostics } = await ctx.parseAndValidate(
        program(raf('Main', ['route "a" at 5s', 'route "b" at @five']), 'const five = 5s')
      );

      const shared = withCode(diagnostics, 'route-position-shared');
      expect(shared).toHaveLength(1);
      expect(textOf(document, shared[0])).toBe('@five');
    });

    it('two routes at 5s on one video timeline: one', async () => {
      const { diagnostics } = await ctx.parseAndValidate(
        program(timeline('V', 'video from "./v.mp4"', ['route "a" at 5s', 'route "b" at 5s']))
      );

      expect(count(diagnostics, 'route-position-shared')).toBe(1);
    });

    it('the same times on two raf timelines: none', async () => {
      const { diagnostics } = await ctx.parseAndValidate(
        program(raf('A', ['route "a" at 5s']) + raf('B', ['route "b" at 5s']))
      );

      expect(count(diagnostics, 'route-position-shared')).toBe(0);
    });

    it('two video timelines from one source: one, naming both timelines', async () => {
      const { diagnostics } = await ctx.parseAndValidate(
        program(
          timeline('V1', 'video from "./media/intro.mp4"', ['route "a" at 5s']) +
            timeline('V2', 'video from "./media/intro.mp4"', ['route "b" at 5s'])
        )
      );

      const shared = withCode(diagnostics, 'route-position-shared');
      expect(shared).toHaveLength(1);
      expect(shared[0].message).toMatch(/V1/);
      expect(shared[0].message).toMatch(/V2/);
    });

    it('two video timelines from different sources: none', async () => {
      const { diagnostics } = await ctx.parseAndValidate(
        program(
          timeline('V1', 'video from "./media/intro.mp4"', ['route "a" at 5s']) +
            timeline('V2', 'video from "./media/outro.mp4"', ['route "b" at 5s'])
        )
      );

      expect(count(diagnostics, 'route-position-shared')).toBe(0);
    });
  });

  describe('one mistake, one diagnostic', () => {
    it('two unknown times: one route-time-unknown each, nothing else about them', async () => {
      const { diagnostics } = await ctx.parseAndValidate(
        program(raf('Main', ['route "a" at 1s / 0', 'route "b" at 1s / 0']))
      );

      expect(count(diagnostics, 'route-time-unknown')).toBe(2);
      expect(count(diagnostics, 'route-position-shared')).toBe(0);
      expect(count(diagnostics, 'route-time-out-of-range')).toBe(0);
    });

    it.each([
      {
        name: 'the end of an open range',
        body: ['at 1s.. as keep [ selectElement("#a") ] []', 'route "c" at keep.end'],
        prelude: '',
        code: 'event-label-open-end',
      },
      {
        name: 'a constant that is not a time',
        body: ['route "d" at @msg'],
        prelude: 'const msg = "hi"',
        code: 'invalid_time_constant',
      },
      {
        name: 'an edge other than start / end',
        body: ['at 0s for 2s as intro [ selectElement("#a") ] []', 'route "e" at intro.middle'],
        prelude: '',
        code: 'invalid_event_edge',
      },
    ])('$name: one $code, no route-time-unknown', async ({ body, prelude, code }) => {
      const { diagnostics } = await ctx.parseAndValidate(program(raf('Main', body), prelude));

      expect(count(diagnostics, code)).toBe(1);
      expect(count(diagnostics, 'route-time-unknown')).toBe(0);
    });

    it('an undeclared constant: its linker error, no route-time-unknown', async () => {
      const { diagnostics } = await ctx.parseAndValidate(
        program(raf('Main', ['route "f" at @nope']))
      );

      expect(count(diagnostics, 'unresolved-reference')).toBeGreaterThanOrEqual(1);
      expect(count(diagnostics, 'route-time-unknown')).toBe(0);
    });
  });

  describe('locale keys', () => {
    const LOCALES = 'languages {\n  * "en-US" "English"\n}\nlocales "./labels.json"\n';

    /** Parses `source`, registers CSS and (optionally) the labels file, then validates. */
    async function validate(
      source: string,
      labels: boolean
    ): Promise<{ document: LangiumDocument<Program>; diagnostics: Diagnostic[] }> {
      const document = await ctx.parse(source);
      const documentUri = document.uri.toString();
      ctx.services.Eligian.css.CSSRegistry.registerImports(documentUri, ['file:///styles.css']);
      if (labels) {
        const labelRegistry = ctx.services.Eligian.labels.LabelRegistry;
        labelRegistry.updateLabelsFile('file:///labels.json', [
          { id: 'menu.x', translationCount: 1, languageCodes: ['en-US'] },
        ]);
        labelRegistry.registerImports(documentUri, 'file:///labels.json');
      }
      await ctx.services.shared.workspace.DocumentBuilder.build([document], { validation: true });
      return { document, diagnostics: document.diagnostics ?? [] };
    }

    it('a key the locales have: no unknown_label_id', async () => {
      const { diagnostics } = await validate(
        LOCALES + program(raf('Main', ['route "a" at 0s label key "menu.x"'])),
        true
      );

      expect(count(diagnostics, 'unknown_label_id')).toBe(0);
      expect(count(diagnostics, 'no_labels_import')).toBe(0);
    });

    it('a key the locales lack: one unknown_label_id with a Create label entry fix', async () => {
      const { document, diagnostics } = await validate(
        LOCALES + program(raf('Main', ['route "a" at 0s label key "menu.y"'])),
        true
      );

      const unknown = withCode(diagnostics, 'unknown_label_id');
      expect(unknown).toHaveLength(1);
      expect((unknown[0].data as { labelId?: string }).labelId).toBe('menu.y');
      expect(textOf(document, unknown[0])).toBe('"menu.y"');

      const actions = (await ctx.services.Eligian.lsp.CodeActionProvider!.getCodeActions(document, {
        textDocument: { uri: document.uri.toString() },
        range: unknown[0].range,
        context: { diagnostics: [unknown[0]] },
      })) as CodeAction[] | undefined;
      expect((actions ?? []).map(action => action.title)).toContain("Create label entry 'menu.y'");
    });

    it('no locales import and no languages block: one no_labels_import', async () => {
      const { diagnostics } = await validate(
        program(raf('Main', ['route "a" at 0s label key "menu.x"'])),
        false
      );

      expect(count(diagnostics, 'no_labels_import')).toBe(1);
    });

    it('a locales file that does not exist: one no_labels_import on the key', async () => {
      const { document, diagnostics } = await validate(
        'languages {\n  * "en-US" "English"\n}\nlocales "./missing.json"\n' +
          program(raf('Main', ['route "a" at 0s label key "menu.x"'])),
        false
      );

      const missing = withCode(diagnostics, 'no_labels_import');
      expect(missing).toHaveLength(1);
      expect(textOf(document, missing[0])).toBe('"menu.x"');
    });
  });

  describe('home route', () => {
    it('the first route at 0s on the first timeline: no warning', async () => {
      const { diagnostics } = await ctx.parseAndValidate(
        program(raf('Main', ['route "a" at 0s', 'route "b" at 5s']))
      );

      expect(count(diagnostics, 'route-home-not-at-start')).toBe(0);
    });

    it('the first route at 5s: one warning on its time, no error', async () => {
      const { document } = await ctx.parseAndValidate(program(raf('Main', ['route "a" at 5s'])));

      const warnings = withCode(getWarnings(document), 'route-home-not-at-start');
      expect(warnings).toHaveLength(1);
      expect(textOf(document, warnings[0])).toBe('5s');
      expect(count(getErrors(document), 'route-home-not-at-start')).toBe(0);
    });

    it('the message names an unknown route and Back, not an empty hash (spec 061 phase 3)', async () => {
      const { document } = await ctx.parseAndValidate(program(raf('Main', ['route "a" at 5s'])));

      const [warning] = withCode(getWarnings(document), 'route-home-not-at-start');
      expect(warning.message).toContain('unknown');
      expect(warning.message).toContain('Back');
      expect(warning.message).not.toContain('empty or unknown');
    });

    it('the first route on the second timeline: one warning', async () => {
      const { diagnostics } = await ctx.parseAndValidate(
        program(raf('A', []) + raf('B', ['route "b" at 0s']))
      );

      expect(count(diagnostics, 'route-home-not-at-start')).toBe(1);
    });

    it('a second timeline whose routes are all after 0s: no warning', async () => {
      const { diagnostics } = await ctx.parseAndValidate(
        program(raf('A', ['route "a" at 0s']) + raf('B', ['route "b" at 5s', 'route "c" at 6s']))
      );

      expect(count(diagnostics, 'route-home-not-at-start')).toBe(0);
    });

    it('no routes: no warning', async () => {
      const { diagnostics } = await ctx.parseAndValidate(program(raf('Main', [])));

      expect(count(diagnostics, 'route-home-not-at-start')).toBe(0);
    });

    it('an unknown first route time: route-time-unknown only', async () => {
      const { diagnostics } = await ctx.parseAndValidate(
        program(raf('Main', ['route "a" at 1s / 0']))
      );

      expect(count(diagnostics, 'route-time-unknown')).toBe(1);
      expect(count(diagnostics, 'route-home-not-at-start')).toBe(0);
    });

    it(
      'a program with only the warning compiles',
      async () => {
        const source =
          'styles "./routes.css"\ntimeline "t" in "#stage" using raf {\n  route "a" at 5s\n  at 0s..10s [ selectElement("#stage") ] []\n}\n';

        const config = await Effect.runPromise(compile(source, { sourceUri: HOME_ROUTE }));

        expect(config.routes).toEqual([{ name: 'a', timelineUri: 't', position: 5 }]);
      },
      COMPILE_TIMEOUT
    );
  });

  describe('registry', () => {
    it.each([
      'route-name-invalid',
      'route-name-duplicate',
      'route-time-unknown',
      'route-time-out-of-range',
      'route-position-shared',
      'route-home-not-at-start',
    ])('%s is a diagnostic code', code => {
      expect(isDiagnosticCode(code)).toBe(true);
    });
  });
});
