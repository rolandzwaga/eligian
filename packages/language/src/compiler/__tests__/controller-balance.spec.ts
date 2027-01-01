/**
 * The controller / class walker lifted from tour-controllers.spec.ts (spec 058, FR-028, C8):
 * `$operationdata` resolution, the selection / controller / class events of an operation list
 * (following requestAction + startAction), and the per-timeline lifecycle balance.
 */

import type { IEngineConfiguration } from 'eligius';
import { describe, expect, it } from 'vitest';
import {
  type ActionBody,
  resolveOperationData,
  type WalkedOperation,
  walkOperations,
} from '../config-walk.js';
import { controllerBalance } from '../controller-balance.js';
import { getAllOperations } from '../operations/index.js';

const op = (systemName: string, operationData?: Record<string, unknown>): WalkedOperation =>
  operationData === undefined ? { systemName } : { systemName, operationData };

const call = (name: string, actionOperationData?: Record<string, unknown>): WalkedOperation[] => [
  op('requestAction', { systemName: name }),
  op('startAction', actionOperationData === undefined ? {} : { actionOperationData }),
];

describe('resolveOperationData', () => {
  it('resolves $operationdata references deeply', () => {
    expect(
      resolveOperationData(
        { a: '$operationdata.x', b: ['$operationdata.y'], c: 'plain', d: 3 },
        { x: 1, y: 'z' }
      )
    ).toEqual({ a: 1, b: ['z'], c: 'plain', d: 3 });
  });
});

describe('walkOperations', () => {
  it('tracks selection, controllers and classes', () => {
    const result = walkOperations(
      [
        op('selectElement', { selector: '#x' }),
        op('getControllerInstance', { systemName: 'KeyboardController' }),
        op('addControllerToElement'),
        op('addClass', { className: 'a' }),
        op('removeClass', { className: 'b' }),
        op('toggleClass', { className: 'c' }),
        op('removeControllerFromElement', { controllerName: 'KeyboardController' }),
      ],
      new Map()
    );
    expect(result.events).toEqual([
      {
        kind: 'controller-added',
        selector: '#x',
        controller: 'KeyboardController',
        data: {},
        at: 2,
      },
      { kind: 'class-added', selector: '#x', className: 'a', at: 3 },
      { kind: 'class-removed', selector: '#x', className: 'b', at: 4 },
      { kind: 'class-toggled', selector: '#x', className: 'c', at: 5 },
      { kind: 'controller-removed', selector: '#x', controller: 'KeyboardController', at: 6 },
    ]);
    expect(result.unresolved).toEqual([]);
  });

  it('substitutes arguments', () => {
    const actions = new Map<string, ActionBody>([
      [
        'attach',
        {
          startOperations: [
            op('setOperationData', { properties: { leaked: 'yes' } }),
            op('selectElement', { selector: '$operationdata.view' }),
            op('getControllerInstance', { systemName: 'ProgressbarController' }),
            op('addControllerToElement'),
          ],
        },
      ],
    ]);
    const result = walkOperations(
      [
        op('setOperationData', { properties: { kept: 'k' } }),
        ...call('attach', { view: '#a' }),
        op('selectElement', { selector: '#b' }),
        op('addClass', { className: '$operationdata.leaked' }),
        op('removeClass', { className: '$operationdata.kept' }),
      ],
      actions
    );
    expect(result.events).toEqual([
      {
        kind: 'controller-added',
        selector: '#a',
        controller: 'ProgressbarController',
        data: {},
        at: 2,
      },
      { kind: 'class-added', selector: '#b', className: undefined, at: 4 },
      { kind: 'class-removed', selector: '#b', className: 'k', at: 5 },
    ]);
    expect(result.unresolved).toEqual([]);
  });

  it('controller-added carries the resolved operation data', () => {
    const actions = new Map<string, ActionBody>([
      [
        'listen',
        {
          startOperations: [
            op('selectElement', { selector: '$operationdata.target' }),
            op('getControllerInstance', { systemName: 'DOMEventListenerController' }),
            op('addControllerToElement', {
              eventName: '$operationdata.event',
              actions: ['$operationdata.handler'],
            }),
          ],
        },
      ],
    ]);
    const result = walkOperations(
      [...call('listen', { target: '#go', event: 'click', handler: '__on__play' })],
      actions
    );
    const added = result.events.find(event => event.kind === 'controller-added');
    expect(added).toEqual({
      kind: 'controller-added',
      selector: '#go',
      controller: 'DOMEventListenerController',
      data: { eventName: 'click', actions: ['__on__play'] },
      at: 1,
    });
    const data = added?.kind === 'controller-added' ? added.data : undefined;
    expect(data?.eventName).toBe('click');
    expect(data?.actions).toEqual(['__on__play']);
    expect(result.unresolved).toEqual([]);
  });

  it('an operation without its own property reads the parameter of that name from the data', () => {
    // `action unclick(selector) [ selectElement(selector) … ]` and `removeClass(className)`
    // compile to operationData null: the argument reaches them by name, through the data
    const actions = new Map<string, ActionBody>([
      [
        'unclick',
        {
          startOperations: [
            op('selectElement'),
            op('removeControllerFromElement', { controllerName: 'DOMEventListenerController' }),
          ],
        },
      ],
      ['unmark', { startOperations: [op('selectElement', { selector: '#b' }), op('removeClass')] }],
    ]);
    const result = walkOperations(
      [...call('unclick', { selector: '#a' }), ...call('unmark', { className: 'on' })],
      actions
    );
    expect(result.events).toEqual([
      {
        kind: 'controller-removed',
        selector: '#a',
        controller: 'DOMEventListenerController',
        at: 1,
      },
      { kind: 'class-removed', selector: '#b', className: 'on', at: 3 },
    ]);
  });

  it('follows endAction into the end operations', () => {
    const actions = new Map<string, ActionBody>([
      [
        'light',
        {
          startOperations: [op('addClass', { className: 'lit' })],
          endOperations: [op('removeClass', { className: '$operationdata.name' })],
        },
      ],
    ]);
    const result = walkOperations(
      [
        op('selectElement', { selector: '#box' }),
        op('requestAction', { systemName: 'light' }),
        op('endAction', { actionOperationData: { name: 'lit' } }),
      ],
      actions
    );
    expect(result.events).toEqual([
      { kind: 'class-removed', selector: '#box', className: 'lit', at: 2 },
    ]);
    expect(result.unresolved).toEqual([]);
  });

  it('records unresolved calls', () => {
    const actions = new Map<string, ActionBody>([
      ['again', { startOperations: [op('addClass', { className: 'loop' }), ...call('again')] }],
    ]);
    const walked = () =>
      walkOperations(
        [...call('missing'), ...call('again'), op('addClass', { className: 'after' })],
        actions
      );
    expect(walked).not.toThrow();
    const result = walked();
    expect([...result.unresolved].sort()).toEqual(['again', 'missing']);
    expect(result.events[result.events.length - 1]).toEqual({
      kind: 'class-added',
      selector: undefined,
      className: 'after',
      at: 4,
    });
  });

  it('gives every operation that runs, with its data and the selection', () => {
    const actions = new Map<string, ActionBody>([
      ['show', { startOperations: [op('setStyle', { properties: { top: '$operationdata.y' } })] }],
    ]);
    const { operations, events } = walkOperations(
      [op('selectElement', { selector: '#a' }), ...call('show', { y: 3 }), op('log')],
      actions
    );
    expect(operations).toEqual([
      { name: 'selectElement', data: { selector: '#a' }, selector: '#a', at: 0 },
      { name: 'setStyle', data: { properties: { top: 3 } }, selector: '#a', at: 2 },
      { name: 'log', data: {}, selector: '#a', at: 3 },
    ]);
    expect(events).toEqual([
      { kind: 'style-set', operation: 'setStyle', selector: '#a', values: { top: 3 }, at: 2 },
    ]);
  });

  it('forgets what clearOperationData and override take away', () => {
    const actions = new Map<string, ActionBody>([
      [
        'mark',
        {
          startOperations: [
            op('clearOperationData', { properties: ['className'] }),
            op('addClass'),
            op('clearOperationData'),
            op('addClass', { className: '$operationdata.other' }),
            op('selectElement', { selector: '#b' }),
            op('setOperationData', { properties: { className: 'kept' }, override: true }),
            op('addClass'),
          ],
        },
      ],
    ]);
    const { events } = walkOperations(
      [op('selectElement', { selector: '#a' }), ...call('mark', { className: 'lost', other: 'x' })],
      actions
    );
    expect(events).toEqual([
      { kind: 'class-added', selector: '#a', className: undefined, at: 2 },
      { kind: 'class-added', selector: undefined, className: undefined, at: 2 },
      { kind: 'class-added', selector: undefined, className: 'kept', at: 2 },
    ]);
  });

  /** An operation that works on the selected element, and why the walker has no event for it */
  const WITHOUT_EVENT: Readonly<Record<string, string>> = {
    animate: 'an animation: what it leaves depends on time and on reduced motion',
    animateWithClass: 'takes its class away itself',
    runChoreography: 'undone by the timeline',
    tween: 'undone by the timeline',
    getAttributesFromElement: 'reads',
    getControllerFromElement: 'reads',
    getElementDimensions: 'reads',
    getFormData: 'reads',
    getTextContent: 'reads',
    isElementInViewport: 'reads',
    validateForm: 'reads',
    scrollToElement: 'moves the view, not the element',
    setFocus: 'moves the focus, not the element',
    setFormValue: 'the value of a field, which is for the viewer to change',
    reparentElement: 'moves the element: its state stays',
    toggleElement: 'shows or hides: which of the two is only known while playing',
    toggleFormElement: 'switches on or off: which of the two is only known while playing',
  };

  it('has an event, or a reason for none, for every operation on the selected element', () => {
    const names = getAllOperations()
      .filter(({ dependencies }) => dependencies.some(({ name }) => name === 'selectedElement'))
      .map(({ systemName }) => systemName);
    expect(names.length).toBeGreaterThan(20);
    const silent = names.filter(
      name => walkOperations([op(name, { className: 'a' })], new Map()).events.length === 0
    );
    expect(silent.sort()).toEqual(Object.keys(WITHOUT_EVENT).sort());
  });
});

describe('controllerBalance', () => {
  const lifecycle = (startOperations: WalkedOperation[], endOperations: WalkedOperation[]) => ({
    id: 'lifecycle',
    name: 'timeline-lifecycle',
    duration: { start: 0 },
    startOperations,
    endOperations,
  });
  const config = {
    actions: [
      {
        id: 'leave',
        name: 'detach',
        startOperations: [
          op('selectElement', { selector: '$operationdata.view' }),
          op('removeControllerFromElement', { controllerName: 'ProgressbarController' }),
        ],
      },
    ],
    timelines: [
      {
        uri: 'Hub',
        timelineActions: [
          lifecycle(
            [
              op('selectElement', { selector: '#stage' }),
              op('getControllerInstance', { systemName: 'KeyboardController' }),
              op('addControllerToElement'),
              op('selectElement', { selector: '#bar' }),
              op('getControllerInstance', { systemName: 'ProgressbarController' }),
              op('addControllerToElement'),
            ],
            [
              op('selectElement', { selector: '#stage' }),
              op('removeControllerFromElement', { controllerName: 'KeyboardController' }),
              ...call('detach', { view: '#bar' }),
            ]
          ),
        ],
      },
      { uri: 'Plain', timelineActions: [] },
    ],
  } as unknown as IEngineConfiguration;

  it('lifecycle adds and removes per timeline', () => {
    expect(controllerBalance(config)[0]).toEqual({
      timeline: 'Hub',
      added: ['#bar ProgressbarController', '#stage KeyboardController'],
      removed: ['#bar ProgressbarController', '#stage KeyboardController'],
      unresolved: [],
    });
  });

  it('a timeline without lifecycle gets empty lists', () => {
    expect(controllerBalance(config)[1]).toEqual({
      timeline: 'Plain',
      added: [],
      removed: [],
      unresolved: [],
    });
  });
});
