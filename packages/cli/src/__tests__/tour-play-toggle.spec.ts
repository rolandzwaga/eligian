/**
 * The play / pause button in the header of the tour's chapters (examples/eligian-tour, host.js
 * `PlayToggle`): it asks the engine to toggle, and shows what the engine then does.
 */
import * as path from 'node:path';
import { pathToFileURL } from 'node:url';
import { JSDOM } from 'jsdom';
import { beforeEach, describe, expect, it } from 'vitest';

const HOST = path.resolve(import.meta.dirname, '../../../../examples/eligian-tour/host.js');

type Handler = (...args: unknown[]) => void;

/** The part of the eventbus the controller uses; a translation is its own key */
class Bus {
  sent: string[] = [];
  private readonly handlers = new Map<string, Set<Handler>>();

  on(event: string, handler: Handler) {
    const handlers = this.handlers.get(event) ?? new Set();
    this.handlers.set(event, handlers.add(handler));
    return () => handlers.delete(handler);
  }
  broadcast(event: string) {
    this.sent.push(event);
  }
  request(event: string, key: string) {
    return event === 'request-translation' ? key : undefined;
  }
  emit(event: string) {
    for (const handler of this.handlers.get(event) ?? []) handler();
  }
  get listeners() {
    return [...this.handlers.values()].reduce((count, handlers) => count + handlers.size, 0);
  }
}

describe('the play / pause button', () => {
  let bus: Bus;
  let window: JSDOM['window'];
  let buttons: HTMLElement[];
  let controller: { init(data: unknown): void; attach(bus: Bus): void; detach(): void };

  const labels = () => buttons.map(button => button.getAttribute('aria-label'));

  beforeEach(async () => {
    const { controllers } = await import(pathToFileURL(HOST).href);
    window = new JSDOM('<button></button><button></button>').window;
    buttons = [...window.document.querySelectorAll('button')];
    bus = new Bus();
    controller = new controllers.PlayToggle();
    controller.init({ selectedElement: buttons });
    controller.attach(bus);
  });

  it('asks the engine to toggle', () => {
    buttons[1].click();
    expect(bus.sent).toEqual(['timeline-play-toggle-request']);
  });

  it('shows what the engine does, on the button of every chapter', () => {
    const shown = [labels()];
    for (const event of ['play', 'pause', 'play', 'complete', 'seeked', 'play', 'seeked']) {
      bus.emit(`timeline-${event}`);
      shown.push(labels());
    }
    expect(shown).toEqual(
      ['play', 'pause', 'play', 'pause', 'again', 'play', 'pause', 'pause'].map(key => [
        `playback.${key}`,
        `playback.${key}`,
      ])
    );
  });

  it('offers to play a chapter that is entered without playing', () => {
    bus.emit('timeline-complete'); // the hub, which has no events
    bus.emit('timeline-current-timeline-change');
    expect(labels()).toEqual(['playback.play', 'playback.play']);
  });

  it('leaves the space key to the chapter, which has toggled already', () => {
    const release = (key: string) => {
      const event = new window.KeyboardEvent('keyup', { key, cancelable: true });
      buttons[0].dispatchEvent(event);
      return event.defaultPrevented;
    };
    expect(release(' ')).toBe(true);
    expect(release('Enter')).toBe(false);
  });

  it('lets go of everything on detach', () => {
    controller.detach();
    buttons[0].click();
    expect(bus.sent).toEqual([]);
    expect(bus.listeners).toBe(0);
  });
});
