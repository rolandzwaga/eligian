/**
 * Label Editor Accessibility Tests (Feature 036, User Story 5)
 *
 * Tests verify accessibility requirements:
 * - T048: CSS variables for theme support
 * - T049: Tabindex on interactive elements, keyboard shortcuts
 * - T050: ARIA labels on all elements
 * - T052: Visible focus indicators
 *
 * These tests parse the HTML template and verify accessibility attributes
 * are present, without requiring a full VS Code webview runtime.
 */

import * as fs from 'node:fs';
import * as path from 'node:path';
import { fileURLToPath } from 'node:url';
import { JSDOM } from 'jsdom';
import { beforeAll, describe, expect, it } from 'vitest';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

describe('Label Editor Accessibility (Feature 036, User Story 5)', () => {
  let dom: JSDOM;
  let document: Document;
  let styleContent: string;

  beforeAll(() => {
    // Load the HTML template
    const templatePath = path.join(__dirname, '..', 'templates', 'locale-editor.html');
    const html = fs.readFileSync(templatePath, 'utf8');
    dom = new JSDOM(html, { runScripts: 'outside-only' });
    document = dom.window.document;

    // Extract style content for CSS testing
    const styleElement = document.querySelector('style');
    styleContent = styleElement?.textContent ?? '';
  });

  describe('T048: CSS Variables for Theme Support', () => {
    it('should use VS Code CSS variables for colors', () => {
      // Check that VS Code theme variables are used
      expect(styleContent).toContain('--vscode-foreground');
      expect(styleContent).toContain('--vscode-editor-background');
      expect(styleContent).toContain('--vscode-button-background');
      expect(styleContent).toContain('--vscode-button-foreground');
      expect(styleContent).toContain('--vscode-input-background');
      expect(styleContent).toContain('--vscode-input-foreground');
    });

    it('should use VS Code CSS variables for borders and panels', () => {
      expect(styleContent).toContain('--vscode-panel-border');
      expect(styleContent).toContain('--vscode-sideBar-background');
      expect(styleContent).toContain('--vscode-titleBar-activeBackground');
    });

    it('should use VS Code CSS variables for list items', () => {
      expect(styleContent).toContain('--vscode-list-activeSelectionBackground');
      expect(styleContent).toContain('--vscode-list-hoverBackground');
    });

    it('should use VS Code CSS variables for focus states', () => {
      expect(styleContent).toContain('--vscode-focusBorder');
    });

    it('should use VS Code CSS variables for validation errors', () => {
      expect(styleContent).toContain('--vscode-errorForeground');
      expect(styleContent).toContain('--vscode-inputValidation-errorBorder');
      expect(styleContent).toContain('--vscode-inputValidation-errorBackground');
    });
  });

  describe('T049: Tabindex on Interactive Elements and Keyboard Shortcuts', () => {
    it('should have tabindex on buttons', () => {
      const buttons = document.querySelectorAll('button');
      expect(buttons.length).toBeGreaterThan(0);

      // Buttons should be focusable by default (no negative tabindex)
      buttons.forEach(button => {
        const tabIndex = button.getAttribute('tabindex');
        // Either no tabindex (default focusable) or non-negative
        expect(tabIndex === null || Number.parseInt(tabIndex, 10) >= 0).toBe(true);
      });
    });

    it('should have role="button" on interactive buttons', () => {
      expect(document.getElementById('add-key-btn')?.getAttribute('role')).toBe('button');
      expect(document.getElementById('add-locale-btn')?.getAttribute('role')).toBe('button');
    });
  });

  describe('T050: ARIA Labels on Elements', () => {
    it('should have aria-label on the buttons and the key tree', () => {
      const labelOf = (id: string) => document.getElementById(id)?.getAttribute('aria-label');
      expect(labelOf('add-key-btn')).toBe('Add Translation Key');
      expect(labelOf('add-locale-btn')).toBe('Add Locale');
      expect(labelOf('key-tree')).toBe('Translation Keys');
    });

    it('should have aria-live on empty state for screen reader announcements', () => {
      const emptyState = document.getElementById('locale-empty-state');
      expect(emptyState?.getAttribute('aria-live')).toBe('polite');
      expect(emptyState?.getAttribute('role')).toBe('status');
    });
  });

  describe('T052: Visible Focus Indicators', () => {
    it('should have CSS rules for focus states on all elements', () => {
      // Check generic focus rule
      expect(styleContent).toContain('*:focus');
      expect(styleContent).toContain('outline:');
    });

    it('should have specific focus rules for buttons', () => {
      expect(styleContent).toContain('button:focus');
    });

    it('should have specific focus rules for inputs', () => {
      expect(styleContent).toContain('input:focus');
    });

    it('should have specific focus rules for selects', () => {
      expect(styleContent).toContain('select:focus');
    });

    it('should use focusBorder variable for focus indicator color', () => {
      // Find focus-related CSS rules
      const focusRuleMatch = styleContent.match(/[*\w:,\s]+focus[^{]*\{[^}]+\}/g);
      expect(focusRuleMatch).not.toBeNull();

      // At least one focus rule should use --vscode-focusBorder
      const hasFocusBorderVar = focusRuleMatch?.some(rule => rule.includes('--vscode-focusBorder'));
      expect(hasFocusBorderVar).toBe(true);
    });

    it('should have outline-offset for better visibility', () => {
      expect(styleContent).toContain('outline-offset');
    });
  });

  describe('Keyboard Navigation Support in Webview Script', () => {
    // These tests verify the webview script includes keyboard navigation handlers
    // The actual keyboard handling is tested dynamically at runtime

    it('should intercept Ctrl+S for save shortcut (verified in webview script)', () => {
      // The webview script locale-editor.ts includes:
      // document.addEventListener('keydown', e => { if ((e.ctrlKey || e.metaKey) && e.key === 's') ... })
      // This cannot be tested without loading the script, but we document it here
      // and verify the script file exists and contains the handler
      const scriptPath = path.join(__dirname, '..', '..', '..', '..', 'media', 'locale-editor.ts');
      const scriptContent = fs.readFileSync(scriptPath, 'utf8');

      expect(scriptContent).toContain("e.key === 's'");
      expect(scriptContent).toContain('e.ctrlKey');
      expect(scriptContent).toContain('e.metaKey');
    });
  });
});
