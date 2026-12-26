/**
 * The drawer of the table, with the actions that have no pin. The one in it is `prizes`: an
 * operation that waits, a loop and a switch. Its cart goes the way that record.mjs wrote down.
 */
import { CubicBezierCurve3, type Curve, type Group, LineCurve3, type Mesh, PlaneGeometry, Vector3 } from 'three';
import recording from '../recording.json';
import { cart, FLOOR, gate } from './box';
import { CYAN, clamp, cutOut, draw, END, GOODS, INK, mix, NIGHT, PALE, START, smooth, spring, textureOf } from './look';
import type { Pose } from './pose';
import { ball, box, tube, type Workshop } from './workshop';

const OPEN = 9.4;
const TRAY = { x: 5.4, z: 4.5, floor: -2.7, middle: 1.6 };
const TRACK = TRAY.floor + 0.2;

const at = (x: number, z: number) => new Vector3(x, 0, z);
type End = readonly [x: number, z: number, headX: number, headZ: number];
const bend = ([x, z, hx, hz]: End, [x2, z2, hx2, hz2]: End) => {
  const pull = Math.hypot(x2 - x, z2 - z) * 0.55;
  return new CubicBezierCurve3(at(x, z), at(x + hx * pull, z + hz * pull), at(x2 - hx2 * pull, z2 - hz2 * pull), at(x2, z2));
};
const [BACK, FRONT] = [-2.5, 2.5];
const PIECES = {
  in: new LineCurve3(at(-5, BACK), at(-3.7, BACK)),
  toLoop: new LineCurve3(at(-3.7, BACK), at(-1.8, BACK)),
  toSelect: new LineCurve3(at(-1.8, BACK), at(-0.2, BACK)),
  toWhen: new LineCurve3(at(-0.2, BACK), at(1.2, BACK)),
  toGold: bend([1.2, BACK, 1, 0], [4.5, 0, 0, 1]),
  fromGold: bend([4.5, 0, 0, 1], [1.2, FRONT, -1, 0]),
  toRibbon: bend([1.2, BACK, 1, 0], [2.6, 0, 0, 1]),
  fromRibbon: bend([2.6, 0, 0, 1], [1.2, FRONT, -1, 0]),
  toEnd: new LineCurve3(at(1.2, FRONT), at(-0.8, FRONT)),
  back: bend([-0.8, FRONT, -1, 0], [-3.2, 0, 0, -1]),
  again: bend([-3.2, 0, 0, -1], [-1.8, BACK, 1, 0]),
  out: bend([-0.8, FRONT, -1, 0], [-5, 3.3, -1, 0]),
};
type Piece = keyof typeof PIECES;

/** Which way the cart goes from one operation to the next, by their index in the list */
const WAYS: Record<string, readonly Piece[]> = {
  '0-1': ['toLoop'],
  '1-2': ['toSelect'],
  '2-3': ['toWhen'],
  '3-4': ['toGold'],
  '4-5': ['fromGold'],
  '5-7': [],
  '3-5': ['toRibbon'],
  '5-6': [],
  '6-7': ['fromRibbon'],
  '7-8': ['toEnd'],
  '8-1': ['back', 'again'],
};
const steps = recording.prizes.operations.map(({ index }) => index);
/** Every stop of the trip: the operation, and the pieces of track that lead to it */
const TRIP = steps.map((index, i) => {
  const pieces: readonly Piece[] | undefined = i === 0 ? ['in'] : WAYS[`${steps[i - 1]}-${index}`];
  if (!pieces) throw new Error(`The drawer has no track from operation ${steps[i - 1]} to ${index}`);
  return { index, pieces: pieces.map((piece): Curve<Vector3> => PIECES[piece]) };
});
TRIP.push({ index: -1, pieces: [PIECES.out] });
/** The number of the stop where an operation runs for the nth time */
export const stop = (index: number, time = 1) => {
  let count = 0;
  return TRIP.findIndex(step => step.index === index && ++count === time) + 1;
};
export const LAST_STOP = TRIP.length;

export class Yard {
  private readonly all: Group;
  private readonly wagon: Group;
  private readonly found: Mesh;
  private readonly lamps: { stop: Mesh; go: Mesh };
  private readonly gold: Mesh;
  private readonly ribbon: Mesh;

  constructor(shop: Workshop) {
    this.all = shop.group(shop.scene, 0, 0, TRAY.middle);
    const still = shop.group(this.all);
    shop.mesh(box(TRAY.x * 2, 0.16, TRAY.z * 2, 0.05), PALE, still, 0, TRAY.floor);
    for (const side of [-1, 1]) shop.mesh(box(0.16, 1.7, TRAY.z * 2, 0.05), START, still, side * TRAY.x, TRAY.floor + 0.8);
    shop.mesh(box(TRAY.x * 2, 1.7, 0.16, 0.05), START, still, 0, TRAY.floor + 0.8, -TRAY.z);
    shop.mesh(box(TRAY.x * 2 + 0.5, 2.1, 0.2, 0.08), START, still, 0, (FLOOR - 0.62) / 2, TRAY.z);
    for (const x of [-3.7, 3.7]) shop.mesh(ball(0.2), END, still, x, -1.75, TRAY.z + 0.25);

    for (const piece of Object.values(PIECES)) {
      const count = Math.max(2, Math.round(piece.getLength() / 0.22));
      for (let i = 0; i < count; i++) {
        const [from, to] = [piece.getPointAt(i / count), piece.getPointAt((i + 1) / count)];
        const length = from.distanceTo(to) + 0.06;
        for (const [w, h, y, color] of [[0.46, 0.1, 0, '#ffffff'], [0.08, 0.05, 0.06, NIGHT]] as const) {
          const part = shop.mesh(box(w, h, length, 0.01), color, still, (from.x + to.x) / 2, TRACK + y, (from.z + to.z) / 2);
          part.rotation.y = Math.atan2(to.x - from.x, to.z - from.z);
        }
      }
    }
    shop.bake(still);

    const gates = [
      [-3.7, BACK, 1, '#c4b5fd', '#ffffff'], // wait
      [-1.8, BACK, 1, CYAN, '#ffffff'], // forEach
      [-0.2, BACK, 1, START, GOODS.selector],
      [1.2, BACK, 1, CYAN, '#ffffff'], // when
      [4.5, 0, 0, START, GOODS.className],
      [2.6, 0, 0, START, GOODS.className],
      [1.2, FRONT, 1, CYAN, '#ffffff'], // endWhen
      [-0.8, FRONT, 1, CYAN, '#ffffff'], // endForEach
    ] as const;
    for (const [x, z, turned, color, own] of gates) {
      const one = shop.group(this.all, x, TRACK, z);
      one.rotation.y = (turned * Math.PI) / 2;
      gate(shop, one, 0, color, own, 0);
      shop.bake(one);
    }

    const signal = shop.group(this.all, -2.95, TRACK, BACK - 0.95);
    shop.mesh(tube(0.05, 0.05, 1.6, 12), INK, signal, 0, 0.8);
    shop.mesh(box(0.34, 0.8, 0.26), INK, signal, 0, 1.9);
    shop.bake(signal);
    this.lamps = {
      stop: shop.mesh(ball(0.13), '#ef4444', signal, 0, 2.08, 0.14),
      go: shop.mesh(ball(0.13), '#4ade80', signal, 0, 1.72, 0.14),
    };

    const medal = (color: string, text: string) =>
      cutOut(256, 330, pen => {
        pen.strokeStyle = INK;
        pen.lineWidth = 10;
        for (const [side, shade] of [[-1, END], [1, '#818cf8']] as const) {
          pen.fillStyle = shade;
          pen.beginPath();
          pen.moveTo(128 + side * 14, 10);
          pen.lineTo(128 + side * 74, 10);
          pen.lineTo(128 + side * 24, 150);
          pen.lineTo(128 - side * 26, 150);
          pen.closePath();
          pen.fill();
          pen.stroke();
        }
        pen.fillStyle = color;
        pen.beginPath();
        pen.arc(128, 212, 100, 0, Math.PI * 2);
        pen.fill();
        pen.stroke();
        pen.fillStyle = INK;
        pen.font = '800 130px Sansita, sans-serif';
        pen.textAlign = 'center';
        pen.textBaseline = 'middle';
        pen.fillText(text, 128, 222);
      });
    this.gold = shop.paper(medal(START, '1'), 1.05, this.all, 4.5, 0, 1.15);
    this.ribbon = shop.paper(medal('#e0e7ff', '2'), 1.05, this.all, 2.6, 0, 1.15);

    this.wagon = cart(shop, this.all, '#818cf8');
    shop.mesh(box(0.26, 0.2, 0.26, 0.04), START, this.wagon, 0, 0.34, 0.2);
    this.found = shop.mesh(box(0.27, 0.27, 0.27, 0.04), CYAN, this.wagon, 0, 0.36, -0.17);

    // The name of the machine is on the front of the drawer
    const plate = draw(1024, 256, pen => {
      pen.fillStyle = '#fff';
      pen.fillRect(0, 0, 1024, 256);
      pen.fillStyle = INK;
      pen.font = '800 150px Sansita, sans-serif';
      pen.textAlign = 'center';
      pen.textBaseline = 'middle';
      pen.fillText(`Eligius ${recording.eligius}`, 512, 136);
    });
    shop.mesh(box(4.4, 1.2, 0.1, 0.04), '#ffffff', this.all, 0, -1.72, TRAY.z + 0.13);
    shop.mesh(new PlaneGeometry(4.1, 1.02), shop.toon('#ffffff', textureOf(plate)), this.all, 0, -1.72, TRAY.z + 0.19);
  }

  /** Where the gate of an operation stands, above its hopper */
  above(x: number, z: number, high = 2.1): Vector3 {
    return new Vector3(x, TRACK + high, z + this.all.position.z);
  }

  pose({ drawer, yard }: Pose): void {
    this.all.position.z = TRAY.middle + OPEN * drawer;
    const trip = clamp(yard.at, 0, TRIP.length - 0.0001);
    const { pieces } = TRIP[Math.floor(trip)];
    const part = (trip % 1) * pieces.length;
    let piece = pieces[Math.min(pieces.length - 1, Math.floor(part))];
    let way = part % 1;
    if (!piece) {
      // Two operations at the same gate
      const before = TRIP.slice(0, Math.floor(trip)).reverse().find(step => step.pieces.length);
      piece = before?.pieces[before.pieces.length - 1] as Curve<Vector3>;
      way = 1;
    }
    const [spot, ahead] = [piece.getPointAt(way), piece.getTangentAt(way)];
    this.wagon.position.set(spot.x, TRACK + 0.08, spot.z);
    this.wagon.rotation.y = Math.atan2(ahead.x, ahead.z);
    this.found.visible = trip >= stop(2);
    this.lamps.stop.scale.setScalar(mix(1.25, 0.6, yard.go));
    this.lamps.go.scale.setScalar(mix(0.6, 1.25, yard.go));
    for (const [medal, up] of [[this.gold, yard.gold], [this.ribbon, yard.ribbon]] as const) {
      medal.visible = up > 0.01;
      medal.position.y = TRACK + mix(0, 1.25, spring(up));
      medal.scale.setScalar(Math.max(0.01, smooth(up * 3)));
    }
  }
}
