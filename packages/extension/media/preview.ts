// biome-ignore-all lint/correctness/noUnusedPrivateClassMembers: bullshit
/**
 * preview.ts - Webview script for Eligian preview
 *
 * This script runs in the webview context (browser environment) and:
 * - Handles postMessage communication with the extension
 * - Manages the Eligius engine lifecycle
 * - Controls timeline playback
 *
 * Constitution Principle I: Simplicity & Documentation
 * Constitution Principle XIII: Eligius Domain Expert Consultation
 */

import { createMessageRelay, relayTransport } from '@eligian/shared-utils/message-relay';
import * as eligius from 'eligius';
import {
  EligiusResourceImporter,
  EngineFactory,
  Eventbus,
  type IEligiusEngine,
  type IEngineConfiguration,
  type IEngineFactoryResult,
  type IEventbus,
  type IEventbusListener,
  type TLanguageCode,
} from 'eligius';
import $ from 'jquery';
import { createEngineLifecycleQueue } from './engine-lifecycle-queue.js';
import { type HostPayload, hostRegistrations, runHostSetup } from './host-registrations.js';
import { isKeyboardTimeline } from './keyboard-timeline.js';
import { showMessageSender } from './message-sender.js';
import {
  capturePlayhead,
  jumpTo,
  keepPositionEnabled,
  type PlayheadJump,
  type PlayheadSnapshot,
  restorePlayhead,
  withKeepPosition,
} from './playhead.js';
import {
  fillPicker,
  initialLanguage,
  languageOptions,
  pickedLanguage,
  showPlayhead,
  timelineOptions,
  timelinesOf,
  timeReadout,
  withPickedLanguage,
} from './preview-controls.js';
import {
  applyCSSLoad,
  applyCSSReload,
  applyCSSRemove,
  type DebugEvent,
  renderDebugEvents,
  renderErrorList,
} from './preview-dom.js';
import { scrollContainerProblem, scrollSelectorOf } from './scroll-check.js';
import { createScrollPlayer } from './scroll-play.js';

// Make jQuery available globally for Eligius operations
(window as any).$ = $;
(window as any).jQuery = $;

import lottie from 'lottie-web';

// Make lottie available globally for Eligius operations
(window as any).lottie = lottie;

// For a host module in a project that has not installed them (host-bundler-worker.ts)
(window as any).__eligianPackages = { eligius, jquery: $ };

// VS Code API (injected by webview)
declare function acquireVsCodeApi(): {
  postMessage(message: unknown): void;
  getState(): unknown;
  setState(state: unknown): void;
};

const vscode = acquireVsCodeApi();

/**
 * An element of the preview itself. The presentation is in the same document and has ids of its
 * own (`controls`, `scrubber`), so those of the preview have a prefix (preview.html).
 */
const previewElement = <T extends HTMLElement = HTMLElement>(id: string): T =>
  document.getElementById(`eligian-preview-${id}`) as T;

// Eligius engine instance (null until initialized)
let engine: IEligiusEngine | null = null;
let factory: EngineFactory | null = null;
let factoryResult: IEngineFactoryResult | null = null;

/**
 * The messages of the presentation (spec 067). On it are the engine, what the user sends by hand,
 * and the extension, which passes them on to the other previews.
 */
const messageRelay = createMessageRelay();
messageRelay.join('extension', ({ channel, data }) =>
  vscode.postMessage({ type: 'presentationMessage', payload: { channel, data } })
);

// Create shared eventbus for controlling playback
const eventbus: IEventbus = new Eventbus();

// Removers for the timeline listeners registered by setupTimelineEventListeners().
// Tracked so that re-initializing the engine does not accumulate duplicate
// listeners (which would multiply every state update / postMessage per re-init).
let timelineListenerRemovers: Array<() => void> = [];

// Scrubber, timeline and language pickers (audit idea #5)
/** The configuration of the running engine */
let currentConfig: IEngineConfiguration | null = null;
/** Removers of the listeners on the current engine (time, duration, timeline changes) */
let engineListenerRemovers: Array<() => void> = [];
/** A jump requested while no engine was ready (e.g. "Preview from 22s" opening the preview) */
let pendingJump: PlayheadJump | undefined;
/** True while an engine is being (re)created: jumps wait for it */
let initializing = false;
/** Whether the engine initialized: one that failed to has no position to keep */
let engineReady = false;
/** The playhead of the last engine that ran, until the next one is ready (idea #8) */
let keptPlayhead: PlayheadSnapshot | undefined;
/** True while the user drags the scrubber: time updates do not move it */
let scrubbing = false;

/** Whether the current timeline is a keyboard timeline: the arrow keys move it, not the clock */
function onKeyboardTimeline(): boolean {
  return engine !== null && isKeyboardTimeline(currentConfig?.timelines, engine.currentTimelineUri);
}

/** The scroll container of the current timeline, when it is a scroll timeline */
function scrollContainer(): Element | null | undefined {
  const selector = engine && scrollSelectorOf(currentConfig?.timelines, engine.currentTimelineUri);
  return selector ? document.querySelector(selector) : undefined;
}

/** Scrolls the container of a scroll timeline while the preview plays */
const scrollPlayer = createScrollPlayer({
  container: scrollContainer,
  duration: () => engine?.duration,
  loops: () =>
    currentConfig?.timelines.find(({ uri }) => uri === engine?.currentTimelineUri)?.loop === true,
});

/** Play. A scroll timeline may be playing already (listening), but stand still: scroll on. */
function requestPlay(): void {
  eventbus.broadcast('timeline-play-request', []);
  if (engine?.playState === 'playing') {
    scrollPlayer.play();
    updateControlStates(true);
  }
}

/** The user scrolls, clicks or types in the presentation: it stops scrolling by itself. */
function takeOver(event: Event): void {
  if (!scrollPlayer.playing) return;
  if (
    (event.target as Element | null)?.closest?.(
      '#eligian-preview-controls, #eligian-preview-debug-viewer'
    )
  )
    return;
  scrollPlayer.stop();
  // The timeline still follows the scroll position; Play scrolls on from here
  updateControlStates(false);
}
for (const type of ['wheel', 'touchmove', 'pointerdown', 'keydown']) {
  window.addEventListener(type, takeOver, { capture: true, passive: true });
}

/**
 * Initialize the Eligius engine with the given configuration.
 *
 * Timeline container elements are automatically created by Eligius via the layoutTemplate.
 */
/**
 * What 'initialize' carries: the config, (idea #24) the host module and (spec
 * 060 FR-014) the shader templates, registered trusted or not.
 */
interface EngineInit {
  readonly config: IEngineConfiguration;
  readonly host?: HostPayload;
  readonly templates?: Readonly<Record<string, string>>;
}

async function initializeEngine({ config, host, templates }: EngineInit): Promise<void> {
  initializing = true;
  try {
    keepPlayhead();
    const snapshot = keepPositionEnabled(vscode.getState()) ? keptPlayhead : undefined;
    setPlayheadStatus(undefined);

    // Clean up previous engine if exists (Eligius 2.0.0: use factoryResult.destroy())
    removeEngineListeners();
    if (factoryResult) {
      // Spec 060 FR-021: a failing init end list is reported; the reload goes on
      try {
        await factoryResult.destroy();
      } catch (error) {
        postInitFailures('end', error);
      } finally {
        factoryResult = null;
        engine = null;
      }
    }

    // Timeline containers are created by Eligius via layoutTemplate
    // (no need to manually create them here)

    // Create engine factory with shared eventbus
    // Idea #24: the program's host operations, controllers and functions
    const loadedHost = await hostRegistrations(host);
    const registrations = {
      ...loadedHost.registrations,
      ...(templates && Object.keys(templates).length > 0 ? { templates } : {}),
    };
    factory = new EngineFactory(new EligiusResourceImporter(registrations), window, {
      eventbus, // Pass our eventbus so we can control playback
      motion: 'system', // As the bundle does
      messages: { transport: relayTransport(messageRelay, 'engine') },
    });

    // Create engine from config (Eligius 2.0.0: destructure IEngineFactoryResult)
    const result = factory.createEngine(config);
    factoryResult = result;
    engine = result.engine;

    // The host module's setup (Flip jumps), before init() as in the bundle
    if (loadedHost.setup) runHostSetup(loadedHost.setup, result.engine, eventbus);

    // Initialize engine
    await engine.init();

    // Set up timeline event listeners for UI state updates
    setupTimelineEventListeners();

    // Show playback controls, the scrubber and the pickers
    showControls();
    currentConfig = config;
    bindEngineListeners(engine);
    fillPicker(
      previewElement<HTMLSelectElement>('timeline-select'),
      timelineOptions(config),
      engine.currentTimelineUri
    );

    // A requested jump wins over keeping the old position; otherwise back to
    // the same timeline and position, playing if it was
    const timelines = timelinesOf(config);
    const jump = pendingJump;
    pendingJump = undefined;
    if (jump) {
      setPlayheadStatus(await jumpTo(engine, jump, timelines));
    } else if (snapshot) {
      setPlayheadStatus(await restorePlayhead(engine, snapshot, timelines));
    }
    engineReady = true;
    keptPlayhead = undefined;
    applyLanguage(config);
    refreshPlayhead();
    showMessageSender(
      previewElement('message-row'),
      config.messages,
      relayTransport(messageRelay, 'hand')
    );

    // Scroll timelines: can the container actually scroll in the rendered layout?
    reportScrollContainer(config);

    // Notify extension of successful initialization
    vscode.postMessage({
      type: 'initialized',
      payload: { success: true },
    });
  } catch (error) {
    console.error('[Webview] ✗ Engine initialization failed:', error);

    // Notify extension of initialization failure (spec 060: located when it is an init operation)
    postInitFailures('start', error);

    // Also notify as failed initialization
    vscode.postMessage({
      type: 'initialized',
      payload: { success: false },
    });
  } finally {
    initializing = false;
  }
}

/** Keep the scrubber, readout and timeline picker in step with the engine. */
function bindEngineListeners(current: IEligiusEngine): void {
  removeEngineListeners();
  statusMessages.runtime = undefined;
  renderStatus();
  engineListenerRemovers = [
    current.on('time', position => {
      if (!scrubbing) refreshPlayhead(position);
      reportPlayhead(current, position);
    }),
    current.on('duration', () => refreshPlayhead()),
    current.on('seekComplete', position => {
      refreshPlayhead(position);
      reportPlayhead(current, position, true);
    }),
    current.on('timelineChange', uri => {
      previewElement<HTMLSelectElement>('timeline-select').value = uri;
      refreshPlayhead();
      showKeyboardHint(current.playState === 'playing');
      reportPlayhead(current, current.position, true);
      scrollPlayer.stop();
      if (current.playState === 'playing') scrollPlayer.play();
    }),
    // Idea #14: a timeline action that failed while the engine ran it. The
    // extension maps (action, phase, operation) back to the .eligian source.
    current.on('error', error => {
      statusMessages.runtime = `Runtime error: ${error.message}`;
      renderStatus();
      vscode.postMessage({
        type: 'runtimeError',
        payload: {
          message: error.message,
          actionId: error.actionId,
          actionName: error.actionName,
          phase: error.phase,
          operationSystemName: error.operationSystemName,
          operationIndex: error.operationIndex,
          // Eligius 4.2+: the startAction / endAction calls on the way, outermost first
          operationPath: error.operationPath?.map(({ systemName, index }) => ({
            systemName,
            index,
          })),
          timelineUri: current.currentTimelineUri,
          position: current.position,
        },
      });
    }),
    // 4.4.0 pauses exactly; the throttled 'time' before it may not have been posted
    current.on('pause', () => reportPlayhead(current, current.position, true)),
    // The duration is reported once more before the end; post it unthrottled too
    current.on('timelineComplete', () => reportPlayhead(current, current.position, true)),
  ];
}

/** Last time the playhead was posted to the extension (ms). */
let lastPlayheadPost = 0;
const PLAYHEAD_INTERVAL_MS = 250;

/**
 * Idea #14: tell the extension where the playhead is (about 4 times a second,
 * and right away after a seek or a timeline switch) so the editor can mark the
 * events that are running.
 */
function reportPlayhead(current: IEligiusEngine, position: number, now = false): void {
  const time = Date.now();
  if (!now && time - lastPlayheadPost < PLAYHEAD_INTERVAL_MS) return;
  lastPlayheadPost = time;
  vscode.postMessage({
    type: 'playhead',
    payload: { timelineUri: current.currentTimelineUri, position },
  });
}

function removeEngineListeners(): void {
  scrollPlayer.stop();
  if (engineListenerRemovers.length > 0) {
    // No engine runs any more: nothing is playing
    vscode.postMessage({ type: 'playhead', payload: null });
  }
  for (const remove of engineListenerRemovers) {
    remove();
  }
  engineListenerRemovers = [];
}

/** Show the engine's position (or `position`) on the scrubber and readout. */
function refreshPlayhead(position = engine?.position ?? 0): void {
  const scrubber = previewElement<HTMLInputElement>('scrubber');
  const readout = previewElement('time-readout');
  if (scrubber && readout) showPlayhead(scrubber, readout, position, engine?.duration);
}

/**
 * Go to a timeline and position: now when an engine is ready, else as soon as
 * the next one is (the preview may still be compiling).
 */
async function requestJump(jump: PlayheadJump): Promise<void> {
  if (!engine || initializing || !currentConfig) {
    pendingJump = jump;
    return;
  }
  setPlayheadStatus(await jumpTo(engine, jump, timelinesOf(currentConfig)));
  refreshPlayhead();
}

/** Fill the language picker and switch to the language picked before, if any. */
function applyLanguage(config: IEngineConfiguration): void {
  const language = initialLanguage(config, pickedLanguage(vscode.getState()));
  fillPicker(
    previewElement<HTMLSelectElement>('language-select'),
    languageOptions(config),
    language
  );
  if (language && language !== config.language) {
    eventbus.broadcast('language-change', [language as TLanguageCode]);
  }
}

/** Switch the preview to `language` and remember it across recompiles. */
function pickLanguage(language: string): void {
  vscode.setState(withPickedLanguage(vscode.getState(), language));
  const select = previewElement<HTMLSelectElement>('language-select');
  if (select) select.value = language;
  if (engine && !initializing) {
    eventbus.broadcast('language-change', [language as TLanguageCode]);
  }
}

/**
 * Keep the playhead across recompiles (idea #8): called before an engine is destroyed, by the
 * next initialization or by a compile error in between.
 */
function keepPlayhead(): void {
  if (!engineReady) return;
  keptPlayhead = capturePlayhead(engine);
  engineReady = false;
}

/**
 * Destroy the Eligius engine and clean up resources.
 * (Eligius 2.0.0: use factoryResult.destroy() to properly disconnect adapters)
 * Implementation is idempotent per FR-007 - safe to call multiple times.
 */
async function destroyEngine(): Promise<void> {
  keepPlayhead();
  removeEngineListeners();
  currentConfig = null;
  if (factoryResult) {
    try {
      await factoryResult.destroy();
      vscode.postMessage({ type: 'destroyed' });
    } catch (error) {
      postInitFailures('end', error);
    } finally {
      // Spec 060 (A-4): a rejected destroy() drops the engine too, so it is not destroyed twice
      factoryResult = null;
      engine = null;
      factory = null;
    }
  }
}

/**
 * The inner errors of an aggregate error (destroy() throws one for several), else the error
 * itself. Structural: the aggregate error class is ES2021 and the repo lib is ES2020.
 */
function innerErrors(error: unknown): unknown[] {
  const errors = error instanceof Error ? (error as { errors?: unknown }).errors : undefined;
  return Array.isArray(errors) ? errors : [error];
}

/** The operation context Eligius puts on an error thrown by an operation. */
interface OperationContext {
  readonly operationSystemName?: unknown;
  readonly operationIndex?: unknown;
  readonly operationPath?: unknown;
}

/**
 * Spec 060 FR-021: report an engine.init() (start) or destroy() (end) failure. An inner error
 * with an operation context goes to the extension as 'initFailure', to be located in the init
 * block; one without it as the generic 'error'.
 */
function postInitFailures(phase: 'start' | 'end', error: unknown): void {
  for (const inner of innerErrors(error)) {
    const message = inner instanceof Error ? inner.message : String(inner);
    const context = (typeof inner === 'object' && inner !== null ? inner : {}) as OperationContext;
    const path = Array.isArray(context.operationPath) ? context.operationPath : undefined;
    const name =
      typeof context.operationSystemName === 'string' ? context.operationSystemName : undefined;
    if (path === undefined && name === undefined) {
      vscode.postMessage({ type: 'error', payload: { message } });
      continue;
    }
    vscode.postMessage({
      type: 'initFailure',
      payload: {
        message,
        phase,
        operationSystemName: name,
        operationIndex:
          typeof context.operationIndex === 'number' ? context.operationIndex : undefined,
        operationPath: path?.map(
          ({ systemName, index }: { systemName: string; index: number }) => ({
            systemName,
            index,
          })
        ),
      },
    });
  }
}

/** How many events the debug viewer keeps, the newest ones. */
const MAX_DEBUG_EVENTS = 200;

/**
 * EventBus Debug Viewer - Implements IEventbusListener to monitor all EventBus events
 */
class EventbusDebugViewer implements IEventbusListener {
  private events: DebugEvent[] = [];
  private drawing = 0;
  private filterText = '';
  private isVisible = false;

  constructor() {
    this.setupUI();
  }

  /**
   * IEventbusListener implementation - called for every EventBus event
   */
  handleEvent(eventName: string, eventTopic: string | undefined, args: any[]): void {
    const event = { timestamp: Date.now(), eventName, eventTopic, args: this.serializeArgs(args) };
    this.events = [event, ...this.events.slice(0, MAX_DEBUG_EVENTS - 1)];

    // Update UI if visible
    if (this.isVisible) {
      // At most once per frame: many events can come in one
      cancelAnimationFrame(this.drawing);
      this.drawing = requestAnimationFrame(() => this.renderEvents());
    }
  }

  /**
   * Safely serialize arguments for display
   */
  private serializeArgs(args: any[]): any[] {
    try {
      // Use JSON parse/stringify to clone and handle circular references
      return JSON.parse(JSON.stringify(args));
    } catch (error) {
      return [`[Serialization Error: ${error}]`];
    }
  }

  /**
   * Setup UI event handlers
   */
  private setupUI(): void {
    // Toggle button
    const toggleBtn = previewElement('debug-toggle-btn');
    toggleBtn.addEventListener('click', () => this.toggle());

    // Clear button
    const clearBtn = previewElement('debug-clear-btn');
    clearBtn.addEventListener('click', () => this.clear());

    // Filter input
    const filterInput = previewElement<HTMLInputElement>('debug-filter');
    filterInput.addEventListener('input', () => {
      this.filterText = filterInput.value.toLowerCase();
      this.renderEvents();
    });

    // Make panel draggable
    this.setupDraggable();
  }

  /**
   * Setup draggable behavior for the debug panel
   */
  private setupDraggable(): void {
    const panel = previewElement('debug-viewer');
    const header = previewElement('debug-header');
    let isDragging = false;
    let currentX = 0;
    let currentY = 0;
    let initialX = 0;
    let initialY = 0;

    header.addEventListener('mousedown', (e: MouseEvent) => {
      isDragging = true;
      initialX = e.clientX - currentX;
      initialY = e.clientY - currentY;
    });

    document.addEventListener('mousemove', (e: MouseEvent) => {
      if (isDragging) {
        e.preventDefault();
        currentX = e.clientX - initialX;
        currentY = e.clientY - initialY;
        panel.style.transform = `translate(${currentX}px, ${currentY}px)`;
      }
    });

    document.addEventListener('mouseup', () => {
      isDragging = false;
    });
  }

  /**
   * Toggle debug viewer visibility
   */
  toggle(): void {
    this.isVisible = !this.isVisible;
    const panel = previewElement('debug-viewer');
    panel.style.display = this.isVisible ? 'flex' : 'none';

    if (this.isVisible) {
      this.renderEvents();
    }
  }

  /**
   * Clear all events
   */
  clear(): void {
    this.events = [];
    this.renderEvents();
  }

  /**
   * Render events to the UI
   */
  private renderEvents(): void {
    const container = previewElement('debug-events');

    // Filter events based on filter text
    const filteredEvents = this.filterText
      ? this.events.filter(
          event =>
            event.eventName.toLowerCase().includes(this.filterText) ||
            event.eventTopic?.toLowerCase().includes(this.filterText)
        )
      : this.events;

    // Built with textContent: event names, topics and args (operation data often
    // holds HTML strings) must show as text, not render as live markup.
    renderDebugEvents(container, filteredEvents);
  }
}

// Create debug viewer instance
const debugViewer = new EventbusDebugViewer();

// Serialize engine lifecycle work: the async message listener below is not
// awaited between events, so overlapping 'initialize' messages would otherwise
// destroy an engine that is still in `await engine.init()`.
const engineQueue = createEngineLifecycleQueue<EngineInit>({
  initialize: initializeEngine,
  destroy: destroyEngine,
});

// Listen for messages from extension
window.addEventListener('message', async event => {
  const message = event.data;

  switch (message.type) {
    case 'updateConfig': {
      // Prepare the DOM for a (re)compiled config: hide the loading and error
      // views and reveal the Eligius container. This message only updates
      // visibility — the engine itself is (re)initialized by the separate
      // 'initialize' message the extension sends immediately afterwards
      // (see PreviewPanel.compileAndUpdate), so we must NOT init here or the
      // engine would be created twice.
      previewElement('loading').style.display = 'none';
      previewElement('error-container').style.display = 'none';

      // Show eligius container (don't clear innerHTML - timeline containers will be created during init)
      const container = document.getElementById('eligius-container')!;
      container.style.display = 'block';
      break;
    }

    case 'showError': {
      // Hide loading, show errors
      previewElement('loading').style.display = 'none';
      document.getElementById('eligius-container')!.style.display = 'none';
      previewElement('error-container').style.display = 'block';

      // The playback controls belong to the previous (now stale) engine
      hideControls();

      // Compiler text is rendered with textContent: messages contain source text
      // (paths, string literals, token text) that must not become markup.
      renderErrorList(previewElement('error-list'), message.payload.errors ?? []);

      // Show source file if provided
      if (message.payload.sourceFile) {
        const errorHeader = previewElement('error-container').querySelector('h2')!;
        errorHeader.textContent = `Compilation Errors in ${message.payload.sourceFile}`;
      }

      // Stop the previous timeline: its audio/video would otherwise keep playing
      // behind the error view, driven by the still-visible controls.
      await engineQueue.destroy();
      break;
    }

    case 'showLoading':
      previewElement('loading').style.display = 'block';
      previewElement('error-container').style.display = 'none';
      break;

    // Engine commands
    case 'initialize':
      await engineQueue.initialize({
        config: message.payload.config,
        host: message.payload.host,
        templates: message.payload.templates,
      });
      break;

    // Playback commands broadcast the corresponding timeline request on the
    // eventbus so Eligius actually changes state. We do NOT echo
    // playbackStarted/Paused/Stopped here: the timeline-* listeners registered
    // in setupTimelineEventListeners() report the real state once Eligius acts,
    // so echoing would send a false confirmation before anything happened.
    case 'play':
      requestPlay();
      break;

    case 'pause':
      eventbus.broadcast('timeline-pause-request', []);
      break;

    case 'stop':
      eventbus.broadcast('timeline-stop-request', []);
      break;

    case 'restart':
      // Restart = stop then play (mirrors the restart button handler).
      eventbus.broadcast('timeline-stop-request', []);
      // Small delay to ensure stop completes before play.
      setTimeout(() => {
        eventbus.broadcast('timeline-play-request', []);
      }, 50);
      break;

    case 'destroy':
      await engineQueue.destroy();
      break;

    // Scrubbing, timelines and languages (audit idea #5)
    case 'previewAt':
      // "▶ Preview from 22s": go there and play
      await requestJump({
        timelineUri: message.payload.timelineUri,
        position: message.payload.position,
        play: true,
      });
      break;

    case 'seek':
      if (engine) {
        await requestJump({
          timelineUri: engine.currentTimelineUri,
          position: message.payload.position,
          play: false,
        });
      }
      break;

    case 'switchTimeline':
      await requestJump({
        timelineUri: message.payload.uri,
        position: message.payload.position ?? 0,
        play: engine?.playState === 'playing',
      });
      break;

    case 'presentationMessage':
      // From another preview
      messageRelay.send({ ...message.payload, from: 'extension' });
      break;

    case 'setLanguage':
      pickLanguage(message.payload.language);
      break;

    // CSS injection and hot-reload (Feature 011)
    case 'css-load': {
      const { cssId, content, loadOrder } = message.payload;
      // Creates or updates the stylesheet (textContent, never innerHTML) and
      // keeps it in cascade order, so reordered `styles` imports reorder it.
      applyCSSLoad(document, cssId, content, loadOrder);
      break;
    }

    case 'css-reload': {
      const { cssId, content } = message.payload;
      // Hot-reload: update content (timeline continues). Creates the stylesheet
      // when it is missing (e.g. its initial load failed and was then fixed).
      applyCSSReload(document, cssId, content);
      break;
    }

    case 'css-remove':
      applyCSSRemove(document, message.payload.cssId);
      break;

    case 'css-error': {
      // Keep previous CSS (if any) - no changes to DOM
      break;
    }
  }
});

/**
 * Update control button states based on playback state.
 */
function updateControlStates(isPlaying: boolean): void {
  const playBtn = previewElement<HTMLButtonElement>('play-btn');
  const pauseBtn = previewElement<HTMLButtonElement>('pause-btn');
  const stopBtn = previewElement<HTMLButtonElement>('stop-btn');
  const restartBtn = previewElement<HTMLButtonElement>('restart-btn');

  if (isPlaying) {
    playBtn.disabled = true;
    pauseBtn.disabled = false;
    stopBtn.disabled = false;
    restartBtn.disabled = false;
  } else {
    playBtn.disabled = false;
    pauseBtn.disabled = true;
    stopBtn.disabled = true;
    restartBtn.disabled = false;
  }
}

/** Status messages next to the controls, by source; shown together. */
const statusMessages: {
  playhead?: string;
  scroll?: string;
  keyboard?: string;
  runtime?: string;
} = {};

function renderStatus(): void {
  const status = previewElement('playhead-status');
  if (status) {
    status.textContent = [
      statusMessages.runtime,
      statusMessages.playhead,
      statusMessages.scroll,
      statusMessages.keyboard,
    ]
      .filter(Boolean)
      .join(' · ');
  }
}

/** Show (or clear, with undefined) the playhead status next to the controls. */
function setPlayheadStatus(message: string | undefined): void {
  statusMessages.playhead = message;
  renderStatus();
}

/** While a keyboard timeline plays, nothing moves until a key is pressed: say which. */
function showKeyboardHint(playing: boolean): void {
  statusMessages.keyboard =
    playing && onKeyboardTimeline() ? 'Press → or ← to step through this timeline' : undefined;
  renderStatus();
}

/**
 * Check the current timeline's scroll container (Feature 049) in the rendered
 * layout, show the problem in the status line and report it to the extension,
 * which shows it as a warning on the timeline in the Problems view.
 */
function reportScrollContainer(config: IEngineConfiguration): void {
  if (!engine) return;
  const uri = engine.currentTimelineUri;
  const selector = scrollSelectorOf(config.timelines, uri);
  const problem =
    selector === undefined
      ? undefined
      : scrollContainerProblem(
          document.querySelector(selector),
          selector,
          element => getComputedStyle(element).overflowY
        );
  statusMessages.scroll = problem;
  renderStatus();
  vscode.postMessage({ type: 'scrollContainer', payload: { timelineUri: uri, problem } });
}

/**
 * Show playback controls after engine initialization.
 */
function showControls(): void {
  const controls = previewElement('controls');
  controls.style.display = 'block';
  updateControlStates(false); // Initially not playing
}

/**
 * Hide playback controls (after a compile error: no usable engine is running).
 */
function hideControls(): void {
  const controls = previewElement('controls');
  controls.style.display = 'none';
}

/**
 * Set up event listeners for timeline state changes.
 * These listeners update the UI based on timeline events broadcast by Eligius.
 */
function setupTimelineEventListeners(): void {
  // Remove any listeners registered by a previous engine initialization before
  // re-registering. Without this, every re-init would stack another full set of
  // listeners, causing each timeline event to fire (and postMessage) N times.
  for (const remove of timelineListenerRemovers) {
    remove();
  }
  timelineListenerRemovers = [];

  timelineListenerRemovers.push(
    // Listen for PLAY event - timeline has started
    eventbus.on('timeline-play', () => {
      updateControlStates(true);
      // The presentation may have changed its layout since the engine started
      if (currentConfig) reportScrollContainer(currentConfig);
      scrollPlayer.play();
      showKeyboardHint(true);
      vscode.postMessage({ type: 'playbackStarted' });
    }),

    // Listen for PAUSE event - timeline has paused
    eventbus.on('timeline-pause', () => {
      scrollPlayer.stop();
      showKeyboardHint(false);
      updateControlStates(false);
      vscode.postMessage({ type: 'playbackPaused' });
    }),

    // Listen for STOP event - timeline has stopped
    eventbus.on('timeline-stop', () => {
      scrollPlayer.stop();
      // Back to the start, like any other timeline (Restart plays from there)
      const container = scrollContainer();
      if (container) {
        container.scrollTo({ top: 0, behavior: 'instant' });
        refreshPlayhead(0);
      }
      showKeyboardHint(false);
      updateControlStates(false);
      vscode.postMessage({ type: 'playbackStopped' });
    }),

    // Listen for COMPLETE event - timeline has finished
    eventbus.on('timeline-complete', () => {
      // A keyboard timeline that reached its end still listens to the keys
      if (onKeyboardTimeline()) return;
      scrollPlayer.stop();
      updateControlStates(false);
      vscode.postMessage({ type: 'playbackStopped' });
    }),

    // Listen for RESTART event - timeline has restarted
    eventbus.on('timeline-restart', () => {
      updateControlStates(true);
      vscode.postMessage({ type: 'playbackStarted' });
    }),

    // Register debug viewer to receive ALL eventbus events
    eventbus.registerEventlistener(debugViewer)
  );
}

// Initialize controls after DOM loads
window.addEventListener('DOMContentLoaded', () => {
  const playBtn = previewElement('play-btn');
  const pauseBtn = previewElement('pause-btn');
  const stopBtn = previewElement('stop-btn');
  const restartBtn = previewElement('restart-btn');

  // "Keep position on reload" (idea #8), persisted in the webview state
  const keepPosition = previewElement<HTMLInputElement>('keep-position');
  if (keepPosition) {
    keepPosition.checked = keepPositionEnabled(vscode.getState());
    keepPosition.addEventListener('change', () => {
      vscode.setState(withKeepPosition(vscode.getState(), keepPosition.checked));
    });
  }

  // Wire up button click handlers to broadcast timeline control events
  playBtn.addEventListener('click', requestPlay);

  pauseBtn.addEventListener('click', () => {
    eventbus.broadcast('timeline-pause-request', []);
  });

  stopBtn.addEventListener('click', () => {
    eventbus.broadcast('timeline-stop-request', []);
  });

  restartBtn.addEventListener('click', () => {
    // Restart = stop then play
    eventbus.broadcast('timeline-stop-request', []);
    // Small delay to ensure stop completes before play
    setTimeout(() => {
      eventbus.broadcast('timeline-play-request', []);
    }, 50);
  });

  // Wire up retry button for error handling
  const retryBtn = previewElement('retry-button');
  retryBtn.addEventListener('click', () => {
    vscode.postMessage({ type: 'retry' });
    // Show loading state
    previewElement('error-container').style.display = 'none';
    previewElement('loading').style.display = 'block';
  });
});

// Scrubber and pickers (audit idea #5), delegated so they work on whatever
// elements the document holds
document.addEventListener('input', event => {
  const target = event.target as HTMLInputElement | null;
  if (!target || target !== previewElement('scrubber')) return;
  // Show the dragged position; time updates leave the scrubber alone meanwhile
  scrubbing = true;
  previewElement('time-readout').textContent = timeReadout(Number(target.value), engine?.duration);
});

document.addEventListener('change', event => {
  const target = event.target as HTMLInputElement | HTMLSelectElement | null;
  switch (target) {
    case null:
      break;
    case previewElement('scrubber'):
      // Seek on release
      scrubbing = false;
      if (engine) {
        void requestJump({
          timelineUri: engine.currentTimelineUri,
          position: Number(target.value),
          play: false,
        });
      }
      break;
    case previewElement('timeline-select'):
      // Start of the picked timeline, playing if it was
      void requestJump({
        timelineUri: target.value,
        position: 0,
        play: engine?.playState === 'playing',
      });
      break;
    case previewElement('language-select'):
      // Like a language switch in the presentation: Eligius' 'language-change'
      pickLanguage(target.value);
      break;
  }
});

// Send ready message to extension
vscode.postMessage({ type: 'ready' });
