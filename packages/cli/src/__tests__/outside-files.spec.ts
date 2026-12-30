/** Which files outside the program's directory `eligian dev` watches. */
import * as fs from 'node:fs';
import * as os from 'node:os';
import * as path from 'node:path';
import { describe, expect, it } from 'vitest';
import { isInside, outsideFiles } from '../dev/outside-files.js';

const EXAMPLES = path.resolve(import.meta.dirname, '../../../../examples');

describe('outsideFiles', () => {
  it('the shared controls of an example: the library and what it uses', () => {
    const files = outsideFiles(path.join(EXAMPLES, 'race', 'film.eligian'));
    const names = [...files].map(file => path.relative(EXAMPLES, file).replace(/\\/g, '/'));
    expect(names).toEqual(
      expect.arrayContaining([
        'controls/controls.eligian',
        'controls/controls.css',
        'controls/controls.html',
      ])
    );
    expect(names.filter(name => name.startsWith('race/'))).toEqual([]);
  });

  it('a program of its own directory uses none', () => {
    const files = outsideFiles(path.join(EXAMPLES, 'eligian-tour', 'tour.eligian'));
    expect([...files]).toEqual([]);
  });

  it('names with a space, bare names in a stylesheet, and what is not there yet', () => {
    const root = fs.mkdtempSync(path.join(os.tmpdir(), 'eligian-outside-'));
    try {
      const write = (file: string, text: string) => {
        fs.mkdirSync(path.dirname(path.join(root, file)), { recursive: true });
        fs.writeFileSync(path.join(root, file), text);
      };
      write(
        'app/main.eligian',
        `// it's a program that does not parse
layout '../shared/my layout.html'
styles "../shared/base.css?v=2"
extensions "../shared/host" { operation`
      );
      write('shared/my layout.html', '<img src="café.png"><p title="nav.a">');
      write('shared/café.png', '');
      write('shared/base.css', '@import "theme.css";\n#a { background: url(back.png) }');
      write('shared/theme.css', '');
      write('shared/host.ts', "import './panel.js';\nimport './later.json';");
      write('shared/panel.ts', '');
      const files = [...outsideFiles(path.join(root, 'app/main.eligian'))];
      expect(files.map(file => path.basename(file)).sort()).toEqual([
        'base.css',
        'café.png',
        'host.ts',
        'later.json',
        'my layout.html',
        'panel.ts',
        'theme.css',
      ]);
    } finally {
      fs.rmSync(root, { recursive: true, force: true });
    }
  });

  it('isInside', () => {
    const at = path.resolve('a', 'b');
    expect(isInside(at, path.join(at, 'c', 'd.css'))).toBe(true);
    expect(isInside(at, path.join(at, '..x.css'))).toBe(true);
    expect(isInside(at, path.resolve('a', 'c.css'))).toBe(false);
    expect(isInside(at, path.resolve('a', 'bc', 'd.css'))).toBe(false);
  });
});
