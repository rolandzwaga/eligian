/**
 * Pipeline: where an imported library file is.
 *
 * A module of its own, without the services or the compiler: the language server's builder, scope
 * provider and validators need it too, and the services are made of those.
 */

import * as path from 'node:path';
import { URI } from 'langium';

/**
 * T013: Resolve library path to absolute URI
 *
 * Converts a relative library import path to an absolute `file://` URI based
 * on the current document's location.
 *
 * Handles:
 * - Relative paths with ./ and ../ (`.` and `..` segments are collapsed, so a
 *   file always resolves to the same canonical URI regardless of the route
 *   taken to reach it; cycle detection in loadLibraryRecursive relies on this)
 * - Platform-specific path separators (Windows \ vs Unix /)
 * - Windows drive letters (kept, and `..` never climbs above the drive root)
 * - Normalization to file:// URIs
 */
export function resolveLibraryPath(currentDocUri: URI, importPath: string): URI {
  // Work on the URI path (always forward slashes, drive encoded as `/c:`)
  // rather than the platform fsPath, so the result never depends on the
  // process's current working directory or drive.
  const docPath = currentDocUri.path.startsWith('/')
    ? currentDocUri.path
    : `/${currentDocUri.path}`;
  const currentDir = path.posix.dirname(docPath);

  // Keep a Windows drive prefix (`/c:`) as the resolution root.
  const drive = /^\/[a-zA-Z]:(?=\/|$)/.exec(currentDir)?.[0] ?? '';
  const dirWithinDrive = currentDir.slice(drive.length) || '/';

  // Import paths are written with forward slashes; tolerate backslashes.
  const normalizedImportPath = importPath.replace(/\\/g, '/');

  // posix.resolve collapses `.`/`..` segments. dirWithinDrive is absolute,
  // so process.cwd() is never consulted.
  const resolvedPath = drive + path.posix.resolve(dirWithinDrive, normalizedImportPath);

  return URI.from({
    scheme: 'file',
    authority: currentDocUri.scheme === 'file' ? currentDocUri.authority : '',
    path: resolvedPath,
  });
}

/**
 * Canonical key for a library file, used for circular-dependency detection.
 *
 * Normalizes `.`/`..` segments and separators and, on Windows (case-insensitive
 * filesystem), lowercases the path so different spellings of the same file
 * compare equal.
 */
export function libraryPathKey(libraryUri: URI): string {
  const normalized = path.normalize(libraryUri.fsPath);
  return process.platform === 'win32' ? normalized.toLowerCase() : normalized;
}
