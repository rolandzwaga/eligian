/**
 * Custom Document Validator for Eligian DSL
 *
 * Feature 007: Filters out linking errors for unresolved OperationCall references.
 * When operationName doesn't resolve to an ActionDefinition, it's not an error -
 * it just means it's a built-in operation, which will be validated separately.
 *
 * Spec 058 (Phase 0): registry codes on the built-in diagnostics (`syntax-error`,
 * `unresolved-reference`).
 */

import {
  type AstNode,
  AstUtils,
  type Cancellation,
  DefaultDocumentValidator,
  DocumentValidator,
  type LangiumDocument,
  type ParseResult,
  type ValidationOptions,
} from 'langium';
import type { Diagnostic } from 'vscode-languageserver-types';
import { ignoresIn, isSilenced } from './analysis/ignore.js';
import { labelTimeline } from './compiler/transformers/navigate-operations.js';
import { readingNamesOnce } from './css/selector-sources.js';
import type { EligianServices } from './eligian-module.js';
import type { EligianScopeProvider } from './eligian-scope-provider.js';
import {
  type EventTimeReference,
  isActionImport,
  isEventTimeReference,
  isInteractionStatement,
  isOperationCall,
  isProgram,
  isTimeline,
  isVariableDeclaration,
} from './generated/ast.js';
import { codeAndLine } from './utils/diagnostic-record.js';
import { findSimilar } from './utils/similar-names.js';
import { labeledEvents } from './utils/time-constants.js';
import { diagnosticCode } from './validators/codes.js';
import { indexSharedData } from './validators/shared-data-validator.js';

/**
 * The message for a time that names no mark or event label (`seek vscod`), and
 * the names to offer in its place: a constant of that name (`@vscod`), else
 * the closest marks and labels of the timeline the time belongs to.
 */
function unknownLabel(
  reference: EventTimeReference,
  name: string
): { message: string; suggestions: string[] } {
  const interaction = AstUtils.getContainerOfType(reference, isInteractionStatement);
  const timeline = interaction
    ? labelTimeline(interaction)
    : AstUtils.getContainerOfType(reference, isTimeline);
  const where = timeline?.name ? ` in timeline "${timeline.name}"` : '';
  const message = `No mark or event label is named '${name}'${where}.`;

  const root = AstUtils.findRootNode(reference);
  const isConstant =
    isProgram(root) && root.statements.some(s => isVariableDeclaration(s) && s.name === name);
  if (isConstant && reference.edge === undefined) {
    return {
      message: `${message} '${name}' is a constant: write '@${name}'`,
      suggestions: [`@${name}`],
    };
  }
  const names = timeline ? labeledEvents(timeline).map(label => label.name!) : [];
  const suggestions = findSimilar(name, names);
  return {
    message:
      suggestions.length > 0 ? `${message} Did you mean: ${suggestions.join(', ')}?` : message,
    suggestions,
  };
}

/** The message for a `send` or `on message` that names no message (spec 067). */
function unknownMessage(
  name: string,
  names: readonly string[]
): { message: string; suggestions: string[] } {
  const suggestions = findSimilar(name, names);
  const hint =
    suggestions.length > 0
      ? `Did you mean: ${suggestions.join(', ')}?`
      : `Declare it (message ${name}) or import it from the library that does`;
  return { message: `No message is named '${name}'. ${hint}`, suggestions };
}

export class EligianDocumentValidator extends DefaultDocumentValidator {
  constructor(private readonly services: EligianServices) {
    super(services);
  }

  /** What a comment in the document silences (spec 069): only these comments know it */
  private readonly silenced = new WeakMap<LangiumDocument, readonly Diagnostic[]>();

  silencedIn(document: LangiumDocument): readonly Diagnostic[] {
    return this.silenced.get(document) ?? [];
  }

  override async validateDocument(
    document: LangiumDocument,
    options?: ValidationOptions,
    cancelToken?: Cancellation.CancellationToken
  ): Promise<Diagnostic[]> {
    const root = document.parseResult.value;
    if (isProgram(root)) indexSharedData(this.services, root);
    const found = await readingNamesOnce(root, () =>
      super.validateDocument(document, options, cancelToken)
    );
    const ignores = ignoresIn(document.textDocument.getText());
    const isKept = (diagnostic: Diagnostic) => !isSilenced(ignores, codeAndLine(diagnostic));
    this.silenced.set(
      document,
      found.filter(diagnostic => !isKept(diagnostic))
    );
    return found.filter(isKept);
  }

  private messagesAt(node: AstNode): string[] {
    const scope = this.services.references.ScopeProvider as EligianScopeProvider;
    return scope.getVisibleMessages(node).map(({ name }) => name);
  }

  /** Lexer diagnostics get the registry code `syntax-error`; `data.code` stays `lexing-error`. */
  protected override processLexingErrors(
    parseResult: ParseResult,
    diagnostics: Diagnostic[],
    options: ValidationOptions
  ): void {
    const from = diagnostics.length;
    super.processLexingErrors(parseResult, diagnostics, options);
    for (let i = from; i < diagnostics.length; i++) {
      diagnostics[i].code = diagnosticCode('syntax-error');
    }
  }

  /** Parser diagnostics get the registry code `syntax-error`; `data.code` stays `parsing-error`. */
  protected override processParsingErrors(
    parseResult: ParseResult,
    diagnostics: Diagnostic[],
    options: ValidationOptions
  ): void {
    const from = diagnostics.length;
    super.processParsingErrors(parseResult, diagnostics, options);
    for (let i = from; i < diagnostics.length; i++) {
      diagnostics[i].code = diagnosticCode('syntax-error');
    }
  }

  /**
   * Override to filter out linking errors for OperationCall.operationName.
   *
   * When an OperationCall's operationName doesn't resolve to an ActionDefinition,
   * it means it's a built-in operation (like selectElement, animate, etc).
   * This is not an error - the operation validator will check if it's valid.
   *
   * Every other linking error carries the registry code `unresolved-reference` and Langium's
   * own `data` (`linking-error`, containerType, property, refText).
   */
  protected override processLinkingErrors(
    document: LangiumDocument,
    diagnostics: Diagnostic[],
    _options: ValidationOptions
  ): void {
    // Get all linking errors from the document
    for (const reference of document.references) {
      const linkingError = reference.error;

      if (linkingError) {
        // Check if this is an OperationCall.operationName reference
        const container = linkingError.info.container;
        const property = linkingError.info.property;

        if (isOperationCall(container) && property === 'operationName') {
          // Skip this linking error - unresolved operationName means it's a built-in operation
          // The operation validator will check if the operation exists
          continue;
        }

        // For all other linking errors, create diagnostic and add to array
        const name = linkingError.info.reference.$refText;
        const label = isEventTimeReference(container)
          ? unknownLabel(container, name)
          : property === 'message'
            ? unknownMessage(name, this.messagesAt(container))
            : isActionImport(container)
              ? {
                  message: `No action or message to import is named '${name}'.`,
                  suggestions: [],
                }
              : undefined;
        const diagnostic = this.toDiagnostic('error', label?.message ?? linkingError.message, {
          node: container,
          property,
          index: linkingError.info.index,
          code: diagnosticCode('unresolved-reference'),
          data: {
            code: DocumentValidator.LinkingError,
            containerType: container.$type,
            property,
            refText: linkingError.info.reference.$refText,
            ...(label && label.suggestions.length > 0 ? { suggestions: label.suggestions } : {}),
          },
        });
        diagnostics.push(diagnostic);
      }
    }
  }
}
