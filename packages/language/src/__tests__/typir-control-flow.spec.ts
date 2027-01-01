/**
 * Integration Tests: Control Flow Type Checking (US4)
 *
 * Tests Typir integration for validating control flow statements:
 * - IfStatement: Condition must be boolean (warning if not)
 * - ForStatement: Collection must be array (error if not)
 *
 * Per Constitution Principle II: Integration tests MUST be isolated in separate files.
 */

import { beforeAll, describe, expect, test } from 'vitest';
import { messageText } from '../utils/diagnostic-message.js';
import { createTestContext, type TestContext } from './test-helpers.js';

describe('US4: Control Flow Type Checking (Integration)', () => {
  let ctx: TestContext;

  beforeAll(() => {
    ctx = createTestContext();
  });

  // T049-1: Warning on non-boolean condition
  test('should warn on non-boolean if condition', async () => {
    const code = `
      const value = "string"

      action testAction() [
        if (@value) {
          selectElement("#box")
        }
      ]
    `;
    const { warnings } = await ctx.parseAndValidate(code);

    const conditionWarnings = warnings.filter(
      w =>
        messageText(w.message).includes('boolean') || messageText(w.message).includes('condition')
    );
    expect(conditionWarnings.length).toBeGreaterThan(0);
  });

  // T049-2: Error on non-array collection in for loop
  test('should error on non-array collection in for statement', async () => {
    const code = `
      const notArray = "string"

      action testAction() [
        for (item in @notArray) {
          selectElement("#box")
        }
      ]
    `;
    const { errors } = await ctx.parseAndValidate(code);

    const collectionErrors = errors.filter(
      e => messageText(e.message).includes('array') || messageText(e.message).includes('collection')
    );
    expect(collectionErrors.length).toBeGreaterThan(0);
  });

  // T049-3: No error on valid array collection
  test('should not error on valid array collection', async () => {
    const code = `
      action testAction() [
        for (item in [".item-1", ".item-2", ".item-3"]) {
          selectElement(@@item)
        }
      ]

      timeline "Test" in "#app" using raf {
        at 0s..1s testAction()
      }
    `;
    const { errors } = await ctx.parseAndValidate(code);

    const collectionErrors = errors.filter(
      e => messageText(e.message).includes('array') || messageText(e.message).includes('collection')
    );
    expect(collectionErrors.length).toBe(0);
  });

  // T049-4: Validation of comparison expression (should be boolean)
  test('should not warn on boolean comparison expression', async () => {
    const code = `
      const count = 5

      action testAction() [
        if (count > 3) {
          selectElement("#box")
        }
      ]
    `;
    const { warnings } = await ctx.parseAndValidate(code);

    const conditionWarnings = warnings.filter(
      w =>
        messageText(w.message).includes('boolean') || messageText(w.message).includes('condition')
    );
    expect(conditionWarnings.length).toBe(0);
  });

  // T049-5: Warning on empty if branch
  test('should warn on empty if branch', async () => {
    const code = `
      const value = true

      action testAction() [
        if (value) {
        }
      ]
    `;
    const { warnings } = await ctx.parseAndValidate(code);

    const emptyWarnings = warnings.filter(
      w => messageText(w.message).includes('empty') || messageText(w.message).includes('branch')
    );
    expect(emptyWarnings.length).toBeGreaterThan(0);
  });
});
