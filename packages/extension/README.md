# Eligian VS Code Extension

VS Code extension for the Eligian DSL - providing language support for `.eligian` files.

## Features

- **Syntax Highlighting**: Full syntax highlighting for Eligian DSL
- **Language Server**: Powered by Langium for intelligent language features
- **Validation**: Real-time error checking and semantic validation
- **Compilation**: Compile `.eligian` files directly from VS Code
- **Diagnostics**: View errors and warnings in the Problems panel
- **Live Preview**: Interactive preview with Eligius engine integration, with a scrubber and time readout, a timeline picker and a language picker
- **Selectors through actions**: string literals passed to an action parameter that ends up as a selector or class name are checked (and completed) like those passed to operations; selectors may use ids and classes of the imported CSS and of the layout HTML; *Change to '…'* quick fix for suggestions; a warning for a selector that no element of the layout matches and that the program does not create, and an error when an operation cannot work with the kind of element, such as `getFormData` on a `<div>`
- **Messages between presentations**: open the preview of two programs with the same `channel` and they hear each other. The row *Send message* under the controls sends one by hand, to try a program without the other
- **Host modules**: `extensions "./host.ts" { operation trackEvent(eventName: string) … }` declares your own operations, controllers, functions, renderers (`renderer Globe`, drawn on a canvas by a `CanvasController`) and choreographies (`choreography Hop`, a GSAP animation that `runChoreography` runs), and with `setup` a function that gets the engine before it starts; they are validated, completed and shown in signature help like Eligius' own. In a trusted workspace with `eligian` installed, the declarations are compared with the TypeScript types of the module, and types that they leave out come from it. In a trusted workspace the preview bundles the module (esbuild, built in: no Node.js needed) and runs it, and saving it reloads the preview; in an untrusted workspace its operations do nothing, and a declared renderer is a stand-in that draws nothing
- **Player controls**: `PlayToggleController`, `ScrubberController`, `PositionTextController`, `ProgressbarController` and `LanguageController` are Eligius' own play button, slider, clock, progress bar and language picker, and `CssParameterController` writes CSS variables from the timeline; all with completion, hover and checks, and they work in the preview (which does not remember the chosen language, as a bundle does)
- **GSAP animations**: `tween({ opacity: 0 })` in a timeline event follows pause and seek; install GSAP in your project (`npm install gsap`, [licence](https://gsap.com/standard-license)). The preview runs that copy in a trusted workspace; the extension does not contain GSAP
- **Canvas**: renderer completion in `addController("CanvasController", …)` and parameter-target completion in `setParameter` / `animateParameter`; checks of pinned-label anchors and of where `animateParameter` is placed; Go to Definition and hover on a shader import (`import globeFrag from "./globe.frag"`); saving a shader file recompiles the preview
- **CSS / HTML navigation**: Go to Definition (Ctrl+Click, F12) on a class or id in a selector or class-name string (`addClass("on")`, `selectElement(".card.on")`, an action argument, `target`, `with`, `on click`, the timeline container) opens its CSS rule and its elements in the layout HTML; *Eligian: Find Eligian References* (context menu in CSS and HTML files) lists the .eligian strings that use the class or id under the cursor; CSS rules show "N Eligian references" (setting `eligian.codeLens.cssReferences`)
- **Misspelled calls**: an unknown action or operation gets suggestions from the program's own and imported actions and the built-in operations, with a *Change to '…'* quick fix
- **Insert selectElement**: when an operation needs a selected element and none is selected, a quick fix inserts `selectElement("…")` (or adds `target "…"` to an `at` event calling an action)
- **Timeline names as symbols**: Go to Definition, Find References and Rename between a timeline and the `navigate "<name>"` targets that switch to it; timeline-name completion after `navigate`; *Change to "…"* / *Create timeline "…"* quick fixes for an unknown target
- **New Presentation**: *Eligian: New Presentation…* (Command Palette) writes a starter project (blank, chapters, video or library) into a folder you pick and opens it with the preview (except the video starter, whose video you add first); the same starters as `eligian init`
- **Interactions**: `on <event> "<sel>" navigate | play | pause | toggle | stop | seek <time> | run <action>(…)` and `on key "ArrowRight" <verb>`, with DOM event and key completion (an unknown event is a warning with suggestions, an unknown key an error) and label support in `seek intro.end`
- **Routes and deep links**: `route "<name>" at <time>` in a timeline names a place that `navigate to route "<name>"` and a route menu go to, and that a deep link (`#/<name>`) opens in the bundle; route names are completed and checked, hover and the Outline show the resolved position, the timeline view marks it, and `▶ Preview from` above a route starts the preview there
- **Presentations that send each other messages**: `message vote(answer: string)` in a shared library, `channel "<name>"` in each program, `send vote("A")` and `on message vote action …`: a big screen that shows what people answer in another window, checked on both ends (`examples/live-quiz`)
- **Format Document**: whitespace-only formatting (indentation of multi-line `[ ]` / `{ }` blocks, `] [`, spacing around operators, keywords and commas, `5s`); comments are kept. The same rules as `eligian fmt`
- **Runtime errors in the source**: an error the Eligius engine reports while the preview runs is shown on the failing operation (Problems view, source `eligius-runtime`) with a *Go to Source* notification, also inside called actions and imported libraries
- **Outline, breadcrumbs and Go to Symbol** (Ctrl+Shift+O): each timeline lists its `on enter` / `on leave` blocks and events (`at 0s..6s`, `sequence 0s..46s ×6` with its items, `stagger 22s..23.9s ×3`) with their resolved times, labels, the first text they show and the calls they make; next to them the actions, event actions, constants and named imports
- **Timeline view** (panel *Eligian* → *Timeline*, or *Eligian: Show Timeline View*): a swimlane per timeline of the active .eligian file, a bar per event (`at` events, sequence items, stagger items) at its resolved time, events that run at the same time below each other, and the preview's playhead. Click a bar to see its source, double-click it to preview from its start. What an event starts and is not done at its end (a long `animate` or `wait`) is a thin line after its bar. Drag it, or one of its edges, to change its times in the source: `intro.end + 2s` stays attached to `intro`, everything attached moves along, and a drag is one undo step. A bar stays in its row: what it overlaps is shown below it. An open range (`at 2s..`) gets an end when you drag its right edge (`at 2s for 4s`). Hold Alt for free movement, press Escape to cancel. Drag a route or mark by its name. Ctrl + scroll wheel zooms in for more precise times, *Fit* shows the whole timeline again. With the keyboard: click a bar, or go to a timeline's bars with Tab; the arrow keys go to another bar, Space takes the bar (S only its start, E only its end), the arrow keys move it (Shift: ten steps, Ctrl: 0.01 s), Space lets go and Escape puts it back; Enter goes to the source, Ctrl + Z undoes
- **Live playhead**: while the preview plays, the running events are marked in the editor (setting `eligian.preview.highlightActiveEvents`)
- **Eligius lint**: a moment after you stop typing, every program without errors is also checked by Eligius' own configuration lint over its compiled JSON (compiled in memory, nothing is written). Findings show at the source line and in Problems (source 'Eligius lint'), for example `scrollToElement(200, "nowhere")` (not an allowed `block`), also in the library whose action they are in; the same check as `eligian check` (setting `eligian.validation.eligiusLint`)
- **CSS check**: the stylesheets of a program are checked too, at their own lines (source 'Eligian CSS'): properties that do not exist (`colr`), invalid values (`width: 10pz`), custom properties and animations that nothing has, mistyped at-rules and media features, and classes that nothing uses, which are faded. The same check as `eligian check`; a change in a stylesheet shows when you save it (setting `eligian.validation.css`)
- **HTML check**: the layout, HTML imports and the texts of `setElementContent` (source 'Eligian HTML'): tags that are not closed, elements that the browser puts somewhere else, mistyped attributes, an id that the page has already, and a `for` or `aria-labelledby` that points to nothing. The same check as `eligian check` (setting `eligian.validation.html`)
- **Accessibility check**: what the source can tell about who watches with a keyboard, a screen reader or less motion, at its place in the program, the layout or the stylesheet (source 'Eligian accessibility'): images without `alt`, controls without a name, `on click` on something that is no control, a focus outline that is removed, movement without a `prefers-reduced-motion` rule, `setFocus` in a timed event. The same check as `eligian check` (setting `eligian.validation.accessibility`)
- **What nothing uses** fades out: imports, actions, constants, parameters, event labels, declarations of a host module and translations, over the whole folder that is open, with a quick fix *Remove '…'*. A picture, stylesheet or other file that no program uses is a warning in Problems. The same as `eligian check`. (setting `eligian.validation.unused`)
- **What is written twice, and actions in the wrong place or too big**: information at three or more operations in a row that are also somewhere else with other values, at the same action in two programs, at an action of a shared library that one program uses, and at an action with more than 25 operations, more than 5 parameters or a nesting deeper than 3 (settings `eligian.validation.duplicates`, `eligian.validation.structure` and `eligian.validation.complexity`)
- **Hints**: information at what is allowed and probably not meant, such as `wait(2)`, which is 2 milliseconds and not 2 seconds (with a quick fix), an element that is selected for nothing, an event or action that does nothing, the same interaction twice, and a result that nothing uses (setting `eligian.validation.hints`)
- **Review**: what goes wrong while a presentation runs (source 'Eligian review'), such as a class or a controller that nothing removes, a change that a seek does not undo, and a picture, film or captions file that does not exist. The same as `eligian check` (setting `eligian.validation.review`)
- **Keep a warning quiet** with a comment on the line above, such as `// eligian-ignore unused-action`. It works for every warning in an `.eligian` file, not for errors
- **Preview from here**: `▶ Preview` / `▶ Preview from 22s` CodeLenses above timelines, timed events, sequence items and stagger blocks open the preview at that time and play (setting `eligian.codeLens.preview`)
- **Render Video**: *Eligian: Render Video…* (Command Palette or context menu) makes an MP4 of the open presentation, with its sound. It asks for the timeline, whether the video starts where the preview is, the size, and where to save it; the progress is in a terminal, where Ctrl+C stops it. It needs Chrome or Edge, and `eligian` 1.10 or later installed in the project (it offers to install it). For the other options, such as the frame rate or a language, use [`eligian render`](https://github.com/rolandzwaga/eligian/tree/main/packages/cli#make-a-video-eligian-render) itself
- **CSS Hot-Reload**: Import CSS files with instant hot-reload (no preview restart)
- **Snippets**: `action`, `endable action`, `on event`, `timeline`, `chapter`, `route` (a route declaration in a timeline), `navigate to route` (a click that goes to a route and plays), `languages`, `library`, `init` (an `init [ … ] [ … ]` block) and `canvas` (a `CanvasController` and a `PinnedLabelController` attached in an `init` block) skeletons
- **Signature help**: typing `(` or `,` in a call shows its parameters (types, optional ones, descriptions from the operation metadata or the action's JSDoc), including a controller's parameters in `addController`
- **Parameter-name inlay hints**: `broadcastEvent(eventArgs: [...], eventName: "go")`; setting `eligian.inlayHints.parameterNames` = `literals` (default), `all` or `none`
- **Types on hover**: of a parameter, a constant, a loop item and a field (`$operationdata.dimensions.width: number`). A parameter without a type shows what its action uses it for. A number shows its unit and its limits, also those of the event it is in (`ms: milliseconds, 0 to 1000 in this event`), and an id or class the elements of the layout that have it (`#a: <div>`)
- **Quick fixes for numbers**: a step that is longer than its event can be made shorter, or the event longer; `500` in a `tween` becomes `500ms`; a number outside its limits becomes the nearest one inside them
- **Completion from the types**: the fields after `@@card.` and `$operationdata.`, and in a call of an operation or an action of your own the values of a fixed list and the fields of an object. Where an operation needs a form, a button or another kind of element, the elements of the layout that are one go first; the rules of `validateForm` get the fields of the form
- **Add type**: a code action on a parameter without a type, which writes down what the action uses it for
- **Type inlay hints**: the same type after such a parameter, `place(text, how: "overwrite" | "append" | …)`; setting `eligian.inlayHints.parameterTypes`
- **Time inlay hints**: absolute times the compiler computes, shown in place: `‹5s..15s›` after each sequence item, `‹22s..23.8s ×3›` after a stagger block, the resolved range of relative, computed or `for` ranges, and the inferred duration on a timeline header without `duration`. Times that depend on runtime values show no hint. Settings `eligian.inlayHints.sequenceTimes`, `staggerTimes`, `computedTimes` and `timelineDuration` (all on by default)
- **Timeline event completion**: inside a timeline, `at … for … [ ]` (starting where the previous event ends), `sequence { }` and `stagger … with …`

## Installation

### From the Marketplace

Search for "Eligian" in the Extensions view, or run:

```bash
code --install-extension rolandzwaga.eligian
```

### From VSIX

```bash
code --install-extension eligian-<version>.vsix
```

## Usage

### Opening Files

Simply open any `.eligian` file in VS Code. The extension activates automatically and provides:

- Syntax highlighting
- Error detection
- Autocompletion (operations, actions, CSS classes, events, timeline events) and snippets
- Hover information

### Compiling

To compile an Eligian file:

1. Open a `.eligian` file
2. Open the Command Palette (`Ctrl+Shift+P` or `Cmd+Shift+P`)
3. Run command: **"Eligian: Compile Current File"**

Or right-click in the editor and select **"Eligian: Compile Current File"** from the context menu.

The compiled JSON output will be written to a `.json` file with the same name, and opened in a split view.

## Language Features

### Syntax Highlighting

Full syntax highlighting for:
- Keywords (`timeline`, `video`, `audio`, `raf`, `scroll`, `keyboard`)
- Time ranges (`0..5`)
- Strings and numbers
- Property chains (`$scope.foo`)
- Operation calls (`selectElement`, `addClass`, etc.)
- Comments (`// line comment`, `/* block comment */`)

### Validation

Real-time validation catches errors as you type:
- Missing timeline
- Invalid time ranges
- Unknown operations
- Invalid parameter counts
- Type mismatches
- Missing dependencies

### Diagnostics

Errors and warnings appear in:
- The editor (red/yellow squiggles)
- The Problems panel
- Hover tooltips

## Example

Create a file `example.eligian`:

```eligian
styles "./styles.css" // defines #stage, #title, #content and .visible

timeline "main" in "#stage" using raf {
  at 0s..5s [
    selectElement("#title")
    addClass("visible")
  ] [
    selectElement("#title")
    removeClass("visible")
  ]

  at 5s..10s [
    selectElement("#content")
    animate({ opacity: 1 }, 1000)
  ]
}
```

The extension will:
- Highlight syntax
- Validate operations (`selectElement`, `addClass`, `animate`)
- Check parameter types
- Show errors if any

## CSS Styling with Hot-Reload

Import CSS files to style your Eligius presentations. Changes to CSS files are automatically reloaded in the preview without restarting the timeline.

### Importing CSS

Use the `styles` keyword to import a CSS file (one `styles` import per file); further CSS files are named imports:

```eligian
// Import a CSS file
styles "./styles/main.css"

// More CSS files (loaded in order, after the styles import)
import theme from "./styles/theme.css"
import animations from "./styles/animations.css"

timeline "main" in "#stage" using raf {
  at 0s..5s [
    selectElement("#title")
    addClass("fade-in")  // CSS class from animations.css
  ] [
    selectElement("#title")
    removeClass("fade-in")
  ]
}
```

### Hot-Reload

When you save changes to imported CSS files:
- ✅ CSS reloads right after the save (changes are debounced for 300 ms)
- ✅ Timeline continues playing (no restart)
- ✅ Element states preserved
- ✅ Works with multiple CSS files

### CSS Features

**Supported**:
- Relative paths (resolved from `.eligian` file location)
- Images and fonts in CSS (`url()` paths automatically resolved)
- Multiple CSS files (loaded in order)
- Standard CSS syntax

**Error Handling**:
- Clear notifications if files are missing
- "Open File" button to quickly fix paths
- Preview stays functional with previous valid CSS
- Rate-limited notifications (max 3 per minute per file)

### Example with CSS

Create `styles/main.css`:
```css
#stage {
  position: relative;
}

#title {
  font-size: 48px;
  color: dimgray;
}

.fade-in {
  animation: fadeIn 1s ease-in;
}

@keyframes fadeIn {
  from { opacity: 0; }
  to { opacity: 1; }
}
```

Create `presentation.eligian`:
```eligian
styles "./styles/main.css"

timeline "main" in "#stage" using raf {
  at 0s..5s [
    selectElement("#title")
    addClass("fade-in")
  ] [
    selectElement("#title")
    removeClass("fade-in")
  ]
}
```

**Result**: Open preview, see styled content. Edit CSS, see changes instantly without restarting timeline!

## Visual Locale Editor

The extension includes a visual editor for managing translation locale files used with Eligius's `LabelController` and the player controls.

### Opening the Editor

1. Create or open a locale JSON file whose name contains `locale` (e.g., `locales.json`)
2. Right-click the file, select **"Open With…"** and pick **"Locale Editor"**
3. Or, in a `.eligian` file, Ctrl+Click the path of a `locales "./locales.json"` import, or put the cursor on that line and run **"Eligian: Edit Locales"** (Command Palette or editor context menu)

### Editor Features

**Tree View Navigation**:
- Translation keys displayed in a hierarchical tree (e.g., `nav.home.button`)
- Expand/collapse branches for easy navigation
- Click a key to select and edit its translations

**Multi-Locale Support**:
- Each locale (e.g., `en-US`, `nl-NL`) displayed as a column
- Inline editing for translations
- Add new locales with the "+ Locale" button

**Key Management**:
- Add new translation keys with dot-notation (e.g., `nav.contact`) with the "+ Key" button
- Rename or delete the selected key with the buttons next to it; the programs that use the key are listed first

### File Format

An object with an entry per locale (Eligius' `ILocalesConfiguration`):

```json
{
  "en-US": {
    "nav": {
      "home": "Home",
      "about": "About"
    }
  },
  "nl-NL": {
    "nav": {
      "home": "Thuis",
      "about": "Over"
    }
  }
}
```

A list of label groups (`[{ "id": …, "labels": […] }]`), an older format, is no longer supported: the editor says so and offers the text editor.

### Validation

- A new key can have letters, digits, underscores and hyphens, with dots between its parts
- A locale is a language code like `en-US` or `fil-PH`
- Ctrl+S in the editor marks empty translations and still saves; a locale with a wrong code is not saved

### Using Locales in Eligian

Import locale files in your `.eligian` code:

```eligian
languages {
  * "en-US" "English"
    "nl-NL" "Nederlands"
}
locales "./locales.json"
styles "./styles.css"

timeline "main" in "#stage" using raf {
  at 0s..5s [
    selectElement("#title")
    addController("LabelController", "nav.home")
  ]
}
```

A `locales` import needs a `languages` block. The `LabelController` renders the translation in the selected element for the current language, and renders it again when the language changes.

## Compilation Output

When you compile, the extension:
1. Validates your code
2. Runs the compiler
3. Writes the output `.json` file
4. Opens the JSON in a split view
5. Shows any errors in the Output panel

## Coding agents (MCP)

The extension registers the Eligian MCP server for Copilot agent mode automatically. It gives the agent twelve `eligian_*` tools: `brief` (the interview before anything is written), `docs`, `operations`, `check`, `fmt`, `init`, `compile`, `project`, `smoke`, `verify` (check, format and play in one call), `look` (pictures of the presentation) and `inspect` (the page of a running `eligian dev`). The tools come from the `eligian` version in your folder; 1.11 or later has all of them. You do not need a `.vscode/mcp.json` file; the server appears in **MCP: List Servers** as **Eligian**.

### Getting started

1. Open your presentation folder and trust it when VS Code asks.
2. Install the `eligian` CLI in the folder: click **Install** on the notification, or run `npm install --save-dev eligian` (a project from *Eligian: New Presentation…* already lists it in `package.json`; run `npm install`).
3. Open the Chat view (Ctrl+Alt+I) and choose **Agent** in the mode picker.
4. Click **Configure Tools** in the chat input and check that the **Eligian** tools are ticked.
5. If the server is not running, run **MCP: List Servers**, pick **Eligian** and choose **Start Server**.

**How the agent works with it.** For a new presentation, type `/` in the chat input and pick the Eligian server's **new-presentation** prompt with your idea, or simply describe what you want. The agent first interviews you with `eligian_brief`: a few questions per round, each with a recommended answer, and it looks up facts itself instead of asking you. The answers go into `BRIEF.md` next to the program. You confirm the brief and approve the storyboard in a dialog that VS Code shows; the agent cannot do that for you. Until then, the tools that generate or check a new program refuse it. Programs that already existed when the server first ran in the folder are not affected. To add a timeline, a language or a host module to an approved presentation, use the **add-to-presentation** prompt, which runs a short interview for just that addition.

### Details

**Requirement.** The server is the `eligian` CLI package, version 1.1 or later (on npm, 1.2.0 is the first), installed in the folder's own `node_modules` (`<folder>/node_modules/eligian/bin/cli.js`). The extension runs that copy, so the tools match the version your project builds with. When a folder has an older `eligian`, or has `.eligian` files but no `eligian` package, a notification asks to install it, with **Install** and **Don't Ask Again**. It is shown at most once per window, and **Don't Ask Again** turns it off for that workspace. Once the install finishes, the server appears without a reload.

**What Install runs.** **Install** opens a terminal in the folder and runs one command. The package manager is the one of the nearest lockfile (`pnpm-lock.yaml`, `yarn.lock`, `bun.lock` / `bun.lockb`, `package-lock.json`) or `packageManager` field in a `package.json`, found by walking up from the folder; with neither, npm. The command is `<pm> add -D eligian@^1.1` (for npm: `npm install --save-dev eligian@^1.1`). When the folder's `package.json` already declares an `eligian` range that admits 1.1, it is the plain `<pm> install` instead. If a lockfile still pins `eligian` 1.0.x under such a range, the plain install keeps 1.0.x; run `<pm> add -D eligian@^1.1` yourself.

**Settings.** `eligian.mcp.enabled` (default `true`) turns the registration off for a folder, for example when you use your own server or none. `eligian.mcp.command` (default `node`) is the program that runs `cli.js mcp`; set it to an absolute path of `node` when `node` is not on the editor's PATH.

**Trust.** Nothing is registered, and no install prompt is shown, in an untrusted workspace, because the server runs code from the workspace's `node_modules`. `eligian.mcp.command` is a restricted setting there: a value from the workspace's own settings is not used until you trust the workspace.

**Your own server wins.** When you configured an Eligian server yourself, the extension registers nothing for that folder: a server under the key `eligian`, or a stdio server that runs an Eligian `cli.js` (`…/eligian/bin/cli.js mcp`) or `npx eligian mcp`, in the folder's `.vscode/mcp.json`, in the folder's `mcp` settings, or in the workspace-level `mcp` configuration (which covers every folder). The user-profile `mcp.json` is not read, so a server you added there runs beside the extension's.

**Multi-root workspaces.** Each workspace folder that qualifies gets its own server, named `Eligian (<folder>)`, started in that folder. Only the folder's own `node_modules` counts: for an `eligian` installed in a sub-folder, open that sub-folder as a workspace folder or add it to `.vscode/mcp.json`.

**Cursor.** In Cursor the extension registers the same server through Cursor's own MCP extension API instead. Cursor gives a registered server no working directory, so the server works from absolute paths and the MCP roots the client sends rather than from the folder it was started in.

### Other agents

The extension registers the server only for Copilot and Cursor. For any other agent, register the `eligian` CLI in the project yourself (after `npm install -D eligian`):

| Agent | Setup |
|---|---|
| **Claude Code** | `npx eligian agents setup` (writes `.mcp.json` and `CLAUDE.md`), or the plugin: `/plugin marketplace add rolandzwaga/eligian`, then `/plugin install eligian@eligian` |
| **Codex** | `npx eligian agents setup --client codex` (writes `.codex/config.toml`) |
| **Any other MCP client** | `npx eligian mcp --print-config claude` prints a stdio server entry (`mcpServers` JSON) to paste into its config |

`eligian agents setup` also writes an `AGENTS.md` with the Eligian instructions, and merges into existing files without touching other servers. Setup by hand, the files per client and the MCP registry entry are in [Use with coding agents](https://github.com/rolandzwaga/eligian/blob/main/packages/cli/README.md#use-with-coding-agents-eligian-mcp) in the CLI README.

## Configuration

The extension works out of the box. The MCP registration (see [Coding agents (MCP)](#coding-agents-mcp)) has two settings:

| Setting | Default | What it does |
|---------|---------|--------------|
| `eligian.mcp.enabled` | `true` | Register the Eligian MCP server for Copilot agent mode in folders that have `eligian` 1.1 or later installed. Turn off to use your own `.vscode/mcp.json` or no server. |
| `eligian.mcp.command` | `node` | The program that runs `<folder>/node_modules/eligian/bin/cli.js`, for the MCP server and for *Eligian: Render Video…*, for example an absolute path to `node.exe`. Empty means `node`. Restricted in an untrusted workspace. |

The other `eligian.*` settings (validation, CodeLens, inlay hints, preview) are listed under **Settings → Extensions → Eligian**.

## Troubleshooting

### Extension Not Activating

- Ensure the file has `.eligian` extension
- Check VS Code Output panel → "Eligian" for logs
- Try reloading VS Code window

### Compilation Errors

- Check the Output panel → "Eligian Compiler" for detailed error messages
- Verify your syntax matches the Eligian grammar
- Ensure all operations are valid Eligius operations

### Eligian MCP Server Not Starting

- `node` is not on the editor's PATH (common when the editor is started from a desktop shortcut, or `node` comes from a version manager): set `eligian.mcp.command` to the absolute path of `node`.
- No **Eligian** server in **MCP: List Servers**: the folder needs `eligian` 1.1 or later in its own `node_modules`, a trusted workspace, `eligian.mcp.enabled` on, and no Eligian server of your own in `.vscode/mcp.json` or the `mcp` settings.

### Language Server Issues

- Reload VS Code window (`Ctrl+Shift+P` → "Reload Window")
- Check for conflicting extensions
- Verify extension is enabled

## Development

### Building the Extension

```bash
pnpm build   # from the repository root
```

### Packaging

```bash
pnpm -C packages/extension run package
```

This runs the production build (minified, no source maps) and writes `eligian-<version>.vsix`. Only the files the extension needs at runtime go in: `.vscodeignore` is an allow-list, and `build-output.spec.ts` checks it.

### Debugging

1. Open the repository root in VS Code and build it (`pnpm build`)
2. Press F5 (launch configuration **Run Extension** in `.vscode/launch.json`) to launch Extension Development Host
3. Open a `.eligian` file in the new window
4. Use Debug Console to see logs

## Related Packages

- **@eligian/language**: Core language and compiler
- **eligian** (npm, `packages/cli`): Command-line compiler

## License

See LICENSE file in the root of the repository.
