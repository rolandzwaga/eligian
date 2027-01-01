/** What is open: the program that the playground starts with, or an example of the website */
import { readLink } from './link.js';
import layoutHtml from './starter/layout.html';
import mainEligian from './starter/main.eligian';
import stylesCss from './starter/styles.css';

/** website/play.mjs writes them for the examples */
export interface Project {
  readonly name: string;
  /** The path of the program; the others are relative to the same root */
  readonly program: string;
  /** The path of a second program that plays beside it, and hears its messages */
  readonly second?: string;
  /** Other programs, which are not here, use its stylesheets too: a class may be for them */
  readonly isPart?: boolean;
  /** Path → text */
  readonly files: Readonly<Record<string, string>>;
  /** The paths of the pictures, sound and films */
  readonly media: readonly string[];
}

const STARTER: Project = {
  name: 'Playground',
  program: 'main.eligian',
  files: { 'main.eligian': mainEligian, 'layout.html': layoutHtml, 'styles.css': stylesCss },
  media: [],
};

export interface OpenProject extends Project {
  /** Its name in the storage of this browser */
  readonly key: string;
  /** Set when it came with a link that is somebody's work, or that is not complete */
  readonly from?: 'link' | 'broken link';
  /** The files as they were, without the changes that this browser kept */
  readonly original: Project['files'];
  /** Keeps what changed for the next visit */
  readonly save: (files: Project['files']) => void;
}

/** Private windows and full disks have no storage: then nothing is kept */
export function attempt<T>(use: () => T): T | undefined {
  try {
    return use();
  } catch {
    return undefined;
  }
}

/** A short name for a link, for its changes in the storage */
const hashOf = (text: string) =>
  [...text].reduce((hash, c) => (Math.imul(hash, 31) + c.charCodeAt(0)) | 0, 0).toString(36);

async function find(
  { search, hash }: Pick<Location, 'search' | 'hash'>,
  folder: string
): Promise<Pick<OpenProject, 'from'> & { readonly project: Project; readonly id: string }> {
  const link = hash.slice(1);
  if (link) {
    const project = await readLink(link);
    if (project) return { project, id: `#${hashOf(link)}`, from: 'link' };
  }
  const from = link ? 'broken link' : undefined;
  const example = new URLSearchParams(search).get('example');
  if (example && /^[\w-]+$/.test(example)) {
    const response = await fetch(`${folder}${example}.json`).catch(() => undefined);
    if (response?.ok) return { project: await response.json(), id: example, from };
  }
  return { project: STARTER, id: '', from };
}

/** @param folder the address of the folder with the examples */
export async function openProject(
  address: Pick<Location, 'search' | 'hash'>,
  folder: string
): Promise<OpenProject> {
  const { project, id, from } = await find(address, folder);
  const key = `eligian-playground:${id}`;
  const kept: unknown = attempt(() => JSON.parse(localStorage.getItem(key) ?? '{}'));
  const changes = Object.entries((kept ?? {}) as Record<string, string>).filter(
    ([path, text]) => typeof text === 'string' && path in project.files
  );
  return {
    ...project,
    key,
    from,
    original: project.files,
    files: { ...project.files, ...Object.fromEntries(changes) },
    save: files => {
      const changed = Object.entries(files).filter(([path, text]) => text !== project.files[path]);
      attempt(() =>
        changed.length === 0
          ? localStorage.removeItem(key)
          : localStorage.setItem(key, JSON.stringify(Object.fromEntries(changed)))
      );
    },
  };
}
