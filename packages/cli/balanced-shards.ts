/**
 * Divides the test files over the machines of CI (`vitest --shard`) by how long they take. Vitest
 * divides them by number, and then one of three machines took 79 s and another 255 s.
 */
import path from 'node:path';
import { BaseSequencer, type TestSpecification } from 'vitest/node';

/** Seconds, measured 2027-01-02 with two workers. A guess is fine: it only decides the division. */
const SLOW_FILES: Readonly<Record<string, number>> = {
  'smoke-determinism': 75,
  'mcp-solutions-negative': 60,
  'cli-brief-warning': 42,
  'mcp-solutions-4': 40,
  'mcp-solutions-3': 39,
  'mcp-solutions-1': 39,
  'mcp-verify': 34,
  'mcp-solutions-2': 33,
  'mcp-smoke': 30,
  'mcp-solutions-5': 28,
  'routes-cli': 27,
  'a11y-page': 24,
  'dev-server': 25,
  'tour-route-map': 24,
  'routes-authoring-rule': 22,
  'mcp-brief-additions': 19,
  'evals-gate-steps': 18,
  'speaker-view': 17,
  'mcp-scenario': 15,
  'tour-routes': 14,
  smoke: 13,
  'smoke-ndjson': 20,
  'mcp-brief-adopt': 16,
  init: 15,
  'check-command': 14,
  cli: 12,
};
const OTHER_FILE = 3;

const secondsOf = ({ moduleId }: TestSpecification): number =>
  SLOW_FILES[path.basename(moduleId, '.spec.ts')] ?? OTHER_FILE;

const nameOf = ({ project, moduleId }: TestSpecification): string => `${moduleId} ${project.name}`;

export class BalancedShards extends BaseSequencer {
  async shard(files: TestSpecification[]): Promise<TestSpecification[]> {
    const { index, count } = this.ctx.config.shard ?? { index: 1, count: 1 };
    const shards = Array.from({ length: count }, () => ({
      seconds: 0,
      files: [] as TestSpecification[],
    }));
    // The slowest first, each to the machine that has the least; the same on every machine
    const slowestFirst = [...files].sort(
      (a, b) => secondsOf(b) - secondsOf(a) || (nameOf(a) < nameOf(b) ? -1 : 1)
    );
    for (const file of slowestFirst) {
      const emptiest = shards.reduce((least, each) =>
        each.seconds < least.seconds ? each : least
      );
      emptiest.seconds += secondsOf(file);
      emptiest.files.push(file);
    }
    return shards[index - 1].files;
  }
}
