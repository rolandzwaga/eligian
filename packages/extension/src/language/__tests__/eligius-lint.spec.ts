/**
 * Eligius' lint in the language server: each program is linted LINT_DELAY ms
 * after its last validation, on the server's own documents (libraries
 * included), never when it has errors or the setting is off.
 */
import * as fs from 'node:fs';
import * as os from 'node:os';
import * as path from 'node:path';
import {
  createEligianServices,
  type EligiusLintParams,
  type Program,
  parseCSS,
  tryCompileProgramWithMap,
} from '@eligian/language';
import { lintConfiguration } from 'eligius/lint';
import { EmptyFileSystem, type LangiumDocument, URI } from 'langium';
import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';
import { LINT_DELAY, lintDocument, registerEligiusLint } from '../eligius-lint.js';

const CSS = '#stage {}\n#a {}\n';
/**
 * A property chain with a forbidden segment (line 5): Eligian accepts it, Eligius' lint (E140)
 * does not (a literal outside an allowed-values list, the old E120 case, is Eligian's
 * parameter_type since spec 060, so such a program has errors and is not linted)
 */
const BAD = `styles "./s.css"
timeline "t" in "#stage" using raf {
  at 0s..1s [
    selectElement("#a")
    log($operationdata.constructor)
  ]
}`;

let tmp: string;
const uriOf = (name: string) => URI.file(path.join(tmp, name)).toString();

function setup() {
  const services = createEligianServices(EmptyFileSystem).Eligian;
  const sent: EligiusLintParams[] = [];
  const registration = registerEligiusLint(services, params => sent.push(params));
  const documents = services.shared.workspace.LangiumDocuments;
  const builder = services.shared.workspace.DocumentBuilder;
  // The CSS the language server registers when it parses a program (main.ts)
  const cssUri = uriOf('s.css');
  services.css.CSSRegistry.updateCSSFile(cssUri, parseCSS(CSS, path.join(tmp, 's.css')));
  const add = (name: string, text: string): LangiumDocument => {
    const document = services.shared.workspace.LangiumDocumentFactory.fromString(
      text,
      URI.parse(uriOf(name))
    );
    documents.addDocument(document);
    services.css.CSSRegistry.registerImports(document.uri.toString(), [cssUri]);
    return document;
  };
  const build = (docs: LangiumDocument[]) => builder.build(docs, { validation: true });
  const change = async (document: LangiumDocument, text: string) => {
    documents.deleteDocument(document.uri);
    const changed = add(path.basename(document.uri.fsPath), text);
    await build([changed]);
    return changed;
  };
  return { services, sent, registration, add, build, change, builder };
}

describe('registerEligiusLint (the language server)', () => {
  beforeEach(() => {
    tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'eligius-lint-'));
    // The compile loads the program's assets from disk
    fs.writeFileSync(path.join(tmp, 's.css'), CSS);
    // Spec 060 phase 4: a shader and the host module of its renderer
    fs.writeFileSync(path.join(tmp, 'globe.frag'), '// globe.frag\nvoid main() {}\n');
    fs.writeFileSync(
      path.join(tmp, 'host.ts'),
      'class Globe {}\nexport const renderers = { Globe };\n'
    );
    // Only the debounce: Langium's builds yield with setImmediate
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] });
  });
  afterEach(() => {
    vi.useRealTimers();
    fs.rmSync(tmp, { recursive: true, force: true });
  });

  test('lints a program LINT_DELAY ms after its validation, once', async () => {
    const { sent, add, build, change } = setup();
    const program = add('main.eligian', BAD);
    await build([program]);
    await vi.advanceTimersByTimeAsync(LINT_DELAY - 1);
    expect(sent).toEqual([]);
    // A new validation before the delay restarts it
    await change(program, `${BAD}\n`);
    await vi.advanceTimersByTimeAsync(LINT_DELAY - 1);
    expect(sent).toEqual([]);
    await vi.advanceTimersByTimeAsync(1);
    expect(sent).toEqual([
      {
        programUri: uriOf('main.eligian'),
        files: [
          {
            uri: uriOf('main.eligian'),
            diagnostics: [
              {
                severity: 1,
                source: 'Eligius lint',
                code: 'E140',
                // The whole call: log($operationdata.constructor)
                range: { start: { line: 4, character: 4 }, end: { line: 4, character: 35 } },
                message: expect.stringMatching(
                  /^setOperationData: property chain .\$operationdata\.constructor. contains forbidden segment .constructor.\. .* \(at timelines\[0\]\.timelineActions\[0\]\.startOperations\[\d+\]\.operationData\.properties\.logValue in the compiled JSON\)$/
                ),
              },
            ],
          },
        ],
      },
    ]);
  });

  test("a finding in a library action is the library's", async () => {
    const { sent, add, build } = setup();
    const library = add(
      'lib.eligian',
      `library helpers
action jump() [
  selectElement("#a")
  log($operationdata.constructor)
]`
    );
    const program = add(
      'main.eligian',
      `styles "./s.css"
import { jump } from "./lib.eligian"
timeline "t" in "#stage" using raf {
  at 0s..1s jump()
}`
    );
    await build([library, program]);
    await vi.advanceTimersByTimeAsync(LINT_DELAY);
    // The library itself is not linted, only through the programs that use it
    expect(sent).toEqual([
      {
        programUri: uriOf('main.eligian'),
        files: [
          {
            uri: uriOf('lib.eligian'),
            diagnostics: [
              expect.objectContaining({
                code: 'E140',
                range: expect.objectContaining({ start: { line: 3, character: 2 } }),
              }),
            ],
          },
        ],
      },
    ]);
  });

  test('a program with errors is not linted: its findings are cleared', async () => {
    const { sent, add, build } = setup();
    const program = add('main.eligian', BAD.replace('"#a"', '"#missing"'));
    await build([program]);
    expect(program.diagnostics?.some(d => d.severity === 1)).toBe(true);
    await vi.advanceTimersByTimeAsync(LINT_DELAY);
    expect(sent).toEqual([{ programUri: uriOf('main.eligian'), files: [] }]);
  });

  test('eligian.validation.eligiusLint off: no findings', async () => {
    const { services, sent, add, build } = setup();
    services.validation.Settings.apply({ eligiusLint: false });
    await build([add('main.eligian', BAD)]);
    await vi.advanceTimersByTimeAsync(LINT_DELAY);
    expect(sent).toEqual([{ programUri: uriOf('main.eligian'), files: [] }]);
  });

  test('a deleted program clears its findings; dispose stops the lint', async () => {
    const { sent, add, build, builder, registration } = setup();
    const program = add('main.eligian', BAD);
    await build([program]);
    await builder.update([], [program.uri]);
    expect(sent).toEqual([{ programUri: uriOf('main.eligian'), files: [] }]);
    // Its pending lint was cancelled
    await vi.advanceTimersByTimeAsync(LINT_DELAY);
    expect(sent).toHaveLength(1);

    registration.dispose();
    await build([add('other.eligian', BAD)]);
    await vi.advanceTimersByTimeAsync(LINT_DELAY);
    expect(sent).toHaveLength(1);
  });

  test('W331 and E330 do not come from the lint (spec 061 phase 2)', async () => {
    const { services, add, build } = setup();
    // Each program also has an E140: it shows that the lint ran
    const event = '  at 0s..1s [ selectElement("#a") log($operationdata.constructor) ]';
    // navigateToRoute in a timeline event: the validator's route-navigation-reruns
    const reruns = add(
      'reruns.eligian',
      `styles "./s.css"
timeline "t" in "#stage" using raf {
  route "intro" at 0s
${event}
  at 1s..2s [ navigateToRoute("intro") ]
}`
    );
    // An unknown route in a library action: the validator's route-unknown, on the library
    const library = add('lib.eligian', 'library helpers\naction go() [ navigateToRoute("nope") ]');
    const importer = add(
      'main.eligian',
      `styles "./s.css"
import { go } from "./lib.eligian"
timeline "t" in "#stage" using raf {
  route "intro" at 0s
  on enter [ on click "#a" run go() ]
${event}
}`
    );
    await build([library, reruns, importer]);

    for (const [document, rule] of [
      [reruns, 'W331'],
      [importer, 'E330'],
    ] as const) {
      expect((document.diagnostics ?? []).filter(d => d.severity === 1)).toEqual([]);
      const compiled = tryCompileProgramWithMap(
        document.parseResult.value as Program,
        document.uri.fsPath
      );
      expect(lintConfiguration(compiled!.config, {}).map(f => f.code)).toContain(rule);

      // The codes here are the bare rules (only `eligian check` adds `eligius-`)
      const { files } = lintDocument(services, document);
      expect(files.flatMap(file => file.diagnostics.map(d => d.code))).toEqual(['E140']);
    }
  });

  describe('template names (spec 060 phase 4)', () => {
    /** A program on a CanvasController of the renderer Globe, with the given renderer options */
    const program = (options: string) => `styles "./s.css"
extensions "./host.ts" { renderer Globe }
import f from "./globe.frag"
init [
  selectElement("#stage")
  addController("CanvasController", "Globe", "g", ${options})
]
timeline "t" in "#stage" using raf {
  at 0s..1s [
    selectElement("#a")
  ]
}`;

    /** The rules of the findings sent for the program, after its lint ran */
    async function lintRules(options: string): Promise<string[]> {
      const { sent, add, build } = setup();
      const document = add('main.eligian', program(options));
      await build([document]);
      expect((document.diagnostics ?? []).filter(d => d.severity === 1)).toEqual([]);
      await vi.advanceTimersByTimeAsync(LINT_DELAY);
      expect(sent).toHaveLength(1);
      return sent[0].files.flatMap(file => file.diagnostics.map(d => String(d.code)));
    }

    test('a misspelt template literal is E001', async () => {
      const rules = await lintRules('{ a: @f, b: "template:shader/glob.frag" }');
      expect(rules.filter(rule => rule === 'E001')).toHaveLength(1);
    });

    test('@f alone: no E001', async () => {
      const rules = await lintRules('{ a: @f }');
      expect(rules.filter(rule => rule === 'E001')).toHaveLength(0);
    });
  });
});
