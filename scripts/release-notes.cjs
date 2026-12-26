// The releases of the CLI in CHANGELOG.md, as data: `.pnpmfile.cjs` puts them into the published
// package.json as `releases`, where `eligian mcp` of an older version reads what is new
// (packages/cli/src/mcp/versions.ts). CommonJS, because the pnpmfile requires it.
'use strict';

/** Older releases are left out: the field is a summary, the changelog has everything. */
const MAX_RELEASES = 12;

/** The bold title of an entry, else its first sentence; without a "(spec 060 phase 3)". */
function titleOf(entry) {
  const text = /^\*\*(.+?)\*\*/.exec(entry)?.[1] ?? /^.+?[.:](?=\s|$)/.exec(entry)?.[0] ?? entry;
  return text
    .replace(/\s*\(spec [^)]*\)/g, '')
    .replace(/[.:]$/, '')
    .trim();
}

/** `[{ version, date, changes: ['Added: Marks', …] }]` per `## CLI x.y.z … (date)`, newest first. */
function releasesOf(changelog) {
  const releases = [];
  let release;
  let kind = '';
  for (const line of changelog.split(/\r?\n/)) {
    if (line.startsWith('## ')) {
      const heading = /^## CLI (\d+\.\d+\.\d+)\b.*\((\d{4}-\d\d-\d\d)\)$/.exec(line);
      release = heading ? { version: heading[1], date: heading[2], changes: [] } : undefined;
      if (release) releases.push(release);
    } else if (line.startsWith('### ')) {
      kind = line.slice(4).trim();
    } else if (release && line.startsWith('- ')) {
      release.changes.push(`${kind}: ${titleOf(line.slice(2))}`);
    }
  }
  return releases.slice(0, MAX_RELEASES);
}

module.exports = { releasesOf };
