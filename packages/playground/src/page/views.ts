/** On a narrow screen there is one view at a time: the code or the result (website/play.css) */
import type { Presentation } from './presentation.js';

export type View = 'code' | 'result';

/** @param main has the name of the view in `data-view`; a wide screen shows both */
export function openViews(
  main: HTMLElement,
  buttons: Readonly<Record<View, HTMLElement>>,
  { hold, resume }: Pick<Presentation, 'hold' | 'resume'>
): (view: View) => void {
  const narrow = matchMedia('(max-width: 52rem)');
  /** A presentation that nobody sees does not play on */
  const holdOrResume = () => (narrow.matches && main.dataset.view === 'code' ? hold() : resume());

  function open(view: View): void {
    const isOther = main.dataset.view !== view;
    main.dataset.view = view;
    buttons.code.setAttribute('aria-pressed', String(view === 'code'));
    buttons.result.setAttribute('aria-pressed', String(view === 'result'));
    if (isOther && narrow.matches) scrollTo(0, 0);
    holdOrResume();
  }

  buttons.code.addEventListener('click', () => open('code'));
  buttons.result.addEventListener('click', () => open('result'));
  narrow.addEventListener('change', holdOrResume);
  return open;
}
