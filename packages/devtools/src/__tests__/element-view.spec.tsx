/** The sidebar of the Elements panel on the agent on a real engine. */
import { render } from 'preact';
import { act } from 'preact/test-utils';
import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';
import { createElementSession, type ElementSession } from '../panel/element-session.js';
import { ElementView } from '../panel/element-view.js';
import {
  createConfiguration,
  createLosingConfiguration,
  SOURCES,
  serveSources,
  settle,
  TestPage,
} from './engine-fixture.js';

describe('element sidebar', () => {
  let page: TestPage;
  let session: ElementSession;
  let root: HTMLElement;

  beforeEach(() => {
    page = new TestPage();
    session = createElementSession(page);
    root = document.createElement('div');
    render(<ElementView session={session} />, root);
  });
  afterEach(async () => {
    render(null, root);
    vi.unstubAllGlobals();
    await page.close();
  });

  const refresh = () =>
    act(async () => {
      for (let round = 0; round < 3; round++) {
        await session.poll();
        await settle();
      }
    });
  const choose = (element: Node | null) => {
    vi.stubGlobal('$0', element);
    return refresh();
  };
  const click = async (text: string) => {
    const button = [...root.querySelectorAll('button')].find(item => item.textContent === text);
    if (!button) throw new Error(`no button "${text}" in: ${root.textContent}`);
    await act(async () => button.click());
    await refresh();
  };
  const entries = () => [...root.querySelectorAll('.history li')].map(item => item.textContent);

  test('a page without the agent: one press reloads and records', async () => {
    page.load(false);
    await refresh();
    expect(root.textContent).toContain('Reload the page to see which operations');
    await click('Reload and record');
    expect(page.reloads).toBe(1);

    await page.addEngine();
    // Without anything chosen `$0` does not exist
    await refresh();
    expect(root.textContent).toContain('Choose an element of the page');
  });

  test('shows the operations that worked on the chosen element, with their lines', async () => {
    serveSources(SOURCES);
    page.load();
    const { engine } = await page.addEngine();
    const stage = document.querySelector('.stage')!;
    await choose(stage);
    expect(root.textContent).toContain('Record to see which operations');

    await act(() => session.record(true));
    await engine.start();
    engine.pause();
    await engine.seek(5);
    await refresh();
    const [last, first] = entries();
    expect(first).toContain('addClass');
    expect(first).toContain('show title start');
    expect(first).toContain('class +title');
    expect(last).toContain('removeClass');
    expect(last).toContain('class −title');
    // The second start operation of the action, in the index of the build
    expect(root.querySelector<HTMLAnchorElement>('li:last-child a.source')?.href).toBe(
      'vscode://file/F:/my%20shows/main.eligian:5:5'
    );
  });

  test('an operation of a called action has the call in the timeline, with its line', async () => {
    serveSources(SOURCES);
    page.load();
    const { engine } = await page.addEngine('#root', createLosingConfiguration(false));
    await choose(document.querySelector('.stage'));
    await act(() => session.record(true));
    await engine.start();
    engine.pause();
    await refresh();
    expect(entries()).toHaveLength(1);
    expect(entries()[0]).toContain('highlight start');
    expect(entries()[0]).toContain('called from show title start');
    // `startAction` is the compiler's: the line of the action
    expect([...root.querySelectorAll('a.source')].map(link => link.textContent)).toEqual([
      'lib.eligian:2',
      'main.eligian:3',
    ]);
  });

  test('a controller or script is outside an operation; a text counts for its element', async () => {
    page.load();
    await page.addEngine();
    const stage = document.querySelector('.stage')!;
    stage.append('one');
    await choose(stage.firstChild);
    await act(() => session.record(true));
    stage.setAttribute('data-x', '1');
    await refresh();
    expect(root.querySelector('h1')?.textContent).toBe('<div.stage>');
    expect(entries()).toHaveLength(1);
    expect(entries()[0]).toContain('Outside an operation');
    expect(entries()[0]).toContain('data-x "1"');
  });

  test('records from the first operation after the reload', async () => {
    page.load();
    await page.addEngine();
    await refresh();
    await click('Reload and record');
    document.body.innerHTML = '';
    const { engine } = await page.addEngine('#root', createConfiguration());
    await engine.start();
    engine.pause();
    await choose(document.querySelector('.stage'));
    expect(entries().join()).toContain('addClass');
    expect(entries().join()).toMatch(/Outside an operation.*inserted/);

    await click('Stop recording');
    expect(entries().join()).toContain('addClass');
  });

  test('an operation that failed on nothing is in no history', async () => {
    page.load();
    const { engine } = await page.addEngine('#root', createLosingConfiguration());
    await choose(document.querySelector('.stage'));
    await act(() => session.record(true));
    vi.spyOn(console, 'error').mockImplementation(() => {});
    await engine.start().catch(() => {});
    await refresh();
    expect(entries()).toEqual([]);
    expect(root.textContent).toContain('Nothing has worked on this element');
  });

  test('an answer that does not fit the protocol is not shown', async () => {
    page.load();
    vi.spyOn(page, 'evaluate').mockResolvedValue({ text: '{"element":{"label":"<b>x</b>"}}' });
    await refresh();
    expect(root.textContent).toContain('Connecting');
  });
});
