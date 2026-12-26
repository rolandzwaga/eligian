/** The four clocks that can turn the drum, on a turntable. Each one is a position source. */
import type { Group } from 'three';
import { AXLE, FLOOR, LENGTH } from './box';
import { CYAN, draw, END, INK, mix, NIGHT, PALE, START, textureOf } from './look';
import type { Pose } from './pose';
import { ball, box, tube, type Workshop } from './workshop';

const PLACE = { x: -LENGTH / 2 - 5.1, z: AXLE.z };
const TABLE = AXLE.y - 1.25;

export class Clocks {
  private readonly all: Group;
  private readonly plate: Group;
  private readonly beat: Group;
  private readonly reels: Group[] = [];
  private readonly wheel: Group;
  private readonly key: Group;

  constructor(shop: Workshop) {
    this.all = shop.group(shop.scene, PLACE.x, 0, PLACE.z);
    this.plate = shop.group(this.all, 0, TABLE);
    const still = shop.group(this.plate);
    shop.mesh(tube(0.45, 0.7, TABLE - FLOOR, 24), NIGHT, still, 0, (FLOOR - TABLE) / 2);
    shop.mesh(tube(2.5, 2.5, 0.22, 48), START, still, 0, -0.11);
    shop.mesh(tube(0.3, 0.3, 0.7), INK, still, 0, 0.3);
    shop.bake(still);
    // A device looks at the drum when the table stands at its quarter
    const [metronome, film, mouse, key] = [0, 1, 2, 3].map(i => {
      const device = shop.group(this.plate);
      device.rotation.y = (i * Math.PI) / 2;
      const shaft = shop.mesh(tube(0.12, 0.12, 0.9, 16), START, device, 2.35, 1.25);
      shaft.rotation.z = Math.PI / 2;
      return shop.group(device, 1.45);
    });

    // requestAnimationFrame: a metronome
    const body = shop.mesh(tube(0.32, 0.95, 2.3, 4), '#ffffff', metronome, 0, 1.15);
    body.rotation.y = Math.PI / 4;
    shop.mesh(box(1.45, 0.24, 1.45), NIGHT, metronome, 0, 0.12);
    this.beat = shop.group(metronome, 0, 0.5, 0.66);
    shop.mesh(box(0.07, 1.9, 0.07, 0.02), INK, this.beat, 0, 0.95);
    shop.mesh(box(0.34, 0.26, 0.18), END, this.beat, 0, 1.3);

    // Video and audio: a projector
    shop.mesh(box(1.3, 1, 0.9, 0.12), NIGHT, film, 0, 0.75);
    shop.mesh(box(0.5, 0.35, 0.5), NIGHT, film, 0, 0.14);
    const lens = shop.mesh(tube(0.26, 0.2, 0.4), CYAN, film, -0.3, 0.75, 0.6);
    lens.rotation.x = Math.PI / 2;
    for (const x of [-0.42, 0.42]) {
      const reel = shop.group(film, x, 1.72);
      const holes = textureOf(
        draw(256, 256, pen => {
          pen.fillStyle = '#ffffff';
          pen.fillRect(0, 0, 256, 256);
          pen.fillStyle = INK;
          for (let i = 0; i < 5; i++) {
            const angle = (i / 5) * Math.PI * 2;
            pen.beginPath();
            pen.arc(128 + Math.cos(angle) * 70, 128 + Math.sin(angle) * 70, 30, 0, Math.PI * 2);
            pen.fill();
          }
          pen.beginPath();
          pen.arc(128, 128, 14, 0, Math.PI * 2);
          pen.fill();
        })
      );
      shop.mesh(tube(0.44, 0.44, 0.16, 32), shop.toon('#ffffff', holes), reel).rotation.x = Math.PI / 2;
      this.reels.push(reel);
    }

    // Scrolling: a mouse with its wheel
    const back = shop.mesh(ball(0.8), '#ffffff', mouse, 0, 0.62);
    back.scale.set(0.95, 0.8, 1.25);
    shop.mesh(box(1.7, 0.16, 2.1, 0.08), PALE, mouse, 0, 0.08);
    this.wheel = shop.group(mouse, 0, 1.22, 0.36);
    shop.mesh(tube(0.3, 0.3, 0.24, 12), START, this.wheel).rotation.z = Math.PI / 2;
    for (let i = 0; i < 6; i++) {
      const tooth = shop.mesh(box(0.26, 0.09, 0.09, 0.02), INK, this.wheel, 0, Math.sin((i * Math.PI) / 3) * 0.3, Math.cos((i * Math.PI) / 3) * 0.3);
      tooth.rotation.x = -(i * Math.PI) / 3;
    }

    // The keyboard: one key
    shop.mesh(box(1.9, 0.4, 1.9, 0.12), NIGHT, key, 0, 0.2);
    this.key = shop.group(key, 0, 0.75);
    const arrow = textureOf(
      draw(256, 256, pen => {
        pen.fillStyle = START;
        pen.fillRect(0, 0, 256, 256);
        pen.fillStyle = INK;
        pen.beginPath();
        for (const [x, y] of [[56, 106], [130, 106], [130, 60], [206, 128], [130, 196], [130, 150], [56, 150]]) pen.lineTo(x, y);
        pen.fill();
      })
    );
    shop.mesh(box(1.5, 0.7, 1.5, 0.16), shop.toon('#ffffff', arrow), this.key);
  }

  pose({ clocks }: Pose): void {
    this.all.visible = clocks.up > 0.01;
    this.all.position.y = mix(-9, 0, clocks.up);
    this.plate.rotation.y = (-clocks.turn * Math.PI) / 2;
    this.beat.rotation.z = Math.sin(clocks.beat * Math.PI) * 0.42;
    for (const reel of this.reels) reel.rotation.z = -clocks.reel;
    this.wheel.rotation.x = clocks.wheel;
    this.key.position.y = 0.75 - 0.22 * clocks.key;
  }
}
