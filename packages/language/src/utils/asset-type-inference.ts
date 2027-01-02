/**
 * Asset Type Inference Utility
 *
 * Provides pure functions for inferring asset types from file extensions.
 * Used by import validators to determine whether explicit type override is needed.
 *
 * @module asset-type-inference
 */

import { fileType } from '@eligian/shared-utils';
import type { DefaultImport } from '../generated/ast.js';
import { getFileExtension } from './path-utils.js';

/**
 * Supported asset types for Eligian imports
 */
type AssetType = 'html' | 'css' | 'media' | 'shader';

/** What a default import brings in */
export const DEFAULT_IMPORT_TYPES: Readonly<Record<DefaultImport['type'], AssetType | 'json'>> = {
  layout: 'html',
  styles: 'css',
  provider: 'media',
  locales: 'json',
};

/**
 * File extension to asset type mapping
 *
 * Extensions are intentionally limited to unambiguous cases.
 * Ambiguous extensions (like .ogg) are excluded and require explicit type override.
 */
const EXTENSION_MAP: Record<string, AssetType> = {
  html: 'html',
  css: 'css',
  // GLSL sources, delivered to a renderer as Eligius templates (spec 060 phase 4)
  frag: 'shader',
  vert: 'shader',
  glsl: 'shader',
};

/**
 * Infers asset type from file path extension
 *
 * @param path - File path from import statement (e.g., './layout.html', '../theme.css')
 * @returns Asset type if extension is recognized, undefined otherwise
 *
 * **Behavior**:
 * - Case-insensitive: `.HTML` → `'html'`, `.CSS` → `'css'`
 * - Multiple extensions: Uses final extension (`.min.html` → `'html'`)
 * - Unknown extensions: Returns `undefined` (requires explicit `as type` suffix)
 * - Ambiguous extensions (`.ogg`): Returns `undefined` (requires explicit type)
 *
 * **Examples**:
 * ```typescript
 * inferAssetType('./file.html')      // → 'html'
 * inferAssetType('./file.HTML')      // → 'html' (case-insensitive)
 * inferAssetType('./file.css')       // → 'css'
 * inferAssetType('./file.mp4')       // → 'media'
 * inferAssetType('./globe.frag')     // → 'shader'
 * inferAssetType('./file.xyz')       // → undefined (unknown)
 * inferAssetType('./file.ogg')       // → undefined (ambiguous)
 * inferAssetType('./file.min.html')  // → 'html' (uses final extension)
 * ```
 */
export function inferAssetType(path: string | undefined): AssetType | undefined {
  // Handle undefined/empty path
  if (!path) return undefined;

  // Extract final extension (after last dot)
  const ext = getFileExtension(path);
  if (!ext) return undefined;

  // Look up in extension map
  if (EXTENSION_MAP[ext]) return EXTENSION_MAP[ext];

  // `.ogg` is ambiguous here: it could be audio or video
  const kind = ext === 'ogg' ? undefined : fileType(path)?.kind;
  return kind === 'video' || kind === 'audio' ? 'media' : undefined;
}
