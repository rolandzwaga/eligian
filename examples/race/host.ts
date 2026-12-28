/**
 * The host module of the keyboard version (keys.eligian): the one thing that Eligius has no
 * controller for.
 */
import type { IController } from 'eligius';

/** Keys on the screen for who has no keyboard: a button presses the key in its data-key */
class ScreenKeys implements IController<{ selectedElement: JQuery }> {
  name = 'ScreenKeys';
  private element!: HTMLElement;

  init({ selectedElement }: { selectedElement: JQuery }): void {
    this.element = selectedElement[0];
  }

  attach(): void {
    this.element.addEventListener('click', this.press);
  }

  detach(): void {
    this.element.removeEventListener('click', this.press);
  }

  private press = ({ target }: Event): void => {
    const button = (target as Element).closest<HTMLElement>('[data-key]');
    if (!button) return;
    const [key, keyCode] = [button.dataset.key, Number(button.dataset.code)];
    for (const type of ['keydown', 'keyup']) {
      document.dispatchEvent(new KeyboardEvent(type, { key, keyCode, bubbles: true }));
    }
  };
}

export const controllers = { ScreenKeys };
