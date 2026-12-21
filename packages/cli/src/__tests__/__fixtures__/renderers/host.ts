/**
 * The host module of the renderers fixture (spec 060 phase 3, FR-014 / FR-016): a 2D
 * renderer that counts its setups on the window it runs in.
 */
import type { IRendererContext } from 'eligius';

const counters = globalThis as unknown as Record<string, number | undefined>;

/** A 2D renderer that counts its setups on the window it runs in. */
class Dots {
  contextType = '2d' as const;
  setup(_context: IRendererContext): void {
    counters.__dotsSetup = (counters.__dotsSetup ?? 0) + 1;
  }
  render(): void {}
  dispose(): void {}
}

export const renderers = { Dots };
