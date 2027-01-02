/**
 * Eligian Hover Provider
 *
 * Provides rich hover information for:
 * - Operations (showing their descriptions from the operation registry)
 * - CSS classes and IDs (showing definitions and rules from imported CSS)
 * - Import statements (what they bring in)
 *
 * The markdown/Hover builders live in `hover/hover-builders.ts`; this class
 * keeps the `getHoverContent` orchestration (AST detection + dispatch) and
 * passes the CSS/label registries to the registry-backed builders (W3
 * decomposition).
 */

import { dirname } from 'node:path';
import {
  type AstNode,
  AstUtils,
  CstUtils,
  GrammarUtils,
  type LangiumDocument,
  type LeafCstNode,
} from 'langium';
import { AstNodeHoverProvider } from 'langium/lsp';
import { type Hover, type HoverParams, MarkupContent, MarkupKind } from 'vscode-languageserver';
import { getOperationSignature } from './compiler/operations/index.js';
import { programRoutes } from './compiler/transformers/route-times.js';
import { buildCSSClassInfo, buildCSSIDInfo, CSSHoverProvider } from './css/css-hover.js';
import type { CSSRegistryService } from './css/css-registry.js';
import { pageElementsOf } from './css/selector-sources.js';
import type { EligianServices } from './eligian-module.js';
import {
  type ActionDefinition,
  isActionDefinition,
  isActionImport,
  isDefaultImport,
  isEndableActionDefinition,
  isEventActionDefinition,
  isEventTimeReference,
  isInitBlock,
  isInteractionStatement,
  isLanguagesBlock,
  isMarkDeclaration,
  isMessageCall,
  isMessageDeclaration,
  isNamedImport,
  isNoteDeclaration,
  isOperationCall,
  isProgram,
  isRouteDeclaration,
  isStringLiteral,
  isTimeline,
  isVariableReference,
  type Timeline,
} from './generated/ast.js';
import {
  buildChoreographyHover,
  buildControllerHover,
  buildEventActionHoverMarkdown,
  buildImportHover,
  buildLanguagesHover,
  buildOperationHoverMarkdown,
  buildShaderImportHover,
} from './hover/hover-builders.js';
import { buildMessageHover } from './hover/message-hover.js';
import {
  buildMarkHover,
  buildNoteHover,
  buildRouteHover,
  buildRoutePlayHover,
} from './hover/route-hover.js';
import { readShaderHead } from './hover/shader-head.js';
import { buildTimelineHover } from './hover/timeline-hover.js';
import { valueMarkdown } from './hover/value-hover.js';
import { extractJSDoc } from './jsdoc/jsdoc-extractor.js';
import { formatJSDocAsMarkdown } from './jsdoc/jsdoc-formatter.js';
import type { LabelRegistryService } from './locales/label-registry.js';
import { type CssUse, cssUseAt } from './lsp/css-navigation.js';
import { textKinds } from './typing/parameter-uses.js';
import { showAnnotation, TEXT_KIND_NAMES, type TextKind } from './typing/types.js';
import { createMarkdownHover } from './utils/hover-utils.js';
import { getOperationCallName } from './utils/operation-call-utils.js';
import { resolveImportRelativePath } from './utils/path-utils.js';
import { isShaderImport } from './utils/shader-imports.js';
import { createDataflow } from './validators/dataflow-validator.js';

/** Hover on the `init` keyword of an `init [ … ] [ … ]?` block (spec 060 phase 2). */
const INIT_HOVER = [
  '### init',
  '',
  'The **start list** runs once when the engine initialises: `engine.init()` waits for it, ' +
    "also for a canvas renderer's `setup`.",
  '',
  'The optional **end list** runs once when the engine is destroyed (`destroy()`), ' +
    'not on stop, loop, seek or timeline switch.',
  '',
  'Compiled to the init action `init`, after `init-globaldata`.',
].join('\n');

const CHECKED_AGAINST: Readonly<Record<TextKind, string>> = {
  selector: 'the CSS and the layout',
  className: 'the CSS',
  labelId: 'the locales',
  route: 'the routes',
  timeline: 'the timelines',
  language: 'the languages',
};

/**
 * Idea #18: the parameters that end up as a CSS selector, a class name, a translation key or a
 * route, which are checked (and completed) at call sites. Empty when there are none.
 */
function textKindsMarkdown(action: ActionDefinition): string {
  const kinds = textKinds(action);
  if (kinds.size === 0) return '';
  const lines = [...kinds].map(
    ([name, kind]) =>
      `- \`${name}\`: ${TEXT_KIND_NAMES[kind]} (checked against ${CHECKED_AGAINST[kind]})`
  );
  return `\n\n**Parameters checked at call sites:**\n${lines.join('\n')}`;
}

/**
 * The route name under the cursor (spec 061 FR-014): the string of `navigate to
 * route "<name>"`, or the string literal that is `navigateToRoute`'s first argument.
 */
function routeNameAt(cstNode: LeafCstNode): string | undefined {
  const node = cstNode.astNode;
  if (isInteractionStatement(node)) {
    return cstNode === GrammarUtils.findNodeForProperty(node.$cstNode, 'routeName')
      ? node.routeName
      : undefined;
  }
  return isStringLiteral(node) &&
    isOperationCall(node.$container) &&
    node.$containerProperty === 'args' &&
    node.$containerIndex === 0 &&
    getOperationCallName(node.$container) === 'navigateToRoute'
    ? node.value
    : undefined;
}

export class EligianHoverProvider extends AstNodeHoverProvider {
  private cssHoverProvider = new CSSHoverProvider();
  private services: EligianServices;

  constructor(
    private cssRegistry: CSSRegistryService,
    private labelRegistry: LabelRegistryService,
    services: EligianServices
  ) {
    // B26: services is required and concretely typed. Passing a `{ References: {} }`
    // mock previously left `documentation.CommentProvider` undefined, silently
    // disabling JSDoc hover whenever the provider was constructed without real
    // services. All call sites (module + tests) already pass real EligianServices.
    super(services);
    this.services = services;
  }
  /**
   * Override the main hover method to handle:
   * 1. CSS classes and IDs (in operation arguments)
   * 2. Operation names
   * This is called before getAstNodeHoverContent.
   */
  override async getHoverContent(
    document: LangiumDocument,
    params: HoverParams
  ): Promise<Hover | undefined> {
    const rootNode = document.parseResult?.value?.$cstNode;
    if (!rootNode) {
      return undefined;
    }

    const offset = document.textDocument.offsetAt(params.position);
    const cstNode = CstUtils.findLeafNodeAtOffset(rootNode, offset);

    // Early return if no AST node found
    if (!cstNode?.astNode) {
      return super.getHoverContent(document, params);
    }

    // 1. A CSS class or ID
    const cssUse = cssUseAt(document, params.position);
    if (cssUse) {
      const imports = Array.from(this.cssRegistry.getDocumentImports(document.uri.toString()));
      const metadataOf = (uri: string) => this.cssRegistry.getMetadata(uri);
      const hover =
        cssUse.kind === 'class'
          ? this.cssHoverProvider.provideCSSClassHover(
              buildCSSClassInfo(cssUse.name, imports, metadataOf)
            )
          : this.cssHoverProvider.provideCSSIDHover(
              buildCSSIDInfo(cssUse.name, imports, metadataOf)
            );
      const inLayout = this.layoutMarkdown(document, cssUse);
      if (hover && inLayout && MarkupContent.is(hover.contents)) {
        return createMarkdownHover(`${inLayout}\n\n${hover.contents.value}`);
      }
      if (hover) return hover;
      if (inLayout) return createMarkdownHover(inLayout);
    }

    // 2.3. The `init` keyword of an init block (spec 060 phase 2)
    if (isInitBlock(cstNode.astNode) && cstNode.text === 'init') {
      return { contents: { kind: MarkupKind.Markdown, value: INIT_HOVER } };
    }

    // 2.4. Timeline header: provider, effective duration, loop (Feature 049)
    const headerNode = cstNode.astNode;
    if (
      isTimeline(headerNode) ||
      (isTimeline(headerNode.$container) &&
        (headerNode.$containerProperty === 'duration' || headerNode.$containerProperty === 'step'))
    ) {
      const timeline = isTimeline(headerNode) ? headerNode : (headerNode.$container as Timeline);
      // Partial headers while typing (no name or provider yet) get no hover
      if (timeline.name && timeline.provider) return buildTimelineHover(timeline);
    }

    // 2.4a. A message: its declaration, and its name in `send`, `on message` and an import
    const messageNode = cstNode.astNode;
    const isAt = (property: string) => {
      const name = GrammarUtils.findNodeForProperty(messageNode.$cstNode, property);
      return name !== undefined && name.offset <= cstNode.offset && cstNode.end <= name.end;
    };
    const message = isMessageDeclaration(messageNode)
      ? isAt('name') || cstNode.text === 'message'
        ? messageNode
        : undefined
      : isMessageCall(messageNode) || isEventActionDefinition(messageNode)
        ? isAt('message')
          ? messageNode.message?.ref
          : undefined
        : isActionImport(messageNode)
          ? messageNode.action?.ref
          : undefined;
    if (isMessageDeclaration(message)) {
      return buildMessageHover(message, this.services.documentation.CommentProvider);
    }

    // 2.4b. A route's `route` keyword or name (spec 061 FR-030): position, timeline, URL, menu
    const route = cstNode.astNode;
    if (
      isRouteDeclaration(route) &&
      route.name !== undefined &&
      (cstNode.text === 'route' ||
        cstNode === GrammarUtils.findNodeForProperty(route.$cstNode, 'name'))
    ) {
      return buildRouteHover(route, route.$container.$container);
    }

    // 2.4b'. A mark: its keyword or name, and a reference to it in a time
    const mark = isEventTimeReference(route) ? route.event?.ref : route;
    if (isMarkDeclaration(mark) && (mark !== route || ['mark', mark.name].includes(cstNode.text))) {
      return buildMarkHover(mark);
    }

    // 2.4b''. A note for the speaker: its keyword or text
    if (
      isNoteDeclaration(route) &&
      (cstNode.text === 'note' ||
        cstNode === GrammarUtils.findNodeForProperty(route.$cstNode, 'text'))
    ) {
      return buildNoteHover(route);
    }

    // 2.4c. A reference to a route by name (spec 061 FR-014); an unknown name, or one
    // in a library (which has no routes), falls through to the operation hover
    const routeName = routeNameAt(cstNode);
    const program = AstUtils.getContainerOfType(cstNode.astNode, isProgram);
    if (routeName !== undefined && program) {
      const target = programRoutes(program).find(r => r.name === routeName);
      if (target) return buildRouteHover(target, program);
    }

    // … and the suffix `play` after the name (spec 061 FR-040)
    const interaction = cstNode.astNode;
    if (
      isInteractionStatement(interaction) &&
      interaction.routeName !== undefined &&
      cstNode === GrammarUtils.findNodeForProperty(interaction.$cstNode, 'play')
    ) {
      return buildRoutePlayHover();
    }

    // 2.4d. A value: its type (spec 070)
    const value = valueMarkdown(cstNode);
    if (value) return createMarkdownHover(value);

    // 2.5. Check if we're hovering over a languages block (Feature 037 US5)
    const languagesBlock = AstUtils.getContainerOfType(cstNode.astNode, isLanguagesBlock);
    if (languagesBlock) {
      const hover = buildLanguagesHover(languagesBlock);
      if (hover) return hover;
    }

    // 2.6. A shader import, or a reference to one (spec 060 FR-020): the template
    // name and the file's first lines; wins over the addController hover around `@f`
    const shaderTarget =
      AstUtils.getContainerOfType(cstNode.astNode, isNamedImport) ??
      AstUtils.getContainerOfType(cstNode.astNode, isVariableReference)?.variable?.ref;
    if (isNamedImport(shaderTarget) && isShaderImport(shaderTarget)) {
      const docDir = dirname(AstUtils.getDocument(shaderTarget).uri.fsPath);
      return buildShaderImportHover(
        shaderTarget,
        await readShaderHead(resolveImportRelativePath(shaderTarget.path, docDir))
      );
    }

    // 3. Check if we're hovering over an import statement
    const defaultImport = AstUtils.getContainerOfType(cstNode.astNode, isDefaultImport);
    if (defaultImport) {
      const hover = buildImportHover(defaultImport);
      if (hover) return hover;
    }

    const namedImport = AstUtils.getContainerOfType(cstNode.astNode, isNamedImport);
    if (namedImport) {
      const hover = buildImportHover(namedImport);
      if (hover) return hover;
    }

    // 3. Check if we're hovering over an operation call (traverse up the AST tree)
    const operationCall = AstUtils.getContainerOfType(cstNode.astNode, isOperationCall);
    if (operationCall) {
      const opName = getOperationCallName(operationCall);

      if (opName) {
        const choreographyHover = buildChoreographyHover(cstNode.astNode);
        if (choreographyHover) return choreographyHover;

        // Feature 035 US3: Check if this is an addController() call
        if (opName === 'addController') {
          const controllerHover = buildControllerHover(
            cstNode.astNode,
            document,
            this.labelRegistry
          );
          if (controllerHover) {
            return controllerHover;
          }
        }

        // First, check if this is a built-in operation
        const signature = getOperationSignature(opName, operationCall);
        if (signature) {
          const markdown = buildOperationHoverMarkdown(signature);
          return createMarkdownHover(markdown);
        }

        // Not a built-in operation, check if it's a custom action with JSDoc
        const actionRef = operationCall.operationName;
        if (actionRef?.ref && isActionDefinition(actionRef.ref)) {
          const actionDef = actionRef.ref;
          const commentProvider = this.services.documentation?.CommentProvider;

          if (commentProvider) {
            const jsdoc = extractJSDoc(actionDef, commentProvider);

            if (jsdoc) {
              // Format JSDoc as markdown for hover display
              const markdown = formatJSDocAsMarkdown(jsdoc, actionDef.name);
              return createMarkdownHover(markdown + this.requirementsMarkdown(actionDef));
            }
          }

          // No JSDoc found, show basic action signature
          const params = actionDef.parameters
            .map(p => {
              const type = p.type ? `: ${showAnnotation(p.type)}` : '';
              return `${p.name}${type}`;
            })
            .join(', ');
          const markdown = `### ${actionDef.name}\n\n\`${actionDef.name}(${params})\``;
          return createMarkdownHover(markdown + this.requirementsMarkdown(actionDef));
        }
      }
    }

    // T045: Check if we're hovering over an event action definition
    const eventAction = AstUtils.getContainerOfType(cstNode.astNode, isEventActionDefinition);
    if (eventAction) {
      const markdown = buildEventActionHoverMarkdown(eventAction);
      return createMarkdownHover(markdown);
    }

    // Fall back to default behavior (e.g., for variables, comments)
    return super.getHoverContent(document, params);
  }
  /**
   * Override to provide hover content for AST nodes that Langium's
   * default mechanism finds (e.g., variables, action references).
   *
   * Operation calls are handled in getHoverContent() above.
   *
   * This method can be extended in the future to provide custom
   * hover content for other node types (e.g., action definitions,
   * variable declarations, etc.).
   */
  protected override getAstNodeHoverContent(node: AstNode): string | undefined {
    // Action definitions: the operationData their callers must provide (spec 047)
    if (isActionDefinition(node)) {
      const details = this.requirementsMarkdown(node) + textKindsMarkdown(node);
      return details ? `### ${node.name}${details}` : undefined;
    }
    return undefined;
  }

  /** `#a: <div>`: the elements of the layout with this id or class (spec 071) */
  private layoutMarkdown(document: LangiumDocument, { kind, name }: CssUse): string | undefined {
    const program = document.parseResult.value;
    const uri = document.uri.toString();
    const page = isProgram(program) ? pageElementsOf(this.services, program, uri) : undefined;
    const names = (page?.layout.elements ?? [])
      .filter(({ attribs }) =>
        kind === 'id' ? attribs.id === name : attribs.class?.split(/\s+/).includes(name)
      )
      .map(element => element.name);
    const counted = [...new Set(names)].map(each => {
      const count = names.filter(other => other === each).length;
      return `<${each}>${count > 1 ? ` × ${count}` : ''}`;
    });
    return counted.length > 0
      ? `\`\`\`\n${kind === 'id' ? '#' : '.'}${name}: ${counted.join(', ')}\n\`\`\``
      : undefined;
  }

  /**
   * The inferred contract of an action (spec 047): properties it reads from
   * operationData without creating them, which its callers must provide.
   * Empty when there are none.
   */
  private requirementsMarkdown(action: ActionDefinition): string {
    const dataflow = createDataflow(this.services);
    const phases = isEndableActionDefinition(action)
      ? (['start', 'end'] as const)
      : (['start'] as const);
    const lines = phases.flatMap(phase =>
      dataflow.requirementsOf(action, phase).map(r => {
        const where = r.action !== action.name ? ` in '${r.action}'` : '';
        const block = phase === 'end' ? ', end block' : '';
        return `- \`${r.property}\` (used by ${r.operation}${where}${block})`;
      })
    );
    return lines.length > 0
      ? `\n\n**Requires from the caller** (operationData):\n${lines.join('\n')}`
      : '';
  }
}
