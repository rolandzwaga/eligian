/** Links from an action or operation to its line in the editor. */
import { signal } from '@preact/signals';
import type { SourceIndex, SourcePlace } from '../protocol.js';
import type { Session } from './session.js';

/** VS Code and the editors made from it, by the scheme of their links */
export const EDITORS: Readonly<Record<string, string>> = {
  vscode: 'VS Code',
  'vscode-insiders': 'VS Code Insiders',
  vscodium: 'VSCodium',
  cursor: 'Cursor',
  windsurf: 'Windsurf',
};

const EDITOR_KEY = 'eligius-devtools-editor';

function savedEditor(): string {
  try {
    const saved = localStorage.getItem(EDITOR_KEY);
    return saved !== null && Object.hasOwn(EDITORS, saved) ? saved : 'vscode';
  } catch {
    return 'vscode';
  }
}

export const editor = signal(savedEditor());

export function chooseEditor(scheme: string): void {
  editor.value = scheme;
  try {
    localStorage.setItem(EDITOR_KEY, scheme);
  } catch {
    // Not remembered, but it works until the panel closes
  }
}

/**
 * The link that opens a file in the editor. The page tells the path, so only an absolute one on
 * this computer counts: opening `\\server\share` would make Windows log on to that server.
 */
export function editorLink(
  scheme: string,
  file: string,
  line: number,
  column: number
): string | undefined {
  const path = file.replaceAll('\\', '/');
  const local = /^[A-Za-z]:\/(?!\/)/.test(path)
    ? `/${path}`
    : /^\/(?!\/)/.test(path)
      ? path
      : undefined;
  if (local === undefined) return undefined;
  // A browser takes `.` and `..` out of a link, and `/.//server/share` is then `//server/share`
  const parts = local.split('/').slice(1);
  if (parts.some(part => part === '' || part === '.' || part === '..')) return undefined;
  const encoded = local
    .split('/')
    .map((part, index) =>
      index === 1 && /^[A-Za-z]:$/.test(part) ? part : encodeURIComponent(part)
    )
    .join('/');
  return `${scheme}://file${encoded}:${line}:${column}`;
}

/** The place of an operation; the action's when the compiler added the operation. */
export function placeOf(
  sources: SourceIndex | null,
  actionId: string,
  phase: 'start' | 'end' = 'start',
  index?: number
): SourcePlace | null {
  if (!sources || !Object.hasOwn(sources.actions, actionId)) return null;
  const action = sources.actions[actionId];
  return (index === undefined ? null : action[phase][index]) ?? action.at;
}

export function EditorChoice() {
  return (
    <label>
      Links open{' '}
      <select value={editor.value} onChange={event => chooseEditor(event.currentTarget.value)}>
        {Object.entries(EDITORS).map(([scheme, name]) => (
          <option key={scheme} value={scheme}>
            {name}
          </option>
        ))}
      </select>
    </label>
  );
}

interface LinkProps {
  readonly session: Pick<Session, 'sources'>;
  readonly place: SourcePlace | null;
}

export function SourceLink({ session, place }: LinkProps) {
  if (!place) return null;
  const [fileIndex, line, column] = place;
  const file = session.sources.value?.files[fileIndex];
  if (file === undefined) return null;
  const name = `${file.split(/[\\/]/).pop()}:${line}`;
  const title = `${file}:${line}:${column}`;
  const href = editorLink(editor.value, file, line, column);
  if (!href) return <span title={title}>{name}</span>;
  return (
    <a class="source" href={href} target="_blank" rel="noreferrer" title={`Open ${title}`}>
      {name}
    </a>
  );
}
