/**
 * The addresses in a layout are relative to its own file, as they are in a stylesheet. A
 * configuration has the text of the layout and not its place, so the compiler writes them relative
 * to the program: `<img src="./logo.png">` in `sub/layout.html` becomes `./sub/logo.png`.
 */
import { addressOf, isLocalAddress } from '@eligian/shared-utils';
import { rewriteHtmlAddresses } from './html-addresses.js';

/** `./a/../b/c.png` → `b/c.png`; the `..` that go above the start stay. */
const withoutDots = (path: string): string =>
  path
    .split('/')
    .reduce<string[]>((parts, part) => {
      if (part === '' || part === '.') return parts;
      const goesUp = part === '..' && parts.length > 0 && parts[parts.length - 1] !== '..';
      return goesUp ? parts.slice(0, -1) : [...parts, part];
    }, [])
    .join('/');

/**
 * The layout with its addresses relative to the program.
 *
 * @param layoutPath - The path of the layout as the program imports it, relative to the program
 */
export function layoutForProgram(html: string, layoutPath: string): string {
  const path = withoutDots(layoutPath.replace(/\\/g, '/'));
  const directory = path.slice(0, path.lastIndexOf('/') + 1);
  if (directory === '') return html;
  return rewriteHtmlAddresses(html, address => {
    if (!isLocalAddress(address) || /^[/?]/.test(address)) return undefined;
    const end = address.search(/[?#]/);
    const file = end === -1 ? address : address.slice(0, end);
    const moved = withoutDots(addressOf(directory) + file);
    return `${moved.startsWith('../') ? '' : './'}${moved}${end === -1 ? '' : address.slice(end)}`;
  });
}
