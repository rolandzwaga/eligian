/**
 * Locale Editor Core Module
 *
 * Contains pure, testable functions extracted from the webview script.
 * This module has no DOM dependencies and can be imported directly in tests.
 */

import { isLanguageCode } from '@eligian/shared-utils/language-code';
import { isTranslationKeySegment } from '@eligian/shared-utils/translation-keys';
import type { SerializableKeyTreeNode } from '../src/extension/locale-editor/types.js';

export type { SerializableKeyTreeNode };

/**
 * State of the locale editor
 */
export interface LocaleEditorState {
  locales: string[];
  keyTree: SerializableKeyTreeNode[];
  selectedKey: string | null;
  filePath: string;
  isDirty: boolean;
  expandedKeys: Set<string>;
}

// ============================================================================
// State Factory
// ============================================================================

/**
 * Create initial state
 */
export function createInitialLocaleState(): LocaleEditorState {
  return {
    locales: [],
    keyTree: [],
    selectedKey: null,
    filePath: '',
    isDirty: false,
    expandedKeys: new Set(),
  };
}

/**
 * Initialize locale state from extension message
 */
export function initializeLocaleState(
  locales: string[],
  keyTree: SerializableKeyTreeNode[],
  filePath: string,
  selectedKey?: string
): LocaleEditorState {
  const state = createInitialLocaleState();
  state.locales = locales;
  state.keyTree = keyTree;
  state.filePath = filePath;
  state.selectedKey = selectedKey || null;

  // Auto-expand parent keys if selectedKey is set
  if (selectedKey) {
    const parts = selectedKey.split('.');
    for (let i = 1; i < parts.length; i++) {
      state.expandedKeys.add(parts.slice(0, i).join('.'));
    }
  }

  return state;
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

/**
 * Check if a locale already exists in the state
 */
export function localeExists(state: LocaleEditorState, locale: string): boolean {
  return state.locales.includes(locale);
}

/**
 * Check if a key already exists in the tree
 */
export function keyExists(tree: SerializableKeyTreeNode[], fullKey: string): boolean {
  for (const node of tree) {
    if (node.fullKey === fullKey) return true;
    if (node.children.length > 0 && keyExists(node.children, fullKey)) {
      return true;
    }
  }
  return false;
}

// ============================================================================
// Tree Manipulation Functions
// ============================================================================

/**
 * Find a node by key in the tree
 */
export function findNodeByKey(
  tree: SerializableKeyTreeNode[],
  key: string
): SerializableKeyTreeNode | undefined {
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
 * Update a translation value in the tree
 */
export function updateTranslationValue(
  state: LocaleEditorState,
  key: string,
  locale: string,
  value: string
): LocaleEditorState {
  const updateNodes = (nodes: SerializableKeyTreeNode[]): SerializableKeyTreeNode[] =>
    nodes.map(node => {
      if (node.fullKey === key) {
        return { ...node, translations: { ...node.translations, [locale]: value } };
      }
      if (node.children.length > 0) {
        return { ...node, children: updateNodes(node.children) };
      }
      return node;
    });

  return {
    ...state,
    keyTree: updateNodes(state.keyTree),
    isDirty: true,
  };
}

/**
 * Add a new key to the tree
 */
export function addKeyToTree(
  state: LocaleEditorState,
  parentKey: string | null,
  newSegment: string
): LocaleEditorState {
  const fullKey = parentKey ? `${parentKey}.${newSegment}` : newSegment;

  // Create new node
  const newNode: SerializableKeyTreeNode = {
    name: newSegment,
    fullKey,
    isLeaf: true,
    children: [],
    translations: Object.fromEntries(state.locales.map(l => [l, ''])),
  };

  if (!parentKey) {
    // Add to root
    return {
      ...state,
      keyTree: [...state.keyTree, newNode],
      isDirty: true,
    };
  }

  // Rebuild the tree immutably, attaching the new node under the matching parent.
  const addToParent = (nodes: SerializableKeyTreeNode[]): SerializableKeyTreeNode[] =>
    nodes.map(node => {
      if (node.fullKey === parentKey) {
        return { ...node, isLeaf: false, children: [...node.children, newNode] };
      }
      if (node.children.length > 0) {
        return { ...node, children: addToParent(node.children) };
      }
      return node;
    });

  return {
    ...state,
    keyTree: addToParent(state.keyTree),
    isDirty: true,
  };
}

/**
 * Remove a key from the tree
 */
export function removeKeyFromTree(
  tree: SerializableKeyTreeNode[],
  key: string
): SerializableKeyTreeNode[] {
  return tree
    .filter(node => node.fullKey !== key)
    .map(node => ({
      ...node,
      children: node.children.length > 0 ? removeKeyFromTree(node.children, key) : [],
    }))
    .filter(node => node.isLeaf || node.children.length > 0);
}

/**
 * Add a new locale to the state and all translations
 */
export function addLocaleToState(state: LocaleEditorState, locale: string): LocaleEditorState {
  // Add to locales list
  const newLocales = [...state.locales, locale];

  // Add empty translation to all leaf nodes
  const addLocaleToTree = (nodes: SerializableKeyTreeNode[]): SerializableKeyTreeNode[] => {
    return nodes.map(node => ({
      ...node,
      translations: node.isLeaf ? { ...node.translations, [locale]: '' } : node.translations,
      children: node.children.length > 0 ? addLocaleToTree(node.children) : [],
    }));
  };

  return {
    ...state,
    locales: newLocales,
    keyTree: addLocaleToTree(state.keyTree),
    isDirty: true,
  };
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

/**
 * Mark locale state as dirty
 */
export function markLocaleDirty(state: LocaleEditorState): LocaleEditorState {
  return {
    ...state,
    isDirty: true,
  };
}

/**
 * Mark locale save as complete
 */
export function markLocaleSaveComplete(state: LocaleEditorState): LocaleEditorState {
  return {
    ...state,
    isDirty: false,
  };
}
