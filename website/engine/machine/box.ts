/**
 * The music box itself: the table, the drum with its pins, the rails with their gates and carts,
 * and the page in its puppet booth. What is on the drum and which gates stand along the rails comes
 * from recording.json.
 */
import { type Group, type InstancedMesh, Matrix4, Mesh, MeshBasicMaterial, ExtrudeGeometry, Shape, type Texture, Vector3, CylinderGeometry, DoubleSide } from 'three';
import recording from '../recording.json';
import { CYAN, clamp, cutOut, draw, END, GOODS, INK, mix, NIGHT, PALE, ramp, sign, smooth, spring, START, sun, textureOf } from './look';
import type { Pose } from './pose';
import { box, tube, type Workshop } from './workshop';

export const RADIUS = 1.9;
export const AXLE = new Vector3(0, 3.1, -3);
/** Seconds in one turn: a little more than the program, so that its end does not touch its start */
export const TURN = 8;
export const RADIANS = (Math.PI * 2) / TURN;
export const LANE = 1.5;
export const LENGTH = recording.actions.length * LANE + 1.3;
export const laneX = (i: number) => (i - (recording.actions.length - 1) / 2) * LANE;
/** Start operations left in the lane, end operations right */
export const SIDE = { start: -0.33, end: 0.33 } as const;
export type Phase = keyof typeof SIDE;

export const RAIL = 0.95;
const FIRST_GATE = 1.5;
const GATE_STEP = 2.2;
export const gateZ = (i: number) => FIRST_GATE + i * GATE_STEP;
const CART_REST = -0.1;
const CART_END = 5.2;
/** How far along the rail a cart is when it stands in a gate */
export const stopAt = (gate: number) => (gateZ(gate) - CART_REST) / (CART_END - CART_REST);
/** How far a rail that is not looked at goes down into the table */
const SUNK = 2.95;
export const FLOOR = -3;
/** The page: how far back it stands, and how high its stage is */
export const STAGE = { z: -5.9, bottom: 5.1, width: 9.6, height: 4.2 };

export interface Rail {
  name: string;
  phase: Phase;
  at: number;
  group: Group;
  tine: Group;
  cart: Group;
}

export interface Sign {
  target: string;
  group: Group;
  /** The sign in every language it has */
  papers: Mesh[];
  up: number;
  down: number;
}

/** A gate: an operation, with the data of its own in the hopper on top */
export function gate(shop: Workshop, parent: Group, z: number, color: string, own: string, y = RAIL): void {
  for (const side of [-1, 1]) shop.mesh(box(0.07, 1.25, 0.16, 0.03), NIGHT, parent, 0, y + 0.62, z + side * 0.46);
  shop.mesh(box(0.42, 0.16, 1.16, 0.06), NIGHT, parent, 0, y + 1.28, z);
  const hopper = shop.mesh(new CylinderGeometry(0.34, 0.16, 0.36, 4, 1, true), color, parent, 0, y + 1.55, z);
  hopper.rotation.y = Math.PI / 4;
  // The operation's own data, from the configuration. It stays here: every run gets a copy
  shop.mesh(box(0.27, 0.27, 0.27, 0.04), own, parent, 0, y + 1.72, z);
}

export function cart(shop: Workshop, parent: Group, wall: string): Group {
  const made = shop.group(parent);
  shop.mesh(box(0.4, 0.06, 0.8, 0.02), wall, made, 0, 0.2);
  shop.mesh(box(0.04, 0.2, 0.8, 0.02), wall, made, 0.18, 0.3);
  shop.mesh(box(0.04, 0.2, 0.8, 0.02), wall, made, -0.18, 0.3);
  shop.mesh(box(0.4, 0.3, 0.05, 0.02), wall, made, 0, 0.33, 0.39);
  shop.mesh(box(0.4, 0.3, 0.05, 0.02), wall, made, 0, 0.33, -0.39);
  for (const z of [-0.24, 0.24]) {
    for (const side of [-1, 1]) {
      const wheel = shop.mesh(tube(0.11, 0.11, 0.05, 20), INK, made, side * 0.17, 0.11, z);
      wheel.rotation.z = Math.PI / 2;
    }
  }
  return shop.bake(made);
}

type Bar = readonly [lane: number, start: number, end: number];

/** The paper around a drum: a line for every tick, a thick one and its number for every second */
function drumPaper(bars: readonly Bar[], tint: string, soft: string) {
  const unit = 168;
  const round = 2 * Math.PI * RADIUS;
  return draw(Math.round(LENGTH * unit), Math.round(round * unit), pen => {
    const { width, height } = pen.canvas;
    pen.fillStyle = PALE;
    pen.fillRect(0, 0, width, height);
    const y = (time: number) => height * (1 - time / TURN);
    for (let i = 0; i < recording.actions.length; i++) {
      pen.fillStyle = i % 2 ? soft : '#ffffff';
      pen.fillRect((laneX(i) + LENGTH / 2 - LANE / 2) * unit, 0, LANE * unit, height);
    }
    // While the action is active
    pen.fillStyle = tint;
    for (const [lane, start, end] of bars) {
      pen.fillRect((laneX(lane) + LENGTH / 2 - 0.56) * unit, y(end), 1.12 * unit, y(start) - y(end));
    }
    for (let tick = 0; tick < TURN * 10; tick++) {
      const second = tick % 10 === 0;
      const at = height - (tick / (TURN * 10)) * height;
      pen.fillStyle = second ? NIGHT : '#a5b4fc';
      const thick = second ? 7 : 3;
      pen.fillRect(0, at - thick / 2, width, thick);
      if (second) {
        pen.font = `800 ${0.5 * unit}px Sansita, sans-serif`;
        pen.textBaseline = 'bottom';
        pen.textAlign = 'center';
        for (const x of [0.32 * unit, width - 0.32 * unit]) pen.fillText(String(tick / 10), x, at - 4);
      }
    }
  });
}

/** The schedule of this page itself: too many actions for lanes, so they lie side by side */
function ownPaper(own: { duration: number; actions: readonly (readonly [number, number])[] }) {
  const lanes: number[] = [];
  const placed = own.actions.map(([start, end]) => {
    let lane = lanes.findIndex(free => free <= start);
    if (lane < 0) lane = lanes.length;
    lanes[lane] = end;
    return [lane, start, end] as const;
  });
  return draw(1480, 2005, pen => {
    const { width, height } = pen.canvas;
    pen.fillStyle = '#ffffff';
    pen.fillRect(0, 0, width, height);
    const wide = (width - 80) / lanes.length;
    const y = (time: number) => height * (1 - time / own.duration);
    for (let second = 0; second < own.duration; second += 5) {
      pen.fillStyle = second % 60 ? '#e0e7ff' : NIGHT;
      pen.fillRect(0, y(second) - 1, width, second % 60 ? 2 : 5);
    }
    const colors = [START, '#a5b4fc', END, CYAN, '#c4b5fd', '#fb923c'];
    placed.forEach(([lane, start, end], i) => {
      pen.fillStyle = colors[i % colors.length];
      pen.fillRect(40 + lane * wide + 2, y(end) + 1, wide - 4, Math.max(3, y(start) - y(end) - 2));
    });
  });
}

export class MusicBoxParts {
  readonly drum: Group;
  /** The drum of another timeline */
  readonly other: Group;
  readonly rails: Rail[] = [];
  readonly signs: Sign[] = [];
  readonly booth: Group;
  readonly tick: Mesh;
  /** Marks the place on the drum that a jump goes to */
  readonly target: Mesh;
  readonly hand: Group;
  readonly flags: Group;
  readonly puffs: Mesh[] = [];
  /** The goods of the followed run: in the hopper of their gate, in the cart, or gone */
  readonly goods: Record<string, Mesh> = {};
  private readonly pins: InstancedMesh[] = [];
  private readonly body: Mesh;
  private readonly papers: { race: Texture; own: Texture };
  private light = [0, 0];

  constructor(
    private readonly shop: Workshop,
    pictures: Record<string, HTMLImageElement>,
    own: { duration: number; actions: readonly (readonly [number, number])[] }
  ) {
    this.table();
    const { actions } = recording;
    const race = textureOf(
      drumPaper(actions.map((action, i) => [i, action.start, action.end ?? recording.duration] as const), '#c7d2fe', '#eef2ff')
    );
    this.drum = shop.group(shop.scene, AXLE.x, AXLE.y, AXLE.z);
    this.body = this.cylinder(this.drum, race);
    this.papers = { race, own: this.around(textureOf(ownPaper(own))) };
    this.pins.push(
      this.pinned(this.drum, 'start', actions.map((action, i) => [i, action.start])),
      this.pinned(this.drum, 'end', actions.flatMap((action, i) => (action.end === null ? [] : [[i, action.end] as const])))
    );
    this.flags = this.namedPlaces();
    this.hand = shop.group(shop.scene, LENGTH / 2 + 0.16, AXLE.y, AXLE.z);
    shop.mesh(box(0.07, 0.1, RADIUS + 0.55, 0.03), CYAN, this.hand, 0, 0, (RADIUS + 0.55) / 2);
    shop.mesh(tube(0.26, 0.26, 0.12), CYAN, this.hand).rotation.z = Math.PI / 2;
    shop.bake(this.hand);

    // Another timeline: other actions on another drum
    this.other = shop.group(shop.scene, AXLE.x, 30, AXLE.z);
    const bars = [[0, 0.4, 2.2], [1, 1.2, 5], [3, 2.6, 4.2], [4, 3.4, 6.4]] as const;
    this.cylinder(this.other, textureOf(drumPaper(bars, '#fbcfe8', '#fdf2f8')));
    this.pinned(this.other, 'start', bars.map(([lane, start]) => [lane, start]));
    this.pinned(this.other, 'end', bars.map(([lane, , end]) => [lane, end]));

    recording.actions.forEach((action, i) => {
      this.rail(i, 'start', action.start, action.startOperations);
      this.rail(i, 'end', action.end ?? Number.POSITIVE_INFINITY, action.endOperations);
    });
    this.booth = this.page(pictures);

    this.tick = this.band(START);
    this.target = this.band(CYAN);
    const go = this.railOf('#go', 'start');
    for (const key of Object.keys(GOODS)) {
      this.goods[key] = shop.mesh(box(0.27, 0.27, 0.27, 0.04), GOODS[key], go.group);
    }
    for (let i = 0; i < 6; i++) this.puffs.push(shop.mesh(tube(0.3, 0.3, 0.3, 14), '#ffffff', shop.scene));
  }

  railOf(target: string, phase: Phase): Rail {
    const rail = this.rails.find(({ name }) => name === `${phase} ${target}`);
    if (!rail) throw new Error(`No rail for the ${phase} of ${target}`);
    return rail;
  }

  private table() {
    const { shop } = this;
    const still = shop.group();
    const depth = 12.6;
    shop.mesh(box(12.6, -FLOOR, depth, 0.35), NIGHT, still, 0, FLOOR / 2, -0.4);
    shop.mesh(box(13, 0.22, depth + 0.4, 0.1), START, still, 0, -0.42, -0.4);
    for (const side of [-1, 1]) {
      shop.mesh(box(0.35, AXLE.y + 0.7, 1.5, 0.16), NIGHT, still, side * (LENGTH / 2 + 0.75), (AXLE.y + 0.7) / 2, AXLE.z);
    }
    shop.bake(still);
  }

  /** The cylinder's own seam and direction, turned to the front: angle 0 is where the tines are */
  private around(paper: Texture): Texture {
    paper.center.set(0.5, 0.5);
    paper.rotation = -Math.PI / 2;
    return paper;
  }

  private cylinder(drum: Group, paper: Texture): Mesh {
    const { shop } = this;
    const body = shop.mesh(tube(RADIUS, RADIUS, LENGTH, 96, true), shop.toon('#ffffff', this.around(paper)), drum);
    body.rotation.z = Math.PI / 2;
    for (const side of [-1, 1]) {
      shop.mesh(tube(RADIUS, RADIUS, 0.05, 96), PALE, drum, (side * LENGTH) / 2).rotation.z = Math.PI / 2;
    }
    shop.mesh(tube(0.16, 0.16, LENGTH + 2.6, 20), START, drum).rotation.z = Math.PI / 2;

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
    const wheel = shop.mesh(new ExtrudeGeometry(teeth, { depth: 0.2, bevelEnabled: false }), START, drum, -LENGTH / 2 - 0.36);
    wheel.rotation.y = Math.PI / 2;
    shop.mesh(box(0.16, 1.5, 0.3), START, drum, -LENGTH / 2 - 1.25, 0.62);
    shop.mesh(tube(0.15, 0.15, 0.7, 20), END, drum, -LENGTH / 2 - 1.6, 1.22).rotation.z = Math.PI / 2;
    shop.bake(drum);
    return body;
  }

  /** The pins: where an action starts, and where it ends */
  private pinned(drum: Group, phase: Phase, at: readonly (readonly [lane: number, time: number])[]): InstancedMesh {
    const pins = this.shop.many(tube(0.1, 0.13, 0.32, 20), phase === 'start' ? START : END, drum, at.length);
    const place = new Matrix4();
    at.forEach(([lane, time], i) => {
      const angle = time * RADIANS;
      // From straight up to the angle of the pin, counted from the front
      place.makeRotationX(Math.PI / 2 - angle);
      place.setPosition(laneX(lane) + SIDE[phase], Math.sin(angle) * (RADIUS + 0.14), Math.cos(angle) * (RADIUS + 0.14));
      pins.setMatrixAt(i, place);
    });
    return pins;
  }

  /** The routes: a flag on every place that has a name */
  private namedPlaces(): Group {
    const { shop } = this;
    const flags = shop.group(this.drum);
    for (const { name, position } of recording.routes) {
      const flag = shop.group(flags, -LENGTH / 2 + 0.95);
      flag.rotation.x = -position * RADIANS;
      const pole = shop.mesh(tube(0.035, 0.035, 1.3, 8), INK, flag, 0, 0, RADIUS + 0.65);
      pole.rotation.x = Math.PI / 2;
      const text = `#/${name}`;
      const canvas = draw(text.length * 62 + 70, 170, pen => {
        pen.fillStyle = CYAN;
        pen.strokeStyle = INK;
        pen.lineWidth = 12;
        pen.beginPath();
        pen.roundRect(6, 6, pen.canvas.width - 12, 158, 20);
        pen.fill();
        pen.stroke();
        pen.fillStyle = INK;
        pen.font = '700 100px "Courier Prime", monospace';
        pen.textAlign = 'center';
        pen.textBaseline = 'middle';
        pen.fillText(text, pen.canvas.width / 2, 92);
      });
      const width = (canvas.width / canvas.height) * 0.56;
      // Its paper stands across the pole, so that it can be read when it comes over the top
      const paper = shop.paper(canvas, width, flag, width / 2, 0, RADIUS + 1.05);
      paper.rotation.x = Math.PI / 2;
    }
    return flags;
  }

  /** A band of light over the drum */
  private band(color: string): Mesh {
    const { shop } = this;
    const mesh = shop.bare(
      new Mesh(
        new CylinderGeometry(RADIUS + 0.03, RADIUS + 0.03, LENGTH, 6, 1, true, 0, 0.1),
        new MeshBasicMaterial({ color, transparent: true, opacity: 0, side: DoubleSide, depthWrite: false })
      ),
      shop.group(shop.scene, AXLE.x, AXLE.y, AXLE.z)
    );
    mesh.rotation.z = Math.PI / 2;
    return mesh;
  }

  private rail(action: number, phase: Phase, at: number, operations: string[]) {
    const { shop } = this;
    const color = phase === 'start' ? START : END;
    const x = laneX(action) + SIDE[phase];
    const tine = shop.group(shop.scene, x, 0.05, AXLE.z + RADIUS + 0.42);
    // Its tip is right under the line where the pins come by
    const tip = AXLE.y - 0.2;
    shop.mesh(box(0.4, tip, 0.1, 0.05), '#ffffff', tine, 0, tip / 2);
    shop.mesh(box(0.4, 0.16, 0.42, 0.06), color, tine, 0, tip - 0.03, -0.1);
    shop.bake(tine);

    const group = shop.group(shop.scene, x);
    const length = CART_END - CART_REST + 0.7;
    const middle = (CART_END + CART_REST) / 2;
    shop.mesh(box(0.46, 0.1, length, 0.04), '#ffffff', group, 0, RAIL, middle);
    shop.mesh(box(0.08, 0.05, length, 0.02), color, group, 0, RAIL + 0.06, middle);
    for (const z of [CART_REST, gateZ(0) + GATE_STEP / 2, CART_END]) {
      shop.mesh(box(0.12, RAIL, 0.12, 0.02), NIGHT, group, 0, RAIL / 2, z);
    }
    operations.forEach((name, i) => gate(shop, group, gateZ(i), color, name === 'selectElement' ? GOODS.selector : GOODS.className));
    shop.bake(group);
    const { target } = recording.actions[action];
    this.rails.push({ name: `${phase} ${target}`, phase, at, group, tine, cart: cart(shop, group, phase === 'start' ? '#818cf8' : '#c4b5fd') });
  }

  /** The page: a browser window on a puppet booth, and what the program shows in it */
  private page(pictures: Record<string, HTMLImageElement>): Group {
    const { shop } = this;
    const booth = shop.group();
    const still = shop.group(booth);
    const { width, height, z, bottom } = STAGE;
    shop.mesh(box(width + 0.7, bottom, 0.4, 0.12), NIGHT, still, 0, bottom / 2, z);
    shop.mesh(box(width + 0.3, height + 0.4, 0.2, 0.1), '#ffffff', still, 0, bottom + height / 2, z - 1.4);
    for (const side of [-1, 1]) shop.mesh(box(0.35, height + 0.6, 1.7, 0.1), NIGHT, still, side * (width / 2 + 0.18), bottom + height / 2, z - 0.7);
    shop.mesh(box(width + 0.7, 0.75, 1.7, 0.14), NIGHT, still, 0, bottom + height + 0.35, z - 0.7);
    [END, START, CYAN].forEach((color, i) => {
      const dot = shop.mesh(tube(0.14, 0.14, 0.06), color, still, -width / 2 + 0.2 + i * 0.42, bottom + height + 0.35, z + 0.17);
      dot.rotation.x = Math.PI / 2;
    });
    shop.bake(still);

    const picture = (name: string) =>
      cutOut(640, 640, pen => {
        const image = pictures[name];
        const scale = Math.min(600 / image.naturalWidth, 600 / image.naturalHeight);
        const [w, h] = [image.naturalWidth * scale, image.naturalHeight * scale];
        pen.drawImage(image, (640 - w) / 2, 640 - h, w, h);
      });
    const words = Object.values(recording.locales);
    const papers: Record<string, () => HTMLCanvasElement[]> = {
      '#sun': () => [sun()],
      '#ready': () => words.map(({ ready }) => sign(ready, '#c7d2fe')),
      '#go': () => words.map(({ go }) => sign(go, START)),
      '#hare': () => [picture('hare')],
      '#tortoise': () => [picture('tortoise')],
    };
    recording.actions.forEach(({ target }, i) => {
      const size = target === '#go' ? 2.7 : target === '#sun' ? 1.7 : 2.3;
      const group = shop.group(booth, laneX(i) * 1.16 - (target === '#sun' ? 0.25 : 0), 0, z - 0.45 - (i % 2) * 0.35);
      this.signs.push({
        target,
        group,
        papers: papers[target]().map(canvas => shop.paper(canvas, size, group)),
        up: bottom + size / 2 + (target === '#sun' ? 2.1 : -0.08),
        down: bottom - size / 2 - 0.3,
      });
    });
    return booth;
  }

  /** The place of a moment on the drum, `out` from its surface */
  onDrum(time: number, position: number, x: number, out = 0): Vector3 {
    const angle = (time - position) * RADIANS;
    return new Vector3(x, this.drum.position.y + Math.sin(angle) * (RADIUS + out), AXLE.z + Math.cos(angle) * (RADIUS + out));
  }

  /** A band of light from one moment to another, at the place the drum has turned it to */
  private shine(band: Mesh, opacity: number, from: number, to: number, position: number, key: 0 | 1) {
    (band.material as MeshBasicMaterial).opacity = opacity * 0.85;
    const holder = band.parent as Group;
    holder.visible = opacity > 0.01;
    if (!holder.visible) return;
    const width = Math.max(0.02, to - from);
    if (this.light[key] !== width) {
      this.light[key] = width;
      band.geometry.dispose();
      band.geometry = new CylinderGeometry(RADIUS + 0.03, RADIUS + 0.03, LENGTH, Math.ceil(width * 12) + 4, 1, true, 0, width * RADIANS);
    }
    holder.rotation.x = (position - from) * RADIANS;
    holder.position.y = this.drum.position.y;
  }

  pose(pose: Pose): void {
    const { position } = pose;
    /** Where in the program the drum is: after a turn it starts over */
    const time = position - Math.floor(position / TURN) * TURN;
    const own = pose.own !== null;
    const { drum, other } = this;
    drum.rotation.x = own ? (pose.own as number) * Math.PI * 2 : position * RADIANS;
    drum.position.y = AXLE.y + pose.lift;
    drum.visible = pose.lift < 11;
    const paper = own ? this.papers.own : this.papers.race;
    const material = this.body.material as { map?: Texture | null } & Mesh['material'];
    material.map = paper;
    for (const pins of this.pins) pins.visible = !own;
    other.position.y = AXLE.y + pose.other;
    other.visible = pose.other < 11;
    other.rotation.x = pose.otherAt * RADIANS;

    this.flags.visible = pose.flags > 0.01 && !own;
    this.flags.children.forEach((flag, i) => {
      flag.scale.setScalar(Math.max(0.001, spring(pose.flags * 1.6 - i * 0.3)));
    });
    this.hand.visible = pose.frame !== null;
    this.hand.rotation.x = -((pose.frame ?? 0) - position) * RADIANS;

    this.shine(this.tick, pose.tick, pose.tickFrom, pose.tickTo, time, 0);
    this.shine(this.target, pose.target, pose.targetAt - 0.05, pose.targetAt + 0.05, time, 1);

    this.booth.scale.set(1, Math.max(0.001, pose.booth), 1);
    this.booth.visible = pose.booth > 0.01;

    for (const rail of this.rails) {
      const { group, tine, cart: wagon, at, name } = rail;
      /** How far the cart is, and how hard the pin pushes the tine */
      let way = smooth((time - at) / 0.7);
      let push = Math.max(0, 1 - Math.abs(time - at - 0.05) / 0.12);
      const own_ = pose.ways[name];
      if (own_) [way, push] = own_;
      tine.rotation.x = 0.16 * smooth(push);
      wagon.position.set(0, RAIL + 0.08, mix(CART_REST, CART_END, way));
      wagon.rotation.set(0, 0, 0);
      const down = pose.alone.includes(name) ? pose.sunk : Math.max(pose.sunk, pose.sunkOthers);
      group.position.y = -SUNK * down;
      tine.visible = pose.lift < 1 || pose.other < 1;
    }

    recording.actions.forEach((action, i) => {
      const { target, group, papers, up: high, down: low } = this.signs[i];
      let up = spring((time - action.start - 0.05) / 0.4);
      let down = action.end === null ? smooth((time - 7.6) / 0.3) : smooth((time - action.end - 0.05) / 0.2);
      if (time < action.start) up = 0;
      const override = pose.signs[target];
      if (override !== undefined) [up, down] = [override, 0];
      group.position.y = mix(low, high, up * (1 - down));
      group.rotation.z = (1 - up) * 0.3;
      group.position.x = laneX(i) * 1.16 - (target === '#sun' ? 0.25 : 0) + (target === '#hare' ? pose.glide : 0);
      if (papers.length > 1) {
        // Another language: the sign turns around
        const turn = clamp(pose.language * 1.4 - (target === '#go' ? 0.4 : 0));
        const other_ = turn > 0.5;
        papers.forEach((paper_, k) => {
          paper_.visible = k === Number(other_);
          paper_.scale.x = Math.max(0.03, Math.abs(Math.cos(smooth(turn) * Math.PI)));
        });
      }
    });
    this.poseGoods(pose);
    this.poseDerailed(pose);
  }

  /** The hare's cart stops in its first gate and falls over */
  private poseDerailed({ derailed }: Pose): void {
    const { cart: wagon, group } = this.railOf('#hare', 'start');
    const fall = ramp(derailed, 0.25, 0.6);
    if (derailed > 0) {
      wagon.position.x = 0.34 * fall;
      wagon.position.y -= 0.12 * fall;
      wagon.rotation.z = -1.1 * spring(fall);
      wagon.rotation.y = 0.5 * fall;
    }
    this.puffs.forEach((puff, i) => {
      const t = clamp((derailed - 0.2 - i * 0.05) / 0.6);
      puff.visible = t > 0 && t < 1;
      const angle = (i / 6) * Math.PI * 2;
      puff.position.set(group.position.x + Math.cos(angle) * t * 0.9, RAIL + 0.5 + t * 1.5, gateZ(0) + Math.sin(angle) * t * 0.8);
      puff.scale.setScalar(Math.sin(t * Math.PI) * (1 - i * 0.08));
      puff.rotation.set(angle, angle, 0);
    });
  }

  /** Into the cart, out of the cart: at the moments that the panel shows it too */
  private poseGoods({ goods }: Pose): void {
    const cartZ = this.railOf('#go', 'start').cart.position.z;
    const inCart = RAIL + 0.44;
    const inHopper = RAIL + 1.1;
    const { selector, selectedElement, className } = this.goods;
    const fall = (t: number) => clamp(t) * clamp(t);
    const place = (parcel: Mesh, into: number, out: number, z: number) => {
      parcel.visible = into > 0 && out < 1;
      parcel.position.set(0, mix(inHopper, inCart, fall(into)) - 2.4 * fall(out), z);
      parcel.rotation.x = clamp(out) * 2;
    };
    place(selector, goods.selector, goods.selectorOut, gateZ(0));
    place(selectedElement, goods.selectedElement, 0, cartZ - 0.17);
    place(className, goods.className, goods.classNameOut, gateZ(1) + 0.17 * fall(goods.className));
  }
}
