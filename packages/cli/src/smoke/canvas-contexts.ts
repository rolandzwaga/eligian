/**
 * Canvas context stand-ins for the smoke window (spec 060 phase 1, FR-018). jsdom without the
 * optional `canvas` package returns `null` from `getContext` and reports "Not implemented", so a
 * `CanvasController` renderer or lottie-web could not run. The stand-ins draw nothing and write
 * nothing: a smoke run checks that the presentation's operations run, not what they look like.
 *
 * Shaped after Eligius' test fixture `installFakeContexts` (written from scratch). Declarations
 * only: this module is in `eligian mcp`'s static graph, so it patches nothing until called.
 */

type CanvasContextType = '2d' | 'webgl' | 'webgl2';

/** The `CanvasRenderingContext2D` methods that are plain no-ops returning `undefined`. */
const NOOP_2D_METHODS = [
  'arc',
  'arcTo',
  'beginPath',
  'bezierCurveTo',
  'clearRect',
  'clip',
  'closePath',
  'drawFocusIfNeeded',
  'drawImage',
  'ellipse',
  'fill',
  'fillRect',
  'fillText',
  'lineTo',
  'moveTo',
  'putImageData',
  'quadraticCurveTo',
  'rect',
  'reset',
  'resetTransform',
  'restore',
  'rotate',
  'roundRect',
  'save',
  'scale',
  'scrollPathIntoView',
  'setLineDash',
  'setTransform',
  'stroke',
  'strokeRect',
  'strokeText',
  'transform',
  'translate',
] as const;

function isContextType(type: string): type is CanvasContextType {
  return type === '2d' || type === 'webgl' || type === 'webgl2';
}

/** A zero-filled `ImageData`-shaped object. */
function imageData(width: number, height: number) {
  const w = Math.max(0, Math.floor(Math.abs(width) || 0));
  const h = Math.max(0, Math.floor(Math.abs(height) || 0));
  return { width: w, height: h, data: new Uint8ClampedArray(w * h * 4), colorSpace: 'srgb' };
}

function create2DContext(canvas: HTMLCanvasElement): object {
  const noop = () => undefined;
  const context: Record<string, unknown> = {
    canvas,
    // State fields with the HTML defaults; plain properties, so assignable and readable
    fillStyle: '#000000',
    strokeStyle: '#000000',
    font: '10px sans-serif',
    globalAlpha: 1,
    lineWidth: 1,
    lineCap: 'butt',
    lineJoin: 'miter',
    miterLimit: 10,
    lineDashOffset: 0,
    textAlign: 'start',
    textBaseline: 'alphabetic',
    direction: 'inherit',
    globalCompositeOperation: 'source-over',
    imageSmoothingEnabled: true,
    imageSmoothingQuality: 'low',
    shadowBlur: 0,
    shadowColor: 'rgba(0, 0, 0, 0)',
    shadowOffsetX: 0,
    shadowOffsetY: 0,
    filter: 'none',
  };
  for (const method of NOOP_2D_METHODS) context[method] = noop;
  const gradient = () => ({ addColorStop() {} });
  Object.assign(context, {
    measureText: () => ({
      width: 0,
      actualBoundingBoxLeft: 0,
      actualBoundingBoxRight: 0,
      actualBoundingBoxAscent: 0,
      actualBoundingBoxDescent: 0,
      fontBoundingBoxAscent: 0,
      fontBoundingBoxDescent: 0,
      emHeightAscent: 0,
      emHeightDescent: 0,
      hangingBaseline: 0,
      alphabeticBaseline: 0,
      ideographicBaseline: 0,
    }),
    getImageData: (_sx: number, _sy: number, width: number, height: number) =>
      imageData(width, height),
    createImageData: (widthOrData: number | { width: number; height: number }, height?: number) =>
      typeof widthOrData === 'object'
        ? imageData(widthOrData.width, widthOrData.height)
        : imageData(widthOrData, height ?? 0),
    createLinearGradient: gradient,
    createRadialGradient: gradient,
    createConicGradient: gradient,
    createPattern: () => ({ setTransform() {} }),
    getLineDash: () => [],
    getTransform: () => ({ a: 1, b: 0, c: 0, d: 1, e: 0, f: 0 }),
    isPointInPath: () => false,
    isPointInStroke: () => false,
    isContextLost: () => false,
    getContextAttributes: () => ({}),
  });
  return context;
}

function createWebGLContext(canvas: HTMLCanvasElement): object {
  const noop = () => undefined;
  let lost = false;
  const loseContext = {
    loseContext: () => {
      lost = true;
    },
    restoreContext: () => {
      lost = false;
    },
  };
  const target: Record<string, unknown> = {
    canvas,
    viewport: noop,
    clear: noop,
    drawArrays: noop,
    isContextLost: () => lost,
    getExtension: (name: string) => (name === 'WEBGL_lose_context' ? loseContext : null),
    // What a renderer checks before it draws: every shader compiles and every program links
    createShader: () => ({}),
    createProgram: () => ({}),
    getShaderParameter: () => true,
    getProgramParameter: () => true,
    getShaderInfoLog: () => '',
    getProgramInfoLog: () => '',
    getError: () => 0,
  };
  return new Proxy(target, {
    get(object, property) {
      if (typeof property === 'symbol' || property in object) {
        return (object as Record<PropertyKey, unknown>)[property];
      }
      // A real context has no `then`: answering one would make the fake a thenable
      if (property === 'then') return undefined;
      return noop;
    },
  });
}

/** Replace HTMLCanvasElement.prototype.getContext on `window` with per-(canvas, type) fakes. */
export function installCanvasContexts(window: Window & typeof globalThis): void {
  const contexts = new WeakMap<HTMLCanvasElement, Map<string, object>>();
  window.HTMLCanvasElement.prototype.getContext = function (this: HTMLCanvasElement, type: string) {
    if (!isContextType(type)) return null;
    let perCanvas = contexts.get(this);
    if (!perCanvas) {
      perCanvas = new Map();
      contexts.set(this, perCanvas);
    }
    let context = perCanvas.get(type);
    if (!context) {
      context = type === '2d' ? create2DContext(this) : createWebGLContext(this);
      perCanvas.set(type, context);
    }
    return context;
  } as unknown as HTMLCanvasElement['getContext'];
}
