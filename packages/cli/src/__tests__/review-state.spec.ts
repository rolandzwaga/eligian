/**
 * The review code `state-not-restored`: what a range changes and its own end block does not change
 * back. Every program here that gets the warning also fails `eligian smoke --determinism`, and
 * every one that does not get it passes (checked by the last test).
 */
import * as fs from 'node:fs';
import * as os from 'node:os';
import * as path from 'node:path';
import { reviewConfig } from '@eligian/language/program-checks';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { compileFile } from '../compile-file.js';
import { runSmoke } from './smoke-state-helpers.js';

interface Case {
  readonly name: string;
  readonly body: string;
  /** The start of each message */
  readonly found: readonly string[];
}

const CASES: readonly Case[] = [
  {
    name: 'a class that a later range removes',
    body: `at 1s..2s target "#a" [ addClass("on") ] []
  at 4s..5s target "#a" [ removeClass("on") ] []`,
    found: ['addClass("on") on "#a" is not undone by the end block of its own range'],
  },
  {
    name: 'a class added in an end block',
    body: `on leave [ selectElement("#a") removeClass("on") ]
  at 1s..2s target "#b" [ addClass("on") ] [ removeClass("on") selectElement("#a") addClass("on") ]
  at 3s..4s target "#b" [ addClass("on") ] [ removeClass("on") ]`,
    found: ['addClass("on") on "#a" is in an end block'],
  },
  {
    name: 'a class of on enter that a range removes',
    body: `on enter [ selectElement("#a") addClass("on") ]
  on leave [ selectElement("#a") removeClass("on") ]
  at 2s..3s target "#a" [ removeClass("on") ] []`,
    found: ['removeClass("on") on "#a" removes what on enter adds'],
  },
  {
    name: 'a text, a style and an attribute that nothing restores',
    body: `at 1s..2s target "#a" [ setElementContent("new") setStyle({ color: "red" }) ] []
  at 3s..4s target "#b" [ setElementAttributes({ title: "new" }) ] []`,
    found: [
      'setElementContent() on "#a" is not undone',
      'setStyle(color) on "#a" is not undone',
      'setElementAttributes(title) on "#b" is not undone',
    ],
  },
  {
    name: 'a plain text, and one that the other operation puts back',
    body: `at 1s..2s target "#a" [ setElementText("new") ] []
  at 3s..4s target "#b" [ setElementText("new") ] [ setElementContent("B") ]`,
    found: ['setElementText() on "#a" is not undone'],
  },
  {
    name: 'an end block that sets the same text again',
    body: 'at 1s..2s target "#a" [ setElementContent("new") ] [ setElementContent("new") ]',
    found: ['setElementContent() on "#a" sets the same in the start block and in the end block'],
  },
  {
    name: 'ranges with their inverse, closed and open',
    body: `at 1s..2s target "#a" [ addClass("on") setElementContent("new") ] [ removeClass("on") setElementContent("A") ]
  at 3s.. target "#b" [ addClass("on") ] [ removeClass("on") ]
  stagger 500ms ["#c", "#d"] at 1s.. [ selectElement(@@item) addClass("on") ] [ selectElement(@@item) removeClass("on") ]`,
    found: [],
  },
  {
    name: 'a class of on enter that a range takes away for a while',
    body: `on enter [ selectElement("#a") addClass("on") ]
  on leave [ selectElement("#a") removeClass("on") ]
  at 2s..3s target "#a" [ removeClass("on") ] [ addClass("on") ]`,
    found: [],
  },
];

let directory: string;
const write = ({ name, body }: Case): string => {
  const file = path.join(directory, `${name.replace(/\W+/g, '-')}.eligian`);
  fs.writeFileSync(
    file,
    `layout "./page.html"\nstyles "./page.css"\n\ntimeline "main" in "#page" using raf duration 6s {\n  ${body}\n}\n`
  );
  return file;
};

beforeAll(() => {
  directory = fs.mkdtempSync(path.join(os.tmpdir(), 'eligian-review-state-'));
  fs.writeFileSync(
    path.join(directory, 'page.html'),
    '<div id="page"><p id="a">A</p><p id="b">B</p><p id="c">C</p><p id="d">D</p></div>'
  );
  fs.writeFileSync(path.join(directory, 'page.css'), '.on { color: red; }');
});
afterAll(() => fs.rmSync(directory, { recursive: true, force: true }));

describe('state-not-restored', () => {
  it.each(CASES)('$name', async testCase => {
    const file = write(testCase);
    const findings = reviewConfig(await compileFile(file), file);
    expect(findings.map(({ code }) => code)).toEqual(
      testCase.found.map(() => 'state-not-restored')
    );
    testCase.found.forEach((start, index) => {
      expect(findings[index]!.message.startsWith(start), findings[index]!.message).toBe(true);
      // At the operation, not at the timeline
      expect(findings[index]!.line).toBeGreaterThan(4);
    });
  });

  it('predicts what the determinism check of smoke finds by playing', async () => {
    const results = await Promise.all(CASES.map(async c => [c.name, await runSmoke(write(c))]));
    expect(results).toEqual(CASES.map(({ name, found }) => [name, found.length > 0]));
  });
});
