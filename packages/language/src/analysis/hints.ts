/**
 * What is allowed and probably not meant (spec 072, phase 11): a number of milliseconds that looks
 * like seconds, and what has no effect at all. Information only: none of them makes a check fail.
 */
import type { AstNode } from 'langium';
import { getOperationSignature, isBuiltInOperation } from '../compiler/operations/index.js';
import {
  isActionDefinition,
  isBooleanLiteral,
  isEndableActionDefinition,
  isEventActionDefinition,
  isExtensionsImport,
  isInlineEndableAction,
  isInteractionStatement,
  isNumberLiteral,
  isOperationCall,
  isTimedEvent,
  type OperationCall,
} from '../generated/ast.js';
import { askedAt } from '../typing/parameter-uses.js';
import { unitOf } from '../typing/time-values.js';
import { getOperationCallName } from '../utils/operation-call-utils.js';
import { nameOf } from './places.js';
import { removalOf, spanOf } from './removal.js';
import type { Found, Rule } from './rule.js';

/** No animation or pause is this short: 10 milliseconds is less than one frame */
const LOOKS_LIKE_SECONDS = 10;

const millisecondsExpected: Rule = {
  code: 'milliseconds-expected',
  severity: 'info',
  find: ({ nodes }) =>
    nodes.filter(isNumberLiteral).flatMap((node): readonly Found[] => {
      const { value } = node;
      if (!(value > 0 && value <= LOOKS_LIKE_SECONDS)) return [];
      const use = askedAt(node).find(({ type }) => unitOf(type) === 'milliseconds');
      if (!use) return [];
      const message = `'${use.receiver}' takes '${use.input}' in milliseconds, and ${value} ms is over at once. Did you mean: ${value}s?`;
      return [{ message, at: spanOf(node), replace: `${value}s` }];
    }),
};

/** The node before this one in the same block */
function previous(node: AstNode): AstNode | undefined {
  const { $container, $containerProperty, $containerIndex } = node;
  if (!$containerProperty || !$containerIndex) return undefined;
  const list = ($container as unknown as Record<string, unknown>)[$containerProperty];
  return Array.isArray(list) ? list[$containerIndex - 1] : undefined;
}

const isSelect = (node: AstNode | undefined): node is OperationCall =>
  isOperationCall(node) && getOperationCallName(node) === 'selectElement';

/** `selectElement("b", true)` looks inside the element that is selected */
const looksInside = ({ args: [, inside] }: OperationCall): boolean =>
  inside !== undefined && !(isBooleanLiteral(inside) && inside.value === false);

const selectedTwice: Rule = {
  code: 'selected-twice',
  severity: 'info',
  find: ({ document, nodes }) =>
    nodes.filter(isSelect).flatMap(next => {
      const first = previous(next);
      if (!isSelect(first) || looksInside(next)) return [];
      return [
        {
          message:
            'Nothing is done with this element: the next operation selects another one. Remove this, or put what it is for after it',
          at: spanOf(first),
          remove: removalOf(document.textDocument.getText(), first),
        },
      ];
    }),
};

const doesNothing: Rule = {
  code: 'does-nothing',
  severity: 'info',
  find: ({ nodes }) =>
    nodes.flatMap(node => {
      if (isTimedEvent(node)) {
        const { action } = node;
        if (
          !isInlineEndableAction(action) ||
          action.startOperations.length + action.endOperations.length > 0
        ) {
          return [];
        }
        return [
          {
            message:
              'This event does nothing. For a longer timeline, use: duration 10s after its provider',
            at: spanOf(node),
          },
        ];
      }
      if (!isActionDefinition(node) && !isEventActionDefinition(node)) return [];
      const operations = isEndableActionDefinition(node)
        ? [...node.startOperations, ...node.endOperations]
        : node.operations;
      return operations.length > 0
        ? []
        : [{ message: `The action '${node.name}' does nothing`, at: nameOf(node) }];
    }),
};

const words = (node: AstNode): string => node.$cstNode?.text.replace(/\s+/g, ' ') ?? '';

const interactionTwice: Rule = {
  code: 'interaction-twice',
  severity: 'info',
  find: ({ document, nodes }) => {
    const seen = new Map<AstNode, Set<string>>();
    return nodes.filter(isInteractionStatement).flatMap(node => {
      // Two in a row that undo each other are an interactions-conflict
      const others = seen.get(node.$container) ?? new Set();
      seen.set(node.$container, others);
      const text = `${node.$containerProperty} ${words(node)}`;
      const isTwice = others.has(text) && ['play', 'pause', 'stop', 'run'].includes(node.verb);
      others.add(text);
      return isTwice
        ? [
            {
              message: 'The same interaction is there already, so it happens twice',
              at: spanOf(node),
              remove: removalOf(document.textDocument.getText(), node),
            },
          ]
        : [];
    });
  },
};

/**
 * They only give a value. Not in it: getElementDimensions and getScrollPosition, which also make the
 * browser draw what was set before it, so that a transition starts from there.
 */
const GIVES_A_VALUE: ReadonlySet<string> = new Set([
  'calc',
  'compareDate',
  'concatenateStrings',
  'filterArray',
  'findInArray',
  'formatDate',
  'formatText',
  'getAttributesFromElement',
  'getCurrentTime',
  'getFormData',
  'getQueryParams',
  'getTextContent',
  'isElementInViewport',
  'loadFromStorage',
  'math',
  'replaceString',
  'sortArray',
  'splitString',
  'substringText',
]);

const resultNotUsed: Rule = {
  code: 'result-not-used',
  severity: 'info',
  find: ({ document, nodes, project }) => {
    const gives = nodes
      .filter(isOperationCall)
      .filter(call => GIVES_A_VALUE.has(getOperationCallName(call)));
    const own = project.files.get(document.uri.toString());
    if (gives.length === 0 || !own) return [];
    // What gets the operation data: this file, and the actions that it calls
    const files = project.reached(own);
    const everywhere = files.flatMap(file => file.nodes);
    // An operation of the host module gets all of it
    if (everywhere.some(isExtensionsImport)) return [];
    const called = everywhere.filter(isOperationCall).map(getOperationCallName);
    if (called.some(name => !isBuiltInOperation(name) && getOperationSignature(name, own.root))) {
      return [];
    }
    const inputs = new Set(
      called.flatMap(name => {
        const { parameters = [], dependencies = [] } = getOperationSignature(name) ?? {};
        return [...parameters, ...dependencies].map(each => each.name);
      })
    );
    return gives.flatMap(call => {
      const name = getOperationCallName(call);
      const outputs = (getOperationSignature(name)?.outputs ?? []).map(output => output.name);
      const isRead = outputs.some(
        output =>
          inputs.has(output) ||
          files.some(({ names }) => names.properties.has(output) || names.texts.has(output))
      );
      if (outputs.length === 0 || isRead) return [];
      const [output] = outputs;
      return [
        {
          message: `Nothing uses what '${name}' gives: read it with $operationdata.${output} in an operation after it`,
          at: spanOf(call),
        },
      ];
    });
  },
};

export const HINT_RULES: readonly Rule[] = [
  millisecondsExpected,
  selectedTwice,
  doesNothing,
  interactionTwice,
  resultNotUsed,
];
