import { type CstNode, DefaultValueConverter, type GrammarAST, type ValueType } from 'langium';

/** `\xHH`, `\uHHHH` and `\u{H…}` as in JavaScript; any other escape is left for Langium. */
const ESCAPE = /\\(?:x([0-9a-fA-F]{2})|u([0-9a-fA-F]{4})|u\{([0-9a-fA-F]+)\}|[\s\S])/g;

const LAST_CODE_POINT = 0x10ffff;

/** `text` with the characters that its hex and Unicode escapes stand for. */
const withCharacters = (text: string): string =>
  text.replace(ESCAPE, (escape, ...[hex, unicode, point]: (string | undefined)[]) => {
    const code = hex ?? unicode ?? point;
    if (code === undefined || Number.parseInt(code, 16) > LAST_CODE_POINT) return escape;
    const character = String.fromCodePoint(Number.parseInt(code, 16));
    // `\x5c` is a backslash, not the start of an escape
    return character === '\\' ? '\\\\' : character;
  });

export class EligianValueConverter extends DefaultValueConverter {
  protected override runConverter(
    rule: GrammarAST.AbstractRule,
    input: string,
    cstNode: CstNode
  ): ValueType {
    return super.runConverter(
      rule,
      rule.name === 'STRING' ? withCharacters(input) : input,
      cstNode
    );
  }
}
