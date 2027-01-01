/**
 * Error Message Consistency Tests (Feature 018 - US1)
 *
 * Tests that asset error messages are formatted consistently across all contexts
 * where they are created (validator, transformer, type checker, etc.).
 *
 * This test file follows Test-First Development (TFD) and was written BEFORE implementation.
 *
 * Test Strategy:
 * - Test that constructor functions create consistent error objects
 * - Test that all error types include required fields (_tag, message, location where applicable)
 * - Test that similar errors use similar message patterns
 */

import { describe, expect, test } from 'vitest';
import {
  createCssImportError,
  createCssParseError,
  createHtmlImportError,
  createMediaImportError,
} from '../errors/asset-errors.js';
import type { SourceLocation } from '../errors/index.js';

describe('AssetError Constructor Consistency', () => {
  const testLocation: SourceLocation = {
    file: 'test.eligian',
    line: 5,
    column: 10,
    length: 15,
  };

  describe('createHtmlImportError()', () => {
    test('creates HtmlImportError with all fields', () => {
      const error = createHtmlImportError({
        filePath: './layout.html',
        absolutePath: '/workspace/layout.html',
        message: 'HTML file not found',
        location: testLocation,
        line: 3,
        column: 5,
        hint: 'Check file path',
      });

      expect(error._tag).toBe('HtmlImportError');
      expect(error.filePath).toBe('./layout.html');
      expect(error.absolutePath).toBe('/workspace/layout.html');
      expect(error.message).toBe('HTML file not found');
      expect(error.location).toEqual(testLocation);
      expect(error.line).toBe(3);
      expect(error.column).toBe(5);
      expect(error.hint).toBe('Check file path');
    });

    test('creates HtmlImportError without optional HTML location', () => {
      const error = createHtmlImportError({
        filePath: './layout.html',
        absolutePath: '/workspace/layout.html',
        message: 'File not found',
        location: testLocation,
      });

      expect(error._tag).toBe('HtmlImportError');
      expect(error.line).toBeUndefined();
      expect(error.column).toBeUndefined();
      expect(error.hint).toBeUndefined();
    });
  });

  describe('createCssImportError()', () => {
    test('creates CssImportError', () => {
      const error = createCssImportError({
        filePath: './styles.css',
        absolutePath: '/workspace/styles.css',
        message: 'CSS file not found',
        location: testLocation,
        hint: 'Ensure file exists',
      });

      expect(error._tag).toBe('CssImportError');
      expect(error.filePath).toBe('./styles.css');
      expect(error.absolutePath).toBe('/workspace/styles.css');
      expect(error.message).toBe('CSS file not found');
      expect(error.location).toEqual(testLocation);
      expect(error.hint).toBe('Ensure file exists');
    });
  });

  describe('createCssParseError()', () => {
    test('creates CssParseError with source snippet', () => {
      const error = createCssParseError({
        filePath: '/workspace/styles.css',
        message: 'Unclosed block',
        line: 15,
        column: 3,
        source: '.button { color: red',
        hint: 'Add closing brace',
      });

      expect(error._tag).toBe('CssParseError');
      expect(error.filePath).toBe('/workspace/styles.css');
      expect(error.message).toBe('Unclosed block');
      expect(error.line).toBe(15);
      expect(error.column).toBe(3);
      expect(error.source).toBe('.button { color: red');
      expect(error.hint).toBe('Add closing brace');
    });

    test('creates CssParseError without source snippet', () => {
      const error = createCssParseError({
        filePath: '/workspace/styles.css',
        message: 'Invalid property',
        line: 10,
        column: 5,
      });

      expect(error._tag).toBe('CssParseError');
      expect(error.source).toBeUndefined();
      expect(error.hint).toBeUndefined();
    });
  });

  describe('createMediaImportError()', () => {
    test('creates MediaImportError', () => {
      const error = createMediaImportError({
        filePath: './video.mp4',
        absolutePath: '/workspace/video.mp4',
        message: 'Media file not found',
        location: testLocation,
        hint: 'Check file path',
      });

      expect(error._tag).toBe('MediaImportError');
      expect(error.filePath).toBe('./video.mp4');
      expect(error.absolutePath).toBe('/workspace/video.mp4');
      expect(error.message).toBe('Media file not found');
      expect(error.location).toEqual(testLocation);
      expect(error.hint).toBe('Check file path');
    });
  });
});

describe('Error Message Pattern Consistency', () => {
  const testLocation: SourceLocation = {
    file: 'test.eligian',
    line: 10,
    column: 5,
  };

  test('Asset import errors use consistent pattern', () => {
    const htmlError = createHtmlImportError({
      filePath: './layout.html',
      absolutePath: '/workspace/layout.html',
      message: 'HTML file not found: ./layout.html',
      location: testLocation,
    });

    const cssError = createCssImportError({
      filePath: './styles.css',
      absolutePath: '/workspace/styles.css',
      message: 'CSS file not found: ./styles.css',
      location: testLocation,
    });

    const mediaError = createMediaImportError({
      filePath: './video.mp4',
      absolutePath: '/workspace/video.mp4',
      message: 'Media file not found: ./video.mp4',
      location: testLocation,
    });

    // All should follow pattern: "X file not found: path"
    expect(htmlError.message).toMatch(/^HTML file not found: /);
    expect(cssError.message).toMatch(/^CSS file not found: /);
    expect(mediaError.message).toMatch(/^Media file not found: /);
  });
});
