/**
 * Hover on a timeline header (Feature 049): provider, effective duration and
 * whether the timeline loops.
 */
import type { Hover } from 'vscode-languageserver';
import { resolveTimelineTimes } from '../compiler/transformers/time-resolver.js';
import { formatSeconds } from '../compiler/transformers/time-schedule.js';
import type { Timeline } from '../generated/ast.js';
import { extractTimeValue } from '../type-system-typir/utils/time-expression.js';
import { createMarkdownHover } from '../utils/hover-utils.js';
import { DEFAULT_KEYBOARD_STEP } from '../utils/time-units.js';

/** `5s`, or `one step` while the step is not statically known. */
function stepText(timeline: Timeline): string {
  const step = timeline.step ? extractTimeValue(timeline.step) : DEFAULT_KEYBOARD_STEP;
  return step === undefined ? 'one step' : `${step}s`;
}

export function buildTimelineHover(timeline: Timeline): Hover {
  const provider =
    timeline.provider === 'scroll'
      ? `scroll (\`${timeline.scrollSelector ?? timeline.containerSelector}\`)`
      : timeline.provider === 'keyboard'
        ? `keyboard (the arrow keys move ${stepText(timeline)})`
        : timeline.source
          ? `${timeline.provider} from \`${timeline.source}\``
          : timeline.provider;
  const { duration } = resolveTimelineTimes(timeline);
  const durationText =
    duration === undefined
      ? 'computed from the events when compiling'
      : `${formatSeconds(duration)} (${timeline.duration ? 'explicit' : 'end of the last event'})`;
  const lines = [
    `### Timeline "${timeline.name}"`,
    '',
    `- **Provider:** ${provider}`,
    `- **Container:** \`${timeline.containerSelector}\``,
    `- **Duration:** ${durationText}`,
    `- **Loops:** ${timeline.loop ? 'yes' : 'no'}`,
  ];
  return createMarkdownHover(lines.join('\n'));
}
