/** `node:fs/promises` for the language server in a browser (see fs.ts) */
import type { Buffer } from 'buffer';
import { bytesOf, entriesOf, exists, statOf } from './files.js';

export async function readFile(path: string, encoding?: unknown): Promise<string | Buffer> {
  const bytes = bytesOf(path);
  return encoding ? bytes.toString('utf8') : bytes;
}

export const stat = async (path: string) => statOf(path);

export async function access(path: string): Promise<void> {
  if (!exists(path)) statOf(path);
}

export async function readdir(path: string, options?: { readonly withFileTypes?: boolean }) {
  const entries = entriesOf(path);
  return options?.withFileTypes ? entries : entries.map(({ name }) => name);
}

export async function writeFile(path: string): Promise<never> {
  throw Object.assign(new Error(`EROFS: read-only file system, open '${path}'`), { code: 'EROFS' });
}
