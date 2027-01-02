# The types of Eligian

What a value is before the presentation plays, and whether it fits where it is used ([spec 070](../../../../specs/070-type-system/roadmap.md)). Types are inferred: an annotation is optional, and a parameter without one is what its action uses it for.

```eligian
action place(text, how) [ selectElement("#a") setElementContent(text, how) ]
// place("x", "apend")   → Parameter 'how' of action 'place' gets "apend", but 'insertionType' of
//                         'setElementContent' expects one of: overwrite, append, prepend
```

## Rules

- **Silent when it is not certain.** `any` is everything that is only known while the presentation plays. It fits everything, so it never gives a finding.
- **An error when the operation throws or does nothing** with such a value (`engine-failures.ts`, a table that `engine-failures.spec.ts` runs against the installed Eligius), and a **warning** when the engine goes on with a converted value. The setting `eligian.validation.types` and `--no-types` turn the warnings off.
- **The message is at the call** that passes the wrong value, down to the field or the item, and names the operation that needs it.
- Types are plain values, and the functions on them are pure. What is kept hangs on AST nodes in a `WeakMap`, so nothing outlives its document.

## Files

| File | What it has |
|---|---|
| `types.ts` | The types, and what can be asked of them: `fits`, `fieldOf`, `itemType`, `union`, `showType` |
| `expression-types.ts` | `typeOf` an expression, and `unknownField` for a read of a field that is not there |
| `signature-types.ts`, `metadata-shapes.ts` | The types of the parameters and results of operations and controllers, from the metadata of Eligius |
| `parameter-uses.ts` | `usesOf` an action: what it does with each parameter, also through the actions that it calls. From it comes the kind of a text too (selector, class name, translation key, route) |
| `inferred-types.ts` | All the uses of a parameter as one type, for the editor |
| `misfits.ts`, `check-arguments.ts` | Where a value does not fit, and what to say about it |
| `check-control-flow.ts` | Whether a value fits as the condition of an `if`, and as the list of a `for` |
| `engine-failures.ts` | With which values an operation throws or does nothing, and the limits of its numbers |
| `conditions.ts`, `fractions.ts` | Conditions on values, and `canHold`: whether they can be true together ([spec 071](../../../../specs/071-dependent-types/roadmap.md)) |
| `places.ts` | What is known of the place of a time: the length of its timeline, and what came before. The checks of events, marks, notes, routes, `seek` and `navigate … at` |
| `branch-conditions.ts` | The `if`s around a place, as conditions. `parameter-uses.ts` keeps them with each use (`when`), and fills in the values of a call |
| `step-types.ts` | What `$operationdata.<name>` is at each step. `../dataflow/operation-dataflow.ts` writes it down while it walks through the operations |
| `tween-vars.ts` | The settings of a `tween`, by Eligius' own rules |
| `json-type.ts` | The type of a file that `loadJson` reads |
| `host-types.ts`, `read-host-types.ts` | The types of a host module, read with TypeScript 7. The second is a bundle of its own, for Node only |

Who uses them: `../validators/operation-call/parameter-validator.ts` (arguments), `../validators/dataflow-validator.ts` (`$operationdata`), `../validators/host-types-validator.ts`, `../validators/control-flow-validator.ts` (`if` and `for`), and in the editor `../hover/value-hover.ts`, `../completion/field-completion.ts`, `../lsp/add-type-action.ts` and the inlay hints.

## Why not Typir

Until spec 070 the types came from [Typir](https://github.com/TypeFox/typir). A trial of both (phase 1 of the spec) chose a module of our own: `$operationdata.x` is something else at each step, while Typir gives a node one type, and types that depend on the action that is called stayed in Typir's graph after their document had changed. `if` and `for` came over too. What else was there does not ask for a type, so it is in ordinary validators: names and cycles of constants, imports, empty timelines.
