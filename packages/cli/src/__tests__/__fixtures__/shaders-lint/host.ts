/**
 * The host module of the shaders-lint fixture (spec 060 phase 4, SC-011): a 2D renderer that
 * draws nothing; the fixture is about the `template:` lint.
 */
import type { IRendererContext } from 'eligius';

/** A 2D renderer with only the required methods. */
class Globe {
  contextType = '2d' as const;

  setup(_context: IRendererContext): void {}

  render(): void {}

  dispose(): void {}
}

export const renderers = { Globe };
