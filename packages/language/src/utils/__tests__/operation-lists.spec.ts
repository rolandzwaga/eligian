import { AstUtils, GrammarAST } from 'langium';
import { describe, expect, it } from 'vitest';
import { EligianGrammar } from '../../generated/grammar.js';
import { OPERATION_LISTS } from '../operation-lists.js';

/** `TimedEvent.action` holds one call or statement, not a list: `operationListOwner` ends there. */
const NO_LIST = new Set(['TimedEvent.action']);

/** Rules that write into the node of another rule. */
const NODE_TYPES = new Map([
  ['StaggerClosedBody', 'StaggerBlock'],
  ['StaggerOpenBody', 'StaggerBlock'],
]);

describe('OPERATION_LISTS', () => {
  it('has every place where the grammar has operations', () => {
    const inGrammar = AstUtils.streamAllContents(EligianGrammar())
      .filter(GrammarAST.isAssignment)
      .filter(
        ({ operator, terminal }) =>
          operator === '+=' &&
          [terminal, ...AstUtils.streamAllContents(terminal)].some(
            node => GrammarAST.isRuleCall(node) && node.rule.$refText === 'OperationStatement'
          )
      )
      .map(assignment => {
        const rule = AstUtils.getContainerOfType(assignment, GrammarAST.isParserRule);
        return `${NODE_TYPES.get(rule?.name ?? '') ?? rule?.name}.${assignment.feature}`;
      })
      .filter(place => !NO_LIST.has(place))
      .toArray();

    expect([...new Set(inGrammar)].sort()).toEqual(
      OPERATION_LISTS.map(({ owner, property }) => `${owner}.${property}`).sort()
    );
  });

  it('pairs each start list with its end list', () => {
    for (const { owner, property, pair, isEnd } of OPERATION_LISTS) {
      if (pair === undefined) continue;
      const other = OPERATION_LISTS.find(list => list.owner === owner && list.property === pair);
      expect(other).toMatchObject({ pair: property, isEnd: !isEnd });
    }
  });
});
