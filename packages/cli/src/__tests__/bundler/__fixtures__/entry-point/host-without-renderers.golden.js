// Auto-generated Eligius bundle entry point

import { createImporter, EngineFactory } from 'eligius/runtime';
import $ from 'jquery';

// Operations
import { selectElement, getControllerInstance, addControllerToElement, addClass } from 'eligius/runtime';

// Controllers
import { NavigationController } from 'eligius/runtime';

// Host module (extensions import)
import * as host from "./host.ts";

// Embedded configuration
const CONFIG = {
  "id": "test-config",
  "engine": {
    "systemName": "EligiusEngine"
  },
  "containerSelector": "#stage",
  "cssFiles": [],
  "language": "en-US",
  "layoutTemplate": "",
  "availableLanguages": [],
  "initActions": [
    {
      "id": "action-1",
      "name": "init",
      "startOperations": [
        {
          "id": "op-2",
          "systemName": "selectElement",
          "operationData": {
            "selector": "#stage"
          }
        },
        {
          "id": "op-3",
          "systemName": "getControllerInstance",
          "operationData": {
            "systemName": "NavigationController"
          }
        },
        {
          "id": "op-4",
          "systemName": "addControllerToElement"
        }
      ],
      "endOperations": []
    }
  ],
  "actions": [],
  "timelines": [
    {
      "id": "timeline-5",
      "type": "animation",
      "duration": 0,
      "loop": false,
      "selector": "#stage",
      "uri": "main",
      "timelineActions": [
        {
          "id": "action-6",
          "name": "",
          "startOperations": [
            {
              "id": "op-7",
              "systemName": "selectElement",
              "operationData": {
                "selector": "#stage"
              }
            },
            {
              "id": "op-8",
              "systemName": "addClass",
              "operationData": {
                "className": "on"
              }
            },
            {
              "id": "op-9",
              "systemName": "track",
              "operationData": {
                "eventName": "x"
              }
            }
          ],
          "endOperations": [],
          "duration": {
            "start": 0,
            "end": 1
          }
        }
      ]
    }
  ]
};

// Resource importer
function createBundleImporter() {
  return createImporter({
    operations: {
      selectElement, getControllerInstance, addControllerToElement, addClass,
      "track": host.operations?.["track"],
    },
    controllers: {
      NavigationController,
      "Confetti": host.controllers?.["Confetti"],
    },
    providers: {},
    functions: {
      "formatPrice": host.functions?.["formatPrice"],
    },
  });
}

// Initialization
function init(containerOrSelector) {
  return Promise.resolve().then(() => {
    const factory = new EngineFactory(createBundleImporter(), window, { motion: 'system' });
    const { engine } = factory.createEngine(CONFIG);
    const eligianDevHooks = window.__eligianDevHooks;
    if (Array.isArray(eligianDevHooks)) {
      for (const eligianDevHook of eligianDevHooks) eligianDevHook(engine);
    }
    return engine.init().then(() => engine.start()).then(() => engine);
  });
}

// Auto-init on DOMContentLoaded
document.addEventListener('DOMContentLoaded', () => {
  const container = document.querySelector(CONFIG.containerSelector);
  if (container) {
    window.EligiusBundled.ready = init(container);
    window.EligiusBundled.ready.catch(console.error);
  }
});

// Export for manual initialization
window.EligiusBundled = { init, CONFIG, ready: undefined };
