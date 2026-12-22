/**
 * Spec 061 phase 4 (FR-003, FR-010; SC-021): the two programs that teach the authoring rule for
 * deep links, taken from the documents that show them. A route shows only what actions covering
 * its position, open ranges and `on enter` put on screen: `check` and plain `smoke` pass both
 * programs, and `smoke --determinism` finds the wrong one on the route path.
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
const CURRICULUM = path.join(HERE, '..', 'mcp', 'knowledge', 'curriculum');
const LANGUAGE_SPEC = path.resolve(HERE, '..', '..', '..', '..', 'LANGUAGE_SPEC.md');

/** A file's text with `\n` line endings (a Windows checkout may have CRLF). */
const readText = (file: string): string => fs.readFileSync(file, 'utf8').replace(/\r\n?/g, '\n');

/** The part "Routes" of the language spec, up to the next heading of its level or higher. */
function routesPart(): string {
  const part = /^#### Routes\n[\s\S]*?(?=^#{1,4} )/m.exec(readText(LANGUAGE_SPEC));
  if (!part) throw new Error("LANGUAGE_SPEC.md has no part '#### Routes'");
  return part[0];
}

/** The documents that show the two programs. */
const DOCUMENTS: readonly (readonly [string, () => string])[] = [
  ['map-routes', () => readText(path.join(CURRICULUM, 'map-routes.md'))],
  ['LANGUAGE_SPEC.md', routesPart],
];

const VERDICTS = ['Wrong', 'Right'] as const;
type Verdict = (typeof VERDICTS)[number];

/** What the programs select and the class they toggle. */
const LAYOUT = `<div id="stage">
  <section id="hub"><button id="go">Go</button></section>
  <section id="chapter">
    <h1 id="title">Chapter</h1>
    <p id="text">Summary</p>
  </section>
</div>
`;
const STYLES = '.in {\n  opacity: 1;\n}\n';

/** The first `eligian` block after the line that starts with `Wrong:` or `Right:`. */
function exampleAfter(markdown: string, verdict: Verdict): string {
  const lines = markdown.split('\n');
  const intro = lines.findIndex(line => line.startsWith(`${verdict}:`));
  const open = lines.indexOf('```eligian', intro + 1);
  const end = lines.indexOf('```', open + 1);
  if (intro === -1 || open === -1 || end === -1) {
    throw new Error(`no eligian block after a line that starts with '${verdict}:'`);
  }
  return `${lines.slice(open + 1, end).join('\n')}\n`;
}

/** The seconds of the last route of a program: the deep link the example is about. */
function lastRouteTime(program: string): number {
  const times = [...program.matchAll(/^\s*route "[^"]+" at (\d+(?:\.\d+)?)s/gm)];
  if (times.length === 0) throw new Error('the example declares no route at a literal time');
  return Number(times[times.length - 1][1]);
}

interface CheckReport {
  readonly files: readonly { readonly diagnostics: readonly unknown[] }[];
}

interface SmokeReportFile {
  readonly problems: readonly {
    readonly code: string;
    readonly message: string;
    readonly time?: number;
  }[];
}

describe.each(DOCUMENTS)(
  'the authoring rule for deep links in %s (spec 061 phase 4)',
  (_id, read) => {
    let tmp: string;
    let programs: Record<Verdict, string>;

    beforeAll(() => {
      requireFreshBundle();
      const markdown = read();
      programs = { Wrong: exampleAfter(markdown, 'Wrong'), Right: exampleAfter(markdown, 'Right') };
      tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'eligian-authoring-rule-'));
      for (const verdict of VERDICTS) {
        const dir = path.join(tmp, verdict);
        fs.mkdirSync(dir);
        fs.writeFileSync(path.join(dir, 'main.eligian'), programs[verdict]);
        fs.writeFileSync(path.join(dir, 'layout.html'), LAYOUT);
        fs.writeFileSync(path.join(dir, 'styles.css'), STYLES);
      }
    });
    afterAll(() => {
      if (tmp !== undefined) fs.rmSync(tmp, { recursive: true, force: true });
    });

    /** Runs the built CLI in the example's project, whatever its exit status. */
    const cli = (verdict: Verdict, ...args: string[]) => {
      const result = spawnSync(process.execPath, [BIN, ...args], {
        cwd: path.join(tmp, verdict),
        encoding: 'utf8',
      });
      return { ...result, output: `${result.stderr}\n${result.stdout}` };
    };

    it.each(VERDICTS)('%s: check finds nothing and plain smoke passes', verdict => {
      const check = cli(verdict, 'check', 'main.eligian', '--format', 'json');
      expect(check.status, check.output).toBe(0);
      const report = JSON.parse(check.stdout) as CheckReport;
      expect(report.files).toHaveLength(1);
      expect(report.files.flatMap(file => file.diagnostics)).toEqual([]);

      const smoke = cli(verdict, 'smoke', 'main.eligian');
      expect(smoke.status, smoke.output).toBe(0);
    });

    it('Right: smoke --determinism passes', () => {
      const { status, output } = cli(
        'Right',
        'smoke',
        'main.eligian',
        '--determinism',
        '--format',
        'json'
      );
      expect(status, output).toBe(0);
    });

    it('Wrong: smoke --determinism finds the route', () => {
      const { status, stdout, output } = cli(
        'Wrong',
        'smoke',
        'main.eligian',
        '--determinism',
        '--format',
        'json'
      );
      expect(status, output).toBe(1);
      const [file] = JSON.parse(stdout) as SmokeReportFile[];
      expect(file.problems).toContainEqual(
        expect.objectContaining({
          code: 'position-nondeterministic',
          time: lastRouteTime(programs.Wrong),
          message: expect.stringContaining('after the route path'),
        })
      );
    });
  }
);
