/**
 * Spec 060 phase 4 (FR-027; SC-023 content part, SC-014 example case): `examples/canvas-globe/`,
 * the phase exit's example. The source carries the success criterion's content (one shader
 * import, the CanvasController in the `init` block, labels pinned to a point and to names, an `animateParameter`),
 * and the compile turns `@globeFrag` in the renderer options into the template reference.
 *
 * The compile runs on a temp copy, so nothing is written into the repository.
 */
import * as fs from 'node:fs';
import * as os from 'node:os';
import * as path from 'node:path';
import { fileURLToPath } from 'node:url';
import { afterAll, describe, expect, it } from 'vitest';
import { compileFile } from '../compile-file.js';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const EXAMPLE = path.resolve(HERE, '..', '..', '..', '..', 'examples', 'canvas-globe');

const tempDirs: string[] = [];

afterAll(() => {
  for (const dir of tempDirs) fs.rmSync(dir, { recursive: true, force: true });
});

/** The number of occurrences of `needle` in `text`. */
const count = (text: string, needle: string): number => text.split(needle).length - 1;

interface Operation {
  readonly systemName: string;
  readonly operationData?: Record<string, unknown>;
}

describe('examples/canvas-globe', () => {
  it('has the success-criterion content', () => {
    const text = fs.readFileSync(path.join(EXAMPLE, 'main.eligian'), 'utf8');

    expect(count(text, 'import globeFrag from')).toBe(1);
    expect(count(text, 'addController("PinnedLabelController", "globe", [')).toBe(1);
    expect(count(text, 'addController("PinnedLabelController", "globe", "hare"')).toBe(1);
    expect(count(text, 'animateParameter')).toBeGreaterThanOrEqual(1);

    // The CanvasController lies inside the init block: after `init [`, before the `]` closing it
    const initStart = text.indexOf('init [');
    expect(initStart).toBeGreaterThanOrEqual(0);
    let depth = 0;
    let initEnd = -1;
    for (let i = initStart + 'init '.length; i < text.length; i++) {
      if (text[i] === '[') depth++;
      else if (text[i] === ']') {
        depth--;
        if (depth === 0) {
          initEnd = i;
          break;
        }
      }
    }
    expect(initEnd).toBeGreaterThan(initStart);
    const canvas = text.indexOf('addController("CanvasController"');
    expect(canvas).toBeGreaterThan(initStart);
    expect(canvas).toBeLessThan(initEnd);
  });

  it('compiles rendererOptions to the template', async () => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'eligian-canvas-globe-'));
    tempDirs.push(dir);
    // Its play button and slider are in ../controls
    for (const folder of ['canvas-globe', 'controls']) {
      fs.cpSync(path.join(EXAMPLE, '..', folder), path.join(dir, folder), { recursive: true });
    }

    const result = await compileFile(path.join(dir, 'canvas-globe', 'main.eligian'));

    const initActions = (result.config as unknown as { initActions?: unknown[] }).initActions;
    expect(initActions).toHaveLength(1);
    const operations = (initActions![0] as { startOperations: Operation[] }).startOperations;
    // `addController("CanvasController", …)` compiles to getControllerInstance (the systemName)
    // followed by addControllerToElement (the parameters)
    const lookup = operations.findIndex(
      op =>
        op.systemName === 'getControllerInstance' &&
        op.operationData?.systemName === 'CanvasController'
    );
    expect(lookup).toBeGreaterThanOrEqual(0);
    const add = operations[lookup + 1]!;
    expect(add.systemName).toBe('addControllerToElement');
    expect(
      (add.operationData?.rendererOptions as Record<string, unknown> | undefined)?.fragmentShader
    ).toBe('template:shader/globe.frag');
    expect(Object.keys(result.templates ?? {})).toContain('shader/globe.frag');
  });
});
