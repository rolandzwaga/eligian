/**
 * Project starters for `eligian init` and the extension's "Eligian: New
 * Presentation…" command (audit idea #12).
 *
 * Each starter is a small, complete project that checks without errors or
 * warnings (the CLI test suite checks every one): main.eligian, layout.html,
 * styles.css, a locales file with its `languages` block, a package.json with
 * check / build / fmt scripts, and a README. Shared by the CLI and the
 * extension, so both write the same files.
 */

export type StarterName = 'blank' | 'chapters' | 'video' | 'library';

export interface Starter {
  readonly name: StarterName;
  /** Short label for a picker */
  readonly label: string;
  readonly description: string;
  /** Things the author still has to do (printed after the files are written) */
  readonly notes: readonly string[];
}

export interface StarterOptions {
  /** The presentation's title (default: "My Presentation") */
  readonly title?: string;
  /** The npm package name (default: derived from the title) */
  readonly packageName?: string;
  /**
   * `chapters` only: a route per view, so each has a link of its own (`#/chapter-1`), and the
   * hub's cards as a route menu. The other starters ignore it. (Spec 061 phase 4)
   */
  readonly routes?: boolean;
}

/** The file the starters' scripts check and build. */
export const STARTER_ENTRY = 'main.eligian';

export const STARTERS: readonly Starter[] = [
  {
    name: 'blank',
    label: 'Blank',
    description: 'One timeline with a title, a few timed events and play / pause buttons',
    notes: [],
  },
  {
    name: 'chapters',
    label: 'Chapters',
    description:
      'A hub that links to two chapters: on enter / on leave, navigate, key presses and labels',
    notes: [],
  },
  {
    name: 'video',
    label: 'Video',
    description: 'A timeline driven by a video, with captions and play / pause buttons',
    notes: [
      'Add your video as media/intro.mp4 (or change the path in main.eligian); until then `eligian check` reports `media-file-missing`.',
    ],
  },
  {
    name: 'library',
    label: 'Library',
    description: 'A presentation whose reusable actions live in a library file',
    notes: [],
  },
];

/** The starter called `name`, if there is one. */
export function findStarter(name: string): Starter | undefined {
  return STARTERS.find(starter => starter.name === name);
}

/** An npm package name from a title: "My Talk!" → "my-talk". */
export function packageNameFor(title: string): string {
  const name = title
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '');
  return name || 'presentation';
}

/**
 * The files of a starter, by relative path (forward slashes), ready to be
 * written into an empty directory.
 */
export function starterFiles(
  name: StarterName,
  options: StarterOptions = {}
): Record<string, string> {
  const title = options.title?.trim() || 'My Presentation';
  const packageName = options.packageName ?? packageNameFor(title);
  const common = {
    'package.json': packageJson(packageName),
    'README.md': readme(title, name),
  };
  switch (name) {
    case 'blank':
      return { ...common, ...blank(title) };
    case 'chapters':
      return { ...common, ...chapters(title, options.routes ?? false) };
    case 'video':
      return { ...common, ...video(title) };
    case 'library':
      return { ...common, ...library(title) };
  }
}

// ---------------------------------------------------------------------------
// Shared files
// ---------------------------------------------------------------------------

/** The package.json of a project with one program: a starter, or a download of the playground. */
export function packageJson(
  name: string,
  entry: string = STARTER_ENTRY,
  devDependencies: Readonly<Record<string, string>> = {}
): string {
  return `${JSON.stringify(
    {
      name,
      version: '0.1.0',
      private: true,
      scripts: {
        check: `eligian check ${entry}`,
        build: `eligian ${entry} --bundle --force`,
        fmt: `eligian fmt --write ${entry}`,
      },
      devDependencies: {
        // The npm package of the `eligian` command (packages/cli; init.spec checks the range)
        eligian: '^1.1.0',
        ...devDependencies,
      },
    },
    null,
    2
  )}\n`;
}

function readme(title: string, name: StarterName): string {
  const starter = findStarter(name);
  return `# ${title}

An [Eligian](https://github.com/rolandzwaga/eligian) presentation (starter: ${starter?.label}).

- \`main.eligian\` — the presentation: timelines, actions and events
- \`layout.html\` — the HTML the presentation runs in
- \`styles.css\` — the styles (the editor checks class names and selectors against it)
- \`locales.json\` — the texts, per language${name === 'library' ? '\n- `lib/effects.eligian` — reusable actions, imported by main.eligian' : ''}${name === 'video' ? '\n- `media/intro.mp4` — the video (add your own)\n- `media/intro.en.vtt`, `media/intro.nl.vtt` — its captions: write what your video says' : ''}

## Commands

\`\`\`
npm run check   # report errors and warnings
npm run build   # bundle into main.bundle/ (index.html + bundle.js)
npm run fmt     # format main.eligian
\`\`\`

In VS Code with the Eligian extension, *Eligian: Preview Timeline* (Ctrl+K V) shows the
presentation next to the source.
`;
}

const LANGUAGES = `languages {
  * "en-US" "English"
    "nl-NL" "Nederlands"
}`;

const HEADER = `${LANGUAGES}

layout "./layout.html"
styles "./styles.css"
locales "./locales.json"`;

function locales(en: Record<string, unknown>, nl: Record<string, unknown>): string {
  return `${JSON.stringify({ 'en-US': en, 'nl-NL': nl }, null, 2)}\n`;
}

const STAGE_CSS = `/* The element the presentation runs in */
#stage {
  position: relative;
  width: 100%;
  min-height: 100vh;
  margin: 0;
  font-family: system-ui, sans-serif;
  color: #1d2433;
  background: #f6f7fb;
}

/* Where the keyboard is */
:focus-visible {
  outline: 3px solid #1d4ed8;
  outline-offset: 2px;
}
`;

const TITLE_CSS = `.title {
  margin: 0;
  padding: 2rem 2rem 0;
  font-size: 2.5rem;
}
`;

const BEAT_CSS = `/* Hidden until an event adds .is-visible; visibility hides it from screen readers
   and from the Tab key as well, which opacity alone does not */
.beat {
  margin: 1rem 2rem;
  font-size: 1.5rem;
  opacity: 0;
  visibility: hidden;
  transform: translateY(0.5rem);
  transition: opacity 0.4s, visibility 0.4s, transform 0.4s;
}

.is-visible {
  opacity: 1;
  visibility: inherit;
  transform: none;
}

/* For a visitor who asked for less motion: the beat fades and stays in its place */
@media (prefers-reduced-motion: reduce) {
  .beat {
    transform: none;
  }
}

.controls {
  position: absolute;
  right: 2rem;
  bottom: 2rem;
  display: flex;
  gap: 0.5rem;
}

.controls button {
  padding: 0.5rem 1rem;
  font: inherit;
}
`;

const BASE_CSS = [STAGE_CSS, TITLE_CSS, BEAT_CSS].join('\n');

// ---------------------------------------------------------------------------
// blank
// ---------------------------------------------------------------------------

function blank(title: string): Record<string, string> {
  return {
    'main.eligian': `${HEADER}

/** Show an element: selects it and adds .is-visible */
action reveal(selector: string) [
  selectElement(selector)
  addClass("is-visible")
]

/** Hide an element again */
action conceal(selector: string) [
  selectElement(selector)
  removeClass("is-visible")
]

timeline ${JSON.stringify(title)} in "#stage" using raf {
  // Runs once when the timeline starts: texts and the playback buttons
  on enter [
    selectElement("#title")
    addController("LabelController", "title")
    on click "#play" toggle
    on click "#restart" seek 0s
  ]
  // Runs once when the timeline is left: removes what on enter added
  on leave [
    selectElement("#play")
    removeControllerFromElement("DOMEventListenerController")
    selectElement("#restart")
    removeControllerFromElement("DOMEventListenerController")
    selectElement("#title")
    removeControllerFromElement("LabelController")
  ]

  // Each beat is shown from its start to its end
  at 1s..6s [ reveal("#beat-1") ] [ conceal("#beat-1") ]
  at +0s for 5s [ reveal("#beat-2") ] [ conceal("#beat-2") ]
  at +0s for 5s [ reveal("#beat-3") ] [ conceal("#beat-3") ]
}
`,
    'layout.html': `<div id="stage">
  <h1 id="title" class="title"></h1>
  <p id="beat-1" class="beat">Every event has a start and an end time.</p>
  <p id="beat-2" class="beat">Its start operations run at the start…</p>
  <p id="beat-3" class="beat">…and its end operations at the end.</p>
  <div class="controls">
    <button id="play">Play / pause</button>
    <button id="restart">Restart</button>
  </div>
</div>
`,
    'styles.css': BASE_CSS,
    'locales.json': locales({ title }, { title }),
  };
}

// ---------------------------------------------------------------------------
// chapters
// ---------------------------------------------------------------------------

/** The parts of the `chapters` starter that differ with and without routes. */
interface ChaptersVariant {
  /** The `route` line of a timeline, or nothing */
  readonly route: (declaration: string) => string;
  readonly hubComment: string;
  /** What makes the cards work, in the hub's `on enter`, and its clean-up in `on leave` */
  readonly cardsEnter: string;
  readonly cardsLeave: string;
  /** The verb of the back buttons and Escape */
  readonly toHub: string;
  /** The Space key of a chapter, and its clean-up */
  readonly spaceEnter: string;
  readonly spaceLeave: string;
  /** Attributes in layout.html: of the card container, and of the card of a route */
  readonly cardsId: string;
  readonly cardRoute: (route: string) => string;
}

const PLAIN_CHAPTERS: ChaptersVariant = {
  route: () => '',
  hubComment: '// The hub: a menu of chapters. It has no timed events, so it waits for a click.',
  cardsEnter: `    on click "#card-1" navigate "Chapter 1"
    on click "#card-2" navigate "Chapter 2"`,
  cardsLeave: `    selectElement("#card-1")
    removeControllerFromElement("DOMEventListenerController")
    selectElement("#card-2")
    removeControllerFromElement("DOMEventListenerController")`,
  toHub: 'navigate "Hub"',
  spaceEnter: '',
  spaceLeave: '',
  cardsId: '',
  cardRoute: () => '',
};

const ROUTED_CHAPTERS: ChaptersVariant = {
  route: declaration => `  route ${declaration}\n`,
  hubComment: `// The hub: a menu of chapters. It has no timed events, so it waits for a click.
// Each route is a link of its own (index.html#/chapter-1). The cards in layout.html name
// theirs in data-route; the NavigationController goes there and plays (its argument true).`,
  cardsEnter: '    with "#cards" { addController("NavigationController", true) }',
  cardsLeave: '    with "#cards" { removeControllerFromElement("NavigationController") }',
  toHub: 'navigate to route "hub"',
  spaceEnter: `    // The browser's Back button can open a chapter without playing it: Space starts it
    on key "space" toggle\n`,
  spaceLeave: '    removeControllerFromElement("KeyboardController")\n',
  cardsId: ' id="cards"',
  cardRoute: route => ` data-route="${route}"`,
};

function chapters(title: string, routes: boolean): Record<string, string> {
  const variant = routes ? ROUTED_CHAPTERS : PLAIN_CHAPTERS;
  return {
    'main.eligian': `${HEADER}

/** Show a view, and move the focus to its heading: a screen reader then reads where it is */
action showView(selector: string, heading: string) [
  selectElement(selector)
  addClass("is-active")
  selectElement(heading)
  setFocus()
]

/** Hide a view again */
action hideView(selector: string) [
  selectElement(selector)
  removeClass("is-active")
]

action reveal(selector: string) [
  selectElement(selector)
  addClass("is-visible")
]

action conceal(selector: string) [
  selectElement(selector)
  removeClass("is-visible")
]

${variant.hubComment}
timeline "Hub" in "#stage" using raf {
${variant.route('"hub" at 0s unlisted')}  on enter [
    selectElement("#hub-title")
    addController("LabelController", "hub.title")
    showView("#hub", "#hub-title")
${variant.cardsEnter}
  ]
  // on leave removes every controller on enter added
  on leave [
    hideView("#hub")
${variant.cardsLeave}
    selectElement("#hub-title")
    removeControllerFromElement("LabelController")
  ]
}

timeline "Chapter 1" in "#stage" using raf {
${variant.route('"chapter-1" at 0s label "Chapter 1"')}  on enter [
    showView("#chapter-1", "#c1-title")
    on click "#back-1" ${variant.toHub}
    on key "Escape" ${variant.toHub}
    // The right arrow skips to the second beat (a label of this timeline)
    on key "ArrowRight" seek second.start
${variant.spaceEnter}  ]
  on leave [
    hideView("#chapter-1")
    selectElement("#back-1")
    removeControllerFromElement("DOMEventListenerController")
    // One KeyboardController per on key, on the timeline's container
    selectElement("#stage")
    removeControllerFromElement("KeyboardController")
    removeControllerFromElement("KeyboardController")
${variant.spaceLeave}  ]

  at 0s for 4s as first [ reveal("#c1-beat-1") ] [ conceal("#c1-beat-1") ]
  at first.end for 4s as second [ reveal("#c1-beat-2") ] [ conceal("#c1-beat-2") ]
}

timeline "Chapter 2" in "#stage" using raf {
${variant.route('"chapter-2" at 0s label "Chapter 2"')}  on enter [
    showView("#chapter-2", "#c2-title")
    on click "#back-2" ${variant.toHub}
    on key "Escape" ${variant.toHub}
${variant.spaceEnter}  ]
  on leave [
    hideView("#chapter-2")
    selectElement("#back-2")
    removeControllerFromElement("DOMEventListenerController")
    selectElement("#stage")
    removeControllerFromElement("KeyboardController")
${variant.spaceLeave}  ]

  at 0s for 4s [ reveal("#c2-beat-1") ] [ conceal("#c2-beat-1") ]
}
`,
    'layout.html': `<div id="stage">
  <section id="hub" class="view">
    <h1 id="hub-title" class="title" tabindex="-1"></h1>
    <div${variant.cardsId} class="cards">
      <button id="card-1" class="card"${variant.cardRoute('chapter-1')}>Chapter 1</button>
      <button id="card-2" class="card"${variant.cardRoute('chapter-2')}>Chapter 2</button>
    </div>
  </section>

  <section id="chapter-1" class="view">
    <h1 id="c1-title" class="title" tabindex="-1">Chapter 1</h1>
    <p id="c1-beat-1" class="beat">Press → to skip to the next beat.</p>
    <p id="c1-beat-2" class="beat">Press Esc to go back to the hub.</p>
    <div class="controls"><button id="back-1">Back to the hub</button></div>
  </section>

  <section id="chapter-2" class="view">
    <h1 id="c2-title" class="title" tabindex="-1">Chapter 2</h1>
    <p id="c2-beat-1" class="beat">Each chapter is a timeline of its own.</p>
    <div class="controls"><button id="back-2">Back to the hub</button></div>
  </section>
</div>
`,
    'styles.css': `${BASE_CSS}
/* One view at a time: a timeline shows its own view on enter */
.view {
  display: none;
}

.is-active {
  display: block;
}

/* The headings get the focus when their view opens, but are no control: no ring */
.title:focus {
  outline: none;
}

.cards {
  display: flex;
  gap: 1rem;
  padding: 2rem;
}

.card {
  padding: 2rem 3rem;
  font: inherit;
  font-size: 1.25rem;
  cursor: pointer;
}
`,
    'locales.json': locales({ hub: { title } }, { hub: { title } }),
  };
}

// ---------------------------------------------------------------------------
// video
// ---------------------------------------------------------------------------

function webVtt(first: string, second: string): string {
  return `WEBVTT

00:01.000 --> 00:04.000
${first}

00:05.000 --> 00:08.000
${second}
`;
}

function video(title: string): Record<string, string> {
  return {
    'main.eligian': `${HEADER}

action note(key: string) [
  selectElement("#note")
  addController("LabelController", key)
  addClass("is-visible")
]

action clearNote() [
  selectElement("#note")
  removeClass("is-visible")
]

init [
  with "#captions" { addController("CaptionsToggleController") }
]

// The video plays in #player; its playback position drives the events
timeline ${JSON.stringify(title)} in "#player" using video from "./media/intro.mp4" {
  // What is said in the video, per language; the captions button shows and hides it
  captions {
    "en-US" "./media/intro.en.vtt"
    "nl-NL" "./media/intro.nl.vtt"
  }
  on enter [
    on click "#play" toggle
    on click "#restart" seek 0s
    on key "space" toggle
  ]
  // Runs once when the timeline is left: removes what on enter added
  on leave [
    selectElement("#play")
    removeControllerFromElement("DOMEventListenerController")
    selectElement("#restart")
    removeControllerFromElement("DOMEventListenerController")
    selectElement("#player")
    removeControllerFromElement("KeyboardController")
  ]

  at 1s..4s [ note("notes.first") ] [ clearNote() ]
  at 5s..8s [ note("notes.second") ] [ clearNote() ]
}
`,
    'layout.html': `<div id="stage">
  <div id="player"></div>
  <p id="note" class="beat note"></p>
  <div class="controls">
    <button id="play">Play / pause</button>
    <button id="restart">Restart</button>
    <button id="captions">Captions</button>
  </div>
</div>
`,
    'styles.css': `${STAGE_CSS}
${BEAT_CSS}
/* Eligius renders a <video class="eligius-video"> into #player; give it a size */
#player .eligius-video {
  display: block;
  width: 100%;
  height: auto;
}

/* The captions button: the captions are on */
#captions[aria-pressed="true"] {
  color: #fff;
  background: #222;
}

.note {
  position: absolute;
  left: 2rem;
  top: 2rem;
  padding: 0.5rem 1rem;
  color: #fff;
  background: rgb(0 0 0 / 60%);
}
`,
    'locales.json': locales(
      { notes: { first: 'The video drives the timeline.', second: 'Pause it, and this waits.' } },
      { notes: { first: 'De video stuurt de tijdlijn.', second: 'Pauzeer hem, en dit wacht.' } }
    ),
    'media/intro.en.vtt': webVtt('Write here what is said', 'from second to second.'),
    'media/intro.nl.vtt': webVtt('Schrijf hier wat er gezegd wordt', 'van seconde tot seconde.'),
  };
}

// ---------------------------------------------------------------------------
// library
// ---------------------------------------------------------------------------

function library(title: string): Record<string, string> {
  return {
    'main.eligian': `${HEADER}

// Actions from a library file: reusable across presentations
import { reveal, conceal } from "./lib/effects.eligian"

timeline ${JSON.stringify(title)} in "#stage" using raf {
  on enter [
    selectElement("#title")
    addController("LabelController", "title")
    on click "#play" toggle
  ]
  on leave [
    selectElement("#play")
    removeControllerFromElement("DOMEventListenerController")
    selectElement("#title")
    removeControllerFromElement("LabelController")
  ]

  at 1s..5s [ reveal("#beat-1") ] [ conceal("#beat-1") ]
  at +0s for 4s [ reveal("#beat-2") ] [ conceal("#beat-2") ]
}
`,
    'lib/effects.eligian': `library effects

/** Show an element (adds .is-visible) */
action reveal(selector: string) [
  setClass(selector, "is-visible", true)
]

/** Hide an element again */
action conceal(selector: string) [
  setClass(selector, "is-visible", false)
]

/**
 * A private helper: callable inside this library only. It selects the element
 * itself, because what an action selects stays in that action.
 */
private action setClass(selector: string, className: string, visible: boolean) [
  selectElement(selector)
  if (visible) {
    addClass(className)
  } else {
    removeClass(className)
  }
]
`,
    'layout.html': `<div id="stage">
  <h1 id="title" class="title"></h1>
  <p id="beat-1" class="beat">reveal and conceal come from lib/effects.eligian.</p>
  <p id="beat-2" class="beat">A library holds only actions.</p>
  <div class="controls"><button id="play">Play / pause</button></div>
</div>
`,
    'styles.css': BASE_CSS,
    'locales.json': locales({ title }, { title }),
  };
}
