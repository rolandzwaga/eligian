/**
 * Message protocol types for Locale Editor
 * Bidirectional communication between Extension (Node.js) and Webview (Browser)
 */

// Import and re-export types from Eligius library
import type { TLanguageCode } from 'eligius';

export type { TLanguageCode };

// =============================================================================
// Key Tree Types (Editor UI Model)
// =============================================================================

/**
 * Node in the key tree for navigation panel.
 * Represents either a branch (namespace) or leaf (translation key).
 */
export interface KeyTreeNode {
  /** Segment name (e.g., "nav" or "home") */
  name: string;

  /** Full key path (e.g., "nav.home") */
  fullKey: string;

  /** Whether this node has a translation value (leaf node) */
  isLeaf: boolean;

  /** Child nodes (empty for leaf nodes) */
  children: KeyTreeNode[];

  /** Translations for this key (only for leaf nodes) */
  translations?: Map<TLanguageCode, string>;
}

/**
 * Serializable version of KeyTreeNode for JSON messages.
 * Uses Record instead of Map for JSON compatibility.
 */
export interface SerializableKeyTreeNode {
  /** Segment name (e.g., "nav" or "home") */
  name: string;

  /** Full key path (e.g., "nav.home") */
  fullKey: string;

  /** Whether this node has a translation value (leaf node) */
  isLeaf: boolean;

  /** Child nodes (empty for leaf nodes) */
  children: SerializableKeyTreeNode[];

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
      keyTree: SerializableKeyTreeNode[];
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
      /** Updated tree structure, after an external change or an added or renamed key or locale */
      keyTree: SerializableKeyTreeNode[];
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
    }
  | {
      type: 'usage-check-response';
      /** Translation key that was checked */
      key: string;
      /** File URIs where this key is used */
      usageFiles: string[];
    }
  | {
      type: 'delete-confirmed';
      /** Translation key to delete */
      key: string;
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
    }
  | {
      type: 'check-usage';
      /** Translation key to check usage for */
      key: string;
    }
  | {
      type: 'request-delete';
      /** Translation key to delete */
      key: string;
      /** Usage files for confirmation message */
      usageFiles: string[];
    };
