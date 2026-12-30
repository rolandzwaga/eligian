# @eligian/language — Known Issues

Compiler/language issues found while building `examples/eligian-tour/` and running
the compiled output in the real Eligius engine (jsdom). Severity: 🔴 critical ·
🟠 high · 🟡 medium · ⚪ low.

---

## ✅ C3 — FIXED — `if`/`else` produced an unparseable `when`

**Fixed 2026-06-18.** Every `if`/`else` crashed at runtime. The transformer
emitted `when` with `operationData.condition`, but the engine's `when` op reads
`operationData.expression` — a formatted string `LEFT<op>RIGHT` (no spaces) that
it parses by splitting on a single comparison operator (`== != >= <= > <`), each
side a number / single-quoted string / property chain. The old value was a
constant-folded boolean or a parenthesized, JSON-quoted string — unparseable
either way (`parseExpression(undefined)` / malformed). Found by running a compiled
chapter in the engine (jsdom); compiler tests never executed `when`.

**Superseded by the Eligius 3 fix.** Eligius 3's `when` parses a full condition
grammar (comparisons, `&&`, `||`, `!`, parentheses), so the single-comparison
serializer and its compile errors for logical/bare conditions are gone. The
condition is now serialized by `compiler/transformers/condition-transformer.ts`
(`transformCondition`): unquoted property chains, single-quoted strings, operators
as text; a condition that folds to a constant becomes the expression `true` /
`false`; arithmetic on runtime operands and array/object values remain compile
errors (Eligius conditions have no arithmetic).

Regression tests: `compiler/__tests__/if-when-expression.spec.ts` and
`when-condition.spec.ts` (+ the `transformer-golden` snapshot).

---

## ✅ C4 — FIXED — array/object const not folded → unreadable at runtime

**Fixed 2026-06-18.** The constant evaluator folded only scalars, so a literal
array/object const (`const pts = ["#a","#b"]`) became a runtime `setVariable`
plus a `$scope.variables.pts` reference. Because a `forEach`/`when` runs in a
**pushed child scope** that doesn't expose the parent's `variables` (engine
limitation — see E1 below), that reference can't resolve at runtime
(*"Property chain 'variables.pts' cannot be resolved"*). Fix: extend
`expression-evaluator.ts` to fold array/object literals whose elements are all
constant, so the literal is inlined (`forEach` gets a real array) and no runtime
variable is created. Regression tests: array/object folding in
`expression-evaluator.spec.ts`, const-array-into-`forEach` in
`action-scoped-constants.spec.ts`.

---

## ✅ E1 — FIXED & LIVE (eligius 2.2.2) — pushed scopes & parent `$scope.variables`

A `forEach`/`when` runs in a child scope created by `_pushScope`
(`eligius src/action/action.ts`), which proxies only `currentIndex`/`eventbus`/
`operations` from the parent — **not `variables`** (nor `currentItem`, etc.). So a
scope variable set with `setVariable` (e.g. a non-literal `const`, or any runtime
variable) is **unreadable** via `$scope.variables.X` inside or at a loop/conditional.
This is an **engine** issue (lives in `F:\projects\eligius\eligius`, not this repo).
C4 sidesteps it for *literal* consts by inlining them; the general case
(runtime variable used as a loop collection / in a `when`) needed an engine fix.

**Fixed in eligius** (branch `fix/scope-var-resolving`, commit `7e84c891`):
`resolveExternalPropertyChain` now resolves a `$scope` chain against the nearest
scope (current or ancestor) that declares the chain's head property, walking
`.parent` — natural lexical shadowing, write semantics unchanged.

**Now LIVE in eligian** — eligius `2.2.2` (with this fix) is installed and the
dep bumped. The tour exercises it directly: `ch3RevealBullets` does
`setVariable("points", [..])` then `for (p in $scope.variables.points)`, and the
`forEach` resolves that collection up the scope chain from inside its own child
scope. Verified end-to-end in the real engine (jsdom): the three bullets get
`in`. Note the only DSL path that produces a *working* runtime scope-var loop is
`setVariable` with a **literal** value (`const` of a literal folds via C4; a
`const` of a runtime expression stores an *unresolved* chain because `setVariable`
does not resolve its `value`).

---

## ✅ C5 — FIXED — direct `$scope` / `$operationdata` / `$globaldata` reference dropped its `$`

**Fixed 2026-06-18.** A direct property-chain reference written in the DSL
(`$scope.variables.x`, `$operationdata.x`, `$globaldata.x`) compiled to
`scope.variables.x` — **without the leading `$`**. The grammar captures the scope
name without the `$` (it's a literal token), and the general expression
transformer emitted ``${scope}.${properties}`` instead of ``$${scope}.…``.
Eligius's `resolveExternalPropertyChain` only treats a value as a chain when it
starts with `$scope.` / `$operationdata.` / `$globaldata.` (`isExternalProperty`),
so the engine took the value as a plain string literal — e.g. a `for` loop over
`$scope.variables.points` threw *"Expected resolved collection property to be
array type, string value was probably not resolved correctly"*. (The `when`
operand serializer already prepended `$` correctly — only the general
`expression-transformer.ts` path was wrong.) Found by dogfooding the runtime
scope-var loop in the tour. Fix: prepend `$` in the `PropertyChainReference` case
of `compiler/transformers/expression-transformer.ts`. Regression tests in
`compiler/__tests__/transformer.spec.ts` (property-chain assertion corrected +
a new all-three-sigils `for`-collection test).

---

## ✅ C6 — FIXED — inline `stagger` form dropped the per-item value

**Fixed 2026-06-18.** The inline-operations form of `stagger`
(`stagger 100ms items for 1s [ … ] [ … ]`) generated one timeline action per
item but **never threaded the item into the ops**. References like
`selectElement(@@currentItem)` compiled to the *identical* `selector:
"$scope.currentItem"` for every item — and because `stagger` emits independent
timeline actions with **no runtime `forEach`**, `$scope.currentItem` is never
populated, so the selector couldn't resolve at runtime (every item targeted an
unset value). The action-call form (`… with action() …`) was unaffected (it
bakes the item into `actionOperationData`). Found while planning Chapter 4 of the
tour (`sequence`/`stagger`).

Fix in `compiler/transformers/timeline-transformer.ts`: since a `stagger`'s items
array is compile-time-known, bake the item / index / length directly into each
generated item's operation data (`bakeStaggerValue` / `bakeStaggerOps`),
mirroring the action-call form. `$scope.currentItem` → the literal item,
`$scope.loopIndex` → the index, `$scope.loopLength` → the count, and
`$scope.currentItem.<prop>` → the item's property for object items. Ops inside a
**nested `forEach … endForEach`** span are skipped (their `currentItem` belongs
to the inner loop, populated at runtime). Regression tests in
`compiler/__tests__/transformer.spec.ts` (baked selector values for both items +
`@@loopIndex` / object-item-property baking).

**Related enhancement (done):** `@@currentItem.prop` previously didn't parse
anywhere (loops or stagger) — `SystemPropertyReference` was `'@@' name=ID` with no
property chain. The grammar now allows `'@@' name=ID ('.' properties+=ID)*`, so
`@@currentItem.label` compiles to `$scope.currentItem.label` (object-item property
access, in loops and stagger alike). The C6 baker resolves these for inline
stagger too.

**Since then:** the item, index and length are compile-time constants of the scope
(`staggerConstants` in `transformers/scope.ts`), so they fold in conditions,
concatenations and the arguments of the call form too, and a nested `for` sees
`@@item`. The baker functions are gone.

---

## ✅ C7 — FIXED — `stagger … with action()` rejected the implicit item arg

**Fixed 2026-06-18.** A `stagger delay items with action() for dur` call auto-fills
the action's **first parameter** with the current item (the transformer does
this), so the idiomatic call for a 1-parameter action is `with revealCard()` — no
explicit args. But **two** validators demanded an explicit argument for every
declared parameter and rejected it: the Langium parameter validator
(`validators/operation-call/parameter-validator.ts`) and the Typir type system's
action-call inference rule (`type-system-typir/eligian-type-system.ts`,
`validateArgumentsOfFunctionCalls: true`). Found building Chapter 4 of the tour.

Fix: the Langium validator now subtracts one implicit argument for a `stagger`
action-call (`implicitArgs`), and the Typir rule's `matching` skips the stagger
action-call (its arity is handled in Langium, which models the implicit item).
Genuine mismatches (e.g. a 2-param action with no explicit arg) still error.
Regression tests: `__tests__/stagger-validation.spec.ts`. (`sequence` action
calls are unaffected — they require an exact arg/param match.)

---

## ✅ C8 — FIXED — event-action parameter (`eventArgs`) used unresolvable bracket index 🔴

**Fixed 2026-06-18.** An `on event` action's parameter compiled to
`$operationData.eventArgs[n]` (bracket index). Eligius resolves property chains by
splitting the string on `.` and doing **plain key access**
(`get-property-chain-value.ts`) — it has **no bracket parsing**, so `eventArgs[0]`
looked up the literal key `"eventArgs[0]"` (undefined). Any operation that consumed
an event parameter (e.g. `selectElement(target)` in a handler) therefore got an
empty/undefined value and threw at runtime (*"selectElement: selector is either
empty or not defined"*). Caught running Chapter 5 of the tour in the engine (jsdom);
the Feature-028 tests only asserted the emitted **string**, never resolved it.

Fix in `compiler/transformers/expression-transformer.ts`: emit dot-index
`$operationData.eventArgs.${index}` (arrays index by string key, so
`eventArgs.0` resolves). Verified in-engine: the `on event "tour-ping"` handler
now reveals its panel from `eventArgs.0`. Regression: updated
`event-action-transformer.spec.ts`, `event-action-integration.spec.ts`, and the
`transformer-golden` snapshot to expect dot-index.

> Upstream follow-up (eligius `bracket-parsing` branch, ≥2.3.1): `getPropertyChainValue`
> now also normalizes bracket array-indices (`eventArgs[0]` → `eventArgs.0`) for **all**
> chains, so bracket notation is generally resolvable. The eligian dot-index emission is
> kept as-is (works on any eligius version; the chain is compiler-internal). The two are
> independent and stack.

---

## ✅ V1 — FIXED — `on event` forbade custom (non-engine) event names 🟠

**Fixed 2026-06-18.** `on event "name"` hard-errored unless `name` was one of the
known engine events in `TIMELINE_EVENTS` metadata
(`validators/event-action-validator.ts`, `checkEventNameExists`). But custom
application events are first-class on the eventbus: the engine's
`ActionRegistryEventbusListener` registers an action under *whatever* event name it
was given and dispatches by name — so a button that `broadcastEvent`s a custom
event an `on event` handler answers is fully supported at runtime. The validator
blocked that legitimate pattern (needed for Chapter 5's real eventbus round-trip).

Fix: a non-engine event name is now accepted **iff** the same program broadcasts it
(`broadcastEvent(..., "name")` exists — the event name is the 2nd positional arg).
This keeps "did you mean?" typo help for genuine engine-event typos while allowing
deliberate custom events; a custom name that is never broadcast still errors.
Regression tests added to `__tests__/event-validation/event-name-validation.spec.ts`.

---

## ✅ T1 — FIXED — eligius 2.2.2 / jquery@4 crashed the whole toolchain in Node

**Fixed 2026-06-18.** The `eligius` 2.2.1 → 2.2.2 upgrade pulled in **jquery@4**,
which *throws* `jQuery requires a window with a document` the instant it is
evaluated in any DOM-less Node context (jquery@3 silently tolerated it). eligius
ships a single bundle (no DOM-free entry), so importing **any value** from it in
Node evaluates jquery. The compiler reached it through one tiny value import —
`isLocaleReference` (a 4-line guard) — in three runtime files, one of which sits
under the typir type system that `createTestContext()` builds. Blast radius:
`node bin/cli.js` crashed on load, the extension host would crash, and **80 of
138 language test files** failed at import.

Fix (two parts):
- **Runtime decoupling:** inlined `isLocaleReference` into
  `@eligian/shared-utils` (`locale-guards.ts`, structurally `{ $ref: string }`,
  no eligius import) and repointed all three call sites
  (`translation-key-extractor.ts`, `locale-metadata-extractor.ts`, extension
  `key-tree-builder.ts`). eligius is now **type-only** in all runtime code
  (types are erased), so jquery is never evaluated in Node.
- **Build-time DOM shim (interim, now removed):** initially the metadata/registry
  **generators** (and their two specs) imported a `completion/eligius-dom-shim.ts`
  that installed a jsdom `window`/`document` (+ no-op canvas `getContext` for the
  bundled lottie-web) before eligius loaded.

**UPDATE — proper cure landed (eligius 2.3.0).** eligius now ships a DOM-free
`eligius/metadata` subpath export (eligius commit `aae61175`). The generators,
`metadata-converter.ts`, and the two generator specs now import from
`eligius/metadata` and the DOM shim was **deleted**. (`jsdom` + `@types/jsdom`
are consequently unused in `@eligian/language` and should be dropped from its
devDeps once pnpm's `minimumReleaseAge` policy stops blocking ops on the
freshly-published eligius@2.3.0.)

---

## ✅ C2 — FIXED — zero-arg action call crashed the engine

**Fixed 2026-06-18.** A custom-action call with **no arguments** (e.g.
`clearSpots()`) compiled its `startAction`/`endAction` with `operationData: {}` —
omitting `actionOperationData`. At runtime the engine does
`mergeOperationData(...)` / `Object.keys(actionOperationData)` on that field, so it
threw `TypeError: Cannot convert undefined or null to object` the moment a zero-arg
action fired. Fix in `compiler/transformers/action-call-operations.ts`: always emit
`operationData: { actionOperationData: actionOperationData ?? {} }`. Regression
tests: `compiler/transformers/__tests__/action-call-operations.spec.ts` (and the
updated `transformer.spec.ts` / `transformer-golden` snapshots).

Found by running a compiled chapter in the engine — the compiler/typechecker
cannot catch it because it's a runtime contract of the `startAction`/`endAction`
operations (eligius `src/operation/start-action.ts`, `end-action.ts`).

---

## ✅ C1 — NOT A BUG (by design): action params feed operations BY NAME

> **Superseded by spec 046** (runtime string concatenation and runtime value
> forwarding). A parameter no longer has to be named after the operation input it
> feeds: when the names differ, the compiler emits a `setOperationData` before the
> operation (`narrate(text)` → `setOperationData({ properties: { template:
> "$operationdata.text" } })` + `setElementContent()`). See `LANGUAGE_SPEC.md` 7.4,
> "Runtime values in operation arguments". The entry below is kept as history.

**Retracted (2026-06-18) — I wrongly flagged this as a bug.** It's the intended
parameter-passing contract.

An action's parameters arrive as the action's `operationData` keyed by the
**parameter name** (`startAction` merges `actionOperationData` keyed by name).
Operations read their inputs by property name off `operationData`. Eligius only
resolves params by name — there is no positional identity at runtime. Therefore an
action parameter that feeds a built-in operation **must be named to match that
operation's input property**:
- `selectElement` reads `selector`  → param named `selector`
- `addClass` reads `className`       → param named `className`
- `setElementContent` reads `template` → param named `template`

This is also why a compiler "bridge" (emitting `template: "$operationdata.text"`)
would **not** work: most operations don't resolve `$…` chains on their value
fields — `setElementContent`/`addClass` use the value directly (see eligius
`set-element-content.ts`, `add-class.ts`), so a bridged chain would render the
literal string. Only operations that explicitly call `resolveExternalPropertyChain`
(e.g. `selectElement` on `selector`) accept a `$…` value.

So `narrate(text)` failing and `narrate(template)` working is correct behaviour,
not a defect. **Convention: name action parameters after the operation property
they feed.** (No longer true: see the note above and `LANGUAGE_SPEC.md` 7.4
"Runtime values in operation arguments".)

**Possible future ergonomics (enhancement, not a bug):** the validator *could*
warn when an action forwards a parameter to an operation whose required input
property won't be satisfied — turning today's silent no-op into a compile-time
hint. Optional.

---

## 🟠 V2 — OPEN — `addController` with an object argument miscompiles silently

Found 2026-11-04 by the tour audit (the tour's own docs used this form; the
Engine Reach storyboard, `examples/eligian-tour/storyboards/chapter-06-engine-reach.md`,
records it).

`addController` takes positional parameters (`LANGUAGE_SPEC.md` "Controllers"):
`addController("DOMEventListenerController", "click", ["ping"])`,
`addController("LabelController", "hub.title")`. Passing the controller's inputs
as one object literal instead passes `check` with 0 errors / 0 warnings and
compiles to the object nested under the first positional property name:

```eligian
addController("DOMEventListenerController", { eventName: "click", actions: ["ping"] })
```
```json
{ "systemName": "addControllerToElement",
  "operationData": { "eventName": { "eventName": "click", "actions": ["ping"] } } }
```

At runtime the controller gets `eventName = { … }` and no `actions`: nothing
happens, and neither `check` (lint included) nor `smoke` reports it.

**Fix to make:** a validator (or the typir type of the controller's metadata
parameters) that rejects an object literal where a controller's positional
parameter expects a string / array, with a message pointing at the positional form;
`eligian smoke` could additionally flag an `addControllerToElement` whose required
controller inputs are missing. Reproduce with the snippet above in a scratch
program (`layout` with `#stage` and `#btn`) and `node packages/cli/bin/cli.js
<file> -o out.json`.
