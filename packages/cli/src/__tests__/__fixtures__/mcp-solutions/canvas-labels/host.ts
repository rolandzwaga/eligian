/**
 * The host module of the canvas-labels reference solution (spec 060 phase 5): `Globe`, a canvas
 * 2D renderer. It draws a disc and one meridian turned by the `rotation` parameter (degrees,
 * animated by the timeline), and projects the named anchor "ISS", a fixed point above the globe,
 * for the pinned label. Any other anchor is unknown (`project` returns false).
 *
 * No imports: the eval project installs only `eligian`, so the types the renderer uses are
 * declared here, structurally.
 */

/** The part of the canvas 2D context the globe draws with. */
interface Context2D {
  fillStyle: unknown;
  strokeStyle: unknown;
  clearRect(x: number, y: number, width: number, height: number): void;
  beginPath(): void;
  arc(x: number, y: number, radius: number, start: number, end: number): void;
  ellipse(
    x: number,
    y: number,
    radiusX: number,
    radiusY: number,
    rotation: number,
    start: number,
    end: number
  ): void;
  fill(): void;
  stroke(): void;
}

/** The canvas the CanvasController created inside the host element. */
interface Canvas {
  readonly width: number;
  readonly height: number;
  readonly clientWidth: number;
  readonly clientHeight: number;
}

/** What `setup` receives (the engine's IRendererContext, the fields used here). */
interface RendererContext {
  readonly canvas: Canvas;
  readonly context: unknown;
}

/** A projected anchor: CSS pixels from the canvas' top-left corner. */
interface ProjectedPoint {
  x: number;
  y: number;
  visible: boolean;
}

type ParameterValue = number | readonly number[] | string | boolean;
type ProjectionAnchor = readonly number[] | string;

const DEGREES = Math.PI / 180;

/** A canvas 2D globe with one parameter, `rotation`, and a projection for pinned labels. */
class Globe {
  contextType = '2d' as const;
  parameterNames = ['rotation'];

  private context: Context2D | null = null;
  private canvas: Canvas | null = null;
  private rotation = 0;

  setup(context: RendererContext): void {
    this.context = context.context as Context2D | null;
    this.canvas = context.canvas;
  }

  render(_frame: unknown): void {
    const ctx = this.context;
    const canvas = this.canvas;
    // Under jsdom the context is a stand-in: draw only when the 2D drawing API is there
    if (!ctx || !canvas || typeof ctx.arc !== 'function') return;
    const cx = canvas.width / 2;
    const cy = canvas.height / 2;
    const radius = Math.min(canvas.width, canvas.height) * 0.4;
    ctx.clearRect(0, 0, canvas.width, canvas.height);
    ctx.fillStyle = '#1d4e89';
    ctx.beginPath();
    ctx.arc(cx, cy, radius, 0, Math.PI * 2);
    ctx.fill();
    // The meridian: an ellipse whose width follows the rotation
    ctx.strokeStyle = '#9fc5f8';
    ctx.beginPath();
    ctx.ellipse(
      cx,
      cy,
      Math.abs(Math.cos(this.rotation * DEGREES)) * radius,
      radius,
      0,
      0,
      Math.PI * 2
    );
    ctx.stroke();
  }

  dispose(): void {
    this.context = null;
    this.canvas = null;
  }

  setParameter(name: string, value: ParameterValue): void {
    if (name === 'rotation' && typeof value === 'number') this.rotation = value;
  }

  /** The named anchor "ISS" sits above the globe; the size is the CSS size (0 under jsdom). */
  project(anchor: ProjectionAnchor, out: ProjectedPoint): boolean {
    if (anchor !== 'ISS') return false;
    const canvas = this.canvas;
    const width = canvas ? canvas.clientWidth : 0;
    const height = canvas ? canvas.clientHeight : 0;
    out.x = width / 2;
    out.y = height / 2 - Math.min(width, height) * 0.4 * 1.2;
    out.visible = true;
    return true;
  }
}

export const renderers = { Globe };
