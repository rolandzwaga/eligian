/**
 * The compiler (timeline-transformer.ts) and the resolver of the editor, the routes and the
 * validators (time-resolver.ts) each walk a timeline to find its times. On every example and
 * compiler fixture they have to find the same ones.
 */
import { readFileSync } from 'node:fs';
import * as path from 'node:path';
import { fileURLToPath } from 'node:url';
import { Effect, Exit } from 'effect';
import { expect, it } from 'vitest';
import { getTimelines } from '../../utils/program-helpers.js';
import { lifecycleBlocks } from '../../utils/timeline-lifecycle.js';
import { transformAST } from '../ast-transformer.js';
import { parseSource } from '../pipeline/parser.js';
import { resolveTimelineTimes } from '../transformers/time-resolver.js';
import { baselineCandidates } from './config-baseline.js';

const REPO_ROOT = fileURLToPath(new URL('../../../../../', import.meta.url));

type Times = readonly [start: number, end: number | undefined];
const inOrder = (times: readonly Times[]) =>
  times.map(([start, end]) => `${start}..${end ?? ''}`).sort();

it('the compiler and the resolver give every timeline the same times', async () => {
  let compared = 0;
  for (const candidate of baselineCandidates(REPO_ROOT)) {
    const file = path.join(REPO_ROOT, candidate);
    const compiled = await Effect.runPromiseExit(
      Effect.gen(function* () {
        const program = yield* parseSource(readFileSync(file, 'utf-8'), file);
        return { program, ir: yield* transformAST(program) };
      })
    );
    // Libraries, and fixtures that are wrong on purpose
    if (Exit.isFailure(compiled)) continue;
    const { program, ir } = compiled.value;
    getTimelines(program).forEach((timeline, index) => {
      const { timelineActions, duration } = ir.config.timelines[index];
      const resolved = resolveTimelineTimes(timeline);
      const where = `${candidate}, timeline "${timeline.name}"`;
      const { enter, leave } = lifecycleBlocks(timeline);
      // `on enter` / `on leave` become one action, before those of the events
      const events = enter || leave ? timelineActions.slice(1) : timelineActions;
      expect(
        inOrder(
          events.map(a => [a.duration.start, a.duration.end === -1 ? undefined : a.duration.end])
        ),
        where
      ).toEqual(inOrder([...resolved.events.values()].flat().map(s => [s.start, s.end])));
      expect(duration, where).toBe(resolved.duration);
      compared += events.length;
    });
  }
  expect(compared).toBeGreaterThan(500);
}, 180_000);
