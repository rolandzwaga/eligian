import type { EligianMap } from '@eligian/language';
import { describe, expect, it } from 'vitest';
import { buildSourceIndex } from '../dev/source-index.js';

const MAP: EligianMap = {
  version: 1,
  source: '/p/main.eligian',
  actions: {
    a: {
      name: 'show',
      kind: 'timeline',
      location: { line: 3, column: 5, length: 20 },
      start: [
        { systemName: 'selectElement', location: { line: 3, column: 9 } },
        { systemName: 'addClass', location: { line: 7, column: 1, file: '/p/lib.eligian' } },
        { systemName: 'clearOperationData' },
      ],
      end: [],
    },
  },
  marks: [{ name: 'intro', timelineUri: 't', position: 5, location: { line: 9, column: 3 } }],
};

describe('source index for Eligius DevTools (spec 062)', () => {
  it('has a place per operation, each file once, and the marks', () => {
    expect(buildSourceIndex(MAP)).toEqual({
      version: 1,
      files: ['/p/main.eligian', '/p/lib.eligian'],
      actions: { a: { at: [0, 3, 5], start: [[0, 3, 9], [1, 7, 1], null], end: [] } },
      marks: [{ name: 'intro', timeline: 't', position: 5, at: [0, 9, 3] }],
    });
  });

  it('has no places when the map does not say which file it is about', () => {
    const { files, actions, marks } = buildSourceIndex({ ...MAP, source: undefined });

    expect(files).toEqual(['/p/lib.eligian']);
    expect(actions.a.at).toBeNull();
    expect(marks[0].at).toBeNull();
  });
});
