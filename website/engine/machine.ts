/**
 * The music box: a renderer that draws the engine with three.js.
 *
 * The drum is the schedule of a timeline. Every action has a lane with two rails, one for its start
 * operations and one for its end operations; a pin on the drum knocks a tine, and the tine sends a
 * cart (the operation data) along the gates (the operations). What is on the drum, which gates stand
 * along the rails and what runs in which order comes from recording.json: record.mjs wrote that
 * down from the real engine.
 *
 * There is one parameter, `shot`: 0 to 9, a whole number at the start of every shot. The program
 * (index.eligian) says when a shot starts; TRACKS says what moves in it. The picture depends on
 * `shot` only, so it is right after any jump.
 */
import type { IFrameInfo, IProjectedPoint, IRendererContext, TProjectionAnchor } from 'eligius';
import {
  AmbientLight,
  BufferAttribute,
  type BufferGeometry,
  CanvasTexture,
  Color,
  CylinderGeometry,
  DataTexture,
  DirectionalLight,
  DoubleSide,
  ExtrudeGeometry,
  Group,
  HalfFloatType,
  InstancedMesh,
  type Material,
  Matrix4,
  Mesh,
  MeshBasicMaterial,
  MeshToonMaterial,
  NearestFilter,
  NoBlending,
  type Object3D,
  OrthographicCamera,
  PCFShadowMap,
  PerspectiveCamera,
  PlaneGeometry,
  RedFormat,
  Scene,
  ShaderMaterial,
  ShadowMaterial,
  Shape,
  SRGBColorSpace,
  type Texture,
  Vector2,
  Vector3,
  WebGLRenderer,
  WebGLRenderTarget,
} from 'three';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import recording from './recording.json';

// ---- What the machine is made of --------------------------------------------------------------------

const INK = '#1e1b4b';
const NIGHT = '#3730a3';
const PAPER = '#a5b4fc';
const PALE = '#e0e7ff';
const START = '#fbbf24';
const END = '#f472b6';
/** What lies in a cart; the panel (styles.css) has the same colours */
const GOODS: Record<string, string> = {
  selector: '#fde68a',
  selectedElement: '#67e8f9',
  className: '#fb923c',
};

const RADIUS = 1.9;
const AXLE = new Vector3(0, 3.1, -3);
/** Seconds in one turn: a little more than the program, so that its end does not touch its start */
const TURN = 8;
const RADIANS = (Math.PI * 2) / TURN;
const LANE = 1.5;
const laneX = (i: number) => (i - (recording.actions.length - 1) / 2) * LANE;
/** Start operations left in the lane, end operations right */
const SIDE = { start: -0.33, end: 0.33 } as const;
type Phase = keyof typeof SIDE;

const RAIL = 0.95;
const FIRST_GATE = 1.5;
const GATE_STEP = 2.2;
const gateZ = (i: number) => FIRST_GATE + i * GATE_STEP;
const CART_REST = -0.1;
const CART_END = 5.2;
/** How far along the rail a cart is when it stands in a gate */
const stopAt = (gate: number) => (gateZ(gate) - CART_REST) / (CART_END - CART_REST);
/** How far a rail that is not looked at goes down into the table */
const SUNK = 2.95;
const FLOOR = -3;

// ---- What moves ---------------------------------------------------------------------------------------

/** In a shot of one operation: when its own data drops into the cart, and when it has run */
const MERGE = 0.2;
const RUN = 0.6;

type Key = readonly [shot: number, value: number];
const TRACKS = {
  /** The position of the timeline on the drum, in seconds */
  drum: [[0, 0.2], [1, 1.5], [2, 2.4], [3, 2.9], [3.45, 3], [8, 3], [9, 4.5]],
  /** The light on the tick */
  tick: [[3, 0], [3.15, 1], [4, 1], [4.2, 0]],
  readyEnd: [[4.05, 0], [4.8, 1]],
  goStart: [[5.05, 0], [5.9, stopAt(0)], [6.85, stopAt(0)], [7.05, stopAt(1)], [7.9, stopAt(1)], [8.3, 1]],
  /** Only the rail of Go stands, the others are down in the table */
  alone: [[4.95, 0], [5.6, 1], [7.55, 1], [8.1, 0]],
} satisfies Record<string, readonly Key[]>;

/** Where the camera looks: a point, from where, and how much of the world has to be in the picture */
interface View {
  at: readonly [number, number, number];
  /** Degrees around the machine, 0 is the front, and degrees up */
  around: number;
  up: number;
  width: number;
  height: number;
  /** The angle of the lens: a small one makes the picture flat */
  lens: number;
}
const WIDE: View = { at: [0.2, 2.9, -1.6], around: -30, up: 18, width: 18, height: 17.6, lens: 24 };
const VIEWS: readonly (readonly [number, View])[] = [
  [0, WIDE],
  [0.95, { ...WIDE, around: -22, up: 20 }],
  [1.6, { at: [-0.35, 3.5, -1.8], around: -14, up: 30, width: 9.2, height: 6, lens: 30 }],
  [2, { at: [-0.35, 3.5, -1.8], around: -10, up: 30, width: 8.8, height: 5.6, lens: 30 }],
  [2.4, { at: [-3.6, 4, -2], around: -38, up: 20, width: 4.2, height: 3.6, lens: 28 }],
  [2.9, { at: [-3.6, 4, -2], around: -34, up: 20, width: 4.2, height: 3.6, lens: 28 }],
  [3.4, { at: [-0.95, 3.2, -1.1], around: -18, up: 28, width: 4.4, height: 3.2, lens: 28 }],
  [4, { at: [-0.95, 3.2, -1.1], around: -13, up: 28, width: 4.2, height: 3, lens: 28 }],
  [4.3, { at: [-0.3, 4.2, -2], around: -20, up: 22, width: 11, height: 14, lens: 26 }],
  [4.95, { at: [-0.3, 4.2, -2], around: -24, up: 22, width: 11, height: 14, lens: 26 }],
  [5.7, { at: [0, 1.75, 1.3], around: -90, up: 7, width: 4.8, height: 3.4, lens: 12 }],
  [6.85, { at: [0, 1.75, 1.6], around: -90, up: 7, width: 4.2, height: 3.2, lens: 12 }],
  [7.1, { at: [0, 1.75, 3.3], around: -90, up: 7, width: 4.2, height: 3.2, lens: 12 }],
  [7.45, { at: [0, 1.75, 3.5], around: -90, up: 7, width: 4.2, height: 3.2, lens: 12 }],
  [7.95, { at: [0, 4.2, -2], around: -34, up: 14, width: 12, height: 14, lens: 24 }],
  [9, { ...WIDE, around: -16, up: 17 }],
];

const clamp = (x: number, low = 0, high = 1) => Math.min(high, Math.max(low, x));
const smooth = (x: number) => {
  const t = clamp(x);
  return t * t * (3 - 2 * t);
};
const mix = (a: number, b: number, t: number) => a + (b - a) * t;
/** Up a little too far, and back */
const spring = (x: number) => {
  const t = clamp(x);
  return t === 1 ? 1 : 1 - Math.exp(-6 * t) * Math.cos(t * 9);
};

/** More than this is not seen, and costs a small graphics card too much */
const MOST_PIXELS = 1_600_000;
const LEAST_QUALITY = 0.5;

/** Between which two keys a shot lies, and how far */
function between<T>(keys: readonly (readonly [number, T])[], shot: number): [T, T, number] {
  const next = keys.findIndex(([at]) => at > shot);
  if (next === 0) return [keys[0][1], keys[0][1], 0];
  if (next < 0) return [keys[keys.length - 1][1], keys[keys.length - 1][1], 0];
  const [[from, a], [to, b]] = [keys[next - 1], keys[next]];
  return [a, b, (shot - from) / (to - from)];
}
function track(name: keyof typeof TRACKS, shot: number, ease = smooth): number {
  const [a, b, t] = between<number>(TRACKS[name], shot);
  return mix(a, b, ease(t));
}

// ---- Drawing --------------------------------------------------------------------------------------------

/** Normals and distances of everything, for the ink lines */
const LINES_VERTEX = `
  #include <common>
  varying vec3 vN;
  varying float vZ;
  varying vec2 vAt;
  void main() {
    #include <beginnormal_vertex>
    #include <defaultnormal_vertex>
    #include <begin_vertex>
    #include <project_vertex>
    vN = normalize(transformedNormal);
    vZ = -mvPosition.z;
    vAt = uv;
  }`;
const LINES_FRAGMENT = `
  varying vec3 vN;
  varying float vZ;
  varying vec2 vAt;
  uniform sampler2D map;
  uniform float cut;
  void main() {
    if (cut > 0.5 && texture2D(map, vAt).a < 0.5) discard;
    gl_FragColor = vec4(normalize(vN), vZ);
  }`;
/** The picture, with a line where the direction or the distance of the surface jumps */
const INK_FRAGMENT = `
  varying vec2 vAt;
  uniform sampler2D picture;
  uniform sampler2D lines;
  uniform vec2 pixel;
  uniform vec2 part;
  uniform vec3 ink;
  float lineAt(vec2 at) {
    vec4 a = texture2D(lines, at + pixel * vec2(-1.0, -1.0));
    vec4 b = texture2D(lines, at + pixel * vec2(1.0, 1.0));
    vec4 c = texture2D(lines, at + pixel * vec2(-1.0, 1.0));
    vec4 d = texture2D(lines, at + pixel * vec2(1.0, -1.0));
    float bend = length(a.xyz - b.xyz) + length(c.xyz - d.xyz);
    float near = min(min(a.w, b.w), min(c.w, d.w));
    // A surface that is seen from the side runs away fast without being an edge
    float facing = max(0.12, min(min(a.z, b.z), min(c.z, d.z)));
    float leap = (abs(a.w - b.w) + abs(c.w - d.w)) / near * facing;
    return max(smoothstep(0.35, 0.8, bend), smoothstep(0.012, 0.03, leap));
  }
  void main() {
    // Four looks in every pixel, so that the lines are smooth on any screen
    float line = 0.25 * (lineAt(vAt + part * vec2(-0.125, -0.375)) + lineAt(vAt + part * vec2(0.375, -0.125))
      + lineAt(vAt + part * vec2(0.125, 0.375)) + lineAt(vAt + part * vec2(-0.375, 0.125)));
    vec3 color = texture2D(picture, vAt).rgb;
    gl_FragColor = vec4(mix(color, ink, line), 1.0);
    #include <colorspace_fragment>
  }`;

function draw(width: number, height: number, paint: (pen: CanvasRenderingContext2D) => void) {
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const pen = canvas.getContext('2d') as CanvasRenderingContext2D;
  paint(pen);
  return canvas;
}

function textureOf(canvas: HTMLCanvasElement): CanvasTexture {
  const texture = new CanvasTexture(canvas);
  texture.colorSpace = SRGBColorSpace;
  texture.anisotropy = 8;
  return texture;
}

/** A picture as a paper cut-out: with a white border around it */
function cutOut(width: number, height: number, paint: (pen: CanvasRenderingContext2D) => void) {
  const border = 10;
  const picture = draw(width, height, pen => {
    pen.translate(border + 2, border + 2);
    pen.scale((width - 2 * border - 4) / width, (height - 2 * border - 4) / height);
    paint(pen);
  });
  return draw(width, height, pen => {
    for (let i = 0; i < 32; i++) {
      const angle = (i / 32) * Math.PI * 2;
      pen.drawImage(picture, Math.cos(angle) * border, Math.sin(angle) * border);
    }
    pen.globalCompositeOperation = 'source-in';
    pen.fillStyle = '#fff';
    pen.fillRect(0, 0, width, height);
    pen.globalCompositeOperation = 'source-over';
    pen.drawImage(picture, 0, 0);
  });
}

/** A sign on a post */
const sign = (text: string, color: string) =>
  cutOut(512, 512, pen => {
    pen.fillStyle = INK;
    pen.fillRect(236, 250, 40, 262);
    pen.fillStyle = color;
    pen.beginPath();
    pen.roundRect(8, 40, 496, 240, 36);
    pen.fill();
    pen.lineWidth = 14;
    pen.strokeStyle = INK;
    pen.stroke();
    pen.fillStyle = INK;
    pen.font = `800 ${text.length > 4 ? 138 : 190}px Sansita, sans-serif`;
    pen.textAlign = 'center';
    pen.textBaseline = 'middle';
    pen.fillText(text, 256, 168);
  });

const sun = () =>
  cutOut(512, 512, pen => {
    pen.translate(256, 256);
    pen.fillStyle = START;
    pen.strokeStyle = INK;
    pen.lineWidth = 12;
    pen.lineJoin = 'round';
    pen.beginPath();
    for (let i = 0; i < 28; i++) {
      const angle = (i / 28) * Math.PI * 2;
      const far = i % 2 ? 180 : 244;
      pen.lineTo(Math.cos(angle) * far, Math.sin(angle) * far);
    }
    pen.closePath();
    pen.fill();
    pen.stroke();
    pen.beginPath();
    pen.fillStyle = '#fde68a';
    pen.arc(0, 0, 130, 0, Math.PI * 2);
    pen.fill();
    pen.stroke();
  });

/** The paper around the drum: a line for every tick, a thick one and its number for every second */
const drumPaper = (length: number) => {
  const unit = 168;
  const round = 2 * Math.PI * RADIUS;
  return draw(Math.round(length * unit), Math.round(round * unit), pen => {
    const { width, height } = pen.canvas;
    pen.fillStyle = PALE;
    pen.fillRect(0, 0, width, height);
    recording.actions.forEach((action, i) => {
      const x = (laneX(i) + length / 2) * unit;
      pen.fillStyle = i % 2 ? '#eef2ff' : '#ffffff';
      pen.fillRect(x - (LANE / 2) * unit, 0, LANE * unit, height);
      // While the action is active
      const y = (time: number) => height * (1 - time / TURN);
      pen.fillStyle = '#c7d2fe';
      pen.fillRect(x - 0.56 * unit, y(action.end), 1.12 * unit, y(action.start) - y(action.end));
    });
    for (let tick = 0; tick < TURN * 10; tick++) {
      const second = tick % 10 === 0;
      const y = height - (tick / (TURN * 10)) * height;
      pen.fillStyle = second ? NIGHT : '#a5b4fc';
      const thick = second ? 7 : 3;
      pen.fillRect(0, y - thick / 2, width, thick);
      if (second) {
        pen.font = `800 ${0.5 * unit}px Sansita, sans-serif`;
        pen.textBaseline = 'bottom';
        pen.textAlign = 'center';
        for (const x of [0.32 * unit, width - 0.32 * unit]) pen.fillText(String(tick / 10), x, y - 4);
      }
    }
  });
};

const box = (w: number, h: number, d: number, round = 0.06) =>
  new RoundedBoxGeometry(w, h, d, Math.min(w, h, d) < 0.25 ? 1 : 3, Math.min(round, w / 2.1, h / 2.1, d / 2.1));

interface Rail {
  action: number;
  phase: Phase;
  at: number;
  group: Group;
  tine: Group;
  cart: Group;
}

class Scenery {
  readonly scene = new Scene();
  readonly drum = new Group();
  /** What stands still */
  private readonly still = new Group();
  readonly rails: Rail[] = [];
  readonly signs: Mesh[] = [];
  readonly tick: Mesh;
  /** The goods of the followed run: in the hopper of their gate, in the cart, or gone */
  readonly goods: Record<string, Mesh> = {};
  /** Every mesh with the material of the picture and the one of the lines */
  readonly inked: [Mesh, Material, Material][] = [];
  readonly plain: Object3D[] = [];

  private readonly steps: DataTexture;
  private readonly lines = new ShaderMaterial({
    vertexShader: LINES_VERTEX,
    fragmentShader: LINES_FRAGMENT,
    uniforms: { map: { value: null }, cut: { value: 0 } },
    blending: NoBlending,
    side: DoubleSide,
  });

  constructor(pictures: Record<string, HTMLImageElement>) {
    this.steps = new DataTexture(new Uint8Array([150, 215, 255]), 3, 1, RedFormat);
    this.steps.minFilter = NearestFilter;
    this.steps.magFilter = NearestFilter;
    this.steps.needsUpdate = true;

    this.table();
    this.drumWithPins();
    recording.actions.forEach((action, i) => {
      this.rail(i, 'start', action.start, action.startOperations);
      this.rail(i, 'end', action.end, action.endOperations);
    });
    this.page(pictures);
    this.scene.add(this.still);
    this.bake(this.still);
    this.bake(this.drum);

    // The tick that the presentation looks at, as a light over the drum
    const angle = 0.1 * RADIANS;
    this.tick = new Mesh(
      new CylinderGeometry(RADIUS + 0.03, RADIUS + 0.03, LANE * 5 + 1.3, 6, 1, true, 0, angle),
      new MeshBasicMaterial({ color: START, transparent: true, opacity: 0, side: DoubleSide, depthWrite: false })
    );
    this.tick.rotation.z = Math.PI / 2;
    const tick = new Group();
    tick.position.copy(AXLE);
    tick.add(this.tick);
    this.scene.add(tick);
    this.plain.push(this.tick);

    const go = this.railOf('#go', 'start');
    for (const key of Object.keys(GOODS)) {
      const parcel = this.mesh(box(0.27, 0.27, 0.27, 0.04), GOODS[key], go.group);
      this.goods[key] = parcel;
    }

    const lamp = new DirectionalLight('#fff7e6', 2.5);
    lamp.position.set(-7, 14, 9);
    lamp.target.position.set(0, 1, -1);
    lamp.castShadow = true;
    lamp.shadow.mapSize.set(2048, 2048);
    lamp.shadow.radius = 2;
    lamp.shadow.normalBias = 0.04;
    Object.assign(lamp.shadow.camera, { left: -13, right: 13, top: 13, bottom: -13, near: 1, far: 40 });
    this.scene.add(lamp, lamp.target, new AmbientLight('#c7d2fe', 1.5));

    const shade = new Mesh(new PlaneGeometry(80, 80), new ShadowMaterial({ color: INK, opacity: 0.28 }));
    shade.rotation.x = -Math.PI / 2;
    shade.position.y = FLOOR;
    shade.receiveShadow = true;
    this.scene.add(shade);
    this.plain.push(shade);
  }

  railOf(target: string, phase: Phase): Rail {
    const rail = this.rails.find(r => recording.actions[r.action].target === target && r.phase === phase);
    if (!rail) throw new Error(`No rail for the ${phase} of ${target}`);
    return rail;
  }

  toon(color: string, map?: Texture): MeshToonMaterial {
    return new MeshToonMaterial({ color, gradientMap: this.steps, ...(map ? { map } : {}) });
  }

  mesh(geometry: BufferGeometry, color: string | Material, parent: Object3D, x = 0, y = 0, z = 0): Mesh {
    const material = typeof color === 'string' ? this.toon(color) : color;
    const mesh = new Mesh(geometry, material);
    mesh.position.set(x, y, z);
    mesh.castShadow = true;
    mesh.receiveShadow = true;
    parent.add(mesh);
    this.inked.push([mesh, material, this.lines]);
    return mesh;
  }

  /** Makes one mesh of all the plain ones in a group: a machine of 300 parts is slow to draw */
  private bake(group: Group) {
    const parts = group.children.filter(
      (part): part is Mesh =>
        part instanceof Mesh && !(part instanceof InstancedMesh) && part.material instanceof MeshToonMaterial && !part.material.map
    );
    const geometries = parts.map(part => {
      part.updateMatrix();
      const geometry = part.geometry.index ? part.geometry.toNonIndexed() : part.geometry.clone();
      geometry.applyMatrix4(part.matrix);
      const { r, g, b } = (part.material as MeshToonMaterial).color;
      const colors = new Float32Array(geometry.getAttribute('position').count * 3);
      for (let i = 0; i < colors.length; i += 3) colors.set([r, g, b], i);
      geometry.setAttribute('color', new BufferAttribute(colors, 3));
      return geometry;
    });
    group.remove(...parts);
    for (const part of parts) {
      this.inked.splice(this.inked.findIndex(([mesh]) => mesh === part), 1);
      part.geometry.dispose();
      (part.material as Material).dispose();
    }
    const material = new MeshToonMaterial({ gradientMap: this.steps, vertexColors: true, side: DoubleSide });
    this.mesh(mergeGeometries(geometries), material, group);
  }

  private table() {
    const { scene, still } = this;
    const depth = 12.6;
    this.mesh(box(12.6, -FLOOR, depth, 0.35), NIGHT, still, 0, FLOOR / 2, -0.4);
    this.mesh(box(13, 0.22, depth + 0.4, 0.1), START, still, 0, -0.42, -0.4);
    const plate = textureOf(
      draw(1024, 256, pen => {
        pen.fillStyle = '#fff';
        pen.fillRect(0, 0, 1024, 256);
        pen.fillStyle = INK;
        pen.font = '800 150px Sansita, sans-serif';
        pen.textAlign = 'center';
        pen.textBaseline = 'middle';
        pen.fillText(`Eligius ${recording.eligius}`, 512, 136);
      })
    );
    this.mesh(box(4.4, 1.2, 0.1, 0.04), '#ffffff', still, 0, -1.7, 5.94);
    this.mesh(new PlaneGeometry(4.1, 1.02), this.toon('#ffffff', plate), scene, 0, -1.7, 6);
  }

  private drumWithPins() {
    const { drum, scene } = this;
    const length = recording.actions.length * LANE + 1.3;
    drum.position.copy(AXLE);
    scene.add(drum);

    // The cylinder's own seam and direction are turned to the front: angle 0 is where the tines are
    const paper = textureOf(drumPaper(length));
    paper.center.set(0.5, 0.5);
    paper.rotation = -Math.PI / 2;
    const body = this.mesh(
      new CylinderGeometry(RADIUS, RADIUS, length, 96, 1, true),
      this.toon('#ffffff', paper),
      drum
    );
    body.rotation.z = Math.PI / 2;
    for (const side of [-1, 1]) {
      const cap = this.mesh(new CylinderGeometry(RADIUS, RADIUS, 0.05, 96), PALE, drum, (side * length) / 2);
      cap.rotation.z = Math.PI / 2;
      const stand = this.mesh(box(0.35, AXLE.y + 0.7, 1.5, 0.16), NIGHT, this.still, side * (length / 2 + 0.75), (AXLE.y + 0.7) / 2, AXLE.z);
      stand.castShadow = true;
    }
    const axle = this.mesh(new CylinderGeometry(0.16, 0.16, length + 2.6, 20), START, drum);
    axle.rotation.z = Math.PI / 2;

    // Eighty teeth: one for every tick
    const teeth = new Shape();
    const count = TURN * 10;
    for (let i = 0; i < count; i++) {
      const from = (i / count) * Math.PI * 2;
      const to = ((i + 0.85) / count) * Math.PI * 2;
      teeth[i ? 'lineTo' : 'moveTo'](Math.cos(from) * 2.02, Math.sin(from) * 2.02);
      teeth.lineTo(Math.cos(to) * 2.2, Math.sin(to) * 2.2);
    }
    teeth.closePath();
    const wheel = this.mesh(new ExtrudeGeometry(teeth, { depth: 0.2, bevelEnabled: false }), START, drum, -length / 2 - 0.36);
    wheel.rotation.y = Math.PI / 2;

    const crank = this.mesh(box(0.16, 1.5, 0.3), START, drum, -length / 2 - 1.25, 0.62);
    crank.castShadow = true;
    const grip = this.mesh(new CylinderGeometry(0.15, 0.15, 0.7, 20), END, drum, -length / 2 - 1.6, 1.22);
    grip.rotation.z = Math.PI / 2;

    // The pins: where an action starts, and where it ends
    const geometry = new CylinderGeometry(0.1, 0.13, 0.32, 20);
    const place = new Matrix4();
    for (const phase of ['start', 'end'] as const) {
      const material = this.toon(phase === 'start' ? START : END);
      const pins = new InstancedMesh(geometry, material, recording.actions.length);
      recording.actions.forEach((action, i) => {
        const angle = action[phase] * RADIANS;
        // From straight up to the angle of the pin, counted from the front
        place.makeRotationX(Math.PI / 2 - angle);
        place.setPosition(
          laneX(i) + SIDE[phase],
          Math.sin(angle) * (RADIUS + 0.14),
          Math.cos(angle) * (RADIUS + 0.14)
        );
        pins.setMatrixAt(i, place);
      });
      pins.castShadow = true;
      drum.add(pins);
      this.inked.push([pins, material, this.lines]);
    }
  }

  private rail(action: number, phase: Phase, at: number, operations: string[]) {
    const color = phase === 'start' ? START : END;
    const x = laneX(action) + SIDE[phase];

    const tine = new Group();
    tine.position.set(x, 0.05, AXLE.z + RADIUS + 0.42);
    this.scene.add(tine);
    // Its tip is right under the line where the pins come by
    const tip = AXLE.y - 0.2;
    this.mesh(box(0.4, tip, 0.1, 0.05), '#ffffff', tine, 0, tip / 2);
    this.mesh(box(0.4, 0.16, 0.42, 0.06), color, tine, 0, tip - 0.03, -0.1);
    this.bake(tine);

    const group = new Group();
    group.position.x = x;
    this.scene.add(group);
    const length = CART_END - CART_REST + 0.7;
    const middle = (CART_END + CART_REST) / 2;
    this.mesh(box(0.46, 0.1, length, 0.04), '#ffffff', group, 0, RAIL, middle);
    this.mesh(box(0.08, 0.05, length, 0.02), color, group, 0, RAIL + 0.06, middle);
    for (const z of [CART_REST, gateZ(0) + GATE_STEP / 2, CART_END]) {
      this.mesh(box(0.12, RAIL, 0.12, 0.02), NIGHT, group, 0, RAIL / 2, z);
    }
    operations.forEach((_, i) => {
      const z = gateZ(i);
      for (const side of [-1, 1]) this.mesh(box(0.07, 1.25, 0.16, 0.03), NIGHT, group, 0, RAIL + 0.62, z + side * 0.46);
      this.mesh(box(0.42, 0.16, 1.16, 0.06), NIGHT, group, 0, RAIL + 1.28, z);
      const hopper = this.mesh(new CylinderGeometry(0.34, 0.16, 0.36, 4, 1, true), color, group, 0, RAIL + 1.55, z);
      hopper.rotation.y = Math.PI / 4;
      // The operation's own data, from the configuration. It stays here: every run gets a copy
      const own = operations[i] === 'selectElement' ? GOODS.selector : GOODS.className;
      this.mesh(box(0.27, 0.27, 0.27, 0.04), own, group, 0, RAIL + 1.72, z);
    });

    this.bake(group);
    const cart = new Group();
    group.add(cart);
    const wall = phase === 'start' ? '#818cf8' : '#c4b5fd';
    this.mesh(box(0.4, 0.06, 0.8, 0.02), wall, cart, 0, 0.2);
    this.mesh(box(0.04, 0.2, 0.8, 0.02), wall, cart, 0.18, 0.3);
    this.mesh(box(0.04, 0.2, 0.8, 0.02), wall, cart, -0.18, 0.3);
    this.mesh(box(0.4, 0.3, 0.05, 0.02), wall, cart, 0, 0.33, 0.39);
    this.mesh(box(0.4, 0.3, 0.05, 0.02), wall, cart, 0, 0.33, -0.39);
    for (const z of [-0.24, 0.24]) {
      for (const side of [-1, 1]) {
        const wheel = this.mesh(new CylinderGeometry(0.11, 0.11, 0.05, 20), INK, cart, side * 0.17, 0.11, z);
        wheel.rotation.z = Math.PI / 2;
      }
    }
    this.bake(cart);
    this.rails.push({ action, phase, at, group, tine, cart });
  }

  /** The page: a browser window on a puppet booth, and what the program shows in it */
  private page(pictures: Record<string, HTMLImageElement>) {
    const { scene, still } = this;
    const [width, height, z] = [9.6, 4.2, -5.9];
    const bottom = 5.1;
    this.mesh(box(width + 0.7, bottom, 0.4, 0.12), NIGHT, still, 0, bottom / 2, z);
    this.mesh(box(width + 0.3, height + 0.4, 0.2, 0.1), '#ffffff', still, 0, bottom + height / 2, z - 1.4);
    for (const side of [-1, 1]) this.mesh(box(0.35, height + 0.6, 1.7, 0.1), NIGHT, still, side * (width / 2 + 0.18), bottom + height / 2, z - 0.7);
    this.mesh(box(width + 0.7, 0.75, 1.7, 0.14), NIGHT, still, 0, bottom + height + 0.35, z - 0.7);
    [END, START, GOODS.selectedElement].forEach((color, i) => {
      const dot = this.mesh(new CylinderGeometry(0.14, 0.14, 0.06, 24), color, still, -width / 2 + 0.2 + i * 0.42, bottom + height + 0.35, z + 0.17);
      dot.rotation.x = Math.PI / 2;
    });

    const picture = (name: string) =>
      cutOut(640, 640, pen => {
        const image = pictures[name];
        const scale = Math.min(600 / image.naturalWidth, 600 / image.naturalHeight);
        const [w, h] = [image.naturalWidth * scale, image.naturalHeight * scale];
        pen.drawImage(image, (640 - w) / 2, 640 - h, w, h);
      });
    const papers: Record<string, () => HTMLCanvasElement> = {
      '#sun': sun,
      '#ready': () => sign('Ready…', '#c7d2fe'),
      '#go': () => sign('Go!', START),
      '#hare': () => picture('hare'),
      '#tortoise': () => picture('tortoise'),
    };
    recording.actions.forEach(({ target }, i) => {
      const map = textureOf(papers[target]());
      const lines = this.lines.clone();
      lines.uniforms = { map: { value: map }, cut: { value: 1 } };
      const material = new MeshBasicMaterial({ map, alphaTest: 0.5, side: DoubleSide });
      const size = target === '#go' ? 2.7 : target === '#sun' ? 1.7 : 2.3;
      const paper = this.mesh(new PlaneGeometry(size, size), material, scene, laneX(i) * 1.16 - (target === '#sun' ? 0.25 : 0), 0, z - 0.45 - (i % 2) * 0.35);
      this.inked[this.inked.length - 1][2] = lines;
      paper.userData = { up: bottom + size / 2 + (target === '#sun' ? 2.1 : -0.08), down: bottom - size / 2 - 0.3 };
      this.signs.push(paper);
    });
  }
}

export class MusicBox {
  contextType = 'none' as const;
  parameterNames = ['shot'];

  private shot = 0;
  private quality = 1;
  private drawn = 0;
  private late = 0;
  private canvas!: HTMLCanvasElement;
  private world: Scenery | null = null;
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
    this.world = new Scenery(pictures);
    this.world.scene.background = new Color(PAPER);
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
    this.pose(world);
    this.look();

    renderer.setRenderTarget(picture);
    renderer.render(world.scene, camera);

    for (const [mesh, , ink] of world.inked) mesh.material = ink;
    for (const object of world.plain) object.visible = false;
    const { background } = world.scene;
    world.scene.background = null;
    renderer.setClearColor(0x000000, 0);
    renderer.shadowMap.autoUpdate = false;
    renderer.setRenderTarget(lines);
    // The distance of nothing: far away
    renderer.setClearColor(new Color(0, 0, 1), 1);
    renderer.clear();
    renderer.render(world.scene, camera);
    renderer.shadowMap.autoUpdate = true;
    world.scene.background = background;
    for (const [mesh, toon] of world.inked) mesh.material = toon;
    for (const object of world.plain) object.visible = true;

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
      this.world.scene.traverse(object => {
        if (!(object instanceof Mesh)) return;
        object.geometry.dispose();
        const material = object.material as Material & { map?: Texture | null };
        material.map?.dispose();
        material.dispose();
      });
      this.picture.dispose();
      this.lines.dispose();
      this.ink.dispose();
    }
    this.renderer?.dispose();
    this.renderer = null;
    this.world = null;
  }

  /** The places that the labels in the page are pinned to */
  private pointOf(name: string, world: Scenery): Vector3 | undefined {
    const at = (x: number, y: number, z: number) => new Vector3(x, y, z);
    const pin = (target: string, phase: Phase) => {
      const i = recording.actions.findIndex(action => action.target === target);
      const angle = (recording.actions[i][phase] - this.position()) * RADIANS;
      return at(laneX(i) + SIDE[phase], AXLE.y + Math.sin(angle) * 2.25, AXLE.z + Math.cos(angle) * 2.25);
    };
    const edge = (time: number) => {
      const angle = (time - this.position()) * RADIANS;
      return at(-2.35, AXLE.y + Math.sin(angle) * RADIUS, AXLE.z + Math.cos(angle) * RADIUS);
    };
    const go = world.railOf('#go', 'start').group.position;
    switch (name) {
      case 'clock':
        return at(-5.6, AXLE.y, AXLE.z);
      case 'schedule':
        return at(1.4, AXLE.y + RADIUS, AXLE.z + 0.4);
      case 'operations':
        return at(laneX(3) + SIDE.start, RAIL + 1.6, gateZ(1));
      case 'page':
        return at(2.8, 9.8, -5.7);
      case 'ready-end':
        return pin('#ready', 'end');
      case 'go-start':
        return pin('#go', 'start');
      case 'from':
        return edge(2.9);
      case 'to':
        return edge(3);
      case 'gate-0':
      case 'gate-1':
        return at(go.x, RAIL + 2.05, gateZ(Number(name.slice(-1))));
      default:
        return undefined;
    }
  }

  /** Where the drum stands; in the close-up it goes notch by notch, as the clock of the engine does */
  private position(): number {
    const { shot } = this;
    const drum = track('drum', shot, shot > 2 && shot < 8 ? smooth : x => x);
    if (shot <= 2 || shot >= 3) return drum;
    const [from, to] = [2.4, 2.9];
    const notches = clamp((shot - 2.35) / 0.6) * (to - from) * 10;
    const whole = Math.floor(notches + 1e-6);
    return from + (whole + smooth((notches - whole) * 3)) / 10;
  }

  private pose(world: Scenery): void {
    const { shot } = this;
    const position = this.position();
    world.drum.rotation.x = position * RADIANS;
    const tick = track('tick', shot);
    (world.tick.material as MeshBasicMaterial).opacity = tick * 0.85;
    world.tick.visible = tick > 0;
    // The light goes along with the drum: it covers the part from 2.9 to 3
    world.tick.rotation.set(0, 0, Math.PI / 2);
    (world.tick.parent as Group).rotation.x = (position - 2.9) * RADIANS;

    const alone = track('alone', shot);
    const go = world.railOf('#go', 'start');
    const readyEnd = world.railOf('#ready', 'end');
    for (const rail of world.rails) {
      const { group, tine, cart, at } = rail;
      /** How far the cart is, and how hard the pin pushes the tine */
      let way = clamp((position - at) / 0.7);
      let push = Math.max(0, 1 - Math.abs(position - at - 0.05) / 0.12);
      if (rail === go || rail === readyEnd) {
        const name = rail === go ? 'goStart' : 'readyEnd';
        const starts = TRACKS[name][0][0];
        way = track(name, shot);
        push = Math.max(0, 1 - Math.abs(shot - starts - 0.02) / 0.12);
      }
      tine.rotation.x = 0.16 * smooth(push);
      cart.position.set(0, RAIL + 0.08, mix(CART_REST, CART_END, rail === go ? way : smooth(way)));
      group.position.y = rail === go ? 0 : -SUNK * alone;
    }
    const cartZ = go.cart.position.z;

    recording.actions.forEach((action, i) => {
      const paper = world.signs[i];
      let up = spring((position - action.start - 0.05) / 0.4);
      let down = smooth((position - action.end - 0.05) / 0.2);
      if (action.target === '#ready') down = smooth((shot - 4.62) / 0.12);
      if (action.target === '#go') {
        up = spring((shot - 7 - RUN) / 0.25);
        down = 0;
      }
      if (position < action.start) up = 0;
      paper.position.y = mix(paper.userData.down, paper.userData.up, up * (1 - down));
      paper.rotation.z = (1 - up) * 0.3;
    });

    this.poseGoods(world, cartZ);
  }

  /** Into the cart, out of the cart: at the moments that the panel shows it too */
  private poseGoods({ goods }: Scenery, cartZ: number): void {
    const { shot } = this;
    const inCart = RAIL + 0.44;
    const inHopper = RAIL + 1.1;
    const fall = (from: number, length = 0.09) => {
      const t = clamp((shot - from) / length);
      return t * t;
    };
    const out = (parcel: Mesh, z: number, from: number) => {
      const t = clamp((shot - from) / 0.2);
      parcel.position.set(0, inCart - 2.4 * t * t, z);
      parcel.rotation.x = t * 2;
      parcel.visible = t < 1;
    };
    const { selector, selectedElement, className } = goods;
    for (const parcel of [selector, className]) parcel.rotation.x = 0;

    selector.position.set(0, mix(inHopper, inCart, fall(6 + MERGE)), gateZ(0));
    selector.visible = shot > 6 + MERGE;
    if (shot >= 6 + RUN) out(selector, gateZ(0), 6 + RUN);

    selectedElement.visible = shot >= 6 + RUN;
    selectedElement.position.set(0, mix(RAIL + 1.1, inCart, fall(6 + RUN)), cartZ - 0.17);

    className.position.set(0, mix(inHopper, inCart, fall(7 + MERGE)), gateZ(1) + 0.17 * fall(7 + MERGE));
    className.visible = shot > 7 + MERGE;
    if (shot >= 7 + RUN) out(className, gateZ(1) + 0.17, 7 + RUN);
  }

  /** Puts the camera where the shot wants it, in the part of the page that the texts leave free */
  private look(): void {
    const { camera, shot } = this;
    const size = { width: this.canvas.clientWidth, height: this.canvas.clientHeight };
    const [a, b, t] = between(VIEWS, shot);
    const s = smooth(t);
    const view = (key: 'around' | 'up' | 'width' | 'height') => mix(a[key], b[key], s);
    // A narrow lens is a camera far away: go there evenly, not all at once
    const lens = Math.exp(mix(Math.log(a.lens), Math.log(b.lens), s));

    const wide = size.width > 820;
    const talking = smooth((shot - 5) / 0.4) * (1 - smooth((shot - 8.1) / 0.4));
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
