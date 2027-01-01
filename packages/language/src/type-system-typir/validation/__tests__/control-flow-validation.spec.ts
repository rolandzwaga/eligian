/**
 * Unit Tests: Control Flow Validation Rules (US4)
 *
 * Tests the control flow validation rules in isolation:
 * - IfStatement validation (boolean condition, empty then branch)
 * - ForStatement validation (array collection, empty body)
 *
 * Note: Empty else branch validation is not tested because we cannot reliably
 * detect if the 'else' keyword was present in source code.
 */

import { describe, expect, test } from 'vitest';
import { createTestContext } from '../../../__tests__/test-helpers.js';
import { messageText } from '../../../utils/diagnostic-message.js';

describe('Control Flow Validation (Unit Tests)', () => {
  const ctx = createTestContext();

  describe('IfStatement Validation', () => {
    test('should warn on string literal condition', async () => {
      const code = `
        action test() [
          if ("string") {
            selectElement("#box")
          }
        ]
      `;
      const { warnings } = await ctx.parseAndValidate(code);
      const conditionWarnings = warnings.filter(w => messageText(w.message).includes('boolean'));
      expect(conditionWarnings.length).toBeGreaterThan(0);
    });

    test('should warn on number literal condition', async () => {
      const code = `
        action test() [
          if (42) {
            selectElement("#box")
          }
        ]
      `;
      const { warnings } = await ctx.parseAndValidate(code);
      const conditionWarnings = warnings.filter(w => messageText(w.message).includes('boolean'));
      expect(conditionWarnings.length).toBeGreaterThan(0);
    });

    test('should not warn on boolean literal condition', async () => {
      const code = `
        action test() [
          if (true) {
            selectElement("#box")
          }
        ]
      `;
      const { warnings } = await ctx.parseAndValidate(code);
      const conditionWarnings = warnings.filter(w => messageText(w.message).includes('boolean'));
      expect(conditionWarnings.length).toBe(0);
    });

    test('should not warn on comparison expression', async () => {
      const code = `
        const count = 5
        action test() [
          if (count > 3) {
            selectElement("#box")
          }
        ]
      `;
      const { warnings } = await ctx.parseAndValidate(code);
      const conditionWarnings = warnings.filter(w => messageText(w.message).includes('boolean'));
      expect(conditionWarnings.length).toBe(0);
    });

    test('should warn on empty then branch', async () => {
      const code = `
        action test() [
          if (true) {
          }
        ]
      `;
      const { warnings } = await ctx.parseAndValidate(code);
      const emptyWarnings = warnings.filter(w => messageText(w.message).includes('empty'));
      expect(emptyWarnings.length).toBeGreaterThan(0);
    });

    // Note: Empty else branch test removed because we cannot reliably detect
    // if the 'else' keyword was present in the source (Langium AST always
    // includes elseOps array even when no else clause exists).
    // This would cause false positives for valid `if (x) { ... }` statements.
  });

  describe('ForStatement Validation', () => {
    test('should error on string literal collection', async () => {
      const code = `
        action test() [
          for (item in "string") {
            selectElement("#box")
          }
        ]
      `;
      const { errors } = await ctx.parseAndValidate(code);
      const collectionErrors = errors.filter(e => messageText(e.message).includes('array'));
      expect(collectionErrors.length).toBeGreaterThan(0);
    });

    test('should error on number literal collection', async () => {
      const code = `
        action test() [
          for (item in 42) {
            selectElement("#box")
          }
        ]
      `;
      const { errors } = await ctx.parseAndValidate(code);
      const collectionErrors = errors.filter(e => messageText(e.message).includes('array'));
      expect(collectionErrors.length).toBeGreaterThan(0);
    });

    test('should not error on array literal collection', async () => {
      const code = `
        action test() [
          for (item in [".item-1", ".item-2"]) {
            selectElement(@@item)
          }
        ]
      `;
      const { errors } = await ctx.parseAndValidate(code);
      const collectionErrors = errors.filter(e => messageText(e.message).includes('array'));
      expect(collectionErrors.length).toBe(0);
    });

    test('should not error on array literal collection', async () => {
      const code = `
        action test() [
          for (item in [".item-1", ".item-2"]) {
            selectElement(@@item)
          }
        ]
      `;
      const { errors } = await ctx.parseAndValidate(code);
      const collectionErrors = errors.filter(e => messageText(e.message).includes('array'));
      expect(collectionErrors.length).toBe(0);
    });

    test('should warn on empty for body', async () => {
      const code = `
        action test() [
          for (item in [".item-1", ".item-2"]) {
          }
        ]
      `;
      const { warnings } = await ctx.parseAndValidate(code);
      const emptyWarnings = warnings.filter(w => messageText(w.message).includes('empty'));
      expect(emptyWarnings.length).toBeGreaterThan(0);
    });
  });
});
