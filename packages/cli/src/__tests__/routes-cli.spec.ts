/**
 * Spec 061 phase 3 (SC-013, SC-017 help half): the CLI gates of the examples on a program with
 * routes, `__fixtures__/routes/`: routes on two timelines, a `navigate to route` button and a
 * `NavigationController` menu with a literal and a translated label.
 *
 * Spec 061 phase 4 (SC-013, CLI half): on the real engine, `navigate to route … play` from a hub
 * that has ended plays the chapter, and the plain form leaves it stopped.
 *
 * Spec 061 phase 4 (SC-022): `--timeline` leaves out the routes of the other timelines, so a run
 * of the tour's hub alone fails on its menu, and a run that names every timeline passes.
 *
 * Spawns `bin/cli.js` (it imports `dist/cli.mjs`; `requireFreshBundle()` first, so a stale bundle
 * fails instead of testing old code).
 */
import { spawnSync } from 'node:child_process';
import * as fs from 'node:fs';
import * as os from 'node:os';
import * as path from 'node:path';
import { fileURLToPath } from 'node:url';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { requireFreshBundle } from './fresh-bundle.js';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const BIN = path.resolve(HERE, '..', '..', 'bin', 'cli.js');
const FIXTURE_DIR = path.join(HERE, '__fixtures__', 'routes');
const MAIN = path.join(FIXTURE_DIR, 'main.eligian');
const SCENARIO = path.join(FIXTURE_DIR, 'routes.scenario.json');
const TOUR = path.resolve(HERE, '..', '..', '..', '..', 'examples', 'eligian-tour', 'tour.eligian');

interface SmokeReportFile {
  readonly timelines: readonly { readonly name: string }[];
  readonly problems: readonly { readonly message: string }[];
}

/** Runs the built CLI, whatever its exit status. */
const runCli = (...args: string[]) =>
  spawnSync(process.execPath, [BIN, ...args], { cwd: FIXTURE_DIR, encoding: 'utf8' });

/** Runs the built CLI, which must exit 0 (its stderr is the failure message): its stdout. */
const cli = (...args: string[]): string => {
  const result = runCli(...args);
  expect(result.status, `${result.stderr}\n${result.stdout}`).toBe(0);
  return result.stdout;
};

describe('the CLI on a program with routes (spec 061 phase 3)', () => {
  beforeAll(() => requireFreshBundle());

  it('check: no error, no warning', () => {
    const report = JSON.parse(cli('check', MAIN, '--format', 'json')) as {
      readonly files: readonly { readonly diagnostics: readonly unknown[] }[];
    };
    expect(report.files.length).toBeGreaterThan(0);
    expect(report.files.flatMap(file => file.diagnostics)).toEqual([]);
  });

  it('fmt --check', () => {
    cli('fmt', '--check', MAIN);
  });

  it('smoke with the scenario', () => {
    const files = JSON.parse(
      cli('smoke', MAIN, '--scenario', SCENARIO, '--format', 'json')
    ) as SmokeReportFile[];
    expect(files).toHaveLength(1);
    expect(files[0].problems).toEqual([]);
    expect(files[0].timelines.map(timeline => timeline.name)).toEqual(['Main', 'Credits']);
  });

  it('smoke --determinism', () => {
    const files = JSON.parse(
      cli('smoke', MAIN, '--determinism', '--format', 'json')
    ) as SmokeReportFile[];
    expect(files).toHaveLength(1);
    expect(files[0].problems).toEqual([]);
    expect(files[0].timelines).toHaveLength(2);
  });

  it('names the route path in the help', () => {
    const help = cli('smoke', '--help');
    // The description of `--determinism`: up to the next option (a line that starts with a flag)
    const text = /^ {2}--determinism([\s\S]*?)(?=^ {2}-)/m.exec(help)?.[1];
    expect(text).toMatch(/route/i);
  });
});

describe('navigate to route … play from an ended hub (spec 061 phase 4)', () => {
  let tmp: string;

  beforeAll(() => {
    requireFreshBundle();
    tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'eligian-routes-play-'));
  });
  afterAll(() => {
    if (tmp !== undefined) fs.rmSync(tmp, { recursive: true, force: true });
  });

  /** A hub without timed events, whose `#go` click navigates to the chapter `One`. */
  const program = (navigate: string): string => `layout "./layout.html"
styles "./styles.css"

timeline "Hub" in "#hub" using raf {
  route "hub" at 0s unlisted
  on enter [
    selectElement("#hub")
    addClass("on")
    on click "#go" ${navigate}
  ]
  on leave [
    selectElement("#hub")
    removeClass("on")
    with "#go" { removeControllerFromElement("DOMEventListenerController") }
  ]
}

timeline "One" in "#one" using raf {
  route "one" at 0s
  at 0s..4s [ selectElement("#title") addClass("on") ] [ selectElement("#title") removeClass("on") ]
}
`;

  /** The wait lets the zero-length hub end, so the click comes from a stopped presentation. */
  const CLICK_PLAYS = {
    steps: [
      { wait: 300 },
      { snapshot: 'hub' },
      { click: '#go' },
      { wait: 500 },
      { snapshot: 'chapter' },
    ],
    assertions: [
      { after: 'hub', position: 0 },
      { after: 'chapter', timeline: 'One', position: { greaterThan: 'hub' } },
    ],
  };

  /** Writes the project to its own directory and plays the scenario. */
  const smoke = (name: string, navigate: string) => {
    const dir = path.join(tmp, name);
    fs.mkdirSync(dir);
    const file = (base: string, text: string): string => {
      const target = path.join(dir, base);
      fs.writeFileSync(target, text);
      return target;
    };
    file(
      'layout.html',
      '<div id="stage">\n  <section id="hub"><button id="go">Go</button></section>\n  <section id="one"><h1 id="title">One</h1></section>\n</div>\n'
    );
    file('styles.css', '.on {\n  opacity: 1;\n}\n');
    const main = file('main.eligian', program(navigate));
    const scenario = file('play.scenario.json', JSON.stringify(CLICK_PLAYS));
    const result = runCli('smoke', main, '--scenario', scenario, '--format', 'json');
    const output = `${result.stderr}\n${result.stdout}`;
    expect(result.stdout, output).toMatch(/^\s*\[/);
    const files = JSON.parse(result.stdout) as SmokeReportFile[];
    expect(files).toHaveLength(1);
    return { status: result.status, problems: files[0].problems, output };
  };

  it('with play the chapter plays', () => {
    const { status, problems, output } = smoke('with-play', 'navigate to route "one" play');
    expect(problems).toEqual([]);
    expect(status, output).toBe(0);
  });

  it('without play the scenario fails with a position error', () => {
    const { status, problems, output } = smoke('without-play', 'navigate to route "one"');
    expect(status, output).toBe(1);
    expect(problems.map(problem => problem.message)).toEqual([expect.stringContaining('position')]);
  });
});

describe('smoke --timeline on the routed tour (spec 061 phase 4)', () => {
  const TIMELINES = [
    'Hub',
    'Timeline & Time',
    'Actions',
    'Logic',
    'Timeline Power Tools',
    'Files & Imports',
    'Engine Reach',
    'The Editor',
    'The Command Line',
  ];

  beforeAll(() => requireFreshBundle());

  it('the hub alone fails: its menu names routes of left-out timelines', () => {
    const result = runCli('smoke', TOUR, '--timeline', 'Hub', '--format', 'json');
    const output = `${result.stderr}\n${result.stdout}`;
    expect(result.status, output).toBe(1);
    const files = JSON.parse(result.stdout) as SmokeReportFile[];
    expect(files).toHaveLength(1);
    expect(files[0].problems.map(problem => problem.message)).toContainEqual(
      expect.stringContaining('names an unknown route')
    );
  });

  it('every timeline of the menu named: no problem', () => {
    const files = JSON.parse(
      cli('smoke', TOUR, ...TIMELINES.flatMap(name => ['--timeline', name]), '--format', 'json')
    ) as SmokeReportFile[];
    expect(files).toHaveLength(1);
    expect(files[0].problems).toEqual([]);
    expect(files[0].timelines.map(timeline => timeline.name)).toEqual(TIMELINES);
    // It plays the whole tour: 8 s on a quiet machine, more than 30 on a busy runner
  }, 120_000);
});
