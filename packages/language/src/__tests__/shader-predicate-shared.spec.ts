/**
 * Spec 060 phase 4 (FR-028, SC-024): the validator and the `@` completion
 * filter call the one exported placement predicate, `isInRendererOptions`.
 *
 * Its own file: `vi.mock` replaces the module for every importer in this
 * file's graph (a spy on an ESM named export would not intercept a binding
 * another module has already imported).
 */

import { EmptyFileSystem, URI } from 'langium';
import { expectCompletion } from 'langium/test';
import { describe, expect, it, vi } from 'vitest';
import type { CompletionList } from 'vscode-languageserver-protocol';
import { createEligianServices } from '../eligian-module.js';
import { isInRendererOptions } from '../utils/shader-imports.js';

vi.mock('../utils/shader-imports.js', async importOriginal => {
  const actual = await importOriginal<typeof import('../utils/shader-imports.js')>();
  return { ...actual, isInRendererOptions: vi.fn(actual.isInRendererOptions) };
});

const services = createEligianServices(EmptyFileSystem);
const completion = expectCompletion(services.Eligian);

const program = (options: string) =>
  'styles "./styles.css"\n' +
  'extensions "./host.ts" { renderer Globe }\n' +
  'import f from "./globe.frag"\n' +
  'import h from "./p.html"\n' +
  `init [ selectElement("#stage") addController("CanvasController", "Globe", "g", ${options}) ]\n` +
  'timeline "t" in "#stage" using raf {}';

describe('validator and completion call the one exported predicate', () => {
  it('the completion request calls it', async () => {
    vi.mocked(isInRendererOptions).mockClear();
    await completion({
      text: program('{ a: @<|> }'),
      index: 0,
      assert: (completions: CompletionList) => {
        expect(completions.items.map(item => item.label)).toContain('f');
      },
    });
    const calls = vi.mocked(isInRendererOptions).mock.calls;
    expect(calls.length).toBeGreaterThanOrEqual(1);
    expect(calls.some(([node]) => node.$type === 'VariableReference')).toBe(true);
  });

  it('the validation of the same document calls it', async () => {
    vi.mocked(isInRendererOptions).mockClear();
    const document = services.shared.workspace.LangiumDocumentFactory.fromString(
      program('{ a: @f }'),
      URI.parse('file:///shader-predicate-shared.eligian')
    );
    await services.shared.workspace.DocumentBuilder.build([document], { validation: true });
    expect(isInRendererOptions).toHaveBeenCalledWith(
      expect.objectContaining({ $type: 'VariableReference' })
    );
  });
});
