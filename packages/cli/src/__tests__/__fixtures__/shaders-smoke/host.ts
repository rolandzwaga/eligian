/**
 * The host module of the shaders-smoke fixture (spec 060 phase 4, SC-012 / SC-013): a 2D
 * renderer that reads its `frag` shader option, writes the shader's first line into
 * `#shader-line`, exposes the whole text as `window.__dotsFrag`, counts its `spin` calls in
 * `globalThis.__eligianSpinCalls` (not the DOM, not the DOM: a count depends on the play path, so a layout element
 * would fail `smoke --determinism`) and projects every anchor to the canvas origin.
 */
import type {
  IProjectedPoint,
  IRendererContext,
  TParameterValue,
  TProjectionAnchor,
} from 'eligius';

/** A 2D renderer with one shader option, one parameter and a projection. */
class Dots {
  contextType = '2d' as const;
  parameterNames = ['spin'];

  setup(context: IRendererContext): void {
    const frag = String(context.options.frag ?? '');
    const line = context.canvas.ownerDocument.getElementById('shader-line');
    if (line) line.textContent = frag.split(/\r?\n/)[0];
    const view = context.canvas.ownerDocument.defaultView as unknown as { __dotsFrag?: string };
    view.__dotsFrag = frag;
  }

  dispose(): void {}

  render(): void {}

  setParameter(name: string, _value: TParameterValue): void {
    if (name !== 'spin') return;
    // Read by smoke-shaders.spec.ts: smoke imports the host in the test's own process
    const counter = globalThis as unknown as { __eligianSpinCalls?: number };
    counter.__eligianSpinCalls = (counter.__eligianSpinCalls ?? 0) + 1;
  }

  // Under jsdom the canvas is 0 x 0, so the projection does not depend on its size
  project(_anchor: TProjectionAnchor, out: IProjectedPoint): boolean {
    out.x = 0;
    out.y = 0;
    out.visible = true;
    return true;
  }
}

export const renderers = { Dots };
