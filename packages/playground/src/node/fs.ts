/**
 * `node:fs` for the language server in a browser, on the files in memory. Only what the server uses:
 * esbuild refuses an import that is not here, so a new use of Node shows in the build.
 */
import type { Buffer } from 'buffer';
import { bytesOf, entriesOf, exists, statOf } from './files.js';
import * as promises from './fs-promises.js';

export { promises };
export const constants = { F_OK: 0, R_OK: 4 };

type Encoding = string | { readonly encoding?: string } | undefined;

export function readFileSync(path: string, encoding?: Encoding): string | Buffer {
  const bytes = bytesOf(path);
  return encoding ? bytes.toString('utf8') : bytes;
}

/** The frame has these, or loads them (src/packages.ts), so a program does not miss them */
const PACKAGE = /\/node_modules\/(?:gsap|lottie-web)\/package\.json$/;

export const existsSync = (path: string): boolean => exists(path) || PACKAGE.test(path);

export function statSync(path: string, options?: { readonly throwIfNoEntry?: boolean }) {
  return options?.throwIfNoEntry === false && !exists(path) ? undefined : statOf(path);
}

/** With a callback, as Langium asks whether a file exists */
export function stat(path: string, done: (error: unknown) => void): void {
  promises.stat(path).then(() => done(null), done);
}

export function readdirSync(path: string, options?: { readonly withFileTypes?: boolean }) {
  const entries = entriesOf(path);
  return options?.withFileTypes ? entries : entries.map(({ name }) => name);
}

// ---- An open file: the length of a video or audio file is read from parts of it ----

const open = new Map<number, Buffer>();
let descriptors = 2;

export function openSync(path: string): number {
  open.set(++descriptors, bytesOf(path));
  return descriptors;
}

export const closeSync = (descriptor: number): void => {
  open.delete(descriptor);
};

export const fstatSync = (descriptor: number) => ({ size: openFile(descriptor).length });

export function readSync(
  descriptor: number,
  target: Buffer,
  offset: number,
  length: number,
  position: number
): number {
  return openFile(descriptor).copy(target, offset, position, position + length);
}

function openFile(descriptor: number): Buffer {
  const bytes = open.get(descriptor);
  if (!bytes) throw Object.assign(new Error('EBADF: bad file descriptor'), { code: 'EBADF' });
  return bytes;
}
