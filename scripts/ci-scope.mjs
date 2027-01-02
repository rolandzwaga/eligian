// Which parts of CI a change needs (.github/workflows/ci.yml, job `scope`).
//
//   node scripts/ci-scope.mjs          in CI: reads EVENT and BASE, writes the job's outputs
//   node scripts/ci-scope.mjs <base>   locally: what the changes since <base> would run
//
// A path no rule knows runs everything, so a new folder costs time, never a missed test. An unknown
// base, a manual run and the nightly run do so as well. The soak test is the exception: only a
// manual run and the nightly run have it, the nightly run when a change of the last day needs it.
//
// When a test starts to read a file outside its own package, add that file to a rule here.
import { execFileSync } from 'node:child_process';
import { appendFileSync } from 'node:fs';
import { pathToFileURL } from 'node:url';

/** The parts of CI; each is an output of the `scope` job. */
export const PARTS = [
  'lint', // Biome, the type checks, the Effect diagnostics
  'examples', // check, fmt and smoke on examples/
  'determinism', // smoke --determinism on examples/ (~1 min 40 s)
  'language', // the language tests
  'extension', // the extension, shared-utils and DevTools tests
  'cli', // the CLI tests, the MCP inspector, the startup timings, the packed tarball
  'soak', // the MCP soak test (3 to 8 min), at night only
  'website', // website/build.mjs and the playground tests
];

/** Compiled into the CLI and the extension, so everything built on it is tested. */
const LIBRARY = ['lint', 'examples', 'language', 'extension', 'cli', 'soak', 'website'];

/** The first rule that matches a path decides. */
const RULES = [
  // ---- The CLI ----
  // The soak test and the helpers it runs on
  [/^packages\/cli\/src\/__tests__\/mcp-(soak|tool-mix|test-client)/, ['lint', 'cli', 'soak']],
  // The language tests check every fixture program and the MCP docs' snippets
  [/^packages\/cli\/src\/__tests__\/__fixtures__\//, ['lint', 'language', 'cli']],
  [/^packages\/cli\/src\/mcp\/knowledge\/curriculum\//, ['lint', 'language', 'cli']],
  [/^packages\/cli\/src\/(.+\/)?__tests__\//, ['lint', 'cli']],
  [/^packages\/cli\/[^/]+\.md$/, ['cli']],
  [/^packages\/cli\//, ['lint', 'examples', 'cli', 'soak', 'website']],

  // ---- The language and shared-utils ----
  // CLI tests compile some of these fixtures
  [/^packages\/language\/src\/(.+\/)?__fixtures__\//, ['lint', 'language', 'cli']],
  [/^packages\/language\/src\/(.+\/)?__tests__\//, ['lint', 'language']],
  [/^packages\/shared-utils\/(.+\/)?__tests__\//, ['lint', 'extension']],
  [/^packages\/(language|shared-utils)\/[^/]+\.md$/, []],
  [/^packages\/(language|shared-utils)\//, LIBRARY],

  // ---- The extension ----
  // Language tests read the manifest and the snippets
  [/^packages\/extension\/(package\.json$|snippets\/)/, ['lint', 'language', 'extension']],
  // The playground runs the language server and parts of the preview in a browser
  [
    /^packages\/extension\/(src\/language\/(?!__tests__)|media\/(playhead|preview-controls|engine-lifecycle-queue|gsap-shim|keyboard-timeline|scroll-check|host-registrations)\.|workspace-sources\.mjs$)/,
    ['lint', 'extension', 'website'],
  ],
  [/^packages\/extension\//, ['lint', 'extension']],

  // ---- The playground ----
  [/^packages\/playground\/[^/]+\.md$/, []],
  [/^packages\/playground\//, ['lint', 'website']],

  // ---- The browser extension ----
  // It imports only Eligius. The CLI bundles its recorder: smoke, the MCP tools, the pages of dev
  [
    /^packages\/devtools\/(src\/(agent\/|protocol\.ts$)|tsconfig(\.agent)?\.json$)/,
    ['lint', 'examples', 'extension', 'cli', 'soak', 'website'],
  ],
  // Two of its texts, its version and its pictures are a page of the website
  [/^packages\/devtools\/(README|PRIVACY)\.md$/, ['website']],
  [/^packages\/devtools\/package\.json$/, ['lint', 'extension', 'cli', 'website']],
  [/^packages\/devtools\/store\//, ['lint', 'extension', 'website']],
  [/^packages\/devtools\/[^/]+\.md$/, []],
  [/^packages\/devtools\//, ['lint', 'extension']],

  // ---- Outside packages/ ----
  // The tour and most examples are pages of the website
  [/^examples\//, ['examples', 'determinism', 'language', 'cli', 'website']],
  // Tests compare the language reference with the compiler; it is a page of the website
  [/^LANGUAGE_SPEC\.md$/, ['language', 'cli', 'website']],
  [/^(evals|plugins|\.claude-plugin)\//, ['cli']],
  [/^\.github\/workflows\/publish-cli\.yml$/, ['cli']],
  [/^(website\/|\.github\/workflows\/pages\.yml$)/, ['website']],
  // Tests compare with these measurements
  [/^specs\/058-mcp-server\/.+\/baseline\//, ['language', 'cli']],
  // A CLI test compares it with the version, and the packed tarball gets its releases
  [/^CHANGELOG\.md$/, ['cli']],
  [/^(specs|docs|research|\.claude|\.specify|\.vscode)\//, []],
  [/^\.github\/(dependabot\.yml|workflows\/(codeql|publish|publish-devtools|test-all)\.yml)$/, []],
  [/^([^/]+\.md|LICENSE)$/, []],
];

/** The parts one path needs; everything when no rule knows it. */
export function partsOf(path) {
  const rule = RULES.find(([pattern]) => pattern.test(path));
  return rule ? rule[1] : PARTS;
}

/** The parts a change needs, in the order of PARTS. `paths` undefined: the change is unknown. */
export function scopeOf({ event, paths }) {
  const changed = new Set(paths ? paths.flatMap(partsOf) : PARTS);
  const nightly = event === 'schedule';
  const needed = new Set(nightly ? PARTS : changed);
  // A slow leak can wait for the night: the soak test holds up no pull request and no push
  const soak = event === 'workflow_dispatch' || (nightly && changed.has('soak'));
  if (!soak) needed.delete('soak');
  return PARTS.filter(part => needed.has(part));
}

/**
 * The tip of main a day ago. Two hours more than a day: GitHub starts a nightly run up to an hour
 * or so late, and a merge must not fall between two runs.
 */
function yesterday() {
  const args = ['rev-list', '-1', '--first-parent', '--before=26 hours ago', 'HEAD'];
  return execFileSync('git', args, { encoding: 'utf8' }).trim();
}

/** The paths changed since `base` (both names of a renamed file), undefined when unknown. */
function changedSince(base) {
  if (!base || /^0+$/.test(base)) return undefined;
  const git = args => execFileSync('git', args, { encoding: 'utf8', maxBuffer: 64 << 20 });
  try {
    git(['cat-file', '-e', `${base}^{commit}`]);
  } catch {
    return undefined;
  }
  return git(['diff', '--name-only', '--no-renames', '-z', base, 'HEAD']).split('\0').filter(Boolean);
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const event = process.env.EVENT ?? 'pull_request';
  const base = event === 'schedule' ? yesterday() : (process.argv[2] ?? process.env.BASE);
  const paths = event === 'workflow_dispatch' ? undefined : changedSince(base);
  const scope = scopeOf({ event, paths });

  for (const path of paths ?? []) {
    console.log(`  ${JSON.stringify(path)}: ${partsOf(path).join(' ') || 'nothing'}`);
  }
  const why = paths ? `${paths.length} changed files` : 'everything';
  const skipped = PARTS.filter(part => !scope.includes(part));
  const summary = `Runs (${why}): ${scope.join(', ') || 'nothing'}. Skipped: ${skipped.join(', ') || 'nothing'}.`;
  console.log(summary);
  if (process.env.GITHUB_OUTPUT) {
    const lines = PARTS.map(part => `${part}=${scope.includes(part)}\n`);
    appendFileSync(process.env.GITHUB_OUTPUT, lines.join(''));
  }
  if (process.env.GITHUB_STEP_SUMMARY) appendFileSync(process.env.GITHUB_STEP_SUMMARY, `${summary}\n`);
}
