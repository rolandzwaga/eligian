/**
 * Spec 061 phase 1 (FR-010 compiler half, FR-011-FR-015; SC-004): route
 * declarations compile to `config.routes`, one Eligius position route per
 * `route "<name>" at <time>`, in program order.
 */

import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { Effect, Exit } from 'effect';
import { EmptyFileSystem } from 'langium';
import { parseHelper } from 'langium/test';
import { beforeAll, describe, expect, it } from 'vitest';
import { createEligianServices } from '../../eligian-module.js';
import type { Program } from '../../generated/ast.js';
import { transformAST } from '../ast-transformer.js';
import { lintCompiledConfig } from '../eligius-lint.js';
import { compile, compileWithMap } from '../index.js';

const FIXTURE = fileURLToPath(
  new URL('./__fixtures__/routes/two-timelines.eligian', import.meta.url)
);
/** A program next to the fixture's CSS (the source is given, the file need not exist) */
const NO_ROUTES = fileURLToPath(
  new URL('./__fixtures__/routes/no-routes.eligian', import.meta.url)
);
// Compiling with a source path loads the fixture's assets; slow under the full suite's load
const COMPILE_TIMEOUT = 30_000;

const UNKNOWN_TIME = `timeline "t" in "#a" using raf {
  at 0s..1s [ selectElement("#a") ] []
  route "x" at 5s / 0
}`;

describe('routes in the compiled configuration', () => {
  let parse: ReturnType<typeof parseHelper<Program>>;

  beforeAll(() => {
    parse = parseHelper<Program>(createEligianServices(EmptyFileSystem).Eligian);
  });

  it(
    'the fixture compiles to the expected routes',
    async () => {
      const config = await Effect.runPromise(
        compile(readFileSync(FIXTURE, 'utf8'), { sourceUri: FIXTURE })
      );
      expect(config.routes).toStrictEqual([
        { name: 'intro', timelineUri: 'Main', position: 0 },
        { name: 'chapter-2', timelineUri: 'Main', position: 5, label: 'Chapter 2' },
        { name: 'chapter-3', timelineUri: 'Main', position: 8, translationKey: 'menu.chapter3' },
        { name: 'credits', timelineUri: 'Main', position: 10, menu: false },
        { name: 'clip', timelineUri: './media/intro.mp4', position: 2 },
      ]);
      expect(Object.keys(config.routes![0])).toEqual(['name', 'timelineUri', 'position']);
      expect(Object.keys(config.routes![4])).toEqual(['name', 'timelineUri', 'position']);
    },
    COMPILE_TIMEOUT
  );

  it('a program without routes has no routes key', async () => {
    const config = await Effect.runPromise(
      compile(
        'styles "./routes.css"\ntimeline "t" in "#stage" using raf {\n  at 0s..1s [ selectElement("#stage") ] []\n}',
        { sourceUri: NO_ROUTES }
      )
    );
    expect('routes' in config).toBe(false);
  });

  it('transformAST fails with a TransformError at the route', async () => {
    const document = await parse(UNKNOWN_TIME);
    expect(document.parseResult.parserErrors).toEqual([]);
    await expect(Effect.runPromise(transformAST(document.parseResult.value))).rejects.toMatchObject(
      { _tag: 'TransformError', location: { line: 3 } }
    );
  });

  it('compile rejects a route whose time is unknown', async () => {
    const exit = await Effect.runPromiseExit(compile(UNKNOWN_TIME));
    expect(Exit.isFailure(exit)).toBe(true);
  });

  it(
    'the optimizer and emitter keep routes',
    async () => {
      const source = readFileSync(FIXTURE, 'utf8');
      const { config: optimized } = await Effect.runPromise(
        compileWithMap(source, { sourceUri: FIXTURE })
      );
      const unoptimized = await Effect.runPromise(
        compile(source, { sourceUri: FIXTURE, optimize: false })
      );
      expect(optimized.routes).toStrictEqual(unoptimized.routes);
      expect(optimized.routes).toHaveLength(5);
    },
    COMPILE_TIMEOUT
  );

  it(
    'the fixture passes eligius/lint',
    async () => {
      const { config, map } = await Effect.runPromise(
        compileWithMap(readFileSync(FIXTURE, 'utf8'), { sourceUri: FIXTURE })
      );
      expect(lintCompiledConfig(config, map)).toEqual([]);
    },
    COMPILE_TIMEOUT
  );
});
