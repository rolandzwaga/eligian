/**
 * The files of the playground, in memory: absolute POSIX path → content. The stand-ins for `node:fs`
 * read them, so the language server finds here what it finds on the disk in VS Code.
 *
 * A directory exists as long as a file is in it. Nothing is ever written from the inside.
 */
import { Buffer } from 'buffer';

export type FileContent = string | Uint8Array;

interface Stats {
  readonly size: number;
  /** Goes up with every change of a file: the server's caches compare it */
  readonly mtimeMs: number;
  readonly isFile: () => boolean;
  readonly isDirectory: () => boolean;
}

const files = new Map<string, { readonly content: FileContent; readonly mtimeMs: number }>();
let changes = 0;

export function setFile(path: string, content: FileContent): void {
  files.set(path, { content, mtimeMs: ++changes });
}

export function removeFile(path: string): void {
  files.delete(path);
}

const inDirectory = (path: string) => (path === '/' ? path : `${path.replace(/\/+$/, '')}/`);
const isDirectory = (path: string) => {
  const start = inDirectory(path);
  return [...files.keys()].some(file => file.startsWith(start));
};

function notFound(path: string, call: string): Error {
  const message = `ENOENT: no such file or directory, ${call} '${path}'`;
  return Object.assign(new Error(message), { code: 'ENOENT', path });
}

export function bytesOf(path: string): Buffer {
  const file = files.get(path);
  if (!file) throw notFound(path, 'open');
  return Buffer.from(file.content as string);
}

export function statOf(path: string): Stats {
  const file = files.get(path);
  if (!file && !isDirectory(path)) throw notFound(path, 'stat');
  return {
    size: file ? bytesOf(path).length : 0,
    mtimeMs: file?.mtimeMs ?? 0,
    isFile: () => file !== undefined,
    isDirectory: () => file === undefined,
  };
}

export const exists = (path: string): boolean => files.has(path) || isDirectory(path);

export const isFile = (path: string): boolean => files.has(path);

/** What is directly in a directory */
export function entriesOf(path: string) {
  if (!isDirectory(path)) throw notFound(path, 'scandir');
  const start = inDirectory(path);
  const names = [...files.keys()]
    .filter(file => file.startsWith(start))
    .map(file => file.slice(start.length).split('/')[0]);
  return [...new Set(names)].sort().map(name => {
    const { isFile, isDirectory } = statOf(start + name);
    return { name, isFile, isDirectory };
  });
}
