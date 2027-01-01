/** Spec 068 phase 4: host modules, two programs that talk, and your own pictures, in a browser */
import { unzipSync } from 'fflate';
import { describe, expect, it, vi } from 'vitest';
import {
  hasBrowser,
  isTrue,
  NO_PROBLEMS,
  openPage,
  requested,
  tab,
  textOf,
  type,
  usePage,
  violations,
} from './page-in-browser.js';

const PROBLEMS = `document.getElementById('problems').textContent`;

/** Opens the tab of a file and gives its number */
const openFile = (name: string) =>
  tab.evaluate<number>(`(() => {
    const tabs = [...document.querySelectorAll('[role="tab"]')];
    const i = tabs.findIndex(({ textContent }) => textContent === ${JSON.stringify(name)});
    tabs[i].click();
    return i;
  })()`);

/** Chooses files in the dialog, as pictures of one colour that the page draws */
const choose = (...files: readonly { name: string; type: string; width: number }[]) =>
  tab.evaluate(`(async () => {
    const chosen = new DataTransfer();
    for (const { name, type, width } of ${JSON.stringify(files)}) {
      const canvas = document.createElement('canvas');
      canvas.width = width;
      canvas.height = width / 2;
      canvas.getContext('2d').fillRect(0, 0, width, width);
      const blob = await new Promise(done => canvas.toBlob(done, type));
      chosen.items.add(new File([blob], name, { type }));
    }
    const input = document.getElementById('picture-file');
    input.files = chosen.files;
    input.dispatchEvent(new Event('change'));
  })()`);

const pictures = `[...document.querySelectorAll('#picture-list span')].map(s => s.textContent).join()`;

/** What the database of the browser has, or which step gets no answer, and what still answers then */
const STORED = `(async () => {
  let step = 'open';
  const within = (ms, answer) =>
    Promise.race([answer, new Promise(late => setTimeout(late, ms, 'no answer'))]);
  const done = request => new Promise((resolve, reject) => {
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
    request.onblocked = () => { step += ' (blocked)'; };
  });
  const count = async () => {
    const opening = indexedDB.open('eligian-playground', 1);
    opening.onupgradeneeded = () => opening.transaction.abort();
    const database = await done(opening);
    step = 'read';
    const all = await done(database.transaction('pictures').objectStore('pictures').getAll());
    database.close();
    return Object.keys(all[0] ?? {}).length + ' pictures';
  };
  const answer = await within(2000, count().catch(String));
  if (answer !== 'no answer') return answer;
  const others = {
    databases: indexedDB.databases().then(all => all.length),
    other: done(indexedDB.open('another')).then(() => 'opens'),
    estimate: navigator.storage.estimate().then(({ usage, quota }) => usage + ' of ' + quota),
  };
  const rest = await Promise.all(
    Object.entries(others).map(async ([name, one]) => name + ': ' + (await within(1000, one.catch(String))))
  );
  return ['no answer at ' + step, ...rest, navigator.userAgent].join('; ');
})()`;

describe.skipIf(!hasBrowser)('the playground, beyond one program and its text', () => {
  usePage();

  it('names the line in a host module that is wrong, and goes on when it is repaired', async () => {
    await openPage('?example=keys');
    await isTrue(NO_PROBLEMS);
    const host = await openFile('host.ts');
    await type(host, 5, 'const = 3;');
    await isTrue(`${PROBLEMS}.startsWith('Error, host.ts, line 6 ')`);
    await type(host, 5, '', 10);
    await isTrue(NO_PROBLEMS);
  });

  it('says that a package is not there', async () => {
    const host = await openFile('host.ts');
    await type(host, 5, "import { Scene } from 'three'; new Scene();");
    await isTrue(`/host.ts, line 6 The playground does not have .*"three"/.test(${PROBLEMS})`);
  });

  it('says which name a host module does not export', async () => {
    await openPage('?example=globe');
    await isTrue(NO_PROBLEMS);
    await type(await openFile('main.eligian'), 12, '\n  function nothing');
    await isTrue(`${PROBLEMS}.includes('does not export functions.nothing')`);
  });

  it('loads GSAP only for a program that uses it, with the plugins of its host module', async () => {
    expect(requested.filter(file => file.startsWith('dist/'))).toEqual([]);
    await openPage('?example=cards');
    await isTrue(NO_PROBLEMS);
    await vi.waitFor(() => expect(requested).toContain('dist/Flip.min.js'));
    expect(requested.filter(file => file.startsWith('dist/'))).toEqual([
      'dist/gsap.min.js',
      'dist/Flip.min.js',
    ]);
  });

  it('can animate with GSAP without a host module', async () => {
    await openPage('');
    await isTrue(NO_PROBLEMS);
    const before = requested.length;
    await type(0, 2, '\n  at 0s..1s [ selectElement("#words") tween({ opacity: 0 }) ] [ ]');
    await vi.waitFor(() => expect(requested.slice(before)).toContain('dist/gsap.min.js'), 10_000);
    await isTrue(NO_PROBLEMS);
    await tab.evaluate(`localStorage.clear()`);
  });

  it('passes the messages of two programs on', async () => {
    await openPage('?example=live');
    await tab.evaluate(`window.passed = [];
      addEventListener('message', ({ source, data }) => {
        if (data.type !== 'relay') return;
        const isSecond = source === document.getElementById('second').contentWindow;
        window.passed.push((isSecond ? 'phone ' : 'stage ') + JSON.stringify(data.message));
      });undefined`);
    await isTrue(NO_PROBLEMS);
    // The buttons of the phone are there after the question of the big screen
    await isTrue(`(async () => {
      const { left, top, width, height } = document.getElementById('second').getBoundingClientRect();
      window.at = [left + width * 0.3, top + height * 0.6];
      return width > 200;
    })()`);
    const [x, y] = await tab.evaluate<[number, number]>('window.at');
    await expect
      .poll(
        async () => {
          const button = { x, y, button: 'left', clickCount: 1 };
          await tab.send('Input.dispatchMouseEvent', { type: 'mousePressed', ...button });
          await tab.send('Input.dispatchMouseEvent', { type: 'mouseReleased', ...button });
          return tab.evaluate(
            `window.passed.some(m => m.startsWith('phone ') && m.includes('"A"'))`
          );
        },
        { timeout: 10_000, interval: 300 }
      )
      .toBe(true);
  });

  it('reports what is wrong in the second program', async () => {
    await type(await openFile('phone.eligian'), 6, ' oops');
    await isTrue(`${PROBLEMS}.includes('phone.eligian')`);
  });

  it('takes your own pictures, makes a photo smaller, and gives each a name of its own', async () => {
    await openPage('');
    await isTrue(NO_PROBLEMS);
    // Nobody had a picture until now: leaving a page that opens its database can lock that
    expect(await tab.evaluate('indexedDB.databases().then(all => all.length)')).toBe(0);
    await tab.evaluate(`document.getElementById('open-pictures').click()`);
    await choose(
      { name: 'Mijn hond é.png', type: 'image/png', width: 40 },
      { name: 'mijn hond e.PNG', type: 'image/png', width: 40 },
      { name: 'Foto.JPG', type: 'image/jpeg', width: 4000 }
    );
    await isTrue(`${pictures} === 'mijn-hond-e.png,mijn-hond-e-2.png,foto.jpg'`);
    await isTrue(`document.querySelectorAll('#picture-list img')[2].naturalWidth === 1600`);
    expect(await textOf('#picture-problem')).toBe('');
    expect(await violations()).toEqual([]);
  });

  it('says so when a file is no picture', async () => {
    await tab.evaluate(`(() => {
      const chosen = new DataTransfer();
      chosen.items.add(new File(['no'], 'note.heic', { type: 'image/heic' }));
      const input = document.getElementById('picture-file');
      input.files = chosen.files;
      input.dispatchEvent(new Event('change'));
    })()`);
    await isTrue(`document.getElementById('picture-problem').textContent.includes('note.heic')`);
  });

  it('puts one in the code, and keeps them for the next visit', async () => {
    await tab.evaluate(`document.querySelector('#pictures [value=""]').click()`);
    const layout = await openFile('layout.html');
    await type(layout, 0, '');
    await tab.evaluate(`document.querySelector('#picture-list button').click()`);
    const line = `document.querySelector('#file-${layout} .cm-line').textContent`;
    await isTrue(`${line}.endsWith('<img src="./mijn-hond-e.png" alt="">')`);
    await isTrue(`(localStorage.getItem('eligian-playground:') ?? '').includes('mijn-hond-e.png')`);
    await vi.waitFor(async () => expect(await tab.evaluate(STORED)).toBe('3 pictures'), {
      timeout: 30_000,
      interval: 500,
    });
    await openPage('');
    await isTrue(NO_PROBLEMS);
    await isTrue(`${pictures} === 'mijn-hond-e.png,mijn-hond-e-2.png,foto.jpg'`);
  });

  it('opens without them when the browser is slow, and adds them when they come', async () => {
    const { identifier } = await tab.send<{ identifier: string }>(
      'Page.addScriptToEvaluateOnNewDocument',
      {
        source: `
          const answers = [];
          window.answerNow = () => answers.forEach(answer => answer());
          const { get } = IDBObjectStore.prototype;
          IDBObjectStore.prototype.get = function (key) {
            const real = get.call(this, key);
            const late = {};
            real.onsuccess = () => {
              late.result = real.result;
              answers.push(() => late.onsuccess());
            };
            return late;
          };`,
      }
    );
    await openPage('');
    await isTrue(NO_PROBLEMS);
    expect(await tab.evaluate(pictures)).toBe('');
    await tab.evaluate('answerNow()');
    await isTrue(`${pictures} === 'mijn-hond-e.png,mijn-hond-e-2.png,foto.jpg'`);
    await tab.send('Page.removeScriptToEvaluateOnNewDocument', { identifier });
  });

  it('has them in the download, and says that a link leaves them out', async () => {
    await tab.evaluate(`navigator.clipboard.writeText = async () => {};
      URL.createObjectURL = blob => {
        window.zip = blob.arrayBuffer().then(bytes => [...new Uint8Array(bytes)]);
        return '#';
      };
      HTMLAnchorElement.prototype.click = () => {};undefined`);
    await tab.evaluate(`document.getElementById('share').click()`);
    await isTrue(
      `/pictures are not in the link/.test(document.getElementById('message').textContent)`
    );
    await tab.evaluate(`document.getElementById('download').click()`);
    await isTrue(
      `document.getElementById('message').textContent.includes('.zip has your program')`
    );
    const files = unzipSync(Uint8Array.from(await tab.evaluate<number[]>('window.zip')));
    // JPEG starts with FF D8
    expect([...files['foto.jpg']!.slice(0, 2)]).toEqual([0xff, 0xd8]);
  });

  it('starts again without them', async () => {
    await tab.evaluate('window.confirm = () => true');
    const loaded = tab.once('Page.loadEventFired');
    await tab.evaluate(`document.getElementById('again').click()`);
    await loaded;
    await isTrue(NO_PROBLEMS);
    await isTrue(`document.getElementById('again').hidden`);
    expect(await tab.evaluate(pictures)).toBe('');
  });

  it('opens when the database of the browser never answers', async () => {
    await tab.evaluate(`localStorage.setItem('eligian-playground:#pictures', 'yes')`);
    const source = 'IDBFactory.prototype.open = () => ({});';
    const { identifier } = await tab.send<{ identifier: string }>(
      'Page.addScriptToEvaluateOnNewDocument',
      { source }
    );
    await openPage('');
    await isTrue(NO_PROBLEMS);
    await tab.send('Page.removeScriptToEvaluateOnNewDocument', { identifier });
  });
});
