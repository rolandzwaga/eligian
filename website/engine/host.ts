/** The host module: the machine, the controls that the examples share, and the live panel */
import type { IController, IEligiusEngine, IEngineServices, IEventbus } from 'eligius';
import { controllers as controls } from '../../examples/controls/controls';
import { MusicBox } from './machine';
import page from './page.json';

const { duration, actions } = page as unknown as {
  duration: number;
  actions: [start: number, end: number, what: string][];
};

/** What the engine of this page does right now: the last chapter shows it */
class Live implements IController<{ selectedElement: JQuery }> {
  name = 'Live';
  private host!: HTMLElement;
  private undo: (() => void)[] = [];

  init({ selectedElement }: { selectedElement: JQuery }): void {
    this.host = selectedElement[0];
  }

  attach(eventbus: IEventbus, services: IEngineServices): void {
    this.host.innerHTML = `<p class="now"><b data-at></b> of ${duration} seconds</p>
      <p><span data-frames>0</span> frames since the last tick</p>
      <ol class="chips" data-actions></ol>
      <p>On the event bus:</p>
      <ol class="log" data-bus></ol>`;
    const part = (name: string) => this.host.querySelector(`[data-${name}]`) as HTMLElement;
    const [at, frames, active, bus] = ['at', 'frames', 'actions', 'bus'].map(part);
    /** Nobody looks at it in the other chapters */
    const seen = () => this.host.parentElement?.classList.contains('on') === true;
    const rows = (list: HTMLElement, texts: string[]) => {
      list.replaceChildren(
        ...texts.map(text => {
          const row = document.createElement('li');
          row.append(Object.assign(document.createElement('code'), { textContent: text }));
          return row;
        })
      );
    };
    const messages: string[] = [];
    let count = 0;
    this.undo.push(
      eventbus.registerEventlistener({
        handleEvent(name, _topic, args) {
          const last = messages[messages.length - 1];
          const text = `${name} ${args.filter(value => ['string', 'number', 'boolean'].includes(typeof value)).join(', ')}`.trim();
          // The time goes by in one row
          if (name === 'timeline-time' && last?.startsWith(name)) messages.pop();
          messages.push(text);
          messages.splice(0, messages.length - 3);
          if (seen()) rows(bus, messages);
        },
      }),
      eventbus.on('timeline-time', position => {
        count = 0;
        if (!seen()) return;
        at.textContent = position.toFixed(1);
        rows(
          active,
          actions.filter(([start, end, what]) => start <= position && position < end && what !== '#now').map(([, , what]) => what)
        );
      }),
      services.onFrame(({ cause }) => {
        if (cause === 'frame') count++;
        if (seen()) frames.textContent = String(count);
      })
    );
  }

  detach(): void {
    for (const undo of this.undo.splice(0)) undo();
    this.host.replaceChildren();
  }
}

export const renderers = { MusicBox };
export const controllers = { ...controls, Live };

/** Who asked the computer for less motion presses play first */
export function setup({ engine }: { engine: IEligiusEngine }): void {
  if (!window.matchMedia?.('(prefers-reduced-motion: reduce)').matches) return;
  const off = engine.on('start', () => {
    off();
    engine.pause();
  });
}
