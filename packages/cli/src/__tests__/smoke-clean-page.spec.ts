/** Smoke: any value can be logged or rejected with, and every engine starts with a clean page. */
import { spawnSync } from 'node:child_process';
import * as fs from 'node:fs';
import * as os from 'node:os';
import * as path from 'node:path';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { describe as describeValue } from '../smoke/describe.js';
import { smokeFile } from '../smoke/smoke-command.js';
import { builtCli } from './fresh-bundle.js';

const circular: Record<string, unknown> = {};
circular.self = circular;

describe('a value as text', () => {
  it.each([
    [undefined, 'undefined'],
    [null, 'null'],
    ['text', 'text'],
    [new Error('boom'), 'boom'],
    [{ a: 1 }, '{"a":1}'],
    [Object.create(null), '{}'],
    [1n, '1n'],
    [circular, '<ref *1> { self: [Circular *1] }'],
  ])('%#', (value, text) => {
    expect(describeValue(value)).toBe(text);
  });
});

describe('smoke with a host module', () => {
  let dir: string;
  const smoke = (operation: string, options = {}, next = '') => {
    const file = path.join(dir, `${operation}.eligian`);
    fs.writeFileSync(
      file,
      `layout "./layout.html"
styles "./style.css"
extensions "./host.ts" { operation ${operation}() }
timeline "One" in "#box" using raf {
  at 0s..10s [ selectElement("#box") ] []
  at 5s.. [ ${operation}() ${next} ]
}
`
    );
    return smokeFile(file, { format: 'json', strict: false, cwd: dir, ...options });
  };

  beforeAll(() => {
    dir = fs.mkdtempSync(path.join(os.tmpdir(), 'eligian-smoke-page-'));
    fs.writeFileSync(path.join(dir, 'layout.html'), '<div id="box"><p id="late">x</p></div>');
    fs.writeFileSync(path.join(dir, 'style.css'), '.dark #late { display: none; }\n#box {}\n');
    fs.writeFileSync(
      path.join(dir, 'host.ts'),
      `const box = () => document.getElementById('box')!;
export const operations = {
  reject(data: object) { Promise.reject(); return data; },
  circular(data: object) { const a: any = {}; a.a = a; console.warn(a); return data; },
  timer(data: object) { setTimeout(() => { throw new Error('in a timer'); }); return data; },
  frame(data: object) { requestAnimationFrame(() => { throw new Error('in a frame'); }); return data; },
  listener(data: object) { box().onclick = () => { throw new Error('in a listener'); }; box().click(); return data; },
  easing(data: object) { return { ...data, ease: 'nope' }; },
  keys(data: object) { document.onkeydown = e => box().classList.add(\`\${e.key}-\${e.ctrlKey}\`); return data; },
  dark(data: object) { document.body.classList.add('dark'); return data; },
};
`
    );
  });
  afterAll(() => fs.rmSync(dir, { recursive: true, force: true }));

  it.each(['frame', 'listener'])(
    'reports what throws in a %s, once, and goes on',
    async operation => {
      const { problems, timelines } = await smoke(operation);
      expect(problems.map(({ code, message }) => [code, message])).toEqual([
        ['smoke-uncaught-exception', `uncaught exception: in a ${operation}`],
      ]);
      expect(timelines).toHaveLength(1);
    }
  );

  it('reports what throws in a timer, and plays the next file too', async () => {
    await smoke('timer');
    await smoke('circular');
    const files = ['timer.eligian', 'circular.eligian'];
    const { stdout } = spawnSync(
      process.execPath,
      [builtCli(), 'smoke', ...files, '--format', 'json'],
      {
        cwd: dir,
        encoding: 'utf-8',
      }
    );
    const results: { file: string; problems: unknown[]; timelines: unknown[] }[] =
      JSON.parse(stdout);
    const [timer, circular] = files.map(name => results.find(({ file }) => file.endsWith(name)));
    expect(timer?.problems).toMatchObject([
      { code: 'smoke-uncaught-exception', message: 'uncaught exception: in a timer' },
    ]);
    expect(circular?.timelines).toHaveLength(1);
  });

  it('leaves nothing of a program that fails to the next one', async () => {
    const animate = 'selectElement("#box") animate({ opacity: 0 }, 500, $operationdata.ease)';
    const { problems } = await smoke('easing', {}, animate);
    expect(problems.map(({ code }) => code)).toContain('smoke-uncaught-exception');
    expect((await smoke('dark')).problems).toEqual([]);
  });

  it('presses a key with its modifiers, and waits longer than a step may take', async () => {
    const { problems, steps } = await smoke('keys', {
      stepTimeoutMs: 500,
      scenario: {
        steps: [{ seek: 5 }, { key: 'ctrl+b' }, { key: 'c' }, { wait: 700 }, { snapshot: 'end' }],
        assertions: ['b-true', 'c-false'].map(hasClass => ({
          after: 'end',
          selector: '#box',
          hasClass,
        })),
      },
    });
    expect(problems).toEqual([]);
    expect(steps).toHaveLength(5);
  });

  it('reports a rejection without a reason and a circular object', async () => {
    const messages = async (operation: string) =>
      (await smoke(operation)).problems.map(({ code, message }) => [code, message]);
    expect(await messages('reject')).toContainEqual([
      'smoke-unhandled-rejection',
      'unhandled rejection: undefined',
    ]);
    const circularMessages = await messages('circular');
    expect(circularMessages.map(([code]) => code)).toEqual(
      circularMessages.map(() => 'smoke-console-warn')
    );
    expect(circularMessages.length).toBeGreaterThan(0);
  });

  it('starts a scenario without what the walk left on the body', async () => {
    const assertion = { after: 'start', selector: '#late', visible: true };
    const { problems } = await smoke('dark', {
      scenario: { steps: [{ snapshot: 'start' }], assertions: [assertion] },
    });
    expect(problems).toEqual([]);
  });

  it('sees what a seek back leaves on the body', async () => {
    const { problems } = await smoke('dark', {
      scenario: {
        steps: [{ seek: 5 }, { seek: 0 }, { snapshot: 'back' }],
        assertions: [{ after: 'back', domEquals: { freshAt: 0 } }],
      },
    });
    expect(problems.map(({ message }) => message)).toEqual([
      expect.stringContaining('element #late visible expected true'),
    ]);
  });
});
