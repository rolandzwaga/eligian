/** Smoke: any value can be logged or rejected with, and every engine starts with a clean page. */
import * as fs from 'node:fs';
import * as os from 'node:os';
import * as path from 'node:path';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { describe as describeValue } from '../smoke/describe.js';
import { smokeFile } from '../smoke/smoke-command.js';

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
  const smoke = (operation: string, options = {}) => {
    const file = path.join(dir, `${operation}.eligian`);
    fs.writeFileSync(
      file,
      `layout "./layout.html"
styles "./style.css"
extensions "./host.ts" { operation ${operation}() }
timeline "One" in "#box" using raf {
  at 0s..10s [ selectElement("#box") ] []
  at 5s.. [ ${operation}() ]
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
      `export const operations = {
  reject(data: object) { Promise.reject(); return data; },
  circular(data: object) { const a: any = {}; a.a = a; console.warn(a); return data; },
  dark(data: object) { document.body.classList.add('dark'); return data; },
};
`
    );
  });
  afterAll(() => fs.rmSync(dir, { recursive: true, force: true }));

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
