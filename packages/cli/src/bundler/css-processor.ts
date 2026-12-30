/**
 * CSS Processor Module
 *
 * Combines multiple CSS files into a single string, rewriting all url()
 * references to point to the bundle's asset paths or inline data URIs.
 * Optionally minifies the combined CSS output.
 */

import * as path from 'node:path';
import { rewriteCssAddresses } from '@eligian/language';
import { isLocalAddress } from '@eligian/shared-utils';
import { Effect } from 'effect';
import { inlineCssImports } from './css-imports.js';
import { type AssetManifest, CSSProcessError } from './types.js';
import { bundledAddress, resolveAddress } from './url-utils.js';

/**
 * Options for CSS processing
 */
interface CSSProcessOptions {
  /**
   * Whether to minify the combined CSS output
   * @default false
   */
  minify?: boolean;
}

/**
 * Minify CSS content using esbuild
 *
 * @param css - CSS content to minify
 * @returns Minified CSS string
 */
export async function minifyCSS(css: string): Promise<string> {
  const esbuild = await import('esbuild');
  const result = await esbuild.transform(css, {
    loader: 'css',
    minify: true,
  });
  return result.code;
}

/**
 * Rewrite a single CSS file's URLs based on asset manifest
 *
 * @param cssContent - CSS content string
 * @param cssFilePath - Absolute path to the CSS file (for resolving relative URLs)
 * @param manifest - Asset manifest containing resolved paths and inline decisions
 * @returns Processed CSS string with rewritten URLs
 */
export function rewriteCSSUrls(
  cssContent: string,
  cssFilePath: string,
  manifest: AssetManifest
): string {
  if (!cssContent || cssContent.trim() === '') {
    return cssContent;
  }

  return rewriteCssAddresses(cssContent, address => {
    if (!isLocalAddress(address)) return undefined;
    const { absolutePath, suffix } = resolveAddress(address, cssFilePath);

    // An asset that is not in the manifest stays as written: the collector reports it
    const asset = manifest.assets.get(absolutePath);
    return asset && bundledAddress(asset, suffix);
  });
}

/**
 * Process CSS files: combine, rewrite URLs, optionally minify
 *
 * Combines multiple CSS files in order, adding source comments for debugging,
 * writes the local stylesheets they `@import` out in their place, rewrites all url() references based on the asset manifest, and optionally
 * minifies the output.
 *
 * @param cssFiles - Array of absolute CSS file paths (in order)
 * @param manifest - Asset manifest with inline decisions
 * @param basePath - Base path for resolving relative references
 * @param options - Processing options (minify, etc.)
 * @returns Effect that resolves to processed CSS string
 */
export function processCSS(
  cssFiles: string[],
  manifest: AssetManifest,
  _basePath: string,
  options?: CSSProcessOptions
): Effect.Effect<string, CSSProcessError> {
  return Effect.gen(function* () {
    if (cssFiles.length === 0) {
      return '';
    }

    const parts: string[] = [];
    const remoteImports: string[] = [];

    for (const cssFilePath of cssFiles) {
      // Read the CSS file and what it imports, rewriting the URLs of each
      const inlined = yield* Effect.tryPromise({
        try: () =>
          inlineCssImports(cssFilePath, (css, file) => rewriteCSSUrls(css, file, manifest)),
        catch: error =>
          error instanceof CSSProcessError
            ? error
            : new CSSProcessError(`Failed to process ${cssFilePath}: ${error}`, cssFilePath),
      });
      remoteImports.push(...inlined.remoteImports);

      // Get filename for source comment (only if not minifying)
      if (!options?.minify) {
        const fileName = path.basename(cssFilePath);
        parts.push(`/* === Source: ${fileName} === */`);
      }

      parts.push(inlined.css);

      // Add spacing between files (only if not minifying)
      if (!options?.minify) {
        parts.push('');
      }
    }

    // An @import only counts before every other rule
    let result = [...new Set(remoteImports), ...parts].join('\n').trim();

    // Minify if requested
    if (options?.minify) {
      result = yield* Effect.tryPromise({
        try: () => minifyCSS(result),
        catch: error => new CSSProcessError(`CSS minification failed: ${error}`),
      });
    }

    return result;
  });
}
