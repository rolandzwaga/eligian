/**
 * Asset Type Inference
 *
 * Infers asset type from file extension.
 *
 * @module utils/asset-type-inferrer
 */

import { inferAssetType } from '../../utils/asset-type-inference.js';
import { getFileExtension } from '../../utils/path-utils.js';
import type { AssetType } from '../types/typir-types.js';

/**
 * Infer asset type from file extension
 *
 * Supported extensions:
 * - CSS: .css
 * - HTML: .html, .htm
 * - Media: every audio and video extension of shared-utils' `fileType`
 * - Shader: .frag, .vert, .glsl (spec 060 phase 4)
 *
 * Unknown extensions default to 'html'.
 *
 * @param path - File path (relative or absolute)
 * @returns Inferred asset type
 *
 * @example
 * ```typescript
 * inferAssetTypeFromExtension('./styles.css')  // Returns: 'css'
 * inferAssetTypeFromExtension('./video.mp4')   // Returns: 'media'
 * inferAssetTypeFromExtension('./layout.html') // Returns: 'html'
 * inferAssetTypeFromExtension('./unknown.txt') // Returns: 'html' (default)
 * ```
 */
export function inferAssetTypeFromExtension(path: string): AssetType {
  return inferAssetType(path) ?? (getFileExtension(path) === 'ogg' ? 'media' : 'html');
}
