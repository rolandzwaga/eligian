/** The seek check: the panel, the agent and a real engine that is made again for every path. */
import { render } from 'preact';
import { act } from 'preact/test-utils';
import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';
import { App } from '../panel/app.js';
import { createSession, type Session } from '../panel/session.js';
import {
  createConfiguration,
  createLeakyConfiguration,
  SOURCES,
  serveSources,
  settle,
  TestPage,
} from './engine-fixture.js';

describe('seek check', () => {
  let page: TestPage;
  let session: Session;
  let root: HTMLElement;
  let configuration = createLeakyConfiguration();

  beforeEach(async () => {
    configuration = createLeakyConfiguration();
    page = new TestPage();
    // As a bundle does: init, then start
    page.onLoad = async () => {
      await page.clear();
      const { engine } = await page.addEngine('#root', configuration);
      await engine.start();
    };
    await page.reloadWithAgent();
    session = createSession(page);
    root = document.createElement('div');
    render(<App session={session} />, root);
    await refresh();
  });

  afterEach(async () => {
    render(null, root);
    await page.close();
    window.history.replaceState(null, '', '/');
  });

  const refresh = () =>
    act(async () => {
      await settle();
      for (let round = 0; round < 3; round++) await session.poll();
    });
  const click = (text: string) =>
    act(async () => {
      const found = [...root.querySelectorAll('button')].find(item => item.textContent === text);
      if (!found) throw new Error(`no button "${text}" in: ${root.textContent}`);
      found.click();
    });
  const check = async () => {
    await click('Seek check');
    await click('Check intro');
    await act(() =>
      vi.waitFor(() => expect(session.seekCheck.progress.value).toBeNull(), { timeout: 15_000 })
    );
    await refresh();
  };
  const rows = () =>
    [...root.querySelectorAll('.differences li')].map(row =>
      [...row.children].map(line => line.textContent?.replace(/\s+/g, ' ').trim())
    );

  test('names what differs, and the operation behind each value', async () => {
    await check();

    expect(session.seekCheck.failure.value).toBeNull();
    // One page load per path: played, from the start, from the end, the route
    expect(page.reloads).toBe(1 + 4);
    expect(root.textContent).toContain('7 positions, 2 elements with an id in the layout');
    expect(rows()).toEqual([
      [
        '#card class lit at 10s and 5 earlier positions',
        'After playing: there, by addClass in light start',
        'After a jump from the start: not there',
        'After a jump back from the end: not there',
      ],
      [
        '#card style at 10s and 5 earlier positions',
        'After playing: "display: none;", by setStyle in hide start',
        'After a jump from the start: display removed (was none)',
        'After a jump back from the end: display removed (was none)',
      ],
      // Not also `#inner`, which is hidden with it
      [
        '#card visible at 10s and 5 earlier positions',
        'After playing: not visible',
        'After a jump from the start: visible',
        'After a jump back from the end: visible',
      ],
    ]);
  }, 30_000);

  test('the style of what is hidden on every path does not count', async () => {
    const light = configuration.timelines[0].timelineActions[0];
    const operations = light.startOperations.map(operation =>
      operation.systemName === 'addClass'
        ? { ...operation, systemName: 'setStyle', operationData: { properties: { top: '9px' } } }
        : operation
    );
    configuration = {
      ...configuration,
      layoutTemplate: '<div class="stage"><div hidden><p id="card">Hello</p></div></div>',
      timelines: [
        {
          ...configuration.timelines[0],
          timelineActions: [{ ...light, startOperations: operations }],
        },
      ],
    };
    await page.reloadWithAgent();
    await refresh();
    await check();

    expect(root.textContent).toContain('intro: no differences');
  }, 30_000);

  test('a timeline that undoes what it does has no differences', async () => {
    configuration = {
      ...createConfiguration(),
      layoutTemplate: '<div class="stage" id="stage"></div>',
    };
    await page.reloadWithAgent();
    await refresh();
    await check();

    expect(root.textContent).toContain('intro: no differences');
  }, 30_000);

  test('the page does not play or follow its URL during a path, and works afterwards', async () => {
    const started = vi.fn();
    const load = page.onLoad;
    window.history.replaceState(null, '', '#/late');
    page.onLoad = async () => {
      await load();
      page.lastEngine()?.on('start', started);
      expect(window.location.hash).toBe('');
    };
    await check();
    expect(started).not.toHaveBeenCalled();
    // A reload comes back to where the user was
    expect(window.location.hash).toBe('#/late');

    const engine = page.lastEngine()!;
    expect(engine.playState).not.toBe('playing');
    await click('Play');
    await settle();
    expect(engine.playState).toBe('playing');
    // The recording was only for the check
    expect(session.recording.value).toBe(false);
    expect(sessionStorage.getItem('eligius-devtools-check')).toBeNull();
  }, 30_000);

  test('links to the source of the operation', async () => {
    const load = page.onLoad;
    page.onLoad = async () => {
      await load();
      serveSources(SOURCES.replace('"title"', '"light"'));
    };
    const link = () => root.querySelector('.differences a')?.textContent;
    await page.reloadWithAgent();
    await refresh();
    await refresh();
    expect(session.sources.value).not.toBeNull();
    await check();
    await refresh();
    expect(link()).toBe('main.eligian:5');

    // The sources go with the page and come back
    await page.reloadWithAgent();
    await act(() => session.poll());
    expect(link()).toBeUndefined();
    await refresh();
    await refresh();
    expect(link()).toBe('main.eligian:5');
  }, 30_000);

  test('says so when the page is loaded again', async () => {
    page.onLoad = async () => {
      page.load();
      await page.clear();
      await page.addEngine('#root', configuration);
    };
    await check();
    expect(root.querySelector('.failure')?.textContent).toBe(
      'The page was loaded again during the check.'
    );
  }, 30_000);

  test('cancel loads the page as it was', async () => {
    window.history.replaceState(null, '', '#/late');
    await click('Seek check');
    await click('Check intro');
    expect(root.textContent).toContain('Checking intro');
    await click('Cancel');
    await act(() => vi.waitFor(() => expect(session.seekCheck.progress.value).toBeNull()));
    await refresh();

    expect(session.seekCheck.report.value).toBeNull();
    expect(window.location.hash).toBe('#/late');
    expect(page.lastEngine()?.playState).toBe('playing');
  }, 30_000);
});
