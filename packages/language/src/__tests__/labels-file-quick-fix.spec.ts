/** *Create labels file* writes a file that the program can use (F164). */
import * as fs from 'node:fs';
import * as os from 'node:os';
import * as path from 'node:path';
import { Effect } from 'effect';
import { URI } from 'langium';
import { expect, onTestFinished, test } from 'vitest';
import type { CodeAction } from 'vscode-languageserver';
import { checkFiles } from '../compiler/index.js';
import { createTestContext } from './test-helpers.js';

test.each([
  ['a languages block', 'languages { * "en-US" "English" "fil-PH" "Filipino" }', []],
  ['no languages block', '', ['locales-without-languages']],
])('the file of the quick fix, with %s', async (_what, languages, left) => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'eligian-labels-'));
  onTestFinished(() => fs.rmSync(dir, { recursive: true, force: true }));
  const file = path.join(dir, 'a.eligian');
  const source = `${languages}
layout "./l.html"
locales "./locales.json"
timeline "t" in "#a" using raf {
  at 0s..1s [ selectElement("#a") addController("LabelController", "example.label") ] []
}`;
  fs.writeFileSync(path.join(dir, 'l.html'), '<div id="a"></div>');
  fs.writeFileSync(file, source);

  const ctx = createTestContext();
  const document = await ctx.parse(source, { documentUri: URI.file(file).toString() });
  await ctx.services.shared.workspace.DocumentBuilder.build([document], { validation: true });
  const missing = document.diagnostics!.filter(d => d.code === 'missing_labels_file');
  expect(missing).toHaveLength(1);
  const actions = (await ctx.services.Eligian.lsp.CodeActionProvider!.getCodeActions(document, {
    textDocument: { uri: document.uri.toString() },
    range: missing[0].range,
    context: { diagnostics: missing },
  })) as CodeAction[];
  const [args] = actions.find(action => action.title === 'Create labels file')!.command!.arguments!;
  fs.writeFileSync(args.filePath, args.content);

  const [{ diagnostics }] = await Effect.runPromise(checkFiles([file]));
  expect(diagnostics.map(d => d.code)).toEqual(left);
});
