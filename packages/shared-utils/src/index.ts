// Shared utilities for Eligian DSL
// Main export file

// The address of a file in a stylesheet, layout or config
export * from './address.js';
// Error types (Phase 2)
export * from './errors.js';
// File loading utilities (Phase 4 - US2)
export * from './file-loader.js';
// MIME type and kind of a file, by its extension
export * from './file-types.js';
// What a host module registers
export * from './host-module.js';
// The line ending of a text
export * from './line-ending.js';
// Locale type guards (inlined from eligius to keep its runtime out of Node bundles)
export * from './locale-guards.js';
// The files a module path can stand for
export * from './module-files.js';
// Package manager detection (spec 059 FR-041)
export * from './package-manager.js';
// Path resolution utilities (Phase 3 - US1)
export * from './path-resolver.js';
// Shared `_tag` discriminator guard
export * from './tag-guard.js';
// The text of a file without its byte order mark
export * from './text.js';
