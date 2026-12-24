/**
 * The host module of the GSAP example. GSAP itself is installed by the project (`npm install gsap`);
 * see https://gsap.com/standard-license for what its licence allows.
 */
import type { IChoreography, IChoreographyContext, IEligiusEngine, IEventbus } from 'eligius';
import { gsap } from 'gsap';
import { Flip } from 'gsap/Flip';
import { PlayButton, Scrubber } from '../controls/controls';
import { createFlipJumps } from './flip-jumps';

/** Each selected element hops up in turn, tilts and lands: three steps `tween` cannot sequence. */
class Hop implements IChoreography {
  build({ gsap, elements, options, duration }: IChoreographyContext) {
    const height = typeof options.height === 'number' ? options.height : 40;
    const step = (duration ?? 3) / (elements.length * 3);
    const timeline = gsap.timeline();
    for (const element of elements) {
      timeline
        .to(element, { y: -height, duration: step, ease: 'power2.out' })
        .to(element, { rotation: 8, duration: step })
        .to(element, { y: 0, rotation: 0, duration: step, ease: 'bounce.out' });
    }
    return timeline;
  }
}

export const choreographies = { Hop };
export const controllers = { PlayButton, Scrubber };

gsap.registerPlugin(Flip);

// `flip-jumps.ts` is the recipe from node_modules/eligius/src/recipes/gsap, copied into the project
const flip = createFlipJumps({
  Flip,
  vars: { duration: 0.6, ease: 'power2.inOut', absolute: true },
});

/** `captureFlipState` and `playFlip`, for a layout change without a navigation. */
export const operations = flip.operations;

/** Runs for every engine before its `init()`, so a deep link morphs too. */
export function setup({ engine, eventbus }: { engine: IEligiusEngine; eventbus: IEventbus }) {
  flip.connect(engine);
  // Eligius builds the tweens again after a language change: they must measure the final layout
  eventbus.on('language-change', () => flip.finish());
}
