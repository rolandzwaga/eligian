/**
 * How much each sender may do: `rate` times a second, and `burst` at once after a rest.
 */
export interface LimiterOptions {
  readonly rate: number;
  readonly burst: number;
  /** In milliseconds */
  readonly now?: () => number;
}

/** So many senders are remembered before the ones at rest are forgotten */
const MAX_REMEMBERED = 5000;

export function createLimiter({ rate, burst, now = Date.now }: LimiterOptions) {
  const senders = new Map<string, { left: number; at: number }>();
  const leftOf = ({ left, at }: { left: number; at: number }, time: number) =>
    Math.min(burst, left + ((time - at) / 1000) * rate);
  /** Whether `sender` may do it once more */
  return (sender: string): boolean => {
    const time = now();
    if (senders.size > MAX_REMEMBERED) {
      // One that is at rest is no different from a new one
      for (const [name, use] of senders) if (leftOf(use, time) >= burst) senders.delete(name);
    }
    const left = leftOf(senders.get(sender) ?? { left: burst, at: time }, time);
    const isAllowed = left >= 1;
    senders.set(sender, { left: isAllowed ? left - 1 : left, at: time });
    return isAllowed;
  };
}

export type Limiter = ReturnType<typeof createLimiter>;
