/** `eligian project` (spec 069 phase 3); the graph itself is tested in language */
import * as fs from 'node:fs';
import * as os from 'node:os';
import * as path from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { runProject } from '../project.js';

describe('eligian project', () => {
  let dir: string;
  beforeEach(() => {
    dir = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), 'eligian-project-')));
    const write = (name: string, text: string) => fs.writeFileSync(path.join(dir, name), text);
    write('l.eligian', 'library l\naction one() [ wait(1) ]\naction two() [ one() ]\n');
    write('s.css', 'p { color: red }\n');
    write(
      'p.eligian',
      `styles "./s.css"
import { two } from "./l.eligian"
timeline "t" in "body" using raf {
  at 0s..1s two()
}
`
    );
  });
  afterEach(() => fs.rmSync(dir, { recursive: true, force: true }));

  const project = (touches?: string, format: 'pretty' | 'json' = 'pretty') =>
    runProject('.', { cwd: dir, format, touches });

  it('lists the programs and who uses the libraries', async () => {
    const { output, exitCode } = await project();
    expect(exitCode).toBe(0);
    expect(output).toBe(`p.eligian
  libraries
    l.eligian
  files
    s.css

l.eligian  library, used by 1 program
  one  p.eligian
  two  p.eligian

biggest actions (operations, nesting, parameters)
    1   0   0  one  l.eligian:2
    1   0   0  two  l.eligian:3

biggest timelines (events)
    1  t  p.eligian:3

1 program, 1 library`);
    const { programs } = JSON.parse((await project(undefined, 'json')).output);
    expect(programs).toEqual([{ file: 'p.eligian', libraries: ['l.eligian'], files: ['s.css'] }]);
  });

  it('shows what a change of an action touches', async () => {
    expect((await project('one')).output).toBe(`action one  l.eligian:2

through the actions
  two  l.eligian:3

p.eligian
  timeline "t"
       4  at 0s..1s two()

1 program, 1 place`);
  });

  it('shows what a change of a file touches', async () => {
    const { found, programs } = JSON.parse((await project('s.css', 'json')).output);
    expect(found).toEqual([{ kind: 'file', name: 's.css', file: 's.css' }]);
    expect(programs).toMatchObject([{ file: 'p.eligian', places: [{ line: 1 }] }]);
  });

  it('exits with 2 when there is nothing to show', async () => {
    expect(await project('nope')).toMatchObject({
      exitCode: 2,
      error: "No action or file in . has the name 'nope'",
    });
    fs.writeFileSync(path.join(dir, 'other.css'), '');
    expect(await project('other.css')).toMatchObject({
      exitCode: 2,
      error: 'No program in . uses other.css',
    });
    const empty = path.join(dir, 'empty');
    fs.mkdirSync(empty);
    expect(await runProject('empty', { cwd: dir, format: 'json' })).toMatchObject({ exitCode: 2 });
  });
});
