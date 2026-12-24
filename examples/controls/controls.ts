/**
 * The controllers of the shared controls (controls.eligian).
 */
import type { IController, IEventbus } from 'eligius';

interface IElementData {
  selectedElement: JQuery;
}

/** Shows on the button whether the story plays; the click itself is in the library */
export class PlayButton implements IController<IElementData> {
  name = 'PlayButton';
  private button!: HTMLElement;
  private undo: (() => void)[] = [];

  init({ selectedElement }: IElementData): void {
    this.button = selectedElement[0];
  }

  attach(eventbus: IEventbus): void {
    const show = (playing: boolean) => {
      this.button.classList.toggle('playing', playing);
      this.button.setAttribute('aria-label', playing ? 'Pause' : 'Play');
    };
    this.undo.push(eventbus.on('timeline-play', () => show(true)));
    for (const event of ['timeline-pause', 'timeline-stop', 'timeline-complete'] as const) {
      this.undo.push(eventbus.on(event, () => show(false)));
    }
    // The space key plays and pauses already: no click on the focused button on top of it
    const space = (event: KeyboardEvent) => {
      if (event.key === ' ') event.preventDefault();
    };
    this.button.addEventListener('keyup', space);
    this.undo.push(() => this.button.removeEventListener('keyup', space));
    show(false);
  }

  detach(): void {
    for (const undo of this.undo.splice(0)) undo();
  }
}

/**
 * A slider (`<input type="range">`) with a handle to drag through the timeline. The browser brings
 * the handle, the dragging, the touch screen and the keys.
 *
 * Eligius' own ProgressbarController shows the position too, and jumps to a click.
 */
export class Scrubber implements IController<IElementData> {
  name = 'Scrubber';
  private slider!: HTMLInputElement;
  private undo: (() => void)[] = [];

  init({ selectedElement }: IElementData): void {
    this.slider = selectedElement[0] as HTMLInputElement;
  }

  attach(eventbus: IEventbus): void {
    const { slider } = this;
    let playing = false;
    let held = false;
    let goesOn = false;

    const show = (position: number) => {
      const duration = eventbus.request<number>('timeline-duration-request') ?? 0;
      slider.max = String(duration);
      slider.value = String(position);
      slider.style.setProperty('--at', String(duration > 0 ? position / duration : 0));
      slider.setAttribute('aria-valuetext', `${position.toFixed(1)} seconds`);
    };
    const seek = (position: number) => {
      show(position);
      eventbus.broadcast('timeline-seek-request', [position]);
    };

    this.undo.push(
      eventbus.on('timeline-play', () => {
        playing = true;
      }),
      ...(['timeline-pause', 'timeline-stop', 'timeline-complete'] as const).map(event =>
        eventbus.on(event, () => {
          playing = false;
        })
      ),
      eventbus.on('timeline-time', position => {
        if (!held) show(position);
      })
    );

    // The story waits while you hold the handle, and goes on when you let go
    this.listen(slider, 'pointerdown', () => {
      held = true;
      goesOn = playing;
      if (playing) eventbus.broadcast('timeline-pause-request', []);
    });
    for (const event of ['pointerup', 'pointercancel']) {
      this.listen(window, event, () => {
        if (held && goesOn) eventbus.broadcast('timeline-play-request', []);
        held = false;
      });
    }
    this.listen(slider, 'input', () => seek(Number(slider.value)));

    // An arrow key goes one second, not one step of the slider
    this.listen(slider, 'keydown', event => {
      const step = { ArrowRight: 1, ArrowUp: 1, ArrowLeft: -1, ArrowDown: -1 }[
        (event as KeyboardEvent).key
      ];
      if (step === undefined) return;
      event.preventDefault();
      seek(Math.min(Number(slider.max), Math.max(0, Number(slider.value) + step)));
    });
    show(0);
  }

  detach(): void {
    for (const undo of this.undo.splice(0)) undo();
  }

  private listen(target: EventTarget, type: string, handler: (event: Event) => void): void {
    target.addEventListener(type, handler);
    this.undo.push(() => target.removeEventListener(type, handler));
  }
}

export const controllers = { PlayButton, Scrubber };
