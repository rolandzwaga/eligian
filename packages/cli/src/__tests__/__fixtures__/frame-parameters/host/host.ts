/**
 * The host module of smoke-canvas.spec.ts (spec 060 FR-019): main.eligian declares the
 * controller X. Its attach leaves a marker on the global object; the test-only X given through
 * `SmokeOptions.registrations` must replace it, so the marker stays unset.
 */
export class X {
  name = 'X';
  init() {}
  attach() {
    (globalThis as Record<string, unknown>).__eligianHostXAttached = true;
  }
  detach() {}
}

export const controllers = { X };
