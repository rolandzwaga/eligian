/**
 * The timeline review checks (spec 058 phase 2, FR-050, FR-024; plan A2; the captions: spec 065):
 * findings about a program's timelines that only need its AST, its layout and
 * the file system. Shared by `eligian check`'s review pass and the MCP server's
 * `assets.problems`, so both report the same. Pure: no services, no workspace.
 */
import { existsSync, readFileSync } from 'node:fs';
import * as path from 'node:path';
import { isLocalAddress, splitAddress } from '@eligian/shared-utils';
import { type AstNode, AstUtils, type CstNode, GrammarUtils } from 'langium';
import { parseSelector } from '../css/selector-parser.js';
import {
  type CaptionsEntry,
  isInteractionStatement,
  isOperationCall,
  isStringLiteral,
  type Program,
  type Timeline,
} from '../generated/ast.js';
import { readLayoutHtml, scanLayoutElements } from '../html/layout-elements.js';
import { getOperationCallName } from '../utils/operation-call-utils.js';
import { resolveImportRelativePath } from '../utils/path-utils.js';
import { getInitBlocks, getTimelines } from '../utils/program-helpers.js';

export const TIMELINE_REVIEW_CODES = [
  'media-file-missing',
  'media-from-duplicate',
  'timeline-container-not-in-layout',
  'captions-file-missing',
  'captions-not-webvtt',
  'media-timeline-first-without-start-gesture',
  'entry-timeline-without-enter',
] as const;
export type TimelineReviewCode = (typeof TIMELINE_REVIEW_CODES)[number];
/** The asset problems among them (FR-024, and the caption files) */
export const ASSET_REVIEW_CODES: readonly TimelineReviewCode[] = TIMELINE_REVIEW_CODES.slice(0, 5);

export interface TimelineFinding {
  readonly code: TimelineReviewCode;
  readonly message: string;
  /** The timeline's source name */
  readonly timeline: string;
  /** 1-based range of the reported property (the `from` string, the `in` selector, or the name) */
  readonly line: number;
  readonly column: number;
  readonly endLine: number;
  readonly endColumn: number;
  /** Media codes: the resolved absolute path; none for a web address */
  readonly path?: string;
}

type ReportedProperty = 'source' | 'containerSelector' | 'name' | 'path';

const isMedia = (timeline: Timeline): boolean =>
  timeline.provider === 'video' || timeline.provider === 'audio';

/** Case-insensitive on Windows, where the file system is. */
const comparable = (p: string): string => (process.platform === 'win32' ? p.toLowerCase() : p);

/**
 * Whether a click plays or toggles from the start: `on click "<sel>" play` or
 * `toggle`, or a `PlayToggleController`, in the entry's `on enter`, in `init`, or in an action one of the two
 * calls (a library's too).
 */
const hasStartGesture = (program: Program, entry: Timeline): boolean => {
  const work: AstNode[] = [
    ...entry.lifecycle.filter(block => block.kind === 'enter'),
    ...getInitBlocks(program),
  ];
  const visited = new Set<AstNode>();
  while (work.length > 0) {
    const current = work.pop()!;
    if (visited.has(current)) continue;
    visited.add(current);
    for (const node of AstUtils.streamAllContents(current)) {
      if (
        isInteractionStatement(node) &&
        node.event === 'click' &&
        (node.verb === 'play' || node.verb === 'toggle')
      ) {
        return true;
      }
      if (!isOperationCall(node)) continue;
      const controller = getOperationCallName(node) === 'addController' ? node.args[0] : undefined;
      if (isStringLiteral(controller) && controller.value === 'PlayToggleController') return true;
      const action = node.operationName?.ref;
      if (action) work.push(action);
    }
  }
  return false;
};

/** The 1-based range of `property` of `node` (the whole node when it has no CST for it). */
function rangeOf(
  { $cstNode: cst }: AstNode,
  property: ReportedProperty
): Pick<TimelineFinding, 'line' | 'column' | 'endLine' | 'endColumn'> {
  const node: CstNode | undefined = (cst && GrammarUtils.findNodeForProperty(cst, property)) ?? cst;
  if (!node) return { line: 1, column: 1, endLine: 1, endColumn: 1 };
  const { start, end } = node.range;
  return {
    line: start.line + 1,
    column: start.character + 1,
    endLine: end.line + 1,
    endColumn: end.character + 1,
  };
}

/** Whether a browser reads the file as captions: it starts with `WEBVTT` (an `.srt` file does not) */
const isWebVtt = (file: string): boolean => {
  try {
    return /^\uFEFF?WEBVTT(?:\s|$)/.test(readFileSync(file, 'utf-8'));
  } catch {
    return true;
  }
};

/** The timeline checks of `program`, compiled from or loaded at `file` (absolute). */
export function timelineFindings(
  program: Program,
  file: string,
  options?: { readonly exists?: (absolutePath: string) => boolean }
): TimelineFinding[] {
  const exists = options?.exists ?? existsSync;
  const timelines = getTimelines(program);
  const findings: TimelineFinding[] = [];
  const report = (
    timeline: Timeline,
    code: TimelineReviewCode,
    property: ReportedProperty,
    message: string,
    mediaPath?: string,
    caption?: CaptionsEntry
  ): void => {
    findings.push({
      code,
      message,
      timeline: timeline.name,
      ...rangeOf(caption ?? timeline, property),
      ...(mediaPath !== undefined ? { path: mediaPath } : {}),
    });
  };

  // media-file-missing, media-from-duplicate
  const firstBySource = new Map<string, Timeline>();
  for (const timeline of timelines) {
    if (!isMedia(timeline) || !timeline.source) continue;
    // A web address cannot be checked, but two timelines can still play the same one
    const mediaPath = isLocalAddress(timeline.source)
      ? resolveImportRelativePath(splitAddress(timeline.source).file, path.dirname(file))
      : undefined;
    if (mediaPath !== undefined && !exists(mediaPath)) {
      report(
        timeline,
        'media-file-missing',
        'source',
        `The ${timeline.provider} file of timeline "${timeline.name}" does not exist: ${mediaPath}`,
        mediaPath
      );
    }
    const key =
      mediaPath === undefined
        ? timeline.source
        : comparable(mediaPath) + splitAddress(timeline.source).suffix;
    const first = firstBySource.get(key);
    if (first) {
      report(
        timeline,
        'media-from-duplicate',
        'source',
        `Timeline "${timeline.name}" plays the same file as timeline "${first.name}": ${mediaPath ?? timeline.source}`,
        mediaPath
      );
    } else {
      firstBySource.set(key, timeline);
    }
  }

  // captions-file-missing, captions-not-webvtt
  for (const timeline of timelines) {
    if (!isMedia(timeline)) continue;
    for (const entry of timeline.captions.flatMap(({ entries }) => entries)) {
      if (!entry.path) continue;
      const captionPath = resolveImportRelativePath(entry.path, path.dirname(file));
      if (!exists(captionPath)) {
        report(
          timeline,
          'captions-file-missing',
          'path',
          `The "${entry.code}" captions of timeline "${timeline.name}" do not exist: ${captionPath}`,
          captionPath,
          entry
        );
      } else if (!isWebVtt(captionPath)) {
        report(
          timeline,
          'captions-not-webvtt',
          'path',
          `No browser shows these captions: a caption file starts with a line WEBVTT, and ${captionPath} does not`,
          captionPath,
          entry
        );
      }
    }
  }

  // timeline-container-not-in-layout (without a layout, the engine generates the containers)
  const html = readLayoutHtml(program);
  if (html !== undefined) {
    const layout = scanLayoutElements(html);
    for (const timeline of timelines) {
      const { classes, ids } = parseSelector(timeline.containerSelector);
      const missing = [
        ...classes.filter(name => !layout.classes.has(name)).map(name => `.${name}`),
        ...ids.filter(name => !layout.ids.has(name)).map(name => `#${name}`),
      ];
      if (missing.length === 0) continue;
      report(
        timeline,
        'timeline-container-not-in-layout',
        'containerSelector',
        `The container "${timeline.containerSelector}" of timeline "${timeline.name}" is not in the layout (missing ${missing.join(', ')}); it must exist when the layout is rendered`
      );
    }
  }

  const entry = timelines[0];
  // media-timeline-first-without-start-gesture
  if (entry && isMedia(entry) && !hasStartGesture(program, entry)) {
    report(
      entry,
      'media-timeline-first-without-start-gesture',
      'name',
      `The entry timeline "${entry.name}" is a ${entry.provider} timeline, but neither its 'on enter' nor 'init' has an 'on click "<selector>" play' or 'toggle', or a PlayToggleController: browsers block media playback without a user gesture`
    );
  }

  // entry-timeline-without-enter (Q2: only with two or more timelines)
  if (timelines.length >= 2 && !entry.lifecycle.some(block => block.kind === 'enter')) {
    report(
      entry,
      'entry-timeline-without-enter',
      'name',
      `The entry timeline "${entry.name}" has no 'on enter' block; with ${timelines.length} timelines, the entry usually sets up the navigation or start controls there`
    );
  }

  return findings;
}

/** The source names of the program's timelines, in document (= config) order. */
export function timelineNames(program: Program): string[] {
  return getTimelines(program).map(timeline => timeline.name);
}
