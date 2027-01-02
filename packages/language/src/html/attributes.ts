/**
 * The names and values of attributes that a browser knows (spec 072). It takes every name, so a
 * mistyped one does nothing without a word. Only a name that looks like a known one is reported;
 * `data-*` and the attributes of custom elements are left alone.
 */
import { closestNames } from '../utils/similar-names.js';

const TRUE_FALSE = ['true', 'false'];
/** WAI-ARIA 1.3; `undefined`: any text */
const ARIA: Readonly<Record<string, readonly string[] | 'number' | undefined>> = {
  activedescendant: undefined,
  atomic: TRUE_FALSE,
  autocomplete: ['inline', 'list', 'both', 'none'],
  braillelabel: undefined,
  brailleroledescription: undefined,
  busy: TRUE_FALSE,
  checked: [...TRUE_FALSE, 'mixed', 'undefined'],
  colcount: 'number',
  colindex: 'number',
  colindextext: undefined,
  colspan: 'number',
  controls: undefined,
  current: [...TRUE_FALSE, 'page', 'step', 'location', 'date', 'time'],
  describedby: undefined,
  description: undefined,
  details: undefined,
  disabled: TRUE_FALSE,
  dropeffect: undefined,
  errormessage: undefined,
  expanded: [...TRUE_FALSE, 'undefined'],
  flowto: undefined,
  grabbed: [...TRUE_FALSE, 'undefined'],
  haspopup: [...TRUE_FALSE, 'menu', 'listbox', 'tree', 'grid', 'dialog'],
  hidden: [...TRUE_FALSE, 'undefined'],
  invalid: [...TRUE_FALSE, 'grammar', 'spelling'],
  keyshortcuts: undefined,
  label: undefined,
  labelledby: undefined,
  level: 'number',
  live: ['off', 'polite', 'assertive'],
  modal: TRUE_FALSE,
  multiline: TRUE_FALSE,
  multiselectable: TRUE_FALSE,
  orientation: ['horizontal', 'vertical', 'undefined'],
  owns: undefined,
  placeholder: undefined,
  posinset: 'number',
  pressed: [...TRUE_FALSE, 'mixed', 'undefined'],
  readonly: TRUE_FALSE,
  relevant: undefined,
  required: TRUE_FALSE,
  roledescription: undefined,
  rowcount: 'number',
  rowindex: 'number',
  rowindextext: undefined,
  rowspan: 'number',
  selected: [...TRUE_FALSE, 'undefined'],
  setsize: 'number',
  sort: ['ascending', 'descending', 'other', 'none'],
  valuemax: 'number',
  valuemin: 'number',
  valuenow: 'number',
  valuetext: undefined,
};

const ROLES: ReadonlySet<string> = new Set([
  ...['alert', 'alertdialog', 'application', 'article', 'banner', 'blockquote', 'button'],
  ...['caption', 'cell', 'checkbox', 'code', 'columnheader', 'combobox', 'comment'],
  ...['complementary', 'contentinfo', 'definition', 'deletion', 'dialog', 'directory', 'document'],
  ...['emphasis', 'feed', 'figure', 'form', 'generic', 'grid', 'gridcell', 'group', 'heading'],
  ...['image', 'img', 'insertion', 'link', 'list', 'listbox', 'listitem', 'log', 'main', 'mark'],
  ...['marquee', 'math', 'menu', 'menubar', 'menuitem', 'menuitemcheckbox', 'menuitemradio'],
  ...['meter', 'navigation', 'none', 'note', 'option', 'paragraph', 'presentation'],
  ...['progressbar', 'radio', 'radiogroup', 'region', 'row', 'rowgroup', 'rowheader'],
  ...['scrollbar', 'search', 'searchbox', 'separator', 'slider', 'spinbutton', 'status'],
  ...['strong', 'subscript', 'suggestion', 'superscript', 'switch', 'tab', 'table', 'tablist'],
  ...['tabpanel', 'term', 'textbox', 'time', 'timer', 'toolbar', 'tooltip', 'tree', 'treegrid'],
  'treeitem',
]);

/** They are on as soon as they are there, whatever their value */
const BOOLEAN: ReadonlySet<string> = new Set([
  ...['allowfullscreen', 'async', 'autofocus', 'autoplay', 'checked', 'controls', 'default'],
  ...['defer', 'disabled', 'formnovalidate', 'inert', 'ismap', 'itemscope', 'loop', 'multiple'],
  ...['muted', 'nomodule', 'novalidate', 'open', 'playsinline', 'readonly', 'required'],
  ...['reversed', 'selected', 'hidden'],
]);

const HTML: ReadonlySet<string> = new Set([
  ...BOOLEAN,
  ...['abbr', 'accept', 'accept-charset', 'accesskey', 'action', 'align', 'allow', 'alt', 'as'],
  ...['autocapitalize', 'autocomplete', 'autocorrect', 'bgcolor', 'blocking', 'border'],
  ...['capture', 'cellpadding', 'cellspacing', 'charset', 'cite', 'class', 'color', 'cols'],
  ...['colspan', 'command', 'commandfor', 'content', 'contenteditable', 'coords', 'crossorigin'],
  ...['data', 'datetime', 'decoding', 'dir', 'dirname', 'download', 'draggable', 'enctype'],
  ...['enterkeyhint', 'exportparts', 'face', 'fetchpriority', 'for', 'form', 'formaction'],
  ...['formenctype', 'formmethod', 'formtarget', 'frameborder', 'headers', 'height', 'high'],
  ...['href', 'hreflang', 'http-equiv', 'id', 'imagesizes', 'imagesrcset', 'inputmode'],
  ...['integrity', 'is', 'itemid', 'itemprop', 'itemref', 'itemtype', 'kind', 'label', 'lang'],
  ...['list', 'loading', 'low', 'marginheight', 'marginwidth', 'max', 'maxlength', 'media'],
  ...['method', 'min', 'minlength', 'name', 'nonce', 'nowrap', 'optimum', 'part', 'pattern'],
  ...['ping', 'placeholder', 'popover', 'popovertarget', 'popovertargetaction', 'poster'],
  ...['preload', 'property', 'referrerpolicy', 'rel', 'role', 'rows', 'rowspan', 'sandbox'],
  ...['scope', 'scrolling', 'shape', 'size', 'sizes', 'slot', 'span', 'spellcheck', 'src'],
  ...['srcdoc', 'srclang', 'srcset', 'start', 'step', 'style', 'summary', 'tabindex', 'target'],
  ...['title', 'translate', 'type', 'typeof', 'usemap', 'valign', 'value', 'virtualkeyboardpolicy'],
  ...['width', 'wrap', 'writingsuggestions', 'controlslist', 'disablepictureinpicture'],
  ...['disableremoteplayback', 'closedby', 'text', 'link', 'background', 'clear', 'vspace'],
  ...['hspace', 'noshade', 'compact', 'about', 'resource', 'vocab', 'prefix', 'xmlns', 'version'],
]);

/** Of SVG, on an element that is created */
const SVG: ReadonlySet<string> = new Set([
  ...['clip-path', 'cx', 'cy', 'd', 'dx', 'dy', 'fill', 'fx', 'fy', 'mask', 'offset', 'opacity'],
  ...['points', 'r', 'rotate', 'rx', 'ry', 'stroke', 'transform', 'viewbox', 'x', 'x1', 'x2'],
  ...['y', 'y1', 'y2', 'preserveaspectratio', 'pathlength', 'marker', 'filter', 'cursor'],
  ...['display', 'visibility', 'overflow', 'textlength', 'from', 'to', 'by', 'values', 'dur'],
  ...['begin', 'end', 'mode', 'result', 'in', 'in2', 'operator', 'order', 'seed', 'scale'],
]);

const IN_JAVASCRIPT: Readonly<Record<string, string>> = { classname: 'class', htmlfor: 'for' };

export interface AttributeProblem {
  /** What comes after the name of the operation, or after the tag */
  readonly reason: string;
  /** For the value, and otherwise for the name */
  readonly ofValue: boolean;
  readonly suggestions: readonly string[];
}

const ofName = (reason: string, suggestions: readonly string[]): AttributeProblem => ({
  reason,
  ofValue: false,
  suggestions,
});

/** What a browser or screen reader does not know in this attribute. `value`: undefined when that is not known */
export function attributeProblem(
  name: string,
  value: string | undefined
): AttributeProblem | undefined {
  const lower = name.trim().toLowerCase();
  if (lower.startsWith('aria-')) {
    const state = lower.slice(5);
    if (!(state in ARIA)) {
      const names = closestNames(state, Object.keys(ARIA)).map(known => `aria-${known}`);
      return ofName(`there is no attribute '${lower}'`, names);
    }
    const values = ARIA[state];
    if (!values || value === undefined || value === '') return undefined;
    if (values === 'number') {
      return Number.isNaN(Number(value))
        ? { reason: `'${lower}' takes a number, not '${value}'`, ofValue: true, suggestions: [] }
        : undefined;
    }
    return values.includes(value.trim().toLowerCase())
      ? undefined
      : {
          reason: `'${lower}' has no value '${value}', only ${values.join(', ')}`,
          ofValue: true,
          suggestions: closestNames(value, values),
        };
  }
  if (lower === 'role' && value !== undefined) {
    const unknown = value
      .toLowerCase()
      .split(/\s+/)
      // `doc-*` and `graphics-*` are specifications of their own
      .find(role => role !== '' && !ROLES.has(role) && !role.includes('-'));
    return unknown === undefined
      ? undefined
      : {
          reason: `there is no role '${unknown}'`,
          ofValue: true,
          suggestions: closestNames(unknown, ROLES),
        };
  }
  if (BOOLEAN.has(lower) && value !== undefined && /^(?:false|no|off|0)$/i.test(value.trim())) {
    return {
      reason: `'${lower}' is on as soon as it is there, also with the value '${value}': leave it out`,
      ofValue: true,
      suggestions: [],
    };
  }
  if (HTML.has(lower) || SVG.has(lower) || !/^[a-z]{4,}$/.test(lower)) return undefined;
  const meant = IN_JAVASCRIPT[lower];
  const names = meant ? [meant] : closestNames(lower, HTML);
  return names.length > 0 ? ofName(`there is no attribute '${lower}'`, names) : undefined;
}
