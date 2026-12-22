import { DefaultTokenBuilder, type GrammarAST } from 'langium';

/**
 * `play` directly before `(` is a call of an action named play, not the keyword. Without this,
 * the suffix of `navigate to route "a" play` would take the name of a `play()` on the next line.
 * Each comment has exactly one way to match: a looser pattern backtracks exponentially, and the
 * lexer is synchronous.
 */
const PLAY_KEYWORD = /play(?!(?:\s|\/\/[^\n\r]*[\n\r]|\/\*(?:[^*]|\*(?!\/))*\*\/)*\()/;

export class EligianTokenBuilder extends DefaultTokenBuilder {
  protected override buildKeywordPattern(
    keyword: GrammarAST.Keyword,
    caseInsensitive: boolean
  ): ReturnType<DefaultTokenBuilder['buildKeywordPattern']> {
    return keyword.value === 'play'
      ? PLAY_KEYWORD
      : super.buildKeywordPattern(keyword, caseInsensitive);
  }
}
