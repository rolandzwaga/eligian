# Roadmap: a video from VS Code and from Eligius DevTools (spec 066)

What the code does was read on 2026-12-30 (Eligius 4.12.0, Eligian CLI 1.15.0, DevTools 0.2.1); re-verify it before use.

## 1. Goal and non-goals

### Goal

Make a video without typing the options of `eligian render`:

- **In VS Code**, the command *Eligian: Render Video…* on an open program.
- **In Eligius DevTools**, a button *Render video* on a page of `eligian dev`, with the range chosen by looking at the page.

For both:

- The video is the one that `eligian render` makes: the same renderer, not a second one.
- DevTools still has no permissions, and still sends nothing anywhere.

### Non-goals

- Rendering a published presentation. There is no program to render from, only a bundle.
- Capturing the tab in DevTools (section 2).
- Every option of `eligian render`. The panel has the ones you choose by looking; the command keeps the rest.
- A queue of renders, or several at once.
- The renderer inside the VS Code extension. The command runs the `eligian` that the project has installed, as the MCP server does.

### Success criterion

VS Code: with `play.eligian` open in a project that has `eligian` installed, the command asks for the timeline (if there are several), the part, the size and the file, and makes the video.

DevTools: with `eligian dev` on `examples/race/play.eligian`, choose seconds 2 to 5 in the panel and render. The video has the same frames as `eligian render play.eligian --from 2 --to 5`, the page you look at does not reload meanwhile, and the panel shows the progress to the end, also after you reload the page yourself. It works in Chrome and in Firefox.

## 2. Why the dev server renders for DevTools

| Way | Why not |
|---|---|
| `tabs.captureVisibleTab` | Chrome allows two calls per second: 15 minutes for a minute at 30 fps |
| `chrome.debugger` | Could give the same frames, but it is one of the heaviest permissions, Chrome shows a bar while it is used, and Firefox does not have it |
| `tabCapture` | Real time, so a busy computer drops frames; the size of the window; not in Firefox |
| **The dev server runs `renderVideo`** | **Chosen.** Only for programs you have the source of |

The first three are from memory of the browser APIs, not tried.

## 3. Where it stands

### What is there

- `renderVideo(entry, options)` (`packages/cli/src/render/render.ts`) has what a server needs: `onProgress`, `onWarning`, an `AbortSignal`, and errors for the user (`isForUser`). It builds a bundle of its own from the source, so a rebuild of `eligian dev` does not touch a render that runs.
- `chooseTimeline`, `whyNotRendered` and `frameRange` (`render-options.ts`) say what can be rendered, and why not.
- The agent of DevTools runs in the page, so it can fetch from the dev server. It does that for the source locations (`GET /__eligian/sources`), and the panel asks it with `inspectedWindow.eval`.
- The VS Code extension already finds the project's `eligian`, its version and its `bin/cli.js`, and knows the command that installs it (`packages/extension/src/extension/mcp/install-state.ts`). It also knows the playhead of the preview (`preview/playhead-events.ts`). `eligian render` is in the CLI since 1.10.0.
- The dev server already checks the host name and the origin of what the page posts.

### What is in the way

- **G1. A video next to the program reloads the page.** `eligian dev` watches the whole directory of the program and skips only `node_modules`, `.git`, `.eligian`, `*.bundle` and the temporary files of editors. Tried with a file that grows as the renderer's does (`main.mp4.123.part`): five rebuilds and five reloads in two seconds, and one more for the rename to `main.mp4`. So `eligian render` in a terminal beside `eligian dev` has this problem today.
- **G2.** The dev server cannot start, follow or stop a render.
- **G3.** The panel has no way to choose a range.

## 4. Decisions

| # | Question | Decision | Status |
|---|---|---|---|
| D1 | Who renders? | The dev server, with `renderVideo` | User, 2026-12-30 |
| D2 | Which pages? | Those of `eligian dev`; elsewhere there is no button | User, 2026-12-30 |
| D3 | In the server's process, or a child? | **In the process**: progress and stopping need no parsing of text, and on Windows a killed child does not clean up its browser and files | Proposed |
| D4 | Where does the video go? | **Where the user says** (user, 2026-12-30), as in VS Code. A page of the browser gets no path of a folder, so the server renders to `.eligian/videos/`, which is not watched and ignores itself in git, and *Save video…* in the panel downloads it from there. Whether the browser then asks for a place is one of its own settings, so try `showSaveFilePicker` in the panel first; Firefox does not have it | Proposed: the way it works |
| D5 | What may the page choose? | Timeline, start, end, size, fps, language, sound, controls. **Never** a file name, a browser or a selector: a page that could name the browser could start any program | Proposed |
| D6 | One at a time? | Yes. A second request gets the state of the first | Proposed |
| D7 | Who keeps the state? | The server. The page can reload during a render, so the panel asks again and finds it | Proposed |
| D8 | Which source? | As it is at the start. The panel says when the render began; changes after that are not in it | Proposed |
| D9 | In VS Code: how does it run? | As a task: its terminal has the progress, Ctrl+C and the messages, and shows the command | Built |
| D10 | In VS Code: where does the video go? | Where you say, in a save dialog that starts beside the program. It asks before it replaces a file, and then `--force` goes with the command | User, 2026-12-30 |

## 5. Phases

### Phase 1: a video beside `eligian dev` (G1)

**Status: built 2026-12-30.** The renderer and the watcher share the name of the partial file (`render/partial-file.ts`). A video that was not made by `eligian render` still causes a rebuild, as before. Tried with a real render beside a running server: no rebuild.

A fix of its own, worth releasing without the rest.

1. The renderer's temporary file (`*.mp4.<pid>.part`) never causes a rebuild.
2. A finished video causes one only when the program uses it. In `examples/race`, `race.mp4` is the default output of `race.eligian` and the video that `film.eligian` plays, so leaving out every `.mp4` would be wrong: `eligian dev` has to notice a new version of a video that the presentation plays.

Exit: a spec writes such files beside a running dev server and sees no rebuild, and sees one when a video of the program changes. A real `eligian render` beside `eligian dev` reloads nothing.

### Phase 2: the command in VS Code

**Status: built 2026-12-30**, not yet tried in VS Code itself. It became a task and not a line typed in a terminal (D9): a task starts the program without a shell, so there is nothing to quote, and its terminal stays open with the messages. It uses the setting `eligian.mcp.command` for where `node` is. LANGUAGE_SPEC did not need a change.

It needs nothing of the later phases, and no store has to review it.

1. *Eligian: Render Video…* in the command palette and the menu of an `.eligian` file; not for a library.
2. It asks what it cannot know: the timeline when there are several, the whole of it or from the playhead of the preview, the size, and the file. Everything else keeps the default of the command.
3. A program with unsaved changes is saved first, as the command reads the file.
4. No `eligian` in the folder, or one older than 1.10: say so, with the button *Install* that the MCP registration has. Not in an untrusted workspace: it runs code of the project.
5. The README of the extension, CHANGELOG, LANGUAGE_SPEC 12.6. Extension: a minor version.

Exit: specs of the questions and of the command line they give, also with spaces and quotes in the path, in PowerShell and in a POSIX shell. Tried by hand in VS Code on Windows.

### Phase 3: the dev server renders (G2)

1. `GET /__eligian/render`: the state (`idle`, `running` with frames done and in total, `done` with the length, the size and the place, `failed` with the message, `stopped`), the warnings, and what can be chosen: the languages, and per timeline why it cannot be rendered, if so.
2. `POST /__eligian/render` starts, `DELETE` stops. Only for the page itself: the host name and the origin are checked as for `/__eligian/inspect/answer`. The body is checked field by field with the parsers of `render-options.ts`, and an unknown field is refused (D5).
3. `GET /__eligian/render/video` gives the last video, with ranges, so that a tab can play it.
4. While the build of the program is broken, starting is refused with that reason.
5. Ctrl+C on `eligian dev` stops the render first and leaves no browser and no half file.
6. The terminal of `eligian dev` says when a render starts, ends or fails.

Exit: specs of the endpoint with a stand-in for `renderVideo` (each state, a second start, a stop, a foreign origin, another host name, an unknown field, a broken build), and one with a real browser beside `render-video.spec.ts`: the frames are those of the command.

### Phase 4: the panel (G3)

1. Two requests of the agent, `render-status` and `render-command`, with parsers in `protocol.ts` like the others: the page is not trusted. An older `eligian dev` answers 404, and then there is no button.
2. **Render video** in the toolbar opens a view with: the timeline (the one you are on), from and to with a button *Playhead* for each, the size (1920x1080, 1280x720, 1080x1920, 1080x1080), 30 or 60 fps, the language, sound, and player controls.
3. While it runs: a progress bar, the time left, *Stop*. You can go on working in the other tabs; the button shows that a render runs.
4. When it is done: the length, the size, *Save video…* and *Open video* in a new tab. A failure shows the renderer's message, such as that there is no Chrome or Edge.
5. A timeline that cannot be rendered says why, in the renderer's words.
6. Usable with the keyboard and a screen reader: labels, and the end of a render in a live region.

Exit: specs of the panel on `TestPage`, and the success criterion tried by hand in Chrome and in Firefox, as jsdom shows neither layout nor the real `inspectedWindow`.

### Phase 5: documentation and release of DevTools

1. CLI README, `packages/devtools/README.md` (also the page on the website), the docs chunk `render-video`, CHANGELOG, `AGENTS.md`.
2. The store texts (`listing.md`, `amo.json`) and the notes for reviewers: the button asks the dev server on the same computer, and nothing leaves it. `PRIVACY.md`: check that every sentence is still true.
3. **Release the CLI first, then DevTools.** The stores review for hours to weeks, and without the new CLI there is nothing to press. Versions: a minor one for both.

### Later, if wanted

- Choosing the range by dragging on the timeline in the panel. The two *Playhead* buttons do the same with less, so see first whether they are enough.

## 6. Open questions

- **Q1, answered (user, 2026-12-30):** the user chooses where the video goes (D4, D10).
- **Q2 (phase 3):** how many videos to keep in `.eligian/videos/`? Proposed: the last one of a program, as you save the ones you want.

## 7. Risks

- **A render slows down the page you look at.** Both run on the same computer, and the renderer uses a browser of its own. Measure in phase 3 with `examples/canvas-globe`.
- **A start late in the timeline is not quick.** The renderer plays everything before it, only without pictures. The progress counts the frames of the video alone, so the panel would stand at 0% meanwhile: it has to say that it is getting there.
- **`eligian dev` runs for hours**, `eligian render` for minutes. What a render leaves in memory now adds up: render twenty times in a row in a check of phase 3.
- **The agent is also in the CLI** (`eligian_inspect`): a page of `eligian dev` without the extension runs the CLI's copy, and with it the extension's. So the new requests must be harmless when only one side knows them.
- **`renderVideo` writes nothing to the terminal, but its libraries may.** Check that the log of `eligian dev` stays readable.

## 8. Size

Phases 1, 2 and 5 are small; 3 and 4 are each about as large as one phase of spec 062. After phase 2 you can stop and see whether the button in DevTools is still wanted. No agents or workflows are needed for it.
