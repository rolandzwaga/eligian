/**
 * The parsers of the language server, with one decision the grammar cannot
 * express: what a name right after the `..` of a time range is.
 *
 *   at 5s..vscode show("#x")   the end of the range: a mark or an event label
 *   at 5s.. show("#x")         a call, so the range is open
 *   at 5s.. target "#x" [ … ]  \  `target` and `as` can be names too
 *   at 5s.. as keep [ … ]      /
 *
 * The generated look-ahead stops at the end of the rule `TimeRange`, so it
 * cannot see the token that tells these apart. (Choosing one level up, between
 * a rule for each, makes every syntax error in a timeline take seconds.)
 */
import type { ILookaheadStrategy, IToken } from 'chevrotain';
import {
  createParser,
  LangiumCompletionParser,
  type LangiumCoreServices,
  type LangiumParser,
  prepareLangiumParser,
} from 'langium';

/** Langium's Chevrotain parser; both members are protected there. */
interface Wrapper {
  readonly lookaheadStrategy: ILookaheadStrategy;
  LA(offset: number): IToken;
}

type OptionalOptions = Parameters<ILookaheadStrategy['buildLookaheadForOptional']>[0];

/** Whether the tokens after `..` are the rest of the event, not the end of its range. */
function startsRestOfEvent(parser: Wrapper): boolean {
  const [first, second, third] = [1, 2, 3].map(offset => parser.LA(offset).image);
  const isName = (image: string) => /^[A-Za-z_]/.test(image);
  if (first === 'target' && /^["']/.test(second)) return true;
  if (first === 'as' && isName(second) && third !== '(') return true;
  return isName(first) && second === '(';
}

/** To call before `finalize()`, which computes the look-ahead of every decision. */
function decideOpenRanges(parser: LangiumParser | LangiumCompletionParser): void {
  const strategy = (parser as unknown as { wrapper: Wrapper }).wrapper.lookaheadStrategy;
  const build = strategy.buildLookaheadForOptional.bind(strategy);
  strategy.buildLookaheadForOptional = (options: OptionalOptions) => {
    const isEndNext = build(options);
    // The `end=TimeExpression?` is the only optional part of the rule
    if (!/^TimeRange\b/.test(options.rule.name) || options.prodType !== 'Option') return isEndNext;
    return function (this: Wrapper) {
      return isEndNext.call(this as never) && !startsRestOfEvent(this);
    } as unknown as typeof isEndNext;
  };
}

export function createEligianParser(services: LangiumCoreServices): LangiumParser {
  const parser = prepareLangiumParser(services);
  decideOpenRanges(parser);
  parser.finalize();
  return parser;
}

export function createEligianCompletionParser(
  services: LangiumCoreServices
): LangiumCompletionParser {
  const parser = new LangiumCompletionParser(services);
  createParser(services.Grammar, parser, services.parser.Lexer.definition);
  decideOpenRanges(parser);
  parser.finalize();
  return parser;
}
