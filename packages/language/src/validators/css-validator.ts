import { type AstNode, AstUtils, type ValidationAcceptor } from 'langium';
import { cssStringsOf } from '../css/css-strings.js';
import { pageElementsOf } from '../css/selector-sources.js';
import { type CssIssue, cssStartIssues, cssStringIssues } from '../css/selector-validation.js';
import type { EligianScopeProvider } from '../eligian-scope-provider.js';
import { isProgram, type LibraryImport, type Program } from '../generated/ast.js';
import { computedNames } from '../typing/computed-names.js';
import { BaseValidator } from './base-validator.js';
import { diagnosticCode } from './codes.js';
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

  /** The same for what is put together (`"#card-" + n`), or comes from a list: with each value */
  checkComputedNames(program: Program, accept: ValidationAcceptor): void {
    const documentUri = program.$document?.uri?.toString();
    if (!documentUri) return;
    this.ensureCSSImportsRegistered(program, documentUri);
    const written = new Set(
      AstUtils.streamAst(program)
        .flatMap(cssStringsOf)
        .map(({ token }) => token.offset)
    );
    const reported = new Set<string>();
    const report = (node: AstNode, { severity, code, subject, end, suggestions }: CssIssue) => {
      const key = `${node.$cstNode?.offset}:${subject}`;
      if (reported.has(key)) return;
      reported.add(key);
      accept(severity, `${subject}${end}`, { node, code, data: { code, suggestions } });
    };
    const names = computedNames(program);
    const known = new Set(names.flatMap(({ node, isOpen }) => (isOpen ? [] : [node])));
    for (const { text, isOpen, role, node, roots } of names) {
      if (isOpen && known.has(node)) continue;
      if (roots) this.checkInside(text, isOpen, roots, program, issue => report(node, issue));
      if (written.has(node.$cstNode?.offset ?? -1)) continue;
      const check = isOpen ? cssStartIssues : cssStringIssues;
      for (const issue of check({ role, value: text }, this.services, program, documentUri)) {
        report(node, issue);
      }
    }
  }

  /** `selectElement(".card", true)`: inside what is selected, which can have no card */
  private checkInside(
    text: string,
    isOpen: boolean,
    roots: readonly string[],
    program: Program,
    report: (issue: CssIssue) => void
  ): void {
    const page = pageElementsOf(this.services, program, program.$document?.uri?.toString() ?? '');
    if (isOpen || !page || [text, ...roots].some(selector => selector.includes(','))) return;
    const inside = roots.map(root => `${root} ${text}`);
    if (page.matchesNothing(text) || !inside.every(page.matchesNothing)) return;
    if (!page.isFixed && !this.services.validation.Settings.types) return;
    report({
      severity: page.isFixed ? 'error' : 'warning',
      code: diagnosticCode('selector_not_in_layout'),
      subject: `Nothing inside ${roots.map(root => `'${root}'`).join(' or ')} matches '${text}'`,
      end: '',
    });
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
