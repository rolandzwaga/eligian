/**
 * The page of the playground: the files in an editor, the presentation beside it, and what is wrong
 * under that. The elements are in website/play.html.
 */

import { css } from '@codemirror/lang-css';
import { html } from '@codemirror/lang-html';
import { syntaxHighlighting } from '@codemirror/language';
import { EditorState, type Extension } from '@codemirror/state';
import { EditorView } from '@codemirror/view';
import { basicSetup } from 'codemirror';
import type { Diagnostic } from 'vscode-languageserver';
import { showPlayhead } from '../../../extension/media/preview-controls.js';
import { CSS_UPDATED_NOTIFICATION } from '../../../language/src/lsp/css-notifications.js';
import { HTML_UPDATED_NOTIFICATION } from '../../../language/src/lsp/html-notifications.js';
import type { FromFrame, ToFrame } from '../frame-protocol.js';
import { colours, eligianLanguage } from './eligian-language.js';
import { connectWorker } from './language-client.js';
import layoutHtml from './starter/layout.html';
import mainEligian from './starter/main.eligian';
import stylesCss from './starter/styles.css';

const FILES = { 'main.eligian': mainEligian, 'layout.html': layoutHtml, 'styles.css': stylesCss };
type FileName = keyof typeof FILES;
const names = Object.keys(FILES) as FileName[];
const PROGRAM: FileName = 'main.eligian';
/** How long the typing stops before the presentation follows */
const PAUSE_MS = 300;

const pathOf = (name: string) => `/play/${name}`;
const uriOf = (name: string) => `file://${pathOf(name)}`;
const element = <T extends HTMLElement>(id: string) => document.getElementById(id) as T;
/** The folder of this script, where the other ones are too */
const folder = new URL('.', (document.currentScript as HTMLScriptElement).src).href;

// ---- What is wrong ------------------------------------------------------------

const problems = element('problems');
function showProblems(diagnostics: readonly Diagnostic[]): void {
  const shown = diagnostics
    .filter(({ severity = 1 }) => severity <= 2)
    .sort((a, b) => (a.severity ?? 1) - (b.severity ?? 1));
  element('summary').textContent =
    shown.length === 0 ? 'No problems' : `${shown.length} problem${shown.length === 1 ? '' : 's'}`;
  problems.replaceChildren(
    ...shown.map(({ severity, message, range }) => {
      const item = document.createElement('li');
      const button = item.appendChild(document.createElement('button'));
      button.type = 'button';
      button.className = severity === 2 ? 'warning' : 'error';
      const place = button.appendChild(document.createElement('b'));
      place.textContent = `${severity === 2 ? 'Warning' : 'Error'}, line ${range.start.line + 1}`;
      button.append(` ${message}`);
      button.addEventListener('click', () => goTo(range.start));
      return item;
    })
  );
}

function goTo({ line, character }: Diagnostic['range']['start']): void {
  select(PROGRAM);
  const view = views[PROGRAM];
  const { from, to } = view.state.doc.line(Math.min(line + 1, view.state.doc.lines));
  view.dispatch({ selection: { anchor: Math.min(from + character, to) }, scrollIntoView: true });
  view.focus();
}

// ---- The presentation -----------------------------------------------------------

const frame = element<HTMLIFrameElement>('presentation');
const toFrame = (message: ToFrame) => frame.contentWindow?.postMessage(message, '*');
const playButton = element<HTMLButtonElement>('play');
const scrubber = element<HTMLInputElement>('scrubber');
const time = element('time');
let playing = false;

const textOf = (name: FileName) => views[name].state.doc.toString();
/** The first version waits for the frame */
let frameReady: () => void;
const frameIsReady = new Promise<void>(done => {
  frameReady = done;
});

addEventListener('message', ({ source, data }: MessageEvent<FromFrame>) => {
  if (source !== frame.contentWindow) return;
  if (data.type === 'ready') frameReady();
  else if (data.type === 'error') time.textContent = data.message;
  else {
    playing = data.playing;
    playButton.textContent = playing ? 'Pause' : 'Play';
    showPlayhead(scrubber, time, data.position, data.duration);
  }
});
playButton.addEventListener('click', () => toFrame({ type: playing ? 'pause' : 'play' }));
scrubber.addEventListener('input', () =>
  toFrame({ type: 'seek', position: scrubber.valueAsNumber })
);

let latest = 0;
/** A program with errors leaves the last version that worked where it is */
async function compile(): Promise<void> {
  const version = ++latest;
  const { compiled } = await worker.compile(pathOf(PROGRAM));
  await frameIsReady;
  if (!compiled || version !== latest) return;
  toFrame({ type: 'show', compiled, css: textOf('styles.css') });
}

// ---- The files ----------------------------------------------------------------

const worker = connectWorker(`${folder}worker.js`, (uri, diagnostics) => {
  if (uri === uriOf(PROGRAM)) showProblems(diagnostics);
});
worker.send({
  playground: 'files',
  set: Object.fromEntries(names.map(name => [pathOf(name), FILES[name]])),
});

const timers = new Map<FileName, ReturnType<typeof setTimeout>>();
function changed(name: FileName): void {
  clearTimeout(timers.get(name));
  timers.set(
    name,
    setTimeout(() => {
      worker.send({ playground: 'files', set: { [pathOf(name)]: textOf(name) } });
      const documentUris = [uriOf(PROGRAM)];
      if (name === 'styles.css') {
        worker.client.notification(CSS_UPDATED_NOTIFICATION, {
          cssFileUri: uriOf(name),
          documentUris,
        });
        toFrame({ type: 'css', css: textOf(name) });
      } else if (name === 'layout.html') {
        worker.client.notification(HTML_UPDATED_NOTIFICATION, {
          htmlFileUri: uriOf(name),
          documentUris,
        });
      } else worker.client.sync();
      void compile();
    }, PAUSE_MS)
  );
}

const LANGUAGES: Readonly<Record<FileName, () => Extension>> = {
  'main.eligian': () => [eligianLanguage, worker.client.plugin(uriOf(PROGRAM), 'eligian')],
  'layout.html': () => html(),
  'styles.css': () => css(),
};

const theme = EditorView.theme(
  {
    '&': { height: '100%', backgroundColor: '#1f1f1f', color: '#ccc' },
    '.cm-gutters': { backgroundColor: '#1f1f1f', color: '#8b949e', border: 'none' },
    '.cm-activeLine, .cm-activeLineGutter': { backgroundColor: '#ffffff0d' },
    '.cm-content': { caretColor: '#fff' },
    '.cm-cursor': { borderLeftColor: '#fff' },
    '&.cm-focused > .cm-scroller > .cm-selectionLayer .cm-selectionBackground, .cm-selectionBackground':
      { backgroundColor: '#264f78' },
    '.cm-tooltip': { backgroundColor: '#252526', color: '#ccc', border: '1px solid #454545' },
  },
  { dark: true }
);

/** The presentation stays at the top of a phone: the caret must not go under it */
const stage = element('stage');
const underTheStage = EditorView.scrollMargins.of(view => {
  const overlap = stage.getBoundingClientRect().bottom - view.dom.getBoundingClientRect().top;
  return getComputedStyle(stage).position === 'sticky' && overlap > 0 ? { top: overlap } : null;
});

const views = Object.fromEntries(
  names.map(name => [
    name,
    new EditorView({
      parent: element(`file-${names.indexOf(name)}`),
      state: EditorState.create({
        doc: FILES[name],
        extensions: [
          basicSetup,
          EditorView.lineWrapping,
          EditorView.contentAttributes.of({ 'aria-label': name, autocapitalize: 'off' }),
          EditorView.updateListener.of(({ docChanged }) => docChanged && changed(name)),
          syntaxHighlighting(colours),
          theme,
          underTheStage,
          LANGUAGES[name](),
        ],
      }),
    }),
  ])
) as Record<FileName, EditorView>;

const tabs = [...document.querySelectorAll<HTMLButtonElement>('[role="tab"]')];
function select(name: FileName): void {
  for (const [i, tab] of tabs.entries()) {
    const current = names[i] === name;
    tab.ariaSelected = String(current);
    tab.tabIndex = current ? 0 : -1;
    element(`file-${i}`).hidden = !current;
  }
}
for (const [i, tab] of tabs.entries()) {
  tab.addEventListener('click', () => select(names[i]!));
  tab.addEventListener('keydown', ({ key }) => {
    const step = { ArrowRight: 1, ArrowLeft: -1 }[key];
    if (!step) return;
    const next = (i + step + tabs.length) % tabs.length;
    select(names[next]!);
    tabs[next]?.focus();
  });
}

frame.srcdoc = `<!doctype html><html lang="en"><meta charset="utf-8"><meta name="viewport" content="width=device-width"><title>The presentation</title><body><div id="eligius-container"></div><script src="${folder}frame.js"></script>`;
void compile();
