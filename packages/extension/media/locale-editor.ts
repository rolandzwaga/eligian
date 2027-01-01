/**
 * Locale Editor Webview Script
 * Runs in browser context, manages UI state and user interactions: the tree of translation keys
 * and the translations of the selected key.
 */

import type {
  LocaleToExtensionMessage,
  LocaleToWebviewMessage,
  LocaleValidationError,
} from '../src/extension/locale-editor/types.js';
import {
  selectKey as coreSelectKey,
  toggleExpanded as coreToggleExpanded,
  findNodeByKey,
  type KeyTreeNode,
  type LocaleEditorState,
  validateKeySegment,
  validateLocaleCode,
} from './locale-editor-core.js';

const localeState: LocaleEditorState = {
  locales: [],
  keyTree: [],
  selectedKey: null,
  filePath: '',
  isDirty: false,
  expandedKeys: new Set(),
};

/** What the last save found, until it is solved or the content is loaded again */
let validationErrors: readonly LocaleValidationError[] = [];

// Debug logging is gated behind a flag so the production webview console stays
// quiet. Enable from devtools with `window.__localeEditorDebug = true`.
function debugLog(...args: unknown[]): void {
  if ((window as unknown as { __localeEditorDebug?: boolean }).__localeEditorDebug === true) {
    console.log(...args);
  }
}

/**
 * Apply a core LocaleEditorState transition back onto the in-place `localeState`
 * singleton. The webview keeps a single mutable state object (exposed for tests
 * via `window.__localeEditorNewState`), so rather than reassigning it we copy the
 * fields produced by the pure core transition functions — keeping the transition
 * logic in one place (the core module) instead of re-implementing it inline.
 */
function applyLocaleTransition(next: LocaleEditorState): void {
  localeState.locales = next.locales;
  localeState.keyTree = next.keyTree;
  localeState.selectedKey = next.selectedKey;
  localeState.filePath = next.filePath;
  localeState.isDirty = next.isDirty;
  localeState.expandedKeys = next.expandedKeys;
}

// Expose state for testing
(window as any).__localeEditorNewState = localeState;

declare const acquireVsCodeApi: () => {
  postMessage(message: LocaleToExtensionMessage): void;
};

const vscode = acquireVsCodeApi();

const UPDATE_DEBOUNCE_MS = 100;

/** What was typed last and is not sent yet, and the timer that sends it. */
let pendingUpdate: Extract<LocaleToExtensionMessage, { type: 'update-translation' }> | undefined;
let updateTimer: ReturnType<typeof setTimeout> | undefined;

/** Sends what was typed, so that whatever the extension does next has it. */
function sendPendingUpdate(): void {
  clearTimeout(updateTimer);
  const update = pendingUpdate;
  pendingUpdate = undefined;
  if (update) vscode.postMessage(update);
}

/**
 * Send message to extension
 */
function sendLocaleMessage(message: LocaleToExtensionMessage): void {
  sendPendingUpdate();
  debugLog('[webview] sendLocaleMessage:', message.type);
  vscode.postMessage(message);
}

/**
 * Handle messages from the extension
 */
window.addEventListener('message', event => {
  const message = event.data as LocaleToWebviewMessage;
  debugLog('[webview] Received message from extension:', message.type);

  switch (message.type) {
    case 'initialize':
      localeState.locales = message.locales;
      localeState.keyTree = message.keyTree;
      localeState.filePath = message.filePath;
      localeState.selectedKey = message.selectedKey || null;
      localeState.isDirty = false;
      // Expand parent keys if selectedKey provided
      if (message.selectedKey) {
        expandParentKeys(message.selectedKey);
      }
      validationErrors = [];
      renderKeyTree();
      renderLocaleTable();
      break;

    case 'select-key':
      applyLocaleTransition(coreSelectKey(localeState, message.key));
      renderKeyTree();
      renderLocaleTable();
      scrollToKey(message.key);
      break;

    case 'reload': {
      // Preserve expanded state
      const prevExpanded = new Set(localeState.expandedKeys);
      localeState.locales = message.locales;
      localeState.keyTree = message.keyTree;
      localeState.expandedKeys = prevExpanded;
      if (message.selectedKey) {
        applyLocaleTransition(coreSelectKey(localeState, message.selectedKey));
      }
      validationErrors = [];
      renderKeyTree();
      renderLocaleTable();
      if (message.selectedKey) scrollToKey(message.selectedKey);
      break;
    }

    case 'validation-error':
      validationErrors = message.errors;
      showValidationErrors();
      break;

    case 'save-complete':
      localeState.isDirty = false;
      if (message.success) {
        debugLog('Save successful');
      }
      break;
  }
});

// Intercept Ctrl+S / Cmd+S to save
document.addEventListener('keydown', e => {
  if ((e.ctrlKey || e.metaKey) && e.key === 's') {
    e.preventDefault();
    sendLocaleMessage({ type: 'request-save' });
  }
});

// =============================================================================
// Key Tree Rendering
// =============================================================================

/**
 * Render the key tree in the navigation panel
 */
function renderKeyTree(): void {
  const container = document.getElementById('key-tree');
  if (!container) return;

  // Auto-expand root on first render if there are keys.
  // Done before rendering so we render once with the correct expanded state,
  // instead of rendering collapsed then recursing for a second full render.
  if (localeState.keyTree.length > 0 && !localeState.expandedKeys.has('__root__')) {
    localeState.expandedKeys.add('__root__');
  }

  container.innerHTML = '';

  // Create root node "locale keys"
  const rootNode = document.createElement('div');
  rootNode.className = 'tree-node tree-branch';
  rootNode.dataset.key = '__root__';
  rootNode.dataset.depth = '0';

  const isRootExpanded = localeState.expandedKeys.has('__root__');

  const toggleBtn = document.createElement('button');
  toggleBtn.className = 'tree-toggle';
  toggleBtn.textContent = isRootExpanded ? '▼' : '▶';
  toggleBtn.setAttribute('aria-expanded', isRootExpanded.toString());
  toggleBtn.setAttribute('aria-label', `${isRootExpanded ? 'Collapse' : 'Expand'} locale keys`);

  const nameSpan = document.createElement('span');
  nameSpan.className = 'tree-node-name';
  nameSpan.textContent = 'locale keys';

  rootNode.appendChild(toggleBtn);
  rootNode.appendChild(nameSpan);

  // Toggle expand/collapse for root
  toggleBtn.addEventListener('click', e => {
    e.stopPropagation();
    if (isRootExpanded) {
      localeState.expandedKeys.delete('__root__');
    } else {
      localeState.expandedKeys.add('__root__');
    }
    renderKeyTree();
  });

  // Children container for root
  const childrenContainer = document.createElement('div');
  childrenContainer.className = 'tree-children';
  childrenContainer.style.display = isRootExpanded ? 'block' : 'none';

  // Render tree nodes recursively under root
  for (const node of localeState.keyTree) {
    const nodeElement = createTreeNodeElement(node, 1);
    childrenContainer.appendChild(nodeElement);
  }

  rootNode.appendChild(childrenContainer);
  container.appendChild(rootNode);
  showValidationErrors();
}

/**
 * Create a tree node element recursively
 */
function createTreeNodeElement(node: KeyTreeNode, depth: number): HTMLElement {
  const nodeElement = document.createElement('div');
  nodeElement.className = 'tree-node';
  nodeElement.dataset.key = node.fullKey;
  nodeElement.dataset.depth = depth.toString();
  nodeElement.style.paddingLeft = `${depth * 16}px`;

  const isExpanded = localeState.expandedKeys.has(node.fullKey);
  const isSelected = localeState.selectedKey === node.fullKey;

  if (node.isLeaf) {
    // Leaf node (translation key)
    nodeElement.classList.add('tree-leaf');
    if (isSelected) nodeElement.classList.add('selected');

    const leafIcon = document.createElement('span');
    leafIcon.className = 'tree-icon';
    leafIcon.textContent = '📝';

    const nameSpan = document.createElement('span');
    nameSpan.className = 'tree-node-name';
    nameSpan.textContent = node.name;

    nodeElement.appendChild(leafIcon);
    nodeElement.appendChild(nameSpan);

    // Click to select
    nodeElement.addEventListener('click', () => {
      applyLocaleTransition(coreSelectKey(localeState, node.fullKey));
      renderKeyTree();
      renderLocaleTable();
    });
  } else {
    // Branch node (namespace)
    nodeElement.classList.add('tree-branch');
    if (isExpanded) nodeElement.classList.add('expanded');

    const toggleBtn = document.createElement('button');
    toggleBtn.className = 'tree-toggle';
    toggleBtn.textContent = isExpanded ? '▼' : '▶';
    toggleBtn.setAttribute('aria-expanded', isExpanded.toString());
    toggleBtn.setAttribute('aria-label', `${isExpanded ? 'Collapse' : 'Expand'} ${node.name}`);

    const nameSpan = document.createElement('span');
    nameSpan.className = 'tree-node-name';
    nameSpan.textContent = node.name;

    nodeElement.appendChild(toggleBtn);
    nodeElement.appendChild(nameSpan);

    // Toggle expand/collapse
    toggleBtn.addEventListener('click', e => {
      e.stopPropagation();
      applyLocaleTransition(coreToggleExpanded(localeState, node.fullKey));
      renderKeyTree();
    });

    // Children container
    if (node.children.length > 0) {
      const childrenContainer = document.createElement('div');
      childrenContainer.className = 'tree-children';
      childrenContainer.style.display = isExpanded ? 'block' : 'none';

      for (const child of node.children) {
        const childElement = createTreeNodeElement(child, depth + 1);
        childrenContainer.appendChild(childElement);
      }

      nodeElement.appendChild(childrenContainer);
    }
  }

  return nodeElement;
}

/**
 * Expand parent keys for a given key path
 */
function expandParentKeys(fullKey: string): void {
  const parts = fullKey.split('.');
  for (let i = 1; i < parts.length; i++) {
    const parentKey = parts.slice(0, i).join('.');
    localeState.expandedKeys.add(parentKey);
  }
}

/**
 * Scroll to a key in the tree view
 */
function scrollToKey(key: string): void {
  setTimeout(() => {
    const element = Array.from(document.querySelectorAll<HTMLElement>('.tree-node')).find(
      node => node.dataset.key === key
    );
    if (element) {
      element.scrollIntoView({ behavior: 'smooth', block: 'center' });
      element.classList.add('highlight');
      setTimeout(() => element.classList.remove('highlight'), 1500);
    }
  }, 0);
}

// =============================================================================
// Locale Table Rendering
// =============================================================================

/**
 * Render the locale table for the selected key
 */
function renderLocaleTable(): void {
  const container = document.getElementById('locale-table-container');
  const emptyState = document.getElementById('locale-empty-state');

  if (!container) return;

  // Clear previous content
  const table = container.querySelector('.locale-table');
  if (table) table.remove();

  showValidationErrors();

  // Find the selected node
  const selectedNode = localeState.selectedKey
    ? findNodeByKey(localeState.keyTree, localeState.selectedKey)
    : null;

  if (!selectedNode?.isLeaf) {
    // No leaf node selected - show empty state
    if (emptyState) emptyState.style.display = 'block';
    return;
  }

  if (emptyState) emptyState.style.display = 'none';

  // Create locale table
  const tableElement = document.createElement('table');
  tableElement.className = 'locale-table';

  // Header row
  const thead = document.createElement('thead');
  const headerRow = document.createElement('tr');

  const keyHeader = document.createElement('th');
  keyHeader.textContent = 'Key';
  headerRow.appendChild(keyHeader);

  for (const locale of localeState.locales) {
    const localeHeader = document.createElement('th');
    localeHeader.textContent = locale;
    headerRow.appendChild(localeHeader);
  }

  thead.appendChild(headerRow);
  tableElement.appendChild(thead);

  // Body row for selected key
  const tbody = document.createElement('tbody');
  const row = document.createElement('tr');

  const keyCell = document.createElement('td');
  keyCell.className = 'key-cell';
  keyCell.append(selectedNode.fullKey, keyActions(selectedNode.fullKey));
  row.appendChild(keyCell);

  for (const locale of localeState.locales) {
    const translationCell = document.createElement('td');
    translationCell.className = 'translation-cell';

    // A text can have several lines, which an <input> takes out
    const input = document.createElement('textarea');
    const showAllLines = () => {
      input.rows = input.value.split('\n').length;
    };
    input.className = 'translation-input';
    input.value = selectedNode.translations?.[locale] || '';
    input.placeholder = `Enter ${locale} translation`;
    input.setAttribute('aria-label', `${selectedNode.fullKey} (${locale})`);
    input.dataset.key = selectedNode.fullKey;
    input.dataset.locale = locale;
    showAllLines();

    // Sent while typing, so VS Code shows that the file has changes and undo works
    input.addEventListener('input', () => {
      showAllLines();
      markLocaleDirty();
      if (input.value.trim() !== '') {
        validationErrors = validationErrors.filter(
          error => error.key !== selectedNode.fullKey || error.locale !== locale
        );
        showValidationErrors();
      }
      // Update local state optimistically
      if (selectedNode.translations) {
        selectedNode.translations[locale] = input.value;
      }

      clearTimeout(updateTimer);
      pendingUpdate = {
        type: 'update-translation',
        key: selectedNode.fullKey,
        locale,
        value: input.value,
      };
      updateTimer = setTimeout(sendPendingUpdate, UPDATE_DEBOUNCE_MS);
    });
    input.addEventListener('blur', sendPendingUpdate);

    translationCell.appendChild(input);
    row.appendChild(translationCell);
  }

  tbody.appendChild(row);
  tableElement.appendChild(tbody);
  container.appendChild(tableElement);
  showValidationErrors();
}

/** The buttons that rename and delete the selected key. */
function keyActions(key: string): HTMLElement {
  const actions = document.createElement('div');
  actions.className = 'key-actions';
  const button = (label: string, act: () => void) => {
    const element = document.createElement('button');
    element.className = 'small secondary';
    element.textContent = label;
    element.setAttribute('aria-label', `${label} key ${key}`);
    element.addEventListener('click', act);
    return element;
  };
  actions.append(
    button('Rename', () => openRenameKeyModal(key)),
    // The extension asks first, and says which programs use the key
    button('Delete', () => sendLocaleMessage({ type: 'delete-key', key }))
  );
  return actions;
}

/**
 * Mark locale editor as dirty
 */
function markLocaleDirty(): void {
  localeState.isDirty = true;
}

// =============================================================================
// Validation Error Display
// =============================================================================

/** How many errors are listed that are not next to an input */
const MAX_LISTED_ERRORS = 5;

/** `nav.home (nl-NL): This translation is empty` */
function describeError({ key, locale, message }: LocaleValidationError): string {
  const place = [key, key ? locale && `(${locale})` : locale].filter(Boolean).join(' ');
  return place ? `${place}: ${message}` : message;
}

/**
 * Show the validation errors of the last save: at the inputs of the selected key, at their keys
 * in the tree, and in a list for all others.
 */
function showValidationErrors(): void {
  const inputs = Array.from(document.querySelectorAll<HTMLTextAreaElement>('.translation-input'));
  for (const input of inputs) {
    const error = validationErrors.find(
      ({ key, locale }) => key === input.dataset.key && locale === input.dataset.locale
    );
    input.classList.toggle('error', error !== undefined);
    input.toggleAttribute('aria-invalid', error !== undefined);
    input.parentElement?.querySelector('.error-message')?.remove();
    if (error) {
      const errorDiv = document.createElement('div');
      errorDiv.className = 'error-message';
      errorDiv.textContent = error.message;
      input.parentElement?.appendChild(errorDiv);
    }
  }

  const keysWithErrors = new Set(validationErrors.map(error => error.key));
  for (const leaf of document.querySelectorAll<HTMLElement>('.tree-leaf')) {
    leaf.classList.toggle('error', keysWithErrors.has(leaf.dataset.key));
  }

  const summary = document.getElementById('validation-summary');
  if (!summary) return;
  const elsewhere = validationErrors.filter(
    ({ key, locale }) =>
      !inputs.some(({ dataset }) => dataset.key === key && dataset.locale === locale)
  );
  const lines = elsewhere.slice(0, MAX_LISTED_ERRORS).map(describeError);
  if (elsewhere.length > lines.length) lines.push(`and ${elsewhere.length - lines.length} more`);
  summary.replaceChildren(
    ...lines.map(line => {
      const div = document.createElement('div');
      div.textContent = line;
      return div;
    })
  );
  summary.style.display = lines.length > 0 ? 'block' : 'none';
}

// =============================================================================
// Key Operations
// =============================================================================

/**
 * Open the add key modal
 */
function openAddKeyModal(): void {
  const modal = document.getElementById('add-key-modal');
  const parentKeyInput = document.getElementById('add-key-parent') as HTMLInputElement;

  if (modal) {
    modal.style.display = 'block';
    // Pre-fill parent key if a branch is selected
    if (parentKeyInput && localeState.selectedKey) {
      const selectedNode = findNodeByKey(localeState.keyTree, localeState.selectedKey);
      if (selectedNode && !selectedNode.isLeaf) {
        parentKeyInput.value = selectedNode.fullKey;
      } else if (selectedNode) {
        // If leaf selected, use its parent
        const parts = localeState.selectedKey.split('.');
        if (parts.length > 1) {
          parentKeyInput.value = parts.slice(0, -1).join('.');
        } else {
          parentKeyInput.value = '';
        }
      }
    }
  }
}

/**
 * Close the add key modal
 */
function closeAddKeyModal(): void {
  const modal = document.getElementById('add-key-modal');
  const parentInput = document.getElementById('add-key-parent') as HTMLInputElement;
  const segmentInput = document.getElementById('add-key-segment') as HTMLInputElement;
  const errorEl = document.getElementById('add-key-error');

  if (modal) modal.style.display = 'none';
  if (parentInput) parentInput.value = '';
  if (segmentInput) segmentInput.value = '';
  if (errorEl) {
    errorEl.style.display = 'none';
    errorEl.textContent = '';
  }
}

/**
 * Handle add key confirm
 */
function handleAddKeyConfirm(): void {
  const parentInput = document.getElementById('add-key-parent') as HTMLInputElement;
  const segmentInput = document.getElementById('add-key-segment') as HTMLInputElement;
  const errorEl = document.getElementById('add-key-error');

  if (!segmentInput || !errorEl) return;

  const parentKey = parentInput?.value.trim() || null;
  const newSegment = segmentInput.value.trim();

  const error = validateKeySegment(newSegment);
  if (error) {
    errorEl.textContent = error;
    errorEl.style.display = 'block';
    return;
  }

  // Send to extension
  sendLocaleMessage({
    type: 'add-key',
    parentKey,
    newSegment,
  });

  closeAddKeyModal();
}

/** Open the modal that renames `key`, with its name to change. */
function openRenameKeyModal(key: string): void {
  const input = document.getElementById('rename-key-name') as HTMLInputElement;
  input.value = key;
  input.dataset.key = key;
  showRenameKeyError('');
  document.getElementById('rename-key-modal')!.style.display = 'block';
  input.focus();
}

function showRenameKeyError(error: string): void {
  const element = document.getElementById('rename-key-error')!;
  element.textContent = error;
  element.style.display = error ? 'block' : 'none';
}

const closeRenameKeyModal = (): void => {
  document.getElementById('rename-key-modal')!.style.display = 'none';
};

function handleRenameKeyConfirm(): void {
  const input = document.getElementById('rename-key-name') as HTMLInputElement;
  const oldKey = input.dataset.key;
  const newKey = input.value.trim();
  const error =
    newKey !== oldKey && findNodeByKey(localeState.keyTree, newKey)
      ? `Key '${newKey}' is there already`
      : newKey.split('.').map(validateKeySegment).find(Boolean);
  if (error) {
    showRenameKeyError(error);
    return;
  }
  closeRenameKeyModal();
  if (oldKey && newKey !== oldKey) sendLocaleMessage({ type: 'rename-key', oldKey, newKey });
}

/**
 * Open the add locale modal
 */
function openAddLocaleModal(): void {
  const modal = document.getElementById('add-locale-modal');
  if (modal) {
    modal.style.display = 'block';
  }
}

/**
 * Close the add locale modal
 */
function closeAddLocaleModal(): void {
  const modal = document.getElementById('add-locale-modal');
  const input = document.getElementById('add-locale-code') as HTMLInputElement;
  const errorEl = document.getElementById('add-locale-error');

  if (modal) modal.style.display = 'none';
  if (input) input.value = '';
  if (errorEl) {
    errorEl.style.display = 'none';
    errorEl.textContent = '';
  }
}

/**
 * Handle add locale confirm
 */
function handleAddLocaleConfirm(): void {
  const input = document.getElementById('add-locale-code') as HTMLInputElement;
  const errorEl = document.getElementById('add-locale-error');

  if (!input || !errorEl) return;

  const locale = input.value.trim();

  const formatError = validateLocaleCode(locale);
  if (formatError) {
    errorEl.textContent = formatError;
    errorEl.style.display = 'block';
    return;
  }

  // Check if already exists
  if (localeState.locales.includes(locale)) {
    errorEl.textContent = `Locale '${locale}' already exists`;
    errorEl.style.display = 'block';
    return;
  }

  // Send to extension
  sendLocaleMessage({
    type: 'add-locale',
    locale,
  });

  closeAddLocaleModal();
}

// Initialize when DOM is ready
document.addEventListener('DOMContentLoaded', () => {
  const addKeyBtn = document.getElementById('add-key-btn');
  const addLocaleBtn = document.getElementById('add-locale-btn');
  const addKeyModalCancelBtn = document.getElementById('add-key-cancel');
  const addKeyModalConfirmBtn = document.getElementById('add-key-confirm');
  const addLocaleModalCancelBtn = document.getElementById('add-locale-cancel');
  const addLocaleModalConfirmBtn = document.getElementById('add-locale-confirm');

  if (addKeyBtn) {
    addKeyBtn.addEventListener('click', openAddKeyModal);
  }

  if (addLocaleBtn) {
    addLocaleBtn.addEventListener('click', openAddLocaleModal);
  }

  if (addKeyModalCancelBtn) {
    addKeyModalCancelBtn.addEventListener('click', closeAddKeyModal);
  }

  if (addKeyModalConfirmBtn) {
    addKeyModalConfirmBtn.addEventListener('click', handleAddKeyConfirm);
  }

  if (addLocaleModalCancelBtn) {
    addLocaleModalCancelBtn.addEventListener('click', closeAddLocaleModal);
  }

  if (addLocaleModalConfirmBtn) {
    addLocaleModalConfirmBtn.addEventListener('click', handleAddLocaleConfirm);
  }

  document.getElementById('rename-key-cancel')?.addEventListener('click', closeRenameKeyModal);
  document.getElementById('rename-key-confirm')?.addEventListener('click', handleRenameKeyConfirm);

  // Send ready message to extension
  sendLocaleMessage({ type: 'ready' });
});
