import type { ValidationAcceptor } from 'langium';
import { pageElementsOf } from '../css/selector-sources.js';
import { OperationDataflow } from '../dataflow/operation-dataflow.js';
import type { EligianServices } from '../eligian-module.js';
import type { EligianScopeProvider } from '../eligian-scope-provider.js';
import { isProgram, type Library, type Program } from '../generated/ast.js';
import { formDataType } from '../typing/element-kinds.js';
import { findCallableAction } from '../utils/action-scope.js';
import { BaseValidator } from './base-validator.js';

/**
 * Operation-data dependencies (spec 047): runs the shared dataflow analysis
 * once per document and reports its diagnostics. The compiler runs the same
 * analysis (ast-transformer.ts), so the editor and compile results agree.
 */
export class DataflowValidator extends BaseValidator {
  checkOperationData(root: Program | Library, accept: ValidationAcceptor): void {
    for (const diagnostic of createDataflow(this.services, root).analyzeDocument(root)) {
      if (diagnostic.severity === 'warning' && !this.services.validation.Settings.types) continue;
      accept(diagnostic.severity, diagnostic.message, {
        node: diagnostic.node,
        ...(diagnostic.property ? { property: diagnostic.property as never } : {}),
        ...(diagnostic.index === undefined ? {} : { index: diagnostic.index }),
        code: diagnostic.code,
        ...(diagnostic.suggestions?.length && {
          data: { code: diagnostic.code, suggestions: diagnostic.suggestions },
        }),
      });
    }
  }
}

/** A dataflow analysis that resolves actions by name through the IDE scope provider. */
export function createDataflow(
  services: EligianServices,
  root?: Program | Library
): OperationDataflow {
  const scopeProvider = services.references.ScopeProvider as EligianScopeProvider;
  return new OperationDataflow({
    resolveAction: (context, name) =>
      findCallableAction(name, scopeProvider.getCallableActions(context))?.action,
    formData: selected => {
      const uri = root?.$document?.uri.toString();
      const page = isProgram(root) && uri ? pageElementsOf(services, root, uri) : undefined;
      return formDataType(page, selected);
    },
  });
}
