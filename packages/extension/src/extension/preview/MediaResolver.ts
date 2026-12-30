import * as fs from 'node:fs';
import * as path from 'node:path';
import { mapConfigFiles } from '@eligian/language';
import { fileType, resolvePath, splitAddress } from '@eligian/shared-utils';
import type { IEngineConfiguration } from 'eligius';
import * as vscode from 'vscode';

/**
 * Points the local files of a compiled configuration (media, the pictures of the layout and of
 * operations, `loadJson` files) at addresses that the preview's webview can load. Which references
 * those are is up to `mapConfigFiles`, which the bundler uses too.
 */
export class MediaResolver {
  private readonly webview: vscode.Webview;
  private readonly documentUri: vscode.Uri;
  private readonly missingFiles = new Set<string>();

  constructor(webview: vscode.Webview, documentUri: vscode.Uri) {
    this.webview = webview;
    this.documentUri = documentUri;
  }

  /**
   * The configuration with webview URIs, each resolved against the document's directory. The
   * files that do not exist are in {@link getMissingFiles}.
   *
   * @param config - The compiled Eligius configuration (not mutated)
   */
  public resolveMediaPaths(config: IEngineConfiguration): IEngineConfiguration {
    this.missingFiles.clear();
    return mapConfigFiles(config, address => this.resolve(address));
  }

  /** The files that do not exist on disk, as written in the config. */
  public getMissingFiles(): string[] {
    return [...this.missingFiles];
  }

  /**
   * The address in the webview; undefined leaves it as written. A file that does not exist gets one
   * too, so the preview requests the location that the author wrote.
   */
  private resolve(address: string): string | undefined {
    const { file, suffix } = splitAddress(address);
    const absolutePath = resolvePath(file, path.dirname(this.documentUri.fsPath));
    if (!fs.existsSync(absolutePath)) this.missingFiles.add(address);

    try {
      // A browser loads captions only from the origin of the page, which the files of a webview do
      // not have. The bundle has them as data URIs too
      return fileType(file)?.kind === 'captions'
        ? `data:text/vtt;base64,${fs.readFileSync(absolutePath).toString('base64')}`
        : `${this.webview.asWebviewUri(vscode.Uri.file(absolutePath))}${suffix}`;
    } catch (error) {
      console.warn(`[MediaResolver] Failed to resolve: ${address}`, error);
      return undefined;
    }
  }
}
