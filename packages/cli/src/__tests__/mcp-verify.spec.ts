/**
 * `eligian_verify` over the in-memory server: the steps, what each finding does to them, and the
 * `next` of it and of `eligian_check`. The smoke child is the real CLI.
 */
import * as fs from 'node:fs';
import * as os from 'node:os';
import * as path from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import type { VerifySuccess } from '../mcp/tools/verify.js';
import { approvedBrief } from './brief-helpers.js';
import { cliBin, type InMemoryServer, startInMemoryServer } from './mcp-test-client.js';
import { canRender } from './render-helpers.js';

const DOCS = path.join(import.meta.dirname, '__fixtures__', 'mcp', 'docs-mini');
const SMOKE_LIMIT_MS = 60_000;

const program = (body: string): string =>
  `layout "./page.html"\nstyles "./page.css"\n\ntimeline "main" in "#page" using raf duration 6s {\n${body}\n}\n`;
const GOOD = program('  at 1s.. target "#a" [ addClass("on") ] [ removeClass("on") ]');
const CLICK = program(`  on enter [ on click "#a" toggle ]
  on leave [ selectElement("#a") removeControllerFromElement("DOMEventListenerController") ]
  at 1s.. target "#b" [ addClass("on") ] [ removeClass("on") ]`);
const STORYBOARD = (timeline: string) => `# Storyboard

| timeline | start | end | selector | change | end-block |
| --- | --- | --- | --- | --- | --- |
| ${timeline} | 1 | open | #a | addClass on | removeClass on |
`;

let cwd: string;
let server: InMemoryServer | undefined;
const write = (name: string, text: string) => fs.writeFileSync(path.join(cwd, name), text);
/** The files are there before the server starts, so its record of known programs has them. */
const call = async <T = VerifySuccess>(args: object, tool = 'eligian_verify'): Promise<T> => {
  server ??= await startInMemoryServer({ cwd, docsRoot: DOCS, smoke: { cliPath: cliBin() } });
  const { payload, isError } = await server.callTool(tool, args);
  expect(isError, JSON.stringify(payload)).toBe(false);
  return payload as T;
};
const results = ({ steps }: VerifySuccess) =>
  Object.fromEntries(steps.map(({ step, result }) => [step, result]));

beforeEach(() => {
  cwd = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), 'eligian-verify-')));
  write('page.html', '<div id="page"><button id="a">A</button><p id="b">B</p></div>');
  write('page.css', '.on { color: red; }');
});
afterEach(async () => {
  await server?.close();
  server = undefined;
  fs.rmSync(cwd, { recursive: true, force: true });
});

describe('eligian_verify', () => {
  it(
    'a clean check leads to it, and it passes, formats and leads to a look',
    async () => {
      write('main.eligian', GOOD.replace('  at 1s..', '      at 1s..'));
      const checked = await call<{ ok: boolean; next: string }>(
        { paths: ['main.eligian'] },
        'eligian_check'
      );
      expect(checked.ok).toBe(true);
      expect(checked.next).toContain('eligian_verify({"paths":["main.eligian"]})');

      const verified = await call({ paths: ['main.eligian'] });
      expect(results(verified)).toEqual({
        check: 'ok',
        format: 'ok',
        play: 'ok',
        accessibility: canRender ? 'ok' : 'skipped',
        storyboard: 'skipped',
      });
      expect(verified.ok).toBe(true);
      expect(verified.problems).toEqual([]);
      expect(verified.next).toContain('eligian_look');
      expect(fs.readFileSync(path.join(cwd, 'main.eligian'), 'utf8')).toBe(GOOD);
    },
    SMOKE_LIMIT_MS
  );

  it(
    'write: false reports the format and leaves the file',
    async () => {
      const unformatted = GOOD.replace('  at 1s..', '      at 1s..');
      write('main.eligian', unformatted);
      const verified = await call({ paths: ['main.eligian'], write: false });
      expect(results(verified)).toMatchObject({ check: 'ok', format: 'failed', play: 'ok' });
      expect(verified.ok).toBe(false);
      expect(fs.readFileSync(path.join(cwd, 'main.eligian'), 'utf8')).toBe(unformatted);
    },
    SMOKE_LIMIT_MS
  );

  it(
    'what the check says already is not said again by the play',
    async () => {
      const body = GOOD.replace('addClass("on")', 'addClass("on") broadcastEvent([1], "answred")');
      write('main.eligian', body);
      const verified = await call({ paths: ['main.eligian'] });
      expect(verified.problems.map(({ code }) => code)).toEqual(['event-not-heard']);
    },
    SMOKE_LIMIT_MS
  );

  it('with an error nothing is played, and next says so', async () => {
    write('main.eligian', GOOD.replace('addClass("on")', 'addClas("on")'));
    const verified = await call({ paths: ['main.eligian'] });
    expect(results(verified)).toMatchObject({
      check: 'failed',
      format: 'skipped',
      play: 'skipped',
      accessibility: 'skipped',
    });
    expect(verified.problems.length).toBeGreaterThan(0);
    expect(verified.next).toContain('has not been played yet');

    const checked = await call<{ next: string }>({ paths: ['main.eligian'] }, 'eligian_check');
    expect(checked.next).toContain('The review pass runs only on a program without errors');
  });

  it(
    'has the warning of the check and what playing finds, in one answer',
    async () => {
      write(
        'main.eligian',
        program(`  at 1s..2s target "#a" [ addClass("on") ] []
  at 3s..4s target "#a" [ removeClass("on") ] []`)
      );
      const verified = await call({ paths: ['main.eligian'] });
      expect(results(verified)).toMatchObject({ check: 'failed', format: 'ok', play: 'failed' });
      expect(verified.problems.map(({ code }) => code)).toEqual(
        expect.arrayContaining(['state-not-restored', 'position-nondeterministic'])
      );
      expect(verified.next).toContain('check, play failed');
    },
    SMOKE_LIMIT_MS
  );

  it(
    'asks for a scenario when there is an interaction, and plays the one it gets',
    async () => {
      write('main.eligian', CLICK);
      const without = await call({ paths: ['main.eligian'] });
      expect(without.ok).toBe(true);
      expect(without.next).toContain('no click or key has been tried');

      const scenario = [{ seek: 2 }, { click: '#a' }, { snapshot: 'after' }];
      const right = await call({
        paths: ['main.eligian'],
        scenario,
        assertions: [{ after: 'after', selector: '#b', hasClass: 'on' }],
      });
      expect(right.ok).toBe(true);
      expect(right.next).toContain('Every step passed');
      expect(right.steps.find(({ step }) => step === 'play')?.summary).toContain(
        'a scenario of 3 steps'
      );

      const wrong = await call({
        paths: ['main.eligian'],
        scenario,
        assertions: [{ after: 'after', selector: '#b', notHasClass: 'on' }],
      });
      expect(wrong.ok).toBe(false);
      expect(wrong.problems.map(({ code }) => code)).toEqual(['scenario-assertion-failed']);
    },
    SMOKE_LIMIT_MS
  );

  it(
    'compares the timelines of the storyboard',
    async () => {
      write('main.eligian', GOOD);
      write('STORYBOARD.md', STORYBOARD('main'));
      expect(results(await call({ paths: ['main.eligian'] })).storyboard).toBe('ok');

      // The storyboard of every program there, in either kind of quotes
      write('second.eligian', "// it's /* the other\ntimeline 'Intro' in '#page' using raf {}");
      write('STORYBOARD.md', STORYBOARD('Intro'));
      expect(results(await call({ paths: ['main.eligian'] })).storyboard).toBe('ok');

      fs.rmSync(path.join(cwd, 'second.eligian'));
      const verified = await call({ paths: ['main.eligian'] });
      expect(results(verified).storyboard).toBe('failed');
      expect(verified.steps[4]?.summary).toContain('"Intro"');
      expect(verified.ok).toBe(false);
    },
    SMOKE_LIMIT_MS
  );

  it.skipIf(!canRender)(
    'has what is wrong on the page, and what to judge by eye',
    async () => {
      write('main.eligian', GOOD);
      write(
        'page.html',
        '<div id="page"><button id="a">A</button><p id="b">Grey</p><p id="c">On a gradient</p></div>'
      );
      write(
        'page.css',
        '#b { color: #aaa; } #c { background: linear-gradient(#fff, #eee); } .on { color: #a00; }'
      );
      const verified = await call({ paths: ['main.eligian'] });
      expect(results(verified)).toMatchObject({ play: 'ok', accessibility: 'failed' });
      expect(verified.problems).toMatchObject([
        { code: 'a11y-color-contrast', source: 'accessibility', line: 1 },
      ]);
      expect(verified.problems[0]?.message).toContain('#b');
      expect(verified.lookAt).toHaveLength(1);
      expect(verified.lookAt?.[0]).toContain('#c');
    },
    SMOKE_LIMIT_MS
  );

  it(
    'compares the program with the approved brief',
    async () => {
      const stateDir = path.join(cwd, 'state');
      server = await startInMemoryServer({
        cwd,
        docsRoot: DOCS,
        smoke: { cliPath: cliBin() },
        brief: { stateDir },
      });
      // Its D7 is `remove`, and its one view is "hours"
      await approvedBrief(server, cwd, { stateDir });
      write('main.eligian', GOOD.replace('"main"', '"hours"'));
      const motion = '.on { transform: none; } #a { transition: transform 1s; }';
      write('page.css', motion);
      const verified = await call({ paths: ['main.eligian'] });
      const summary = ({ steps }: VerifySuccess) =>
        steps.find(({ step }) => step === 'accessibility')?.summary;
      expect(results(verified).accessibility).toBe('failed');
      expect(summary(verified)).toContain('not as in the brief: D7 (reduced motion)');
      expect(verified.next).toContain('accessibility');

      write(
        'page.css',
        `${motion}\n@media (prefers-reduced-motion: reduce) { #a { transition: none; } }`
      );
      const corrected = await call({ paths: ['main.eligian'] });
      expect(results(corrected).accessibility).toBe(canRender ? 'ok' : 'skipped');
      expect(summary(corrected)).not.toContain('brief');
    },
    SMOKE_LIMIT_MS
  );
});
