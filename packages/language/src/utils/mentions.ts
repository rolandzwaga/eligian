/** Whether a text names something, whole or by a part of it: `"card-" + i` names `card-1`. */

/** What Eligius puts on its own elements; `current-menu-item` is NavigationController's default */
export const SET_BY_ELIGIUS: ReadonlySet<string> = new Set([
  'eligius-video',
  'eligius-canvas',
  'current-menu-item',
]);

const escaped = (text: string): string => text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

/** Matches a name in a text, whole or by the fixed part of a name that is put together. */
export function mentionOf(name: string, separators = '-_'): RegExp {
  const forms = [`(?<![\\w-])${escaped(name)}(?![\\w-])`];
  for (let i = 1; i < name.length - 1; i++) {
    if (!separators.includes(name[i])) continue;
    forms.push(`(?<![\\w-])${escaped(name.slice(0, i + 1))}(?=["'\`]|\\$\\{)`);
    forms.push(`(?<=["'\`}])${escaped(name.slice(i))}(?![\\w-])`);
  }
  return new RegExp(forms.join('|'));
}
