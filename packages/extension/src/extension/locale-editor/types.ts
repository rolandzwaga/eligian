/**
 * Message protocol types for Locale Editor
 * Bidirectional communication between Extension (Node.js) and Webview (Browser)
 */

// =============================================================================
// Key Tree Types (Editor UI Model)
// =============================================================================

/** A node in the tree of keys: a group, or a key with its translations (leaf). */
export interface KeyTreeNode {
  /** Segment name (e.g., "nav" or "home") */
  name: string;

  /** Full key path (e.g., "nav.home") */
  fullKey: string;

  /** Whether this node has a translation value (leaf node) */
  isLeaf: boolean;

  /** Child nodes (empty for leaf nodes) */
  children: KeyTreeNode[];

  /** Translations for this key (only for leaf nodes) - localeCode → translation */
  translations?: Record<string, string>;
}

// =============================================================================
// Validation Types
// =============================================================================

/**
 * Validation error details for locale editor
 */
export interface LocaleValidationError {
  /** Translation key where error occurred (e.g., "nav.home") */
  key?: string;
  /** Locale code where error occurred (e.g., "en-US") */
  locale?: string;
  /** Field name that failed validation */
  field: string;
  /** Human-readable error message */
  message: string;
  /** Machine-readable error code */
  code: string;
}

// =============================================================================
// Message Protocol Types
// =============================================================================

/**
 * Messages sent from Extension to Webview
 */
export type LocaleToWebviewMessage =
  | {
      type: 'initialize';
      /** All locale codes in this file */
      locales: string[];
      /** Tree structure for navigation panel (serializable format) */
      keyTree: KeyTreeNode[];
      /** File path for display */
      filePath: string;
      /** Optional key to auto-select after initialization */
      selectedKey?: string;
    }
  | {
      type: 'select-key';
      /** Translation key to select and scroll into view */
      key: string;
    }
  | {
      type: 'reload';
      /** All locale codes in this file */
      locales: string[];
      /** Updated tree structure, after an external change or an added, renamed or deleted key or locale */
      keyTree: KeyTreeNode[];
      /** The key to select: the one just added or renamed */
      selectedKey?: string;
    }
  | {
      type: 'validation-error';
      /** Validation errors by key */
      errors: LocaleValidationError[];
    }
  | {
      type: 'save-complete';
      /** Whether save succeeded */
      success: boolean;
    };

/**
 * Messages sent from Webview to Extension
 */
export type LocaleToExtensionMessage =
  | {
      type: 'ready';
    }
  | {
      type: 'update-translation';
      /** Translation key (e.g., "nav.home") */
      key: string;
      /** Locale code (e.g., "en-US") */
      locale: string;
      /** New translation value */
      value: string;
    }
  | {
      type: 'add-key';
      /** Parent key (null for root level) */
      parentKey: string | null;
      /** New segment name to add */
      newSegment: string;
    }
  | {
      type: 'delete-key';
      /** Translation key to delete */
      key: string;
    }
  | {
      type: 'rename-key';
      /** Old translation key */
      oldKey: string;
      /** New translation key */
      newKey: string;
    }
  | {
      type: 'add-locale';
      /** New locale code to add (e.g., "fr-FR") */
      locale: string;
    }
  | {
      type: 'request-save';
    };
