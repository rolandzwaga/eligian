/**
 * LocaleLinkProvider.ts - Clickable links for locale imports
 *
 * Purpose: Make locale import paths clickable to open in Locale Editor.
 * This is better than DefinitionProvider because it doesn't trigger on hover.
 *
 * Constitution Principle I: Simplicity & Documentation
 */

import { stringsAfter } from '@eligian/shared-utils/program-scan';
import * as vscode from 'vscode';

/**
 * Provides clickable links for locale import statements.
 *
 * When the user Ctrl+Clicks on a locale import path, this provider:
 * 1. Detects the locale import line
 * 2. Creates a clickable range for the path
 * 3. Generates a command URI to open the file in Locale Editor
 *
 * @example
 * const provider = new LocaleLinkProvider();
 * context.subscriptions.push(
 *   vscode.languages.registerDocumentLinkProvider(
 *     { language: 'eligian' },
 *     provider
 *   )
 * );
 */
export class LocaleLinkProvider implements vscode.DocumentLinkProvider {
  /**
   * Provide document links for locale imports.
   *
   * @param document - The document to scan for links
   * @param token - Cancellation token
   * @returns Array of document links
   */
  public provideDocumentLinks(
    document: vscode.TextDocument,
    _token: vscode.CancellationToken
  ): vscode.DocumentLink[] {
    const links: vscode.DocumentLink[] = [];

    // Scan each line for locale imports
    for (let lineNum = 0; lineNum < document.lineCount; lineNum++) {
      const line = document.lineAt(lineNum);
      const text = line.text;
      for (const { text: relativePath, start, end } of stringsAfter(text, 'locales')) {
        // The path without its quotes
        const range = new vscode.Range(lineNum, start + 1, lineNum, end - 1);

        // Resolve the path to absolute URI
        const fileUri = this.resolveRelativePath(document.uri, relativePath);
        if (fileUri) {
          // Create a command URI to open with Locale Editor
          // Uses our custom command registered in main.ts
          const commandUri = vscode.Uri.parse(
            `command:eligian.openLocaleFile?${encodeURIComponent(JSON.stringify([fileUri.toString()]))}`
          );

          const link = new vscode.DocumentLink(range, commandUri);
          link.tooltip = 'Open in Locale Editor';
          links.push(link);
        }
      }
    }

    return links;
  }

  /**
   * Resolve relative path to absolute URI.
   *
   * @param documentUri - The URI of the document containing the import
   * @param relativePath - The relative path from the import statement
   * @returns The resolved absolute URI, or null if resolution fails
   */
  private resolveRelativePath(documentUri: vscode.Uri, relativePath: string): vscode.Uri | null {
    try {
      // Get the directory of the document
      const documentDir = vscode.Uri.joinPath(documentUri, '..');

      // Join with the relative path
      const resolvedUri = vscode.Uri.joinPath(documentDir, relativePath);

      return resolvedUri;
    } catch (error) {
      console.error(`Failed to resolve path ${relativePath}:`, error);
      return null;
    }
  }
}
