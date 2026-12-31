/** The event bus: speaking tubes that meet in one pot. A message is a lump in a tube. */
import { CatmullRomCurve3, type Group, type Mesh, TubeGeometry, Vector3 } from 'three';
import { FLOOR, type MusicBoxParts, STAGE } from './box';
import { CYAN, cutOut, END, INK, mix, NIGHT, START, spring } from './look';
import { THEIR_POT } from './neighbour';
import type { Pose } from './pose';
import { ball, box, tube, type Workshop } from './workshop';

const POT = new Vector3(8.3, 2.1, 1.2);
const from = (...points: readonly (readonly [number, number, number])[]) =>
  new CatmullRomCurve3([POT.clone(), ...points.map(([x, y, z]) => new Vector3(x, y, z))]);
const TUBES: Record<string, { way: CatmullRomCurve3; color: string }> = {
  engine: { way: from([8.4, 4.2, -0.2], [7.6, 5, -2.2], [6.4, 4, -3], [5.6, 3.6, -3]), color: START },
  page: { way: from([9.2, 5, -1], [8.4, 9.2, -4.6], [6.4, 10.6, -6.4], [4.4, 10.1, -6.5]), color: CYAN },
  rails: { way: from([7.6, 3.6, 2.6], [6, 4.2, 3.4], [4.6, 3.7, 3.6]), color: END },
  drawer: { way: from([8.9, 0.6, 3.4], [7.6, -0.9, 6.4], [5.6, -1.6, 6.5]), color: '#fb923c' },
  you: { way: from([10, 1.9, 2.6], [11.2, 2.4, 4.4], [11, 3.4, 5.6]), color: '#c4b5fd' },
};
/** To the pot of the other window */
const LINK = { way: from([9.6, 3.9, 1.4], [12, 4.6, 1.2], [14.2, 3.4, 0.8], THEIR_POT), color: '#86efac' };
const WAYS = { ...TUBES, link: LINK };
const LUMPS = 8;

export class Tubes {
  private readonly all: Group;
  private readonly lumps: Mesh[] = [];
  private readonly gadgets: { group: Group; high: number }[] = [];
  private readonly hand: Mesh;
  private readonly link: Mesh;
  /** The tube for your code, which steps aside for the one to the other window */
  private readonly yours: Group;

  constructor(
    private readonly shop: Workshop,
    private readonly parts: MusicBoxParts
  ) {
    this.all = shop.group();
    const still = shop.group(this.all);
    shop.mesh(tube(0.5, 1, POT.y - FLOOR - 0.6), NIGHT, still, POT.x, (FLOOR + POT.y - 0.6) / 2, POT.z);
    shop.mesh(ball(1.05), START, still, POT.x, POT.y, POT.z);
    shop.mesh(tube(1.15, 1.15, 0.22, 40), INK, still, POT.x, POT.y, POT.z);
    this.yours = shop.group(this.all);
    for (const { way, color } of Object.values(TUBES)) {
      const parent = way === TUBES.you.way ? this.yours : still;
      shop.mesh(new TubeGeometry(way, 48, 0.17, 12), color, parent);
      // Every tube ends in a horn
      const [end, ahead] = [way.getPointAt(1), way.getTangentAt(1)];
      const wide = way === TUBES.you.way ? 1.25 : 0.5;
      const horn = shop.mesh(tube(wide, 0.17, wide * 1.5, 28, true), color, parent);
      horn.position.copy(end).addScaledVector(ahead, wide * 0.7);
      horn.quaternion.setFromUnitVectors(new Vector3(0, 1, 0), ahead);
    }
    shop.bake(still);
    shop.bake(this.yours);
    this.link = shop.mesh(new TubeGeometry(LINK.way, 48, 0.17, 12), LINK.color, this.all);
    for (let i = 0; i < LUMPS; i++) this.lumps.push(shop.mesh(ball(0.36), '#ffffff', this.all));

    this.gadget('#ready', 0, CYAN);
    this.gadget('#go', -0.45, CYAN);
    this.gadget('#go', 0.45, '#c4b5fd');

    this.hand = shop.paper(
      cutOut(420, 520, pen => {
        pen.fillStyle = '#ffffff';
        pen.strokeStyle = INK;
        pen.lineWidth = 16;
        pen.lineJoin = 'round';
        pen.beginPath();
        pen.moveTo(130, 60);
        pen.bezierCurveTo(130, 10, 200, 10, 200, 60);
        pen.lineTo(200, 230);
        pen.bezierCurveTo(230, 190, 270, 210, 272, 250);
        pen.bezierCurveTo(300, 220, 336, 240, 336, 280);
        pen.bezierCurveTo(366, 256, 396, 280, 394, 320);
        pen.bezierCurveTo(392, 420, 360, 440, 350, 505);
        pen.lineTo(170, 505);
        pen.bezierCurveTo(150, 440, 80, 400, 40, 320);
        pen.bezierCurveTo(20, 270, 80, 250, 130, 320);
        pen.closePath();
        pen.fill();
        pen.stroke();
      }),
      2.1,
      shop.scene
    );
  }

  /** A controller: it sits on its element, and has an ear for the tubes */
  private gadget(target: string, x: number, color: string) {
    const { shop, parts } = this;
    const sign = parts.signs.find(({ target: other }) => other === target);
    if (!sign) return;
    const size = target === '#go' ? 2.7 : 2.3;
    const high = size * 0.42;
    const group = shop.group(sign.group, x, high, 0.05);
    shop.mesh(box(0.6, 0.46, 0.4, 0.1), color, group, 0, 0.23);
    for (const side of [-1, 1]) {
      shop.mesh(ball(0.1), '#ffffff', group, side * 0.14, 0.28, 0.18);
      shop.mesh(ball(0.05), INK, group, side * 0.14, 0.28, 0.27);
    }
    shop.mesh(tube(0.03, 0.03, 0.34, 8), INK, group, 0.14, 0.6);
    const ear = shop.mesh(tube(0.2, 0.05, 0.26, 18, true), END, group, 0.14, 0.82);
    ear.rotation.z = -0.5;
    shop.bake(group);
    this.gadgets.push({ group, high });
  }

  /** The end of a tube, for a label */
  end(name: string): Vector3 {
    if (name === 'link') return LINK.way.getPointAt(0.5).add(this.all.position);
    return TUBES[name].way.getPointAt(0.9).add(this.all.position);
  }
  get pot(): Vector3 {
    return POT.clone().add(this.all.position);
  }

  pose({ tubes, messages, gadgets, hand, neighbour }: Pose): void {
    this.all.visible = tubes > 0.01;
    this.all.position.y = mix(17, 0, tubes);
    this.link.visible = neighbour.up > 0.99;
    // It goes into the pot
    const out = Math.max(0.001, 1 - neighbour.up);
    this.yours.visible = out > 0.02;
    this.yours.scale.setScalar(out);
    this.yours.position.copy(POT).multiplyScalar(1 - out);
    this.lumps.forEach((lump, i) => {
      const message = messages[i];
      lump.visible = message !== undefined && message.at > 0 && message.at < 1;
      if (!message || !lump.visible) return;
      WAYS[message.tube as keyof typeof WAYS].way.getPointAt(message.at, lump.position);
      (lump.material as { color?: { set(color: string): void } } & typeof lump.material).color?.set(message.color ?? '#ffffff');
      lump.scale.setScalar(Math.min(1, message.at * 8, (1 - message.at) * 8));
    });
    this.gadgets.forEach(({ group, high }, i) => {
      const t = spring(gadgets * 1.8 - i * 0.4);
      group.visible = gadgets * 1.8 - i * 0.4 > 0;
      group.position.y = high + (1 - t) * 4;
    });
    this.hand.visible = hand.in > 0.01;
    const go = this.parts.signs.find(({ target }) => target === '#go')?.group.position ?? new Vector3();
    this.hand.position.set(
      go.x + 0.75 + (1 - hand.in) * 7,
      STAGE.bottom + 0.75 - (1 - hand.in) * 4 + hand.press * 0.12,
      STAGE.z + 0.75 - hand.press * 0.35
    );
  }
}
