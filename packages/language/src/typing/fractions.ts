/** Exact numbers for the conditions (spec 071): 0.1 + 0.2 is 0.3. */
export interface Fraction {
  readonly over: bigint;
  /** Above 0, and without a common divisor with `over` */
  readonly under: bigint;
}

const size = (n: bigint): bigint => (n < 0n ? -n : n);
const divisor = (a: bigint, b: bigint): bigint => (b === 0n ? a : divisor(b, a % b));

function fraction(over: bigint, under: bigint): Fraction {
  const common = divisor(size(over), size(under)) * (under < 0n ? -1n : 1n);
  return { over: over / common, under: under / common };
}

export const ZERO: Fraction = { over: 0n, under: 1n };

/** What a number says when it is written: `0.1` is one tenth. Undefined for NaN and Infinity. */
export function fractionOf(value: number): Fraction | undefined {
  const written = /^(-?\d+)(?:\.(\d+))?(?:e([+-]\d+))?$/.exec(String(value));
  if (!written) return undefined;
  const [, whole, decimals = '', exponent = '0'] = written;
  const digits = BigInt(whole + decimals);
  const power = Number(exponent) - decimals.length;
  return power < 0
    ? fraction(digits, 10n ** BigInt(-power))
    : fraction(digits * 10n ** BigInt(power), 1n);
}

export const add = (a: Fraction, b: Fraction): Fraction =>
  fraction(a.over * b.under + b.over * a.under, a.under * b.under);
export const multiply = (a: Fraction, b: Fraction): Fraction =>
  fraction(a.over * b.over, a.under * b.under);
/** `a` is not zero */
export const invert = (a: Fraction): Fraction => fraction(a.under, a.over);
export const negative = (a: Fraction): Fraction => ({ over: -a.over, under: a.under });
/** -1, 0 or 1 */
export const signOf = ({ over }: Fraction): number => (over > 0n ? 1 : over < 0n ? -1 : 0);
