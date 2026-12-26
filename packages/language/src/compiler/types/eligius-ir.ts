/**
 * Intermediate Representation (IR) Types for Eligius DSL Compiler
 *
 * This module defines the internal representation used by the compiler
 * after parsing and before JSON emission.
 *
 * T278: Refactored to import Eligius types directly instead of duplicating them.
 * The IR now uses Eligius types with additional compiler-specific metadata.
 *
 * @module eligius-ir
 */

import type {
  IEndableActionConfiguration,
  IEngineConfiguration,
  IEngineInfo,
  IEventActionConfiguration,
  ILabel,
  IOperationConfiguration,
  IPositionRouteConfiguration,
  ITimelineActionConfiguration,
  ITimelineConfiguration,
  ITimelineProviderSettings,
  TimelineTypes,
  TLanguageCode,
  TOperationData,
  TTimelineProviderSettings,
} from 'eligius';
import type { HostModule } from '../operations/host-operations.js';
import type { JsonValue, SourceLocation } from './common.js';
import type { OperationOrigin } from './operation-origin.js';

// Re-export for external use
// Re-export Eligius types for convenience
export type {
  IEndableActionConfiguration,
  IEngineConfiguration,
  IEngineInfo,
  IEventActionConfiguration,
  ILabel,
  IOperationConfiguration,
  IPositionRouteConfiguration,
  ITimelineActionConfiguration,
  ITimelineConfiguration,
  JsonValue,
  TimelineTypes,
  TLanguageCode,
  TOperationData,
  TTimelineProviderSettings,
};

/**
 * T279: EligiusIR now wraps IEngineConfiguration with a SourceMap
 *
 * This is the root type returned by the transformer.
 * It contains:
 * - config: The actual IEngineConfiguration that will be serialized to JSON
 * - sourceMap: Parallel structure tracking source locations for error reporting
 * - metadata: Compiler metadata (DSL version, compiler version, etc.)
 *
 * The transformer builds IEngineConfiguration directly, and the emitter
 * just serializes it (no transformation needed).
 */
export type EligiusIR = {
  readonly config: IEngineConfiguration;
  readonly sourceMap: SourceMap;
  readonly metadata?: MetadataIR;
  /** Idea #24: the extensions module (path as written) and its declared names */
  readonly host?: HostModule;
  /** Spec 060 FR-010: the shader templates, `shader/<path>` → text (BOM stripped) */
  readonly templates?: Readonly<Record<string, string>>;
};

/**
 * T279: SourceMap - Parallel structure tracking source locations
 *
 * Maps entity IDs to their source locations for error reporting.
 * This keeps source location tracking separate from the Eligius config.
 */
export type SourceMap = {
  readonly root: SourceLocation; // Location of the program root
  readonly actions: ReadonlyMap<string, SourceLocation>; // action.id → location
  readonly operations: ReadonlyMap<string, SourceLocation>; // operation.id → location
  readonly timelines: ReadonlyMap<string, SourceLocation>; // timeline.id → location
  readonly timelineActions: ReadonlyMap<string, SourceLocation>; // timelineAction.id → location
  readonly origins: ReadonlyMap<string, OperationOrigin>; // operation.id → origin (spec 058 FR-042)
  readonly routes: readonly SourceLocation[]; // config.routes[i] → location (spec 061)
  readonly marks: readonly MarkIR[]; // the marks, which the config does not have
};

/** A mark (`mark intro at 5s`): it is in the source map only, the config has no such thing. */
export type MarkIR = {
  readonly name: string;
  readonly timelineUri: string;
  readonly position: number;
  readonly sourceLocation: SourceLocation;
};

/**
 * Spec 061 FR-016: a route declaration as the compiler builds it, an Eligius position route
 * plus the location of its `route` declaration (stripped before emission).
 */
export type RouteIR = IPositionRouteConfiguration & { readonly sourceLocation: SourceLocation };

/**
 * T279: TimelineProviderSettingsIR now uses Eligius TTimelineProviderSettings
 * Re-exported for backward compatibility
 */
export type TimelineProviderSettingsIR = TTimelineProviderSettings;

/**
 * T279: TimelineProviderSettingIR now uses Eligius ITimelineProviderSettings
 * Re-exported for backward compatibility
 */
export type TimelineProviderSettingIR = ITimelineProviderSettings;

/**
 * T278: TimelineConfigIR extends Eligius ITimelineConfiguration with sourceLocation
 * Uses TimelineActionIR[] which includes sourceLocation for error reporting
 */
export type TimelineConfigIR = {
  readonly id: string;
  readonly uri: string; // Eligius requires string, not string | undefined
  readonly type: TimelineTypes; // Using Eligius TimelineTypes
  readonly duration: number;
  readonly loop: boolean;
  readonly selector: string;
  /**
   * Per-timeline position source settings. Media timelines carry their own
   * `VideoPositionSource` `selector` and `sources` here (merged over
   * `timelineProviderSettings.mediaplayer.positionSource` by the engine).
   */
  readonly positionSource?: ITimelineConfiguration['positionSource'];
  readonly timelineActions: ReadonlyArray<TimelineActionIR>;
  readonly sourceLocation: SourceLocation;
};

/**
 * T278: TimelineType now uses Eligius TimelineTypes
 * Eligius defines: 'animation' | 'mediaplayer'
 * We extend with legacy types for backward compatibility during DSL parsing
 */
type TimelineType =
  | TimelineTypes // Eligius types: 'animation' | 'mediaplayer'
  | 'raf' // Legacy - mapped to 'animation' during transformation
  | 'video' // Legacy - mapped to 'mediaplayer' during transformation
  | 'audio' // Legacy - mapped to 'mediaplayer' during transformation
  | 'custom'; // Custom providers (may not be in Eligius core types)

/**
 * DEPRECATED: Old timeline IR (kept for backward compatibility during migration)
 */
export type TimelineIR = {
  readonly provider: TimelineType;
  readonly source?: string; // e.g., "video.mp4", "audio.mp3"
  readonly options?: Readonly<Record<string, JsonValue>>;
  readonly sourceLocation: SourceLocation;
};

/**
 * T278: DurationIR extends Eligius IDuration to support TimeExpression
 * Eligius IDuration only supports numbers, but DSL needs compile-time expressions
 */
type DurationIR = {
  readonly start: number | TimeExpression;
  readonly end: number | TimeExpression;
};

/**
 * T278: EndableActionIR extends Eligius IEndableActionConfiguration with sourceLocation
 * Adds sourceLocation for error reporting and uses OperationConfigIR for operations
 */
export type EndableActionIR = {
  readonly id: string;
  readonly name: string;
  readonly startOperations: ReadonlyArray<OperationConfigIR>;
  readonly endOperations: ReadonlyArray<OperationConfigIR>;
  readonly sourceLocation: SourceLocation;
};

/**
 * T278: TimelineActionIR extends Eligius ITimelineActionConfiguration with sourceLocation
 * Uses DurationIR instead of IDuration to support TimeExpression
 */
export type TimelineActionIR = {
  readonly id: string;
  readonly name: string;
  readonly startOperations: ReadonlyArray<OperationConfigIR>;
  readonly endOperations: ReadonlyArray<OperationConfigIR>;
  readonly duration: DurationIR;
  readonly sourceLocation: SourceLocation;
  /**
   * The timeline's `on enter` / `on leave` action (audit idea #6): open-ended
   * (also `open`), kept by the optimizer and not part of the timeline's duration.
   */
  readonly lifecycle?: true;
  /**
   * An open-ended action: the lifecycle action, an open range (`at 5s.. [ … ]`)
   * or an open stagger item. duration.end is -1; emitted without an end (Eligius
   * reads a missing end as Infinity), not part of the timeline's duration.
   */
  readonly open?: true;
};

/**
 * T278: EventActionIR extends Eligius IEventActionConfiguration with sourceLocation
 */
export type EventActionIR = {
  readonly id: string;
  readonly name: string;
  readonly startOperations: ReadonlyArray<OperationConfigIR>;
  readonly eventName: string;
  readonly eventTopic?: string;
  readonly sourceLocation: SourceLocation;
};

/**
 * T278: OperationConfigIR extends Eligius IOperationConfiguration with sourceLocation
 * Eligius type doesn't include sourceLocation (needed for error reporting)
 *
 * Spec 058 Phase 3 (FR-040): `origin` names the construct that generated the operation.
 * Required, so every construction site sets it; neither field reaches the emitted config.
 */
export type OperationConfigIR = IOperationConfiguration<TOperationData> & {
  readonly sourceLocation: SourceLocation;
  readonly origin: OperationOrigin;
};

/**
 * DEPRECATED: Old Event IR (kept for backward compatibility during migration)
 * This represents the DSL's simplified "event" concept, which maps to Eligius's TimelineAction
 */
export type EventIR = {
  readonly id: string;
  readonly start: number | TimeExpression;
  readonly end: number | TimeExpression;
  readonly actions: ReadonlyArray<ActionIR>;
  readonly conditions?: ReadonlyArray<ConditionIR>;
  readonly metadata?: Readonly<Record<string, JsonValue>>;
  readonly sourceLocation: SourceLocation;
};

/**
 * Action definition - reusable action template (like a function)
 *
 * These are standalone actions that can be invoked from events using
 * action calls. This enables powerful code reuse and composition.
 */
export type ActionDefinitionIR = {
  readonly name: string;
  readonly parameters: ReadonlyArray<ParameterIR>;
  readonly operations: ReadonlyArray<OperationIR>;
  readonly sourceLocation: SourceLocation;
};

/**
 * Parameter definition for action definitions
 */
export type ParameterIR = {
  readonly name: string;
  readonly type: ParameterType;
  readonly defaultValue?: JsonValue;
  readonly sourceLocation: SourceLocation;
};

type ParameterType = 'selector' | 'number' | 'string' | 'boolean';

/**
 * Time expression - supports relative times, calculations
 */
export type TimeExpression =
  | { readonly kind: 'literal'; readonly value: number }
  | { readonly kind: 'variable'; readonly name: string }
  | {
      readonly kind: 'binary';
      readonly op: '+' | '-' | '*' | '/';
      readonly left: TimeExpression;
      readonly right: TimeExpression;
    };

/**
 * Action - what happens when an event triggers
 *
 * Actions can be either:
 * 1. Built-in high-level actions (show, hide, animate, trigger)
 * 2. Calls to user-defined action definitions
 * 3. Raw Eligius operations
 */
export type ActionIR = BuiltInActionIR | ActionCallIR | RawOperationIR;

/**
 * Built-in high-level action
 */
export type BuiltInActionIR = {
  readonly kind: 'built-in';
  readonly type: BuiltInActionType;
  readonly target?: TargetSelector;
  readonly properties?: Readonly<Record<string, JsonValue>>;
  readonly sourceLocation: SourceLocation;
};

type BuiltInActionType = 'show' | 'hide' | 'animate' | 'trigger';

/**
 * Call to a user-defined action
 */
export type ActionCallIR = {
  readonly kind: 'action-call';
  readonly actionName: string;
  readonly arguments: ReadonlyArray<ArgumentIR>;
  readonly sourceLocation: SourceLocation;
};

/**
 * Argument passed to an action call
 */
type ArgumentIR = {
  readonly value: JsonValue | TargetSelector | TimeExpression;
  readonly sourceLocation: SourceLocation;
};

/**
 * Raw Eligius operation (escape hatch)
 */
export type RawOperationIR = {
  readonly kind: 'raw-operation';
  readonly operation: OperationIR;
  readonly sourceLocation: SourceLocation;
};

/**
 * Eligius operation - atomic function
 */
export type OperationIR = {
  readonly systemName: string;
  readonly operationData?: Readonly<Record<string, JsonValue>>;
  readonly sourceLocation: SourceLocation;
};

/**
 * Target selector - CSS-like element selector
 */
export type TargetSelector = {
  readonly kind: 'id' | 'class' | 'element' | 'query';
  readonly value: string;
  readonly sourceLocation: SourceLocation;
};

/**
 * Condition - predicate for conditional event triggering
 */
type ConditionIR = {
  readonly kind: 'expression';
  readonly expression: string; // Boolean expression
  readonly sourceLocation: SourceLocation;
};

/**
 * Metadata - compilation metadata
 */
type MetadataIR = {
  readonly dslVersion: string;
  readonly compilerVersion: string;
  readonly compiledAt: string; // ISO 8601 timestamp
  readonly sourceFile?: string;
};
