# The checks that Typir does

[Typir](https://github.com/TypeFox/typir) 0.3.4 with `typir-langium` checks imports, constants, `if`, `for`, times and the languages block. **The types of values, arguments, fields and `$operationdata` are in [`../typing`](../typing/README.md)**, which also says why they are not here.

## What it checks

| Where | What |
|---|---|
| `validation/import-validation.ts` | One `layout`, `styles`, `provider` and `locales` per program; an `as <type>` that does not go with the extension of the file |
| `validation/constant-validation.ts` | A reserved keyword as the name of a constant; a constant that refers to itself (`utils/const-cycles.ts`) |
| `validation/control-flow-validation.ts` | The condition of an `if` is a boolean (warning), what a `for` goes through is a list (error), empty branches and bodies (warning) |
| `validation/timeline-validation.ts` | Times and durations that are possible, empty timelines |
| `validation/label-id-validation.ts` | Looks up translation keys, for the label checks of Langium |

The languages block: no language twice, and one `*` default when there are several.

## Files

- `eligian-type-system.ts`: the primitive types, and the rules that infer them. `index.ts` has the public exports.
- `types/`, `inference/`: the type of an import (`Import<css>`), shown on hover.
- `utils/label-registry.ts`, `utils/locale-metadata-extractor.ts`: the translation keys of each document.

`eligian-module.ts` makes the services (`createTypirLangiumServices`) and starts them (`initializeLangiumTypirServices`), which also registers the checks with Langium: do not register them again.

## Good to know

- Import from the installed packages, never from a clone of Typir.
- A value that is only known while playing (`null`, `$operationdata.x`, `@@currentItem`) has a type at the bottom, which never gives a mismatch.
- Typir forgets the types of a document only when they were made before its links are there. So no type here may depend on a link; that leaked until CLI 1.18.0.

Tests: `__tests__/` in this directory and below it, and `typir-*.spec.ts` in `../__tests__/`.
