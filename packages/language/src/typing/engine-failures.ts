/**
 * What Eligius' operations cannot do anything with (spec 070): for a parameter, the kinds of JSON
 * values with which the operation throws, or does nothing. Such an argument is an error; with any
 * other wrong type the engine goes on with a converted value, which is a warning.
 *
 * `engine-failures.spec.ts` runs the operations of the installed Eligius against this table.
 */

/** `unknown`: a text that is not in the fixed list of the parameter */
export type WrongValue = 'string' | 'number' | 'boolean' | 'object' | 'array' | 'unknown';

const NO_LIST: readonly WrongValue[] = ['string', 'number', 'boolean', 'object'];
const NO_TEXT: readonly WrongValue[] = ['number', 'boolean', 'object', 'array'];
const NO_OBJECT: readonly WrongValue[] = ['string', 'number', 'boolean', 'array'];
const NO_NUMBER: readonly WrongValue[] = ['string', 'boolean', 'object', 'array'];
const NOT_IN_LIST: readonly WrongValue[] = [...NO_TEXT, 'unknown'];

export const THROWS: Readonly<Record<string, readonly WrongValue[]>> = {
  'addGlobalsToOperation.globalProperties': NO_LIST,
  'animateParameter.easing': ['unknown'],
  'announceToScreenReader.message': NO_TEXT,
  'broadcastEvent.eventArgs': NO_LIST,
  'calc.operator': NOT_IN_LIST,
  'clearOperationData.properties': NO_LIST,
  'clearStorage.key': NO_TEXT,
  'clearStorage.storageType': NOT_IN_LIST,
  'compareDate.date1': ['object', 'array'],
  'compareDate.date2': ['object', 'array'],
  'concatenateStrings.strings': NO_LIST,
  'createElement.elementName': ['number', 'object'],
  'formatDate.format': NO_TEXT,
  'formatText.transformation': NOT_IN_LIST,
  'getAttributesFromElement.attributeNames': NO_LIST,
  'getElementDimensions.modifier': NO_TEXT,
  'httpDelete.url': NO_TEXT,
  'httpPost.headers': NO_OBJECT,
  'httpPost.url': NO_TEXT,
  'httpPut.headers': NO_OBJECT,
  'httpPut.url': NO_TEXT,
  'invokeObjectMethod.methodArguments': NO_LIST,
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
  'setData.properties': ['string', 'array'],
  'setElementAttributes.attributes': ['number', 'boolean', 'array'],
  'setElementContent.insertionType': NOT_IN_LIST,
  'setGlobalData.propertyNames': ['number', 'boolean', 'object'],
  'setStyle.properties': ['number', 'boolean'],
  'substringText.start': NO_NUMBER,
};

/** Nothing happens, or nothing is found */
export const DOES_NOTHING: Readonly<Record<string, readonly WrongValue[]>> = {
  'for.collection': ['number', 'boolean', 'object'],
  'selectElement.selector': NO_TEXT,
  'validateForm.validationRules': NO_OBJECT,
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
