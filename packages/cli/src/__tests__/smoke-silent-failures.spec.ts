/** What a presentation does in vain, without an error of the engine (spec 072, phase 10) */
import * as fs from 'node:fs';
import * as os from 'node:os';
import * as path from 'node:path';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { smokeFile } from '../smoke/smoke-command.js';

const HEADER = 'layout "./layout.html"\nstyles "./styles.css"\n';
let cwd: string;

beforeAll(() => {
  cwd = fs.mkdtempSync(path.join(os.tmpdir(), 'eligian-silent-'));
  fs.writeFileSync(
    path.join(cwd, 'layout.html'),
    '<div id="stage"><div id="a" class="card"></div><button id="b">b</button></div>'
  );
  fs.writeFileSync(path.join(cwd, 'styles.css'), '#stage, #x, .gone { color: red; }');
});
afterAll(() => fs.rmSync(cwd, { recursive: true, force: true }));

async function found(
  program: string,
  {
    strict = false,
    header = HEADER,
    steps,
  }: { strict?: boolean; header?: string; steps?: object[] } = {}
) {
  const file = path.join(cwd, 'main.eligian');
  fs.writeFileSync(file, header + program);
  const { problems } = await smokeFile(file, {
    format: 'pretty',
    strict,
    cwd,
    ...(steps && { scenario: { steps } as never }),
  });
  return problems.map(
    ({ code, severity, message, location }) =>
      `${location?.line}:${location?.column} ${severity} ${code}: ${message}`
  );
}
const playing = (operations: string) =>
  `timeline "t" in "#stage" using raf {\n  at 0s..1s [ ${operations} ] []\n}\n`;

describe('a selector that matches nothing at that moment', () => {
  const wiped =
    'action empty() [ selectElement("#stage") setElementContent("<i></i>") ]\naction show(what: string) [ selectElement(what) addClass("gone") ]\n' +
    'timeline "t" in "#stage" using raf {\n  at 0s..1s empty()\n  at 2s..3s show("#a")\n}\n';

  it('has the place of the operation and of the call', async () => {
    const message =
      'smoke-selector-miss: selectElement("#a") matched no element (called at main.eligian:7:13)';
    expect(await found(wiped)).toEqual([`4:29 warning ${message}`]);
    expect(await found(wiped, { strict: true })).toEqual([`4:29 error ${message}`]);
  });

  it('is an operation of an event action too', async () => {
    const handler = 'on event "answered" action heard() [ selectElement(".gone") ]\n';
    expect(await found(`${handler}${playing('broadcastEvent([1], "answered")')}`)).toEqual([
      '3:38 warning smoke-selector-miss: selectElement(".gone") matched no element',
    ]);
  });

  it('is said once, and not without a layout', async () => {
    const often = playing('selectElement(".gone") selectElement("#a")').replace(
      'at 0s',
      'at 2s..3s [ log(1) ] []\n  at 0s'
    );
    expect(await found(often)).toHaveLength(1);
    expect(
      await found(playing('selectElement("#x")'), { header: 'styles "./styles.css"\n' })
    ).toEqual([]);
  });
});

describe('global data', () => {
  it('that nothing has set yet', async () => {
    const reads = 'log($globaldata.score)';
    const sets = 'on click "#b" run set()';
    const set = 'action set() [ setData({ "$globaldata.score": 1 }) ]\n';
    expect(await found(`init [ ${sets} ]\n${set}${playing(reads)}`)).toEqual([
      expect.stringMatching(
        /^6:\d+ warning smoke-no-value: '\$globaldata.score' has no value: nothing has set it/
      ),
    ]);
    expect(
      await found(`init [ setData({ "$globaldata.score": 0 }) ${sets} ]\n${set}${playing(reads)}`)
    ).toEqual([]);
  });

  it('may be missing in a condition', async () => {
    const asks = 'if ($globaldata.score) { log($globaldata.score) }';
    const set = 'action set() [ setData({ "$globaldata.score": 1 }) ]\n';
    expect(await found(`init [ on click "#b" run set() ]\n${set}${playing(asks)}`)).toEqual([]);
  });
});

describe('a calculation', () => {
  const divided = (by: number) => playing(`for (by in [1, ${by}]) { log(10 / @@by) }`);
  it('that gives no number, once', async () => {
    expect(await found(divided(0))).toEqual([
      expect.stringMatching(/^4:\d+ warning smoke-not-a-number: evaluate gives Infinity/),
    ]);
    expect(await found(divided(2))).toEqual([]);
  });
  it('with what jsdom cannot measure says nothing', async () => {
    const ratio =
      'selectElement("#a") getElementDimensions() setElementText($operationdata.dimensions.width / $operationdata.dimensions.height)';
    expect(await found(playing(ratio))).toEqual([]);
  });
});

describe('a broadcast', () => {
  const handler = 'on event "answered" topic "x" action heard() [ log(1) ]\n';
  it('that nobody listens to at that moment', async () => {
    const wrong = `${handler}init [ setData({ "$globaldata.to": "y" }) ]\n${playing('broadcastEvent([1], "answered", $globaldata.to)')}`;
    expect(await found(wrong)).toEqual([
      expect.stringMatching(
        /^6:\d+ warning smoke-event-not-heard: nobody listens to the event 'answered' with topic 'y'/
      ),
    ]);
    expect(await found(wrong.replace('"y"', '"x"'))).toEqual([]);
  });
  it('to Eligius itself is heard', async () => {
    expect(await found(playing('broadcastEvent([], "timeline-pause-request")'))).toEqual([]);
  });
});

it('a scenario finds what only a click does', async () => {
  const program = `init [ on click "#b" run go() ]\naction go() [ selectElement(".gone") ]\n${playing('log(1)')}`;
  expect(await found(program)).toEqual([]);
  expect(await found(program, { steps: [{ click: '#b' }] })).toEqual([
    '4:15 warning smoke-selector-miss: selectElement(".gone") matched no element',
  ]);
});
