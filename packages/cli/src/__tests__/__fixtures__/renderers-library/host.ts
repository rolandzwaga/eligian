/**
 * The host module of the renderers-library fixture (spec 060 phase 3, FR-027): it exports
 * `Globe`, while the library action attaches the misspelt `Glob`.
 */
export const renderers = {
  Globe: class {
    setup(): void {}
    render(): void {}
    dispose(): void {}
  },
};
