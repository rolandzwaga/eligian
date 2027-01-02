/**
 * The "Eligian Timeline" view (audit idea #20, phase 2): a swimlane per
 * timeline of the active .eligian document, a bar per event (from the
 * language server's `eligian/timelineGantt` request), the preview's playhead.
 * Clicking a bar goes to its source; double-clicking previews from its start;
 * dragging it (or an edge) changes its time in the source, as one undo step.
 *
 * It follows the active .eligian editor (and keeps the last one while another
 * editor is active) and refreshes when the server has re-validated it.
 */

import * as path from 'node:path';
import {
  type GanttTimeline,
  TIMELINE_EDIT_REQUEST,
  TIMELINE_GANTT_REQUEST,
  TIMELINE_GRAB_REQUEST,
  type TimelineEditParams,
  type TimelineEffects,
  type TimelineGanttParams,
  type TimelineGrab,
  type TimelineGrabParams,
} from '@eligian/language';
import * as vscode from 'vscode';
import type { LanguageClient, TextEdit } from 'vscode-languageclient/node';
import { onPreviewPlayhead, type PreviewPlayhead } from '../preview/playhead-events.js';

export const TIMELINE_VIEW_ID = 'eligian.timelineView';

/** An LSP range as it arrives in a message. */
interface MessageRange {
  start: { line: number; character: number };
  end: { line: number; character: number };
}

type ViewMessage =
  | { type: 'ready' }
  | { type: 'reveal'; range: MessageRange; stay: boolean }
  | { type: 'preview'; timelineUri: string; seconds: number }
  | { type: 'grab'; press: number; version: number; grab: TimelineGrab }
  | { type: 'edit'; version: number; grab: TimelineGrab; by: number }
  | { type: 'undo' | 'redo' };

export class TimelineViewProvider implements vscode.WebviewViewProvider, vscode.Disposable {
  private view: vscode.WebviewView | undefined;
  private documentUri: vscode.Uri | undefined;
  private readonly playheads = new Map<string, PreviewPlayhead['playhead']>();
  private readonly disposables: { dispose(): void }[] = [];
  private refreshTimer: ReturnType<typeof setTimeout> | undefined;

  constructor(
    private readonly extensionUri: vscode.Uri,
    private readonly client: Pick<LanguageClient, 'sendRequest'>
  ) {
    this.followEditor(vscode.window.activeTextEditor);
    this.disposables.push(
      vscode.window.onDidChangeActiveTextEditor(editor => this.followEditor(editor)),
      // The server re-validated a document: its timelines may have changed
      vscode.languages.onDidChangeDiagnostics(event => {
        const current = this.documentUri?.toString();
        if (current && event.uris.some(uri => uri.toString() === current)) this.scheduleRefresh();
      }),
      onPreviewPlayhead(event => this.onPlayhead(event))
    );
  }

  resolveWebviewView(view: vscode.WebviewView): void {
    this.view = view;
    view.webview.options = {
      enableScripts: true,
      localResourceRoots: [vscode.Uri.joinPath(this.extensionUri, 'out', 'media')],
    };
    view.webview.html = this.html(view.webview);
    this.disposables.push(
      view.webview.onDidReceiveMessage((message: ViewMessage) => this.onMessage(message)),
      view.onDidChangeVisibility(() => {
        if (view.visible) void this.refresh();
      }),
      view.onDidDispose(() => {
        this.view = undefined;
      })
    );
  }

  dispose(): void {
    if (this.refreshTimer) clearTimeout(this.refreshTimer);
    for (const disposable of this.disposables) disposable.dispose();
    this.disposables.length = 0;
  }

  private followEditor(editor: vscode.TextEditor | undefined): void {
    if (editor?.document.languageId !== 'eligian') return;
    if (this.documentUri?.toString() === editor.document.uri.toString()) return;
    this.documentUri = editor.document.uri;
    void this.refresh();
  }

  private scheduleRefresh(): void {
    if (this.refreshTimer) clearTimeout(this.refreshTimer);
    this.refreshTimer = setTimeout(() => void this.refresh(), 150);
  }

  /**
   * Ask the server for the timelines of the followed document and draw them. `isDropped`: they are
   * the answer to a drop, which the view waits for.
   */
  async refresh(isDropped = false): Promise<void> {
    const view = this.view;
    if (!view?.visible) return;
    const uri = this.documentUri;
    if (!uri) {
      void view.webview.postMessage({
        type: 'empty',
        message: 'Open an .eligian file to see its timelines.',
      });
      return;
    }
    let timelines: GanttTimeline[];
    let version: number;
    try {
      // The timelines of this version: a drag is an edit of what the view shows
      version = (await vscode.workspace.openTextDocument(uri)).version;
      const params: TimelineGanttParams = { textDocument: { uri: uri.toString() }, version };
      timelines = await this.client.sendRequest<GanttTimeline[]>(TIMELINE_GANTT_REQUEST, params);
    } catch (error) {
      void view.webview.postMessage({
        type: 'empty',
        message: `The timelines could not be read: ${error instanceof Error ? error.message : error}`,
      });
      return;
    }
    // Another document became active while the server answered
    if (this.documentUri?.toString() !== uri.toString()) return;
    void view.webview.postMessage({
      type: 'update',
      documentUri: uri.toString(),
      version,
      fileName: path.basename(uri.fsPath),
      timelines,
      playhead: this.playheads.get(uri.toString()) ?? undefined,
      ...(isDropped ? { isDropped } : {}),
    });
  }

  private onPlayhead(event: PreviewPlayhead): void {
    this.playheads.set(event.documentUri, event.playhead);
    if (event.documentUri !== this.documentUri?.toString()) return;
    void this.view?.webview.postMessage({
      type: 'playhead',
      playhead: event.playhead ?? undefined,
    });
  }

  private async onMessage(message: ViewMessage): Promise<void> {
    const uri = this.documentUri;
    if (message.type === 'ready') {
      await this.refresh();
      return;
    }
    if (!uri) return;
    if (message.type === 'reveal') {
      const { start, end } = message.range;
      const range = new vscode.Range(start.line, start.character, end.line, end.character);
      const editor = await vscode.window.showTextDocument(uri, {
        selection: new vscode.Range(range.start, range.start),
        preserveFocus: message.stay,
      });
      editor.revealRange(range, vscode.TextEditorRevealType.InCenterIfOutsideViewport);
    } else if (message.type === 'preview') {
      await vscode.commands.executeCommand(
        'eligian.previewAt',
        uri.toString(),
        message.timelineUri,
        message.seconds
      );
    } else if (message.type === 'edit') {
      await this.edit(uri, message);
    } else if (message.type === 'grab') {
      await this.grab(uri, message);
    } else if (message.type === 'undo' || message.type === 'redo') {
      // These commands are for what has the focus: the source, and then this view again
      const visible = vscode.window.visibleTextEditors.find(
        editor => editor.document.uri.toString() === uri.toString()
      );
      await vscode.window.showTextDocument(uri, { viewColumn: visible?.viewColumn });
      await vscode.commands.executeCommand(message.type);
      await vscode.commands.executeCommand(`${TIMELINE_VIEW_ID}.focus`);
    }
  }

  /** What moves along with a bar the pointer took. */
  private async grab(
    uri: vscode.Uri,
    { press, version, grab }: Extract<ViewMessage, { type: 'grab' }>
  ): Promise<void> {
    const params: TimelineGrabParams = { textDocument: { uri: uri.toString() }, version, ...grab };
    let effects: TimelineEffects | null = null;
    try {
      effects = await this.client.sendRequest<TimelineEffects | null>(
        TIMELINE_GRAB_REQUEST,
        params
      );
    } catch {
      // The view lets go of the bar
    }
    void this.view?.webview.postMessage({ type: 'grabbed', press, effects });
    if (!effects) await this.refresh();
  }

  /** Change the source to what was dropped, and give the view its timelines. */
  private async edit(
    uri: vscode.Uri,
    { version, grab, by }: Extract<ViewMessage, { type: 'edit' }>
  ): Promise<void> {
    const params: TimelineEditParams = {
      textDocument: { uri: uri.toString() },
      version,
      ...grab,
      by,
    };
    try {
      const edits = await this.client.sendRequest<TextEdit[] | null>(TIMELINE_EDIT_REQUEST, params);
      const document = await vscode.workspace.openTextDocument(uri);
      // Typed in the meantime: the edits are for a text that is gone
      if (edits && document.version === version) {
        const edit = new vscode.WorkspaceEdit();
        const ranges = edits.map(
          ({ range: { start, end } }) =>
            new vscode.Range(start.line, start.character, end.line, end.character)
        );
        edits.forEach(({ newText }, i) => {
          edit.replace(uri, ranges[i], newText);
        });
        await vscode.workspace.applyEdit(edit);
        // Show the change when its editor is open, without taking the focus
        vscode.window.visibleTextEditors
          .find(editor => editor.document.uri.toString() === uri.toString())
          ?.revealRange(ranges[0], vscode.TextEditorRevealType.InCenterIfOutsideViewport);
      } else {
        vscode.window.setStatusBarMessage('Eligian: the source has changed, drag again', 4000);
      }
    } catch (error) {
      void vscode.window.showErrorMessage(
        `The time could not be changed: ${error instanceof Error ? error.message : error}`
      );
    }
    await this.refresh(true);
  }

  private html(webview: vscode.Webview): string {
    const script = webview.asWebviewUri(
      vscode.Uri.joinPath(this.extensionUri, 'out', 'media', 'timeline-view.js')
    );
    const nonce = Array.from({ length: 32 }, () =>
      Math.floor(Math.random() * 36).toString(36)
    ).join('');
    return `<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="UTF-8">
<meta http-equiv="Content-Security-Policy" content="default-src 'none'; style-src ${webview.cspSource} 'unsafe-inline'; script-src 'nonce-${nonce}';">
<meta name="viewport" content="width=device-width, initial-scale=1.0">
<style>${STYLES}</style>
</head>
<body>
<div id="root"><p class="empty">Loading…</p></div>
<script nonce="${nonce}" src="${script}"></script>
</body>
</html>`;
  }
}

/** The view's styles, in the colours of the VS Code theme. */
const STYLES = `
html { scroll-padding: 24px 0 32px; }
body { overflow-x: hidden; padding: 0 12px 28px; color: var(--vscode-foreground); font-family: var(--vscode-font-family); font-size: var(--vscode-font-size); }
.file, .empty { color: var(--vscode-descriptionForeground); margin: 8px 0; }
.timeline { margin: 10px 0 16px; }
.header { display: flex; gap: 10px; align-items: baseline; margin-bottom: 4px; }
.name { color: var(--vscode-textLink-foreground); text-decoration: none; font-weight: 600; white-space: nowrap; }
.name:hover { text-decoration: underline; }
.meta { color: var(--vscode-descriptionForeground); overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
/* The scrollbar always has its place: what is below must not move when it is needed */
.track { position: relative; overflow-x: scroll; overflow-y: hidden; scrollbar-color: auto; background: linear-gradient(var(--vscode-panel-border, var(--vscode-widget-border, #8884)) 0 0) 0 16px / 100% 1px no-repeat; }
.track::-webkit-scrollbar { height: 8px; }
.track::-webkit-scrollbar-track, .track::-webkit-scrollbar-corner { background: transparent; }
.track::-webkit-scrollbar-thumb { background: var(--vscode-scrollbarSlider-background, #79797966); }
.track::-webkit-scrollbar-thumb:hover { background: var(--vscode-scrollbarSlider-hoverBackground, #646464b3); }
/* Room after the end, to drag to; as wide when the timeline is wider than the view and scrolls */
.canvas { margin-right: 48px; }
.room { position: absolute; top: 0; width: 47px; height: 1px; pointer-events: none; }
.fit { color: var(--vscode-textLink-foreground); }
.axis { position: relative; height: 17px; margin-bottom: 2px; }
.tick { position: absolute; bottom: 2px; transform: translateX(-50%); font-size: 0.85em; color: var(--vscode-descriptionForeground); white-space: nowrap; }
.tick:first-child { transform: none; }
.lanes { position: relative; }
.bar { position: absolute; height: 18px; min-width: 3px; box-sizing: border-box; border-radius: 3px; padding: 0 4px; overflow: clip; white-space: nowrap; line-height: 18px; font-size: 0.9em; cursor: pointer; color: var(--vscode-button-foreground); background: var(--vscode-button-background); border: 1px solid var(--vscode-editor-background); }
.bar:hover { background: var(--vscode-button-hoverBackground); }
/* What goes on after the end of a bar, in the gap under its lane */
.tail { position: absolute; height: 3px; pointer-events: none; opacity: 0.8; background: var(--vscode-button-background); }
/* The label of a bar that starts left of what is visible stays in sight */
.bar span { position: sticky; left: 4px; pointer-events: none; }
.kind-sequence { background: var(--vscode-charts-blue, #3794ff); }
.kind-stagger { background: var(--vscode-charts-purple, #b180d7); }
.bar.open { border-right-style: dashed; border-right-width: 3px; border-top-right-radius: 0; border-bottom-right-radius: 0; }
.playhead { position: absolute; top: -18px; bottom: 0; width: 2px; margin-left: -1px; background: var(--vscode-charts-red, #f14c4c); pointer-events: none; }
.route { position: absolute; top: 0; bottom: 0; width: 2px; margin-left: -1px; background: var(--vscode-charts-blue, #3794ff); pointer-events: none; }
.route.mark { background: var(--vscode-charts-yellow, #cca700); }
/* Past the end of the timeline: an error in the source */
.route.outside { background: var(--vscode-errorForeground, #f14c4c); }
.route.outside span { color: var(--vscode-errorForeground, #f14c4c); }
.route span { position: absolute; top: -16px; left: 0; padding: 0 3px; font-size: 0.85em; white-space: nowrap; cursor: pointer; pointer-events: auto; }
.bar, .route { touch-action: none; user-select: none; }
body.dragging, body.dragging * { cursor: ew-resize !important; }
body.moving, body.moving * { cursor: grabbing !important; }
body.keys, body.keys * { cursor: default !important; }
/* A handle at each edge that can be dragged, under the pointer */
.bar::before, .bar::after { content: ''; position: absolute; top: 2px; bottom: 2px; width: 3px; border-radius: 2px; background: currentColor; opacity: 0; pointer-events: none; }
.bar::before { left: 1px; }
.bar::after { right: 1px; }
.bar.can-start:hover::before, .bar.can-end:hover::after { opacity: 0.7; }
body.dragging .bar:not(.dragged)::before, body.dragging .bar:not(.dragged)::after { opacity: 0; }
/* Keyboard */
.bar:focus { z-index: 2; outline: 2px solid var(--vscode-focusBorder, #007fd4); outline-offset: 1px; }
.route:focus { z-index: 2; outline: none; }
.route:focus span { outline: 2px solid var(--vscode-focusBorder, #007fd4); outline-offset: -1px; }
.help { position: fixed; z-index: 4; left: 0; right: 0; bottom: 0; padding: 3px 12px; font-size: 0.9em; color: var(--vscode-editorHoverWidget-foreground, var(--vscode-foreground)); background: var(--vscode-editorHoverWidget-background, var(--vscode-editor-background)); border-top: 1px solid var(--vscode-editorHoverWidget-border, var(--vscode-focusBorder)); pointer-events: none; }
.help[hidden] { display: none; }
.live { position: absolute; width: 1px; height: 1px; overflow: hidden; clip-path: inset(50%); }
/* What is dragged has a colour of its own, what moves along an outline in that colour */
.bar.dragged, .bar.dragged:hover { z-index: 2; color: #000; background: #ffb52e; border-color: #ffb52e; box-shadow: 0 0 0 2px #ffb52e66; }
.bar.dragged.by-start::before, .bar.dragged.by-end::after { opacity: 1; }
.bar.along:not(.dragged) { outline: 1px dashed #ffb52e; outline-offset: -1px; }
.route.dragged { z-index: 2; background: #ffb52e; }
.route.dragged span { color: #000; background: #ffb52e; border-radius: 3px; }
.readout { position: absolute; z-index: 3; height: 18px; line-height: 18px; padding: 0 6px; border-radius: 3px; font-size: 0.9em; white-space: pre; pointer-events: none; color: var(--vscode-editorHoverWidget-foreground, var(--vscode-foreground)); background: var(--vscode-editorHoverWidget-background, var(--vscode-editor-background)); border: 1px solid var(--vscode-editorHoverWidget-border, var(--vscode-focusBorder)); }
.snap { position: absolute; z-index: 2; top: -18px; bottom: 0; width: 1px; background: var(--vscode-focusBorder, #007fd4); pointer-events: none; }
`;
