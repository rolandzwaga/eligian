/**
 * The host module of the dev-init-error fixture (spec 060 FR-022, SC-017):
 * `boom` throws, so the program's init block fails when the engine starts.
 */
type Bag = Record<string, unknown>;

export const operations = {
  boom(_operationData: Bag): Bag {
    throw new Error('boom');
  },
};
