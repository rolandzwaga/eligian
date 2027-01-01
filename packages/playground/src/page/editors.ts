/** The files as tabs, each with an editor of its own from the moment that it is opened */
import { css } from '@codemirror/lang-css';
import { html } from '@codemirror/lang-html';
import { javascript } from '@codemirror/lang-javascript';
import { json } from '@codemirror/lang-json';
import { syntaxHighlighting } from '@codemirror/language';
import { EditorState, type Extension } from '@codemirror/state';
import { EditorView } from '@codemirror/view';
import { basicSetup } from 'codemirror';
import { colours, eligianLanguage } from './eligian-language.js';

const LANGUAGES: Readonly<Record<string, () => Extension>> = {
  eligian: () => eligianLanguage,
  html: () => html(),
  css: () => css(),
  json: () => json(),
  ts: () => javascript({ typescript: true }),
  js: () => javascript(),
};
export const extensionOf = (path: string): string => path.slice(path.lastIndexOf('.') + 1);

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

const heightOf = (id: string) => document.getElementById(id)?.offsetHeight ?? 0;
/** What stays in place on a phone while the page scrolls: the caret must not go under it */
const betweenTheBars = EditorView.scrollMargins.of(() => ({
  top: heightOf('switch') && heightOf('switch') + heightOf('tab-row'),
  bottom: heightOf('keys'),
}));

export interface Editors {
  readonly open: (path: string) => EditorView;
  readonly current: () => EditorView;
  readonly currentPath: () => string;
}

interface EditorsOptions {
  readonly tabs: HTMLElement;
  /** All files by name: on a phone most tabs are out of sight */
  readonly list: HTMLSelectElement;
  readonly panels: HTMLElement;
  readonly textOf: (path: string) => string;
  readonly onChange: (path: string, text: string) => void;
  /** What connects the editor of a program with the language server */
  readonly serverFor: (path: string) => Extension;
}

/** @param paths the first one is the program */
export function openEditors(paths: readonly string[], options: EditorsOptions): Editors {
  const { tabs, list, panels, textOf, onChange, serverFor } = options;
  const views = new Map<string, EditorView>();
  let current = paths[0]!;

  const buttons = paths.map((path, i) => {
    const tab = tabs.appendChild(document.createElement('button'));
    tab.type = 'button';
    tab.id = `tab-${i}`;
    tab.role = 'tab';
    tab.textContent = path.slice(path.lastIndexOf('/') + 1);
    tab.setAttribute('aria-controls', `file-${i}`);
    const panel = panels.appendChild(document.createElement('div'));
    panel.id = `file-${i}`;
    panel.className = 'file';
    panel.role = 'tabpanel';
    panel.setAttribute('aria-labelledby', tab.id);
    return { tab, panel, path };
  });

  const createView = (path: string, parent: HTMLElement) =>
    new EditorView({
      parent,
      state: EditorState.create({
        doc: textOf(path),
        extensions: [
          basicSetup,
          EditorView.lineWrapping,
          EditorView.contentAttributes.of({ 'aria-label': path, autocapitalize: 'off' }),
          EditorView.updateListener.of(({ docChanged, state }) => {
            if (docChanged) onChange(path, state.doc.toString());
          }),
          syntaxHighlighting(colours),
          theme,
          betweenTheBars,
          LANGUAGES[extensionOf(path)]?.() ?? [],
          extensionOf(path) === 'eligian' ? serverFor(path) : [],
        ],
      }),
    });

  function open(path: string): EditorView {
    const isOther = path !== current;
    current = path;
    for (const button of buttons) {
      const isCurrent = button.path === path;
      button.tab.setAttribute('aria-selected', String(isCurrent));
      button.tab.tabIndex = isCurrent ? 0 : -1;
      button.panel.hidden = !isCurrent;
      if (isCurrent && !views.has(path)) views.set(path, createView(path, button.panel));
    }
    if (isOther) {
      buttons.find(button => button.path === path)?.tab.scrollIntoView({ block: 'nearest' });
      // Where the page was scrolled to in the other file says nothing about this one
      const { top } = panels.getBoundingClientRect();
      if (top < heightOf('switch') + heightOf('tab-row')) panels.scrollIntoView();
    }
    return views.get(path)!;
  }

  // The tabs say which one is open: the list says only how many there are
  const count = new Option(`${paths.length} files`, '', true, true);
  count.hidden = true;
  list.append(count, ...paths.map(path => new Option(path.slice(path.lastIndexOf('/') + 1), path)));
  list.addEventListener('change', () => {
    open(list.value);
    list.value = '';
  });
  for (const [i, { tab, path }] of buttons.entries()) {
    tab.addEventListener('click', () => open(path));
    tab.addEventListener('keydown', ({ key }) => {
      const step = { ArrowRight: 1, ArrowLeft: -1 }[key];
      if (!step) return;
      const next = buttons[(i + step + buttons.length) % buttons.length]!;
      open(next.path);
      next.tab.focus();
    });
  }
  open(current);
  return { open, current: () => views.get(current)!, currentPath: () => current };
}
