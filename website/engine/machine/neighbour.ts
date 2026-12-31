/** Another presentation in another window: a smaller music box, with a tube to the pot of this one. */
import type { Group, Mesh } from 'three';
import { FLOOR } from './box';
import { CYAN, END, INK, mix, NIGHT, sign, spring, START } from './look';
import type { Pose } from './pose';
import { ball, box, tube, type Workshop } from './workshop';

/** Where it stands, and where its pot is */
const PLACE = { x: 18.6, z: -1.6 } as const;
export const THEIR_POT = [15.3, 0.7, 0.6] as const;
const TABLE = 2.1;
/** The stage of its page, above its floor */
const STAGE = 5.2;

export class Neighbour {
  private readonly all: Group;
  private readonly drum: Group;
  private readonly paper: Mesh;

  constructor(shop: Workshop) {
    this.all = shop.group(shop.scene, PLACE.x, FLOOR, PLACE.z);
    const still = shop.group(this.all);
    shop.mesh(box(6.4, TABLE, 5.4, 0.25), '#be185d', still, 0, TABLE / 2);
    shop.mesh(box(6.7, 0.18, 5.7, 0.08), START, still, 0, TABLE);
    for (const side of [-1, 1]) shop.mesh(box(0.24, 1.9, 0.8, 0.1), NIGHT, still, side * 2.3, TABLE + 0.9, 0.6);
    // Its page
    shop.mesh(box(5, 0.22, 0.9, 0.08), NIGHT, still, 0, STAGE, -1.9);
    shop.mesh(box(5, 3.1, 0.12, 0.05), '#ffffff', still, 0, STAGE + 1.6, -2.3);
    for (const side of [-1, 1]) shop.mesh(box(0.24, STAGE + 3.1 - TABLE, 0.3, 0.1), NIGHT, still, side * 2.6, (STAGE + 3.1 + TABLE) / 2, -2.1);
    shop.mesh(box(5.6, 0.4, 0.5, 0.12), END, still, 0, STAGE + 3.2, -2.1);
    // Its pot
    const [x, y, z] = [THEIR_POT[0] - PLACE.x, THEIR_POT[1] - FLOOR, THEIR_POT[2] - PLACE.z];
    shop.mesh(tube(0.34, 0.66, y - 0.4), NIGHT, still, x, (y - 0.4) / 2, z);
    shop.mesh(ball(0.72), START, still, x, y, z);
    shop.mesh(tube(0.79, 0.79, 0.16, 32), INK, still, x, y, z);
    shop.bake(still);

    this.drum = shop.group(this.all, 0, TABLE + 1.5, 0.6);
    shop.mesh(tube(0.95, 0.95, 4.2, 40), '#fbcfe8', this.drum).rotation.z = Math.PI / 2;
    for (let i = 0; i < 14; i++) {
      const angle = i * 2.4;
      const pin = shop.mesh(box(0.16, 0.34, 0.16, 0.04), i % 2 ? END : START, this.drum, ((i * 5) % 7) * 0.55 - 1.65, Math.cos(angle) * 1.02, Math.sin(angle) * 1.02);
      pin.rotation.x = angle;
    }
    shop.bake(this.drum);

    this.paper = shop.paper(sign('Who wins?', CYAN, 84), 2.7, this.all, 0, STAGE + 1.4, -1.75);
  }

  pose({ neighbour }: Pose): void {
    const { all, drum, paper } = this;
    all.visible = neighbour.up > 0.01;
    // It slides in from the side: that is where the other window is
    all.position.x = PLACE.x + mix(16, 0, neighbour.up);
    drum.rotation.x = neighbour.turn;
    paper.visible = neighbour.sign > 0.01;
    paper.scale.setScalar(Math.max(0.01, spring(neighbour.sign)));
  }
}
