import { inspect } from 'node:util';

/** Any logged, thrown or rejected value as text. Never throws. */
export function describe(value: unknown): string {
  try {
    if (value instanceof Error) return String(value.message);
    return typeof value === 'string' ? value : (JSON.stringify(value) ?? String(value));
  } catch {
    // Circular, a BigInt in it, a getter that throws
    return inspect(value, { depth: 1, breakLength: Number.POSITIVE_INFINITY });
  }
}
