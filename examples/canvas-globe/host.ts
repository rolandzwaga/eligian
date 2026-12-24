/**
 * The host module: `Globe`, a WebGL renderer. It draws one rectangle, and globe.frag does the rest.
 *
 * The timeline writes its three parameters, in degrees: `rotation`, `hare` and `tortoise`.
 * `project` tells where a place is on the page, for the labels that are pinned to it.
 */
import type {
  IProjectedPoint,
  IRendererContext,
  TParameterValue,
  TProjectionAnchor,
} from 'eligius';
import { PlayButton, Scrubber } from '../controls/controls';
import { drawWorld } from './world';

const DEGREES = Math.PI / 180;
/** The north pole leans towards you */
const TILT = 24 * DEGREES;

/** Where the race passes: degrees east from London, and north */
const PLACES: Record<string, readonly [number, number]> = {
  London: [0, 51.5],
  Cairo: [31, 30],
  Delhi: [77, 28.6],
  Tokyo: [140, 35.7],
  'San Francisco': [238, 37.8],
  'New York': [286, 40.7],
};
const PATH = [...Object.values(PLACES), [360, 51.5] as const];

/** How far north the race is at so many degrees east */
function north(east: number): number {
  const next = Math.max(1, PATH.findIndex(([x]) => x >= east));
  const [[x0, y0], [x1, y1]] = [PATH[next - 1], PATH[next]];
  const t = (east - x0) / (x1 - x0);
  return y0 + (y1 - y0) * (1 - Math.cos(t * Math.PI)) / 2;
}

/** A place on the globe as x, y and z; the globe itself reaches to 1 */
function pointAt(east: number, up: number): [number, number, number] {
  const [a, b] = [east * DEGREES, up * DEGREES];
  return [Math.sin(a) * Math.cos(b), Math.sin(b), Math.cos(a) * Math.cos(b)];
}

const VERTEX = 'attribute vec2 corner; void main() { gl_Position = vec4(corner, 0.0, 1.0); }';

class Globe {
  contextType = 'webgl' as const;
  parameterNames = ['rotation', 'hare', 'tortoise'];

  private values: Record<string, number> = { rotation: 0, hare: 0, tortoise: 0 };
  private canvas!: HTMLCanvasElement;
  private gl: WebGLRenderingContext | null = null;
  private program: WebGLProgram | null = null;

  setup({ context, canvas, options }: IRendererContext): void {
    this.canvas = canvas;
    const gl = context as WebGLRenderingContext;
    const program = gl.createProgram();
    for (const [type, source] of [
      [gl.VERTEX_SHADER, VERTEX],
      [gl.FRAGMENT_SHADER, String(options.fragmentShader)],
    ] as const) {
      const shader = gl.createShader(type) as WebGLShader;
      gl.shaderSource(shader, source);
      gl.compileShader(shader);
      gl.attachShader(program, shader);
    }
    gl.linkProgram(program);
    if (!gl.getProgramParameter(program, gl.LINK_STATUS)) {
      throw new Error(`globe.frag: ${gl.getProgramInfoLog(program)}`);
    }
    gl.useProgram(program);

    gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer());
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 1, -1, -1, 1, 1, 1]), gl.STATIC_DRAW);
    gl.enableVertexAttribArray(0);
    gl.vertexAttribPointer(gl.getAttribLocation(program, 'corner'), 2, gl.FLOAT, false, 0, 0);

    const path = Array.from({ length: 121 }, (_, i) => [i * 3, north(i * 3)] as const);
    gl.bindTexture(gl.TEXTURE_2D, gl.createTexture());
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, drawWorld(path));
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    [this.gl, this.program] = [gl, program];
  }

  setParameter(name: string, value: TParameterValue): void {
    this.values[name] = Number(value);
  }

  render(): void {
    const { gl, program, canvas } = this;
    if (!gl || !program) return;
    const { x, y, radius } = this.disc(canvas.width, canvas.height);
    const uniform = (name: string) => gl.getUniformLocation(program, name);
    gl.viewport(0, 0, canvas.width, canvas.height);
    gl.uniform2f(uniform('centre'), x, canvas.height - y);
    gl.uniform1f(uniform('radius'), radius);
    gl.uniform2f(uniform('turn'), this.values.rotation * DEGREES, TILT);
    gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
  }

  project(anchor: TProjectionAnchor, out: IProjectedPoint): boolean {
    let point = anchor as readonly number[];
    if (typeof anchor === 'string') {
      const runner = this.values[anchor];
      const place = runner === undefined ? PLACES[anchor] : ([runner, north(runner)] as const);
      if (!place) return false;
      point = pointAt(...place);
    }
    // The same turns as in globe.frag, the other way round
    const turn = this.values.rotation * DEGREES;
    const x = point[0] * Math.cos(turn) - point[2] * Math.sin(turn);
    const z = point[0] * Math.sin(turn) + point[2] * Math.cos(turn);
    const disc = this.disc(this.canvas.clientWidth, this.canvas.clientHeight);
    out.x = disc.x + x * disc.radius;
    out.y = disc.y - (point[1] * Math.cos(TILT) - z * Math.sin(TILT)) * disc.radius;
    // A place on the far side is hidden
    out.visible = point[1] * Math.sin(TILT) + z * Math.cos(TILT) > 0;
    return true;
  }

  dispose(): void {
    this.gl = null;
  }

  private disc(width: number, height: number) {
    return { x: width / 2, y: height * 0.54, radius: Math.min(width * 0.44, height * 0.4) };
  }
}

export const renderers = { Globe };
export const controllers = { PlayButton, Scrubber };
