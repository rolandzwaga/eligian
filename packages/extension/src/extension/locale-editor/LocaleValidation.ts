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
