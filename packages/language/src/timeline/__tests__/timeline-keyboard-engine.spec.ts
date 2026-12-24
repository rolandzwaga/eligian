// @vitest-environment jsdom
// jsdom: the compiled configuration is played by the real Eligius engine, with real key presses.
/**
 * `using keyboard`: the Eligius engine drives a compiled keyboard timeline with a
 * KeyboardStepSource, and the arrow keys move it.
 */
import { Effect } from 'effect';
import { EligiusResourceImporter, EngineFactory } from 'eligius';
import { EmptyFileSystem } from 'langium';
import { parseHelper } from 'langium/test';
import { afterEach, describe, expect, test } from 'vitest';
import { emitJSON, optimize, transformAST, typeCheck } from '../../compiler/pipeline.js';
import { createEligianServices } from '../../eligian-module.js';
import type { Program } from '../../generated/ast.js';

/** Three slides of 5 seconds; the end block of each hides it again. */
const SLIDES = ['a', 'b', 'c']
  .map(
    (id, index) => `at ${index * 5}s..${index * 5 + 5}s [
      selectElement("#${id}") addClass("on")
    ] [
      selectElement("#${id}") removeClass("on")
    ]`
  )
  .join('\n');

type Engine = ReturnType<EngineFactory['createEngine']>['engine'];

describe('the engine plays a compiled keyboard timeline', () => {
  let engine: Engine | undefined;

  afterEach(async () => {
    await engine?.destroy();
    engine = undefined;
  });

  /**
   * Compiles and starts a deck. Like the bundle, the preview and smoke, it then seeks to where the
   * timeline stands (`sync`), since the source reports no position until a key moves it.
   */
  async function start(
    header: string,
    body = SLIDES,
    options: { sync?: boolean } = {}
  ): Promise<string> {
    document.body.innerHTML = '<div id="app"></div>';
    const parse = parseHelper<Program>(createEligianServices(EmptyFileSystem).Eligian);
    const doc = await parse(`timeline "deck" in "#stage" using ${header} { ${body} }`);
    expect(doc.parseResult.parserErrors).toEqual([]);
    const config = await Effect.runPromise(
      transformAST(doc.parseResult.value).pipe(
        Effect.flatMap(typeCheck),
        Effect.flatMap(optimize),
        Effect.flatMap(emitJSON)
      )
    );
    const runnable = {
      ...config,
      containerSelector: '#app',
      layoutTemplate: '<div id="stage"><p id="a"></p><p id="b"></p><p id="c"></p></div>',
    };
    engine = new EngineFactory(new EligiusResourceImporter(), window).createEngine(runnable).engine;
    const source = await engine.init();
    await engine.start();
    if (options.sync !== false) await engine.seek(engine.position);
    return source.constructor.name;
  }

  /** Presses a key, and gives the operations it starts the time to finish. */
  async function press(key: string, init: KeyboardEventInit = {}) {
    for (const type of ['keydown', 'keyup']) {
      document.body.dispatchEvent(new KeyboardEvent(type, { key, bubbles: true, ...init }));
    }
    await new Promise(resolve => setTimeout(resolve, 20));
  }

  const shown = () => [...document.querySelectorAll('.on')].map(element => element.id);

  test('Right and Left move one step, forwards and back', async () => {
    expect(await start('keyboard step 5s')).toBe('KeyboardStepSource');
    expect(shown()).toEqual(['a']);

    await press('ArrowRight');
    expect(engine?.position).toBe(5);
    expect(shown()).toEqual(['b']);

    await press('ArrowRight');
    expect(shown()).toEqual(['c']);

    await press('ArrowLeft');
    expect(engine?.position).toBe(5);
    expect(shown()).toEqual(['b']);
  });

  // When this fails, Eligius reports the position at the start: remove the seek after `start` from
  // the bundle (KEYBOARD_START_SNIPPET), the preview, smoke's scenario and this file.
  test('Eligius itself shows nothing before the first key press', async () => {
    await start('keyboard step 5s', SLIDES, { sync: false });
    await new Promise(resolve => setTimeout(resolve, 100));
    expect(shown()).toEqual([]);
  });

  test('time stands still between key presses', async () => {
    await start('keyboard step 5s');
    await new Promise(resolve => setTimeout(resolve, 300));
    expect(engine?.position).toBe(0);
  });

  test('without a step a key press moves one second', async () => {
    await start('keyboard');
    await press('ArrowRight');
    expect(engine?.position).toBe(1);
  });

  test('without loop the keys stop at both ends', async () => {
    await start('keyboard step 10s duration 15s');
    await press('ArrowLeft');
    expect(engine?.position).toBe(0);
    await press('ArrowRight');
    await press('ArrowRight');
    expect(engine?.position).toBe(15);
    await press('ArrowRight');
    expect(engine?.position).toBe(15);
    await press('ArrowLeft');
    expect(engine?.position).toBe(5);
  });

  test('with loop the end is shown first; the next press goes to the start', async () => {
    await start('keyboard step 5s loop');
    await press('End');
    expect(engine?.position).toBe(15);
    await press('ArrowRight');
    expect(engine?.position).toBe(0);
    expect(shown()).toEqual(['a']);
    await press('ArrowLeft');
    expect(engine?.position).toBe(15);
  });

  test('Shift + Right moves ten steps', async () => {
    await start('keyboard step 500ms');
    await press('ArrowRight', { shiftKey: true });
    expect(engine?.position).toBe(5);
    expect(shown()).toEqual(['b']);
  });

  test('Up and Down go to the previous and the next route', async () => {
    await start(
      'keyboard step 1s',
      `route "one" at 0s route "three" at 10s route "two" at 5s ${SLIDES}`
    );
    await press('ArrowDown');
    expect(engine?.position).toBe(5);
    await press('ArrowDown');
    expect(engine?.position).toBe(10);
    expect(shown()).toEqual(['c']);
    await press('ArrowDown');
    expect(engine?.position).toBe(10);
    await press('ArrowUp');
    expect(engine?.position).toBe(5);
    expect(shown()).toEqual(['b']);
  });

  test('without routes Up and Down keep scrolling the page', async () => {
    await start('keyboard step 5s');
    const event = new KeyboardEvent('keydown', {
      key: 'ArrowDown',
      bubbles: true,
      cancelable: true,
    });
    document.body.dispatchEvent(event);
    expect(event.defaultPrevented).toBe(false);
    expect(engine?.position).toBe(0);
  });
});
