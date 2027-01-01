/**
 * CSS `@import` for bundles.
 *
 * A bundle carries its CSS in one `<style>` element, so a local stylesheet that
 * another one imports is written out in the place of the `@import`, inside the
 * conditions of the rule (`layer(…)`, `supports(…)`, a media query). Remote
 * imports stay; they only count at the top of a stylesheet, so they move there.
 */

import * as fs from 'node:fs/promises';
import * as path from 'node:path';
import { readImportTarget } from '@eligian/language';
import { isLocalAddress, splitAddress, stripBom } from '@eligian/shared-utils';
import { CSSProcessError } from './types.js';

interface CssImport {
  /** Offsets of the whole rule, its semicolon included */
  readonly start: number;
  readonly end: number;
  readonly url: string;
  /** What follows the address: `layer(base) screen` */
  readonly conditions: string;
}

/**
 * Replace CSS comments with spaces of the same length (newlines preserved) so
 * that offsets and line numbers are unchanged while url() inside comments is
 * ignored. String literals are respected, so `"/*"` is not treated as a comment.
 */
function maskCssComments(css: string): string {
  let out = '';
  let i = 0;
  while (i < css.length) {
    const ch = css[i];
    if (ch === '"' || ch === "'") {
      let j = i + 1;
      while (j < css.length && css[j] !== ch && css[j] !== '\n') {
        j += css[j] === '\\' ? 2 : 1;
      }
      const end = Math.min(j + 1, css.length);
      out += css.slice(i, end);
      i = end;
    } else if (ch === '/' && css[i + 1] === '*') {
      const close = css.indexOf('*/', i + 2);
      const end = close === -1 ? css.length : close + 2;
      out += css.slice(i, end).replace(/[^\r\n]/g, ' ');
      i = end;
    } else {
      out += ch;
      i++;
    }
  }
  return out;
}

/** What may stand before or between the imports of a stylesheet: `@charset`, `@layer` */
const HEAD_RULE = /\s*@(?:charset|layer)\b[^;{]*;/iy;
const IMPORT = /\s*@import(?![\w-])/iy;
const CONDITIONS = /([^;]*)(?:;|$)/y;

/** The `@import` rules of a stylesheet: only those before its first other rule count. */
export function findCssImports(css: string): CssImport[] {
  const masked = maskCssComments(css).replace(/^\uFEFF/, ' ');
  const imports: CssImport[] = [];
  let at = 0;
  const next = (pattern: RegExp) => {
    pattern.lastIndex = at;
    const match = pattern.exec(masked);
    if (match) at = pattern.lastIndex;
    return match;
  };
  while (true) {
    if (next(HEAD_RULE)) continue;
    const rule = next(IMPORT);
    const target = rule && readImportTarget(masked, at);
    if (!target) return imports;
    const start = at - rule[0].trimStart().length;
    at = target.after;
    const conditions = next(CONDITIONS)?.[1].trim() ?? '';
    imports.push({ start, end: at, url: target.address, conditions });
  }
}

const isLocal = ({ url }: CssImport): boolean => isLocalAddress(url);

/** The stylesheet without its local `@import` rules, every other character in its place. */
export function maskLocalCssImports(css: string): string {
  let masked = css;
  for (const rule of findCssImports(css).filter(isLocal)) {
    const blank = css.slice(rule.start, rule.end).replace(/[^\r\n]/g, ' ');
    masked = masked.slice(0, rule.start) + blank + masked.slice(rule.end);
  }
  return masked;
}

/** `css` inside the conditions of the `@import` that brought it. */
function conditioned(css: string, conditions: string): string {
  const parts =
    /^(?:(layer)(?:\(([^)]*)\))?(?=\s|$))?\s*(?:supports\(((?:[^()]|\([^()]*\))*)\))?\s*(.*)$/is.exec(
      conditions
    );
  if (!parts) return css;
  const [, layer, layerName, supports, media] = parts;
  let result = css;
  if (layer) result = `@layer ${layerName ? `${layerName.trim()} ` : ''}{\n${result}\n}`;
  if (supports) {
    const condition = /^\s*(?:\(|not\b|selector\()/i.test(supports) ? supports : `(${supports})`;
    result = `@supports ${condition} {\n${result}\n}`;
  }
  return media ? `@media ${media} {\n${result}\n}` : result;
}

export interface InlinedCss {
  /** The stylesheet with its local imports written out, without its remote imports */
  readonly css: string;
  /** The remote `@import` rules, in order */
  readonly remoteImports: readonly string[];
  /** Every stylesheet read, the imported ones first */
  readonly files: readonly string[];
}

/**
 * Read a stylesheet and write its local imports out. `transform` runs on the
 * text of every file, with that file's path (relative addresses in an imported
 * stylesheet are relative to that stylesheet). An import cycle is cut.
 */
export async function inlineCssImports(
  file: string,
  transform: (css: string, file: string) => string = css => css,
  importedBy: readonly string[] = []
): Promise<InlinedCss> {
  let source: string;
  try {
    source = stripBom(await fs.readFile(file, 'utf-8'));
  } catch (error) {
    const importer = importedBy[importedBy.length - 1];
    throw new CSSProcessError(
      `Failed to read CSS file: ${file}${importer ? ` (imported by ${importer})` : ''}: ${error}`,
      importer ?? file
    );
  }

  let css = '';
  let done = 0;
  const remoteImports: string[] = [];
  const files: string[] = [];
  const chain = [...importedBy, file];
  for (const rule of findCssImports(source)) {
    css += transform(source.slice(done, rule.start), file);
    done = rule.end;
    if (!isLocal(rule)) {
      remoteImports.push(source.slice(rule.start, rule.end));
      continue;
    }
    const target = path.resolve(path.dirname(file), splitAddress(rule.url).file);
    if (chain.includes(target)) continue;
    const imported = await inlineCssImports(target, transform, chain);
    css += conditioned(imported.css.trim(), rule.conditions);
    remoteImports.push(...imported.remoteImports);
    files.push(...imported.files);
  }
  css += transform(source.slice(done), file);
  return { css, remoteImports, files: [...new Set([...files, file])] };
}
