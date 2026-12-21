/**
 * The host module of the canvas-globe example: `Globe`, a canvas 2D renderer. It draws a disc and
 * one meridian turned by the `rotation` parameter (degrees, animated by the timeline), and
 * projects pinned-label anchors: a world point `[x, y, z]` on the unit sphere, or the named
 * anchor "ISS", a fixed point above the globe.
 *
 * The shader arrives as text in `context.options.fragmentShader` (the `template:` placeholder the
 * compiler wrote is resolved by the engine). A 2D renderer has no use for GLSL; a WebGL renderer
 * would compile it in `setup`.
 */
import type {
  IFrameInfo,
  IProjectedPoint,
  IRendererContext,
  TParameterValue,
  TProjectionAnchor,
} from 'eligius';

const DEGREES = Math.PI / 180;

/** A canvas 2D globe with one parameter, `rotation`, and a projection for pinned labels. */
class Globe {
  contextType = '2d' as const;
  parameterNames = ['rotation'];

  private context: CanvasRenderingContext2D | null = null;
  private canvas: HTMLCanvasElement | null = null;
  private rotation = 0;
  /** The shader's first line, kept to show that the template reached the renderer. */
  shaderHeader = '';

  setup(context: IRendererContext): void {
    this.context = context.context as CanvasRenderingContext2D | null;
    this.canvas = context.canvas;
    const shader = context.options.fragmentShader;
    this.shaderHeader = typeof shader === 'string' ? shader.split(/\r?\n/)[0] : '';
  }

  render(_frame: IFrameInfo): void {
    const ctx = this.context;
    const canvas = this.canvas;
    // Under jsdom the context is a stand-in: draw only when the 2D drawing API is there
    if (!ctx || !canvas || typeof ctx.arc !== 'function') return;
    const { cx, cy, radius } = this.circle(canvas.width, canvas.height);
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

  setParameter(name: string, value: TParameterValue): void {
    if (name === 'rotation' && typeof value === 'number') this.rotation = value;
  }

  project(anchor: TProjectionAnchor, out: IProjectedPoint): boolean {
    const canvas = this.canvas;
    const width = canvas ? canvas.clientWidth : 0;
    const height = canvas ? canvas.clientHeight : 0;
    const cx = width / 2;
    const cy = height / 2;
    const radius = Math.min(width, height) * 0.4;
    if (typeof anchor === 'string') {
      if (anchor !== 'ISS') return false;
      out.x = cx;
      out.y = cy - radius * 1.2;
      out.visible = true;
      return true;
    }
    if (anchor.length !== 3) return false;
    // Turn the point about the vertical axis, then drop the depth
    const angle = this.rotation * DEGREES;
    const x = anchor[0] * Math.cos(angle) + anchor[2] * Math.sin(angle);
    out.x = cx + x * radius;
    out.y = cy - anchor[1] * radius;
    out.visible = true;
    return true;
  }

  private circle(width: number, height: number): { cx: number; cy: number; radius: number } {
    return { cx: width / 2, cy: height / 2, radius: Math.min(width, height) * 0.4 };
  }
}

export const renderers = { Globe };
