import { afterEach, beforeAll, describe, expect, it, vi } from 'vitest';
import { installCanvasContexts } from '../smoke/canvas-contexts.js';
import { jsdomMessages, smokeWindow } from '../smoke/dom-environment.js';

/**
 * The canvas context stand-ins of the smoke window (spec 060 phase 1, FR-018, SC-008b). Tested on
 * a fresh jsdom window of their own; the shared smoke window gets them in `smokeWindow()`, tested
 * at the end together with the foreign AbortSignal shim (C-2).
 */

type AnyContext = Record<string, any>;

let window: Window & typeof globalThis;

beforeAll(async () => {
  const { JSDOM } = await import('jsdom');
  window = new JSDOM('<!DOCTYPE html><body></body>', { pretendToBeVisual: true })
    .window as unknown as Window & typeof globalThis;
  installCanvasContexts(window);
});

afterEach(() => {
  vi.restoreAllMocks();
});

function canvas(): HTMLCanvasElement {
  return window.document.createElement('canvas');
}

function context(element: HTMLCanvasElement, type: string): AnyContext {
  return element.getContext(type) as unknown as AnyContext;
}

function exercise2d(): void {
  const ctx = context(canvas(), '2d');
  ctx.measureText('x');
  ctx.getImageData(0, 0, 1, 1);
  ctx.fillStyle = '#123456';
  ctx.fillRect(0, 0, 1, 1);
  ctx.drawImage(canvas(), 0, 0);
  ctx.setTransform(1, 0, 0, 1, 0, 0);
  ctx.createLinearGradient(0, 0, 1, 1).addColorStop(0, '#fff');
  ctx.getLineDash();
}

function exerciseWebGL(type: string): void {
  const element = canvas();
  const gl = context(element, type);
  gl.isContextLost();
  const lose = gl.getExtension('WEBGL_lose_context');
  lose.loseContext();
  lose.restoreContext();
  gl.getExtension('OES_texture_float');
  gl.createBuffer();
  gl.viewport(0, 0, 1, 1);
  gl.clear(0);
  gl.drawArrays(0, 0, 3);
  element.getContext('bitmaprenderer');
}

describe('canvas context stand-ins', () => {
  it('one fake per (canvas, type)', () => {
    for (const type of ['2d', 'webgl', 'webgl2']) {
      const element = canvas();
      const first = context(element, type);
      expect(first).not.toBeNull();
      expect(first.canvas).toBe(element);
      expect(context(element, type)).toBe(first);
      const other = context(canvas(), type);
      expect(other).not.toBeNull();
      expect(other).not.toBe(first);
    }
  });

  it('other types: null', () => {
    expect(canvas().getContext('bitmaprenderer')).toBeNull();
  });

  it('2d members', () => {
    const ctx = context(canvas(), '2d');
    expect(ctx.measureText('x').width).toBe(0);
    const data = ctx.getImageData(0, 0, 1, 1).data as Uint8ClampedArray;
    expect(data.length).toBe(4);
    expect(Array.from(data).every(byte => byte === 0)).toBe(true);
    expect(ctx.fillStyle).toBe('#000000');
    ctx.fillStyle = '#123456';
    expect(ctx.fillStyle).toBe('#123456');
    expect(ctx.fillRect(0, 0, 1, 1)).toBeUndefined();
    expect(ctx.drawImage(canvas(), 0, 0)).toBeUndefined();
    expect(ctx.setTransform(1, 0, 0, 1, 0, 0)).toBeUndefined();
    expect(typeof ctx.createLinearGradient(0, 0, 1, 1).addColorStop).toBe('function');
    expect(ctx.getLineDash()).toEqual([]);
  });

  it('webgl / webgl2 lose and restore', () => {
    for (const type of ['webgl', 'webgl2']) {
      const gl = context(canvas(), type);
      expect(gl.isContextLost()).toBe(false);
      const lose = gl.getExtension('WEBGL_lose_context');
      lose.loseContext();
      expect(gl.isContextLost()).toBe(true);
      lose.restoreContext();
      expect(gl.isContextLost()).toBe(false);
      expect(gl.getExtension('WEBGL_lose_context')).toBe(lose);
      expect(gl.getExtension('OES_texture_float')).toBeNull();
      expect(typeof gl.createBuffer).toBe('function');
      expect(gl.createBuffer()).toBeUndefined();
    }
  });

  it('webgl shaders compile and programs link', () => {
    const gl = canvas().getContext('webgl') as unknown as WebGLRenderingContext;
    expect(gl.createShader(gl.VERTEX_SHADER)).not.toBeNull();
    expect(gl.getShaderParameter({}, gl.COMPILE_STATUS)).toBe(true);
    expect(gl.getProgramParameter(gl.createProgram(), gl.LINK_STATUS)).toBe(true);
    expect(gl.getError()).toBe(0);
  });

  it('writes nothing', () => {
    const spies = [
      vi.spyOn(console, 'error'),
      vi.spyOn(console, 'warn'),
      vi.spyOn(console, 'log'),
      vi.spyOn(process.stdout, 'write'),
      vi.spyOn(process.stderr, 'write'),
    ];
    try {
      exercise2d();
      exerciseWebGL('webgl');
      exerciseWebGL('webgl2');
      for (const spy of spies) expect(spy).not.toHaveBeenCalled();
    } finally {
      for (const spy of spies) spy.mockRestore();
    }
  });
});

describe('the shared smoke window', () => {
  let shared: Window & typeof globalThis;

  beforeAll(async () => {
    shared = await smokeWindow();
  });

  it('has the stand-ins', () => {
    const element = shared.document.createElement('canvas');
    const ctx = element.getContext('2d');
    expect(ctx).not.toBeNull();
    expect(ctx?.canvas).toBe(element);
  });

  it('jsdom reports nothing', () => {
    const before = jsdomMessages.length;
    for (const type of ['2d', 'webgl', 'webgl2']) {
      shared.document.createElement('canvas').getContext(type);
    }
    expect(jsdomMessages.length).toBe(before);
    expect(jsdomMessages.slice(before).some(message => message.includes('getContext'))).toBe(false);
  });

  describe('foreign AbortSignal', () => {
    function dispatch(element: Element): void {
      element.dispatchEvent(new shared.Event('x'));
    }

    it('a Node signal is accepted and removes the listener on abort', () => {
      const controller = new globalThis.AbortController();
      expect(controller.signal instanceof shared.AbortSignal).toBe(false);
      const element = shared.document.createElement('div');
      const spy = vi.fn();
      expect(() => element.addEventListener('x', spy, { signal: controller.signal })).not.toThrow();
      dispatch(element);
      expect(spy).toHaveBeenCalledTimes(1);
      controller.abort();
      dispatch(element);
      expect(spy).toHaveBeenCalledTimes(1);
    });

    it('an already aborted Node signal adds nothing', () => {
      const controller = new globalThis.AbortController();
      controller.abort();
      const element = shared.document.createElement('div');
      const spy = vi.fn();
      expect(() => element.addEventListener('x', spy, { signal: controller.signal })).not.toThrow();
      dispatch(element);
      expect(spy).not.toHaveBeenCalled();
    });

    it('a jsdom signal takes the original path', () => {
      const controller = new shared.AbortController();
      expect(controller.signal instanceof shared.AbortSignal).toBe(true);
      const element = shared.document.createElement('div');
      const spy = vi.fn();
      element.addEventListener('x', spy, { signal: controller.signal });
      dispatch(element);
      expect(spy).toHaveBeenCalledTimes(1);
      controller.abort();
      dispatch(element);
      expect(spy).toHaveBeenCalledTimes(1);
    });
  });
});
