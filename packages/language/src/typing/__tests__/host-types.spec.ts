import * as fs from 'node:fs';
import * as os from 'node:os';
import * as path from 'node:path';
import { EmptyFileSystem } from 'langium';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { URI } from 'vscode-uri';
import { createEligianServices } from '../../eligian-module.js';
import type { Program } from '../../generated/ast.js';
import { setHostTypesReader } from '../host-types.js';
import { createHostTypesReader } from '../read-host-types.js';

const folder = fs.mkdtempSync(path.join(os.tmpdir(), 'eligian-host-types-'));
const read = createHostTypesReader(() => [import.meta.url]);
const services = createEligianServices(EmptyFileSystem);

const MODULE = `
interface JQueryLike { addClass(name: string): JQueryLike; length: number }
interface Track { kind: 'a' | 'b'; times?: number; tags: string[]; selectedElement: JQueryLike }
export const operations = {
  track(operationData: Track): { sent: boolean; place: { x: number } } & Track {
    return { ...operationData, sent: true, place: { x: 1 } };
  },
  async later(operationData: { url: string }) {
    return { ...operationData, answer: 'yes' as const };
  },
  anything(operationData: Record<string, unknown>) {
    return operationData;
  },
  untyped(operationData: any) {
    return operationData;
  },
};
class Confetti {
  init({ count }: { count: number }) {}
  attach() {}
}
export const controllers = { Confetti };
`;

let files = 0;
function write(text: string, name = `host-${files++}.ts`): string {
  const file = path.join(folder, name);
  fs.writeFileSync(file, text);
  return file;
}

/** The findings of a program with these declarations, and with these operations in a timeline */
async function findings(declarations: string, operations = '', module = MODULE) {
  const host = write(module);
  const text = `extensions "./${path.basename(host)}" {\n${declarations}\n}
timeline "t" in "#app" using raf { at 0s..1s [ ${operations} ] [] }`;
  const uri = URI.file(path.join(folder, `program-${files++}.eligian`));
  const { LangiumDocuments, DocumentBuilder, LangiumDocumentFactory } = services.shared.workspace;
  const document = LangiumDocumentFactory.fromString<Program>(text, uri);
  LangiumDocuments.addDocument(document);
  await DocumentBuilder.build([document], { validation: true });
  expect(document.parseResult.parserErrors).toEqual([]);
  const actions = async (at: string) => {
    const offset = document.textDocument.positionAt(text.indexOf(at));
    const found = await services.Eligian.lsp.CodeActionProvider.getCodeActions(document, {
      textDocument: { uri: uri.toString() },
      range: { start: offset, end: offset },
      context: { diagnostics: document.diagnostics ?? [] },
    });
    return (found ?? []).flatMap(action =>
      'edit' in action && action.edit?.changes
        ? [
            {
              title: action.title,
              texts: Object.values(action.edit.changes)
                .flat()
                .map(({ newText }) => newText),
            },
          ]
        : []
    );
  };
  return {
    messages: (document.diagnostics ?? [])
      .filter(({ message }) => !/#app|CSS/.test(String(message)))
      .map(({ severity, message }) => `${severity === 1 ? 'error' : 'warning'}: ${message}`),
    actions,
  };
}

beforeAll(() => setHostTypesReader(read));
afterAll(() => {
  setHostTypesReader(undefined);
  fs.rmSync(folder, { recursive: true, force: true });
});

describe('reading the types of a host module', () => {
  it('gives what the operations and controllers take and return', async () => {
    const types = await read(write(MODULE));
    expect(types?.operations?.track).toEqual({
      takes: {
        kind: {
          type: {
            kind: 'union',
            of: [
              { kind: 'literal', value: 'a' },
              { kind: 'literal', value: 'b' },
            ],
          },
        },
        times: { type: { kind: 'base', name: 'number' }, optional: true },
        tags: { type: { kind: 'list', of: { kind: 'base', name: 'string' } } },
        selectedElement: { type: { kind: 'any' } },
      },
      gives: expect.objectContaining({
        sent: { type: { kind: 'base', name: 'boolean' } },
        place: {
          type: { kind: 'object', fields: { x: { type: { kind: 'base', name: 'number' } } } },
        },
      }),
    });
    expect(types?.operations?.later.gives).toEqual({
      url: { type: { kind: 'base', name: 'string' } },
      answer: { type: { kind: 'literal', value: 'yes' } },
    });
    expect(types?.operations?.anything).toEqual({});
    expect(types?.operations?.untyped).toEqual({});
    expect(types?.controllers?.Confetti.takes).toEqual({
      count: { type: { kind: 'base', name: 'number' } },
    });
    expect(types?.functions).toEqual({});
    expect(types?.setup).toBe(false);
  });

  it('reads again when the module, or a file that it imports, changes', async () => {
    write('export interface Data { a: string }', 'data.ts');
    const host = write(`import type { Data } from './data';
      export const operations = { go(data: Data) { return data; } };`);
    const before = await read(host);
    expect(Object.keys(before?.operations?.go.takes ?? {})).toEqual(['a']);
    expect(await read(host)).toBe(before);
    const data = write('export interface Data { b: string }', 'data.ts');
    fs.utimesSync(data, new Date(), new Date(Date.now() + 5000));
    expect(Object.keys((await read(host))?.operations?.go.takes ?? {})).toEqual(['b']);
  });

  it('knows nothing without the module or without TypeScript', async () => {
    expect(await read(path.join(folder, 'none.ts'))).toBeUndefined();
    const nowhere = createHostTypesReader(() => [path.join(folder, 'index.js')]);
    expect(await nowhere(write(MODULE))).toBeUndefined();
  });
});

describe('a declaration against its module (D16)', () => {
  it('is silent when they agree, and when the module leaves it open', async () => {
    const { messages } = await findings(`
      operation track(kind: "a", tags: string[], times?: number): { sent: boolean }
      operation anything(what: string): { more: number }
      operation untyped(what: string)
      controller Confetti(count: number)`);
    expect(messages).toEqual([]);
  });

  it('reports what cannot both be true', async () => {
    const { messages } = await findings(`
      operation track(kind: "a" | "c", tags?: string, size: number): { sent: string, seen: boolean }
      operation trakc(kind: string)
      function shout
      controller Confetti(count: string)
      setup`);
    expect(messages).toEqual([
      expect.stringMatching(/^warning: Parameter 'size' is required and comes after/),
      `warning: 'kind' is "a" | "c" here, but in the module 'track' takes "a" | "b"`,
      `warning: 'tags' can be left out here, but in the module 'track' needs it`,
      `warning: 'tags' is string here, but in the module 'track' takes string[]`,
      `warning: In the module 'track' does not take 'size', only 'kind', 'times', 'tags', 'selectedElement'`,
      `warning: 'sent' is string here, but in the module 'track' returns boolean`,
      `warning: In the module 'track' does not return 'seen'`,
      expect.stringMatching(/^warning: '.\/host-\d+.ts' has no 'trakc' in the 'operations'/),
      expect.stringMatching(/^warning: '.\/host-\d+.ts' has no 'shout' in the 'functions'/),
      `warning: 'count' is string here, but in the module 'Confetti' takes number`,
      expect.stringMatching(/does not export a function 'setup'$/),
    ]);
  });

  it('fills in what the declaration leaves out', async () => {
    const { messages } = await findings(
      'operation track(kind, tags)',
      'track("c", ["x"]) log($operationdata.sent) log($operationdata.place.y) log($operationdata.sentt)'
    );
    expect(messages).toEqual([
      expect.stringContaining(`'$operationdata.sentt' has no value here`),
      `warning: Parameter 'kind' of 'track' expects one of: a, b; got "c". Did you mean: a, b?`,
      `warning: There is no field 'y' in this value. Did you mean: x?`,
    ]);
  });

  it('a declared result is known without a module, and an undeclared one is anything', async () => {
    setHostTypesReader(undefined);
    try {
      const operations = 'go() log($operationdata.sent.x) log($operationdata.sentt)';
      const declared = await findings('operation go(): { sent: { y: number } }', operations);
      expect(declared.messages).toHaveLength(2);
      expect((await findings('operation go()', operations)).messages).toEqual([]);
    } finally {
      setHostTypesReader(read);
    }
  });
});

describe('the quick fixes', () => {
  it('changes a type into that of the module', async () => {
    const { actions } = await findings('operation track(kind: number, tags: string[])');
    expect(await actions('kind')).toContainEqual({
      title: `Change to '"a" | "b"', as in the module`,
      texts: ['"a" | "b"'],
    });
  });

  it('writes down what is left out', async () => {
    const { actions } = await findings('operation track(kind, tags)');
    expect(await actions('track')).toContainEqual({
      title: "Write down the types that the module gives 'track'",
      texts: [': "a" | "b"', ': string[]', ': { sent: boolean, place: { x: number } }'],
    });
  });
});
