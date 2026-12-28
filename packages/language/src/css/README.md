# CSS Module

Unified CSS operations for the Eligian language package. Provides parsing, loading, and URL rewriting for CSS files used in both compile-time validation (language server) and runtime injection (VS Code extension), plus the helpers behind CSS class/selector validation, completion, hover and quick fixes.

## Overview

This module consolidates all CSS-related functionality into a single source of truth, eliminating ~500-600 lines of duplicate code across the language and extension packages.

## Architecture

```
packages/language/src/css/
├── css-service.ts          # Unified CSS operations (Feature 017)
├── css-parser.ts           # PostCSS-based parsing (follows @import)
├── css-registry.ts         # Centralized CSS metadata
├── css-import-paths.ts     # Which imports are stylesheets (styles / named .css imports)
├── css-operations.ts       # className / selector operation sets (from the operation registry)
├── selector-parser.ts      # CSS selector extraction (postcss-selector-parser)
├── selector-validation.ts  # Shared "unknown class/ID in selector" check
├── selector-sources.ts     # Selector names: imported CSS ∪ layout HTML; selectorNotInLayout
├── parameter-roles.ts      # selector / className roles of action parameters
├── levenshtein.ts          # Edit distance for suggestions
├── css-completion.ts       # IDE autocompletion
├── css-hover.ts            # IDE hover information
├── css-code-actions.ts     # IDE quick fixes (create missing class / ID)
├── did-you-mean-fix.ts     # IDE quick fix (change to a suggested name)
├── context-detection.ts    # CSS usage context detection
├── code-action-helpers.ts  # Code action utilities
└── hover-detection.ts      # Hover target detection
```

There is no barrel file: the package root (`src/index.ts`) re-exports `css-parser`, `css-registry`, `css-service`, `levenshtein`, `selector-parser` and `isCssImport`.

## CSS Service API (Feature 017)

The CSS service provides three core functions for working with CSS files:

### `generateCSSId(filePath: string): string`

Generates a stable unique identifier from a file path using SHA-256 hash (truncated to 16 hex characters).

**Example**:
```typescript
import { generateCSSId } from '@eligian/language';

const id = generateCSSId('/workspace/styles/main.css');
console.log(id); // 'a3f5b2c8d9e1f4b7'
```

**Use Case**: Tracking CSS files in webview (data-css-id attribute for hot-reload).

### `rewriteUrls(css: string, cssFilePath: string, converter: WebviewUriConverter): string`

Rewrites CSS `url()` paths and bare-string `@import` targets to webview-compatible URIs for images, fonts, imported stylesheets and other assets.

**Example**:
```typescript
import { rewriteUrls } from '@eligian/language';
import type { WebviewUriConverter } from '@eligian/language';

const css = ".bg { background: url('./image.png'); }";
const cssPath = '/workspace/styles/main.css';

// Provide platform-specific converter
const converter: WebviewUriConverter = {
  convertToWebviewUri: (fileUri) => ({
    scheme: 'vscode-webview',
    path: fileUri.path,
    toString: () => `vscode-webview://authority${fileUri.path}`
  })
};

const rewritten = rewriteUrls(css, cssPath, converter);
// ".bg { background: url('vscode-webview://authority/workspace/styles/image.png'); }"
```

**Use Case**: Making CSS assets load correctly in webview context.

**Features**:
- Skips URLs with a scheme (http:, https:, data:, blob:, ...), protocol-relative (`//host`) and fragment-only (`#id`) references
- Normalizes Windows backslashes to forward slashes
- Resolves relative paths (./image.png, ../fonts/font.woff), percent-decoded for the lookup
- Keeps `?query` / `#fragment` suffixes

### `loadCSS(filePath: string, converter: WebviewUriConverter): Promise<LoadedCSS>`

Loads a CSS file from disk, rewrites url() paths for webview compatibility, and generates a stable unique ID.

**Example**:
```typescript
import { loadCSS } from '@eligian/language';

const converter = /* ... webview URI converter ... */;
const loaded = await loadCSS('/workspace/styles/main.css', converter);

console.log(loaded.id);       // 'a3f5b2c8d9e1f4b7' (stable hash)
console.log(loaded.content);  // CSS with rewritten url() paths
```

**Returns**:
```typescript
interface LoadedCSS {
  content: string;  // CSS with rewritten url() paths
  id: string;       // Stable unique identifier (16-char hex)
}
```

**Throws**: a plain `Error` (`Failed to load CSS file: <path> (<_tag>)`) if the file cannot be read; the tag is the `@eligian/shared-utils` `loadFileAsync` error (FileNotFoundError, PermissionError, ReadError).

## Platform-Agnostic Design

The CSS service uses domain-specific interfaces to avoid coupling to VS Code:

### `Uri` Interface

```typescript
interface Uri {
  scheme: string;      // 'file', 'vscode-webview', etc.
  path: string;        // Absolute path or resource path
  toString(): string;  // String representation
}
```

### `WebviewUriConverter` Interface

```typescript
interface WebviewUriConverter {
  convertToWebviewUri(fileUri: Uri): Uri;
}
```

**VS Code Implementation**:
```typescript
// packages/extension/src/extension/webview-uri-converter.ts
import * as vscode from 'vscode';
import type { Uri, WebviewUriConverter } from '@eligian/language';

class VSCodeWebviewUriConverter implements WebviewUriConverter {
  constructor(private readonly webview: vscode.Webview) {}

  convertToWebviewUri(fileUri: Uri): Uri {
    const vscodeUri = vscode.Uri.file(fileUri.path);
    const webviewUri = this.webview.asWebviewUri(vscodeUri);
    return {
      scheme: webviewUri.scheme,
      path: webviewUri.path,
      toString: () => webviewUri.toString()
    };
  }
}
```

This design allows the language package to remain free of VS Code dependencies while still supporting VS Code-specific webview URI conversion.

## CSS Parser

PostCSS-based parser for extracting CSS metadata (classes, IDs, rules, locations). Class and ID names come from `postcss-selector-parser`; `@import` rules are followed by default and the imported classes/IDs merged in.

**Example**:
```typescript
import { parseCSS } from '@eligian/language';

const result = parseCSS('.button { color: red; }', '/workspace/styles.css');

console.log(result.classes);  // Set { 'button' }
console.log(result.ids);      // Set {}
console.log(result.errors);   // []
```

**Signature**: `parseCSS(cssContent: string, filePath: string, options?: ParseCSSOptions)`, where `ParseCSSOptions` is `{ followImports?: boolean /* default true */; readFile?: (absolutePath: string) => string }`.

**Returns**:
```typescript
interface CSSParseResult {
  classes: Set<string>;                            // All CSS class names
  ids: Set<string>;                                // All CSS IDs
  classLocations: Map<string, CSSSourceLocation>;  // Source location per class
  idLocations: Map<string, CSSSourceLocation>;     // Source location per ID
  classRules: Map<string, string>;                 // Rule text per class
  idRules: Map<string, string>;                    // Rule text per ID
  errors: CSSParseError[];                         // Syntax errors
  scrollableClasses?: Set<string>;                 // Made scrollable by overflow(-y) (scroll timelines)
  scrollableIds?: Set<string>;
  importedFiles?: string[];                        // Stylesheets pulled in through @import
}
```

## CSS Registry

Centralized CSS metadata tracking for language server features (validation, completion, hover). In the language server it is the Langium service `services.css.CSSRegistry` (registered in `eligian-module.ts`).

**Example**:
```typescript
import { CSSRegistryService, parseCSS } from '@eligian/language';

const registry = new CSSRegistryService();

// Update CSS file metadata (a CSSParseResult)
registry.updateCSSFile(fileUri, parseCSS(cssContent, cssFilePath));

// Register document imports
registry.registerImports(documentUri, [cssFileUri]);

// Query available classes for a document
const classes = registry.getClassesForDocument(documentUri);
console.log(classes); // e.g. Set { 'button', 'header' }
```

## CSS Validation (Feature 013)

Real-time validation of CSS class names and selectors used in operation calls. The checks live in the validators (`validators/operation-call/css-parameter-validator.ts`, `validators/navigate-validator.ts`, `validators/timeline-validator.ts`) and use this module's helpers.

**Features**:
- Validates `className` parameters (addClass, removeClass, toggleClass, animateWithClass: every operation whose registry parameter type is `ParameterType:className`, `css-operations.ts`)
- Validates `selector` parameters (selectElement, reparentElement: `ParameterType:selector`)
- Validates string literals passed to action parameters with a `selector` / `className` role (`parameter-roles.ts`: roles are inferred from how the action uses the parameter, through nested and library action calls), e.g. `spotlight("#tok-timelin")`
- Validates the selectors of `with "<sel>" { }`, `at … target "<sel>"`, `on <event> "<sel>"` interactions and the timeline container
- Selectors may use the classes / IDs of the imported CSS and of the layout HTML (`selector-sources.ts`); class-name arguments need a CSS class. Optional warning for a selector name the CSS defines but the layout does not contain (the editor setting `eligian.validation.selectorNotInLayout`, off by default; `eligian check --selector-not-in-layout`, `ids` by default)
- Provides "Did you mean?" suggestions using Levenshtein distance (`findSimilarClasses`)
- Validates CSS file syntax errors
- Hot-reloads validation when CSS files change

**Example Errors**:
```
Unknown CSS class: 'buttom'. Did you mean: button?
Unknown CSS class in selector: 'buton'. Did you mean: button?
Unknown CSS ID in selector: 'tok-timelin'. Did you mean: tok-timeline?
Invalid CSS selector syntax: Expected a closing square bracket.
CSS file './styles.css' has syntax errors (line 5, column 10): Unclosed block
```

## IDE Features

### CSS Completion

Autocompletion for CSS class names and IDs in:
- `className` parameters: `addClass("btn|")` (also between the parentheses: `addClass(|)`)
- `selector` parameters, after `.` or `#`: `selectElement(".btn|")`; selectors also complete the classes / IDs of the layout HTML
- Arguments for action parameters with a `selector` / `className` role (`parameter-roles.ts`): `spotlight("#|")`

### CSS Hover

Hover information showing:
- CSS rule definition
- Source file location
- All properties in the rule

### CSS Code Actions

Quick fixes for:
- Creating a missing CSS class or ID rule in an imported CSS file (`css-code-actions.ts`)
- Fixing typos: *Change to '<suggestion>'* for unknown classes / IDs with a "Did you mean" suggestion (`did-you-mean-fix.ts`)

### CSS Navigation (`lsp/css-navigation.ts`)

- Go to Definition on a class / ID in a className or selector string: its CSS rule (imported stylesheets) and its element(s) in the layout HTML
- The reverse, `eligian/cssReferences` and `eligian/cssReferenceLenses` LSP requests: every use in the `.eligian` documents that import a stylesheet or layout (the extension's *Find Eligian References* and the CSS CodeLens)

## Error Types

The CSS module uses error types from `@eligian/shared-utils`:

```typescript
import type {
  FileNotFoundError,
  PermissionError,
  ReadError
} from '@eligian/language';
```

These are discriminated unions with `_tag` field:

```typescript
type FileOperationError =
  | { _tag: 'FileNotFoundError'; path: string; message: string; hint?: string }
  | { _tag: 'PermissionError'; path: string; message: string; hint?: string }
  | { _tag: 'ReadError'; path: string; message: string; cause?: unknown; hint?: string }
  | { _tag: 'SecurityError'; path: string; projectRoot: string; message: string; hint?: string };
```

## Testing

**Unit Tests** (`css/__tests__/`):
- `css-parser.spec.ts`, `css-parser-import.spec.ts`, `css-parser-recovery.spec.ts` (PostCSS parsing, `@import`, error recovery)
- `levenshtein.spec.ts` (edit distance)
- `css-registry.spec.ts` (metadata tracking)
- `selector-parser.spec.ts` (selector parsing)
- `css-service.spec.ts`, `css-service-url-rewrite.spec.ts`, `css-service-url-rewrite-extra.spec.ts` (CSS service API, URL rewriting)
- `css-operations.spec.ts` (className / selector operation sets)
- `parameter-roles.spec.ts` (action parameter roles)
- `selector-not-in-layout.spec.ts` (selectorNotInLayout warning)

**Integration Tests** (`src/__tests__/`):
- `css-classname-validation/` - CSS class validation tests
- `css-selector-validation/` - CSS selector validation tests
- `css-hot-reload/` - CSS hot-reload tests
- `css-invalid-file/` - CSS file error handling tests
- `css-ide-features/` - completion, hover, code actions
- `css-state-isolation.spec.ts`, `timeline-container-css-validation.spec.ts`

**Run Tests**:
```bash
cd packages/language
pnpm run test css
```

## Performance

- **CSS Parsing**: <50ms for typical stylesheets (PostCSS)
- **Validation**: Real-time with no noticeable lag
- **Hot-Reload**: CSS changes reflect in <300ms
- **Memory**: Minimal overhead (only stores class/ID names and locations)

## Migration Guide

### Before (Extension Package)

```typescript
// packages/extension/src/extension/css-loader.ts
import * as crypto from 'node:crypto';
import * as path from 'node:path';

function generateCSSId(filePath: string): string {
  const hash = crypto.createHash('sha256');
  hash.update(filePath);
  return hash.digest('hex').substring(0, 16);
}

function rewriteCSSUrls(css: string, cssFilePath: string, webview: vscode.Webview): string {
  // ~50 lines of duplicate code
}

async function loadCSSFile(filePath: string): Promise<string> {
  // ~30 lines of duplicate code
}
```

### After (Delegates to Language Package)

```typescript
// packages/extension/src/extension/css-loader.ts
import {
  generateCSSId as generateCSSIdInternal,
  loadCSS as loadCSSInternal,
  rewriteUrls as rewriteUrlsInternal
} from '@eligian/language';
import { VSCodeWebviewUriConverter } from './webview-uri-converter.js';

export function generateCSSId(filePath: string): string {
  return generateCSSIdInternal(filePath);
}

export function rewriteCSSUrls(css: string, cssFilePath: string, webview: vscode.Webview): string {
  const converter = new VSCodeWebviewUriConverter(webview);
  return rewriteUrlsInternal(css, cssFilePath, converter);
}

export async function loadCSSFile(filePath: string): Promise<string> {
  const dummyConverter = { convertToWebviewUri: (uri) => uri };
  const result = await loadCSSInternal(filePath, dummyConverter as any);
  return result.content;
}
```

**Result**: ~120 lines of duplicate code eliminated, extension now delegates to language package.

## Related Features

- **Feature 010**: Asset Loading & Validation (CSS import syntax)
- **Feature 011**: Preview CSS Support with Live Reload
- **Feature 013**: CSS Class and Selector Validation
- **Feature 016**: Shared Utilities Package (file loading)
- **Feature 017**: Phase 2 - CSS Consolidation (this module)
- **Spec 056** (idea #18): Selectors through action parameters (`parameter-roles.ts`, `selector-sources.ts`)
- **Idea #22**: CSS / HTML navigation (`lsp/css-navigation.ts`)

## References

- **Feature Spec**: `specs/017-phase-2-css/spec.md`
- **Implementation Plan**: `specs/017-phase-2-css/plan.md`
- **Tasks**: `specs/017-phase-2-css/tasks.md`
- **Quickstart Guide**: `specs/017-phase-2-css/quickstart.md`
