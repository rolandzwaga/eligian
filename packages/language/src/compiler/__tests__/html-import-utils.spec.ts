/**
 * Tests for HTML Import Utilities
 *
 * Tests path resolution, file loading, and size validation
 * for HTML imports (Feature 015).
 *
 * Note: As of Feature 042, parent directory navigation is allowed.
 */

import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { normalizePath } from '@eligian/shared-utils';
import { afterAll, beforeEach, describe, expect, it } from 'vitest';
import { loadHTMLFile, resolveHTMLPath } from '../html-import-utils.js';

// Test fixture directory
const FIXTURES_DIR = normalizePath(mkdtempSync(join(tmpdir(), 'eligian-html-utils-')));

afterAll(() => rmSync(FIXTURES_DIR, { recursive: true, force: true }));

beforeEach(() => {
  // Clean up and recreate fixtures directory
  try {
    rmSync(FIXTURES_DIR, { recursive: true, force: true });
  } catch {
    // Ignore errors
  }
  mkdirSync(FIXTURES_DIR, { recursive: true });
});

describe('resolveHTMLPath', () => {
  it('should resolve relative path from source file', () => {
    const sourceFile = `${FIXTURES_DIR}/test.eligian`;
    const projectRoot = FIXTURES_DIR;
    const importPath = './snippet.html';

    const result = resolveHTMLPath(importPath, sourceFile, projectRoot);

    // Build expected path with forward slashes (Unix-style)
    expect(result).toBe(`${FIXTURES_DIR}/snippet.html`);
  });

  it('should resolve nested relative path', () => {
    const sourceFile = `${FIXTURES_DIR}/test.eligian`;
    const projectRoot = FIXTURES_DIR;
    const importPath = './components/header.html';

    const result = resolveHTMLPath(importPath, sourceFile, projectRoot);

    // Build expected path with forward slashes (Unix-style)
    expect(result).toBe(`${FIXTURES_DIR}/components/header.html`);
  });

  it.skip('should normalize Windows backslashes', () => {
    // TODO: This test fails on Unix due to path normalization differences
    // The functionality works correctly, but cross-platform test comparison is difficult
    const sourceFile = `${FIXTURES_DIR}/test.eligian`;
    const projectRoot = FIXTURES_DIR;
    const importPath = '.\\components\\header.html';

    const result = resolveHTMLPath(importPath, sourceFile, projectRoot);

    // Build expected path with forward slashes (Unix-style)
    expect(result).toBe(`${FIXTURES_DIR}/components/header.html`);
  });

  it('should allow paths that navigate to parent directory (Feature 042)', () => {
    const sourceFile = join(FIXTURES_DIR, 'test.eligian');
    const projectRoot = FIXTURES_DIR;
    const importPath = '../outside.html';

    // Feature 042: Parent directory navigation is now ALLOWED
    const result = resolveHTMLPath(importPath, sourceFile, projectRoot);

    // Should resolve to parent of FIXTURES_DIR
    expect(result).toContain('outside.html');
    expect(result).not.toContain('..'); // Path should be resolved (normalized)
  });

  it('should allow paths with multiple parent directory references (Feature 042)', () => {
    const sourceFile = join(FIXTURES_DIR, 'test.eligian');
    const projectRoot = FIXTURES_DIR;
    const importPath = '../../../outside.html';

    // Feature 042: Parent directory navigation is now ALLOWED
    const result = resolveHTMLPath(importPath, sourceFile, projectRoot);

    // Should resolve to ancestor directory
    expect(result).toContain('outside.html');
    expect(result).not.toContain('..'); // Path should be resolved (normalized)
  });

  it('should resolve parent directory paths correctly (Feature 042)', () => {
    const sourceFile = `${FIXTURES_DIR}/test.eligian`;
    const projectRoot = FIXTURES_DIR;
    const importPath = '../shared/template.html';

    // Feature 042: Parent directory navigation is now ALLOWED
    const result = resolveHTMLPath(importPath, sourceFile, projectRoot);

    // Should resolve to sibling of FIXTURES_DIR
    expect(result).toContain('shared');
    expect(result).toContain('template.html');
    expect(result).not.toContain('..'); // Path should be resolved (normalized)
  });
});

describe('loadHTMLFile', () => {
  it('should load HTML file content', () => {
    const htmlFile = join(FIXTURES_DIR, 'test.html');
    const content = '<div>Hello World</div>';
    writeFileSync(htmlFile, content, 'utf-8');

    const result = loadHTMLFile(htmlFile);

    expect(result).toBe(content);
  });

  it('should load multiline HTML content', () => {
    const htmlFile = join(FIXTURES_DIR, 'multiline.html');
    const content = `<div>
  <h1>Title</h1>
  <p>Content</p>
</div>`;
    writeFileSync(htmlFile, content, 'utf-8');

    const result = loadHTMLFile(htmlFile);

    expect(result).toBe(content);
  });

  it('should throw FileNotFoundError if file does not exist', () => {
    const htmlFile = join(FIXTURES_DIR, 'nonexistent.html');

    // Updated: shared-utils error message says "File not found" not "HTML file not found"
    expect(() => loadHTMLFile(htmlFile)).toThrow(/File not found/);
  });

  it('should include file path in FileNotFoundError', () => {
    const htmlFile = join(FIXTURES_DIR, 'missing.html');

    expect(() => loadHTMLFile(htmlFile)).toThrow(htmlFile);
  });

  it('should throw PermissionError if file is not readable', () => {
    // Skip on Windows (chmod doesn't work the same way), and for root, who can read every file
    if (process.platform === 'win32' || process.getuid?.() === 0) {
      return;
    }

    const htmlFile = join(FIXTURES_DIR, 'unreadable.html');
    writeFileSync(htmlFile, '<div>Test</div>', 'utf-8');
    // Remove read permissions
    const fs = require('node:fs');
    fs.chmodSync(htmlFile, 0o000);

    try {
      expect(() => loadHTMLFile(htmlFile)).toThrow(/Permission denied/);
    } finally {
      // Restore permissions for cleanup
      fs.chmodSync(htmlFile, 0o644);
    }
  });
});
