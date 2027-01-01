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
import { zipOf } from './download.js';
import { extensionOf, openEditors } from './editors.js';
import { openKeyRow } from './key-row.js';
import { connectWorker } from './language-client.js';
import { writeLink } from './link.js';
import { keepPictures, keptPictures, openPictures, type Pictures } from './pictures.js';
import { openPresentation, type Screen } from './presentation.js';
import { type Problem, showProblems } from './problems.js';
import { openProject, type Project } from './project.js';
import { openViews } from './views.js';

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

function say(text: string): void {
  element('message').textContent = text;
}

/** Somebody else's program plays only after a click */
async function askFirst(name: string): Promise<void> {
  const dialog = element<HTMLDialogElement>('shared');
  element('shared-name').textContent = name;
  dialog.showModal();
  await new Promise(done => dialog.addEventListener('close', done, { once: true }));
  if (dialog.returnValue === 'open') return;
  location.replace(location.pathname);
  // The page is on its way out: nothing of the program is opened
  await new Promise(() => {});
}

/** Above this some apps cut a link off */
const LONG_LINK = 8000;

/** A phone has a menu for it; elsewhere the link goes to the clipboard */
async function share(project: Project, hasPictures: boolean): Promise<void> {
  const url = `${location.origin}${location.pathname}#${await writeLink(project)}`;
  const warning = [
    hasPictures ? 'Your own pictures are not in the link. Send the download to include them.' : '',
    url.length > LONG_LINK
      ? `The link has ${url.length.toLocaleString('en')} characters, and some apps cut off long links. The download always works.`
      : '',
  ]
    .filter(Boolean)
    .join(' ');
  if (matchMedia('(pointer: coarse)').matches && navigator.share) {
    say(warning);
    // Closing the menu is an error here, and no reason for a message
    return navigator.share({ title: project.name, url }).catch(() => {});
  }
  await navigator.clipboard.writeText(url);
  say(`The link is copied. ${warning}`.trim());
}

async function download(project: Project, pictures: Pictures): Promise<void> {
  const { fileName, bytes } = await zipOf(project, pictures, media);
  const link = document.createElement('a');
  link.href = URL.createObjectURL(new Blob([bytes], { type: 'application/zip' }));
  link.download = fileName;
  link.click();
  setTimeout(() => URL.revokeObjectURL(link.href), 60_000);
  say(`${fileName} has your program. Its README.md says how to go on.`);
}

const reason = (error: unknown) => (error instanceof Error ? error.message : String(error));

async function open(): Promise<void> {
  const project = await openProject(location, `${folder}examples/`);
  if (project.from === 'link') await askFirst(project.name);
  if (project.from === 'broken link')
    say('That link is not complete. Some apps cut off long ones.');
  const { program, second, isPart } = project;
  const programs = [program, ...(second ? [second] : [])];
  const kept = await keptPictures(project.key);
  let { pictures } = kept;
  if (project.name !== document.title) document.title = `${project.name}: Eligian playground`;
  const files: Record<string, string> = { ...project.files };
  const paths = [...programs, ...Object.keys(files).filter(path => !programs.includes(path))];

  // ---- What is wrong ----

  const found = new Map<string, readonly Problem[]>();
  /** From the checks after the validation, by program */
  const findings = new Map<string, readonly Problem[]>();
  /** By program */
  const failed = new Map<string, readonly Problem[]>();
  const maps = new Map<string, EligianMap>();
  const showAll = () =>
    showProblems(
      element('problems'),
      element('summary'),
      [...found.values(), ...findings.values(), ...failed.values()].flat(),
      {
        program,
        counter: element('count'),
        open: ({ file = program, position }) => {
          showView('code');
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

  const problemsIn = (uri: string, diagnostics: readonly Diagnostic[]): readonly Problem[] => {
    const file = paths.find(path => uriOf(path) === uri);
    if (!file) return [];
    return diagnostics
      .filter(({ severity = 1, code }) => severity <= 2 && !(isPart && code === 'css-unused-class'))
      .map(({ severity, message, range }) => ({
        kind: severity === 2 ? 'Warning' : 'Error',
        message: typeof message === 'string' ? message : message.value,
        file,
        position: range.start,
      }));
  };
  const fromServer = (uri: string, diagnostics: readonly Diagnostic[]) => {
    found.set(uri, problemsIn(uri, diagnostics));
    showAll();
  };

  // ---- The presentation ----

  const presentation = openPresentation({
    folder,
    hasSecond: second !== undefined,
    onError: ({ type: _, message, actionId, phase = 'start', ...operation }, isSecond) => {
      const path = isSecond && second ? second : program;
      const map = maps.get(path);
      const known = failed.get(path) ?? [];
      const located =
        map &&
        (actionId === undefined
          ? locateInitFailure(map, { phase, ...operation })
          : locateEngineError(map, { actionId, phase, ...operation }));
      const place = located?.location;
      const problem: Problem = {
        kind: 'While playing',
        message,
        file: paths.find(other => pathOf(other) === place?.file) ?? path,
        position: place && { line: place.line - 1, character: place.column - 1 },
      };
      // A loop can fail in every round
      const text = JSON.stringify(problem);
      if (known.some(other => JSON.stringify(other) === text)) return;
      failed.set(path, [...known, problem]);
      showAll();
    },
  });

  const showView = openViews(
    element('views'),
    { code: element('view-code'), result: element('view-result') },
    presentation
  );

  /** A program with errors leaves the last version that worked where it is */
  function compiler(path: string, screen: Screen): (onlyCss: boolean) => Promise<void> {
    let latest = 0;
    let isShown = false;
    /** Since the last answer: one that was overtaken by another is not looked at */
    let onlyCss = true;
    return async isCss => {
      const version = ++latest;
      onlyCss &&= isCss;
      const answer = await worker.compile(pathOf(path), media);
      if (version !== latest) return;
      const { compiled, css = [], host, hostProblem, error } = answer;
      const isStyle = onlyCss;
      onlyCss = true;
      if (compiled && isStyle && isShown) screen.setCss(css);
      else if (compiled) {
        maps.set(path, compiled.map);
        failed.delete(path);
        screen.show({ compiled, css, host });
      } else if (hostProblem) {
        const file = paths.find(other => pathOf(other) === hostProblem.path);
        failed.set(path, [{ ...hostProblem, kind: 'Error', file }]);
      } else if (error && !found.has(uriOf(path))) {
        // The server reports only on a file that has been opened
        failed.set(path, [{ kind: 'Error', message: error, file: path }]);
      } else failed.delete(path);
      showAll();
      isShown = compiled !== undefined;
    };
  }
  const compilers = programs.map((path, i) =>
    compiler(path, i === 0 ? presentation : presentation.second)
  );
  const compile = (onlyCss: boolean) => {
    for (const each of compilers) void each(onlyCss);
  };

  // ---- The files ----

  const worker = connectWorker(`${folder}worker.js`, fromServer, (uri, files) => {
    findings.set(
      uri,
      files.flatMap(({ uri: file, diagnostics }) => problemsIn(file, diagnostics))
    );
    showAll();
  });
  worker.send({
    playground: 'files',
    // Of the media only the names: the program can refer to them, and the frame loads them
    set: Object.fromEntries([
      ...project.media.map(path => [pathOf(path), ''] as const),
      ...Object.entries(pictures).map(([path, bytes]) => [pathOf(path), bytes] as const),
      ...paths.map(path => [pathOf(path), files[path]!] as const),
    ]),
  });

  const again = element<HTMLButtonElement>('again');
  const showAgain = () => {
    const isAsItWas = paths.every(path => files[path] === project.original[path]);
    again.hidden = isAsItWas && Object.keys(pictures).length === 0;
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
    compile(changed.every(path => extensionOf(path) === 'css'));
  }

  const editors = openEditors(paths, {
    tabs: element('tabs'),
    list: element('file-list'),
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
  const now = (): Project => ({ ...project, files });
  element('share').addEventListener('click', () => {
    share(now(), Object.keys(pictures).length > 0).catch(error =>
      say(`The link could not be copied: ${reason(error)}`)
    );
  });
  element('download').addEventListener('click', () => {
    download(now(), pictures).catch(error => say(`The download failed: ${reason(error)}`));
  });
  openPictures({
    folder: program.slice(0, program.lastIndexOf('/') + 1),
    ...kept,
    taken: [...paths, ...project.media],
    editor: () => ({ view: editors.current(), path: editors.currentPath() }),
    onChange: next => {
      const gone = Object.keys(pictures).filter(path => !(path in next));
      pictures = next;
      worker.send({
        playground: 'files',
        set: Object.fromEntries(
          Object.entries(pictures).map(([path, bytes]) => [pathOf(path), bytes])
        ),
        remove: gone.map(pathOf),
      });
      void keepPictures(project.key, pictures);
      showAgain();
      compile(false);
    },
  });
  openKeyRow(element('keys'), editors.current);
  again.addEventListener('click', () => {
    if (!confirm('Start again? Your changes and your pictures are lost.')) return;
    clearTimeout(timer);
    project.save(project.original);
    void keepPictures(project.key, {}).then(() => location.reload());
  });
  showAgain();
  compile(false);
}

// Another link in the same tab
addEventListener('hashchange', () => location.reload());
void open();
