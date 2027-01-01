/**
 * The GSAP operations of Eligius 4.7: `null` for an unused `from`, `to` or
 * `options` is left out, one generated `init-gsap` action loads GSAP, and
 * Eligius' own lint rules for them reach the source.
 */
import { Effect } from 'effect';
import { EmptyFileSystem } from 'langium';
import { parseHelper } from 'langium/test';
import { describe, expect, it } from 'vitest';
import { createEligianServices } from '../../eligian-module.js';
import type { Program } from '../../generated/ast.js';
import { transformAST } from '../ast-transformer.js';
import { buildEligianMap } from '../eligian-map.js';
import { lintCompiledConfig } from '../eligius-lint.js';
import { hostModuleOf } from '../operations/host-operations.js';
import { emitJSON, optimize, typeCheck } from '../pipeline.js';

const parse = parseHelper<Program>(createEligianServices(EmptyFileSystem).Eligian);

async function compile(source: string) {
  const program = (await parse(source)).parseResult.value;
  const ir = await Effect.runPromise(
    transformAST(program).pipe(Effect.flatMap(typeCheck), Effect.flatMap(optimize))
  );
  const config = await Effect.runPromise(emitJSON(ir));
  const map = buildEligianMap(ir);
  return { config, map, findings: lintCompiledConfig(config, map, hostModuleOf(program)) };
}

const HOST = 'extensions "./host.ts" { choreography Orbit }\n';
const at = (operations: string, range = '0s..1s') =>
  `timeline "t" in "#stage" using raf {\n  at ${range} target "#a" [ ${operations} ] []\n}`;

const startOperations = (config: Awaited<ReturnType<typeof compile>>['config']) =>
  config.timelines[0].timelineActions[0].startOperations;
const dataOf = (config: Awaited<ReturnType<typeof compile>>['config'], name: string) =>
  startOperations(config).find(o => o.systemName === name)?.operationData;

describe('arguments that are not given', () => {
  it.each([
    ['tween({ opacity: 0 })', { from: { opacity: 0 } }],
    ['tween(null, { x: 100 })', { to: { x: 100 } }],
    ['tween({ x: 0 }, null)', { from: { x: 0 } }],
    ['tween({ x: 0 }, { x: 100 })', { from: { x: 0 }, to: { x: 100 } }],
  ])('%s', async (call, data) => {
    expect(dataOf((await compile(at(call))).config, 'tween')).toEqual(data);
  });

  it('runChoreography without options, or with null', async () => {
    for (const call of ['runChoreography("Orbit")', 'runChoreography("Orbit", null)']) {
      expect(dataOf((await compile(HOST + at(call))).config, 'runChoreography')).toEqual({
        choreography: 'Orbit',
      });
    }
  });

  it('a runtime value stays a chain, which Eligius resolves in the vars', async () => {
    const { config } = await compile(
      at('tween(null, { x: $globaldata.dx, attr: { width: $globaldata.w } })')
    );
    expect(dataOf(config, 'tween')).toEqual({
      to: { x: '$globaldata.dx', attr: { width: '$globaldata.w' } },
    });
    expect(startOperations(config).map(o => o.systemName)).toEqual(['selectElement', 'tween']);
  });

  it('null stays a value for the other operations', async () => {
    expect(dataOf((await compile(at('setData({ x: null })'))).config, 'setData')).toEqual({
      properties: { x: null },
    });
  });
});

describe('the generated init-gsap action', () => {
  const inits = async (source: string) =>
    ((await compile(source)).config.initActions ?? []).map(action => [
      action.name,
      action.startOperations.map(o => o.systemName),
    ]);

  it('one for a program that tweens, ahead of the init block', async () => {
    expect(await inits(at('tween({ opacity: 0 }) tween(null, { x: 1 })'))).toEqual([
      ['init-gsap', ['loadGsap']],
    ]);
    expect(await inits(`init [ log("x") ]\n${at('tween({ opacity: 0 })')}`)).toEqual([
      ['init-gsap', ['loadGsap']],
      ['init', ['log']],
    ]);
    expect(await inits(HOST + at('runChoreography("Orbit")'))).toEqual([
      ['init-gsap', ['loadGsap']],
    ]);
  });

  it('none without a GSAP operation, or when the init block loads it', async () => {
    expect(await inits(at('addClass("x")'))).toEqual([]);
    expect(await inits(`init [ loadGsap() ]\n${at('tween({ opacity: 0 })')}`)).toEqual([
      ['init', ['loadGsap']],
    ]);
  });

  it('is located at the operation that needs it, with its origin', async () => {
    const { config, map } = await compile(at('tween({ opacity: 0 })'));
    const [operation] = map.actions[config.initActions[0].id].start;
    expect(operation).toMatchObject({ origin: 'init-gsap', location: { line: 2 } });
  });
});

describe('the lint rules of Eligius pass through', () => {
  const rules = async (source: string) =>
    (await compile(source)).findings.map(f => [f.rule, f.location?.line]);

  it('clean tweens and choreographies have no findings', async () => {
    expect(await rules(HOST + at('tween({ opacity: 0 }) runChoreography("Orbit")'))).toEqual([]);
  });

  it('E341 for a refused var; the compiler refuses an end block, and a tween with neither side', async () => {
    const ending =
      'timeline "t" in "#stage" using raf {\n  at 0s..1s target "#a" [ addClass("x") ] [ tween({ opacity: 0 }) ]\n}';
    await expect(rules(ending)).rejects.toThrow("'tween' does nothing in an end block");
    expect(await rules(at('tween({ onComplete: "x" })'))).toEqual([['E341', 2]]);
    expect(await rules(at('tween({ opacity: 0 })', '0s..'))).toEqual([['E341', 2]]);
    await expect(rules(at('tween(null, null)'))).rejects.toThrow("'tween' needs 'from', 'to'");
  });

  it('E321 for a name that comes from a constant', async () => {
    expect(await rules(`${HOST}const name = "Burst"\n${at('runChoreography(@name)')}`)).toEqual([
      ['E321', 4],
    ]);
  });
});
