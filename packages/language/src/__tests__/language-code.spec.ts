import { LANGUAGE_CODE_PATTERN } from '@eligian/shared-utils/language-code';
import { expect, test } from 'vitest';
import localesSchema from '../schemas/locales-schema.json' with { type: 'json' };

test('the locales schema has the same language code pattern as the code', () => {
  expect(Object.keys(localesSchema.patternProperties)).toEqual([LANGUAGE_CODE_PATTERN.source]);
});
