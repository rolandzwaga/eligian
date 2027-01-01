# @eligian/language

**Eligian Language Support** - Langium-based language implementation for the Eligian DSL.

This package provides the core language infrastructure for Eligian, including:
- Grammar definition and parser
- Semantic validation
- Langium language services
- Compiler pipeline (AST transformation, type checking, optimization, emission)

## Overview

The Eligian DSL provides a concise, readable syntax for creating Eligius timeline-based presentations. This package implements the complete language toolchain from parsing to JSON generation.

## Features

- **Grammar & Parser**: Full Langium grammar for `.eligian` files
- **Semantic Validation**: Comprehensive validation rules (timeline requirements, time ranges, operation signatures)
- **Type System**: opt-in static typing with Typir (`src/type-system-typir/`, see its README)
- **CSS Validation & IDE Support**: class/selector checks against imported CSS and the layout HTML (`src/css/`, see its README)
- **Compiler Pipeline**: Effect-based transformation from AST to Eligius JSON
  - AST → IR transformation (constants folded during the transform, `constant-folder.ts`)
  - Type checking
  - Optimization pass (dead code elimination)
  - JSON emission
- **Operation Registry**: Complete validation of every Eligius operation (generated from the installed `eligius` package)
- **Error Reporting**: Helpful error messages with source locations and hints

## Example

Input `.eligian` file:
```eligian
layout "./layout.html" // <div id="app"><h1 id="title">Hello</h1></div>
styles "./styles.css"  // defines #app, #title and .visible

timeline "main" in "#app" using raf {
  at 0s..5s [
    selectElement("#title")
    addClass("visible")
  ] [
    selectElement("#title")
    removeClass("visible")
  ]
}
```

Output Eligius JSON (abridged; ids shortened):
```json
{
  "id": "...",
  "layoutTemplate": "<div id=\"app\">...</div>",
  "cssFiles": ["./styles.css"],
  "timelines": [{
    "uri": "main",
    "type": "animation",
    "selector": "#app",
    "duration": 5,
    "timelineActions": [{
      "name": "timeline-action-0-5",
      "duration": { "start": 0, "end": 5 },
      "startOperations": [
        { "systemName": "selectElement", "operationData": { "selector": "#title" } },
        { "systemName": "addClass", "operationData": { "className": "visible" } }
      ],
      "endOperations": [
        { "systemName": "selectElement", "operationData": { "selector": "#title" } },
        { "systemName": "removeClass", "operationData": { "className": "visible" } }
      ]
    }]
  }]
}
```

## Usage

### Programmatic API

```typescript
import { compile } from '@eligian/language';
import { Effect } from 'effect';

// Compile DSL source code
const compileEffect = compile(sourceCode, {
  optimize: true,
  sourceUri: '/abs/path/main.eligian' // resolves relative imports (layout, styles, locales)
});

// Run with Effect (rejects with the typed CompileError)
const config = await Effect.runPromise(compileEffect);
```

Other entry points in `compiler/pipeline.ts`: `compileToJSON` (honours `minify`), `compileToIR`, `compileWithMap` (config plus the Eligian map back to the source), `checkFiles` (all diagnostics of files, used by `eligian check`).

### Validation

```typescript
import { createEligianServices } from '@eligian/language';
import { URI } from 'langium';
import { NodeFileSystem } from 'langium/node';

const { shared } = createEligianServices(NodeFileSystem);
const document = await shared.workspace.LangiumDocuments.getOrCreateDocument(URI.file(filePath));
await shared.workspace.DocumentBuilder.build([document], { validation: true });

// Langium validators and Typir type checks
const diagnostics = document.diagnostics ?? [];
```

### Entry Points

`package.json` `exports`:
- `@eligian/language`: compiler, Langium services, CSS module, LSP request/notification contracts
- `@eligian/language/errors`: the unified error types (`src/errors/`)
- `@eligian/language/mcp`: what the `eligian mcp` server reads beyond the root (`src/mcp.ts`)
- `@eligian/language/program-checks`: the checks of one program after the validation: Eligius' lint, the review pass, its CSS and its accessibility (`src/analysis/program-checks.ts`)

## Architecture

### Compiler Pipeline

1. **Parse**: Langium parses `.eligian` → AST
2. **Validate**: Semantic validation (timeline required, valid time ranges, operation signatures)
3. **Transform**: AST → Eligius IR (intermediate representation)
4. **Type Check**: Verify type constraints
5. **Optimize**: Apply optimization passes
6. **Emit**: Generate Eligius JSON configuration

### Directory Structure

```
src/
├── eligian.langium              # Grammar definition
├── eligian-module.ts            # Langium service configuration
├── eligian-validator.ts         # Semantic validation rules (+ validators/)
├── index.ts / mcp.ts            # Package entry points
├── compiler/
│   ├── pipeline.ts              # Main compilation orchestration
│   ├── pipeline/                # Parser, services, library loader, check
│   ├── ast-transformer.ts       # AST → IR transformation
│   ├── transformers/            # Per-construct transformers
│   ├── constant-folder.ts       # Constant folding (during the transform)
│   ├── name-resolver.ts         # Action-first, then operation call resolution
│   ├── type-checker.ts          # Type checking
│   ├── optimizer.ts             # Optimization passes
│   ├── emitter.ts               # IR → JSON emission
│   ├── error-reporter.ts        # Error formatting
│   ├── eligian-map.ts           # Compiled JSON → .eligian source locations
│   ├── eligius-lint.ts          # Eligius' lint over a compiled config
│   ├── effects/                 # Effect services and layers
│   ├── operations/              # Operation registry & validation
│   │   ├── types.ts             # Operation type definitions
│   │   ├── generate-registry.ts # Generates registry.generated.ts
│   │   ├── registry.generated.ts # Generated operation registry (do not edit)
│   │   ├── host-operations.ts   # Host module operations/controllers/functions/renderers/choreographies
│   │   ├── validator.ts         # Operation validation
│   │   ├── mapper.ts            # Parameter mapping
│   │   └── index.ts             # Public API
│   └── types/
│       ├── eligius-ir.ts        # IR type definitions
│       └── common.ts            # Common types
├── errors/                      # Unified error types (@eligian/language/errors)
├── type-system-typir/           # Typir type system
├── css/                         # CSS parsing, registry, validation helpers
├── lsp/                         # LSP extras (navigation, Gantt, formatting, notifications)
├── generated/                   # Langium-generated (do not edit)
└── __tests__/                   # Test suite (compiler tests in compiler/__tests__/)
```

## Testing

All compiler stages are comprehensively tested:

```bash
pnpm test                 # vitest run
pnpm test:coverage:ci     # with coverage and thresholds
```

**Test Coverage** (Vitest, `*.spec.ts` in `__tests__/` directories):
- Grammar & parsing tests
- Semantic validation tests
- Compiler pipeline tests (transformer, type-checker, optimizer, emitter)
- Operation registry & validation tests
- Error reporter tests

## Development

### Build

```bash
pnpm build   # generate (metadata, operation registry, HTML metadata, Langium) + esbuild + declarations
```

### Generate Grammar

```bash
pnpm langium:generate
```

### Watch Mode

```bash
pnpm langium:watch   # regenerate the parser on grammar changes
pnpm watch           # (repo root) tsc -b in watch mode
```

## Dependencies

- **Langium** (4.4): Language server protocol framework
- **Typir / typir-langium** (0.3): Type system framework
- **PostCSS** + **postcss-selector-parser**: CSS parsing
- **Effect** (4): Functional effect system for the compiler (root workspace dependency)
- **Eligius** (4.9): Target runtime library (root workspace dependency)

## Related Packages

- **eligian** (npm, `packages/cli`): Command-line compiler
- **eligian** (VS Code Marketplace, `packages/extension`): VS Code extension
- **@eligian/shared-utils** (`packages/shared-utils`): shared error types, file loading, path resolution

## License

See LICENSE file in the root of the repository.
