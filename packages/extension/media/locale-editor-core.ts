/**
 * Locale Editor Core Module
 *
 * Contains pure, testable functions extracted from the webview script.
 * This module has no DOM dependencies and can be imported directly in tests.
 */

import { isLanguageCode } from '@eligian/shared-utils/language-code';
import { isTranslationKeySegment } from '@eligian/shared-utils/translation-keys';
import type { KeyTreeNode } from '../src/extension/locale-editor/types.js';

export type { KeyTreeNode };

/**
 * State of the locale editor
 */
export interface LocaleEditorState {
  locales: string[];
  keyTree: KeyTreeNode[];
  selectedKey: string | null;
  filePath: string;
  isDirty: boolean;
  expandedKeys: Set<string>;
}

// ============================================================================
// Validation Functions
// ============================================================================

/**
 * Validate translation key segment
 * @returns Error message or null if valid
 */
export function validateKeySegment(segment: string): string | null {
  if (!segment || segment.trim().length === 0) {
    return 'Key segment cannot be empty';
  }

  // Alphanumeric, underscores, hyphens only
  if (!isTranslationKeySegment(segment)) {
    return 'Key segment can only contain letters, numbers, underscores, and hyphens';
  }

  return null;
}

/**
 * Validate locale code format (xx-XX)
 * @returns Error message or null if valid
 */
export function validateLocaleCode(locale: string): string | null {
  if (!locale || locale.trim().length === 0) {
    return 'Locale code cannot be empty';
  }

  if (!isLanguageCode(locale)) {
    return 'Locale must be in format xx-XX (e.g., en-US, nl-NL)';
  }

  return null;
}

// ============================================================================
// Tree Manipulation Functions
// ============================================================================

/**
 * Find a node by key in the tree
 */
export function findNodeByKey(tree: KeyTreeNode[], key: string): KeyTreeNode | undefined {
  for (const node of tree) {
    if (node.fullKey === key) return node;
    if (node.children.length > 0) {
      const found = findNodeByKey(node.children, key);
      if (found) return found;
    }
  }
  return undefined;
}

/**
 * Select a key in the state
 */
export function selectKey(state: LocaleEditorState, key: string | null): LocaleEditorState {
  const newState = {
    ...state,
    selectedKey: key,
    expandedKeys: new Set(state.expandedKeys),
  };

  // Expand parent keys
  if (key) {
    const parts = key.split('.');
    for (let i = 1; i < parts.length; i++) {
      newState.expandedKeys.add(parts.slice(0, i).join('.'));
    }
  }

  return newState;
}

/**
 * Toggle expanded state of a key
 */
export function toggleExpanded(state: LocaleEditorState, key: string): LocaleEditorState {
  const newExpanded = new Set(state.expandedKeys);
  if (newExpanded.has(key)) {
    newExpanded.delete(key);
  } else {
    newExpanded.add(key);
  }
  return {
    ...state,
    expandedKeys: newExpanded,
  };
}
