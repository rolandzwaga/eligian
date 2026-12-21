/**
 * Spec 060 phase 4 (FR-020, C-7): the first lines of a shader file for the hover.
 *
 * Read asynchronously with `node:fs/promises` at hover time (the language
 * services may run on an empty Langium file system); nothing is cached.
 */

import { readFile } from 'node:fs/promises';
import { stripBom } from '../utils/shader-imports.js';
import { SHADER_HOVER_LINES, type ShaderHead } from './hover-builders.js';

/**
 * The first `maxLines` lines of the file at `absolutePath` (one leading BOM
 * stripped), and whether more follow; the empty line after a final newline
 * does not count. `undefined` when the file cannot be read (missing, a
 * directory, unreadable).
 */
export async function readShaderHead(
  absolutePath: string,
  maxLines = SHADER_HOVER_LINES
): Promise<ShaderHead | undefined> {
  let text: string;
  try {
    text = await readFile(absolutePath, 'utf8');
  } catch {
    return undefined;
  }
  const lines = stripBom(text).split(/\r?\n/);
  if (lines.length > 1 && lines[lines.length - 1] === '') lines.pop();
  return { lines: lines.slice(0, maxLines), more: lines.length > maxLines };
}
