/**
 * The host module of the race: small controllers for what the language has no words for.
 */
import type { IController, IEngineServices, IEventbus } from 'eligius';

interface IElementData {
  selectedElement: JQuery;
}

/** The parts that attach registers and detach undoes */
abstract class Part implements IController<IElementData> {
  abstract name: string;
  protected element!: HTMLElement;
  private undo: (() => void)[] = [];

  init({ selectedElement }: IElementData): void {
    this.element = selectedElement[0];
  }

  abstract attach(eventbus: IEventbus, services: IEngineServices): void;

  detach(): void {
    for (const undo of this.undo.splice(0)) undo();
  }

  protected later(undo: () => void): void {
    this.undo.push(undo);
  }

  protected listen(target: Element, type: string, handler: (event: Event) => void): void {
    target.addEventListener(type, handler);
    this.later(() => target.removeEventListener(type, handler));
  }
}

/**
 * Lets the timeline write CSS variables: `animateParameter("race", "hare", 0, 232)` sets
 * `--hare` on the element in every frame, and race.css turns it into the picture.
 */
class CssParameters extends Part {
  name = 'CssParameters';

  attach(_eventbus: IEventbus, services: IEngineServices): void {
    const { style } = this.element;
    this.later(
      services.getParameterRegistry().register('race', {
        setParameter: (name, value) => style.setProperty(`--${name}`, String(value)),
      })
    );
  }
}

/** Shows on a button whether the story plays; the click itself is in the program */
class PlayState extends Part {
  name = 'PlayState';

  attach(eventbus: IEventbus): void {
    const show = (playing: boolean) => {
      this.element.classList.toggle('playing', playing);
      this.element.setAttribute('aria-label', playing ? 'Pause' : 'Play');
    };
    this.later(eventbus.on('timeline-play', () => show(true)));
    for (const event of ['timeline-pause', 'timeline-stop', 'timeline-complete'] as const) {
      this.later(eventbus.on(event, () => show(false)));
    }
    // The space key plays and pauses already: no click on the focused button on top of it
    this.listen(this.element, 'keyup', event => {
      if ((event as KeyboardEvent).key === ' ') event.preventDefault();
    });
    show(false);
  }
}

/** Keys on the screen for who has no keyboard: a button presses the key in its data-key */
class ScreenKeys extends Part {
  name = 'ScreenKeys';

  attach(): void {
    for (const button of this.element.querySelectorAll<HTMLElement>('[data-key]')) {
      this.listen(button, 'click', () => {
        const [key, keyCode] = [button.dataset.key, Number(button.dataset.code)];
        for (const type of ['keydown', 'keyup']) {
          document.dispatchEvent(new KeyboardEvent(type, { key, keyCode, bubbles: true }));
        }
      });
    }
  }
}

/** Writes the position under the picture: "13.0 s" */
class Clock extends Part {
  name = 'Clock';

  attach(eventbus: IEventbus): void {
    const show = (position: number) => {
      this.element.textContent = `${position.toFixed(1)} s`;
    };
    this.later(eventbus.on('timeline-time', show));
    show(0);
  }
}

export const controllers = { CssParameters, PlayState, ScreenKeys, Clock };
