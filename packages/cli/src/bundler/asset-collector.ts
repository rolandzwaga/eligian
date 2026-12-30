/**
 * Asset Collector Module
 *
 * Collects all assets referenced in CSS files and configuration,
 * building a manifest for the bundler. Resolves relative paths and
 * determines which assets should be inlined vs copied.
 */

import { createHash } from 'node:crypto';
import * as fs from 'node:fs/promises';
import * as path from 'node:path';
import {
  type ConfigFileOrigin,
  configFiles,
  cssAddresses,
  mapConfigFiles,
} from '@eligian/language';
import { fileType, isLocalAddress, splitAddress } from '@eligian/shared-utils';
import { Effect } from 'effect';
import type { IEngineConfiguration } from 'eligius';
import { maskLocalCssImports } from './css-imports.js';
import {
  type AssetEntry,
  type AssetManifest,
  AssetNotFoundError,
  type AssetSource,
  CSSProcessError,
  canInline,
  getMimeType,
} from './types.js';
import { bundledAddress, resolveAddress } from './url-utils.js';

/**
 * Options for asset collection
 */
export interface CollectOptions {
  /**
   * Threshold in bytes for inlining images
   * Images smaller than this will be inlined as base64 data URIs
   * Set to 0 to disable inlining entirely
   */
  inlineThreshold: number;
}

/** What each kind of reference in the configuration is in the manifest, in the order of collecting */
const ORIGINS: ReadonlyMap<ConfigFileOrigin, AssetSource['type']> = new Map([
  ['settings', 'config'],
  ['data', 'config'],
  ['layout', 'html-url'],
  ['content', 'config'],
]);

/**
 * CSS URL reference with line number
 */
interface CSSUrlRef {
  /** The URL path extracted from url() */
  url: string;
  /** 1-indexed line number where the URL was found */
  line: number;
}

/**
 * Extract url() references from CSS content with line numbers
 *
 * Returns all local URLs with their line numbers (does not deduplicate).
 * Useful for error reporting with source locations.
 *
 * @param cssContent - CSS content string
 * @returns Array of { url, line } objects
 */
export function extractCSSUrlsWithLines(cssContent: string): CSSUrlRef[] {
  let line = 1;
  let counted = 0;
  return cssAddresses(cssContent)
    .filter(({ address }) => isLocalAddress(address))
    .map(({ address, start }) => {
      for (; counted < start; counted++) if (cssContent[counted] === '\n') line++;
      return { url: address, line };
    });
}

/**
 * Extract url() references from CSS content
 *
 * Returns unique, local URLs only (skips external and data URIs)
 *
 * @param cssContent - CSS content string
 * @returns Array of unique URL references
 */
export function extractCSSUrls(cssContent: string): string[] {
  return [...new Set(extractCSSUrlsWithLines(cssContent).map(({ url }) => url))];
}

/** The file that a reference in the configuration names: relative to the directory of the program */
const fileOf = (address: string, basePath: string): string =>
  path.resolve(basePath, splitAddress(address).file);

/**
 * Point the references in the configuration at the files of the bundle (`assets/intro.mp4`), or
 * put the inlined ones in it, instead of the original source paths.
 */
export function rewriteConfigAssetRefs(
  config: IEngineConfiguration,
  manifest: AssetManifest,
  basePath: string
): IEngineConfiguration {
  return mapConfigFiles(config, address => {
    const asset = manifest.assets.get(fileOf(address, basePath));
    return asset ? bundledAddress(asset, splitAddress(address).suffix) : undefined;
  });
}

/**
 * Determine if an asset should be inlined based on size and type
 *
 * @param extension - File extension (e.g., ".png")
 * @param size - File size in bytes
 * @param threshold - Size threshold for inlining
 * @returns true if the asset should be inlined
 */
function shouldInlineAsset(extension: string, size: number, threshold: number): boolean {
  return canInline(extension) && threshold > 0 && size <= threshold;
}

/**
 * Tracking structure for output path collisions
 */
interface OutputPathTracker {
  /**
   * Map of output path -> source path that claimed it
   */
  usedPaths: Map<string, string>;

  /**
   * List of detected collisions for logging
   */
  collisions: Array<{
    fileName: string;
    source1: string;
    source2: string;
    resolvedPath: string;
  }>;
}

/**
 * Generate a unique output filename for an asset, handling collisions
 *
 * If two different source files have the same filename, adds an 8-character
 * hash suffix to distinguish them.
 *
 * @param sourcePath - Absolute path to the source file
 * @param tracker - Tracker for used output paths and collisions
 * @returns Output path relative to bundle root (e.g., "assets/hero.png" or "assets/hero-a1b2c3d4.png")
 */
export function generateUniqueOutputPath(sourcePath: string, tracker: OutputPathTracker): string {
  const fileName = path.basename(sourcePath);
  const baseName = path.basename(fileName, path.extname(fileName));
  const ext = path.extname(fileName);

  let outputPath = `assets/${fileName}`;

  // Check for collision with a different source file
  const existingSource = tracker.usedPaths.get(outputPath);
  if (existingSource && existingSource !== sourcePath) {
    // Collision detected - add hash from source path
    const hash = createHash('md5').update(sourcePath).digest('hex').slice(0, 8);
    outputPath = `assets/${baseName}-${hash}${ext}`;

    // Track collision for logging
    tracker.collisions.push({
      fileName,
      source1: existingSource,
      source2: sourcePath,
      resolvedPath: outputPath,
    });
  }

  tracker.usedPaths.set(outputPath, sourcePath);
  return outputPath;
}

/**
 * Create a new output path tracker
 */
export function createOutputPathTracker(): OutputPathTracker {
  return {
    usedPaths: new Map(),
    collisions: [],
  };
}

/**
 * Log any detected collisions as warnings
 */
function logCollisionWarnings(tracker: OutputPathTracker): void {
  for (const collision of tracker.collisions) {
    console.warn(`⚠ Asset filename collision detected: ${collision.fileName}`);
    console.warn(`  Source 1: ${collision.source1}`);
    console.warn(`  Source 2: ${collision.source2}`);
    console.warn(`  Resolved to: ${collision.resolvedPath}`);
  }
}

/**
 * Create a base64 data URI for a file
 *
 * @param filePath - Absolute path to the file
 * @param mimeType - MIME type of the file
 * @returns Base64 data URI string
 */
async function createDataUri(filePath: string, mimeType: string): Promise<string> {
  const content = await fs.readFile(filePath);
  const base64 = content.toString('base64');
  return `data:${mimeType};base64,${base64}`;
}

/**
 * Append a source reference to an existing asset entry, if one is already
 * tracked for the given path.
 *
 * @returns true if the asset was already present (source appended); false if
 *   the caller must create and register a new entry. Returning early on `true`
 *   preserves the original behavior of only reading/inlining files for new
 *   assets.
 */
function tryAppendAssetSource(
  assets: Map<string, AssetEntry>,
  absolutePath: string,
  source: AssetSource
): boolean {
  const existing = assets.get(absolutePath);
  if (existing) {
    existing.sources.push(source);
    return true;
  }
  return false;
}

/**
 * Collect all assets from CSS files and configuration
 *
 * Walks through CSS files extracting url() references, resolves paths,
 * reads file metadata, and builds an asset manifest with inline decisions.
 * Detects and handles filename collisions by adding hash suffixes.
 *
 * @param config - Compiled Eligius configuration
 * @param cssFiles - Array of absolute CSS file paths
 * @param basePath - Base path for resolving relative references
 * @param options - Collection options (inline threshold)
 * @returns Effect that resolves to AssetManifest
 */
export function collectAssets(
  config: IEngineConfiguration,
  cssFiles: string[],
  basePath: string,
  options: CollectOptions
): Effect.Effect<AssetManifest, AssetNotFoundError | CSSProcessError> {
  return Effect.gen(function* () {
    const assets = new Map<string, AssetEntry>();
    const pathTracker = createOutputPathTracker();

    // Collect assets from CSS files
    for (const cssFilePath of cssFiles) {
      // Read CSS file
      const cssContent = yield* Effect.tryPromise({
        try: () => fs.readFile(cssFilePath, 'utf-8'),
        catch: error =>
          new CSSProcessError(`Failed to read CSS file: ${cssFilePath}: ${error}`, cssFilePath),
      });

      // Extract URLs from CSS with line numbers for better error reporting
      const urlRefs = extractCSSUrlsWithLines(maskLocalCssImports(cssContent));

      // Process each URL
      for (const { url: urlRef, line } of urlRefs) {
        // Strip ?query / #fragment and percent-decode to get the real file path
        const { absolutePath } = resolveAddress(urlRef, cssFilePath);

        // Check if asset exists (include source location in error)
        const stat = yield* Effect.tryPromise({
          try: () => fs.stat(absolutePath),
          catch: () =>
            new AssetNotFoundError(absolutePath, cssFilePath, {
              file: cssFilePath,
              line,
              column: 0, // Column requires more complex parsing
            }),
        });

        const extension = path.extname(absolutePath);
        const mimeType = getMimeType(extension);
        const shouldInline = shouldInlineAsset(extension, stat.size, options.inlineThreshold);

        // Create or update asset entry
        const source: AssetSource = {
          file: cssFilePath,
          type: 'css-url',
          line,
        };
        if (tryAppendAssetSource(assets, absolutePath, source)) {
          continue;
        }

        let dataUri: string | undefined;
        if (shouldInline) {
          dataUri = yield* Effect.tryPromise({
            try: () => createDataUri(absolutePath, mimeType),
            catch: () =>
              new CSSProcessError(`Failed to read asset: ${absolutePath}`, cssFilePath, line),
          });
        }

        const entry: AssetEntry = {
          originalRef: urlRef,
          sourcePath: absolutePath,
          outputPath: generateUniqueOutputPath(absolutePath, pathTracker),
          size: stat.size,
          inline: shouldInline,
          dataUri,
          mimeType,
          sources: [source],
        };

        assets.set(absolutePath, entry);
      }
    }

    // Collect the files of the configuration: media, loadJson, the layout, and what operations show
    const { files, computed } = configFiles(config);
    // What operations show last: a picture that the CSS or the layout has too is inlined as there
    const ordered = [...ORIGINS].flatMap(([origin]) => files.filter(f => f.origin === origin));
    const notFound = new Set<string>();

    for (const { address, origin } of ordered) {
      const absolutePath = fileOf(address, basePath);
      const referrer = origin === 'layout' ? 'layoutTemplate' : 'configuration';

      // Check if asset exists. What an operation shows is told from its text, so it only warns
      const stat = yield* Effect.tryPromise({
        try: () => fs.stat(absolutePath),
        catch: () => new AssetNotFoundError(absolutePath, referrer),
      }).pipe(
        Effect.catch(error =>
          origin === 'content' ? Effect.succeed(undefined) : Effect.fail(error)
        )
      );
      if (!stat?.isFile()) {
        if (origin !== 'content') {
          return yield* Effect.fail(new AssetNotFoundError(absolutePath, referrer));
        }
        // What starts with `/` comes from the server of the page
        if (!address.startsWith('/')) notFound.add(address);
        continue;
      }

      const source: AssetSource = { file: referrer, type: ORIGINS.get(origin) ?? 'config' };
      if (tryAppendAssetSource(assets, absolutePath, source)) {
        continue;
      }

      const extension = path.extname(absolutePath);
      const mimeType = getMimeType(extension);
      // Captions always are inlined: a browser loads them only from the origin of the page, which a
      // page opened from disk does not have. What operations show can be in the config many times
      const inline =
        fileType(absolutePath)?.kind === 'captions' ||
        (origin === 'layout' && shouldInlineAsset(extension, stat.size, options.inlineThreshold));

      assets.set(absolutePath, {
        originalRef: address,
        sourcePath: absolutePath,
        outputPath: generateUniqueOutputPath(absolutePath, pathTracker),
        size: stat.size,
        inline,
        ...(inline
          ? {
              dataUri: yield* Effect.tryPromise({
                try: () => createDataUri(absolutePath, mimeType),
                catch: () => new AssetNotFoundError(absolutePath, referrer),
              }),
            }
          : {}),
        mimeType,
        sources: [source],
      });
    }

    for (const address of notFound) {
      console.warn(`⚠ Not in the bundle: ${address} does not exist`);
    }
    for (const address of new Set(computed.map(({ address }) => address))) {
      console.warn(
        `⚠ Not in the bundle: ${address}, an address that is put together while the presentation plays`
      );
    }

    // Log any collision warnings
    logCollisionWarnings(pathTracker);

    const manifest: AssetManifest = {
      assets,
      combinedCSS: '', // Will be filled by css-processor
      cssSourceFiles: cssFiles,
    };

    return manifest;
  });
}
