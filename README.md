# Eligian: DSL & Compiler for Eligius Story Telling Engine

[![License: MIT](https://img.shields.io/badge/License-MIT-yellow.svg)](https://opensource.org/licenses/MIT)
[![TypeScript](https://img.shields.io/badge/TypeScript-7.x-blue.svg)](https://www.typescriptlang.org/)
[![Node.js](https://img.shields.io/badge/Node.js-22.x-green.svg)](https://nodejs.org/)

**Eligian** is a domain-specific language (DSL) and compiler for the [Eligius Story Telling Engine](https://github.com/rolandzwaga/eligius). It dramatically reduces the verbosity of Eligius JSON configurations by 70-80% while providing type safety, IDE support, and a more intuitive syntax for creating timeline-based interactive presentations.

For a full current spec of the language check [this](./LANGUAGE_SPEC.md)

> **📝 File Extension**: Eligian programs use the **`.eligian`** file extension (e.g., `my-timeline.eligian`).

**Status:** Eligian is production ready. The CLI is published on [npm](https://www.npmjs.com/package/eligian) as `eligian` and the editor support on the [VS Code Marketplace](https://marketplace.visualstudio.com/items?itemName=rolandzwaga.eligian). Every change passes CI: type checks, lint, the full test suite with coverage thresholds, and `eligian check`, `smoke` and `fmt` on the examples.

## 🎯 What is Eligius?

[Eligius](https://github.com/rolandzwaga/eligius) is a JavaScript engine that triggers arbitrary functionality according to a timeline provider (video, audio, requestAnimationFrame, etc.). It's designed for:

- **Video annotations**: Overlay text, graphics, or interactive elements synchronized with video playback
- **Presentation software**: Create slide decks with timed transitions and animations
- **Interactive infographics**: Build data visualizations that unfold over time
- **Audio-driven experiences**: Synchronize visuals with audio narration or music

Eligius is **not** a game or animation engine—it's a **Story Telling Engine** focused on narratives structured around time.

## 🚨 The Problem: JSON Verbosity

Eligius is configured entirely through JSON, which becomes unwieldy for complex presentations. Eligian solves this with a concise, readable syntax.

### Example: Before & After

**Before (Eligius JSON)** - verbose and error-prone:
```json
{
  "actions": [
    {
      "name": "fadeIn",
      "startOperations": [
        {
          "systemName": "selectElement",
          "operationData": {
            "selector": "$operationdata.selector"
          }
        },
        {
          "systemName": "animate",
          "operationData": {
            "animationProperties": {
              "opacity": 1
            },
            "animationDuration": "$operationdata.duration"
          }
        }
      ],
      "endOperations": []
    }
  ]
}
```

**After (Eligian DSL)** - clean and intuitive:
```eligian
action fadeIn(selector, duration) [
  selectElement(selector)
  animate({opacity: 1}, duration)
]
```

**70-80% less code**, with the same functionality!

## ✨ Key Features

### 🎨 Concise, Readable Syntax
- **Action definitions**: Define reusable operations with parameters and JSDoc documentation
- **Timeline operations**: more than 80 built-in operations from Eligius (DOM, animation, data, events, etc.)
- **Custom actions**: Call your own defined actions alongside built-in operations
- **Control flow**: `if/else` conditionals, `for` loops, `break/continue` statements
- **Variable references**: Access loop variables (`@@item`), system properties (`@@currentItem`, `@@loopIndex`)
- **Asset imports**: CSS, HTML, and library file imports with validation
- **Event actions**: Runtime event handlers with compile-time validation
- **Routes and deep links**: `route "<name>" at <time>` names a place in a timeline and `navigate to route "<name>"` goes there; in the bundle every route is a deep link (`#/<name>`) and the browser's Back button works
- **Presentations that send each other messages**: `message vote(answer: string)` in a shared library, `channel "<name>"` in each program, `send vote("A")` and `on message vote action …`: a big screen that shows what people answer in another window, checked on both ends (`examples/live-quiz`). Phones in the room join with a QR code: `eligian present dist/stage --audience dist/phone`
- **GSAP animations**: `tween` and host choreographies (`choreography` in `extensions`) animate on the timeline's clock, so pause and seek show the right picture; Flip morphs between views (GSAP is installed by your project)
- **Moments with names**: `at … as intro` and `mark` name a time that other times are attached to (`at intro.end + 2s..`); an open range (`at 5s.. [ start ] [ end ]`) stays until the view is left
- **Player controls**: a play button, a slider, a clock, a progress bar and a language picker are built-in controllers, with no JavaScript of your own; `CssParameterController` lets the timeline write CSS variables
- **Canvas rendering**: host renderers on a canvas (`renderer` in `extensions`, `CanvasController`), labels pinned to projected points, `setParameter` / `animateParameter` with easings, shader imports as templates, attached once in an `init` block

### 🔒 Type-Safe Compilation
- **Compile-time validation**: Catch errors before runtime
- **Type checking**: Types are inferred, and followed through actions, lists, objects and `$operationdata`; annotations on action parameters are optional
- **Semantic validation**: Duplicate detection, scope checking, constraint validation
- **Source location tracking**: Error messages show exact line/column with helpful hints

### 🚀 IDE Support via VS Code Extension
- **Syntax highlighting**: Keywords, identifiers, literals beautifully colored
- **Code completion**:
  - ✅ Operation names with descriptions and parameter info
  - ✅ Custom action names with signatures
  - ✅ Event action skeleton generation (for every Eligius timeline event)
  - ✅ Loop variables and system properties
  - ✅ JSDoc template auto-generation (`/**` + Enter)
  - Context-aware filtering (only valid items at cursor position)
- **Live preview**: Compile and preview timelines in real-time with CSS hot-reload
- **Timeline view**: every event as a bar at its time; drag a bar or its edge to change the time in the source
- **Real-time diagnostics**: Error detection as you type
- **CSS validation**: Class name validation with "Did you mean?" suggestions
- **Hover documentation**: View JSDoc, CSS rule locations, and type information

### ⚡ Powerful Compiler
- Built with **Langium** (language workbench), **TypeScript** and **Effect**
- **Multi-stage pipeline**: Parse → Validate → Transform → Type Check → Optimize → Emit
- **Metadata generation**: Auto-generates the operation registry from the operation metadata of the `eligius` package
- **Optimization**: Constant folding, dead code elimination
- **Eligian map**: Maps compiled actions and operations back to their `.eligian` source locations (`--eligian-map`), so runtime errors point at the source

### 🧪 Comprehensive Testing
- Vitest suites across all packages
- Grammar parsing tests
- Semantic validation tests
- Type system tests (Typir integration)
- Compiler pipeline tests
- Code completion tests
- CSS validation tests
- JSDoc documentation tests
- Coverage thresholds enforced in CI

## 📦 Project Structure

Eligian is organized as a **monorepo** with six packages:

```
packages/
├── language/                 # Langium grammar and language server
│   ├── src/
│   │   ├── eligian.langium          # DSL grammar definition
│   │   ├── eligian-validator.ts     # Semantic validation rules
│   │   ├── eligian-completion-provider.ts  # Code completion
│   │   ├── typing/                  # Types of values, arguments and $operationdata
│   │   ├── type-system-typir/       # Checks of imports, constants, if and for (Typir)
│   │   ├── compiler/                # Effect-based compiler (AST → Eligius JSON)
│   │   ├── completion/              # Completion modules
│   │   ├── css/                     # CSS validation and hover
│   │   ├── jsdoc/                   # JSDoc parsing and generation
│   │   ├── lsp/                     # Outline, timeline view, hints, formatting, navigation
│   │   └── __tests__/               # Comprehensive test suites
│   └── package.json
│
├── cli/                      # Command-line compiler (`eligian` on npm)
│   ├── src/
│   │   ├── main.ts
│   │   ├── bundler/                 # Standalone bundles (--bundle)
│   │   ├── check/ dev/ smoke/       # check, dev and smoke commands
│   │   ├── render/                  # render (video) and look (pictures) commands
│   │   └── mcp/                     # MCP server for coding agents
│   └── package.json
│
├── extension/                # VS Code extension
│   ├── src/
│   │   ├── extension/               # Extension entry point
│   │   │   ├── preview/             # Live preview manager
│   │   │   ├── timeline-view/       # Timeline view
│   │   │   ├── locale-editor/       # Visual locale editor
│   │   │   ├── mcp/                 # Registers the MCP server
│   │   │   └── commands/            # Extension commands
│   │   └── language/                # Language server entry point
│   └── package.json
│
├── shared-utils/             # Shared helpers (errors, file loading, path resolution)
│   ├── src/
│   └── package.json
│
├── devtools/                 # Eligius DevTools, a browser extension (https://eligian.dev/devtools/)
│   ├── src/
│   │   ├── agent/                   # Runs in the page, next to the engine
│   │   └── panel/                   # The panel in the browser's developer tools
│   └── package.json
│
└── playground/               # The language server and the compiler in a web worker, for the playground on the website
    ├── src/
    └── package.json
```

## 🏗️ Architecture

### Technology Stack

- **Language**: TypeScript 7 (compiled to JavaScript for Node.js runtime)
- **Grammar Framework**: [Langium](https://langium.org/) 4 - TypeScript-based language workbench
- **Compiler Runtime**: [Effect](https://effect.website/) 4 (typed errors, services and layers)
- **Type System**: [Typir](https://github.com/TypeFox/typir) (with `typir-langium`)
- **Build Tools**: esbuild (fast bundling), Vitest (testing), Biome 2 (linting/formatting), pnpm (workspaces)
- **Target Platform**: Node.js 22.12+ (CLI), VS Code 1.146+ (extension)

### Compilation Pipeline

The compiler uses a **six-stage pipeline**:

```
DSL Source (.eligian)
    ↓
[1] Parse (Langium) → AST
    ↓
[2] Validate → Validated AST (semantic checks, type annotations)
    ↓
[3] Transform → Intermediate representation (constants are folded here)
    ↓
[4] Type Check → Checked representation
    ↓
[5] Optimize → Optimized representation (dead code elimination)
    ↓
[6] Emit → Eligius JSON
```

Each stage has comprehensive error handling with source location tracking.

### Design Principles

Following our [project constitution](.specify/memory/constitution.md):

1. **Simplicity First**: Clear, well-documented code over clever abstractions
2. **Comprehensive Testing**: Unit and integration tests covering all components
3. **Functional Programming**: Immutable external API, internal mutation allowed for performance
4. **Type Safety**: Leverage TypeScript's type system; side effects and errors typed with Effect
5. **Developer Experience**: Clear error messages with source locations and actionable hints

## 🚀 Quick Start

### Prerequisites

- **Node.js**: v22.12 or later (LTS recommended)
- **pnpm**: v12 (pinned via `packageManager` in `package.json`)
- **VS Code**: v1.146 or later (for extension)

### Installation

```bash
# Clone the repository
git clone https://github.com/rolandzwaga/eligian.git
cd eligian

# Install dependencies
pnpm install

# Build all packages
pnpm run build

# Run tests
pnpm test
```

### Your First Eligian Program

Create `example.eligian`:

```eligian
// Import CSS styles (the ids and classes used below are validated against it,
// so styles.css must define #app, #title, #item1, #item2 and #item3)
styles "./styles.css"

// Define a reusable fade-in action
action fadeIn(selector: string, duration: number) [
  selectElement(selector)
  animate({opacity: 1}, duration)
]

// Define a timeline with events
timeline "My First Timeline" in "#app" using raf {

  // Event at 0 seconds: fade in the title
  at 0s..2s [
    fadeIn("#title", 1000)
  ] [
    selectElement("#title")
    animate({opacity: 0}, 500)
  ]

  // Event at 2 seconds: show multiple items with a loop
  at 2s..5s for (item in ["#item1", "#item2", "#item3"]) {
    fadeIn(@@item, 500)
  }

  // Event at 5 seconds: conditional logic
  at 5s..6s if (true) {
    fadeIn("#title", 200)
  }

  // Event at 6 seconds: operations in an inline block
  at 6s..7s [
    wait(200)
    log("Timeline complete!")
  ]
}
```

### Preview in VS Code

The easiest way to see your Eligian program in action:

```bash
# 1. Open example.eligian in VS Code
# 2. Press Ctrl+Shift+P → "Eligian: Preview Timeline" (or Ctrl+K V)
# 3. Edit your file - preview updates in real-time
```

### Compile to Eligius JSON (CLI)

The CLI is published on npm as [`eligian`](https://www.npmjs.com/package/eligian) (`npm install -D eligian`, or run it with `npx`):

```bash
# Compile to Eligius JSON (writes example.json; -o picks the file, "-o -" writes to stdout)
npx eligian example.eligian
npx eligian example.eligian -o dist/config.json

# Report all errors and warnings without writing output
npx eligian check "src/**/*.eligian"

# Build a standalone bundle (index.html + bundle.js) instead of JSON
npx eligian example.eligian --bundle

# Serve the presentation in the browser and rebuild it on change
npx eligian dev example.eligian --open

# Play every timeline without a browser and report what fails at runtime
npx eligian smoke example.eligian

# Make a video (MP4), or pictures at some positions, with the installed Chrome or Edge
npx eligian render example.eligian
npx eligian look example.eligian --at 0,3,6

# Check the accessibility of the page (WCAG 2.2 AA, the Tab key, reduced motion), also in the browser
npx eligian a11y example.eligian

# Create a starter project (templates: blank, chapters, video, library)
npx eligian init my-presentation --template chapters
```

`eligian <file>` is short for `eligian compile <file>`. Run `npx eligian --help` for all commands (also `fmt`, `project`, `present`, `mcp` and `agents`) and `npx eligian <command> --help` for their options.

## 📚 DSL Syntax Overview

### Action Definitions

Define reusable actions with parameters:

```eligian
action fadeIn(selector, duration) [
  selectElement(selector)
  animate({opacity: 1}, duration)
]

// Call the action (from a timeline event or another action)
fadeIn("#title", 500)
```

### Type Annotations (Optional)

Add type hints for better IDE support:

```eligian
action fadeIn(selector: string, duration: number) [
  selectElement(selector)
  animate({opacity: 1}, duration)
]
```

Types are **optional**: a parameter without one is not checked.

### Control Flow

**If/Else Conditionals**:
```eligian
action processItem(item) [
  selectElement(item)
  if (@@loopIndex == 0) {
    addClass("first")
  } else {
    animate({opacity: 0.5}, 200)
  }
]
```

**For Loops**:
```eligian
action animateAll(items) [
  for (item in items) {
    fadeIn(@@item, 500)  // @@item is the loop variable
  }
]
```

**Break/Continue**:
```eligian
for (item in items) {
  if (@@currentItem.skip) {
    continue  // Skip to next iteration
  }
  if (@@currentItem.stop) {
    break  // Exit loop
  }
  processItem(@@currentItem)
}
```

### Variable References

Access system properties with `@@` prefix:

- `@@item` - Current loop variable (alias for `@@currentItem` in loops)
- `@@currentItem` - Current item in a loop
- `@@loopIndex` - Current loop index (0-based)
- `@@loopLength` - In a `for` loop the index of the last item (one less than the number of items), in a `stagger` the number of items

### Built-in Operations

More than 80 operations from Eligius, including:

**DOM Operations**:
```eligian
selectElement(selector)
createElement(elementName, text, attributes)
removeElement()             // removes the selected element
addClass(className)
```

**Animation & Style**:
```eligian
animate(properties, duration)
setStyle(properties)
```

**Data Management**:
```eligian
setData(properties)
setOperationData(properties)
setGlobalData(propertyNames)
```

**Utility**:
```eligian
wait(milliseconds)
log(value)
broadcastEvent(eventArgs, eventName)
```

See the [complete list of Eligius operations](https://github.com/rolandzwaga/eligius/tree/main/src/operation#operations) in the Eligius repository.

### Comments

```eligian
// Single-line comment

/* Multi-line
   comment */
```

## 🎨 VS Code Extension

### Features

- ✅ **Syntax Highlighting**: Keywords, identifiers, literals
- ✅ **Code Completion**:
  - Operation names (more than 80 operations) with descriptions
  - Custom action names with parameter signatures and JSDoc
  - Event action skeletons (every Eligius timeline event, with auto-generated handlers)
  - JSDoc template generation (`/**` + Enter above actions)
  - Loop variables (`@@item`, `@@currentItem`, etc.)
  - Smart sorting (most relevant items first)
- ✅ **Live Preview**: Compile and preview timelines in real-time with CSS hot-reload
- ✅ **Timeline View**: Every event as a bar at its time, with the playhead of the preview; drag to change times
- ✅ **Real-time Validation**: Error detection as you type with helpful hints
- ✅ **Hover Information**:
  - JSDoc documentation on action hover
  - CSS class/ID source locations with rule snippets
  - The type of a parameter, a constant, a loop item and a field, also when it is inferred
- ✅ **CSS Support**:
  - Import CSS files with `styles "./file.css"`
  - Real-time class name validation with "Did you mean?" suggestions
  - Hot-reload CSS changes without restarting timeline
- ✅ **Quick Fixes**: Create a missing CSS class or id, insert a missing `selectElement` (or add a `target`), create a missing locales file or label entry, correct a misspelled action or operation name (*Change to '…'*)

### Installation

Install **Eligian** (`rolandzwaga.eligian`) from the [VS Code Marketplace](https://marketplace.visualstudio.com/items?itemName=rolandzwaga.eligian), or from the Extensions view (search for "Eligian").

### Installation (Development)

1. Open the project in VS Code
2. Press **F5** to launch Extension Development Host
3. Create a `.eligian` file in the development window
4. Start typing to see code completion!

### Usage

**Trigger Code Completion**:
- Type operation name: `sel` → suggests `selectElement`
- Type custom action: Start typing action name → suggests defined actions with JSDoc
- Type `on event ` → triggers event action skeleton completion (Eligius timeline events)
- Type `/**` above an action + Enter → generates JSDoc template
- Type `@@` → suggests loop variables and system properties
- Press `Ctrl+Space` to manually trigger

**CSS Support**:
- Add `styles "./styles.css"` to import CSS files
- Edit CSS file → preview hot-reloads automatically (no timeline restart)
- Typo in class name? → Get "Did you mean?" suggestions with Levenshtein distance

**Compile & Preview**:
- Press `Ctrl+Shift+P` → "Eligian: Preview Timeline" (or `Ctrl+K V`)
- Edit your `.eligian` file - preview updates in real-time
- Edit imported CSS files - styles hot-reload in preview
- Compilation errors shown in preview panel with source locations

## 🤖 Coding Agents (MCP)

`eligian mcp` is a [Model Context Protocol](https://modelcontextprotocol.io) server for coding agents. It interviews you about a new presentation before anything is written, and lets the agent read the Eligian docs, look up operations, and check, compile, format and play what it writes. It can also look at pictures of the presentation, and into the page that `eligian dev` has open.

First add the CLI to your presentation project:

```bash
npm install -D eligian
```

Then register the server with your agent:

| Agent | Setup |
|---|---|
| **VS Code (Copilot agent mode)** | Nothing to do: the Eligian VS Code extension registers the server for every folder that has `eligian` installed. |
| **Cursor** | Nothing to do with the Eligian extension installed. Without it: `npx eligian agents setup --client cursor` |
| **Claude Code** | `npx eligian agents setup` (writes `.mcp.json` and `CLAUDE.md`), or the plugin: `/plugin marketplace add rolandzwaga/eligian`, then `/plugin install eligian@eligian` |
| **Codex** | `npx eligian agents setup --client codex` (writes `.codex/config.toml`) |
| **Any other MCP client** | `npx eligian mcp --print-config claude` prints a stdio server entry (`mcpServers` JSON) to paste into its config |

`eligian agents setup` also writes an `AGENTS.md` with the Eligian instructions, and merges into existing files without touching other servers. For the tools, the files per client, setup by hand and the MCP registry entry, see [Use with coding agents](packages/cli/README.md#use-with-coding-agents-eligian-mcp) in the CLI README.

## 🧪 Development

### Setup

```bash
# Install dependencies
pnpm install

# Build all packages
pnpm run build

# Run tests
pnpm test

# Watch mode (incremental tsc build on changes)
pnpm run watch
```

### Project Scripts

```bash
pnpm run build                    # Build all packages
pnpm run clean                    # Remove build artifacts
pnpm test                         # Run all tests
pnpm run typecheck                # Type-check all packages (tsc -b)
pnpm run check                    # Biome format & lint
pnpm run langium:generate         # Generate Langium AST types
pnpm -C packages/language run generate:metadata   # Generate completion metadata
pnpm -C packages/language run generate:registry   # Generate operation registry
```

### Testing

```bash
# Run all tests
pnpm test

# Run specific package tests
cd packages/language && pnpm test

# Run specific test file
cd packages/language && pnpm test completion.spec.ts

# Watch mode
cd packages/language && pnpm exec vitest

# Coverage report (with the CI thresholds)
pnpm run test:coverage:ci
```

### Code Quality

This project uses **Biome** for formatting and linting:

```bash
# Format and lint (auto-fix)
pnpm run check

# Lint only
pnpm run lint

# CI check (no modifications)
pnpm run ci
```

All code changes must pass Biome checks before commit (Constitution Principle XI).

## 📖 Documentation

- **[Project Constitution](.specify/memory/constitution.md)**: Core principles and guidelines
- **[DSL Grammar](packages/language/src/eligian.langium)**: Complete grammar definition
- **[Language Specification](LANGUAGE_SPEC.md)**: Full language specification
- **[Type System](packages/language/src/typing/README.md)**: Type checking and inference
- **[Completion System](packages/language/src/completion/)**: Code completion modules
- **[CSS Validation](specs/013-css-class-and/)**: CSS class validation with Levenshtein suggestions
- **[JSDoc Support](specs/020-jsdoc-style-comments/)**: JSDoc template generation and hover
- **[Feature Specs](specs/)**: Feature specifications and implementation plans

### Recent Feature Specs

- **[Messages](specs/067-messages/roadmap.md)**: Presentations that send each other messages
- **[Drag to Edit](specs/064-timeline-drag/roadmap.md)**: Change times by dragging in the timeline view
- **[Render](specs/063-render/roadmap.md)**: `eligian render`, a presentation as a video
- **[Eligius DevTools](specs/062-devtools/roadmap.md)**: The browser extension
- **[Routes](specs/061-routes/roadmap.md)**: Routes and deep links
- **[Canvas Rendering](specs/060-canvas-rendering/roadmap.md)**: Host renderers, pinned labels, shaders and the `init` block
- **[Presentation Assistant](specs/059-presentation-assistant/roadmap.md)**: The brief interview of the MCP server
- **[MCP Server](specs/058-mcp-server/roadmap.md)**: `eligian mcp` for coding agents
- **[Interactions](specs/057-interactions/spec.md)**: `on click "<sel>" navigate / play / pause / seek …` and key presses (complete)
- **[Selectors Through Actions](specs/056-selectors-through-actions/spec.md)**: Selector and class name validation through action parameters (complete)
- **[target / with](specs/055-target-and-with/spec.md)**: `target` and `with`, and the *Insert selectElement* quick fix (complete)
- **[Formatter](specs/054-formatter/spec.md)**: Formatter and `eligian fmt` (complete)
- **[Eligian Map](specs/053-runtime-source-map/spec.md)**: Runtime errors located in the source, live playhead (complete)

## 🗺️ Project Status

### Completed Features ✅

- ✅ **Core Language**: Grammar, parser, AST with Langium
- ✅ **Validation**: Semantic validation, scope checking, duplicate detection
- ✅ **Type System**: Inferred types, optional annotations, and checks down to the field
- ✅ **Compiler**: AST → JSON transformation with constant folding optimization
- ✅ **Control Flow**: If/else, for loops, break/continue keywords
- ✅ **Code Completion**: Operations, actions, event skeletons, JSDoc templates
- ✅ **Live Preview**: Real-time compilation and preview with CSS hot-reload
- ✅ **CSS Support**: Import CSS files, class validation, hot-reload
- ✅ **JSDoc**: Template auto-generation and hover documentation
- ✅ **Event Actions**: Runtime event handlers with validation (Eligius timeline events)
- ✅ **Library Imports**: Import actions from `.eligian` library files
- ✅ **Asset Loading**: CSS and HTML file imports with validation
- ✅ **Metadata Generation**: Auto-generated operation registry from the metadata of the `eligius` package
- ✅ **CLI Compiler**: `eligian` on npm (compile, check, fmt, smoke, dev, render, look, init, bundle, MCP server)
- ✅ **Package Publishing**: the CLI on [npm](https://www.npmjs.com/package/eligian), the extension on the [VS Code Marketplace](https://marketplace.visualstudio.com/items?itemName=rolandzwaga.eligian)
- ✅ **Eligian Map**: Compiled actions and operations mapped to their source locations (`compileWithMap`, CLI `--eligian-map`); runtime errors in the preview shown at their source
- ✅ **Eligius DevTools**: A browser extension that shows the timelines, operations and events of a running presentation ([README](packages/devtools/README.md))

### Planned ⏳

- ⏳ **Breakpoints**: Gutter breakpoints that pause the preview when an event starts (the rest of spec 053, the Eligian map, is done)
- ⏳ **Performance Profiling**: Optimize compilation and validation performance

**Test Coverage**: Vitest suites in every package; coverage thresholds enforced in CI

## 🎯 Architecture Highlights

### Loop Control Syntactic Sugar

Clean `break` and `continue` keywords that compile to Eligius operations:

```eligian
for (item in items) {
  if (@@currentItem.skip) {
    continue  // → continueForEach()
  }
  if (@@currentItem.stop) {
    break  // → breakForEach()
  }
}
```

See the break / continue example in [examples/eligian-tour/tour.eligian](examples/eligian-tour/tour.eligian).

### Type System

Optional TypeScript-inspired type system:

```eligian
// Type annotations (optional)
action fadeIn(selector: string, duration: number) [
  selectElement(selector)  // Type-checked!
  animate({opacity: 1}, duration)
]

// Without annotations nothing is checked
action fadeOut(selector, duration) [
  selectElement(selector)
  animate({opacity: 0}, duration)
]
```

See [Type System README](packages/language/src/typing/README.md) for details.

### Code Completion

Smart, context-aware completions with intelligent sorting:

1. **Loop variables first**: `@@item` (most relevant in loops)
2. **System properties**: `@@currentItem`, `@@loopIndex`
3. **Action parameters**: Available parameters in current scope
4. **Literals last**: `true`, `false`, `null`

Operations show full documentation including:
- Description from the Eligius operation metadata
- Parameter names and types (required or optional)
- Outputs

See [Code Completion Spec](specs/002-code-completion-i/) for implementation details.

## 🤝 Related Projects

- **[Eligius](https://github.com/rolandzwaga/eligius)**: The Story Telling Engine this DSL targets
- **[Langium](https://langium.org/)**: Language workbench used for grammar and language server

## 📄 License

MIT License - see [LICENSE](LICENSE) file for details

## 👥 Contributors

- **Roland Zwaga** - Creator of Eligius and Eligian DSL
- **Claude Code** - AI pair programmer assisting with implementation

## 🙏 Acknowledgments

- **TypeFox** for creating Langium
- The TypeScript and Node.js communities

## 📞 Support

- **Issues**: [GitHub Issues](https://github.com/rolandzwaga/eligian/issues)
- **Discussions**: [GitHub Discussions](https://github.com/rolandzwaga/eligian/discussions)
- **Eligius Documentation**: [Eligius Docs](https://github.com/rolandzwaga/eligius/tree/main/docs)

---

**Built with ❤️ using TypeScript and Langium**
