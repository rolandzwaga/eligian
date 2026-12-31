/**
 * What moves in every chapter. A shot is a number: hundreds are the chapter, the rest counts the
 * shots in it, so 302.5 is halfway the third shot of chapter 3. The program (index.eligian) says
 * when a shot starts. The picture depends on the shot only, so it is right after any jump.
 */
import { stopAt, TURN } from './box';
import { clamp, mix, ramp, smooth } from './look';
import type { Chapter, Pose, View } from './pose';
import { LAST_STOP, stop } from './yard';

type Key = readonly [shot: number, value: number];

/** Between which two keys a shot lies, and how far */
export function between<T>(keys: readonly (readonly [number, T])[], shot: number): [T, T, number] {
  const next = keys.findIndex(([at]) => at > shot);
  if (next === 0) return [keys[0][1], keys[0][1], 0];
  if (next < 0) return [keys[keys.length - 1][1], keys[keys.length - 1][1], 0];
  const [[from, a], [to, b]] = [keys[next - 1], keys[next]];
  return [a, b, (shot - from) / (to - from)];
}
export function track(keys: readonly Key[], shot: number, ease: (t: number) => number = smooth): number {
  const [a, b, t] = between(keys, shot);
  return mix(a, b, ease(t));
}
const evenly = (t: number) => t;
/** From one value to another in steps, each with a short jerk: how a clock turns the drum */
const steps = (from: number, to: number, size: number, t: number) => {
  const count = Math.round(Math.abs(to - from) / size);
  const done = clamp(t) * count;
  const whole = Math.min(count, Math.floor(done + 1e-6));
  return from + Math.sign(to - from) * size * Math.min(count, whole + smooth((done - whole) * 3));
};
/** 1 at the moment itself, 0 shortly before and after */
const pulse = (x: number, at: number, wide = 0.1) => Math.max(0, 1 - Math.abs(x - at) / wide);

/** Every chapter starts and ends here */
const WIDE: View = { at: [0.2, 2.9, -1.6], around: -26, up: 18, width: 18, height: 17.6, lens: 24 };

const assembly: Chapter = {
  views: [
    [0, { ...WIDE, around: -34 }],
    [1, { ...WIDE, around: -22, up: 20 }],
    [1.7, { ...WIDE, at: [0, 3.6, -2], around: -18, up: 16, width: 17, height: 17 }],
    [2, { ...WIDE, at: [0, 3.6, -2], around: -16, up: 16, width: 17, height: 17 }],
    [2.45, { at: [11.4, 2.6, -3], around: -18, up: 4, width: 10, height: 10.8, lens: 24 }],
    [2.75, { at: [11.8, 1.5, -2.4], around: -20, up: 6, width: 5.2, height: 4, lens: 24 }],
    [3.6, { at: [11.7, 2.4, -2.5], around: -22, up: 4, width: 5.6, height: 4.4, lens: 24 }],
    [4, { at: [11.7, 2.5, -2.5], around: -23, up: 4, width: 5.8, height: 4.6, lens: 24 }],
    [4.4, { at: [4.6, 3.2, -1], around: -14, up: 20, width: 23, height: 15, lens: 26 }],
    [5, { ...WIDE, at: [0.5, 3.4, -1.6], around: -20, up: 20 }],
    [6, { ...WIDE, around: -16, up: 15 }],
    [7, WIDE],
  ],
  panel: [[1, 0], [1.2, 1], [1.95, 1], [2.05, 1], [5.9, 1], [6.1, 0]],
  pose(s, pose) {
    pose.position = track([[0, 0.05], [1, 1.35], [6, 1.35], [6.05, 0], [7, 0.4]], s, evenly);
    const apart = s >= 1;
    if (!apart) return;
    if (s < 6.05) pose.position = mix(1.35, 0, ramp(s, 1, 1.9));
    pose.lift = track([[1.15, 0], [1.75, 13], [4.45, 13], [4.95, 0]], s);
    pose.sunk = track([[1.05, 0], [1.5, 1], [4.55, 1], [4.98, 0]], s);
    pose.booth = track([[1.3, 1], [1.8, 0], [5.1, 0], [5.55, 1]], s);
    pose.cabinet = {
      up: track([[1.9, 0], [2.3, 1], [4.9, 1], [5.4, 0]], s),
      open: ramp(s, 2.6, 3.1),
      fly: clamp((s - 4.05) / 0.75),
    };
  },
};

const CLOCK_VIEW: View = { at: [-7.4, 2.9, -2.7], around: 14, up: 17, width: 9.2, height: 6.2, lens: 26 };
const drum: Chapter = {
  views: [
    [0, WIDE],
    [0.6, { at: [-0.35, 3.5, -1.8], around: -14, up: 30, width: 9.2, height: 6, lens: 30 }],
    [1, { at: [-0.35, 3.5, -1.8], around: -10, up: 30, width: 8.8, height: 5.6, lens: 30 }],
    [1.5, { at: [-2.6, 3.7, -1.8], around: -24, up: 28, width: 5, height: 3.8, lens: 28 }],
    [2, { at: [-2.6, 3.7, -1.8], around: -20, up: 28, width: 5, height: 3.8, lens: 28 }],
    [2.4, { at: [-0.1, 3.5, -1.8], around: 6, up: 32, width: 9.4, height: 5.8, lens: 28 }],
    [3, { at: [-0.1, 3.5, -1.8], around: 10, up: 32, width: 9.4, height: 5.8, lens: 28 }],
    [3.6, { ...CLOCK_VIEW, width: 14, height: 9 }],
    [4.2, CLOCK_VIEW],
    [8, { ...CLOCK_VIEW, around: 18 }],
    [8.4, { at: [-0.2, 3.7, -1.8], around: -14, up: 26, width: 9.6, height: 7, lens: 28 }],
    [9, { at: [-0.2, 3.7, -1.8], around: -10, up: 26, width: 9.6, height: 7, lens: 28 }],
    [10, WIDE],
  ],
  panel: [[1.9, 0], [2.1, 1], [2.9, 1], [3.1, 0], [8, 0], [8.2, 1], [8.9, 1], [9.1, 0]],
  pose(s, pose) {
    const { clocks } = pose;
    clocks.up = track([[3, 0], [3.5, 1], [8.05, 1], [8.4, 0]], s);
    clocks.turn = track([[4.75, 0], [5.1, 1], [5.75, 1], [6.1, 2], [6.75, 2], [7.1, 3]], s);
    pose.position = track([[0, 0.4], [1, 1.2], [1.4, 0.02], [2, 0.02], [2.4, 0.9]], s);
    if (s >= 3.9) {
      const t = (s - 4) / 0.7;
      pose.position = steps(0.9, 2.1, 0.1, t);
      clocks.beat = t * 12;
    }
    if (s >= 5) {
      const t = (s - 5.15) / 0.55;
      pose.position = steps(2.1, 3.6, 0.25, t);
      clocks.reel = clamp(t) * 9;
    }
    if (s >= 6) {
      pose.position = track([[6.15, 3.6], [6.35, 5], [6.55, 3.4], [6.75, 4]], s);
      clocks.wheel = (pose.position - 3.6) * 5;
    }
    if (s >= 7) {
      const t = (s - 7.15) / 0.7;
      pose.position = steps(4, 7, 1, t);
      clocks.key = clamp(t) === t ? pulse((t * 3) % 1, 0.08, 0.2) : 0;
    }
    // One long tick: from 0.9 to 4.7, a turn later
    if (s >= 8) {
      pose.position = track([[8, 7], [8.35, TURN + 0.9], [8.5, TURN + 0.9], [8.9, TURN + 4.7]], s);
      pose.tick = ramp(s, 8.36, 8.44) * (1 - ramp(s, 8.92, 9));
      pose.tickFrom = 0.9;
      pose.tickTo = 4.7;
    }
    if (s >= 9) pose.position = track([[9, TURN + 4.7], [9.35, TURN + 7.5], [9.5, TURN + 7.5], [10, 2 * TURN + 2.4]], s);
  },
};

/** In a shot of one operation: when its own data drops into the cart, and when it has run */
const MERGE = 0.2;
const RUN = 0.6;
const oneTick: Chapter = {
  views: [
    [2, WIDE],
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
    [9, WIDE],
  ],
  panel: [[5, 0], [5.4, 1], [8.1, 1], [8.5, 0]],
  pose(s, pose) {
    pose.position =
      s < 3 ? steps(2.4, 2.9, 0.1, (s - 2.35) / 0.6) : track([[3, 2.9], [3.45, 3], [8, 3], [9, 4.5]], s);
    pose.tick = track([[3, 0], [3.15, 1], [4, 1], [4.2, 0]], s);
    pose.alone = ['start #go'];
    pose.sunkOthers = track([[4.95, 0], [5.6, 1], [7.55, 1], [8.1, 0]], s);
    const push = (from: number) => Math.max(0, 1 - Math.abs(s - from - 0.02) / 0.12);
    const go: Key[] = [[5.05, 0], [5.9, stopAt(0)], [6.85, stopAt(0)], [7.05, stopAt(1)], [7.9, stopAt(1)], [8.3, 1]];
    pose.ways = {
      'end #ready': [smooth(ramp(s, 4.05, 4.8)), push(4.05)],
      'start #go': [track(go, s), push(5.05)],
    };
    if (s >= 3.45 && s < 8.5) {
      pose.signs['#ready'] = 1 - ramp(s, 4.62, 4.74);
      // Up a little too far, and back
      const t = clamp((s - 7 - RUN) / 0.25);
      pose.signs['#go'] = t === 1 ? 1 : 1 - Math.exp(-6 * t) * Math.cos(t * 9);
    }
    pose.goods = {
      selector: (s - 6 - MERGE) / 0.09,
      selectorOut: (s - 6 - RUN) / 0.2,
      selectedElement: (s - 6 - RUN) / 0.09,
      className: (s - 7 - MERGE) / 0.09,
      classNameOut: (s - 7 - RUN) / 0.2,
    };
  },
};

const YARD_VIEW: View = { at: [0, -1.8, 10.7], around: 0, up: 47, width: 13.4, height: 8.8, lens: 28 };
const near = (x: number, z: number, wide = 5.2, around = -14): View => ({
  at: [x, -1.5, z],
  around,
  up: 38,
  width: wide,
  height: wide * 0.72,
  lens: 26,
});
const YARD: readonly Key[] = [
  [1.1, 0],
  [1.45, stop(0)],
  [1.9, stop(0)],
  [2.05, stop(1)],
  [2.5, stop(2)],
  [3, stop(3)],
  [3.3, stop(3)],
  [3.55, stop(4)],
  [3.7, stop(4)],
  [4, stop(8)],
  [4.35, stop(1, 2)],
  [4.6, stop(3, 2)],
  [4.8, stop(6)],
  [5, stop(8, 2)],
  [5.5, LAST_STOP],
];
const theDrawer: Chapter = {
  views: [
    [0, WIDE],
    [0.8, { ...YARD_VIEW, at: [0, -0.8, 8], up: 36, width: 16, height: 12 }],
    [1, YARD_VIEW],
    [1.4, near(-3.2, 8.4)],
    [2, near(-3, 8.4)],
    [2.6, near(-0.8, 8.6, 6.2)],
    [3, near(0.6, 8.8, 6.2)],
    [3.5, near(3, 10.4, 6)],
    [4, near(1.4, 11.6, 6.4, -8)],
    [4.4, near(0.3, 10.7, 11.4, -4)],
    [5, { ...YARD_VIEW, around: -4 }],
    [6, YARD_VIEW],
    [6.35, { at: [2.2, 2.2, 0.6], around: -38, up: 20, width: 5.6, height: 4.6, lens: 26 }],
    [7, { at: [2.3, 2.2, 0.8], around: -30, up: 18, width: 5.8, height: 4.8, lens: 26 }],
    [8, WIDE],
  ],
  panel: [[0.9, 0], [1.1, 1], [6.9, 1], [7.2, 0]],
  pose(s, pose) {
    pose.position = track([[0, 4.5], [0.5, 7.5], [5.9, 7.5], [6.3, TURN + 3.5], [7, TURN + 4.75], [8, TURN + 4.8]], s, evenly);
    pose.drawer = track([[0.35, 0], [0.95, 1], [5.95, 1], [6.35, 0]], s);
    pose.yard = {
      at: track(YARD, s),
      go: ramp(s, 1.84, 1.88),
      gold: ramp(s, 3.6, 3.95),
      ribbon: ramp(s, 4.72, 4.95),
    };
    if (s >= 5.95) {
      // The cart of the hare does not get past its first gate
      const time = pose.position - TURN;
      pose.alone = ['start #hare', 'start #tortoise'];
      pose.sunkOthers = track([[6, 0], [6.35, 1], [7, 1], [7.6, 0]], s);
      pose.derailed = clamp((s - 6.42) / 0.45) * (1 - ramp(s, 7.55, 7.95));
      pose.ways = { 'start #hare': [stopAt(0) * smooth((time - 3.6) / 0.35), Math.max(0, 1 - Math.abs(time - 3.65) / 0.12)] };
      pose.signs['#hare'] = 0;
      if (s > 7.55) pose.ways = {};
      if (s > 7.7) pose.signs['#hare'] = ramp(s, 7.7, 7.95);
    }
  },
};

const TUBE_VIEW: View = { at: [2.6, 3.4, -1], around: -10, up: 17, width: 23, height: 17.6, lens: 26 };
const NEIGHBOUR_VIEW: View = { at: [10.2, 3.2, -1.4], around: -9, up: 14, width: 26, height: 16, lens: 26 };
const tubes: Chapter = {
  views: [
    [0, WIDE],
    [0.7, TUBE_VIEW],
    [1, { ...TUBE_VIEW, around: -6 }],
    [1.4, { at: [4.4, 5.6, -2.4], around: 12, up: 16, width: 14, height: 13, lens: 26 }],
    [2, { at: [4.4, 5.6, -2.4], around: 17, up: 16, width: 14, height: 13, lens: 26 }],
    [2.4, { at: [5.2, 1, 3.6], around: 12, up: 26, width: 15, height: 12, lens: 26 }],
    [3, { at: [5, 0.8, 3.8], around: 8, up: 26, width: 15, height: 12, lens: 26 }],
    [3.4, { at: [-0.6, 7.2, -5.4], around: -8, up: 6, width: 8, height: 5.6, lens: 24 }],
    [4.3, { at: [0, 7, -5.4], around: 0, up: 5, width: 7.6, height: 5.4, lens: 24 }],
    [4.75, { at: [1.4, 6, -4], around: -4, up: 9, width: 15, height: 11, lens: 24 }],
    [5, { ...TUBE_VIEW, around: -6, up: 13 }],
    [5.5, { at: [2.4, 7, -4], around: -4, up: 8, width: 15, height: 10, lens: 24 }],
    [6, { at: [2.4, 7, -4], around: 0, up: 8, width: 15, height: 10, lens: 24 }],
    [6.5, { ...TUBE_VIEW, at: [4, 3.4, -1], around: -18, up: 14 }],
    [7, { ...TUBE_VIEW, at: [4, 3.4, -1], around: -14, up: 14 }],
    [7.6, NEIGHBOUR_VIEW],
    [8, { ...NEIGHBOUR_VIEW, around: -4 }],
    [8.4, { at: [14, 2.6, -1], around: -2, up: 14, width: 15.5, height: 11, lens: 26 }],
    [9, { at: [14, 2.6, -1], around: 3, up: 14, width: 15.5, height: 11, lens: 26 }],
    [9.4, { at: [13.6, 2.6, -0.8], around: 0, up: 20, width: 16, height: 11, lens: 26 }],
    [10, { at: [13.6, 2.6, -0.8], around: 4, up: 20, width: 16, height: 11, lens: 26 }],
    [11, WIDE],
  ],
  panel: [[0.9, 0], [1.1, 1], [6.9, 1], [7.1, 0], [7.9, 0], [8.1, 1], [9.9, 1], [10.2, 0]],
  pose(s, pose) {
    pose.tubes = track([[0.05, 0], [0.7, 1], [10.1, 1], [10.7, 0]], s);
    pose.gadgets = track([[3, 0], [3.7, 1], [10.1, 1], [10.4, 0]], s, evenly);
    pose.position = track([[0, TURN + 4.8], [1, TURN + 4.8], [2, TURN + 5.6], [2.35, TURN + 7.5], [2.95, TURN + 7.5], [3.3, 2 * TURN + 3.4], [10.1, 2 * TURN + 3.4], [11, 2 * TURN + 5.5]], s);
    if (s > 1 && s < 2) {
      const t = (s - 1.1) / 0.85;
      pose.position = TURN + steps(4.8, 5.6, 0.1, t);
      // Every tick is a message, and it goes to everybody
      for (let i = 0; i < 8; i++) {
        const at = t * 8 - i;
        if (at < 0 || at > 1.6) continue;
        pose.messages.push({ tube: 'engine', at: 1 - at / 0.7 });
        for (const tube of ['page', 'you']) pose.messages.push({ tube, at: (at - 0.7) / 0.9 });
      }
    }
    if (s > 2 && s < 3) {
      pose.messages.push({ tube: 'engine', at: 1 - (s - 2.38) / 0.16, color: '#f472b6' });
      pose.messages.push({ tube: 'drawer', at: (s - 2.54) / 0.18, color: '#f472b6' });
      pose.drawer = 0.32 * ramp(s, 2.7, 2.8) * (1 - ramp(s, 2.9, 3));
    }
    pose.hand = { in: track([[4, 0], [4.35, 1], [4.62, 1], [4.85, 0]], s), press: pulse(s, 4.45, 0.09) };
    if (s > 4.4 && s < 6) {
      pose.messages.push({ tube: 'page', at: 1 - (s - 4.5) / 0.35, color: '#fb923c' });
      pose.messages.push({ tube: 'drawer', at: (s - 4.85) / 0.2, color: '#fb923c' });
      pose.messages.push({ tube: 'rails', at: 1 - (s - 5.1) / 0.18, color: '#67e8f9' });
      pose.messages.push({ tube: 'page', at: (s - 5.28) / 0.22, color: '#67e8f9' });
    }
    pose.language = track([[5.5, 0], [5.8, 1], [10.05, 1], [10.4, 0]], s, evenly);
    if (s > 6 && s < 7) {
      pose.messages.push({ tube: 'you', at: 1 - (s - 6.15) / 0.2, color: '#ffffff' });
      pose.messages.push({ tube: 'engine', at: (s - 6.35) / 0.15, color: '#ffffff' });
      pose.messages.push({ tube: 'engine', at: 1 - (s - 6.5) / 0.15, color: '#fbbf24' });
      pose.messages.push({ tube: 'you', at: (s - 6.65) / 0.2, color: '#fbbf24' });
    }
    if (s > 7) {
      pose.neighbour = {
        up: track([[7.05, 0], [7.6, 1], [10.1, 1], [10.6, 0]], s),
        turn: s * 1.2,
        sign: track([[8.44, 0], [8.62, 1], [10.6, 1], [10.7, 0]], s, evenly),
      };
    }
    if (s > 8 && s < 9) {
      // The question goes over, and the answer comes back to an action in the drawer
      pose.messages.push({ tube: 'rails', at: 1 - (s - 8.08) / 0.12, color: '#67e8f9' });
      pose.messages.push({ tube: 'link', at: (s - 8.2) / 0.26, color: '#67e8f9' });
      pose.messages.push({ tube: 'link', at: 1 - (s - 8.66) / 0.2, color: '#fbbf24' });
      pose.messages.push({ tube: 'drawer', at: (s - 8.86) / 0.12, color: '#fbbf24' });
    }
    // A call that is not on the list gets to the pot, and goes nowhere from there
    if (s > 9 && s < 10) pose.messages.push({ tube: 'link', at: 1 - (s - 9.25) / 0.3, color: '#1e1b4b' });
  },
};

const jumps: Chapter = {
  views: [
    [0, WIDE],
    [0.6, { at: [0, 4.6, -2.2], around: -16, up: 21, width: 12, height: 12, lens: 26 }],
    [2, { at: [0, 4.6, -2.2], around: -8, up: 21, width: 12, height: 12, lens: 26 }],
    [2.5, { at: [-1.2, 4.3, -2.2], around: 8, up: 24, width: 10, height: 7.4, lens: 28 }],
    [3, { at: [-1.2, 4.3, -2.2], around: 12, up: 24, width: 10, height: 7.4, lens: 28 }],
    [4, { at: [-1.2, 4.3, -2.2], around: 16, up: 24, width: 10, height: 7.4, lens: 28 }],
    [4.4, { ...WIDE, at: [0, 4.4, -2], width: 17 }],
    [5, { ...WIDE, at: [0, 4.4, -2], width: 17, around: -18 }],
    [5.5, { at: [3.9, 3.25, -1.2], around: 16, up: 18, width: 2.7, height: 1.9, lens: 24 }],
    [6, { at: [3.9, 3.25, -1.2], around: 18, up: 18, width: 2.7, height: 1.9, lens: 24 }],
    [6.5, { at: [0.6, 5.4, -3.6], around: -8, up: 13, width: 12.4, height: 10.4, lens: 24 }],
    [7.3, { at: [0.6, 5.4, -3.6], around: 0, up: 13, width: 12.4, height: 10.4, lens: 24 }],
    [8, WIDE],
  ],
  panel: [[0.9, 0], [1.1, 1], [1.9, 1], [2.1, 0], [3, 0], [3.2, 1], [3.9, 1], [4.1, 0], [5, 0], [5.2, 1], [6.9, 1], [7.1, 0]],
  pose(s, pose) {
    pose.position = track([[0, 5.5], [0.62, 5.5], [1, 2], [3.1, 2], [3.35, 3], [3.6, 3], [3.85, 4.4], [4.55, 4.4], [5, 3.6]], s);
    pose.target = ramp(s, 0.35, 0.5) * (1 - ramp(s, 1.9, 2));
    pose.targetAt = 2;
    // First what does not cover the place ends, and then what does starts
    if (s > 0.6 && s < 2.1) {
      const end = (from: number) => 1 - ramp(s, from, from + 0.14);
      pose.signs = { '#tortoise': end(1.12), '#hare': end(1.26), '#go': end(1.4), '#ready': ramp(s, 1.6, 1.74) };
      const run = (from: number) => [smooth((s - from) / 0.2), pulse(s, from, 0.05)] as const;
      pose.ways = { 'end #tortoise': run(1.06), 'end #hare': run(1.2), 'end #go': run(1.34), 'start #ready': run(1.54) };
      for (const name of ['start #tortoise', 'start #hare', 'start #go']) pose.ways[name] = [1 - ramp(s, 1.8, 2), 0];
    }
    pose.flags = track([[2.1, 0], [2.7, 1], [4, 1], [4.2, 0]], s, evenly);
    pose.lift = track([[4, 0], [4.4, 13], [4.62, 13], [4.95, 0]], s);
    pose.other = track([[4, 13], [4.35, 0], [4.66, 0], [4.95, 13]], s);
    pose.otherAt = track([[4.3, 0], [4.7, 2.6]], s, evenly);
    if (s > 4.05 && s < 4.95) {
      const gone = 1 - ramp(s, 4.05, 4.15);
      const back = ramp(s, 4.85, 4.95);
      const up = Math.max(gone, back);
      pose.signs = { '#sun': up, '#go': up, '#hare': up, '#tortoise': gone };
    }
    // Between two ticks: the drum stands still, the frame goes on
    if (s >= 5) {
      const time = track([[5, 3.6], [5.35, 3.6], [6.1, 4.1], [7.4, 5.2], [8, 5.5]], s, evenly);
      const tick = Math.floor(time * 10 + 1e-6) / 10;
      pose.position = tick + 0.1 * smooth(((time - tick) * 10 - 0.82) / 0.18);
      pose.frame = s < 6.2 ? Math.max(pose.position, Math.floor(time * 60) / 60) : null;
      pose.position = mix(pose.position, time, ramp(s, 6.1, 6.3));
      pose.glide = track([[6.2, 0], [6.4, -4.4], [7.2, 2.6], [7.8, 0]], s, evenly);
    }
  },
};

const hood: Chapter = {
  views: [
    [0, WIDE],
    [0.7, { at: [-0.1, 3.4, -1.8], around: -14, up: 27, width: 10, height: 6.6, lens: 28 }],
    [2, { at: [-0.1, 3.4, -1.8], around: 12, up: 27, width: 10, height: 6.6, lens: 28 }],
    [2.6, { at: [0.2, 3.4, -1.8], around: 34, up: 15, width: 15, height: 13, lens: 26 }],
    [3, { ...WIDE, around: -40, up: 24 }],
    [4, { ...WIDE, around: -26, up: 18 }],
    [5, { ...WIDE, around: -34 }],
  ],
  panel: [[0.9, 0], [1.1, 1], [3.9, 1], [4.1, 0]],
  pose(s, pose, live) {
    pose.position = track([[0, 5.5], [0.3, TURN], [5, TURN]], s, evenly);
    if (s > 0.3 && s < 4.2) pose.own = live;
    if (s > 0.3) pose.signs = { '#sun': 0, '#ready': 0, '#go': 0, '#hare': 0, '#tortoise': 0 };
    // Taken apart, and it stays the machine that it was
    pose.booth = track([[3.2, 1], [3.6, 0], [4.2, 0], [4.6, 1]], s);
    pose.sunk = track([[3.35, 0], [3.75, 1], [4.3, 1], [4.7, 0]], s);
    pose.lift = track([[3.5, 0], [3.95, 13], [4.25, 13], [4.75, 0]], s);
  },
};

const CHAPTERS: Record<number, Chapter> = { 1: assembly, 2: drum, 3: oneTick, 4: theDrawer, 5: tubes, 6: jumps, 7: hood };
export const chapterOf = (shot: number): [Chapter, number] => {
  const number = clamp(Math.floor(shot / 100), 1, 7);
  return [CHAPTERS[number], shot - number * 100];
};
export type { Pose };
