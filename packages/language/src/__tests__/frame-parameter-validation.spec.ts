/**
 * Frame-parameter checks (spec 060 phase 1).
 *
 * `unknown-parameter-target` (FR-015, FR-016, FR-029, SC-007 validation part):
 * a string-literal first argument of `setParameter` / `animateParameter` that no
 * CanvasController / LottieController of the program (or a library it imports)
 * declares is a warning, unless the declared-target set is open.
 *
 * `animateParameter` placement (FR-010, FR-011, FR-012, SC-006) and the
 * `PinnedLabelController` anchor (FR-007, FR-008, SC-004): see below.
 */

import { join } from 'node:path';
import type { AstNode, LangiumDocument } from 'langium';
import { URI } from 'langium';
import { beforeAll, beforeEach, describe, expect, it } from 'vitest';
import type { Diagnostic } from 'vscode-languageserver';
import type { LabelGroupMetadata } from '../type-system-typir/utils/label-registry.js';
import { animateParameterPlacement } from '../validators/operation-call/frame-parameter-validator.js';
import {
  createTestContext,
  createTestContextWithMockFS,
  getErrors,
  getWarnings,
  minimalProgram,
  setupCSSRegistry,
  setupDocuments,
  type TestContext,
} from './test-helpers.js';

describe('parameter targets', () => {
  let ctx: TestContext;
  let counter = 0;

  beforeAll(() => {
    ctx = createTestContextWithMockFS();
  });

  const targetWarnings = (doc: LangiumDocument): Diagnostic[] =>
    getWarnings(doc).filter(
      d => (d.data as { code?: string } | undefined)?.code === 'unknown-parameter-target'
    );

  /** A program (and its libraries) in a directory of its own (the workspace is shared). */
  const setup = async (body: string, libraries: Record<string, string> = {}) => {
    counter += 1;
    const dir = `file:///frame-targets-${counter}`;
    const docs = await setupDocuments(ctx, [
      ...Object.entries(libraries).map(([name, content]) => ({
        uri: `${dir}/${name}`,
        content,
      })),
      { uri: `${dir}/main.eligian`, content: body },
    ]);
    return { dir, docs, program: docs.get(`${dir}/main.eligian`)! };
  };

  const lottie = (target: string): string =>
    `selectElement("#a") addController("LottieController", "./a.json", "${target}")`;

  /** One timeline: `enter` in `on enter`, `call` directly in an `at` start block. */
  const timeline = (enter: string, call: string, name = 't'): string =>
    [
      `timeline "${name}" in "#stage" using raf {`,
      enter ? `  on enter [ ${enter} ]` : '',
      call ? `  at 0s..1s [ ${call} ] []` : '',
      '}',
    ].join('\n');

  it('"intr" with intro declared: one warning with did-you-mean', async () => {
    const { program } = await setup(timeline(lottie('intro'), 'setParameter("intr", "frame", 0)'));

    const warnings = targetWarnings(program);

    expect(warnings).toHaveLength(1);
    expect(program.textDocument.getText(warnings[0].range)).toBe('"intr"');
    expect(warnings[0].message).toMatch(/Did you mean: intro/);
    expect(warnings[0].message).toContain("'intro'");
    expect(warnings[0].message).toMatch(/host may register/);
  });

  it('a declared target: none', async () => {
    const { program } = await setup(
      timeline(lottie('intro'), 'animateParameter("intro", "progress", 0, 1)')
    );

    expect(targetWarnings(program)).toHaveLength(0);
  });

  it('an open set (target as an action parameter): none', async () => {
    const { program } = await setup(
      [
        'action attach(name) [ selectElement("#a") addController("LottieController", "./a.json", name) ]',
        timeline('attach("intro")', 'setParameter("anything", "frame", 0)'),
      ].join('\n')
    );

    expect(targetWarnings(program)).toHaveLength(0);
  });

  it('a library document: none', async () => {
    const { docs, dir } = await setup(
      `import { show } from "./lib.eligian"\n${timeline('', 'show()')}`,
      { 'lib.eligian': 'library lib\naction show() [ setParameter("nowhere", "frame", 0) ]' }
    );

    expect(targetWarnings(docs.get(`${dir}/lib.eligian`)!)).toHaveLength(0);
  });

  it('a non-literal argument 0 gives no warning', async () => {
    const { program } = await setup(
      [
        'action f(name) [ setParameter(name, "frame", 0) ]',
        timeline(lottie('intro'), 'f("intro")'),
      ].join('\n')
    );

    expect(targetWarnings(program)).toHaveLength(0);
  });

  it('cache: removing the library declaration makes the warning appear', async () => {
    const { dir, program } = await setup(
      `import { show } from "./lib.eligian"\n${timeline('show()', 'setParameter("fromlib", "frame", 0)')}`,
      {
        'lib.eligian': `library lib\naction show() [ ${lottie('fromlib')} ]`,
      }
    );
    expect(targetWarnings(program)).toHaveLength(0);

    const libUri = `${dir}/lib.eligian`;
    ctx.mockFs!.writeFile(libUri, 'library lib\naction show() [ selectElement("#a") ]');
    await ctx.services.shared.workspace.DocumentBuilder.update([URI.parse(libUri)], []);
    program.diagnostics =
      await ctx.services.Eligian.validation.DocumentValidator.validateDocument(program);

    const warnings = targetWarnings(program);
    expect(warnings).toHaveLength(1);
    expect(warnings[0].message).toContain('fromlib');
  });

  it('transitive and private: program → A → B', async () => {
    const { program } = await setup(
      `import { a1 } from "./a.eligian"\n${timeline('a1()', 'setParameter("deep", "frame", 0)')}`,
      {
        'a.eligian': 'library a\nimport { b1 } from "./b.eligian"\naction a1() [ b1() ]',
        'b.eligian': [
          'library b',
          `private action hidden() [ ${lottie('deep')} ]`,
          'action b1() [ hidden() ]',
        ].join('\n'),
      }
    );

    expect(targetWarnings(program)).toHaveLength(0);
  });

  it('later and never called', async () => {
    const { program } = await setup(
      [
        timeline('', 'setParameter("late", "frame", 0)'),
        `action never() [ ${lottie('late')} ]`,
      ].join('\n')
    );

    expect(targetWarnings(program)).toHaveLength(0);
  });

  it('another timeline', async () => {
    const { program } = await setup(
      [
        timeline('', 'setParameter("other", "frame", 0)', 'first'),
        timeline(lottie('other'), '', 'second'),
      ].join('\n')
    );

    expect(targetWarnings(program)).toHaveLength(0);
  });

  it('host controller called: none, also from a library private action', async () => {
    const extensions = 'extensions "./host.ts" { controller Confetti(count: number) }';
    const direct = await setup(
      `${extensions}\n${timeline('selectElement("#a") addController("Confetti", 3)', 'setParameter("anything", "frame", 0)')}`
    );
    const viaLibrary = await setup(
      `${extensions}\nimport { party } from "./lib.eligian"\n${timeline('party()', 'setParameter("anything", "frame", 0)')}`,
      {
        'lib.eligian': [
          'library lib',
          'private action confetti() [ selectElement("#a") addController("Confetti", 3) ]',
          'action party() [ confetti() ]',
        ].join('\n'),
      }
    );

    expect(targetWarnings(direct.program)).toHaveLength(0);
    expect(targetWarnings(viaLibrary.program)).toHaveLength(0);
  });

  it('host controller declared but never called: one warning', async () => {
    const { program } = await setup(
      `extensions "./host.ts" { controller Confetti(count: number) }\n${timeline(lottie('intro'), 'setParameter("anything", "frame", 0)')}`
    );

    const warnings = targetWarnings(program);

    expect(warnings).toHaveLength(1);
    expect(warnings[0].message).toMatch(/host may register/);
  });

  it('no declared target: "(none is declared)"', async () => {
    const { program } = await setup(timeline('', 'setParameter("intro", "frame", 0)'));

    const warnings = targetWarnings(program);

    expect(warnings).toHaveLength(1);
    expect(warnings[0].message).toContain('(none is declared)');
  });
});

/**
 * `animateParameter` placement (FR-010, FR-011, FR-012, SC-006): default-deny.
 * Accepted in the start lists of timeline actions; a warning in `on enter`
 * (`animate-parameter-open-range`), `on leave` and the end lists of timeline
 * actions (`animate-parameter-in-end`); an error anywhere else
 * (`animate-parameter-placement`).
 */
describe('animateParameter placement', () => {
  let ctx: TestContext;
  let counter = 0;

  beforeAll(() => {
    ctx = createTestContextWithMockFS();
  });

  const PLACEMENT = 'animate-parameter-placement';
  const OPEN_RANGE = 'animate-parameter-open-range';
  const IN_END = 'animate-parameter-in-end';

  const ANIM = 'animateParameter("t", "progress", 0, 1)';
  /** Declares the target `t` (FR-015 adds nothing). */
  const DECLARE = 'selectElement("#box") addController("LottieController", "./a.json", "t")';

  const withCode = (diagnostics: Diagnostic[], code: string): Diagnostic[] =>
    diagnostics.filter(d => (d.data as { code?: string } | undefined)?.code === code);

  const placementCodes = (doc: LangiumDocument): Diagnostic[] =>
    (doc.diagnostics ?? []).filter(d =>
      [PLACEMENT, OPEN_RANGE, IN_END].includes(
        (d.data as { code?: string } | undefined)?.code ?? ''
      )
    );

  /**
   * The programs sit next to a real stylesheet (`__fixtures__/css/test.css`, which
   * has `#box`), imported with `styles`, so a clean program has no error at all
   * (the asset check reads the disk). Each program, and its library `./LIB` if
   * any, gets a file name of its own (the workspace is shared).
   */
  const fixtureDir = join(__dirname, '__fixtures__', 'css');
  const fixtureUri = (name: string): string => URI.file(join(fixtureDir, name)).toString();

  const setup = async (body: string, library?: string) => {
    counter += 1;
    setupCSSRegistry(ctx, fixtureUri('test.css'), { ids: ['box'] });
    const programUri = fixtureUri(`placement-${counter}.eligian`);
    const libraryName = `placement-${counter}-lib.eligian`;
    const docs = await setupDocuments(ctx, [
      ...(library ? [{ uri: fixtureUri(libraryName), content: library }] : []),
      {
        uri: programUri,
        content: `styles "./test.css"\n${body.replace('./LIB', `./${libraryName}`)}`,
      },
    ]);
    return {
      program: docs.get(programUri)!,
      library: library ? docs.get(fixtureUri(libraryName)) : undefined,
    };
  };

  /** One timeline whose `on enter` declares `t`, then `enter` and the `events`. */
  const timeline = (events: string, enter = '', leave = ''): string =>
    [
      'timeline "main" in "#box" using raf {',
      `  on enter [ ${DECLARE} ${enter} ]`,
      leave ? `  on leave [ ${leave} ]` : '',
      `  ${events}`,
      '}',
    ].join('\n');

  describe('errors (FR-010, SC-006)', () => {
    it.each([
      [
        'a regular action body',
        `action a() [ ${ANIM} ]\n${timeline('at 0s..1s [ a() ] []')}`,
        true,
      ],
      [
        'an action body nested in for and if',
        `action a() [ for (x in [1, 2]) { if (true) { ${ANIM} } } ]\n${timeline('at 0s..1s [ a() ] []')}`,
        true,
      ],
      [
        "an endable action's start list",
        `endable action e() [ ${ANIM} ] [ ]\n${timeline('at 0s..1s [ e() ] []')}`,
        true,
      ],
      [
        "an endable action's end list",
        `endable action e() [ ] [ ${ANIM} ]\n${timeline('at 0s..1s [ e() ] []')}`,
        true,
      ],
      [
        'an event action',
        `on event "go" action handler() [ ${ANIM} ]\n${timeline('at 0s..1s [ log("x") ] []')}`,
        false,
      ],
    ])('%s: one error', async (_name, body, actionBody) => {
      const { program } = await setup(body);

      const errors = withCode(getErrors(program), PLACEMENT);

      expect(errors).toHaveLength(1);
      expect(program.textDocument.getText(errors[0].range)).toBe('animateParameter');
      expect(errors[0].message).toMatch(/only works in the start operations of a timeline action/);
      expect(errors[0].message).toMatch(/start block of an at event/);
      if (actionBody) {
        expect(errors[0].message).toMatch(/action of its own/);
        expect(errors[0].message).toContain('requestAction');
      }
    });

    it('a private action in a library document: one error', async () => {
      const { library } = await setup(
        `import { q } from "./LIB"\n${timeline('at 0s..1s [ q() ] []')}`,
        ['library lib', `private action p() [ ${ANIM} ]`, 'action q() [ p() ]'].join('\n')
      );

      const errors = withCode(getErrors(library!), PLACEMENT);

      expect(errors).toHaveLength(1);
      expect(errors[0].message).toMatch(/only works in the start operations of a timeline action/);
      expect(errors[0].message).toMatch(/start block of an at event/);
      expect(errors[0].message).toMatch(/action of its own/);
      expect(errors[0].message).toContain('requestAction');
    });

    it('an action that a timed event calls', async () => {
      const { program } = await setup(
        `action a() [ ${ANIM} ]\n${timeline('at 0s..1s [ a() ] []')}`
      );

      const errors = withCode(getErrors(program), PLACEMENT);

      expect(errors).toHaveLength(1);
      const callStart = program.textDocument.getText().indexOf('animateParameter');
      expect(program.textDocument.offsetAt(errors[0].range.start)).toBe(callStart);
      expect(errors[0].message).toMatch(/action of its own/);
      expect(errors[0].message).toContain('requestAction');
    });

    it('sequence / stagger action-call forms are errors (plan C-8)', async () => {
      const sequence = await setup(timeline(`sequence { ${ANIM} for 1s }`));
      const stagger = await setup(timeline(`stagger 100ms [1, 2] with ${ANIM} for 1s`));

      expect(withCode(getErrors(sequence.program), PLACEMENT)).toHaveLength(1);
      expect(withCode(getErrors(stagger.program), PLACEMENT)).toHaveLength(1);
    });

    it('default-deny: an unknown owner is an error', () => {
      const call = {
        $type: 'OperationCall',
        $containerProperty: 'operations',
        $container: { $type: 'InitBlock' },
      } as unknown as AstNode;

      expect(animateParameterPlacement(call)).toBe('other');
    });
  });

  describe('accepted (FR-011, SC-006)', () => {
    it.each([
      ['the at start block, inline', `at 0s..1s [ ${ANIM} ] []`],
      ['the at start block with target', `at 0s..1s target "#box" [ ${ANIM} ] []`],
      ['a with inside it', `at 0s..1s [ with "#box" { ${ANIM} } ] []`],
      ['a for inside it', `at 0s..1s [ for (x in [1, 2]) { ${ANIM} } ] []`],
      ['the bare form', `at 0s..1s ${ANIM}`],
      ['the bare if form', `at 0s..1s if (true) { ${ANIM} }`],
      ["a sequence item's start block", `sequence { for 1s [ ${ANIM} ] }`],
      ['sequence each [ … ]', `sequence each [ ${ANIM} ] { for 1s [ log("x") ] }`],
      ['a stagger start block', `stagger 100ms [1, 2] for 1s [ ${ANIM} ] [ ]`],
    ])('%s: no diagnostic', async (_name, events) => {
      const { program } = await setup(timeline(events));

      expect(placementCodes(program)).toEqual([]);
    });
  });

  describe('warnings (FR-012, SC-006)', () => {
    const expectInEnd = (program: LangiumDocument) => {
      const warnings = withCode(getWarnings(program), IN_END);
      expect(warnings).toHaveLength(1);
      expect(warnings[0].message).toContain('setParameter');
      expect(program.textDocument.getText(warnings[0].range)).toBe('animateParameter');
      expect(getErrors(program)).toEqual([]);
      expect(withCode(program.diagnostics ?? [], PLACEMENT)).toEqual([]);
      expect(withCode(program.diagnostics ?? [], OPEN_RANGE)).toEqual([]);
    };

    it.each([
      ['the at end block', timeline(`at 0s..1s [ log("x") ] [ ${ANIM} ]`)],
      ["a sequence item's end block", timeline(`sequence { for 1s [ log("x") ] [ ${ANIM} ] }`)],
      [
        'the then [ … ] postlude',
        timeline(`sequence each [ log("x") ] then [ ${ANIM} ] { for 1s [ log("x") ] }`),
      ],
      ['a stagger end block', timeline(`stagger 100ms [1, 2] for 1s [ log("x") ] [ ${ANIM} ]`)],
      ['on leave', timeline('at 0s..1s [ log("x") ] []', '', ANIM)],
    ])('%s: one in-end warning', async (_name, body) => {
      const { program } = await setup(body);

      expectInEnd(program);
    });

    it('on enter: open-range warning', async () => {
      const { program } = await setup(timeline('at 0s..1s [ log("x") ] []', ANIM));

      const warnings = withCode(getWarnings(program), OPEN_RANGE);

      expect(warnings).toHaveLength(1);
      expect(warnings[0].message).toMatch(/whole timeline/);
      expect(warnings[0].message).toMatch(/stays at 'from'/);
      expect(getErrors(program)).toEqual([]);
      expect(withCode(program.diagnostics ?? [], PLACEMENT)).toEqual([]);
      expect(withCode(program.diagnostics ?? [], IN_END)).toEqual([]);
    });

    it.each([
      ['an open range, inline', `at 1s.. [ ${ANIM} ] [ ]`],
      ['an open range, nested in a for', `at 1s.. [ for (x in [1, 2]) { ${ANIM} } ]`],
      ['an open range, bare if', `at 1s.. if (true) { ${ANIM} }`],
      ['open stagger items', `stagger 100ms [1, 2] at 1s.. [ ${ANIM} ]`],
    ])('the start of %s: open-range warning (no end to ramp to)', async (_name, events) => {
      const { program } = await setup(timeline(events));

      const warnings = withCode(getWarnings(program), OPEN_RANGE);

      expect(warnings).toHaveLength(1);
      expect(warnings[0].message).toMatch(/open range/);
      expect(warnings[0].message).toMatch(/stays at 'from'/);
      expect(withCode(program.diagnostics ?? [], PLACEMENT)).toEqual([]);
      expect(placementCodes(program)).toHaveLength(1);
    });

    it('the end block of an open range: the in-end warning', async () => {
      const { program } = await setup(timeline(`at 1s.. [ log("x") ] [ ${ANIM} ]`));

      expectInEnd(program);
    });

    const nestings: Array<[string, (inner: string) => string]> = [
      ['for', inner => `for (x in [1, 2]) { ${inner} }`],
      ['if', inner => `if (true) { log("y") } else { ${inner} }`],
      ['with', inner => `with "#box" { ${inner} }`],
    ];

    it.each(nestings)('%s nested in on enter: the open-range warning', async (_name, nest) => {
      const { program } = await setup(timeline('at 0s..1s [ log("x") ] []', nest(ANIM)));

      expect(withCode(getWarnings(program), OPEN_RANGE)).toHaveLength(1);
      expect(placementCodes(program)).toHaveLength(1);
    });

    it.each(nestings)('%s nested in on leave: the in-end warning', async (_name, nest) => {
      const { program } = await setup(timeline('at 0s..1s [ log("x") ] []', '', nest(ANIM)));

      expectInEnd(program);
    });

    it.each(nestings)('%s nested in an at end block: the in-end warning', async (_name, nest) => {
      const { program } = await setup(timeline(`at 0s..1s [ log("x") ] [ ${nest(ANIM)} ]`));

      expectInEnd(program);
    });
  });
});

/**
 * `PinnedLabelController`'s anchor (FR-007, FR-008, SC-004 as amended by A-2):
 * a non-empty array of numbers or a non-empty string; a constant element is
 * resolved and must hold a number; an action parameter, `@@x` or an unresolved
 * constant is accepted unchecked.
 */
describe('PinnedLabelController anchor', () => {
  let ctx: TestContext;

  const ANCHOR = 'invalid-pinned-label-anchor';

  const issLabels: LabelGroupMetadata[] = [
    { id: 'iss.title', translationCount: 1, languageCodes: ['en-US'] },
  ];

  /**
   * The programs sit next to a real stylesheet and locales file
   * (`__fixtures__/pinned-label/`: `#header`, `.container`, `iss.title`), so a clean
   * program has no error at all (the asset checks read the disk) and every count below is
   * the document's whole error list. Each program gets a file name of its own.
   */
  const fixtureDir = join(__dirname, '__fixtures__', 'pinned-label');
  const fixtureUri = (name: string): string => URI.file(join(fixtureDir, name)).toString();
  let counter = 0;

  beforeAll(() => {
    ctx = createTestContext();
  });

  beforeEach(() => {
    setupCSSRegistry(ctx, fixtureUri('styles.css'), { ids: ['header'], classes: ['container'] });
  });

  const withCode = (diagnostics: Diagnostic[], code: string): Diagnostic[] =>
    diagnostics.filter(d => (d.data as { code?: string } | undefined)?.code === code);

  /**
   * One program whose action calls `addController("PinnedLabelController", "globe", <args>)`,
   * with a `styles` import and a `locales` import holding `iss.title`.
   */
  async function validate(
    args: string,
    options: { constants?: string; actionParams?: Array<{ name: string }> } = {}
  ) {
    const code = `languages {
  "en-US" "English"
}
locales "./labels.json"
${options.constants ?? ''}
${minimalProgram({
  actionParams: options.actionParams ?? [],
  actionBody: `
        selectElement("#header")
        addController("PinnedLabelController", "globe"${args})
      `,
  timelineBody: options.actionParams?.length ? 'at 0s..1s testAction(1)' : 'at 0s..1s testAction()',
})}`;

    counter += 1;
    const document = await ctx.parse(code, {
      documentUri: fixtureUri(`anchor-${counter}.eligian`),
    });
    const documentUri = document.uri.toString();
    ctx.services.Eligian.css.CSSRegistry.registerImports(documentUri, [fixtureUri('styles.css')]);
    const labelRegistry = ctx.services.Eligian.labels.LabelRegistry;
    labelRegistry.updateLabelsFile(fixtureUri('labels.json'), issLabels);
    labelRegistry.registerImports(documentUri, fixtureUri('labels.json'));
    await ctx.services.shared.workspace.DocumentBuilder.build([document], { validation: true });

    const errors = getErrors(document);
    const anchorErrors = withCode(errors, ANCHOR);
    return { code, document, errors, anchorErrors };
  }

  it.each(['[0, 0, 0]', '[-1.5, 2]', '"ISS"', '"  "'])('accepted: %s', async anchor => {
    const { errors } = await validate(`, ${anchor}, "iss.title"`);

    expect(errors).toEqual([]);
  });

  it.each(['[]', '""', '["a"]', '[true]', '[[0]]', '42', 'true', '{}'])(
    'rejected: %s',
    async anchor => {
      const { document, errors, anchorErrors } = await validate(`, ${anchor}, "iss.title"`);

      expect(errors).toHaveLength(1);
      expect(anchorErrors).toHaveLength(1);
      expect(document.textDocument.getText(anchorErrors[0].range)).toBe(anchor);
      expect(anchorErrors[0].message).toContain('non-empty array of numbers');
      expect(anchorErrors[0].message).toContain('non-empty string');
    }
  );

  it('an array with several bad elements: one error, at the argument', async () => {
    const { document, anchorErrors } = await validate(', ["a", true], "iss.title"');

    expect(anchorErrors).toHaveLength(1);
    expect(document.textDocument.getText(anchorErrors[0].range)).toBe('["a", true]');
  });

  it('a reference as the whole argument', async () => {
    const { errors } = await validate(', z, "iss.title"', { actionParams: [{ name: 'z' }] });

    expect(errors).toEqual([]);
  });

  it('[0, z] with an action parameter', async () => {
    const { errors } = await validate(', [0, z], "iss.title"', {
      actionParams: [{ name: 'z' }],
    });

    expect(errors).toEqual([]);
  });

  it('[0, @c] with const c = 4', async () => {
    const { errors } = await validate(', [0, @c], "iss.title"', {
      constants: 'const c = 4',
    });

    expect(errors).toEqual([]);
  });

  it('[0, @c] with const c = -4', async () => {
    const { errors } = await validate(', [0, @c], "iss.title"', {
      constants: 'const c = -4',
    });

    expect(errors).toEqual([]);
  });

  it('[0, @n] with const n = "a": error at the element', async () => {
    const { document, errors, anchorErrors } = await validate(', [0, @n], "iss.title"', {
      constants: 'const n = "a"',
    });

    expect(errors).toHaveLength(1);
    expect(anchorErrors).toHaveLength(1);
    const text = document.textDocument.getText();
    const elementStart = text.indexOf('@n]');
    expect(anchorErrors[0].range.start).toEqual(document.textDocument.positionAt(elementStart));
    expect(anchorErrors[0].range.end).toEqual(document.textDocument.positionAt(elementStart + 2));
    expect(anchorErrors[0].message).toContain("'n'");
    expect(anchorErrors[0].message).toContain('string');
  });

  it.each([
    ['true', 'boolean'],
    ['[1]', 'array'],
    ['{ a: 1 }', 'object'],
    ['7s', 'time'],
    ['null', 'null'],
    ['1 + 2', 'expression'],
  ])('[0, @k] with const k = %s: names the kind %s', async (value, kind) => {
    const { anchorErrors } = await validate(', [0, @k], "iss.title"', {
      constants: `const k = ${value}`,
    });

    expect(anchorErrors).toHaveLength(1);
    expect(anchorErrors[0].message).toContain("'k'");
    expect(anchorErrors[0].message).toContain(kind);
  });

  it('[0, @nope]: no error from this check', async () => {
    const { anchorErrors } = await validate(', [0, @nope], "iss.title"');

    expect(anchorErrors).toEqual([]);
  });

  it('[0, @@currentItem]', async () => {
    const { errors } = await validate(', [0, @@currentItem], "iss.title"');

    expect(errors).toEqual([]);
  });

  it('missing anchor: only missing_required_parameter', async () => {
    const { code, document, errors } = await validate('');

    const callStart = code.indexOf('addController(');
    const callEnd = code.indexOf(')', callStart) + 1;

    expect(errors.map(d => (d.data as { code?: string } | undefined)?.code)).toEqual([
      'missing_required_parameter',
    ]);
    const offset = document.textDocument.offsetAt(errors[0].range.start);
    expect(offset).toBeGreaterThanOrEqual(callStart);
    expect(offset).toBeLessThan(callEnd);
  });
});
