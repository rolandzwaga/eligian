import type { ValidationAcceptor } from 'langium';
import { pageElementsOf } from '../css/selector-sources.js';
import type { EligianScopeProvider } from '../eligian-scope-provider.js';
import type { Program } from '../generated/ast.js';
import { controllerFindings, earlierStepFindings } from '../typing/earlier-steps.js';
import { elementFindings } from '../typing/element-kinds.js';
import { BaseValidator } from './base-validator.js';
import { diagnosticCode } from './codes.js';

/** The others throw, or do nothing */
const WARNINGS: ReadonlySet<string> = new Set(['unknown-field', 'event-not-from-element']);

/**
 * What gets an element that it cannot work with (spec 071), and what an earlier step took away
 * (spec 072)
 */
export class ElementValidator extends BaseValidator {
  checkElements(program: Program, accept: ValidationAcceptor): void {
    const uri = program.$document?.uri.toString();
    const page = uri && pageElementsOf(this.services, program, uri);
    const scope = this.services.references.ScopeProvider as EligianScopeProvider;
    const libraryActions = scope.getLibraryActions(program).map(({ action }) => action);
    const ofElements = page
      ? [
          ...elementFindings(program, page).map(finding => ({
            ...finding,
            severity: WARNINGS.has(finding.code) ? ('warning' as const) : ('error' as const),
          })),
          ...earlierStepFindings(program, page),
        ]
      : [];
    for (const finding of [...ofElements, ...controllerFindings(program, libraryActions)]) {
      const { code, message, node, property, severity, suggestions } = finding;
      if (severity === 'warning' && !this.services.validation.Settings.types) continue;
      accept(severity, message, {
        node,
        ...(property && { property: property as never }),
        code: diagnosticCode(code),
        ...(suggestions?.length && { data: { code, suggestions } }),
      });
    }
  }
}
