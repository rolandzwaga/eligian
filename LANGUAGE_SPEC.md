# Eligian Language Specification

**Version**: 1.23.0
**Last Updated**: 2027-01-02
**Status**: Living Document - Updated with every language feature change

**Recent Changes** (v1.23.0):
- **A complete check** (spec 072): values that the engine refuses (`refused-value`), global data and
  variables that nothing sets, both sides of an event, whole selectors against the layout, what
  happened earlier in a block, conditions that are always the same, HTML, translations, and hints
- `selector_not_in_layout` is an error when nothing in the program puts elements in the page
- `// eligian-ignore` works for the few errors that depend on what the check cannot see, with a reason

**Recent Changes** (v1.22.0):
- **Runtime expressions** (section 7.4): every operator works with runtime values, in arguments,
  `const` declarations of an action and conditions: `points + 1`, `!visible`, `name || "nobody"`;
  the code `runtime_negation_outside_condition` is gone
- Rules that only Eligius' lint had are checked in the source: `unknown-requested-action`, `unknown-message`, `unknown-template`, `forbidden-property`

**Recent Changes** (v1.21.0):
- **Positions** (section 5): a `seek` or `navigate … at` outside the timeline is `position-out-of-range`
- **Times as values** (section 6.3): `500ms`, `2s` and `@beat` work as an argument that is a time;
  `longer-than-event` and `parameter-two-units`
- **Elements** (sections 12.3a to 12.3c): a selector that nothing matches is always a warning, and
  an element that an operation cannot work with is `element-kind`; the CSS in `setStyle`, `animate`
  and `tween` is checked

**Previous Changes** (v1.20.0):
- The comment `// eligian-ignore <code>` works for every warning, not only for what is unused
  (section 2.1)

**Previous Changes** (v1.19.0):
- The comment `// eligian-ignore <code>`, which keeps something that nothing uses (section 2.1)

**Previous Changes** (v1.18.0):
- Notes for the speaker: `note "<text>" at <time>` in a timeline, for the speaker view of
  `eligian dev` and `--bundle --speaker` (section 6.3)
- Keyword `note` (contextual), grammar summary updated

**Previous Changes** (v1.17.0):
- Messages between presentations: `message`, `channel`, `send` and `on message` (section 5.13);
  the verb `send` of an interaction (section 6.1); messages in a library (section 3.1.2)
- Keywords `channel`, `kept`, `message` and `send` (contextual), grammar summary updated

**Previous Changes** (v1.16.0):
- Captions: a `captions` block in a `video` or `audio` timeline names a WebVTT file per language
  (section 6.1, "Captions"); the built-in controller `CaptionsToggleController` (section 8.1.1)
- Reduced motion: `tween`, `animate` and choreographies follow the visitor's setting (section 8.1.4)
- Keywords `captions` and `shown` (contextual), grammar summary updated

**Previous Changes** (v1.15.0):
- Eligius 4.9: five built-in controllers, `PlayToggleController`, `ScrubberController`,
  `PositionTextController`, `CssParameterController` and `LanguageController` (section 8.1.1);
  `CssParameterController` declares a parameter target (section 8.1.3); a bundle remembers the
  visitor's language (section 3.6); the event `timeline-play-state-request`

**Previous Changes** (v1.14.1):
- Styles for a video: the attributes `data-eligian-render` and `data-eligian-keep`, for
  `eligian render` (section 12.6)

**Previous Changes** (v1.14.0):
- Marks: `mark <name> at <time>` names a moment of a timeline, used by its name wherever a time
  is written; an event label without an edge is the start of its event (section 6.3)
- Routes and marks on `video` and `audio` timelines are checked against the length of the file
- Keyword `mark` (contextual), grammar summary updated

**Previous Changes** (v1.13.0):
- The `keyboard` provider with the header option `step`: the arrow keys move the timeline
  (section 6.1, "Keyboard timelines")
- Keywords `keyboard` and `step` (contextual), grammar summary updated

**Previous Changes** (v1.12.0):
- GSAP animations (Eligius 4.7): the operations `tween`, `runChoreography` and `loadGsap`, and the
  generated init action `init-gsap` (section 8.1.4)
- Host choreographies (`choreography Name`) and `setup`, host code that gets the engine before its
  `init()`, in the `extensions` block (section 3.2.5)
- Keywords `choreography` and `setup` (contextual), grammar summary updated

**Previous Changes** (v1.11.0):
- Routes and deep links (Spec 061, Eligius 4.5 and 4.6): `route "<name>" at <time>` in a timeline
  body, with `label`, `label key` or `unlisted`; the verb `navigate to route "<name>"` with the
  suffix `play`; the URL in a bundle and in `eligian dev`; the authoring rule for deep links
  (section 6.1, "Routes")
- `check` checks the types of literal `addController` arguments, and class names among them
  (section 8.1.1)
- Keywords `route`, `to`, `label`, `key` and `unlisted` (contextual); grammar summary updated, also
  with the interactions

**Previous Changes** (v1.10.2):
- Eligius 4.6: `NavigationController` takes `play`, `itemTemplate` and `currentClass` (section 8.1)

**Previous Changes** (v1.10.1):
- Eligius 4.5: the 33 events of eligius 4.5 (sections 5.5, 5.10), with `timeline-route-change`;
  the video-url and navigation events and `before-request-timeline-uri` are gone;
  `RoutingController` is gone and `NavigationController` takes no arguments (section 8.1)

**Previous Changes** (v1.10.0):
- Open time ranges: `at <start>.. [ … ] [ … ]` (no end) runs from its start until the timeline is
  left, or a seek goes back before its start; open stagger items with `stagger <delay> <items> at
  <anchor>.. [ … ]` (section 6.2). Not counted in the timeline's duration and not "the previous
  event" of a relative time. Grammar summary updated

**Previous Changes** (v1.9.0):
- Canvas rendering (Spec 060, Eligius 4.4): host renderers declared with `renderer Name` in the
  `extensions` block, and the renderer contract (section 3.2.5)
- Shader imports (`.frag`, `.vert`, `.glsl`, `as shader`) compile to `template:shader/<path>`
  placeholders for a renderer's `rendererOptions` (sections 3.2.2 and 3.2.6)
- The `init` block for once-per-engine setup, such as attaching canvases (section 3.5)
- `CanvasController` and `PinnedLabelController`, and the frame-parameter operations
  `setParameter` / `animateParameter` (section 8.1)
- Keywords `renderer` and `shader` (contextual), grammar summary updated

**Previous Changes** (v1.8.0):
- Timeline header options `using scroll "<selector>"`, `loop` and `duration <time>` (Feature 049, section 6.1)
- `at <start> for <duration>` and optional end blocks for inline timeline and stagger blocks
  (Feature 048, sections 6.2 and 6.3)
- Operation-data dependencies use inferred action contracts (Feature 047, section 4.7): a called
  action may rely on its caller's operation data; missing properties are reported where the
  action is entered (timelines, event actions, controller action lists)
- Runtime string concatenation (Feature 046, section 7.4): `"#" + slideId` in operation and action
  call arguments and action-level consts compiles to Eligius's `concatenateStrings`
- Runtime values (parameters, variables, system properties, property chains) passed to an
  operation that does not resolve property chains itself are resolved before it runs; they used
  to arrive as the literal chain text (e.g. `setElementContent(label)` showed `$operationdata.label`)

**Previous Changes** (v1.7.0):
- `labels` import replaced by `locales` import (Feature 045); the `labels` keyword no longer exists
- Locales JSON uses the Eligius 2.2 nested format keyed by locale code; compiles to `config.locales`
- Locales import requires a `languages` block
- Translation keys are referenced in dot-notation via `LabelController`
- Event names are checked against the events of Eligius (Feature 029; section 5.10)
- Event argument types map to DSL annotations (`TLanguageCode` → `string`, `T[]` → `array`); `any` and callback arguments cannot be annotated
- Duplicate event handlers are warnings, not errors
- Corrected the valid event list in section 5.10 (previous list contained non-existent events)

**Previous Changes** (v1.6.0):
- Added languages declaration syntax (Feature 037)
- Languages block declares available presentation languages and default language
- Single language: implicit default (no `*` marker required)
- Multiple languages: explicit default (exactly one `*` marker required)
- Language code validation: IETF BCP 47 format (xx-XX)
- Typir integration: hover tooltips show language count and default
- Must be first declaration in file when present
- Compiles to Eligius `language` and `availableLanguages` properties

**Previous Changes** (v1.5.2):
- Added labels import support (Feature 033)
- Labels import allows internationalization with multi-language JSON files
- Labels JSON validated against schema with compile-time error reporting
- Labels assigned to Eligius configuration's `labels` property

**Previous Changes** (v1.5.1):
- Added library cache invalidation documentation (Feature 032 improvements)
- Added parameter count validation for imported actions (Feature 032 fix)
- Updated CSS path resolution to be relative to source file directory (not workspace root)
- Added library file compilation prevention documentation
- Added nested library dependency documentation

**Previous Changes** (v1.5.0):
- Fixed event action syntax notation to avoid confusion with EBNF (Critical Issue #1)
- Updated keyword list to include all 11 missing keywords (Critical Issue #2)
- Added event name validation documentation (Feature 029)
- Added event action code completion documentation (Feature 030)
- Added CSS class and selector validation documentation (Feature 013)
- Added preview CSS support with hot-reload documentation (Feature 011)
- Expanded JSDoc documentation with auto-generation and hover features (Feature 020)
- Added Typir integration documentation (Feature 021)
- Expanded library file documentation with validation rules (Feature 023)
- Updated all code examples for accuracy
- Verified 1,758 tests passing, 81.72% coverage

**Previous Changes** (v1.4.0):
- Added event action support (Feature 028): event action definitions, event topic namespacing, runtime event handling
- Event actions can handle runtime events with optional topic namespacing
- Updated grammar summary to include EventActionDefinition
- Added event action examples and validation rules

---

## Table of Contents

1. [Introduction](#1-introduction)
2. [Lexical Structure](#2-lexical-structure)
3. [Program Structure](#3-program-structure)
   - 3.5 [The init Block](#35-the-init-block)
   - 3.6 [Languages Declaration](#36-languages-declaration-feature-037)
4. [Actions](#4-actions)
5. [Event Actions](#5-event-actions)
   - 5.10 [Event Name Validation](#510-event-name-validation-feature-029)
   - 5.11 [IDE Support and Code Completion](#511-ide-support-and-code-completion-feature-030)
6. [Timelines](#6-timelines)
7. [Expressions](#7-expressions)
8. [Statements](#8-statements)
9. [Type System](#9-type-system)
10. [Scoping and References](#10-scoping-and-references)
11. [Compilation Model](#11-compilation-model)
12. [CSS Integration and Validation](#12-css-integration-and-validation-feature-013)
13. [VS Code Preview Integration](#13-vs-code-preview-integration-feature-011)

---

## 1. Introduction

### 1.1 Purpose

Eligian is a domain-specific language (DSL) for creating timeline-based interactive presentations using the Eligius Story Telling Engine. It provides a concise, declarative syntax that compiles to Eligius JSON configuration.

### 1.2 Design Goals

- **Concise**: 70-80% reduction in verbosity compared to raw JSON
- **Type-safe**: Compile-time type checking with optional annotations
- **Timeline-first**: Syntax optimized for timeline-based thinking
- **Familiar**: Borrows conventions from JavaScript/TypeScript
- **IDE-friendly**: Full autocomplete and validation support

### 1.3 File Extension

Eligian source files use the `.eligian` extension.

---

## 2. Lexical Structure

### 2.1 Comments

**Single-line comments**:
```eligian
// Single-line comment
```

**Multi-line comments**:
```eligian
/* Multi-line
   comment */
```

**Comments that keep a warning quiet**: `eligian check` and the editor warn about more than errors, such as what nothing uses (`unused-*`). A comment on the line above keeps something as it is, on purpose:
```eligian
// eligian-ignore unused-action -- the host module starts it
action startConfetti() [
  selectElement("#confetti")
]
```

It names one or more codes, with commas; what follows `--` is the reason. Comments without code may come in between. An error cannot be ignored, except the few that depend on what the check cannot see, such as the page of a host: those need the reason (`-- …`). The page of the code says which. A finding in a stylesheet or a layout cannot be ignored either. A comment without a code is a warning (`ignore-invalid`), and so is one for an error that it cannot ignore, and one that has nothing to ignore (`ignore-unused`).

The comment is for a finding that is not true, or for what you want as it is. It is no way to solve one.

**JSDoc documentation comments**:
```eligian
/**
 * Documentation comment for custom actions
 * @param paramName Description of the parameter
 */
```

JSDoc-style comments (`/** */`) are recognized as documentation comments when placed directly above action definitions. They support:
- Main description text (before any `@tag`)
- `@param` tags with optional type and description: `@param {type} name description`
- Markdown formatting in descriptions

See [Section 4.5 Action Documentation](#45-action-documentation) for details.

### 2.2 Identifiers

Identifiers start with a letter or underscore, followed by letters, digits, or underscores:

```
ID := [_a-zA-Z][\w_]*
```

**Examples**: `fadeIn`, `_private`, `myAction2`, `VIDEO_TIMELINE`

### 2.3 Literals

#### String Literals

```eligian
"double quoted string"
'single quoted string'
"escaped quote: \"hello\""
"caf\u00e9, \u{1f600}"
```

**Escapes**: `\n` (new line), `\r`, `\t` (tab), `\b`, `\f`, `\v`, `\0`, and the characters by their code: `\xHH`, `\uHHHH` and `\u{H…}`, as in JavaScript. A backslash before any other character is that character: `\"`, `\'`, `\\`.

#### Number Literals

```eligian
42          // Integer
3.14        // Decimal
0.5         // Decimal starting with zero
```

**Note**: Numbers are always parsed as JavaScript `number` type (IEEE 754 double-precision).

#### Boolean Literals

```eligian
true
false
```

#### Null Literal

```eligian
null
```

### 2.4 Keywords

Keywords of the language:

```
action      at          timeline    for         if
else        break       continue    from        as
import      layout      styles      provider    locales
true        false       on          event       topic
endable     library     private     sequence    stagger
in          using       with        const       null
init
renderer    shader      choreography            setup
route       to          label       key         unlisted
keyboard    step        mark        captions    shown
note
message     channel     send        kept
```

**Reserved keywords** cannot be used as names: `action`, `break`, `const`, `continue`, `else`,
`endable`, `false`, `for`, `if`, `import`, `null`, `on`, `sequence`, `stagger`, `timeline`, `true`.

All other keywords are **contextual**: they only have meaning in one fixed position, so they are
valid parameter, `const`, `for`-item and named-import names (`action f(event)`, `const s = 5`,
`for (from in items)`, `import video from './intro.mp4'`). This includes the type names
(`string`, `number`, ...), asset types, timeline providers, scope names and the time units
`ms`, `s`, `m`, `h`. Object-literal keys and property-chain segments accept **every** keyword
(`{ from: 0, if: 1 }`, `$operationdata.html`, `@@currentItem.for`).

**Note**: Keywords are organized by category:
- **Action keywords**: `action`, `endable`, `private`
- **Control flow**: `for`, `if`, `else`, `break`, `continue`, `in`
- **Timeline keywords**: `timeline`, `at`, `sequence`, `stagger`, `using`, `with`, `enter`, `leave` (`on enter` / `on leave`), `keyboard`, `step` (contextual, in a timeline header), `mark`, `note`, `captions` and `shown` (contextual, in a timeline body)
- **Import keywords**: `import`, `layout`, `styles`, `provider`, `locales`, `library`, `from`, `as`, `renderer`, `choreography`, `setup` (contextual, inside an `extensions` block), `shader` (contextual, an asset type)
- **Route keywords**: `route`, `label`, `key`, `unlisted` (contextual, in a `route` line of a timeline body; `key` also after `on`), `to` (contextual, after `navigate`)
- **Event keywords**: `on`, `event`, `topic`
- **Message keywords**: `message`, `channel`, `send`, `kept` (contextual)
- **Declaration keywords**: `const`, `init` (contextual, program level)
- **Literals**: `true`, `false`, `null`

### 2.5 Time Units

```eligian
ms          // Milliseconds
s           // Seconds
m           // Minutes
h           // Hours
```

**Default**: If no unit is specified, the value is in seconds (`42` = `42s`). This is also what
makes `2s * 3` six seconds: a unitless number in time arithmetic is a plain factor.

---

## 3. Program Structure

### 3.1 File Types

Eligian supports two types of source files:

1. **Program Files** - Complete applications with timelines and resources
2. **Library Files** - Reusable action collections (Feature 023)

#### 3.1.1 Program Files

An Eligian program consists of an optional languages declaration followed by zero or more program statements:

```eligian
Program := LanguagesBlock? ProgramStatement*

ProgramStatement := ImportStatement | ProgramElement

ProgramElement := ActionDefinition | Timeline | VariableDeclaration

ImportStatement := DefaultImport | NamedImport | LibraryImport

LanguagesBlock := 'languages' '{' LanguageEntry+ '}'

LanguageEntry := '*'? STRING STRING
```

**Key Points**:
- **Languages Declaration**: Optional, but if present must be the FIRST declaration (Feature 037)
- **Flexible Ordering**: After languages, imports, constants, actions, and timelines can appear in any order
- **No Strict Grouping**: You can mix imports with other declarations as needed
- **Can import from libraries**: Programs can import actions from library files

**Example**:

```eligian
// Languages declaration (MUST be first if present)
languages {
  * "en-US" "English"
    "nl-NL" "Nederlands"
}

// Import action from library
import { fadeIn } from "./animations.eligian"

// Import assets
layout "./layout.html"
import header from "./header.html"

// Global variable
const duration = 1000

// Another import - flexible ordering
styles "./styles.css"
import customStyles from "./custom-styles.css"

// Local action definition
action customAnimation(selector: string) [
  selectElement(selector)
  animate({opacity: 1}, @duration)
]

// Timeline
timeline "main" in "#app" using raf {
  at 0s..2s fadeIn("#title")
  at 2s..4s customAnimation("#content")
}
```

#### 3.1.2 Library Files

Library files contain reusable action definitions that can be imported by programs:

```eligian
Library := 'library' ID (LibraryImport | ActionDefinition | MessageDeclaration)*
```

**Syntax**:
```eligian
library <libraryName>

import { <actionName> } from "./<other library>.eligian"

[visibility] action <actionName>(<parameters>) [
  // Action body
]
```

**Key Points**:
- **Must start with `library` keyword**: Identifies file as a library
- **Contains only library imports, actions and messages** (sections 3.3 and 5.13): No timelines, asset imports, or constants allowed
- **Visibility modifiers**: Actions can be `private` (internal only) or public (default)
- **File extension**: Library files use the `.eligian` extension like programs

**Example**:

```eligian
library animations

/**
 * Fades in an element over a specified duration
 * @param selector CSS selector for target element
 * @param duration Animation duration in milliseconds
 */
action fadeIn(selector: string, duration: number) [
  selectElement(selector)
  animate({opacity: 1}, duration)
]

/**
 * Internal helper for resetting opacity
 */
private action resetOpacity(selector: string) [
  selectElement(selector)
  animate({opacity: 0}, 0)
]

action fadeOut(selector: string, duration: number) [
  resetOpacity(selector)  // Private actions accessible within library
  animate({opacity: 0}, duration)
]
```

**Library Restrictions**:
- ❌ Cannot contain timeline definitions
- ❌ Cannot contain asset or extensions imports; it can import actions of other libraries (section 3.3.5)
- ❌ Cannot contain constant declarations
- ✅ Can contain regular and endable actions, and messages
- ✅ Can use `private` visibility modifier
- ✅ Private actions can call other actions within same library
- ✅ Can use host controllers, renderers and choreographies that the importing program declares (section 3.2.5)

### 3.2 Import Statements

Eligian supports three types of import statements for referencing external assets:

1. **DefaultImport** - Auto-assignment to configuration properties
2. **NamedImport** - Reusable asset references with identifiers
3. **LibraryImport** - Import actions from library files (see section 3.3)

#### 3.2.1 Default Import Syntax

Default imports automatically assign assets to specific configuration properties without requiring a name.

**Syntax**:
```eligian
layout "<path>"
styles "<path>"
provider "<path>"
locales "<path>"
```

**Import Types**:
- `layout` - HTML layout file (auto-assigned to `layoutTemplate`)
- `styles` - CSS stylesheet file (registered for CSS validation/completion). A stylesheet can share another one with `@import "../shared/controls.css";` at its top: its classes and ids count too, and a bundle has its rules and its images
- `provider` - Media file (auto-assigned to timeline provider source)
- `locales` - Locales JSON file (auto-assigned to `locales` property, validated against schema; requires a `languages` block)

**Examples**:

```eligian
// Default imports - no 'import' or 'from' keywords
layout "./layout.html"      // Assigns to layoutTemplate property
styles "./main.css"         // Registers CSS for completions
provider "./video.mp4"      // Assigns to timelineProvider.source
locales "./locales.json"    // Assigns to locales property (internationalization)
```

**Restrictions**:
- Only ONE of each type allowed per document
- Type is inferred from file extension
- Path must be relative

#### 3.2.2 Named Import Syntax

Named imports create reusable asset references with explicit identifiers.

**Syntax**:
```eligian
import <name> from "<path>"
import <name> from "<path>" as <type>
```

**Import Types**:
- `html` - HTML content files
- `css` - CSS stylesheet files
- `media` - Media files (images, audio, video)
- `shader` - GLSL shader source, delivered to a renderer as a template (section 3.2.6)

**Type Inference**: The compiler automatically infers the import type from file extensions:
- `.html`, `.htm` → `html`
- `.css` → `css`
- `.mp4`, `.m4v`, `.webm`, `.ogv`, `.mov`, `.avi`, `.mkv`, `.mp3`, `.m4a`, `.aac`, `.wav`, `.oga`, `.flac` → `media`
- `.frag`, `.vert`, `.glsl` → `shader`

**Examples**:

```eligian
// Type inferred from extension
import tooltip from "./tooltip.html"       // Inferred as 'html'
import theme from "./theme.css"            // Inferred as 'css'
import intro from "./intro.mp4"            // Inferred as 'media'
import globeFrag from "./globe.frag"       // Inferred as 'shader'

// Explicit type (for other extensions, and for `.ogg`, which can be sound or video)
import logo from "./logo.png" as media
import template from "./template.tpl" as html
import custom from "./custom.unknown" as media
```

**Restrictions**:
- Name must be unique within document
- Names cannot be reserved keywords

#### 3.2.3 Path Validation

Import paths must be **relative paths** only:

✅ **Valid**:
- `"./file.html"` - Same directory
- `"../parent/file.css"` - Parent directory
- `"./nested/deep/file.png"` - Nested directories

❌ **Invalid**:
- `"/absolute/path.html"` - Absolute Unix path
- `"C:\absolute\path.css"` - Absolute Windows path
- `"https://example.com/file.js"` - URL path

**Reserved Names**: Import names cannot be reserved keywords (`action`, `timeline`, `const`, `for`, `if`, etc.)

**Files that no import names**: the pictures, sound and video of the layout, those that an
operation puts in the page (`setElementAttributes({ src: "./photo.png" })`, an argument of an
action, the list of a loop, a `url(…)` in `setStyle`, HTML in a text) and the file of a `loadJson`
have an address relative to the directory of the program. An address is a URL: a space in a file
name can be written as `%20`, and `%`, `?` and `#` are `%25`, `%3F` and `%23`. A bundle and the
preview hold these files. `eligian check` warns when one does not exist (`asset-file-missing`), and
when an address is put together while the presentation plays, such as `"./img/" + name + ".png"`
(`asset-address-computed`), since nothing can tell beforehand which file that is.

#### 3.2.4 Locales Import (Feature 045)

Locales imports provide internationalization support by loading translations from a JSON file. This replaces the earlier `labels` import (Feature 033): the `labels` keyword no longer exists and the old array-of-label-groups file format is rejected.

**Syntax**:
```eligian
locales "<path-to-json-file>"
```

**Purpose**: Import translations for every declared language. The JSON is validated against a schema and assigned to the Eligius configuration's `locales` property (`ILocalesConfiguration`, Eligius 2.2+).

**Prerequisite**: A `languages` block (section 3.6 Languages Declaration) must be present. Importing locales without one is an error.

**JSON Format**: An object keyed by locale code (`xx-XX`). Each value is a nested object of translation keys whose leaves are strings. Nested objects form dot-notation keys (`nav.home`). A locale value may instead be `{ "$ref": "./other.json" }` to load that locale from another file, which holds the keys themselves without a locale code. The compiler reads the referenced file, relative to the locales file, to check translation keys. When it cannot be read at compile time (a web address, for example), unknown keys are not reported.

**Example Locales File** (`locales.json`):
```json
{
  "en-US": {
    "welcome": { "title": "Welcome" },
    "nav": { "home": "Home", "about": "About" }
  },
  "nl-NL": {
    "welcome": { "title": "Welkom" },
    "nav": { "home": "Thuis", "about": "Over" }
  }
}
```

**Example Usage**:
```eligian
languages {
  * "en-US" "English"
    "nl-NL" "Nederlands"
}

locales "./locales.json"
layout "./layout.html"
styles "./styles.css"

timeline "Multi-Language Demo" in "#app" using raf {
  at 0s..5s [
    selectElement("#title")
    // LabelController renders the translation for the active language
    addController("LabelController", "welcome.title")
  ] []
}
```

**Translation Keys**: The second argument of `addController("LabelController", ...)` is validated against the imported keys, with code completion and "Did you mean?" suggestions (section 5.12).

**Schema Validation**: The compiler validates the file against `packages/language/src/schemas/locales-schema.json` (Draft 2020-12):
- Root must be an object with at least one locale
- Locale codes must match `^[a-z]{2,3}-[A-Z]{2,3}$` (e.g. `en-US`)
- Values are nested objects whose leaves are strings, or a `$ref` object

**Validation Errors**:
```eligian
locales "./locales.json"
// ❌ ERROR: Locales import requires a languages block to declare available languages.

locales "./array-format.json"
// ❌ ERROR: Property "root" must be a object. See schema documentation for required fields and types

locales "./bad-code.json"
// ❌ ERROR: Invalid locale code "en". Use format like "en-US" or "nl-NL"

locales "./missing.json"
// ❌ ERROR: Locales file not found: ./missing.json
```

**Restrictions**:
- Only ONE locales import allowed per program
- Path must be relative (not absolute)
- Requires a `languages` block

**Compilation**: The file content is assigned verbatim to `config.locales` in the compiled Eligius configuration.

#### 3.2.5 Extensions Import: host operations, controllers, functions, renderers and choreographies

App-specific JavaScript or TypeScript (a tracking call, a formatter, a custom controller, a
canvas renderer, a GSAP choreography) comes from a host module that the presentation declares and that is bundled
with it:

```eligian
extensions "./host.ts" {
  operation trackEvent(eventName: string, data?: object): { sent: boolean }
  controller Confetti(count: number)
  function formatPrice
  renderer Globe
  choreography Hop
  setup
}

action intro() [
  trackEvent("intro", { page: 1 })          // like an Eligius operation
  selectElement("#stage")
  addController("Confetti", 25)             // like an Eligius controller
  customFunction("formatPrice")
]
```

The module exports `operations`, `controllers`, `functions`, `renderers` and `choreographies`
objects with those names (Eligius' resource registrations), and the function `setup`:

```ts
export const operations = {
  trackEvent(operationData: { eventName: string; data?: object }) {
    analytics.send(operationData.eventName, operationData.data);
    return { ...operationData, sent: true };
  },
};
export const controllers = { Confetti };              // classes implementing IController
export const functions = { formatPrice: (value: number) => value.toFixed(2) };
export const renderers = { Globe };   // classes implementing IRenderer
export const choreographies = { Hop };   // classes implementing IChoreography
export function setup({ engine, eventbus }) { /* before engine.init() */ }
```

**Renderers**: a renderer draws on the canvas of a `CanvasController` (section 8.1.2). It is a
class implementing `IRenderer`, a type exported by `eligius`:
- The controller constructs it with `new Renderer(eventbus)`, one instance per attach.
- `setup(context)` prepares it (compile shaders, upload buffers, load textures). It may return a
  promise: the attach, and so `engine.init()`, waits for it, with no timeout.
- `render(frame)` draws one frame; it is synchronous.
- `dispose()` releases everything.
- `setup`, `render` and `dispose` are required and must be **class methods**: registration checks
  the class prototype, so an arrow-function field counts as missing.
- `contextType` is the context the controller creates: `'webgl2'` (the default), `'webgl'`,
  `'2d'`, or `'none'` (a library that creates its own context, such as three.js).
- Optional members: `parameterNames`, `setParameter(name, value)` (frame parameters, section
  8.1.3), `resize(size)`, `project(anchor, out)` (pinned labels, section 8.1.2), `contextLost()` /
  `contextRestored(context)`.
- `context.options` is the `rendererOptions` object of the `CanvasController`, with its
  `template:` placeholders resolved and **not** sanitised (section 3.2.6).
- A renderer takes no DSL parameters: `renderer Globe` has no parameter list; its configuration
  is the `rendererOptions` object.

**Choreographies**: a choreography builds a GSAP animation for `runChoreography` (section 8.1.4). It
is a class implementing `IChoreography`, a type exported by `eligius`:
- `build({ gsap, element, elements, options, duration })` returns one GSAP tween or timeline.
  `options` is a frozen copy of the operation's options, `duration` the length of the event in
  seconds (undefined for an open one).
- It has no side effects, animates only the selected elements and what is inside them, and every
  animation it creates is part of the returned one. Callbacks never fire. No two tweens may
  overlap in time on one property. It is built again after a language change.
- It takes no DSL parameters: `choreography Hop` has no parameter list.

**Setup**: `setup` declares that the module exports a function `setup({ engine, eventbus })`. It is
called for every engine, after the engine is created and before `engine.init()`, so it also sees the
navigation of a deep link. It is synchronous (a returned promise is not awaited), and meant for
engine events that the DSL has no words for. The example `examples/gsap-animations` uses it to
connect GSAP's Flip plugin: `flip-jumps.ts`, a recipe that Eligius ships as source
(`node_modules/eligius/src/recipes/gsap/flip-jumps.ts`) and that a project copies, morphs the
elements marked with `data-flip-id` between two views. Declared at most once
(`duplicate_host_declaration`).

- **Declarations** give the editor and the compiler the signatures: validation (argument
  count and types), completion and signature help work as for Eligius operations. A parameter
  is `name`, `name?` (optional) or `name: <type>` ([9.2](#92-supported-types)); an untyped one
  takes any value. The arguments become the operation data under the parameter names.
- **Rules:** one extensions import per program; a relative path to a `.js`, `.mjs`, `.ts`,
  `.mts`, `.jsx` or `.tsx` file; no name of an Eligius operation or controller (Eligius refuses
  to register one), no duplicates. An action cannot have a host operation's name.
  `customFunction("x")` warns when `x` is not a declared function.
  Operations, controllers, functions, renderers and choreographies share one namespace: a
  name declared under two kinds, or a renderer or choreography named like an Eligius operation or controller, is
  `host-name-clash`. A host controller named like an Eligius controller, `CanvasController` and
  `PinnedLabelController` included, is `host_controller_builtin`. The renderer argument of
  `addController("CanvasController", …)` must be a string literal (`renderer-not-literal`) naming
  a renderer the extensions import declares (`unknown-renderer`, with a "did you mean" hint).
- **Libraries:** a library has no extensions import, but its actions may use a host operation, a
  host controller, a renderer or a choreography. The program that imports the action declares it; a
  name it does not declare is reported at the import entry, and so are arguments that do not fit the
  declared parameters of an operation. In the library itself a call of an unknown operation is a
  warning when its name is close to one that exists, and nothing otherwise.
  `examples/controls/controls.eligian` is such a library: the play button and the slider of eight
  examples.
- **Bundling:** `--bundle`, `eligian dev` and `eligian smoke` bundle the module with esbuild
  (TypeScript and npm imports included) and register the declared names with the engine.
  `smoke` reports a declared name the module does not export, and a `setup` that throws.
- **Preview:** in a trusted workspace the VS Code preview bundles and runs the module too; in an
  untrusted one the host operations do nothing (the preview says so), each declared renderer
  is replaced by a stand-in that draws nothing, and `setup` and the GSAP animations do not run.
- **Results:** `operation score(answer: string): { correct: boolean }` says what the operation
  leaves in `$operationdata`, by name, next to what was there. Reads after it are checked then
  (`operation-data-not-set`, `unknown-field`). Without a result, here or in the module, the
  operation can leave anything, and those checks are silent.
- **The types of the module:** the command line, the MCP server and, in a trusted workspace, the
  editor read the types of the module itself with TypeScript, also those in the JSDoc of a JavaScript
  module. Nothing of the module is run for it.
  - What cannot both be true is a warning, `host-module-mismatch`: a name that the module does not
    export, a parameter that the function does not take or that has another type, one that can be
    left out here but not there, and another result. A quick fix writes the type of the module.
  - What the declaration leaves out, the types of the parameters and the result, comes from the
    module, and arguments are checked with it (warnings). *Write down the types that the module
    gives …* puts them in the declaration.
  - What TypeScript cannot tell (`any`, `Record<string, …>`, an import that is not installed), and
    what has no counterpart here (a function, an element, a class), is never reported.
  - It needs TypeScript 7.1, which comes with the `eligian` package as an optional dependency. The
    editor uses the one of the `eligian` that the project has installed. Without it, and in the
    playground, the declarations are all there is. `--no-types` turns the warnings off.

#### 3.2.6 Shader imports

A shader import brings GLSL source to a renderer (section 3.2.5). A `.frag`, `.vert` or `.glsl`
file is inferred as `shader`; `as shader` names the type for another extension.

**Example**:
```eligian
import globeFrag from "./globe.frag"

extensions "./host.ts" {
  renderer Globe
}

init [
  selectElement("#stage")
  addController("CanvasController", "Globe", "globe", { fragmentShader: @globeFrag })
]
```

**Compilation**: `@globeFrag` compiles to the Eligius template placeholder
`"template:shader/<path>"`, the import path normalised relative to the importing program's
directory, with a leading `..` kept:
- `import globeFrag from "./globe.frag"` → `"template:shader/globe.frag"`
- `import noise from "../shared/noise.glsl"` → `"template:shader/../shared/noise.glsl"`

At runtime the renderer's `setup` receives the file's text in `context.options` (here
`context.options.fragmentShader`).

**Rules**:
- A shader import is used only inside the `rendererOptions` object (the third argument) of
  `addController("CanvasController", …)`, at any depth. Anywhere else it is an error
  (`shader-outside-renderer-options`): Eligius does not sanitise templates, so a shader must only
  reach a renderer.
- A shader file used as `layout` or imported `as html` is an error (`shader-file-as-html`).
- A shader file that does not exist or cannot be read is an error (`shader-import-error`).
- A literal `"template:…"` string whose name is not one of the program's templates is an error
  (`unknown-template`).

**Where the templates go**: the shader text is never inlined in the configuration. Every runtime
registers the program's templates with the engine: `--bundle`, `eligian dev`, `eligian smoke` and
the VS Code preview. A plain `eligian compile -o <out>.json` writes them next to the
configuration as `<out>.templates.json` (`{ "shader/globe.frag": "<source>" }`), for the host to
pass as the importer's `templates`; the MCP tool `eligian_compile` lists the template names in
its summary and, with `view: "full"`, returns the same map as `templates`.

### 3.3 Library Import Statements (Feature 023)

Library import statements allow you to import reusable actions from library files.

**Syntax**:
```eligian
import { <action1>, <action2>, ... } from "<library-path>"
import { <action> as <alias> } from "<library-path>"
```

**Key Points**:
- **Curly braces required**: Even for single action imports
- **File extension required**: Must include `.eligian` extension
- **Relative paths only**: Same path restrictions as asset imports
- **Only public actions**: Private actions cannot be imported

#### 3.3.1 Single Action Import

```eligian
import { fadeIn } from "./animations.eligian"

timeline "Demo" in "#app" using raf {
  at 0s..1s fadeIn("#box", 1000)
}
```

#### 3.3.2 Multiple Action Imports

```eligian
import { fadeIn, fadeOut, slideIn } from "./animations.eligian"

timeline "Demo" in "#app" using raf {
  at 0s..1s fadeIn("#box", 1000)
  at 2s..3s slideIn("#title", 800)
  at 5s..6s fadeOut("#box", 500)
}
```

#### 3.3.3 Import with Aliases

Use aliases to resolve naming conflicts between imported actions or with local actions:

```eligian
// Resolve conflict between two libraries
import { fadeIn as animFadeIn } from "./animations.eligian"
import { fadeIn as transFadeIn } from "./transitions.eligian"

// Resolve conflict with local action
import { fadeIn as libFadeIn } from "./animations.eligian"

action fadeIn(selector: string) [
  // Local implementation
]

timeline "Demo" in "#app" using raf {
  at 0s..1s animFadeIn("#box1", 1000)
  at 1s..2s transFadeIn("#box2", 800)
  at 2s..3s fadeIn("#box3")            // Uses local action
  at 3s..4s libFadeIn("#box4", 1000)   // Uses imported action
}
```

#### 3.3.4 Import from Multiple Libraries

```eligian
import { fadeIn, fadeOut } from "./animations.eligian"
import { debounce, throttle } from "./utils.eligian"
import { validateEmail } from "./validation.eligian"

// All imported actions available for use
timeline "Demo" in "#app" using raf {
  at 0s..1s fadeIn("#form", 500)
  at 1s..2s validateEmail("user@example.com")
  at 2s..3s fadeOut("#form", 300)
}
```

#### 3.3.5 Nested Library Dependencies

Library files can import from other library files, enabling modular code organization:

```eligian
// File: easing.eligian
library easing

action easeIn(duration: number) [
  // Easing implementation
]

action easeOut(duration: number) [
  // Easing implementation
]
```

```eligian
// File: animations.eligian
library animations

import { easeIn, easeOut } from "./easing.eligian"

action fadeIn(selector: string, duration: number) [
  selectElement(selector)
  easeIn(duration)
  animate({opacity: 1}, duration)
]

action fadeOut(selector: string, duration: number) [
  selectElement(selector)
  easeOut(duration)
  animate({opacity: 0}, duration)
]
```

```eligian
// File: main.eligian
import { fadeIn, fadeOut } from "./animations.eligian"

timeline "Demo" in "#app" using raf {
  at 0s..2s fadeIn("#box", 1000)
  at 2s..4s fadeOut("#box", 800)
}
```

**Key Points**:
- Libraries automatically load their dependencies recursively
- Circular dependencies are detected and produce compile errors
- Private actions in nested libraries cannot be imported (even transitively)
- All library documents are linked together during compilation for proper cross-references

**Circular Dependency Detection**:
```eligian
// File: A.eligian
library A
import { actionB } from "./B.eligian"
action actionA() [...]

// File: B.eligian
library B
import { actionA } from "./A.eligian"
action actionB() [...]

// ❌ ERROR: Circular dependency detected: A.eligian → B.eligian → A.eligian
```

#### 3.3.6 Library Cache Invalidation

When a library file is edited, the Langium workspace cache is automatically invalidated to ensure the latest version is compiled.

**Cache Behavior**:
- Library documents are cached in memory for performance
- On library file edit, cached document is deleted before re-parsing
- Next compilation reads fresh file content from disk
- Ensures changes to library files are immediately reflected in compilation

**Workflow**:
1. Edit library file (e.g., change parameter count in `fadeIn`)
2. Save library file
3. Compile main program that imports from library
4. ✅ Compilation uses **latest** library code (cache invalidated)
5. ❌ Without invalidation: would use **stale** cached version

This automatic cache invalidation is critical for proper development workflow with libraries.

#### 3.3.7 Validation Rules

**Parameter Count Validation**:
Imported actions validate argument counts at call sites:
```eligian
// animations.eligian: action fadeIn(selector: string, duration: number) [...]
import { fadeIn } from "./animations.eligian"

timeline "test" in "#app" using raf {
  at 0s..2s fadeIn("#box")  // ❌ ERROR: Action 'fadeIn' expects 2 argument(s) but got 1
  at 2s..4s fadeIn("#box", 1000)  // ✅ Correct
}
```

**Library File Compilation Prevention**:
Library files cannot be compiled directly - they must be imported by a program:
```bash
# Trying to compile library file
eligian animations.eligian

# ❌ ERROR: Cannot compile library files directly
# 💡 Library files must be imported by a main program. Create a .eligian file with an "import" statement to use this library.
```

**Private Action Import**:
```eligian
// lib.eligian
library lib
private action privateHelper() [...]

// main.eligian
import { privateHelper } from "./lib.eligian"
// ❌ ERROR: Cannot import private action 'privateHelper' from library
```

**Missing Library File**:
```eligian
import { fadeIn } from "./missing.eligian"
// ❌ ERROR: Library file not found: ./missing.eligian
```

**Action Not Found**:
```eligian
import { nonExistent } from "./animations.eligian"
// ❌ ERROR: Action 'nonExistent' not found in library './animations.eligian'
```

**Name Collision - Local Action**:
```eligian
import { fadeIn } from "./animations.eligian"
action fadeIn() [...]  // ❌ ERROR: Action 'fadeIn' already defined
```

**Name Collision - Built-in Operation**:
```eligian
// In library file
library bad
action selectElement() [...]
// ❌ ERROR: Action name 'selectElement' conflicts with built-in operation
```

**Alias Collision**:
```eligian
import { fadeIn as animate } from "./animations.eligian"
// ❌ ERROR: Alias 'animate' conflicts with built-in operation
```

### 3.4 Execution Model

1. **Imports** are resolved and assets are loaded
2. **Global variables** with a value that depends on runtime data are evaluated and added to `$globaldata` scope; the compiler puts any other value where `@<name>` is written. **Init actions** run once at `engine.init()`: the program-level globals (`init-globaldata`), then the `init` block's start list (see [3.5](#35-the-init-block))
3. **Actions** are registered (not executed until called)
4. **Timelines** define event schedules (executed by Eligius runtime)

### 3.5 The `init` Block

The `init` block holds operations that run once for the life of the engine, not on every
pass of a timeline.

**Syntax**:
```eligian
init [
  <operation>*
] [
  <operation>*
]
```

The first list holds the **start operations**; the second list is optional and holds the
**end operations**.

**Example**:
```eligian
styles "./styles.css"
layout "./layout.html"

init [
  selectElement("#stage")
  addClass("ready")
] [
  selectElement("#stage")
  removeClass("ready")
]

timeline "Intro" in "#stage" using raf {
  at 0s..2s [ selectElement("#box") ]
}
```

**Rules**:
- **At most one per program.** A second block is an error (`duplicate-init-block`): "A program
  has at most one 'init' block; merge the operations into the first one".
- **Programs only.** A library file cannot contain an `init` block (a syntax error).
- `init` is a contextual keyword: it stays usable as an action, parameter, `const`, `for`-item
  and import name.
- Both lists follow the rules of an action body: action and operation calls, `with`, `for`,
  `if`, `const` and interactions; operation-data dependencies are checked as in any other
  operation list.
- `animateParameter` is an error in an `init` block: it works only in the start operations of
  a timeline action.

**When the lists run**:
- The **start list** runs once at `engine.init()`, which waits for it, so the first timeline
  starts after it has finished.
- The **end list** runs once at `destroy()`, after the active timeline actions' end operations.
  It does not run on stop, on a loop, on a seek or on a timeline switch. Controllers attached in
  the start list and not removed in the end list are detached by `destroy()`.

**Compilation**: the block compiles to one init action named `init`, placed after the
`init-globaldata` action that holds the program-level globals:

```json
"initActions": [
  { "name": "init-globaldata", "startOperations": [ ... ], "endOperations": [] },
  { "name": "init", "startOperations": [ ... ], "endOperations": [ ... ] }
]
```

Without program-level globals there is no `init-globaldata`, and `init` is the only init action.

**Setup belongs in `init`**: a `CanvasController` attached in a timeline event (`at`,
`sequence`, `stagger`) is a warning (`canvas-controller-in-timeline`), because a timeline action
runs again on every loop wrap and backward seek. The quick fix *Move to init* moves the call into
the `init` block.

Why canvases go here: §8.1.2, **Attach canvases in `init`**.

---

### 3.6 Languages Declaration (Feature 037)

The `languages` block declares the available presentation languages and default language for internationalization.

**Syntax**:
```eligian
languages {
  [*] "<languageCode>" "<displayLabel>"
  ...
}
```

**Grammar**:
```
LanguagesBlock := 'languages' '{' LanguageEntry+ '}'
LanguageEntry  := '*'? STRING STRING
```

**Key Rules**:
1. **First Declaration Only**: If present, the `languages` block MUST be the first declaration in the file
2. **Single Language**: No default marker (`*`) required - first (and only) language is implicitly default
3. **Multiple Languages**: Exactly one language MUST be marked with `*` as the default
4. **Language Code Format**: Must follow IETF BCP 47 format: `xx-XX` (e.g., `en-US`, `nl-NL`, `fr-FR`)
   - Primary language: lowercase (e.g., `en`, `nl`, `fr`)
   - Region code: uppercase (e.g., `US`, `NL`, `FR`)
5. **No Duplicates**: Each language code must be unique within the block

**Validation**:
- Invalid language code format → "Invalid language code format. Expected format: 'xx-XX' (e.g., 'en-US', 'nl-NL', 'fr-FR')"
- Missing default marker (multiple languages) → "Multiple languages declared but no default language marked with '*'"
- Multiple default markers → "Only one language can be marked as default with '*'"
- Duplicate language codes → "Duplicate language code: 'xx-XX'"
- Languages block not first → "languages block must be the first declaration"

**Compilation**:

The languages block compiles to Eligius configuration properties:
- `language: TLanguageCode` - The default language code
- `availableLanguages: ILabel[]` - Array of all available languages with UUIDs

```typescript
// Eligius types
type TLanguageCode = `${Lowercase<string>}-${Uppercase<string>}`;

interface ILabel {
  id: string;              // UUID v4
  languageCode: TLanguageCode;
  label: string;
}
```

**Examples**:

**Single Language (implicit default)**:
```eligian
// Most common use case - monolingual presentation
languages {
  "en-US" "English"
}

// Compiles to:
// {
//   "language": "en-US",
//   "availableLanguages": [
//     { "id": "<uuid>", "languageCode": "en-US", "label": "English" }
//   ]
// }
```

**Multiple Languages (explicit default)**:
```eligian
// Multilingual presentation with Dutch as default
languages {
  * "nl-NL" "Nederlands"
    "en-US" "English (US)"
    "en-GB" "English (UK)"
    "fr-FR" "Français"
    "de-DE" "Deutsch"
}

// Compiles to:
// {
//   "language": "nl-NL",
//   "availableLanguages": [
//     { "id": "<uuid>", "languageCode": "nl-NL", "label": "Nederlands" },
//     { "id": "<uuid>", "languageCode": "en-US", "label": "English (US)" },
//     { "id": "<uuid>", "languageCode": "en-GB", "label": "English (UK)" },
//     { "id": "<uuid>", "languageCode": "fr-FR", "label": "Français" },
//     { "id": "<uuid>", "languageCode": "de-DE", "label": "Deutsch" }
//   ]
// }
```

**The language of the page**: a bundle (`--bundle`, `eligian dev`) writes the default language as
the `lang` of `<html>`, and a screen reader picks its pronunciation by it. So declare the language of
a presentation in one language too: without a `languages` block it says `en-US`.

**Switching at runtime**: put a `LanguageController` (§8.1.1) on an element with a button per
language. A bundle (`--bundle`, `eligian dev`) of a program that uses it remembers the visitor's
choice, opens in it the next time, lets `?lang=nl` in the address choose, and keeps the `lang`
attribute of `<html>` right.

```eligian
init [
  with "#languages" { addController("LanguageController") }
]
```

**IDE Support**:

- **Hover Tooltips**: Hovering over the `languages` keyword shows type information:
  - Single language: `"Languages: 1 language, default: en-US"`
  - Multiple languages: `"Languages: 5 languages, default: nl-NL"`
- **Code Completion**: Auto-complete for common language codes
- **Validation**: Real-time validation of language code format and default markers

**Backward Compatibility**:

If no `languages` block is present, the compiler defaults to:
```json
{
  "language": "en-US",
  "availableLanguages": [
    { "id": "<uuid>", "languageCode": "en-US", "label": "English" }
  ]
}
```

---

## 4. Actions

### 4.1 Regular Actions

Regular actions contain a sequence of operations:

```eligian
action <name> [
  <operation>*
]

action <name>(<parameters>) [
  <operation>*
]
```

**Example**:

```eligian
action showElement [
  selectElement("#box")
  addClass("visible")
]

action fadeIn(selector: string, duration: number) [
  selectElement(selector)
  animate({opacity: 1}, duration)
]
```

### 4.2 Endable Actions

Endable actions have separate start and end operation sequences:

```bnf
endable action <name> [
  <start-operations>*
] [
  <end-operations>*
]

endable action <name>(<parameters>) [
  <start-operations>*
] [
  <end-operations>*
]
```

The end block is a run of its own: it does not get the element that the start block selected (`ELIGIUS_EXECUTION_MODEL.md`, probed: "start and end blocks are independent runs, each starting from an empty operationData"). An end block that changes an element selects it first. `check` rejects an end block that uses `selectedElement` without selecting (`missing-action-dependency` at the call).

**Example** (compiled next to the `layout.html` and `styles.css` of §11.2):

```eligian
styles "./styles.css"
layout "./layout.html"

endable action highlight [
  selectElement("#title")
  addClass("on")
] [
  selectElement("#title")
  removeClass("on")
]

timeline "main" in "#app" using raf {
  at 0s..2s highlight()
}
```

**Compilation**: the start block becomes the action's `startOperations`, the end block its `endOperations`. `eligian compile`, ids replaced as in §11.2. JSON path: `actions[0]`.

```json
{
  "id": "<id>",
  "name": "highlight",
  "startOperations": [
    {
      "id": "<id>",
      "systemName": "selectElement",
      "operationData": {
        "selector": "#title"
      }
    },
    {
      "id": "<id>",
      "systemName": "addClass",
      "operationData": {
        "className": "on"
      }
    }
  ],
  "endOperations": [
    {
      "id": "<id>",
      "systemName": "selectElement",
      "operationData": {
        "selector": "#title"
      }
    },
    {
      "id": "<id>",
      "systemName": "removeClass",
      "operationData": {
        "className": "on"
      }
    }
  ]
}
```

The timeline event runs `requestAction` + `startAction` at its start and `requestAction` + `endAction` at its end. JSON path: `timelines[0].timelineActions[0]`.

```json
{
  "id": "<id>",
  "name": "timeline-action-0-2",
  "startOperations": [
    {
      "id": "<id>",
      "systemName": "requestAction",
      "operationData": {
        "systemName": "highlight"
      }
    },
    {
      "id": "<id>",
      "systemName": "startAction",
      "operationData": {
        "actionOperationData": {}
      }
    }
  ],
  "endOperations": [
    {
      "id": "<id>",
      "systemName": "requestAction",
      "operationData": {
        "systemName": "highlight"
      }
    },
    {
      "id": "<id>",
      "systemName": "endAction",
      "operationData": {
        "actionOperationData": {}
      }
    }
  ],
  "duration": {
    "start": 0,
    "end": 2
  }
}
```

### 4.3 Visibility Modifiers (Feature 023 - Library Files)

Actions in library files can have visibility modifiers to control whether they can be imported:

```eligian
[visibility] action <name>(<parameters>) [
  <operations>*
]

[visibility] endable action <name>(<parameters>) [
  <start-operations>*
] [
  <end-operations>*
]
```

#### 4.3.1 Public Actions (Default)

Actions without a visibility modifier are **public** and can be imported by other files:

```eligian
library animations

// Public action - can be imported
action fadeIn(selector: string, duration: number) [
  selectElement(selector)
  animate({opacity: 1}, duration)
]
```

**Usage**:
```eligian
import { fadeIn } from "./animations.eligian"  // ✅ OK
```

#### 4.3.2 Private Actions

Actions marked with `private` keyword are **private** and can only be used within the same library:

```eligian
library utils

// Private helper - internal only
private action validateSelector(selector: string) [
  // Validation logic
]

// Public action using private helper
action safeSelect(selector: string) [
  validateSelector(selector)  // ✅ OK - same library
  selectElement(selector)
]
```

**Import Restriction**:
```eligian
import { validateSelector } from "./utils.eligian"
// ❌ ERROR: Cannot import private action 'validateSelector' from library
```

**Key Points**:
- **Library-only**: `private` keyword can only be used in library files
- **Same-library access**: Private actions can call other actions in the same library
- **Not importable**: Private actions cannot be imported by other files
- **Encapsulation**: Use private actions to hide implementation details

**Error in Program File**:
```eligian
// main.eligian (program file)
private action myAction() [...]
// ❌ ERROR: Visibility modifier 'private' can only be used in library files
```

### 4.4 Parameters

#### Syntax

```eligian
Parameter := <name> | <name> : <type>
```

#### Parameter Types

- `string` - String literals, selectors
- `number` - Numeric values (durations, coordinates, etc.)
- `boolean` - Boolean values
- `object` - Object literals
- `array` - Array literals

**Example**:

```eligian
action animateElement(
  selector: string,
  duration: number,
  easing: string
) [
  selectElement(selector)
  animate({opacity: 1}, duration, easing)
]
```

#### Parameter Access

Inside action bodies, parameters are accessed directly by name:

```eligian
action demo(value: number) [
  // ✅ Correct - direct parameter reference
  wait(value)
]
```

**Note**: The compiler automatically expands direct parameter references to `$operationdata.<paramName>` in the compiled output. You should always use the direct syntax for cleaner, more readable code.

### 4.5 Action Documentation

Actions can be documented using JSDoc-style comments placed directly above the action definition:

```eligian
/**
 * Fades in an element over a specified duration with custom easing
 * @param selector CSS selector for the target element
 * @param duration Animation duration in milliseconds
 * @param easing Easing function name (e.g., "ease-in", "linear")
 */
action fadeIn(selector: string, duration: number, easing: string) [
  selectElement(selector)
  animate({opacity: 1}, duration, easing)
]
```

#### Syntax

**Structure**:
```eligian
/**
 * <description>
 * @param [<type>] <name> [<description>]
 * ...
 */
action <name>(<parameters>) [...]
```

**Components**:
- **Description**: Main documentation text (appears before any `@param` tags)
- **@param tags**: Document each parameter with optional type and description
  - Format: `@param {type} name description`
  - Type is optional: `@param name description`
  - Description is optional: `@param {type} name`
  - Minimal form: `@param name`

**Markdown Support**:
JSDoc descriptions support basic markdown:
- **Bold**: `**text**`
- *Italic*: `*text*`
- Code spans: `` `code` ``
- Links: `[text](url)`

#### Auto-Generation

The VS Code extension automatically generates JSDoc templates. Type `/**` on the line above an action and press Enter:

```eligian
// 1. Position cursor here and type /**
action fadeIn(selector: string, duration: number) [...]

// 2. After pressing Enter, template auto-generates:
/**
 * |  <-- cursor positioned here for description
 * @param {string} selector
 * @param {number} duration
 */
action fadeIn(selector: string, duration: number) [...]
```

**Features**:
- Automatically generates `@param` tag for each parameter in order
- Pre-fills type annotations from action signature
- Infers types for untyped parameters using the type system
- Places cursor at description line for immediate editing

#### Hover Documentation

When hovering over an action invocation, the IDE displays formatted documentation from the JSDoc comment:

```eligian
timeline "demo" in "#app" using raf {
  // Hovering over "fadeIn" shows tooltip:
  // ### fadeIn
  //
  // Fades in an element over a specified duration with custom easing
  //
  // **Parameters:**
  // - `selector` (`string`) - CSS selector for the target element
  // - `duration` (`number`) - Animation duration in milliseconds
  // - `easing` (`string`) - Easing function name (e.g., "ease-in", "linear")

  at 0s..5s fadeIn("#box", 1000, "ease-in")
}
```

**Graceful Degradation**:
- Actions without JSDoc show basic signature: `actionName(param1: type1, param2: type2)`
- Partial JSDoc (description only, no `@param` tags) displays available information
- Malformed JSDoc falls back to signature without errors

#### Best Practices

**1. Document public actions** (reused across files):
```eligian
/**
 * Shows an element with fade-in animation
 * @param selector Element to show
 * @param duration Animation length in ms
 */
action show(selector: string, duration: number) [...]
```

**2. Private/utility actions** (used once) may skip documentation:
```eligian
action _helperAction [...]  // No JSDoc needed for internal helpers
```

**3. Use markdown for clarity**:
```eligian
/**
 * Animates element with **custom timing**
 *
 * Use `"ease-in"` for gradual start, `"linear"` for constant speed
 * @param easing Timing function name
 */
```

**4. Document expected parameter values**:
```eligian
/**
 * @param direction One of: "left", "right", "up", "down"
 * @param speed Pixels per second (100-1000 recommended)
 */
```

### 4.6 Calling Actions

Actions use the **unified call syntax** - they're called exactly like built-in operations:

```eligian
// Define an action
action fadeIn(selector: string) [
  selectElement(selector)
  addClass("visible")
]

// Call it in a timeline - same syntax as operations
timeline "demo" in "#app" using raf {
  at 0s..5s fadeIn("#box")
  at 5s..10s [
    fadeIn("#other")            // Inside a block, actions and operations mix
    setStyle({ color: "red" })  // Built-in operation - identical syntax
  ]
}
```

**Key Points**:
- Actions and operations use **identical calling syntax**
- The compiler automatically distinguishes between them by name resolution
- Action names **cannot** conflict with built-in operation names (compile error)
- The call of a timeline event itself must be an action, because the timeline starts it by name: `at 0s..5s fadeIn("#box")`, a `sequence` item, `stagger … with fadeIn()`, and the calls in the `for` or `if` of an event. A built-in operation there is an error (`operation-in-timeline-event`); put it in a `[ … ]` block
- **Imported actions** work identically to locally-defined actions (Feature 023)

**Name Collision Prevention**:

```eligian
// ❌ ERROR: Cannot define action with operation name
action selectElement() [  // Compile error: name conflicts with built-in operation
  ...
]

// ✅ OK: Custom name that doesn't conflict
action mySelectElement() [
  ...
]
```

**Using Imported Actions** (Feature 023):

Imported actions work identically to local actions:

```eligian
// Import from library
import { fadeIn, slideIn } from "./animations.eligian"

// Define local action
action customAnimation(selector: string) [
  selectElement(selector)
  addClass("animated")
]

timeline "demo" in "#app" using raf {
  at 0s..2s fadeIn("#title")           // Imported action
  at 2s..4s slideIn("#content")        // Imported action
  at 4s..6s customAnimation("#footer") // Local action
  at 6s..8s [ selectElement("#box") addClass("on") ]  // Built-in operations, in a block
}
```

### 4.7 Operation Data and Action Contracts (Feature 047)

Eligius passes one `operationData` object through an action's operations. Operations read
properties from it (dependencies, e.g. `addClass` needs `selectedElement`) and add properties
to it (outputs, e.g. `selectElement` adds `selectedElement`). Some operations erase properties
after use.

A called action starts with its caller's operation data, so it may rely on the caller:

```eligian
action highlight() [
  addClass("on")            // needs selectedElement: required from the caller
]

action show() [
  selectElement("#box")
  highlight()               // ✅ show provides selectedElement
]

timeline "main" in "#app" using raf {
  at 0s..1s show()          // ✅
  at 1s..2s highlight()     // ❌ Action 'highlight' requires 'selectedElement' ...
}
```

- **Contracts are inferred.** Each action's contract is the set of properties it reads without
  creating them. Contracts propagate through calls, and the editor shows them in the action's
  hover ("Requires from the caller").
- **Reported at entry points.** Errors appear where the starting data is known: timeline
  events, `sequence`/`stagger` items and inline blocks (start empty), event actions (start
  with only `eventArgs`), and `DOMEventListenerController` action lists (only `eventTarget`
  and the controller's `actionOperationData`, plus what earlier listed actions return).
- **Erasures are always errors**, wherever they occur: using a property that an earlier
  operation erased on the same path.
- **Parameters are not erased.** A parameter is a property of the action's operation data
  under its own name, and some operations erase a property of that name (`selectElement`
  removes `selector`). The compiler keeps such a parameter around the operation when the
  block uses it again (later in the same start or end block, or in the next iteration of a
  loop), so `action twice(selector) [ selectElement(selector) … selectElement(selector) … ]`
  and forwarding `inner(selector)` after `selectElement(selector)` work.
- **An input that is left out stays empty.** `createElement("span")` in an action with a
  parameter `text` makes an empty span: a parameter never fills an optional input that the call
  leaves out, and neither does a parameter of an action that called this one. What an action reads
  itself (`$operationdata.text`, or what an operation requires) it does get from its caller.
- **Outputs don't flow back.** A called action's outputs are not visible to its caller: after
  the call, the caller continues with its own operation data.
- **Branches and loops:** after `if/else`, only properties available in both branches remain.
  A `for` body may run zero times, so it adds nothing afterwards.
- **Dynamic outputs:** `setOperationData`, `setData` (`$operationdata.` targets),
  `removePropertiesFromOperationData` and `clearOperationData` are modelled from literal
  arguments. A non-literal argument stops further checking on that path.
- **Libraries:** a library action is checked where a program calls it, never in the library
  file on its own.

---

## 5. Event Actions

Event actions are special action definitions that execute in response to runtime events fired by the application or the Eligius timeline engine. Unlike regular actions that are explicitly invoked in timelines, event actions are triggered automatically when their associated event occurs.

### 5.1 Event Action Definition

**Syntax** (BNF notation):
```bnf
on event <eventName> (topic <topicName>)? action <ActionName> (( <parameters>? ))? [
  <operations>*
]
```

Where:
- `<eventName>` is a string literal naming an Eligius event (e.g., `"language-change"`, `"timeline-play"`) or an event that the program broadcasts itself; see section 5.10
- `(topic <topicName>)?` is optional - use parentheses to indicate optionality in BNF
- `<ActionName>` is an identifier starting with an uppercase letter
- `<parameters>?` is an optional comma-separated parameter list; with no parameters the parentheses can be omitted (`action ShowCompletionMessage [ ... ]`), as for regular actions
- `[` and `]` are **literal square brackets** in the Eligian syntax (not EBNF notation)

**Components**:
- **eventName**: String literal - the Eligius event to listen for (e.g., "timeline-play", "language-change", "timeline-complete"). An unknown name is a compile error (section 5.10).
- **topicName**: Optional string literal - namespace for the event (allows multiple handlers for same event name in different contexts)
- **ActionName**: Identifier - name of the event action (should start with uppercase letter per convention)
- **parameters**: Optional parameter list - receives data from `eventArgs` array at runtime
- **operations**: Operation sequence - executes when event fires

**Note on Notation**: In this specification, we use `(...)` or `?` to indicate optional elements in BNF notation. The square brackets `[` and `]` in the syntax above are **literal characters** in Eligian code, not BNF notation.

**Example**:
```eligian
/**
 * Handle language change events
 * @param languageCode The new language code (e.g., "en-US", "nl-NL").
 *   Eligius types this as TLanguageCode, which maps to the DSL `string` annotation.
 */
on event "language-change" action HandleLanguageChange(languageCode: string) [
  selectElement("#language-display")
  setElementContent(languageCode)
  addClass("highlight")
  log(languageCode)
]
```

### 5.2 Event Topics (Namespacing)

Event topics allow multiple event actions to handle the same event name in different contexts. This is useful when you want different behaviors for the same event in different parts of your application.

**Syntax**:
```eligian
on event "<eventName>" topic "<topicName>" action <ActionName>(<parameters>) [
  <operations>*
]
```

**Example**:
```eligian
// Handle seek requests in the navigation context
on event "timeline-seek-request" topic "navigation" action HandleNavSeek(position: number) [
  selectElement(".nav-item")
  removeClass("active")
  selectElement("#nav-position")
  setElementContent(position)
]

// Handle seek requests in the scrubber context - same event, different topic
on event "timeline-seek-request" topic "scrubber" action HandleScrubberSeek(position: number) [
  selectElement("#scrubber-status")
  if (position == 0) {
    setElementContent("Start")
  } else {
    setElementContent(position)
  }
]
```

**Key Points**:
- **Optional**: Topics are optional - omit the `topic "<name>"` clause for global event handlers
- **Same event, multiple handlers**: Multiple event actions can listen to the same event name if they use different topics
- **Topic collision**: Two event actions with the same event name AND same topic (or both no topic) produce a warning (section 5.6)
- **Dispatching**: At runtime, events can be fired with or without a topic - only matching handlers execute

### 5.3 Parameter Mapping

Event action parameters map to the `eventArgs` array passed when the event is fired at runtime:

**Parameter Position Mapping**:
```eligian
// Event action definition
on event "timeline-seek" action HandleSeek(seekPosition: number, currentPosition: number, duration: number) [
  // seekPosition    = eventArgs[0]
  // currentPosition = eventArgs[1]
  // duration        = eventArgs[2]
  selectElement("#seek-target")
  setElementContent(seekPosition)
  selectElement("#seek-from")
  setElementContent(currentPosition)
  selectElement("#seek-duration")
  setElementContent(duration)
]
```

**Runtime Dispatch**:
```javascript
// JavaScript code that fires the event
eventbus.broadcast("timeline-seek", [12, 4, 60]);
```

**Zero-Parameter Events**:
Event actions can have zero parameters for events that carry no data:

```eligian
/**
 * Handle timeline completion (no parameters needed)
 */
on event "timeline-complete" action HandleTimelineComplete() [
  selectElement("#status")
  setElementContent("Timeline complete!")
  addClass("complete")
]
```

### 5.4 Event Action Naming Convention

**Convention**: Event action names should start with an uppercase letter (PascalCase) to distinguish them from regular actions:

```eligian
// ✅ Good - PascalCase for event actions
on event "timeline-play" action HandlePlay() [...]
on event "timeline-pause" action HandlePause() [...]

// ⚠️ Discouraged - lowercase (but not an error)
on event "timeline-play" action handlePlay() [...]
```

**Rationale**: This convention makes it clear at a glance which actions are event-driven vs. explicitly called in timelines.

### 5.5 Event Names

An event name is one of the events of Eligius (full list in section 5.10), or an event that the program broadcasts itself with `broadcastEvent`, also in a library action that it uses. Any other name is a compile error with "Did you mean?" suggestions, or a warning when the program has a `broadcastEvent` with a name that is only known while playing. A name that the code of the host module (`extensions`) has is not reported. Use a `topic` to give the same event several handlers for different contexts.

Commonly used events:

**Timeline** (fired by the Eligius engine):
- `timeline-play`, `timeline-pause`, `timeline-stop`, `timeline-restart`, `timeline-complete`
- `timeline-seek` (seekPosition, currentPosition, duration), `timeline-seeked` (position, duration), `timeline-time` (position)

**Engine**:
- `timeline-route-change` (routeName, previousRouteName, cause): the current route changed
- `engine-error` (error), `engine-command-error` (command, error)

**Language Manager**:
- `language-change` (language: TLanguageCode)

**Controller**:
- `dom-mutation` (payload)

### 5.6 Validation Rules

**Empty Event Name**:
```eligian
on event "" action HandleEmpty() [...]
// ❌ ERROR: Event name cannot be empty
```

**Empty Topic String**:
```eligian
on event "timeline-play" topic "" action HandlePlay() [...]
// ❌ ERROR: Event topic cannot be an empty string. Either provide a topic name or omit the topic clause entirely.
```

**Duplicate Event Action** (warning, reported on every duplicate):
```eligian
on event "timeline-play" action HandlePlay() [...]
on event "timeline-play" action HandlePlayAgain() [...]
// ⚠️ WARNING: Multiple handlers defined for event 'timeline-play'. This may cause unexpected behavior.
```

**Topic Collision** (warning):
```eligian
on event "timeline-play" topic "nav" action HandleNavPlay() [...]
on event "timeline-play" topic "nav" action AnotherNavPlay() [...]
// ⚠️ WARNING: Multiple handlers defined for event 'timeline-play' with topic 'nav'. This may cause unexpected behavior.
```

**Name of an action** (error, `event_action_name_conflict`): Eligius has one list of names for actions and event actions.
```eligian
action reset() [...]
on event "timeline-play" action reset() [...]
// ❌ ERROR: Event action 'reset' has the same name as an action, which the engine refuses. Rename one of them.
```

**Note**: Only errors block compilation (CLI and extension compile command); a program with warnings compiles.

**Name Collision with Built-in Operations**:
Event actions cannot have names that conflict with built-in operations:
```eligian
on event "timeline-play" action selectElement() [...]
// ❌ ERROR: Event action name 'selectElement' conflicts with built-in operation
```

### 5.7 Control Flow in Event Actions

Event actions support the full set of control flow statements:

**If/Else**:
```eligian
on event "timeline-seeked" action HandleSeeked(position: number, duration: number) [
  selectElement("#seek-status")
  setElementContent(position)
  if (position == duration) {
    selectElement("#seek-indicator")
    addClass("success")
    removeClass("error")
    selectElement("#seek-count")
    setElementContent(duration)
  } else {
    selectElement("#sync-indicator")
    addClass("error")
    removeClass("success")
  }
]
```

**For Loops**:
```eligian
// request-label-collections passes (labelIds: string[], callback): string[] maps to
// the `array` annotation; the callback has no DSL annotation and stays untyped
on event "request-label-collections" action HandleLabelCollections(labelIds: array, callback) [
  for (id in labelIds) {
    selectElement(".label-template")
    setElementContent(@@id)
    addClass("loaded")
  }
]
```

**Break/Continue**:
```eligian
on event "request-label-collections" action HandleLabelCollections(labelIds: array, callback) [
  for (id in labelIds) {
    if (@@id == "") {
      continue
    }
    if (@@id == "stop") {
      log("Stop marker encountered, ending loop")
      break
    }
    processLabel(@@id)
  }
]
```

### 5.8 Event Actions vs. Regular Actions

| Feature | Regular Actions | Event Actions |
|---------|----------------|---------------|
| **Invocation** | Explicitly called in timelines | Automatically triggered by events |
| **Timing** | Scheduled at specific times | Executes when event fires |
| **Parameters** | Passed at call site | Received from `eventArgs` array |
| **Naming** | lowercase or camelCase | PascalCase (convention) |
| **Syntax** | `action name() [...]` | `on event "name" action Name() [...]` |
| **Endable** | Can be endable actions | Cannot be endable (runtime events have no duration) |

### 5.9 Compilation Model

Event actions compile to `IEventActionConfiguration` objects in `eventActions` of the Eligius JSON.

**Input** (Eligian, compiled next to the `layout.html` and `styles.css` of §11.2):

```eligian
styles "./styles.css"
layout "./layout.html"

on event "language-change" topic "settings" action HandleLanguageChange(languageCode: string) [
  selectElement("#title")
  setElementContent(languageCode)
]

timeline "main" in "#app" using raf {
  at 0s..2s [
    selectElement("#title")
    addClass("on")
  ] [
    selectElement("#title")
    removeClass("on")
  ]
}
```

**Output**: `eligian compile`, ids replaced as in §11.2. JSON path: `eventActions[0]`.

```json
{
  "id": "<id>",
  "name": "HandleLanguageChange",
  "eventName": "language-change",
  "eventTopic": "settings",
  "startOperations": [
    {
      "id": "<id>",
      "systemName": "selectElement",
      "operationData": {
        "selector": "#title"
      }
    },
    {
      "id": "<id>",
      "systemName": "setOperationData",
      "operationData": {
        "properties": {
          "template": "$operationData.eventArgs.0"
        }
      }
    },
    {
      "id": "<id>",
      "systemName": "setElementContent"
    }
  ]
}
```

**Key Compilation Details**:
- `id` is a random UUID, new on every compile
- The operations are the event action's `startOperations`; there is no `endOperations` key
- `eventTopic` is only present when the topic clause is written
- A parameter is read by its position in the event's arguments: `languageCode`, the first parameter, compiles to `$operationData.eventArgs.0`. Here the `setOperationData` before `setElementContent` sets its `template` to that value
- An event action starts with only `eventArgs` in its operationData (`ELIGIUS_EXECUTION_MODEL.md`, probed: "an event action starts with only eventArgs"), so it selects its own elements, as above
- Otherwise the operations are compiled like those of a regular action

### 5.10 Event Name Validation (Feature 029)

The compiler validates event names against the events exported by Eligius (`eventmetadata` from the `eligius` package, generated into `packages/language/src/completion/metadata/timeline-events.generated.ts`). This catches typos and undefined event names before runtime.

**Validation Features**:
- Unknown event names are errors with "Did you mean?" suggestions; an event that the program broadcasts itself is known, and one that a host module may broadcast is a warning (section 5.5)
- Argument count: a warning when the action has more parameters than the event has arguments, because the extra ones are undefined. Fewer parameters are fine: the other arguments are not read
- Type annotations (opt-in): the Eligius argument type is mapped to its DSL annotation (`string`, `number`, `boolean` as-is; `TLanguageCode` → `string`; `T[]` / `Array<T>` → `array`; `Record<...>` and object literal types → `object`) and compared with the declared annotation. Arguments typed `any` or as callbacks have no DSL annotation; annotating them is an error, leave them untyped.

**Example - Invalid Event Name**:
```eligian
// ❌ ERROR: Unknown event name: 'langauge-change' (Did you mean: language-change?)
on event "langauge-change" action HandleLanguageChange(language) [
  log(language)
]
```

**Example - Argument Count Mismatch**:
```eligian
// ⚠️ WARNING: Event 'timeline-time' provides 1 arguments, but action declares 2 parameters. Parameter 'duration' will be undefined at runtime (event supplies only 1 argument).
on event "timeline-time" action HandleTime(position: number, duration) [
  log(position)
]
```

**Example - Type Mismatch**:
```eligian
// ❌ ERROR: Type mismatch for parameter 'language': declared as 'number' but event provides 'TLanguageCode' (annotate as 'string')
on event "language-change" action HandleLanguageChange(language: number) [...]

// ❌ ERROR: Type mismatch for parameter 'payload': declared as 'object' but event provides 'any', which has no Eligian type annotation. Remove the annotation.
on event "dom-mutation" action HandleMutation(payload: object) [...]
```

**Valid Eligius Events** (arguments in parentheses; `?` marks an optional one):
```
Timeline:
  timeline-complete, timeline-firstframe, timeline-pause, timeline-pause-request,
  timeline-play, timeline-play-request, timeline-play-toggle-request, timeline-resize,
  timeline-resize-request, timeline-restart, timeline-stop, timeline-stop-request,
  timeline-container-request, timeline-current-timeline-change (timelineUri),
  timeline-duration (getDuration), timeline-duration-request,
  timeline-seek (seekPosition, currentPosition, duration),
  timeline-seek-request (position), timeline-seeked (position, duration),
  timeline-time (position), timeline-play-state-request,
  captions-change (shown), captions-state-request, captions-toggle-request

Engine:
  engine-command-error (command, error), engine-error (error),
  timeline-route-change (routeName, previousRouteName, cause)

Engine Request:
  request-current-language, request-current-timeline-position,
  request-label-collection (language, callback), request-label-collections (labelIds, callback),
  request-timeline-cleanup, request-timeline-uri (uri, position?),
  request-translation (key, params?), timeline-request-current-timeline

Language Manager:
  language-change (language: TLanguageCode)

Controller:
  dom-mutation (payload)

Messages (use `on message`, section 5.13):
  message (args)
```

**Implementation Details**:
- Validation in `packages/language/src/validators/event-action-validator.ts` (`checkEventNameExists`, argument count and type checks)
- **The two sides of an event** are compared. A handler without a topic does not hear a broadcast with one, and the other way around:

  ```eligian
  on event "moved" action onMove(x: number, y: number) [ log(x + y) ]
  timeline "test" in "#app" using raf {
    at 0s..1s [
      broadcastEvent([1, 2], "moved")
      broadcastEvent([1], "moved")                  // ⚠ onMove also takes 'y'
      broadcastEvent(["a", 2], "moved")             // ⚠ 'x' expects number
      broadcastEvent([1, 2], "movd")                // ⚠ nothing listens. Did you mean: moved?
      broadcastEvent([1, 2], "moved", "map")        // ⚠ nothing listens with this topic
      broadcastEvent(["5s"], "timeline-seek-request") // ❌ 'position' expects number
      broadcastEvent(["nope"], "request-timeline-uri") // ❌ no such timeline
      broadcastEvent(["xx-XX"], "language-change")  // ❌ no such language
    ] []
  }
  ```

  What the engine itself does with an event (`timeline-seek-request`, `request-timeline-uri` and `language-change`) is an error when it is wrong, because the engine then does nothing. A parameter of a handler for an event of Eligius has the type that the event gives it, without an annotation
- Codes: `event-not-heard`, `event-not-sent` (warnings), `unknown-language`, `unknown_event_name`, `event_name_must_be_literal`, `empty_event_name`, `event_type_mismatch` (errors), `event_argument_count_mismatch`, `unnecessary_type_annotation` (warnings)

### 5.11 IDE Support and Code Completion (Feature 030)

The VS Code extension provides intelligent code completion for event actions, auto-generating complete action skeletons from event metadata.

**Trigger**: Type `on event ` and press **Ctrl+Space** (or Cmd+Space on macOS), also between the quotes of `on event ""` and `topic ""`. In an event action that is there already, only the name is replaced.

**What You Get**:
- Dropdown list of all Eligius events with descriptions
- Selecting an event auto-generates a complete action skeleton:
  - Action name in camelCase convention (e.g., `handleLanguageChange`)
  - Parameters named after the event arguments, annotated with the DSL equivalent of the Eligius type (`TLanguageCode` → `string`, `string[]` → `array`); arguments typed `any` or as callbacks are emitted untyped
  - Empty operation body with the cursor placed inside

**Example Workflow**:
```eligian
// 1. Type this and press Ctrl+Space
on event "|"

// 2. Dropdown shows the events:
//    - language-change: Fires when language changes (param: language: string)
//    - timeline-complete: Fires when timeline finishes ()
//    - timeline-route-change: Fires when the current route changes (params: routeName, ...)
//    ...

// 3. Select "language-change" and get (cursor inside the brackets;
//    TLanguageCode maps to the string annotation):
on event "language-change" action handleLanguageChange(language: string) [

]

// Selecting "timeline-seek" yields fully annotated parameters:
on event "timeline-seek" action handleTimelineSeek(seekPosition: number, currentPosition: number, duration: number) [

]
```

**Naming Convention**:
- Event action names generated in **camelCase** starting with lowercase `handle`
- Examples:
  - `"language-change"` → `handleLanguageChange`
  - `"timeline-route-change"` → `handleTimelineRouteChange`
  - `"timeline-complete"` → `handleTimelineComplete`

**Implementation Details**:
- Completion in `packages/language/src/completion/event-completion-handler.ts`
- Event metadata with parameter counts and types in `timeline-events.generated.ts`
- Skeleton generation in `packages/language/src/completion/event-action-skeleton.ts`

### 5.12 Controller Autocomplete (Feature 035)

The VS Code extension provides intelligent autocomplete for Eligius controllers, with context-aware completion for controller names and parameters.

**Controller Name Completion**:

Type `addController(` and press **Ctrl+Space** (or Cmd+Space on macOS) to see all available controllers.

**Dual Completion Modes**:

1. **Immediate completion** (no quotes typed):
   ```eligian
   addController(|)  // Cursor here, press Ctrl+Space
   // → Shows: LabelController, NavigationController, LottieController, ...
   // → Selecting "LabelController" inserts: "LabelController" (with quotes)
   ```

2. **Filtered completion** (quotes already typed):
   ```eligian
   addController("Lab|")  // Cursor here, typing filters the list
   // → Shows: LabelController
   // → Selecting completes to: "LabelController"
   ```

**Label ID Completion** (LabelController only):

For the second parameter of `LabelController`, autocomplete suggests imported label IDs:

```eligian
locales "./translations.json"  // Import locales first

timeline "demo" in "#app" using raf {
  on enter [
    selectElement("#title")
    addController("LabelController", "|")  // Press Ctrl+Space
    // → Shows: welcome.title, welcome.subtitle, button.submit, ...
  ]
}
```

**Completion Features**:
- **Controller metadata**: Auto-generated from Eligius controller registry
- **Parameter hints**: Shows controller parameters in detail text
- **Hover documentation**: Hover over controller names for descriptions
- **Type-ahead filtering**: VS Code filters as you type

**Available Controllers**: the table of section 8.1.1.

**Implementation Details**:
- Controller completion in `packages/language/src/completion/controllers.ts`
- Context detection in `packages/language/src/completion/context.ts`
- Controller metadata in `packages/language/src/completion/metadata/controllers.generated.ts`
- Hover provider in `packages/language/src/eligian-hover-provider.ts`

### 5.13 Messages between presentations (spec 067)

Two or more running presentations can send each other messages: a big screen and the phones in
the room, a presentation and its control panel. A message is declared once, in a library that all
of them import, so the editor checks both ends.

```eligian
library quiz

/** What somebody answered */
message vote(answer: string)
/** The question on the big screen */
message question(index: number) kept
```

```eligian
// phone.eligian
import { vote, question } from "./quiz.eligian"
channel "quiz-night"

on message question action show(index) [
  selectElement("#question")
  setElementText("Question " + index)
]

timeline "phone" in "#app" using raf {
  on enter [ on click "#a" send vote("A") ]
  at 0s..1s [ selectElement("#app") ]
}
```

- **`message <name>(<name>: <type>, …)? kept?`** in a library or a program. The types are
  `string`, `number`, `boolean` and lists of values (`"A" | "B"`), and every argument has one. Without arguments the parentheses
  may be left out.
- **`channel "<name>"`**, once in a program, connects it to the other presentations on the
  channel with that name. Without it, a program that sends or receives is an error
  (`message-without-channel`), also when a library action it imports does the sending.
- **`send <message>(<arguments>)`** is a statement in any block, and a verb of `on <event>` and
  `on key`. As a verb its arguments are known at compile time, like those of `run`.
- **`on message <message> action <name>(<parameters>) [ … ]`** receives. The parameters are the
  arguments in order; without a type they get the type of the declaration. One parameter more is
  the sender (`count(answer, sender)`): an anonymous `string` that is the same for every message
  of one presentation. It tells the others apart, for example to count one vote per phone. With
  `eligian present` it stays the same when a phone reloads; elsewhere a reload gives another one.
- **`kept`**: a presentation that opens later, or reloads, receives the last one of each kept
  message, and a seek or a jump sends it too. Other messages are only sent while playing or by
  the user.

What to know:

- The sender does not receive its own message.
- What arrives is checked against the declaration (the name, the number of arguments, their
  types). Anything else is dropped, with a warning in the console.
- **The text of a message is somebody else's.** `setElementContent` and the other operations that
  read HTML would run a script in it, so a text argument that ends up there is an error
  (`message-as-html`), also through a `+`, a constant,
  the operation data (`concatenateStrings`, `setOperationData`), a loop or an action. Text that is
  first stored in global data or broadcast to another event is not followed. Use `setElementText`.
- A message is part of the library it is declared in: an import of one message or action tells
  the program about the others of that library, so a message it ignores is not a mistake.
- Bundles hear each other in windows of one browser, on one address (`BroadcastChannel`).
  `eligian dev stage.eligian phone.eligian` serves several programs that hear each other. In
  `eligian smoke`, `render`, `look` and `a11y` nothing is sent and nothing arrives, except what
  the `message` steps of a smoke scenario send.
- `eligian present <bundle> --audience <bundle>` lets phones on the same network join, without a
  change to the programs. A phone can send only the messages that its own program sends, and they
  reach the big screen only.
- Previews in VS Code hear each other. When a presentation declares messages, a row under the
  controls of its preview sends one by hand, to try it without the presentation it talks to.
- `message`, `channel`, `send` and `kept` are contextual keywords.

**Compiles to** `messages` of the configuration (`channel`, `declarations`), the operation
`sendMessage(messageName, messageArgs)`, and an event action on the event `message` with the name
of the message as its topic. The verb `send` runs a synthetic action `__send__<name>`. The name on
the channel is that of the declaration, whatever alias a program gives it. A raw `sendMessage` is
checked as `send` is, with the code `unknown-message` for the name; the same code warns for an
`on event "message"` whose topic is no message of the program.

A complete example is `examples/live-quiz`.

---

## 6. Timelines

### 6.1 Timeline Declaration

```eligian
timeline <name> in <containerSelector> using <provider> [<scrollSelector>] [step <time>] [from <source>] [loop] [duration <time>] {
  <events>*
}
```

**Parameters**:
- `name`: String literal - timeline identifier
- `containerSelector`: String literal - CSS selector for container element
- `provider`: Timeline provider type
- `source`: (Optional) Source file for video/audio providers
- `scrollSelector`: (Optional, `scroll` only) the scrollable element; defaults to `containerSelector`
- `step <time>`: (Optional, `keyboard` only) how far one press of an arrow key moves the position;
  1 second without it. It must be positive and not relative
- `loop`: (Optional) restart the timeline when it ends (Feature 049)
- `duration <time>`: (Optional) explicit timeline duration; without it, the end of the last event is used.
  It must be positive and not relative. Events that end after it get a warning (Feature 049)

The options come in the order shown.

**Providers**:
- `video` - Video element (requires `from` source)
- `audio` - Audio element (requires `from` source)
- `raf` - RequestAnimationFrame loop (no source)
- `scroll` - Scroll-driven: the scroll progress of an element maps onto the timeline duration, which is required (Feature 049). Compiles to an animation timeline with its own `ScrollPositionSource`
  The scroll element must exist in the layout HTML or the imported CSS (error), and some CSS rule or inline style should make it scroll vertically (`overflow-y: auto`; a warning). The preview also checks that it really scrolls: computed overflow and content taller than the element.
- `keyboard` - The arrow keys: the position stands still until a key is pressed, and moves one `step` per press (see below)
- `custom` - Custom provider (no source)

**Example**:

```eligian
timeline "presentation" in ".slide-container" using video from "slides.mp4" {
  at 0s..5s showTitle()
  at 5s..10s showContent()
}

timeline "animation" in "#canvas" using raf {
  at 0s..2s fadeIn("#box")
}

timeline "Story" in "#stage" using scroll "#scroller" duration 120s {
  at 0s for 10s [ selectElement("#intro") addClass("visible") ]
}

timeline "Ambient" in "#bg" using raf loop duration 30s {
  at 0s..30s [ selectElement("#bg") addClass("glow") ]
}

timeline "Deck" in "#stage" using keyboard step 5s {
  at 0s..5s [ selectElement("#one") addClass("visible") ] [ selectElement("#one") removeClass("visible") ]
  at 5s..10s [ selectElement("#two") addClass("visible") ] [ selectElement("#two") removeClass("visible") ]
}
```

**Keyboard timelines**: `using keyboard` compiles to an animation timeline with its own
`KeyboardStepSource`.

| Key | Moves |
|-----|-------|
| Right / Left | one `step` forwards / back |
| Shift + Right / Left | ten steps |
| Home / End | to the start / the end |
| Down / Up | to the next / previous route of the timeline, when it has two or more; otherwise the keys keep scrolling the page |

- At the start and the end the keys stop. With `loop` they go on at the other end: the end is shown
  first, and one more press goes to the start.
- Without `duration` the timeline ends where its last event ends, as with `raf`.
- A key that an `on key` interaction or a `KeyboardController` handles is left to it, and keys typed
  in a form field do nothing.
- A step on another provider is the error `timeline-step-not-keyboard`; a step that is not
  positive, or relative, is `timeline-step-invalid`.
- A program that embeds the compiled configuration in a page of its own: Eligius 4.7 runs nothing on a
  keyboard timeline that opens the presentation until a key is pressed. Call
  `engine.seek(engine.position)` after `engine.start()`, as a bundle, `eligian dev` and the preview do.

`loop`, `duration`, `scroll`, `keyboard` and `step` are contextual keywords: they remain usable as parameter and
variable names. Hovering a timeline header shows its provider, effective duration and whether it
loops.

#### Captions

A `video` or `audio` timeline names its caption files in its body, one per language:

```eligian
timeline "Film" in "#player" using video from "./media/intro.mp4" {
  captions {
    "en-US" "./media/intro.en.vtt"
    "nl-NL" "./media/intro.nl.vtt"
  }
  at 0s..5s showContent()
}
```

- The files are [WebVTT](https://www.w3.org/TR/webvtt1/). The browser draws them over the video,
  in the current language of the presentation; without a file for `nl-NL` it takes the one for `nl`,
  and otherwise the first. A label of the `languages` block (§3.6) names the track.
- They are hidden until something switches them on: a button with a `CaptionsToggleController`
  (§8.1.1). `captions shown { … }` shows them from the start.
- With `audio` they show when the player has a size: give `.eligius-video` one in the CSS.
- A bundle and the preview hold the captions in the configuration itself, because a browser does not
  load them for a page opened from disk.
- At most one block per timeline (`captions-duplicate`), only with `video` or `audio`
  (`captions-not-media`). The language codes and paths follow the rules of `languages` (§3.6) and
  of imports (§3.2.3). `eligian check` also reports `captions-file-missing`, and
  `captions-not-webvtt` for a file that does not start with `WEBVTT`.
- `captions` and `shown` are contextual keywords.

#### Lifecycle blocks: `on enter` / `on leave`

Operations that run when the timeline becomes active, and when it is left:

```eligian
timeline "Logic" in "#stage" using raf {
  on enter [ showView("#ch3") on click "#c3-to-hub" navigate "Hub" ]
  on leave [ hideView("#ch3") ]
  at 0s for 7s [ narrate("const names a value") ]
}
```

- `on enter` runs when the timeline becomes active: the first timeline when the presentation
  starts, any other one when it is navigated or switched to.
- `on leave` runs when the timeline is left: a `navigate` / switch to another timeline, a stop,
  or the engine being destroyed. It does **not** run when the timeline's content ends, so a view
  shown in `on enter` stays up after the last event.
- At most one of each per timeline, in any order and anywhere in the body. Both are operation
  lists like an inline `at` block (operations and action calls; an endable action called in
  `on leave` is ended).
- They compile to one open-ended timeline action (`duration: { start: 0 }`, no end, which
  Eligius treats as never ending on its own). It is not an event: it does not count towards the
  timeline's inferred duration, and relative times (`+2s`) and staggers count from the events.
  A timeline with only lifecycle blocks (a menu that waits for clicks) has duration 0.
- `enter` and `leave` are contextual keywords (still valid parameter and variable names).

#### Selecting the element: `target` and `with`

Every start and end block starts with empty operation data, so operations that need
`selectedElement` (addClass, setStyle, animate, …) need a `selectElement` first. Two shorthands:

```eligian
// target: selectElement("#box") at the head of the start block, and of the end block
at 0s..5s target "#box" [ addClass("visible") ] [ removeClass("visible") ]
at 5s..6s target "#box" highlight()         // also for action calls, if and for

action clearSpots() [
  with ".tok" { removeClass("spot") }       // selectElement(".tok"), then the block
  with ".callout" { removeClass("show") }
]
```

- `at <range> (as <label>)? target "<selector>" …`: the selector is a string; it is checked
  against the imported CSS like every selector.
- `with <selector> { <operations> }` is an operation statement (in any block). The selector is
  any expression (`with "#" + id { … }`, `with sel { … }`); a string is checked against the CSS.
  It compiles to `selectElement(<selector>)` followed by the operations, and the selection **stays**
  after the block: there is no previous selection to restore.
- When an operation needs `selectedElement` and nothing is selected, the editor offers *Insert
  selectElement("…")* (with the selector of the sibling start/end block, an earlier
  `selectElement` or a selector parameter), or *Add target "…"* for an action called directly as
  an `at` event.
- `target` is a contextual keyword (still a valid name).

#### Interactions: `on <event> "<selector>" <verb>` and `on key "<keys>" <verb>`

An operation statement that attaches a DOM event listener to an element, or a key listener. The
verb runs each time the event fires or the key is pressed:

```eligian
on click "#card-ch1" navigate "Timeline & Time"     // switch timelines
on click "#resume" navigate "Timeline & Time" at 5s  // … at a position
on click "#next" navigate to route "chapter-2" play  // … to a declared route
on click "#play" toggle                              // play / pause / toggle / stop
on click "#skip" seek intro.end                      // seek the current timeline
on mouseenter "#card" run highlight("#card", 2)       // start an action
on key "ArrowRight" seek intro.end                   // a key press
on key "Escape" in "#dialog" stop                     // … only while the focus is in #dialog
```

| Verb | Does |
|---|---|
| `navigate "<timeline>" (at <time>)?` | switch to another timeline of the program (at a position, default 0) |
| `navigate to route "<name>" (play)?` | go to a declared route, on any timeline, with a history entry; keeps the play state, or plays with `play` (see [Routes](#routes)) |
| `play` / `pause` / `toggle` / `stop` | the playback of the current timeline |
| `seek <time>` | seek the current timeline |
| `run <action>(<args>)` | start an action, with the arguments |
| `send <message>(<args>)` | send a message to the other presentations on the channel (section 5.13) |

- **Event:** a DOM event name (`click`, `dblclick`, `mouseenter`, `keydown`, `input`, …);
  completion offers them. An unknown name is a warning with *did you mean* (custom events exist).
  `keydown` on an element only fires while it has focus and does not filter keys: use `on key`.
- **Keys** (`on key "<keys>"`, Eligius KeyboardController): comma separated shortcuts in
  hotkeys-js syntax, case insensitive: key names such as `right`, `space`, `enter`, `esc`,
  `pageup`, `f1`, the `KeyboardEvent.key` names of the same keys (`ArrowRight`, `Escape`,
  `PageDown`), a letter or digit, or punctuation (`,` `.` `/` `;` `'` `[` `]` `-` `=`), after
  `+`-joined modifiers (`shift`, `alt`, `ctrl`, `meta`): `"shift+ArrowRight, space"`. An unknown
  name is an error; completion offers common keys. Without `in`, the keys work while the focus is
  anywhere in the presentation or nowhere; with `in "<selector>"`, only while the focus is inside
  that element. Presses in input fields are ignored, except that a slider (`<input type="range">`)
  only keeps the keys that move it: the arrow keys, Home, End, Page Up and Page Down. A held key
  runs once, and a key the presentation binds for playback (space, the arrow keys of a keyboard
  timeline) is taken over.
  The listener is attached to the `in` element, else to the container of the timeline the
  statement is in (in an action: of the first timeline).
- **Positions** are constant times (`5s`, `@beat`, `1s + 500ms`). A `seek` may use the marks and
  labels of the timeline it is in, in any order (`seek vscode`, `seek intro.end`); a `navigate`
  position those of the target timeline (`navigate "Chapter" at vscode`). A position
  that the timeline does not have is `position-out-of-range`: an error for `seek`, which the engine
  then ignores, and a warning for `navigate`, which goes to the start or the end. See
  "Time Constants, Marks and Event Labels" in §6.3.
- **`run`** starts an action (not an operation: wrap it in an action). The listener stores the
  arguments, so they must be known at compile time: literals and constants, not parameters,
  loop items or property chains. The action starts with only `eventTarget` (the element the
  event fired on, or the focused element), `eventKey` (the `KeyboardEvent.key` of a key event)
  and its arguments, so it selects its own element: one that needs the selected
  element of the surrounding block is an error.
- **Compiles to** `selectElement` + `getControllerInstance("DOMEventListenerController")`
  (`"KeyboardController"` for `on key`) + `addControllerToElement`, so the statement selects its
  element like `selectElement` does. The
  listener runs a synthetic action per verb that broadcasts the engine request
  (`request-timeline-uri`, `timeline-play-request`, `timeline-pause-request`,
  `timeline-play-toggle-request`, `timeline-stop-request`, `timeline-seek-request`), or the
  `run` action. For `navigate to route "<name>"` the synthetic action is `__route__<name>`
  (`__route__<name>:play` with the suffix) and runs the operation `navigateToRoute`.
- The verbs and `key` are contextual keywords: an action can still be called `toggle`, `play`
  or `key`.

`navigate`: the target must be the name of a timeline in the program. In the editor a target is a symbol of that
timeline: Go to Definition, Find References and Rename (renaming a timeline updates every
`navigate` to it) work on both, completion after `navigate` offers the timeline names, and an
unknown target offers *Change to "\<closest name>"* and *Create timeline "\<name>"*.

This replaces the `at 0s..3600s [ setup ] [ teardown ]` trick, which gave every timeline a
duration of an hour and pushed relative times after it an hour out.

#### Routes

A route is a named position on a timeline. A link can open it (a deep link,
`presentation.html#/chapter-2`), an interaction can go to it, and the browser's Back button returns
to it. The declaration stands in the body of the timeline it names a position on, next to the
events:

```bnf
route "<name>" at <time> (label "<text>" | label key "<key>" | unlisted)?
```

- **Name:** it stands in the URL as it is, so it matches `[A-Za-z0-9][A-Za-z0-9._~-]*`: letters,
  digits, `.`, `_`, `~` and `-`, starting with a letter or a digit. Names are unique in the whole
  program.
- **Time:** resolved at compile time: literals, time constants (`@beat`), the marks and labels of the
  same timeline, in any order (`vscode`, `closing.start`), and arithmetic on them. A relative time (`+1s`) counts
  from the end of the timed events before the route in the body. The position lies within the
  timeline; one exactly at its end is valid. A `video` or `audio` timeline ends with its file,
  whose length is read from an MP4, WebM, MP3 or WAV file; when it cannot be read (another kind of
  file, a web address, a missing file) the end is not checked.
- **Menu options** (at most one) say how the route appears in the menu of a `NavigationController`
  (§8.1.1):
  - `label "<text>"`: the text of the entry.
  - `label key "<key>"`: a key of the `locales` import (§3.2.4), so the text follows the language.
  - `unlisted`: no entry in a menu the controller renders. The URL and navigation still work, and
    markup of your own may name the route.
  - without an option the entry shows the route's name.
- **Order:** the routes are in program order. The first route of the program is the **home route**,
  which the URL falls back to (see "URL and history" below). Declare it at `0s` of the first
  timeline.
- A `library` file has no timelines, so it has no routes.

A program with every option. It is compiled next to the `layout.html` and `styles.css` of §11.2 and
a `locales.json` that has the key `menu.chapter1`:

```eligian
languages {
  * "en-US" "English"
}
styles "./styles.css"
layout "./layout.html"
locales "./locales.json"

timeline "Intro" in "#app" using raf {
  route "intro" at 0s
  on enter [ on click "#title" navigate to route "chapter-1" play ]
  on leave [ with "#title" { removeControllerFromElement("DOMEventListenerController") } ]
  at 0s..4s target "#title" [ addClass("on") ] [ removeClass("on") ]
}

timeline "Chapters" in "#app" using raf {
  route "chapter-1" at 0s label key "menu.chapter1"
  at 0s..5s target "#title" [ addClass("on") ] [ removeClass("on") ]
  route "chapter-2" at +1s label "Chapter 2"
  at 6s..9s as closing target "#title" [ addClass("on") ] [ removeClass("on") ]
  route "credits" at closing.end unlisted
}
```

**Compiles to** one entry per route in the configuration's `routes`, in program order, with the
position in seconds. `timelineUri` is the `uri` of the timeline: its name, or the source of a
`video` or `audio` timeline. A program without routes has no `routes`. JSON path: `routes`.

```json
[
  {
    "name": "intro",
    "timelineUri": "Intro",
    "position": 0
  },
  {
    "name": "chapter-1",
    "timelineUri": "Chapters",
    "position": 0,
    "translationKey": "menu.chapter1"
  },
  {
    "name": "chapter-2",
    "timelineUri": "Chapters",
    "position": 6,
    "label": "Chapter 2"
  },
  {
    "name": "credits",
    "timelineUri": "Chapters",
    "position": 9,
    "menu": false
  }
]
```

**Diagnostics**:

| Code | Severity | Reported for |
|---|---|---|
| `route-name-invalid` | error | a name that does not match the pattern above |
| `route-name-duplicate` | error | a name that an earlier route of the program has |
| `route-time-unknown` | error | a time that is not known at compile time |
| `route-time-out-of-range` | error | a position before `0s` or after the end of the timeline |
| `route-position-shared` | error | two routes at the same position of one timeline (or of two media timelines with the same source) |
| `route-unknown` | error | `navigate to route` or `navigateToRoute` with a name that no route has |
| `route-home-not-at-start` | warning | a home route that is not at `0s` of the first timeline |
| `route-navigation-reruns` | warning | a `navigateToRoute` call in a list the engine runs on its own (a timeline event, `on enter` / `on leave`, `init`, an event action on an event such as `timeline-time`): it navigates again on every seek and deep link |
| `route-navigation-stays-stopped` | warning | a navigation that is certain to leave its target stopped (see below) |
| `navigation-controller-without-routes` | warning | a `NavigationController` in a program without routes: its menu is empty |
| `route-menu-unknown-route` | warning | a `data-route` in the layout that names no route, in a program with a `NavigationController`: the controller fails when it is attached |

**Going to a route**: the verb `navigate to route "<name>"` (after `on <event> "<selector>"` or
`on key "<keys>"`) goes to a route on any timeline. As an operation, in an action of your own, it is
`navigateToRoute("<name>")`, or `navigateToRoute("<name>", true)` to play. The verb compiles to a
synthetic action per route, `__route__<name>`, that runs this operation.

```eligian
on enter [
  on click "#next" navigate to route "chapter-2"        // keeps the play state
  on key "right" navigate to route "chapter-2" play     // plays from the route
]
```

It differs from `navigate "<timeline>"` in two ways:

| | `navigate to route "<name>"` | `navigate "<timeline>"` |
|---|---|---|
| Browser history | adds a history entry, so Back returns to where the user was | replaces the current entry, so Back does not return there |
| Playback | keeps the play state: a playing presentation plays on, a paused, stopped or ended one does not start | starts the target timeline |

- **`play`:** `navigate to route "<name>" play` plays from the route, whatever the play state is
  (it compiles to `play: true`). `play` followed by `(` is not the suffix but a call of an action
  named `play`, also on the next line.
- **A hub needs it.** A timeline with only `on enter` / `on leave` ends at once, so every click in it
  comes from a stopped presentation. The warning `route-navigation-stays-stopped` reports the verb
  without `play`, and an `addController("NavigationController")` whose `play` is left out, `false`
  or `null`, when they are written directly in the body of a `raf` or `custom` timeline without timed
  events, `duration` and `loop`, and there is something to play: the target timeline of the verb,
  or any timeline with a route for the menu, has timed events. It does not look into called actions,
  and leaves out `on leave`, whose listeners live on in the next timeline.
- **A "next" button** that is pressed after its chapter has ended leaves the next chapter stopped in
  the same way. Whether that happens depends on when the user presses it, so there is no warning:
  give such a button the suffix `play`.

**URL and history**: with routes in the program, a bundle (`eligian <file> --bundle`) and
`eligian dev` follow and write the URL hash, `#/<name>`. The VS Code preview and `eligian smoke` do
not use the URL.

- A page opened at `#/<name>` starts at that route. With an empty hash it starts at `0s` of the
  first timeline.
- A page opened with a name that no route has goes to the home route, with a console warning. Back
  to an entry without a hash goes to the home route too, without the warning.
- Only a navigation by the user (a click or a key, on the verb or in the menu) adds a history entry.
  Playback across a route and seeks add none; they only update the hash.
- Following the URL (Back, Forward, a link, a typed address) keeps the play state, whatever `play`
  the program asks for. So Back from an ended hub leaves the chapter it returns to stopped at its
  start: give each chapter a way to start, such as `on key "space" toggle`.

**What a deep link shows**: a jump to a route does not play what came before it. On screen is only
what `on enter`, an open range (`at 0s.. [ … ] [ … ]`, §6.2) or an event that covers the route's
position puts there. What a route needs on screen belongs in one of those three; the blocks of an
event that ended earlier have not run.

Wrong: the title appears at `0s..2s` and stays by accident; a visitor of `#/summary` never sees it.

```eligian
layout "./layout.html"
styles "./styles.css"

timeline "Hub" in "#hub" using raf {
  route "hub" at 0s unlisted
  on enter [ on click "#go" navigate to route "summary" play ]
  on leave [ with "#go" { removeControllerFromElement("DOMEventListenerController") } ]
}

timeline "Chapter" in "#chapter" using raf {
  route "summary" at 4s label "Summary"
  on leave [ with "#title" { removeClass("in") } ]
  at 0s..2s [ selectElement("#title") addClass("in") ] [ ]
  at 4s..6s [ selectElement("#text") addClass("in") ] [ selectElement("#text") removeClass("in") ]
}
```

Right: the title is in an open range, which covers every later position.

```eligian
layout "./layout.html"
styles "./styles.css"

timeline "Hub" in "#hub" using raf {
  route "hub" at 0s unlisted
  on enter [ on click "#go" navigate to route "summary" play ]
  on leave [ with "#go" { removeControllerFromElement("DOMEventListenerController") } ]
}

timeline "Chapter" in "#chapter" using raf {
  route "summary" at 4s label "Summary"
  at 0s.. [ selectElement("#title") addClass("in") ] [ selectElement("#title") removeClass("in") ]
  at 4s..6s [ selectElement("#text") addClass("in") ] [ selectElement("#text") removeClass("in") ]
}
```

`eligian check` and a plain `eligian smoke` pass both programs. `eligian smoke --determinism` also
jumps to each route on a fresh engine, and reports the wrong one as `position-nondeterministic`: the
class is `absent after the route path`.

### 6.2 Timeline Events

#### Timed Events

```eligian
at <range> <actionCall>
at <range> <controlFlow>
at <range> [ <start-ops>* ] ([ <end-ops>* ])?

<range> = <start>..<end> | <start> for <duration> | <start>..
```

The end block of an inline block is optional (Feature 048): `at 0s..2s [ selectElement("#b") ]`
has no end operations.

**Examples**:

```eligian
// Action call (unified syntax)
at 0s..5s fadeIn("#title")

// Inline endable action
at 5s..10s [
  selectElement("#content")
  addClass("visible")
] [
  removeClass("visible")
]

// Start and duration, no end block
at 10s for 5s [
  selectElement("#content")
  addClass("highlight")
]

// Control flow with action calls
at 10s..15s for (item in ["#a", "#b"]) {
  fadeIn(@@item)
}
```

**Note**: The timeline starts what an event calls by its name, so that must be an action, also in the `for` or `if` of an event. Built-in operations go in a `[ … ]` block.

**The end of a `for` or `if` event**: an endable action that the loop calls ends with the range, as
in `at 0s..2s hi("#a")`: at the end the loop runs again, for its endable actions only, and calls
their end part. This does not happen where a call may not have run, for then it is not known what to
end: in an `if` (also the `if` of the event itself), and in a loop with `break` or `continue`. Such a
call gives the warning `endable-action-not-ended`. Write the event with blocks, and say in the end
block what ends:

```eligian
at 0s..2s [ if (@@on) { hi("#a") } ] [ hi("#a") ]
```

#### Open Ranges

`at <start>..` with nothing after the `..` is an **open range**: the event stays active from its
start until the timeline is left. Every form of a timed event can be open:

```eligian
at 5s.. [ addClass("in") ] [ removeClass("in") ]   // start and end blocks
at 5s.. [ addClass("in") ]                         // no end block
at 5s.. fadeIn("#box")                             // an action call
at intro.start.. as keep [ … ]                     // a label start, a label of its own
at 5s.. target "#caption" [ addClass("in") ] [ removeClass("in") ]
at +2s.. [ … ]                                     // relative start
at @beat.. [ … ]                                   // a time constant
```

1. **Compilation**: a timeline action whose `duration` has a `start` and no `end` (Eligius reads a
   missing end as Infinity; ranges are half-open `[start, end)`), the same as the `on enter` /
   `on leave` action. The start and end blocks compile as for any inline event:

   ```json
   { "name": "timeline-action-5-open", "duration": { "start": 5 },
     "startOperations": [ … ], "endOperations": [ … ] }
   ```

2. **Duration**: an open range is not counted in the timeline's inferred duration (a timeline of
   open ranges only has duration 0 unless its header states one). One that starts after the end of
   the timeline never starts: a warning (`event-starts-after-timeline`), as for any other event.
3. **Relative times**: an open range is not "the previous event": a later `at +0s …` (or a
   sequence or stagger without an anchor) starts where the last *closed* event ends. Its own
   start may be relative (`at +1s..`), resolved against the previous closed event's end.
4. **Labels**: `at 5s.. as keep` is allowed; `keep.start` resolves, `keep.end` is an error
   (`'keep' is an open range: it has no end`).
5. **Runtime**: Eligius runs the start operations when the playhead (or a seek) reaches the start,
   and the end operations when the timeline is left (navigate, stop) or a seek moves before the
   start. Undoing a reveal in the end block keeps every position deterministic: seeking to any
   time gives the same page as playing to it.

`animateParameter` in an open range's start block ramps up to the timeline's end (like
`on enter`): a warning. The editor shows an open range as `5s..` in the Outline, draws it to the
timeline's end in the timeline view, and marks it in the live playhead once it has started.

#### Sequence Blocks

Sequential events with automatic time calculation:

```eligian
sequence {
  <actionCall> for <duration>
  <actionCall> for <duration>
  ...
}
```

**Example**:

```eligian
sequence {
  intro() for 5s
  main() for 10s
  outro() for 3s
}

// Compiles to:
// at 0s..5s intro()
// at 5s..15s main()
// at 15s..18s outro()
```

**Inline items, shared blocks and labels**: an item can also be inline operation blocks, like an
`at` event without its range. `each [ .. ]` runs before every item's start operations and
`then [ .. ]` after every item's end operations. An item can be labeled with `as <name>` for
`<name>.start` / `<name>.end` in later times (see *Time Constants and Event Labels*):

```eligian
sequence each [ clearSpots() ] then [ log("beat done") ] {
  for 7s as explain [ narrate("An action is a named list…") revealBlock("#code-def") ]
  for 8s [ narrate("Calling your action…") ] [ hideBlock("#code-def") ]
  intro() for 5s
}
```

Inserting or resizing an item moves every later item; no range has to be renumbered. A later item
of the same sequence may use an earlier item's label (`for explain.end - explain.start [ .. ]`).

#### Stagger Blocks

Staggered events with incremental start times:

```eligian
stagger <delay> <items> with <action> for <duration>

stagger <delay> <items> for <duration> [
  <start-ops>*
] [
  <end-ops>*
]
```

**Example**:

```eligian
stagger 200ms [".item-1", ".item-2", ".item-3"] with fadeIn() for 2s

// Compiles to:
// at 0s..2s { fadeIn(".item-1") }
// at 0.2s..2.2s { fadeIn(".item-2") }
// at 0.4s..2.4s { fadeIn(".item-3") }
```

The first item starts where the previous event ends. `at <time>` after the items anchors it
explicitly instead, so moving the stagger in the timeline does not change its times:

```eligian
stagger 200ms ["#a", "#b"] at editBeat.end with reveal() for 1.5s   // first item at editBeat's end
stagger 200ms ["#a", "#b"] at +2s with reveal() for 1.5s            // 2s after the previous event
```

**Open items**: `..` after the anchor (instead of `for <duration>`) makes every item an open
range: item *i* starts at anchor + *i* × delay and has no end. Only an anchored stagger can be
open (`stagger 250ms items.. [ … ]` is a syntax error):

```eligian
stagger 250ms ["#l1", "#l2", "#l3"] at t1.start + 1.5s.. [
  selectElement(@@item) addClass("in")
] [
  selectElement(@@item) removeClass("in")
]
stagger 200ms ["#a", "#b"] at editBeat.end.. with revealCard()   // an endable action's end part
                                                                // goes to the end operations

// Compiles to (t1.start = 0):
// { "duration": { "start": 1.5 } }, { "duration": { "start": 1.75 } }, { "duration": { "start": 2 } }
```

Like an open `at` range, open items are not counted in the duration and leave the previous
event's end alone. Sequences have no open form.

### 6.3 Time Expressions

#### Time Literals

```eligian
42          // 42 seconds (no unit = seconds)
500ms       // 500 milliseconds
2s          // 2 seconds
1.5m        // 1.5 minutes
0.5h        // 0.5 hours
```

#### Relative Time Literals

```eligian
+2s         // 2 seconds after previous event ends
+500ms      // 500 milliseconds after previous event ends
+0s         // Immediately after previous event ends
```

#### Time Arithmetic

```eligian
5s + 2s     // 7 seconds
10s - 3s    // 7 seconds
2s * 3      // 6 seconds
10s / 2     // 5 seconds
```

#### Time Ranges

```eligian
at 0s..5s        // From 0s to 5s
at 1s..1s+2s     // From 1s to 3s (using arithmetic)
at +0s..+2s      // Relative timing
at 2s for 3s     // From 2s to 5s (start and duration, Feature 048)
at +0s for 3s    // Starts where the previous event ends, lasts 3s
at 5s..          // From 5s until the timeline is left (open range, see 6.2)
```

- **Duration:** `for <duration>` takes any time expression in any unit (`at 500ms for 2s` ends
  at 2.5s). It must be greater than 0 and cannot be relative (`for +2s` is an error). The same goes
  for the duration of a sequence item, and for the duration and the delay of a stagger.
- **Checks:** an event that starts before 0s, or whose end is not after its start, is an error, also
  when that follows from a label, a mark, a constant or a relative time.
- **Converting:** the editor offers *Convert to '<start> for <length>'* on a `start..end` range
  whose length is statically known.
- **Inline stagger blocks** may also leave out their end block:
  `stagger 200ms items for 1s [ addClass("in") ]`.
- **Resolved times in the editor:** the VS Code extension shows the absolute times the compiler
  computes as inlay hints: after each sequence item (`‹5s..15s›`), after a stagger block
  (`‹22s..23.8s ×3›`), after relative, computed and `for` ranges, and the inferred duration on a
  timeline header without `duration`. A time that depends on a runtime value (`$globaldata.end`),
  and any relative time after it, has no hint.

#### Time Constants, Marks and Event Labels

A program-level `const` can hold a time, and an `at` event can be labeled with `as <name>`.
Later times refer to them:

```eligian
const beat = 7s
const outro = @beat * 2 + 500ms

timeline "Tools" in "#stage" using raf duration closing.end + 1s {
  at 15s for @beat as editBeat [ narrate("edit one, the rest follow") ]
  stagger 200ms ["#card-1", "#card-2"] at editBeat.end with revealCard() for 1.5s
  at editBeat.start + 3s for @outro as closing [ narrate("done") ]
}
```

- **Time constants:** `const beat = 7s` (any unit; arithmetic on times, numbers and other time
  constants is allowed). In a time it is written `@beat`, like every constant reference. A
  number constant used in a time counts in seconds, like a unitless time literal. A time constant only exists
  at compile time.
- **Times as values:** a time with a unit, a time constant and arithmetic on them also work as an
  argument that an operation uses as a time, directly, as a field, or through the parameters of
  actions. The compiler converts it to the unit that the operation counts in: `wait(500ms)` gives
  500, `tween(null, { x: 5, duration: 500ms })` gives 0.5. Anywhere else (`log(2s)`, a condition)
  it is an error. A parameter that one operation counts in milliseconds and another in seconds is
  `parameter-two-units`, an error.
- **Longer than the event:** a `wait`, `animate` or `tween` of which the length is written in the
  program, and that takes longer than its event, alone or with the steps before it, is a warning:
  `longer-than-event`. After an `if` the shortest way counts. An open range, a lifecycle block and
  an interaction have no length.
- **Marks:** `mark <name> at <time>` in a timeline body names one moment. The name stands for its
  time wherever a time of the timeline is written, so a position has a name instead of a number:

  ```eligian fragment
  at 36s..62s as editor show("vscode")
  mark vscode at editor.start + 3s        // where the button jumps to

  on click "#to-vscode" seek vscode
  at vscode + 2s.. show("#hint")
  ```

  A mark compiles to nothing of its own: it is no event, it does not count in the duration, and a
  relative time (`+1s`) after it still counts from the event before it. Its own time may be a
  relative one. It must lie within the timeline (`mark-time-out-of-range`), one exactly at the
  end included. For `video` and `audio` timelines the end is the length of the file, when it can
  be read (see "Routes" in §6.1). A mark has no `.start` and `.end`: it is one moment.
- **Notes for the speaker:** `note "<text>" at <time>` in a timeline body is what the speaker reads
  from that time to the next note of the timeline. `\n` in the text starts a new line.

  ```eligian fragment
  note "Ask who has used it" at 0s
  note "Wait for the laugh" at vscode
  ```

  Like a mark it is no event and changes no time. It is not in the compiled configuration, only in
  the Eligian map (`notes`), so the audience never gets it. Its time follows the rules of a
  `route`: it may be relative, and use any label or mark of the timeline. The codes are
  `note-time-unknown` and `note-time-out-of-range`. The speaker view (`/speaker` of `eligian dev`,
  `speaker.html` of `--bundle --speaker`) shows the notes and controls the presentation in another
  window; its stops are the routes and marks of the timelines.
- **Event labels:** `at <range> as <name> [ ... ]` names a timed event. `<name>.start` and
  `<name>.end` are its absolute times, and `<name>` on its own is its start.
- **Which names a time can use:** in an event or a mark only marks and labels **earlier** in the
  same timeline (so times never depend on each other in a cycle); in the timeline header's
  `duration`, a `route`, a `note` and a `seek` or `navigate` position any of them. Marks and labels share
  their names, which are unique within a timeline.
- The editor's inlay hints and `▶ Preview from …` CodeLenses resolve constants, labels and
  anchors the same way the compiler does.

---

## 7. Expressions

### 7.1 Literals

```eligian
42                          // Number
"hello"                     // String
true, false                 // Boolean
null                        // Null
{opacity: 1, scale: 2}      // Object
[1, 2, 3]                   // Array
```

### 7.2 Object Literals

```eligian
{ <key>: <value>, ... }
```

Keys can be identifiers or strings:

```eligian
{opacity: 1, color: "red"}
{"font-size": "16px", margin: 10}
```

### 7.3 Array Literals

```eligian
[ <value>, <value>, ... ]
```

**Example**:

```eligian
[1, 2, 3]
["red", "green", "blue"]
[$scope.item1, $scope.item2]
```

### 7.4 Binary Expressions

#### Arithmetic

```eligian
+ - * / % **
```

#### Comparison

```eligian
< <= > >= == !=
```

#### Logical

```eligian
&& ||
```

**Example**:

```eligian
action checkAndActivate(count: number, enabled: boolean) [
  if (count > 5 && enabled) {
    addClass("active")
  }
]
```

#### Precedence (tightest first)

| Operators | Associativity |
|-----------|---------------|
| `**` | right (`2 ** 3 ** 2` = `2 ** 9` = 512) |
| unary `-`, `!` | prefix (`-2 ** 2` = `-(2 ** 2)` = -4) |
| `*` `/` `%` | left (`2 * 3 ** 2` = 18) |
| `+` `-` | left |
| `<` `<=` `>` `>=` | left |
| `==` `!=` | left |
| `&&` | left |
| `\|\|` | left |

#### Evaluation

An expression of compile-time constants (literals and `const` values) is evaluated at compile time,
also as a part of another expression. There is no implicit type coercion:

- Arithmetic (`-` `*` `/` `%` `**`) needs numbers; `+` adds numbers or concatenates when either
  side is a string; `<` `<=` `>` `>=` compare two numbers or two strings.
- Division or modulo by zero, a wrong operand type (`"abc" - 1`, `true + 1`) and a non-finite
  result are compile errors.

#### Runtime expressions

Every operator also works with runtime values (parameters, variables, system properties, property
chains); the value is worked out while the presentation plays:

```eligian
action lap(n: number, of: number) [
  const last = n + 1 >= of
  selectElement("#lap")
  setElementText(n + 1)
  setElementAttributes({ hidden: !@last })
  setData({ "$globaldata.laps": $globaldata.laps + 1 })
  if (n * 2 > of && !@last) { addClass("halfway") }
]
```

- **Allowed in**: operation arguments, action call arguments (in actions and timelines) and
  action-level `const` declarations, at any depth of object and array literals; `with` selectors;
  the conditions of an `if`.
- **Not allowed in**: `for` collections, time expressions and program-level constants
  (`runtime_concat_context`).
- **Arithmetic** is with numbers. A string with a number in it, such as the text of a form field,
  counts as that number, any other one gives `NaN`. An operand that is certainly no number is an
  error (`runtime_operator_operand`). `+` adds, unless it is a string concatenation (below).
- **`&&` and `||`** give one of their sides, so `$globaldata.name || "nobody"` is a default. In the
  condition of an `if` they give `true` or `false`.
- Objects and arrays cannot be an operand.

**Compilation**: the expression becomes the text that Eligius' `evaluate` reads, before the
operation that uses it:

```json
{ "systemName": "evaluate", "operationData": { "expressions": { "text": "$operationdata.n + 1" } } },
{ "systemName": "setElementText" }
```

Inside an object or an array, or for an operation that resolves its own inputs, the value goes
through a private key (`__eligianValue0`, ...) that is removed after the operation. In a condition
it is a part of the expression of `when`, where a concatenation is written with `~`.

#### Runtime string concatenation

`+` concatenates runtime values when it is a string concatenation: one of its operands is
statically a string. That is a string literal, a parameter annotated `: string`, a `const` with a
string value, or another string concatenation.

```eligian
action showSlide(slideId, duration: number) [
  selectElement("#" + slideId)                  // "#intro"
  setElementContent("Slide " + slideId + "!")   // any operation, any parameter
  setStyle({ width: duration + "px" })          // inside object and array arguments
]

action highlight(prefix: string, id) [
  selectElement(prefix + id)                    // a ': string' parameter makes it a concatenation
]
```

- It is allowed where other runtime expressions are.
- **Evaluation**: left to right, as in JavaScript. `a + b + "px"` with untyped `a` and `b` is an
  addition followed by a concatenation. Write
  `"" + a + b + "px"` or annotate a parameter to concatenate both.
- **Operands**: constants are converted to strings at compile time (`"v" + 1.5` is `"v1.5"`). A
  runtime `null` or `undefined` becomes an empty string. Objects and arrays are compile errors.
- **Constant concatenations** (`"#" + "box"`, `"v" + @VERSION`) still fold at compile time.

**Compilation**: each concatenation becomes a `setOperationData` that resolves the parts and a
`concatenateStrings` that joins them into `$operationdata.result`:

```json
{ "systemName": "setOperationData", "operationData": { "properties": { "strings": ["#", "$operationdata.slideId"] } } },
{ "systemName": "concatenateStrings", "operationData": {} },
{ "systemName": "selectElement", "operationData": { "selector": "$operationdata.result" } }
```

With several concatenations in one operation, each result is copied to a private key
(`__eligianConcat0`, ...) that is removed after the operation. When the surrounding action uses
`$operationdata.result` itself, its value is saved and restored around the concatenations.

#### Runtime values in operation arguments

Eligius resolves property chains only inside the operations that resolve their own inputs:
`selectElement` (selector), `setStyle`, `createElement`, `calc`, `math`, `forEach`
(collection), `broadcastEvent` (eventArgs), `setData`, `setOperationData` and `when`. For every
other operation, an argument that contains a runtime value is resolved by a `setOperationData`
emitted just before it:

```eligian
action show(label) [
  selectElement("#box")
  setElementContent(label)   // → setOperationData({ properties: { template: "$operationdata.label" } })
]                            //   setElementContent()
```

An argument that forwards a parameter of the same name needs nothing extra, because Eligius
already passes action parameters as operation data.

### 7.5 Unary Expressions

```eligian
-<expr>     // Negation
!<expr>     // Logical NOT
```

---

## 8. Statements

### 8.1 Operation Calls

```eligian
<operationName>(<arg1>, <arg2>, ...)
```

**Examples**:

```eligian
selectElement("#box")
animate({opacity: 1}, 500)
addClass("visible")
setStyle({color: "red", fontSize: "16px"})
```

**Note**: The grammar is operation-agnostic. Valid operations are defined by the Eligius operation registry.

### 8.1.1 Controller Operations (Feature 035)

The `addController()` operation attaches an Eligius controller to the selected element:

```bnf
addController("<controllerName>", <parameter1>?, <parameter2>?, ...)
```

**Parameters**:
- `controllerName` (string literal, required): one of the controllers below, or a controller declared in an `extensions` block (§3.2.5)
- the controller's parameters, **positional**, in the order of the table below. Each argument is stored under the parameter's name in the `addControllerToElement` operationData

`check` reports an unknown controller name (`unknown_controller`), a missing required parameter (`missing_required_parameter`), more arguments than the controller has parameters (`too_many_parameters`), a literal argument of the wrong type (`parameter_type`) and a class name that the imported CSS does not have (`unknown_css_class`).

**Available Controllers**: exactly the controllers of the installed `eligius` (`ctrlmetadata`, generated into `packages/language/src/completion/metadata/controllers.generated.ts`):

| Controller | Positional parameters (* = required) | Needs | Status |
|------------|--------------------------------------|-------|--------|
| `CanvasController` | `renderer`* (renderer name), `target` (string), `rendererOptions` (object), `maxPixelRatio` (number), `renderWhenHidden` (boolean) | `selectedElement` | **Constrained**: `renderer` names a renderer declared in an `extensions` block (§3.2.5), so it needs that host module. Attach it in `init` (§8.1.2) |
| `CaptionsToggleController` | `translationKey` (label id) | `selectedElement` | Buttons that show and hide the captions of a media timeline (§6.1, "Captions"); `aria-pressed`, and `data-state` is `showing`, `hidden` or `unavailable` |
| `CssParameterController` | `target`* (string: a parameter target for `setParameter` / `animateParameter`, §8.1.3) | `selectedElement` | The timeline writes CSS variables on the selected element: the parameter `hare` is `--hare` |
| `DOMEventListenerController` | `eventName`* (event name), `actions` (array), `actionOperationData` (object) | `selectedElement` | Also generated by `on <event> "<selector>" <verb>` (§6.1, "Interactions") |
| `KeyboardController` | `keys`* (string), `actions` (array), `actionOperationData` (object), `scope` (`"document"` or `"element"`) | `selectedElement` | Also generated by `on key "<keys>" <verb>` (§6.1, "Interactions") |
| `LabelController` | `translationKey`* (string), `attributeName` (string) | `selectedElement` | A literal `translationKey` is checked against the `locales` import |
| `LanguageController` | none | `selectedElement` | The buttons in the selected element choose the language: `<button value="nl-NL">`. The current one has `aria-current="true"`. With it a bundle remembers the choice (§3.6) |
| `LottieController` | `url` (url), `target` (string: a parameter target for `setParameter` / `animateParameter`, §8.1.3) | | **Constrained**: `lottie-web` is an optional peer dependency of `eligius`, loaded with a dynamic `import()` the first time a LottieController attaches. Of the Eligian packages only the VS Code extension depends on `lottie-web` (`packages/extension/package.json`); the CLI does not |
| `MutationObserverController` | `observeAttributes`, `observeChildList`, `observeCharacterData`, `observeSubtree`, `attributeOldValue`, `characterDataOldValue` (booleans), `attributeFilter` (array) | `selectedElement` | |
| `NavigationController` | `play` (boolean), `itemTemplate` (HTML), `currentClass` (class name) | `selectedElement` | A menu of the program's `route` declarations ([Routes](#routes)): the elements with `data-route="<route>"` in the selected element, copies of `itemTemplate`, or a `ul > li > a` list. With `play` a click plays from the route whatever the play state is |
| `PinnedLabelController` | `target`* (a `CanvasController` target), `anchor`* (array or string), `translationKey` (label id) | `selectedElement` | Keeps the selected element on a point the renderer projects (§8.1.2). A literal `translationKey` is checked against the `locales` import |
| `PlayToggleController` | `playTranslationKey`, `pauseTranslationKey`, `replayTranslationKey` (label ids) | `selectedElement` | Buttons that play and pause; `data-state` is `playing`, `paused` or `ended`. It counts as the start button of a media timeline |
| `PositionTextController` | `format` (string), `translationKey` (label id) | `selectedElement` | The position as text, `1:05`; placeholders `{{position}}`, `{{duration}}`, `{{seconds}}`, `{{total}}`, `{{tenths}}`, `{{totalTenths}}` |
| `ProgressbarController` | none | `selectedElement`, `textElement` | |
| `ScrubberController` | `translationKey` (label id), `step` (number), `pageStep` (number) | `selectedElement` | An `<input type="range">` that shows the position and seeks; it writes `--progress` (0 to 1) |
| `SubtitlesController` | `language` (language code), `subtitleData` (array) | `selectedElement` | |

**Example** (compiled next to the `layout.html` and `styles.css` of §11.2): a click on `#title` runs the action `highlight`.

```eligian
styles "./styles.css"
layout "./layout.html"

action highlight [
  selectElement("#title")
  addClass("on")
]

action setup [
  selectElement("#title")
  addController("DOMEventListenerController", "click", ["highlight"])
]

timeline "main" in "#app" using raf {
  at 0s..2s setup()
}
```

**Compilation**: `addController` expands to `getControllerInstance` (the controller's name) + `addControllerToElement` (the positional arguments under their parameter names). `eligian compile`, ids replaced as in §11.2. JSON path: `actions[1]`.

```json
{
  "id": "<id>",
  "name": "setup",
  "startOperations": [
    {
      "id": "<id>",
      "systemName": "selectElement",
      "operationData": {
        "selector": "#title"
      }
    },
    {
      "id": "<id>",
      "systemName": "getControllerInstance",
      "operationData": {
        "systemName": "DOMEventListenerController"
      }
    },
    {
      "id": "<id>",
      "systemName": "addControllerToElement",
      "operationData": {
        "eventName": "click",
        "actions": [
          "highlight"
        ]
      }
    }
  ],
  "endOperations": []
}
```

**IDE Support**:
- **Controller name autocomplete**: Type `addController(` and press Ctrl+Space to see all available controllers
  - Dual completion modes:
    - `addController(` → Ctrl+Space → Inserts `"LabelController"` (with quotes)
    - `addController("Lab` → Filters to matching controllers
- **Label ID autocomplete**: at every label-id parameter, the label IDs of the `locales` import: `LabelController`'s first argument (`translationKey`) and `PinnedLabelController`'s third (`translationKey`)
- **Renderer name autocomplete**: at `CanvasController`'s first argument, the renderers declared in `extensions`
- **Target autocomplete**: at `PinnedLabelController`'s first argument, the `CanvasController` targets of the program
- **Hover documentation**: Hover over controller names to see parameters and descriptions

### 8.1.2 Canvas rendering and pinned labels

A drawn or 3D scene is a **renderer**: a class of the host module, declared with `renderer <Name>`
in the `extensions` block (§3.2.5). The built-in `CanvasController` creates the canvas, owns it
(size, pixel ratio, resizes, off-screen frames, context loss, the frame clock, teardown) and
calls the renderer. A `PinnedLabelController` keeps an ordinary DOM element (a label) on a point
of that scene.

**Syntax**:

```eligian
addController("CanvasController", "<renderer>", "<target>"?, <rendererOptions>?, <maxPixelRatio>?, <renderWhenHidden>?)
addController("PinnedLabelController", "<target>", <anchor>, "<translationKey>"?)
```

**`CanvasController` arguments** (positional, in this order):
- `renderer` (required): the name of a renderer declared in `extensions`. A string literal
  (`renderer-not-literal`); a name no `extensions` block declares is `unknown-renderer`, with
  "did you mean".
- `target`: the name `setParameter`, `animateParameter` (§8.1.3) and `PinnedLabelController`
  address. Unique per engine.
- `rendererOptions` (object): handed to the renderer's `setup` as `context.options`, with its
  `template:` placeholders resolved (a shader import, §3.2.6) and **not** sanitised.
- `maxPixelRatio` (number, default 2): the highest device pixel ratio the backing store uses.
- `renderWhenHidden` (boolean, default false): keep drawing while the canvas is off screen.

**The element needs a CSS size**: the controller prepends a `<canvas class="eligius-canvas">` to
the selected element, absolutely positioned to fill its padding box (a `static` element gets an
inline `position: relative` while attached). The canvas takes its size from the element, never
the other way round: give the element a width and a height in CSS (or a flex or grid layout that
sizes it). A canvas whose element has no CSS size draws nothing.

**`PinnedLabelController` arguments**:
- `target` (required): the `target` of the `CanvasController` whose renderer projects the
  anchor. A name no `CanvasController` of the program declares is the warning
  `unknown-parameter-target` (a host may register the target itself).
- `anchor` (required): a **point anchor**, an array of numbers such as `[x, y, z]`, passed
  unchanged to the renderer's `project(anchor, out)`; or a **named anchor**, a string such as
  `"ISS"` that the renderer resolves itself (it may move; the label follows it). `check` accepts
  a non-empty array of numbers or a non-empty string; anything else (an empty array, a boolean,
  an object, an element that is not a number) is the error `invalid-pinned-label-anchor`.
  Whether a name is known is the renderer's business: an unknown name hides the label and is
  reported once per attachment at runtime.
- `translationKey`: a key of the `locales` import. The text is translated, rendered again after a
  language change and sanitised, as `LabelController` does it. A key the locales file does not
  hold is `unknown_label_id`. Without it the element's content is left alone.

The label is hidden until a projection places it, and again whenever the renderer cannot place
it (an unknown anchor, a point behind the camera or off the canvas, a missing target).

**Placement**: the label must be a **descendant** of the `CanvasController`'s element, with no
other positioned element in between (the label and the canvas then share that element's padding
box). While attached the label is `position: absolute` at `left: 0; top: 0` and is **centred** on
the projected point with a `transform` only. The controller owns that `transform`: put offsets
in CSS `margin` (for example `margin-top: -2em` to sit above the point). Detaching restores the
element's inline `position`, `left`, `top`, `transform` and `visibility`.

**Attach canvases in `init`**: attach every `CanvasController` (and its pinned labels) in the
program's `init` block (§3.5), not in a timeline event:
- `engine.init()` waits for the renderer's `setup`, so shader compilation and texture uploads
  happen before the first timeline starts, never inside a tick.
- A browser keeps only about 16 live WebGL contexts per page. A timeline action runs again on
  every loop wrap and backward seek, so a canvas attached there is created again each time.

`check` warns about an `addController("CanvasController", …)` in a timeline event (`at`,
`sequence`, `stagger`, also inside `for` / `if` / `with`) as `canvas-controller-in-timeline`;
the quick fix *Move to init* moves the `selectElement` and the `addController` into `init`.
Destroying the engine detaches the controller, so no `removeControllerFromElement` is needed.

**Example** (a short version of `examples/canvas-globe/main.eligian`, checked next to its
`layout.html`, `styles.css`, `host.ts` and `globe.frag`): the canvas on `#stage`, a label at a
world point and one at the named anchor `"hare"`, the globe turned by the timeline.

```eligian
layout "./layout.html"
styles "./styles.css"

extensions "./host.ts" {
  renderer Globe
}

import globeFrag from "./globe.frag"

init [
  selectElement("#stage")
  addController("CanvasController", "Globe", "globe", { fragmentShader: @globeFrag })
  selectElement("#pole")
  addController("PinnedLabelController", "globe", [0, 1, 0])
  selectElement("#hare")
  addController("PinnedLabelController", "globe", "hare")
]

timeline "globe" in "#stage" using raf {
  at 0s..10s [
    animateParameter("globe", "rotation", 0, 360)
  ]
}
```

The layout puts both labels inside the element of the canvas (`<div id="stage"><div
id="pole">North Pole</div><div id="hare">…</div></div>`), and `styles.css` gives `#stage` its size
(`position: absolute; inset: 0 0 68px;`).

The host module, in outline (`examples/canvas-globe/host.ts`):

```ts
import type { IFrameInfo, IProjectedPoint, IRendererContext, TParameterValue, TProjectionAnchor } from 'eligius';

class Globe {
  contextType = 'webgl' as const;          // the context the CanvasController creates
  parameterNames = ['rotation', 'hare', 'tortoise'];  // the parameters setParameter / animateParameter write

  setup(context: IRendererContext): void { /* keep context.context and context.canvas; context.options.fragmentShader is the shader text */ }
  render(frame: IFrameInfo): void { /* pass rotation to the shader and draw */ }
  dispose(): void { /* release what setup took */ }
  setParameter(name: string, value: TParameterValue): void { /* store the value */ }
  project(anchor: TProjectionAnchor, out: IProjectedPoint): boolean {
    /* [x, y, z] on the unit sphere, or a named anchor such as "hare"; write out.x, out.y, out.visible */
    return true;
  }
}

export const renderers = { Globe };
```

**Compilation**: each `addController` expands to `getControllerInstance` + `addControllerToElement`
(§8.1.1); the shader import becomes its `template:` name (§3.2.6). `eligian compile`, ids replaced
as in §11.2. The program has no globals, so `initActions` is `[init]`.

JSON path: `initActions[0].startOperations`

```json
[
  {
    "id": "<id>",
    "systemName": "selectElement",
    "operationData": {
      "selector": "#stage"
    }
  },
  {
    "id": "<id>",
    "systemName": "getControllerInstance",
    "operationData": {
      "systemName": "CanvasController"
    }
  },
  {
    "id": "<id>",
    "systemName": "addControllerToElement",
    "operationData": {
      "renderer": "Globe",
      "target": "globe",
      "rendererOptions": {
        "fragmentShader": "template:shader/globe.frag"
      }
    }
  },
  {
    "id": "<id>",
    "systemName": "selectElement",
    "operationData": {
      "selector": "#pole"
    }
  },
  {
    "id": "<id>",
    "systemName": "getControllerInstance",
    "operationData": {
      "systemName": "PinnedLabelController"
    }
  },
  {
    "id": "<id>",
    "systemName": "addControllerToElement",
    "operationData": {
      "target": "globe",
      "anchor": [
        0,
        1,
        0
      ]
    }
  },
  {
    "id": "<id>",
    "systemName": "selectElement",
    "operationData": {
      "selector": "#hare"
    }
  },
  {
    "id": "<id>",
    "systemName": "getControllerInstance",
    "operationData": {
      "systemName": "PinnedLabelController"
    }
  },
  {
    "id": "<id>",
    "systemName": "addControllerToElement",
    "operationData": {
      "target": "globe",
      "anchor": "hare"
    }
  }
]
```

**Where it runs**: the bundle and `eligian dev` register the declared renderers from the host
module; the VS Code preview runs the real renderer in a trusted workspace and a stand-in that
draws nothing in an untrusted one (§3.2.5); `eligian smoke` gives the jsdom window fake 2D and
WebGL contexts, so `setup`, parameter writes and projections run (also in three.js) but nothing is
drawn and `render` is not called.

### 8.1.3 Frame parameters: `setParameter` and `animateParameter`

A **parameter target** is a named object whose parameters the timeline writes: a renderer
registered by a `CanvasController`'s `target`, a Lottie animation registered by a
`LottieController`'s `target`, or an element whose CSS variables a `CssParameterController`
writes.

**Syntax**:

```eligian
setParameter("<target>", "<parameter>", <value>)
animateParameter("<target>", "<parameter>", <from>, <to>, "<easing>"?)
```

- `setParameter` writes `value` (a number, a number array, a string or a boolean) once, when the
  operation runs. Any operation list may hold it.
- `animateParameter` ramps the parameter from `from` to `to` over the range of the timeline
  action whose start operations hold it. `from` and `to` are both numbers, or both number arrays
  of the same length, interpolated element by element. The value depends only on the timeline
  position, so pauses, seeks and scrubbing show the right value.
- `easing` is optional and defaults to `"linear"`. The 13 easings, in this order: `linear`,
  `easeInQuad`, `easeOutQuad`, `easeInOutQuad`, `easeInCubic`, `easeOutCubic`, `easeInOutCubic`,
  `easeInSine`, `easeOutSine`, `easeInOutSine`, `easeInExpo`, `easeOutExpo`, `easeInOutExpo`.
  Any other literal is a `parameter_type` error with "did you mean"; the editor completes the
  list.

**Targets**: `addController("CanvasController", renderer, target, …)` (§8.1.2),
`addController("LottieController", url, target?)` and
`addController("CssParameterController", target)`, whose parameters may have any name. A Lottie target has the parameters `progress`
(0..1 over the current segment) and `frame`; once a value arrives, the timeline drives the
animation instead of autoplay. The editor completes the first argument of `setParameter` /
`animateParameter` with the targets the program's string literals declare. A string-literal
target that none of these controllers in the program (or in a library it imports) declares is
the warning `unknown-parameter-target`, with "did you mean": a host may
register a target itself, so it is not an error. A program that attaches a host controller, or
passes a target that is not a string literal, has an open set of targets and nothing is
reported.

**Placement**: Eligius runs `animateParameter` only in the start operations of a timeline
action, binding the ramp to that action's range. `check` classifies every call by the operation
list it is in (looking through `for`, `if` / `else` and `with`):

| Position | Result | Code |
|----------|--------|------|
| the start operations of a timeline action: an `at` start block, a `sequence` item's start block, `sequence each [ … ]`, a `stagger` start block | fine | |
| an end list (`at`, `sequence`, `stagger` end blocks, `sequence … then [ … ]`) and `on leave` | warning: it acts at most once, so use `setParameter` for the final value | `animate-parameter-in-end` |
| `on enter` | warning: the lifecycle action is open-ended, so the ramp has no finite range | `animate-parameter-open-range` |
| any `action` or `endable action` body (also one a timed event calls: the call runs the action as an action of its own), an event action (`on event`), `init` | error: it throws at runtime | `animate-parameter-placement` |

`setParameter` has no placement rule: use it in `on enter` for a starting value, in an end list
for a final value, and in action bodies.

**Frames are not a DSL construct**: there is no frame event or per-frame block. Per-frame drawing
lives in host code (a renderer's `render(frame)`, or `engine.onFrame` in a host module); a program
only names targets and writes or ramps their parameters.

**Example** (a fragment): a canvas and a Lottie animation, each with a target, attached in
`init`; an action resets both with `setParameter`.

```eligian
extensions "./host.ts" {
  renderer Globe
}

init [
  selectElement("#stage")
  addController("CanvasController", "Globe", "globe")
  selectElement("#intro")
  addController("LottieController", "./intro.json", "intro")
]

action resetScene [
  setParameter("globe", "rotation", 0)
  setParameter("intro", "progress", 0)
]
```

**Example** (a complete program, checked next to the files of `examples/canvas-globe`): a
starting value in `on enter`, a ramp with an easing in an `at` start block, the final value in
its end block.

```eligian
layout "./layout.html"
styles "./styles.css"

extensions "./host.ts" {
  renderer Globe
}

init [
  selectElement("#stage")
  addController("CanvasController", "Globe", "globe")
]

timeline "spin" in "#stage" using raf {
  on enter [
    setParameter("globe", "rotation", 0)
  ]
  at 0s..4s [
    animateParameter("globe", "rotation", 0, 360, "easeInOutSine")
  ] [
    setParameter("globe", "rotation", 360)
  ]
}
```

### 8.1.4 GSAP animations: `tween` and `runChoreography`

`tween` animates the selected elements with [GSAP](https://gsap.com), driven by the timeline
position: a pause, a seek in either direction and a loop show the right picture.

```eligian
timeline "intro" in "#stage" using raf {
  at 0s..1s target "#title" [
    tween({ autoAlpha: 0, y: -40, ease: "power2.out" })            // from here to its own style
  ]
  at 2s..4s target "#title" [
    tween(null, { x: 100, repeat: 1, yoyo: true, duration: 1 })    // from its own style to here
  ]
  at 5s..6s target ".card" [
    tween({ opacity: 0 }, { opacity: 1, stagger: 0.1, duration: 0.5 })
  ]
}
```

- `tween(from, to)`: give one of the two or both. `null` (or a left-out argument) means "not
  given", and is left out of the compiled operation data; the same holds for the `options` of
  `runChoreography`. For every other operation `null` is a value.
- **Placement**: the start operations of a timeline event. In an `action` (also one that a timed
  event calls), an event action, the `init` block or end operations it is the error
  `operation-place`.
- **Time**: seconds since the event started. Without `duration` the tween fills the event; an open
  event (`at 5s..`) needs one. With both sides, the timing keys (`duration`, `delay`, `ease`,
  `repeat`, `repeatDelay`, `yoyo`, `stagger`, `keyframes`, …) belong in `to`.
- **Vars** are plain data: the timing keys, GSAP's transform names, `autoAlpha`, camelCase CSS
  properties, CSS variables and `attr`. Callbacks and plugin keys are refused, at the
  key itself (`parameter_type`). So is an open event without a `duration`, and a
  tween with neither side is `missing-dependency`. Runtime values may be used in them, also nested.
- **At the end of the event** the elements get back the style they had, before the end operations
  run. An exit animation is therefore an event of its own, and a lasting state is a class.
- **Reduced motion**: for a visitor who asked their system for less motion, a step that moves, grows
  or turns something jumps to its end when it starts. Fades and colours play, and all times stay.
  `tween(from, to, true)` (`keepMotion`) and `runChoreography("<name>", options, true)` play the
  motion for everyone. The operation `animate` shows its end at once. This holds for a bundle,
  `eligian dev` and the preview; `eligian render` always has the full motion.
- **One writer per property**: of two active events that tween the same property of an element, the
  one that started earlier is shown, and the conflict is reported.

`runChoreography("<name>", options?)` runs an animation that a class of the host module builds
(section 3.2.5), at the same place and by the same rules. The name must be declared:
`unknown-choreography` is reported for a string literal or a constant, with a "did you mean" hint, also for a
library action, at the import of the program that uses it.

**Loading**: a program with a `tween` or `runChoreography` in a timeline gets a generated init
action `init-gsap` with one `loadGsap`, after `init-globaldata` and before the program's own `init`
block, so `engine.init()` waits for GSAP and a deep link shows its animations at once. A
`loadGsap()` in the `init` block replaces it. `loadGsap` never fails: without GSAP the
presentation plays without these animations.

**Installing GSAP**: it is not part of Eligius or Eligian. Run `npm install gsap` in the project of
the presentation; `eligian check` warns `gsap-not-installed` when it is missing. Its licence is
Webflow's ["Standard no charge" licence](https://gsap.com/standard-license), which allows
commercial use, all plugins included, and prohibits, without written consent, use in tools that let
users build visual animations without code. (A reading of the licence text, not legal advice.) A
bundle that Eligian makes contains the project's GSAP and is part of a website, which the licence
permits.

### 8.2 Variable Declarations

```eligian
const <name> = <expression>
```

**Scope**:
- **Global scope** (top-level): in the whole program
- **Action scope**: in the action

Both are read as `@<name>`. A value that the compiler can compute (a literal, or arithmetic and `+`
over other constants) replaces every `@<name>`, and the configuration does not have it: neither
`$globaldata.<name>` nor `$scope.variables.<name>` finds it. Only a value that depends on runtime
data is stored, a global one in `$globaldata.<name>` and an action's in `$scope.variables.<name>`.

**Examples**:

```eligian
// Global variable
const duration = 1000

// Action-scoped variable
action demo() [
  const speed = 500
  wait(@speed)  // Access via @speed
]
```

### 8.3 If/Else Statements

```eligian
if (<condition>) {
  <operations>*
}

if (<condition>) {
  <operations>*
} else {
  <operations>*
}

if (<condition>) {
  <operations>*
} else if (<condition>) {
  <operations>*
} else {
  <operations>*
}
```

`else if` chains can be as long as needed, and the final `else` is optional.

**Example**:

```eligian
action toggle(enabled: boolean) [
  if (enabled) {
    addClass("active")
  } else {
    removeClass("active")
  }
]
```

**Compilation**: Compiles to `when()` / `otherwise()` / `endWhen()` operations.

**Else-if chains**: `else if (b) { ... }` is shorthand for `else { if (b) { ... } }`, so each
`else if` compiles to a `when()` / `endWhen()` pair nested inside the preceding `otherwise()`:

```eligian
action showMode(mode: string) [
  if (mode == "a") {
    addClass("mode-a")
  } else if (mode == "b") {
    addClass("mode-b")
  } else {
    addClass("mode-default")
  }
]
```

```
when      { expression: "$operationdata.mode == 'a'" }
addClass  { className: "mode-a" }
otherwise
  when      { expression: "$operationdata.mode == 'b'" }
  addClass  { className: "mode-b" }
  otherwise
  addClass  { className: "mode-default" }
  endWhen
endWhen
```

### 8.4 For Loops

```eligian
for (<itemName> in <collection>) {
  <operations>*
}
```

**Example**:

```eligian
action processItems(items: array) [
  for (item in items) {
    selectElement(".template")
    setElementContent(@@currentItem)
  }
]
```

**Compilation**: Compiles to `forEach()` / `endForEach()` operations.

**Iterator Access**: Inside loop, use `@@<itemName>` (`@@item` above) or `@@currentItem` for the item, and `@@loopIndex` and `@@loopLength`. `@@loopLength` is the index of the last item, one less than the number of items, so `@@loopIndex == @@loopLength` is true for the last one. In a `stagger` it is the number of items.

**Nested loops**: a loop inside another loop can use the item of both, by the names of their variables. `@@currentItem`, `@@loopIndex` and `@@loopLength` are those of the innermost loop.

```eligian
for (id in ids) {
  for (name in names) {
    selectElement(@@id)
    addClass(@@name)
  }
}
```

When an inner loop uses the outer item, the outer loop saves it first: `setVariable("__eligian_loop0_id", $scope.currentItem)`, read as `$scope.variables.__eligian_loop0_id`.

A `@@name` that is neither the variable of a loop around it (or `@@item` in a `stagger`) nor a property of the Eligius scope is a warning (`unknown-scope-name`).

### 8.5 Break/Continue Statements

```eligian
break       // Exit loop immediately
continue    // Skip to next iteration
```

**Example**:

```eligian
for (item in items) {
  if (@@currentItem.skip) {
    continue
  }
  if (@@currentItem.stop) {
    break
  }
  processItem(@@currentItem)
}
```

**Compilation**: `break` → `breakForEach()`, `continue` → `continueForEach()`

**Validation**: Can only be used inside `for` loops.

---

## 9. Type System

### 9.1 Type Annotations

Type annotations are **optional** and used for compile-time type checking:

```eligian
action demo(selector: string, duration: number) [
  selectElement(selector)
  animate({opacity: 1}, duration)
]
```

### 9.2 Supported Types

| Type | Description | Examples |
|------|-------------|----------|
| `string` | String literals, selectors | `"hello"`, `"#box"` |
| `number` | Numeric values | `42`, `3.14`, `500` |
| `boolean` | Boolean values | `true`, `false` |
| `object` | Object literals | `{opacity: 1}` |
| `array` | Array literals | `[1, 2, 3]` |
| `"append" \| "prepend"` | One of these values (texts or numbers) | `"append"` |
| `string[]` | A list of texts; any type can come before `[]` | `["a", "b"]` |
| `{ title: string, year?: number }` | An object with these fields; with `?` a field may be left out | `{ title: "x" }` |

They can be combined: `{ title: string, tags: string[] }[]`, `("a" | "b")[]`, `string | number`.
`object` and `array` stand for any object and any list.

### 9.3 Type Checking

Type checking occurs at:

1. **Operation calls**: Arguments validated against operation parameter types
2. **Action calls**: Arguments validated against action parameter types, wherever the call stands
3. **Variable assignments**: (Future feature - not yet implemented)

**Example**:

```eligian
action fadeIn(selector: string, duration: number) [
  selectElement(selector)
  animate({opacity: 1}, duration)
]

timeline "test" in "#app" using raf {
  at 0s..1s fadeIn("#box", 500)          // ✅ Correct
  at 1s..2s fadeIn(123, "slow")          // ❌ ERROR: Both args wrong type
  at 2s..3s fadeIn("#box", "slow")       // ❌ ERROR: duration expects number
}
```

The type of an argument is followed through constants, annotated parameters, operators, and the
items and fields of lists and objects. A wrong value is an **error** when the operation that gets
it throws, or does nothing with it, for a literal argument of an operation, and in an action call
that is an event itself (`at`, its `for` and `if`, a `sequence` item). Otherwise it is a
**warning**. What is only known while the presentation plays is not checked. The setting
`eligian.validation.types` and `eligian check --no-types` turn the warnings off.

**Values that the engine refuses** (`refused-value`) are an error too, although their type is right:

```eligian
timeline "test" in "#app" using raf {
  at 0s..1s [
    selectElement("#box")
    math([1.5], "rond")                      // ❌ there is no function 'rond'. Did you mean: round?
    setElementAttributes({ onclick: "x()" }) // ❌ an attribute cannot run code
    animate({ color: "red" }, 500)           // ❌ 'animate' can only count
  ] []
}
```

An empty selector, a date that is none, an address of a JSON file that is no JSON, and an element that
is moved into itself are others. This error cannot be silenced. What an earlier operation of the
block left is checked where it is used: `setOperationData({ arrayData: "abc" }) sortArray()` is
`operation-data-type`.

**Fields and items** are checked down to the one that is wrong:

```eligian
action card(item: { title: string, year?: number }) [
  selectElement("#card")
  setElementText($operationdata.item.title)
]

const MORE = { title: "x", size: 5 }

timeline "test" in "#app" using raf {
  at 0s..1s card({ title: "x" })     // ✅ 'year' may be left out
  at 1s..2s card({ titel: "x" })     // ⚠ takes no field 'titel'. Did you mean: title?
  at 2s..3s card(@MORE)            // ✅ a constant may have more fields
}
```

A field that is read and that is not there is a warning too (`unknown-field`): `@@c.titel` in
`for (c in [{ title: "x" }])`, also when the list is a constant or a parameter with a type.

After `loadJson("./race.json")` the fields of `$operationdata.json` are those of the file, when the
address is a literal (or a constant that holds one) for a local file, in a program. The items of a
list are taken together: what only some of them have may be absent, and is not reported. A file from
the web is not known. In the editor a change of the file checks the programs that load JSON again.

### 9.4 Parameters without an annotation

What an action does with a parameter says what it takes, also when it gives the parameter to
another action:

```eligian
action place(text, mode) [
  selectElement("#a")
  setElementContent(text, mode)
]

timeline "test" in "#app" using raf {
  // ❌ ERROR: Parameter 'mode' of action 'place' gets "apend", but 'insertionType' of
  // 'setElementContent' expects one of: overwrite, append, prepend. Did you mean: append?
  at 0s..1s place("x", "apend")
}
```

This goes for the fields that it reads too: `for (c in cards) { setElementText(@@c.title) }` asks
for a list of objects with a `title`. What stands under an `if` that looks at a value, or comes
after the action wrote the parameter itself (`setOperationData`), does not count.

### 9.5 Gradual Typing

Annotations stay **optional**. They say what an action takes when its operations do not, and they
name the fields of an object for whoever calls the action.

The editor shows the type of a parameter, a constant, a loop item and a field on hover, completes
fields and the values of a fixed list, and writes the inferred type of a parameter next to it with
the code action *Add type*.

---

## 10. Scoping and References

### 10.1 Scopes

Eligian has three runtime scopes (mapped to Eligius scopes):

| Syntax | Eligius Scope | Purpose |
|--------|---------------|---------|
| `$globaldata.<name>` | `globaldata` | Global data that operations set, and a top-level `const` whose value depends on runtime data |
| `$operationdata.<name>` | `operationdata` | Action parameters |
| `$scope.<property>` | `scope` | Runtime state (loop iterators, etc.) |

### 10.2 Property Chain References

Access runtime data with `$` prefix:

```eligian
$globaldata.theme
$operationdata.selector
$scope.currentItem
$scope.currentItem.name
```

**Compilation**: Compiles to property chain strings for Eligius runtime.

**A name that nothing sets** is an error: `global-data-not-set` for `$globaldata.<name>`,
`variable-not-set` for `$scope.variables.<name>`. What sets global data is `setData`,
`setGlobalData` and a `const` that depends on runtime data, in the program and in the library actions
that it uses:

```eligian
timeline "test" in "#app" using raf {
  at 0s..5s [
    setData({ "$globaldata.user": { name: "Ann", points: 3 } })
    log($globaldata.user.name)
    log($globaldata.usr)          // ❌ nothing sets it. Did you mean: user?
    log($globaldata.user.nme)     // ⚠ no field 'nme'. Did you mean: name?
    log($globaldata.late)         // ⚠ no value yet: it is only set at 8s
  ] []
  at 8s..9s [ setData({ "$globaldata.late": 1 }) ] []
}
```

The values also give the global its type. "No value yet" is only a warning when every place that sets
it is certainly later in the same timeline, and the read is not in an `if` or `for`. A name that the
code of the `extensions` module has is never reported. When the page around a compiled configuration
sets a name, `// eligian-ignore global-data-not-set -- <reason>` keeps it.

A key of `loadFromStorage` that looks like one that the program saves is `storage-key-not-saved`, a
warning.

### 10.3 System Property References

Access system scope properties with `@@` prefix:

```eligian
@@currentItem       // $scope.currentItem
@@loopIndex         // $scope.loopIndex
@@loopLength        // $scope.loopLength
```

**Available in**: `for` loops

### 10.4 Variable References

Access constants, global and action-scoped, with `@` prefix:

```eligian
action demo() [
  const speed = 500
  wait(@speed)                  // ✅ Correct
  wait($scope.variables.speed)  // ❌ Nothing there: the value is known, so it is not stored
]
```

**Compilation**: `@name` → the value, or `$scope.variables.name` / `$globaldata.name` when it depends on runtime data

### 10.5 Parameter References

**Inside action bodies**: Parameters are accessed directly by name:

```eligian
action fadeIn(selector: string, duration: number) [
  selectElement(selector)
  animate({opacity: 1}, duration)
]
```

**Compilation**: The compiler automatically expands direct parameter references to `$operationdata.<name>` in the compiled output.

---

## 11. Compilation Model

### 11.1 Compilation Pipeline

1. **Parse**: Langium parses `.eligian` source to AST
2. **Validate**: Semantic validation (scoping, name resolution)
3. **Type Check**: what each value is, and whether it fits where it is used
4. **Transform**: AST → Eligius JSON configuration
5. **Optimize**: Dead code elimination, constant folding
6. **Emit**: Output JSON file

### 11.2 Output Format

Eligian compiles to an Eligius JSON configuration. The JSON blocks of §11.2–§11.4 are real `eligian compile` output for the snippet above them. Every `id` in the output is a random UUID, new on every compile, so the blocks show `"<id>"` instead: every `id` value is replaced, and so is any other string equal to one of them.

The snippets of §11.2–§11.4 are compiled next to this `layout.html`:

```html
<div id="app">
  <h1 id="title">Title</h1>
</div>
```

and this `styles.css`:

```css
.on { font-weight: bold; }
```

**Input** (Eligian):

```eligian
styles "./styles.css"
layout "./layout.html"

action fadeIn(selector: string) [
  selectElement(selector)
  animate({opacity: 1}, 1000)
]

timeline "main" in "#app" using raf {
  at 0s..2s fadeIn("#title")
}
```

**Output**: `eligian compile`, ids replaced. JSON path: `$` (the whole document).

```json
{
  "$schema": "https://rolandzwaga.github.io/eligius/jsonschema/eligius-configuration.json",
  "id": "<id>",
  "engine": {
    "systemName": "EligiusEngine"
  },
  "containerSelector": "#eligius-container",
  "language": "en-US",
  "layoutTemplate": "<div id=\"app\">\n  <h1 id=\"title\">Title</h1>\n</div>\n",
  "cssFiles": [
    "./styles.css"
  ],
  "availableLanguages": [
    {
      "id": "<id>",
      "languageCode": "en-US",
      "label": "English"
    }
  ],
  "initActions": [],
  "actions": [
    {
      "id": "<id>",
      "name": "fadeIn",
      "startOperations": [
        {
          "id": "<id>",
          "systemName": "selectElement"
        },
        {
          "id": "<id>",
          "systemName": "animate",
          "operationData": {
            "animationProperties": {
              "opacity": 1
            },
            "animationDuration": 1000
          }
        }
      ],
      "endOperations": []
    }
  ],
  "eventActions": [],
  "timelines": [
    {
      "id": "<id>",
      "uri": "main",
      "type": "animation",
      "duration": 2,
      "loop": false,
      "selector": "#app",
      "timelineActions": [
        {
          "id": "<id>",
          "name": "timeline-action-0-2",
          "startOperations": [
            {
              "id": "<id>",
              "systemName": "requestAction",
              "operationData": {
                "systemName": "fadeIn"
              }
            },
            {
              "id": "<id>",
              "systemName": "startAction",
              "operationData": {
                "actionOperationData": {
                  "selector": "#title"
                }
              }
            }
          ],
          "endOperations": [],
          "duration": {
            "start": 0,
            "end": 2
          }
        }
      ]
    }
  ],
  "timelineProviderSettings": {
    "animation": {
      "positionSource": {
        "systemName": "RafPositionSource"
      }
    }
  }
}
```

- **Actions** are in `actions[]`: `{ id, name, startOperations, endOperations }`. Every operation is `{ id, systemName, operationData }`; `operationData` is left out when the operation has none.
- **Arguments become `operationData` properties**, named after the operation's parameters (`animate({opacity: 1}, 1000)` → `animationProperties`, `animationDuration`). An argument that forwards the action's parameter of the same name is left out, because `startAction` already puts that parameter in the operation data: `selectElement(selector)` emits a bare `selectElement` (`compiler/transformers/operation-transformer.ts`). A parameter with another name stays: in `action fadeIn(sel: string)`, `selectElement(sel)` emits `"operationData": { "selector": "$operationdata.sel" }`.
- **Timelines** are in `timelines[]`. Each `at` event is a `timelineActions[]` entry whose `duration` is `{ start, end }` in **seconds**; the timeline's own `duration` is in seconds too. Operation arguments keep their own units: `animationDuration` is in milliseconds. `using raf` gives `"type": "animation"` and the `RafPositionSource` under `timelineProviderSettings`.
- **An action call** in an event is a pair of operations: `requestAction` (the action's name in `systemName`), then `startAction` with the arguments in `actionOperationData`, keyed by parameter name.
- **Routes** are in `routes`: `{ name, timelineUri, position }` per `route` line, in program order, with `label`, `translationKey` or `"menu": false` when the line has a menu option. A program without routes, like the one above, has no `routes` (§6.1, [Routes](#routes)).
- Without a `languages` block the configuration gets `"language": "en-US"` and one `availableLanguages` entry (English).

### 11.3 Syntactic Sugar Transformations

Each row is one action of the probe below; the third column is that action's compiled `startOperations`, written `systemName(operationData)` with the ids left out (`()` when the operation has no `operationData` or an empty one).

| Eligian | Probe action | Emitted `startOperations` |
|---------|--------------|---------------------------|
| `if (mode == "a") { log("a") }` | `ifThen` | `when({"expression":"$operationdata.mode == 'a'"})`, `log({"logValue":"a"})`, `endWhen()` |
| `if (mode == "a") { log("a") } else { log("other") }` | `ifElse` | `when({"expression":"$operationdata.mode == 'a'"})`, `log({"logValue":"a"})`, `otherwise()`, `log({"logValue":"other"})`, `endWhen()` |
| `for (item in items) { log("tick") }` | `eachItem` | `forEach({"collection":"$operationdata.items","itemName":"item"})`, `log({"logValue":"tick"})`, `endForEach()` |
| `for (item in items) { if (@@currentItem == "stop") { break } }` | `breakLoop` | `forEach({"collection":"$operationdata.items","itemName":"item"})`, `when({"expression":"$scope.currentItem == 'stop'"})`, `breakForEach()`, `endWhen()`, `endForEach()` |
| `for (item in items) { if (@@loopIndex == 0) { continue } }` | `continueLoop` | `forEach({"collection":"$operationdata.items","itemName":"item"})`, `when({"expression":"$scope.loopIndex == 0"})`, `continueForEach()`, `endWhen()`, `endForEach()` |
| `for (item in items) { log(@@currentItem) }` | `currentItem` | `forEach({"collection":"$operationdata.items","itemName":"item"})`, `setOperationData({"properties":{"logValue":"$scope.currentItem"}})`, `log()`, `endForEach()` |
| `const chosen = mode` `log(@chosen)` | `variable` | `setOperationData({"properties":{"value":"$operationdata.mode"}})`, `setVariable({"name":"chosen"})`, `setOperationData({"properties":{"logValue":"$scope.variables.chosen"}})`, `log()` |
| `const greeting = "hello"` `log(@greeting)` | `folded` | `log({"logValue":"hello"})` |
| `ifThen("b")` | `callsIfThen` | `requestAction({"systemName":"ifThen"})`, `startAction({"actionOperationData":{"mode":"b"}})` |

The probe:

```eligian
styles "./styles.css"
layout "./layout.html"

action ifThen(mode: string) [
  if (mode == "a") {
    log("a")
  }
]

action ifElse(mode: string) [
  if (mode == "a") {
    log("a")
  } else {
    log("other")
  }
]

action eachItem(items: array) [
  for (item in items) {
    log("tick")
  }
]

action breakLoop(items: array) [
  for (item in items) {
    if (@@currentItem == "stop") {
      break
    }
  }
]

action continueLoop(items: array) [
  for (item in items) {
    if (@@loopIndex == 0) {
      continue
    }
  }
]

action currentItem(items: array) [
  for (item in items) {
    log(@@currentItem)
  }
]

action variable(mode: string) [
  const chosen = mode
  log(@chosen)
]

action folded() [
  const greeting = "hello"
  log(@greeting)
]

action callsIfThen() [
  ifThen("b")
]

timeline "main" in "#app" using raf {
  at 0s..1s callsIfThen()
}
```

- Conditions and loop collections are strings that Eligius resolves at runtime: a parameter becomes `$operationdata.<name>`, `@@name` becomes `$scope.<name>` (the loop variable, `@@item` in `for (item in …)`, becomes `$scope.currentItem`), and string literals are single-quoted (`"a"` → `'a'`).
- `log`, like most operations, does not resolve property chains in its arguments. An argument that holds one is moved into a `setOperationData` just before the operation, which resolves it (`compiler/transformers/runtime-values.ts:1-31`); see `currentItem` and `variable`.
- A `const` with a non-literal value becomes `setVariable` (the value arrives through `setOperationData` as `value`) and is read back as `$scope.variables.<name>`. A `const` with a literal value is folded into its uses and emits nothing (`folded`); so is a program-level `const` with a literal value.
- `break` and `continue` are only valid inside a `for` loop.

### 11.4 Erased parameters

Some Eligius operations remove properties from the operation data after they ran (`erased` in the operation metadata): `selectElement` removes `selector`. An action's parameters live in the operation data under their own names, so when an operation erases a property named like a parameter, that parameter is gone for the rest of the block.

When the block still uses the parameter after such a statement (later in the same start or end block, or anywhere in a `for` loop around the statement, which runs again), the compiler saves the parameter to `__eligian_param_<name>` with a `setOperationData` before the statement's operations, and copies it back with a second `setOperationData` after them (`compiler/transformers/erased-parameters.ts`: `preserveErasedParameters`, `usedAgain`). The start and end blocks each begin with fresh operation data, so a use in the other block does not count. A statement after which the parameter is not used again is not wrapped.

**Input** (Eligian):

```eligian
styles "./styles.css"
layout "./layout.html"

action flash(selector: string) [
  selectElement(selector)
  addClass("on")
  selectElement(selector)
  removeClass("on")
]

timeline "main" in "#app" using raf {
  at 0s..1s flash("#title")
}
```

**Output**: `eligian compile`, ids replaced. JSON path: `actions[0]`.

```json
{
  "id": "<id>",
  "name": "flash",
  "startOperations": [
    {
      "id": "<id>",
      "systemName": "setOperationData",
      "operationData": {
        "properties": {
          "__eligian_param_selector": "$operationdata.selector"
        }
      }
    },
    {
      "id": "<id>",
      "systemName": "selectElement"
    },
    {
      "id": "<id>",
      "systemName": "setOperationData",
      "operationData": {
        "properties": {
          "selector": "$operationdata.__eligian_param_selector"
        }
      }
    },
    {
      "id": "<id>",
      "systemName": "addClass",
      "operationData": {
        "className": "on"
      }
    },
    {
      "id": "<id>",
      "systemName": "selectElement"
    },
    {
      "id": "<id>",
      "systemName": "removeClass",
      "operationData": {
        "className": "on"
      }
    }
  ],
  "endOperations": []
}
```

The first `selectElement(selector)` is wrapped, because the second one reads `selector` again; the second is not, because nothing after it does.

---

## 12. CSS Integration and Validation (Feature 013)

The Eligian DSL provides comprehensive CSS support with real-time validation, hot-reload, and intelligent error messages.

### 12.1 CSS File Imports

Import a CSS file with the `styles` keyword. A document has **one** `styles` import: a second one is an error (`import-duplicate-default`):

```text
Duplicate 'styles' import. Only one styles import is allowed per document.
```

More stylesheets are loaded with named CSS imports (§3.2.2). `cssFiles` lists the `styles` file, then the named CSS import. Compiled next to the `layout.html` and `styles.css` of §11.2, plus a `theme.css`:

```eligian
styles "./styles.css"
layout "./layout.html"
import theme from "./theme.css"

timeline "main" in "#app" using raf {
  at 0s..2s [
    selectElement("#title")
    addClass("on")
  ] [
    selectElement("#title")
    removeClass("on")
  ]
}
```

`eligian compile`. JSON path: `cssFiles`.

```json
[
  "./styles.css",
  "./theme.css"
]
```

**Key Features**:
- **Path Resolution**: CSS file paths are resolved **relative to the `.eligian` source file's directory**, not the workspace root. A file that does not exist there is an error (`css-import-error`)
- CSS files are parsed using PostCSS for class/ID extraction
- Imported CSS is automatically loaded into VS Code preview with hot-reload

**Path Resolution Example**:
```
Project Structure:
  workspace-root/
    examples/
      demo.eligian         ← Source file
      layout.html
    styles/
      global.css           ← CSS file
```

```eligian
// In examples/demo.eligian:
styles "../styles/global.css"   // ✅ Resolved to: workspace-root/styles/global.css
layout "./layout.html"

timeline "main" in "#app" using raf {
  at 0s..2s [
    selectElement("#title")
    addClass("on")
  ] [
    selectElement("#title")
    removeClass("on")
  ]
}
```

**Important**: CSS paths are always relative to the source file's location, ensuring consistent behavior regardless of where VS Code is opened or how the compiler is invoked.

### 12.2 CSS Class Name Validation

The compiler validates that CSS class names used in operations are defined in imported CSS files.

**Validated Operations**:
- `addClass("<className>")`
- `removeClass("<className>")`
- `toggleClass("<className>")`
- `hasClass("<className>")`

**Example - Valid**:
```eligian
styles "./styles.css"  // Contains .button, .primary, .disabled

action highlight(selector: string) [
  selectElement(selector)
  addClass("button")     // ✅ Valid - .button exists
  addClass("primary")    // ✅ Valid - .primary exists
]
```

**Example - Invalid with Suggestions**:
```eligian
styles "./styles.css"  // Contains .button, .primary

action highlight(selector: string) [
  selectElement(selector)
  addClass("buttom")     // ❌ ERROR: Unknown CSS class: 'buttom' (Did you mean: 'button'?)
  addClass("primry")     // ❌ ERROR: Unknown CSS class: 'primry' (Did you mean: 'primary'?)
]
```

**"Did you mean?" Logic**:
- The same rule for all names, that of Eligius itself: case does not count, and a name may have two
  mistakes, or one in three letters of a longer name; a name of three letters or fewer, one
- The closest first, three at most

### 12.3 CSS Selector Validation

The compiler validates complex CSS selectors used in element selection operations.

**Validated Locations**:
- `selectElement("<selector>")` (the only selector-taking operation in the registry; the validator set also lists `selectElements`, `querySelector` and `querySelectorAll` for forward compatibility)
- The timeline container selector: `timeline "name" in "<selector>" using raf`

**Selector Parsing**:
- Handles combinators: `.parent > .child`, `.sibling + .next`, `.general ~ .sibling`
- Handles pseudo-classes: `.button:hover`, `.input:focus`, `.item:nth-child(2)`
- Handles attribute selectors: `[data-id="foo"]`, `[type="text"]`
- Validates each class and ID component independently

**Example - Valid Selectors**:
```eligian
styles "./styles.css"  // Contains .button, .primary, #header

action setup() [
  selectElement("#header")                    // ✅ Valid - #header exists
  selectElement(".button.primary")            // ✅ Valid - both classes exist
  selectElement(".button:hover")              // ✅ Valid - .button exists, :hover is pseudo-class
  selectElement(".parent > .button")          // ✅ Valid - both classes exist
  selectElement("[data-active] .button")      // ✅ Valid - .button exists, attribute selector ignored
]
```

**Example - Invalid Selectors**:
```eligian
styles "./styles.css"  // Contains .button, #header

action setup() [
  selectElement(".buton")                     // ❌ ERROR: Unknown CSS class in selector: 'buton'
  selectElement("#heade")                     // ❌ ERROR: Unknown CSS ID in selector: 'heade'
  selectElement(".button.invalid")            // ❌ ERROR: Unknown CSS class in selector: 'invalid'
  selectElement(".button[")                   // ❌ ERROR: Invalid CSS selector syntax: Unclosed attribute selector
]
```

### 12.3a Selectors and Class Names Through Action Parameters (idea #18)

Most selectors are passed to actions, not to operations directly. A parameter has the role
**selector** when its action passes it to a selector input (`selectElement(sel)`, `with sel { }`)
or to a selector parameter of an action it calls, and **className** for
className inputs (`addClass(name)`); roles follow nested calls into imported libraries. A
parameter used for both, or only inside an expression (`"#" + id`), has no role.

```eligian
action spotlight(selector: string) [ selectElement(selector) addClass("spot") ]

spotlight("#tok-timelin")
//        ~~~~~~~~~~~~~~ Unknown CSS ID in selector: 'tok-timelin'. Did you mean: tok-timeline?
```

- A string literal passed for a role-tagged parameter is validated like one passed to the
  operation, with completion and a *Change to '…'* quick fix for the suggestions.
- **Selectors** (in operations, actions, interactions, `target`, `with`, and the containers of a
  timeline and of its scroll provider) may use the classes and ids of the imported CSS **and of the layout HTML** (`layout "./x.html"`),
  where most ids live. Class-name arguments still need a class in the CSS.
- Ids in selectors get *did you mean* suggestions as well.
- A library has no CSS of its own. Each program that uses it checks the literal selectors and class
  names in the actions it reaches: a warning at the `import { … }` entry.
- Hovering an action and its signature help show the parameters' roles.
- **The whole selector is compared with the layout** (`layout` import): `#a > #b`, `span.card`,
  `table`, `[data-x]`, `li:nth-child(5)`, `li:eq(3)`. When no element matches, that is
  `selector_not_in_layout`: an error, or a warning when the program puts elements in the page
  (`createElement`, `setElementContent`, a controller that makes elements, a video or audio
  timeline, a host module).
  - What the program can change is left out first: a name that one of its texts, HTML files or host
    modules mentions, whole or in part; attributes that the engine or the browser set; the place
    among other elements when it adds, moves or removes any.
  - `selectElement` looks inside the element that has the layout, so `body` is never found;
    `body .card` is. `selectElement(".card", true)` looks inside the selected element.
  - A selector that only jQuery reads (`:first`, `:visible`) says nothing.
- **Selectors and class names that are put together** (`"#card-" + n`), and those in a list that a
  `for` or `stagger` goes through, are checked with each value they get, also in the actions that are
  called. When the value is not known, nothing that starts with the fixed part is a warning.

### 12.3b The Kind of Element

Some operations and controllers only work with certain elements. When a selector only matches
others in the layout, that is the error `element-kind`:

```eligian
selectElement("#panel") getFormData()
//            ~~~~~~~~ '#panel' is a <div>, but 'getFormData' needs a <form>
```

- It concerns `getFormData` and `validateForm` (a form), `setFormValue`, `toggleFormElement`,
  `setFocus`, `getTextContent`, `setElementContent`, `setElementText`, `ScrubberController` and
  `LanguageController`.
- The selection is followed through `target`, `with`, `if`, `for` and the actions that are called.
  When a selector matches several elements, one that fits is enough; of several ways through the
  program, one that goes wrong is a finding.
- When the program can create a matching element, or add what is missing, nothing is reported.
- The fields of a form are known: a rule of `validateForm` for a field that is not there, and
  `$operationdata.formData.emial`, are the warning `unknown-field`.

**What an earlier step took away.** Within one block, selecting an element after `removeElement()`,
or what was in an element after `clearElement()`, is the error `element-gone`; changing a removed
element is a warning. Steps are followed through the actions that are called; of several ways through
the program all have to take it away. Another event is not looked at, because a seek back can play it
again. `controller-not-added` is a controller that is read or removed and that nothing adds,
`controller-added-twice` the same one with the same settings twice on one element, and an attribute
in `getAttributesFromElement` that no selected element has is `unknown-field`.

**Conditions that say nothing.** `condition-always-same` is an `if` of which the condition is always
or never true, by itself (`n > 5 && n < 3`) or after the `if` around or before it; only a constant
(`if (@debug)`) is left alone. `comparison-never-equal` is a comparison of two types, because `==`
does not convert, or with a value that the other side never has. A field of `$operationdata.formData`
is a text; for a `<select>`, radio buttons and a checkbox its values are those in the layout.
`unreachable-operation`, `empty-list` and `parameter-two-types` are warnings too.

### 12.3c CSS in Operations

`eligian check` and the editor check the objects of `setStyle`, `animate` and `tween` as they check
a stylesheet, also when an action gets a part of them: `css-unknown-property` and
`css-invalid-value`, with the names and values of jQuery (`"+=20"`, `"toggle"`) and GSAP (`x`,
`autoAlpha`) allowed where those read them. What jQuery makes of a number counts: `width: 5` is
`5px`, and `fontSize: 20` in `setStyle` stays `20`, which browsers ignore.

Three codes are about names in CSS. `css-unknown-variable` is `var(--name)` without a fallback where
nothing in the stylesheets, the program, its layout or its host code sets the name, or a custom
property that the program sets, nothing reads, and that looks like one that is read.
`css-unknown-animation` is an animation without `@keyframes`. `css-class-without-animation` is an
`animateWithClass` whose class has none.

### 12.3d HTML

`eligian check` and the editor check the HTML of the layout, of HTML imports and of the texts that
`setElementContent` gets, also through actions. `html-invalid` is what a browser makes something else
of: a tag that is not closed or closed in the wrong order, and an element that cannot be in its
parent, which for a text is the selected element. `html-duplicate-id` is an id that the layout has
already, outside what the text replaces. `html-script` is a script that runs. They are warnings;
`--no-html` and `eligian.validation.html` turn them off.

`html-attribute` is an attribute name, ARIA value or role that browsers do not know, or a boolean
attribute with the value `false`; `data-*`, custom elements and SVG are left alone.
`html-target-missing` is an attribute of the layout that points to an id that no element has and
nothing in the program names.

The other texts with a syntax of their own (the format of `formatDate`, the modifier of
`getElementDimensions`, the `pattern` of `validateForm`, the format of a `PositionTextController`) are
`refused-value`: an error when the engine throws, a warning when it only does something else.

### 12.3e Events, Captions and Translations

`event-not-from-element` is an event that never reaches the element of an interaction or a
`DOMEventListenerController`: that of a field or form comes up to what is around it, that of media
does not. `interactions-conflict` is a second interaction on the same event and element, in the same
block, that undoes the first. `captions-missing` is a button for captions in a program without them.
`translation-missing` is a used key without a text in one of the `languages`, which Eligius shows as
an empty text; `translation-placeholders` is a key whose translations do not have the same
placeholders. All are warnings of the type check (`--no-types`).

### 12.3f Hints

Information about what is allowed and probably not meant. It never makes a check fail, and
`--no-hints` or the setting `eligian.validation.hints` turns it off:

- `milliseconds-expected`: a number of 10 or less where milliseconds are taken: `wait(2)` for `wait(2s)`
- `selected-twice`: a `selectElement` directly after another one, which was for nothing
- `does-nothing`: an event or an action without operations
- `interaction-twice`: the same `play`, `pause`, `stop` or `run` on the same event and element, in one block
- `result-not-used`: an operation that only gives a value, which nothing reads

`class-removed-early` is one of the review (`--no-review`): of two events that overlap and add the
same class to the same element, the end of the first removes it while the second goes on.

### 12.4 Hot-Reload Validation

CSS validation automatically updates when CSS files change at runtime.

**Workflow**:
1. Developer edits `styles.css` and saves
2. Extension's `CSSWatcherManager` detects change (300ms debounce)
3. Extension sends `CSS_UPDATED_NOTIFICATION` to language server
4. Language server re-parses CSS file and updates internal registry
5. Language server triggers re-validation of all importing `.eligian` files
6. VS Code Problems panel shows updated diagnostics

**Performance**:
- CSS parsing: <50ms for typical stylesheets
- Hot-reload: <300ms (debounce period)
- Validation: Real-time with no noticeable lag

### 12.5 Invalid CSS File Handling

If an imported CSS file has syntax errors, the error is shown at the import statement.

**Example**:
```eligian
styles "./broken.css"  // ❌ ERROR: CSS file './broken.css' has syntax errors (line 5, column 10): Unclosed block
```

**Error Details**:
- Error code: `'invalid_css_file'`
- Includes line/column of CSS syntax error
- CSS file still tracked (validation continues with what could be parsed)
- Diagnostic shown only at import statement, not at every usage

### 12.6 Styles for a Video (Spec 063)

`eligian render` makes a video of a presentation, with a browser that shows the page without a viewer.
The page can take that into account with two attributes:

- **`data-eligian-render`** is on `<html>` while the video is made. A stylesheet uses it to leave out
  what only a viewer needs, or to use the room of the player controls.
- **`data-eligian-keep`**, on an element of the layout, keeps that element and all that it lies in.
  Without it, a progress bar or a slider is hidden, together with the controls around it.

**Example**:
```css
[data-eligian-render] #back { display: none; }  /* a button that nobody can click */
[data-eligian-render] #stage { bottom: 0; }     /* the room that was for the player */
```

**Rules**:
- A bar is an `input type="range"`, a `progress`, an element with the role `progressbar` or `slider`,
  or the element of a `ProgressbarController`
- The parent of a bar is hidden too, for as long as it holds nothing but bars, buttons, inputs and
  outputs; an element that holds the container of a timeline is never hidden
- With `--keep-controls` nothing is hidden, and `data-eligian-render` is not set: the page is as it is
  on the web
- Neither attribute has a meaning in a bundle, in `eligian dev` or in the preview

### 12.7 Implementation Details

**Core Modules**:
- `css-parser.ts` - PostCSS-based parser for extracting classes, IDs, and locations
- `css-registry.ts` - Centralized registry tracking CSS file metadata per document
- `selector-parser.ts` - Complex selector parsing with combinator/pseudo-class handling

**Validator Integration**:
- `validators/css-validator.ts` - Validates the class names and selectors of a program (`css/css-strings.ts` finds them)
- `validators/program/asset-import-validator.ts` - Validates CSS file syntax

**Extension Integration**:
- `css-watcher.ts` - FileSystemWatcher for CSS file changes
- `webview-css-injector.ts` - CSS injection into preview webview
- LSP notifications for hot-reload coordination

---

## 13. VS Code Preview Integration (Feature 011)

The VS Code extension provides an integrated preview that renders Eligian timelines with automatic CSS loading and hot-reload.

### 13.1 Preview Activation

**Command**: `Eligian: Preview Timeline`

The preview opens in a side panel and displays the rendered Eligius timeline with:
- HTML layout from `layout` import
- CSS styles from `styles` imports
- Timeline playback controls
- A scrubber with a time readout, a timeline picker (one entry per `timeline`) and, for a
  program with `languages`, a language picker that broadcasts Eligius' `language-change`.
  The picked language is kept across recompiles
- Real-time synchronization with source code

**Preview from here**: the editor shows a `▶ Preview` CodeLens above each timeline and
`▶ Preview from 22s` above each timed event, sequence item and stagger block whose start time is
known statically. It opens the preview, switches to that timeline, seeks to that time and plays.
The setting `eligian.codeLens.preview` turns the lenses off.

**Runtime errors and the live playhead**: the preview compiles with an *Eligian map* (every
compiled action and operation with its source location, and the marks; `eligian --eligian-map`
writes the same map next to the JSON). When the Eligius engine reports a failing timeline action, the preview finds
the failing operation, also inside the actions it calls or in an imported library, and shows the
error as a notification with *Go to Source* and as an Error in the Problems view (source
`eligius-runtime`, cleared on the next compile). While it plays, the editor marks the events that
run at the playhead (`▶ 0s..6s` at the end of their line; setting
`eligian.preview.highlightActiveEvents`).

### 13.2 CSS Injection

CSS files imported via `styles` keyword are automatically loaded into the preview webview.

**Initial Load**:
1. Eligian file is compiled to Eligius JSON
2. CSS file paths extracted from `config.cssFiles[]`
3. CSS files loaded and parsed
4. `url()` paths rewritten to webview URIs
5. CSS injected as `<style data-css-id="...">` tags in preview `<head>`

**Performance**: <500ms initial CSS load

### 13.3 Hot-Reload

CSS changes automatically reload in the preview without restarting the timeline.

**Workflow**:
1. Developer edits `styles.css` and saves
2. FileSystemWatcher detects change (300ms debounce per file)
3. CSS file reloaded and URLs rewritten
4. `css-reload` message sent to webview
5. Webview updates `<style>` tag's `textContent`
6. **Timeline continues playing** (no engine restart)

**Performance**: <300ms hot-reload (debounce period)

**Debouncing**: Per-file independent debouncing handles parallel editing of multiple CSS files

### 13.4 URL Rewriting for Webview

CSS `url()` paths must be rewritten to webview URIs because inline `<style>` tags have no file context.

**Example**:
```css
/* Original CSS (styles.css) */
.background {
  background-image: url('./images/bg.png');
  font-face: url('../fonts/custom.woff2');
}

/* Rewritten for webview */
.background {
  background-image: url('vscode-webview://authority/workspace/path/images/bg.png');
  font-face: url('vscode-webview://authority/workspace/path/fonts/custom.woff2');
}
```

**Supported**: Images, fonts, and other resources referenced in CSS

### 13.5 Error Handling

**File Not Found**:
```
CSS file './styles.css' not found
[Open File] button to create or check path
```

**Permission Denied**:
```
Cannot read CSS file './styles.css': Permission denied
```

**Rate Limiting**: Max 3 error notifications per minute per file (prevents spam during rapid edits)

**Graceful Degradation**: Preview remains functional with previous valid CSS if reload fails

### 13.6 Content Security Policy

The preview HTML template includes CSP directives for CSS:
- `style-src 'unsafe-inline'` - Required for inline `<style>` tags
- `img-src ${cspSource} https: data:` - Required for images in CSS
- `font-src ${cspSource}` - Required for fonts in CSS

**Security Note**: CSS content is sanitized using `textContent` (not `innerHTML`) to prevent XSS

### 13.7 Implementation Details

**Core Modules**:
- `css-loader.ts` - Pure utility functions (file loading, URL rewriting, ID generation)
- `webview-css-injector.ts` - CSS lifecycle management (inject, reload, error handling)
- `css-watcher.ts` - FileSystemWatcher for hot-reload
- `preview.ts` - Webview message handlers (`css-load`, `css-reload`, `css-remove`, `css-error`)

**Message Protocol**:
```typescript
// Initial injection
{ type: 'css-load', cssId: 'abc123', content: '...' }

// Hot-reload
{ type: 'css-reload', cssId: 'abc123', content: '...' }

// Remove CSS
{ type: 'css-remove', cssId: 'abc123' }

// Error occurred
{ type: 'css-error', cssId: 'abc123', error: '...' }
```

---

## Appendix A: Grammar Summary

```
EligianFile     := Program | Library

Program         := ProgramStatement*
ProgramStatement := ImportStatement | ProgramElement
ProgramElement  := ActionDefinition | EventActionDefinition | Timeline | VariableDeclaration
                 | InitBlock | MessageDeclaration | ChannelDeclaration

InitBlock       := 'init' '[' Operations ']' ('[' Operations ']')?

MessageDeclaration := 'message' ID ('(' ID ':' MessageType (',' ID ':' MessageType)* ')')? 'kept'?
MessageType     := 'string' | 'number' | 'boolean'
ChannelDeclaration := 'channel' STRING

Library         := 'library' ID (LibraryImport | ActionDefinition | MessageDeclaration)*

ImportStatement := DefaultImport | NamedImport | LibraryImport | ExtensionsImport
DefaultImport   := ('layout' | 'styles' | 'provider' | 'locales') STRING
NamedImport     := 'import' ID 'from' STRING ('as' AssetType)?
LibraryImport   := 'import' '{' ActionImport (',' ActionImport)* '}' 'from' STRING
ActionImport    := ID ('as' ID)?
AssetType       := 'html' | 'css' | 'media' | 'shader'

ExtensionsImport := 'extensions' STRING '{' HostDeclaration* '}'
HostDeclaration := HostOperation | HostController | HostFunction | HostRenderer | HostChoreography | HostSetup
HostOperation   := 'operation' ID '(' (HostParameter (',' HostParameter)*)? ')'
HostController  := 'controller' ID '(' (HostParameter (',' HostParameter)*)? ')'
HostFunction    := 'function' ID
HostRenderer    := 'renderer' ID
HostChoreography := 'choreography' ID
HostSetup       := 'setup'
HostParameter   := ID '?'? (':' TypeAnnotation)?

ActionDefinition := RegularActionDefinition | EndableActionDefinition
RegularActionDefinition := ('private')? 'action' ID '(' Parameters? ')' '[' Operations ']'
EndableActionDefinition := ('private')? 'endable' 'action' ID '(' Parameters? ')'
                          '[' Operations ']' '[' Operations ']'

EventActionDefinition := 'on' ('event' STRING ('topic' STRING)? | 'message' ID)
                          'action' ID '(' Parameters? ')' '[' Operations ']'

Parameter       := ID (':' TypeAnnotation)?
TypeAnnotation  := 'string' | 'number' | 'boolean' | 'object' | 'array'

Timeline        := 'timeline' STRING 'in' STRING 'using' Provider STRING?
                   ('step' TimeExpression)? ('from' STRING)? 'loop'? ('duration' TimeExpression)?
                   '{' (Lifecycle | TimelineEvent | RouteDeclaration | MarkDeclaration
                        | NoteDeclaration | CaptionsBlock)* '}'
Lifecycle       := 'on' ('enter' | 'leave') '[' OperationStatement* ']'
RouteDeclaration := 'route' STRING 'at' TimeExpression
                   ('label' STRING | 'label' 'key' STRING | 'unlisted')?
CaptionsBlock   := 'captions' 'shown'? '{' (STRING STRING)+ '}'   // language code, path
MarkDeclaration := 'mark' Identifier 'at' TimeExpression
NoteDeclaration := 'note' STRING 'at' TimeExpression
Provider        := 'video' | 'audio' | 'raf' | 'scroll' | 'keyboard' | 'custom'

TimelineEvent   := TimedEvent | SequenceBlock | StaggerBlock
TimedEvent      := 'at' TimeRange ('as' Identifier)? ('target' STRING)? (NamedAction | InlineAction)
SequenceBlock   := 'sequence' ('each' '[' Operations ']' ('then' '[' Operations ']')?)?
                   '{' SequenceItem* '}'
SequenceItem    := ActionCall 'for' TimeExpr ('as' Identifier)?
                 | 'for' TimeExpr ('as' Identifier)? '[' Operations ']' ('[' Operations ']')?
StaggerBlock    := 'stagger' TimeExpr Expression ('at' TimeExpr)? 'with' ActionCall 'for' TimeExpr
                 | 'stagger' TimeExpr Expression ('at' TimeExpr)? 'for' TimeExpr
                   '[' Operations ']' ('[' Operations ']')?
                 | 'stagger' TimeExpr Expression 'at' TimeExpr '..' 'with' ActionCall
                 | 'stagger' TimeExpr Expression 'at' TimeExpr '..'
                   '[' Operations ']' ('[' Operations ']')?

TimeRange       := TimeExpression '..' TimeExpression
                 | TimeExpression 'for' TimeExpression
                 | TimeExpression '..'                          // open range
TimeExpression  := TimeLiteral | RelativeTimeLiteral | BinaryTimeExpr
                 | '@' ConstName | MarkName | EventLabel ('.' ('start' | 'end'))?
TimeLiteral     := NUMBER TimeUnit?
RelativeTimeLiteral := '+' NUMBER TimeUnit?
TimeUnit        := 'ms' | 's' | 'm' | 'h'

Operations      := (OperationCall | IfStatement | ForStatement | WithStatement |
                   InteractionStatement | SendStatement | VariableDeclaration | BreakStatement | ContinueStatement)*

WithStatement   := 'with' Expression '{' Operations '}'

InteractionStatement := 'on' ('key' STRING ('in' STRING)? | DomEventName STRING)
                   ( 'navigate' 'to' 'route' STRING 'play'?
                   | 'navigate' STRING ('at' TimeExpression)?
                   | 'play' | 'pause' | 'toggle' | 'stop'
                   | 'seek' TimeExpression
                   | 'run' OperationCall
                   | 'send' MessageCall )
SendStatement   := 'send' MessageCall
MessageCall     := ID '(' Arguments? ')'
DomEventName    := ID | 'play' | 'pause' | 'toggle' | 'scroll'
                   | 'message' | 'channel' | 'send' | 'kept'

IfStatement     := 'if' '(' Expression ')' '{' Operations '}'
                   ('else' '{' Operations '}')?
ForStatement    := 'for' '(' ID 'in' Expression ')' '{' Operations '}'
BreakStatement  := 'break'
ContinueStatement := 'continue'
VariableDeclaration := 'const' ID '=' Expression

OperationCall   := ID '(' Arguments? ')'

Expression      := Literal | ObjectLiteral | ArrayLiteral |
                   PropertyChainRef | SystemPropertyRef |
                   VariableRef | ParameterRef | BinaryExpr | UnaryExpr

PropertyChainRef := '$' Scope ('.' ID)+
Scope           := 'globaldata' | 'operationdata' | 'scope'
SystemPropertyRef := '@@' ID ('.' ID)*
VariableRef     := '@' ID
ParameterRef    := ID  (cross-reference to Parameter)
```

---

## Appendix B: Reserved Identifiers

System property names (used with `@@` prefix):

- `currentItem` - Current loop item
- `loopIndex` - Current loop index
- `loopLength` - Index of the last item in a `for` loop, number of items in a `stagger`

Standard scope names (used with `$` prefix):

- `globaldata` - Global scope
- `operationdata` - Action parameter scope
- `scope` - Runtime scope

---

## Appendix C: Version History

| Version | Date | Changes |
|---------|------|---------|
| 1.23.0 | 2027-01-02 | **Spec 072 - A complete check**. Values: `refused-value`, `operation-data-type`, `parameter-two-types` (section 9.3). Shared data: `global-data-not-set`, `variable-not-set`, `storage-key-not-saved` (section 10.2). Events: `event-not-heard`, `event-not-sent`, `unknown-language`. Elements: whole selectors and names that are put together, `element-gone`, `controller-not-added`, `controller-added-twice`, `event-not-from-element`, `interactions-conflict`; `selector_not_in_layout` is an error when nothing in the program puts elements in the page. Conditions: `condition-always-same`, `comparison-never-equal`, `empty-list`, `unreachable-operation`. CSS, HTML and translations: `css-unknown-variable`, `css-unknown-animation`, `css-class-without-animation`, the `html-*` codes, `captions-missing`, `translation-missing`, `translation-placeholders`. Hints (section 12.3f). `// eligian-ignore` with a reason for the few errors that depend on what the check cannot see (section 2.1). |
| 1.22.0 | 2027-01-02 | **Runtime expressions** (section 7.4): every operator works with runtime values, compiled to Eligius' `evaluate`. **Rules of Eligius' lint in the source**: `unknown-requested-action`, `unknown-message` (section 5.13), `unknown-template` (section 3.2.6), `forbidden-property` and `invalid-condition` (the text of a raw `when`); `break-outside-loop` for a raw `breakForEach()`, a `tween` without a `duration` in an open event (section 8.1.4), and an event action with the name of an action is an error (section 5.6). |
| 1.21.0 | 2027-01-02 | **Spec 071 - Positions** (section on interactions): a `seek` or `navigate … at` outside the timeline is `position-out-of-range`. **Times as values** (section 6.3): `500ms` and `@beat` as an argument that is a time, `longer-than-event`, `parameter-two-units`. **Elements** (sections 12.3a and 12.3b): `selector_not_in_layout` without a setting, `element-kind`, the fields of a form. **CSS in operations** (section 12.3c). |
| 1.20.0 | 2027-01-01 | **Spec 069 - One list of checks** (section 2.1): `// eligian-ignore <code>` works for every warning in an `.eligian` file. |
| 1.19.0 | 2027-01-01 | **Spec 069 - What nothing uses** (section 2.1): the comment `// eligian-ignore <code>` and the codes `unused-import`, `unused-action`, `unused-constant`, `unused-parameter`, `unused-event-label`, `unused-host-declaration`, `unused-locale-key`, `ignore-invalid` and `ignore-unused`. |
| 1.18.0 | 2026-12-31 | **Spec 067 - Notes for the speaker** (section 6.3): `note "<text>" at <time>` in a timeline body, in the Eligian map only (`notes`). The codes `note-time-out-of-range` and `note-time-unknown`. Keyword `note` (contextual). |
| 1.17.0 | 2026-12-31 | **Spec 067 - Messages between presentations** (Eligius 4.13; section 5.13): `message <name>(…) kept?` in a library or program, `channel "<name>"`, the statement and interaction verb `send`, `on message <name> action …`; a library exports its messages (section 3.1.2). The codes `channel-duplicate`, `channel-name-empty`, `message-argument-count`, `message-argument-type`, `message-as-html`, `message-duplicate`, `message-name-conflict`, `message-unused`, `message-without-channel` and `send-runtime-argument`. The operations `sendMessage` and `setElementText`. Keywords `channel`, `kept`, `message` and `send` (contextual). |
| 1.16.0 | 2026-12-30 | **Eligius 4.10 - Captions and reduced motion** (spec 065): the block `captions` (section 6.1, "Captions") with the codes `captions-not-media`, `captions-duplicate`, `captions-file-missing` and `captions-not-webvtt`; `CaptionsToggleController` (section 8.1.1); `keepMotion` on `tween` and `runChoreography` (section 8.1.4). Keywords `captions` and `shown` (contextual). `setFocus` leaves the focus alone when a seek starts or ends its event. |
| 1.15.0 | 2026-12-28 | **Eligius 4.9 - Player controls**: `PlayToggleController`, `ScrubberController`, `PositionTextController`, `CssParameterController` and `LanguageController` (section 8.1.1); a `CssParameterController` declares a parameter target (section 8.1.3) and a `PlayToggleController` counts as a start button (`media-timeline-first-without-start-gesture`); a bundle of a program with a `LanguageController` remembers the visitor's language (section 3.6). The event list of sections 5.5 and 5.10 has 34 events, with `timeline-play-state-request`. |
| 1.14.1 | 2026-12-27 | **Spec 063 - Styles for a video** (section 12.6): the attributes `data-eligian-render` on `<html>` and `data-eligian-keep` in the layout, for `eligian render`. |
| 1.14.0 | 2026-12-24 | **Marks** (section 6.3): `mark <name> at <time>` in a timeline body names a moment, used by its name wherever a time is written (`seek vscode`, `navigate "Hub" at cards`, `at vscode + 2s..`); an event label without an edge is the start of its event (`intro` = `intro.start`). New codes `mark-time-unknown` and `mark-time-out-of-range`. `mark` is a contextual keyword. Routes and marks of `video` and `audio` timelines are checked against the length of the file. |
| 1.13.0 | 2026-12-24 | **Keyboard timelines** (section 6.1): the provider `keyboard` (KeyboardStepSource) with the header option `step`; the codes `timeline-step-not-keyboard` and `timeline-step-invalid`. Keywords `keyboard` and `step` (contextual); the grammar summary of `Timeline` gains the header options and `Provider` the names it lacked. |
| 1.12.0 | 2026-12-24 | **Eligius 4.7 - GSAP animations**: the operations `tween`, `runChoreography` and `loadGsap` with the generated `init-gsap` action (section 8.1.4); `choreography Name` and `setup` in `extensions` (section 3.2.5); the codes `unknown-choreography`, `gsap-not-installed` and `eligius-E321`, `E340`, `E341`, `E342`. Keywords `choreography` and `setup` (contextual); grammar summary gains `HostChoreography` and `HostSetup`. |
| 1.11.0 | 2026-12-22 | **Spec 061 - Routes and deep links** (Eligius 4.5 and 4.6; section 6.1, "Routes"): `route "<name>" at <time>` in a timeline body with the menu options `label`, `label key` and `unlisted`, compiled to `routes`; the verb `navigate to route "<name>"` with the suffix `play`; the URL hash `#/<name>` in a bundle and in `eligian dev`; the authoring rule for deep links; eleven diagnostic codes. `check` checks the types of literal `addController` arguments and the class names among them (section 8.1.1). Keywords `route`, `to`, `label`, `key` and `unlisted` (contextual); grammar summary gains `RouteDeclaration` and `InteractionStatement`. |
| 1.10.2 | 2026-12-22 | **Eligius 4.6**: `NavigationController` takes the optional `play`, `itemTemplate` and `currentClass` (section 8.1). |
| 1.10.1 | 2026-12-21 | **Eligius 4.5**: the event list of sections 5.5 and 5.10 is the 33 events of eligius 4.5 (with `timeline-route-change`; the video-url and navigation events, `before-request-timeline-uri` and the `request-*` events eligius no longer had are gone); `RoutingController` removed and `NavigationController` takes no arguments (section 8.1). |
| 1.10.0 | 2026-12-21 | **Open time ranges** (section 6.2): `at <start>.. [ … ] [ … ]` compiles to a timeline action with a `start` and no `end` (active until the timeline is left or a seek goes before its start); open stagger items `stagger <delay> <items> at <anchor>.. [ … ]` / `… at <anchor>.. with <call>`. Not counted in the inferred duration; not the previous event of a relative time; `label.start` resolves, `label.end` is an error (`event-label-open-end`); `animateParameter` in an open range's start block is the `animate-parameter-open-range` warning. Grammar summary updated (also the `for` form of `TimeRange` and the optional stagger end block). |
| 1.9.0 | 2026-12-21 | **Spec 060 - Canvas rendering** (Eligius 4.4): host renderers (`renderer Name` in `extensions`, the `IRenderer` contract, `host-name-clash`, `unknown-renderer`, `renderer-not-literal`; section 3.2.5); shader imports compiled to `template:shader/<path>` placeholders, allowed only in a `CanvasController`'s `rendererOptions` (`shader-outside-renderer-options`, `shader-file-as-html`, `shader-import-error`; sections 3.2.2, 3.2.6); the `init` block (`duplicate-init-block`, `canvas-controller-in-timeline`; section 3.5); `CanvasController`, `PinnedLabelController` and the frame parameters `setParameter` / `animateParameter` (section 8.1). Keywords `renderer` and `shader` (contextual); grammar summary gains `InitBlock`, `ExtensionsImport` and `'shader'`. |
| 1.8.0 | 2026-10-31 | **Feature 049 - Timeline header options** (section 6.1): `scroll` provider (ScrollPositionSource), `loop`, explicit `duration` with a warning for events past it, timeline hover. **Feature 048 - `for` durations and optional end blocks** (sections 6.2, 6.3): `at 2s for 3s`, relative starts with durations, inline timeline/stagger blocks without an end block, and a code action converting `a..b` to `a for <length>`. **Feature 047 - Operation-data contracts** (section 4.7): dependencies are checked by one dataflow analysis shared by the editor and the compiler; called actions inherit their caller's state through inferred contracts. **Feature 046 - Runtime string concatenation** (section 7.4): `+` with a string operand over runtime values compiles to `concatenateStrings` in operation/action call arguments and action-level consts. Runtime values passed to operations that do not resolve property chains themselves are resolved by a preceding `setOperationData` (previously they arrived as literal chain strings). |
| 1.7.0 | 2026-10-17 | **Feature 045 - Locales Import**: `labels` import replaced by `locales` (section 3.2.4); nested JSON format keyed by locale code, compiles to `config.locales`, requires a `languages` block; translation keys referenced via `LabelController`. **Feature 029 corrections**: event names are restricted to the 43 Eligius events (sections 5.5, 5.10); the previous event list contained non-existent events. Duplicate event handlers documented as warnings; noted that the compiler fails on any diagnostic. Keyword list and grammar summary updated. |
| 1.5.2 | 2025-11-17 | **Feature 033 - Labels Import**: Added labels import support for internationalization (section 3.2.4). Labels JSON files validated against JSON Schema with compile-time error reporting. Labels assigned to Eligius configuration's `labels` property. Added `labels` keyword to reserved keywords list. Updated grammar to include labels in DefaultImport. |
| 1.5.1 | 2025-11-17 | **Feature 032 Improvements**: Added nested library dependency documentation (section 3.3.5), library cache invalidation documentation (section 3.3.6), parameter count validation for imported actions, library file compilation prevention. Updated CSS path resolution to clarify paths are relative to source file directory (section 12.1). Bug fixes: validator now checks imported action parameter counts, CSS paths resolve correctly for files in subdirectories, library compilation prevented with clear error message. |
| 1.5.0 | 2025-11-13 | **Major Update**: Fixed critical syntax notation issues, added complete documentation for 10+ missing features: Event name validation (Feature 029), event action code completion (Feature 030), CSS class/selector validation (Feature 013), preview CSS support with hot-reload (Feature 011), expanded JSDoc documentation (Feature 020), Typir integration details (Feature 021), comprehensive library file validation (Feature 023). Updated keyword list to include all 11 missing keywords. Verified 1,758 tests passing, 81.72% coverage. Added new sections 5.10, 5.11, 12, 13. |
| 1.4.0 | 2025-11-10 | Added event action support (Feature 028): event action definitions, event topic namespacing, runtime event handling |
| 1.3.1 | 2025-11-06 | Documentation fixes: corrected parameter reference syntax throughout (prefer direct references over `$operationdata` prefix), updated reserved keywords list, fixed grammar summary to include imports and library files |
| 1.3.0 | 2025-11-02 | Added library file support (Feature 023), library import statements, `private` visibility modifier for actions, library-specific validation rules |
| 1.0.0 | 2025-10-21 | Initial specification based on current grammar |

---

**End of Specification**
