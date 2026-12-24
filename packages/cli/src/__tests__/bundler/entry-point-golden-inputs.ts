/**
 * Spec 060 phase 3 (SC-012): the fixed inputs of the entry-point goldens. Built once at
 * module load: buildConfig numbers ids from a module counter (config-fixtures.ts), so the
 * config must never be rebuilt inside a function or a test.
 */
import type { IEngineConfiguration } from 'eligius';
import { buildConfig } from './config-fixtures.js';

export const ENTRY_POINT_GOLDEN_CONFIG: IEngineConfiguration = buildConfig({
  containerSelector: '#stage',
  initActions: [
    {
      name: 'init',
      startOperations: [
        { systemName: 'selectElement', operationData: { selector: '#stage' } },
        {
          systemName: 'getControllerInstance',
          operationData: { systemName: 'NavigationController' },
        },
        { systemName: 'addControllerToElement' },
      ],
    },
  ],
  actions: [],
  timelines: [
    {
      uri: 'main',
      type: 'animation',
      selector: '#stage',
      timelineActions: [
        {
          startTime: 0,
          endTime: 1,
          startOperations: [
            { systemName: 'selectElement', operationData: { selector: '#stage' } },
            { systemName: 'addClass', operationData: { className: 'on' } },
            { systemName: 'track', operationData: { eventName: 'x' } },
          ],
        },
      ],
    },
  ],
});

export const ENTRY_POINT_GOLDEN_OPERATIONS: string[] = [
  'selectElement',
  'getControllerInstance',
  'addControllerToElement',
  'addClass',
  'track',
];

/** One host operation, controller and function; no renderers. */
export const ENTRY_POINT_GOLDEN_HOST = {
  path: './host.ts',
  operations: ['track'],
  controllers: ['Confetti'],
  functions: ['formatPrice'],
  renderers: [] as string[],
  choreographies: [] as string[],
  setup: false,
};
