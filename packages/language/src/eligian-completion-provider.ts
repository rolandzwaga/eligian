/**
 * Eligian Completion Provider
 *
 * This is the main completion provider for Eligian DSL. It orchestrates
 * all completion logic based on cursor context, delegating to specialized
 * completion modules for operations, actions, keywords, etc.
 *
 * The large self-contained context branches (CSS, HTML, event, and the
 * string-literal controller/label-ID handling) live in sibling
 * `completion/*-completion-handler.ts` modules and are invoked here; this class
 * keeps the orchestration and the `super.completionFor` finalization calls (W3
 * decomposition).
 */

import {
  type AstNodeDescription,
  AstUtils,
  GrammarAST,
  type LangiumDocument,
  type MaybePromise,
  type ReferenceInfo,
  type Stream,
  WorkspaceCache,
} from 'langium';
import type { CompletionContext } from 'langium/lsp';
import { type CompletionAcceptor, DefaultCompletionProvider, type NextFeature } from 'langium/lsp';
import {
  type CancellationToken,
  type CompletionItem,
  CompletionItemKind,
  type CompletionList,
  type CompletionParams,
} from 'vscode-languageserver';
import { type CallableActionSource, getActionCompletions } from './completion/actions.js';
import {
  argumentValueCompletions,
  choreographyItemsAt,
  parameterTargetItemsAt,
  rendererItemsAt,
} from './completion/argument-value-completion.js';
import { detectContext } from './completion/context.js';
import { resolveStringLiteralCompletion } from './completion/controller-completion-handler.js';
import { handleCssCompletion } from './completion/css-completion-handler.js';
import { eventHeaderCompletions } from './completion/event-completion-handler.js';
import { argumentCompletions, memberCompletions } from './completion/field-completion.js';
import { handleHtmlCompletion } from './completion/html-completion-handler.js';
import { HTMLElementCompletionProvider } from './completion/html-elements.js';
import { keyNameCompletions } from './completion/key-completions.js';
import { messageNameCompletions } from './completion/message-name-completion.js';
import { getOperationCompletions } from './completion/operations.js';
import { routeNameCompletions } from './completion/route-name-completion.js';
import { getTimelineEventCompletions } from './completion/timeline-events.js';
import { getVariableCompletions } from './completion/variables.js';
import { CSSCompletionProvider } from './css/css-completion.js';
import type { EligianServices } from './eligian-module.js';
import type { EligianScopeProvider } from './eligian-scope-provider.js';
import { isNamedImport } from './generated/ast.js';
import { navigateTargetCompletions } from './lsp/timeline-symbols.js';
import { DOM_EVENTS } from './utils/dom-events.js';
import { isInRendererOptions, isShaderImport } from './utils/shader-imports.js';

/**
 * Keyword-tolerant name rules in eligian.langium. The keywords they list are
 * accepted as names (`action f(event)`, `{ from: 0 }`), not syntax, so they are
 * never offered as keyword completions.
 */
const NAME_RULES: ReadonlySet<string> = new Set([
  'Identifier',
  'FeatureName',
  'ActionName',
  'DomEventName',
]);

/** The `key` of `on key "…"`: it is also a name, and the word of `label key "…"`. */
const isKeyInteraction = (keyword: GrammarAST.Keyword): boolean =>
  keyword.value === 'key' &&
  AstUtils.getContainerOfType(keyword, GrammarAST.isParserRule)?.name === 'InteractionStatement';

/** Cached custom-action completion items and the names they are offered under. */
interface ActionCompletionData {
  readonly items: readonly CompletionItem[];
  readonly names: ReadonlySet<string>;
}

/**
 * Eligian-specific completion provider
 *
 * Extends Langium's DefaultCompletionProvider and adds custom completion logic
 * based on Eligian DSL syntax and Eligius operation metadata.
 */
export class EligianCompletionProvider extends DefaultCompletionProvider {
  private readonly cssCompletionProvider: CSSCompletionProvider;
  private readonly htmlCompletionProvider: HTMLElementCompletionProvider;
  private readonly services: EligianServices;

  /**
   * Custom-action completion items per document URI.
   *
   * Building them walks the whole AST and resolves imported libraries, and the
   * result depends on other documents (the imports), so a `WorkspaceCache` is
   * used: it is evicted whenever any document in the workspace changes. Same
   * strategy as the scope provider's callable-action cache.
   */
  private readonly actionCompletionCache: WorkspaceCache<string, ActionCompletionData>;

  constructor(services: EligianServices) {
    super(services);
    this.services = services;
    this.actionCompletionCache = new WorkspaceCache(services.shared);
    this.cssCompletionProvider = new CSSCompletionProvider();
    this.htmlCompletionProvider = new HTMLElementCompletionProvider();
  }

  /** Skip keywords that only appear inside the keyword-tolerant name rules. */
  protected override filterKeyword(
    context: CompletionContext,
    keyword: GrammarAST.Keyword
  ): boolean {
    const rule = AstUtils.getContainerOfType(keyword, GrammarAST.isParserRule);
    return (!rule || !NAME_RULES.has(rule.name)) && super.filterKeyword(context, keyword);
  }

  /**
   * Spec 060 FR-028: after `@`, a shader import is offered only inside the
   * rendererOptions of `addController("CanvasController", …)`, the validator's
   * own predicate (`isInRendererOptions`). Every other candidate is unchanged.
   */
  protected override getReferenceCandidates(
    refInfo: ReferenceInfo,
    context: CompletionContext
  ): Stream<AstNodeDescription> {
    const candidates = super.getReferenceCandidates(refInfo, context);
    if (refInfo.container.$type !== 'VariableReference') return candidates;
    const allowed = isInRendererOptions(refInfo.container);
    return candidates.filter(
      d => allowed || !(d.node && isNamedImport(d.node) && isShaderImport(d.node))
    );
  }

  /**
   * Override getCompletion to detect controller context BEFORE calling super
   *
   * This is necessary because Langium's default completionFor() does NOT
   * provide completions for string literal (terminal) positions. For controller
   * completions inside addController("..."), we must detect and handle them here.
   *
   * Feature 035 US3: Controller autocomplete
   */
  override async getCompletion(
    document: LangiumDocument,
    params: CompletionParams,
    cancelToken?: CancellationToken
  ): Promise<CompletionList | undefined> {
    const offset = document.textDocument.offsetAt(params.position);

    // Spec 061 FR-013: route names after `navigate to route` and in `navigateToRoute(…)`
    const routeNames = routeNameCompletions(document, offset);
    if (routeNames) {
      return { items: routeNames, isIncomplete: false };
    }

    // Idea #16: timeline names (and `to route "…"`) after `navigate`
    const timelineNames = navigateTargetCompletions(document, offset);
    if (timelineNames) {
      return { items: timelineNames, isIncomplete: false };
    }

    // Key names after `on key` (KeyboardController)
    const keyNames = keyNameCompletions(document, offset);
    if (keyNames) {
      return { items: keyNames, isIncomplete: false };
    }

    // Event and topic names in the header of an event action
    const eventNames = eventHeaderCompletions(document, offset);
    if (eventNames) {
      return { items: eventNames, isIncomplete: false };
    }

    // Spec 067: message names after `send` and `on message`
    const scopeProvider = this.services.references.ScopeProvider as EligianScopeProvider;
    const messageNames = messageNameCompletions(document, offset, () =>
      scopeProvider.getVisibleMessages(document.parseResult.value)
    );
    if (messageNames) {
      return { items: messageNames, isIncomplete: false };
    }

    // Controller name / label ID string-literal completions (Feature 035 US3)
    const stringLiteralCompletion = resolveStringLiteralCompletion(document, params, this.services);
    if (stringLiteralCompletion !== null) {
      return stringLiteralCompletion;
    }

    // Spec 070: the fields of a value, after `@@card.` and `$operationdata.dimensions.`
    const members = memberCompletions(document, offset, this.services);
    if (members) {
      return { items: members, isIncomplete: false };
    }

    // Constant-list values (an easing, an insertion type) replace the default list (spec 060 FR-002)
    const argumentValues = argumentValueCompletions(document, offset, this.services);
    if (argumentValues !== null) {
      return argumentValues;
    }

    // … and the values and the fields that a call takes, in a call of an action too (spec 070)
    const ofTypes = argumentCompletions(document, offset, this.services);
    if (ofTypes) {
      return { items: ofTypes, isIncomplete: false };
    }

    // Otherwise, the default Langium completion
    const defaults = await super.getCompletion(document, params, cancelToken);
    // Parameter targets (FR-014), CanvasController renderers (phase 3 FR-008) and
    // choreographies: disjoint positions
    const targets = [
      ...parameterTargetItemsAt(document, offset, this.services),
      ...rendererItemsAt(document, offset),
      ...choreographyItemsAt(document, offset),
    ];
    if (targets.length === 0) {
      return defaults;
    }
    // FR-014 ahead of FR-003: the default items (action parameters, constants: non-literal targets) stay
    return {
      isIncomplete: defaults?.isIncomplete ?? false,
      items: [...targets, ...(defaults?.items ?? [])],
    };
  }

  /**
   * Main completion entry point
   *
   * This method is called by Langium when the user requests completions.
   * We detect the cursor context and can add custom completions before/after
   * calling the default provider.
   *
   * @param context - Langium completion context
   * @param next - Next parser element to complete
   * @param acceptor - Function to add completion items
   * @returns Completion items or void
   */
  protected override completionFor(
    context: CompletionContext,
    next: NextFeature,
    acceptor: CompletionAcceptor
  ): MaybePromise<void> {
    try {
      // Get document and position from context
      const document = context.document;

      // Idea #19: DOM event names after `on` in an operation list. The event is
      // an Identifier, whose alternatives (ID and the contextual keywords) all
      // come here with property 'event': the events are added once, for ID,
      // and the keywords are not offered.
      if (next.property === 'event' && next.type !== 'EventTimeReference') {
        if (GrammarAST.isRuleCall(next.feature)) {
          for (const [name, description] of DOM_EVENTS) {
            acceptor(context, {
              label: name,
              kind: CompletionItemKind.Event,
              detail: description,
              sortText: `0_${name}`,
            });
          }
        }
        return;
      }
      // … and `key` (on key "ArrowRight"), the only keyword that follows `on`
      // in an operation list: only the keyword, not the statement completions
      if (GrammarAST.isKeyword(next.feature) && isKeyInteraction(next.feature)) {
        acceptor(context, {
          label: 'key',
          kind: CompletionItemKind.Keyword,
          detail: 'on key "<keys>" <verb>: a key press (KeyboardController)',
          sortText: '1_key',
        });
        return;
      }

      // NOTE: JSDoc completion is now handled in getCompletion() above

      // Use tokenOffset to detect context, as this points to the start of the token being completed
      // For @@loop<cursor>, tokenOffset points to 'l' in 'loop', which is inside SystemPropertyReference
      const tokenPosition = document.textDocument.positionAt(context.tokenOffset);
      const cursorContext = detectContext(document, tokenPosition);

      // Check if we're completing the 'name' property of SystemPropertyReference
      // This handles @@<cursor> and @@loop<cursor> cases
      if (cursorContext.isAfterVariablePrefix) {
        const variableCompletions = getVariableCompletions(context, cursorContext);
        for (const item of variableCompletions) {
          acceptor(context, item);
        }
        // Don't call default completions for SystemPropertyReference names
        return;
      }

      // If inside an action body, provide operation and action completions
      // BUT only if we're in a statement position, NOT inside an expression (like operation parameters)
      //
      // When cursor is inside an OperationCall node:
      // - If completing the operationName property (e.g., "se<cursor>"), show operations (statement position)
      // - If completing arguments/parameters (e.g., "selectElement(<cursor>)"), DON'T show operations (expression position)
      const isCompletingOperationName = next.property === 'operationName';
      const isInsideArguments = cursorContext.insideOperationCall && !isCompletingOperationName;

      // Custom action completions are only needed by the branches below the CSS / HTML /
      // event early returns, so they are resolved lazily (and cached per workspace state).
      const getActionData = (): ActionCompletionData => this.getActionCompletionData(document);

      // Create a filtering acceptor FIRST, before we add any completions
      // This will wrap ALL completion additions (both ours and default provider's)
      const filteringAcceptor: CompletionAcceptor = (ctx, item) => {
        // Filter out break/continue keywords when not inside a loop
        if (!cursorContext.isInsideLoop) {
          if (item.label === 'break' || item.label === 'continue') {
            return; // Skip these keywords
          }
        }

        // Filter out action names from default completions
        // (We already added them with "action:" prefix above)
        if (item.label && getActionData().names.has(item.label)) {
          return; // Skip - we've already added this action with proper prefix
        }

        // Filter out operations and actions when inside operation arguments (expression position)
        if (isInsideArguments) {
          // Function = operations, Method = custom actions
          if (
            item.kind === CompletionItemKind.Function ||
            item.kind === CompletionItemKind.Method
          ) {
            return; // Skip operations/actions in expression position
          }

          // Push literals (true, false, null) to the bottom when inside arguments
          if (
            item.kind === CompletionItemKind.Constant ||
            item.kind === CompletionItemKind.Value ||
            item.label === 'true' ||
            item.label === 'false' ||
            item.label === 'null'
          ) {
            // Modify sortText to put literals at the bottom
            item.sortText = `9_${item.label}`; // 9_ prefix puts them last
          }

          // Parameters from default provider (e.g., 'items' from action parameters)
          // Reference = parameters from default provider; override their sortText
          // to put them between variables and literals
          if (item.kind === CompletionItemKind.Reference && item.detail === 'Parameter') {
            item.sortText = `2_${item.sortText || ''}`; // Parameters go between @@vars (0_,1_) and literals (9_)
          }
        }

        // Accept all other completions
        acceptor(ctx, item);
      };

      // No-op acceptor used to finalize default completion without adding items.
      const noOpAcceptor: CompletionAcceptor = () => {
        /* Don't add any more items */
      };

      // CSS completion context (className parameters or selectors)
      const cssResult = handleCssCompletion(
        context,
        acceptor,
        this.services,
        this.cssCompletionProvider
      );
      if (cssResult.status === 'done') {
        return;
      }
      if (cssResult.status === 'finalize-noop') {
        return super.completionFor(context, next, noOpAcceptor);
      }

      // NOTE: Feature 035 US3 controller completions are now handled in getCompletion() override
      // (Langium doesn't call completionFor() for string literal positions)

      // FEATURE 043: HTML Element Completion for createElement
      const htmlResult = handleHtmlCompletion(context, acceptor, this.htmlCompletionProvider);
      if (htmlResult.status === 'done') {
        return;
      }

      // Operation/action positions: inside action bodies (incl. inline endable blocks) both
      // operations and actions; at the operation-name slot of a timeline event outside any
      // action body (`at 0s..2s <cursor>`, timeline for/if bodies) actions only, because
      // OperationExistenceValidator.checkTimelineOperationCall rejects built-in operations there.
      const isTimelineOperationSlot = cursorContext.isInsideEvent && isCompletingOperationName;
      if ((cursorContext.isInsideAction || isTimelineOperationSlot) && !isInsideArguments) {
        if (cursorContext.isInsideAction) {
          const operationCompletions = getOperationCompletions(context);
          for (const item of operationCompletions) {
            filteringAcceptor(context, item);
          }
        }

        // Add custom action completions
        for (const item of getActionData().items) {
          filteringAcceptor(context, item);
        }
      }

      // Provide variable completions in two cases:
      // 1. After typing @@ (explicit variable reference)
      // 2. Inside operation arguments (proactive suggestions)
      const shouldShowVariables = cursorContext.isAfterVariablePrefix || isInsideArguments;

      // Spec 060 FR-028: while the token being completed is a bare `@`, nothing is added
      // here: an item in this context would stop Langium before its next-token context,
      // the one that offers the `@` references (constants, HTML and shader imports). That
      // context adds the @@ items itself.
      const completingBareAt =
        document.textDocument.getText({
          start: document.textDocument.positionAt(context.tokenOffset),
          end: document.textDocument.positionAt(context.offset),
        }) === '@';

      if (shouldShowVariables && !cursorContext.isAfterVariablePrefix && !completingBareAt) {
        // When proactively suggesting in operation arguments (not after @@),
        // prepend @@ to the completion labels so users know it's a variable reference
        const variableCompletions = getVariableCompletions(context, cursorContext);
        for (const item of variableCompletions) {
          // Prepend @@ to make it clear this is a variable reference
          const labelWithPrefix = `@@${item.label}`;

          // Determine sort order: loop variable first, then system properties
          const isLoopVariable = item.detail?.includes('loop variable');
          const sortPrefix = isLoopVariable ? '0_' : '1_';

          acceptor(context, {
            ...item,
            label: labelWithPrefix,
            // Update filter text so typing "item" will match "@@item"
            filterText: item.label,
            // Insert the full @@item text
            insertText: labelWithPrefix,
            sortText: `${sortPrefix}${item.label}`, // Loop variable first (0_), then system properties (1_)
          });
        }
      } else if (cursorContext.isAfterVariablePrefix) {
        // After @@, just show the variable names (without @@ prefix)
        const variableCompletions = getVariableCompletions(context, cursorContext);
        for (const item of variableCompletions) {
          acceptor(context, item);
        }
      }

      // Timeline body: event snippets (idea #13). completionFor runs once per
      // expected token, so they are added only for the `at` keyword, which every
      // event position expects; the plain keywords stay as they are.
      if (
        cursorContext.isInsideTimeline &&
        !cursorContext.isInsideEvent &&
        cursorContext.timeline &&
        GrammarAST.isKeyword(next.feature) &&
        next.feature.value === 'at'
      ) {
        for (const item of getTimelineEventCompletions(cursorContext.timeline, context.offset)) {
          acceptor(context, item);
        }
      }

      // IMPORTANT: Don't call super if this is an OperationCall operationName completion
      // We've already added all operations and actions with proper prefixes above
      // Calling super would add duplicate action names from cross-reference completion
      if (next.type === 'OperationCall' && next.property === 'operationName') {
        // Don't call super - we've already provided all completions
        return;
      }

      // Fallback to default Langium completions (keywords, grammar-based)
      // Use filtering acceptor to prevent invalid keywords and duplicates
      return super.completionFor(context, next, filteringAcceptor);
    } catch (_error) {
      // Graceful error handling - fallback to default completion
      return super.completionFor(context, next, acceptor);
    }
  }

  /**
   * The custom-action completion items for a document, cached until the workspace changes.
   *
   * Items are shared between requests; callers must not mutate them (the filtering
   * acceptor only rewrites `sortText` of operation/value items, never action items,
   * because action items are removed in expression positions).
   */
  private getActionCompletionData(document: LangiumDocument): ActionCompletionData {
    return this.actionCompletionCache.get(document.uri.toString(), () => {
      const items = getActionCompletions(document, this.getCallableActionSource());
      const names = new Set(items.map(a => a.insertText || a.label.replace('action: ', '')));
      return { items, names };
    });
  }

  /**
   * The scope provider as a source of callable (own and imported) actions, if it is one.
   */
  private getCallableActionSource(): CallableActionSource | undefined {
    const scopeProvider = this.services.references.ScopeProvider as Partial<CallableActionSource>;
    return typeof scopeProvider.getCallableActions === 'function'
      ? (scopeProvider as CallableActionSource)
      : undefined;
  }

  /**
   * Create a completion item
   *
   * Helper method to create standardized completion items.
   *
   * @param label - The text to insert
   * @param kind - Completion item kind (Function, Variable, etc.)
   * @param detail - Short description shown in completion list
   * @param documentation - Full documentation shown in hover
   * @returns CompletionItem
   */
  protected createCompletionItem(
    label: string,
    kind: CompletionItemKind,
    detail?: string,
    documentation?: string
  ): CompletionItem {
    const item: CompletionItem = {
      label,
      kind,
    };

    if (detail) {
      item.detail = detail;
    }

    if (documentation) {
      item.documentation = documentation;
    }

    return item;
  }

  /**
   * Override fillCompletionItem to add debugging
   */
  protected override fillCompletionItem(
    context: CompletionContext,
    item: any
  ): CompletionItem | undefined {
    return super.fillCompletionItem(context, item);
  }
}
