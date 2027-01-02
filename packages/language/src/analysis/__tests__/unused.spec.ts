/** What nothing uses (spec 069 phase 1), over files on disk as `eligian check` loads them */
import * as fs from 'node:fs';
import * as os from 'node:os';
import * as path from 'node:path';
import { Effect } from 'effect';
import { afterEach, beforeEach, describe, expect, test } from 'vitest';
import { type CheckDiagnostic, checkFiles as checkEffect } from '../../compiler/index.js';
import { ANALYSIS_CODES, findingKind } from '../codes.js';
import { ignoreFindings, ignoresIn, isSilenced, silencedBy } from '../ignore.js';

const checkFiles = (...args: Parameters<typeof checkEffect>) =>
  Effect.runPromise(checkEffect(...args));

let dir: string;
const write = (files: Readonly<Record<string, string>>): void => {
  for (const [name, text] of Object.entries(files)) {
    fs.mkdirSync(path.dirname(path.join(dir, name)), { recursive: true });
    fs.writeFileSync(path.join(dir, name), text);
  }
};

const timeline = (body: string) => `timeline "t" in "body" using raf {\n${body}\n}\n`;
const BEAT = '  at 0s..1s [ selectElement("p") ] [ ]';

/** The findings of the analysis, in the Eligian files that are written */
async function analysis(
  files: Readonly<Record<string, string>>,
  scope: 'file' | 'project' = 'project'
): Promise<CheckDiagnostic[]> {
  write(files);
  const sources = Object.keys(files).filter(name => name.endsWith('.eligian'));
  const results = await checkFiles(
    sources.map(name => path.join(dir, name)),
    { analysis: { scope, kinds: ['unused'] } }
  );
  const all = results.flatMap(({ diagnostics }) => diagnostics);
  expect(all.filter(({ severity }) => severity === 'error')).toEqual([]);
  return all.filter(({ code }) => (ANALYSIS_CODES as readonly string[]).includes(code));
}
const found = async (...args: Parameters<typeof analysis>) =>
  (await analysis(...args)).map(({ file, line, code }) => [path.basename(file), line, code]);

/** Every finding in one program */
async function checkText(text: string): Promise<readonly CheckDiagnostic[]> {
  write({ 'p.eligian': text });
  return (await checkFiles([path.join(dir, 'p.eligian')], { analysis: { scope: 'file' } }))[0]
    .diagnostics;
}

/** The text after the quick fix */
const repaired = (text: string, { data }: CheckDiagnostic): string => {
  const fix = data!.quickFix!;
  const lines = text.split('\n');
  const at = (line: number, column: number) =>
    lines.slice(0, line - 1).reduce((sum, { length }) => sum + length + 1, 0) + column - 1;
  return (
    text.slice(0, at(fix.line, fix.column)) +
    fix.newText +
    text.slice(at(fix.endLine, fix.endColumn))
  );
};

beforeEach(() => {
  dir = fs.mkdtempSync(path.join(os.tmpdir(), 'eligian-unused-'));
});
afterEach(() => fs.rmSync(dir, { recursive: true, force: true }));

describe('actions', () => {
  const show = (name: string) => `action ${name}() [ selectElement("p") ]\n`;

  test('one of a program that nothing calls', async () => {
    const text = `${show('used')}${show('left')}${timeline('  at 0s..1s used()')}`;
    const [finding, ...others] = await analysis({ 'p.eligian': text });
    expect(others).toEqual([]);
    expect(finding).toMatchObject({
      code: 'unused-action',
      severity: 'warning',
      message: "Nothing uses the action 'left'",
      line: 2,
      column: 8,
      endColumn: 12,
    });
    expect(repaired(text, finding)).toBe(`${show('used')}${timeline('  at 0s..1s used()')}`);
  });

  test('its own comment goes with it, and the empty line after it', async () => {
    const before = `const beat = 1s\n\n`;
    const after = timeline('  at 0s..@beat [ selectElement("p") ] [ ]');
    const text = `${before}/**\n * Shows it\n */\n${show('left')}\n${after}`;
    const [finding] = await analysis({ 'p.eligian': text });
    expect(repaired(text, finding)).toBe(before + after);
  });

  test('one that is named in a text or in host code is used', async () => {
    expect(
      await found({
        'p.eligian': `extensions "./host.ts" {\n  operation go()\n}\n${show('byName')}${show('byHost')}${timeline('  at 0s..1s [ requestAction("byName") startAction() go() ] [ ]')}`,
        'host.ts': `export const operations = { go: () => start('byHost') };`,
      })
    ).toEqual([]);
  });

  test('one whose end a click starts is used', async () => {
    const glow = 'endable action glow() [ selectElement("p") ] [ selectElement("p") ]\n';
    const listen = (name: string) =>
      `  on enter [ selectElement("p") addController("DOMEventListenerController", "click", ["${name}"]) ]`;
    const text = (name: string) => `${glow}${timeline(`${listen(name)}\n${BEAT}`)}`;
    expect(await found({ 'p.eligian': text('end:glow') })).toEqual([]);
  });

  const LIBRARY = `library l\n${show('used')}${show('left')}private ${show('hidden')}`;
  const USER = `import { used } from "./l.eligian"\n${timeline('  at 0s..1s used()')}`;

  test('of a library: a private one, and a hint about one that no program imports', async () => {
    const findings = await analysis({ 'p.eligian': USER, 'l.eligian': LIBRARY });
    expect(findings.map(({ line, severity }) => [line, severity])).toEqual([
      [3, 'hint'],
      [4, 'warning'],
    ]);
  });

  test('of a library that nobody imports: only the private one', async () => {
    expect(await found({ 'p.eligian': timeline(BEAT), 'l.eligian': LIBRARY })).toEqual([
      ['l.eligian', 4, 'unused-action'],
    ]);
  });

  test('of a library, when not all files are checked: only the private one', async () => {
    expect(await found({ 'p.eligian': USER, 'l.eligian': LIBRARY }, 'file')).toEqual([
      ['l.eligian', 4, 'unused-action'],
    ]);
  });

  test('of a library, when a file does not parse: no hint, as it can import anything', async () => {
    write({ 'p.eligian': USER, 'l.eligian': LIBRARY, 'q.eligian': 'import { left from' });
    const results = await checkFiles(
      ['p', 'l', 'q'].map(name => path.join(dir, `${name}.eligian`)),
      { analysis: { scope: 'project' } }
    );
    expect(results.flatMap(r => r.diagnostics).filter(d => d.severity === 'hint')).toEqual([]);
  });
});

describe('imports', () => {
  const LIBRARY = `library l\n${['one', 'two', 'three'].map(n => `action ${n}() [ selectElement("p") ]\n`).join('')}`;
  const program = (names: string, call: string) =>
    `import { ${names} } from "./l.eligian"\n${timeline(`  at 0s..1s ${call}()`)}`;

  test.each([
    ['one, two, three', 'one', ['one, three', 'one, two']],
    ['one, two', 'two', ['two']],
    ['one as first, two', 'first', ['one as first']],
  ])('{ %s } of which only %s is called', async (names, call, left) => {
    const text = program(names, call);
    const findings = (await analysis({ 'p.eligian': text, 'l.eligian': LIBRARY }, 'file')).filter(
      ({ code }) => code === 'unused-import'
    );
    expect(findings.map(finding => repaired(text, finding))).toEqual(
      left.map(names => program(names, call))
    );
  });

  test('the whole line when it is the only one', async () => {
    const text = program('one', 'requestAction("two") startAction').replace(
      ' requestAction("two") startAction()',
      ' [ selectElement("p") ] [ ]'
    );
    const [finding] = await analysis({ 'p.eligian': text, 'l.eligian': LIBRARY }, 'file');
    expect(repaired(text, finding)).toBe(text.slice(text.indexOf('timeline')));
  });

  test('HTML that nothing places; a stylesheet is there to be loaded', async () => {
    const text = `import card from "./card.html"\nimport hint from "./hint.html"\nimport theme from "./theme.css"\n${timeline('  at 0s..1s [ selectElement("p") setElementContent(@card) ] [ ]')}`;
    expect(
      await found({
        'p.eligian': text,
        'card.html': '<p>1</p>',
        'hint.html': '<p>2</p>',
        'theme.css': 'p { color: red }',
      })
    ).toEqual([['p.eligian', 2, 'unused-import']]);
  });
});

describe('constants', () => {
  test('a global one and one in an action', async () => {
    const text = `const beat = 1s\nconst left = 2\naction a() [\n  const inner = 3\n  selectElement("p")\n]\n${timeline('  at 0s..@beat a()')}`;
    expect(await found({ 'p.eligian': text })).toEqual([
      ['p.eligian', 2, 'unused-constant'],
      ['p.eligian', 4, 'unused-constant'],
    ]);
  });

  test('one that is read from the global data is used', async () => {
    const text = `const a = [$globaldata.c]\nconst b = [$globaldata.c]\n${timeline('  on enter [ setData({ "$globaldata.c": 1 }) ]\n  at 0s..1s [ selectElement("p") log($globaldata.a) log("$globaldata.b") ] [ ]')}`;
    expect(await found({ 'p.eligian': text })).toEqual([]);
  });
});

describe('parameters', () => {
  const program = (parameters: string, body: string) =>
    `action a(${parameters}) [\n  selectElement("p")\n  ${body}\n]\n${timeline(`  at 0s..1s a(${parameters.split(',').map((_, i) => i)})`)}`;

  test.each([
    ['not at all', 'size', 'setStyle({ opacity: 1 })', 1],
    ['by its name', 'size', 'setStyle({ opacity: size })', 0],
    ['as operation data', 'size', 'setStyle({ opacity: $operationdata.size })', 0],
    ['in a text', 'size', 'setStyle({ opacity: "$operationdata.size" })', 0],
    ['by an operation that gets it without an argument', 'className', 'addClass()', 0],
  ])('used %s', async (_, parameter, body, count) => {
    write({ 'p.eligian': program(parameter, body) });
    const [{ diagnostics }] = await checkFiles([path.join(dir, 'p.eligian')], {
      analysis: { scope: 'file' },
    });
    const errors = diagnostics.filter(({ severity }) => severity === 'error');
    // An operation without its argument can be an error: then nothing is reported either
    if (errors.length > 0) expect(count).toBe(0);
    expect(diagnostics.filter(({ code }) => code === 'unused-parameter')).toHaveLength(count);
  });

  test('of an event action: who sends the event decides', async () => {
    const text = `on event "language-change" action onGo(what: string) [ selectElement("p") ]\n${timeline(BEAT)}`;
    expect(await found({ 'p.eligian': text })).toEqual([]);
  });
});

describe('labels of events', () => {
  test('one that no time refers to; a mark is a place to go to', async () => {
    const text = timeline(
      '  mark half at 1s\n  at 0s..1s as intro [ selectElement("p") ] [ ]\n  at intro.end..2s as last [ selectElement("p") ] [ ]'
    );
    const [finding, ...others] = await analysis({ 'p.eligian': text });
    expect(others).toEqual([]);
    expect(finding.message).toBe("No time refers to the label 'last'");
    expect(repaired(text, finding)).toBe(text.replace(' as last', ''));
  });
});

describe('the declarations of a host module', () => {
  test('what neither the program nor a library uses', async () => {
    const text = `import { a } from "./l.eligian"
extensions "./host.ts" {
  operation byLibrary()
  operation left()
  function shout
  function quiet
}
${timeline('  at 0s..1s [ selectElement("p") a() customFunction("shout") ] [ ]')}`;
    expect(
      await found({
        'p.eligian': text,
        'l.eligian': 'library l\naction a() [ byLibrary() ]\n',
        'host.ts': 'export const operations = {}',
      })
    ).toEqual([
      ['p.eligian', 4, 'unused-host-declaration'],
      ['p.eligian', 6, 'unused-host-declaration'],
    ]);
  });
});

describe('translations', () => {
  const LOCALES = JSON.stringify(
    {
      'en-US': { menu: { home: 'Home', about: 'About' }, title: 'Title' },
      'nl-NL': { menu: { home: 'Thuis', about: 'Over' }, title: 'Titel' },
    },
    null,
    2
  );
  const program = (use: string) =>
    `languages {\n  * "en-US" "English"\n    "nl-NL" "Nederlands"\n}\nlocales "./locales.json"\n${timeline(`  at 0s..1s [ selectElement("p") ${use} ] [ ]`)}`;

  test('a key that nothing names, in the first language that has it', async () => {
    const files = {
      'p.eligian': program('addController("LabelController", "menu.home")'),
      'locales.json': LOCALES,
    };
    const findings = await analysis(files);
    expect(findings.map(({ file, line, message }) => [path.basename(file), line, message])).toEqual(
      [
        ['locales.json', 5, "Nothing uses the translation 'menu.about'"],
        ['locales.json', 7, "Nothing uses the translation 'title'"],
      ]
    );
  });

  test('a key that is put together counts by its fixed part', async () => {
    const use =
      'setData({ "$globaldata.page": "home" }) setStyle({ content: "menu." + $globaldata.page }) setStyle({ content: "title" })';
    expect(await found({ 'p.eligian': program(use), 'locales.json': LOCALES })).toEqual([]);
  });

  test('once for two programs with the same translations', async () => {
    const text = program(
      'addController("LabelController", "menu.home") setStyle({ content: "title" })'
    );
    expect(await found({ 'p.eligian': text, 'q.eligian': text, 'locales.json': LOCALES })).toEqual([
      ['locales.json', 5, 'unused-locale-key'],
    ]);
  });
});

describe('the comment that keeps one', () => {
  const withComment = (comment: string) =>
    `${comment}\naction left() [ selectElement("p") ]\n${timeline(BEAT)}`;

  test.each([
    '// eligian-ignore unused-action',
    '// eligian-ignore unused-action -- the host starts it',
    '/* eligian-ignore unused-action */',
    '// eligian-ignore unused-action\n// more about it\n',
  ])('%s', async comment => {
    expect(await found({ 'p.eligian': withComment(comment) })).toEqual([]);
  });

  test.each([
    ['without a code', '// eligian-ignore', 'ignore-invalid'],
    ['with a code that does not exist', '// eligian-ignore unused-thing', 'ignore-invalid'],
    ['that has nothing to ignore', '// eligian-ignore unused-constant', 'ignore-unused'],
  ])('%s is a finding itself', async (_, comment, code) => {
    expect(await found({ 'p.eligian': withComment(comment) })).toEqual([
      ['p.eligian', 1, code],
      ['p.eligian', 2, 'unused-action'],
    ]);
  });

  test('works for a warning of the validation too, and never for an error', async () => {
    const empty = `timeline "t" in "body" using raf {\n}\n`;
    const [loud] = await checkText(empty);
    expect(loud.severity).toBe('warning');
    expect(await checkText(`// eligian-ignore ${loud.code}\n${empty}`)).toEqual([]);

    const wrong = timeline('  at 0s..1s nothingLikeIt()');
    const error = (await checkText(wrong)).find(({ severity }) => severity === 'error')!;
    const silenced = wrong.replace('  at', `  // eligian-ignore ${error.code}\n  at`);
    expect((await checkText(silenced)).map(({ code }) => code)).toEqual([
      'ignore-invalid',
      error.code,
    ]);
  });

  test('silences the few errors that can be untrue, only with a reason', () => {
    const error = { code: 'selector_not_in_layout', severity: 'error', line: 2 } as const;
    const ran = {
      isProgram: true,
      checks: [],
      rules: new Set<string>(),
      types: true,
      isComplete: false,
    };
    const bare = `// eligian-ignore ${error.code}\nx`;
    expect(isSilenced(ignoresIn(bare), error)).toBe(false);
    expect(ignoreFindings('p', bare, [error], ran)).toMatchObject([
      { code: 'ignore-invalid', message: expect.stringContaining('-- <reason>') },
    ]);
    const why = `// eligian-ignore ${error.code} -- our own page adds it\nx`;
    expect(silencedBy(ignoresIn(why), error)?.reason).toBe('our own page adds it');
    expect(ignoreFindings('p', why, [error], ran)).toEqual([]);
  });

  test('the result says what is silenced, and why', async () => {
    write({ 'p.eligian': withComment('// eligian-ignore unused-action -- the host starts it') });
    const [result] = await checkFiles([path.join(dir, 'p.eligian')], {
      analysis: { scope: 'file' },
    });
    expect(result.silenced).toMatchObject([
      { code: 'unused-action', line: 2, reason: 'the host starts it' },
    ]);
  });

  test('says nothing when the rule did not run', async () => {
    const library =
      'library l\n// eligian-ignore unused-action\naction a() [ selectElement("p") ]\n';
    expect(await found({ 'l.eligian': library }, 'file')).toEqual([]);
  });
});

test.each(['"\\"', "'\\'", '/*a'])('reads a file with %s without its end once', part => {
  // Looking again from every one of them would take minutes
  expect(ignoresIn(`// eligian-ignore unused-action\n${part.repeat(300_000)}`)).toHaveLength(1);
});

test('a file with an error has no findings, and neither has anything when it is off', async () => {
  const text = `const left = 1\n${timeline('  at 0s..1s nothingLikeIt()')}`;
  write({ 'p.eligian': text, 'q.eligian': `const left = 1\n${timeline(BEAT)}` });
  const files = ['p', 'q'].map(name => path.join(dir, `${name}.eligian`));
  const codes = async (scope?: 'file') =>
    (await checkFiles(files, { analysis: scope && { scope } })).map(({ diagnostics }) =>
      diagnostics.some(({ code }) => code === 'unused-constant')
    );
  expect(await codes('file')).toEqual([false, true]);
  expect(await codes()).toEqual([false, false]);
});

test('every code but one about a wrong comment has a kind', () => {
  expect(ANALYSIS_CODES.filter(code => findingKind(code) === undefined)).toEqual([
    'ignore-invalid',
  ]);
});
