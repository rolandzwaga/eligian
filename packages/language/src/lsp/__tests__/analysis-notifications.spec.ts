/**
 * What runs after the validation, the language package's part: a parsed program compiled without a
 * parse of its own (tryCompileProgramWithMap), the findings as diagnostics, and the settings.
 */
import { EmptyFileSystem } from 'langium';
import { parseHelper } from 'langium/test';
import { describe, expect, test } from 'vitest';
import type { CheckDiagnostic } from '../../compiler/pipeline/check.js';
import { tryCompileProgramWithMap } from '../../compiler/pipeline.js';
import { createEligianServices } from '../../eligian-module.js';
import type { Program } from '../../generated/ast.js';
import { ValidationSettings } from '../../validators/validation-settings.js';
import { findingsToParams } from '../analysis-notifications.js';

const services = createEligianServices(EmptyFileSystem).Eligian;
const parse = parseHelper<Program>(services);

describe('tryCompileProgramWithMap', () => {
  test('compiles a parsed program, with its map', async () => {
    const document = await parse(`timeline "t" in "#stage" using raf {
  at 0s..1s [ selectElement("#a") ]
}`);
    const compiled = tryCompileProgramWithMap(document.parseResult.value, '/w/main.eligian');
    expect(compiled?.config.timelines[0]?.timelineActions).toHaveLength(1);
    expect(Object.keys(compiled?.map.actions ?? {})).toHaveLength(1);
    expect(compiled?.host).toBeUndefined();
  });

  test('undefined when it does not compile', async () => {
    const library = await parse('library helpers\naction a() [ selectElement("#a") ]');
    expect(tryCompileProgramWithMap(library.parseResult.value, '/w/lib.eligian')).toBeUndefined();
  });
});

describe('findingsToParams', () => {
  const finding = (code: string, file = '/w/main.eligian'): CheckDiagnostic => ({
    file,
    severity: 'warning',
    message: code,
    line: 3,
    column: 1,
    endLine: 3,
    endColumn: 4,
    code,
  });
  const uri = (file: string) => `file://${file}`;

  test('per file, with the source of the check and what is unused faded out', () => {
    const range = { start: { line: 2, character: 0 }, end: { line: 2, character: 3 } };
    const diagnostic = (code: string, source: string, rest = {}) => ({
      range,
      severity: 2,
      source,
      code,
      message: code,
      ...rest,
    });
    expect(
      findingsToParams(
        'file:///w/main.eligian',
        [
          finding('eligius-E140'),
          finding('class-never-removed'),
          finding('a11y-click-target-not-operable'),
          finding('unused-action'),
          finding('css-invalid-value', '/w/s.css'),
        ],
        uri
      )
    ).toEqual({
      programUri: 'file:///w/main.eligian',
      files: [
        {
          uri: 'file:///w/main.eligian',
          diagnostics: [
            diagnostic('eligius-E140', 'Eligius lint'),
            diagnostic('class-never-removed', 'Eligian review'),
            diagnostic('a11y-click-target-not-operable', 'Eligian accessibility'),
            diagnostic('unused-action', 'Eligian', { tags: [1] }),
          ],
        },
        { uri: 'file:///w/s.css', diagnostics: [diagnostic('css-invalid-value', 'Eligian CSS')] },
      ],
    });
  });
});

describe('the settings of the checks', () => {
  test('on unless set to false', () => {
    const settings = new ValidationSettings();
    expect(settings.programChecks).toEqual(['lint', 'review', 'css', 'html', 'a11y']);
    settings.apply({ eligiusLint: false, review: false, accessibility: false });
    expect(settings.programChecks).toEqual(['css', 'html']);
    settings.apply({});
    expect(settings.programChecks).toHaveLength(5);
  });
});
