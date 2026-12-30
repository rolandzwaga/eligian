import { beforeAll, beforeEach, describe, expect, test } from 'vitest';
import { createTestContext, type TestContext } from '../test-helpers.js';

/**
 * What the errors that the language server registers for a stylesheet do in the document. That it
 * registers them is tested in `asset-update-handlers.spec.ts` of the extension.
 */
describe('CSS Hot-Reload - Notification Error Handling', () => {
  let ctx: TestContext;

  // Expensive setup - runs once per suite
  beforeAll(async () => {
    ctx = createTestContext();
  });

  beforeEach(() => {
    // Clear CSS registry before each test for isolation
    ctx.services.Eligian.css.CSSRegistry.clearAll();
  });

  test('should show CSS file error diagnostic when CSS has parse errors', async () => {
    // This test verifies end-to-end behavior: CSS file errors should appear
    // as diagnostics in the Eligian document (at the import statement)

    const cssRegistry = ctx.services.Eligian.css.CSSRegistry;
    const cssFileUri = 'file:///broken.css';

    // Register CSS with parse errors (simulating failed CSS load)
    cssRegistry.updateCSSFile(cssFileUri, {
      classes: new Set(),
      ids: new Set(),
      classLocations: new Map(),
      idLocations: new Map(),
      classRules: new Map(),
      idRules: new Map(),
      errors: [
        {
          message: 'Unclosed block',
          filePath: cssFileUri,
          line: 5,
          column: 10,
        },
      ],
    });

    const code = `
      styles "./broken.css"

      action test() [
        addClass("button")
      ]

      timeline "test" in ".container" using raf {
        at 0s test()
      }
    `;

    const { diagnostics } = await ctx.parseAndValidate(code);

    // Should have CSS file error diagnostic
    const cssFileErrors = diagnostics.filter(e => e.data?.code === 'invalid_css_file');
    expect(cssFileErrors.length).toBeGreaterThan(0);
    expect(cssFileErrors[0].message).toContain('syntax errors');
  });
});
