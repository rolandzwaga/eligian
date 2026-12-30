/**
 * The address of a file as a stylesheet, a layout or a config has it (`./img/a%20b.png?v=2#x`).
 * It is a URL, not a path: what follows `?` or `#` is not part of the file's name, and the name can
 * be percent-encoded. The compiler, the bundler and the preview use these rules.
 */

/** A scheme such as `https:` or `data:`; one letter is a Windows drive (`C:/media/a.mp4`). */
const SCHEME = /^[a-z][a-z0-9+.-]+:/i;

/** Whether an address names a file: not empty, not only a `#fragment`, and not on another host. */
export function isLocalAddress(address: unknown): address is string {
  return (
    typeof address === 'string' &&
    address !== '' &&
    !address.startsWith('#') &&
    !address.startsWith('//') &&
    !SCHEME.test(address)
  );
}

/** The file an address names, and the `?query` and `#fragment` that follow it, as written. */
export function splitAddress(address: string): { readonly file: string; readonly suffix: string } {
  const end = address.search(/[?#]/);
  const name = end === -1 ? address : address.slice(0, end);
  const suffix = end === -1 ? '' : address.slice(end);
  try {
    return { file: decodeURIComponent(name), suffix };
  } catch {
    return { file: name, suffix }; // `100%.png`: not an escape
  }
}

/**
 * The address of a file: its path, with the characters escaped that mean something else in one or
 * would end the attribute or string it is written in.
 */
export function addressOf(file: string): string {
  return file.replace(/[%?#'"]/g, character => `%${character.charCodeAt(0).toString(16)}`);
}
