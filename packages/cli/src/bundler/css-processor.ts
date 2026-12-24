/**
 * CSS Processor Module
 *
 * Combines multiple CSS files into a single string, rewriting all url()
 * references to point to the bundle's asset paths or inline data URIs.
 * Optionally minifies the combined CSS output.
 */

import * as path from 'node:path';
import { Effect } from 'effect';
import { inlineCssImports } from './css-imports.js';
import { type AssetManifest, CSSProcessError } from './types.js';
import { isDataUri, isExternalUrl, isFragmentOnlyUrl, resolveCssUrlFile } from './url-utils.js';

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
 * URL regex pattern for matching url() in CSS
 * Matches: url("..."), url('...'), url(...)
 */
const URL_REGEX = /url\(\s*(['"]?)([^'")]+)\1\s*\)/g;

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

  return cssContent.replace(URL_REGEX, (match, _quote, url: string) => {
    const trimmedUrl = url.trim();

    // Skip external URLs and data URIs
    if (isExternalUrl(trimmedUrl) || isDataUri(trimmedUrl)) {
      return match;
    }

    // Fragment-only references (e.g. SVG url(#grad)) are not files
    if (isFragmentOnlyUrl(trimmedUrl)) {
      return match;
    }

    // Resolve the URL to an absolute path (query/fragment stripped, percent-decoded)
    const { absolutePath: resolvedPath, suffix } = resolveCssUrlFile(trimmedUrl, cssFilePath);

    // Look up in manifest
    const asset = manifest.assets.get(resolvedPath);

    if (!asset) {
      // Asset not in manifest - leave unchanged
      // Error will be reported elsewhere during asset collection
      return match;
    }

    // If asset should be inlined and has data URI, use it. Keep a #fragment (SVG
    // sprite / filter / mask references such as icons.svg#home depend on it); a
    // ?query means nothing for a data URI, so it is dropped.
    if (asset.inline && asset.dataUri) {
      const hashIndex = suffix.indexOf('#');
      const fragment = hashIndex >= 0 ? suffix.slice(hashIndex) : '';
      return `url('${asset.dataUri}${fragment}')`;
    }

    // Otherwise use the output path, preserving any ?query / #fragment
    return `url('${asset.outputPath}${suffix}')`;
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
