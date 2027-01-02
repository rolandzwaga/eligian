/** `animateWithClass` with a class that has no animation: it waits for nothing (spec 072) */
import { AstUtils } from 'langium';
import type { CheckDiagnostic } from '../compiler/pipeline/check.js';
import { isOperationCall, type Program } from '../generated/ast.js';
import { programMarkups } from '../html/program-markup.js';
import { followElements, isIn } from '../typing/follow-elements.js';
import { textsOf } from '../typing/texts.js';
import { hostMentions } from '../utils/host-texts.js';
import { mentionOf } from '../utils/mentions.js';
import { getOperationCallName } from '../utils/operation-call-utils.js';
import type { ReadText } from '../utils/program-files.js';
import { programStyleRules, type StyleRules } from './program-style-rules.js';
import { parseSelectorIdentifiers } from './selector-parser.js';

const animates = ({ rules }: StyleRules, className: string): boolean =>
  rules.some(
    ({ selectors, properties }) =>
      properties.some(property => /^(?:-\w+-)?animation(?:-name)?$/.test(property)) &&
      selectors.some(selector =>
        parseSelectorIdentifiers(selector).some(
          ({ type, name }) => type === 'class' && name === className
        )
      )
  );

export function classesWithoutAnimation(
  program: Program,
  file: string,
  cssFiles: readonly string[],
  read: ReadText
): readonly CheckDiagnostic[] {
  const found = new Map<string, CheckDiagnostic>();
  let known: { readonly styles: StyleRules; readonly hasOthers: boolean } | undefined;
  const isStill = (className: string): boolean => {
    known ??= {
      styles: programStyleRules(file, cssFiles, read),
      hasOthers: programMarkups(program, file, read).some(({ html }) => /<style\b/i.test(html)),
    };
    const { styles, hasOthers } = known;
    return !hasOthers && styles.classes.has(className) && !animates(styles, className);
  };
  followElements(
    program,
    () => {},
    ({ step, here }) => {
      if (!isOperationCall(step) || getOperationCallName(step) !== 'animateWithClass') return;
      const [className] = step.args;
      if (!className) return;
      for (const { text, isOpen, at } of textsOf(className, here.scope)) {
        if (isOpen || !isStill(text) || hostMentions(program, mentionOf(text))) continue;
        const node = [at, className, here.call].find(each => each && isIn(program, each));
        const range = node?.$cstNode?.range;
        if (!node || !range) continue;
        found.set(`${node.$cstNode?.offset}:${text}`, {
          file: AstUtils.getDocument(node).uri.fsPath,
          severity: 'warning',
          message: `No rule gives the class '${text}' an animation, so 'animateWithClass' waits for nothing. For a transition, use: addClass("${text}")`,
          line: range.start.line + 1,
          column: range.start.character + 1,
          endLine: range.end.line + 1,
          endColumn: range.end.character + 1,
          code: 'css-class-without-animation',
        });
      }
    }
  );
  return [...found.values()];
}
