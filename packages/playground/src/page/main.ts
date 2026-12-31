/**
 * The page of the playground: the files in an editor, the presentation beside it, and what is wrong
 * under that. The elements are in website/play.html.
 */
import { formatDocument } from '@codemirror/lsp-client';
import type { Diagnostic } from 'vscode-languageserver';
import {
  type EligianMap,
  locateEngineError,
  locateInitFailure,
} from '../../../language/src/compiler/eligian-map.js';
import { CSS_UPDATED_NOTIFICATION } from '../../../language/src/lsp/css-notifications.js';
import { HTML_UPDATED_NOTIFICATION } from '../../../language/src/lsp/html-notifications.js';
import { LABELS_UPDATED_NOTIFICATION } from '../../../language/src/lsp/labels-notifications.js';
import { extensionOf, openEditors } from './editors.js';
import { connectWorker } from './language-client.js';
import { openPresentation } from './presentation.js';
import { type Problem, showProblems } from './problems.js';
import { openProject } from './project.js';

/** How long the typing stops before the presentation follows */
const PAUSE_MS = 300;

/** How the server hears that a file changed that is not open as a program */
const UPDATES: Readonly<Record<string, readonly [notification: string, parameter: string]>> = {
  css: [CSS_UPDATED_NOTIFICATION, 'cssFileUri'],
  html: [HTML_UPDATED_NOTIFICATION, 'htmlFileUri'],
  json: [LABELS_UPDATED_NOTIFICATION, 'labelsFileUri'],
};

/** The worker has the project at its root */
const pathOf = (path: string) => `/${path}`;
const uriOf = (path: string) => `file:///${path}`;

const element = <T extends HTMLElement>(id: string) => document.getElementById(id) as T;
/** The folder of this script, where the other ones are too */
const folder = new URL('.', (document.currentScript as HTMLScriptElement).src).href;
/** The media keep their address when the scripts change */
const media = new URL('../media', folder).href;

async function open(): Promise<void> {
  const example = new URLSearchParams(location.search).get('example');
  const project = await openProject(example, `${folder}examples/`);
  const { program } = project;
  if (project.name !== document.title) document.title = `${project.name}: Eligian playground`;
  const files: Record<string, string> = { ...project.files };
  const paths = [program, ...Object.keys(files).filter(path => path !== program)];

  // ---- What is wrong ----

  const found = new Map<string, readonly Problem[]>();
  let failed: readonly Problem[] = [];
  let map: EligianMap | undefined;
  const showAll = () =>
    showProblems(
      element('problems'),
      element('summary'),
      [...[...found.values()].flat(), ...failed],
      {
        program,
        open: ({ file = program, position }) => {
          const view = editors.open(file);
          if (position) {
            const { lines } = view.state.doc;
            const { from, to } = view.state.doc.line(Math.min(position.line + 1, lines));
            const anchor = Math.min(from + position.character, to);
            view.dispatch({ selection: { anchor }, scrollIntoView: true });
          }
          view.focus();
        },
      }
    );

  const fromServer = (uri: string, diagnostics: readonly Diagnostic[]) => {
    const file = paths.find(path => uriOf(path) === uri);
    if (!file) return;
    found.set(
      file,
      diagnostics
        .filter(({ severity = 1 }) => severity <= 2)
        .map(({ severity, message, range }) => ({
          kind: severity === 2 ? 'Warning' : 'Error',
          message: typeof message === 'string' ? message : message.value,
          file,
          position: range.start,
        }))
    );
    showAll();
  };

  // ---- The presentation ----

  const presentation = openPresentation(
    folder,
    ({ type: _, message, actionId, phase = 'start', ...operation }) => {
      const located =
        map &&
        (actionId === undefined
          ? locateInitFailure(map, { phase, ...operation })
          : locateEngineError(map, { actionId, phase, ...operation }));
      const place = located?.location;
      const problem: Problem = {
        kind: 'While playing',
        message,
        file: paths.find(path => pathOf(path) === place?.file) ?? program,
        position: place && { line: place.line - 1, character: place.column - 1 },
      };
      // A loop can fail in every round
      const text = JSON.stringify(problem);
      if (failed.some(other => JSON.stringify(other) === text)) return;
      failed = [...failed, problem];
      showAll();
    }
  );

  let latest = 0;
  let isShown = false;
  /** A program with errors leaves the last version that worked where it is */
  async function compile(onlyCss: boolean): Promise<void> {
    const version = ++latest;
    const { compiled, css = [] } = await worker.compile(pathOf(program), media);
    if (version !== latest) return;
    if (compiled && onlyCss && isShown) presentation.setCss(css);
    else if (compiled) {
      map = compiled.map;
      failed = [];
      showAll();
      presentation.show(compiled, css);
    }
    isShown = compiled !== undefined;
  }

  // ---- The files ----

  const worker = connectWorker(`${folder}worker.js`, fromServer);
  worker.send({
    playground: 'files',
    // Of the media only the names: the program can refer to them, and the frame loads them
    set: Object.fromEntries([
      ...project.media.map(path => [pathOf(path), ''] as const),
      ...paths.map(path => [pathOf(path), files[path]!] as const),
    ]),
  });

  const again = element<HTMLButtonElement>('again');
  const showAgain = () => {
    again.hidden = paths.every(path => files[path] === project.original[path]);
  };

  /** Files that changed since the last time the worker heard of it */
  const waiting = new Set<string>();
  let timer: ReturnType<typeof setTimeout> | undefined;
  function passOn(): void {
    const changed = [...waiting];
    waiting.clear();
    worker.send({
      playground: 'files',
      set: Object.fromEntries(changed.map(path => [pathOf(path), files[path]!])),
    });
    const documentUris = paths.filter(path => extensionOf(path) === 'eligian').map(uriOf);
    for (const path of changed) {
      const [notification, parameter] = UPDATES[extensionOf(path)] ?? [];
      if (notification && parameter) {
        worker.client.notification(notification, { [parameter]: uriOf(path), documentUris });
      }
    }
    worker.client.sync();
    project.save(files);
    void compile(changed.every(path => extensionOf(path) === 'css'));
  }

  const editors = openEditors(paths, {
    tabs: element('tabs'),
    panels: element('panels'),
    textOf: path => files[path]!,
    serverFor: path => worker.client.plugin(uriOf(path), 'eligian'),
    onChange: (path, text) => {
      files[path] = text;
      waiting.add(path);
      showAgain();
      clearTimeout(timer);
      timer = setTimeout(passOn, PAUSE_MS);
    },
  });

  element('format').addEventListener('click', () => {
    const view = editors.current();
    formatDocument(view);
    view.focus();
  });
  again.addEventListener('click', () => {
    if (!confirm('Start again? Your changes to these files are lost.')) return;
    clearTimeout(timer);
    project.save(project.original);
    location.reload();
  });
  showAgain();
  void compile(false);
}

void open();
