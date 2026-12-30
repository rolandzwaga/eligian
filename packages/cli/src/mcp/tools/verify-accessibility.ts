/**
 * The step `accessibility` of `eligian_verify` (spec 065 phase 3): `eligian a11y` in a child
 * process, as `eligian_look` runs `eligian look`, and next to it what the brief asks for.
 *
 * Without a browser the page is not looked at, and the step is `skipped`; what the brief asks for is
 * still compared with the program.
 */
import * as fs from 'node:fs';
import * as path from 'node:path';
import { Effect } from 'effect';
import type { AccessibilityFinding } from '../../render/a11y.js';
import type { AccessibilityFileReport, AccessibilityReport } from '../../render/a11y-command.js';
import type { AccessibilityFeatures } from '../../render/a11y-features.js';
import { answeredValue, checkPrograms } from '../brief/gate.js';
import { type McpDiagnostic, smokeToMcpDiagnostics } from '../diagnostics.js';
import type { ToolError } from '../errors.js';
import { loadKnowledge } from '../knowledge/load.js';
import { projectRoot } from '../paths.js';
import { makeTemp, removeTemp, spawnWithBrowser } from './look.js';
import { defaultCliPath, type ToolContext } from './smoke.js';

export interface AccessibilityStep {
  readonly result: 'ok' | 'failed' | 'skipped';
  readonly summary: string;
  readonly problems: readonly McpDiagnostic[];
  /** What the rules cannot decide */
  readonly lookAt: readonly string[];
}

/** An answer of the brief that the program does not have; `value` gives the answer to a question */
export function briefMismatches(
  value: (id: string) => unknown,
  program: {
    /** Undefined when the program could not be compiled for the page */
    readonly features?: AccessibilityFeatures;
    /** The codes that `eligian_check` and `eligian a11y` gave */
    readonly codes: ReadonlySet<string>;
    /** The program and the files it names, as one text */
    readonly text: string;
  }
): string[] {
  const { features, codes, text } = program;
  const answer = value('X3') as { focus?: unknown; announce?: unknown } | undefined;
  const views = (features?.views.length ?? 0) > 1 ? features!.views : [];
  const without = (kind: 'focus' | 'announce') =>
    answer?.[kind] === 'yes' ? views.filter(view => !view[kind]).map(view => view.timeline) : [];
  const listed = (names: readonly string[]) => names.map(name => `"${name}"`).join(', ');
  const [noFocus, silent] = [without('focus'), without('announce')];
  const alts = value('A5');
  const plain = (one: string) =>
    one
      .replace(/&quot;/g, '"')
      .replace(/&#39;|&apos;/g, "'")
      .replace(/&amp;/g, '&')
      .replace(/\\(["'])/g, '$1')
      .replace(/\s+/g, ' ')
      .trim();
  const written = plain(text);
  const missing = Array.isArray(alts)
    ? (alts as readonly { image?: unknown; alt?: unknown }[]).filter(
        ({ alt }) => typeof alt === 'string' && !written.includes(plain(alt))
      )
    : [];
  const keyboard = ['a11y-control-not-reached', 'a11y-focus-not-visible', 'a11y-focus-trapped'];
  return [
    ...(value('X2') === true && keyboard.some(code => codes.has(code))
      ? ['X2 (everything with the keyboard): the walk with the Tab key found problems']
      : []),
    ...(noFocus.length > 0
      ? [`X3 (move the focus): no setFocus in the on enter of ${listed(noFocus)}`]
      : []),
    ...(silent.length > 0
      ? [`X3 (announce the view): no announceToScreenReader in the on enter of ${listed(silent)}`]
      : []),
    ...(value('X4') === 'captions' && features?.captions === false
      ? [
          'X4 (captions): no `captions` that a visitor can see or switch on, no SubtitlesController, and nothing timed on a video or audio timeline',
        ]
      : []),
    ...(value('X5') === true && features?.pause === false
      ? ['X5 (a pause control): nothing pauses the presentation']
      : []),
    ...((value('D7') === 'shorten' || value('D7') === 'remove') &&
    codes.has('a11y-motion-without-reduced')
      ? ['D7 (reduced motion): no prefers-reduced-motion rule']
      : []),
    ...missing.map(({ image, alt }) => `A5 (alt text): "${alt}", of ${image}, is nowhere`),
  ];
}

/** The text of a program and of the text files it names, and those that these name. */
function textOf(file: string, seen = new Set<string>()): string {
  if (seen.has(file)) return '';
  seen.add(file);
  let text: string;
  try {
    text = fs.readFileSync(file, 'utf8');
  } catch {
    return '';
  }
  const named = [...text.matchAll(/["'](\.[^"'\n]+\.(?:eligian|html?|json|[cm]?[jt]s))["']/g)];
  return [
    text,
    ...named.map(([, name]) => textOf(path.resolve(path.dirname(file), name!), seen)),
  ].join('\n');
}

const MAX_NAMED = 5;
/** The elements, without the place: a diagnostic has fields for that */
const named = ({ message, selectors, positions, wcag }: AccessibilityFinding): string => {
  const more = selectors.length - MAX_NAMED;
  return [
    message.replace(/\.$/, ''),
    ` (on ${selectors.slice(0, MAX_NAMED).join(', ')}${more > 0 ? ` and ${more} more` : ''}`,
    positions > 1 ? `, at ${positions} positions` : '',
    wcag.length > 0 ? `; WCAG ${wcag.join(', ')})` : ')',
  ].join('');
};

const reportOf = (stdout: string): AccessibilityReport | undefined => {
  try {
    return JSON.parse(stdout) as AccessibilityReport;
  } catch {
    return undefined;
  }
};

const isChecked = (
  report: AccessibilityFileReport
): report is Exclude<AccessibilityFileReport, { failure: string }> => !('failure' in report);

const plural = (n: number, word: string): string => `${n} ${word}${n === 1 ? '' : 's'}`;

export const accessibilityStep = (
  files: readonly string[],
  options: {
    readonly timelines?: readonly string[];
    readonly timeoutMs: number;
    /** The codes of the check that came before */
    readonly checked: ReadonlySet<string>;
  },
  context: ToolContext
): Effect.Effect<AccessibilityStep, ToolError> =>
  Effect.gen(function* () {
    const root = yield* projectRoot(context.ai, context.cwd);
    const gates = yield* checkPrograms(root, files, context.gate);
    const knowledge = yield* loadKnowledge(context.docsRoot);
    const outcome = yield* Effect.acquireUseRelease(
      makeTemp('a11y'),
      temp =>
        spawnWithBrowser(
          context.smoke?.cliPath ?? defaultCliPath(),
          [
            'a11y',
            ...files,
            '--format=json',
            ...(options.timelines ?? []).map(name => `--timeline=${name}`),
          ],
          root.root,
          temp,
          options.timeoutMs,
          context.smoke?.onSpawn
        ),
      removeTemp
    );
    const byHand = `npx eligian a11y ${files.map(file => path.relative(root.root, file)).join(' ')}`;
    if (outcome.timedOut) {
      return {
        result: 'skipped',
        summary: `stopped after ${options.timeoutMs} ms: raise timeoutMs, pass timelines, or run \`${byHand}\``,
        problems: [],
        lookAt: [],
      };
    }
    const report = reportOf(outcome.stdout);
    if (!report) {
      const said = outcome.stderr.trim().split('\n').slice(-3).join(' ');
      return {
        result: 'skipped',
        summary: `eligian a11y gave no answer${said ? `: ${said}` : ''}`,
        problems: [],
        lookAt: [],
      };
    }

    const failures = report.files.flatMap(one => ('failure' in one ? [one.failure] : []));
    const checked = report.files.filter(isChecked);
    const skipped = checked.find(one => one.skipped !== undefined)?.skipped;
    const findings = checked.flatMap(({ file, findings }) =>
      findings.map(finding => ({ file, finding }))
    );
    const problems = smokeToMcpDiagnostics(
      findings.map(({ file, finding }) => ({
        file,
        severity: 'warning' as const,
        code: finding.code,
        message: named(finding),
        location: finding.place,
        timeline: finding.timeline,
        time: finding.position,
      })),
      knowledge.overlays,
      file => fs.readFileSync(file, 'utf8')
    );
    const mismatches = checked.flatMap(({ file, features, findings }) => {
      const evaluation = gates.find(gate => gate.file === file)?.evaluation;
      return evaluation === undefined
        ? []
        : briefMismatches(id => answeredValue(evaluation, id), {
            features,
            codes: new Set([...options.checked, ...findings.map(({ code }) => code)]),
            text: textOf(file),
          });
    });
    const positions = checked
      .flatMap(({ timelines }) => timelines)
      .reduce((sum, timeline) => sum + timeline.positions, 0);
    const lookAt = checked.flatMap(({ review }) =>
      review.map(finding => `${named(finding)}, at ${finding.position} s of "${finding.timeline}"`)
    );
    return {
      result:
        failures.length + problems.length + mismatches.length > 0
          ? 'failed'
          : skipped === undefined
            ? 'ok'
            : 'skipped',
      summary: [
        ...failures,
        ...(skipped !== undefined
          ? [`the page was not looked at, ${skipped}`]
          : checked.length > 0
            ? [
                `the page at ${plural(positions, 'position')}: ${plural(problems.length, 'finding')}`,
              ]
            : []),
        ...(mismatches.length > 0 ? [`not as in the brief: ${mismatches.join('; ')}`] : []),
        ...(lookAt.length > 0 ? [`${lookAt.length} to look at (lookAt)`] : []),
      ].join('; '),
      problems,
      lookAt,
    };
  });
