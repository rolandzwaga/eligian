/**
 * Compares `canHold` with Z3 on random conditions. Run by hand; Z3 is no dependency (41 MB):
 *
 *   mkdir z3 && cd z3 && npm init -y && npm install z3-solver
 *   cd <repository>
 *   npx tsx specs/071-dependent-types/phase-1/compare-with-z3.ts <folder of z3> [count] [seed]
 */
import { createRequire } from 'node:module';
import { join, resolve } from 'node:path';
import {
  all,
  any,
  atMost,
  below,
  type Condition,
  canHold,
  equal,
  not,
  oneOf,
  plus,
  sumOf,
  times,
} from '../../../packages/language/src/typing/conditions.js';

const [folder, count = '5000', seed = '1'] = process.argv.slice(2);
if (!folder) throw new Error('Which folder has z3-solver?');
const { init } = createRequire(join(resolve(folder), 'x.js'))('z3-solver');
const { Context } = await init();
const z3 = new Context('main');

let state = Number(seed);
const next = (limit: number): number => {
  state = (Math.imul(state, 1103515245) + 12345) & 0x7fffffff;
  return (state >> 8) % limit;
};

const NUMBERS = ['a', 'b', 'c', 'd', 'e'];
const TEXTS = ['how', 'where'];
const VALUES = ['x', 'y', 'z'];
const numbers = Object.fromEntries(NUMBERS.map(name => [name, z3.Real.const(name)]));
const texts = Object.fromEntries(TEXTS.map(name => [name, z3.Int.const(name)]));

/** The same condition twice: ours, and that of Z3 */
type Pair = readonly [Condition, any];

function leaf(): Pair {
  if (next(5) === 0) {
    const name = TEXTS[next(TEXTS.length)];
    const values = VALUES.filter(() => next(2) === 0);
    return [oneOf(name, values), z3.Or(...values.map(v => texts[name].eq(VALUES.indexOf(v))))];
  }
  // Tenths, which are not exact in floating point
  const used = NUMBERS.filter(() => next(5) < 2).map(name => [name, next(41) - 20] as const);
  const right = next(61) - 30;
  const ours = used.reduce<ReturnType<typeof sumOf>>(
    (sum, [name, factor]) => plus(sum, times(sumOf(name), sumOf(factor / 10))),
    sumOf(0)
  );
  const tenth = (n: number) => z3.Real.val({ numerator: n, denominator: 10 });
  const theirs = used.reduce(
    (sum: any, [name, factor]) => sum.add(numbers[name].mul(tenth(factor))),
    z3.Real.val(0)
  );
  switch (next(4)) {
    case 0:
      return [below(ours, sumOf(right / 10)), theirs.lt(tenth(right))];
    case 1:
      return [equal(ours, sumOf(right / 10)), theirs.eq(tenth(right))];
    default:
      return [atMost(ours, sumOf(right / 10)), theirs.le(tenth(right))];
  }
}

function tree(depth: number): Pair {
  const kind = depth === 0 ? 0 : next(6);
  if (kind === 0) return leaf();
  if (kind === 1) {
    const [ours, theirs] = tree(depth - 1);
    return [not(ours), z3.Not(theirs)];
  }
  const parts = Array.from({ length: 2 + next(4) }, () => tree(depth - 1));
  const ours = parts.map(([each]) => each);
  const theirs = parts.map(([, each]) => each);
  return kind < 5 ? [all(...ours), z3.And(...theirs)] : [any(...ours), z3.Or(...theirs)];
}

const answers: Record<string, number> = {};
let wrong = 0;
let ourTime = 0;
let slowest = 0;
let theirTime = 0;
for (let i = 0; i < Number(count); i++) {
  const [ours, theirs] = tree(1 + next(4));
  const start = performance.now();
  const answer = canHold(ours);
  const middle = performance.now();
  const solver = new z3.Solver();
  solver.add(theirs);
  const right = (await solver.check()) === 'sat' ? 'possible' : 'impossible';
  theirTime += performance.now() - middle;
  ourTime += middle - start;
  slowest = Math.max(slowest, middle - start);
  const both = `${right} for Z3, ${answer} for us`;
  answers[both] = (answers[both] ?? 0) + 1;
  if (answer !== 'unknown' && answer !== right) {
    wrong++;
    if (wrong <= 3) console.log('WRONG', both, String(theirs));
  }
}
const ms = (time: number) => `${Math.round(time * 100) / 100} ms`;
console.log(answers);
console.log(`${wrong} wrong; ours ${ms(ourTime)}, slowest ${ms(slowest)}; Z3 ${ms(theirTime)}`);
process.exit(wrong > 0 ? 1 : 0);
