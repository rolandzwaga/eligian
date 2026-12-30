/**
 * Locale Usage Tracker
 *
 * Searches workspace for usage of translation keys in .eligian files.
 * Used to show confirmation dialog when deleting translation keys that are in use.
 * Also provides detailed usage information for display in the locale editor.
 *
 * Feature 036 T064-T065: User Story 7 - Translation Key Usage Tracking
 * Feature 045 Phase 4F: Enhanced usage tracking (T056-T059)
 * Constitution Principle I: Simplicity & Documentation
 */

import { blankComments, tokenize } from '@eligian/shared-utils/program-scan';
import * as vscode from 'vscode';

/**
 * Detailed usage location information
 */
interface UsageLocation {
  filePath: string;
  fileName: string;
  line: number;
  column: number;
  preview: string; // Line preview for context
}

/**
 * Usage information for a single translation key
 */
interface KeyUsage {
  count: number;
  files: UsageLocation[];
}

/**
 * The offsets at which a source uses a translation key: every string that is the key, and
 * `@{key}`; not in a comment. A key reaches its element in many ways (`label key "…"`, the
 * controllers, an action's parameter), and a string that only looks like one costs a question.
 */
function keyUses(source: string, key: string): number[] {
  const template = `@{${key}}`;
  const code = blankComments(source);
  const tokens = tokenize(source);
  // The third argument of a LabelController is an attribute
  const isAttribute = (at: number) =>
    tokens[at - 1]?.text === ',' &&
    tokens[at - 3]?.text === ',' &&
    tokens[at - 4]?.text === 'LabelController';
  const uses = tokens
    .filter((token, at) => token.kind === 'string' && token.text === key && !isAttribute(at))
    .map(token => token.start);
  for (let at = code.indexOf(template); at >= 0; at = code.indexOf(template, at + 1)) uses.push(at);
  return uses.sort((a, b) => a - b);
}

/**
 * Visit every .eligian file in the workspace (excluding node_modules), invoking
 * `handler` with the file URI and its text content. Files that cannot be read
 * are skipped (logged, not thrown). Errors from `findFiles` propagate.
 */
async function forEachEligianFile(
  handler: (fileUri: vscode.Uri, content: string) => void
): Promise<void> {
  const files = await vscode.workspace.findFiles('**/*.eligian', '**/node_modules/**');

  for (const fileUri of files) {
    try {
      const document = await vscode.workspace.openTextDocument(fileUri);
      handler(fileUri, document.getText());
    } catch (error) {
      // Skip files that can't be read (permissions, etc.)
      console.error(`Failed to read file ${fileUri.fsPath}:`, error);
    }
  }
}

/**
 * T064: Search workspace for translation key usage
 *
 * Design:
 * - Uses vscode.workspace.findFiles to get all .eligian files
 * - Finds the uses in each of them ({@link keyUses})
 * - Returns array of file URIs where the translation key is used
 *
 * @param groupId - The translation key to search for
 * @returns Promise resolving to array of file URIs where translation key is used
 *
 * @example
 * const usageFiles = await searchWorkspace('welcome-title');
 * if (usageFiles.length > 0) {
 *   console.log(`Translation key used in ${usageFiles.length} files`);
 * }
 */
export async function searchWorkspace(groupId: string): Promise<vscode.Uri[]> {
  // Handle empty group ID
  if (!groupId || groupId.trim().length === 0) {
    return [];
  }

  const usageFiles: vscode.Uri[] = [];

  try {
    await forEachEligianFile((fileUri, content) => {
      if (keyUses(content, groupId).length > 0) usageFiles.push(fileUri);
    });
  } catch (error) {
    console.error('Failed to search workspace for translation key usage:', error);
  }

  return usageFiles;
}

/**
 * T057: Get detailed usage information for a translation key
 *
 * Returns detailed information about where a translation key is used,
 * including line numbers and preview text for the locale editor UI.
 *
 * @param translationKey - The translation key to search for
 * @returns Promise resolving to KeyUsage with detailed location information
 */
export async function getKeyUsageDetails(translationKey: string): Promise<KeyUsage> {
  // Handle empty key
  if (!translationKey || translationKey.trim().length === 0) {
    return { count: 0, files: [] };
  }

  const usageLocations: UsageLocation[] = [];

  try {
    await forEachEligianFile((fileUri, content) => {
      const fileName = fileUri.path.split('/').pop() || fileUri.fsPath;
      const lines = content.split('\n');
      for (const offset of keyUses(content, translationKey)) {
        const before = content.slice(0, offset).split('\n');
        usageLocations.push({
          filePath: fileUri.fsPath,
          fileName,
          line: before.length, // 1-indexed
          column: before[before.length - 1]!.length + 1,
          preview: lines[before.length - 1]!.trim().substring(0, 100), // Trim and limit preview
        });
      }
    });
  } catch (error) {
    console.error('Failed to get usage details for translation key:', error);
  }

  return {
    count: usageLocations.length,
    files: usageLocations,
  };
}

/**
 * T058: Format usage count for badge display
 */
export function formatUsageCount(count: number): string {
  if (count === 0) return '';
  if (count > 99) return '99+';
  return count.toString();
}

/**
 * T059: Format usage tooltip text
 */
export function formatUsageTooltip(usage: KeyUsage | undefined): string {
  if (!usage || usage.count === 0) {
    return 'Not used in any .eligian files';
  }
  const fileCount = new Set(usage.files.map(f => f.filePath)).size;
  if (usage.count === 1) {
    return `Used 1 time in ${usage.files[0].fileName}`;
  }
  return `Used ${usage.count} times across ${fileCount} file${fileCount > 1 ? 's' : ''}`;
}
