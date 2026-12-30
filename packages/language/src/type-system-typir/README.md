# Typir Type System Integration

**Status**: Complete (Phase 7 - All 5 User Stories Implemented)
**Framework**: [Typir](https://github.com/TypeFox/typir) + [Typir-Langium](https://github.com/TypeFox/typir-langium)
**Feature Spec**: [021-enhanced-typir-integration](../../../../specs/021-enhanced-typir-integration/)

---

## Overview

This directory contains the Typir-based type system for Eligian DSL. Typir provides principled type checking, inference, and validation integrated with Langium language services.

**Why Typir?**
- Battle-tested framework for language type systems
- Automatic type inference with constraint solving
- Built-in validation and error reporting
- Langium integration for IDE support (hover, diagnostics)
- Compositional type system design

---

## Architecture

### Core Files

- **`eligian-type-system.ts`**: Main type system definition (`EligianTypeSystem` class)
- **`eligian-specifics.ts`**: Eligian-specific type interfaces and configurations
- **`index.ts`**: Public exports

### Module Organization

```
type-system-typir/
├── types/                  # Custom type factories
│   ├── import-type.ts      # ImportType factory (US1)
│   ├── timeline-event-type.ts  # TimelineEventType factory (US3)
│   ├── timeline-type.ts    # TimelineType factory (US5)
│   ├── languages-type.ts   # LanguagesType factory (Feature 037)
│   └── typir-types.ts      # Shared type definitions (AssetType, RESERVED_KEYWORDS, ...)
├── inference/              # Type inference rules
│   ├── import-inference.ts # Import statement inference (US1)
│   ├── event-inference.ts  # Timeline event inference (US3)
│   ├── timeline-inference.ts # Timeline inference (US5)
│   └── languages-inference.ts # Languages block inference (Feature 037)
├── validation/             # Validation rules
│   ├── import-validation.ts    # Import validation (US1)
│   ├── constant-validation.ts  # Constant validation (US2)
│   ├── event-validation.ts     # Event validation (US3)
│   ├── control-flow-validation.ts # Control flow validation (US4)
│   ├── timeline-validation.ts  # Timeline validation (US5)
│   └── label-id-validation.ts  # Translation key lookup (used by the Langium label-parameter validator)
└── utils/                  # Utility functions
    ├── checked-calls.ts    # Which action calls Typir checks as function calls
    ├── const-cycles.ts     # Detect self-referencing constants
    ├── label-registry.ts   # LabelRegistryService (translation keys per document)
    └── locale-metadata-extractor.ts # Extract locale metadata for the label registry
```

### Type System Evolution

**Phase 1**: Primitive types (string, number, boolean, object, array, unknown)
**Phase 2**: Operation function types (loaded from OPERATION_REGISTRY; removed 2026-10 — built-in operation arguments are validated by the Langium operation-call validator)
**Phase 3**: Action function types, constant inference, parameter validation
**Phase 4-7** (021): Enhanced Typir integration - 5 user stories implemented ✅

---

## Type System Features

### Primitive Types

| Type | Inferred From | Example |
|------|---------------|---------|
| `string` | `StringLiteral` | `"hello"` |
| `number` | `NumberLiteral` | `42`, `3.14` |
| `boolean` | `BooleanLiteral` | `true`, `false` |
| `object` | `ObjectLiteral` | `{opacity: 1}` |
| `array` | `ArrayLiteral` | `[1, 2, 3]` |
| `unknown` | Top type | Untyped parameters |

Also: a time with a unit (`TimeValue`, `7s`) is a `number`; `-x` is a `number`, `!x` and comparisons a `boolean`; `+` is a `string` when either side is one. Values only known at runtime (`null`, `$operationdata.x`, `$globaldata.x`, `@@currentItem`) get a bottom ("dynamic") type that never causes a mismatch.

### Custom Domain Types (Feature 021)

| Type | Description | Hover Display | User Story |
|------|-------------|---------------|------------|
| `ImportType` | Asset import type information | `Import<css>` | US1 |
| `TimelineEventType` | Timeline event timing information | `TimedEvent: 0s → 5s` | US3 |
| `TimelineType` | Timeline configuration | `Timeline<video>` | US5 |
| `LanguagesType` | `languages { ... }` block | `Languages: 3 languages, default: en-US` | Feature 037 |

`TimelineEventType` also covers sequences (`SequenceEvent: 2s duration`) and staggers (`StaggerEvent: 200ms delay, 1s duration`).

### Operation Type Checking

Built-in operation calls are validated against signatures from `OPERATION_REGISTRY` by the Langium operation-call validator (not by Typir; Typir has no function types for built-in operations):

```eligian
// ✅ Correct types
selectElement("#box")      // selector: string
animate({opacity: 1}, 500) // properties: object, duration: number

// ❌ Type errors
selectElement(123)         // ERROR: expects string, got number
animate({opacity: 1}, "slow") // ERROR: expects number, got string
```

### Parameter Type Annotations

Optional type annotations on action parameters:

```eligian
action fadeIn(selector: string, duration: number) [
  selectElement($operationdata.selector)
  animate({opacity: 1}, $operationdata.duration)
]

// Type-checked at timeline call sites (US4: onNewAstNode creates a function type per action):
timeline "test" in "#app" using raf {
  at 0s..1s fadeIn("#box", 500)    // ✅ Correct
  at 1s..2s fadeIn(123, "slow")    // ❌ Both args wrong type
}
```

Typir checks the action calls that are an event themselves (an `at` event, also inside its `for` / `if`, and `sequence` items; `utils/checked-calls.ts`): a mismatch is an error. It is reported only when the argument count matches and every argument has an inferred type.

The parameter validator (`validators/operation-call/parameter-validator.ts`) checks all other arguments: of action calls in action bodies, inline `[ ... ]` blocks, `on enter` / `on leave`, `run` and `stagger … with`, and of operations and controllers. It asks Typir for the type of the argument. There a literal of a wrong type for an operation is an error, and everything else a warning (`parameter_type`).

### Gradual Typing

Type checking is **opt-in**. Untyped code works unchanged:

```eligian
// No annotations - no type checking
action demo(selector, duration) [
  selectElement($operationdata.selector)
  animate({opacity: 1}, $operationdata.duration)
]
```

---

## Implementation Status

### ✅ Completed (Feature 021 - Phase 7)

**Core Type System** (Original Implementation):
- [x] Primitive type inference (string, number, boolean, object, array, unknown)
- [x] Operation call argument validation (Langium operation-call validator, not Typir)
- [x] Variable type checking (const declarations)
- [x] Action function types with parameter validation
- [x] Type error reporting in IDE (red squiggles, hover messages)

**Enhanced Typir Integration** (Feature 021):
- [x] **US1**: Import statement type checking and hover (`Import<css>`)
  - Import type inference (default: layout/styles/provider/locales, named: from extension or `as <type>`)
  - Duplicate default import validation
  - Asset type mismatch warnings
- [x] **US2**: Reserved keyword validation for constants
  - Prevent use of reserved keywords as constant names
  - 13 keywords validated ('if', 'else', 'for', 'break', 'continue', 'const', 'action', etc.; `RESERVED_KEYWORDS` in `types/typir-types.ts`)
  - Self-referencing constants (`const a = @a`, `const a = @b` + `const b = @a`) are reported (`utils/const-cycles.ts`)
- [x] **US3**: Timeline event validation and hover
  - Time range validation (startTime ≥ 0, endTime > startTime, `for` duration > 0)
  - Sequence item duration validation (duration > 0)
  - Stagger delay and duration validation (> 0)
  - Hover shows timing information (`TimedEvent: 0s → 5s`)
- [x] **US4**: Control flow type checking
  - If statement condition type checking (boolean expected, warning)
  - For loop collection type checking (array expected, error)
  - Empty then-branch / empty loop body warnings
- [x] **US5**: Timeline configuration validation
  - Empty timeline warnings (a timeline with only `on enter` / `on leave` is not empty)
  - (Provider-source consistency, video/audio require a source, is checked by the Langium timeline validator, `checkSourceRequired`, not Typir)
  - (Container selector syntax is validated by the Langium timeline validator's PostCSS parser, not Typir)
  - Hover shows timeline type (`Timeline<video>`)
- [x] **Feature 037**: Languages block type (`Languages: 3 languages, default: en-US`), duplicate language codes, exactly one `*` default when several languages are declared

**Test Coverage** (at the completion of Feature 021):
- 1462 tests passing (1323+ existing + 139 new)
- 81.72% overall coverage
- 100% backward compatibility maintained

---

## Integration Points

### Langium Module (`eligian-module.ts`)

```typescript
import { createTypirLangiumServices, initializeLangiumTypirServices } from 'typir-langium';
import { type EligianSpecifics, EligianTypeSystem } from './type-system-typir/index.js';

// Add Typir service (EligianModule)
typir: services =>
  createTypirLangiumServices(
    services.shared,
    new EligianAstReflection(),
    new EligianTypeSystem(),
    {}
  ),

// Initialize after service creation (createEligianServices); this also registers
// the Typir validation checks with Langium, so do not register them again
initializeLangiumTypirServices(Eligian, Eligian.typir);
```

### Type System Lifecycle

1. **Initialization**: `onInitialize()` creates primitive types and registers inference/validation rules
2. **AST Processing**: `onNewAstNode()` creates a function type per action, used to type-check timeline action calls
3. **Validation**: Typir validates type constraints automatically
4. **Error Reporting**: Langium displays type errors in IDE

---

## Local Typir Documentation

**Location**: `f:/projects/typir/`

The local Typir repository contains documentation, examples, and API reference for understanding Typir internals.

**Key Resources**:
- `README.md` - Overview and getting started
- `documentation/` - Detailed documentation
- `packages/typir/`, `packages/typir-langium/` - Sources, incl. the Langium integration
- `examples/` - Example languages

Read-only reference: import from the installed `typir` / `typir-langium` packages (0.3.4), never from this path.

---

## Testing

### Unit Tests

Type system logic tested in isolation, next to the code:
- `type-system-typir/__tests__/` - action call argument inference, cross-document action calls, languages type
- `types/__tests__/`, `inference/__tests__/`, `validation/__tests__/`, `utils/__tests__/` - type factories, inference and validation rules, time expressions, asset type inference

### Integration Tests

Full type checking in Eligian programs (`packages/language/src/__tests__/`):
- `validation.spec.ts` - Type validation integration
- `action-type-validation.spec.ts` - Typed action parameters at call sites
- `typir-constant-validation.spec.ts`, `typir-control-flow.spec.ts`, `typir-event-validation.spec.ts`, `typir-import-validation.spec.ts`, `typir-time-units.spec.ts`, `typir-timeline-config.spec.ts` - One per rule set

### Manual Testing

VS Code extension testing:
- Open `.eligian` file in VS Code
- Verify red squiggles on type mismatches
- Check hover messages show expected vs actual types
- Confirm Problems panel lists all errors

---

## Migration from Custom Type System

**Previous**: Custom type system in `packages/language/src/type-system/`
**Current**: Typir-based system in `packages/language/src/type-system-typir/`

**Changes**:
- Removed custom constraint collection/unification logic
- Removed custom type environment tracking
- Removed custom validation methods from `eligian-validator.ts`
- Typir handles type inference and the type rules above (built-in operation arguments are checked by the Langium operation-call validator)

**Benefits**:
- More robust type inference (constraint solver)
- Better error messages (Typir framework)
- Easier to extend (compositional design)
- Industry-standard approach (TypeFox Typir)

---

## Troubleshooting

### Type Errors Not Showing in IDE

1. Check language server is running (VS Code Output → Eligian)
2. Verify Typir initialization: Add logging in `onInitialize()`
3. Built-in operation argument errors come from the Langium operation-call validator, not Typir

### Incorrect Type Errors

1. Check operation metadata in `registry.generated.ts`
2. Verify the annotation type mapping in `resolveTypirPrimitiveType()`
3. Check primitive type inference rules match AST nodes

### Performance Issues

1. Profile type checking overhead (< 50ms target)
2. Check if validation rules run multiple times
3. Verify Typir caching is enabled

---

## References

- [Typir GitHub](https://github.com/TypeFox/typir)
- [Typir-Langium GitHub](https://github.com/TypeFox/typir-langium)
- [Local Typir Docs](f:/projects/typir/)
- [Eligian Language Spec](../../../../LANGUAGE_SPEC.md)
