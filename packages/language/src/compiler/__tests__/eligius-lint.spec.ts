/**
 * Eligius' configuration lint over a compiled program (lintCompiledConfig):
 * findings at their source, the rules Eligian checks itself (W111, E320, E330,
 * W331) left out, host names accepted.
 */
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import * as path from 'node:path';
import { fileURLToPath } from 'node:url';
import { Effect } from 'effect';
import type { IEngineConfiguration } from 'eligius';
import { lintConfiguration } from 'eligius/lint';
import { EmptyFileSystem } from 'langium';
import { parseHelper } from 'langium/test';
import { afterAll, describe, expect, it, test } from 'vitest';
import { createEligianServices } from '../../eligian-module.js';
import type { Program } from '../../generated/ast.js';
import { transformAST } from '../ast-transformer.js';
import { buildEligianMap } from '../eligian-map.js';
import { LINT_RULES_CHECKED_BY_ELIGIAN, lintCompiledConfig } from '../eligius-lint.js';
import { compileWithMap, emitJSON, optimize, typeCheck } from '../pipeline.js';

const parse = parseHelper<Program>(createEligianServices(EmptyFileSystem).Eligian);

async function compiled(source: string) {
  const document = await parse(source);
  const ir = await Effect.runPromise(
    transformAST(document.parseResult.value).pipe(
      Effect.flatMap(typeCheck),
      Effect.flatMap(optimize)
    )
  );
  const config = await Effect.runPromise(emitJSON(ir));
  return { config, map: buildEligianMap(ir) };
}

async function lint(source: string, host?: Parameters<typeof lintCompiledConfig>[2]) {
  const { config, map } = await compiled(source);
  return lintCompiledConfig(config, map, host);
}

/** A compiled trivial program whose init action runs the given start operations (spec 060 A-4). */
async function withInitOperations(startOperations: Array<Record<string, unknown>>) {
  const { config, map } = await compiled(
    'timeline "t" in "#stage" using raf { at 0s..1s [ selectElement("#a") ] }'
  );
  const testConfig = {
    ...config,
    initActions: [{ id: 'canvas-init', name: 'canvas', startOperations, endOperations: [] }],
  } as unknown as IEngineConfiguration;
  return { testConfig, map };
}

const GLOBE_HOST = {
  path: './host.ts',
  operations: [],
  controllers: [],
  functions: [],
  renderers: ['Globe'],
  choreographies: [],
  setup: false,
};

describe('lintCompiledConfig (eligius/lint)', () => {
  test('a literal outside the allowed values is an error at its operation', async () => {
    const findings = await lint(`timeline "t" in "#stage" using raf {
  at 0s..1s [
    selectElement("#a")
    scrollToElement(200, "nowhere")
  ]
}`);
    expect(findings).toEqual([
      expect.objectContaining({
        severity: 'error',
        rule: 'E120',
        path: expect.stringMatching(
          /^timelines\[0\]\.timelineActions\[0\]\.startOperations\[\d+\]/
        ),
        location: expect.objectContaining({ line: 4, column: 5 }),
      }),
    ]);
  });

  test('W111 (an action parameter the caller passes) is left out', async () => {
    expect(
      await lint(`action highlight(selector) [ selectElement(selector) ]
timeline "t" in "#stage" using raf { at 0s..1s highlight("#a") }`)
    ).toEqual([]);
  });

  test("the host module's declared operations are known names", async () => {
    const source = `extensions "./host.ts" { operation track(name: string) }
timeline "t" in "#stage" using raf { at 0s..1s [ track("x") ] }`;
    const host = {
      path: './host.ts',
      operations: ['track'],
      controllers: [],
      functions: [],
      renderers: [],
      choreographies: [],
      setup: false,
    };
    expect(await lint(source, host)).toEqual([]);
    expect((await lint(source)).map(f => f.rule)).toContain('E001');
  });

  test('LINT_RULES_CHECKED_BY_ELIGIAN', () => {
    expect(LINT_RULES_CHECKED_BY_ELIGIAN).toEqual([
      'E111',
      'E160',
      'E161',
      'E320',
      'E330',
      'E340',
      'E342',
      'W110',
      'W111',
      'W151',
      'W160',
      'W331',
      'W352',
    ]);
  });

  test('E320 is left to the validator', async () => {
    const { testConfig, map } = await withInitOperations([
      { id: 'op-1', systemName: 'selectElement', operationData: { selector: '#stage' } },
      {
        id: 'op-2',
        systemName: 'getControllerInstance',
        operationData: { systemName: 'CanvasController' },
      },
      { id: 'op-3', systemName: 'addControllerToElement', operationData: { renderer: 'Glob' } },
    ]);
    expect(
      lintConfiguration(testConfig, { customRenderers: ['Globe'] }).filter(f => f.code === 'E320')
    ).toHaveLength(1);
    expect(
      lintCompiledConfig(testConfig, map, GLOBE_HOST).filter(f => f.rule === 'E320')
    ).toHaveLength(0);
  });

  test('a renderer used as an operation: E001', async () => {
    const { testConfig, map } = await withInitOperations([{ id: 'op-9', systemName: 'Globe' }]);
    const e001 = lintCompiledConfig(testConfig, map, GLOBE_HOST).filter(f => f.rule === 'E001');
    expect(e001).toHaveLength(1);
    expect(e001[0].message).toContain('is a renderer, not an operation');
  });
});

describe('templates (spec 060 phase 4)', () => {
  const tempDirs: string[] = [];
  afterAll(() => {
    for (const dir of tempDirs) rmSync(dir, { recursive: true, force: true });
  });

  /** A program on a CanvasController of the renderer Globe, with the given imports and options */
  const program = (imports: string, options: string) =>
    `styles "./styles.css"
extensions "./host.ts" { renderer Globe }
${imports}
init [
  selectElement("#stage")
  addController("CanvasController", "Globe", "g", ${options})
]
timeline "t" in "#stage" using raf {
  at 0s..1s [
    selectElement("#stage")
  ]
}
`;

  /** Compiles the program in a temp dir (with a source path), then lints it with the template names */
  async function lintWithTemplates(source: string) {
    const dir = mkdtempSync(path.join(tmpdir(), 'eligian-lint-templates-'));
    tempDirs.push(dir);
    writeFileSync(path.join(dir, 'globe.frag'), '// globe.frag\nvoid main() {}\n');
    writeFileSync(path.join(dir, 'styles.css'), '#stage {}\n');
    const sourceUri = path.join(dir, 'main.eligian');
    writeFileSync(sourceUri, source);
    const { config, map, host, templates } = await Effect.runPromise(
      compileWithMap(source, { sourceUri })
    );
    return lintCompiledConfig(config, map, host, Object.keys(templates ?? {}));
  }

  /** The 1-based line of the addController call */
  const addControllerLine = (source: string) =>
    source.split('\n').findIndex(line => line.includes('addController(')) + 1;

  it('a misspelt name is E001 at the addController line', async () => {
    const source = program(
      'import f from "./globe.frag"',
      '{ a: @f, b: "template:shader/" + "glob.frag" }'
    );
    const e001 = (await lintWithTemplates(source)).filter(f => f.rule === 'E001');
    expect(e001).toHaveLength(1);
    expect(e001[0].message).toContain('shader/glob.frag');
    expect(e001[0].message).toContain('shader/globe.frag');
    expect(e001[0].location?.line).toBe(addControllerLine(source));
  });

  it('@f alone: no E001', async () => {
    const findings = await lintWithTemplates(program('import f from "./globe.frag"', '{ a: @f }'));
    expect(findings.filter(f => f.rule === 'E001')).toHaveLength(0);
  });

  it('no shader import: a template: name is E001', async () => {
    const findings = await lintWithTemplates(program('', '{ b: "template:" + "x" }'));
    expect(findings.filter(f => f.rule === 'E001')).toHaveLength(1);
  });

  it('LINT_RULES_CHECKED_BY_ELIGIAN unchanged', () => {
    expect(LINT_RULES_CHECKED_BY_ELIGIAN).toEqual([
      'E111',
      'E160',
      'E161',
      'E320',
      'E330',
      'E340',
      'E342',
      'W110',
      'W111',
      'W151',
      'W160',
      'W331',
      'W352',
    ]);
  });
});

describe('route navigations (spec 061 phase 2)', () => {
  it('the route-navigation program lints clean', async () => {
    const sourceUri = fileURLToPath(
      new URL('./__fixtures__/route-navigation/main.eligian', import.meta.url)
    );
    const { config, map } = await Effect.runPromise(
      compileWithMap(readFileSync(sourceUri, 'utf8'), { sourceUri })
    );
    expect(lintCompiledConfig(config, map)).toEqual([]);
  });

  it('E330 and W331 are left to the validator', async () => {
    // Compiled without validation, which reports `route-unknown` / `route-navigation-reruns` here
    const programs: [rule: string, source: string][] = [
      [
        'E330',
        `const r = "nope"
action go() [ navigateToRoute(@r) ]
timeline "t" in "#stage" using raf {
  route "a" at 0s
  on enter [ on click "#a" run go() ]
  at 0s..1s [ selectElement("#a") ]
}`,
      ],
      [
        'W331',
        `timeline "t" in "#stage" using raf {
  route "a" at 0s
  at 0s..1s [ navigateToRoute("a") ]
}`,
      ],
    ];
    for (const [rule, source] of programs) {
      const { config, map } = await compiled(source);
      expect(lintConfiguration(config, {}).map(f => f.code)).toContain(rule);
      const rules = lintCompiledConfig(config, map).map(f => f.rule);
      expect(rules).not.toContain('E330');
      expect(rules).not.toContain('W331');
    }
  });
});
