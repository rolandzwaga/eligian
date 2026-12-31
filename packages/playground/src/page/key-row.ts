/** The row above the keyboard of a phone, with the characters that are far away on it */
import { insertBracket } from '@codemirror/autocomplete';
import type { EditorView } from '@codemirror/view';

const KEYS = ['"', '(', ')', '[', ']', '{', '}', '#', '@', '..', ':', '/'];

function insert(view: EditorView, text: string): void {
  // As typed: with its closing bracket, and with suggestions after it
  const transaction =
    insertBracket(view.state, text) ??
    view.state.update(view.state.replaceSelection(text), {
      userEvent: 'input.type',
      scrollIntoView: true,
    });
  view.dispatch(transaction);
}

/** @param row is above the keyboard as long as an editor has the focus (website/play.css) */
export function openKeyRow(row: HTMLElement, current: () => EditorView): void {
  for (const key of KEYS) {
    const button = row.appendChild(document.createElement('button'));
    button.type = 'button';
    button.textContent = key;
    // Without this the editor loses the focus, and the keyboard goes away
    button.addEventListener('pointerdown', event => event.preventDefault());
    button.addEventListener('click', () => insert(current(), key));
  }
  const viewport = window.visualViewport;
  if (!viewport) return;
  // Safari puts the keyboard over the page, without a word to the style sheets
  const place = () => {
    const covered = Math.max(0, innerHeight - viewport.height - viewport.offsetTop);
    row.style.setProperty('--covered', `${covered}px`);
  };
  viewport.addEventListener('resize', place);
  viewport.addEventListener('scroll', place);
  place();
}
