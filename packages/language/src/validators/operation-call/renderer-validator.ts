import type { ValidationAcceptor } from 'langium';
import { extensionsImportOf, hostRenderers } from '../../compiler/operations/host-operations.js';
import { findSimilar } from '../../compiler/utils/string-similarity.js';
import type { EligianScopeProvider } from '../../eligian-scope-provider.js';
import {
  type Expression,
  isProgram,
  isStringLiteral,
  type LibraryImport,
  type OperationCall,
} from '../../generated/ast.js';
import { getOperationCallName } from '../../utils/operation-call-utils.js';
import { BaseValidator } from '../base-validator.js';
import { diagnosticCode } from '../codes.js';

const RENDERER_NOT_LITERAL_MESSAGE =
  'The renderer of a CanvasController must be a string literal naming a renderer declared in the extensions import (`renderer Name`)';

/**
 * `addController("CanvasController", <renderer>, …)`: the renderer at call
 * argument 1, or undefined. Keys on the literal controller name, so
 * `LottieController` and every other controller are never checked (H4(a)).
 */
export function canvasRendererArgument(call: OperationCall): Expression | undefined {
  if (getOperationCallName(call) !== 'addController') return undefined;
  const controller = call.args[0];
  if (!isStringLiteral(controller) || controller.value !== 'CanvasController') return undefined;
  return call.args[1];
}

/**
 * The message of `unknown-renderer` (FR-005, FR-027): names the literal (or
 * says it is empty), lists the declared renderers or shows the declaration to
 * add, and suggests similar declared names. `where` locates a library use.
 */
export function unknownRendererMessage(
  name: string,
  declared: readonly string[],
  modulePath: string | undefined,
  where = ''
): string {
  const subject =
    name === '' ? `The renderer name${where} is empty` : `Unknown renderer '${name}'${where}`;
  const declaration = `extensions "${modulePath ?? './host.ts'}" { renderer ${name === '' ? 'Name' : name} }`;
  const known =
    declared.length > 0
      ? `the extensions import declares ${declared.map(d => `'${d}'`).join(', ')}`
      : `no renderer is declared; declare it in the extensions import (${declaration})`;
  const suggestions = name === '' ? [] : findSimilar(name, declared);
  const didYouMean = suggestions.length > 0 ? ` Did you mean: ${suggestions.join(', ')}?` : '';
  return `${subject}: ${known}.${didYouMean}`;
}

/** The renderer of a `CanvasController` (spec 060 phase 3, H4(a)). */
export class RendererValidator extends BaseValidator {
  /**
   * FR-005: the renderer is a string literal (`renderer-not-literal`, also in
   * libraries) that the program's extensions import declares
   * (`unknown-renderer`; a library's literals are checked by its programs).
   * No quick fix (Q6).
   */
  checkCanvasRenderer(operation: OperationCall, accept: ValidationAcceptor): void {
    const renderer = canvasRendererArgument(operation);
    if (!renderer) return; // no argument: left to checkControllerCall
    if (!isStringLiteral(renderer)) {
      accept('error', RENDERER_NOT_LITERAL_MESSAGE, {
        node: operation,
        property: 'args',
        index: 1,
        data: { code: diagnosticCode('renderer-not-literal') },
      });
      return;
    }
    if (!this.getProgram(operation)) return; // a library: its programs declare the renderers

    const declared = hostRenderers(operation).map(r => r.name);
    if (renderer.value !== '' && declared.includes(renderer.value)) return;
    accept(
      'error',
      unknownRendererMessage(renderer.value, declared, extensionsImportOf(operation)?.path),
      {
        node: operation,
        property: 'args',
        index: 1,
        data: { code: diagnosticCode('unknown-renderer') },
      }
    );
  }

  /**
   * FR-027: the CanvasController literals of the library actions a program
   * reaches through `node`, checked against the program's extensions import
   * and reported on the import entry, one per entry and name. A library's own
   * imports are checked from its programs. No quick fix (Q6).
   */
  checkLibraryRenderers(node: LibraryImport, accept: ValidationAcceptor): void {
    const program = node.$container;
    if (!isProgram(program)) return;

    const scope = this.services.references.ScopeProvider as EligianScopeProvider;
    const uses = scope.getLibraryRendererUses(program).filter(u => u.libraryImport === node);
    if (uses.length === 0) return;

    const declared = hostRenderers(program).map(r => r.name);
    const modulePath = extensionsImportOf(program)?.path;
    const reported = new Set<string>();
    for (const use of uses) {
      if (use.renderer !== '' && declared.includes(use.renderer)) continue;
      const key = `${node.actions.indexOf(use.entry)}:${use.renderer}`;
      if (reported.has(key)) continue;
      reported.add(key);
      accept(
        'error',
        unknownRendererMessage(
          use.renderer,
          declared,
          modulePath,
          ` in action '${use.action.name}' (${use.libraryPath})`
        ),
        { node: use.entry, data: { code: diagnosticCode('unknown-renderer') } }
      );
    }
  }
}
