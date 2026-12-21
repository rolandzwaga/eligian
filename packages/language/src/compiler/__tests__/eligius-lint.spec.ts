/**
 * Eligius' configuration lint over a compiled program (lintCompiledConfig):
 * findings at their source, W111 and E320 left out, host names accepted.
 */
import { Effect } from 'effect';
import type { IEngineConfiguration } from 'eligius';
import { lintConfiguration } from 'eligius/lint';
import { EmptyFileSystem } from 'langium';
import { parseHelper } from 'langium/test';
import { describe, expect, test } from 'vitest';
import { createEligianServices } from '../../eligian-module.js';
import type { Program } from '../../generated/ast.js';
import { transformAST } from '../ast-transformer.js';
import { buildEligianMap } from '../eligian-map.js';
import { LINT_RULES_CHECKED_BY_ELIGIAN, lintCompiledConfig } from '../eligius-lint.js';
import { emitJSON, optimize, typeCheck } from '../pipeline.js';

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
    };
    expect(await lint(source, host)).toEqual([]);
    expect((await lint(source)).map(f => f.rule)).toContain('E001');
  });

  test('LINT_RULES_CHECKED_BY_ELIGIAN', () => {
    expect(LINT_RULES_CHECKED_BY_ELIGIAN).toEqual(['W111', 'E320']);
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
