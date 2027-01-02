/**
 * The browser environment `eligian smoke` runs presentations in: one jsdom
 * window for the whole process, installed as the global `window` / `document`
 * before Eligius is imported (jQuery binds to the window it finds when it is
 * first loaded, so the window is created once and each file gets a fresh
 * body).
 */
import { readFile } from 'node:fs/promises';
import * as nodeModule from 'node:module';
import * as path from 'node:path';
import { pathToFileURL } from 'node:url';
import type { JSDOM } from 'jsdom';
import { installCanvasContexts } from './canvas-contexts.js';

type Eligius = typeof import('eligius');

let dom: Promise<JSDOM> | undefined;
let eligius: Promise<Eligius> | undefined;

/** Messages jsdom reports (scripts it cannot run, APIs it does not implement). */
export const jsdomMessages: string[] = [];

/** The shared window, created (and made global) on first use; jsdom is imported then. */
export async function smokeWindow(): Promise<Window & typeof globalThis> {
  dom ??= import('jsdom').then(({ JSDOM, VirtualConsole }) => {
    const virtualConsole = new VirtualConsole();
    virtualConsole.on('jsdomError', error => jsdomMessages.push(error.message));
    const created = new JSDOM('<!DOCTYPE html><html><head></head><body></body></html>', {
      pretendToBeVisual: true,
      url: 'http://localhost/',
      virtualConsole,
    });
    const window = created.window as unknown as Window & typeof globalThis;
    stubMissingBrowserApis(window);
    adoptForeignAbortSignals(window);
    installCanvasContexts(window);
    installGlobals(window);
    return created;
  });
  return (await dom).window as unknown as Window & typeof globalThis;
}

/** Eligius, imported once the window exists. */
export async function loadEligius(): Promise<Eligius> {
  await smokeWindow();
  eligius ??= import('eligius');
  return eligius;
}

/** The directory of the program being smoked, whose `gsap` Eligius gets. */
let gsapProject: string | undefined;
let gsapHooked = false;

/**
 * Eligius imports its optional peer `gsap` from where Eligius is installed. With a global or
 * `npx` CLI that is not the presentation's project, so `gsap` is looked up from the program's
 * directory first, as the bundler does. Node before 22.15 has no `registerHooks`: the lookup then
 * stays Eligius' own.
 */
export function useProjectGsap(programDir: string | undefined): void {
  gsapProject = programDir;
  if (gsapHooked || typeof nodeModule.registerHooks !== 'function') return;
  gsapHooked = true;
  nodeModule.registerHooks({
    resolve(specifier, context, nextResolve) {
      if (specifier === 'gsap' && gsapProject !== undefined) {
        try {
          const parentURL = pathToFileURL(path.resolve(gsapProject, 'program.js')).href;
          return nextResolve(specifier, { ...context, parentURL });
        } catch {
          // Not installed there: Eligius' own lookup below
        }
      }
      return nextResolve(specifier, context);
    },
  });
}

/** Every engine starts with an empty browser storage: what an earlier one saved is not there. */
export function clearBrowserStorage(): void {
  localStorage.clear();
  sessionStorage.clear();
}

/** The directory of the program being smoked, where its relative addresses start. */
let fetchDir: string | undefined;
let fetchHooked = false;

/**
 * `loadJson("./data.json")` fetches a file that the bundle carries next to the page. A smoke run
 * has no server, so a relative address is read from the program's directory; a file that is not
 * there answers 404, as in the browser. Every other address goes to Node's own `fetch`.
 */
export function useProjectFiles(programDir: string | undefined): void {
  fetchDir = programDir;
  if (fetchHooked) return;
  fetchHooked = true;
  const original = globalThis.fetch;
  globalThis.fetch = async (input, init) => {
    if (fetchDir === undefined || typeof input !== 'string' || !isRelativeAddress(input)) {
      return original(input, init);
    }
    try {
      const file = path.resolve(fetchDir, decodeURIComponent(input.replace(/[?#].*$/, '')));
      return new Response(await readFile(file));
    } catch {
      return new Response(null, { status: 404, statusText: 'Not Found' });
    }
  };
}

/** Not `https:`, `data:` or another scheme, and not `/`-rooted. */
const isRelativeAddress = (address: string): boolean => !/^(?:[a-z][a-z\d+.-]*:|\/)/i.test(address);

/**
 * Bring the GSAP animations that run on the wall clock to their end: the Flip morphs of a host
 * module, not the tweens and choreographies of the timeline, which Eligius keeps paused and
 * positions itself. An endless one is left alone.
 */
export async function finishFreeAnimations(): Promise<void> {
  const module = await import('gsap').catch(() => undefined);
  const gsap = module?.gsap ?? module?.default;
  if (!gsap) return;
  for (const animation of gsap.globalTimeline.getChildren(false)) {
    if (!animation.paused() && animation.repeat() >= 0) animation.progress(1);
  }
}

/**
 * End every animation of jQuery where it is. One that throws on each frame is never done, and the
 * next program would get its errors (spec 072, B2).
 */
export async function dropAnimations(): Promise<void> {
  const { default: jQuery } = await import('jquery');
  (jQuery as unknown as { timers: unknown[] }).timers.length = 0;
}

/** Take away the attributes of `<html>` and `<body>`: the page of a smoke run has none. */
export function restoreAttributes({ document }: Window): void {
  for (const element of [document.documentElement, document.body]) {
    for (const name of element.getAttributeNames()) element.removeAttribute(name);
  }
}

/** The page as it was made, for the next program: one window serves the whole process. */
export function restorePage(window: Window): void {
  restoreAttributes(window);
  window.document.head.replaceChildren();
  window.document.body.replaceChildren();
}

/**
 * Add CSS texts to the document as `<style data-eligian-smoke>` elements in `head`, so that
 * `getComputedStyle` sees them (spec 058 FR-034 item 2); returns the function that removes them.
 */
export function injectStyles(window: Window, cssTexts: readonly string[]): () => void {
  const { document } = window;
  const styles = cssTexts.map(text => {
    const style = document.createElement('style');
    style.setAttribute('data-eligian-smoke', '');
    style.textContent = text;
    document.head.appendChild(style);
    return style;
  });
  return () => {
    for (const style of styles) style.remove();
  };
}

/**
 * jsdom has no layout and plays no media, so the browser APIs that depend on
 * them are missing or only log "Not implemented". Operations such as
 * scrollToElement would fail on that alone, so they get no-op stand-ins: a
 * smoke run checks that the presentation's operations run, not what they
 * look like.
 */
export function stubMissingBrowserApis(window: Window & typeof globalThis): void {
  const noop = () => {};
  const element = window.Element.prototype as unknown as Record<string, unknown>;
  for (const method of ['scrollIntoView', 'scrollTo', 'scrollBy', 'requestFullscreen']) {
    element[method] = noop;
  }
  window.scrollTo = noop;
  window.scrollBy = noop;
  const media = window.HTMLMediaElement.prototype as unknown as Record<string, unknown>;
  media.play = () => Promise.resolve();
  media.pause = noop;
  media.load = noop;
  // What a canvas renderer waits for before it draws a picture or a text
  const image = window.HTMLImageElement.prototype as unknown as Record<string, unknown>;
  image.decode ??= () => Promise.resolve();
  if (!('fonts' in window.document)) {
    Object.defineProperty(window.document, 'fonts', { configurable: true, value: noFonts() });
  }
  window.matchMedia ??= ((query: string) => ({
    matches: false,
    media: query,
    onchange: null,
    addEventListener: noop,
    removeEventListener: noop,
    addListener: noop,
    removeListener: noop,
    dispatchEvent: () => false,
  })) as unknown as typeof window.matchMedia;
  class NoopObserver {
    observe() {}
    unobserve() {}
    disconnect() {}
    takeRecords() {
      return [];
    }
  }
  const globals = window as unknown as Record<string, unknown>;
  globals.ResizeObserver ??= NoopObserver;
  globals.IntersectionObserver ??= NoopObserver;
}

/** A `document.fonts` without fonts: every `load` is done at once and finds nothing. */
function noFonts(): object {
  const fonts = Object.assign(new Set<unknown>(), {
    status: 'loaded',
    check: () => true,
    load: () => Promise.resolve([]),
    addEventListener: () => {},
    removeEventListener: () => {},
  });
  return Object.assign(fonts, { ready: Promise.resolve(fonts) });
}

/**
 * jsdom's EventTarget rejects an AbortSignal that is not its own; Eligius creates its
 * AbortControllers from the global (Node's). Accept a foreign signal: add without it,
 * remove on abort (CanvasController's context-loss listeners, C-2).
 */
export function adoptForeignAbortSignals(window: Window & typeof globalThis): void {
  const prototype = window.EventTarget.prototype;
  const original = prototype.addEventListener;
  // Not a type guard: both kinds are typed AbortSignal, so a guard narrows a foreign one to never
  const isOwn = (signal: AbortSignal): boolean => signal instanceof window.AbortSignal;
  prototype.addEventListener = function (
    this: EventTarget,
    type: string,
    listener: EventListenerOrEventListenerObject | null,
    options?: boolean | AddEventListenerOptions
  ): void {
    const signal = typeof options === 'object' && options !== null ? options.signal : undefined;
    if (!signal || isOwn(signal)) {
      original.call(this, type, listener, options);
      return;
    }
    if (signal.aborted) return;
    const { signal: _foreign, ...rest } = options as AddEventListenerOptions;
    original.call(this, type, listener, rest);
    signal.addEventListener('abort', () => this.removeEventListener(type, listener, rest), {
      once: true,
    });
  };
}

/**
 * Make the window's globals (window, document, the DOM classes,
 * requestAnimationFrame, …) global, except those Node already has.
 */
function installGlobals(window: Window & typeof globalThis): void {
  const target = globalThis as Record<string, unknown>;
  const source = window as unknown as Record<string, unknown>;
  for (const key of ['window', 'document', 'self', 'navigator', 'location', 'history']) {
    if (key === 'navigator' && 'navigator' in target) {
      // Node 21+ has a read-only navigator; jQuery and Eligius only read the window's
      continue;
    }
    target[key] = key === 'window' || key === 'self' ? window : source[key];
  }
  for (const key of Object.getOwnPropertyNames(window)) {
    if (key in target || key.startsWith('_')) continue;
    const value = source[key];
    // Constructors (HTMLElement, MutationObserver, KeyboardEvent, …) and functions
    // (requestAnimationFrame, getComputedStyle, …), bound where they need the window
    if (typeof value === 'function') {
      target[key] = /^[A-Z]/.test(key)
        ? value
        : (value as (...args: never) => unknown).bind(window);
    }
  }
  // The storage of the window, for saveToStorage and the like. Not Node's own, which writes a file
  for (const key of ['localStorage', 'sessionStorage']) {
    Object.defineProperty(target, key, { configurable: true, get: () => source[key] });
  }
  // jsdom stamps animation frames with the window's clock, while Eligius' raf position source
  // (a started engine: scenarios, FR-034) compares them with the global `performance.now()`,
  // Node's, whose origin differs: frames get the global clock's time
  target.requestAnimationFrame = (callback: FrameRequestCallback) =>
    window.requestAnimationFrame(() => callback(performance.now()));
}
