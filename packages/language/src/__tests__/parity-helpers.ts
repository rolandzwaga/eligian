/**
 * What the editor and what the compiler say about the same program, for the parity spec. The two
 * sides share the validators, not the way to them: the editor builds the open document in its own
 * services and reads the stylesheets when the extension tells it to; `eligian check` and `compile`
 * load the files themselves.
 */
import { copyFileSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import * as os from 'node:os';
import * as path from 'node:path';
import { Effect } from 'effect';
import { EmptyFileSystem, type LangiumDocument, URI } from 'langium';
import { checkFiles, compile } from '../compiler/pipeline.js';
import { getCssImportPaths } from '../css/css-import-paths.js';
import { createEmptyCSSMetadata, parseCSS } from '../css/css-parser.js';
import { createEligianServices } from '../eligian-module.js';
import type { Program } from '../generated/ast.js';
import { messageText } from '../utils/diagnostic-message.js';

export interface Finding {
  readonly message: string;
  readonly severity: string;
  /** 1-based */
  readonly line: number;
  readonly column: number;
}

export interface Findings {
  readonly editor: readonly Finding[];
  readonly check: readonly Finding[];
  /** What `compile` fails with; undefined when it succeeds */
  readonly compile: string | undefined;
}

const SEVERITIES = ['', 'error', 'warning', 'info', 'hint'];

const inOrder = (findings: readonly Finding[]): Finding[] =>
  [...findings].sort(
    (a, b) => a.line - b.line || a.column - b.column || a.message.localeCompare(b.message)
  );

async function editorFindings(file: string, source: string): Promise<Finding[]> {
  const { shared, Eligian } = createEligianServices(EmptyFileSystem);
  const uri = URI.file(file);
  const document: LangiumDocument<Program> = shared.workspace.LangiumDocumentFactory.fromString(
    source,
    uri
  );

  // As the extension does for the stylesheets of an open document
  const stylesheets = getCssImportPaths(document.parseResult.value).map(address =>
    path.resolve(path.dirname(file), address)
  );
  const registry = Eligian.css.CSSRegistry;
  const read = (stylesheet: string) => {
    try {
      return parseCSS(readFileSync(stylesheet, 'utf-8'), stylesheet);
    } catch (error) {
      const { message } = error as Error;
      return createEmptyCSSMetadata([{ message, filePath: stylesheet, line: 0, column: 0 }]);
    }
  };
  for (const stylesheet of stylesheets) {
    registry.updateCSSFile(URI.file(stylesheet).toString(), read(stylesheet));
  }
  registry.registerImports(
    uri.toString(),
    stylesheets.map(stylesheet => URI.file(stylesheet).toString())
  );

  await shared.workspace.DocumentBuilder.build([document], { validation: true });
  return (document.diagnostics ?? []).map(({ message, severity, range }) => ({
    message: messageText(message),
    severity: SEVERITIES[severity ?? 1],
    line: range.start.line + 1,
    column: range.start.character + 1,
  }));
}

/** The findings about `source`, as `main.eligian` in a directory with the stylesheets of `css`. */
export async function findingsOf(
  source: string,
  css: Readonly<Record<string, string>> = {}
): Promise<Findings> {
  const directory = mkdtempSync(path.join(os.tmpdir(), 'eligian-parity-'));
  try {
    const file = path.join(directory, 'main.eligian');
    writeFileSync(file, source);
    copyFileSync(
      path.join(__dirname, '__fixtures__/css/test.css'),
      path.join(directory, 'styles.css')
    );
    for (const [name, text] of Object.entries(css)) writeFileSync(path.join(directory, name), text);

    const [checked] = await Effect.runPromise(checkFiles([file]));
    const failure = await Effect.runPromise(
      Effect.flip(compile(source, { sourceUri: file })).pipe(Effect.orElseSucceed(() => undefined))
    );
    return {
      editor: inOrder(await editorFindings(file, source)),
      check: inOrder(
        checked.diagnostics.map(({ message, severity, line, column }) => ({
          message,
          severity,
          line,
          column,
        }))
      ),
      compile: failure && 'message' in failure ? String(failure.message) : failure?._tag,
    };
  } finally {
    rmSync(directory, { recursive: true, force: true });
  }
}
