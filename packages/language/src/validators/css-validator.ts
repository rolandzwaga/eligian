import { type AstNode, AstUtils, type ValidationAcceptor } from 'langium';
import { cssStringsOf } from '../css/css-strings.js';
import { cssStringIssues } from '../css/selector-validation.js';
import type { EligianScopeProvider } from '../eligian-scope-provider.js';
import { isProgram, type LibraryImport } from '../generated/ast.js';
import { BaseValidator } from './base-validator.js';
import { reportOnEntries } from './operation-call/library-host-names.js';

/**
 * The class names and selectors of a program, wherever they are (`cssStringsOf`), against its
 * stylesheets and its layout. An empty selector of a timeline, and a scroll container that does not
 * scroll, are checked with the timeline.
 */
export class CssValidator extends BaseValidator {
  checkCssStrings(node: AstNode, accept: ValidationAcceptor): void {
    const strings = cssStringsOf(node);
    const program = strings.length > 0 ? this.getProgram(node) : undefined;
    const documentUri = program?.$document?.uri?.toString();
    if (!program || !documentUri) return;

    // A check of a node can run before the one that registers the stylesheets of the program
    this.ensureCSSImportsRegistered(program, documentUri);
    for (const string of strings) {
      for (const issue of cssStringIssues(string, this.services, program, documentUri)) {
        const { severity, code, subject, end, suggestions } = issue;
        accept(severity, `${subject}${end}`, {
          node,
          range: string.token.range,
          code,
          data: { code, suggestions },
        });
      }
    }
  }

  /**
   * A library has no stylesheets, so the programs that reach its actions check their classes and
   * selectors: on the import entry, and as a warning, because a library can be meant for several
   * programs. One that is only missing in the layout is no news: libraries make their own elements.
   */
  checkLibraryCssStrings(node: LibraryImport, accept: ValidationAcceptor): void {
    const program = node.$container;
    const documentUri = program.$document?.uri?.toString();
    if (!isProgram(program) || !documentUri) return;
    this.ensureCSSImportsRegistered(program, documentUri);
    const scope = this.services.references.ScopeProvider as EligianScopeProvider;
    const report = reportOnEntries(node, accept);
    for (const { libraryImport, entry, action, libraryPath } of scope.getLibraryActions(program)) {
      if (libraryImport !== node) continue;
      for (const string of AstUtils.streamAst(action).flatMap(cssStringsOf)) {
        for (const issue of cssStringIssues(string, this.services, program, documentUri)) {
          if (issue.severity === 'warning') continue;
          const message = `${issue.subject}, in action '${action.name}' (${libraryPath})${issue.end}`;
          report(entry, `${issue.code}:${issue.subject}`, 'warning', message, issue.code);
        }
      }
    }
  }
}
