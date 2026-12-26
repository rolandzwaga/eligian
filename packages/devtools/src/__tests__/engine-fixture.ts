/** A page with the agent and real Eligius engines, driven by hand instead of by a clock. */
import {
  EligiusResourceImporter,
  EngineFactory,
  type IEngineConfiguration,
  type IEngineFactoryResult,
} from 'eligius';
import { Agent } from '../agent/agent.js';
import type { InspectedPage } from '../panel/connection.js';

type HookWindow = Window & { __ELIGIUS_DEVTOOLS_HOOK__?: unknown };

const operation = (id: string, systemName: string, operationData: object = {}) => ({
  id,
  systemName,
  operationData,
});

export function createConfiguration(container = '#root'): IEngineConfiguration {
  const timeline = (uri: string, duration: number, timelineActions: object[]) => ({
    id: uri,
    uri,
    type: 'animation',
    duration,
    loop: false,
    selector: `${container} .stage`,
    timelineActions,
  });
  return {
    id: 'fixture',
    engine: { systemName: 'EligiusEngine' },
    containerSelector: container,
    language: 'en-US',
    layoutTemplate: '<div class="stage"></div>',
    availableLanguages: [{ id: 'en', languageCode: 'en-US', label: 'English' }],
    initActions: [],
    actions: [],
    eventActions: [],
    timelines: [
      timeline('intro', 10, [
        {
          id: 'title',
          name: 'show title',
          duration: { start: 0, end: 4 },
          startOperations: [
            operation('o1', 'selectElement', { selector: '.stage' }),
            operation('o2', 'addClass', { className: 'title' }),
          ],
          endOperations: [
            operation('o3', 'selectElement', { selector: '.stage' }),
            operation('o4', 'removeClass', { className: 'title' }),
          ],
        },
        {
          id: 'open',
          name: 'backdrop',
          duration: { start: 2 },
          startOperations: [
            operation('o5', 'broadcastEvent', { eventName: 'backdrop', eventArgs: [7] }),
          ],
          endOperations: [],
        },
      ]),
      timeline('outro', 5, []),
    ],
    routes: [
      { id: 'r1', name: 'start', timelineUri: 'intro', position: 0 },
      { id: 'r2', name: 'middle', timelineUri: 'intro', position: 6 },
      { id: 'r3', name: 'end', timelineUri: 'outro', position: 0 },
    ],
    timelineProviderSettings: {
      animation: {
        positionSource: { systemName: 'RafPositionSource' },
        container: { systemName: 'DomContainerProvider', selector: `${container} .stage` },
      },
    },
  } as unknown as IEngineConfiguration;
}

/**
 * The first action loses its selected element: it clears the operation data and then calls
 * `highlight`, whose `addClass` fails. When it does not clear them, the call works.
 */
export function createLosingConfiguration(clears = true): IEngineConfiguration {
  const configuration = createConfiguration();
  return {
    ...configuration,
    actions: [
      {
        id: 'highlight-id',
        name: 'highlight',
        startOperations: [operation('h1', 'addClass', { className: 'title' })],
        endOperations: [],
      },
    ],
    timelines: [
      {
        ...configuration.timelines[0],
        timelineActions: [
          {
            id: 'title',
            name: 'show title',
            duration: { start: 0, end: 4 },
            startOperations: [
              operation('o1', 'selectElement', { selector: '.stage' }),
              operation('o2', clears ? 'clearOperationData' : 'getTextContent'),
              operation('o3', 'requestAction', { systemName: 'highlight' }),
              operation('o4', 'startAction'),
            ],
            endOperations: [],
          },
        ],
      },
    ],
    routes: [],
  } as unknown as IEngineConfiguration;
}

/**
 * A timeline that is not the same after a jump: `lit` is given to `#card` from 2 s to 4 s and never
 * taken away, and `#card` is hidden from 6 s on by an operation without an end.
 */
export function createLeakyConfiguration(): IEngineConfiguration {
  const configuration = createConfiguration();
  const action = (id: string, start: number, end: number, name: string, data: object) => ({
    id,
    name: id,
    duration: { start, end },
    startOperations: [
      operation(`${id}1`, 'selectElement', { selector: '#card' }),
      operation(`${id}2`, name, data),
    ],
    endOperations: [],
  });
  return {
    ...configuration,
    layoutTemplate: '<div class="stage"><div id="card"><p id="inner">Hello</p></div></div>',
    timelines: [
      {
        ...configuration.timelines[0],
        timelineActions: [
          action('light', 2, 4, 'addClass', { className: 'lit' }),
          action('hide', 6, 8, 'setStyle', { properties: { display: 'none' } }),
        ],
      },
    ],
    routes: [{ id: 'r1', name: 'late', timelineUri: 'intro', position: 5 }],
  } as unknown as IEngineConfiguration;
}

/** The answer of `eligian dev` for {@link createLosingConfiguration}. */
export const SOURCES = JSON.stringify({
  version: 1,
  files: ['F:\\my shows\\main.eligian', '/home/me/lib.eligian'],
  actions: {
    title: { at: [0, 3, 3], start: [[0, 4, 5], [0, 5, 5], [0, 6, 5], null], end: [] },
    'highlight-id': { at: [1, 1, 1], start: [[1, 2, 3]], end: [] },
  },
  marks: [{ name: 'halfway', timeline: 'intro', position: 5, at: [0, 9, 3] }],
});

/** Makes the page one of `eligian dev`. */
export function serveSources(text: string): void {
  const script = document.createElement('script');
  script.type = 'text/plain';
  script.setAttribute('data-build-id', 'build 1');
  script.setAttribute('src', '/__eligian/client.js');
  document.body.append(script);
  window.fetch = async () => new Response(text);
}

export class TestPage implements InspectedPage {
  private readonly results: IEngineFactoryResult[] = [];
  reloads = 0;
  /** What the page itself does when it loads */
  onLoad: () => unknown = () => {};
  reachable = true;

  /** A new page load: another agent, no engines */
  load(withAgent = true): void {
    (window as HookWindow).__ELIGIUS_DEVTOOLS_HOOK__ = withAgent ? new Agent(window) : undefined;
  }

  async addEngine(
    container = '#root',
    configuration = createConfiguration(container)
  ): Promise<IEngineFactoryResult> {
    const root = document.createElement('div');
    root.id = container.slice(1);
    document.body.append(root);
    const factory = new EngineFactory(new EligiusResourceImporter(), window);
    const result = factory.createEngine(configuration);
    this.results.push(result);
    await result.engine.init();
    return result;
  }

  async evaluate(expression: string): Promise<unknown> {
    if (!this.reachable) throw new Error('The page is loading');
    // As the browser does: in the page's global scope, the value copied as JSON
    // biome-ignore lint/security/noGlobalEval: stands in for inspectedWindow.eval
    const value: unknown = globalThis.eval(expression);
    return value === undefined ? undefined : JSON.parse(JSON.stringify(value));
  }

  async reloadWithAgent(): Promise<void> {
    this.reloads++;
    this.load();
    await this.onLoad();
  }

  lastEngine() {
    return this.results[this.results.length - 1]?.engine;
  }

  /** Another page load leaves nothing of the last one */
  async clear(): Promise<void> {
    for (const result of this.results.splice(0)) await result.destroy();
    document.body.innerHTML = '';
  }

  async close(): Promise<void> {
    await this.clear();
    delete (window as HookWindow).__ELIGIUS_DEVTOOLS_HOOK__;
    sessionStorage.clear();
  }
}

export const settle = () => new Promise(resolve => setTimeout(resolve, 20));
