import { metadata } from 'eligius/metadata';
import $ from 'jquery';
import { afterEach, beforeEach, describe, expect, test } from 'vitest';
import { changedAttribute } from '../agent/change-text.js';
import { CHANGES_NO_ELEMENT, ElementHistory } from '../agent/element-history.js';
import type { TracedOperation } from '../protocol.js';
import { settle } from './engine-fixture.js';

type Mutable<T> = { -readonly [K in keyof T]: T[K] };

let lastSeq = 0;
const traced = (name: string) =>
  ({
    seq: ++lastSeq,
    name,
    actionId: 'a',
    actionName: 'action',
    phase: 'start',
    index: 0,
    position: 3,
    status: 'running',
    error: null,
  }) as unknown as Mutable<TracedOperation>;

describe('element history', () => {
  let history: ElementHistory;
  let box: HTMLElement;

  beforeEach(async () => {
    document.body.innerHTML = '<div id="box" class="a"><p id="text">one</p></div>';
    box = document.getElementById('box')!;
    history = new ElementHistory(document, () => ({ timeline: 'intro', position: 7 }));
    history.start();
  });
  afterEach(() => {
    history.stop();
    document.body.innerHTML = '';
  });

  /** An operation from its call to its end */
  const run = (name: string, selected: Element | null, work: () => void) => {
    const operation = traced(name);
    history.begin(operation, selected ? { selectedElement: $(selected) } : {});
    work();
    history.end();
    operation.status = 'done';
    return operation;
  };
  /** `name: what text ×times`, oldest first */
  const of = (element: Element) =>
    history
      .of(element)
      .entries.map(({ operation, changes }) =>
        [
          operation?.name ?? 'outside',
          ...changes.map(({ what, text, times }) => `${what} ${text} ×${times}`),
        ].join('; ')
      );

  test('a change goes to the operation that made it, the others are outside', () => {
    box.title = 'before';
    run('addClass', box, () => box.classList.add('b'));
    box.title = 'after';
    expect(of(box)).toEqual([
      'outside; title "before" ×1',
      'addClass; class +b ×1',
      'outside; title "before" → "after" ×1',
    ]);
    expect(history.of(box).entries.map(({ position }) => position)).toEqual([7, 3, 7]);
  });

  test('an operation that had the element selected is listed without a change', () => {
    run('addClass', box, () => box.classList.add('a'));
    run('selectElement', box, () => {});
    run('getTextContent', box, () => {});
    expect(of(box)).toEqual(['addClass']);
  });

  test('the last writer is the one that wrote last, not the one that started last', async () => {
    const animate = traced('animate');
    history.begin(animate, { selectedElement: $(box) });
    box.style.opacity = '0.1';
    await settle();
    run('setStyle', box, () => (box.style.opacity = '0.9'));
    box.style.opacity = '0.5';
    await settle();

    expect(history.lastWriters(box).get('style')?.name).toBe('animate');
    expect(of(box).map(text => text.split(';')[0])).toEqual(['setStyle', 'animate']);
  });

  test('a text is of who wrote last in the element or in one inside it', () => {
    run('setElementContent', box, () => (box.innerHTML = '<p>one <b>x</b></p>'));
    const inner = box.querySelector('b')!;
    run('setElementText', inner, () => (inner.textContent = 'two'));
    expect(history.lastWriters(box).get('text')?.name).toBe('setElementText');

    run('setElementContent', box, () => (box.innerHTML = 'three'));
    expect(history.lastWriters(box).get('text')?.name).toBe('setElementContent');
  });

  test('content, texts and new elements', () => {
    const operation = run('setElementContent', box, () => {
      box.innerHTML = '<section><b>new</b></section>\n ';
    });
    expect(of(box)).toEqual(['setElementContent; content +<section>, −<p#text> ×1']);
    const inner = box.querySelector('b')!;
    expect(of(inner)).toEqual(['setElementContent; inserted as a part of <section> ×1']);
    expect(history.of(inner).entries[0].operation?.seq).toBe(operation.seq);

    inner.firstChild!.nodeValue = 'newer';
    expect(of(inner)[1]).toBe('outside; text "new" → "newer" ×1');

    // White space between elements is no text
    box.lastChild!.nodeValue = '\n\n';
    expect(of(box)).toHaveLength(1);
  });

  test('an element that moves was removed and inserted', () => {
    const text = document.getElementById('text')!;
    run('reparentElement', text, () => document.body.append(text));
    expect(of(text)).toEqual([
      'reparentElement; removed from <div#box.a> ×1; inserted in <body> ×1',
    ]);
  });

  test('a called operation gets its own change, not the one that called it', () => {
    const call = traced('startAction');
    history.begin(call, { selectedElement: $(box) });
    run('addClass', box, () => box.classList.add('b'));
    history.end();
    expect(of(box)).toEqual(['addClass; class +b ×1']);
  });

  test('an animation gets what it changes over time, as one change', async () => {
    const operation = traced('animate');
    history.begin(operation, { selectedElement: $(box) });
    await settle();
    for (const opacity of ['0.2', '0.6', '1']) {
      box.style.opacity = opacity;
      await settle();
    }
    // Another operation in the meantime, and a change inside the animated element
    run('addClass', box, () => box.classList.add('b'));
    document.getElementById('text')!.title = 'inside';
    await settle();
    expect(of(box)).toEqual(['animate; style opacity: 1 ×3', 'addClass; class +b ×1']);
    expect(of(document.getElementById('text')!)).toEqual(['outside; title "inside" ×1']);

    history.end();
    operation.status = 'done';
    box.style.opacity = '0';
    expect(of(box)[2]).toBe('outside; style opacity: 1 → 0 ×1');
  });

  test('GSAP goes on after its operation: styles of a tween, everything in a choreography', () => {
    const text = document.getElementById('text')!;
    run('tween', text, () => {});
    text.style.opacity = '0.5';
    text.className = 'by-a-controller';
    expect(of(text)).toEqual([
      'tween; style opacity: 0.5 ×1',
      'outside; class +by-a-controller ×1',
    ]);

    run('runChoreography', box, () => {});
    const word = document.createElement('i');
    text.append(word);
    expect(of(word)).toEqual(['runChoreography; inserted in <p#text.by-a-controller> ×1']);
  });

  test('keeps the last 200 entries, and says that there were more', () => {
    for (let index = 0; index < 201; index++) {
      run('toggleClass', box, () => box.classList.toggle('b'));
    }
    const { entries, missed } = history.of(box);
    expect(entries).toHaveLength(200);
    expect(missed).toBe(true);
  });

  test('sees nothing after it stopped', () => {
    history.stop();
    box.title = 'late';
    expect(of(box)).toEqual([]);
  });

  test('every operation of Eligius that uses the selected element can be in a history', () => {
    const readers = [
      'getAttributesFromElement',
      'getControllerFromElement',
      'getElementDimensions',
      'getFormData',
      'getTextContent',
      'isElementInViewport',
      'scrollToElement',
      'validateForm',
    ];
    const names = Object.keys(metadata);
    const uses = (name: string) => {
      const entry = (metadata as Record<string, unknown>)[name];
      const { dependentProperties } = (typeof entry === 'function' ? entry() : entry) as {
        dependentProperties?: readonly string[];
      };
      return dependentProperties?.includes('selectedElement') ?? false;
    };
    // `customFunction` can do anything with it
    const expected = names.filter(name => !uses(name) && name !== 'customFunction');
    expect([...CHANGES_NO_ELEMENT].sort()).toEqual([...expected, ...readers].sort());
  });
});

describe('the text of a change', () => {
  test('classes and styles by what is different', () => {
    expect(changedAttribute('class', 'a b', 'b  c')).toBe('+c, −a');
    expect(changedAttribute('class', 'a b', 'b a')).toBe('the same again');
    expect(
      changedAttribute(
        'style',
        'opacity: 0; color: red; background: url(data:a;b)',
        'opacity: 1; background: url(data:a;b); top: 2px;'
      )
    ).toBe('opacity: 0 → 1, color removed (was red), top: 2px');
  });

  test('a semicolon in quotes or brackets, and a text without declarations', () => {
    expect(
      changedAttribute('style', `content: "a;b"; quotes: 'c;d'`, `content: "a;x"; quotes: 'c;d'`)
    ).toBe('content: "a;b" → "a;x"');
    expect(changedAttribute('style', ';; : 1; none', 'top: 1px')).toBe('top: 1px');
  });

  test('other attributes with the old and the new value', () => {
    expect(changedAttribute('src', null, 'a.png')).toBe('"a.png"');
    expect(changedAttribute('src', 'a.png', 'b.png')).toBe('"a.png" → "b.png"');
    expect(changedAttribute('src', 'a.png', null)).toBe('removed (was "a.png")');
  });
});
