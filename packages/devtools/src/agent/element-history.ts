import type { ElementChange, ElementEntry, OperationPlace, TracedOperation } from '../protocol.js';
import { changedAttribute, changedContent, classesOf } from './change-text.js';
import { preview } from './preview.js';

/** The most entries kept of one element */
const MAX_ENTRIES = 200;
/** The most elements of one selection that get the operation in their history */
const MAX_SELECTED = 100;
/** The most added and removed nodes named in one change */
const MAX_NODES = 5;

/**
 * Operations of Eligius that change no element, or only read one. Any other operation, also one
 * of the page itself, is in the history of the elements that were selected when it ran.
 */
export const CHANGES_NO_ELEMENT: ReadonlySet<string> = new Set(
  `addGlobalsToOperation animateParameter announceToScreenReader breakForEach broadcastEvent calc
  clearOperationData clearStorage compareDate concatenateStrings continueForEach createElement
  endAction endForEach endWhen evaluate extendController filterArray findInArray forEach
  formatDate formatText getAttributesFromElement getControllerFromElement getControllerInstance
  getCurrentTime getElementDimensions getFocusedElement getFormData getImport getQueryParams
  getScrollPosition getTextContent httpDelete httpPost httpPut invokeObjectMethod
  isElementInViewport loadFromStorage loadGsap loadJson log mapArray math navigateToRoute
  otherwise removePropertiesFromOperationData replaceString replaceText requestAction
  saveToStorage scrollToElement scrollToPosition selectElement sendMessage setData setGlobalData
  setOperationData setParameter setVariable sortArray splitString startAction substringText
  validateForm wait when`.split(/\s+/)
);

/** These change the selected element itself, never what is in it */
const ONLY_ITSELF: ReadonlySet<string> = new Set(['animate', 'animateWithClass', 'tween']);

/** Where an engine is. */
export interface Moment {
  readonly timeline: string;
  readonly position: number;
}

interface Writes {
  times: number;
  /** When it was written last: counts up with the entries over all elements */
  last: number;
}

type Change = Writes &
  (
    | { readonly type: 'attribute'; readonly from: string | null; to: string | null }
    | { readonly type: 'text'; readonly from: string; to: string }
    | {
        readonly type: 'content';
        readonly added: string[];
        readonly removed: string[];
        /** With those that are not named */
        nodes: number;
      }
    | { readonly type: 'inserted' | 'removed'; parent: string }
  );

interface Entry {
  readonly order: number;
  /** Null for what no operation did */
  readonly operation: TracedOperation | null;
  /** The `startAction` in the timeline that led to it, when it was in a called action */
  readonly outermost: TracedOperation | null;
  readonly at: Moment | null;
  /** The element was selected when the operation ran */
  selected: boolean;
  /** By attribute name, text node or kind */
  readonly changes: Map<string | Node, Change>;
}

interface History {
  readonly entries: Entry[];
  dropped: boolean;
}

/**
 * Which operations worked on an element, and what changed in it.
 *
 * What changes while an operation is called is its work. A later change goes to an operation that
 * had the element selected and still runs, or that left GSAP at work; the rest is "outside an
 * operation": controllers, renderers, scripts of the page.
 *
 * The histories hang on the elements, so they go when the page drops the element.
 */
export class ElementHistory {
  private readonly histories = new WeakMap<Element, History>();
  private readonly observer = new MutationObserver(records => this.credit(records));
  /** The operation that is being called now */
  private active: TracedOperation | undefined;
  /** The outermost call of each operation that was in a called action */
  private readonly calls = new WeakMap<TracedOperation, TracedOperation>();
  private lastOrder = 0;

  constructor(
    private readonly root: Node,
    /** For changes outside an operation; null when it is not clear whose position counts */
    private readonly now: () => Moment | null
  ) {}

  start(): void {
    this.observer.observe(this.root, {
      subtree: true,
      childList: true,
      attributes: true,
      attributeOldValue: true,
      characterData: true,
      characterDataOldValue: true,
    });
  }

  stop(): void {
    this.flush();
    this.observer.disconnect();
  }

  /** Before an operation: what changed until now is not its work. */
  begin(
    operation: TracedOperation,
    data: object | undefined,
    outermost: TracedOperation | null = null
  ): void {
    this.flush();
    if (outermost) this.calls.set(operation, outermost);
    if (!CHANGES_NO_ELEMENT.has(operation.name)) {
      for (const element of selectedIn(data)) this.entryOf(element, operation).selected = true;
    }
    this.active = operation;
    // One that takes time has given back control by then; what follows can be of anyone
    queueMicrotask(() => {
      if (this.active === operation) this.flush();
    });
  }

  /** After an operation, also a failed one. */
  end(): void {
    this.flush();
  }

  of(element: Element): { entries: ElementEntry[]; missed: boolean } {
    this.flush();
    const history = this.histories.get(element);
    const own = history?.entries ?? [];
    const entries = own.map(entry => describeEntry(entry, [...entry.changes].map(describeChange)));
    if (!own.some(({ changes }) => changes.has('inserted'))) {
      const origin = this.insertionAround(element);
      if (origin) entries.push(origin);
    }
    entries.sort((a, b) => a.order - b.order);
    return { entries, missed: history?.dropped ?? false };
  }

  /**
   * The operation that last changed each `class <name>`, `style`, `text` and `visible` (which can
   * come from any class or style); nothing for what changed outside an operation. The text of an
   * element is also that of the elements in it.
   */
  lastWriters(element: Element): ReadonlyMap<string, OperationPlace> {
    this.flush();
    const last = new Map<string, { readonly at: number; readonly entry: Entry }>();
    const collect = (of: Element, only?: string) => {
      for (const entry of this.histories.get(of)?.entries ?? []) {
        for (const [name, change] of entry.changes) {
          for (const key of partsOf(name, change)) {
            if (only !== undefined && key !== only) continue;
            if (change.last > (last.get(key)?.at ?? 0)) last.set(key, { at: change.last, entry });
          }
        }
      }
    };
    collect(element);
    for (const inner of element.querySelectorAll('*')) collect(inner, 'text');
    const writers = new Map<string, OperationPlace>();
    for (const [key, { entry }] of last) {
      const place = placeOf(entry);
      if (place) writers.set(key, place);
    }
    return writers;
  }

  /** The element came into the page as a part of something larger, such as the layout. */
  private insertionAround(element: Element): ElementEntry | undefined {
    for (let outer = element.parentElement; outer; outer = outer.parentElement) {
      const entry = this.histories
        .get(outer)
        ?.entries.filter(({ changes }) => changes.has('inserted'))
        .pop();
      if (entry) {
        const text = `as a part of ${preview(outer)}`;
        return describeEntry(
          entry,
          [{ what: 'inserted', text, times: 1 }],
          entry.changes.get('inserted')?.last
        );
      }
    }
    return undefined;
  }

  private flush(): void {
    const by = this.active;
    this.active = undefined;
    this.credit(this.observer.takeRecords(), by);
  }

  private credit(records: readonly MutationRecord[], by?: TracedOperation): void {
    /** The attributes and texts that are done: the first record has the oldest value */
    const seen = new Map<Node, Set<string>>();
    const isNew = (node: Node, name: string) => {
      const names = seen.get(node) ?? new Set();
      seen.set(node, names);
      return names.size < names.add(name).size;
    };
    for (const record of records) {
      const { target, type } = record;
      const element = target instanceof Element ? target : target.parentElement;
      if (!element) continue;
      const operation = by ?? this.workingOn(element, record) ?? null;
      if (type === 'childList') {
        this.content(element, operation, record);
      } else if (type === 'characterData') {
        const blank = `${record.oldValue}${target.nodeValue}`.trim() === '';
        if (!blank && isNew(target, '')) {
          this.value(element, operation, target, 'text', record.oldValue, target.nodeValue);
        }
      } else if (record.attributeName !== null && isNew(target, record.attributeName)) {
        const { attributeName: name, attributeNamespace, oldValue } = record;
        const current = element.getAttributeNS(attributeNamespace, name);
        this.value(element, operation, `@${name}`, 'attribute', oldValue, current);
      }
    }
  }

  private value(
    element: Element,
    operation: TracedOperation | null,
    key: string | Node,
    type: 'attribute' | 'text',
    from: string | null,
    to: string | null
  ): void {
    if (from === to) return;
    const { changes } = this.entryOf(element, operation);
    const known = changes.get(key);
    const writes = this.writeAgain(known);
    if (type === 'attribute') {
      const first = known?.type === 'attribute' ? known.from : from;
      changes.set(key, { type, from: first, to, ...writes });
    } else {
      const first = known?.type === 'text' ? known.from : from;
      changes.set(key, { type, from: first ?? '', to: to ?? '', ...writes });
    }
  }

  private content(
    element: Element,
    operation: TracedOperation | null,
    { addedNodes, removedNodes }: MutationRecord
  ): void {
    const added = [...addedNodes].filter(isShown);
    const removed = [...removedNodes].filter(isShown);
    if (added.length + removed.length === 0) return;
    const { changes } = this.entryOf(element, operation);
    let change = changes.get('content');
    if (change?.type !== 'content') {
      change = { type: 'content', added: [], removed: [], nodes: 0, times: 0, last: 0 };
      changes.set('content', change);
    }
    Object.assign(change, this.writeAgain(change));
    change.nodes += added.length + removed.length;
    for (const [names, nodes] of [
      [change.added, added],
      [change.removed, removed],
    ] as const) {
      names.push(...nodes.slice(0, MAX_NODES - names.length).map(nameOf));
    }
    const parent = preview(element);
    for (const node of removed) this.placed(node, operation, 'removed', parent);
    for (const node of added) this.placed(node, operation, 'inserted', parent);
  }

  private placed(
    node: Node,
    operation: TracedOperation | null,
    type: 'inserted' | 'removed',
    parent: string
  ): void {
    if (!(node instanceof Element)) return;
    const { changes } = this.entryOf(node, operation);
    changes.set(type, { type, parent, ...this.writeAgain(changes.get(type)) });
  }

  private writeAgain(known: Writes | undefined): Writes {
    return { times: (known?.times ?? 0) + 1, last: ++this.lastOrder };
  }

  /** The operation whose work goes on after it was called. */
  private workingOn(changed: Element, record: MutationRecord): TracedOperation | undefined {
    const attribute = record.type === 'attributes' && record.attributeName !== 'class';
    for (let element: Element | null = changed; element; element = element.parentElement) {
      const entries = this.histories.get(element)?.entries ?? [];
      for (let index = entries.length - 1; index >= 0; index--) {
        const { operation, selected } = entries[index];
        if (!operation || !selected || operation.status === 'unfollowed') continue;
        if (element !== changed && ONLY_ITSELF.has(operation.name)) continue;
        if (operation.status === 'running' || operation.name === 'runChoreography') {
          return operation;
        }
        if (operation.name === 'tween' && operation.status === 'done' && attribute) {
          return operation;
        }
      }
    }
    return undefined;
  }

  /** The entry of the operation, or of the changes outside one that go on. */
  private entryOf(element: Element, operation: TracedOperation | null): Entry {
    let history = this.histories.get(element);
    if (!history) {
      history = { entries: [], dropped: false };
      this.histories.set(element, history);
    }
    const { entries } = history;
    for (let index = entries.length - 1; index >= 0; index--) {
      if (entries[index].operation === operation) return entries[index];
      if (operation === null) break;
    }
    const entry: Entry = {
      order: ++this.lastOrder,
      operation,
      outermost: (operation && this.calls.get(operation)) ?? null,
      at: operation ?? this.now(),
      selected: false,
      changes: new Map(),
    };
    entries.push(entry);
    if (entries.length > MAX_ENTRIES) {
      entries.shift();
      history.dropped = true;
    }
    return entry;
  }
}

/** The elements of `selectedElement`: a jQuery object, or the element itself. */
function selectedIn(data: object | undefined): Element[] {
  const value: unknown = data && Object.getOwnPropertyDescriptor(data, 'selectedElement')?.value;
  if (value instanceof Element) return [value];
  if (typeof value !== 'object' || value === null || !('jquery' in value)) return [];
  return Array.from(value as unknown as ArrayLike<unknown>)
    .slice(0, MAX_SELECTED)
    .filter(item => item instanceof Element);
}

/** The white space between two elements is no content. */
const isShown = (node: Node) =>
  node instanceof Element || (node instanceof Text && node.data.trim() !== '');

const nameOf = (node: Node) => preview(node instanceof Text ? node.data.trim() : node);

function describeChange([key, change]: [string | Node, Change]): ElementChange {
  const { times } = change;
  switch (change.type) {
    case 'attribute': {
      const what = String(key).slice(1);
      return { what, text: changedAttribute(what, change.from, change.to), times };
    }
    case 'text':
      return { what: 'text', text: changedAttribute('text', change.from, change.to), times };
    case 'content':
      return { what: 'content', text: changedContent(change), times };
    case 'inserted':
      return { what: 'inserted', text: `in ${change.parent}`, times };
    case 'removed':
      return { what: 'removed', text: `from ${change.parent}`, times };
  }
}

/** What of the compared state a change is about. */
function partsOf(name: string | Node, change: Change): string[] {
  if (change.type === 'text' || change.type === 'content') return ['text'];
  if (change.type !== 'attribute') return [];
  if (name === '@style') return ['style', 'visible'];
  if (name === '@hidden') return ['visible'];
  if (name !== '@class') return [];
  const [before, after] = [classesOf(change.from), classesOf(change.to)];
  const changed = [...new Set([...before, ...after])].filter(
    className => before.has(className) !== after.has(className)
  );
  return [...changed.map(className => `class ${className}`), 'visible'];
}

function placeOf({ operation, outermost }: Entry): OperationPlace | null {
  if (!operation) return null;
  const { actionId, actionName, phase, index, name } = operation;
  return { actionId, actionName, phase, index, name, calledFrom: callOf(outermost) };
}

const callOf = (call: TracedOperation | null): ElementEntry['calledFrom'] =>
  call && {
    actionId: call.actionId,
    actionName: call.actionName,
    phase: call.phase,
    index: call.index,
  };

function describeEntry(
  entry: Entry,
  changes: readonly ElementChange[],
  order = Math.max(entry.order, ...[...entry.changes.values()].map(({ last }) => last))
): ElementEntry {
  const { operation, outermost } = entry;
  const { timeline = null, position = null } = entry.at ?? {};
  const when = { order, timeline, position };
  if (!operation) return { ...when, operation: null, calledFrom: null, changes };
  const { seq, actionId, actionName, phase, index, name, status, error } = operation;
  return {
    ...when,
    operation: { seq, actionId, actionName, phase, index, name, status, error },
    calledFrom: callOf(outermost),
    changes,
  };
}
