/**
 * The handle of the tour's progress bar (examples/eligian-tour, host.js `Scrubber`): a drag pauses
 * the chapter, asks the engine for one seek at a time (the newest position waits while the engine
 * works), and plays on afterwards unless the chapter was paused before.
 */
import * as path from 'node:path';
import { pathToFileURL } from 'node:url';
import { JSDOM } from 'jsdom';
import { beforeEach, describe, expect, it } from 'vitest';

const HOST = path.resolve(import.meta.dirname, '../../../../examples/eligian-tour/host.js');

type Handler = (...args: unknown[]) => void;

/** The part of the eventbus the controller uses, with a chapter of 100 seconds */
class Bus {
  sent: string[] = [];
  private readonly handlers = new Map<string, Handler[]>();

  on(event: string, handler: Handler) {
    this.handlers.set(event, [...(this.handlers.get(event) ?? []), handler]);
    return () => {
      const left = (this.handlers.get(event) ?? []).filter(other => other !== handler);
      this.handlers.set(event, left);
    };
  }
  broadcast(event: string, args: unknown[]) {
    this.sent.push([event.replace(/^timeline-|-request$/g, ''), ...args].join(' '));
  }
  request(event: string) {
    return event === 'timeline-duration-request' ? 100 : undefined;
  }
  emit(event: string, ...args: unknown[]) {
    for (const handler of this.handlers.get(event) ?? []) handler(...args);
  }
  get listeners() {
    return [...this.handlers.values()].flat().length;
  }
}

describe('the handle of the progress bar', () => {
  let bus: Bus;
  let element: HTMLElement;
  let window: JSDOM['window'];
  let controller: {
    init(data: unknown): void;
    attach(bus: Bus): void;
    detach(): void;
  };

  const pointer = (type: string, clientX: number) =>
    element.dispatchEvent(new window.MouseEvent(type, { clientX, button: 0, cancelable: true }));
  const key = (name: string) => {
    const event = new window.KeyboardEvent('keydown', { key: name, cancelable: true });
    element.dispatchEvent(event);
    return event.defaultPrevented;
  };

  beforeEach(async () => {
    const { controllers } = await import(pathToFileURL(HOST).href);
    window = new JSDOM('<div id="scrubber"></div>').window;
    element = window.document.querySelector('#scrubber') as HTMLElement;
    // 10 px per second, from x = 0
    element.getBoundingClientRect = () => ({ left: 0, width: 1000 }) as DOMRect;
    element.setPointerCapture = () => {};
    bus = new Bus();
    controller = new controllers.Scrubber();
    controller.init({ selectedElement: [element] });
    controller.attach(bus);
    bus.emit('timeline-time', 20);
  });

  it('follows the chapter', () => {
    expect(element.getAttribute('aria-valuemax')).toBe('100');
    expect(element.getAttribute('aria-valuenow')).toBe('20');
  });

  it('pauses, seeks one at a time to the newest position, and plays on', () => {
    bus.emit('timeline-play');
    pointer('pointerdown', 205);
    expect(bus.sent).toEqual(['pause']); // grabbed at its edge, it stays where it is
    pointer('pointermove', 305);
    pointer('pointermove', 405);
    pointer('pointermove', 505);
    expect(bus.sent).toEqual(['pause', 'seek 30']);
    bus.emit('timeline-time', 30);
    bus.emit('timeline-seeked');
    expect(bus.sent).toEqual(['pause', 'seek 30', 'seek 50']);
    pointer('pointerup', 505);
    expect(bus.sent[bus.sent.length - 1]).toBe('play');
    pointer('pointermove', 700);
    expect(bus.sent).toHaveLength(4);
  });

  it('jumps to a click on the bar, and leaves a paused chapter paused', () => {
    bus.emit('timeline-play');
    bus.emit('timeline-pause');
    pointer('pointerdown', 600);
    pointer('pointerup', 600);
    expect(bus.sent).toEqual(['pause', 'seek 60']);
  });

  it('stays within the chapter, and does not start it again at its end', () => {
    bus.emit('timeline-play');
    pointer('pointerdown', 200);
    pointer('pointermove', 1200);
    pointer('pointerup', 1200);
    expect(bus.sent).toEqual(['pause', 'seek 100']);
  });

  it('takes the arrow keys, and leaves every other key to the chapter', () => {
    expect(key('ArrowRight')).toBe(true);
    expect(bus.sent).toEqual(['seek 22']);
    expect(key('r')).toBe(false);
    expect(key(' ')).toBe(false);
  });

  it('lets go of everything on detach', () => {
    controller.detach();
    expect(bus.listeners).toBe(0);
    pointer('pointerdown', 600);
    expect(bus.sent).toEqual([]);
  });
});
