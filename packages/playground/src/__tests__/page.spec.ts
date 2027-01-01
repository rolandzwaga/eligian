/**
 * Spec 068 phase 2: the page of the playground in a real browser. What you type changes the
 * presentation, and a program with errors leaves the last one that worked. Needs the build; without
 * a browser it is skipped, but not in CI.
 */
import { unzipSync } from 'fflate';
import { describe, expect, it } from 'vitest';
import { readLink, writeLink } from '../page/link.js';
import {
  hasBrowser,
  isTrue,
  NO_PROBLEMS,
  openPage,
  tab,
  textOf,
  type,
  usePage,
  violations,
} from './page-in-browser.js';

describe.skipIf(!hasBrowser)('the page of the playground', () => {
  usePage();

  it('plays its own program at once, without problems', async () => {
    await isTrue(`document.getElementById('scrubber').valueAsNumber > 0.2`);
    await isTrue(NO_PROBLEMS);
    expect(await textOf('#play')).toBe('Pause');
  });

  it('colours the program', async () => {
    const colourOf = (text: string) =>
      tab.evaluate<string>(`getComputedStyle([...document.querySelectorAll('#file-0 .cm-line span')]
        .find(({ textContent }) => textContent === ${JSON.stringify(text)})).color`);
    expect(await colourOf('timeline')).toBe('rgb(197, 134, 192)');
    expect(await colourOf('"Hello!"')).toBe('rgb(206, 145, 120)');
    expect(await colourOf('say')).toBe('rgb(220, 220, 170)');
  });

  it('stays where it is when the program changes', async () => {
    await tab.evaluate(`document.getElementById('play').click()`);
    await isTrue(`document.getElementById('play').textContent === 'Play'`);
    const before = await tab.evaluate<number>(`document.getElementById('scrubber').valueAsNumber`);
    // duration 9s { → duration 12s {
    await type(0, 1, '12s {', 4);
    await isTrue(`document.getElementById('scrubber').max === '12'`);
    const after = await tab.evaluate<number>(`document.getElementById('scrubber').valueAsNumber`);
    expect(after).toBeCloseTo(before, 1);
  });

  it('keeps the last version that worked, names the problem, and goes on when it is repaired', async () => {
    await type(0, 1, '15s', 5);
    await isTrue(`document.querySelectorAll('#problems .error').length > 0`);
    expect(await textOf('#problems')).toMatch(/line \d/);
    expect(await textOf('#time')).toContain('/ 12.0s');
    await type(0, 1, ' {');
    await isTrue(`document.getElementById('scrubber').max === '15'`);
    await isTrue(NO_PROBLEMS);
  });

  it('knows the classes of a stylesheet that is being changed', async () => {
    await type(0, 14, '\n  removeClass("shiny")');
    await isTrue(`document.getElementById('problems').textContent.includes('shiny')`);
    await tab.evaluate(`document.getElementById('tab-2').click()`);
    await type(2, 0, '\n.shiny { color: red; }');
    await isTrue(NO_PROBLEMS);
  });

  it('lists what nothing uses', async () => {
    await tab.evaluate(`document.getElementById('tab-0').click()`);
    await type(0, 0, '\nconst left = 1');
    await isTrue(
      `document.getElementById('problems').textContent.includes("Nothing uses the constant 'left'")`
    );
    await type(0, 1, '', '\nconst left = 1'.length);
    await isTrue(NO_PROBLEMS);
  });

  it('lists what the checks of a program find, and a comment keeps it quiet', async () => {
    await type(0, 14, '\n  setElementAttributes({ src: "./none.png" })');
    await isTrue(
      `/^Warning, line 16 .*none.png/.test(document.getElementById('problems').textContent)`
    );
    await type(0, 14, '\n  // eligian-ignore asset-file-missing');
    await isTrue(NO_PROBLEMS);
  });

  it('shows an operation that fails while it plays, at its line', async () => {
    await tab.evaluate(`document.getElementById('tab-0').click()`);
    await type(0, 14, '\n  loadJson("https://127.0.0.1:1/nothing.json")');
    await isTrue(`document.getElementById('time').textContent.endsWith('/ 15.0s')`);
    await tab.evaluate(`document.getElementById('play').click()`);
    await isTrue(`/While playing, line 16/.test(document.getElementById('problems').textContent)`);
  });

  it('keeps the changes for the next visit, until you start again', async () => {
    await openPage('');
    await isTrue(`document.getElementById('scrubber').max === '15'`);
    await isTrue(`!document.getElementById('again').hidden`);
    await tab.evaluate('window.confirm = () => true');
    const loaded = tab.once('Page.loadEventFired');
    await tab.evaluate(`document.getElementById('again').click()`);
    await loaded;
    await isTrue(`document.getElementById('scrubber').max === '9'`);
    await isTrue(`document.getElementById('again').hidden`);
  });

  it('formats a file', async () => {
    await isTrue(NO_PROBLEMS);
    await type(0, 1, '      ');
    const line = `document.querySelectorAll('#file-0 .cm-line')[1].textContent`;
    await isTrue(`${line}.endsWith('{      ')`);
    await tab.evaluate(`document.getElementById('format').click()`);
    await isTrue(`${line}.endsWith('{')`);
  });

  it('can be left with the Tab key, and has nothing that axe-core finds', async () => {
    await type(0, 0, '');
    const key = { key: 'Tab', code: 'Tab', windowsVirtualKeyCode: 9 };
    await tab.send('Input.dispatchKeyEvent', { type: 'rawKeyDown', ...key });
    await tab.send('Input.dispatchKeyEvent', { type: 'keyUp', ...key });
    expect(await tab.evaluate(`document.activeElement.closest('.cm-editor') === null`)).toBe(true);
    expect(await violations()).toEqual([]);
  });

  const SHARED = {
    name: 'My talk',
    program: 'main.eligian',
    files: {
      'main.eligian': `layout "./layout.html"
timeline "mine" in "#stage" using raf duration 4s {
  at 0s.. target "#stage" [ setElementText("Hé, daar") ]
}
`,
      'layout.html': '<div id="stage"></div>',
    },
    media: ['race/race.mp4'],
  };

  it('asks before it plays the program of a link', async () => {
    await openPage(`#${await writeLink(SHARED)}`);
    await isTrue(`document.getElementById('shared').open`);
    expect(await textOf('#shared-name')).toBe('My talk');
    expect(await tab.evaluate(`document.querySelectorAll('.cm-editor').length`)).toBe(0);
    await tab.evaluate(`document.querySelector('#shared [value="open"]').click()`);
    await isTrue(`document.getElementById('scrubber').max === '4'`);
    await isTrue(NO_PROBLEMS);
  });

  it('copies a link with the program as it is now', async () => {
    await tab.evaluate(`navigator.clipboard.writeText = async text => { window.copied = text }`);
    await type(0, 0, ' // mine');
    await tab.evaluate(`document.getElementById('share').click()`);
    await isTrue(`document.getElementById('message').textContent === 'The link is copied.'`);
    const link = await tab.evaluate<string>('window.copied');
    const shared = await readLink(new URL(link).hash.slice(1));
    expect(shared?.files['main.eligian']).toMatch(/^layout ".\/layout.html" \/\/ mine\n/);
    expect(shared?.media).toEqual(SHARED.media);
  });

  it('downloads a project that npm understands, with the media', async () => {
    await tab.evaluate(`URL.createObjectURL = blob => {
      window.zip = blob.arrayBuffer().then(bytes => [...new Uint8Array(bytes)].slice(0));
      return '#';
    };
    HTMLAnchorElement.prototype.click = function () { window.zipName = this.download };`);
    const isSmall = `fetch = (load => address => load(address.replace('race/race.mp4', 'race/scene.html')))(fetch)`;
    await tab.evaluate(`window.${isSmall};undefined`);
    await tab.evaluate(`document.getElementById('download').click()`);
    await isTrue(`window.zipName === 'my-talk.zip'`);
    const files = unzipSync(Uint8Array.from(await tab.evaluate<number[]>('window.zip')));
    expect(Object.keys(files).sort()).toEqual(
      ['README.md', 'layout.html', 'main.eligian', 'package.json', 'race/race.mp4'].sort()
    );
    const { name, scripts } = JSON.parse(new TextDecoder().decode(files['package.json']));
    expect(name).toBe('my-talk');
    expect(scripts.build).toBe('eligian main.eligian --bundle --force');
  });

  it('says that a link is not complete, and opens its own program', async () => {
    await openPage(`#${(await writeLink(SHARED)).slice(0, -20)}`);
    await isTrue(NO_PROBLEMS);
    expect(await textOf('#message')).toContain('not complete');
    expect(await tab.evaluate(`document.getElementById('shared').open`)).toBe(false);
  });

  it('shows the code or the result on a phone, and has the characters above the keyboard', async () => {
    const phone = { width: 390, height: 664, deviceScaleFactor: 1, mobile: true };
    await tab.send('Emulation.setDeviceMetricsOverride', phone);
    await tab.send('Emulation.setTouchEmulationEnabled', { enabled: true });
    await openPage('');
    const isVisible = (selector: string) =>
      tab.evaluate<boolean>(
        `document.querySelector('${selector}').checkVisibility({ visibilityProperty: true })`
      );
    await isTrue(`document.getElementById('play').textContent === 'Pause'`);
    expect([await isVisible('#stage'), await isVisible('#files')]).toEqual([true, false]);

    await tab.evaluate(`document.getElementById('view-code').click()`);
    expect([await isVisible('#stage'), await isVisible('#files')]).toEqual([false, true]);
    await isTrue(`document.getElementById('play').textContent === 'Play'`);

    // A bracket gets its other half, as with a keyboard
    await type(0, 14, '\n  wait');
    expect(await isVisible('#keys')).toBe(true);
    await tab.evaluate(
      `[...document.querySelectorAll('#keys button')].find(b => b.textContent === '(').click()`
    );
    expect(
      await tab.evaluate(`document.querySelectorAll('#file-0 .cm-line')[15].textContent`)
    ).toBe('  wait()');
    await isTrue(`/problem/.test(document.getElementById('view-result').textContent)`);

    await tab.evaluate(`document.getElementById('view-result').click()`);
    await isTrue(`document.getElementById('play').textContent === 'Pause'`);
    await tab.evaluate(`document.querySelector('#problems button').click()`);
    expect(await isVisible('#files')).toBe(true);
    expect(await tab.evaluate('document.documentElement.scrollWidth')).toBe(390);

    // The files stay in reach in the middle of a long one, and another one starts at its top
    await openPage('?example=film');
    // Before the example is there, the buttons do nothing
    await isTrue(`document.querySelector('[role="tab"]') !== null`);
    await tab.evaluate(`document.getElementById('view-code').click()`);
    await isTrue('scrollTo(0, 900), scrollY > 500');
    expect(
      await tab.evaluate(`document.getElementById('tab-row').getBoundingClientRect().top`)
    ).toBe(52);
    await tab.evaluate(`(() => {
      const list = document.getElementById('file-list');
      list.value = [...list.options].find(({ text }) => text === 'film.locales.json').value;
      list.dispatchEvent(new Event('change'));
    })()`);
    // Its first line is in sight, under the row of files
    await isTrue(`(top => top >= 96 && top < 300)(
      [...document.querySelectorAll('.file')].find(file => !file.hidden).getBoundingClientRect().top
    )`);
    expect(await textOf('[role="tab"][aria-selected="true"]')).toBe('film.locales.json');
  });
});
