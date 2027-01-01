/** Opens a built page in jsdom and runs its bundle there, with exactly one engine. */
import { JSDOM, VirtualConsole } from 'jsdom';
import { stubMissingBrowserApis } from '../smoke/dom-environment.js';

interface Destroyable {
  destroy(): Promise<unknown>;
}

export interface OpenPage {
  readonly window: Window & typeof globalThis;
  /** What the page wrote with `console.error`, and what it threw */
  readonly errors: string[];
  readonly warnings: string[];
  /** Runs a script in the page; the scripts of its HTML do not run. */
  run(script: string): void;
  /** Runs a bundle and gives the page its DOMContentLoaded. */
  start<TEngine extends Destroyable>(bundle: string): { readonly ready: Promise<TEngine> };
  /** Destroys the engine, and closes the window. */
  close(): Promise<void>;
}

export async function openPage(html: string, url = 'http://localhost/'): Promise<OpenPage> {
  const errors: string[] = [];
  const warnings: string[] = [];
  const virtualConsole = new VirtualConsole();
  const keep =
    (texts: string[]) =>
    (...args: unknown[]) =>
      void texts.push(args.map(String).join(' '));
  virtualConsole.on('error', keep(errors));
  virtualConsole.on('warn', keep(warnings));
  virtualConsole.on('jsdomError', error => errors.push(error.message));
  const dom = new JSDOM(html, {
    runScripts: 'outside-only',
    pretendToBeVisual: true,
    url,
    virtualConsole,
  });
  const window = dom.window as unknown as Window & typeof globalThis;
  // The page's own DOMContentLoaded comes after the state 'interactive', in which a new window
  // already is. With a bundle that runs before it, `start` would start a second engine
  if (window.document.readyState !== 'complete') {
    await new Promise(resolve => window.addEventListener('load', resolve, { once: true }));
  }
  stubMissingBrowserApis(window);
  let engine: Destroyable | undefined;
  return {
    window,
    errors,
    warnings,
    run: script => void dom.window.eval(script),
    start: <TEngine extends Destroyable>(bundle: string) => {
      dom.window.eval(bundle);
      window.document.dispatchEvent(new window.Event('DOMContentLoaded'));
      const { ready } = (
        window as unknown as { EligiusBundled: { readonly ready: Promise<TEngine> } }
      ).EligiusBundled;
      ready.then(
        started => (engine = started),
        () => {}
      );
      return { ready };
    },
    close: async () => {
      await engine?.destroy();
      window.close();
    },
  };
}
