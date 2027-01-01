/**
 * Webview message handling for {@link LocaleEditorProvider}.
 *
 * Instance-coupled operations (config cache, save/edit, save &
 * warning helpers, usage lookup) are passed via {@link LocaleMessageDeps}; the
 * pure parse/validate helpers are imported directly.
 */

import type { ILocalesConfiguration } from 'eligius';
import * as vscode from 'vscode';
import { consumePendingSelection } from '../label-entry-creator.js';
import { extractLocales } from './key-tree-builder.js';
import { EMPTY_TRANSLATION } from './LocaleValidation.js';
import { validateLocaleConfig } from './locale-config-validation.js';
import {
  addKeyToConfig,
  deleteKeyFromConfig,
  editorContent,
  findKeyConflict,
  findUnsafeKeySegment,
  hasKey,
  parseLocalesConfiguration,
  renameKeyInConfig,
  updateTranslationInConfig,
} from './locale-editor-utils.js';
import type { LocaleToExtensionMessage, LocaleToWebviewMessage } from './types.js';

/**
 * Warn the user (and report true) when `key` cannot be created because an existing
 * translation sits on its path. The edit is then skipped so nothing is lost.
 */
function warnOnKeyConflict(config: ILocalesConfiguration, key: string, locale?: string): boolean {
  if (key.split('.').includes('')) {
    vscode.window.showWarningMessage(`Cannot use key '${key}': a part of it is empty.`);
    return true;
  }
  const unsafe = findUnsafeKeySegment(key);
  if (unsafe !== undefined) {
    vscode.window.showWarningMessage(`Cannot use key '${key}': '${unsafe}' is a reserved name.`);
    return true;
  }
  const blocker = findKeyConflict(config, key, locale);
  if (blocker === undefined) return false;
  vscode.window.showWarningMessage(
    `Cannot use key '${key}': '${blocker}' is already a translation, not a group.`
  );
  return true;
}

/**
 * Get the cached configuration for a document, or warn that edits are refused.
 * The cache is dropped whenever the document stops parsing as a locale
 * configuration, so a missing entry means the JSON is currently invalid; editing
 * then would overwrite the user's text with stale state.
 */
function requireConfig(
  document: vscode.TextDocument,
  deps: LocaleMessageDeps
): ILocalesConfiguration | undefined {
  const config = deps.documentConfigs.get(document.uri.toString());
  if (!config) {
    vscode.window.showWarningMessage(
      'The locale file currently contains invalid JSON. Fix it in the text editor before editing here.'
    );
  }
  return config;
}

/**
 * Instance-coupled operations the message handler needs from the provider.
 */
export interface LocaleMessageDeps {
  /** Current configuration state per document (keyed by document URI). */
  readonly documentConfigs: Map<string, ILocalesConfiguration>;
  /** Persist an ILocalesConfiguration back to the document. */
  saveConfig(document: vscode.TextDocument, config: ILocalesConfiguration): void;
  /** Save the document, reporting failure as `false`. */
  trySaveDocument(document: vscode.TextDocument): Promise<boolean>;
  /** Show a modal warning with a button `action`, swallowing rejections. */
  tryShowWarning(message: string, action: string): Promise<string | undefined>;
  /** Find `.eligian` files using a label/key id. */
  checkLabelUsage(id: string): Promise<string[]>;
}

/**
 * Handle messages from the webview.
 *
 * @param message - Message from webview
 * @param document - The document being edited
 * @param webviewPanel - The webview panel
 * @param deps - Instance-coupled provider operations
 */
export async function handleWebviewMessage(
  message: LocaleToExtensionMessage,
  document: vscode.TextDocument,
  webviewPanel: vscode.WebviewPanel,
  deps: LocaleMessageDeps
): Promise<void> {
  const post = (reply: LocaleToWebviewMessage) => webviewPanel.webview.postMessage(reply);
  /** Saves a configuration that this editor changed. */
  const save = (config: ILocalesConfiguration): void => {
    deps.documentConfigs.set(document.uri.toString(), config);
    deps.saveConfig(document, config);
  };
  /** Shows it too: the webview does not add keys and locales by itself. */
  const saveAndShow = (config: ILocalesConfiguration, selectedKey?: string): void => {
    save(config);
    post({ type: 'reload', ...editorContent(config), selectedKey });
  };

  /**
   * Asks before the programs that use `key` lose it. Without `question` only when there are any.
   */
  const confirm = async (action: string, key: string, question?: string): Promise<boolean> => {
    const files = await deps.checkLabelUsage(key);
    if (files.length === 0 && question === undefined) return true;
    const text =
      files.length > 0
        ? `Key '${key}' is used in ${files.length} file(s), which will not find it any more:\n${files.join('\n')}\n\n${action} it anyway?`
        : question!;
    return (await deps.tryShowWarning(text, action)) === action;
  };

  switch (message.type) {
    case 'ready':
      {
        const { config } = parseLocalesConfiguration(document.getText());
        if (!config) {
          // Never keep a config from an earlier, valid state of the document. The webview gets
          // its content with the 'reload' of the change that makes it valid again.
          deps.documentConfigs.delete(document.uri.toString());
          break;
        }
        deps.documentConfigs.set(document.uri.toString(), config);
        post({
          type: 'initialize',
          ...editorContent(config),
          filePath: document.uri.fsPath,
          // Feature 041: a key that a quick fix just created
          selectedKey: consumePendingSelection(document.uri.toString()),
        });
      }
      break;

    case 'update-translation':
      // Update a single translation value
      {
        const config = requireConfig(document, deps);
        if (config) {
          if (warnOnKeyConflict(config, message.key, message.locale)) break;
          const updated = updateTranslationInConfig(
            config,
            message.key,
            message.locale,
            message.value
          );
          save(updated);
        }
      }
      break;

    case 'add-key':
      // Add a new translation key
      {
        const config = requireConfig(document, deps);
        if (config) {
          const fullKey = message.parentKey
            ? `${message.parentKey}.${message.newSegment}`
            : message.newSegment;
          if (warnOnKeyConflict(config, fullKey)) break;
          if (extractLocales(config).length === 0) {
            vscode.window.showWarningMessage(
              `Cannot add key '${fullKey}': the file has no locale with texts of its own yet. Add one with '+ Locale' first.`
            );
            break;
          }
          saveAndShow(addKeyToConfig(config, fullKey), fullKey);
        }
      }
      break;

    case 'delete-key':
      if (!requireConfig(document, deps)) break;
      if (await confirm('Delete', message.key, `Delete translation key '${message.key}'?`)) {
        // The file can have changed while the question was open
        const config = requireConfig(document, deps);
        if (config) saveAndShow(deleteKeyFromConfig(config, message.key));
      }
      break;

    case 'rename-key':
      {
        const canRename = (config: ILocalesConfiguration): boolean => {
          if (warnOnKeyConflict(config, message.newKey)) return false;
          if (!hasKey(config, message.newKey)) return true;
          vscode.window.showWarningMessage(
            `Cannot use key '${message.newKey}': it is there already.`
          );
          return false;
        };
        const before = requireConfig(document, deps);
        if (!before || !canRename(before)) break;
        if (!(await confirm('Rename', message.oldKey))) break;
        const config = requireConfig(document, deps);
        if (!config || (config !== before && !canRename(config))) break;
        saveAndShow(renameKeyInConfig(config, message.oldKey, message.newKey), message.newKey);
      }
      break;

    case 'add-locale':
      // Add a new locale to the configuration
      {
        const config = requireConfig(document, deps);
        if (config) {
          if (Object.keys(config).includes(message.locale)) {
            // The webview does not list a locale whose texts are in another file ($ref)
            vscode.window.showWarningMessage(
              `Locale '${message.locale}' is already in the file, with its texts in another file.`
            );
            break;
          }
          saveAndShow({ ...config, [message.locale]: {} });
        }
      }
      break;

    case 'request-save':
      {
        const config = requireConfig(document, deps);
        if (!config) break;
        const errors = validateLocaleConfig(config);
        // Also when there are none: that clears those of an earlier save
        post({ type: 'validation-error', errors });
        // A new key is empty in every locale, so empty translations do not stop a save
        if (errors.every(error => error.code === EMPTY_TRANSLATION)) {
          post({ type: 'save-complete', success: await deps.trySaveDocument(document) });
        }
      }
      break;
  }
}
