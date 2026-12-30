/**
 * Pure validation functions for locale editor
 * No VSCode dependencies - can be tested in isolation
 */

import { isLanguageCode } from '@eligian/shared-utils/language-code';

interface ValidationError {
  field: string;
  message: string;
  code: string;
}

// Translation key segment: alphanumeric, underscore, hyphen (no dots - dots are separators)
const KEY_SEGMENT_REGEX = /^[a-zA-Z0-9_-]+$/;

/**
 * Validate language code matches xx-XX pattern
 */
export function validateLanguageCode(code: string): ValidationError | null {
  if (!code || code.trim().length === 0) {
    return {
      field: 'languageCode',
      message: 'Language code cannot be empty',
      code: 'empty_language_code',
    };
  }

  if (!isLanguageCode(code)) {
    return {
      field: 'languageCode',
      message: 'Language code must match pattern xx-XX (e.g., en-US, nl-NL)',
      code: 'invalid_language_code',
    };
  }

  return null;
}

/**
 * Validate translation key format for ILocalesConfiguration format (FR-015)
 * Keys can be nested with dots (e.g., "nav.home.button")
 * Each segment must contain only alphanumeric characters, underscores, or hyphens
 */
export function validateTranslationKey(
  key: string,
  existingKeys?: string[],
  currentKey?: string
): ValidationError | null {
  // Check for empty string
  if (!key || key.trim().length === 0) {
    return {
      field: 'key',
      message: 'Translation key cannot be empty',
      code: 'empty_key',
    };
  }

  // Check for leading/trailing dots
  if (key.startsWith('.') || key.endsWith('.')) {
    return {
      field: 'key',
      message: 'Translation key cannot start or end with a dot',
      code: 'invalid_key_format',
    };
  }

  // Split by dots and validate each segment
  const segments = key.split('.');

  for (let i = 0; i < segments.length; i++) {
    const segment = segments[i];

    // Check for empty segments (consecutive dots)
    if (segment.length === 0) {
      return {
        field: 'key',
        message: 'Translation key cannot contain empty segments (consecutive dots)',
        code: 'empty_key_segment',
      };
    }

    // Check segment characters
    if (!KEY_SEGMENT_REGEX.test(segment)) {
      return {
        field: 'key',
        message: `Key segment '${segment}' contains invalid characters. Only alphanumeric characters, underscores, and hyphens are allowed`,
        code: 'invalid_key_characters',
      };
    }
  }

  // Check for duplicates if existingKeys provided
  if (existingKeys) {
    const isDuplicate = existingKeys.some(
      existingKey => existingKey === key && existingKey !== currentKey
    );
    if (isDuplicate) {
      return {
        field: 'key',
        message: `Translation key '${key}' already exists`,
        code: 'duplicate_key',
      };
    }
  }

  return null;
}

/** The code of an empty translation: shown, but no reason not to save */
export const EMPTY_TRANSLATION = 'empty_label';

/**
 * Validate label text is non-empty
 */
export function validateLabelText(text: string): ValidationError | null {
  if (!text || text.trim().length === 0) {
    return {
      field: 'label',
      message: 'This translation is empty',
      code: EMPTY_TRANSLATION,
    };
  }

  return null;
}
