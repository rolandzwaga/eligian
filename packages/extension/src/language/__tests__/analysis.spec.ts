/**
 * The program checks and the analysis of the folder in the language server: together,
 * ANALYSIS_DELAY ms after the last validation, on the documents as they are in the editor.
 */
import * as fs from 'node:fs';
import * as os from 'node:os';
import * as path from 'node:path';
import {
  type AnalysisParams,
  createEligianServices,
  type Program,
  parseCSS,
  tryCompileProgramWithMap,
} from '@eligian/language';
import { lintConfiguration } from 'eligius/lint';
import { EmptyFileSystem, type LangiumDocument, URI } from 'langium';
import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';
import { ANALYSIS_DELAY, registerAnalysis } from '../analysis.js';

const CSS = '#stage {}\n#a {}\n';
let tmp: string;
const uriOf = (name: string) => URI.file(path.join(tmp, name)).toString();
const write = (name: string, text: string) => fs.writeFileSync(path.join(tmp, name), text);

/** A program with an operation on `#a` */
const program = (operations = '', before = '') => `styles "./s.css"
${before}timeline "t" in "#stage" using raf {
  at 0s..1s [
    selectElement("#a")
    ${operations}
  ]
}`;
/** Only Eligius' lint sees a forbidden segment in a text that is put together */
const FORBIDDEN = 'log("$operationdata" + ".constructor")';

/** The language server's part, with a folder open unless `folder` is false */
function start(settings: Record<string, unknown> = {}, folder = true) {
  const services = createEligianServices(EmptyFileSystem).Eligian;
  services.validation.Settings.apply(settings);
  const { LangiumDocuments, LangiumDocumentFactory, DocumentBuilder, WorkspaceManager } =
    services.shared.workspace;
  if (folder) {
    vi.spyOn(WorkspaceManager, 'workspaceFolders', 'get').mockReturnValue([
      { name: 'project', uri: URI.file(tmp).toString() },
    ]);
  }
  const sent: AnalysisParams[] = [];
  const registration = registerAnalysis(services, params => sent.push(params));
  // The CSS the language server registers when it parses a program (main.ts)
  const cssUri = uriOf('s.css');
  const css = fs.readFileSync(path.join(tmp, 's.css'), 'utf-8');
  services.css.CSSRegistry.updateCSSFile(cssUri, parseCSS(css, path.join(tmp, 's.css')));
  const open = (name: string, text: string): LangiumDocument => {
    const uri = URI.parse(uriOf(name));
    if (LangiumDocuments.hasDocument(uri)) LangiumDocuments.deleteDocument(uri);
    const document = LangiumDocumentFactory.fromString(text, uri);
    LangiumDocuments.addDocument(document);
    services.css.CSSRegistry.registerImports(uriOf(name), [cssUri]);
    return document;
  };
  const validate = async (texts: Record<string, string>) => {
    const documents = Object.entries(texts).map(([name, text]) => open(name, text));
    await DocumentBuilder.build(documents, { validation: true });
    return documents;
  };
  /** What is sent for these files: per program `file:line code`, lines from 1 */
  const show = async (texts: Record<string, string>) => {
    sent.length = 0;
    await validate(texts);
    await vi.advanceTimersByTimeAsync(ANALYSIS_DELAY);
    return codesIn(sent);
  };
  return { services, sent, registration, validate, show, builder: DocumentBuilder };
}

const codesIn = (sent: readonly AnalysisParams[]) =>
  Object.fromEntries(
    sent.map(({ programUri, files }) => [
      path.basename(programUri),
      files.flatMap(({ uri, diagnostics }) =>
        diagnostics.map(d => `${path.basename(uri)}:${d.range.start.line + 1} ${d.code}`)
      ),
    ])
  );

beforeEach(() => {
  tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'eligian-analysis-'));
  write('s.css', CSS);
  // Only the debounce: Langium's builds yield with setImmediate
  vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] });
});
afterEach(() => {
  vi.useRealTimers();
  fs.rmSync(tmp, { recursive: true, force: true });
});

describe('registerAnalysis (the language server)', () => {
  test('runs once, a while after the last validation', async () => {
    const { sent, validate } = start();
    await validate({ 'p.eligian': program(FORBIDDEN) });
    await vi.advanceTimersByTimeAsync(ANALYSIS_DELAY - 1);
    await validate({ 'p.eligian': `${program(FORBIDDEN)}\n` });
    await vi.advanceTimersByTimeAsync(ANALYSIS_DELAY - 1);
    expect(sent).toEqual([]);
    await vi.advanceTimersByTimeAsync(1);
    expect(codesIn(sent)).toEqual({ 'p.eligian': ['p.eligian:5 eligius-E140'] });
    expect(sent[0].files[0].diagnostics[0]).toMatchObject({
      severity: 1,
      source: 'Eligius lint',
      // The whole call
      range: { start: { line: 4, character: 4 }, end: { line: 4, character: 42 } },
    });
  });

  test('every check, each in the file it is about', async () => {
    write('layout.html', '<div id="stage"><p id="a">x</p>\n<img src="a.svg"></div>');
    write('a.svg', '<svg xmlns="http://www.w3.org/2000/svg"/>');
    write('s.css', `${CSS}.on { colr: red }\n.off { top: 0 }\n`);
    const { show } = start();
    expect(
      await show({
        'p.eligian': program(
          `addClass("on") ${FORBIDDEN}`,
          'layout "./layout.html"\nconst n = 1\n'
        ),
      })
    ).toEqual({
      'p.eligian': [
        'p.eligian:7 eligius-E140',
        'p.eligian:7 class-never-removed',
        'p.eligian:3 unused-constant',
        's.css:3 css-unknown-property',
        's.css:4 css-unused-class',
        'layout.html:2 a11y-image-without-alt',
      ],
    });
  });

  test('a program with an error keeps what is known of its stylesheets', async () => {
    write('s.css', `${CSS}.on { colr: red }\n`);
    const { show } = start();
    expect(
      await show({ 'p.eligian': program(`noSuchOperation() addClass("on") ${FORBIDDEN}`) })
    ).toEqual({ 'p.eligian': ['s.css:3 css-unknown-property'] });
  });

  test.each([
    ['eligiusLint', FORBIDDEN, ''],
    ['review', 'addClass("on")', '.on {}'],
    ['css', '', '.on {}'],
    ['accessibility', 'on click "#a" toggle', ''],
    ['unused', 'log($operationdata.x)', ''],
  ])('the setting %s turns its check off', async (setting, operations, css) => {
    write('layout.html', '<div id="stage"><p id="a">x</p></div>');
    write('s.css', CSS + css);
    const text = program(
      operations,
      `layout "./layout.html"\n${setting === 'unused' ? 'const n = 1\n' : ''}`
    );
    const count = (sent: Record<string, string[]>) => Object.values(sent).flat().length;
    const all = ['eligiusLint', 'review', 'css', 'accessibility', 'unused'];
    const only = Object.fromEntries(all.map(name => [name, name === setting]));
    expect(count(await start(only).show({ 'p.eligian': text }))).toBe(1);
    expect(count(await start({ ...only, [setting]: false }).show({ 'p.eligian': text }))).toBe(0);
  });

  test("a finding in a library action is the library's, through the program", async () => {
    const { show } = start();
    expect(
      await show({
        'l.eligian': `library l\naction jump() [\n  selectElement("#a")\n  ${FORBIDDEN}\n]`,
        'p.eligian':
          'styles "./s.css"\nimport { jump } from "./l.eligian"\ntimeline "t" in "#stage" using raf {\n  at 0s..1s jump()\n}',
      })
    ).toEqual({ 'p.eligian': ['l.eligian:4 eligius-E140'] });
  });

  test('a program with an unused class is checked again when another one changes', async () => {
    write('s.css', `${CSS}.on { top: 0 }\n`);
    write('q.eligian', '');
    const { show } = start();
    expect(await show({ 'p.eligian': program() })).toEqual({
      'p.eligian': ['s.css:3 css-unused-class'],
    });
    expect(
      await show({ 'q.eligian': program('addClass("on") wait(100) removeClass("on")') })
    ).toEqual({
      'p.eligian': [],
    });
  });

  test('a deleted program clears its findings, and nothing runs after dispose', async () => {
    const { sent, show, builder, registration } = start();
    await show({ 'p.eligian': program(FORBIDDEN) });
    sent.length = 0;
    await builder.update([], [URI.parse(uriOf('p.eligian'))]);
    await vi.advanceTimersByTimeAsync(ANALYSIS_DELAY);
    expect(sent).toEqual([{ programUri: uriOf('p.eligian'), files: [] }]);
    registration.dispose();
    expect(await show({ 'q.eligian': program(FORBIDDEN) })).toEqual({});
  });
});

describe('a comment that silences', () => {
  const ignore = (code: string) => `// eligian-ignore ${code}\n`;

  test('is a finding when it silences nothing', async () => {
    const text = program(`\n${ignore('erased-property-access')}log("x")`);
    expect(await start().show({ 'p.eligian': text })).toEqual({
      'p.eligian': ['p.eligian:6 ignore-unused'],
    });
  });

  test('silences a program check and a rule of the analysis, and not an error', async () => {
    write('s.css', `${CSS}.on { top: 0 }\n`);
    const { show } = start();
    const text = (comment: string) =>
      program(`\n${comment}addClass("on")`, `${ignore('unused-constant')}const n = 1\n`);
    expect(await show({ 'p.eligian': text('') })).toEqual({
      'p.eligian': ['p.eligian:8 class-never-removed'],
    });
    expect(await show({ 'p.eligian': text(ignore('class-never-removed')) })).toEqual({
      'p.eligian': [],
    });
    expect(await show({ 'p.eligian': program(`\n${ignore('eligius-E140')}${FORBIDDEN}`) })).toEqual(
      {
        'p.eligian': expect.arrayContaining(['p.eligian:7 eligius-E140']),
      }
    );
  });

  test('says nothing about a comment for a check that is off', async () => {
    const { show } = start({ review: false });
    expect(
      await show({ 'p.eligian': program(`\n${ignore('class-never-removed')}log("x")`) })
    ).toEqual({});
  });

  test('silences a warning of the validation too', async () => {
    const empty = (comment: string) =>
      `styles "./s.css"\n${comment}timeline "t" in "#stage" using raf {\n}`;
    const { show, validate } = start();
    const [loud] = await validate({ 'p.eligian': empty('') });
    const code = loud.diagnostics![0].code as string;
    expect(loud.diagnostics![0].severity).toBe(2);
    const [silent] = await validate({ 'p.eligian': empty(ignore(code)) });
    expect(silent.diagnostics).toEqual([]);
    // The comment has something to do
    expect(JSON.stringify(await show({ 'p.eligian': empty(ignore(code)) }))).not.toContain(
      'ignore-'
    );
  });
});

describe('what nothing uses', () => {
  const LIBRARY =
    'library l\naction one() [ selectElement("p") ]\naction two() [ selectElement("p") ]\n';
  const using = (names: string) =>
    `import { ${names} } from "./l.eligian"\ntimeline "t" in "body" using raf {\n  at 0s..1s one()\n}\n`;
  const QUIET = { review: false };

  test('also in a library when a program changes; only what changed is sent', async () => {
    const { show, sent } = start(QUIET);
    expect(await show({ 'p.eligian': using('one, two'), 'l.eligian': LIBRARY })).toEqual({
      'p.eligian': ['p.eligian:1 unused-import'],
      's.css': ['s.css:1 unused-file'],
    });
    expect(sent[0].files[0].diagnostics[0].tags).toEqual([1]);
    expect(await show({ 'p.eligian': using('one') })).toEqual({
      'l.eligian': ['l.eligian:3 unused-action'],
      'p.eligian': [],
    });
    expect(sent[0].files[0].diagnostics[0].severity).toBe(4);
    expect(await show({ 'p.eligian': using('one') })).toEqual({});
  });

  test('says nothing about a library without a folder: others may use it', async () => {
    const { show } = start(QUIET, false);
    expect(await show({ 'p.eligian': using('one'), 'l.eligian': LIBRARY })).toEqual({});
  });

  test('the left side of a diff is not a second program', async () => {
    const text = `action twice() [ selectElement("p") addClass("a") removeClass("a") ]
timeline "t" in "body" using raf {\n  at 0s..1s twice()\n}\n`;
    const { services, show } = start(QUIET);
    const { LangiumDocuments, LangiumDocumentFactory } = services.shared.workspace;
    const uri = URI.parse(uriOf('p.eligian')).with({ scheme: 'git', query: 'HEAD' });
    LangiumDocuments.addDocument(LangiumDocumentFactory.fromString(text, uri));
    const codes = (await show({ 'p.eligian': text }))['p.eligian'] ?? [];
    expect(codes.filter(code => code.includes('same-action'))).toEqual([]);
  });

  test('has a quick fix that removes it', async () => {
    const { services, show } = start(QUIET);
    await show({ 'p.eligian': using('one, two'), 'l.eligian': LIBRARY });
    const uri = uriOf('p.eligian');
    const document = services.shared.workspace.LangiumDocuments.getDocument(URI.parse(uri))!;
    const range = { start: { line: 0, character: 14 }, end: { line: 0, character: 17 } };
    // As the editor sends it back: without the data
    const actions = await services.lsp.CodeActionProvider!.getCodeActions(document, {
      textDocument: { uri },
      range,
      context: { diagnostics: [{ range, message: '', code: 'unused-import' }] },
    });
    const removed = {
      range: { start: { line: 0, character: 12 }, end: { line: 0, character: 17 } },
      newText: '',
    };
    expect(actions).toEqual([
      expect.objectContaining({
        title: "Remove 'two'",
        edit: { changes: { [uri]: [removed] } },
      }),
    ]);
  });

  test('has a quick fix that gives a time its unit', async () => {
    const { services, show } = start(QUIET);
    const text = 'timeline "t" in "body" using raf {\n  at 0s..9s [ wait(2) ] []\n}\n';
    expect((await show({ 'p.eligian': text }))['p.eligian']).toEqual([
      'p.eligian:2 milliseconds-expected',
    ]);
    const uri = uriOf('p.eligian');
    const document = services.shared.workspace.LangiumDocuments.getDocument(URI.parse(uri))!;
    const range = { start: { line: 1, character: 19 }, end: { line: 1, character: 20 } };
    const actions = await services.lsp.CodeActionProvider!.getCodeActions(document, {
      textDocument: { uri },
      range,
      context: { diagnostics: [{ range, message: '', code: 'milliseconds-expected' }] },
    });
    expect(actions).toEqual([
      expect.objectContaining({
        title: 'Change to 2s',
        edit: { changes: { [uri]: [{ range, newText: '2s' }] } },
      }),
    ]);
  });
});

describe("Eligius' lint", () => {
  test('W331 and E330 do not come from it (spec 061 phase 2)', async () => {
    const event = `  at 0s..1s [ selectElement("#a") ${FORBIDDEN} ]`;
    const { validate, sent } = start({ review: false });
    const [, reruns, importer] = await validate({
      // An unknown route in a library action: the validator's route-unknown, on the library
      'l.eligian': 'library helpers\naction go() [ navigateToRoute("nope") ]',
      // navigateToRoute in a timeline event: the validator's route-navigation-reruns
      'reruns.eligian': `styles "./s.css"
timeline "t" in "#stage" using raf {
  route "intro" at 0s
${event}
  at 1s..2s [ navigateToRoute("intro") ]
}`,
      'main.eligian': `styles "./s.css"
import { go } from "./l.eligian"
timeline "t" in "#stage" using raf {
  route "intro" at 0s
  on enter [ on click "#a" run go() ]
${event}
}`,
    });
    await vi.advanceTimersByTimeAsync(ANALYSIS_DELAY);
    for (const [document, rule] of [
      [reruns, 'W331'],
      [importer, 'E330'],
    ] as const) {
      const compiled = tryCompileProgramWithMap(
        document.parseResult.value as Program,
        document.uri.fsPath
      );
      expect(lintConfiguration(compiled!.config, {}).map(f => f.code)).toContain(rule);
      const codes = codesIn(sent)[path.basename(document.uri.fsPath)];
      expect(codes.filter(code => code.includes('eligius-'))).toEqual([
        expect.stringContaining('eligius-E140'),
      ]);
    }
  });

  test.each([
    ['{ a: @f, b: "template:shader/" + "glob.frag" }', 1],
    ['{ a: @f }', 0],
  ])('knows the names of the shaders: %s', async (options, count) => {
    write('globe.frag', '// globe.frag\nvoid main() {}\n');
    write('host.ts', 'class Globe {}\nexport const renderers = { Globe };\n');
    const { show } = start({ review: false });
    const sent = await show({
      'p.eligian': program(
        '',
        `extensions "./host.ts" { renderer Globe }
import f from "./globe.frag"
init [
  selectElement("#stage")
  addController("CanvasController", "Globe", "g", ${options})
]
`
      ),
    });
    expect(JSON.stringify(sent).split('eligius-E001').length - 1).toBe(count);
  });

  test('shows a file that no program uses, and not faded', async () => {
    write('old.png', '');
    write('p.eligian', program());
    const { sent, show } = start();
    const texts = { 'p.eligian': program() };
    expect((await show(texts))['old.png']).toEqual(['old.png:1 unused-file']);
    const params = sent.find(({ programUri }) => programUri.endsWith('old.png'));
    expect(params?.files[0].diagnostics[0].tags).toBeUndefined();
    expect(await start({ unused: false }).show(texts)).toEqual({});
  });

  test('shows what is written twice, unless the setting is off', async () => {
    const row = '[\n  selectElement("#a")\n  wait(100)\n  show()\n]';
    const text = `styles "./s.css"\ntimeline "t" in "#stage" using raf {\n at 0s..1s ${row}\n at 1s..2s ${row}\n}`;
    const texts = { 'p.eligian': text.replace(/show\(\)/g, 'setElementText("a")') };
    expect((await start().show(texts))['p.eligian']).toEqual(['p.eligian:4 repeated-operations']);
    expect(await start({ duplicates: false }).show(texts)).toEqual({});
  });
});
