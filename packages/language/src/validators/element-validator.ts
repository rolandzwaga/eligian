import type { ValidationAcceptor } from 'langium';
import { pageElementsOf } from '../css/selector-sources.js';
import type { Program } from '../generated/ast.js';
import { elementFindings } from '../typing/element-kinds.js';
import { BaseValidator } from './base-validator.js';
import { diagnosticCode } from './codes.js';

/** What gets an element that it cannot work with (spec 071) */
export class ElementValidator extends BaseValidator {
  checkElements(program: Program, accept: ValidationAcceptor): void {
    const uri = program.$document?.uri.toString();
    const page = uri && pageElementsOf(this.services, program, uri);
    if (!page) return;
    for (const finding of elementFindings(program, page)) {
      const { code, message, node, property, suggestions } = finding;
      const isCertain = code !== 'unknown-field';
      if (!isCertain && !this.services.validation.Settings.types) continue;
      accept(isCertain ? 'error' : 'warning', message, {
        node,
        ...(property && { property: property as never }),
        code: diagnosticCode(code),
        ...(suggestions?.length && { data: { code, suggestions } }),
      });
    }
  }
}
