// node --test scripts/ci-scope.test.mjs
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { PARTS, partsOf, scopeOf } from './ci-scope.mjs';

const pr = (...paths) => scopeOf({ event: 'pull_request', paths }).join(' ');
const nightly = paths => scopeOf({ event: 'schedule', paths }).join(' ');
const all = PARTS.join(' ');
const withoutSoak = PARTS.filter(part => part !== 'soak').join(' ');

test('an extension change runs the lint and the extension tests', () => {
  assert.equal(pr('packages/extension/media/preview.ts', 'README.md'), 'lint extension');
  // Language tests read the manifest
  assert.equal(pr('packages/extension/package.json'), 'lint language extension');
  assert.equal(pr('packages/devtools/src/panel/app.tsx'), 'lint extension');
  // The CLI bundles the recorder
  assert.equal(
    pr('packages/devtools/src/agent/agent.ts'),
    'lint examples extension cli website'
  );
  assert.equal(pr('packages/devtools/AGENTS.md', '.github/workflows/publish-devtools.yml'), '');
  assert.equal(pr('.github/workflows/test-all.yml'), '');
  // A page of the website
  assert.equal(pr('packages/devtools/README.md'), 'website');
  assert.equal(pr('packages/devtools/store/amo.json'), 'lint extension website');
});

test('the playground runs the language server in a browser', () => {
  assert.equal(pr('packages/extension/src/language/main.ts'), 'lint extension website');
  assert.equal(pr('packages/extension/media/playhead.ts'), 'lint extension website');
  assert.equal(pr('packages/extension/src/language/__tests__/a.spec.ts'), 'lint extension');
  assert.equal(pr('packages/playground/src/worker.ts'), 'lint website');
  assert.equal(pr('packages/playground/AGENTS.md'), '');
});

test('a change of the language, shared-utils or the CLI runs what is built on it', () => {
  const library = 'lint examples language extension cli website';
  assert.equal(pr('packages/language/src/eligian.langium'), library);
  assert.equal(pr('packages/shared-utils/src/errors.ts'), library);
  assert.equal(pr('packages/cli/src/mcp/server.ts'), 'lint examples cli website');
});

test('a change of tests runs those tests', () => {
  assert.equal(pr('packages/cli/src/__tests__/init.spec.ts'), 'lint cli');
  assert.equal(pr('packages/cli/src/mcp/brief/__tests__/tree.spec.ts'), 'lint cli');
  assert.equal(pr('packages/language/src/css/__tests__/a.spec.ts'), 'lint language');
  assert.equal(pr('packages/shared-utils/__tests__/errors.spec.ts'), 'lint extension');
});

test('fixtures and docs that another package tests run its tests too', () => {
  assert.equal(pr('packages/cli/src/__tests__/__fixtures__/a.eligian'), 'lint language cli');
  assert.equal(
    pr('packages/language/src/compiler/__tests__/__fixtures__/routes/a.eligian'),
    'lint language cli'
  );
  assert.equal(pr('packages/cli/src/mcp/knowledge/curriculum/cues.md'), 'lint language cli');
  assert.equal(pr('LANGUAGE_SPEC.md'), 'language cli website');
  assert.equal(pr('specs/058-mcp-server/phase-0/baseline/codes.json'), 'language cli');
  assert.equal(pr('.github/workflows/publish-cli.yml'), 'cli');
});

test('the files of the soak test run it in the night', () => {
  for (const name of ['mcp-soak-harness.ts', 'mcp-tool-mix.ts', 'mcp-test-client.ts']) {
    const path = `packages/cli/src/__tests__/${name}`;
    assert.equal(pr(path), 'lint cli', name);
    assert.equal(nightly([path]), all, name);
  }
});

test('the website and the examples run their own checks', () => {
  assert.equal(pr('website/host.mjs'), 'website');
  assert.equal(pr('examples/demo.eligian'), 'examples determinism language cli website');
  assert.equal(pr('examples/eligian-tour/a.css'), 'examples determinism language cli website');
});

test('the changelog runs the CLI tests that read it', () => {
  assert.equal(pr('CHANGELOG.md'), 'cli');
});

test('documents run nothing', () => {
  assert.equal(pr('README.md', 'specs/061-routes/roadmap.md', '.claude/settings.json'), '');
});

test('everything but the soak test runs for the lockfile, the CI itself, an unknown path and an unknown change', () => {
  for (const path of [
    'pnpm-lock.yaml',
    'package.json',
    'patches/a.patch',
    '.github/workflows/ci.yml',
    '.github/actions/setup/action.yml',
    'scripts/ci-scope.mjs',
    'packages/new-package/src/index.ts',
    'new-folder/a.ts',
  ]) {
    assert.equal(pr(path), withoutSoak, path);
  }
  assert.equal(scopeOf({ event: 'pull_request', paths: undefined }).join(' '), withoutSoak);
});

test('a manual run has the soak test too', () => {
  assert.equal(scopeOf({ event: 'workflow_dispatch', paths: undefined }).join(' '), all);
});

test('one path among many decides for the whole change', () => {
  assert.equal(pr('README.md', 'website/host.mjs', 'pnpm-lock.yaml'), withoutSoak);
});

test('a push leaves out the soak test only', () => {
  const push = paths => scopeOf({ event: 'push', paths }).join(' ');
  assert.equal(push(['packages/cli/src/mcp/server.ts']), 'lint examples cli website');
  assert.equal(push(undefined), withoutSoak);
});

test('the nightly run leaves out the soak test when no change of the last day needs it', () => {
  assert.equal(nightly([]), withoutSoak);
  assert.equal(nightly(['website/host.mjs', 'packages/extension/media/preview.ts']), withoutSoak);
  assert.equal(nightly(['packages/cli/src/mcp/server.ts']), all);
  assert.equal(nightly(undefined), all);
});

test('ci.yml declares every part as an output, and uses each', () => {
  const ci = readFileSync(new URL('../.github/workflows/ci.yml', import.meta.url), 'utf8');
  const declared = [...ci.matchAll(/^ {6}([\w-]+): \$\{\{ steps\.scope\.outputs\.([\w-]+) \}\}$/gm)];
  assert.deepEqual(declared.map(([, name]) => name), PARTS);
  for (const [, name, output] of declared) assert.equal(name, output);
  const used = new Set([...ci.matchAll(/needs\.scope\.outputs\.([\w-]+)/g)].map(([, name]) => name));
  assert.deepEqual([...used].sort(), [...PARTS].sort());
});

test('a rule never names a part that does not exist', () => {
  for (const path of ['packages/cli/a.ts', 'packages/language/a.ts', 'examples/a', 'website/a']) {
    for (const part of partsOf(path)) assert.ok(PARTS.includes(part), part);
  }
});
