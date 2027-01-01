/**
 * Which operations of Eligius need GSAP, and which follow its `motion` option.
 *
 * Imported as `@eligian/shared-utils/gsap`: the playground's page has no Node. Keep this module
 * free of imports.
 */

/** They show a GSAP animation; both only work in a timeline action */
export const GSAP_ANIMATIONS = ['tween', 'runChoreography'] as const;

/** Everything that imports GSAP */
export const GSAP_OPERATIONS = [...GSAP_ANIMATIONS, 'loadGsap'] as const;

function usesOperation(value: unknown, names: readonly unknown[]): boolean {
  if (typeof value !== 'object' || value === null) return false;
  if (names.includes((value as { systemName?: unknown }).systemName)) return true;
  return Object.values(value).some(part => usesOperation(part, names));
}

/** Whether a compiled configuration animates with GSAP, wherever the operation is */
export const usesGsap = (config: unknown): boolean => usesOperation(config, GSAP_OPERATIONS);

/** Whether a compiled configuration has an operation that the engine's `motion` option changes */
export const followsMotion = (config: unknown): boolean =>
  usesOperation(config, ['animate', ...GSAP_ANIMATIONS]);
