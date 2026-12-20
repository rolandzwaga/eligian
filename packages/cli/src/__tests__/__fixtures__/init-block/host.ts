/**
 * The host module of the init-block fixtures (spec 060 phase 2, FR-020 / SC-013 / SC-015).
 * The tests pass their own instances through `SmokeOptions.registrations`; this module exists
 * so the programs' `extensions` imports resolve.
 */
type Bag = Record<string, unknown>;

export const operations = {
  boom(_operationData: Bag): Bag {
    throw new Error('boom');
  },
  boom2(_operationData: Bag): Bag {
    throw new Error('boom2');
  },
  record(operationData: Bag): Bag {
    return operationData;
  },
};

export class Spy {
  name = 'Spy';
  init() {}
  attach() {}
  detach() {}
}

export class Thrower {
  name = 'Thrower';
  init() {}
  attach() {}
  detach() {
    throw new Error('detach failed');
  }
}

export const controllers = { Spy, Thrower };
