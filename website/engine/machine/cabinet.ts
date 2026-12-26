/** The importer: a cabinet with a drawer for every name that a configuration can use. */
import { type Group, PlaneGeometry, Vector3 } from 'three';
import recording from '../recording.json';
import { FLOOR, gate, laneX, RAIL, SIDE } from './box';
import { CYAN, clamp, draw, GOODS, INK, mix, NIGHT, ramp, START, smooth, textureOf } from './look';
import type { Pose } from './pose';
import { ball, box, type Workshop } from './workshop';

const { operations, controllers, providers } = recording.names;
const NAMES: readonly (readonly [string, string])[] = [
  ...operations.map(name => [name, '#fde68a'] as const),
  ...controllers.map(name => [name, CYAN] as const),
  ...providers.map(name => [name, '#f9a8d4'] as const),
];
const COLUMNS = 6;
const ROWS = Math.ceil(NAMES.length / COLUMNS);
const [WIDTH, HEIGHT] = [8.4, 9.4];
const [WIDE, HIGH] = [WIDTH / COLUMNS, HEIGHT / ROWS];
const DEPTH = 1.5;
const UNIT = 230;
export const CABINET = new Vector3(11.6, FLOOR + HEIGHT / 2 + 0.6, -3.4);
const TURNED = -0.32;

/** Where the drawer of a name is, on the front */
const cell = (name: string) => {
  const index = NAMES.findIndex(([other]) => other === name);
  const [column, row] = [index % COLUMNS, Math.floor(index / COLUMNS)];
  return new Vector3(-WIDTH / 2 + (column + 0.5) * WIDE, HEIGHT / 2 - (row + 0.5) * HIGH, DEPTH / 2);
};

/** The gates that fly to the table: to the start of every action */
const FLIGHTS = recording.actions.map((_, i) => ({
  from: i % 2 ? 'addClass' : 'selectElement',
  to: new Vector3(laneX(i) + SIDE.start, 0, 1.5 + (i % 2) * 2.2),
}));

export class Cabinet {
  private readonly all: Group;
  private readonly drawers: Record<string, Group> = {};
  private readonly flying: Group[];

  constructor(shop: Workshop) {
    this.all = shop.group(shop.scene, CABINET.x, CABINET.y, CABINET.z);
    this.all.rotation.y = TURNED;
    const still = shop.group(this.all);
    shop.mesh(box(WIDTH + 0.5, HEIGHT + 0.5, DEPTH - 0.1, 0.14), NIGHT, still, 0, 0, -0.06);
    shop.mesh(box(WIDTH + 0.9, 0.3, DEPTH + 0.3, 0.1), START, still, 0, HEIGHT / 2 + 0.35);
    for (const x of [-1, 1]) shop.mesh(box(0.4, 0.6, 1, 0.08), START, still, (x * WIDTH) / 2, -HEIGHT / 2 - 0.4);
    shop.bake(still);
    const label = (pen: CanvasRenderingContext2D, [name, color]: readonly [string, string], x: number, y: number) => {
      const [w, h] = [WIDE * UNIT, HIGH * UNIT];
      pen.fillStyle = INK;
      pen.fillRect(x, y, w, h);
      pen.fillStyle = color;
      pen.fillRect(x + 5, y + 5, w - 10, h - 10);
      pen.fillStyle = INK;
      let size = 34;
      do pen.font = `700 ${size--}px "Courier Prime", monospace`;
      while (pen.measureText(name).width > w - 34);
      pen.textAlign = 'center';
      pen.textBaseline = 'middle';
      pen.fillText(name, x + w / 2, y + h * 0.36);
      pen.beginPath();
      pen.arc(x + w / 2, y + h * 0.74, 9, 0, Math.PI * 2);
      pen.fill();
    };
    const front = draw(WIDTH * UNIT, HEIGHT * UNIT, pen => {
      pen.fillStyle = INK;
      pen.fillRect(0, 0, pen.canvas.width, pen.canvas.height);
      NAMES.forEach((name, i) => label(pen, name, (i % COLUMNS) * WIDE * UNIT, Math.floor(i / COLUMNS) * HIGH * UNIT));
    });
    shop.mesh(new PlaneGeometry(WIDTH, HEIGHT), shop.toon('#ffffff', textureOf(front)), this.all, 0, 0, DEPTH / 2 - 0.05);
    for (const name of ['selectElement', 'addClass', 'removeClass', 'RafPositionSource']) {
      const drawer = shop.group(this.all);
      drawer.position.copy(cell(name));
      shop.mesh(box(WIDE - 0.1, HIGH - 0.06, 1, 0.03), START, drawer, 0, 0, -0.52);
      const canvas = draw(WIDE * UNIT, HIGH * UNIT, pen => label(pen, NAMES.find(([other]) => other === name) as [string, string], 0, 0));
      shop.mesh(new PlaneGeometry(WIDE, HIGH), shop.toon('#ffffff', textureOf(canvas)), drawer);
      shop.mesh(ball(0.05), INK, drawer, 0, -HIGH * 0.24, 0.03);
      this.drawers[name] = drawer;
    }
    this.flying = FLIGHTS.map(({ from }) => {
      const one = shop.group();
      gate(shop, one, 0, START, from === 'selectElement' ? GOODS.selector : GOODS.className);
      return shop.bake(one);
    });
  }

  /** The place in front of the drawer of a name */
  drawer(name: string): Vector3 {
    return cell(name).setZ(DEPTH / 2 + 0.2).applyAxisAngle(new Vector3(0, 1, 0), TURNED).add(this.all.position);
  }

  pose({ cabinet }: Pose): void {
    this.all.visible = cabinet.up > 0.01;
    this.all.position.y = CABINET.y - 14 * (1 - cabinet.up);
    Object.values(this.drawers).forEach((drawer, i) => {
      drawer.position.z = DEPTH / 2 + 0.75 * ramp(cabinet.open, i * 0.15, 0.4 + i * 0.15);
    });
    const { fly } = cabinet;
    this.flying.forEach((one, i) => {
      const t = clamp((fly - i * 0.09) / 0.55);
      one.visible = t > 0 && fly < 1;
      if (!one.visible) return;
      const from = this.drawer(FLIGHTS[i].from).sub(new Vector3(0, RAIL, 0));
      const { to } = FLIGHTS[i];
      const s = smooth(t);
      one.position.set(mix(from.x, to.x, s), mix(from.y, to.y - 0.9, s) + Math.sin(t * Math.PI) * 3.2, mix(from.z, to.z, s));
      one.rotation.set(0, (1 - s) * 4, (1 - s) * 0.5);
      one.scale.setScalar(mix(0.25, 1, smooth(t * 2.5)));
    });
  }
}
