/**
 * The CSS check in the language server: the stylesheets of each program, CSS_CHECK_DELAY ms after
 * its last validation, with the programs and libraries as they are in the editor.
 */
import * as fs from 'node:fs';
import * as os from 'node:os';
import * as path from 'node:path';
import { type CssCheckParams, createEligianServices } from '@eligian/language';
import { EmptyFileSystem, URI } from 'langium';
import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';
import { CSS_CHECK_DELAY, registerCssCheck } from '../css-check.js';

const program = (operation: string) => `styles "./s.css"
timeline "t" in "#stage" using raf {
  at 0s..1s [ selectElement("#a") ${operation} ]
}`;

let tmp: string;
const uriOf = (name: string) => URI.file(path.join(tmp, name)).toString();

function setup() {
  const services = createEligianServices(EmptyFileSystem).Eligian;
  const sent: CssCheckParams[] = [];
  const registration = registerCssCheck(services, params => sent.push(params));
  const { LangiumDocuments, LangiumDocumentFactory, DocumentBuilder } = services.shared.workspace;
  /** The document with this text, validated, and its check done */
  const show = async (name: string, text: string) => {
    const uri = URI.parse(uriOf(name));
    if (LangiumDocuments.hasDocument(uri)) LangiumDocuments.deleteDocument(uri);
    const document = LangiumDocumentFactory.fromString(text, uri);
    LangiumDocuments.addDocument(document);
    sent.length = 0;
    await DocumentBuilder.build([document], { validation: true });
    await vi.advanceTimersByTimeAsync(CSS_CHECK_DELAY);
    return sent;
  };
  return { services, sent, registration, show };
}

const codes = (sent: readonly CssCheckParams[]) =>
  sent.map(({ programUri, files }) => [
    path.basename(programUri),
    files.flatMap(({ uri, diagnostics }) =>
      diagnostics.map(d => `${path.basename(uri)}:${d.range.start.line} ${d.code}`)
    ),
  ]);

describe('registerCssCheck (the language server)', () => {
  beforeEach(() => {
    tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'eligian-css-check-'));
    fs.writeFileSync(path.join(tmp, 's.css'), '#stage {}\n#a { colr: red }\n.on { top: 0 }\n');
    vi.useFakeTimers();
  });
  afterEach(() => {
    vi.useRealTimers();
    fs.rmSync(tmp, { recursive: true, force: true });
  });

  test('sends the findings with the URI of the stylesheet', async () => {
    const { show } = setup();
    const [params] = await show('p.eligian', program('addClass("on")'));
    expect(params).toEqual({
      programUri: uriOf('p.eligian'),
      files: [
        {
          uri: uriOf('s.css'),
          diagnostics: [
            {
              range: { start: { line: 1, character: 5 }, end: { line: 1, character: 9 } },
              severity: 2,
              source: 'Eligian CSS',
              code: 'css-unknown-property',
              message: "Unknown CSS property 'colr': browsers ignore it. Did you mean: color?",
            },
          ],
        },
      ],
    });
  });

  test('a class that nothing uses is faded, until the program uses it (unsaved)', async () => {
    const { show } = setup();
    const before = await show('p.eligian', program(''));
    expect(codes(before)).toEqual([
      ['p.eligian', ['s.css:1 css-unknown-property', 's.css:2 css-unused-class']],
    ]);
    expect(before[0].files[0].diagnostics[1].tags).toEqual([1]);
    expect(codes(await show('p.eligian', program('addClass("on")')))).toEqual([
      ['p.eligian', ['s.css:1 css-unknown-property']],
    ]);
  });

  test('a program with an unused class is checked again when another one changes', async () => {
    const { show } = setup();
    fs.writeFileSync(path.join(tmp, 'q.eligian'), '');
    await show('p.eligian', program(''));
    const sent = await show('q.eligian', program('addClass("on")'));
    expect(codes(sent).sort()).toEqual([
      ['p.eligian', ['s.css:1 css-unknown-property']],
      ['q.eligian', ['s.css:1 css-unknown-property']],
    ]);
  });

  test('a program with an error keeps its findings', async () => {
    const { show } = setup();
    expect(codes(await show('p.eligian', program('noSuchOperation() addClass("on")')))).toEqual([
      ['p.eligian', ['s.css:1 css-unknown-property']],
    ]);
  });

  test('sends nothing found when the setting is off', async () => {
    const { services, show } = setup();
    services.validation.Settings.apply({ css: false });
    expect(codes(await show('p.eligian', program('')))).toEqual([['p.eligian', []]]);
  });

  test('stops when it is disposed', async () => {
    const { registration, show } = setup();
    registration.dispose();
    expect(await show('p.eligian', program(''))).toEqual([]);
  });
});
