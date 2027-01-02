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

/** What a number of an operation or controller may be (spec 071), and what happens outside that */
export interface NumberLimits {
  readonly atLeast?: number;
  readonly above?: number;
  readonly atMost?: number;
  /** `goes on`: with another number, or with a result that says nothing */
  readonly outside: 'throws' | 'does nothing' | 'goes on';
}

/** What a date of JavaScript can be, in milliseconds */
const DATE: NumberLimits = { atLeast: -8.64e15, atMost: 8.64e15, outside: 'throws' };

/**
 * What is not here has no limits: any `x` of `scrollToPosition` (a page from right to left scrolls
 * to below 0), `calc`, `math`, `animateParameter`, `setParameter`. The settings of a `tween` are
 * checked by Eligius' own rules (tween-vars.ts).
 */
export const NUMBER_LIMITS: Readonly<Record<string, NumberLimits>> = {
  'animate.animationDuration': { atLeast: 0, outside: 'goes on' },
  'CanvasController.maxPixelRatio': { above: 0, outside: 'throws' },
  'compareDate.date1': DATE,
  'compareDate.date2': DATE,
  'ScrubberController.pageStep': { above: 0, outside: 'throws' },
  'ScrubberController.step': { above: 0, outside: 'throws' },
  'scrollToPosition.y': { atLeast: 0, outside: 'goes on' },
  'splitString.limit': { atLeast: 0, outside: 'goes on' },
  'substringText.end': { atLeast: 0, outside: 'goes on' },
  'substringText.start': { atLeast: 0, outside: 'goes on' },
  // 0 is no limit for Eligius
  'validateForm.maxLength': { atLeast: 1, outside: 'does nothing' },
  'validateForm.minLength': { atLeast: 0, outside: 'does nothing' },
  // A browser counts in 32 bits: a longer time is over at once
  'wait.milliseconds': { atLeast: 0, atMost: 2 ** 31 - 1, outside: 'goes on' },
};
