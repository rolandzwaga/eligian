# Roadmap: Eligius DevTools, a browser extension (spec 062)

Line references are from 2026-12-26 (Eligius 4.7.1, Eligian CLI 1.6.1); re-verify them before use.

## 1. Goal and non-goals

### Goal

A browser extension that adds an **Eligius** panel to the browser's developer tools. It works on any page that runs Eligius 4.8 or later, and links to `.eligian` source when the page comes from `eligian dev`.

In order of value:

1. **Element history**: for the element selected in the browser's own Elements panel, every operation that touched it, in order.
2. **Live timeline**: playhead, running actions, routes and (from phase 3) marks; scrub, and step to the next action boundary.
3. **Operation trace**: the operation data before and after each operation.
4. **Event log**: eventbus traffic, filterable by name and topic.
5. **Seek check**: the DOM after normal play compared with the DOM after a seek to the same position.
6. **The same for coding agents**, through the MCP server (phase 5).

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
| D4 | Extension framework | **WXT** (0.21.5, pinned) | See below |
| D5 | Manifest | **V3 in every browser**; WXT defaults to V2 for Firefox and Safari, so set it | One permission model, and `world: "MAIN"` content scripts everywhere |
| D6 | Site access | **`localhost` only** (user, 2026-12-26); on another site the button *Reload with DevTools* puts the agent in the page for that one load (`inspectedWindow.reload({ injectedScript })`) | Access to all sites gives a broad install warning and a stricter store review; the reload needs no permission at all |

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

**Targets: Chrome 111, Edge 111, Firefox 142** (128 has the APIs; Mozilla asks for the data collection key, which 142 knows on every platform; the oldest supported ESR is 153). Safari comes later, if at all: it has no Elements sidebar, so element history would need its own element picker, and packaging needs macOS with Xcode.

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

Package `packages/devtools`, in two parts:

- **Agent** (page's world, `document_start`): installs the hook, holds the events and the recorded operations in bounded buffers, runs commands. It listens only while a panel asks: every question renews a lease of 5 s.
- **Panel** (Preact): draws; knows the message types only, never an engine object. It asks the agent ten times a second with `inspectedWindow.eval` and gets JSON text back.

The bridge of the first plan (an isolated content script and a background worker) is not needed: `eval` reaches the page's world in Chrome and Firefox, also on a page with a strict Content Security Policy, and takes 1 to 2 ms. It reaches the top frame only, so a presentation in an `<iframe>` must be opened in a tab of its own.

**Source links:** `eligian dev` serves the source places of a build at `/__eligian/sources?build=<id>` (`packages/cli/src/dev/source-index.ts`): a compact form of the Eligian map with absolute paths, for the page's own origin only. The agent fetches it, and the panel resolves action id + phase + operation index to a place. Without it the panel shows the action name and operation index.

## 5. Phases

Phases 1 and 2 were built directly from this roadmap, without the phase workflow of specs 058 to 061 and so without a `phase-N` directory.

### Phase 1: engine hook

**Status: done 2026-12-26**, published in Eligius 4.8.0. Benchmark with no observer, interleaved with the 4.7.1 build: within noise.

In the Eligius repository: registration and the trace slot (section 3), typed and exported from `eligius/runtime`. A benchmark compares a large `forEach` before and after, with the slot empty.

Exit: Eligius 4.8.0 published; no measurable slowdown with the slot empty.

### Phase 2: extension, live timeline and event log

**Status: built 2026-12-26.** The exit scenario (jump to a route, step, scrub, play, pause, read the events) passes in Chrome 159 and Firefox 162 on the tour: from `eligian dev`, from a plain bundle, from a bundle under a strict Content Security Policy, and on a site that is not `localhost`. It was driven by a throwaway script; CI builds both versions and tests the agent and the panel in jsdom. Not tried: Edge, and the oldest supported versions (Chrome 111, Firefox 142).

`packages/devtools` with WXT; agent and panel; engine picker when a page has several engines; the timeline with scrubbing and stepping; the event log. A Chrome and a Firefox build in CI.

Exit: both views work on the tour in Chrome and Firefox, from `eligian dev` and from a plain `--bundle`.

### Phase 3: operation trace and source links

**Status: built 2026-12-26.** The exit scenario passes in Chrome 159 and Firefox 162 under `eligian dev`: a program that `eligian check` accepts loses its selected element at runtime, and the failed `addClass` in a library leads to the `clearOperationData` in the program, both with a link to their line. The editor link is handed to the system in both browsers (Firefox asks first). A called action works on a copy of the operation data, so only the own run and the runs that called it are searched.

Recording on and off, *Reload and record* (operations that ran before recording started are not in the trace), operation data before and after, failed operations, the map endpoint in `eligian dev`, open in editor. The marks in the timeline as well: they are not in the compiled configuration, only in the map.

Exit: a program that loses `selectedElement` shows the operation that lost it, with its source line.

### Phase 4: element history

**Status: built 2026-12-26.** The exit scenario passes in Chrome 159 and Firefox 162, on the tour under `eligian dev` (with source links) and as a published bundle on another host name (without). An operation in a called action also names the call in the timeline: the line of a shared helper alone does not say which event used it. In Chrome, all 146 style changes of an `animate` went to it while a `setStyle` ran beside it.

The credit rules: a change during the call of an operation is its work. A later change goes to an operation that had the element selected and still runs; to the last `tween` on the element (attributes other than `class`); or to a `runChoreography` on it or around it. A host operation that leaves something running (`playFlip` in `examples/gsap-animations`) gets only what it changed during the call; the rest is "outside an operation".

A sidebar in the Elements panel. Two sources combined: the `selectedElement` of each operation, and a `MutationObserver` whose `takeRecords()` is called after each operation, so a synchronous change is credited to the operation that made it. Changes made over time (`animate`, `tween`) are credited through `selectedElement`; changes by controllers, renderers and host code are listed as "outside an operation".

Exit: the success criterion of section 1.

### Phase 5: the same for coding agents

**Status: built 2026-12-26**, CLI 1.9.0. Both routes find the cause of a lost selected element, with its line, on a program that `eligian check` accepts: the MCP tools were called by a script, over stdio, in Chrome 159 and Firefox 162, in Chrome also with the extension installed. Not tried: a real coding agent that has to choose the tools itself.

What differs from the plan below: the recorder and the agent stayed in `packages/devtools/src/agent/`, and the CLI bundles them from there (`@eligian/devtools/agent`). The secret is not in the project but in Eligian's state directory, so it cannot be committed, and a project cannot bring one along. In a hidden page a playing timeline stands still; the tool says so.

Two routes for the MCP server (`eligian mcp`, spec 058), in this order (user, 2026-12-26):

1. **A trace in `eligian_smoke`.** Its child process plays the program on the real engine in jsdom; the recorder of the agent watches that engine. The tool answers which operations ran at a position, with their data and source lines, what took the selected element away, and the history of an element. No browser, and repeatable.
2. **`eligian_inspect`: the presentation that is open in the browser.** `eligian dev` puts the agent in its own pages and passes requests between the page and the MCP server, so the extension is not needed. State, events, operations and element history; play, seek and step. Only with `eligian dev` running and the page open.

Conditions for the second route: the commands need a secret that only local tools can read (another site must not control the page), and what comes from the page reaches the coding agent as data, never as instructions. The recorder and the agent move to a place that the CLI and the extension share.

Exit: a coding agent finds the cause of the lost `selectedElement` of phase 3 by each of the two routes, without a person looking at the browser.

### Phase 6: seek check

**Status: built 2026-12-26**, DevTools 0.2.0. On a program that leaves a class and a text behind, the panel finds the same causes as `eligian smoke --determinism` in Chrome 159 and Firefox 162, and names the operation of each. The presentations of `examples/` have no differences in Chrome, in 2 to 6 seconds each, also those on video, audio and scrolling. It also works on a published bundle on another host name, and in a background tab.

The rules are in `packages/devtools/src/agent/dom-state.ts`, and the CLI imports them from there. In the browser:

- **One page load per path**: play (every start and end in order), jump from the start, jump back from the end, and one per route. The agent takes the engine before it starts, and the panel compares.
- **CSS transitions are brought to their end** before a state counts, and running operations get time to end. What never comes to rest is named, not compared.
- **The operation behind a difference** comes from the element history of that page load.
- **Left out, unlike in the CLI**: what follows from another difference (the hidden children of a hidden element, the text of what is around a text), and the style of an element that is hidden on every path.

Exit: a program that is not the same after a jump shows what differs and the operation behind it.

### Phase 7: in the stores, published by a GitHub action

**Status: built 2026-12-26; the exit waits for the user's accounts and first submissions** (`packages/devtools/store/SETUP.md`). There are the icons, the texts and screenshots, the source archive, the page https://eligian.dev/devtools/ with the privacy statement, and the workflow. The archive gives the same files as the build, byte for byte. With wrong credentials each of the three stores refuses, and the step fails. Not tried, for want of accounts: a submission, and Chrome's login without a stored key. **Edge is out of the workflow for now** (user, 2026-12-26): its registration fails in Partner Center; `SETUP.md` says how to put it back. The exit then counts for Chrome and Firefox.

Two things differ from the plan below. **Edge has a script of its own** (`packages/devtools/scripts/publish-edge.ts`): `wxt submit` 6.2 never asks Edge whether the submission was accepted, so `InProgressSubmission` would pass for a success, and its dry run does not look at the key. **The source archive** is seven paths (150 kB before the pictures), not the whole repository.

Store listings for Chrome, Edge and Firefox, a page on the website, and `.github/workflows/publish-devtools.yml` for every version after the first (user, 2026-12-26). It does not need phases 5 and 6.

**What the stores ask** (read 2026-12-26; sources below)

| | Chrome Web Store | Edge Add-ons | Firefox (AMO) |
|---|---|---|---|
| First version | By hand: the API cannot make an item | By hand: the API cannot make a product | The API can make an add-on, but `wxt submit` cannot; by hand |
| Account | One-time fee, 2-step verification | Free | Mozilla account |
| Login of the action | API v2 with a service account, linked once in the dashboard. A short-lived token is enough, so **no stored secret** (below) | `ApiKey` + client id (API v1.1). The key expires; Partner Center shows the date and makes the new one | Key + secret (JWT) |
| Upload | Chrome ZIP | The same ZIP | Firefox ZIP **and the sources** |
| Listing | 128×128 icon, 1 to 5 screenshots (1280×800 or 640×400), description, single purpose, a reason per permission, data use | Logo (300×300 advised), description of 250 to 10,000 characters, privacy page, notes for certification | Name, summary, category, license |
| Listing by API | No | No | Yes, from a metadata file |
| Review | Mostly a few days, up to a few weeks; longer for a new developer or extension | Up to seven business days | Up to 24 hours, longer when a person reviews it, also afterwards |
| Version sent during a review | `cancelSubmission` withdraws the one in review | Fails with `InProgressSubmission` | Not documented |
| Version number | Higher each time | Higher each time | Unique, and higher than every signed version |

**The tool: `wxt submit`.** It is `publish-browser-extension` 6.2 and comes with the WXT that is already installed. It covers the three stores, has `--dry-run` (checks the logins, uploads nothing), and takes a token for Chrome (`--chrome-service-account-access-token`, API v2). No separate actions, so no third-party code beyond the lock file gets a secret, except Google's login action.

**Chrome without a stored key.** `google-github-actions/auth` exchanges GitHub's OIDC token for an access token of the service account (`token_format: access_token`, `access_token_scopes: https://www.googleapis.com/auth/chromewebstore`). Google documents each half, not the combination with the Chrome Web Store: **try this first**. If it does not work, the service account's key becomes a secret. Edge and Firefox document no such login.

**The workflow**, like `publish.yml`: `workflow_dispatch` on `main`, actions pinned to a commit, the version from `packages/devtools/package.json`.

1. *Build*: install, build, test, make the ZIPs, rebuild the Firefox extension from the source archive in an empty folder and compare. Uploads the ZIPs as artifacts.
2. *Chrome*, *Edge*, *Firefox*: a job each, so one store that refuses does not stop the others and can be run again alone. Each only gets its own secrets, from a GitHub environment that only `main` can use. Inputs: which stores, and *dry run*.
3. *Release*: the tag `devtools-v<version>` and a GitHub release with the ZIPs. "Submitted" is not "in the store": the release notes say so.

**To do before the first version**

- **Icons.** The manifest had none; the stores and the browsers need 16, 32, 48 and 128 pixels.
- **A source archive that Mozilla can build.** The one of `wxt zip` has only `packages/devtools`: no lock file, and a README with commands for the whole repository. Mozilla wants the lock file, the versions of the tools and one command that gives the same files. `git archive` of the repository (10 MB, the limit is 200 MB) with a `SOURCE_CODE_REVIEW.md` does it.
- **A privacy statement**: it collects nothing. The reasons for the content script on `localhost` and for its world, `MAIN`.
- **By hand** (user): the three accounts, the first submission in each, the Google Cloud project with the service account, the secrets, the GitHub environment.

Exit: the extension can be installed from the three stores, and a second version reached each of them by the action.

Sources: Chrome [API](https://developer.chrome.com/docs/webstore/using-api), [service accounts](https://developer.chrome.com/docs/webstore/service-accounts), [update](https://developer.chrome.com/docs/webstore/update), [review](https://developer.chrome.com/docs/webstore/review-process), [listing](https://developer.chrome.com/docs/webstore/cws-dashboard-listing), [2-step verification](https://developer.chrome.com/docs/webstore/program-policies/two-step-verification); Edge [API](https://learn.microsoft.com/en-us/microsoft-edge/extensions/update/api/using-addons-api), [errors](https://learn.microsoft.com/en-us/microsoft-edge/extensions/update/api/addons-api-reference), [publish](https://learn.microsoft.com/en-us/microsoft-edge/extensions/publish/publish-extension), [account](https://learn.microsoft.com/en-us/microsoft-edge/extensions/publish/create-dev-account); Firefox [API](https://mozilla.github.io/addons-server/topics/api/addons.html), [login](https://mozilla.github.io/addons-server/topics/api/auth.html), [sources](https://extensionworkshop.com/documentation/publish/source-code-submission/), [signing](https://extensionworkshop.com/documentation/publish/signing-and-distribution-overview/); [`wxt submit`](https://wxt.dev/guide/essentials/publishing.html), its [options](https://github.com/aklinker1/publish-browser-extension/blob/main/docs/config-reference.md), [`google-github-actions/auth`](https://github.com/google-github-actions/auth).

## 6. Open questions

- **Q4** (phase 7): under which accounts and publisher name does it go into the stores?
- **Q5** (phase 7): how long an Edge API key is valid. Microsoft's pages only say that Partner Center shows the date.

Answered: Q3, by a `vscode://file/…` link, with VS Code Insiders, VSCodium, Cursor and Windsurf (the same kind of link) as a setting. Q2, the agent is in the page before the engine is created, in Chrome 159 and Firefox 162, both by content script and by *Reload with DevTools*.

## 7. Risks

- **Errors that disappear from the console.** A plain subscription to the engine's `error` event stops Eligius' own logging of it. The agent subscribes with `{forwardOnly: true}`, which does not.
- **Observer effect.** Copying operation data slows a recorded presentation. Copies are shallow and size-limited; DOM nodes and jQuery objects become a short description.
- **Untrusted pages.** The page can forge agent messages. The panel validates every message and draws page data as text only.
- **Late start.** A panel opened mid-presentation has no history. The UI must say so and offer *Reload and record*, not show an empty list.
- **Version spread.** A page can run any Eligius. Before 4.8 nothing registers, so the panel explains why it is empty.
