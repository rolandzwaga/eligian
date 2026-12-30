/**
 * Locale editor validation: recursive ILocalesConfiguration validation.
 */

import type { ILocalesConfiguration } from 'eligius';
import { validateLabelText, validateLanguageCode } from './LocaleValidation.js';
import type { LocaleValidationError } from './types.js';

/**
 * Validate ILocalesConfiguration.
 */
export function validateLocaleConfig(config: ILocalesConfiguration): LocaleValidationError[] {
  const errors: LocaleValidationError[] = [];

  for (const [locale, data] of Object.entries(config)) {
    // Validate locale code format
    const langError = validateLanguageCode(locale);
    if (langError) {
      errors.push({
        locale,
        field: 'locale',
        message: langError.message,
        code: langError.code,
      });
    }

    // Validate translation values recursively
    validateLocaleData(data, locale, '', errors);
  }

  return errors;
}

/**
 * Recursively validate locale data.
 */
function validateLocaleData(
  data: unknown,
  locale: string,
  keyPath: string,
  errors: LocaleValidationError[]
): void {
  if (typeof data === 'object' && data !== null && !('$ref' in data)) {
    for (const [key, value] of Object.entries(data)) {
      const fullKey = keyPath ? `${keyPath}.${key}` : key;

      if (typeof value === 'string') {
        const labelError = validateLabelText(value);
        if (labelError) {
          errors.push({
            key: fullKey,
            locale,
            field: 'label',
            message: labelError.message,
            code: labelError.code,
          });
        }
      } else if (typeof value === 'object' && value !== null) {
        validateLocaleData(value, locale, fullKey, errors);
      }
    }
  }
}
