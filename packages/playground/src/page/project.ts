/** What is open: the program that the playground starts with, or an example of the website */
import layoutHtml from './starter/layout.html';
import mainEligian from './starter/main.eligian';
import stylesCss from './starter/styles.css';

/** website/play.mjs writes them for the examples */
export interface Project {
  readonly name: string;
  /** The path of the program; the others are relative to the same root */
  readonly program: string;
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
  /** The files as they were, without the changes that this browser kept */
  readonly original: Project['files'];
  /** Keeps what changed for the next visit */
  readonly save: (files: Project['files']) => void;
}

/** Private windows and full disks have no storage: then nothing is kept */
function attempt<T>(use: () => T): T | undefined {
  try {
    return use();
  } catch {
    return undefined;
  }
}

/** @param folder the address of the folder with the examples */
export async function openProject(example: string | null, folder: string): Promise<OpenProject> {
  const response =
    example && /^[\w-]+$/.test(example)
      ? await fetch(`${folder}${example}.json`).catch(() => undefined)
      : undefined;
  const project: Project = response?.ok ? await response.json() : STARTER;
  const key = `eligian-playground:${response?.ok ? example : ''}`;
  const kept: unknown = attempt(() => JSON.parse(localStorage.getItem(key) ?? '{}'));
  const changes = Object.entries((kept ?? {}) as Record<string, string>).filter(
    ([path, text]) => typeof text === 'string' && path in project.files
  );
  return {
    ...project,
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
