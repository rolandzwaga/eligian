/**
 * What does not undo a sign-off (audit F072, F075): an asset file that arrives, and a reader with
 * another project root than the server that signed. A changed answer still does.
 */
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { cliBriefWarnings, newProgramVerdict } from '../mcp/brief/gate.js';
import { writeFirstRecord } from '../mcp/brief/known-programs.js';
import { verifyBriefFile } from '../mcp/brief/signature.js';
import { approvedBrief, evaluateBriefFile, tempProject } from './brief-helpers.js';
import { startInMemoryServer } from './mcp-test-client.js';

/** A brief that was signed before F072 was fixed, with `media/hero.png` and `media/demo.mp4` missing. */
const SIGNED = path.join(import.meta.dirname, '__fixtures__', 'brief-signed');
const PROGRAM = 'timeline "intro" in "#a" using raf {}';

const made: string[] = [];
const track = (dir: string) => {
  made.push(dir);
  return dir;
};
afterEach(() => {
  for (const dir of made.splice(0)) fs.rmSync(dir, { recursive: true, force: true });
});

function signedProject(change: (brief: string) => string = text => text) {
  const read = (name: string) => fs.readFileSync(path.join(SIGNED, name), 'utf8');
  const stateDir = track(fs.mkdtempSync(path.join(os.tmpdir(), 'eligian-state-')));
  fs.copyFileSync(path.join(SIGNED, 'brief-key'), path.join(stateDir, 'brief-key'));
  const dir = track(
    tempProject({ 'BRIEF.md': change(read('BRIEF.md')), 'STORYBOARD.md': read('STORYBOARD.md') })
  );
  return { dir, stateDir };
}

const deliver = (dir: string, files: readonly string[]) => {
  for (const file of files) {
    fs.mkdirSync(path.dirname(path.join(dir, file)), { recursive: true });
    fs.writeFileSync(path.join(dir, file), 'x');
  }
};

const verdictOf = async (dir: string, stateDir: string) =>
  (await newProgramVerdict(path.join(dir, 'main.eligian'), PROGRAM, dir, {
    ELIGIAN_STATE_DIR: stateDir,
  }))!.verdict;

describe('an asset that arrives', () => {
  it.each([
    ['none', []],
    ['one', ['media/hero.png']],
    ['both', ['media/hero.png', 'media/demo.mp4']],
  ])('%s: the brief stays approved', async (_which, files) => {
    const { dir, stateDir } = signedProject();
    deliver(dir, files);

    const evaluation = await evaluateBriefFile(dir, { stateDir });
    expect(evaluation).toMatchObject({ state: 'approved', frontier: [], changed: [] });
    // What is said about the files is about the files of now
    expect(evaluation.assets.filter(asset => asset.state === 'missing')).toHaveLength(
      2 - files.length
    );
    expect(await verifyBriefFile(dir, stateDir)).toEqual({
      confirmation: 'valid',
      approval: 'valid',
    });
    expect(await verdictOf(dir, stateDir)).toEqual({ verdict: 'runs' });
  });

  it.each([
    ['of A1', (text: string) => text.replace('hero.png | x |', 'hero.png | z |')],
    ['of A5', (text: string) => text.replace('hero.png | z |', 'hero.png | b |')],
  ])('a changed answer %s still undoes the sign-off', async (_which, change) => {
    const original = signedProject();
    const { dir, stateDir } = signedProject(change);
    expect(fs.readFileSync(path.join(dir, 'BRIEF.md'), 'utf8')).not.toBe(
      fs.readFileSync(path.join(original.dir, 'BRIEF.md'), 'utf8')
    );
    for (const files of [[], ['media/hero.png', 'media/demo.mp4']]) {
      deliver(dir, files);
      expect((await evaluateBriefFile(dir, { stateDir })).confirmationStatus).toBe('invalid');
      expect(await verdictOf(dir, stateDir)).toMatchObject({ verdict: 'refused' });
    }
  });

  it('a file that existed and is gone does', async () => {
    const { dir, stateDir } = signedProject(text =>
      // A row less in A1: as if demo.mp4 had been there
      text.replace('| media/demo.mp4 | x | y |\n', '')
    );
    expect((await evaluateBriefFile(dir, { stateDir })).state).toBe('open');
  });
});

describe('a record in the directory of the brief', () => {
  it('eligian init talks, with the server at the root: approved for the command line too', async () => {
    const root = track(tempProject({ 'talks/main.eligian': PROGRAM }));
    const dir = path.join(root, 'talks');
    const stateDir = track(fs.mkdtempSync(path.join(os.tmpdir(), 'eligian-state-')));
    const env = { ELIGIAN_STATE_DIR: stateDir };
    await writeFirstRecord(dir, ['main.eligian']);
    const server = await startInMemoryServer({ cwd: root, brief: { stateDir } });
    await approvedBrief(server, dir, {
      stateDir,
      root,
      answers: { R3: { value: 'talks/main.eligian' } },
    });

    expect(await cliBriefWarnings([path.join(dir, 'main.eligian')], root, env)).toEqual([]);
    expect(
      (await newProgramVerdict(path.join(dir, 'other.eligian'), PROGRAM, root, env))?.state
    ).toBe('approved');

    // The same brief in another directory is not the approved one
    const copy = path.join(root, 'copy');
    fs.cpSync(dir, copy, { recursive: true });
    expect(
      (await newProgramVerdict(path.join(copy, 'other.eligian'), PROGRAM, root, env))?.verdict
    ).toMatchObject({ verdict: 'refused', code: 'brief-incomplete' });
  }, 30_000);
});
