import type { IDevtoolsEngine, IEngineConfiguration } from 'eligius';
import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';
import { Agent, installAgent } from '../agent/agent.js';
import {
  type EngineCommand,
  type PollResponse,
  parseDescription,
  parsePollResponse,
  parseSourceIndex,
} from '../protocol.js';
import {
  createConfiguration,
  createLosingConfiguration,
  SOURCES,
  serveSources,
  settle,
  TestPage,
} from './engine-fixture.js';

describe('agent', () => {
  let page: TestPage;

  beforeEach(() => {
    page = new TestPage();
    page.load();
  });

  afterEach(async () => {
    vi.useRealTimers();
    await page.close();
  });

  const agent = () => (window as any).__ELIGIUS_DEVTOOLS_HOOK__ as Agent;

  const poll = (engine: number | null = 1, after = 0, revision = 0): PollResponse => {
    const response = parsePollResponse(agent().request({ type: 'poll', engine, after, revision }));
    if (!response) throw new Error('the answer does not fit the protocol');
    return response;
  };

  const run = async (command: EngineCommand) => {
    agent().request({ type: 'command', engine: 1, command });
    await settle();
    return poll();
  };

  test('an engine that registers is listed with its state', async () => {
    expect(poll(null).engines).toEqual([]);

    await page.addEngine();

    const { engines, state } = poll();
    expect(engines).toEqual([{ id: 1, label: '#root' }]);
    expect(state).toEqual({
      timelineUri: 'intro',
      position: 0,
      duration: 10,
      playState: 'stopped',
      route: 'start',
    });
  });

  test('a destroyed engine is gone', async () => {
    const { destroy } = await page.addEngine();
    await destroy();

    expect(poll().engines).toEqual([]);
    expect(poll().state).toBeNull();
  });

  test('the description has the timelines, actions and routes', async () => {
    await page.addEngine();

    const timelines = parseDescription(agent().request({ type: 'describe', engine: 1 }));

    expect(timelines).toEqual([
      {
        uri: 'intro',
        type: 'animation',
        duration: 10,
        loop: false,
        actions: [
          {
            id: 'title',
            name: 'show title',
            summary: '.stage · addClass',
            start: 0,
            end: 4,
            startOperations: ['selectElement', 'addClass'],
            endOperations: ['selectElement', 'removeClass'],
          },
          {
            id: 'open',
            name: 'backdrop',
            summary: 'broadcastEvent',
            start: 2,
            end: null,
            startOperations: ['broadcastEvent'],
            endOperations: [],
          },
        ],
        routes: [
          { name: 'start', position: 0 },
          { name: 'middle', position: 6 },
        ],
      },
      {
        uri: 'outro',
        type: 'animation',
        duration: 5,
        loop: false,
        actions: [],
        routes: [{ name: 'end', position: 0 }],
      },
    ]);
  });

  test('the commands move the engine', async () => {
    await page.addEngine();

    expect((await run({ name: 'play' })).state?.playState).toBe('playing');
    expect((await run({ name: 'pause' })).state?.playState).toBe('paused');
    expect((await run({ name: 'seek', timelineUri: 'intro', position: 3 })).state).toMatchObject({
      position: 3,
      route: 'start',
    });
    expect((await run({ name: 'navigate', route: 'middle' })).state).toMatchObject({
      position: 6,
      route: 'middle',
    });
    expect((await run({ name: 'seek', timelineUri: 'outro', position: 1 })).state).toMatchObject({
      timelineUri: 'outro',
      position: 1,
    });
    expect((await run({ name: 'stop' })).state).toMatchObject({ position: 0 });
  });

  test('a step pauses at the next and the previous start, end or route', async () => {
    await page.addEngine();
    await run({ name: 'play' });

    const positions: Array<number | undefined> = [];
    for (const direction of [1, 1, 1, 1, -1, -1] as const) {
      const { state } = await run({ name: 'step', direction });
      expect(state?.playState).not.toBe('playing');
      positions.push(state?.position);
    }

    expect(positions).toEqual([2, 4, 6, 10, 6, 4]);
  });

  test('a command that fails is reported once per failure', async () => {
    await page.addEngine();

    const first = await run({ name: 'navigate', route: 'mydle' });
    const second = await run({ name: 'navigate', route: 'mydle' });

    expect(first.failure).toMatchObject({ count: 1 });
    expect(first.failure?.message).toContain('mydle');
    expect(second.failure?.count).toBe(2);
  });

  test('the events have their name, arguments and position, and each is sent once', async () => {
    await page.addEngine();
    poll();
    await run({ name: 'seek', timelineUri: 'intro', position: 3 });

    const { events } = poll();
    expect(events.find(({ name }) => name === 'backdrop')).toMatchObject({
      engine: 1,
      topic: null,
      args: ['7'],
      position: 3,
    });
    expect(poll(1, events[events.length - 1].seq).events).toEqual([]);
  });

  test('nothing is logged before the first poll', async () => {
    const { eventbus } = await page.addEngine();
    eventbus.broadcast('early' as any, [] as any);

    expect(poll().events).toEqual([]);
  });

  test('the log stops when the panel is gone, and starts again with it', async () => {
    const { eventbus } = await page.addEngine();
    vi.useFakeTimers();
    // Another agent, whose timer is the fake one
    const registered = vi.fn(() => vi.fn());
    const lonely = new Agent(window);
    lonely.registerEngine({
      protocolVersion: 1,
      engine: { on: vi.fn(), routes: [], position: 0, playState: 'stopped' },
      eventbus: { ...eventbus, registerEventlistener: registered },
      configuration: { containerSelector: '#x', timelines: [] },
      services: {},
    } as unknown as IDevtoolsEngine);
    lonely.request({ type: 'poll', engine: 1, after: 0, revision: 0 });
    expect(registered).toHaveBeenCalledTimes(1);
    lonely.request({ type: 'record', on: true });
    expect(sessionStorage).toHaveLength(2);

    vi.advanceTimersByTime(11_000);

    expect(registered.mock.results[0].value).toHaveBeenCalledTimes(1);
    expect(sessionStorage).toHaveLength(0);
    lonely.request({ type: 'poll', engine: 1, after: 0, revision: 0 });
    expect(registered).toHaveBeenCalledTimes(2);
  });

  test('after a reload with the panel open, the events of init are logged', async () => {
    poll();
    page.load();

    await page.addEngine();

    expect(poll().events.map(({ name }) => name)).toContain('timeline-route-change');
  });

  test('an error of an operation is logged, and still reaches the console', async () => {
    const consoleError = vi.spyOn(console, 'error').mockImplementation(() => {});
    const configuration = createConfiguration();
    // It needs the action that a `requestAction` before it provides
    configuration.timelines[0].timelineActions[0].startOperations = [
      { id: 'broken', systemName: 'startAction', operationData: {} },
    ];
    await page.addEngine('#root', configuration);
    poll();

    const { events } = await run({ name: 'play' });

    const error = events.find(({ name }) => name === 'engine-error');
    expect(error?.args[0]).toContain('actionInstance is required');
    expect(consoleError).toHaveBeenCalled();
    vi.restoreAllMocks();
  });

  test('an engine of a newer contract is refused, with a hint', () => {
    agent().registerEngine({ protocolVersion: 2 } as unknown as IDevtoolsEngine);

    expect(poll(null)).toMatchObject({ engines: [], hint: 'unsupported' });
  });

  test('a bundle without a registered engine gives a hint', () => {
    expect(poll(null).hint).toBeNull();
    vi.stubGlobal('EligiusBundled', {});

    expect(poll(null).hint).toBe('unregistered');
    vi.unstubAllGlobals();
  });

  test('a second installation keeps the first agent', () => {
    const first = agent();
    installAgent(window);

    expect(agent()).toBe(first);
  });

  test('a page that blocks sessionStorage can be inspected', () => {
    vi.spyOn(window, 'sessionStorage', 'get').mockImplementation(() => {
      throw new Error('blocked');
    });

    const answer = new Agent(window).request({ type: 'poll', engine: null, after: 0, revision: 0 });

    expect(parsePollResponse(answer)?.engines).toEqual([]);
    vi.restoreAllMocks();
  });

  describe('recording', () => {
    const record = (on: boolean) => agent().request({ type: 'record', on });
    const operations = () => [...poll().operations].sort((a, b) => a.seq - b.seq);
    const last = () => operations().pop();

    test('nothing is recorded, and nothing observes the engine, until asked for', async () => {
      const { services } = await registered();
      await run({ name: 'play' });

      expect(services.operationObserver).toBeUndefined();
      expect(poll()).toMatchObject({ recording: false, operations: [] });
    });

    /** The engine as it registered with the hook, for its services */
    const registered = async () => {
      const spy = vi.spyOn(agent(), 'registerEngine');
      await page.addEngine();
      return spy.mock.calls[0][0];
    };

    test('an operation has its data before and after, with what the program gives it', async () => {
      await page.addEngine();
      record(true);
      await run({ name: 'play' });

      const [select, addClass] = operations();
      expect(select).toMatchObject({
        engine: 1,
        position: 0,
        actionId: 'title',
        actionName: 'show title',
        phase: 'start',
        index: 0,
        name: 'selectElement',
        status: 'done',
        depth: 0,
        caller: null,
        values: [
          { key: 'selector', before: '".stage"', after: null, own: true },
          { key: 'selectedElement', before: null, after: '$(<div.stage>)', own: false },
        ],
      });
      expect(addClass.run).toBe(select.run);
      expect(addClass.values).toEqual([
        {
          key: 'selectedElement',
          before: '$(<div.stage>)',
          after: '$(<div.stage.title>)',
          own: false,
        },
        { key: 'className', before: '"title"', after: null, own: true },
      ]);
    });

    test('the operations of a called action point at the call; a failure has its error', async () => {
      vi.spyOn(console, 'error').mockImplementation(() => {});
      await page.addEngine('#root', createLosingConfiguration());
      record(true);
      await run({ name: 'play' });

      const all = operations();
      expect(all.map(({ name, depth, status }) => [name, depth, status])).toEqual([
        ['selectElement', 0, 'done'],
        ['clearOperationData', 0, 'done'],
        ['requestAction', 0, 'done'],
        ['startAction', 0, 'failed'],
        ['addClass', 1, 'failed'],
      ]);
      expect(all[4]).toMatchObject({ caller: all[3].seq, actionId: 'highlight-id' });
      expect(all[4].error).toMatch(/^TypeError: /);
      vi.restoreAllMocks();
    });

    test('an answer has only what changed since the last one', async () => {
      await page.addEngine();
      record(true);
      await run({ name: 'play' });
      const last = Math.max(...poll().operations.map(({ revision }) => revision));

      expect(poll(1, 0, last).operations).toEqual([]);
      expect(poll(1, 0, last - 1).operations).toHaveLength(1);
    });

    test('goes on after a reload, from the first operation of an init action', async () => {
      poll();
      record(true);
      page.load();
      const configuration = createConfiguration();
      await page.addEngine('#root', {
        ...configuration,
        initActions: [
          {
            id: 'first',
            name: 'prepare',
            startOperations: [
              { id: 'i1', systemName: 'setOperationData', operationData: { properties: { a: 1 } } },
            ],
            endOperations: [],
          },
        ],
      } as unknown as typeof configuration);

      expect(poll().recording).toBe(true);
      expect(operations()[0]).toMatchObject({ actionName: 'prepare', name: 'setOperationData' });
    });

    test('what still runs when the recording stops gets no later change', async () => {
      const configuration = createConfiguration();
      const [first, ...others] = configuration.timelines[0].timelineActions;
      const startOperations = [
        { id: 'a', systemName: 'selectElement', operationData: { selector: '.stage' } },
        {
          id: 'b',
          systemName: 'animate',
          operationData: { animationProperties: { opacity: 0.5 }, animationDuration: 400 },
        },
      ];
      configuration.timelines[0].timelineActions = [
        { ...first, startOperations, endOperations: [] } as typeof first,
        ...others,
      ];
      poll();
      record(true);
      const { engine } = await page.addEngine('#root', configuration);
      void engine.start();
      // In one go: on a slow machine the animation can be over before the next line
      await vi.waitFor(() => {
        expect(last()).toMatchObject({ name: 'animate', status: 'running' });
        record(false);
      });
      expect(last()).toMatchObject({ name: 'animate', status: 'unfollowed' });

      const stage = document.querySelector('.stage')!;
      await vi.waitFor(() => expect(stage.getAttribute('style')).toBe('opacity: 0.5;'), 5000);
      record(true);
      stage.classList.add('by-a-controller');
      const answer = JSON.parse(agent().request({ type: 'element' }, stage)!);
      const entry = answer.element.entries.pop();
      expect(entry).toMatchObject({ operation: null, changes: [{ what: 'class' }] });
    });

    test('stops when asked to', async () => {
      const { services } = await registered();
      record(true);
      expect(services.operationObserver).toBeDefined();
      record(false);
      await run({ name: 'play' });

      expect(services.operationObserver).toBeUndefined();
      expect(operations()).toEqual([]);
      page.load();
      expect(poll().recording).toBe(false);
    });
  });

  describe('sources of eligian dev', () => {
    const ask = () => agent().request({ type: 'sources', build: 'build 1' });

    test('a page of eligian dev has a build and its source index', async () => {
      expect(poll(null).build).toBeNull();
      serveSources(SOURCES);

      expect(poll(null).build).toBe('build 1');
      expect(ask()).toBeUndefined();
      await settle();
      expect(parseSourceIndex(ask())?.files).toHaveLength(2);
    });

    test('a server that does not answer gives no index', async () => {
      serveSources('');
      window.fetch = () => Promise.reject(new Error('gone'));
      ask();
      await settle();

      expect(ask()).toBe('{}');
      expect(parseSourceIndex(ask())).toBeUndefined();
    });
  });

  test('messages between presentations are in the events, also the ones that do not get through', async () => {
    const configuration: IEngineConfiguration = {
      ...createConfiguration(),
      messages: { channel: 'quiz', declarations: [{ name: 'vote', argumentTypes: ['string'] }] },
    };
    const { services } = await page.addEngine('#root', configuration);
    const other = new BroadcastChannel('eligius:quiz');
    const messages = () =>
      poll()
        .events.filter(({ name }) => name.startsWith('message'))
        .map(({ name, topic, args }) => [name, topic, ...args]);
    try {
      poll();
      services.sendMessage('vote', ['A']);
      services.sendMessage('vote', ['B'], { bySeek: true });
      other.postMessage({ eligius: 1, kind: 'message', name: 'vote', args: ['C'] });
      other.postMessage({ eligius: 1, kind: 'message', name: 'vote', args: [1] });
      await vi.waitFor(() =>
        expect(messages()).toEqual([
          ['message-sent', 'vote', '"A"'],
          ['message-not-sent', 'vote', 'a seek only sends messages that are kept', '"B"'],
          ['message', 'vote', '"C"'],
          ['message-refused', 'vote', 'it takes a string as argument 1, got a number', '1'],
        ])
      );
    } finally {
      other.close();
    }
  });
});
