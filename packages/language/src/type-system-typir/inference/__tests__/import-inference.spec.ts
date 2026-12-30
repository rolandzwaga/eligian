/**
 * Unit tests for import inference rules
 *
 * Tests verify that Typir inference rules correctly infer ImportType
 * from DefaultImport and NamedImport AST nodes.
 *
 * T017-1: DefaultImport inference from keywords (layout/styles/provider). The type of a named
 * import comes from its extension: `utils/__tests__/asset-type-inference.spec.ts`.
 */

import { describe, expect, it } from 'vitest';
import { inferAssetTypeFromKeyword } from '../import-inference.js';

describe('Import Inference Rules (Unit)', () => {
  describe('T017-1: DefaultImport inference from keywords', () => {
    it('should infer html type from layout keyword', () => {
      const result = inferAssetTypeFromKeyword('layout');
      expect(result).toBe('html');
    });

    it('should infer css type from styles keyword', () => {
      const result = inferAssetTypeFromKeyword('styles');
      expect(result).toBe('css');
    });

    it('should infer media type from provider keyword', () => {
      const result = inferAssetTypeFromKeyword('provider');
      expect(result).toBe('media');
    });

    it('should infer json type from locales keyword', () => {
      const result = inferAssetTypeFromKeyword('locales');
      expect(result).toBe('json');
    });
  });
});
