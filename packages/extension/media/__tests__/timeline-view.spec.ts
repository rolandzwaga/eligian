/**
 * The timeline (Gantt) view's webview (audit idea #20, phase 2): rendering,
 * clicks (go to source), double-clicks (preview from there), the playhead.
 */
import type { GanttBar, GanttTimeline } from '@eligian/language';
import { beforeAll, beforeEach, describe, expect, test, vi } from 'vitest';
import {
  lastTime,
  playheadPercent,
  renderTimelines,
  tailStyle,
  tickStep,
  zoomed,
} from '../timeline-view-render.js';

const range = (line: number) => ({
  start: { line, character: 2 },
  end: { line, character: 20 },
});

const MAIN: GanttTimeline = {
  name: 'Main <1>',
  uri: 'Main <1>',
  provider: 'raf',
  duration: 10,
  lanes: 2,
  lifecycle: ['enter', 'leave'],
  unresolved: 1,
  range: range(0),
  routes: [],
  marks: [],
  bars: [
    {
      id: 0,
      label: 'intro',
      detail: 'log',
      kind: 'at',
      start: 0,
      end: 5,
      lane: 0,
      range: range(2),
      drag: ['move', 'start', 'end'],
    },
    {
      id: 1,
      label: 'sequence 1/1',
      detail: '"<b>" · reveal',
      kind: 'sequence',
      start: 2.5,
      end: 10,
      lane: 1,
      range: range(4),
      drag: ['end'],
    },
  ],
};

const HUB: GanttTimeline = { ...MAIN, name: 'Hub', uri: 'Hub', duration: 0, lanes: 0, bars: [] };

describe('timeline view rendering', () => {
  test('what goes on after the end of a bar (spec 071)', () => {
    const [intro, item] = MAIN.bars;
    const timeline = {
      ...MAIN,
      bars: [
        { ...intro, busy: 7.5 },
        { ...item, busy: 1 },
      ],
    };
    document.body.innerHTML = renderTimelines('main.eligian', [timeline]);
    const tails = Array.from(document.querySelectorAll<HTMLElement>('.tail'));
    expect(tails.map(({ style }) => [style.left, style.width, style.top])).toEqual([
      ['50%', '25%', '18px'],
      ['100%', '0%', '40px'],
    ]);
    const titles = Array.from(document.querySelectorAll<HTMLElement>('.bar')).map(b => b.title);
    expect(titles[0]).toContain('Its steps take 7.5s: they go on until 7.5s, after its end');
    expect(titles[1]).not.toContain('go on');
    // Past the end of the timeline there is room for it
    const last = { ...MAIN, bars: [{ ...item, busy: 10 }] };
    expect(lastTime(last)).toBe(12.5);
  });

  test('a longer bar leaves less of it, and a shorter one more', () => {
    const [intro] = MAIN.bars;
    const at = (end: number) => tailStyle({ ...intro, end, busy: 7.5 }, 1, 10);
    expect(at(6)).toEqual({ left: '60%', width: '15%', top: '40px' });
    expect(at(2.5)).toMatchObject({ left: '25%', width: '50%' });
    expect(at(8)).toMatchObject({ width: '0%' });
  });

  test('bars are placed by time and lane, labels escaped', () => {
    document.body.innerHTML = renderTimelines('main.eligian', [MAIN]);
    const bars = Array.from(document.querySelectorAll<HTMLElement>('.bar'));
    expect(bars.map(b => [b.textContent, b.style.left, b.style.width, b.style.top])).toEqual([
      ['intro', '0%', '50%', '0px'],
      ['sequence 1/1', '25%', '75%', '22px'],
    ]);
    expect(bars[1].className).toBe('bar kind-sequence can-end');
    expect(bars[1].title).toContain('"<b>" · reveal');
    expect(bars[1].title).toContain('Double-click: preview from 2.5s');
    expect(document.querySelector('.name')?.textContent).toBe('timeline "Main <1>"');
    expect(document.querySelector('.meta')?.textContent).toBe(
      'raf · 0s..10s · on enter · on leave · 1 event timed at runtime (not shown)'
    );
    expect(document.querySelector<HTMLElement>('.lanes')?.style.height).toBe('44px');
  });

  test('an open range is drawn to the timeline end and marked open', () => {
    const open: GanttTimeline = {
      ...MAIN,
      lanes: 1,
      bars: [
        {
          id: 0,
          label: 'keep',
          detail: '',
          kind: 'at',
          start: 4,
          end: 10,
          open: true,
          drag: ['move', 'start', 'end'],
          lane: 0,
          range: range(2),
        },
      ],
    };
    document.body.innerHTML = renderTimelines('main.eligian', [open]);
    const bar = document.querySelector<HTMLElement>('.bar')!;
    expect([bar.style.left, bar.style.width]).toEqual(['40%', '60%']);
    expect(bar.className).toBe('bar kind-at open can-start can-end');
    expect(bar.title).toContain('Drag the right edge: give it an end');
    expect(bar.title).toContain('keep · 4s.. (open: until the timeline is left)');
  });

  test('the axis, and a timeline without timed events', () => {
    document.body.innerHTML = renderTimelines('main.eligian', [MAIN, HUB]);
    expect(Array.from(document.querySelectorAll('.tick')).map(t => t.textContent)).toEqual([
      '0s',
      '1s',
      '2s',
      '3s',
      '4s',
      '5s',
      '6s',
      '7s',
      '8s',
      '9s',
      '10s',
    ]);
    const sections = document.querySelectorAll('.timeline');
    expect(sections[1].querySelector('.lanes')).toBeNull();
    expect(sections[1].querySelector('.meta')?.textContent).toContain('no timed events');
    expect(renderTimelines('x.eligian', [])).toContain('x.eligian has no timelines.');
  });

  test('tick steps and the playhead position', () => {
    expect(tickStep(10)).toBe(1);
    expect(tickStep(42)).toBe(5);
    expect(tickStep(3)).toBe(0.5);
    expect(
      playheadPercent({ uri: 'Main', duration: 10 }, { timelineUri: 'Main', position: 2.5 })
    ).toBe(25);
    expect(
      playheadPercent({ uri: 'Main', duration: 10 }, { timelineUri: 'Other', position: 2 })
    ).toBeUndefined();
    expect(playheadPercent({ uri: 'Main', duration: 10 }, undefined)).toBeUndefined();
  });

  test('zooming: between the whole timeline and a second, or a hundredth of it', () => {
    expect(zoomed(100, -1, 100)).toBeCloseTo(83.333, 3);
    expect(zoomed(50, 1, 100)).toBe(60);
    // Out again as far as it goes: the whole timeline, also when that gets longer
    expect(zoomed(90, 1, 100)).toBeUndefined();
    expect(zoomed(1.1, -1, 20)).toBe(1);
    expect(zoomed(10.5, -1, 1000)).toBe(10);
    expect(zoomed(0.5, -1, 0.5)).toBe(0.5);
  });

  test('route markers on the axis', () => {
    document.body.innerHTML = renderTimelines('main.eligian', [
      {
        ...MAIN,
        routes: [
          { name: 'a', position: 0, range: range(6) },
          { name: 'b', position: 5, range: range(7) },
        ],
      },
    ]);
    const routes = Array.from(document.querySelectorAll<HTMLElement>('.route'));
    expect(routes.map(r => [r.style.left, r.textContent])).toEqual([
      ['0%', 'a'],
      ['50%', 'b'],
    ]);
    expect(routes[1].title).toContain('Double-click: preview from 5s');
  });

  test('marks on the axis, next to the routes', () => {
    document.body.innerHTML = renderTimelines('main.eligian', [
      { ...MAIN, marks: [{ name: 'vscode', position: 2.5, range: range(6) }] },
    ]);
    const mark = document.querySelector<HTMLElement>('.mark')!;
    expect([mark.style.left, mark.textContent, mark.dataset.mark]).toEqual(['25%', 'vscode', '0']);
    expect(mark.title).toContain('mark vscode · 2.5s');
    expect(mark.className).toBe('route mark');
  });

  test('a mark or route past the end of the timeline is marked as wrong', () => {
    const at = [{ name: 'late', position: 12, range: range(6) }];
    document.body.innerHTML = renderTimelines('main.eligian', [
      { ...MAIN, lastPosition: 10, marks: at, routes: at },
    ]);
    const both = Array.from(document.querySelectorAll<HTMLElement>('.route'));
    expect(both.map(b => b.className)).toEqual(['route outside', 'route mark outside']);
    expect(both[0].title).toContain('Outside the timeline, which ends at 10s');
  });

  test('a route past the duration stretches the axis and the playhead', () => {
    document.body.innerHTML = renderTimelines(
      'main.eligian',
      [{ ...MAIN, routes: [{ name: 'end', position: 15, range: range(8) }] }],
      { timelineUri: 'Main <1>', position: 15 }
    );
    expect(document.querySelector<HTMLElement>('.route')?.style.left).toBe('100%');
    const sequence = Array.from(document.querySelectorAll<HTMLElement>('.bar')).find(
      b => b.textContent === 'sequence 1/1'
    )!;
    expect(parseFloat(sequence.style.left) + parseFloat(sequence.style.width)).toBeCloseTo(
      66.667,
      2
    );
    expect(document.querySelector<HTMLElement>('.playhead')?.style.left).toBe('100%');
    expect(document.querySelector<HTMLElement>('.lanes')?.dataset.duration).toBe('15');
  });

  test('a hub with a route draws a track', () => {
    document.body.innerHTML = renderTimelines('main.eligian', [
      { ...HUB, routes: [{ name: 'hub', position: 0, range: range(1) }] },
    ]);
    expect(document.querySelectorAll('.route')).toHaveLength(1);
    expect(document.querySelectorAll('.lanes')).toHaveLength(1);
    expect(document.querySelector('.meta')?.textContent).not.toContain('no timed events');
  });

  test('no bars and no routes: no timed events', () => {
    document.body.innerHTML = renderTimelines('main.eligian', [HUB]);
    expect(document.querySelector('.meta')?.textContent).toContain('no timed events');
    expect(document.querySelector('.lanes')).toBeNull();
  });
});

describe('timeline view webview script', () => {
  const posted: unknown[] = [];

  beforeAll(async () => {
    document.body.innerHTML = '<div id="root"></div>';
    vi.stubGlobal('acquireVsCodeApi', () => ({ postMessage: (m: unknown) => posted.push(m) }));
    await import('../timeline-view.js');
  });

  const send = (data: unknown) => window.dispatchEvent(new MessageEvent('message', { data }));

  test('asks for data, draws it, and reports clicks and double-clicks', () => {
    expect(posted).toContainEqual({ type: 'ready' });
    send({ type: 'update', fileName: 'main.eligian', timelines: [MAIN] });
    const bar = document.querySelectorAll<HTMLElement>('.bar')[1];
    bar.dispatchEvent(new MouseEvent('click', { bubbles: true }));
    expect(posted).toContainEqual({ type: 'reveal', range: range(4), stay: true });
    bar.dispatchEvent(new MouseEvent('dblclick', { bubbles: true }));
    expect(posted).toContainEqual({ type: 'preview', timelineUri: 'Main <1>', seconds: 2.5 });
    document.querySelector('.name')?.dispatchEvent(new MouseEvent('click', { bubbles: true }));
    expect(posted).toContainEqual({ type: 'reveal', range: range(0), stay: false });
  });

  test('moves the playhead without redrawing, and hides it', () => {
    send({ type: 'update', fileName: 'main.eligian', timelines: [MAIN] });
    const lanes = document.querySelector('.lanes');
    send({ type: 'playhead', playhead: { timelineUri: 'Main <1>', position: 5 } });
    expect(document.querySelector<HTMLElement>('.playhead')?.style.left).toBe('50%');
    expect(document.querySelector('.lanes')).toBe(lanes);
    send({ type: 'playhead', playhead: { timelineUri: 'Main <1>', position: 7.5 } });
    expect(document.querySelectorAll('.playhead')).toHaveLength(1);
    expect(document.querySelector<HTMLElement>('.playhead')?.style.left).toBe('75%');
    send({ type: 'playhead' });
    expect(document.querySelector('.playhead')).toBeNull();
  });

  test('a click on a route marker reveals it', () => {
    send({
      type: 'update',
      fileName: 'main.eligian',
      timelines: [{ ...MAIN, routes: [{ name: 'b', position: 5, range: range(7) }] }],
    });
    document.querySelector('.route')?.dispatchEvent(new MouseEvent('click', { bubbles: true }));
    expect(posted).toContainEqual({ type: 'reveal', range: range(7), stay: true });
  });

  test('a double-click on a route marker previews from it (spec 061 phase 3)', () => {
    send({
      type: 'update',
      fileName: 'main.eligian',
      timelines: [
        {
          ...MAIN,
          routes: [
            { name: 'b', position: 5, range: range(7) },
            { name: 'a', position: 0, range: range(6) },
          ],
        },
      ],
    });
    const fire = (element: Element, type: string) => {
      posted.length = 0;
      element.dispatchEvent(new MouseEvent(type, { bubbles: true }));
      return [...posted];
    };
    const [b, a] = Array.from(document.querySelectorAll('.route'));
    expect(fire(b, 'dblclick')).toEqual([{ type: 'preview', timelineUri: 'Main <1>', seconds: 5 }]);
    expect(fire(b, 'click')).toEqual([{ type: 'reveal', range: range(7), stay: true }]);
    // Position 0 is a position, not "nothing hit"
    expect(fire(a, 'dblclick')).toEqual([{ type: 'preview', timelineUri: 'Main <1>', seconds: 0 }]);
    expect(fire(document.querySelector('.name')!, 'dblclick')).toEqual([]);
  });

  describe('dragging', () => {
    // These events come from no real pointer, so there is nothing to capture
    beforeAll(() => {
      HTMLElement.prototype.setPointerCapture = vi.fn();
    });

    const DOC = { type: 'update', fileName: 'main.eligian', documentUri: 'file:///main.eligian' };
    /** Three events of 2 s behind each other, the last attached to the second; 10 px is 0.1 s. */
    const at = (id: number, start: number, more: Partial<GanttBar> = {}): GanttBar => ({
      id,
      label: `b${id}`,
      detail: '',
      kind: 'at',
      start,
      end: start + 2,
      lane: 0,
      range: range(id + 1),
      drag: ['move', 'start', 'end'],
      ...more,
    });
    const three = (...starts: number[]): GanttTimeline => ({
      ...MAIN,
      duration: Math.max(...starts) + 2,
      unresolved: 0,
      bars: starts.map((start, id) => at(id, start)),
      marks: [{ name: 'close', position: 1, range: range(9) }],
    });
    const MOVES = {
      bars: [
        { start: 0, end: 0 },
        { start: 1, end: 1 },
        { start: 1, end: 1 },
      ],
      routes: [],
      marks: [0],
    };

    let version = 0;
    const draw = (timeline: GanttTimeline) => {
      // The end of whatever the test before left behind
      send({ type: 'empty', message: '' });
      send({ ...DOC, version: ++version, timelines: [timeline] });
      // 100 px a second; the layout itself is the browser's
      HTMLElement.prototype.getBoundingClientRect = function (this: HTMLElement) {
        const scale = Number(document.querySelector<HTMLElement>('.lanes')?.dataset.duration);
        const isBar = this.classList.contains('bar');
        const left = isBar ? Number.parseFloat(this.style.left) * scale : 0;
        const width = isBar ? Number.parseFloat(this.style.width) * scale : scale * 100;
        return { left, width, right: left + width, top: 0, bottom: 18 } as DOMRect;
      };
      posted.length = 0;
    };
    const element = (id: number) => document.querySelector<HTMLElement>(`[data-bar="${id}"]`)!;
    /** Start and end in seconds, and the row, of every bar as it is drawn */
    const onScreen = () => {
      const scale = Number(document.querySelector<HTMLElement>('.lanes')?.dataset.duration);
      const seconds = (text: string) => Math.round(Number.parseFloat(text) * scale * 10) / 1000;
      return [0, 1, 2].map(id => {
        const { left, width, top } = element(id).style;
        return [
          seconds(left),
          Math.round((seconds(left) + seconds(width)) * 1000) / 1000,
          Number.parseFloat(top) / 22,
        ];
      });
    };
    const pointer = (on: Element, type: string, clientX: number, init: MouseEventInit = {}) =>
      on.dispatchEvent(
        new MouseEvent(type, {
          bubbles: true,
          clientX,
          buttons: type === 'pointerup' || type === 'click' ? 0 : 1,
          ...init,
        })
      );
    const press = (on: Element, clientX: number, effects: unknown = MOVES) => {
      pointer(on, 'pointerdown', clientX);
      const grab = posted.find(m => (m as { type: string }).type === 'grab') as { press: number };
      send({ type: 'grabbed', press: grab?.press, effects });
      return grab;
    };

    test('everything attached moves along, and stays exactly there after the drop', () => {
      draw(three(0, 2, 4));
      expect(press(element(1), 300)).toMatchObject({
        version,
        grab: { timeline: 0, kind: 'bar', id: 1, drag: 'move' },
      });
      pointer(element(1), 'pointermove', 350);
      expect(document.querySelector('.readout')?.textContent).toBe('2.5s..4.5s (2s)  +0.5s');
      const drawnAt = [
        [0, 2, 0],
        [2.5, 4.5, 0],
        [4.5, 6.5, 0],
      ];
      expect(onScreen()).toEqual(drawnAt);
      pointer(element(1), 'pointerup', 350);
      // The click that ends a drag does not go to the source
      pointer(element(1), 'click', 350);
      expect(posted.slice(1)).toEqual([
        {
          type: 'edit',
          version,
          grab: { timeline: 0, kind: 'bar', id: 1, drag: 'move' },
          by: 0.5,
        },
      ]);
      expect(onScreen()).toEqual(drawnAt);
      expect(document.querySelector('.readout')).toBeNull();
      // An update from before the drop does not put the bar back
      send({ ...DOC, version, timelines: [three(0, 2, 4)] });
      expect(onScreen()).toEqual(drawnAt);
      // The edited source: a longer timeline on the same scale
      send({ ...DOC, isDropped: true, version: ++version, timelines: [three(0, 2.5, 4.5)] });
      expect(onScreen()).toEqual(drawnAt);
      expect(document.querySelector<HTMLElement>('.lanes')?.dataset.duration).toBe('6');
      const fit = document.querySelector('.fit')!;
      fit.dispatchEvent(new MouseEvent('click', { bubbles: true }));
      expect(document.querySelector<HTMLElement>('.lanes')?.dataset.duration).toBe('6.5');
      expect(document.querySelector('.fit')).toBeNull();
    });

    test('dropped onto another bar it keeps its row; that bar is below it', () => {
      const alone = { ...MOVES, bars: [{ start: 1, end: 1 }, MOVES.bars[0], MOVES.bars[0]] };
      draw({ ...three(0, 2, 4), name: 'other' });
      press(element(0), 100, alone);
      pointer(element(0), 'pointermove', 250);
      pointer(element(0), 'pointerup', 250);
      const drawnAt = [
        [1.5, 3.5, 0],
        [2, 4, 1],
        [4, 6, 0],
      ];
      expect(onScreen()).toEqual(drawnAt);
      send({
        ...DOC,
        isDropped: true,
        version: ++version,
        // As the server packs them, by their start
        timelines: [
          {
            ...three(1.5, 2, 4),
            name: 'other',
            bars: [at(0, 1.5), at(1, 2, { lane: 1 }), at(2, 4)],
          },
        ],
      });
      expect(onScreen()).toEqual(drawnAt);

      // Dragged back: both are where they were
      posted.length = 0;
      press(element(0), 250, alone);
      pointer(element(0), 'pointermove', 100);
      pointer(element(0), 'pointerup', 100);
      expect(posted[1]).toMatchObject({ type: 'edit', by: -1.5 });
      expect(onScreen()).toEqual([
        [0, 2, 0],
        [2, 4, 0],
        [4, 6, 0],
      ]);
    });

    test('the bar that is dragged looks different from the press on, and so does what moves along', () => {
      draw(three(0, 2, 4));
      press(element(1), 300);
      expect(element(1).className).toContain('dragged by-move');
      pointer(element(1), 'pointermove', 350);
      const marked = () => [0, 1, 2].map(id => element(id).classList.contains('along'));
      expect(marked()).toEqual([false, true, true]);
      pointer(element(1), 'pointerup', 350);
      expect(document.querySelector('.dragged, .along, .by-move')).toBeNull();
      send({ ...DOC, isDropped: true, version: ++version, timelines: [three(0, 2.5, 4.5)] });
      press(element(1), 252);
      expect(element(1).className).toContain('dragged by-start');
      window.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' }));
      expect(document.querySelector('.dragged')).toBeNull();
    });

    test('the end of an open range: it is drawn with an end from then on', () => {
      const open = (end: number, more: Partial<GanttBar>) => ({
        ...three(0, 2, 4),
        bars: [
          at(0, 0, { end: 6, lane: 1, ...more, ...(more.open ? {} : { end }) }),
          at(1, 2),
          at(2, 4),
        ],
      });
      const still = { start: 0, end: 0 };
      draw(open(6, { open: true }));
      press(element(0), 598, { ...MOVES, bars: [{ start: 0, end: 1 }, still, still] });
      pointer(element(0), 'pointermove', 448);
      expect(document.querySelector('.readout')?.textContent).toBe('0s..4.5s (4.5s)  −1.5s');
      expect(element(0).classList.contains('open')).toBe(false);
      pointer(element(0), 'pointerup', 448);
      expect(posted[1]).toMatchObject({ type: 'edit', grab: { drag: 'end' }, by: -1.5 });
      send({ ...DOC, isDropped: true, version: ++version, timelines: [open(4.5, {})] });
      expect(onScreen()[0]).toEqual([0, 4.5, 1]);
    });

    test('a press without movement is a click', () => {
      draw(three(0, 2, 4));
      press(element(1), 300);
      pointer(element(1), 'pointermove', 302);
      pointer(element(1), 'pointerup', 302);
      pointer(element(1), 'click', 302);
      expect(posted.map(m => (m as { type: string }).type)).toEqual(['grab', 'reveal']);
    });

    test('Escape puts everything back; an update waits for the drag to end', () => {
      draw(three(0, 2, 4));
      const before = onScreen();
      press(element(1), 300);
      pointer(element(1), 'pointermove', 400);
      send({ ...DOC, fileName: 'other.eligian', version: ++version, timelines: [three(0, 2, 5)] });
      expect(document.querySelector('.file')?.textContent).toBe('main.eligian');
      window.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' }));
      expect(onScreen().slice(0, 2)).toEqual(before.slice(0, 2));
      expect(onScreen()[2]).toEqual([5, 7, 0]);
      pointer(element(1), 'pointerup', 400);
      expect(posted).toHaveLength(1);
    });

    test('a release that was missed: dropped where it was drawn, and the next drag is a new one', () => {
      draw(three(0, 2, 4));
      press(element(1), 300);
      pointer(element(1), 'pointermove', 400);
      const drawnAt = onScreen();
      pointer(element(0), 'pointermove', 50, { buttons: 0 });
      expect(onScreen()).toEqual(drawnAt);
      expect(posted[1]).toMatchObject({ type: 'edit', by: 1 });
    });

    test('a press while the edited source is on its way starts when it is back', () => {
      draw(three(0, 2, 4));
      press(element(1), 300);
      pointer(element(1), 'pointermove', 350);
      pointer(element(1), 'pointerup', 350);
      posted.length = 0;
      const again = (release: boolean) => {
        pointer(element(0), 'pointerdown', 100);
        pointer(element(0), 'pointermove', 180);
        if (release) pointer(element(0), 'pointerup', 180);
        expect(posted).toEqual([]);
      };
      document.elementFromPoint = () => element(0);
      again(true);
      send({ ...DOC, isDropped: true, version: ++version, timelines: [three(0, 2.5, 4.5)] });
      expect(posted).toMatchObject([{ type: 'grab', version, grab: { id: 0, drag: 'move' } }]);
      const alone = { ...MOVES, bars: [{ start: 1, end: 1 }, MOVES.bars[0], MOVES.bars[0]] };
      const grab = posted[0] as { press: number };
      send({ type: 'grabbed', press: grab.press, effects: alone });
      // 80 px further, snapped to nothing: 0.8 s; it was let go before, so it is dropped at once
      expect(posted[1]).toMatchObject({ type: 'edit', version, by: 0.8 });

      // Escape takes a waiting press back
      posted.length = 0;
      again(false);
      window.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' }));
      send({ ...DOC, isDropped: true, version: ++version, timelines: [three(0.8, 2.5, 4.5)] });
      expect(posted).toEqual([]);
    });

    test('dropped before the server said what moves along: the drop waits for it', () => {
      draw(three(0, 2, 4));
      pointer(element(1), 'pointerdown', 300);
      pointer(element(1), 'pointermove', 400);
      pointer(element(1), 'pointerup', 400);
      expect(posted).toHaveLength(1);
      send({ type: 'grabbed', press: (posted[0] as { press: number }).press, effects: MOVES });
      expect(posted[1]).toMatchObject({ type: 'edit', by: 1 });
      expect(onScreen()[1]).toEqual([3, 5, 0]);
    });

    test('a source that changed lets go of the bar', () => {
      draw(three(0, 2, 4));
      press(element(1), 300, null);
      pointer(element(1), 'pointermove', 400);
      expect(onScreen()[1]).toEqual([2, 4, 0]);
      expect(posted).toHaveLength(1);
    });

    test('Ctrl + wheel zooms around the pointer, and a drag is as precise as the scale', () => {
      draw({ ...three(0, 2, 4), name: 'zoom' });
      const wheel = (deltaY: number, ctrlKey: boolean) => {
        const event = new WheelEvent('wheel', { bubbles: true, cancelable: true, deltaY, ctrlKey });
        // jsdom has no clientX in the init of a WheelEvent
        Object.defineProperty(event, 'clientX', { value: 300 });
        element(1).dispatchEvent(event);
        return event.defaultPrevented;
      };
      expect(wheel(-100, false)).toBe(false);
      const scale = () => Number(document.querySelector<HTMLElement>('.lanes')?.dataset.duration);
      expect(scale()).toBe(6);
      expect(wheel(-100, true)).toBe(true);
      expect(scale()).toBe(5);
      // 3 s was at 300 of 600 px, and is at 360 of a width that shows 5 s
      expect(document.querySelector('.track')?.scrollLeft).toBeCloseTo(60, 3);
      expect(onScreen()[1]).toEqual([2, 4, 0]);
      wheel(100, true);
      expect(scale()).toBe(6);
      expect(document.querySelector('.fit')).toBeNull();
    });

    test('the first item of a sequence cannot be moved, and the view says why', () => {
      const first = three(0, 2, 4);
      draw({ ...first, bars: [at(0, 0, { kind: 'sequence', drag: ['end'] }), at(1, 2), at(2, 4)] });
      pointer(element(0), 'pointerdown', 100);
      pointer(element(0), 'pointermove', 140);
      expect(document.querySelector('.readout')?.textContent).toContain('Drag its right edge');
      pointer(element(0), 'pointerup', 140);
      pointer(element(0), 'click', 140);
      expect(document.querySelector('.readout')).toBeNull();
      expect(posted).toEqual([]);
      expect(press(element(0), 198)).toMatchObject({ grab: { drag: 'end' } });
      window.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' }));
    });

    describe('with the keyboard', () => {
      const key = (name: string, init: KeyboardEventInit = {}) => {
        const event = new KeyboardEvent('keydown', {
          key: name,
          bubbles: true,
          cancelable: true,
          ...init,
        });
        (document.activeElement ?? document.body).dispatchEvent(event);
        return event.defaultPrevented;
      };
      const focused = () => (document.activeElement as HTMLElement).dataset;
      const types = () => posted.map(m => (m as { type: string }).type);
      const answer = (effects: unknown = MOVES) => {
        const grabs = posted.filter(m => (m as { type: string }).type === 'grab');
        const { press } = grabs[grabs.length - 1] as { press: number };
        send({ type: 'grabbed', press, effects });
      };
      const help = () => document.querySelector<HTMLElement>('.help')!;
      beforeEach(() => {
        draw({ ...three(0, 2, 4), name: `keys ${version}` });
        element(1).focus();
      });

      test('Tab stops once in a timeline: where it was last; the arrows go on from there', () => {
        const stops = () =>
          Array.from(document.querySelectorAll<HTMLElement>('.bar, .route'))
            .filter(e => e.tabIndex === 0)
            .map(e => e.dataset.bar ?? `mark ${e.dataset.mark}`);
        expect(stops()).toEqual(['1']);
        expect(key('ArrowRight')).toBe(true);
        expect(stops()).toEqual(['2']);
        key('ArrowRight');
        expect(focused().bar).toBe('2');
        key('ArrowUp');
        expect(focused().mark).toBe('0');
        expect(stops()).toEqual(['mark 0']);
        expect(help().hidden).toBe(false);
        expect(help().textContent).toContain('Space: take it');
        key('Enter');
        expect(posted).toEqual([{ type: 'reveal', range: range(9), stay: false }]);
        expect(key('x')).toBe(false);
      });

      test('Space takes a bar, the arrows move it, Space lets go; the focus stays on it', () => {
        expect(key(' ')).toBe(true);
        expect(posted).toMatchObject([
          { type: 'grab', grab: { kind: 'bar', id: 1, drag: 'move' } },
        ]);
        answer();
        expect(document.querySelector('.readout')?.textContent).toBe('2s..4s (2s)  +0s');
        key('ArrowRight');
        key('ArrowRight');
        key('ArrowRight', { ctrlKey: true });
        // The mouse has nothing to do with it
        pointer(element(0), 'pointermove', 50, { buttons: 0 });
        pointer(element(0), 'pointerup', 50);
        expect(onScreen()[1]).toEqual([2.11, 4.11, 0]);
        expect(onScreen()[2]).toEqual([4.11, 6.11, 0]);
        expect(document.querySelector('.live')?.textContent).toBe('2.11s..4.11s (2s)  +0.11s');
        expect(help().textContent).toContain('Space: let go');
        key(' ');
        expect(posted[1]).toMatchObject({ type: 'edit', version, by: 0.11 });
        send({ ...DOC, isDropped: true, version: ++version, timelines: [three(0, 2.11, 4.11)] });
        expect(focused().bar).toBe('1');
      });

      test('S and E take an edge; Escape puts it back', () => {
        key('e');
        answer({ ...MOVES, bars: [MOVES.bars[0], { start: 0, end: 1 }, MOVES.bars[1]] });
        key('ArrowRight', { shiftKey: true });
        expect(onScreen()[1]).toEqual([2, 4.5, 0]);
        key('Escape');
        expect(onScreen()[1]).toEqual([2, 4, 0]);
        expect(focused().bar).toBe('1');
        key('s');
        expect(types()).toEqual(['grab', 'grab']);
        expect(posted[1]).toMatchObject({ grab: { drag: 'start' } });
        key('Escape');
      });

      test('keys that come before an answer are kept', () => {
        for (const name of [' ', 'ArrowRight', ' ', 'ArrowRight', 'e', 'ArrowLeft']) key(name);
        expect(types()).toEqual(['grab']);
        answer();
        expect(posted[1]).toMatchObject({ type: 'edit', by: 0.05 });
        expect(types()).toEqual(['grab', 'edit']);
        send({
          ...DOC,
          isDropped: true,
          version: ++version,
          timelines: [{ ...three(0, 2.05, 4.05), name: drawnName() }],
        });
        // On to the next bar, and its end
        expect(focused().bar).toBe('2');
        expect(posted[2]).toMatchObject({ type: 'grab', version, grab: { id: 2, drag: 'end' } });
        answer({ ...MOVES, bars: [MOVES.bars[0], MOVES.bars[0], { start: 0, end: 1 }] });
        expect(onScreen()[2]).toEqual([4.05, 6, 0]);
        key('Escape');
      });

      test('the focus that goes elsewhere lets go, and what cannot be taken says why', () => {
        key(' ');
        answer();
        key('ArrowRight');
        element(1).blur();
        expect(posted[1]).toMatchObject({ type: 'edit', by: 0.05 });

        const first = three(0, 2, 4);
        draw({
          ...first,
          name: 'refused',
          bars: [at(0, 0, { kind: 'sequence', drag: ['end'] }), at(1, 2), at(2, 4)],
        });
        const why = () => document.querySelector('.readout')?.textContent;
        element(0).focus();
        key(' ');
        expect(why()).toContain('E takes its end');
        key('ArrowRight');
        expect(why()).toBeUndefined();
        document.querySelector<HTMLElement>('.mark')?.focus();
        key('e');
        expect(why()).toContain('one moment');
        expect(posted).toEqual([]);
      });

      test('the item has the focus again when the view has it, also after a redraw', () => {
        // The editor takes the focus: VS Code takes it from the element first
        element(1).blur();
        const hasFocus = vi.spyOn(document, 'hasFocus').mockReturnValue(false);
        window.dispatchEvent(new Event('blur'));
        send({ ...DOC, version: ++version, timelines: [three(0, 2, 5)] });
        expect(document.activeElement).toBe(document.body);
        hasFocus.mockRestore();
        window.dispatchEvent(new Event('focus'));
        expect(focused().bar).toBe('1');
      });

      test('undo and redo are for the source', () => {
        key('z', { ctrlKey: true });
        key('Z', { ctrlKey: true, shiftKey: true });
        key('y', { ctrlKey: true });
        expect(types()).toEqual(['undo', 'redo', 'redo']);
      });

      const drawnName = () =>
        (document.querySelector('.name')?.textContent ?? '').replace(/^timeline "|"$/g, '');
    });

    test('an edge resizes, a mark is dragged by its name', () => {
      draw(three(0, 2, 4));
      pointer(element(1), 'pointermove', 398, { buttons: 0 });
      expect(element(1).style.cursor).toBe('ew-resize');
      expect(press(element(1), 398)).toMatchObject({ grab: { drag: 'end' } });
      window.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' }));

      draw(three(0, 2, 4.5));
      const none = { start: 0, end: 0 };
      press(document.querySelector('.mark span')!, 100, {
        bars: [none, none, none],
        routes: [],
        marks: [1],
      });
      pointer(document.querySelector('.mark')!, 'pointermove', 150);
      expect(document.querySelector('.readout')?.textContent).toBe('1.5s  +0.5s');
      pointer(document.querySelector('.mark')!, 'pointerup', 150);
      expect(posted[1]).toMatchObject({ grab: { kind: 'mark', id: 0, drag: 'move' }, by: 0.5 });
    });
  });

  test('an empty message', () => {
    send({ type: 'empty', message: 'Open an .eligian file' });
    expect(document.getElementById('root')?.textContent).toBe('Open an .eligian file');
  });
});
