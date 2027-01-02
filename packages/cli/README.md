# eligian

**Eligian CLI** - Command-line compiler for the Eligian DSL.

Compile `.eligian` files to Eligius JSON configuration from the command line.

## Installation

```bash
npm install -g eligian        # the `eligian` command
npx eligian init my-talk      # or without installing
```

Requires Node.js 22.12 or later. A project can also add it as a dev dependency (`npm install -D eligian`); `eligian init` writes a `package.json` that does.

## Usage

### Start a Project (`eligian init`)

```bash
eligian init my-talk                      # blank starter in ./my-talk
eligian init my-talk --template chapters  # a hub with two chapters
eligian init . --template library --title "Product Tour"
eligian init my-talk --client claude --client cursor   # agent files for two clients
```

Writes a presentation that checks without errors (`main.eligian`), its `layout.html`,
`styles.css` and `locales.json` (with a two-language `languages` block), a `package.json` with
`check`, `build` and `fmt` scripts, a README, and the agent files (below). Templates:

| Template | What it shows |
|---|---|
| `blank` (default) | one timeline, timed events, play / pause buttons |
| `chapters` | a hub and two chapters: `on enter` / `on leave`, `navigate`, `on key`, labels |
| `video` | a timeline driven by a video, with a caption file per language and a button for them. No video is written: until you add `media/intro.mp4`, `eligian check` reports one warning, `media-file-missing` |
| `library` | reusable actions in `lib/effects.eligian`, imported by the presentation |

Existing files are never overwritten unless you pass `--force`; the title defaults to the
directory name (`my-talk` → "My Talk"). VS Code: *Eligian: New Presentation…* writes the same
starters.

**Agent files.** For each `--client <claude|cursor|vscode|codex>` (repeatable, default
`claude`), `init` also writes that client's entry for the MCP server (`eligian mcp`, below) and
the instructions block, the files listed under *Set up agents*. The entry runs
`node <project>/node_modules/eligian/bin/cli.js mcp`, so run `npm install` before the agent
starts it. An agent file that exists already is merged, not overwritten, as by
`eligian agents setup`. `--no-agents` writes none.

### Basic Compilation

Compile a single `.eligian` file:

```bash
eligian input.eligian
```

This generates `input.json` in the same directory.

### Specify Output File

```bash
eligian input.eligian -o output.json
```

When the program imports shaders (`import globeFrag from "./globe.frag"`), their text goes into
a sidecar next to the output file, `<out>.templates.json` (here `output.templates.json`), never
into the config: register it as the importer's templates (`--bundle` and `eligian dev` do that
for you). With `-o -` nothing is written: stderr notes how many shader templates were left out.

### Output to Stdout

```bash
eligian input.eligian -o -
```

### Syntax Check Only

Check syntax without generating output:

```bash
eligian input.eligian --check
```

### Standalone Bundle (`--bundle`)

```bash
eligian presentation.eligian --bundle                            # writes presentation.bundle/
eligian presentation.eligian --bundle -o site --force --minify
```

Writes a directory that runs the presentation on its own: `index.html` (the layout, with the
CSS embedded), `bundle.js` (the Eligius engine with the operations, providers and controllers
the configuration uses, plus the host module of an `extensions` block) and `assets/` for the
referenced files that are not inlined.

When the program uses a `LanguageController`, the bundle remembers the language that the viewer
chose, in the address (`?lang=nl`) and for the next visit, and keeps the `lang` of `<html>` right.

When the program declares routes (`route "<name>" at <time>`), the bundle follows and writes the
URL hash, `#/<name>`: a link to `index.html#/chapter-2` opens the presentation at that route (a
deep link), and the browser's Back button returns to where a `navigate to route` came from.

- `-o <dir>` is the output directory (default `<input>.bundle` next to the input). An existing
  directory is an error (exit 1) unless you pass `--force`, which replaces the bundler's own
  files (`index.html`, `bundle.js`, `speaker.html`, `messages.json`, `assets/` as a whole) and leaves anything else.
  A bundle that would replace a file of the program itself is refused, also with `--force`.
- `--inline-threshold <bytes>` (default 51200): smaller images are inlined as data URIs, larger
  ones copied to `assets/`; `0` inlines none.
- `--minify` minifies the bundle's JS and CSS; `--sourcemap` adds an inline source map to
  `bundle.js`.
- `--speaker` also writes `speaker.html`, the [speaker view](#work-in-the-browser-eligian-dev), for a
  talk without the source. Your notes are in that file, so anyone who has its address can read them.
  Like the bundle it needs a web server; a browser does not run it from disk.
- `--bundle` cannot be combined with `--check` or `--eligian-map`.

### Check Many Files (`eligian check`)

Report **every** error and warning in a set of files, with their severities.
`compile` stops at the first error; `check` does not, and writes no output.

```bash
eligian check "examples/**/*.eligian"
eligian check src "!src/drafts/**" --max-warnings 0
eligian check "**/*.eligian" --format github   # GitHub Actions annotations
```

- **Patterns:** file names, directories (all `.eligian` files below them) and
  globs. Quote globs so the shell does not expand them. A pattern starting with
  `!` excludes files. `node_modules` is always skipped. A pattern that matches
  nothing is an error (exit 2), also next to others that match.
- **Imports:** the errors of imported libraries are reported too, also when they
  are not in the checked set. Add a library to the set for its warnings.
- **Compile errors:** programs without validation errors are also compiled, so
  errors only the compiler finds are reported as well.
- **Types:** the arguments of a call, also through constants and through the
  parameters of actions: `place("x", "apend")` is checked against the operation
  that gets it in the action, or in an action that it calls. An error when that
  operation throws or does nothing with the value, else a warning.
  `--no-types` skips the warnings.
- **Eligius lint:** each program without errors is also checked by Eligius' own
  configuration lint (`eligius/lint`) as the engine would get it, and each finding
  is reported at its source line with the code `eligius-<rule>`, for example
  `eligius-E310` for a `requestAction` in a library with a name that the program does not have. Most of its rules
  are checked in the program itself too, at the exact place; the lint catches what is left.
  A finding in an imported library is reported in the library. Rules that Eligian
  checks completely itself are left out. `--no-lint` skips the lint.
- **Review:** each compiled program is also reviewed for what neither the
  validation nor Eligius' lint can see, with warnings at the source.
  `--no-review` skips it.
  - `controller-imbalance`: a timeline's `on enter` adds controllers that its
    `on leave` does not remove, or the other way round (the engine does not
    detach them on a timeline switch).
  - `class-never-removed`: an `addClass` that nothing in the same timeline
    removes again.
  - `state-not-restored`: a range changes a class, text, style or attribute and its
    own end block does not change it back, so a seek shows something else than
    playing does. It is what `eligian smoke --determinism` finds by playing.
  - `media-file-missing`: the `from` file of a `video` or `audio` timeline does
    not exist. `media-from-duplicate`: two media timelines name the same file.
  - `captions-file-missing`: a file of a `captions` block does not exist.
    `captions-not-webvtt`: it does, but it is no WebVTT file (an `.srt`, for example),
    so no browser shows it.
  - `asset-file-missing`: a picture, sound or video of the layout or of an operation
    (`setElementAttributes({ src: "./photo.png" })`), or the file of a `loadJson`, does
    not exist. `asset-address-computed`: its address is put together while the
    presentation plays (`"./img/" + name + ".png"`), so a bundle does not have the file.
  - `timeline-container-not-in-layout`: a timeline's `in` selector names an id or
    class that the imported layout HTML does not have.
  - `media-timeline-first-without-start-gesture`: the first timeline is a media
    timeline, and neither its `on enter` nor `init` has an `on click … play` or
    `toggle`, or a `PlayToggleController` (browsers block media that no user
    gesture started).
  - `entry-timeline-without-enter`: a program with two or more timelines whose
    first timeline has no `on enter`.
  - `host-operation-in-block-without-select`: a host operation runs with no
    element selected before it, in a timeline event, `on enter` / `on leave`,
    an init action or an event action.
  - `lottie-web-not-installed`: a `LottieController`, and no
    `node_modules/lottie-web` from the program's directory upward.
  - `gsap-not-installed`: a `tween`, `runChoreography` or `loadGsap`, and no
    `node_modules/gsap` from the program's directory upward (`npm install gsap`).
- **HTML:** the layout, the HTML imports and the texts of `setElementContent`, with warnings at
  the tag or the text. `--no-html` skips it.
  - `html-invalid`: a tag that is not closed or closed in the wrong order, `<div/>`, and an element
    that cannot be in its parent: a `<div>` in a `<p>`, or in a `<ul>` that is selected.
  - `html-attribute`: a mistyped attribute (`tilte`, `aria-hiden`), a value or role that ARIA does
    not have, `disabled="false"`.
  - `html-duplicate-id`: an id that the layout has already.
  - `html-target-missing`: `for`, `aria-labelledby` or `href="#part"` without an element for it.
  - `html-script`: a script in a text, which runs each time the operation runs.
- **CSS:** the stylesheets of each program without errors, and the local ones they
  `@import`, are checked for what a browser would skip without a word, with warnings
  at the line in the CSS file. `--no-css` skips it. CSS inside `@supports`, vendor
  prefixes, values with `var()` and stylesheets in `node_modules` are left alone.
  - `css-unknown-property`: `colr: red`.
  - `css-invalid-value`: `width: 10pz`.
  - Both also in the objects of `setStyle`, `animate` and `tween`, and through the actions that
    hand them over: `setStyle({ colr: "red" })`, `opacity: 7`, `fontSize: 20` (no unit).
  - `css-unknown-variable`: `var(--nope)`, without a fallback, that nothing sets.
  - `css-unknown-animation`: an animation without `@keyframes`, and `css-class-without-animation`:
    `animateWithClass` with a class that has none.
  - `css-unknown-at-rule`: `@keyframe`, close to a name that exists.
  - `css-unknown-media-feature`: `@media (max-widht: 800px)`.
  - `css-unused-class`: a class that is not in the program, its libraries, its
    layout or its host module, nor in another program in or below the same
    directory, nor in a checked program that imports the stylesheet. Any mention counts, a comment too, and `"card-" + i` uses
    `.card-1`. A stylesheet outside the program's directory is shared, so its
    classes are left alone.
- **Accessibility:** what the source of a program without errors can tell about
  people who use a keyboard or a screen reader, or who want less motion. Warnings
  at their place in the program, the layout, an HTML import or a stylesheet;
  `--no-a11y` skips it. What a host module or an operation may put right at runtime
  is left alone, so a clean check does not prove that a presentation is accessible.
  - `a11y-image-without-alt`: an `<img>` without `alt` (`alt=""` is for decoration).
  - `a11y-control-without-name`: a button, link or field without a text, label or
    `aria-label`, and no operation or controller that gives it one.
  - `a11y-click-target-not-operable`: `on click` on an element that is no button,
    link or field, unless a control does the same.
  - `a11y-motion-without-reduced`: CSS that moves something, in a program without
    any `prefers-reduced-motion` rule. Fades do not count. Once per program.
  - `a11y-focus-outline-removed`: `outline: none` for a control that has the focus,
    with nothing in its place.
- **What nothing uses:** warnings at the declaration; `--no-unused` skips them, and
  `--only unused` shows nothing else (besides errors). The project is the folder that
  you check: with single files, only what a file can tell by itself is reported. A name
  that is only in a text, in the code of a host module or in the global data counts as
  used.
  - `unused-import`: an action, HTML file or shader that is imported and not used.
  - `unused-action`: an action of a program, or a private one of a library. A public
    action of a library is a hint, when a program in the folder imports the library and
    none uses the action. A library that nobody imports is left alone.
  - `unused-constant`, `unused-parameter`, `unused-event-label` (`as intro`).
  - `unused-host-declaration`: a name in `extensions` that the program does not use.
  - `unused-locale-key`: a translation that nothing names. A key that is put together
    counts by its fixed part (`"menu." + id`).
  - `unused-file`: a layout, stylesheet, locales file, picture, sound, video or captions
    file below the directory of a program that no program uses. Only when you check a
    directory. One that any other text in the folder names, such as a README, counts as
    used, and so does a file in a directory out of which a program puts an address together.
- **What is written twice:** information, which never fails a check; `--no-duplicates`
  skips it.
  - `repeated-operations`: three or more operations in a row that are also somewhere else,
    where only values differ. Once per repeat, with the other places and what differs.
- **Actions in the wrong place:** information too; `--no-structure` skips it.
  - `same-action`: two programs have the same action.
  - `action-for-one-program`: a library that several files share has an action that only
    one program uses.
- **Actions that are too big:** information too; `--no-complexity` skips it.
  - `large-action`: more than 25 operations, more than 5 parameters, or a `for`, `if` or
    `with` that is nested more than 3 deep.
- **Hints:** what is allowed and probably not meant. Information too; `--no-hints` skips it.
  - `milliseconds-expected`: `wait(2)`, which is 2 milliseconds (write `wait(2s)`).
  - `selected-twice`: two `selectElement` calls in a row, the first for nothing.
  - `does-nothing`: an event or an action without operations.
  - `interaction-twice`: the same `on click "#next" pause` two times in one block.
  - `result-not-used`: an operation that only gives a value, which nothing reads.
  - The review pass has one as well, `class-removed-early`: events that overlap add the same
    class, and the end of the first removes it for both.
- **Keep one on purpose** with a comment on the line above, for any warning in an
  `.eligian` file: `// eligian-ignore unused-action -- the host starts it`. An
  error cannot be ignored, except the few that depend on what the check cannot see; those
  need the reason after `--`. The summary counts what is silenced, and `--format json`
  lists it. A comment that ignores nothing is a warning too (`ignore-unused`),
  and so is one without a code (`ignore-invalid`).
- **Elements**: in a program that imports a `layout`, a selector that no element matches
  and that the program does not create is an error (`selector_not_in_layout`; a warning when
  the program puts elements in the page), and an
  operation that cannot work with the element it gets is an error (`element-kind`):
  `getFormData` on a `<div>`.

| Option | Meaning |
|---|---|
| `--format pretty\|json\|sarif\|github` | Output format (default `pretty`). `sarif` is SARIF 2.1.0 for code scanning; `github` prints workflow commands that annotate pull requests. |
| `--max-warnings <n>` | Fail when there are more than `n` warnings. |
| `--warnings-as-errors` | Fail on any warning (same as `--max-warnings 0`). |
| `--no-lint` | Skip the Eligius lint of the compiled programs. |
| `--no-review` | Skip the review pass. |
| `--no-types` | Skip the warnings about types. What an operation cannot do anything with stays an error. |
| `--no-css` | Skip the check of the stylesheets. |
| `--no-html` | Skip the check of the HTML. |
| `--no-a11y` | Skip the accessibility check. |
| `--no-unused` | Skip the search for what nothing uses. |
| `--no-duplicates` | Skip the search for operations that are written more than once. |
| `--no-structure` | Skip the search for actions in the wrong place. |
| `--no-complexity` | Skip the search for actions that are too big. |
| `--no-hints` | Skip the hints. |
| `--only <kinds>` | Report only errors and findings of these kinds: `unused`, `duplicates`, `structure`, `complexity`, `hints`. |
| `--selector-not-in-layout off\|ids\|all` | No longer does anything, and will be removed: the check is always on. |

Exit codes: **0** clean (warnings within the limit), **1** errors or too many
warnings, **2** nothing matched or an invalid option.

`eligian <input>` is short for `eligian compile <input>`.

### Make a Video (`eligian render`)

```bash
eligian render talk.eligian
  ✓ talk.mp4: 36s, 1920x1080, 30 fps, 7.2 MB (made in 88s)
```

Makes an MP4 (H.264, AAC) of a presentation, with the installed Chrome or Edge. The
time of the page stands still while a frame is made, so the video does not depend on the speed of
the computer.

| Option | Default | |
| --- | --- | --- |
| `-o, --output <file>` | `<input>.mp4` | The video; `--force` replaces an existing one |
| `--size <width>x<height>` | `1920x1080` | Of the page and of the video; both even |
| `--fps <n>` | `30` | Frames per second, 1 to 120 |
| `--from <seconds>`, `--to <seconds>` | all of it | The part of the timeline that is in the video |
| `--timeline <name>` | the first | The timeline that is rendered |
| `--route <name>` | | Starts at this route, on its timeline; not with `--from` or `--timeline` |
| `--language <code>` | the program's own | One of its languages: `fr-FR`, or `fr` |
| `--no-sound` | | Leaves the sound out |
| `--hide <selector>` | | Also hides these elements |
| `--keep-controls` | | Leaves the play button and the progress bar in the picture |
| `--browser <path>` | Chrome, then Edge | Another Chromium browser; it must be able to encode H.264 |
| `-q, --quiet` | | No progress |

- The timeline has to be `using raf`, `using video` or `using audio`. One that the viewer moves
  (`scroll`, `keyboard`) has nobody to move it.
- The sound is that of every `<audio>` and `<video>` that plays, with its volume. Sound made with Web
  Audio is not in the video, and one that plays at another speed also gets another pitch.
- Chrome on Linux cannot encode AAC: there the sound is Opus, which QuickTime does not play.
- A program that opens with a menu waits for a click: choose a chapter with `--route` or `--timeline`.
- The progress bar is hidden, with the controls around it: `input type="range"`, `progress`, the roles
  `progressbar` and `slider`, and what a `ProgressbarController` fills. It hides the parent too, as
  long as that holds only buttons, inputs and outputs besides the bar.
- An error of the engine stops the render, with its place in the source. What may look wrong is a
  warning: an `<iframe>`, a web worker and an animated GIF keep time of their own.
- With `loop`, the video has one round.
- In VS Code, *Eligian: Render Video…* asks for the timeline, the size and the file, and runs this command.

What else has no use in a video is for the presentation to say. `<html>` has the attribute
`data-eligian-render` during the render (not with `--keep-controls`), and an element with
`data-eligian-keep` always stays:

```css
[data-eligian-render] #back { display: none; }  /* a button that nobody can click */
[data-eligian-render] #stage { bottom: 0; }     /* the room that was for the player */
```

Exit codes: **0** made, **1** not made, **2** an invalid option, **130** stopped with Ctrl+C.

### Look at a Presentation (`eligian look`)

```bash
eligian look talk.eligian --at 0,4,9.5 -o pictures
  ✓ pictures/talk-main-1-0s.png
  ✓ pictures/talk-main-2-4s.png
    #caption: text-cut-off, its content is 612 x 24 in a box of 400 x 24 that hides the rest
  ✓ pictures/talk-main-3-9.5s.png
```

Makes pictures of one timeline in the installed Chrome or Edge, and says what looks wrong in the
page: a visible element that is outside it, text that is cut off, an image that did not load. Each
position is reached by a seek with the presentation paused, after its CSS transitions.

| Option | Default | |
|---|---|---|
| `--at <seconds>` | where the events start, at most 6 | The positions, separated by commas (at most 6) |
| `-o, --output <directory>` | the current directory | Where the pictures go |
| `--size <w>x<h>` | `1280x720` | The size of the page |
| `--timeline <name>`, `--route <name>`, `--language <code>` | the first | What is shown |
| `--type png\|jpeg` | `png` | |
| `--format pretty\|json` | `pretty` | `json`: one object with the files, positions and findings |
| `--browser <file>` | Chrome, then Edge | The browser |

Exit codes: **0** made, **1** not made, **2** an invalid option.

### Check the Accessibility of the Page (`eligian a11y`)

```bash
eligian a11y talk.eligian
  talk.eligian: 12 positions of 2 timelines, 1 findings
    layout.html:14:5  a11y-color-contrast  … insufficient color contrast of 2.32 … Expected contrast ratio of 4.5:1
        on #note; at 3.9 s of "main" and 2 other positions (WCAG 1.4.3)
```

`eligian check` reads the source; this opens the presentation in the installed Chrome or Edge. For
every timeline it seeks to the end of each beat, when its transitions are done, and there

- runs the WCAG 2.2 A and AA rules of [axe-core](https://github.com/dequelabs/axe-core) (`a11y-<rule>`): contrast, names, roles and `aria-*` attributes, also those that a controller sets;
- presses Tab until the focus has been everywhere: `a11y-control-not-reached`, `a11y-focus-not-visible`, `a11y-focus-trapped`;
- compares the page with that of a visitor who asked for less motion: `a11y-reduced-motion-hides`.

The same finding at several positions is reported once. What the rules cannot decide, such as a text
over a picture, is listed apart, for you to look at. It does not see what only a click brings on the
page, and cannot say whether a text says the right thing: try the keyboard and a screen reader too.

| Option | Default | |
|---|---|---|
| `--timeline <name>` | all | Only this timeline (repeatable) |
| `--size <w>x<h>` | `1280x720` | The size of the page |
| `--language <code>` | the default | One of the languages of the program |
| `--format pretty\|github\|json` | `pretty` | `github`: annotations; `json`: one object |
| `--browser <file>` | Chrome, then Edge | The browser |

Exit codes: **0** no findings, **1** findings, or not checked (without a browser, for example),
**2** an invalid option.

### Work in the Browser (`eligian dev`)

```bash
eligian dev examples/eligian-tour/tour.eligian --open
  [12:04:02] built in 505ms
  eligian dev examples/eligian-tour/tour.eligian → http://localhost:5180/ (Ctrl+C to stop)
  [12:04:31] tour.css changed → rebuilt in 351ms, styles swapped
  [12:04:40] presentation.eligian changed → rebuilt in 293ms, reloading 1 page
```

Serves the bundle (the same as `--bundle`) on `localhost` and rebuilds it when a file in the
entry's directory changes: the program, libraries, layout, styles, locales and media. A file
outside that directory counts too when the program uses it, such as a shared library
(`../controls/controls.eligian`) and the files that library brings along.

- Several programs, each on a port of its own: `eligian dev stage.eligian phone.eligian`. Pages of
  programs that you start in one command get each other's messages (`send`, `on message`), also in
  different browsers on your computer.
- `/speaker` is the speaker view, see below.
- A stylesheet change swaps the styles in place: the presentation keeps running.
- Any other change reloads the page, which resumes at the same timeline and position (and
  stays paused when it was paused).
- With routes in the program the page follows and writes the URL hash, `#/<name>`, like the
  bundle, so deep links and Back work here too. After a rebuild the saved playhead wins over the
  hash: the page resumes where it was, not at the start of the route.
- A build error shows as an overlay in the page (the same message as `eligian compile`) until
  the file is fixed.
- `--port <n>` (default 5180; the next free port is used when it is taken), `--open` opens the
  default browser. Media is served with Range requests, so video can seek.
- With a `LanguageController` in the program, the page remembers the chosen language, like the
  bundle.

**The speaker view.** Open `http://localhost:5180/speaker` on your own screen, press *Open the
stage*, and drag that window to the projector. The speaker view shows your notes, the time, what
comes next, and every route and mark of the presentation; it controls the stage with *Next*, *Back*
and *Play*, or a click on a stop. The arrow keys work too, and so does a presenter's remote. Write
the notes in the program:

```
timeline "talk" in "#deck" using keyboard step 1s duration 2s {
  route "start" at 0s label "Start"
  note "Ask who has ever been late." at 0s
}
```

- The stage leads: the speaker view shows what it reports, so you can reload either window during
  the talk.
- Both windows are in one browser. Keep the stage visible: a browser stops the animation of a
  hidden window, and the speaker view says so.
- Browsers play sound only after a click in the page that plays it. Click once in the stage first.

**Runtime errors.** The page reports what goes wrong while it plays, and `dev` prints one line per
problem in its terminal:

- `runtime error: <message> at <file>:<line>:<column>`: an engine error (an operation that
  failed), in the words of `eligian smoke` and located through the build's Eligian map at the
  operation in your source; `(timeline <uri> at <n>s)` follows when the page knows it, and
  `(no source location)` replaces the location when the map has none.
- `selectElement("<selector>") matched no element at <file>:<line>:<column>`: a selector miss,
  at the `selectElement` that used it.
- `console error: <message>` and `console warning: <message>`: the page's `console.error` and
  `console.warn` calls (they still reach the browser console).
- `page error: <message>` and `unhandled rejection: <message>`: an uncaught error and an
  unhandled promise rejection.

A problem (the same kind, message and location) is printed once per build; its repeats are only
counted. A page forwards at most 50 reports per load, and reports from a page that still runs an
older build are ignored.

**`.eligian/dev-errors.json`.** The same problems are written to `.eligian/dev-errors.json` next
to the entry, so a coding agent can read them after loading the page:

```json
{
  "version": 1,
  "entry": "/abs/path/my-talk/main.eligian",
  "url": "http://localhost:5180/",
  "buildId": "…",
  "updated": "2026-11-05T12:04:41.120Z",
  "errors": [
    {
      "kind": "selector-miss",
      "message": "selectElement(\"#title\") matched no element",
      "count": 3,
      "first": "2026-11-05T12:04:40.912Z",
      "last": "2026-11-05T12:04:41.120Z",
      "file": "/abs/path/my-talk/main.eligian",
      "line": 12,
      "column": 5
    }
  ]
}
```

- `kind` is one of the seven kinds `engine-error`, `console-error`, `console-warn`,
  `selector-miss`, `window-error`, `unhandled-rejection` and `build-error` (a failed build,
  with the same message as the terminal).
- `count` is how often the problem occurred, `first` and `last` when. The location fields
  (`file`, `line`, `column`) hold an absolute path and 1-based positions; an engine error also
  has `timeline`, `position`, `action`, `operation`, `via`, `exact` and `alternatives` when
  known.
- At most 100 entries; beyond that the oldest go first.
- A build that reloads the page (and the first build) resets the list; a CSS-only build, which
  swaps the styles in place, keeps it. The file only appears with the first problem.
- A server that starts while another `eligian dev` runs for a program in the same directory writes
  `.eligian/dev-errors.<port>.json` instead. It says so when it starts, and removes the file when
  it stops.
- When `dev` creates the `.eligian` directory it writes `.eligian/.gitignore` (`*`) into it, so
  the directory ignores itself; your own `.gitignore` files are not touched.

### Give a Presentation, with Phones in the Room (`eligian present`)

```bash
eligian stage.eligian --bundle --speaker -o dist/stage
eligian phone.eligian --bundle -o dist/phone
eligian present dist/stage --audience dist/phone --speaker
```

`stage.eligian` is what the room sees, `phone.eligian` what everybody has on their phone; they send
each other [messages](https://github.com/rolandzwaga/eligian/blob/main/LANGUAGE_SPEC.md). The
command prints four addresses:

- **The big screen**, on `localhost`: open it on this computer and drag it to the projector.
- **The page with the QR code**, `/join` on `localhost`: show it before you start.
- **The phones in the room**: what the QR code says. Everybody has to be on the network of this
  computer. It has a secret part that differs every time, so an old QR code does not work.
- **Your own phone**, with `--speaker`: your notes and the controls of the big screen. Its address
  is not in the QR code of the room. Keep the terminal off the projector.

What to know:

- `--port <n>` (default 5190) is that of the big screen, and the phones use the next one; a port
  that is taken is skipped. `--host <address>` when the QR code has the wrong address of this
  computer. A firewall may ask whether Node.js may accept connections: it has to.
- Networks of hotels and venues often keep devices apart, and then no phone gets through. Try it
  there before the talk, or make a hotspot.
- Only the bundles are served, never your sources. The network gets the bundle for the phones, and
  the speaker view when you ask for it; the big screen is for this computer only.
- A phone can only send the messages that `phone.eligian` sends, five a second, and they reach the
  big screen only. What the code of a host module sends is not known here, so it is refused; the
  terminal says so.
- The connection is `http`, without encryption: who listens in on the network can read what is
  sent, your notes too. Phones are told apart by a cookie that says nothing about them. One phone
  can vote twice with another browser, and a script more often: fine for a quiz, not for an election.
- A phone that was asleep, or lost the network, gets the last `kept` message when it is back.

### Play Every Timeline (`eligian smoke`)

```bash
eligian smoke examples/eligian-tour/tour.eligian
eligian smoke "examples/**/*.eligian" --strict --format github
eligian smoke deck/main.eligian --determinism
```

Compiles each program and plays its timelines on the real Eligius engine in a headless
browser (jsdom): it switches to each timeline (`on enter`), seeks to every start and end time
(each event's start and end operations) and switches on (`on leave`). What fails at runtime is
reported at its `.eligian` source, with the timeline and the time:

```
tour.eligian
  timeline 'Logic': 7 positions FAIL (1)
  error  start operation selectElement (in boom): selectElement: selector is either empty or not defined.
         tour.eligian:3:17 — 'Logic' at 9s
```

- Reported: failing operations (also inside called and library actions), unhandled rejections
  and `console.error` output.
- Warnings say what does nothing and raises no error either: a `selectElement` that matches no
  element at that moment (`smoke-selector-miss`, an error with `--strict`), global data that
  nothing has set yet (`smoke-no-value`), a calculation that gives no number
  (`smoke-not-a-number`) and a broadcast that nobody listens to (`smoke-event-not-heard`).
  A warning does not change the exit code.
- `--format pretty` (default), `github` (annotations), `json` (each problem with its `code`,
  such as `smoke-engine-error`) or `ndjson` (below). Exit code 1 when something failed or did
  not compile, 2 when no file matched or an option or the scenario is invalid.
- `--timeline <name>` plays only that timeline (repeatable; a name the program does not declare
  is a `smoke-unknown-timeline` error). The routes of the timelines you leave out are left out
  too: a layout whose `data-route` elements name one of them makes the menu
  (`NavigationController`) fail with `names an unknown route`, so include those timelines.
  `--step-timeout-ms <n>` is the longest one engine step may take (default 10000); a slower step
  is a `smoke-step-timeout` error. The time of a `wait` step does not count.
- Library files are skipped (nothing to play). Video / audio timelines are played on a media
  clock that stands in for the media element (see Limits below). jsdom has no layout:
  scrolling and observers are no-ops, so what depends on sizes or positions is not checked.
- `--determinism` also checks that the DOM at every time depends only on the time, not on how
  the engine got there (below).
- `--trace <filter>`, with `--format ndjson` and one program file, also records the operations of
  the scenario, or of the walk without one, and adds a `trace` line. The filter is JSON, `{}` for
  everything: `{"failed": true}` gives the failed operations and what took their selected element
  away, `{"element": "#title"}` the history of an element; `timeline`, `from`, `to` (seconds),
  `action`, `operation` and `limit` narrow it. It is meant for `eligian_smoke`; in a browser,
  [Eligius DevTools](https://eligian.dev/devtools/) shows the same.

**`--format ndjson`** writes one JSON object per line as the run goes, and nothing else on
stdout (any other output goes to stderr): a `file` line before each file, then its `timeline`,
`problem` and `step` lines (each with the file's absolute path), and one `summary` line at the
end (`files`, `timelines`, `errors`, `warnings`). `eligian_smoke` reads this format.

#### Scenarios (`--scenario <file>`)

```bash
eligian smoke deck/main.eligian --scenario deck/keys.scenario.json
```

After the walk, the scenario is replayed on a fresh engine (`init`, then `start`, as the
presentation starts, with the program's CSS), then its assertions are checked. A scenario
applies to **one program file**: patterns that match more than one (libraries do not count)
are a usage error (exit 2), and nothing is played. The file is JSON,
`{ "steps": [...], "assertions"?: [...] }`; an unknown key, a malformed step or an invalid
assertion is a usage error that names it.

```json
{
  "steps": [
    { "snapshot": "start" },
    { "key": "ArrowRight" },
    { "click": "#next" },
    { "wait": 300 },
    { "snapshot": "third" }
  ],
  "assertions": [
    { "after": "start", "timeline": "slide-1" },
    { "after": "third", "timeline": "slide-3" },
    { "after": "third", "selector": "#counter", "text": "3 / 12" },
    { "after": "third", "selector": "#deck", "controllers": ["KeyboardController"] },
    { "after": "third", "selector": "#slide-1", "visible": false }
  ]
}
```

Steps (one kind per step):

| Step | What it does |
|---|---|
| `{ "seek": <s> }` | seeks the active timeline to `s` seconds |
| `{ "click": "<selector>" }` | a bubbling `click` on the first element the selector matches |
| `{ "key": "<key>", "in"?: "<selector>" }` | `keydown` then `keyup` with that `key` (modifiers in front: `ctrl+b`), sent to the `in` element, else to the first element with a `KeyboardController`, else to the document |
| `{ "navigate": "<timeline>" }` | switches to that timeline (by its source name) at 0 s |
| `{ "wait": <ms> }` | waits `ms` milliseconds of real time (raf timelines keep playing) |
| `{ "message": "<name>", "args"?: [ … ], "from"?: "<who>" }` | sends a [message](../../LANGUAGE_SPEC.md) as another presentation on the channel would, so `on message` runs; `from` is the sender that a handler can read (two names are two phones); put a `seek` before it for the time |
| `{ "snapshot": "<label>" }` | does nothing; names the snapshot for the assertions |

After every step the run records the active timeline, the position and a snapshot of every
id in the layout HTML: `exists`, `classes`, `text` (trimmed, at most 200 characters), `style`,
`visible` (no `hidden` attribute and no `display: none`, `visibility: hidden` or `opacity: 0`
on the element or above it) and `controllers`, plus `activeTimelineActions`. The `step` lines
of `--format ndjson` carry them.

An assertion names the step it reads (`after`: a `snapshot` label or a step index) and checks
one or more fields:

- `selector` is one layout id, `#<id>`: assertions address layout ids, so a class or a compound
  selector is refused. `hasClass`, `notHasClass`, `text` (exact), `visible` and `controllers`
  (as a multiset: one name per attached controller) need it.
- `timeline`: the active timeline's source name.
- `position`: a number of seconds, `{ "sameAs": <step> }` or `{ "greaterThan": <step> }`
  (`<step>` is a label or an index, as in `after`). A number and `sameAs` pass within
  `POSITION_TOLERANCE_S`, 0.1 s; `greaterThan` is strict. The engine plays in real time, so put
  a `wait` of at least 300 ms before a `greaterThan`.
- `domEquals`: `{ "freshAt": <s> }` or `{ "linearAt": <s> }`, with no `selector`. Every layout
  id at the `after` step must equal the state a fresh engine reaches on the same timeline by a
  straight seek to `s` (`freshAt`) or by linear play to `s` (`linearAt`), compared as
  `--determinism` compares (`classes`, `text`, `style`, `visible`). For example
  `{ "after": "restarted", "domEquals": { "freshAt": 0 } }` after a click on a restart button.

Problems, each with the index of its step (the scenario goes on after them; every one is an
error, exit 1): `scenario-selector-not-found` (no element for a `click` or `in`, or an
assertion on an id the layout does not have), `scenario-unknown-timeline`, `scenario-message-invalid` (a message that is not declared, or not with these arguments) and
`scenario-assertion-failed` (with the `expected` and `actual` values; a `domEquals` reports one
per differing element and property). Steps on video / audio timelines run on the media clock.

#### Determinism (`--determinism`)

```bash
eligian smoke main.eligian --determinism
```

The DOM of a presentation should be a function of the position: whatever the viewer did, the
page at 5 s should look the same. `--determinism` checks that, after the walk, for every
played timeline (video / audio included). It compares the page at every start and end time and
at every route position of the timeline, reached by different paths. Each path has a fresh
engine of its own, and `route` has one per distinct route position:

- **linear**: seeks to every time in ascending order (what playing does to the DOM);
- **fresh**: a seek to 0 s, then straight to the time;
- **end-back**: a seek to the end of the timeline, then back to the time;
- **route**: on a fresh page, a jump to the route (what opening `#/<route>` does). Only at route
  positions.

The state of every element of the layout HTML that has an id (not only those inside the
timeline's container) is compared at each time: its classes, its text, its `style` and whether
it is visible, with the program's CSS. Each difference is a `position-nondeterministic` error
(exit 1): one per class name for `classes`, one per property otherwise, reported once, at the
latest time where it shows, with the count of the further times where it recurs. It is located
at the event of that timeline that selects the element and whose range starts or ends nearest
before that time:

```
main.eligian
  timeline 'main': 4 positions FAIL (1)
  error  element #box: class 'in' present after linear play to 5s, absent after the fresh and end-back path (recurs at 2 more boundaries)
         main.eligian:6:3 — 'main' at 5s
```

At each time the run waits until the page has come to rest, for at most 3 s. What still changes
then, such as the text of a clock that a timer of the host module moves, is left out of the
comparison and named in one `position-not-compared` warning per timeline. Everything else of the
element, and the elements around it, are still compared.

Here `at 1s..3s [ selectElement("#box") addClass("in") ] []` adds a class that its end block
does not remove: an empty end block is the usual cause, and the fix is the inverse operation
there (`removeClass("in")`). When the program uses `animate`, `tween` or a choreography, or
its host module asks for reduced motion, the paths run a second time as for a visitor who asked for reduced motion; what only
shows then is reported with "with reduced motion". A change made outside the timeline (a click handler, an event
action) is not a timeline's range and is not flagged. `--determinism` combines with
`--timeline`, `--scenario`, `--strict` and every format (`json` and `ndjson` carry the code);
it makes the run about three times slower (six times with that second run), plus one engine per route position, so pass
`--timeline` for a subset of a long program.

#### Limits

- **Video and audio**: jsdom plays no media, so for the run a media clock stands in for every
  `<video>` / `<audio>` element. It models positions only: its duration is the compiled
  timeline's, the position changes only by a seek (the walk, a scenario `seek`) or by real time
  between `play()` and `pause()` (a scenario `wait`), and it fires the events the engine listens
  to (`loadedmetadata`, `canplay`, `seeking`, `seeked`, `playing`, `timeupdate`, `ended`). It
  reads no media file and decodes nothing: a missing or broken file still smokes clean (`eligian
  check` reports a missing one, `media-file-missing`), and codecs, the real duration, buffering
  and frames are not checked. There is no autoplay policy either: `play()` always succeeds, so a
  media timeline that a browser would block until the first user gesture plays here (`eligian
  check` warns when the entry timeline is such a timeline without a start control,
  `media-timeline-first-without-start-gesture`). Verify playback in a
  browser with `eligian dev`.
- **Lottie**: `eligian smoke` loads `lottie-web` under its jsdom (canvas stand-ins), so a
  `LottieController` plays.
- **Data files**: `loadJson` with a relative url (`./data.json`) reads the file from the program's
  directory. A file that is not there is a `smoke-engine-error` (404), as it would be in the
  browser. Other addresses (`https:`, `/api`) are requested as they are.
- **Canvas renderers**: a `CanvasController`'s renderer runs against fake 2D / WebGL contexts
  under jsdom: its setup, the frame parameters (`setParameter`, `animateParameter`) and the
  projection behind pinned labels run (three.js included), but nothing is drawn and `render` is
  not called. Look at the result in `eligian dev`.
- **GSAP**: `tween` and `runChoreography` run with the `gsap` of the presentation's project (Node
  22.15 or later; with an older Node the CLI finds it only when both are in the same project). The
  host module's `setup` runs before every engine's `init()`. jsdom has no layout, so a Flip morph
  has no distances to show, and `--determinism` compares it where it ends.

### Optimization & Minification

```bash
# Disable optimization
eligian input.eligian --no-optimize

# Minify output (no whitespace)
eligian input.eligian --minify
```

### Verbose Mode

```bash
eligian input.eligian --verbose
```

### Quiet Mode

Suppress success messages:

```bash
eligian input.eligian --quiet
```

### Format Files (`eligian fmt`)

Format files with the rules of the editor's *Format Document* (whitespace only:
comments and code are kept).

```bash
eligian fmt "**/*.eligian"            # same as --check: list unformatted files with a diff
eligian fmt --write src               # rewrite them
```

- `--check` (the default) exits with 1 when a file is not formatted, so it can
  run in CI; `--write` rewrites the files. Patterns work as for `eligian check`.
- `--format github` also prints a GitHub Actions annotation per unformatted file,
  at its first changed line.
- Files with syntax errors are reported and left alone (exit code 2).
- The rules: one statement per line, 2-space indentation inside multi-line
  `[ ]` / `{ }` blocks (one-line blocks stay on one line), `] [` between start
  and end blocks, at most one blank line between entries, one space around
  operators and after keywords and commas, no space inside `( )` or around
  `..`, `5s` not `5 s`, `{ a: 1 }` and `["#a", "#b"]`.

### Use with coding agents (`eligian mcp`)

```bash
eligian mcp
```

Starts a [Model Context Protocol](https://modelcontextprotocol.io) server over stdio, so a
coding agent (Claude Code, Cursor, VS Code Copilot agent mode, Codex) can interview you about a
new presentation, learn Eligian and check what it writes. The client starts the server; you do
not run it yourself. Stdout carries
only protocol messages. Every tool call logs one JSON line (tool, duration, result size) to
stderr; set `ELIGIAN_MCP_LOG=<file>` to also append those lines to a file.

| Tool | What it does |
|---|---|
| `eligian_brief` | The brief interview, the first call for a new presentation or an addition (see [The brief](#the-brief-eligian_brief) below). Actions `status`, `answer`, `confirm`, `approve-storyboard` and `accept-existing`; `scope` picks the presentation, an addition (`{ addition: 'view' \| 'language' \| 'host-module', name }`) or `adopt`. Returns the state, the next round of questions with the docs to read for a recommendation, the counts, the rejected answers and one `next` instruction. The only writer of `BRIEF.md`. |
| `eligian_docs` | The curated knowledge: the index without arguments, cards by `ids`, full bodies with `detail: true` (one section with `<id>#<heading>`), a `query` search. The JSON that the examples compile to is left out unless `compiled: true`. Read-only. |
| `eligian_operations` | Operation lookup: NEEDS / PROVIDES / ERASES (the operation data each operation reads, writes and removes), parameters, the call form. Filters by name, category, `needs`, `provides`; `kind` lists controllers, timeline events, DOM events and keys; `path` adds a program's host operations. Read-only. |
| `eligian_check` | Every diagnostic of `eligian check` (compiler, Eligius lint, review pass, CSS, accessibility), each with its fix: suggestions, a quick fix, the source excerpt and a docs overlay. Stricter defaults than the CLI: `lint`, `review`, `maxWarnings: 0`. `next` says what to do now. Read-only. |
| `eligian_compile` | The compiled Eligius JSON of a program, with the Eligian map back to the source. `view`: `summary` (timelines with their source names, durations and action counts, action names, operation counts, controllers, the JSON size), `fragment` (`select` one timeline, one named or event action, or the innermost action around a source `line`; each action with its source location) or `full` (the whole config). `includeMap: true` adds the map entries. A program with errors returns the same error diagnostics as `eligian_check`. `explain: true` adds, per returned operation, its JSON `path`, `systemName`, source location and `origin`: the construct that generated it (`source`, `call`, `target`, `with`, `erased-save`, `erased-restore`, `interaction`, `lifecycle`, `sequence`, `stagger`, …), and once per origin present the rule that produced it with the `eligian_docs` id to read; with `view: 'summary'` only the operation counts per origin. Read-only. |
| `eligian_project` | The inventory of a program, or of every program in a directory: CSS classes and ids, layout ids and classes, the selectors a program may use, locales (languages, keys), host names, asset problems (missing media and import files, media timelines sharing a file, containers missing from the layout), the files, the outline (timelines with their events at resolved times, actions with the role of each parameter, event actions, constants, named imports) and the STORYBOARD.md beats against the compiled timeline actions. `versions` compares the `eligian` of the project and of the server with the newest on npm and, when one is older, lists what changed since and the update command (see *Updates* below). Read-only. |
| `eligian_smoke` | `eligian smoke` with an optional scenario (inline steps, `{ steps, assertions }` or a scenario file) and extra `assertions`: each step's timeline, position and snapshot (concise: only what changed since the previous step), each problem with its source. `strict` is on by default. Runs `eligian smoke --format ndjson` in a child process; after `timeoutMs` (default 45000) the child is stopped and the result holds what was played, `partial: true`. `determinism: true` adds the `--determinism` check (about three times slower, plus one engine per route position; pass `timelines` for a subset). `trace` records the operations: what each one got and changed and where it is written, for a failed one what took its selected element away, or with `element` the history of an element. Read-only. |
| `eligian_verify` | Everything that must hold before a presentation is done, in one call: `eligian_check`, `eligian_fmt` (writes; `write: false` only looks), `eligian_smoke` with `determinism` and your `scenario`, `eligian a11y` (skipped without a browser) next to what BRIEF.md asks for, and whether the beats of STORYBOARD.md name timelines that exist. `lookAt` lists what the accessibility rules cannot decide. Returns each step as ok, failed or skipped, the problems with their fixes, and `next`. |
| `eligian_look` | Pictures of one timeline in the installed Chrome or Edge (`eligian look`), as images the agent sees, with the layout findings. `at` up to 6 positions, `timeline` or `route`, `language`, `width` and `height`. Read-only. |
| `eligian_inspect` | The presentation that is open in the browser, on a page of a running `eligian dev`: its state, the same `trace` as `eligian_smoke`, the `events`, and `do` to play, pause, stop, seek, step, go to a route, reload or run the seek check. See [Inspecting the open page](#inspecting-the-open-page-eligian_inspect). |
| `eligian_fmt` | Formats like `eligian fmt`: checks by default (a line diff per unformatted file), rewrites with `write: true`. |
| `eligian_init` | Writes a starter project like `eligian init`, plus the agent files of each `client` (default `claude`; `agents: false` writes none). Existing agent files are merged as by `eligian agents setup`. |

The docs ship in the package (`node_modules/eligian/dist/docs`), so the server works offline.

#### Inspecting the open page (`eligian_inspect`)

Start `eligian dev`, open its page in a browser, and your agent can look into it: where the
presentation is, which operations ran and with what data, and why an element looks the way it does.
It can also move the playhead; you see that happen. The browser extension is not needed.

It has what [Eligius DevTools](https://eligian.dev/devtools/) shows you, so you can ask about
what you see there:

| Eligius DevTools | Your agent |
|---|---|
| Operations | `trace`, with `{ "failed": true }` for the failed ones |
| Element history | `trace: { "element": "#title" }` |
| Events | `events` |
| Seek check | `do: { "seekCheck": true }`, `timeline` for another one than the open one |

- The seek check loads the page three times, and once more for every route of the timeline, and then
  puts it back where it was. It needs one open page, and takes longer in a background tab.
- Your agent cannot see the panel itself, or look into a presentation that is published.

- The recording starts with the first question and ends ten minutes after the last one. A page
  that nobody asks about does no extra work.
- With several pages open, the one that was loaded last answers.
- Only programs on your computer that can read your files may ask: `eligian dev` writes a secret to
  Eligian's state directory (`ELIGIAN_STATE_DIR`, outside the project) and removes it when it stops.
  Other websites cannot use it.

**Updates.** `eligian_project` tells the agent whether the project's `eligian`, or the
server itself, is older than the newest on npm, what the releases in between brought, and the
command that updates it. `eligian_check`, which the agent runs after every edit, says so once per
session (`update`), so it also reaches a small change of an existing presentation. The agent is told to ask you first; the server never updates anything.
For this the server asks `registry.npmjs.org` for the `eligian` package at most once a day, and
sends nothing about you or your project. It is the server's only use of the internet. Without a
connection the newest version is `null` and everything else works. Set
`ELIGIAN_NO_UPDATE_CHECK=1` in the server's environment to turn the request off.

**Setup.** Add `eligian` to the project (`npm install -D eligian`), then register the project-local
install with your client. Version 1.11 or later has all twelve tools: `eligian_brief` came in 1.2,
`eligian_inspect` in 1.9, `eligian_verify` and `eligian_look` in 1.11. A direct `node` launch starts fastest (no `npx`
download, no shell wrapper). The path must be absolute; on Windows write it with backslashes
(`"C:\work\my-talk\node_modules\eligian\bin\cli.js"` in JSON). `eligian agents setup` writes
the entries for you; the snippets after it show them by hand.

**Set up agents** (`eligian agents setup`, `eligian mcp --print-config`):

```bash
eligian agents setup                               # Claude Code, in the current directory
eligian agents setup my-talk --client cursor --client codex
eligian mcp --print-config vscode                  # print the entry; writes nothing
```

`eligian agents setup [dir] [--client <client>]...` writes, or merges into, the files of each
client (`claude`, `cursor`, `vscode`, `codex`; repeatable, default `claude`), and `AGENTS.md`
for every client:

| Client | Files |
|---|---|
| `claude` | `.mcp.json`, `CLAUDE.md` (the line `@AGENTS.md`) |
| `cursor` | `.cursor/mcp.json`, `.cursor/rules/eligian.mdc` |
| `vscode` | `.vscode/mcp.json` (the manual alternative to the extension's registration, below), `.github/copilot-instructions.md` (the marked block) |
| `codex` | `.codex/config.toml` |

- The entry runs `node` with the absolute path of `node_modules/eligian/bin/cli.js` when that
  exists in the current directory, else `npx -y eligian@^1.2 mcp` (on Windows, `cmd /c npx …`
  for every client but Claude Code).
- Merging changes only what is Eligian's: in a JSON file the `eligian` server key (other servers
  stay), in `config.toml` the `[mcp_servers.eligian]` table, in `AGENTS.md` and
  `copilot-instructions.md` the block between `<!-- eligian:begin -->` and
  `<!-- eligian:end -->`; `CLAUDE.md` gets the import line once. A second run changes nothing.
- A JSON file that does not parse is refused and left as it is (exit 1). Each file is reported
  as `written`, `updated`, `unchanged` or `refused`; an unknown client is exit 2.
- `eligian mcp --print-config <claude|cursor|vscode|codex>` prints the same server entry
  (JSON, or the TOML table for Codex) on stdout and starts no server.

**Which clients read `AGENTS.md`** (their documentation, checked 2026-11-05): all four.

- Claude Code (2.1.277 or later) reads it only when there is no `CLAUDE.md` or
  `CLAUDE.local.md` in the working directory or above, and some sessions cannot read it. The
  `CLAUDE.md` with `@AGENTS.md` works in every session and never loads it twice, so it is kept.
- Cursor reads it in the project root and in subdirectories.
- VS Code Copilot reads `.github/copilot-instructions.md` or `AGENTS.md`
  (`chat.useAgentsMdFile`, on by default).
- Codex reads the one in `~/.codex` and every one from the project root down to the working
  directory.

The `.cursor/rules` and Copilot files are therefore not required by those clients; they are
written anyway, from the same block.

**By hand.** Claude Code, `.mcp.json` in the project root (or
`claude mcp add eligian -s project -- node /abs/path/my-talk/node_modules/eligian/bin/cli.js mcp`):

```json
{
  "mcpServers": {
    "eligian": {
      "command": "node",
      "args": ["/abs/path/my-talk/node_modules/eligian/bin/cli.js", "mcp"]
    }
  }
}
```

Cursor, `.cursor/mcp.json`: the same `mcpServers` shape as above.

VS Code (Copilot agent mode): the Eligian VS Code extension registers the server
automatically for every folder of a trusted workspace that has `eligian` 1.1 or later in its own
`node_modules`, so no file is needed (it asks to install the package when it is missing). A
`.vscode/mcp.json` is the manual alternative, written by `eligian agents setup --client vscode`;
when it names an Eligian server, the extension registers none of its own for that folder:

```json
{
  "servers": {
    "eligian": {
      "type": "stdio",
      "command": "node",
      "args": ["/abs/path/my-talk/node_modules/eligian/bin/cli.js", "mcp"]
    }
  }
}
```

Codex, `.codex/config.toml`:

```toml
[mcp_servers.eligian]
command = "node"
args = ["/abs/path/my-talk/node_modules/eligian/bin/cli.js", "mcp"]
```

Codex applies a project's own config only to trusted projects **[UNVERIFIED]**: if the server
does not show up, trust the project or add the table to your user config.

**Without a local install**, `npx` fetches the package: use `npx` as the command and
`-y eligian@^1.2 mcp` as the arguments, for example
`claude mcp add eligian -s project -- npx -y eligian@^1.2 mcp`. The first start downloads the
package, so it is slower. On native Windows:

- Claude Code (tested with 2.1.302) starts both plain `npx -y eligian@^1.2 mcp` and
  `cmd /c npx -y eligian@^1.2 mcp`.
- Cursor, VS Code and Codex: use `cmd` as the command and `/c npx -y eligian@^1.2 mcp` as the
  arguments. `npx` is a `npx.cmd` script on Windows, which a client that launches the command
  without a shell cannot start; `cmd /c` starts it from any client. Whether these three need the
  wrapper is **[UNVERIFIED]**. The direct `node` form above needs no wrapper anywhere.
- Running `claude mcp add … -- cmd /c …` from Git Bash: set `MSYS_NO_PATHCONV=1` first, or
  Git Bash rewrites `/c` into the path `C:/` and the server fails to start.

**From the MCP registry.** The server is listed in the
[MCP registry](https://registry.modelcontextprotocol.io) as `io.github.rolandzwaga/eligian`. A
client that installs from the registry launches it as `npx -y eligian@<version> mcp`, with the
`eligian` npm package of that version. The first `npx` start downloads the package, so it is
slower than later starts.

**Claude Code plugin.** The repository is also a Claude Code plugin marketplace with one plugin,
`eligian`, which registers the server and the brief's hook for every project:

```text
/plugin marketplace add rolandzwaga/eligian
/plugin install eligian@eligian
```

- The plugin starts the server as `npx -y eligian@^1.2 mcp`: the newest 1.x on npm, which may
  differ from the `eligian` version a project has installed.
- Its `PreToolUse` hook (on `Write`, `Edit` and `MultiEdit`) is the hard stop behind the brief.
  It blocks, with the reason sent to the agent:
  1. any write to `BRIEF.md` (only `eligian_brief` writes it; change an answer with
     `action: answer`);
  2. a new program: a `Write` that creates a `.eligian` file (not a `library`) in a directory
     whose brief is not approved, with the gate's code and the `eligian_brief` call to make. In
     a project with no `.eligian/programs.json` and no `BRIEF.md` that is `brief-required`.
     Edits to existing programs are not blocked;
  3. a write to `.eligian/programs.json`, the record of known programs (take in existing work
     with `action: accept-existing`);
  4. a write that adds an `Elicitation` or `ElicitationResult` hook to any `.claude/settings.json`
     or `.claude/settings.local.json`, the project's or your user-level one (`~/.claude/`): such
     a hook would answer the sign-off dialogs instead of you.
- The hook runs in every project, Eligian or not, so it starts with `hooks/prefilter.cjs`, a
  dependency-free Node script: a write to anything but those four kinds of target (`BRIEF.md`,
  a new `.eligian` file, `.eligian/programs.json`, a `.claude` `settings.json` /
  `settings.local.json`) exits at once without starting `npx`. Only those four start
  `npx -y eligian@^1.2 brief gate`, which reads the hook input on stdin and exits 2 with the
  reason on stderr to block. `eligian brief gate` is the hook's command, not one to run yourself.
  When `npx` cannot run it (offline, no cache), Claude Code reports a hook error and lets the
  write through; the server's gate still refuses the generation tools.
- A project `.mcp.json` whose `eligian` server has the same `npx` command counts as the same
  server: Claude Code starts it once, from the project's definition.
- A project `.mcp.json` with the `node` form (`node …/node_modules/eligian/bin/cli.js mcp`) is a
  different command, so both servers load and every tool appears twice. Toggle the plugin's
  server off in `/mcp` for that project, or do not install the plugin.
- `eligian init` and `eligian agents setup` remain the per-project route: they register the
  project's own install, so the agent checks with the compiler the project builds with.

**Version.** The `mcp` command exists from 1.1.0. On a 1.0.x install, `eligian mcp` is taken
as `eligian compile mcp` (compile is the default command) and exits with an I/O error, so the
client reports a server that failed to start: upgrade to `eligian@^1.2`. `eligian_brief`, the
gate on the generation tools and `eligian brief gate` exist from 1.2.0.

**Security.**

- A host module (`extensions "./host.ts" { … }`) is your own code and runs with your
  permissions wherever the presentation runs (`eligian dev`, `eligian smoke`, a `--bundle`).
  Review what an agent writes into it as you would any code it runs.
- The server never executes it. `eligian_smoke`, `eligian_verify` and `eligian_look` run a program,
  in a child process they start (`eligian smoke`, or `eligian look` and `eligian a11y` with a browser), which also
  loads the host module;
  `eligian_compile`, `eligian_project` and `eligian_check` only read its declarations.
- `eligian_inspect` runs nothing itself: it asks the page that you have open, and can move its
  playhead. What the page answers is checked and handed to the agent as data.
- The tools read and write only under the project root: the first root the client announces,
  else the server's working directory. A path or glob given to a tool that resolves outside it
  is refused (`not-found`, naming the root), and nothing outside is read.
- That restriction covers the paths given to the tools only. The files a program imports (CSS,
  HTML, locales, libraries) are resolved by the compiler under the language's own rules, which
  allow `../`, so a program inside the root may import a file outside it. `eligian_check` and
  `eligian check` report the same diagnostics for the same program.

#### The brief (`eligian_brief`)

Before an agent writes a new presentation, it interviews you: purpose, audience, the views and
their navigation, design, languages, assets, custom behaviour, accessibility, delivery. The
answers are the brief; the code is written from it, not from guesses. Read the `interview` docs
chunk (and `brief-questions` for every question) to see how the agent is told to run it.

- **The interview.** `action: status` with your idea verbatim starts it and returns the first
  round (at most 7 questions; `max` 1–20). The agent asks a round in one message, each question
  with its recommended answer worded so that "yes" accepts it, and records your replies with
  `action: answer`. "You decide" is recorded as `delegated: true` with the agent's choice, and
  every delegated answer is shown at sign-off. Facts (your CSS classes, layout ids, locale keys,
  assets, the installed version) are looked up, never asked. An answer that does not fit is
  listed under `rejected` with its reason; the others are kept.
- **The five actions.** `status`, `answer`, `confirm` (sign off the brief once the state is
  `complete`), `approve-storyboard` (the agent drafts `STORYBOARD.md` from the brief; it must
  agree with the brief, its views, providers, languages, assets, host module and interactions,
  or the call is refused with `storyboard-mismatch` and the problems to fix; then you approve
  it) and `accept-existing` (`paths`: programs you wrote yourself, or that `git pull` brought,
  added to the record after you confirm). The state goes `open` → `complete` → `confirmed` →
  `approved`.
- **The sign-offs.** On a client with elicitation, `confirm` and `approve-storyboard` open a
  dialog: the counts, the delegated answers and the file, and one checkbox. Declining leaves the
  state as it was and the agent asks what to change. With no elicitation, or when the dialog is
  cancelled or not answered within 5 minutes (`elicitation-unavailable`, with a `ticket`), the
  agent shows you the same summary in the conversation and passes your reply verbatim as
  `confirmation` (with the `ticket`). The brief records which way it was signed (`elicitation` or `agent-reported`).
- **The gate.** `eligian_check`, `eligian_compile`, `eligian_fmt`, `eligian_smoke`, `eligian_verify`,
  `eligian_look` and `eligian_init` refuse a program until its brief is approved: a tool failure of kind `gate`
  with a code, the brief's state, the next round of questions and the `next` call. The codes:
  `brief-required` (an unknown program with no brief; the reply also names `accept-existing`),
  `brief-incomplete`, `brief-not-confirmed`, `storyboard-not-approved`, `brief-changed` (answers
  changed after the sign-off; re-confirming shows only those) and `addition-not-briefed`.
  `eligian_docs`, `eligian_operations` and `eligian_project` are never gated;
  `eligian_project` reports each directory's brief state and next step. `library` files are not
  gated.
- **`BRIEF.md` and `.eligian/programs.json`.** The brief is `<directory>/BRIEF.md`: Markdown you
  can read, with the idea, the state, every answer (who gave it, which round) and the signed
  confirmation and approval lines. Only `eligian_brief` writes it; a line typed in by hand, or
  answers changed after signing, do not count as signed. `.eligian/programs.json` (in the
  self-ignoring `.eligian/` directory) records the known programs, their timelines, languages
  and whether they have an `extensions` block. On its first run in a project the server records
  every existing program as known, so existing work keeps running; afterwards a program enters
  the record only through an approved brief, an approved addition, `accept-existing` or
  adoption. `eligian init` writes the first record without its own `main.eligian`, so the
  starter's first gated call is `brief-required`.
- **Additions.** Edits inside an existing presentation are free. A new view (a timeline name
  that is not known), a new language or a first `extensions` block is an addition: the tools
  refuse with `addition-not-briefed` and a short scoped round. The agent runs it with
  `scope: { addition: 'view' | 'language' | 'host-module', name }` through the same actions; the
  answers go into an `## addition` section of `BRIEF.md`.
- **Adoption.** A presentation built without a brief can get one when you ask for it
  (`scope: 'adopt'`): what the code settles (views, navigation, providers, languages, assets,
  host module, keys, controls) is read as facts, and only the rest is asked. Where the code and
  an answer disagree, the reply says so and you decide. Confirming an adopted brief while a
  `STORYBOARD.md` exists also approves it (signed `existing-storyboard`). Until the adopted brief
  is approved the program stays existing work.
- **The CLI warning.** `eligian check`, `compile`, `smoke`, `fmt` and `dev` print one line on
  stderr for a program whose brief is not approved, or that is not in the record, for example
  `eligian: main.eligian — BRIEF.md is open; the open questions: eligian_brief {"action":"status","directory":"."}`.
  The exit code and stdout do not change, so scripts and CI are unaffected; with no record, an
  ungoverned program prints nothing.
- **`ELIGIAN_STATE_DIR`.** The signatures use a key per user and machine, `brief-key` in the
  state directory outside the project: `ELIGIAN_STATE_DIR` when set, else
  `%LOCALAPPDATA%\eligian` on Windows, `~/Library/Application Support/eligian` on macOS,
  `$XDG_STATE_HOME/eligian` (default `~/.local/state/eligian`) elsewhere. A brief signed on
  another machine is asked to be confirmed again. If you set `ELIGIAN_STATE_DIR`, set it where
  Claude Code runs (the environment you start it from), not only in the server entry's `env`:
  the plugin hook is started by Claude Code, not by the server, and with a different key it
  cannot verify an approved brief, so it blocks every new program.

#### Resources and the prompts

Every docs chunk is also an MCP resource, `eligian://docs/<id>` (`text/markdown`: the chunk's
title and body, with its card as the description; the ids are those of `eligian_docs`). A client
that supports resources lets you attach one to a message by @-mention, for example
`@eligian:eligian://docs/storyboard` in Claude Code.

The prompt `new-presentation` takes one argument, `idea`, and lays out the whole workflow: the
brief interview with `eligian_brief` (rounds, `confirm`), the storyboard, decisions and
project-layout docs, `STORYBOARD.md` and its `approve-storyboard`, `eligian_init`,
`eligian_project`, the layout and CSS, then the timelines with `eligian_operations` lookups,
`eligian_check` to 0 errors and 0 warnings, `eligian_compile` with `explain`,
`eligian_verify` with a scenario per interaction, `eligian_look`, `eligian dev` (reading
`.eligian/dev-errors.json`), and a last comparison with the storyboard. In Claude Code:

```text
/mcp__eligian__new-presentation "a two-minute intro to tides, with a chapter menu"
```

The prompt `add-to-presentation` takes one argument, `addition` (what to add, in your own
words), for an existing presentation: `eligian_project` on the program, then the decision
whether it is an addition (a new view, a new language or a first host module) or an edit that
needs no interview, the scoped brief interview with `eligian_brief` and its storyboard section,
then the code, `eligian_check`, `eligian_verify` and `eligian_look`:

```text
/mcp__eligian__add-to-presentation "a French translation"
```


## See how a project hangs together: `eligian project`

```bash
eligian project examples
```

lists every program with its libraries and files, and every library with the programs that
use each of its actions. At the end are the ten biggest actions, with their operations,
nesting and parameters, and the ten timelines with the most events. Before you change something that is shared, ask what it reaches:

```bash
eligian project --touches fadeIn
```

shows the actions that use `fadeIn`, and per program the timelines and events that reach it,
with their lines. `--touches` takes the name of an action, or a file: a library, a layout, a
stylesheet or a picture. The folder is the current directory unless you name one, and
`--format json` gives the same for a script. Exit code **2** when nothing has that name.

## Options

```
Usage: eligian [compile] [options] <input>
       eligian check [options] <patterns...>
       eligian fmt [--check | --write] [--format text|github] <patterns...>
       eligian dev [--port <n>] [--open] <inputs...>
       eligian present [--audience <bundle>] [--speaker] [--port <n>] [--host <address>] <bundle>
       eligian smoke [--strict] [--format pretty|github|json|ndjson] [--timeline <name>]...
                     [--step-timeout-ms <n>] [--scenario <file>] [--determinism]
                     [--trace <filter>] <patterns...>
       eligian look [--at <seconds>] [-o <directory>] [--size <w>x<h>] [--timeline <name>]
                    [--route <name>] [--language <code>] [--type png|jpeg]
                    [--format pretty|json] [--browser <file>] <input>
       eligian a11y [--timeline <name>]... [--size <w>x<h>] [--language <code>]
                    [--format pretty|github|json] [--browser <file>] <patterns...>
       eligian render [-o <file>] [--size <w>x<h>] [--fps <n>] [--from <seconds>] [--to <seconds>]
                      [--timeline <name>] [--route <name>] [--language <code>] [--no-sound]
                      [--hide <selector>] [--keep-controls] [--browser <file>] [--force]
                      [-q] <input>
       eligian init [dir] [--template blank|chapters|video|library] [--title <title>] [--force]
                    [--client <client>]... [--no-agents]
       eligian agents setup [dir] [--client <client>]...
       eligian mcp [--print-config <claude|cursor|vscode|codex>]
       eligian brief gate             (the Claude Code plugin hook's command; reads stdin)

Eligian DSL compiler - compile .eligian files to Eligius JSON

Arguments:
  input                       input .eligian file

Options:
  -V, --version               output the version number
  -o, --output <file>         output file (default: <input>.json, use "-" for stdout);
                              with --bundle, the output directory (default: <input>.bundle)
  --check                     syntax check only (do not generate output)
  --minify                    minify JSON output (no whitespace); with --bundle, minify
                              the bundle JS and CSS
  --no-optimize               disable optimization passes
  -v, --verbose               verbose logging
  -q, --quiet                 suppress success messages
  --bundle                    create standalone bundle instead of JSON
  --inline-threshold <bytes>  image inlining threshold in bytes (default: 51200)
  --sourcemap                 generate source maps in bundle
  --speaker                   with --bundle, also write speaker.html: your notes, the time and
                              the controls of the presentation
  --eligian-map               also write <output>.eligian-map.json: every compiled action and
                              operation with its .eligian source location (for tools that
                              report Eligius runtime errors against the source)
  --force                     overwrite existing output directory
  -h, --help                  display help for command
```

## Exit Codes

- **0**: Compilation successful
- **1**: Compilation error (syntax error, validation error, type error, asset error), a failed
  bundle (for example an existing output directory without `--force`) or an invalid option
  combination
- **3**: I/O error (file not found, permission denied, an output path that is the input file)

## Examples

> Note: a timeline is `timeline "<name>" in "<container>" using <provider>`.
> Timeline events are `at <start>..<end> <action>`, where `<action>` is either a
> custom action call or an inline endable block `[ start ops ] [ end ops ]`
> (built-in operations cannot be placed bare under `at`). CSS selectors and class
> names are validated against the CSS you import with `styles`, so that import is
> required for any example that selects elements or toggles classes.

### Video Annotation

```eligian
styles "./styles.css"   // must define #player, #play, #title, #content, .visible

init [
  on click "#play" toggle   // browsers play no video before a click
]

timeline "annotations" in "#player" using video from "presentation.mp4" {
  at 0s..5s [
    selectElement("#title")
    addClass("visible")
  ] [
    selectElement("#title")
    removeClass("visible")
  ]

  at 5s..10s [
    selectElement("#content")
    addClass("visible")
  ] [
    selectElement("#content")
    removeClass("visible")
  ]
}
```

Compile:
```bash
eligian video-annotation.eligian
```

### Presentation

```eligian
styles "./styles.css"   // must define #app, .slide-1, .slide-2, .active

timeline "slides" in "#app" using raf {
  at 0s..3s [
    selectElement(".slide-1")
    addClass("active")
  ] [
    selectElement(".slide-1")
    removeClass("active")
  ]

  at 3s..6s [
    selectElement(".slide-2")
    addClass("active")
  ] [
    selectElement(".slide-2")
    removeClass("active")
  ]
}
```

Compile:
```bash
eligian presentation.eligian
```

## Error Reporting

The CLI provides helpful error messages with:
- Source location (line and column)
- Code snippet showing the error
- Hints for fixing common issues

Example error output (an unknown CSS class, with a "did you mean?" suggestion):

```
Compilation failed:

Validation Error: Unknown CSS class: 'visble'. Did you mean: visible?
  at 6:14

  4 |   at 0s..5s [
  5 |     selectElement("#title")
> 6 |     addClass("visble")
                   ^^^^^^^^
  7 |   ] []
  8 | }
```

## Development

In the repository (pnpm only), from the root:

### Build

```bash
pnpm build
```

### Test

```bash
pnpm -C packages/cli test
```

## Related Packages

- **@eligian/language**: Core language and compiler
- **eligian** (`packages/extension`): VS Code extension for Eligian

## License

See LICENSE file in the root of the repository.
