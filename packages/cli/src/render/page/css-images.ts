/**
 * The images that only the CSS names (`background-image`, `mask-image`, `content`) are loaded before
 * the page needs them: the browser does not say when one is missing in a picture, and `clock.ts`
 * waits for nothing else than `<img>` elements.
 */
import type { RenderClock } from './clock.js';

type Page = Window & typeof globalThis;

const ADDRESS = /url\(\s*(?:"((?:[^"\\]|\\.)*)"|'((?:[^'\\]|\\.)*)'|([^"')\s]*))\s*\)/g;

/** The images in the text of CSS as the browser writes it; `url(#clip)` is an element of the page. */
export const imagesIn = (css: string): string[] =>
  [...css.matchAll(ADDRESS)]
    .map(([, double, single, bare]) => (double ?? single ?? bare ?? '').replace(/\\(.)/g, '$1'))
    .filter(address => address !== '' && !address.startsWith('#'));

/** What the rules say about elements; a font or another stylesheet is no image. */
function rulesOf(page: Page, rules: CSSRuleList): string[] {
  return [...rules].flatMap(rule => {
    if (rule instanceof page.CSSStyleRule || rule instanceof page.CSSKeyframesRule) {
      return [rule.cssText];
    }
    return 'cssRules' in rule ? rulesOf(page, rule.cssRules as CSSRuleList) : [];
  });
}

export function installCssImages(page: Page, clock: RenderClock): void {
  const { document } = page;
  const images = new Map<string, HTMLImageElement>();
  /** Until an image can be painted at once */
  const decoding = new Set<HTMLImageElement>();

  const load = (css: string): void => {
    for (const address of imagesIn(css)) {
      if (images.has(address)) continue;
      const image = new page.Image();
      images.set(address, image);
      decoding.add(image);
      image.src = address;
      const done = () => void decoding.delete(image);
      image.decode().then(done, done);
    }
  };

  document.addEventListener('DOMContentLoaded', () => {
    for (const sheet of document.styleSheets) {
      try {
        load(rulesOf(page, sheet.cssRules).join('\n'));
      } catch {
        // A stylesheet of another site cannot be read
      }
    }
  });
  clock.waitFor(() => {
    for (const element of document.querySelectorAll('[style*="url("]')) {
      load(element.getAttribute('style') ?? '');
    }
    return [...decoding];
  });
}
