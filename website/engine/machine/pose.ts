/** Everything about the machine that can move, in one picture. A chapter fills it in. */
export interface Message {
  /** The tube it runs through (tubes.ts), and how far: 0 is the pot in the middle */
  tube: string;
  at: number;
  color?: string;
}

export interface Pose {
  /** What the drum has under the tines, in seconds. It goes on counting after a turn */
  position: number;
  /** A band of light on the drum, and which part of the program it covers */
  tick: number;
  tickFrom: number;
  tickTo: number;
  /** The light on the place that a jump goes to */
  target: number;
  targetAt: number;
  /** The hand between two ticks: the position of the frame */
  frame: number | null;
  /** How far the drum and the drum of the other timeline hang above their place */
  lift: number;
  other: number;
  otherAt: number;
  /** 1 is all rails in the table; the rails in `alone` only listen to `sunk` */
  sunk: number;
  sunkOthers: number;
  alone: readonly string[];
  /** Carts that do not follow the drum: how far, and how hard the pin pushes */
  ways: Record<string, readonly [way: number, push: number]>;
  /** How far the paper in the page is up, when that does not follow the drum */
  signs: Record<string, number>;
  /** The hare walks through the page */
  glide: number;
  /** How far the page is unfolded */
  booth: number;
  /** 0 is English, 1 is Dutch */
  language: number;
  goods: Record<'selector' | 'selectorOut' | 'selectedElement' | 'className' | 'classNameOut', number>;
  derailed: number;
  flags: number;
  /** How far this page itself is, when it is on the drum */
  own: number | null;
  /** The clocks beside the drum */
  clocks: { up: number; turn: number; beat: number; reel: number; wheel: number; key: number };
  cabinet: { up: number; open: number; fly: number };
  drawer: number;
  /** The track in the drawer: how far the cart is, in stops, and what stands along it */
  yard: { at: number; go: number; gold: number; ribbon: number };
  tubes: number;
  messages: Message[];
  gadgets: number;
  /** The presentation in the other window: whether it is there, its drum, and the sign on its page */
  neighbour: { up: number; turn: number; sign: number };
  hand: { in: number; press: number };
}

export const rest = (): Pose => ({
  position: 0,
  tick: 0,
  tickFrom: 2.9,
  tickTo: 3,
  target: 0,
  targetAt: 0,
  frame: null,
  lift: 0,
  other: 20,
  otherAt: 0,
  sunk: 0,
  sunkOthers: 0,
  alone: [],
  ways: {},
  signs: {},
  glide: 0,
  booth: 1,
  language: 0,
  goods: { selector: 0, selectorOut: 0, selectedElement: 0, className: 0, classNameOut: 0 },
  derailed: 0,
  flags: 0,
  own: null,
  clocks: { up: 0, turn: 0, beat: 0, reel: 0, wheel: 0, key: 0 },
  cabinet: { up: 0, open: 0, fly: 0 },
  drawer: 0,
  yard: { at: 0, go: 0, gold: 0, ribbon: 0 },
  tubes: 0,
  messages: [],
  gadgets: 0,
  neighbour: { up: 0, turn: 0, sign: 0 },
  hand: { in: 0, press: 0 },
});

/** Where the camera looks: a point, from where, and how much of the world has to be in the picture */
export interface View {
  at: readonly [number, number, number];
  /** Degrees around the machine, 0 is the front, and degrees up */
  around: number;
  up: number;
  width: number;
  height: number;
  /** The angle of the lens: a small one makes the picture flat */
  lens: number;
}

export interface Chapter {
  views: readonly (readonly [shot: number, view: View])[];
  /** Whether a panel is in the picture, which takes room on a small screen */
  panel: readonly (readonly [shot: number, panel: number])[];
  pose(shot: number, pose: Pose, live: number): void;
}
