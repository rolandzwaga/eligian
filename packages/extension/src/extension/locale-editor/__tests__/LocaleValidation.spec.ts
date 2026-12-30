import { describe, expect, it } from 'vitest';
import { validateLabelText, validateLanguageCode } from '../LocaleValidation.js';

describe('LocaleValidation', () => {
  describe('validateLanguageCode', () => {
    it('should return error for empty string', () => {
      const error = validateLanguageCode('');
      expect(error).not.toBeNull();
      expect(error?.code).toBe('empty_language_code');
    });

    it('should return error for invalid pattern (lowercase country)', () => {
      const error = validateLanguageCode('en-us');
      expect(error).not.toBeNull();
      expect(error?.code).toBe('invalid_language_code');
      expect(error?.message).toContain('xx-XX');
    });

    it('should return error for invalid pattern (uppercase language)', () => {
      const error = validateLanguageCode('EN-US');
      expect(error).not.toBeNull();
      expect(error?.code).toBe('invalid_language_code');
    });

    it('should return error for missing hyphen', () => {
      const error = validateLanguageCode('enus');
      expect(error).not.toBeNull();
      expect(error?.code).toBe('invalid_language_code');
    });

    it('should return null for valid 2-letter language code', () => {
      const error = validateLanguageCode('en-US');
      expect(error).toBeNull();
    });

    it('should return null for valid 3-letter language code', () => {
      const error = validateLanguageCode('nld-NLD');
      expect(error).toBeNull();
    });

    it('should return null for common language codes', () => {
      const codes = ['en-US', 'nl-NL', 'fr-FR', 'de-DE', 'es-ES', 'ja-JP', 'zh-CN'];
      codes.forEach(code => {
        const error = validateLanguageCode(code);
        expect(error).toBeNull();
      });
    });
  });

  describe('validateLabelText', () => {
    it('should return error for empty string', () => {
      const error = validateLabelText('');
      expect(error).not.toBeNull();
      expect(error?.code).toBe('empty_label');
    });

    it('should return error for whitespace-only string', () => {
      const error = validateLabelText('   ');
      expect(error).not.toBeNull();
      expect(error?.code).toBe('empty_label');
    });

    it('should return null for valid label text', () => {
      const error = validateLabelText('Welcome to Eligian');
      expect(error).toBeNull();
    });

    it('should allow long text', () => {
      const longText = 'A'.repeat(5000);
      const error = validateLabelText(longText);
      expect(error).toBeNull();
    });

    it('should allow special characters and unicode', () => {
      const error = validateLabelText('Hëllö Wörld! 你好世界');
      expect(error).toBeNull();
    });
  });
});
