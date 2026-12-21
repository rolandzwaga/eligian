/**
 * The host module of the renderers-smoke fixture (spec 060 phase 3, FR-015 / SC-013): a 2D
 * renderer that takes the `spin` parameter, projects every anchor to the canvas origin and
 * writes how many of its instances are set up into `#setup-count`.
 */
import type {
  IProjectedPoint,
  IRendererContext,
  TParameterValue,
  TProjectionAnchor,
} from 'eligius';

/** Set-up instances, across the module (a second setup without a dispose shows as 2). */
let live = 0;

/** Writes `live` into `#setup-count` of the canvas' own document (jsdom has no global one). */
function report(canvas: HTMLCanvasElement): void {
  const counter = canvas.ownerDocument.getElementById('setup-count');
  if (counter) counter.textContent = String(live);
}

/** A 2D renderer with one parameter and a projection, for the pinned label. */
class Dots {
  contextType = '2d' as const;
  parameterNames = ['spin'];
  private context?: IRendererContext;

  setup(context: IRendererContext): void {
    this.context = context;
    live += 1;
    report(context.canvas);
  }

  dispose(): void {
    live -= 1;
    if (this.context) report(this.context.canvas);
  }

  render(): void {}

  setParameter(_name: string, _value: TParameterValue): void {}

  // Under jsdom the canvas is 0 x 0, so the projection does not depend on its size
  project(_anchor: TProjectionAnchor, out: IProjectedPoint): boolean {
    out.x = 0;
    out.y = 0;
    out.visible = true;
    return true;
  }
}

export const renderers = { Dots };
