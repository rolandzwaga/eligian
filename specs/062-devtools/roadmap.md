# Roadmap: Eligius DevTools, a browser extension (spec 062)

Line references are from 2026-12-26 (Eligius 4.7.1, Eligian CLI 1.6.1); re-verify them before use.

## 1. Goal and non-goals

### Goal

A browser extension that adds an **Eligius** panel to the browser's developer tools. It works on any page that runs Eligius 4.8 or later, and links to `.eligian` source when the page comes from `eligian dev`.

In order of value:

1. **Element history**: for the element selected in the browser's own Elements panel, every operation that touched it, in order.
2. **Live timeline**: playhead, running actions, routes and marks; scrub, and step to the next action boundary.
3. **Operation trace**: the operation data before and after each operation.
4. **Event log**: eventbus traffic, filterable by name and topic.
5. **Seek check**: the DOM after normal play compared with the DOM after a seek to the same position.

### Non-goals

- What the browser already shows: DOM tree, computed CSS, network, JavaScript profiling.
- Editing a presentation from the panel.
- The VS Code preview: a webview does not load browser extensions.
- Mobile browsers.

### Success criterion

On `examples/eligian-tour` under `eligian dev`, in Chrome and in Firefox: select an element, see the operations that made it look the way it does, and open the `.eligian` line of any of them. The same extension works on a deployed bundle, without source links. A page without the extension does no tracing work (section 3).

## 2. Decisions

| # | Question | Decision | Why |
|---|---|---|---|
| D1 | Trace hook in Eligius | **Yes** (user, 2026-12-26), inactive unless the tool is recording | Nothing reports a single operation today |
| D2 | UI library | **Preact** with signals (user accepted Preact, 2026-12-26) | Plain TSX; a signal can update a text node without a re-render, which suits the playhead |
| D3 | Form | **Browser extension for several browsers** (user, 2026-12-26) | Replaces the earlier idea of a window served by `eligian dev` |
| D4 | Extension framework | **WXT** (proposed) | See below |
| D5 | Manifest | **V3 in every browser** (proposed); WXT defaults to V2 for Firefox and Safari, so set it | One permission model, and `world: "MAIN"` content scripts everywhere |
| D6 | Site access | **`localhost` only by default**; the user allows other sites one by one (user, 2026-12-26) | Access to all sites gives a broad install warning and a stricter store review |

### D4: the frameworks compared

| | Latest release | Verdict |
|---|---|---|
| **WXT** | 0.21.5, 2026-10-26 | Has a devtools entrypoint, builds per browser, works with any front-end framework that has a Vite plugin, makes store ZIPs. Still 0.x: pin the version |
| Plasmo | 0.90.5, 2025-05-17 | No release for 19 months; supports only React, Vue and Svelte |
| CRXJS | 3.0.0, 2026-09-24 | A Vite plugin: no ZIPs, no publishing |

Sources: npm, and WXT's own comparison (<https://wxt.dev/guide/resources/compare>).

### Browser support

From `@mdn/browser-compat-data` 8.1.14:

| API | Chrome | Edge | Firefox | Safari |
|---|---|---|---|---|
| Panel (`panels.create`) | 18 | 79 | 54 | 16 |
| `inspectedWindow.eval` | 18 | 79 | 54 | 16 |
| Sidebar in the Elements panel | 18 | 79 | 57 | **no** |
| Selected element changed | 18 | 79 | 56 | **no** |
| Content script in the page's world | 111 | 111 | 128 | 18 |

**Targets: Chrome 111, Edge 111, Firefox 128.** Safari comes later, if at all: it has no Elements sidebar, so element history would need its own element picker, and packaging needs macOS with Xcode.

## 3. The engine side (Eligius 4.8)

Two additions, both designed so a presentation on its own pays almost nothing.

1. **Registration.** `EngineFactory.createEngine` reads `window.__ELIGIUS_DEVTOOLS_HOOK__` once. When the extension put it there, the factory hands it the engine, eventbus, services and configuration, and tells it when the engine is destroyed.
2. **Trace slot.** `Action.executeOperation` (`src/action/action.ts`) calls an observer before and after each operation, and on failure. The slot is empty until the panel starts recording and is emptied when it stops.

| Situation | Extra work |
|---|---|
| Extension not installed | One property read per engine created; one "is the slot empty" check per operation |
| Installed, panel closed or not recording | The same, plus registering the engine once |
| Recording | One observer call before and after each operation, and a copy of its data |

The observer makes the copies, never the engine. No event is broadcast for tracing, because a broadcast would reach every eventbus listener.

The contract is `src/devtools-types.ts` in Eligius. Every report carries a `run` object: one execution of an action's start or end operations, with `run.caller` naming the `startAction` or `endAction` that started it. An execution that already runs when recording starts is not reported.

The agent sets `services.operationObserver` to record and clears it to stop.

## 4. Architecture

New package `packages/devtools`, in three parts:

- **Agent** (page's world, `document_start`): installs the hook, holds the recording in a bounded buffer, runs commands.
- **Bridge** (isolated content script and background): passes messages between agent and panel, per tab.
- **Panel** (Preact): draws; knows the message types only, never an engine object.

**Source links:** `eligian dev` already keeps the Eligian map of the current build (`dev-server.ts`, `CurrentBuild`). It gets an endpoint that serves the map with its `buildId`. The panel resolves action id + phase + operation index to a location, and opens it in the editor. Without a map it shows the action name and operation index.

## 5. Phases

Same process as specs 058 to 061: a phase workflow (`.claude/workflows/devtools-phase.js`, to be cloned from `routes-phase.js`), artifacts in `specs/062-devtools/phase-N-<slug>/`.

### Phase 1: engine hook

**Status: built 2026-12-26** on the Eligius branch `feat/devtools-hook`, not yet published. Benchmark with no observer, interleaved with the 4.7.1 build: within noise.

In the Eligius repository: registration and the trace slot (section 3), typed and exported from `eligius/runtime`. A benchmark compares a large `forEach` before and after, with the slot empty.

Exit: Eligius 4.8.0 published; no measurable slowdown with the slot empty.

### Phase 2: extension, live timeline and event log

`packages/devtools` with WXT; agent, bridge and panel; engine picker when a page has several engines; the timeline with scrubbing and stepping; the event log. A Chrome and a Firefox build in CI.

Exit: both views work on the tour in Chrome and Firefox, from `eligian dev` and from a plain `--bundle`.

### Phase 3: operation trace and source links

Recording on and off, *Reload and record* (operations that ran before recording started are not in the trace), operation data before and after, failed operations, the map endpoint in `eligian dev`, open in editor.

Exit: a program that loses `selectedElement` shows the operation that lost it, with its source line.

### Phase 4: element history

A sidebar in the Elements panel. Two sources combined: the `selectedElement` of each operation, and a `MutationObserver` whose `takeRecords()` is called after each operation, so a synchronous change is credited to the operation that made it. Changes made over time (`animate`, `tween`) are credited through `selectedElement`; changes by controllers, renderers and host code are listed as "outside an operation".

Exit: the success criterion of section 1.

### Phase 5: seek check and stores

The seek check, reusing the comparison rules of `eligian smoke --determinism` (`packages/cli/src/smoke/determinism.ts`); store listings for Chrome, Edge and Firefox; a page on the website.

## 6. Open questions

| # | For | Question | Proposal |
|---|---|---|---|
| Q2 | Phase 2 | Does the agent install before the page creates its engine in every target browser? | Test first: everything depends on it |
| Q3 | Phase 3 | How does the panel open the editor? | A `vscode://file/…` link; other editors as a setting |

## 7. Risks

- **Errors that disappear from the console.** A plain subscription to the engine's `error` event stops Eligius' own logging of it. The agent subscribes with `{forwardOnly: true}`, which does not.
- **Observer effect.** Copying operation data slows a recorded presentation. Copies are shallow and size-limited; DOM nodes and jQuery objects become a short description.
- **Untrusted pages.** The page can forge agent messages. The panel validates every message and draws page data as text only.
- **Late start.** A panel opened mid-presentation has no history. The UI must say so and offer *Reload and record*, not show an empty list.
- **Version spread.** A page can run any Eligius. Before 4.8 nothing registers, so the panel explains why it is empty.
