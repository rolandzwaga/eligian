/**
 * The animations that the browser runs itself, in the time of the page: CSS animations and
 * transitions, `element.animate()`, and those inside an SVG. They are held, and `animate` moves them
 * along with every step.
 *
 * An animation is held by its speed, 0, and not with `pause()`: then `animation-play-state` and a
 * pause by the page still work. The page does not see that 0: what a script reads and sets is the
 * speed that is kept here.
 */
type Page = Window & typeof globalThis;

const SVG_ANIMATIONS = 'animate, animateMotion, animateTransform, set';

const endOf = (animation: Animation): number =>
  Number(animation.effect?.getComputedTiming().endTime ?? 0);

export interface HeldAnimations {
  /** Moves those that are held to the time of the page: before a script runs that may look at them */
  readonly move: () => void;
  /** The same, and holds the new ones; at the end of a step */
  readonly animate: () => void;
}

export function installAnimations(page: Page, now: () => number): HeldAnimations {
  const { document } = page;
  const prototype = page.Animation?.prototype as Animation | undefined;
  const ownRate = prototype && Object.getOwnPropertyDescriptor(prototype, 'playbackRate');
  const rateOf = (animation: Animation): number =>
    ownRate ? (ownRate.get!.call(animation) as number) : animation.playbackRate;
  const setRate = (animation: Animation, rate: number): void => {
    if (ownRate) ownRate.set!.call(animation, rate);
    else animation.playbackRate = rate;
  };

  /** The speed of each animation that is held */
  const held = new Map<Animation, number>();
  /** Where a script put one that is not held yet: it may run a little before it is */
  const placed = new WeakMap<Animation, Animation['currentTime']>();
  const pictures = new Map<SVGSVGElement, number>();
  let animatedAt = 0;

  const release = (animation: Animation): void => {
    const speed = held.get(animation);
    if (speed === undefined) return;
    held.delete(animation);
    setRate(animation, speed);
  };

  if (prototype && ownRate) {
    const { play, reverse, finish, cancel, updatePlaybackRate } = prototype;
    const ownTime = Object.getOwnPropertyDescriptor(prototype, 'currentTime')!;
    Object.defineProperty(prototype, 'playbackRate', {
      ...ownRate,
      get(this: Animation) {
        return held.get(this) ?? rateOf(this);
      },
      set(this: Animation, rate: number) {
        if (held.has(this)) held.set(this, Number(rate));
        else setRate(this, rate);
      },
    });
    Object.defineProperty(prototype, 'currentTime', {
      ...ownTime,
      set(this: Animation, time: Animation['currentTime']) {
        ownTime.set!.call(this, time);
        if (!held.has(this)) placed.set(this, time);
      },
    });
    /** From the other end when it is past its own, which the browser does not know at speed 0 */
    const rewind = (animation: Animation, speed: number): void => {
      const time = Number(animation.currentTime ?? 0);
      const end = endOf(animation);
      if (speed > 0 && (time < 0 || time >= end)) animation.currentTime = 0;
      else if (speed < 0 && (time <= 0 || time > end)) animation.currentTime = end;
    };
    prototype.play = function (this: Animation) {
      const speed = held.get(this);
      if (speed !== undefined) rewind(this, speed);
      play.call(this);
    };
    prototype.reverse = function (this: Animation) {
      const speed = held.get(this);
      if (speed === undefined) return reverse.call(this);
      held.set(this, -speed);
      rewind(this, -speed);
      play.call(this);
    };
    prototype.updatePlaybackRate = function (this: Animation, rate: number) {
      if (held.has(this)) held.set(this, rate);
      else updatePlaybackRate.call(this, rate);
    };
    for (const [name, method] of [
      ['finish', finish],
      ['cancel', cancel],
    ] as const) {
      prototype[name] = function (this: Animation) {
        release(this);
        method.call(this);
      };
    }
  }

  const move = (): void => {
    const passed = now() - animatedAt;
    animatedAt = now();
    if (passed === 0) return;
    for (const [animation, speed] of held) {
      if (animation.playState === 'idle' || animation.playState === 'finished') {
        release(animation);
      } else if (animation.playState === 'running' && speed !== 0) {
        const time = Number(animation.currentTime ?? 0) + passed * speed;
        if (speed > 0 ? time < endOf(animation) : time > 0) {
          animation.currentTime = time;
        } else {
          release(animation);
          animation.finish();
        }
      }
    }
  };

  const startOf = (animation: Animation): Animation['currentTime'] => {
    // A paused one is where the script or the stylesheet wants it
    if (animation.pending || animation.playState === 'paused') return animation.currentTime ?? 0;
    return placed.get(animation) ?? (rateOf(animation) < 0 ? endOf(animation) : 0);
  };

  const hold = (): void => {
    for (const animation of document.getAnimations?.() ?? []) {
      // One that follows the scroll position does not follow the time
      if (held.has(animation) || animation.timeline !== document.timeline) continue;
      if (animation.playState === 'finished' || rateOf(animation) === 0) continue;
      const start = startOf(animation);
      const speed = rateOf(animation);
      setRate(animation, 0);
      held.set(animation, speed);
      animation.currentTime = start;
    }
  };

  const movePictures = (): void => {
    for (const picture of document.querySelectorAll('svg')) {
      if (picture.ownerSVGElement || !picture.querySelector(SVG_ANIMATIONS)) continue;
      if (!pictures.has(picture)) {
        pictures.set(picture, now());
        picture.pauseAnimations();
      }
      picture.setCurrentTime((now() - pictures.get(picture)!) / 1000);
    }
  };

  return {
    move,
    animate: () => {
      move();
      hold();
      movePictures();
    },
  };
}
