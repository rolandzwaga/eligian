import * as path from 'node:path';
import { addressOf, splitAddress } from '@eligian/shared-utils';
import type { AssetEntry } from './types.js';

/**
 * The file that an address in a stylesheet or a layout names, and its `?query` and `#fragment`
 * (to put behind the new address).
 */
export function resolveAddress(
  address: string,
  containingFile: string
): { readonly absolutePath: string; readonly suffix: string } {
  const { file, suffix } = splitAddress(address);
  return { absolutePath: path.resolve(path.dirname(containingFile), file), suffix };
}

/**
 * The address of an asset in the bundle: its data URI when it is inlined, otherwise its file. A
 * `#fragment` stays, since the parts of an SVG (`icons.svg#home`) depend on it; a `?query` means
 * nothing for a data URI.
 */
export function bundledAddress(asset: AssetEntry, suffix: string): string {
  return asset.inline && asset.dataUri
    ? `${asset.dataUri}${/#.*$/s.exec(suffix)?.[0] ?? ''}`
    : `${addressOf(asset.outputPath)}${suffix}`;
}
