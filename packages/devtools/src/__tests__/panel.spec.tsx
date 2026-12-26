/** The whole tool without a browser: the panel on the agent on a real engine. */
import { render } from 'preact';
import { act } from 'preact/test-utils';
import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';
import { App } from '../panel/app.js';
import { createSession, type Session } from '../panel/session.js';
import { createConfiguration, settle, TestPage } from './engine-fixture.js';

describe('panel', () => {
  let page: TestPage;
  let session: Session;
  let root: HTMLElement;

  beforeEach(() => {
    page = new TestPage();
    session = createSession(page);
    root = document.createElement('div');
    render(<App session={session} />, root);
  });

  afterEach(async () => {
    render(null, root);
    await page.close();
  });

  /** Three rounds: one notices a reload, one chooses the engine, one gets its state */
  const refresh = () =>
    act(async () => {
      await settle();
      for (let round = 0; round < 3; round++) await session.poll();
    });
  const button = (text: string) => {
    const found = [...root.querySelectorAll('button')].find(item => item.textContent === text);
    if (!found) throw new Error(`no button "${text}" in: ${root.textContent}`);
    return found;
  };
  const click = async (element: HTMLElement) => {
    await act(async () => element.click());
    await refresh();
  };
  const clock = () => root.querySelector('.clock')?.textContent;
  const activeBars = () => [...root.querySelectorAll('.bar.active')].map(bar => bar.textContent);

  test('a page without the agent offers the reload, which connects', async () => {
    page.load(false);
    await refresh();
    expect(root.textContent).toContain('Reload the page to inspect it');

    await click(button('Reload with DevTools'));
    expect(page.reloads).toBe(1);
    expect(root.textContent).toContain('No presentation on this page');

    await page.addEngine();
    await refresh();
    expect(root.textContent).toContain('intro');
  });

  test('shows both timelines, with a playhead on the current one', async () => {
    page.load();
    await page.addEngine();
    await refresh();

    expect(clock()).toBe('0.00s / 10.00s stopped');
    expect(root.querySelectorAll('.timeline')).toHaveLength(2);
    expect(root.querySelectorAll('.playhead')).toHaveLength(1);
    expect(root.querySelector('.timeline.current h2')?.textContent).toContain('intro');
    expect(activeBars()).toEqual(['.stage · addClass']);
  });

  test('steps, scrubs, follows a route and switches the timeline', async () => {
    page.load();
    const { engine } = await page.addEngine();
    await refresh();

    await click(button('Step ›'));
    expect(engine.position).toBe(2);
    expect(activeBars()).toEqual(['.stage · addClass', 'broadcastEvent']);

    const scrubber = root.querySelector<HTMLInputElement>('.scrubber')!;
    await act(async () => {
      scrubber.value = '5';
      scrubber.dispatchEvent(new Event('input', { bubbles: true }));
      scrubber.dispatchEvent(new Event('change', { bubbles: true }));
    });
    await refresh();
    expect(engine.position).toBe(5);
    expect(activeBars()).toEqual(['broadcastEvent']);

    await click(button('middle'));
    expect(engine.currentRoute?.name).toBe('middle');

    await click(button('Switch to it'));
    expect(engine.currentTimelineUri).toBe('outro');
    expect(root.querySelector('.timeline.current h2')?.textContent).toContain('outro');
  });

  test('a timeline without a length still shows its actions', async () => {
    page.load();
    const configuration = createConfiguration();
    configuration.timelines = [
      {
        ...configuration.timelines[0],
        duration: 0,
        timelineActions: [
          { ...configuration.timelines[0].timelineActions[1], duration: { start: 0 } },
        ],
      },
    ];
    configuration.routes = [];
    await page.addEngine('#root', configuration);
    await refresh();

    expect(activeBars()).toEqual(['broadcastEvent']);
    expect(root.querySelector<HTMLElement>('.bar')?.style.width).toBe('100%');
    expect(root.querySelector('.scrubber')).toBeNull();
  });

  test('the scrubber follows the position again after a drag', async () => {
    page.load();
    await page.addEngine();
    await refresh();
    const scrubber = root.querySelector<HTMLInputElement>('.scrubber')!;
    await act(async () => {
      scrubber.value = '5';
      scrubber.dispatchEvent(new Event('input', { bubbles: true }));
    });
    await act(async () => {
      scrubber.dispatchEvent(new Event('change', { bubbles: true }));
    });

    await click(button('Step ›'));

    expect(scrubber.value).toBe('6');
  });

  test('the actions of a timeline light up once it is the current one', async () => {
    page.load();
    const configuration = createConfiguration();
    configuration.timelines[1].timelineActions = [
      { ...configuration.timelines[0].timelineActions[1], id: 'last', duration: { start: 0 } },
    ];
    await page.addEngine('#root', configuration);
    await refresh();

    await click(button('Switch to it'));

    expect(root.querySelectorAll('.timeline.current .bar.active')).toHaveLength(1);
    expect(activeBars()).toHaveLength(1);
  });

  test('plays and pauses', async () => {
    page.load();
    const { engine } = await page.addEngine();
    await refresh();

    await click(button('Play'));
    expect(engine.playState).toBe('playing');
    await click(button('Pause'));
    expect(engine.playState).toBe('paused');
  });

  test('a click on an action shows its operations', async () => {
    page.load();
    await page.addEngine();
    await refresh();

    await click(button('.stage · addClass'));

    expect(root.querySelector('.details')?.textContent).toContain('show title');
    expect([...root.querySelectorAll('.details li')].map(item => item.textContent)).toEqual([
      'selectElement',
      'addClass',
      'selectElement',
      'removeClass',
    ]);
  });

  test('lists and filters the events', async () => {
    page.load();
    await page.addEngine();
    await refresh();
    await click(button('Step ›'));
    const rows = () =>
      [...root.querySelectorAll('tbody tr')].map(row => row.children[2].textContent);
    expect(rows()).toEqual(expect.arrayContaining(['timeline-seek', 'backdrop']));

    const filter = root.querySelector<HTMLInputElement>('input[type=search]')!;
    await act(async () => {
      filter.value = 'backdrop';
      filter.dispatchEvent(new Event('input', { bubbles: true }));
    });
    expect(rows()).toEqual(['backdrop']);

    await click(button('Clear'));
    expect(rows()).toEqual([]);
  });

  test('shows why a command failed', async () => {
    page.load();
    const { engine } = await page.addEngine();
    await refresh();
    vi.spyOn(engine, 'start').mockRejectedValue(new Error('autoplay is blocked'));

    await click(button('Play'));

    expect(root.querySelector('[role=alert]')?.textContent).toContain('autoplay is blocked');
    await click(button('Dismiss'));
    expect(root.querySelector('[role=alert]')).toBeNull();
  });

  test('lets the user choose between engines', async () => {
    page.load();
    await page.addEngine('#one');
    const second = await page.addEngine('#two');
    await refresh();
    const select = [...root.querySelectorAll('select')].at(-1)!;
    expect([...select.options].map(option => option.textContent)).toEqual(['1: #one', '2: #two']);

    await act(async () => {
      select.value = '2';
      select.dispatchEvent(new Event('change', { bubbles: true }));
    });
    await refresh();
    await click(button('Step ›'));

    expect(second.engine.position).toBe(2);
  });

  test('starts over after a reload of the page', async () => {
    page.load();
    await page.addEngine();
    await refresh();
    await click(button('Step ›'));
    expect(session.events.value.length).toBeGreaterThan(0);

    page.reachable = false;
    await refresh();
    expect(root.textContent).toContain('Connecting');

    page.reachable = true;
    page.load();
    await page.addEngine('#again');
    await refresh();
    expect(clock()).toContain('0.00s');
    expect(session.engines.value).toEqual([{ id: 1, label: '#again' }]);
  });

  test('an answer that does not fit the protocol is not shown', async () => {
    vi.stubGlobal('__ELIGIUS_DEVTOOLS_HOOK__', {
      request: () => '{"session":"x","engines":[{"id":"<b>"}]}',
    });
    await refresh();

    expect(root.textContent).toBe('Connecting to the page…');
    vi.unstubAllGlobals();
  });
});
