import { findClosestNames } from 'eligius/metadata';

/** In a name of this length or shorter, two edits match almost anything */
const SHORT = 3;

/**
 * The names that `name` was probably meant to be, the closest first: by the rule of Eligius, which
 * ignores case and allows more edits in a longer name, and with one edit, or two letters in the wrong order, for a short name.
 */
export function findSimilar(name: string, known: Iterable<string>, max = 3): string[] {
  const names = [...new Set(known)];
  if (name.length > SHORT) return findClosestNames(name, names, max);
  const lower = name.toLowerCase();
  return findClosestNames(name, names, names.length)
    .filter(found => {
      const other = found.toLowerCase();
      return editDistance(lower, other) <= 1 || letters(lower) === letters(other);
    })
    .slice(0, max);
}

/** As `findSimilar`, but when it is a name with its letters in another order, only that one */
export function closestNames(name: string, known: Iterable<string>): string[] {
  const names = [...known];
  const swapped = names.filter(other => letters(other) === letters(name));
  return swapped.length > 0 ? swapped : findSimilar(name, names);
}

/** The letters of a name in one order: the same for two names that have them in another order. */
export const letters = (name: string): string => [...name].sort().join('');

/** How many letters to change, add or remove to get `b` from `a`. */
export function editDistance(a: string, b: string): number {
  let previous = Array.from({ length: b.length + 1 }, (_, index) => index);
  for (let i = 1; i <= a.length; i++) {
    const row = [i];
    for (let j = 1; j <= b.length; j++) {
      const changed = previous[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1);
      row[j] = Math.min(previous[j] + 1, row[j - 1] + 1, changed);
    }
    previous = row;
  }
  return previous[b.length];
}
