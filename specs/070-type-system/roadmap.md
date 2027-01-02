# Roadmap: types that know values, fields and steps (spec 070)

What the code does was read and tried on 2027-01-01 (Eligius 4.15.0, CLI 1.18.0, extension 1.14.0, Typir 0.3.4, TypeScript 7.1.2); re-verify it before use.

## 1. Goal and non-goals

### Goal

The type system follows a value from where it is written to the operation that uses it: through a constant, the parameter of an action, the field of an object, the item of a list and `$operationdata`. What Eligius' lint finds in the compiled JSON and a type can express is reported in the source, at the argument that is wrong.

### Non-goals

- Full dependent types, with any expression inside a type. A type depends on **known values** only: a literal, a name, the steps before it.
- Types that an author has to write. A program without any annotation gets all checks.
- `$globaldata`. It can be written anywhere and in any order, so its type stays unknown.
- Names for types (`type Card = …`), and annotations for kinds of text (`el: selector`).
- Replacing Eligius' lint. It stays, as a safety net and for the mistakes of our own compiler.

### Success criterion

None of these three mistakes gives a finding now. Afterwards each gives one, on the argument or the field that is wrong, and the thirteen examples have no finding that is not true.

```eligian
action place(text, how) [ setElementContent(text, how) ]
// place("x", "apend")                         the call: "apend" is not one of overwrite, append, prepend
// for (c in [{title: "A"}]) { setElementText(@@c.titel) }           no field 'titel', did you mean 'title'
// getElementDimensions() setElementText($operationdata.dimensions.widht)                no field 'widht'
```

## 2. What there is now

Typir knows `string`, `number`, `boolean`, `object` and `array`, and a type for what is only known at runtime, which fits everywhere. It infers the type of an expression and checks `if` and `for`. Typir knows no operations and no actions: `validators/operation-call/parameter-validator.ts` checks the arguments against the registry, and asks Typir for the type of a constant, a parameter or an operator.

Tried with small programs, `eligian check`:

| Mistake | Now |
|---|---|
| `animate("x", 500)` | error |
| `const d = "slow"`, used as a duration | warning |
| `setElementContent("x", "apend")` | error, with a suggestion |
| the same through a constant | only by the lint (`eligius-E120`) |
| the same through a parameter, with or without `: string` | nothing |
| `action a(c) [ … addClass(c) ]`, called as `a(5)` | nothing |
| `@@c.titel` for a list of `{title: …}` | nothing |
| `addClass(@@c)` where the item is an object | nothing |
| `$operationdata.dimensons` | only by the lint (`eligius-W151`) |
| `$operationdata.dimensions.widht` | nothing |
| `setOperationData({n: 5})`, then `addClass($operationdata.n)` | nothing |
| `for (i in $operationdata.scrollX)`, a number | nothing |
| `validateForm({name: {requird: true}})` | nothing |
| `tween({opacity: 0, delay: "x"})` | nothing |

- **G1.** A type has no values in it, so a fixed list is checked for a literal that stands in the call itself, and nowhere else.
- **G2.** A parameter without an annotation has no type, and its calls are not checked.
- **G3.** An object is `object` and a list is `array`. Fields and items are unknown.
- **G4.** `OperationDataTracker` knows which names are in `$operationdata` at each step, but not their types, although the registry has the types of the outputs.
- **G5.** Some checks are dependent types, written by hand for one case each: the arguments of `addController("X", …)`, the arguments of a message, and the selectors and class names that are followed through parameters (`css/parameter-roles.ts`).
- **G6.** The metadata of Eligius says `object` for many results and settings (23 parameters, and results such as `dimensions`), without the fields.
- **G7.** The lint runs only on a program without errors, and its place is the operation, not the argument.

## 3. Decisions

| # | Question | Decision | Status |
|---|---|---|---|
| D1 | Where do the types live? | In a module of our own: plain values and pure functions (`packages/language/src/typing/`). Typir keeps what it does now; **changed after phase 8: Typir is gone** (section 4, *After phase 8*). Chosen by the trial of phase 1 | User: a trial, 2027-01-01; outcome of phase 1; without Typir, 2027-01-02 |
| D2 | A parameter without an annotation? | Its type comes from how the action uses it, always, also through nested and library actions | User, 2027-01-01 |
| D3 | New syntax? | Lists of values, lists of items and objects with fields: `"append" \| "prepend"`, `string[]`, `{title: string, year?: number}` | User, 2027-01-01 |
| D4 | How strict? | An error when it is certain, otherwise a warning | User, 2027-01-01 |
| D5 | When is it certain? | When the operation is known to throw, or to do nothing, with such a value. What the engine converts (`addClass(5)`) is a warning | User, 2027-01-01 |
| D6 | Where is the message? | At the call that passes the wrong value. It names the operation in the action that needs it | User, 2027-01-01 |
| D7 | How far is `$operationdata` followed? | Through every step of a block, `if` and `for` included, and through the actions that it calls | User, 2027-01-01 |
| D8 | The fields that Eligius does not describe? | Added to the metadata in Eligius, with a release of it | User, 2027-01-01 |
| D9 | A lint rule that the types cover? | The lint still runs. Its finding is dropped when the type check reported the same place | User, 2027-01-01 |
| D10 | Which lint rules move? | Values and settings (`E120`, `E341`, `E342`, `E350`, `E351`), `$operationdata` (`E111`, `W110`, `W151`), `$scope` (`E160`, `E161`, `W160`), and where an operation is allowed (`E340`) | User, 2027-01-01 |
| D11 | The editor? | Hover, completion, a quick fix that writes the inferred type, and inlay hints | User, 2027-01-01 |
| D12 | Kinds of text (selector, class name, translation key, route, timeline)? | Inside the type system only; they replace `css/parameter-roles.ts`. Authors write `string` | User, 2027-01-01 |
| D13 | A field that the type does not name? | A warning when the object is written at that place, as in TypeScript. An object from elsewhere may have more | User, 2027-01-01 |
| D14 | The contents of a JSON file? | Read from a local file, in a later phase. A file from the web stays unknown | User, 2027-01-01 |
| D15 | Host modules? | The new syntax in `extensions { … }`, results included, and the types of the TypeScript module itself | User, 2027-01-01 |
| D16 | What happens with the types of the module? | Compared with the declaration: a contradiction is a warning. What the declaration leaves out is filled in. A quick fix writes it down | User, 2027-01-01 |
| D17 | Where does TypeScript come from? | It is a dependency of the CLI | User, 2027-01-01 |
| D18 | Releases? | One, at the end. Finished phases go to a branch of their own, which is merged into `main` once | User, 2027-01-01 |
| D19 | What is an error now? | Stays an error, as does what the lint calls an error when its rule moves. D4 is about what is new | Proposed |
| D20 | And when it is not certain that something is wrong? | Silence, as in all other checks | Proposed |
| D21 | TypeScript in VS Code? | The compiler is a program for each platform, and the extension is one package for all. So it uses the TypeScript that the `eligian` of the project brings, and the declaration alone when there is none | User, 2027-01-01 |
| D22 | The size? | TypeScript makes an installation of the CLI about 36 MB larger (the CLI itself is 5 MB). It is an optional dependency, so a platform without a compiler can still install the CLI | User, 2027-01-01 |
| D23 | Turning it off? | One setting and option (`eligian.validation.types`, `--no-types`) for the warnings. Errors stay on | User, 2027-01-01 |
| D24 | The branch? | `type-system`. CI runs for every push to it, until the end | User, 2027-01-01 |

## 4. Phases

Each phase ends with the examples clean, with what a rule reports there looked at by hand, and with `eligian check` on the tour measured against now (D1 sets the limit).

### Phase 1: the trial (done 2027-01-01)

One case, in both ways, outside the product code: `place("x", "apend")` through two nested actions, one of them in a library.

1. What is measured: the time of a check of the tour, the time after one keystroke, the memory after 1,000 edits of a document, and the lines of code.
2. What decides beside the numbers: whether a type of `$operationdata` that differs per step fits in, because Typir gives one node one type.
3. What the engine does with a wrong value (D5): every operation is run in jsdom with a wrong value for each parameter, and the outcome is *throws*, *does nothing* or *converts*. This table is needed in either way.

Exit: a choice, written into D1, and the table of step 3.

**Outcome.** Both ways find the mistake, and neither reports something in the tour. The code was thrown away.

| | Own module | Custom types in Typir |
|---|---|---|
| Lines | 95 | 101 |
| First check of the tour | 7 ms | 54 to 62 ms |
| Every next check of the tour | 3 ms | 9 to 11 ms |
| Memory after 5,000 edits of one word, above what the editor needs without types | 0.1 MB | 15 MB |
| Types that stay after those edits | 0 | 5,796, one for each text that ever stood there |

Typir removes the types of a document only when they are made before the links are there, and a type that depends on the action that is called needs the links. And it gives one node one type, so what `$operationdata` is at a step has to be kept outside it in either way.

What the engine does with a wrong value, for 55 operations that run alone in jsdom (Eligius 4.15.0):

- **Throws**: nearly every list that is no list (`broadcastEvent`, `math`, `concatenateStrings`, …), a URL or key that is no text, `setElementContent` with an unknown `insertionType`, `substringText` and `scrollToPosition` with a position that is no number. These are the errors of D5.
- **Goes on** with a converted or useless value: class names, texts, `wait`, `calc` (gives `NaN`), `sortArray` with an unknown order (sorts upwards). These are warnings.
- **Works as it should, though Eligian refuses it now**: `saveToStorage` and the `body` of `httpPost` and `httpPut` with any value, `filterValue` and `findValue` with a text or a number. The metadata says `object` there and means any value. Phase 2 accepts them, phase 4 corrects the metadata.

The table is code with a test that runs the engine again, so it cannot get old: `typing/engine-failures.ts` (phase 2).

### Phase 2: values and parameters (G1, G2, G5) (done 2027-01-01)

1. Literal types and unions. The fixed lists of the registry become unions of literals.
2. The type of a parameter, from all its uses in the action: what fits every use. Uses that contradict each other are a finding in the action itself.
3. Calls are checked against it, with the message of D6, also for `stagger … with`, `run`, event actions and controllers.
4. Kinds of text (D12). `css/parameter-roles.ts` goes, and the selector and class name checks give the same findings as before.
5. `E120` moves (D9, D10).

Exit: the first two nothings of §2 are findings. A recording of all findings over the examples and the fixtures, made before step 4, is the same after it, apart from what is new.

**Outcome.** `packages/language/src/typing/`. The recording over the 352 programs of the repository was the same, apart from four unknown routes that go through a parameter, which were real.

- A parameter that is only used under an `if` that looks at a parameter is not checked there: `if (mode != "none") { setElementContent(text, mode) }` allows `"none"`.
- A value outside a fixed list is always an error, as it was in the lint. So `E120` never comes on top of it: a program with an error is not linted.
- Of the kinds of text, translation keys and routes now go through parameters as well, for the check and the completion. No operation takes the name of a timeline, so that kind is not there.
- The arguments of a `broadcastEvent` are not checked against the event actions: also the page around the presentation can send those events.

### Phase 3: fields and items (G3) (done 2027-01-01)

1. The syntax of D3 in parameters. `object` and `array` keep working, and mean any object and any list.
2. Objects and lists in literals and constants get fields and items; `@@item.field` and `@param.field` are followed. A missing required field, a wrong field and an unknown field (D13) are findings, with a suggestion.
3. Messages: the arguments use the same check. `E350` and `E351` move.
4. The formatter, the highlighting, `LANGUAGE_SPEC.md` and the playground know the syntax.

Exit: `titel` is found, in a loop over a literal list, a constant and a typed parameter.

**Outcome.** The recording over the 352 programs stayed the same.

- There is no syntax for `param.field`: a field of a parameter is read as `$operationdata.param.field`, which is followed when the action does not write the parameter itself.
- What an action reads of a parameter counts as well: `for (c in cards) { setElementText(@@c.title) }` asks its callers for a list of objects with a `title`. An input that Eligius calls optional does not ask for its field; `setElementContent.template` is one of those, although it does nothing without it.
- A field that is read and is not there is a new code, `unknown-field`. Wrong, missing and extra fields of an argument are `parameter_type`, at the field.
- `E350` and `E351` have nothing left to find: a program only sends with `send`, whose message is a reference and whose arguments were checked already. A message argument can now also be a list of values (`"A" | "B"`); the engine gets its kind, `string`.
- The type of a parameter of a host operation can be written in full too, which was planned for phase 6.

### Phase 4: what Eligius describes (G6) (done 2027-01-01)

1. In Eligius: fields for the results (`dimensions`, and the others that always have the same ones) and for the settings (`validateForm`, `tween`). Its lint can use them too. **A release of Eligius**, made by the user.
2. In Eligian: the registry carries them. `E341` and `E342` move.

Exit: `requird` and `delay: "x"` are found. `onComplete` in a `tween` is reported at that field.

**Done on 2027-01-01**, on the branch `type-system`.

- Eligius writes a `shape` in its metadata, generated from its own TypeScript types, so it cannot run behind: the fields of an object, the values under any name, the items of a list. Controllers have it too. It is only there when it says more than the type did. The vars of a `tween` are an open shape: its settings have a type, every other key is a property to animate.
- `eligius/metadata` exports `findTweenProblems`, and Eligius' lint uses the same function. Eligian calls it on what is written in the program and reports each problem at its key, also through the parameter of an action. What the lint still has of `E341` is a `tween` without a `duration` in an event without an end: that is known in the compiled program.
- `E342` (a `tween` with neither side) moves in phase 5: an operation before it can leave a `to`.
- Eligius 4.16.0 is on npm since 2027-01-01; the local copy that was used until then is gone.

### Phase 5: `$operationdata` per step (G4) (done 2027-01-01)

1. `OperationDataTracker` keeps a type for each name. After an `if` the types of both sides are joined; a `for` may run zero times; `break` ends a path.
2. The contract of an action gets types: what it reads and what it leaves behind, also for library actions.
3. `$scope` gets a type with fields that are read-only. `E111`, `W110`, `W151`, `E160`, `E161` and `W160` move.
4. Where an operation is allowed (`E340`) is a property of the block: a block has a kind, and an operation names the kinds that it works in.

Exit: the remaining nothings of §2 are findings. Of the lint rules of D10 none reports something in the test programs that the type check does not.

**Outcome.**

- `OperationDataTracker` has, next to the names that are certainly there, the type of each name that is there on at least one path. The walk of `dataflow/operation-dataflow.ts` writes the type of every `$operationdata.<name>` down (`typing/step-types.ts`), and `typeOf` uses it, so all checks of arguments and fields follow by themselves. Before a loop is checked its body is walked until the types no longer change; if they do not settle, nothing is known.
- A read of a name that nothing set is `operation-data-not-set`, a warning at the name, with a suggestion. In an action it becomes a part of what the action needs from its caller, and the message is at the call. After host code or `customFunction` it is silent.
- `$scope.<name>` and `@@<name>` of the engine have their types, and a name that looks like one of them is `unknown-field`. `setData` keys: `invalid_setdata_target` uses Eligius' own rules now (`findDataTargetProblem`, in 4.16.0).
- `utils/operation-places.ts` says in which kind of block an operation works: `operation-place`, an error, also in an action of a library.
- Moved out of the lint: `E111`, `E160`, `E161`, `E340`, `E342`, `W110`, `W151`, `W160`. On the 352 programs of the repository the findings are the same, except that the one `W151` is now at the name itself. `eligian check` on the tour takes 2.1 s (2.6 s before this spec).
- `E350` and `E351` were already covered by `message-*`, and `E120` by phase 2. What is left of `E341` is in phase 4.
- Eligius' metadata says `any` for a value that can be anything (`json`, `loadedValue`, `response`, …), where it only said `object`.

### Phase 6: host modules (done 2027-01-02)

Tried: the API of TypeScript 7.1.2 gives the exact types of `operations` and `functions` of a small module, unions and results included, in 0.9 s with starting it.

1. The new syntax in `extensions { … }`, and what an operation returns: proposed `operation track(kind: "a" | "b"): {sent: boolean}`.
2. The types of the module, through TypeScript, for operations, controllers and functions. What has no counterpart in Eligian is unknown, and silent. The result is kept until the module or a file that it imports changes.
3. The comparison, the filling in and the quick fix of D16.
4. Without TypeScript (D21, D22, the playground) the declaration is all there is, as now.
5. `AGENTS.md` says that TypeScript 7 has no API for JavaScript. That is no longer true.

Exit: in `examples/race`, `gsap-animations` and `canvas-globe` every declaration agrees with its module.

**Outcome.**

- `operation track(kind: "a" | "b"): { sent: boolean }`. After an operation with a result, declared or from the module, reads of `$operationdata` are checked again; without one they stay silent.
- `typing/read-host-types.ts` reads a module as a program of its own with fixed options, in 70 to 110 ms. Opening it through the `tsconfig.json` around it took 450 ms for this repository, did not find imports without an extension, and crashed the compiler (7.1.2) for a module that the `tsconfig.json` does not include. An answer that never comes is given up after ten seconds.
- `typing/host-types.ts` loads the types before a document is linked. The command line and the MCP server bring TypeScript as an optional dependency (D22); in the editor it is the one of the project's `eligian`, in a trusted workspace only, and a change of a module validates its programs again (D21). `eligian check` on the tour still takes 2.1 s.
- `host-module-mismatch`, a warning, for what cannot both be true, with a quick fix (D16). An argument that does not fit a type that only the module has is a warning as well.
- *Write down the types that the module gives* is an action on an operation or a controller that leaves types out.
- On the 352 programs of the repository there are two new findings, both true: fixtures that declare something that their module does not export. In the examples every declaration agrees with its module.
- Functions, renderers and choreographies: only whether the module exports them. They take no arguments in Eligian.

### Phase 7: JSON files (done 2027-01-02)

1. `loadJson` with a local path that is a literal, and JSON imports: the type comes from the file. Items of a list are joined, and a field that only some have is optional.
2. The editor looks again when the file changes. Large files: only the shape is kept.

Exit: a typo in a field of a loaded file is found, and a change of the file moves the finding.

**Outcome.**

- `typing/json-type.ts`: after `loadJson("./race.json")` the type of `$operationdata.json` is that of the file, without its values, and kept until the file changes. The address is a literal or a constant that holds one, in a program. In a library it is not known, because an address is relative to the program that imports it. Eligian has no JSON imports, so `loadJson` is the only one.
- Also found in an action that gets the file, as in `examples/live-chart`: `Parameter 'race.minutes[]' of action 'draw' has no field 'hare' (it has 'hair'), which 'properties' of 'setStyle' reads`. For that, a read inside an argument (`{ "--hare": @@minute.hare }`, `"Lap " + @@lap.number`) counts as a use now, and a value of which only the type is known is compared down to the field.
- As in phase 3, a field for an input that Eligius calls optional is not asked for, so a typo in `setElementContent($operationdata.race.conclusion)` inside such an action stays silent. Written next to the `loadJson` itself it is found.
- In VS Code a change of a JSON file validates the programs that use `loadJson` again.
- No new findings on the 352 programs of the repository, and `eligian check` on the tour takes as long as before.

### Phase 8: the editor, the docs and the release

1. Hover with the type of a parameter, constant, loop item and `$operationdata` field, and whether it is inferred.
2. Completion of the values of a list and of fields, in the calls of your own actions too.
3. The quick fix *Add type*, and inlay hints with a setting of their own.
4. The docs for agents, with every new code; a question in the brief is not needed. The README of the type system is written anew, and `eligian_docs` says that types are inferred.
5. The branch goes to `main`, the changelog starts with what can fail now, and the CLI, the extension and the playground go out.

Exit: the success criterion.

**Steps 1 to 4 done on 2027-01-02. Step 5 waits for the user.**

- Hover: `(parameter) how: "overwrite" | "append" | "prepend"`, with a line that says when it is inferred; for a field the type up to the name at the cursor. Inside a call this came up as the hover of the operation before.
- All uses of a parameter together are one type (`typing/inferred-types.ts`). A field that is only read under a condition is optional, and uses that contradict each other give `any`. The check of a call still looks at each use on its own.
- Completion: the fields after `@@card.` and `$operationdata.dimensions.`, the names after `$operationdata.` at that step, and in a call the fields of an object and the values of a list, as deep as they are, also for an action without annotations.
- *Add type* is a code action on the parameter. It is not offered when the type cannot be written (`any` in it), or when something takes the whole object, which may then have more fields.
- Inlay hints show the same type, cut at 40 characters, on by default: `eligian.inlayHints.parameterTypes`.
- The README is `packages/language/src/typing/README.md`.

### After phase 8: without Typir

**Done on 2027-01-02.** `typir` and `typir-langium` are no longer dependencies. The check of `if` and `for` is part of `typing/` (`check-control-flow.ts`); what does not ask for a type (constants, imports, empty timelines) is in ordinary validators. The findings over the 352 `.eligian` files of the repository are the same as before: 600.

## 5. Open questions

None. Q1 to Q4 are D21 to D24.

## 6. Risks

- **Wrong findings.** They are worse than missing ones, and D4 makes some of them stop a program. Hence the table of phase 1, and D20.
- **Programs that compiled stop compiling.** What D4 means, for values that never worked. It is at the top of the changelog, with an example of each.
- **The branch drifts from `main`.** Eight phases are long. `main` is merged into it at the start of every phase, and after every release in between.
- **One big release** shows problems late. The playground on the website cannot show the branch. Before the release the examples and the reference solutions of the evals run through it, and an early version of the extension can go out as a pre-release, if wanted.
- **The editor gets slower.** The type of a parameter depends on other files. What was worked out is kept per document and dropped with it: types per action stayed in Typir's graph after their document was gone, which is why they were removed in CLI 1.18.0.
- **TypeScript's API is young.** It can change with every version, so the version is pinned and all calls are in one file.

## 7. Seen on the way, not part of this

`setOperationData({__proto__: 1})` gives no finding, though the lint has a rule for it (`E141`). It looks as if the key gets lost before the lint sees it.

## 8. Size

Phases 2, 3 and 5 are large. Phases 1, 4, 6 and 8 are medium, and phase 7 is small. Only phase 4 needs something from the user in between: the release of Eligius.
