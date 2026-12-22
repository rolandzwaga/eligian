/**
 * The host module of errors.eligian (spec 061 phase 3, SC-015): `boom` throws, a failure behind a
 * click that is not a route error.
 */
type Bag = Record<string, unknown>;

export const operations = {
  boom(_operationData: Bag): Bag {
    throw new Error('boom');
  },
};
