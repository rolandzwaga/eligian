grammar Eligian

/**
 * Eligian DSL Grammar
 *
 * This grammar defines the syntax for the Eligius Story Telling Engine DSL.
 *
 * Design Principles:
 * - Function-style operation calls with positional parameters
 * - Dollar sign ($) for property chain references
 * - Square brackets for operation lists
 * - No hardcoded operations (grammar is operation-agnostic)
 * - Flatten wrapper objects (compiler handles nesting)
 * - Timeline accepts only endable actions
 *
 * See: DSL_DESIGN_DECISIONS.md for detailed design rationale
 */

// ============================================================================
// File Structure (Feature 023)
// ============================================================================

/**
 * EligianFile - Union entry point for both program and library files
 *
 * - Program: Regular .eligian files with timelines, actions, and imports
 * - Library: Library files with 'library' keyword, containing only actions
 *
 * Disambiguation: Presence of 'library' keyword determines file type.
 *
 * Program: an optional languages block, then the program statements. The
 * languages block (if present) MUST be the first declaration, enforced here by
 * placing it before the statements (Feature 037). Program is written inline
 * because it can match an empty file, which Langium only allows for the entry
 * rule ("This parser rule potentially consumes no input").
 */
entry EligianFile:
    Library |
    {infer Program} languages=LanguagesBlock? (statements += ProgramStatement)*;

/**
 * Library - Reusable action library file (Feature 023)
 *
 * Syntax: library <name>
 *
 * Example:
 *   library animations
 *
 *   action fadeIn(selector: string, duration: number) [
 *     selectElement(selector)
 *     animate({opacity: 1}, duration)
 *   ]
 *
 *   private action resetOpacity(selector: string) [
 *     selectElement(selector)
 *     setStyle('opacity', '0')
 *   ]
 *
 * Constraints (validated in eligian-validator.ts):
 * - Library files MAY contain imports to other library files
 * - Library files MUST only contain imports, action definitions and message declarations
 * - Library files MUST NOT contain timelines or constants
 * - Action names within library MUST be unique
 * - Circular dependencies between libraries are NOT allowed
 */
Library:
    'library' name=ActionName (imports += LibraryImport)*
    (actions += ActionDefinition | messages += MessageDeclaration)*;

// ============================================================================
// Program Structure
// ============================================================================

// Program itself is the second alternative of the EligianFile entry rule.

ProgramStatement:
    ImportStatement | ProgramElement;

ProgramElement:
    EventActionDefinition | ActionDefinition | Timeline | VariableDeclaration | InitBlock
    | ChannelDeclaration | MessageDeclaration;

/**
 * Channel (spec 067): `channel "quiz-night"`. The presentations with the same
 * channel receive each other's messages; without one, a program sends and
 * receives nothing. At most one per program.
 */
ChannelDeclaration:
    'channel' name=STRING;

/**
 * Message (spec 067): what presentations on one channel may send each other.
 *
 *   message vote(answer: string)
 *   message question(index: number) kept
 *
 * With `kept`, a presentation that opens later receives the last one too.
 * Declared in a library, both sides import the same message. An argument is a
 * string, a number or a boolean, or one of a list of them (`"A" | "B"`).
 */
MessageDeclaration:
    'message' name=ActionName
    ('(' (parameters += MessageParameter (',' parameters += MessageParameter)*)? ')')?
    kept?='kept'?;

MessageParameter:
    name=Identifier ':' type=TypeAnnotation;

/** A message with its arguments, after `send`. */
MessageCall:
    message=[MessageDeclaration:ActionName] '(' (args += Expression (',' args += Expression)*)? ')';

/**
 * Init Block - `init [ start ops ] [ end ops ]?` (spec 060 D1, D2): the start
 * list runs once at `engine.init()`, the optional end list once at `destroy()`.
 * `init` is a contextual keyword: it stays a valid action, parameter, const,
 * for-item and import name (ActionName, Identifier).
 */
InitBlock:
    'init' '[' (startOperations += OperationStatement)* ']'
    ('[' (endOperations += OperationStatement)* ']')?;

// ============================================================================
// Languages Declaration (Feature 037)
// ============================================================================

/**
 * LanguagesBlock - Declares available presentation languages
 *
 * Syntax: languages { <entries> }
 *
 * Must be the first declaration in the file (enforced by Program rule).
 * Contains one or more LanguageEntry definitions.
 *
 * Example (single language):
 *   languages {
 *     "en-US" "English"
 *   }
 *
 * Example (multiple languages):
 *   languages {
 *     * "en-US" "English"
 *       "nl-NL" "Nederlands"
 *       "fr-FR" "Français"
 *   }
 *
 * Feature 037: Languages Declaration Syntax
 */
LanguagesBlock:
    'languages' '{'
        entries+=LanguageEntry+
    '}';

/**
 * LanguageEntry - Single language declaration
 *
 * Syntax: [*] "<languageCode>" "<label>"
 *
 * - isDefault: Optional * marker indicates default language (required if multiple entries)
 * - code: IETF BCP 47 language code (validated: xx-XX format)
 * - label: Human-readable language name
 *
 * Examples:
 *   "en-US" "English"              (implicit default if only entry)
 *   * "en-US" "English"            (explicit default)
 *   "nl-NL" "Nederlands"           (non-default)
 *
 * Feature 037: Languages Declaration Syntax
 */
LanguageEntry:
    isDefault?='*'?
    code=STRING
    label=STRING;

// ============================================================================
// Import Statements (Feature 009 + Feature 023)
// ============================================================================

/**
 * Import Statement - Asset imports and library action imports
 *
 * Union type for:
 * - DefaultImport: layout './file', styles './file', provider './file' (Feature 009)
 * - NamedImport: import name from './file' as type? (Feature 009)
 * - LibraryImport: import { action1, action2 } from './library.eligian' (Feature 023)
 */
ImportStatement:
    DefaultImport | NamedImport | LibraryImport | ExtensionsImport;

/**
 * Extensions Import (audit idea #24) - app-specific JavaScript / TypeScript:
 * custom operations, controllers, functions, renderers and choreographies,
 * declared here so the editor and the compiler know them, and bundled with the presentation.
 *
 *   extensions "./host.ts" {
 *     operation trackEvent(eventName: string, data?: object): { sent: boolean }
 *     controller Confetti(count: number)
 *     function formatPrice
 *     renderer Globe
 *     choreography ChartIntro
 *     setup
 *   }
 *
 * The module exports `operations`, `controllers`, `functions`, `renderers` and
 * `choreographies` objects with those names (Eligius' resource registrations). A host operation
 * is called like a built-in one (`trackEvent("intro")`), a controller with
 * `addController("Confetti", 5)`, a function with `customFunction("formatPrice")`,
 * a renderer is named by a CanvasController (`addController("CanvasController",
 * "Globe", ...)`), a choreography by `runChoreography("ChartIntro")`. `setup`
 * declares that the module exports a function `setup({ engine, eventbus })`,
 * called with every engine before its `init()`. One import per program.
 */
ExtensionsImport:
    'extensions' path=STRING '{' (declarations += HostDeclaration)* '}';

HostDeclaration:
    HostOperation | HostController | HostFunction | HostRenderer | HostChoreography | HostSetup;

HostOperation:
    'operation' name=ActionName '(' (parameters += HostParameter (',' parameters += HostParameter)*)? ')' (':' result=HostResult)?;

/** What the operation leaves in `$operationdata`, by name */
HostResult infers FieldsType:
    '{' (fields+=TypeField (',' fields+=TypeField)*)? '}';

HostController:
    'controller' name=ActionName '(' (parameters += HostParameter (',' parameters += HostParameter)*)? ')';

HostFunction:
    'function' name=ActionName;

/** A host renderer (spec 060 phase 3, H3): a class exported under `renderers`; no DSL parameters (its configuration is rendererOptions). */
HostRenderer:
    'renderer' name=ActionName;

/** A host choreography (Eligius 4.7): a class exported under `choreographies` whose `build` returns a GSAP animation; no DSL parameters (its settings are the options of runChoreography). */
HostChoreography:
    'choreography' name=ActionName;

/** The module exports a function `setup({ engine, eventbus })`: host code that needs the engine itself (Flip jumps). */
HostSetup:
    name='setup';

/** A host operation or controller parameter: `name`, `name?` (optional), `name: string`. */
HostParameter:
    name=Identifier (optional?='?')? (':' type=TypeAnnotation)?;

/**
 * Default Import - Auto-assignment to configuration properties
 *
 * Syntax: <type> '<path>'
 *
 * Examples:
 *   layout './layout.html'      → assigns to layoutTemplate property
 *   styles './main.css'         → registers CSS for future completions
 *   provider './video.mp4'      → assigns to timelineProvider.source
 *
 * Type is inferred from file extension.
 * Path must be relative (validated in eligian-validator.ts).
 * Only ONE of each type allowed per document.
 */
DefaultImport:
    type=('layout' | 'styles' | 'provider' | 'locales') path=STRING;

/**
 * Named Import - Reusable asset reference with identifier
 *
 * Syntax: import <name> from '<path>' (as <type>)?
 *
 * Examples:
 *   import tooltip from './tooltip.html'
 *   import theme from './theme.css'
 *   import video from './intro.mp4'
 *   import data from './template.txt' as html  // explicit type override
 *   import globeFrag from './globe.frag'
 *
 * Name must be unique within document (validated in eligian-validator.ts).
 * Type is inferred from extension OR explicitly specified via 'as' clause.
 * Path must be relative (validated in eligian-validator.ts).
 */
NamedImport:
    'import' name=Identifier 'from' path=STRING ('as' assetType=AssetType)?;

/**
 * Asset Type - Supported asset types for explicit type override
 *
 * Values:
 *   html  - HTML files (layouts, content snippets)
 *   css   - CSS stylesheets (styling, class definitions)
 *   media - Video/audio files (timeline providers)
 *   shader - GLSL shader source (.frag, .vert, .glsl), delivered to a renderer as a template
 */
AssetType returns string:
    'html' | 'css' | 'media' | 'shader';

/**
 * Library Import - Import actions from library files (Feature 023)
 *
 * Syntax: import { action1, action2 } from './library.eligian'
 * With aliasing: import { action1 as alias1 } from './library.eligian'
 *
 * Examples:
 *   import { fadeIn, fadeOut } from './animations.eligian'
 *   import { fadeIn as fade } from './animations.eligian'
 *   import { safeSelect, safeAddClass } from './utils.eligian'
 *
 * Constraints (validated in eligian-validator.ts):
 * - Path must be relative and point to a valid .eligian library file
 * - Imported actions must exist in the library and be public (not private)
 * - Imported action names must not conflict with locally-defined actions
 * - Aliased names must not conflict with existing actions or imports
 */
LibraryImport:
    'import' '{' actions += ActionImport (',' actions += ActionImport)* '}' 'from' path=STRING;

/**
 * Action Import - Single action import with optional aliasing (Feature 023)
 *
 * Syntax:
 *   action1          - import action1 with its original name
 *   action1 as alias - import action1 and rename it to alias
 *
 * The cross-reference [ActionDefinition:ID] enables:
 * - Validation that the action exists in the target library
 * - Hover documentation from the library action's JSDoc
 * - "Go to Definition" navigation to the library file
 * - Type checking for imported action parameters
 */
ActionImport:
    action=[LibraryMember:ActionName] ('as' alias=ActionName)?;

/** What a library gives to who imports it. */
type LibraryMember = ActionDefinition | MessageDeclaration;

// ============================================================================
// Action Definitions
// ============================================================================
// ============================================================================
// Event Actions (Feature 028)
// ============================================================================

/**
 * Event Action Definition - Actions triggered by eventbus events
 *
 * Syntax: on event "<eventName>" topic "<eventTopic>"? action <name>(<parameters>) [<operations>]
 *
 * Examples:
 *   Simple event action:
 *     on event "language-change" action UpdateLanguageDisplay(languageCode) [
 *       selectElement(".language-display")
 *       setTextContent(languageCode)
 *     ]
 *
 *   With topic namespace:
 *     on event "click" topic "navigation" action HandleNavClick(target) [
 *       selectElement(target)
 *       addClass("active")
 *     ]
 *
 *   Zero parameters (the parentheses are optional, as for regular actions):
 *     on event "timeline-complete" action ShowCompletionMessage [
 *       selectElement("#completion-overlay")
 *       removeClass("hidden")
 *     ]
 *
 * Parameters:
 * - Parameters map to $operationData.eventArgs[n] by index
 * - First parameter → eventArgs[0], second → eventArgs[1], etc.
 * - Event name and topic must be string literals (not variables)
 * - At least one operation required (no empty bodies)
 *
 * With a message (spec 067), `on message vote action countVote(answer) [ … ]`: runs when
 * another presentation on the channel sends it; the parameters get its arguments, in order, and
 * then who sent it.
 */
EventActionDefinition:
    'on' (
        'event' eventName=STRING? ('topic' eventTopic=STRING)?
      | 'message' message=[MessageDeclaration:ActionName]
    )
    'action' name=ActionName
    ('(' (parameters+=Parameter (',' parameters+=Parameter)*)? ')')?
    '[' operations+=OperationStatement* ']';


/**
 * Action Definition - Reusable action with operation list (Feature 023: added visibility)
 *
 * Regular action:
 *   action fadeIn [
 *     selectElement(".target")
 *     animate({ opacity: 1 }, 500)
 *   ]
 *
 * Parameterized action:
 *   action fadeIn(selector, duration) [
 *     selectElement($operationdata.selector)
 *     animate({ opacity: 1 }, $operationdata.duration)
 *   ]
 *
 * Private action (library-only, Feature 023):
 *   private action resetOpacity(selector: string) [
 *     selectElement(selector)
 *     setStyle('opacity', '0')
 *   ]
 *
 * Endable action (with start and end operations):
 *   endable action showThenHide [
 *     selectElement(".box")
 *     addClass("visible")
 *   ] [
 *     removeClass("visible")
 *   ]
 *
 * Visibility (Feature 023):
 * - private: Only usable within the same library file, cannot be imported
 * - public (default): Can be imported by other files
 * - Validation: 'private' keyword only allowed in library files (not programs)
 */
ActionDefinition:
    EndableActionDefinition | RegularActionDefinition;

RegularActionDefinition:
    (visibility='private')? 'action' name=ActionName ('(' (parameters += Parameter (',' parameters += Parameter)*)? ')')?
    '[' (operations += OperationStatement)* ']';

EndableActionDefinition:
    (visibility='private')? 'endable' 'action' name=ActionName ('(' (parameters += Parameter (',' parameters += Parameter)*)? ')')?
    '[' (startOperations += OperationStatement)* ']'
    '[' (endOperations += OperationStatement)* ']';

/**
 * Parameter - Action parameter declaration
 *
 * Examples:
 *   selector
 *   duration
 *   selector: string
 *   duration: number
 *
 * Parameters are accessed via $operationdata.paramName in the action body.
 * Type annotations are optional and used for compile-time type checking.
 */
Parameter:
    name=Identifier (':' type=TypeAnnotation)?;

/**
 * Type Annotation - what a parameter takes (spec 070)
 *
 *   string, number, boolean
 *   object, array                       any object, any list
 *   "append" | "prepend"                one of these values
 *   string[]                            a list of texts
 *   { title: string, year?: number }      an object with these fields
 *   { title: string }[], ("a" | "b")[]    lists of those
 */
TypeAnnotation:
    ListType ({infer UnionType.types+=current} ('|' types+=ListType)+)?;

ListType infers TypeAnnotation:
    SingleType ({infer ListType.item=current} '[' ']')*;

SingleType infers TypeAnnotation:
    {infer NamedType} typeName=TypeName
    | {infer ValueType} value=(STRING | NUMBER)
    | {infer FieldsType} '{' (fields+=TypeField (',' fields+=TypeField)*)? '}'
    | '(' TypeAnnotation ')';

TypeField:
    key=(FeatureName | STRING) (optional?='?')? ':' type=TypeAnnotation;

TypeName returns string:
    'string' | 'number' | 'boolean' | 'object' | 'array';

/**
 * Operation Statement - Base type for all operation-like constructs
 *
 * This includes:
 * - Regular operation calls (selectElement, animate, etc.)
 * - Control flow statements (if/else, for loops)
 * - Variable declarations (const varName = value)
 */
OperationStatement:
    IfStatement | ForStatement | VariableDeclaration | BreakStatement | ContinueStatement | InteractionStatement | WithStatement | SendStatement | OperationCall;

/** `send vote("a")` (spec 067): to the other presentations on the channel, not to this one. */
SendStatement:
    'send' call=MessageCall;

/**
 * With Statement (audit idea #17) - select an element, then run operations:
 *
 *   with ".callout" { removeClass("show") }
 *
 * Compiles to selectElement(<selector>) followed by the operations. The
 * selection stays after the block (there is nothing to restore it to).
 */
WithStatement:
    'with' selector=Expression '{' (body += OperationStatement)* '}';

/**
 * If/Else Statement - Syntactic sugar for when/otherwise/endWhen
 *
 * Examples:
 *   if ($operationdata.count > 5) {
 *     addClass("highlight")
 *   }
 *
 *   if ($operationdata.enabled) {
 *     selectElement(".box")
 *     addClass("active")
 *   } else {
 *     removeClass("active")
 *   }
 *
 *   if ($operationdata.mode == "a") {
 *     addClass("mode-a")
 *   } else if ($operationdata.mode == "b") {
 *     addClass("mode-b")
 *   } else {
 *     addClass("mode-default")
 *   }
 *
 * `else if (...) { ... }` is sugar for `else { if (...) { ... } }`: the nested
 * IfStatement becomes the else branch's only statement, so it compiles to a
 * when/otherwise/endWhen nested inside the outer otherwise.
 */
IfStatement:
    'if' '(' condition=Expression ')' '{' (thenOps += OperationStatement)* '}'
    ('else' (elseOps += IfStatement | '{' (elseOps += OperationStatement)* '}'))?;

/**
 * For Loop - Syntactic sugar for forEach/endForEach
 *
 * Examples:
 *   for (item in $operationdata.items) {
 *     selectElement(".template")
 *     setElementContent(item)
 *   }
 *
 *   for (slide in slides) {
 *     addClass("animated")
 *   }
 */
ForStatement:
    'for' '(' itemName=Identifier 'in' collection=Expression ')' '{' (body += OperationStatement)* '}';

/**
 * Break Statement - Exit current loop immediately
 *
 * Compiles to: breakForEach() operation
 *
 * Examples:
 *   for (item in items) {
 *     if (@@currentItem.invalid) {
 *       break  // Exit loop
 *     }
 *   }
 *
 * Validation: Must appear inside a ForStatement
 */
BreakStatement:
    {infer BreakStatement} 'break';

/**
 * Continue Statement - Skip to next loop iteration
 *
 * Compiles to: continueForEach() operation
 *
 * Examples:
 *   for (item in items) {
 *     if (@@currentItem.skip) {
 *       continue  // Skip this iteration
 *     }
 *   }
 *
 * Validation: Must appear inside a ForStatement
 */
ContinueStatement:
    {infer ContinueStatement} 'continue';

/**
 * Action Name - an action's name: an ID or one of the interaction verbs (idea
 * #19), which are keywords only after `on <event> "<sel>"`, so an action can
 * still be called `toggle` or `play`.
 */
ActionName returns string:
    ID | 'play' | 'pause' | 'toggle' | 'stop' | 'seek' | 'run' | 'key'
    | 'extensions' | 'operation' | 'controller' | 'function' | 'init' | 'renderer' | 'shader'
    | 'choreography' | 'setup'
    | 'route' | 'label' | 'unlisted' | 'to'
    | 'keyboard' | 'step' | 'mark' | 'note' | 'captions' | 'shown'
    | 'message' | 'channel' | 'send' | 'kept';

/**
 * DOM Event Name - the event of `on <event> "<sel>" <verb>`: an ID, or one of
 * the keywords that are also DOM events. Not `key`, which starts the key form.
 */
DomEventName returns string:
    ID | 'play' | 'pause' | 'toggle' | 'scroll' | 'message' | 'channel' | 'send' | 'kept';

/**
 * Interaction Statement (audit idea #19) - a DOM event on an element runs a verb
 *
 *   on click "#card-ch1" navigate "Timeline & Time"     switch timelines
 *   on click "#resume" navigate "Timeline & Time" at 5s  … at a position
 *   on click "#next" navigate to route "chapter-2"        go to a declared route
 *   on click "#next" navigate to route "chapter-2" play   … and play from there
 *   on click "#play" toggle                              play / pause / toggle / stop
 *   on click "#skip" seek intro.end                      seek the current timeline
 *   on mouseenter "#card" run highlight("#card", 2)       start an action
 *   on click "#a" send vote("a")                         send a message (spec 067)
 *   on key "ArrowRight" seek intro.end                   a key press (Eligius KeyboardController)
 *   on key "Escape" in "#dialog" stop                     … only while focus is in #dialog
 *
 * The event is a DOM event name (click, dblclick, mouseenter, …), or `key` with
 * keys in hotkeys-js syntax ("right", "shift+right, space", or KeyboardEvent.key
 * names such as "ArrowRight"); a key listener uses a KeyboardController,
 * attached to the `in` element (scope 'element') or to the timeline container
 * (scope 'document': focus anywhere in the presentation, or nowhere). Compiles to:
 *   selectElement("#sel")
 *   getControllerInstance("DOMEventListenerController")
 *   addControllerToElement({ eventName, actions: ["<action>"] (, actionOperationData) })
 * where the action is a synthetic one broadcasting the engine request
 * (request-timeline-uri, timeline-play-request, timeline-seek-request, …), one
 * per distinct verb, or for `run` the called action with its arguments.
 *
 * The selector, the navigate target and the arguments of `run` and `send` are known at compile
 * time; positions are constant times. A `seek` position may use the labels of
 * the timeline it is in, a navigate position those of the target timeline.
 *
 * `navigate "<timeline>"` switches timelines and always starts the target; the
 * engine replaces the current history entry (no Back entry).
 * `navigate to route "<name>"` goes to a declared route on any timeline, keeps
 * the play state and pushes a history entry, so Back returns (Eligius
 * navigateToRoute). A route is a position already, so that form takes no `at`.
 * With the suffix `play` the route plays, also when the presentation was stopped
 * or had ended. `play` before a `(` is not the suffix but a call of an action
 * named play, also on the next line (EligianTokenBuilder).
 */
InteractionStatement:
    'on' ('key' keys=STRING ('in' selector=STRING)? | event=DomEventName selector=STRING) (
        verb='navigate' 'to' 'route' routeName=STRING (play?='play')?
      | verb='navigate' target=STRING ('at' position=TimeExpression)?
      | verb=('play' | 'pause' | 'toggle' | 'stop')
      | verb='seek' position=TimeExpression
      | verb='run' call=OperationCall
      | verb='send' message=MessageCall
    );

/**
 * Variable Declaration - Declare a constant variable
 *
 * Examples:
 *   const duration = 500
 *   const theme = "dark"
 *   const settings = { speed: 1, loop: true }
 *
 * Read as @varName. A value that the compiler can compute replaces every @varName and is not in the
 * config; only a value that depends on runtime data is stored: at program level in global data, in
 * an action as a scope variable.
 */
VariableDeclaration:
    'const' name=Identifier '=' value=Expression;

/**
 * Operation Call - Unified syntax for both built-in operations and custom actions
 *
 * Feature 006 unified the syntax for operation and action calls.
 * Feature 007 adds cross-reference support for "Go to Definition":
 *
 * - operationName is a cross-reference that may resolve to an ActionDefinition
 * - If resolved (ref !== undefined) → custom action call, supports "Go to Definition"
 * - If unresolved (ref === undefined) → built-in operation, validate against registry
 * - Use $refText to always get the name string for both cases
 *
 * Examples:
 *   selectElement("#title")      // Built-in operation (ref undefined)
 *   fadeIn("#box", 1000)         // Custom action (ref = ActionDefinition if exists)
 *   animate({ opacity: 1 }, 500) // Built-in operation (ref undefined)
 */
OperationCall:
    operationName=[ActionDefinition:ActionName] '(' (args += Expression (',' args += Expression)*)? ')';

// ============================================================================
// Timeline Definitions
// ============================================================================

/**
 * Timeline - Defines the time source and timeline events
 *
 * Syntax:
 *   timeline "main" in "#stage" using video from "video.mp4" {
 *     at 0s..5s { showThenHide() }
 *     at 2s..4s [ ... ] [ ... ]
 *   }
 *
 * Header options (Feature 049), in this order:
 *   using scroll "#scroller"   scroll-driven timeline; the selector is the scrollable
 *                              element (defaults to the container selector)
 *   using keyboard step 5s     the arrow keys move the position, a step per press
 *                              (`step` only for keyboard; 1s without it)
 *   loop                       restart the timeline when it ends
 *   duration 30s               explicit timeline duration (required for scroll)
 *
 *   timeline "Story" in "#stage" using scroll "#scroller" duration 120s { ... }
 *   timeline "Ambient" in "#bg" using raf loop duration 30s { ... }
 */
Timeline:
    'timeline' name=STRING 'in' containerSelector=STRING 'using' provider=TimelineProvider
    (scrollSelector=STRING)? ('step' step=TimeExpression)? ('from' source=STRING)? (loop?='loop')? ('duration' duration=TimeExpression)?
    '{' (lifecycle += TimelineLifecycle | events += TimelineEvent | routes += RouteDeclaration | marks += MarkDeclaration | notes += NoteDeclaration | captions += CaptionsBlock)* '}';

/**
 * Route (spec 061): a named, addressable place on this timeline (an Eligius
 * position route; `#/<name>` with routeHistory). The first route of the
 * program is the home route. At most one menu option:
 *
 *   route "intro" at 0s
 *   route "chapter-2" at opening.end label "Chapter 2"
 *   route "chapter-3" at @ch3 label key "menu.chapter3"
 *   route "credits" at 90s unlisted
 */
RouteDeclaration:
    'route' name=STRING 'at' time=TimeExpression
    ('label' ('key' translationKey=STRING | label=STRING) | unlisted?='unlisted')?;

/**
 * Mark: a named moment of this timeline. It emits nothing; its name stands for
 * its time wherever a time of this timeline is written:
 *
 *   mark vscode at 39s
 *   mark finish at intro.end + 3s
 *   on click "#to-vscode" seek vscode
 *   at vscode + 2s.. show("#editor")
 */
MarkDeclaration:
    'mark' name=Identifier 'at' time=TimeExpression;

/**
 * Note (spec 067): what the speaker reads in the speaker view, from this time
 * to the next note of the timeline. It is not in the compiled configuration,
 * so the audience never gets it:
 *
 *   note "Ask who has used it" at 39s
 *   note "Wait for the laugh" at intro.end
 */
NoteDeclaration:
    'note' text=STRING 'at' time=TimeExpression;

/**
 * Captions (spec 065): the WebVTT files of a video or audio timeline, one per
 * language. They are hidden until the visitor asks for them (a
 * CaptionsToggleController), or shown from the start with `shown`:
 *
 *   captions {
 *     "en-US" "./media/intro.en.vtt"
 *     "nl-NL" "./media/intro.nl.vtt"
 *   }
 */
CaptionsBlock:
    'captions' shown?='shown'? '{' entries += CaptionsEntry+ '}';

CaptionsEntry:
    code=STRING path=STRING;

/**
 * Timeline lifecycle block (audit idea #6): operations that run when the
 * timeline becomes active (`on enter`) and when it is left (`on leave`: a
 * navigate/switch to another timeline, stop, or the engine being destroyed;
 * not when its content ends). At most one of each per timeline.
 *
 *   timeline "Logic" in "#stage" using raf {
 *     on enter [ showView("#ch3") on click "#c3-to-hub" navigate "Hub" ]
 *     on leave [ hideView("#ch3") ]
 *     at 0s for 7s [ narrate("const names a value") ]
 *   }
 *
 * Compiles to one open-ended timeline action ({ start: 0 }, no end) that is
 * not counted in the timeline's duration or in relative times.
 */
TimelineLifecycle:
    'on' kind=LifecycleKind '[' (operations += OperationStatement)* ']';

LifecycleKind returns string:
    'enter' | 'leave';

TimelineProvider returns string:
    'video' | 'audio' | 'raf' | 'scroll' | 'keyboard' | 'custom';

/**
 * Timeline Event - Endable action triggered at specific time range OR sequence block OR stagger block
 *
 * Named action invocation:
 *   at 0s..5s { fadeIn() }
 *
 * Inline endable action:
 *   at 0s..5s [
 *     selectElement(".box")
 *     addClass("visible")
 *   ] [
 *     removeClass("visible")
 *   ]
 *
 * Sequence block (T190):
 *   sequence {
 *     intro() for 5s
 *     main() for 10s
 *     outro() for 5s
 *   }
 *
 * Stagger block (T192):
 *   stagger 200ms [".item-1", ".item-2", ".item-3"] with fadeIn() for 2s
 */
TimelineEvent:
    StaggerBlock | SequenceBlock | TimedEvent;

/**
 * `target "<sel>"` (audit idea #17) selects the element at the head of the
 * event's start (and end) operations:
 *
 *   at 0s..5s target "#box" [ addClass("visible") ] [ removeClass("visible") ]
 */
TimedEvent:
    'at' timeRange=TimeRange ('as' name=Identifier)? ('target' target=STRING)? (action=TimelineAction);

TimelineAction:
    InlineEndableAction | OperationCall | ForStatement | IfStatement;

/**
 * Sequence Block - Sequential events with automatic time calculation (T190)
 *
 * Example:
 *   sequence {
 *     intro() for 5s
 *     main() for 10s
 *   }
 *
 * Transforms to:
 *   at 0s..5s { intro() }
 *   at 5s..15s { main() }
 */
SequenceBlock:
    'sequence'
    ('each' '[' (prelude += OperationStatement)* ']' ('then' '[' (postlude += OperationStatement)* ']')?)?
    '{' (items += SequenceItem)* '}';

/**
 * Sequence item (idea #11): an action call, or inline start (and end) blocks,
 * for a duration; optionally labeled (`as intro`) for `intro.start` /
 * `intro.end` in later times (idea #10).
 *
 *   sequence each [ clearSpots() ] then [ log("beat done") ] {
 *     intro() for 5s
 *     for 7s as explain [ narrate("…") revealBlock("#code") ] [ hideBlock("#code") ]
 *   }
 *
 * `each [ .. ]` runs before every item's start operations, `then [ .. ]` after
 * every item's end operations.
 */
SequenceItem:
    actionCall=OperationCall 'for' duration=TimeExpression ('as' name=Identifier)? |
    'for' duration=TimeExpression ('as' name=Identifier)?
    '[' (startOps += OperationStatement)* ']' ('[' (endOps += OperationStatement)* ']')?;

/**
 * Stagger Block - Staggered events with incremental start times (T192)
 *
 * Example:
 *   stagger 200ms [".item-1", ".item-2", ".item-3"] with fadeIn() for 2s
 *
 * Transforms to:
 *   at 0s..2s { fadeIn(".item-1") }        // starts at 0s
 *   at 0.2s..2.2s { fadeIn(".item-2") }    // starts at 0.2s (0 + 200ms)
 *   at 0.4s..2.4s { fadeIn(".item-3") }    // starts at 0.4s (0 + 400ms)
 *
 * Supports both action calls and inline operation blocks:
 *   stagger 100ms items with fadeIn() for 1s
 *   stagger 100ms items for 1s [
 *     addClass("active")
 *   ] [
 *     removeClass("active")
 *   ]
 *
 * Open items (no duration): `..` after the `at` anchor; each item stays
 * active from its start until the timeline is left (or a seek goes back
 * before its start), like an open `at 5s..` range:
 *   stagger 250ms items at intro.end.. [ addClass("in") ] [ removeClass("in") ]
 *   stagger 250ms items at 2s.. with reveal()
 */
StaggerBlock:
    'stagger' delay=TimeExpression items=Expression
    (
        'at' anchor=TimeExpression (open?='..' StaggerOpenBody | StaggerClosedBody) |
        StaggerClosedBody
    );

fragment StaggerClosedBody:
    'with' actionCall=OperationCall 'for' duration=TimeExpression |
    'for' duration=TimeExpression '[' (startOps += OperationStatement)* ']' ('[' (endOps += OperationStatement)* ']')?;

fragment StaggerOpenBody:
    'with' actionCall=OperationCall |
    '[' (startOps += OperationStatement)* ']' ('[' (endOps += OperationStatement)* ']')?;


/**
 * Inline endable action - anonymous endable action defined at use site
 *
 * The end block is optional: `at 0s..2s [ selectElement("#b") ]` has no end
 * operations (Feature 048).
 */
InlineEndableAction:
    '[' (startOperations += OperationStatement)* ']'
    ('[' (endOperations += OperationStatement)* ']')?;

// ============================================================================
// Time Expressions
// ============================================================================

/**
 * TimeRange - when a timeline event is active
 *
 *   at 2s..5s     start and end
 *   at 2s for 3s  start and duration (end = start + duration); also with
 *                 relative starts: `at +0s for 3s` (Feature 048)
 *   at 2s..       open range: active from its start until the timeline is
 *                 left (or a seek goes back before its start); no end, not
 *                 counted in the timeline's duration
 *
 * After `..` a name is the end (`at 2s..vscode`), unless it starts the rest
 * of the event (`at 2s.. show("#x")`): eligian-parser.ts tells them apart.
 */
TimeRange:
    start=TimeExpression ('..' end=TimeExpression? | 'for' duration=TimeExpression);

TimeExpression:
    AdditiveTime;

AdditiveTime infers TimeExpression:
    MultiplicativeTime ({infer BinaryTimeExpression.left=current} op=('+' | '-') right=MultiplicativeTime)*;

MultiplicativeTime infers TimeExpression:
    PrimaryTime ({infer BinaryTimeExpression.left=current} op=('*' | '/') right=PrimaryTime)*;

PrimaryTime infers TimeExpression:
    '(' TimeExpression ')' |
    RelativeTimeLiteral |
    TimeLiteral |
    PropertyChainReference |
    VariableReference |
    EventTimeReference;

/**
 * A mark (`vscode`), or the start or end of a labeled event of the same
 * timeline (audit idea #10). A label without an edge is the event's start:
 *
 *   at 15s for 7s as editBeat [ ... ]
 *   stagger 200ms ["#a", "#b"] at editBeat.end with reveal() for 1.5s
 *
 * Only events before the referencing one can be referred to (validated), so
 * times never depend on each other in a cycle. A time constant (`const beat =
 * 7s`) is referred to as `@beat` (VariableReference above).
 */
EventTimeReference:
    event=[LabeledEvent:Identifier] ('.' edge=ID)?;

/** What an event time reference can name: a labeled `at` event or sequence item, or a mark. */
type LabeledEvent = TimedEvent | SequenceItem | MarkDeclaration;

/**
 * Relative Time Literal - Time offset from previous event (T189)
 *
 * Examples:
 *   +2s    = 2 seconds after previous event ends
 *   +500ms = 500 milliseconds after previous event ends
 *   +0s    = immediately after previous event ends
 */
RelativeTimeLiteral:
    '+' value=NUMBER unit=TimeUnit?;

TimeLiteral:
    value=NUMBER unit=TimeUnit?;

TimeUnit returns string:
    'ms' | 's' | 'm' | 'h';

// ============================================================================
// Expressions (for operation arguments)
// ============================================================================

/**
 * Expression - Values that can be passed as operation arguments
 *
 * Supports:
 * - Literals: strings, numbers, booleans, null
 * - Object literals: { key: value, ... }
 * - Array literals: [value1, value2, ...]
 * - Property chain references: $scope.currentItem, $operationdata.foo, $globaldata.bar
 * - Binary expressions: $operationdata.count > 5
 */
Expression:
    LogicalOr;

LogicalOr infers Expression:
    LogicalAnd ({infer BinaryExpression.left=current} op='||' right=LogicalAnd)*;

LogicalAnd infers Expression:
    Equality ({infer BinaryExpression.left=current} op='&&' right=Equality)*;

Equality infers Expression:
    Comparison ({infer BinaryExpression.left=current} op=('==' | '!=') right=Comparison)*;

Comparison infers Expression:
    Additive ({infer BinaryExpression.left=current} op=('>=' | '<=' | '>' | '<') right=Additive)*;

Additive infers Expression:
    Multiplicative ({infer BinaryExpression.left=current} op=('+' | '-') right=Multiplicative)*;

Multiplicative infers Expression:
    Unary ({infer BinaryExpression.left=current} op=('*' | '/' | '%') right=Unary)*;

/**
 * Unary operators bind looser than `**`, so `-2 ** 2` is `-(2 ** 2)` = -4
 * (the mathematical convention, as in Python).
 */
Unary infers Expression:
    {infer UnaryExpression} op=('!' | '-') operand=Unary |
    Exponent;

/**
 * Exponentiation binds tighter than `*`, `/`, `%` and is right-associative:
 *   2 * 3 ** 2  = 2 * (3 ** 2) = 18
 *   2 ** 3 ** 2 = 2 ** (3 ** 2) = 512
 * The exponent may itself be negated: 2 ** -1 = 0.5
 */
Exponent infers Expression:
    Primary ({infer BinaryExpression.left=current} op='**' right=Unary)?;

Primary infers Expression:
    '(' Expression ')' |
    Literal |
    PropertyChainReference |
    SystemPropertyReference |
    VariableReference |
    ParameterReference |
    ObjectLiteral |
    ArrayLiteral;

// ============================================================================
// Property Chain References (with $ prefix)
// ============================================================================

/**
 * Property Chain Reference - Runtime data access with $ prefix
 *
 * Examples:
 *   $scope.currentItem
 *   $scope.currentItem.name
 *   $operationdata.selectedElement
 *   $globaldata.userSettings.theme
 */
PropertyChainReference:
    '$' scope=PropertyScope ('.' properties += FeatureName)+;

PropertyScope returns string:
    'scope' | 'operationdata' | 'globaldata';

/**
 * System Property Reference - Access system scope properties with @@ prefix
 *
 * Examples:
 *   @@currentItem        → $scope.currentItem
 *   @@loopIndex          → $scope.loopIndex
 *   @@loopLength         → $scope.loopLength
 *   @@item               → $scope.currentItem (aliased in for loops)
 *   @@currentItem.label  → $scope.currentItem.label (property access on object items)
 *
 * Compiles to $scope.propertyName(.subProperty)* string for Eligius runtime.
 */
SystemPropertyReference:
    '@@' name=FeatureName ('.' properties+=FeatureName)*;

/**
 * Variable Reference - Access action-scoped variables with @ prefix
 *
 * Examples:
 *   @duration
 *   @theme
 *   @index
 *
 * Cross-references to VariableDeclaration (const declarations).
 * Compiles to the value of the constant, or, when that depends on runtime data, to the property
 * chain that reads it.
 */
VariableReference:
    '@' variable=[VariableDeclaration:Identifier];

/**
 * Parameter Reference - Access action parameters with bare identifier
 *
 * Examples:
 *   selector
 *   duration
 *   items
 *
 * Cross-references to Parameter from parent action.
 * Only valid inside action bodies. Compiles to $operationdata.paramName.
 */
ParameterReference:
    parameter=[Parameter:Identifier];

// ============================================================================
// Literals
// ============================================================================

Literal:
    StringLiteral | TimeValue | NumberLiteral | BooleanLiteral | NullLiteral;

/**
 * A time with a unit as a constant's value (audit idea #10): `const beat = 7s`,
 * used in times as `@beat` (`at 15s for @beat`). Only valid in a program-level
 * const (validated); in time positions a time is a TimeLiteral.
 */
TimeValue:
    value=NUMBER unit=TimeUnit;

StringLiteral:
    value=STRING;

NumberLiteral:
    value=NUMBER;

BooleanLiteral:
    value?='true' | 'false';

NullLiteral:
    {infer NullLiteral} 'null';

/**
 * Object Literal - Key-value pairs
 *
 * Examples:
 *   { opacity: 1, color: "red" }
 *   { "$operationdata.name": $scope.currentItem }
 */
ObjectLiteral:
    '{' (properties += ObjectProperty (',' properties += ObjectProperty)*)? '}';

ObjectProperty:
    key=(FeatureName | STRING) ':' value=Expression;

/**
 * Array Literal - List of expressions
 *
 * Examples:
 *   [1, 2, 3]
 *   ["foo", "bar"]
 *   [$scope.item1, $scope.item2]
 */
ArrayLiteral:
    '[' (elements += Expression (',' elements += Expression)*)? ']';

// ============================================================================
// Names (keyword-tolerant identifiers)
// ============================================================================

/**
 * Identifier - A user-declared name: parameter, const, for-loop item and
 * named-import names, and the references to them (`x`, `@x`, `@@x`).
 *
 * Besides plain IDs it accepts the grammar's *contextual* keywords, which only
 * have meaning in one fixed position (`event`, `from`, `at`, `in`, `html`,
 * `string`, the time units `s`/`m`/`h`/`ms`, `init`, which starts a program
 * statement only before `[`, `renderer`, `choreography` and `setup`, which are
 * host declarations only inside an `extensions` block, `shader`, which names an asset type only after
 * `as` in a named import, `route`, `label` and `unlisted`, which mean
 * something only in a timeline body (`route "x" at 5s label "…"`), `captions` and `shown`,
 * which do too, `message`, `channel`, `send` and `kept` (spec 067), `keyboard` and
 * `step`, which mean something only in a timeline header, `to`, which
 * means something only after `navigate` (`navigate to route "x"`), ...), so
 * `action f(event)`, `const s = 5`,
 * `const init = 1`, `const renderer = 1` and `for (from in items)` parse.
 *
 * Reserved keywords (statement/declaration starters and literals) are NOT
 * accepted here: action, break, const, continue, else, endable, false, for,
 * if, import, null, on, sequence, stagger, timeline, true.
 *
 * The only place a contextual keyword can be read two ways is a unit name
 * right after a stagger delay number (`stagger 200 s s ...`); the parser
 * prefers the time-unit reading, which is what it did before.
 *
 * Keep the reserved list in sync with RESERVED_KEYWORDS in
 * type-system-typir/types/typir-types.ts and validators/validation-constants.ts.
 * eligian-completion-provider.ts (NAME_RULES) never offers the keywords listed
 * in this rule or in FeatureName as keyword completions.
 */
Identifier returns string:
    ID
    | 'array' | 'as' | 'at' | 'audio' | 'boolean' | 'css' | 'custom'
    | 'event' | 'from' | 'globaldata' | 'h' | 'html' | 'in' | 'languages'
    | 'layout' | 'library' | 'locales' | 'm' | 'media' | 'ms' | 'navigate'
    | 'number' | 'object' | 'operationdata' | 'private' | 'provider' | 'raf'
    | 's' | 'scope' | 'scroll' | 'string' | 'styles' | 'topic' | 'using' | 'video' | 'with'
    | 'duration' | 'loop' | 'enter' | 'leave' | 'each' | 'then' | 'target'
    | 'play' | 'pause' | 'toggle' | 'stop' | 'seek' | 'run' | 'key'
    | 'extensions' | 'operation' | 'controller' | 'function' | 'init' | 'renderer' | 'shader'
    | 'choreography' | 'setup'
    | 'route' | 'label' | 'unlisted' | 'to'
    | 'keyboard' | 'step' | 'mark' | 'note' | 'captions' | 'shown'
    | 'message' | 'channel' | 'send' | 'kept';

/**
 * FeatureName - A property name in a position where any word is unambiguous:
 * object-literal keys (`{ from: 0, to: 1 }`) and property-chain segments
 * (`$operationdata.html`, `$scope.currentItem.for`, `@@item.at`).
 * Accepts every keyword, reserved ones included.
 */
FeatureName returns string:
    Identifier
    | 'action' | 'break' | 'const' | 'continue' | 'else' | 'endable' | 'false'
    | 'for' | 'if' | 'import' | 'null' | 'on' | 'sequence' | 'stagger'
    | 'timeline' | 'true';

// ============================================================================
// Terminals - Lexical tokens
// ============================================================================

/**
 * IMPORTANT: Terminals are matched in order of definition.
 * More specific patterns must come before less specific ones.
 */

// NUMBER must come before other numeric patterns to match decimals
terminal NUMBER returns number:
    /[0-9]+(\.[0-9]+)?/;

terminal ID:
    /[_a-zA-Z][\w_]*/;

terminal STRING:
    /"(\\.|[^"\\])*"|'(\\.|[^'\\])*'/;

hidden terminal WS:
    /\s+/;

hidden terminal ML_COMMENT:
    /\/\*[\s\S]*?\*\//;

hidden terminal SL_COMMENT:
    /\/\/[^\n\r]*/;
