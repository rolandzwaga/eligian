// biome-ignore-all lint/correctness/noUnusedPrivateClassMembers: bullshit
/**
 * PreviewManager.ts - Singleton manager for all preview panels
 *
 * Purpose: Centralized lifecycle management for preview panels.
 * Ensures only one preview per .eligian file to prevent resource waste.
 *
 * Constitution Principle I: Simplicity & Documentation
 * Constitution Principle VI: Functional Programming (immutable external API)
 */

import { createMessageRelay, parseRelayedMessage } from '@eligian/shared-utils/message-relay';
import * as vscode from 'vscode';
import { PreviewPanel } from './PreviewPanel.js';

/**
 * Singleton manager that tracks and manages all open preview panels.
 *
 * Responsibilities:
 * - Ensure one preview panel per document
 * - Provide centralized panel creation and retrieval
 * - Clean up all panels on extension deactivation
 *
 * @example
 * const manager = PreviewManager.getInstance(context);
 * manager.showPreview(document.uri);
 */
export class PreviewManager {
  private static instance: PreviewManager | null = null;
  private panels: Map<string, PreviewPanel> = new Map();
  /** The messages between the presentations: webviews do not share a `BroadcastChannel` */
  private messages = createMessageRelay();
  private context: vscode.ExtensionContext;
  private disposables: vscode.Disposable[] = [];

  /**
   * Private constructor enforces singleton pattern.
   */
  private constructor(context: vscode.ExtensionContext) {
    this.context = context;

    // Listen to active editor changes to reveal corresponding preview
    const editorChangeListener = vscode.window.onDidChangeActiveTextEditor(editor => {
      this.handleActiveEditorChange(editor);
    });
    this.disposables.push(editorChangeListener);
  }

  /**
   * Get the singleton instance of PreviewManager.
   *
   * @param context - VS Code extension context
   * @returns The singleton PreviewManager instance
   */
  public static getInstance(context: vscode.ExtensionContext): PreviewManager {
    if (!PreviewManager.instance) {
      PreviewManager.instance = new PreviewManager(context);
    }
    return PreviewManager.instance;
  }

  /**
   * Show preview for the given document URI.
   * Reuses existing panel if one exists for this document.
   *
   * @param documentUri - URI of the .eligian file to preview
   */
  public showPreview(documentUri: vscode.Uri): PreviewPanel {
    const key = documentUri.toString();

    // Reuse existing panel if it exists
    const existingPanel = this.panels.get(key);
    if (existingPanel) {
      existingPanel.reveal();
      return existingPanel;
    }

    // Create new panel
    const panel = new PreviewPanel(documentUri, this.context.extensionUri);
    this.panels.set(key, panel);

    const leave = this.messages.join(key, ({ channel, data }) =>
      panel.deliverMessage(channel, data)
    );
    panel.onPresentationMessage((channel, data) => {
      const message = parseRelayedMessage({ from: key, channel, data });
      if (message) this.messages.send(message);
    });

    // Remove from map when panel is disposed
    panel.onDispose(() => {
      leave();
      this.panels.delete(key);
    });
    return panel;
  }

  /**
   * Open (or reveal) the preview of `documentUri` and show the timeline with
   * compiled uri `timelineUri` from `seconds` ("▶ Preview from 22s", idea #5).
   */
  public previewAt(documentUri: vscode.Uri, timelineUri: string, seconds: number): void {
    this.showPreview(documentUri).previewAt(timelineUri, seconds);
  }

  /**
   * Handle active editor changes.
   * If the active editor is an .eligian file with an open preview, reveal that preview.
   */
  private handleActiveEditorChange(editor: vscode.TextEditor | undefined): void {
    if (!editor) {
      return;
    }

    // Check if this is an .eligian file
    if (editor.document.languageId !== 'eligian') {
      return;
    }

    // Check if we have a preview for this file
    const key = editor.document.uri.toString();
    const panel = this.panels.get(key);

    // In the group of the preview, it would cover the editor that was just opened
    if (panel && panel.viewColumn !== editor.viewColumn) {
      console.log('[PreviewManager] Active editor changed to .eligian file, revealing preview');
      panel.reveal(true); // The user chose the editor: what they type goes there
    }
  }

  /** The document of the preview that has the focus, if one has. */
  public static activeDocument(): vscode.Uri | undefined {
    const panels = [...(PreviewManager.instance?.panels ?? [])];
    const key = panels.find(([, panel]) => panel.isActive)?.[0];
    return key === undefined ? undefined : vscode.Uri.parse(key);
  }

  /**
   * Dispose the singleton instance if one exists.
   *
   * B48: the lazily-created singleton was never torn down on deactivation,
   * leaking all open preview panels and the active-editor listener. This is the
   * safe entry point to push into `context.subscriptions` so VS Code disposes it.
   */
  public static disposeInstance(): void {
    PreviewManager.instance?.dispose();
  }

  /**
   * Dispose all preview panels.
   * Called on extension deactivation.
   */
  public dispose(): void {
    // Dispose all panels
    for (const panel of this.panels.values()) {
      panel.dispose();
    }
    this.panels.clear();

    // Dispose event listeners
    for (const disposable of this.disposables) {
      disposable.dispose();
    }
    this.disposables = [];

    PreviewManager.instance = null;
  }
}
