import { isLanguageCode } from '@eligian/shared-utils/language-code';
import { type AstNode, AstUtils, type DiagnosticInfo, type ValidationAcceptor } from 'langium';
import { interactionLabelTimes } from '../compiler/transformers/navigate-operations.js';
import {
  markTimeUnknownMessage,
  NOTE_TIME_UNKNOWN_MESSAGE,
  outsideTimeline,
  reportedElsewhere,
  resolveRouteTime,
} from '../compiler/transformers/route-times.js';
import {
  evaluateTimeAt,
  labelSpans,
  rangeLength,
  resolveTimelineTimes,
} from '../compiler/transformers/time-resolver.js';
import {
  type EventSpan,
  formatSeconds,
  roundTime,
  type TimeSpan,
} from '../compiler/transformers/time-schedule.js';
import { parseSelector } from '../css/selector-parser.js';
import { reportNotInLayout, selectorNames } from '../css/selector-sources.js';
import { reportSelectorIssues } from '../css/selector-validation.js';
import {
  type BinaryTimeExpression,
  type EventTimeReference,
  isBinaryExpression,
  isBinaryTimeExpression,
  isEventTimeReference,
  isInteractionStatement,
  isMarkDeclaration,
  isNoteDeclaration,
  isProgram,
  isRouteDeclaration,
  isSequenceBlock,
  isSequenceItem,
  isStaggerBlock,
  isTimedEvent,
  isTimeline,
  isTimeRange,
  isUnaryExpression,
  isVariableDeclaration,
  type MarkDeclaration,
  type PropertyChainReference,
  type TimeExpression,
  type Timeline,
  type TimelineEvent,
  type TimeValue,
  type VariableReference,
} from '../generated/ast.js';
import { readLayoutHtml, scanLayoutElements } from '../html/layout-elements.js';
import { formatValidationMessage } from '../utils/error-builder.js';
import {
  containsRelativeTime,
  dividesByZero,
  eventEdgeMessage,
  isLabelBefore,
  isOpenEvent,
  isTimeConstant,
  labeledEvents,
  laterEventMessage,
  lengthOf,
  openRangeEndMessage,
  propertyChainTimeMessage,
  referencedEdge,
  TIME_DIVISION_BY_ZERO_MESSAGE,
  TIME_VALUE_PLACEMENT_MESSAGE,
  timeConstantMisuseMessage,
  timeConstantValue,
} from '../utils/time-constants.js';
import {
  RELATIVE_DELAY_MESSAGE,
  RELATIVE_DURATION_MESSAGE,
  RELATIVE_STEP_MESSAGE,
  SCROLL_DURATION_REQUIRED_MESSAGE,
} from '../utils/time-units.js';
import { duplicateLifecycleMessage, lifecycleBlocks } from '../utils/timeline-lifecycle.js';
import { BaseValidator } from './base-validator.js';
import { type DiagnosticCode, diagnosticCode } from './codes.js';
import { validateImportPath } from './import-path-validator.js';
import { ShaderValidator } from './shader-validator.js';

/**
 * Validations for timelines and timeline events.
 */
export class TimelineValidator extends BaseValidator {
  private readonly shaders = new ShaderValidator();

  /** Spec 060 FR-007: a shader import is only allowed inside rendererOptions. */
  checkShaderReference(node: VariableReference, accept: ValidationAcceptor): void {
    this.shaders.checkShaderReference(node, accept);
  }

  /**
   * Validate that the timeline provider is one of the supported types.
   *
   * Valid providers: video, audio, raf (RequestAnimationFrame), scroll, keyboard, custom
   */
  checkValidProvider(timeline: Timeline, accept: ValidationAcceptor): void {
    const validProviders: string[] = ['video', 'audio', 'raf', 'scroll', 'keyboard', 'custom'];

    if (!validProviders.includes(timeline.provider)) {
      // An unknown word is a syntax error as well, which leaves no provider
      const provider = timeline.provider ? ` '${timeline.provider}'` : '';
      accept(
        'error',
        `Invalid timeline provider${provider}. Must be one of: ${validProviders.join(', ')}`,
        {
          node: timeline,
          property: 'provider',
          code: diagnosticCode('timeline-provider-invalid'),
        }
      );
    }
  }

  /**
   * Validate that video/audio providers have a source specified.
   *
   * Video and audio timelines require a source file path; other providers do not use one
   * (warning).
   */
  checkSourceRequired(timeline: Timeline, accept: ValidationAcceptor): void {
    const requiresSource = timeline.provider === 'video' || timeline.provider === 'audio';
    const hasSource = timeline.source !== undefined && timeline.source !== '';

    if (requiresSource && !hasSource) {
      accept(
        'error',
        `Timeline provider '${timeline.provider}' requires a source file. Add: from "<file path>"`,
        {
          node: timeline,
          property: 'provider',
          code: diagnosticCode('timeline-source-required'),
        }
      );
    } else if (!requiresSource && hasSource) {
      accept(
        'warning',
        `Timeline provider '${timeline.provider}' does not use a source file. Remove: from "${timeline.source}"`,
        { node: timeline, property: 'source', code: diagnosticCode('timeline-source-unused') }
      );
    }
  }

  /**
   * Audit idea #6: at most one `on enter` and one `on leave` block per timeline.
   */
  checkTimelineLifecycle(timeline: Timeline, accept: ValidationAcceptor): void {
    for (const block of lifecycleBlocks(timeline).duplicates) {
      accept('error', duplicateLifecycleMessage(block.kind), {
        node: block,
        property: 'kind',
        code: diagnosticCode('duplicate_lifecycle_block'),
      });
    }
  }

  /**
   * Captions (spec 065): one block, only on a video or audio timeline, one relative path per
   * language. Whether the files exist is for the review (`captions-file-missing`).
   */
  checkCaptions(timeline: Timeline, accept: ValidationAcceptor): void {
    const [block, ...extra] = timeline.captions;
    if (!block) return;
    if (timeline.provider !== 'video' && timeline.provider !== 'audio') {
      accept(
        'error',
        `Only video and audio timelines have captions; remove the block from this '${timeline.provider}' timeline`,
        { node: block, code: diagnosticCode('captions-not-media') }
      );
    }
    for (const node of extra) {
      accept('error', 'A timeline has one captions block: put all its languages in the first one', {
        node,
        code: diagnosticCode('captions-duplicate'),
      });
    }

    const seen = new Set<string>();
    for (const entry of block.entries) {
      if (!isLanguageCode(entry.code)) {
        accept(
          'error',
          "Invalid language code format. Expected format: 'xx-XX' (e.g., 'en-US', 'nl-NL', 'fr-FR')",
          { node: entry, property: 'code', code: diagnosticCode('invalid_language_code_format') }
        );
      } else if (seen.has(entry.code)) {
        accept('error', `Duplicate language code: '${entry.code}'`, {
          node: entry,
          property: 'code',
          code: diagnosticCode('duplicate_language_code'),
        });
      }
      seen.add(entry.code);
      const error = validateImportPath(entry.path);
      if (error) {
        accept('error', formatValidationMessage(error.message, error.hint), {
          node: entry,
          property: 'path',
          code: error.code,
        });
      }
    }
  }

  /**
   * Header options (Feature 049): `using scroll "<selector>"`, `using keyboard step <time>`,
   * `loop`, `duration <time>`.
   *
   * - A scroll timeline needs a duration (its scroll range maps onto it), the
   *   compiler rejects it otherwise.
   * - Only scroll timelines take a scroll selector, only keyboard timelines a step.
   * - The duration and the step must be positive, non-relative times.
   * - Events that end after an explicit duration are never reached: a warning.
   */
  checkTimelineOptions(timeline: Timeline, accept: ValidationAcceptor): void {
    if (timeline.provider === 'scroll' && !timeline.duration) {
      accept('error', SCROLL_DURATION_REQUIRED_MESSAGE, {
        node: timeline,
        property: 'provider',
        code: diagnosticCode('timeline-scroll-duration-required'),
      });
    }
    if (timeline.scrollSelector !== undefined && timeline.provider !== 'scroll') {
      accept(
        'error',
        `Only scroll timelines take a scroll container selector ('using scroll "<selector>"'); remove it from this '${timeline.provider}' timeline`,
        {
          node: timeline,
          property: 'scrollSelector',
          code: diagnosticCode('timeline-scroll-selector-not-scroll'),
        }
      );
    }

    this.checkTimelineStep(timeline, accept);

    if (!timeline.duration) {
      // Without it a scroll timeline has an error already
      if (timeline.provider !== 'scroll') this.checkStartsWithinTimeline(timeline, accept);
      return;
    }
    if (containsRelativeTime(timeline.duration)) {
      accept('error', RELATIVE_DURATION_MESSAGE, {
        node: timeline,
        property: 'duration',
        code: diagnosticCode('timeline-duration-relative'),
      });
      return;
    }
    const { duration } = resolveTimelineTimes(timeline);
    if (duration === undefined) return; // The time has an error of its own
    if (duration <= 0) {
      accept('error', `Timeline duration must be greater than 0 (got ${duration}s)`, {
        node: timeline,
        property: 'duration',
        code: diagnosticCode('timeline-duration-not-positive'),
      });
      return;
    }

    this.checkStartsWithinTimeline(timeline, accept);
    this.checkEndsWithinDuration(timeline, duration, accept);
  }

  /**
   * The times of the events: none starts before 0, each range ends after its start, and each
   * duration and delay is a length above 0. An event that breaks a rule would never play.
   */
  checkEventTimes(timeline: Timeline, accept: ValidationAcceptor): void {
    const resolved = resolveTimelineTimes(timeline);
    const labels = labelSpans(timeline, resolved);
    // Without the event before it, only an absolute start is known
    const startOf = (event: TimelineEvent, start: TimeExpression | undefined) =>
      resolved.events.get(event)?.[0]?.start ?? evaluateTimeAt(start, undefined, labels);
    const checkStart = (start: number | undefined, info: DiagnosticInfo<AstNode>) => {
      if (start === undefined || start >= 0) return;
      accept(
        'error',
        `Timeline event start time cannot be negative (got ${formatSeconds(start)})`,
        { ...info, code: diagnosticCode('event-start-negative') } as DiagnosticInfo<AstNode>
      );
    };
    const checkLength = (
      expr: TimeExpression | undefined,
      what: string,
      code: DiagnosticCode,
      info: DiagnosticInfo<AstNode>,
      relativeMessage = RELATIVE_DURATION_MESSAGE
    ) => {
      if (containsRelativeTime(expr)) {
        accept('error', relativeMessage, {
          ...info,
          code: diagnosticCode('event-duration-relative'),
        } as DiagnosticInfo<AstNode>);
        return;
      }
      const length = lengthOf(expr, labels);
      if (length !== undefined && roundTime(length) <= 0) {
        accept('error', `${what} must be greater than 0 (got ${formatSeconds(length)})`, {
          ...info,
          code,
        } as DiagnosticInfo<AstNode>);
      }
    };

    for (const event of timeline.events) {
      if (isSequenceBlock(event)) {
        for (const item of event.items) {
          checkLength(
            item.duration,
            'Sequence item duration',
            diagnosticCode('sequence-item-duration-not-positive'),
            { node: item, property: 'duration' }
          );
        }
      } else if (isStaggerBlock(event)) {
        checkLength(
          event.delay,
          'Stagger delay',
          diagnosticCode('stagger-delay-not-positive'),
          { node: event, property: 'delay' },
          RELATIVE_DELAY_MESSAGE
        );
        checkLength(
          event.duration,
          'Stagger duration',
          diagnosticCode('stagger-duration-not-positive'),
          { node: event, property: 'duration' }
        );
        if (event.anchor) {
          checkStart(startOf(event, event.anchor), { node: event, property: 'anchor' });
        }
      } else {
        const range = event.timeRange;
        if (!range) continue;
        const info = { node: event, property: 'timeRange' };
        checkStart(startOf(event, range.start), info);
        if (range.duration) {
          checkLength(
            range.duration,
            'Timeline event duration',
            diagnosticCode('event-duration-not-positive'),
            info
          );
          continue;
        }
        const span = resolved.events.get(event)?.[0];
        const length = span?.end === undefined ? rangeLength(range, labels) : span.end - span.start;
        if (length === undefined || length > 0) continue;
        const text = (seconds: number | undefined, expr: TimeExpression | undefined) =>
          seconds === undefined ? expr?.$cstNode?.text : formatSeconds(seconds);
        accept(
          'error',
          `Timeline event end time (${text(span?.end, range.end)}) must be greater than start time (${text(span?.start, range.start)})`,
          {
            ...info,
            code: diagnosticCode('event-end-not-after-start'),
          } as DiagnosticInfo<AstNode>
        );
      }
    }
  }

  /**
   * An event or stagger item that starts after the end of the timeline never starts. An open range
   * does not make the timeline longer, so it can lie past the last event that has an end.
   */
  private checkStartsWithinTimeline(timeline: Timeline, accept: ValidationAcceptor): void {
    const { events, duration } = resolveTimelineTimes(timeline);
    for (const [event, spans] of events) {
      if (isSequenceBlock(event)) continue;
      const late = spans.findIndex(({ start }) => outsideTimeline(start, timeline, duration));
      // Before the start: event-start-negative
      if (late === -1 || spans[late].start < 0) continue;
      const what = isStaggerBlock(event) ? `Item ${late + 1} of this stagger` : 'This event';
      const fix = timeline.duration
        ? "raise the timeline's duration"
        : 'an event without an end does not make the timeline longer, so state its duration ("using raf duration 10s")';
      accept(
        'warning',
        `${what} ${outsideTimeline(spans[late].start, timeline, duration)}, so it never starts: ${fix}`,
        {
          node: event,
          ...(isTimedEvent(event) ? { property: 'timeRange' as const } : {}),
          code: diagnosticCode('event-starts-after-timeline'),
        }
      );
    }
  }

  /**
   * An event, stagger item or sequence item that ends after the explicit duration never ends.
   * The times are those of the compiler, so relative times and labels count too.
   */
  private checkEndsWithinDuration(
    timeline: Timeline,
    duration: number,
    accept: ValidationAcceptor
  ): void {
    const { events, sequenceItems } = resolveTimelineTimes(timeline);
    const code = diagnosticCode('event-ends-after-timeline');
    const message = (what: string, end: number) =>
      `${what} ends at ${formatSeconds(end)}, after the timeline's duration (${formatSeconds(duration)}), so its end is never reached`;
    // One that also starts too late is reported there
    const isLate = (span: EventSpan | undefined): span is TimeSpan =>
      span?.end !== undefined && span.end > duration && span.start <= duration;
    for (const [event, spans] of events) {
      if (isTimedEvent(event)) {
        const [span] = spans;
        if (!isLate(span)) continue;
        accept(
          'warning',
          `${message('This event', span.end)}. To keep what it shows until the timeline is left, give it no end ("at ${formatSeconds(span.start)}..")`,
          { node: event, property: 'timeRange', code }
        );
      } else if (isStaggerBlock(event)) {
        const first = spans.findIndex(isLate);
        const span = spans[first];
        if (!isLate(span)) continue;
        accept(
          'warning',
          `${message(`Item ${first + 1} of this stagger`, span.end)}. "for" is the length of each item, not of the whole stagger; to keep the items until the timeline is left, give them no end ("at ${formatSeconds(spans[0].start)}..")`,
          { node: event, property: 'duration', code }
        );
      }
    }
    for (const [item, span] of sequenceItems) {
      if (!isLate(span)) continue;
      accept('warning', message('This sequence item', span.end), {
        node: item,
        property: 'duration',
        code,
      });
    }
  }

  /** `step <time>`: how far an arrow key moves a keyboard timeline; for that provider only. */
  private checkTimelineStep(timeline: Timeline, accept: ValidationAcceptor): void {
    if (!timeline.step) return;
    const step = lengthOf(timeline.step);
    if (timeline.provider !== 'keyboard') {
      accept(
        'error',
        `Only keyboard timelines take a step ('using keyboard step 5s'); remove it from this '${timeline.provider}' timeline`,
        { node: timeline, property: 'step', code: diagnosticCode('timeline-step-not-keyboard') }
      );
    } else if (containsRelativeTime(timeline.step)) {
      accept('error', RELATIVE_STEP_MESSAGE, {
        node: timeline,
        property: 'step',
        code: diagnosticCode('timeline-step-invalid'),
      });
    } else if (step !== undefined && step <= 0) {
      accept('error', `The step of a timeline must be greater than 0 (got ${step}s)`, {
        node: timeline,
        property: 'step',
        code: diagnosticCode('timeline-step-invalid'),
      });
    }
  }

  /**
   * Scroll timeline container (Feature 049). The element a scroll timeline
   * follows must exist and be scrollable.
   *
   * - An explicit scroll selector must name ids/classes that the layout HTML or
   *   the imported CSS defines (error). The default, the container selector, is
   *   already checked by {@link checkTimelineContainerSelector}.
   * - Some CSS rule or inline style for it should set `overflow-y` (or
   *   `overflow`) to auto or scroll. This is a heuristic (styles can also come
   *   from runtime operations), so it is a warning. Whether the content is
   *   actually taller than the element is only known at runtime; the preview
   *   checks that.
   */
  checkScrollContainer(timeline: Timeline, accept: ValidationAcceptor): void {
    if (timeline.provider !== 'scroll' || !this.services) return;
    const program = this.getProgram(timeline);
    const documentUri = program?.$document?.uri?.toString();
    if (!program || !documentUri) return;

    const explicit = timeline.scrollSelector !== undefined;
    const selector = timeline.scrollSelector ?? timeline.containerSelector;
    if (selector === undefined || selector.trim() === '') {
      if (explicit) {
        accept('error', 'Invalid CSS selector syntax: the scroll container selector is empty', {
          node: timeline,
          property: 'scrollSelector',
          data: { code: diagnosticCode('invalid_css_selector_syntax') },
        });
      }
      return;
    }
    const { classes, ids, valid, error } = parseSelector(selector);
    if (!valid) {
      if (explicit) {
        accept('error', `Invalid CSS selector syntax: ${error}`, {
          node: timeline,
          property: 'scrollSelector',
          data: { code: diagnosticCode('invalid_css_selector_syntax') },
        });
      }
      return;
    }

    this.ensureCSSImportsRegistered(program, documentUri);
    const cssRegistry = this.services.css.CSSRegistry;
    const html = readLayoutHtml(
      program,
      this.services.html.HTMLRegistry.getHTMLForDocument(documentUri)?.content
    );
    const layout = html !== undefined ? scanLayoutElements(html) : undefined;
    const property = explicit ? 'scrollSelector' : 'containerSelector';

    if (explicit) {
      const cssClasses = cssRegistry.getClassesForDocument(documentUri);
      const cssIds = cssRegistry.getIDsForDocument(documentUri);
      const unknown = [
        ...ids.filter(id => !cssIds.has(id) && !layout?.ids.has(id)).map(id => `#${id}`),
        ...classes
          .filter(name => !cssClasses.has(name) && !layout?.classes.has(name))
          .map(name => `.${name}`),
      ];
      for (const token of unknown) {
        accept(
          'error',
          `Unknown scroll container '${token}': it is not in the layout HTML or the imported CSS`,
          { node: timeline, property, data: { code: diagnosticCode('unknown_scroll_container') } }
        );
      }
      if (unknown.length > 0) return;
    }

    // Element selectors (e.g. "main") cannot be matched to rules here
    if (ids.length === 0 && classes.length === 0) return;
    const scrollable = cssRegistry.getScrollableForDocument(documentUri);
    const scrolls =
      ids.some(id => scrollable.ids.has(id) || layout?.scrollableIds.has(id)) ||
      classes.some(name => scrollable.classes.has(name) || layout?.scrollableClasses.has(name));
    if (!scrolls) {
      accept(
        'warning',
        `The scroll container '${selector}' may not scroll: no CSS rule or inline style for it sets overflow-y (or overflow) to auto or scroll, and the timeline only moves when it scrolls`,
        {
          node: timeline,
          property,
          data: { code: diagnosticCode('scroll_container_not_scrollable') },
        }
      );
    }
  }

  /**
   * Validate timeline container selector against imported CSS (Feature 013)
   *
   * Timeline containers must be defined in imported CSS files.
   * Validates that all classes and IDs in the selector exist.
   */
  checkTimelineContainerSelector(timeline: Timeline, accept: ValidationAcceptor): void {
    if (!this.services) {
      return;
    }

    // Find the root Program node
    const program = this.getProgram(timeline);
    const documentUri = program?.$document?.uri?.toString();
    if (!program || !documentUri) {
      return;
    }

    // Register CSS imports before validation
    this.ensureCSSImportsRegistered(program, documentUri);

    // Idea #18: classes and ids of the imported CSS and of the layout HTML
    const { classes: availableClasses, ids: availableIDs } = selectorNames(
      this.services,
      program,
      documentUri
    );

    // Guard against incomplete parses: `containerSelector` is mandatory in the
    // grammar, but Langium error-recovery yields partial Timeline nodes with an
    // undefined selector mid-edit. Skip here (the missing token is already a
    // syntax error) rather than emitting a spurious "invalid selector" diagnostic.
    if (timeline.containerSelector === undefined) {
      return;
    }

    // parseSelector accepts "" and "   " (no selectors, nothing invalid), but an empty
    // container selector matches nothing at runtime.
    if (timeline.containerSelector.trim() === '') {
      accept('error', 'Invalid CSS selector syntax: the timeline container selector is empty', {
        node: timeline,
        property: 'containerSelector',
        data: { code: diagnosticCode('invalid_css_selector_syntax') },
      });
      return;
    }

    const { valid, error } = parseSelector(timeline.containerSelector);
    if (!valid) {
      accept('error', `Invalid CSS selector syntax: ${error}`, {
        node: timeline,
        property: 'containerSelector',
        data: { code: diagnosticCode('invalid_css_selector_syntax') },
      });
      return;
    }

    reportSelectorIssues(
      timeline.containerSelector,
      timeline,
      availableClasses,
      availableIDs,
      accept,
      'containerSelector'
    );

    // Optional (eligian.validation.selectorNotInLayout): in the CSS but not the layout
    reportNotInLayout(
      timeline.containerSelector,
      timeline,
      this.services,
      program,
      documentUri,
      accept,
      'containerSelector'
    );
  }

  /**
   * Report a property chain (`$scope.x`) used as a time: in a time range, a stagger delay or
   * duration, a sequence item duration or a navigate position (directly or inside time
   * arithmetic). The grammar accepts it, but Eligius needs numeric times at configuration time,
   * so the compiler rejects it (time-transformer.ts) with the same message.
   */
  checkPropertyChainInTime(node: PropertyChainReference, accept: ValidationAcceptor): void {
    if (!isTimeSlot(node)) return;
    accept('error', propertyChainTimeMessage(node), {
      node,
      data: { code: diagnosticCode('property_chain_in_time_expression') },
    });
  }

  /**
   * Idea #10: a time with a unit (`7s`) is only a program-level const's value
   * (also inside arithmetic: `const outro = @beat * 2 + 500ms`).
   */
  checkTimeValuePlacement(node: TimeValue, accept: ValidationAcceptor): void {
    let current: AstNode | undefined = node.$container;
    while (isBinaryExpression(current) || isUnaryExpression(current)) {
      current = current.$container;
    }
    if (isVariableDeclaration(current) && isProgram(current.$container)) return;
    accept('error', TIME_VALUE_PLACEMENT_MESSAGE, {
      node,
      code: diagnosticCode('time_value_placement'),
    });
  }

  /**
   * Idea #10: `@beat` in a time must be a time constant; a time constant may
   * only be used in times and in other constants' values.
   */
  checkTimeConstantReference(node: VariableReference, accept: ValidationAcceptor): void {
    const declaration = node.variable?.ref;
    if (isTimeSlot(node)) {
      if (isInteractionStatement(node.$container)) return; // checked by the navigate rules
      const value = timeConstantValue(node);
      if (value.error !== undefined) {
        accept('error', value.error, { node, code: diagnosticCode('invalid_time_constant') });
      }
      return;
    }
    if (!isVariableDeclaration(declaration) || !isTimeConstant(declaration)) return;
    let current: AstNode | undefined = node.$container;
    while (isBinaryExpression(current) || isUnaryExpression(current)) {
      current = current.$container;
    }
    if (isVariableDeclaration(current) && isProgram(current.$container)) return;
    accept('error', timeConstantMisuseMessage(declaration.name), {
      node,
      code: diagnosticCode('time_constant_misuse'),
    });
  }

  /**
   * `2s / 0`, also through a constant or a sum; a division by a label is left to the compiler. For
   * a mark, a note or a route that time is "not known", which has a code of its own.
   */
  checkTimeDivision(node: BinaryTimeExpression, accept: ValidationAcceptor): void {
    const named =
      AstUtils.getContainerOfType(node, isMarkDeclaration) ??
      AstUtils.getContainerOfType(node, isNoteDeclaration) ??
      AstUtils.getContainerOfType(node, isRouteDeclaration);
    if (!named && dividesByZero(node)) {
      accept('error', TIME_DIVISION_BY_ZERO_MESSAGE, {
        node,
        property: 'right',
        code: diagnosticCode('invalid_time_constant'),
      });
    }
  }

  /**
   * Idea #10: `intro.start` / `intro.end` name an event labeled earlier in the
   * same timeline (any label from the timeline header's `duration`), and so
   * does a mark (`vscode`).
   */
  checkEventTimeReference(node: EventTimeReference, accept: ValidationAcceptor): void {
    if (!referencedEdge(node)) {
      accept('error', eventEdgeMessage(node), {
        node,
        property: 'edge',
        code: diagnosticCode('invalid_event_edge'),
      });
      return;
    }
    const target = node.event?.ref;
    if (!target) return; // unresolved: reported by the linker
    if (node.edge === 'end' && isOpenEvent(target)) {
      // `keep.end` of an open range (`at 5s.. as keep`): it has no end
      accept('error', openRangeEndMessage(node.event?.$refText ?? '?'), {
        node,
        property: 'edge',
        code: diagnosticCode('event-label-open-end'),
      });
      return;
    }
    const interaction = AstUtils.getContainerOfType(node, isInteractionStatement);
    if (interaction) {
      // Idea #19: a seek position uses the labels of its own timeline, a
      // navigate position those of the target timeline (the scope), in any
      // order: the position is not one of the timeline's own times
      if (!interactionLabelTimes(interaction).has(target)) {
        accept(
          'error',
          `The time of '${node.event?.$refText ?? '?'}' is not known at compile time`,
          { node, code: diagnosticCode('event_label_time_unknown') }
        );
      }
      return;
    }
    const timeline = AstUtils.getContainerOfType(node, isTimeline);
    if (timeline && !isLabelBefore(target, node, timeline)) {
      accept('error', laterEventMessage(node.event?.$refText ?? '?'), {
        node,
        code: diagnosticCode('event_label_not_before'),
      });
    }
  }

  /** Idea #10: event labels and marks share their names, unique within a timeline. */
  checkEventLabels(timeline: Timeline, accept: ValidationAcceptor): void {
    const seen = new Set<string>();
    // `at … as x` events and (idea #11) `… for 5s as x` sequence items
    const labeled = labeledEvents(timeline);
    for (const event of labeled) {
      if (!event.name) continue;
      if (seen.has(event.name)) {
        const kind = isMarkDeclaration(event) ? 'mark' : 'event label';
        accept('error', `Duplicate ${kind} '${event.name}' in this timeline`, {
          node: event,
          property: 'name',
          code: diagnosticCode('duplicate_event_label'),
        });
      }
      seen.add(event.name);
    }
  }

  /** The time of a mark is known at compile time and lies within the timeline. */
  checkMarks(timeline: Timeline, accept: ValidationAcceptor): void {
    if (timeline.marks.length === 0) return;
    const { marks, duration } = resolveTimelineTimes(timeline);
    for (const mark of timeline.marks) {
      if (mark.name === undefined || mark.time === undefined) continue;
      const time = marks.get(mark);
      const report = (message: string, code: DiagnosticCode) =>
        accept('error', message, { node: mark, property: 'time', code: diagnosticCode(code) });
      if (time === undefined) {
        if (!reportedElsewhere(mark.time) && !refersToLater(mark, timeline)) {
          report(markTimeUnknownMessage(mark.name), 'mark-time-unknown');
        }
      } else {
        const outside = outsideTimeline(time, timeline, duration);
        if (outside) report(`Mark '${mark.name}' ${outside}`, 'mark-time-out-of-range');
      }
    }
  }

  /** The same for a note, or the speaker would never see it. */
  checkNotes(timeline: Timeline, accept: ValidationAcceptor): void {
    if (timeline.notes.length === 0) return;
    const resolved = resolveTimelineTimes(timeline);
    for (const note of timeline.notes) {
      if (note.time === undefined) continue;
      const time = resolveRouteTime(note, resolved);
      const report = (message: string, code: DiagnosticCode) =>
        accept('error', message, { node: note, property: 'time', code: diagnosticCode(code) });
      if (time === undefined) {
        if (!reportedElsewhere(note.time)) report(NOTE_TIME_UNKNOWN_MESSAGE, 'note-time-unknown');
      } else {
        const outside = outsideTimeline(time, timeline, resolved.duration);
        if (outside) report(`This note ${outside}`, 'note-time-out-of-range');
      }
    }
  }
}

/** Whether the time of `mark` uses a label that comes after it (reported at that label). */
function refersToLater(mark: MarkDeclaration, timeline: Timeline): boolean {
  return AstUtils.streamAst(mark.time).some(node => {
    const target = isEventTimeReference(node) ? node.event?.ref : undefined;
    return target !== undefined && !isLabelBefore(target, node, timeline);
  });
}

/** True when `node` sits where the grammar expects a TimeExpression. */
function isTimeSlot(node: AstNode): boolean {
  const container = node.$container;
  const property = node.$containerProperty;
  if (isBinaryTimeExpression(container)) return true;
  if (isTimeRange(container)) {
    return property === 'start' || property === 'end' || property === 'duration';
  }
  if (isStaggerBlock(container)) {
    return property === 'delay' || property === 'duration' || property === 'anchor';
  }
  if (isSequenceItem(container)) return property === 'duration';
  if (isInteractionStatement(container)) return property === 'position';
  if (isTimeline(container)) return property === 'duration' || property === 'step';
  if (
    isRouteDeclaration(container) ||
    isMarkDeclaration(container) ||
    isNoteDeclaration(container)
  ) {
    return property === 'time';
  }
  return false;
}
