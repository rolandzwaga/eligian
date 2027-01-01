/**
 * Integration tests for Typir-based constant validation (User Story 2)
 *
 * Tests cover:
 * - Reserved keyword detection in constant declarations
 * - Valid constant names that don't conflict with keywords
 */

import { beforeAll, describe, expect, test } from 'vitest';
import { messageText } from '../utils/diagnostic-message.js';
import { createTestContext, type TestContext } from './test-helpers.js';

describe('US2: Reserved Keyword Validation (Integration)', () => {
  let ctx: TestContext;

  beforeAll(() => {
    ctx = createTestContext();
  });

  test('T026-1: Parser error on const if = 5 (grammar keyword)', async () => {
    const code = `
      const if = 5

      timeline "test" in "#app" using raf {}
    `;

    const { document } = await ctx.parseAndValidate(code);

    // Grammar keywords cause parser errors (which is correct behavior)
    expect(document.parseResult.parserErrors.length).toBeGreaterThan(0);
  });

  test('T026-2: Parser error on const timeline = "test" (grammar keyword)', async () => {
    const code = `
      const timeline = "test"

      timeline "real" in "#app" using raf {}
    `;

    const { document } = await ctx.parseAndValidate(code);

    // Grammar keywords cause parser errors (which is correct behavior)
    expect(document.parseResult.parserErrors.length).toBeGreaterThan(0);
  });

  test('T026-3: Parser error on const action = 42 (grammar keyword)', async () => {
    const code = `
      const action = 42

      timeline "test" in "#app" using raf {}
    `;

    const { document } = await ctx.parseAndValidate(code);

    // Grammar keywords cause parser errors (which is correct behavior)
    expect(document.parseResult.parserErrors.length).toBeGreaterThan(0);
  });

  test('T026-4: No error on const duration = 100 (valid name)', async () => {
    const code = `
      const duration = 100

      timeline "test" in "#app" using raf {}
    `;

    const { errors } = await ctx.parseAndValidate(code);

    // Filter out non-related errors (e.g., timeline validation)
    const reservedKeywordErrors = errors.filter(e => messageText(e.message).includes('reserved'));
    expect(reservedKeywordErrors.length).toBe(0);
  });

  test('T026-5: No error on const myVar = "test" (valid name)', async () => {
    const code = `
      const myVar = "test"

      timeline "test" in "#app" using raf {}
    `;

    const { errors } = await ctx.parseAndValidate(code);

    // Filter out non-related errors
    const reservedKeywordErrors = errors.filter(e => messageText(e.message).includes('reserved'));
    expect(reservedKeywordErrors.length).toBe(0);
  });
});
