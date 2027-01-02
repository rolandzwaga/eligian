# The types of Eligian

What a value is before the presentation plays, and whether it fits where it is used ([spec 070](../../../../specs/070-type-system/roadmap.md)). Types are inferred: an annotation is optional, and a parameter without one is what its action uses it for.

```eligian
action place(text, how) [ selectElement("#a") setElementContent(text, how) ]
// place("x", "apend")   → Parameter 'how' of action 'place' gets "apend", but 'insertionType' of
//                         'setElementContent' expects one of: overwrite, append, prepend
```

A type can have a condition too, which may depend on where the value ends up ([spec 071](../../../../specs/071-dependent-types/roadmap.md)): a duration is a number of milliseconds of 0 or more, and no longer than what is left of its event.

```eligian
action fade(ms) [ selectElement("#a") animate({ opacity: 1 }, ms) ]
// at 0s..1s fade(-5)     → less than 0
// at 0s..1s fade(1500)   → longer than this event
// at 0s..1s fade(500ms)  → 500, because 'animate' counts in milliseconds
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
| `check-operators.ts` | Whether what an operator calculates with can be a number |
| `engine-failures.ts` | With which values an operation throws or does nothing, and the limits of its numbers |
| `conditions.ts`, `fractions.ts` | Conditions on values, and `canHold`: whether they can be true together ([spec 071](../../../../specs/071-dependent-types/roadmap.md)) |
| `follow.ts` | The steps of an event, into the actions that it calls: which expression of the program a parameter stands for (`writtenAt`), and which ways of an `if` can be taken (`waysOf`) |
| `check-conditions.ts` | What an `if` compares: always the same, or two values that are never equal; empty lists |
| `refusals.ts` | The values that the engine refuses although their type is right, and the small languages in a text |
| `shared-data.ts`, `play-order.ts` | What sets `$globaldata`, `$scope.variables` and stored keys, with which type, and whether that is certainly later than a read |
| `events.ts` | What an event of Eligius or of the program gives its handlers |
| `texts.ts`, `computed-names.ts` | The values that a selector or class name gets when it is put together (`"#card-" + n`) |
| `follow-elements.ts`, `earlier-steps.ts` | What is selected and what is gone after each step, and which controllers are there |
| `time-values.ts` | In which unit a place asks for a time, and the number that `500ms` is there. The compiler asks it too |
| `durations.ts` | How long the steps of an event take, against its length: `stepsTooLong`, and for the editor `roomFor` a time and `busySeconds` |
| `element-kinds.ts` | Which element each operation and controller gets, and whether it can work with that. What is in the page: `../html/page-elements.ts` |
| `style-values.ts` | What a program writes in the objects of `setStyle`, `animate` and `tween`; `../css/style-check.ts` has the CSS |
| `places.ts` | What is known of the place of a time: the length of its timeline, and what came before. The checks of events, marks, notes, routes, `seek` and `navigate … at` |
| `branch-conditions.ts` | The `if`s around a place, as conditions. `parameter-uses.ts` keeps them with each use (`when`), and fills in the values of a call |
| `step-types.ts` | What `$operationdata.<name>` is at each step. `../dataflow/operation-dataflow.ts` writes it down while it walks through the operations |
| `tween-vars.ts` | The settings of a `tween`, by Eligius' own rules |
| `json-type.ts` | The type of a file that `loadJson` reads |
| `host-types.ts`, `read-host-types.ts` | The types of a host module, read with TypeScript 7. The second is a bundle of its own, for Node only |

Who uses them: `../validators/operation-call/parameter-validator.ts` (arguments), `../validators/dataflow-validator.ts` (`$operationdata`), `../validators/host-types-validator.ts`, `../validators/control-flow-validator.ts` (`if` and `for`), and in the editor `../hover/value-hover.ts`, `../completion/field-completion.ts`, `../lsp/add-type-action.ts`, `../lsp/fit-event-fix.ts`, `../lsp/timeline-gantt.ts` and the inlay hints.

## Conditions and the solver

A condition (`conditions.ts`) is a plain value over names: a sum compared with 0 (`ms - 1000 <= 0`), a name that is or is not one of a list of values, or `unknown`. `all`, `any` and `not` make new ones, and `fillIn` puts the values of a call in the place of the parameters.

`canHold` decides whether conditions can be true together: `impossible`, `possible`, or `unknown`. For sums it removes one name after the other (Fourier–Motzkin), with exact fractions (`fractions.ts`), because `0.1 + 0.2` is not `0.3` in a number. It has a limit on the work, and then says `unknown`.

- **`unknown` is silent.** A misfit is reported when its use is `possible` with the values of the call, and a limit when it `breaks`: when it is `impossible` that the value is inside it.
- **An `if` is a condition** on the parameters of its action (`branch-conditions.ts`). `usesOf` keeps it with each use, so `place(text, "none")` is fine when `"none"` never reaches `setElementContent`.
- **The facts of a place** (`places.ts`) are the length of its timeline and the events before it. A time has to be inside them.
- Limits, units and kinds of elements come from the metadata of Eligius (`number`, `element`), next to the operation they are about.

## Why not Typir

Until spec 070 the types came from [Typir](https://github.com/TypeFox/typir). A trial of both (phase 1 of the spec) chose a module of our own: `$operationdata.x` is something else at each step, while Typir gives a node one type, and types that depend on the action that is called stayed in Typir's graph after their document had changed. `if` and `for` came over too. What else was there does not ask for a type, so it is in ordinary validators: names and cycles of constants, imports, empty timelines.
