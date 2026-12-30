/**
 * The accessibility check in the language server: each program without errors, A11Y_CHECK_DELAY ms
 * after its last validation, with the program as it is in the editor.
 */
import * as fs from 'node:fs';
import * as os from 'node:os';
import * as path from 'node:path';
import { createEligianServices, type EligiusLintParams } from '@eligian/language';
import { EmptyFileSystem, URI } from 'langium';
import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';
import { A11Y_CHECK_DELAY, registerAccessibilityCheck } from '../a11y-check.js';

const program = (operation = '') => `layout "./layout.html"
timeline "t" in "#stage" using raf {
  at 0s..1s [ selectElement("#stage") ${operation} ]
}`;

let tmp: string;
const uriOf = (name: string) => URI.file(path.join(tmp, name)).toString();

/** The language server's part, with the program validated and its check done */
async function show(text: string, settings: Record<string, unknown> = {}) {
  const services = createEligianServices(EmptyFileSystem).Eligian;
  services.validation.Settings.apply(settings);
  const sent: EligiusLintParams[] = [];
  registerAccessibilityCheck(services, params => sent.push(params));
  const { LangiumDocuments, LangiumDocumentFactory, DocumentBuilder } = services.shared.workspace;
  const uri = URI.parse(uriOf('p.eligian'));
  const document = LangiumDocumentFactory.fromString(text, uri);
  LangiumDocuments.addDocument(document);
  await DocumentBuilder.build([document], { validation: true });
  await vi.advanceTimersByTimeAsync(A11Y_CHECK_DELAY);
  return sent;
}

describe('registerAccessibilityCheck (the language server)', () => {
  beforeEach(() => {
    tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'eligian-a11y-check-'));
    fs.writeFileSync(
      path.join(tmp, 'layout.html'),
      '<div id="stage">\n  <img src="a.svg"><p id="p">x</p></div>'
    );
    vi.useFakeTimers();
  });
  afterEach(() => {
    vi.useRealTimers();
    fs.rmSync(tmp, { recursive: true, force: true });
  });

  test('sends the findings with the URI of the file they are in', async () => {
    const [params] = await show(program('on click "#p" toggle'));
    expect(params.programUri).toBe(uriOf('p.eligian'));
    expect(
      params.files.map(({ uri, diagnostics }) => [
        uri,
        diagnostics.map(d => [d.code, d.range.start, d.severity, d.source]),
      ])
    ).toEqual([
      [
        uriOf('layout.html'),
        [['a11y-image-without-alt', { line: 1, character: 2 }, 2, 'Eligian accessibility']],
      ],
      [
        uriOf('p.eligian'),
        [
          [
            'a11y-click-target-not-operable',
            { line: 2, character: 38 },
            2,
            'Eligian accessibility',
          ],
        ],
      ],
    ]);
  });

  test('sends nothing found for a program with an error', async () => {
    expect(await show(program('noSuchOperation()'))).toEqual([
      { programUri: uriOf('p.eligian'), files: [] },
    ]);
  });

  test('sends nothing found when the setting is off', async () => {
    expect(await show(program(), { accessibility: false })).toEqual([
      { programUri: uriOf('p.eligian'), files: [] },
    ]);
  });
});
