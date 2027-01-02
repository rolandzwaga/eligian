/**
 * Conditions on values, and whether they can be true together (spec 071). A condition is a plain
 * value over names: `0 <= ms and ms <= event.length`. `canHold` decides sums, comparisons, fixed
 * lists of values, and / or / not. For anything else it says `unknown`, never a wrong answer.
 *
 * The names stand for real numbers, so it does not use that a position in a list is a whole number.
 */
import {
  add,
  type Fraction,
  fractionOf,
  invert,
  multiply,
  negative,
  signOf,
  ZERO,
} from './fractions.js';

/** `2 * ms + 300`. Undefined is a value that cannot be worked out. */
export interface Sum {
  /** None of them is 0 */
  readonly names: ReadonlyMap<string, Fraction>;
  readonly constant: Fraction;
}

/** What a sum is compared with 0 */
type Relation = '<' | '<=' | '=' | '!=';

export type Condition =
  | { readonly kind: 'sum'; readonly sum: Sum; readonly relation: Relation }
  | {
      readonly kind: 'one of';
      readonly name: string;
      readonly values: readonly (string | boolean)[];
      /** False: it is none of them */
      readonly is: boolean;
    }
  | { readonly kind: 'all'; readonly of: readonly Condition[] }
  | { readonly kind: 'any'; readonly of: readonly Condition[] }
  | { readonly kind: 'unknown' };

export type Answer = 'possible' | 'impossible' | 'unknown';

/** A number, or the value of a name */
export function sumOf(value: number | string): Sum | undefined {
  if (typeof value === 'string') {
    return { names: new Map([[value, { over: 1n, under: 1n }]]), constant: ZERO };
  }
  const constant = fractionOf(value);
  return constant && { names: new Map(), constant };
}

const scale = ({ names, constant }: Sum, by: Fraction): Sum =>
  signOf(by) === 0
    ? { names: new Map(), constant: ZERO }
    : {
        names: new Map([...names].map(([name, times]) => [name, multiply(times, by)])),
        constant: multiply(constant, by),
      };

function join(a: Sum, b: Sum): Sum {
  const names = new Map(a.names);
  for (const [name, times] of b.names) {
    const total = add(names.get(name) ?? ZERO, times);
    if (signOf(total) === 0) names.delete(name);
    else names.set(name, total);
  }
  return { names, constant: add(a.constant, b.constant) };
}

const MINUS_ONE: Fraction = { over: -1n, under: 1n };
type Operand = Sum | undefined;

export const plus = (a: Operand, b: Operand): Operand => a && b && join(a, b);
export const minus = (a: Operand, b: Operand): Operand => a && b && join(a, scale(b, MINUS_ONE));
/** Undefined for two names: that is no sum */
export function times(a: Operand, b: Operand): Operand {
  if (!a || !b) return undefined;
  if (b.names.size === 0) return scale(a, b.constant);
  return a.names.size === 0 ? scale(b, a.constant) : undefined;
}
export const dividedBy = (a: Operand, b: Operand): Operand =>
  a && b && b.names.size === 0 && signOf(b.constant) !== 0
    ? scale(a, invert(b.constant))
    : undefined;

export const UNKNOWN: Condition = { kind: 'unknown' };
export const all = (...of: readonly Condition[]): Condition => ({ kind: 'all', of });
export const any = (...of: readonly Condition[]): Condition => ({ kind: 'any', of });
export const oneOf = (name: string, values: readonly (string | boolean)[]): Condition => ({
  kind: 'one of',
  name,
  values,
  is: true,
});

const compare = (left: Operand, relation: Relation, right: Operand): Condition => {
  const sum = minus(left, right);
  return sum ? { kind: 'sum', sum, relation } : UNKNOWN;
};
export const below = (left: Operand, right: Operand): Condition => compare(left, '<', right);
export const atMost = (left: Operand, right: Operand): Condition => compare(left, '<=', right);
export const equal = (left: Operand, right: Operand): Condition => compare(left, '=', right);

export function not(condition: Condition): Condition {
  switch (condition.kind) {
    case 'unknown':
      return condition;
    case 'one of':
      return { ...condition, is: !condition.is };
    case 'all':
      return any(...condition.of.map(not));
    case 'any':
      return all(...condition.of.map(not));
    case 'sum': {
      const { sum, relation } = condition;
      if (relation === '=' || relation === '!=') {
        return { kind: 'sum', sum, relation: relation === '=' ? '!=' : '=' };
      }
      const opposite = relation === '<' ? '<=' : '<';
      return { kind: 'sum', sum: scale(sum, MINUS_ONE), relation: opposite };
    }
  }
}

/** One way through the conditions, without a choice left in it */
interface Way {
  /** `sum < 0` or `sum <= 0` */
  readonly limits: readonly Limit[];
  /** Each of them is 0 */
  readonly zeros: readonly Sum[];
  /** None of them is 0 */
  readonly others: readonly Sum[];
  readonly texts: ReadonlyMap<string, Texts>;
  /** Something in it cannot be decided */
  readonly unsure: boolean;
}
interface Limit {
  readonly sum: Sum;
  readonly strict: boolean;
}
interface Texts {
  /** Undefined: any value */
  readonly allowed?: readonly (string | boolean)[];
  readonly refused: readonly (string | boolean)[];
}

const START: Way = { limits: [], zeros: [], others: [], texts: new Map(), unsure: false };

/** More than this is `unknown`: each `any` multiplies the ways, and each name the limits. */
const MAX_WAYS = 100;
const MAX_LIMITS = 100;

/** Undefined: impossible */
function narrowed(
  { allowed, refused }: Texts,
  { values, is }: Extract<Condition, { kind: 'one of' }>
): Texts | undefined {
  const next: Texts = is
    ? { allowed: allowed ? allowed.filter(value => values.includes(value)) : values, refused }
    : { allowed, refused: [...refused, ...values] };
  return next.allowed?.every(value => next.refused.includes(value)) ? undefined : next;
}

/** Undefined: impossible */
function withSimple(
  way: Way,
  condition: Exclude<Condition, { kind: 'all' | 'any' }>
): Way | undefined {
  if (condition.kind === 'unknown') return { ...way, unsure: true };
  if (condition.kind === 'one of') {
    const { name } = condition;
    const texts = narrowed(way.texts.get(name) ?? { refused: [] }, condition);
    return texts && { ...way, texts: new Map(way.texts).set(name, texts) };
  }
  const { sum, relation } = condition;
  switch (relation) {
    case '=':
      return { ...way, zeros: [...way.zeros, sum] };
    case '!=':
      return { ...way, others: [...way.others, sum] };
    default:
      return { ...way, limits: [...way.limits, { sum, strict: relation === '<' }] };
  }
}

/** `sum` with `name` replaced, where `zero`, which has that name, is 0 */
function replaced(sum: Sum, name: string, zero: Sum): Sum {
  const here = sum.names.get(name);
  const there = zero.names.get(name);
  if (!here || !there) return sum;
  return join(sum, scale(zero, negative(multiply(here, invert(there)))));
}

const firstName = ({ names }: Sum): string | undefined => names.keys().next().value;

/** Fills in what is equal, until only limits and differences are left. Undefined: impossible */
function withoutZeros({
  zeros,
  limits,
  others,
}: Way): { readonly limits: readonly Limit[]; readonly others: readonly Sum[] } | undefined {
  let left = { zeros, limits, others };
  while (left.zeros.length > 0) {
    const [zero, ...rest] = left.zeros;
    const name = firstName(zero);
    if (name === undefined) {
      if (signOf(zero.constant) !== 0) return undefined;
      left = { ...left, zeros: rest };
      continue;
    }
    const fill = (sum: Sum): Sum => replaced(sum, name, zero);
    left = {
      zeros: rest.map(fill),
      limits: left.limits.map(({ sum, strict }) => ({ sum: fill(sum), strict })),
      others: left.others.map(fill),
    };
  }
  return left;
}

/** Limits without the ones that have no names, which are true or false. Undefined: one is false */
function open(limits: readonly Limit[]): readonly Limit[] | undefined {
  const isFalse = ({ sum, strict }: Limit): boolean =>
    sum.names.size === 0 && signOf(sum.constant) >= (strict ? 0 : 1);
  return limits.some(isFalse) ? undefined : limits.filter(({ sum }) => sum.names.size > 0);
}

/** Fourier–Motzkin: takes the names away one by one, and keeps what they said about the others */
function limitsCanHold(all: readonly Limit[]): Answer {
  let limits = open(all);
  while (limits && limits.length > 0) {
    if (limits.length > MAX_LIMITS) return 'unknown';
    const counts = new Map<string, { upper: number; lower: number }>();
    for (const { sum } of limits) {
      for (const [name, factor] of sum.names) {
        const { upper, lower } = counts.get(name) ?? { upper: 0, lower: 0 };
        const isUpper = signOf(factor) > 0;
        counts.set(name, { upper: upper + (isUpper ? 1 : 0), lower: lower + (isUpper ? 0 : 1) });
      }
    }
    const [[name]] = [...counts].sort(([, a], [, b]) => a.upper * a.lower - b.upper * b.lower);
    const sign = ({ sum }: Limit): number => signOf(sum.names.get(name) ?? ZERO);
    const uppers = limits.filter(limit => sign(limit) > 0);
    const lowers = limits.filter(limit => sign(limit) < 0);
    if (uppers.length * lowers.length > MAX_LIMITS) return 'unknown';
    limits = open([
      ...limits.filter(limit => sign(limit) === 0),
      ...uppers.flatMap(upper =>
        lowers.map(lower => {
          const factor = invert(negative(lower.sum.names.get(name) ?? ZERO));
          const above = upper.sum.names.get(name) ?? ZERO;
          return {
            sum: join(upper.sum, scale(lower.sum, multiply(factor, above))),
            strict: upper.strict || lower.strict,
          };
        })
      ),
    ]);
  }
  return limits ? 'possible' : 'impossible';
}

/**
 * What the limits leave is convex, so a number of differences only rules it out when one of them
 * does that by itself.
 */
function numbersCanHold(way: Way): Answer {
  const left = withoutZeros(way);
  if (!left) return 'impossible';
  const { limits, others } = left;
  const answers = [
    limitsCanHold(limits),
    ...others.map(sum =>
      best(
        [sum, scale(sum, MINUS_ONE)].map(side =>
          limitsCanHold([...limits, { sum: side, strict: true }])
        )
      )
    ),
  ];
  return (
    (['impossible', 'unknown'] as const).find(answer => answers.includes(answer)) ?? 'possible'
  );
}

const best = (answers: readonly Answer[]): Answer =>
  (['possible', 'unknown'] as const).find(answer => answers.includes(answer)) ?? 'impossible';

/** `"5" > 3` converts, and `"a"` is neither above 3 nor not: no certain answer for such a name */
const mixesKinds = ({ texts, limits, zeros, others }: Way): boolean =>
  texts.size > 0 &&
  [...limits.map(({ sum }) => sum), ...zeros, ...others].some(({ names }) =>
    [...names.keys()].some(name => texts.has(name))
  );

function wayCanHold(way: Way): Answer {
  if (mixesKinds(way)) return 'unknown';
  const answer = numbersCanHold(way);
  return answer === 'possible' && way.unsure ? 'unknown' : answer;
}

/** Whether there are values with which all of `conditions` are true */
export function canHold(...conditions: readonly Condition[]): Answer {
  let ways = 0;
  /** What has no choice in it comes first, so that an impossible way ends before it splits */
  const from = (
    start: Way,
    todo: readonly Condition[],
    choices: readonly (readonly Condition[])[]
  ): Answer => {
    let way = start;
    let open = choices;
    const pending = [...todo];
    for (let next = pending.pop(); next; next = pending.pop()) {
      if (next.kind === 'all') pending.push(...next.of);
      else if (next.kind === 'any') open = [...open, next.of];
      else {
        const narrower = withSimple(way, next);
        if (!narrower) return 'impossible';
        way = narrower;
      }
    }
    ways += 1;
    if (ways > MAX_WAYS) return 'unknown';
    const answer = wayCanHold(way);
    if (open.length === 0 || answer === 'impossible') return answer;
    const [choice, ...rest] = [...open].sort((a, b) => a.length - b.length);
    let found: Answer = 'impossible';
    for (const each of choice) {
      found = best([found, from(way, [each], rest)]);
      if (found === 'possible') break;
    }
    return found;
  };
  return from(START, conditions, []);
}
