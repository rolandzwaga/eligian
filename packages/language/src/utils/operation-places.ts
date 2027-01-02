/**
 * Where an operation works (spec 070): a list of operations has a place, and an operation that is
 * in this table works in no other place than the ones it names.
 */

/**
 * `start` and `end`: the lists of an event of a timeline (also `on enter` and `on leave`).
 * `action`: an action, an event action or the `init` block, whoever starts it.
 */
export type OperationPlace = 'start' | 'end' | 'action';

interface Placement {
  readonly places: ReadonlySet<OperationPlace>;
  /** What happens in the other places */
  readonly elsewhere: Partial<Record<OperationPlace, string>>;
}

const START_OF_EVENT: Placement = {
  places: new Set(['start']),
  elsewhere: {
    end: 'does nothing in an end block, because the event is over by then. Move it to the start block',
    action:
      'only works in the start block of a timeline event, and throws in an action or an init block. Move it to the event itself',
  },
};

const PLACEMENTS: Readonly<Record<string, Placement>> = {
  tween: START_OF_EVENT,
  runChoreography: START_OF_EVENT,
};

/** Why `operation` does not work in `place`; undefined when it does */
export function misplaced(operation: string, place: OperationPlace): string | undefined {
  const placement = Object.keys(PLACEMENTS).includes(operation) ? PLACEMENTS[operation] : undefined;
  return placement && !placement.places.has(place) ? placement.elsewhere[place] : undefined;
}
