/**
 * A link that holds a whole program: its files, compressed, after the `#`. A browser does not send
 * that part to a server, so nobody but the receiver gets it. Somebody else made it: everything in it
 * is checked, and the page asks before it plays (main.ts).
 */
import type { Project } from './project.js';

/** Goes up when the content changes, so that an old page can say that it does not know it */
const VERSION = '1.';
/** Of the program behind a link, against one that unpacks to more than a phone has */
const MOST_BYTES = 2_000_000;

const pack = (bytes: Uint8Array): string => {
  let text = '';
  for (const byte of bytes) text += String.fromCharCode(byte);
  return btoa(text).replaceAll('+', '-').replaceAll('/', '_').replace(/=+$/, '');
};
const unpack = (text: string): Uint8Array<ArrayBuffer> =>
  Uint8Array.from(atob(text.replaceAll('-', '+').replaceAll('_', '/')), c => c.charCodeAt(0));

/** The bytes of a stream; it stops with an error above the limit */
async function read(stream: ReadableStream<Uint8Array>): Promise<Uint8Array<ArrayBuffer>> {
  const parts: Uint8Array[] = [];
  let size = 0;
  for (const reader = stream.getReader(); ; ) {
    const { done, value } = await reader.read();
    if (done) break;
    size += value.length;
    if (size > MOST_BYTES) {
      await reader.cancel();
      throw new Error('Too large');
    }
    parts.push(value);
  }
  const all = new Uint8Array(size);
  let at = 0;
  for (const part of parts) {
    all.set(part, at);
    at += part.length;
  }
  return all;
}

const through = (bytes: Uint8Array<ArrayBuffer>, transform: GenericTransformStream) =>
  read(new Blob([bytes]).stream().pipeThrough(transform as ReadableWritablePair<Uint8Array>));

export async function writeLink({
  name,
  program,
  second,
  isPart,
  files,
  media,
}: Project): Promise<string> {
  const text = new TextEncoder().encode(
    JSON.stringify({ name, program, second, isPart, files, media })
  );
  return VERSION + pack(await through(text, new CompressionStream('deflate-raw')));
}

/** A path inside the project, with nothing that leads out of it */
const isPath = (path: unknown): path is string =>
  typeof path === 'string' && /^[\w-][\w .-]*(\/[\w-][\w .-]*)*$/.test(path);

/** The program in a link, or undefined when there is none that is complete */
export async function readLink(hash: string): Promise<Project | undefined> {
  if (!hash.startsWith(VERSION)) return undefined;
  try {
    const bytes = await through(
      unpack(hash.slice(VERSION.length)),
      new DecompressionStream('deflate-raw')
    );
    const { name, program, second, isPart, files, media } = JSON.parse(
      new TextDecoder().decode(bytes)
    );
    const entries = Object.entries(files);
    const isProgram = (path: unknown) =>
      isPath(path) && path.endsWith('.eligian') && typeof files[path] === 'string';
    const isComplete =
      typeof name === 'string' &&
      isProgram(program) &&
      (second === undefined || isProgram(second)) &&
      entries.every(([path, text]) => isPath(path) && typeof text === 'string') &&
      Array.isArray(media) &&
      media.every(isPath);
    return isComplete
      ? {
          name: name.slice(0, 80),
          program,
          second,
          files,
          media,
          ...(isPart === true && { isPart }),
        }
      : undefined;
  } catch {
    return undefined;
  }
}
