// biome-ignore-all lint/correctness/noUnusedPrivateClassMembers: bullshit
/**
 * LocaleEditorProvider.ts - Custom editor for locale JSON files
 *
 * Purpose: Provides a webview-based GUI for editing locale files without manually editing JSON.
 * Uses VSCode's CustomTextEditorProvider for automatic save/undo/redo integration.
 *
 * Constitution Principle I: Simplicity & Documentation
 * Constitution Principle VI: Functional Programming (immutable external API)
 *
 * Feature 045: Refactored to use ILocalesConfiguration format with KeyTreeNode[] for navigation.
 */

import * as fs from 'node:fs';
import * as path from 'node:path';
import type { ILocalesConfiguration } from 'eligius';
import * as vscode from 'vscode';
import { registerLocalePanel } from '../label-entry-creator.js';
import { LocaleFileWatcher } from './LocaleFileWatcher.js';
import { searchWorkspace } from './LocaleUsageTracker.js';
import { editorContent, localesText, parseLocalesConfiguration } from './locale-editor-utils.js';
import { handleWebviewMessage } from './locale-message-handler.js';
import type { LocaleToExtensionMessage, LocaleToWebviewMessage } from './types.js';

/**
 * Custom text editor provider for locale JSON files.
 *
 * Responsibilities:
 * - Create and manage webview for locale editing
 * - Parse JSON from TextDocument into ILocalesConfiguration
 * - Handle bidirectional messaging with webview
 * - Update TextDocument when webview sends changes
 * - Watch for external file changes and reload webview
 *
 * Architecture:
 * - Uses CustomTextEditorProvider (NOT CustomEditorProvider) for text-based editing
 * - VSCode's TextDocument is source of truth (automatic undo/redo/save)
 * - Webview displays and edits parsed JSON structure
 * - All changes flow: Webview → Provider → TextDocument → Webview (reload)
 *
 * @example
 * const provider = new LocaleEditorProvider(context.extensionUri);
 * context.subscriptions.push(
 *   vscode.window.registerCustomEditorProvider(
 *     'eligian.localeEditor',
 *     provider,
 *     { webviewOptions: { retainContextWhenHidden: true } }
 *   )
 * );
 */
export class LocaleEditorProvider implements vscode.CustomTextEditorProvider {
  // Track which documents are currently having a webview-originated edit applied
  // (keyed by document URI). Per-document so that one document's save cannot make
  // another document ignore its external changes.
  private applyingWebviewEdits = new Set<string>();

  // The last webview-originated edit per document: a save waits until it is in the document
  private lastEdits = new Map<string, Promise<void>>();

  // Current configuration state per document (keyed by document URI)
  private documentConfigs = new Map<string, ILocalesConfiguration>();

  // Last document text the webview is known to be in sync with (keyed by document URI).
  // The file watcher fires for the editor's own saves as well; comparing against this
  // lets it ignore events that carry no new content.
  private syncedTexts = new Map<string, string>();

  // Cached raw HTML template (static file, read lazily on first webview open)
  private htmlTemplate?: string;

  /**
   * Apply a webview-originated edit while flagging the document so the
   * onDidChangeTextDocument listener does not treat it as an external change.
   * The flag is always cleared — including when applyEdit rejects — so a failed
   * edit cannot permanently freeze external-change handling for the document.
   */
  private applyWebviewEdit(document: vscode.TextDocument, edit: vscode.WorkspaceEdit): void {
    const key = document.uri.toString();
    this.applyingWebviewEdits.add(key);
    const applied = vscode.workspace.applyEdit(edit).then(
      () => {
        this.applyingWebviewEdits.delete(key);
      },
      () => {
        this.applyingWebviewEdits.delete(key);
      }
    );
    this.lastEdits.set(key, Promise.resolve(applied));
  }

  /**
   * Save the document, reporting failure as `false` rather than letting the
   * thenable reject unobserved.
   */
  private async trySaveDocument(document: vscode.TextDocument): Promise<boolean> {
    try {
      await this.lastEdits.get(document.uri.toString());
      return await document.save();
    } catch (error) {
      console.error('Failed to save locale document:', error);
      return false;
    }
  }

  /**
   * Show a modal warning, swallowing any rejection (returns `undefined` so the
   * caller treats it as "not confirmed").
   */
  private async tryShowWarning(message: string, action: string): Promise<string | undefined> {
    try {
      return await vscode.window.showWarningMessage(message, { modal: true }, action);
    } catch (error) {
      console.error('Failed to show confirmation dialog:', error);
      return undefined;
    }
  }

  constructor(
    // Used in Phase 4 to resolve webview URIs
    private readonly extensionUri: vscode.Uri
  ) {}

  /**
   * Called when a custom editor is opened.
   *
   * @param document - The TextDocument being edited (label JSON file)
   * @param webviewPanel - The webview panel to display the editor UI
   * @param token - Cancellation token
   */
  public async resolveCustomTextEditor(
    document: vscode.TextDocument,
    webviewPanel: vscode.WebviewPanel,
    _token: vscode.CancellationToken
  ): Promise<void> {
    // T056/T057: A file this editor cannot show: say why, and offer the text editor
    const parseResult = parseLocalesConfiguration(document.getText());
    if (!parseResult.success) {
      const action = await vscode.window.showErrorMessage(
        `Cannot open the locale editor. ${parseResult.error}`,
        'Open in Text Editor'
      );

      if (action === 'Open in Text Editor') {
        await vscode.commands.executeCommand('vscode.openWith', document.uri, 'default');
      }

      webviewPanel.dispose();
      return;
    }

    // 1. Configure webview options
    webviewPanel.webview.options = {
      enableScripts: true,
      localResourceRoots: [
        vscode.Uri.joinPath(this.extensionUri, 'out', 'media'),
        vscode.Uri.joinPath(
          this.extensionUri,
          'packages',
          'extension',
          'src',
          'extension',
          'locale-editor',
          'templates'
        ),
      ],
    };

    // 2. Load HTML template
    webviewPanel.webview.html = this.getHtmlForWebview(webviewPanel.webview);

    // 3. Set up message handler
    webviewPanel.webview.onDidReceiveMessage((message: LocaleToExtensionMessage) => {
      // Fire-and-forget: the handler awaits its own I/O internally and reports
      // failures back to the webview, so a rejection here cannot go unhandled.
      void handleWebviewMessage(message, document, webviewPanel, {
        documentConfigs: this.documentConfigs,
        saveConfig: (doc, config) => this.saveConfig(doc, config),
        trySaveDocument: doc => this.trySaveDocument(doc),
        tryShowWarning: (msg, action) => this.tryShowWarning(msg, action),
        checkLabelUsage: id => this.checkLabelUsage(id),
      });
    });

    // 4. Set up TextDocument change listener (Microsoft pattern: ONLY update on EXTERNAL changes)
    const changeDocumentSubscription = vscode.workspace.onDidChangeTextDocument(e => {
      if (e.document.uri.toString() === document.uri.toString()) {
        // ONLY update webview if:
        // 1. Change was NOT from this webview (external change like undo/redo/file watcher)
        // 2. AND there are actual content changes (not just state updates)
        if (
          !this.applyingWebviewEdits.has(document.uri.toString()) &&
          e.contentChanges.length > 0
        ) {
          this.updateWebview(document, webviewPanel);
        }
      }
    });

    // T059: Set up file watcher for external changes
    const fileWatcher = new LocaleFileWatcher(document.uri, () => {
      this.handleFileWatcherChange(document, webviewPanel);
    });

    // The webview receives the initial state from the document as it is now
    this.syncedTexts.set(document.uri.toString(), document.getText());

    // Let quick fixes select keys in this live editor (re-opening it sends no 'ready')
    const unregisterPanel = registerLocalePanel(document.uri.toString(), webviewPanel);

    // 5. Register disposables for cleanup
    webviewPanel.onDidDispose(() => {
      unregisterPanel();
      changeDocumentSubscription.dispose();
      fileWatcher.dispose();
      // Clean up stored config
      this.documentConfigs.delete(document.uri.toString());
      this.lastEdits.delete(document.uri.toString());
      this.syncedTexts.delete(document.uri.toString());
    });
  }

  /**
   * Handle a (debounced) file watcher event for the locale file.
   *
   * The watcher also fires for saves made by this editor (and for saves of edits
   * already shown in the webview). Reloading then would rebuild the inputs, drop
   * the user's focus and show a bogus "modified externally" toast, so events whose
   * content the webview already reflects are ignored.
   */
  private handleFileWatcherChange(
    document: vscode.TextDocument,
    webviewPanel: vscode.WebviewPanel
  ): void {
    // Compare with line endings normalized: saveConfig records LF-only JSON, but VS Code
    // converts inserted text to the document's EOL, so a CRLF file never matches verbatim.
    const synced = this.syncedTexts.get(document.uri.toString());
    if (synced !== undefined && normalizeEol(synced) === normalizeEol(document.getText())) {
      return;
    }

    this.updateWebview(document, webviewPanel);
    vscode.window.showInformationMessage('Label file was modified externally. Reloaded.');
  }

  /**
   * Save ILocalesConfiguration to document.
   */
  private saveConfig(document: vscode.TextDocument, config: ILocalesConfiguration): void {
    const json = localesText(config, document.getText());
    // The document will contain this text (with its own EOL); remember it so the file
    // watcher can tell that the resulting disk write is our own.
    this.syncedTexts.set(document.uri.toString(), json);
    const edit = new vscode.WorkspaceEdit();
    edit.replace(document.uri, new vscode.Range(0, 0, document.lineCount, 0), json);
    this.applyWebviewEdit(document, edit);
  }

  /**
   * Update the webview with current document state.
   *
   * @param document - The document being edited
   * @param webviewPanel - The webview panel
   */
  private updateWebview(document: vscode.TextDocument, webviewPanel: vscode.WebviewPanel): void {
    this.syncedTexts.set(document.uri.toString(), document.getText());

    const { config } = parseLocalesConfiguration(document.getText());
    if (!config) {
      // The document no longer holds a valid locale configuration (typically a
      // half-typed edit in a side-by-side text editor). Drop the cached config so a
      // webview edit cannot serialize stale state over the user's text; the message
      // handler refuses edits until the JSON parses again.
      this.documentConfigs.delete(document.uri.toString());
      return;
    }

    this.documentConfigs.set(document.uri.toString(), config);
    const reloadMessage: LocaleToWebviewMessage = { type: 'reload', ...editorContent(config) };
    webviewPanel.webview.postMessage(reloadMessage);
  }

  /**
   * Get the HTML content for the webview.
   *
   * @param webview - The webview to load HTML into
   * @returns HTML string with interpolated URIs
   */
  private getHtmlForWebview(webview: vscode.Webview): string {
    // Load the HTML template once and cache it — the file is static, so reading
    // it synchronously on every editor open needlessly blocks the extension host.
    if (this.htmlTemplate === undefined) {
      const templatePath = path.join(
        this.extensionUri.fsPath,
        'src',
        'extension',
        'locale-editor',
        'templates',
        'locale-editor.html'
      );
      this.htmlTemplate = fs.readFileSync(templatePath, 'utf8');
    }

    let html = this.htmlTemplate;

    // Get webview script URI
    const scriptUri = webview.asWebviewUri(
      vscode.Uri.joinPath(this.extensionUri, 'out', 'media', 'locale-editor.js')
    );

    // Replace placeholders
    html = html.replace(/\$\{webviewUri\}/g, scriptUri.toString());
    html = html.replace(/\$\{cspSource\}/g, webview.cspSource);

    return html;
  }

  /**
   * Check if a translation key is used in .eligian files (T065)
   * Returns array of file paths where the key is used
   *
   * @param key - The translation key to search for
   * @returns Promise resolving to array of file paths
   */
  private async checkLabelUsage(key: string): Promise<string[]> {
    const usageUris = await searchWorkspace(key);
    // Convert URIs to file paths for display in webview
    return usageUris.map(uri => uri.fsPath);
  }
}

/** Text with CRLF / CR line endings converted to LF. */
function normalizeEol(text: string): string {
  return text.replace(/\r\n?/g, '\n');
}
