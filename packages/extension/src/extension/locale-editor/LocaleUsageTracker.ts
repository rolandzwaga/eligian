/**
 * Locale Usage Tracker
 *
 * Searches workspace for usage of translation keys in .eligian files.
 * Used to ask before a key that is in use is deleted or renamed.
 *
 * Feature 036 T064-T065: User Story 7 - Translation Key Usage Tracking
 * Constitution Principle I: Simplicity & Documentation
 */

import { blankComments, tokenize } from '@eligian/shared-utils/program-scan';
import * as vscode from 'vscode';

/**
 * Whether a source uses a translation key: every string that is the key, and
 * `@{key}`; not in a comment. A key reaches its element in many ways (`label key "…"`, the
 * controllers, an action's parameter), and a string that only looks like one costs a question.
 */
function usesKey(source: string, key: string): boolean {
  const template = `@{${key}}`;
  const code = blankComments(source);
  const tokens = tokenize(source);
  // The third argument of a LabelController is an attribute
  const isAttribute = (at: number) =>
    tokens[at - 1]?.text === ',' &&
    tokens[at - 3]?.text === ',' &&
    tokens[at - 4]?.text === 'LabelController';
  return (
    code.includes(template) ||
    tokens.some((token, at) => token.kind === 'string' && token.text === key && !isAttribute(at))
  );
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
 * - Finds the uses in each of them ({@link usesKey})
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
      if (usesKey(content, groupId)) usageFiles.push(fileUri);
    });
  } catch (error) {
    console.error('Failed to search workspace for translation key usage:', error);
  }

  return usageFiles;
}
