// `pnpm pack --pnpmfile <this file>` runs `beforePacking`: the package.json in the tarball changes, the one
// in the repository does not. Not a default .pnpmfile.cjs: that puts its checksum into the lockfile, and an
// install that ignores it (Dependabot) then no longer matches.
'use strict';

const fs = require('node:fs');
const path = require('node:path');
const { releasesOf } = require('./release-notes.cjs');

/** The CLI carries its releases, so that an older `eligian mcp` can say what is new. */
function beforePacking(pkg) {
  if (pkg.name !== 'eligian') return pkg;
  const releases = releasesOf(fs.readFileSync(path.join(__dirname, '..', 'CHANGELOG.md'), 'utf8'));
  if (releases[0]?.version !== pkg.version) {
    throw new Error(
      `CHANGELOG.md has no section "## CLI ${pkg.version} (date)" on top of the CLI releases (found: ${releases[0]?.version ?? 'none'})`
    );
  }
  return { ...pkg, releases };
}

module.exports = { hooks: { beforePacking } };
