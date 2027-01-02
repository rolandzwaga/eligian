/**
 * `eligian smoke` (audit idea #21): plays every timeline on the real Eligius
 * engine in jsdom and reports runtime failures at their .eligian source.
 */
import * as fs from 'node:fs';
import * as os from 'node:os';
import * as path from 'node:path';
import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from 'vitest';
import { boundaries } from '../smoke/boundaries.js';
import {
  isLibrary,
  runSmoke,
  type SmokeCommandOptions,
  smokeFile,
} from '../smoke/smoke-command.js';
import { SMOKE_CODES, type SmokeResult } from '../smoke/smoke-runner.js';

/** The FR-033 fixture: a host operation that returns undefined, called twice after a selectElement. */
const HOST_UNDEFINED = path.join(__dirname, '__fixtures__', 'mcp', 'scenario', 'host-undefined');

/** T002's outputs of the built CLI before Phase 2 (FR-031: pretty and github stay byte-identical). */
const BASE = path.resolve(
  __dirname,
  '../../../../specs/058-mcp-server/phase-2-inspect-smoke-context/baseline'
);

/** A baseline file's sections: `### <patterns and flags> (exit N)`, then the command's stdout. */
function baselineSections(file: string): { args: string[]; exitCode: number; stdout: string }[] {
  const text = fs.readFileSync(path.join(BASE, file), 'utf-8').replace(/\r\n/g, '\n');
  return text
    .split(/^### /m)
    .filter(section => section !== '')
    .map(section => {
      const newline = section.indexOf('\n');
      const heading = /^(.*) \(exit (\d+)\)$/.exec(section.slice(0, newline));
      if (!heading) throw new Error(`not a baseline heading: ${section.slice(0, newline)}`);
      return {
        args: heading[1].split(' '),
        exitCode: Number(heading[2]),
        stdout: section.slice(newline + 1),
      };
    });
}

/** The baseline programs with a mediaplayer timeline (SC-009(4): not byte-identical since FR-037) */
const MEDIA_PROGRAMS = ['media.eligian'];
const LAYOUT = '<div id="stage"><div id="a"></div><div id="b"></div></div>\n';
const STYLES = '#stage {}\n#a {}\n#b {}\n#ghost {}\n.on {}\n';
const HEADER = 'layout "./layout.html"\nstyles "./styles.css"\n';

/** What fails; the warnings have a spec of their own (smoke-silent-failures.spec.ts) */
const errorsOf = ({ problems }: SmokeResult) =>
  problems.filter(({ severity }) => severity === 'error');

describe('eligian smoke', () => {
  let cwd: string;

  beforeAll(() => {
    cwd = fs.mkdtempSync(path.join(os.tmpdir(), 'eligian-smoke-'));
    const write = (file: string, content: string) =>
      fs.writeFileSync(path.join(cwd, file), content);
    write('layout.html', LAYOUT);
    write('styles.css', STYLES);
    write(
      'clean.eligian',
      `${HEADER}timeline "Clean" in "#stage" using raf {
  on enter [ selectElement("#a") addClass("on") ]
  on leave [ selectElement("#a") removeClass("on") ]
  at 0s..1s [ selectElement("#b") addClass("on") log("logged, not reported") ] [ selectElement("#b") removeClass("on") ]
  sequence { for 1s [ selectElement("#a") ] [ selectElement("#a") ] }
}
timeline "Second" in "#stage" using raf { at 0s..2s [ selectElement("#a") ] [] }
`
    );
    write(
      'broken.eligian',
      `${HEADER}action boom() [ selectElement($globaldata.nothing) addClass("on") ]
timeline "Broken" in "#stage" using raf {
  at 0s..1s [ selectElement("#a") addClass("on") ] [ selectElement("#ghost") removeClass("on") ]
  at 1s..2s boom()
}
on event "timeline-complete" action later() [ setData({ "$globaldata.nothing": "#a" }) ]
`
    );
    write(
      'shared.eligian',
      `${HEADER}action boom() [ selectElement($globaldata.nothing) ]
timeline "Shared" in "#stage" using raf {
  at 0s..1s [ selectElement("#a") boom() ]
}
on event "timeline-complete" action later() [ setData({ "$globaldata.nothing": "#a" }) ]
`
    );
    write(
      'slow.eligian',
      `${HEADER}timeline "Slow" in "#stage" using raf { at 0s..1s [ wait(200) ] [] }\n`
    );
    write('uncompilable.eligian', `${HEADER}timeline "Bad" in "#stage" using raf {\n  at 0s..1s [`);
    write('lib.eligian', '// helpers\nlibrary helpers\naction noop() [ selectElement("#a") ]\n');
    write(
      'media.eligian',
      `${HEADER}timeline "Intro" in "#stage" using video from "./intro.mp4" { at 0s..1s [ selectElement("#a") ] [] }
`
    );
  });

  afterAll(() => {
    fs.rmSync(cwd, { recursive: true, force: true });
  });

  const smoke = (
    patterns: string[],
    format: 'pretty' | 'github' | 'json' = 'pretty',
    strict = false
  ) => runSmoke(patterns, { format, strict, cwd });

  it('plays every timeline of a clean program', async () => {
    const outcome = await smoke(['clean.eligian']);
    expect(outcome.exitCode).toBe(0);
    expect(outcome.output).toBe(
      [
        'clean.eligian',
        "  timeline 'Clean': 3 positions ok",
        "  timeline 'Second': 2 positions ok",
        '1 file, 2 timelines played, 0 errors, 0 warnings',
      ].join('\n')
    );
  });

  it('reports a runtime failure at its source, with the timeline and the time', async () => {
    const outcome = await smoke(['broken.eligian'], 'json');
    expect(outcome.exitCode).toBe(1);
    const [result] = JSON.parse(outcome.output);
    expect(errorsOf(result)).toEqual([
      {
        code: 'smoke-engine-error',
        severity: 'error',
        message:
          'start operation selectElement (in boom): selectElement: selector is either empty or not defined.',
        timeline: 'Broken',
        time: 1,
        location: expect.objectContaining({ line: 3, column: 17 }),
      },
    ]);
  });

  it('a called action that shares the operation and index: the one that failed', async () => {
    // Eligius reports selectElement at index 0: boom's (which failed) and the
    // timeline action's own both match; its operation path (4.2) names boom's
    const outcome = await smoke(['shared.eligian'], 'json');
    const [result] = JSON.parse(outcome.output);
    expect(errorsOf(result)).toEqual([
      expect.objectContaining({
        code: 'smoke-engine-error',
        message:
          'start operation selectElement (in boom): selectElement: selector is either empty or not defined.',
        location: expect.objectContaining({ line: 3, column: 17 }),
      }),
    ]);
  });

  it('--strict fails on selectors that match no element', async () => {
    const outcome = await smoke(['broken.eligian'], 'github', true);
    expect(outcome.output.split('\n')).toEqual([
      expect.stringMatching(
        /^::error file=broken\.eligian,line=5,col=\d+,title=eligian smoke::selectElement\("#ghost"\) matched no element \('Broken' at 1s\)$/
      ),
      expect.stringMatching(
        /^::warning file=broken\.eligian,line=3,col=17,title=eligian smoke::'\$globaldata\.nothing' has no value/
      ),
      expect.stringMatching(
        /^::error file=broken\.eligian,line=3,col=17,title=eligian smoke::start operation selectElement/
      ),
      '1 file, 1 timeline played, 2 errors, 1 warning',
    ]);
  });

  it('skips libraries; a media timeline is walked', async () => {
    const outcome = await smoke(['lib.eligian', 'media.eligian']);
    expect(outcome.exitCode).toBe(0);
    expect(outcome.output).toContain('lib.eligian (library: nothing to play)');
    expect(outcome.output).toContain("timeline 'Intro': 2 positions ok");
    expect(outcome.output).not.toContain('skipped');
  });

  it('every problem has a SMOKE_CODES code', async () => {
    const outcomes = [
      await smoke(['*.eligian'], 'json', true),
      await runSmoke(['main.eligian'], { format: 'json', strict: true, cwd: HOST_UNDEFINED }),
    ];
    const problems = outcomes.flatMap(outcome =>
      (JSON.parse(outcome.output) as { problems: { code?: string }[] }[]).flatMap(r => r.problems)
    );
    expect(problems.length).toBeGreaterThan(0);
    for (const problem of problems) expect(SMOKE_CODES).toContain(problem.code);
    expect(problems.map(p => p.code)).toEqual(
      expect.arrayContaining(['smoke-compile-failed', 'smoke-selector-miss', 'smoke-engine-error'])
    );
  });

  it('host op returning undefined: exactly one host-operation-returned-non-object at the call site', async () => {
    const outcome = await runSmoke(['main.eligian'], {
      format: 'json',
      strict: false,
      cwd: HOST_UNDEFINED,
    });
    expect(outcome.exitCode).toBe(1);
    const [result] = JSON.parse(outcome.output);
    const nonObject = result.problems.filter(
      (p: { code: string }) => p.code === 'host-operation-returned-non-object'
    );
    expect(nonObject).toEqual([
      expect.objectContaining({
        severity: 'error',
        location: expect.objectContaining({ line: 11 }),
      }),
    ]);
  });

  it('a step timeout is smoke-step-timeout', async () => {
    // slow.eligian's event runs wait(200): the seek to 0 cannot finish within 1 ms
    const outcome = await runSmoke(['slow.eligian'], {
      format: 'json',
      strict: false,
      cwd,
      stepTimeoutMs: 1,
    });
    expect(outcome.exitCode).toBe(1);
    const [result] = JSON.parse(outcome.output);
    expect(result.problems).toEqual([
      expect.objectContaining({
        code: 'smoke-step-timeout',
        severity: 'error',
        message: expect.stringMatching(/did not finish within 1 ms$/),
      }),
    ]);
  });

  it('pretty and github outputs are byte-identical to the baseline', async () => {
    for (const format of ['pretty', 'github'] as const) {
      const sections = baselineSections(`smoke-${format}-before.txt`).filter(
        // Spec 058 phase 3 SC-009(4): byte-identity holds for programs with no mediaplayer
        // timeline; a media timeline is walked since FR-037 (its output is pinned in
        // smoke-media.spec.ts)
        ({ args }) => !args.some(arg => MEDIA_PROGRAMS.includes(arg))
      );
      expect(sections.length).toBeGreaterThan(0);
      for (const { args, exitCode, stdout } of sections) {
        const outcome = await smoke(
          args.filter(arg => arg !== '--strict'),
          format,
          args.includes('--strict')
        );
        // The CLI prints the output with console.log: one newline after it
        expect(`${outcome.output}\n`, `${format}: ${args.join(' ')}`).toBe(stdout);
        expect(outcome.exitCode, `${format}: ${args.join(' ')}`).toBe(exitCode);
      }
    }
  });

  it('a program that does not compile: the pre-Phase-2 message, a space after the colon', async () => {
    // FR-031: pretty and github stay byte-identical; the baseline holds no uncompilable file
    const pretty = await smoke(['uncompilable.eligian']);
    expect(pretty.exitCode).toBe(1);
    expect(pretty.output).toMatch(/^ {2}error {2}does not compile: \S/m);
    const github = await smoke(['uncompilable.eligian'], 'github');
    expect(github.output).toMatch(
      /^::error file=uncompilable\.eligian,line=\d+,col=\d+,title=eligian smoke::does not compile: \S/m
    );
    const [result] = JSON.parse((await smoke(['uncompilable.eligian'], 'json')).output);
    expect(result.problems).toEqual([
      {
        code: 'smoke-compile-failed',
        severity: 'error',
        message: expect.stringMatching(/^does not compile: \S/),
        location: expect.objectContaining({ file: path.join(cwd, 'uncompilable.eligian') }),
      },
    ]);
  });

  it('smokeFile is exported and returns a SmokeResult', async () => {
    const result = await smokeFile(path.join(cwd, 'clean.eligian'), {
      format: 'json',
      strict: false,
      cwd,
    });
    expect(result.timelines).toEqual([
      { name: 'Clean', boundaries: 3 },
      { name: 'Second', boundaries: 2 },
    ]);
    expect(result.problems).toEqual([]);
  });

  it('exits with 2 when nothing matches', async () => {
    expect((await smoke(['nothing/*.eligian'])).exitCode).toBe(2);
  });

  it('library detection and boundaries', () => {
    expect(isLibrary('/** doc */\n// x\nlibrary fx\n')).toBe(true);
    expect(isLibrary('timeline "library" in "#a" using raf {}')).toBe(false);
    expect(
      boundaries({
        duration: 5,
        timelineActions: [
          { duration: { start: 0 } },
          { duration: { start: 1, end: 3 } },
          { duration: { start: 3, end: 5 } },
        ],
      } as never)
    ).toEqual([0, 1, 3, 5]);
    // An open range (`at 4s..`, no end) adds its start only; the timeline end is still visited
    expect(
      boundaries({
        duration: 5,
        timelineActions: [
          { duration: { start: 0 } },
          { duration: { start: 1, end: 3 } },
          { duration: { start: 4 } },
        ],
      } as never)
    ).toEqual([0, 1, 3, 4, 5]);
  });
});

/** Spec 061 phase 3: `Main` navigates to the route `target` of `Other` by click, key and call. */
const ROUTE_FIXTURES = path.join(__dirname, '__fixtures__', 'mcp', 'smoke-routes');

const smokeOne = (
  file: string,
  options: Pick<SmokeCommandOptions, 'timelines' | 'determinism' | 'scenario'>
): Promise<SmokeResult> =>
  smokeFile(path.resolve(ROUTE_FIXTURES, file), {
    format: 'json',
    strict: false,
    cwd: ROUTE_FIXTURES,
    ...options,
  });

describe('--timeline with routes (spec 061 phase 3)', () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it.each([
    { how: 'the walk', determinism: false },
    { how: 'the walk and --determinism', determinism: true },
  ])('$how plays without the left-out timeline', async ({ determinism }) => {
    const result = await smokeOne('main.eligian', { timelines: ['Main'], determinism });
    expect(result.problems).toEqual([]);
    expect(result.timelines.map(timeline => timeline.name)).toEqual(['Main']);
  });

  it('a scenario click reaches a route of a left-out timeline', async () => {
    const result = await smokeOne('main.eligian', {
      timelines: ['Main'],
      scenario: {
        steps: [{ click: '#to-other' }],
        assertions: [{ after: 0, timeline: 'Other', position: 1 }],
      },
    });
    expect(result.problems).toEqual([]);
  });

  it('routes of a left-out timeline only are no problem', async () => {
    const result = await smokeOne('one-sided.eligian', { timelines: ['Main'] });
    expect(result.timelines).toHaveLength(1);
    expect(result.problems).toEqual([]);
  });
});

describe('scenario clicks to routes (spec 061 phase 3)', () => {
  const programs = [
    { file: 'main.eligian', position: 1 },
    { file: 'scroll.eligian', position: 3 },
  ];
  const steps = [
    { how: 'a click', step: { click: '#to-other' } },
    { how: 'a key press', step: { key: 'n' } },
    { how: 'a direct navigateToRoute', step: { click: '#jump' } },
  ];

  it.each(programs.flatMap(program => steps.map(step => ({ ...program, ...step }))))(
    '$file: $how lands on the route',
    async ({ file, position, step }) => {
      const result = await smokeOne(file, {
        scenario: {
          steps: [step],
          assertions: [{ after: 0, timeline: 'Other', position }],
        },
      });
      expect(result.problems).toEqual([]);
    }
  );
});

describe('loadJson with a relative url', () => {
  let dir: string;

  beforeAll(() => {
    dir = fs.mkdtempSync(path.join(os.tmpdir(), 'eligian-smoke-json-'));
    fs.writeFileSync(path.join(dir, 'layout.html'), LAYOUT);
    fs.writeFileSync(path.join(dir, 'styles.css'), STYLES);
    fs.writeFileSync(path.join(dir, 'speeds of all.json'), '{ "class": "on" }');
    for (const [name, url] of [
      ['there', './speeds of all.json'],
      ['gone', './gone.json'],
    ]) {
      fs.writeFileSync(
        path.join(dir, `${name}.eligian`),
        `${HEADER}timeline "Data" in "#stage" using raf {
  at 0s..1s [ loadJson("${url}") selectElement("#a") addClass($operationdata.json.class) ] [ selectElement("#a") removeClass("on") ]
}
`
      );
    }
  });

  afterAll(() => {
    fs.rmSync(dir, { recursive: true, force: true });
  });

  it('reads the file from the directory of the program', async () => {
    const result = await smokeOne(path.join(dir, 'there.eligian'), {
      scenario: {
        steps: [{ seek: 0.5 }],
        assertions: [{ after: 0, selector: '#a', hasClass: 'on' }],
      },
    });
    expect(result.problems).toEqual([]);
  });

  it('reports a file that is not there', async () => {
    const result = await smokeOne(path.join(dir, 'gone.eligian'), {});
    expect(result.problems.map(({ message }) => message)).toEqual([expect.stringContaining('404')]);
  });
});

describe('browser storage', () => {
  it('works, and is empty for every program', async () => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'eligian-smoke-storage-'));
    try {
      fs.writeFileSync(path.join(dir, 'layout.html'), LAYOUT);
      fs.writeFileSync(path.join(dir, 'styles.css'), STYLES);
      const file = path.join(dir, 'main.eligian');
      fs.writeFileSync(
        file,
        `${HEADER}action visit [
  loadFromStorage("visits", "local")
  if ($operationdata.loadedValue == null) {
    selectElement("#a")
    addClass("on")
  }
  saveToStorage("visits", { count: 1 }, "local")
]

timeline "Data" in "#stage" using raf {
  at 0s..1s [ visit() ] [ selectElement("#a") removeClass("on") ]
}
`
      );
      const scenario = {
        steps: [{ seek: 0.5 }],
        assertions: [{ after: 0, selector: '#a', hasClass: 'on' }],
      };
      for (let run = 0; run < 2; run++) {
        expect((await smokeOne(file, { scenario })).problems).toEqual([]);
      }
    } finally {
      fs.rmSync(dir, { recursive: true, force: true });
    }
  });
});

describe('a keyboard timeline', () => {
  it('is walked, and is deterministic', async () => {
    const result = await smokeOne('keyboard.eligian', { determinism: true });
    expect(result.problems).toEqual([]);
    expect(result.timelines.map(timeline => timeline.name)).toEqual(['Deck']);
  });

  it('a scenario starts on its first event and steps with the arrow keys', async () => {
    const result = await smokeOne('keyboard.eligian', {
      scenario: {
        steps: [
          { snapshot: 'start' },
          { key: 'ArrowRight' },
          { key: 'ArrowDown' },
          { key: 'ArrowLeft' },
        ],
        assertions: [
          { after: 'start', selector: '#box', hasClass: 'on' },
          { after: 1, position: 2 },
          { after: 2, position: 4 },
          { after: 3, position: 2 },
        ],
      },
    });
    expect(result.problems).toEqual([]);
  });
});

describe('route errors (spec 061 phase 3)', () => {
  const FILE = path.join(ROUTE_FIXTURES, 'errors.eligian');
  const UNKNOWN =
    "navigateToRoute: cannot navigate to route 'gone'. " +
    "EngineServices.navigateToRoute('gone'): unknown route. Known routes: 'a', 'b'";
  const TEXT = (name: string) =>
    `Error reported by DOMEventListenerController: DOMEventListenerController: action '${name}' (start) failed for DOM event 'click'`;

  const problemsOfClick = async (selector: string) => {
    const result = await smokeOne('errors.eligian', {
      scenario: { steps: [{ click: selector }] },
    });
    return result.problems;
  };

  /** Where the `navigateToRoute` call of the action `name` is. */
  const callOf = (name: string) => {
    const lines = fs.readFileSync(FILE, 'utf-8').split(/\r?\n/);
    const index = lines.findIndex(line => line.includes(`action ${name}(`));
    const column = lines[index].indexOf('navigateToRoute(') + 1;
    expect(column).toBeGreaterThan(0);
    return expect.objectContaining({ file: FILE, line: index + 1, column });
  };

  it('a click whose action navigates to an unknown route: the call, and the route name', async () => {
    const problems = await problemsOfClick('#go');
    expect(problems).toEqual([
      expect.objectContaining({
        code: 'smoke-console-error',
        severity: 'error',
        message: `${TEXT('go')}: ${UNKNOWN}`,
        location: callOf('go'),
      }),
    ]);
    expect(problems[0].message.split('unknown route')).toHaveLength(2);
  });

  it('the second of two such actions: its own call, no other candidate', async () => {
    const problems = await problemsOfClick('#other');
    expect(problems).toEqual([
      expect.objectContaining({ code: 'smoke-console-error', location: callOf('other') }),
    ]);
    expect(problems[0].message).not.toContain('[or at');
  });

  it('the same in an event action: its call, the message unchanged', async () => {
    expect(await problemsOfClick('#emit')).toEqual([
      expect.objectContaining({
        code: 'smoke-console-error',
        severity: 'error',
        message: `Error in eventbus listener for "dom-mutation": ${UNKNOWN}`,
        location: callOf('jump'),
      }),
    ]);
  });

  it('another failure behind a click keeps its message and has no location', async () => {
    const problems = await problemsOfClick('#bad');
    expect(problems).toEqual([
      expect.objectContaining({
        code: 'smoke-console-error',
        severity: 'error',
        message: TEXT('bad'),
      }),
    ]);
    expect(problems[0]).not.toHaveProperty('location');
  });
});

describe('scenario messages (spec 067)', () => {
  const quiz = (name: string) =>
    path.resolve(__dirname, '../../../../examples/live-quiz', `${name}.eligian`);

  it('the big screen counts one vote of every phone, and none of them is there', async () => {
    const vote = (answer: string, from?: string) => ({ message: 'vote', args: [answer], from });
    const result = await smokeOne(quiz('stage'), {
      scenario: {
        steps: [vote('A'), vote('B', 'Ann'), vote('B', 'Bob'), vote('A', 'Ann')],
        assertions: [
          { after: 3, selector: '#a', text: 'The hare1' },
          { after: 3, selector: '#b', text: 'The tortoise2' },
        ],
      },
    });
    expect(result.problems).toEqual([]);
  });

  it('a message that the program does not declare so is a problem of its step', async () => {
    const steps = [
      { message: 'vot', args: ['A'] },
      { message: 'vote' },
      { message: 'question', args: ['1'] },
    ];
    const { problems } = await smokeOne(quiz('stage'), { scenario: { steps } });
    expect(problems.map(({ code, step }) => [code, step])).toEqual(
      [0, 1, 2].map(step => ['scenario-message-invalid', step])
    );
    expect(problems[0].message).toContain("'vote'");
    expect(
      (await smokeOne('main.eligian', { scenario: { steps: steps.slice(0, 1) } })).problems
    ).toMatchObject([{ message: expect.stringContaining('the program has no messages') }]);
  });
});
