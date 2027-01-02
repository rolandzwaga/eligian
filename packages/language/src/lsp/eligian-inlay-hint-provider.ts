/**
 * Parameter-name inlay hints for operation and action calls (audit feature idea #7).
 *
 *   broadcastEvent(eventArgs: ["#panel"], eventName: "tour-ping")
 *
 * Setting `eligian.inlayHints.parameterNames`:
 * - `literals` (default): before literal arguments (strings, numbers, booleans,
 *   null, arrays, objects), where the meaning is not visible from the argument
 * - `all`: before every argument, except a parameter reference that already
 *   has the parameter's name (`fadeIn(selector)` for `selector`)
 * - `none`: off
 *
 * Time hints (audit feature idea #4): the absolute times the compiler computes,
 * from time-resolver.ts, after sequence items, stagger blocks and computed `at`
 * ranges, plus the inferred timeline duration. Settings
 * `eligian.inlayHints.sequenceTimes`, `staggerTimes`, `computedTimes`, `timelineDuration`.
 *
 * Type hints (spec 070): what an action uses a parameter without an annotation for, after its name.
 * Setting `eligian.inlayHints.parameterTypes`.
 */
import { type AstNode, AstUtils, type CommentProvider, type CstNode, GrammarUtils } from 'langium';
import { AbstractInlayHintProvider, type InlayHintAcceptor } from 'langium/lsp';
import { InlayHintKind } from 'vscode-languageserver';
import { resolveRouteTime } from '../compiler/transformers/route-times.js';
import {
  type ResolvedTimes,
  resolveTimelineTimes,
} from '../compiler/transformers/time-resolver.js';
import {
  type EventSpan,
  isOpenSpan,
  formatSeconds as seconds,
} from '../compiler/transformers/time-schedule.js';
import type { EligianServices } from '../eligian-module.js';
import {
  type Expression,
  isMessageCall,
  isOperationCall,
  isParameter,
  isParameterReference,
  isSequenceBlock,
  isStaggerBlock,
  isTimedEvent,
  isTimeline,
  type Parameter,
  type Timeline,
} from '../generated/ast.js';
import { inferredAnnotation } from '../typing/inferred-types.js';
import { shortened } from '../utils/string-utils.js';
import { getCallSignature, messageCallSignature } from './call-signature.js';

export type ParameterNameHints = 'none' | 'literals' | 'all';

/** Settings `eligian.inlayHints.sequenceTimes` etc. (audit idea #4). */
export interface TimeHintSettings {
  /** `‹5s..15s›` after each sequence item */
  readonly sequenceTimes: boolean;
  /** `‹22s..23.9s ×3›` after a stagger block's header */
  readonly staggerTimes: boolean;
  /** The absolute range after `at` ranges that are relative, computed or use `for` */
  readonly computedTimes: boolean;
  /** The inferred duration on a timeline header without an explicit `duration` */
  readonly timelineDuration: boolean;
}

/** `‹2s..5s›`; an open range (`at +2s..`) is `‹7s..›`. */
const range = (span: EventSpan) =>
  isOpenSpan(span)
    ? `‹${seconds(span.start)}..›`
    : `‹${seconds(span.start)}..${seconds(span.end)}›`;

/** A longer type is in the tooltip */
const MAX_TYPE_HINT = 40;

const MODES: readonly ParameterNameHints[] = ['none', 'literals', 'all'];

const LITERAL_TYPES = new Set([
  'StringLiteral',
  'NumberLiteral',
  'BooleanLiteral',
  'NullLiteral',
  'ArrayLiteral',
  'ObjectLiteral',
]);

/** A literal, or a negated number literal (`-5`). */
function isLiteral(expr: Expression): boolean {
  if (LITERAL_TYPES.has(expr.$type)) return true;
  return (
    expr.$type === 'UnaryExpression' && expr.op === '-' && expr.operand?.$type === 'NumberLiteral'
  );
}

export class EligianInlayHintProvider extends AbstractInlayHintProvider {
  private readonly comments: CommentProvider;
  private mode: ParameterNameHints = 'literals';
  private parameterTypes = true;
  private timeHints: TimeHintSettings = {
    sequenceTimes: true,
    staggerTimes: true,
    computedTimes: true,
    timelineDuration: true,
  };
  /** Resolved times per timeline; AST nodes are new after every edit, so this never goes stale. */
  private readonly times = new WeakMap<Timeline, ResolvedTimes>();

  constructor(services: EligianServices) {
    super();
    this.comments = services.documentation.CommentProvider;

    // The configuration is only available once the client has initialized
    // (getConfiguration waits for that), so read it then and on every change.
    const configuration = services.shared.workspace.ConfigurationProvider;
    const ready = (configuration as { ready?: Promise<void> }).ready;
    ready
      ?.then(() => configuration.getConfiguration('eligian', 'inlayHints'))
      .then(settings => this.applySettings(settings))
      .catch(() => {});
    configuration.onConfigurationSectionUpdate(update => {
      if (update.section === 'eligian') {
        this.applySettings(update.configuration?.inlayHints);
      }
    });
  }

  /** Apply the `eligian.inlayHints` settings object. */
  applySettings(settings: unknown): void {
    const values = (settings ?? {}) as Record<string, unknown>;
    this.setParameterNameHints(values.parameterNames);
    this.parameterTypes = values.parameterTypes !== false;
    this.setTimeHints({
      sequenceTimes: values.sequenceTimes !== false,
      staggerTimes: values.staggerTimes !== false,
      computedTimes: values.computedTimes !== false,
      timelineDuration: values.timelineDuration !== false,
    });
  }

  /** Turn the time hint kinds on or off (all on by default). */
  setTimeHints(settings: Partial<TimeHintSettings>): void {
    this.timeHints = { ...this.timeHints, ...settings };
  }

  /** Apply the `eligian.inlayHints.parameterNames` setting (unknown values keep the default). */
  setParameterNameHints(mode: unknown): void {
    this.mode = MODES.includes(mode as ParameterNameHints)
      ? (mode as ParameterNameHints)
      : 'literals';
  }

  override computeInlayHint(node: AstNode, acceptor: InlayHintAcceptor): void {
    if (isTimeline(node)) {
      this.computeTimeHints(node, acceptor);
      return;
    }
    if (isParameter(node)) {
      if (this.parameterTypes) this.computeTypeHint(node, acceptor);
      return;
    }
    if (this.mode === 'none' || !(isOperationCall(node) || isMessageCall(node))) return;
    const signature = isMessageCall(node)
      ? messageCallSignature(node, this.comments)
      : getCallSignature(node, this.comments);
    if (!signature) return;
    const textDocument = AstUtils.getDocument(node).textDocument;

    node.args.forEach((arg, index) => {
      const parameter = signature.parameters[index];
      const cst = arg.$cstNode;
      if (!parameter || !cst) return;
      // The controller name says what it is
      if (signature.kind === 'controller' && index === 0) return;
      if (this.mode === 'literals' && !isLiteral(arg)) return;
      if (isParameterReference(arg) && arg.parameter?.$refText === parameter.name) return;
      acceptor({
        position: textDocument.positionAt(cst.offset),
        label: `${parameter.name}:`,
        kind: InlayHintKind.Parameter,
        paddingRight: true,
      });
    });
  }

  private computeTypeHint(parameter: Parameter, acceptor: InlayHintAcceptor): void {
    const type = inferredAnnotation(parameter);
    if (!type || !parameter.$cstNode) return;
    const { textDocument } = AstUtils.getDocument(parameter);
    acceptor({
      position: textDocument.positionAt(parameter.$cstNode.end),
      label: `: ${shortened(type, MAX_TYPE_HINT)}`,
      kind: InlayHintKind.Type,
      ...(type.length > MAX_TYPE_HINT && { tooltip: type }),
    });
  }

  /** Absolute times of sequence items, stagger blocks, computed `at` ranges and the timeline. */
  private computeTimeHints(timeline: Timeline, acceptor: InlayHintAcceptor): void {
    let times = this.times.get(timeline);
    if (!times) {
      times = resolveTimelineTimes(timeline);
      this.times.set(timeline, times);
    }
    const textDocument = AstUtils.getDocument(timeline).textDocument;
    const afterCst = (cst: CstNode | undefined, label: string) => {
      if (!cst) return;
      acceptor({
        position: textDocument.positionAt(cst.end),
        label,
        kind: InlayHintKind.Type,
        paddingLeft: true,
      });
    };
    const after = (node: AstNode | undefined, label: string) => afterCst(node?.$cstNode, label);

    if (this.timeHints.timelineDuration && !timeline.duration && times.duration !== undefined) {
      const brace = timeline.$cstNode && GrammarUtils.findNodeForKeyword(timeline.$cstNode, '{');
      if (brace) {
        acceptor({
          position: textDocument.positionAt(brace.offset),
          label: `‹${seconds(times.duration)}›`,
          kind: InlayHintKind.Type,
          paddingRight: true,
          tooltip: 'Timeline duration: the end of its last event',
        });
      }
    }

    if (this.timeHints.computedTimes) {
      for (const [mark, time] of times.marks) {
        if (mark.time.$type !== 'TimeLiteral') after(mark.time, `‹${seconds(time)}›`);
      }
    }

    for (const event of timeline.events) {
      const spans = times.events.get(event);
      if (!spans || spans.length === 0) continue;
      if (isSequenceBlock(event)) {
        if (!this.timeHints.sequenceTimes) continue;
        for (const item of event.items) {
          const span = times.sequenceItems.get(item);
          // After the duration: `f() for 5s‹..›`, `for 7s‹..› [ ... ]` (inline items, idea #11)
          if (span) after(item.duration, range(span));
        }
      } else if (isStaggerBlock(event)) {
        if (!this.timeHints.staggerTimes) continue;
        const first = spans[0];
        const last = spans[spans.length - 1];
        if (isOpenSpan(last)) {
          // Open items (`at <anchor>.. [ … ]`): after the `..`, the first and last start
          const dots = event.$cstNode && GrammarUtils.findNodeForKeyword(event.$cstNode, '..');
          afterCst(
            dots,
            `‹starts ${seconds(first.start)}..${seconds(last.start)} ×${spans.length}›`
          );
        } else {
          after(event.duration, `‹${seconds(first.start)}..${seconds(last.end)} ×${spans.length}›`);
        }
      } else if (isTimedEvent(event) && this.timeHints.computedTimes) {
        const timeRange = event.timeRange;
        // Plain `at 2s..5s` (and an open `at 2s..`) already shows its times
        const plain =
          timeRange?.start?.$type === 'TimeLiteral' &&
          (timeRange.end?.$type === 'TimeLiteral' || isOpenSpan(spans[0])) &&
          !timeRange.duration;
        if (!plain) after(timeRange, range(spans[0]));
      }
    }

    // A route time that is not a plain literal (`at opening.end`, `at @ch3`): its position (FR-031)
    if (this.timeHints.computedTimes) {
      for (const route of timeline.routes) {
        if (route.time?.$type === 'TimeLiteral') continue;
        const position = resolveRouteTime(route, times);
        if (position !== undefined) after(route.time, `‹${seconds(position)}›`);
      }
      for (const note of timeline.notes) {
        if (note.time?.$type === 'TimeLiteral') continue;
        const position = resolveRouteTime(note, times);
        if (position !== undefined) after(note.time, `‹${seconds(position)}›`);
      }
    }
  }
}
