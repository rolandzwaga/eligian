/** Whether a text names something, whole or by a part of it: `"card-" + i` names `card-1`. */

/** What Eligius puts on its own elements; `current-menu-item` is NavigationController's default */
export const SET_BY_ELIGIUS: ReadonlySet<string> = new Set([
  'eligius-video',
  'eligius-canvas',
  'current-menu-item',
]);

const escaped = (text: string): string => text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

export type Mention = Pick<RegExp, 'test'>;

/** Matches a name in a text, whole or by the fixed part of a name that is put together. */
export function mentionOf(name: string, separators = '-_'): Mention {
  const forms = [`(?<![\\w-])${escaped(name)}(?![\\w-])`];
  const cuts: number[] = [];
  for (let i = 1; i < name.length - 1; i++) {
    if (!separators.includes(name[i])) continue;
    cuts.push(i);
    forms.push(`(?<![\\w-])${escaped(name.slice(0, i + 1))}(?=["'\`]|\\$\\{)`);
    forms.push(`(?<=["'\`}])${escaped(name.slice(i))}(?![\\w-])`);
  }
  const mention = new RegExp(forms.join('|'));
  // Each of the forms has one of these in it, and looking for those is much faster
  const parts =
    cuts.length > 0 ? [name.slice(0, cuts[0] + 1), name.slice(cuts[cuts.length - 1])] : [name];
  return { test: text => parts.some(part => text.includes(part)) && mention.test(text) };
}
