# Roadmap: a playground on the website (spec 068)

What the code does was read and tried on 2026-12-31 (Eligius 4.14.0, CLI 1.17.0, extension 1.13.0); re-verify it before use.

## 1. Goal and non-goals

### Goal

Try Eligian without installing anything: open eligian.dev, change a line, and see the presentation change beside it. With the errors, completion and hover of VS Code, on a computer and on a phone, and a link that shares what you made.

### Non-goals

- An online version of VS Code: no accounts, no projects on a server, no working together in one program.
- Anything on a server of ours. The site stays static files on GitHub Pages.
- Replacing the editor and the CLI. The playground is the way in; for real work you take your files along.
- Rendering a video, bundling, the speaker view and `eligian present`.
- Uploading media in the first version.

### Success criterion

On a phone, someone who has never seen Eligian opens the quiz from the website, changes a question, sees it in the presentation, makes a mistake and reads what is wrong, and sends a link. Who opens that link sees the changed quiz.

## 2. What the trial showed

A throwaway trial, not in the repository: the real source, bundled for a browser with esbuild, in Chromium.

| Question | Answer |
|---|---|
| Does the compiler run in a browser? | Yes, **without a change of its source**. An in-memory file system took the place of `node:fs`, and small stand-ins that of `node:path`, `node:url` and `node:crypto` |
| Is the output right? | For all 16 programs of `examples/` that compile, the config is **the same as the CLI's** (apart from the random ids). The 17th is an import cycle on purpose, and is refused with its message |
| Is it fast? | 5 to 25 ms for a program; 290 ms for the tour (70 KB) |
| Does the language server run in a web worker? | Yes, `packages/extension/src/language/main.ts` **as it is**: errors, class checks, 106 completions in 9 ms, hover. Ready 0.2 s after the worker starts, on this machine and from `localhost` |
| Does it play? | Yes. Three examples play with Eligius in an `<iframe sandbox="allow-scripts">`, which cannot reach the page around it |

| Download, compressed with gzip | Size |
|---|---|
| Language server with the compiler | 727 KB |
| Eligius with jQuery and lottie-web | 208 KB |
| CodeMirror 6 with completion, errors, HTML and CSS | 197 KB |
| esbuild for host modules (`esbuild-wasm`), only if needed | 3.8 MB |

| All text files of an example in a link | Characters |
|---|---|
| `slide-deck` | 2,700 |
| `quiz`, with its controls | 5,300 |
| `canvas-globe` | 8,500 |
| `race`, everything | 12,500 |

**Not tried:** Firefox, Safari, a real phone, a slow connection, and typing on a touch keyboard.

## 3. What is in the way

- **G1.** Nothing builds the language server for a browser, and nothing stops a change that breaks it there. Node's file functions are used in some twenty source files.
- **G2.** The extension does work that the server only asks for: it reads the stylesheets and layouts (`cssImportsDiscovered`, `htmlImportsDiscovered`) and sends them back. The playground has to do that part.
- **G3.** The code that prepares and plays a config is part of the VS Code preview (`media/preview.ts`, `CompilationService.ts`, `MediaResolver.ts`), mixed with the API of VS Code.
- **G4.** Host modules (`extensions "./host.ts"`) need a bundler. Four examples have one: the globe, the tour, GSAP and `race/keys`.

## 4. Decisions

| # | Question | Decision | Status |
|---|---|---|---|
| D1 | Which compiler? | The real one, in the browser. Not a server, not a second version | Proposed, tried |
| D2 | How does it read files? | The build replaces Node's modules by stand-ins on an in-memory file system. The source keeps `node:fs`: a layer through twenty files would change everything and give nothing extra | Proposed, tried |
| D3 | Which language support? | The language server of the extension, in a worker, over the language server protocol. So the playground gets every improvement of VS Code by itself | Proposed, tried |
| D4 | Which editor? | **CodeMirror 6, everywhere.** Monaco is the editor of VS Code, but its documentation says that it does not support mobile browsers, and it is 1.2 MB compressed as it comes, against 0.2 MB (both measured, Monaco 0.58) | User, 2026-12-31 |
| D5 | Where does the presentation run? | In a sandboxed frame without `allow-same-origin`: a link can hold anybody's code | Proposed, tried |
| D6 | What does a link hold? | The files themselves, compressed, after the `#`. A browser does not send that part to a server, so nobody but the receiver gets it, and there is nothing to store or to clean up | Proposed |
| D7 | Is your work kept? | Yes, in the browser, per example, with *Start again* | Proposed |
| D8 | Host modules? | Since phase 4, with a small converter and without packages from npm | Built |

## 5. Phases

### Phase 1: the language server in a browser (G1)

**Status: built on 2026-12-31.** The private package `packages/playground`: `dist/worker.js` is 682 KB compressed, with a limit of 800 KB in its test. The guard comes earlier than planned: a use of Node without a stand-in already fails the build. All programs of `examples/` compile to the config of the CLI, also the four with a host module (the config only names the module; playing it is phase 4). The import cycle is refused with its message. The one change of the source outside the package: a default import of `node:fs/promises` became a namespace, which the build can check.

1. A build of the language server for a worker, with the stand-ins of D2. Not a package on npm; the website is its only user.
2. A real implementation of what the trial faked: the hash of `node:crypto`, and listing a directory.
3. A test in Chromium: every example compiles to the config of the CLI, and errors, completion and hover answer. It runs in CI when the language or the website changes, so a new use of a Node function fails there, and not on the website.
4. A limit for the size of the download, checked in the same test.

Exit: the comparison of section 2 as a test in CI, for every example without a host module.

### Phase 2: the page (G2, G3)

**Status: built on 2026-12-31**, after a trial of a first version on the user's phone, where typing, the colours and the errors worked well. The nine examples without a host module or a second program open in it. What the preview and the playground share is in `packages/extension/media/` (playhead, pickers, engine queue), which both import. D7 (your work is kept, with *Start again*) is in it too. The frame has no address of its own (`srcdoc`), so nobody can load it outside the sandbox; it also has `allow-forms`, or a form in a program does nothing. Not tried: Firefox and Safari on a computer.

1. `/play/`: the files as tabs, the editor, the presentation beside it, the errors under it. Changes show while you type; a program with errors keeps the last version that worked, as the preview does.
2. Completion, hover, the parameters while typing, and the formatter, in the editor.
3. The controls of the preview: play, the timeline, the time, the language. What the preview and the playground both need moves to one place.
4. The playhead stays where it was after a change.
5. It starts with a small program that plays at once, not with an empty page.
6. *Open in the playground* at every example on the website that can run there. The media of an example come from the website by address.
7. Messages of a presentation that fails while it plays, at their line, as in the preview.
8. Accessible: with the keyboard (also out of the editor), with a screen reader, and with reduced motion. `eligian a11y` cannot check this page, so axe-core runs on it in its test.

Exit: a test in a browser changes an example, sees the change, breaks it, reads the error, and repairs it. Tried by hand in Chrome, Firefox and Safari.

### Phase 3: on a phone, and sharing (the success criterion)

**Status: built on 2026-12-31**. The user tried it on a phone the same day, and it works. The two buttons are *Code* and *Result*, because *Play* is already the button under the presentation; the presentation pauses while the code is shown. *Share* gives a warning above 8,000 characters. The starter gives a link of about 1,000 and the examples of 2,800 to 8,100, because their stylesheets go along. Media are not in a link, only their names: they come from the website.

1. On a narrow screen: one view at a time, *Code* or *Play*, with the number of errors on the button.
2. A row of keys for what is far away on a touch keyboard: `[`, `]`, `{`, `}`, `"`, `#`, `@`, `..`.
3. *Share* copies a link, or opens the share menu of the phone. Above some length it says that some apps cut off long links, and offers the download.
4. A link is somebody else's work: the page says that before it plays, and plays after a click.
5. *Download*: the files as a zip, with a `package.json` as `eligian init` makes it and the three commands to go on.

Exit: the success criterion, by the user, on a phone.

### Phase 4: more examples (G4), if wanted

**Status: built on 2026-12-31**. All thirteen examples open in it.

- Host modules: a small converter (Sucrase, MIT, 55 KB compressed) instead of `esbuild-wasm` (3.8 MB). It has no packages from npm except the three that are in the frame anyway, `eligius`, `jquery` and `lottie-web`, and GSAP. A mistake in a module is in the list of problems, with its line.
- `live-quiz`: two frames, and the page passes their messages on. `Project.second` is the second program; a link can have one too.
- Pictures: made smaller when they are large, kept in the browser, and in the download. They are not in a link: one photo is already far longer than what apps accept. A photo is drawn again, which leaves out the place where it was taken.
- GSAP, for the example Cards: loaded from jsDelivr, and only when a program uses it. The user decided this on 2027-01-01. The licence forbids it in tools that make animations *without code* and compete with Webflow's; the playground is for writing code.

1. Host modules in TypeScript and JavaScript. Weigh `esbuild-wasm` (3.8 MB, loaded only then) against a small converter that only removes types and joins the files.
2. **GSAP is not copied** into the website's files (its licence), as everywhere in this repository. Whether loading it from its own CDN is allowed and wanted is a question for then.
3. `live-quiz`: two presentations side by side that hear each other, with the relay of `eligian dev`.
4. Adding your own pictures.

### Later, if wanted

- The playground in a page of someone else, such as a blog or a course.
- The blocks of code in the specification as small playgrounds.
- Writing with an AI model in the playground: costs and keys need decisions of their own.

## 6. Open questions

- **Q1 (answered):** `/play/`, with a button *Try it* at the top of the landing page.
- **Q2 (answered):** a short one made for it, of about twenty lines and one stylesheet, with something to change on the first lines.
- **Q3 (phase 3):** are links enough, or does anyone want short ones? Short links need storage on a server, so: proposed to wait until somebody asks.
- **Q4:** do you want to know how often it is used? The website has no statistics now, as far as the source shows. Proposed: no, and ask people.

## 7. Risks

- **Somebody else's code.** A shared program can put any script in its frame. The frame has an origin of its own, so it cannot read the page or your saved work, cannot open windows and cannot leave the page. It can still draw a false login form inside itself and send what is typed there: hence the notice and the click of phase 3. The page of the frame has to **refuse to run outside such a sandbox**, or another website could load it without one and run scripts as eligian.dev.
- **Download.** About 1.1 MB compressed, before the first change on a slow phone. The presentation can play first and the language support can follow. Only on `/play/`; the other pages get nothing heavier.
- **An editor on a phone is never as good as on a computer.** Try the editor on the user's phone at the start of phase 2, before the rest is built around it.
- **The website build gets slower** and depends on more. The build stops at a failure, as now, so the live site stays as it was.
- **Two previews that grow apart.** Hence one place for what both need, in phase 2.

## 8. Size

Phase 1 is small: the trial has most of it. Phase 2 is the largest by far. Phase 3 is medium, and depends on what a real phone shows. Phases 1 to 3 need no release of the CLI, the extension or Eligius: they go live with the website.
