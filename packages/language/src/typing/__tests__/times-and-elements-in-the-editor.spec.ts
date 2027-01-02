/** Hover, completion and quick fixes for times, limits, elements and CSS values (spec 071, phase 7) */
import { describe, expect, test } from 'vitest';
import type { CodeAction, CompletionItem, Diagnostic, MarkupContent } from 'vscode-languageserver';
import { createTestContext, setupCSSRegistry } from '../../__tests__/test-helpers.js';
import { cssNames } from '../../css/css-names.js';
import { checkProgramStyles } from '../../css/style-check.js';
import type { Program } from '../../generated/ast.js';
import { findingsToParams } from '../../lsp/analysis-notifications.js';

const LAYOUT = `<div id="stage">
  <div id="a" class="card"></div><div id="c" class="card"></div>
  <p id="p" class="card"></p>
  <form id="signup" class="box"><input name="email"><textarea name="text"></textarea></form>
</div>`;

const ctx = createTestContext();
const { lsp } = ctx.services.Eligian;

/** The document of `marked`, and the place of the `¦` in it */
async function open(marked: string) {
  setupCSSRegistry(ctx, 'file:///styles.css', {
    classes: ['card', 'box'],
    ids: ['stage', 'a', 'c', 'p', 'signup'],
  });
  const source = `styles "./styles.css"\n${marked}`;
  const document = await ctx.parse(source.replace('¦', ''));
  const uri = document.uri.toString();
  ctx.services.Eligian.css.CSSRegistry.registerImports(uri, ['file:///styles.css']);
  const html = ctx.services.Eligian.html.HTMLRegistry;
  html.updateHTMLFile('file:///layout.html', { content: LAYOUT });
  html.registerImports(uri, 'file:///layout.html');
  await ctx.services.shared.workspace.DocumentBuilder.build([document], { validation: true });
  const position = document.textDocument.positionAt(Math.max(0, source.indexOf('¦')));
  return { document, position, textDocument: { uri } };
}

const at = (range: string, steps: string, before = '') =>
  `${before}\ntimeline "t" in "#stage" using raf { at ${range} [ ${steps} ] [ ] }`;
const FADE = 'action fade(sel, ms) [ selectElement(sel) animate({ opacity: 1 }, ms) ]';

describe('hover', () => {
  async function hover(marked: string): Promise<string> {
    const { document, position, textDocument } = await open(marked);
    const found = await lsp.HoverProvider?.getHoverContent(document, { textDocument, position });
    return (found?.contents as MarkupContent | undefined)?.value ?? '';
  }

  test.each([
    [
      'a number for an action, in its event',
      at('0s..1s', 'fade("#a", 50¦0)', FADE),
      '(argument) ms: milliseconds, 0 to 1000 in this event',
    ],
    [
      'after the steps before it',
      at('0s..1s', 'wait(400) fade("#a", 50¦0)', FADE),
      '(argument) ms: milliseconds, 0 to 600 in this event',
    ],
    [
      'a time with a unit',
      at('1s..3s', 'selectElement("#a") animate({ opacity: 1 }, 50¦0ms)'),
      '(argument) animationDuration: milliseconds, 0 to 2000 in this event',
    ],
    [
      'in a tween, which counts in seconds',
      at('0s..2s', 'selectElement("#a") tween(null, { opacity: 1, duration: ¦1 })'),
      'seconds, 0 to 2 in this event',
    ],
    [
      'without an end there is no room to speak of',
      at('0s..', 'fade("#a", 50¦0)', FADE),
      '(argument) ms: milliseconds, 0 or more\n',
    ],
    ['a parameter', FADE.replace('ms)', 'm¦s)'), 'As a number: milliseconds, 0 or more.'],
    ['an id', at('0s..1s', 'selectElement("#¦a")'), '#a: <div>'],
    ['a class', at('0s..1s', 'selectElement(".ca¦rd")'), '.card: <div> × 2, <p>'],
  ])('%s', async (_what, marked, shown) => {
    expect(await hover(marked)).toContain(shown);
  });

  test('a number without a meaning keeps the hover of its operation', async () => {
    expect(await hover(at('0s..1s', 'log(5¦0)'))).toContain('log');
  });
});

describe('completion', () => {
  async function completions(marked: string): Promise<string[]> {
    const { document, position, textDocument } = await open(marked);
    const list = await lsp.CompletionProvider?.getCompletion(document, { textDocument, position });
    const sorted = (item: CompletionItem) => item.sortText ?? item.label;
    return [...(list?.items ?? [])]
      .sort((a, b) => sorted(a).localeCompare(sorted(b)))
      .map(({ label }) => label);
  }

  test.each([
    ['in a step', at('0s..1s', 'selectElement("#¦") getFormData()')],
    ['in with', at('0s..1s', 'with "#¦" { getFormData() }')],
    [
      'in a call',
      at('0s..1s', 'read("#¦")', 'action read(sel) [ selectElement(sel) getFormData() ]'),
    ],
  ])('the elements that fit go first: %s', async (_where, marked) => {
    expect(await completions(marked)).toEqual(['signup', 'a', 'c', 'p', 'stage']);
  });

  test('so do their classes', async () => {
    expect(await completions(at('0s..1s', 'selectElement(".¦") getFormData()'))).toEqual([
      'box',
      'card',
    ]);
  });

  test('nothing is asked: in the order of the alphabet', async () => {
    const marked = at('0s..1s', 'selectElement("#¦") addClass("box")');
    expect(await completions(marked)).toEqual(['a', 'c', 'p', 'signup', 'stage']);
  });

  test.each([
    ['rules', 'validateForm({ ¦ })', ['email', 'text']],
    ['the rules that are not there yet', 'validateForm({ email: {}, ¦ })', ['text']],
    ['form data', 'getFormData() log($operationdata.formData.¦)', ['email', 'text']],
  ])('the fields of the form: %s', async (_where, step, fields) => {
    expect(await completions(at('0s..1s', `selectElement("#signup") ${step}`))).toEqual(fields);
  });
});

describe('quick fixes', () => {
  /** Each fix of the findings with `code`, and the program after it */
  async function fixes(source: string, code: string, found?: (program: Program) => Diagnostic[]) {
    const { document, textDocument } = await open(source);
    const all = found?.(document.parseResult.value as Program) ?? document.diagnostics ?? [];
    const diagnostics = all.filter(each => (each.data?.code ?? each.code) === code);
    expect(diagnostics).not.toEqual([]);
    const actions = await lsp.CodeActionProvider?.getCodeActions(document, {
      textDocument,
      range: diagnostics[0].range,
      context: { diagnostics },
    });
    const text = document.textDocument;
    return ((actions ?? []) as CodeAction[])
      .filter(({ diagnostics: of }) => of !== undefined)
      .map(({ title, edit }) => {
        const [{ range, newText }] = edit?.changes?.[textDocument.uri] ?? [];
        const all = text.getText();
        const line = `${all.slice(0, text.offsetAt(range.start))}${newText}${all.slice(text.offsetAt(range.end))}`;
        return [title, /at .*/.exec(line)?.[0]];
      });
  }
  const ANIMATE = 'selectElement("#a") animate({ opacity: 1 }, 1500)';
  const TWEEN = (duration: string) =>
    `selectElement("#a") tween(null, { opacity: 1, duration: ${duration} })`;

  test.each([
    [
      'a number',
      at('1s..2s', ANIMATE),
      [
        ['Change to 1000', `at 1s..2s [ ${ANIMATE.replace('1500', '1000')} ] [ ] }`],
        ['Make the event 1.5s long', `at 1s..2.5s [ ${ANIMATE} ] [ ] }`],
      ],
    ],
    [
      'a time, and a length with `for`',
      at('1s for 1s', ANIMATE.replace('1500', '1500ms')),
      [
        ['Change to 1000ms', `at 1s for 1s [ ${ANIMATE.replace('1500', '1000ms')} ] [ ] }`],
        [
          'Make the event 1.5s long',
          `at 1s for 1.5s [ ${ANIMATE.replace('1500', '1500ms')} ] [ ] }`,
        ],
      ],
    ],
    [
      'the event gets room for the steps after it too',
      at('0s..1s', `${ANIMATE} wait(500)`),
      [
        ['Change to 1000', `at 0s..1s [ ${ANIMATE.replace('1500', '1000')} wait(500) ] [ ] }`],
        ['Make the event 2s long', `at 0s..2s [ ${ANIMATE} wait(500) ] [ ] }`],
      ],
    ],
    [
      'no room is left: only a longer event',
      at('0s..1s', `wait(1000) ${ANIMATE}`),
      [['Make the event 2.5s long', `at 0s..2.5s [ wait(1000) ${ANIMATE} ] [ ] }`]],
    ],
    [
      'milliseconds in a tween',
      at('0s..1s', TWEEN('500')),
      [
        ['Change to 500ms', `at 0s..1s [ ${TWEEN('500ms')} ] [ ] }`],
        ['Change to 1', `at 0s..1s [ ${TWEEN('1')} ] [ ] }`],
        ['Make the event 500s long', `at 0s..500s [ ${TWEEN('500')} ] [ ] }`],
      ],
    ],
  ])('a step that is longer than its event: %s', async (_what, source, expected) => {
    expect(await fixes(source, 'longer-than-event')).toEqual(expected);
  });

  test('a number outside its limits', async () => {
    const wrong = 'selectElement("#a") animate({ opacity: 1 }, -5)';
    expect(await fixes(at('0s..1s', wrong), 'parameter_type')).toEqual([
      ["Change to '0'", `at 0s..1s [ ${wrong.replace('-5', '0')} ] [ ] }`],
    ]);
  });

  test.each([
    ['setStyle({ colr: "red" })', 'css-unknown-property', 'color', 'setStyle({ color: "red" })'],
    ['setStyle({ fontSize: 12 })', 'css-invalid-value', '"12px"', 'setStyle({ fontSize: "12px" })'],
  ])('the CSS of %s', async (step, code, text, after) => {
    const found = (program: Program) =>
      findingsToParams(
        '',
        checkProgramStyles(
          program,
          cssNames('', () => undefined)
        ),
        file => file
      ).files.flatMap(({ diagnostics }) => diagnostics);
    const steps = `selectElement("#a") ${step}`;
    expect(await fixes(at('0s..1s', steps), code, found)).toEqual([
      [`Change to ${text}`, `at 0s..1s [ selectElement("#a") ${after} ] [ ] }`],
    ]);
  });
});
