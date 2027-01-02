import { findForbiddenProperty } from 'eligius/metadata';

/** Whether Eligius refuses to read or write a property with this name, whatever it is a property of */
export const isForbiddenProperty = (name: string): boolean =>
  findForbiddenProperty(`$scope.${name}`) !== undefined;

/** The name in `names` that Eligius refuses */
export const forbiddenIn = (names: readonly string[]): string | undefined =>
  names.find(isForbiddenProperty);
