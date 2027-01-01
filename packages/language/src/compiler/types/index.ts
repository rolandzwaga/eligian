/**
 * Type Exports for Eligius DSL Compiler
 *
 * This module organizes all compiler types:
 * - Internal IR (Intermediate Representation) - our DSL-specific structures
 * - Eligius types - imported from the eligius package (target output format)
 * - Common types - shared utilities
 *
 * @module types
 */

// Re-export Eligius types (target output format)
export type {
  IActionConfiguration,
  IDuration,
  IEndableActionConfiguration,
  IEngineConfiguration,
  IEventActionConfiguration,
  IOperationConfiguration,
  IResolvedEngineConfiguration,
  ITimelineActionConfiguration,
  ITimelineConfiguration,
  TimelineTypes,
} from 'eligius';
// Common utility types
export * from './common.js';
// Our internal IR types
export * from './eligius-ir.js';
