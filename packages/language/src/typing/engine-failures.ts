/**
 * What Eligius' operations cannot do anything with (spec 070): for a parameter, the kinds of JSON
 * values with which the operation throws, or does nothing. Such an argument is an error; with any
 * other wrong type the engine goes on with a converted value, which is a warning.
 *
 * `engine-failures.spec.ts` runs the operations of the installed Eligius against this table.
 */

import { base, LIST, OBJECT, type Type } from './types.js';

/** `unknown`: a text that is not in the fixed list of the parameter */
export type WrongValue = 'string' | 'number' | 'boolean' | 'object' | 'array' | 'unknown' | 'null';

const NO_LIST: readonly WrongValue[] = ['string', 'number', 'boolean', 'object', 'null'];
const NO_TEXT: readonly WrongValue[] = ['number', 'boolean', 'object', 'array', 'null'];
const NO_OBJECT: readonly WrongValue[] = ['string', 'number', 'boolean', 'array', 'null'];
const NO_NUMBER: readonly WrongValue[] = ['string', 'boolean', 'object', 'array', 'null'];
const withoutNull = (values: readonly WrongValue[]) => values.filter(each => each !== 'null');
const NOT_IN_LIST: readonly WrongValue[] = [...NO_TEXT, 'unknown'];

export const THROWS: Readonly<Record<string, readonly WrongValue[]>> = {
  'filterArray.arrayData': NO_LIST,
  'findInArray.arrayData': NO_LIST,
  'sortArray.arrayData': NO_LIST,
  'formatDate.date': ['object', 'array', 'null'],
  'formatText.textContent': NO_TEXT,
  'invokeObjectMethod.instance': NO_OBJECT,
  'replaceString.textContent': NO_TEXT,
  'replaceText.textContent': NO_TEXT,
  'splitString.textContent': NO_TEXT,
  'substringText.textContent': NO_TEXT,
  'setElementText.text': ['null'],

  'addGlobalsToOperation.globalProperties': NO_LIST,
  'animateParameter.easing': ['unknown'],
  'announceToScreenReader.message': NO_TEXT,
  'broadcastEvent.eventArgs': withoutNull(NO_LIST),
  'calc.operator': NOT_IN_LIST,
  'clearOperationData.properties': withoutNull(NO_LIST),
  'clearStorage.key': NO_TEXT,
  'clearStorage.storageType': NOT_IN_LIST,
  'compareDate.date1': ['object', 'array', 'null'],
  'compareDate.date2': ['object', 'array', 'null'],
  'concatenateStrings.strings': NO_LIST,
  'createElement.elementName': ['number', 'object'],
  'formatDate.format': NO_TEXT,
  'formatText.transformation': NOT_IN_LIST,
  'getAttributesFromElement.attributeNames': NO_LIST,
  'getElementDimensions.modifier': withoutNull(NO_TEXT),
  'httpDelete.url': NO_TEXT,
  'httpPost.headers': NO_OBJECT,
  'httpPost.url': NO_TEXT,
  'httpPut.headers': NO_OBJECT,
  'httpPut.url': NO_TEXT,
  'invokeObjectMethod.methodArguments': withoutNull(NO_LIST),
  'invokeObjectMethod.methodName': NO_TEXT,
  'loadFromStorage.key': NO_TEXT,
  'loadFromStorage.storageType': NOT_IN_LIST,
  'loadJson.url': NO_TEXT,
  'math.args': NO_LIST,
  'math.functionName': NO_TEXT,
  'removePropertiesFromOperationData.propertyNames': NO_LIST,
  'reparentElement.newParentSelector': NO_TEXT,
  'saveToStorage.key': NO_TEXT,
  'saveToStorage.storageType': NOT_IN_LIST,
  'scrollToPosition.x': NO_NUMBER,
  'scrollToPosition.y': NO_NUMBER,
  'setData.properties': ['string', 'array', 'null'],
  'setElementAttributes.attributes': ['number', 'boolean', 'array', 'null'],
  'setElementContent.insertionType': NOT_IN_LIST,
  'setGlobalData.propertyNames': ['number', 'boolean', 'object', 'null'],
  'setStyle.properties': ['number', 'boolean', 'null'],
  'substringText.start': NO_NUMBER,
};

/** What the operations read that an earlier one left: the metadata of Eligius calls it all an object */
export const DEPENDENCY_TYPES: Readonly<Record<string, Type>> = {
  arrayData: LIST,
  controllerInstance: OBJECT,
  // A `Date` is an object
  date: { kind: 'union', of: [base('string'), base('number'), OBJECT] },
  instance: OBJECT,
  // The metadata calls what an operation selects an object
  selectedElement: { kind: 'union', of: [{ kind: 'runtime', name: 'jQuery' }, OBJECT] },
  textContent: base('string'),
};

/** For a reader */
export const DEPENDENCY_NAMES: Readonly<Record<string, string>> = {
  arrayData: 'a list',
  controllerInstance: 'a controller',
  date: 'a date',
  instance: 'an object',
  selectedElement: 'an element',
  textContent: 'a text',
};

/** Nothing happens, or nothing is found */
export const DOES_NOTHING: Readonly<Record<string, readonly WrongValue[]>> = {
  'for.collection': ['number', 'boolean', 'object'],
  'selectElement.selector': NO_TEXT,
  'validateForm.validationRules': withoutNull(NO_OBJECT),
};

/** A browser throws on a value that is not in the list (WebIDL); jsdom has no scrolling */
const THROWS_IN_A_BROWSER: Readonly<Record<string, readonly WrongValue[]>> = {
  'scrollToElement.behavior': NOT_IN_LIST,
  'scrollToElement.block': NOT_IN_LIST,
  'scrollToElement.inline': NOT_IN_LIST,
  'scrollToPosition.behavior': NOT_IN_LIST,
};

/** Whether the operation throws or does nothing with such a value */
export function engineFails(receiver: string, input: string, value: WrongValue): boolean {
  const id = `${receiver}.${input}`;
  return [THROWS, DOES_NOTHING, THROWS_IN_A_BROWSER].some(table => table[id]?.includes(value));
}
