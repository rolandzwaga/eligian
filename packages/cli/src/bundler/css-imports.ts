/**
 * CSS `@import` for bundles.
 *
 * A bundle carries its CSS in one `<style>` element, so a local stylesheet that
 * another one imports is written out in the place of the `@import`, inside the
 * conditions of the rule (`layer(…)`, `supports(…)`, a media query). Remote
 * imports stay; they only count at the top of a stylesheet, so they move there.
 */

import * as fs from 'node:fs/promises';
import { CSSProcessError } from './types.js';
import { isDataUri, isExternalUrl, maskCssComments, resolveCssUrlFile } from './url-utils.js';

interface CssImport {
  /** Offsets of the whole rule, its semicolon included */
  readonly start: number;
  readonly end: number;
  readonly url: string;
  /** What follows the address: `layer(base) screen` */
  readonly conditions: string;
}

/** One statement that may stand before or between the imports of a stylesheet. */
const HEAD =
  /\s*(?:@import\s*(?:url\(\s*(?:"([^"]*)"|'([^']*)'|([^)"']*))\s*\)|"([^"]*)"|'([^']*)')([^;]*)(?:;|$)|@(?:charset|layer)\b[^;{]*;)/iy;

/** The `@import` rules of a stylesheet: only those before its first other rule count. */
export function findCssImports(css: string): CssImport[] {
  const masked = maskCssComments(css).replace(/^\uFEFF/, ' ');
  const imports: CssImport[] = [];
  HEAD.lastIndex = 0;
  for (let match = HEAD.exec(masked); match; match = HEAD.exec(masked)) {
    const url = match.slice(1, 6).find(part => part !== undefined);
    if (url === undefined) continue;
    const end = HEAD.lastIndex;
    imports.push({
      start: end - match[0].trimStart().length,
      end,
      url: url.trim(),
      conditions: match[6].trim(),
    });
  }
  return imports;
}

function isLocal({ url }: CssImport): boolean {
  return url !== '' && !isExternalUrl(url) && !isDataUri(url);
}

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
    source = await fs.readFile(file, 'utf-8');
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
    const target = resolveCssUrlFile(rule.url, file).absolutePath;
    if (chain.includes(target)) continue;
    const imported = await inlineCssImports(target, transform, chain);
    css += conditioned(imported.css.trim(), rule.conditions);
    remoteImports.push(...imported.remoteImports);
    files.push(...imported.files);
  }
  css += transform(source.slice(done), file);
  return { css, remoteImports, files: [...new Set([...files, file])] };
}
