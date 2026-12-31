/**
 * The music box: a renderer that draws the engine with three.js.
 *
 * The drum is the schedule of a timeline. Every action has a lane with two rails, one for its start
 * operations and one for its end operations; a pin on the drum knocks a tine, and the tine sends a
 * cart (the operation data) along the gates (the operations).
 *
 *   box.ts       the drum, the rails and the page       cabinet.ts   the importer
 *   clocks.ts    the position sources                   yard.ts      an action without a pin
 *   tubes.ts     the event bus and the controllers      neighbour.ts the box in another window
 *   chapters.ts  what moves when
 *
 * There is one parameter, `shot` (chapters.ts). What is on the drum and what runs in which order
 * comes from recording.json, which record.mjs wrote down from the real engine.
 */
import type { IFrameInfo, IProjectedPoint, IRendererContext, TProjectionAnchor } from 'eligius';
import {
  AmbientLight,
  Color,
  DirectionalLight,
  HalfFloatType,
  Mesh,
  MeshBasicMaterial,
  OrthographicCamera,
  PCFShadowMap,
  PerspectiveCamera,
  PlaneGeometry,
  Scene,
  ShaderMaterial,
  ShadowMaterial,
  Vector2,
  Vector3,
  WebGLRenderer,
  WebGLRenderTarget,
} from 'three';
import { AXLE, FLOOR, gateZ, LENGTH, laneX, MusicBoxParts, RADIUS, RAIL, SIDE, TURN } from './machine/box';
import { Cabinet } from './machine/cabinet';
import { between, chapterOf, track } from './machine/chapters';
import { Clocks } from './machine/clocks';
import { INK, INK_FRAGMENT, mix, PAPER, clamp, smooth } from './machine/look';
import { Neighbour } from './machine/neighbour';
import { type Pose, rest } from './machine/pose';
import { Tubes } from './machine/tubes';
import { Workshop } from './machine/workshop';
import { Yard } from './machine/yard';
import page from './page.json';
import recording from './recording.json';

/** More than this is not seen, and costs a small graphics card too much */
const MOST_PIXELS = 1_600_000;
const LEAST_QUALITY = 0.5;

/** Everything there is to see */
class World {
  readonly shop = new Workshop();
  readonly box: MusicBoxParts;
  readonly clocks: Clocks;
  readonly cabinet: Cabinet;
  readonly yard: Yard;
  readonly tubes: Tubes;
  readonly neighbour: Neighbour;
  private readonly lamp = new DirectionalLight('#fff7e6', 2.5);

  constructor(pictures: Record<string, HTMLImageElement>) {
    const { shop, lamp } = this;
    const { scene } = shop;
    this.box = new MusicBoxParts(shop, pictures, page as { duration: number; actions: [number, number][] });
    this.clocks = new Clocks(shop);
    this.cabinet = new Cabinet(shop);
    this.yard = new Yard(shop);
    this.tubes = new Tubes(shop, this.box);
    this.neighbour = new Neighbour(shop);

    lamp.castShadow = true;
    lamp.shadow.mapSize.set(2048, 2048);
    lamp.shadow.radius = 2;
    lamp.shadow.normalBias = 0.04;
    Object.assign(lamp.shadow.camera, { left: -13, right: 13, top: 13, bottom: -13, near: 1, far: 44 });
    scene.add(lamp, lamp.target, new AmbientLight('#c7d2fe', 1.5));

    // The floor has the colour of the page, and hides what waits under it
    const floor = shop.mesh(new PlaneGeometry(160, 160), new MeshBasicMaterial({ color: PAPER }), scene, 0, FLOOR - 0.02);
    floor.rotation.x = -Math.PI / 2;
    floor.castShadow = false;
    shop.inked[shop.inked.length - 1][2] = new ShaderMaterial({
      vertexShader: 'void main() { gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
      fragmentShader: 'void main() { gl_FragColor = vec4(0.0, 0.0, 1.0, 1.0); }',
    });
    const shade = shop.bare(new Mesh(new PlaneGeometry(80, 80), new ShadowMaterial({ color: INK, opacity: 0.28 })));
    shade.rotation.x = -Math.PI / 2;
    shade.position.y = FLOOR;
    shade.receiveShadow = true;
  }

  pose(pose: Pose): void {
    this.box.pose(pose);
    this.clocks.pose(pose);
    this.cabinet.pose(pose);
    this.yard.pose(pose);
    this.tubes.pose(pose);
    this.neighbour.pose(pose);
    // The lamp goes along to what stands beside the machine
    const { lamp } = this;
    const x = 5.5 * Math.max(pose.cabinet.up, pose.tubes * 0.6) - 4 * pose.clocks.up + 6 * pose.neighbour.up;
    const z = 6 * pose.drawer;
    lamp.target.position.set(x, 1, -1 + z);
    lamp.position.set(x - 7, 14, 9 + z);
  }
}

export class MusicBox {
  contextType = 'none' as const;
  parameterNames = ['shot'];

  private shot = 100;
  private quality = 1;
  private drawn = 0;
  private late = 0;
  private canvas!: HTMLCanvasElement;
  private world: World | null = null;
  private state: Pose = rest();
  private renderer: WebGLRenderer | null = null;
  private readonly camera = new PerspectiveCamera();
  private picture!: WebGLRenderTarget;
  private lines!: WebGLRenderTarget;
  private ink!: ShaderMaterial;
  private readonly sheet = new Scene();
  private readonly flat = new OrthographicCamera(-1, 1, 1, -1, 0, 1);
  private readonly spot = new Vector3();

  async setup({ canvas, signal }: IRendererContext): Promise<void> {
    this.canvas = canvas;
    const host = canvas.parentElement as HTMLElement;
    const pictures: Record<string, HTMLImageElement> = {};
    try {
      this.renderer = new WebGLRenderer({ canvas, antialias: false });
      const images = [...document.querySelectorAll<HTMLImageElement>('#cast img')];
      await Promise.all([
        document.fonts.load('800 100px Sansita'),
        document.fonts.load('700 100px "Courier Prime"'),
        ...images.map(image => image.decode()),
      ]);
      for (const image of images) pictures[image.id] = image;
    } catch (error) {
      // No WebGL: the texts and the crate tell the story on their own (styles.css)
      console.warn('The music box cannot be drawn:', error);
      this.renderer = null;
      host.classList.add('flat');
      return;
    }
    if (signal.aborted) return;
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = PCFShadowMap;
    this.world = new World(pictures);
    this.world.shop.scene.background = new Color(PAPER);
    this.picture = new WebGLRenderTarget(1, 1, { samples: 4, internalFormat: 'SRGB8_ALPHA8' });
    this.lines = new WebGLRenderTarget(1, 1, { type: HalfFloatType });
    this.ink = new ShaderMaterial({
      vertexShader: 'varying vec2 vAt; void main() { vAt = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }',
      fragmentShader: INK_FRAGMENT,
      uniforms: {
        picture: { value: this.picture.texture },
        lines: { value: this.lines.texture },
        pixel: { value: new Vector2() },
        part: { value: new Vector2() },
        ink: { value: new Color(INK) },
      },
      depthTest: false,
      depthWrite: false,
    });
    this.sheet.add(new Mesh(new PlaneGeometry(2, 2), this.ink));
  }

  setParameter(_name: string, value: unknown): void {
    this.shot = Number(value);
  }

  /** Draws with fewer pixels on a device that cannot keep up: a third of the last frames was late */
  private watch(frame: IFrameInfo): void {
    if (frame.cause !== 'frame' || this.quality <= LEAST_QUALITY) return;
    this.drawn++;
    if (frame.deltaTime > 1 / 38) this.late++;
    if (this.drawn < 45) return;
    if (this.late > 15) this.quality = Math.max(LEAST_QUALITY, this.quality * 0.8);
    this.drawn = 0;
    this.late = 0;
  }

  render(frame: IFrameInfo): void {
    const { renderer, world, canvas, picture, lines, camera } = this;
    if (!renderer || !world) return;
    const { width, height } = canvas;
    if (!width || !height) return;
    this.watch(frame);
    const fine = Math.min(1, Math.sqrt(MOST_PIXELS / (width * height))) * this.quality;
    const [w, h] = [Math.round(width * fine), Math.round(height * fine)];
    if (picture.width !== w || picture.height !== h) {
      picture.setSize(w, h);
      lines.setSize(w, h);
      renderer.setViewport(0, 0, width, height);
      // On a small screen the machine is small, and its lines are thinner
      const thick = (width / canvas.clientWidth) * clamp(canvas.clientWidth / 1300, 0.42, 0.8);
      this.ink.uniforms.pixel.value.set(thick / width, thick / height);
      this.ink.uniforms.part.value.set(1 / width, 1 / height);
    }
    this.state = rest();
    const [chapter, shot] = chapterOf(this.shot);
    chapter.pose(shot, this.state, frame.position / frame.duration);
    world.pose(this.state);
    this.look();
    const { scene, inked, plain } = world.shop;

    renderer.setRenderTarget(picture);
    renderer.render(scene, camera);

    for (const [mesh, , ink] of inked) mesh.material = ink;
    for (const object of plain) object.visible = false;
    const { background } = scene;
    scene.background = null;
    renderer.setClearColor(0x000000, 0);
    renderer.shadowMap.autoUpdate = false;
    renderer.setRenderTarget(lines);
    // The distance of nothing: far away
    renderer.setClearColor(new Color(0, 0, 1), 1);
    renderer.clear();
    renderer.render(scene, camera);
    renderer.shadowMap.autoUpdate = true;
    scene.background = background;
    for (const [mesh, toon] of inked) mesh.material = toon;
    for (const object of plain) object.visible = true;

    renderer.setRenderTarget(null);
    renderer.render(this.sheet, this.flat);
  }

  project(anchor: TProjectionAnchor, out: IProjectedPoint): boolean {
    const { world, spot, canvas } = this;
    if (!world) {
      out.visible = false;
      return true;
    }
    if (typeof anchor === 'string') {
      const point = this.pointOf(anchor, world);
      if (!point) return false;
      spot.copy(point);
    } else spot.set(anchor[0], anchor[1], anchor[2]);
    spot.project(this.camera);
    out.x = ((spot.x + 1) / 2) * canvas.clientWidth;
    out.y = ((1 - spot.y) / 2) * canvas.clientHeight;
    out.visible = spot.z < 1 && Math.abs(spot.x) < 1 && Math.abs(spot.y) < 1;
    return true;
  }

  dispose(): void {
    if (this.world) {
      this.world.shop.dispose();
      this.picture.dispose();
      this.lines.dispose();
      this.ink.dispose();
    }
    this.renderer?.dispose();
    this.renderer = null;
    this.world = null;
  }

  /** The places that the labels in the page are pinned to */
  private pointOf(name: string, { box, yard, tubes }: World): Vector3 | undefined {
    const time = this.state.position % TURN;
    const at = (x: number, y: number, z: number) => new Vector3(x, y, z);
    const pin = (target: string, phase: keyof typeof SIDE) => {
      const i = recording.actions.findIndex(action => action.target === target);
      return box.onDrum(recording.actions[i][phase] ?? 0, time, laneX(i) + SIDE[phase], 0.35);
    };
    const [kind, ...rest_] = name.split(' ');
    const word = rest_.join(' ');
    switch (kind) {
      case 'clock':
        return at(-5.6, AXLE.y, AXLE.z);
      case 'schedule':
        return at(1.4, AXLE.y + RADIUS, AXLE.z + 0.4);
      case 'operations':
        return at(laneX(3) + SIDE.start, RAIL + 1.6, gateZ(1));
      case 'page':
        return at(2.8, 9.8, -5.7);
      case 'start':
      case 'end':
        return pin(word, kind);
      // A moment on the drum, beside its numbers
      case 'at':
        return box.onDrum(Number(word), time, -2.35);
      case 'gate':
        return at(box.railOf('#go', 'start').group.position.x, RAIL + 2.05, gateZ(Number(word)));
      case 'stuck':
        return at(box.railOf('#hare', 'start').group.position.x, RAIL + 2.05, gateZ(0));
      case 'yard': {
        const [x, z] = word.split(',').map(Number);
        return yard.above(x, z);
      }
      case 'turntable':
        return at(-LENGTH / 2 - 4.2, AXLE.y + 1.6, AXLE.z + 0.6);
      case 'tube':
        return tubes.end(word);
      case 'neighbour':
        return at(18.6, 6.2, -3.7);
      case 'pot':
        return tubes.pot;
      case 'hand':
        return at(LENGTH / 2 + 0.16, AXLE.y, AXLE.z + RADIUS + 0.6);
      default:
        return undefined;
    }
  }

  /** Puts the camera where the shot wants it, in the part of the page that the texts leave free */
  private look(): void {
    const { camera } = this;
    const [chapter, shot] = chapterOf(this.shot);
    const size = { width: this.canvas.clientWidth, height: this.canvas.clientHeight };
    const [a, b, t] = between(chapter.views, shot);
    const s = smooth(t);
    const view = (key: 'around' | 'up' | 'width' | 'height') => mix(a[key], b[key], s);
    // A narrow lens is a camera far away: go there evenly, not all at once
    const lens = Math.exp(mix(Math.log(a.lens), Math.log(b.lens), s));

    const wide = size.width > 820;
    const talking = track(chapter.panel, shot);
    const free = wide
      ? { x: size.width * 0.37, y: 0, width: size.width * 0.63, height: size.height }
      : { x: 0, y: size.height * 0.27, width: size.width, height: size.height * mix(0.73, 0.4, talking) };

    const half = Math.tan((lens * Math.PI) / 360);
    const aspect = free.width / free.height;
    const distance = Math.max(view('height') / 2 / half, view('width') / 2 / half / aspect);
    const [around, up] = [(view('around') * Math.PI) / 180, (view('up') * Math.PI) / 180];
    const target = this.spot.set(mix(a.at[0], b.at[0], s), mix(a.at[1], b.at[1], s), mix(a.at[2], b.at[2], s));
    camera.position.set(
      target.x + Math.sin(around) * Math.cos(up) * distance,
      target.y + Math.sin(up) * distance,
      target.z + Math.cos(around) * Math.cos(up) * distance
    );
    camera.fov = lens;
    camera.aspect = aspect;
    camera.near = Math.max(0.5, distance - 25);
    camera.far = distance + 45;
    camera.setViewOffset(free.width, free.height, -free.x, -free.y, size.width, size.height);
    camera.lookAt(target);
    camera.updateMatrixWorld();
  }
}
