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

/** The WebGL constants that the stand-in's answers depend on, with their real values. */
const GL = {
  ACTIVE_ATTRIBUTES: 0x8b89,
  ACTIVE_UNIFORMS: 0x8b86,
  ACTIVE_UNIFORM_BLOCKS: 0x8a36,
  ALIASED_LINE_WIDTH_RANGE: 0x846e,
  ALIASED_POINT_SIZE_RANGE: 0x846d,
  ATTACHED_SHADERS: 0x8b85,
  FRAMEBUFFER_COMPLETE: 0x8cd5,
  MAX_3D_TEXTURE_SIZE: 0x8073,
  MAX_ARRAY_TEXTURE_LAYERS: 0x88ff,
  MAX_COLOR_ATTACHMENTS: 0x8cdf,
  MAX_COMBINED_TEXTURE_IMAGE_UNITS: 0x8b4d,
  MAX_CUBE_MAP_TEXTURE_SIZE: 0x851c,
  MAX_DRAW_BUFFERS: 0x8824,
  MAX_FRAGMENT_UNIFORM_VECTORS: 0x8dfd,
  MAX_RENDERBUFFER_SIZE: 0x84e8,
  MAX_SAMPLES: 0x8d57,
  MAX_TEXTURE_IMAGE_UNITS: 0x8872,
  MAX_TEXTURE_SIZE: 0x0d33,
  MAX_UNIFORM_BLOCK_SIZE: 0x8a30,
  MAX_UNIFORM_BUFFER_BINDINGS: 0x8a2f,
  MAX_VARYING_VECTORS: 0x8dfc,
  MAX_VERTEX_ATTRIBS: 0x8869,
  MAX_VERTEX_TEXTURE_IMAGE_UNITS: 0x8b4c,
  MAX_VERTEX_UNIFORM_VECTORS: 0x8dfb,
  MAX_VIEWPORT_DIMS: 0x0d3a,
  RENDERER: 0x1f01,
  SCISSOR_BOX: 0x0c10,
  SHADING_LANGUAGE_VERSION: 0x8b8c,
  TRANSFORM_FEEDBACK_VARYINGS: 0x8c83,
  VENDOR: 0x1f00,
  VERSION: 0x1f02,
  VIEWPORT: 0x0ba2,
} as const;

/** What `getParameter` answers when it is a number: the limits of an ordinary computer. */
const LIMITS = new Map<number, number>([
  [GL.MAX_3D_TEXTURE_SIZE, 2048],
  [GL.MAX_ARRAY_TEXTURE_LAYERS, 2048],
  [GL.MAX_COLOR_ATTACHMENTS, 8],
  [GL.MAX_COMBINED_TEXTURE_IMAGE_UNITS, 32],
  [GL.MAX_CUBE_MAP_TEXTURE_SIZE, 16384],
  [GL.MAX_DRAW_BUFFERS, 8],
  [GL.MAX_FRAGMENT_UNIFORM_VECTORS, 1024],
  [GL.MAX_RENDERBUFFER_SIZE, 16384],
  [GL.MAX_SAMPLES, 4],
  [GL.MAX_TEXTURE_IMAGE_UNITS, 16],
  [GL.MAX_TEXTURE_SIZE, 16384],
  [GL.MAX_UNIFORM_BLOCK_SIZE, 65536],
  [GL.MAX_UNIFORM_BUFFER_BINDINGS, 24],
  [GL.MAX_VARYING_VECTORS, 30],
  [GL.MAX_VERTEX_ATTRIBS, 16],
  [GL.MAX_VERTEX_TEXTURE_IMAGE_UNITS, 16],
  [GL.MAX_VERTEX_UNIFORM_VECTORS, 1024],
]);

/** What a program has none of: no shader is read, so nothing in it is known. */
const PROGRAM_COUNTS: ReadonlySet<number> = new Set([
  GL.ACTIVE_ATTRIBUTES,
  GL.ACTIVE_UNIFORMS,
  GL.ACTIVE_UNIFORM_BLOCKS,
  GL.ATTACHED_SHADERS,
  GL.TRANSFORM_FEEDBACK_VARYINGS,
]);

/** The extensions that nearly every WebGL2 context has and that add no methods. */
const WEBGL2_EXTENSIONS = [
  'EXT_color_buffer_float',
  'EXT_color_buffer_half_float',
  'OES_texture_float_linear',
];

/**
 * A WebGL context that draws nothing. It answers the questions a library asks before it draws
 * (three.js reads the version, the limits, the shader precision and the inputs of a program);
 * every other method does nothing.
 */
function createWebGLContext(canvas: HTMLCanvasElement, type: 'webgl' | 'webgl2'): object {
  const noop = () => undefined;
  const object = () => ({});
  let lost = false;
  const extensions = new Map<string, object>([
    [
      'WEBGL_lose_context',
      {
        loseContext: () => {
          lost = true;
        },
        restoreContext: () => {
          lost = false;
        },
      },
    ],
  ]);
  if (type === 'webgl2') for (const name of WEBGL2_EXTENSIONS) extensions.set(name, {});

  const getParameter = (name: number): unknown => {
    switch (name) {
      case GL.VERSION:
        return type === 'webgl2' ? 'WebGL 2.0' : 'WebGL 1.0';
      case GL.SHADING_LANGUAGE_VERSION:
        return type === 'webgl2' ? 'WebGL GLSL ES 3.00' : 'WebGL GLSL ES 1.0';
      case GL.VENDOR:
      case GL.RENDERER:
        return 'eligian smoke';
      case GL.VIEWPORT:
      case GL.SCISSOR_BOX:
        return new Int32Array([0, 0, canvas.width, canvas.height]);
      case GL.MAX_VIEWPORT_DIMS:
        return new Int32Array([16384, 16384]);
      case GL.ALIASED_LINE_WIDTH_RANGE:
        return new Float32Array([1, 1]);
      case GL.ALIASED_POINT_SIZE_RANGE:
        return new Float32Array([1, 1024]);
      default:
        // Bindings and other state are not kept: nothing is bound
        return LIMITS.get(name) ?? null;
    }
  };

  const target: Record<string, unknown> = {
    ...GL,
    canvas,
    isContextLost: () => lost,
    getExtension: (name: string) => extensions.get(name) ?? null,
    getSupportedExtensions: () => [...extensions.keys()],
    getContextAttributes: () => ({
      alpha: true,
      antialias: true,
      depth: true,
      premultipliedAlpha: true,
      preserveDrawingBuffer: false,
      stencil: false,
    }),
    getParameter,
    getShaderPrecisionFormat: () => ({ rangeMin: 127, rangeMax: 127, precision: 23 }),
    checkFramebufferStatus: () => GL.FRAMEBUFFER_COMPLETE,
    // Every shader compiles and every program links
    getShaderParameter: () => true,
    getProgramParameter: (_program: unknown, name: number) => (PROGRAM_COUNTS.has(name) ? 0 : true),
    getShaderInfoLog: () => '',
    getProgramInfoLog: () => '',
    getUniformLocation: object,
    getAttribLocation: () => 0,
    getError: () => 0,
  };
  // Every other constant is a number of its own, so one can be told from the other
  let nextConstant = 0x10000;
  return new Proxy(target, {
    get(known, property) {
      if (property === 'drawingBufferWidth') return canvas.width;
      if (property === 'drawingBufferHeight') return canvas.height;
      if (typeof property === 'symbol' || property in known) {
        return (known as Record<PropertyKey, unknown>)[property];
      }
      // A real context has no `then`: answering one would make the fake a thenable
      if (property === 'then') return undefined;
      if (/^[A-Z][A-Z\d_]*$/.test(property)) {
        known[property] = nextConstant++;
        return known[property];
      }
      // createBuffer, createTexture, createProgram, ...: a renderer keeps what it gets
      return /^create[A-Z]/.test(property) ? object : noop;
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
      context = type === '2d' ? create2DContext(this) : createWebGLContext(this, type);
      perCanvas.set(type, context);
    }
    return context;
  } as unknown as HTMLCanvasElement['getContext'];
}
