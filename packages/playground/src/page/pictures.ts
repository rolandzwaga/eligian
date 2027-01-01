/**
 * Your own pictures: made small enough, kept in this browser, and listed in a dialog that puts their
 * address in the code. They stay out of a link, which would get far too long.
 */
import type { EditorView } from '@codemirror/view';
import { extensionOf } from './editors.js';
import { attempt } from './project.js';

export type Pictures = Readonly<Record<string, Uint8Array<ArrayBuffer>>>;

// ---- Kept for the next visit ----

const STORE = 'pictures';

/**
 * Whether a project has pictures. Chrome can lock a database for good when a page is left that asked
 * for it for the first time, so the database is not touched before there is a picture.
 */
const markOf = (key: string) => `${key}#pictures`;

const done = <T>(request: IDBRequest<T>): Promise<T> =>
  new Promise((resolve, reject) => {
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  });

/** A browser whose database is broken can say nothing at all: the playground opens without it */
const MOST_WAIT_MS = 3000;

const atMost = <T>(answer: Promise<T>): Promise<T | undefined> =>
  Promise.race([
    answer,
    new Promise<undefined>(giveUp => setTimeout(giveUp, MOST_WAIT_MS, undefined)),
  ]);

async function fromStore<T>(use: (store: IDBObjectStore) => IDBRequest<T>): Promise<T | undefined> {
  // A private window can have no database: then they are there until the page closes
  try {
    const opening = indexedDB.open('eligian-playground', 1);
    opening.onupgradeneeded = () => opening.result.createObjectStore(STORE);
    const database = await done(opening);
    try {
      return await done(use(database.transaction(STORE, 'readwrite').objectStore(STORE)));
    } finally {
      database.close();
    }
  } catch {
    return undefined;
  }
}

/**
 * @param key of the project
 * @returns the pictures, and `late`: those of a database that takes longer than the page can wait
 */
export async function keptPictures(
  key: string
): Promise<{ readonly pictures: Pictures; readonly late?: Promise<Pictures> }> {
  if (!attempt(() => localStorage.getItem(markOf(key)))) return { pictures: {} };
  const answer = fromStore(store => store.get(key) as IDBRequest<Pictures | undefined>).then(
    pictures => pictures ?? {}
  );
  const pictures = await atMost(answer);
  return pictures ? { pictures } : { pictures: {}, late: answer };
}

export async function keepPictures(key: string, pictures: Pictures): Promise<void> {
  const mark = markOf(key);
  if (Object.keys(pictures).length > 0) {
    attempt(() => localStorage.setItem(mark, 'yes'));
    await atMost(fromStore(store => store.put(pictures, key)));
  } else if (attempt(() => localStorage.getItem(mark))) {
    await atMost(fromStore(store => store.delete(key)));
    attempt(() => localStorage.removeItem(mark));
  }
}

// ---- Made small enough ----

const MOST_BYTES = 1_500_000;
/** The longest side: a photo of a phone has 4000 and more */
const MOST_PIXELS = 1600;
const AS_IT_IS: readonly string[] = ['png', 'webp', 'gif', 'svg'];

/** A file name without spaces and the like, which an address would need codes for */
function nameFor(name: string, extension: string, taken: readonly string[]): string {
  const base =
    name
      .replace(/\.[^.]*$/, '')
      .normalize('NFD')
      .replace(/[^\w-]+/g, '-')
      .replace(/^-+|-+$/g, '')
      .toLowerCase() || 'picture';
  const names = [`${base}.${extension}`];
  while (taken.includes(names.at(-1)!)) names.push(`${base}-${names.length + 1}.${extension}`);
  return names.at(-1)!;
}

async function draw(file: File, type: string): Promise<Blob> {
  const bitmap = await createImageBitmap(file).catch(() => {
    throw new Error(`${file.name} is not a picture that this browser knows`);
  });
  const scale = Math.min(1, MOST_PIXELS / Math.max(bitmap.width, bitmap.height));
  const canvas = document.createElement('canvas');
  canvas.width = Math.round(bitmap.width * scale);
  canvas.height = Math.round(bitmap.height * scale);
  canvas.getContext('2d')?.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
  bitmap.close();
  const blob = await new Promise<Blob | null>(drawn => canvas.toBlob(drawn, type, 0.85));
  if (!blob) throw new Error(`${file.name} is too large`);
  return blob;
}

/**
 * A photo is always drawn again: that also leaves out where it was taken, which a phone writes in it.
 */
export async function preparePicture(
  file: File,
  taken: readonly string[]
): Promise<{ readonly name: string; readonly bytes: Uint8Array<ArrayBuffer> }> {
  const extension = extensionOf(file.name).toLowerCase();
  const keepsItsForm = AS_IT_IS.includes(extension);
  const isSmall = file.size <= MOST_BYTES;
  const hasLayers = extension === 'png' || extension === 'webp';
  const blob =
    keepsItsForm && isSmall ? file : await draw(file, hasLayers ? 'image/png' : 'image/jpeg');
  if (blob.size > MOST_BYTES * 2) throw new Error(`${file.name} is too large`);
  const newExtension = blob === file ? extension : hasLayers ? 'png' : 'jpg';
  return {
    name: nameFor(file.name, newExtension, taken),
    bytes: new Uint8Array(await blob.arrayBuffer()),
  };
}

// ---- In the code ----

/** The address of a file from another one: `../cast/me.jpg` */
export function addressFrom(file: string, target: string): string {
  const from = file.split('/').slice(0, -1);
  const to = target.split('/');
  const same = from.findIndex((part, i) => part !== to[i]);
  const shared = same < 0 ? from.length : same;
  const up = from.slice(shared).map(() => '..');
  return [...(up.length > 0 ? up : ['.']), ...to.slice(shared)].join('/');
}

const AS_CODE: Readonly<Record<string, (address: string) => string>> = {
  html: address => `<img src="${address}" alt="">`,
  css: address => `url("${address}")`,
};

function insert(view: EditorView, file: string, picture: string): void {
  const address = addressFrom(file, picture);
  const { from } = view.state.selection.main;
  // Between quotes that are there already only the address goes
  const isInQuotes = /["']/.test(view.state.sliceDoc(Math.max(0, from - 1), from));
  const code = isInQuotes
    ? address
    : (AS_CODE[extensionOf(file)]?.(address) ?? JSON.stringify(address));
  view.dispatch(view.state.replaceSelection(code), { scrollIntoView: true });
}

// ---- The dialog ----

const element = <T extends HTMLElement>(id: string) => document.getElementById(id) as T;

interface PicturesOptions {
  /** The folder of the program */
  readonly folder: string;
  readonly pictures: Pictures;
  /** Pictures that come later */
  readonly late?: Promise<Pictures>;
  /** Paths that the project has already */
  readonly taken: readonly string[];
  readonly editor: () => { readonly view: EditorView; readonly path: string };
  readonly onChange: (pictures: Pictures) => void;
}

export function openPictures({
  folder,
  taken,
  editor,
  onChange,
  late,
  ...given
}: PicturesOptions): void {
  const dialog = element<HTMLDialogElement>('pictures');
  const list = element('picture-list');
  const file = element<HTMLInputElement>('picture-file');
  const problem = element('picture-problem');
  let { pictures } = given;
  let addresses: readonly string[] = [];

  function change(next: Pictures): void {
    pictures = next;
    show();
    onChange(pictures);
  }

  function button(text: string, name: string, act: () => void): HTMLButtonElement {
    const made = document.createElement('button');
    made.type = 'button';
    made.textContent = text;
    made.setAttribute('aria-label', `${text} ${name}`);
    made.addEventListener('click', act);
    return made;
  }

  function show(): void {
    for (const address of addresses) URL.revokeObjectURL(address);
    const shown = Object.entries(pictures).map(([path, bytes]) => {
      const name = path.slice(path.lastIndexOf('/') + 1);
      const type = extensionOf(name) === 'svg' ? 'image/svg+xml' : '';
      const image = document.createElement('img');
      image.src = URL.createObjectURL(new Blob([bytes], { type }));
      image.alt = '';
      const text = document.createElement('span');
      text.textContent = name;
      const item = document.createElement('li');
      item.append(
        image,
        text,
        button('Insert', name, () => {
          dialog.close();
          const { view, path: current } = editor();
          insert(view, current, path);
          view.focus();
        }),
        button('Remove', name, () => {
          const { [path]: _, ...others } = pictures;
          change(others);
          file.focus();
        })
      );
      return { item, address: image.src };
    });
    addresses = shown.map(({ address }) => address);
    list.replaceChildren(...shown.map(({ item }) => item));
  }

  async function add(files: readonly File[]): Promise<void> {
    problem.textContent = '';
    const next = { ...pictures };
    for (const each of files) {
      try {
        const names = [...taken, ...Object.keys(next)]
          .filter(path => path.startsWith(folder))
          .map(path => path.slice(folder.length));
        const { name, bytes } = await preparePicture(each, names);
        next[folder + name] = bytes;
      } catch (error) {
        problem.textContent = `${problem.textContent} ${(error as Error).message}.`.trim();
      }
    }
    change(next);
  }

  element('open-pictures').addEventListener('click', () => {
    problem.textContent = '';
    dialog.showModal();
  });
  file.addEventListener('change', () => {
    const chosen = [...(file.files ?? [])];
    // The same file again is a change too
    file.value = '';
    void add(chosen);
  });
  show();
  void late?.then(kept => {
    if (Object.keys(kept).length > 0) change({ ...kept, ...pictures });
  });
}
