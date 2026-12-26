/**
 * The host module of the three-smoke fixture: a scene in the real three.js with the things that
 * ask the drawing context the most: a light with a shadow, a texture, a shader of its own, a float
 * render target. It waits for a font and a picture first. Its `setup` draws, because Eligius does
 * not call `render` for a canvas of 0 x 0, as every canvas is under jsdom; the draw calls of the
 * last frame go into `#draw-calls`.
 */
import type { IRendererContext, TParameterValue } from 'eligius';
import {
  BoxGeometry,
  DataTexture,
  DirectionalLight,
  HalfFloatType,
  Mesh,
  MeshStandardMaterial,
  MeshToonMaterial,
  PerspectiveCamera,
  PlaneGeometry,
  RedFormat,
  Scene,
  ShaderMaterial,
  WebGLRenderer,
  WebGLRenderTarget,
} from 'three';

class Crate {
  contextType = 'webgl2' as const;
  parameterNames = ['turn'];
  private renderer?: WebGLRenderer;
  private counter?: HTMLElement | null;
  private readonly scene = new Scene();
  private readonly camera = new PerspectiveCamera(40, 4 / 3, 0.1, 100);
  private readonly target = new WebGLRenderTarget(64, 48, { type: HalfFloatType, samples: 4 });
  private readonly crate = new Mesh(new BoxGeometry());

  async setup({ canvas, context }: IRendererContext): Promise<void> {
    const { ownerDocument } = canvas;
    await Promise.all([
      ownerDocument.fonts.load('700 100px "Courier Prime"'),
      ownerDocument.createElement('img').decode(),
    ]);
    this.counter = ownerDocument.getElementById('draw-calls');
    this.renderer = new WebGLRenderer({ canvas, context: context as WebGL2RenderingContext });
    this.renderer.shadowMap.enabled = true;

    const steps = new DataTexture(new Uint8Array([90, 170, 255]), 3, 1, RedFormat);
    steps.needsUpdate = true;
    this.crate.material = new MeshToonMaterial({ gradientMap: steps });
    this.crate.castShadow = true;
    const floor = new Mesh(new PlaneGeometry(10, 10), new MeshStandardMaterial());
    floor.receiveShadow = true;
    const picture = new Mesh(
      new PlaneGeometry(),
      new ShaderMaterial({
        uniforms: { picture: { value: this.target.texture } },
        fragmentShader: 'uniform sampler2D picture; void main() { gl_FragColor = vec4(1.0); }',
      })
    );
    const light = new DirectionalLight();
    light.castShadow = true;
    light.position.set(1, 2, 3);
    this.camera.position.z = 5;
    this.scene.add(this.crate, floor, picture, light);
    this.render();
  }

  render(): void {
    if (!this.renderer) return;
    this.renderer.setRenderTarget(this.target);
    this.renderer.render(this.scene, this.camera);
    this.renderer.setRenderTarget(null);
    this.renderer.render(this.scene, this.camera);
    if (this.counter) this.counter.textContent = String(this.renderer.info.render.calls);
  }

  setParameter(_name: string, value: TParameterValue): void {
    this.crate.rotation.y = Number(value);
  }

  dispose(): void {
    this.target.dispose();
    this.renderer?.dispose();
  }
}

export const renderers = { Crate };
