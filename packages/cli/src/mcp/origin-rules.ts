/**
 * Spec 058 Phase 3 (FR-045, FR-046; plan C1): the rule behind each operation origin, for
 * `eligian_compile`'s `explain`. Each rule is at most 300 characters and names the curriculum
 * chunk to read (`docs`, an `index.json` id); the drift test in `mcp-knowledge.spec.ts` checks
 * both against `OPERATION_ORIGINS` and the generated index.
 *
 * Spec 061 phase 3 (FR-041, FR-042): `ROUTE_RULE` is the rule behind `explain.routes`. A route
 * is a declaration, not an operation, so it is not an `OperationOrigin` and not in the table.
 */
import type { OperationOrigin } from '@eligian/language';

export interface OriginRule {
  readonly rule: string;
  readonly docs: string;
}

export const ORIGIN_RULES: Readonly<Record<OperationOrigin, OriginRule>> = {
  source: {
    rule: 'Written in the source: one operation call compiles to one Eligius operation with the same name and its arguments as operationData.',
    docs: 'map-actions-and-calls',
  },
  call: {
    rule: 'An action call: requestAction looks the action up by name, then startAction (or endAction in an end block) runs its operation list with the arguments as operationData.',
    docs: 'map-actions-and-calls',
  },
  'library-qualified': {
    rule: 'A call of an action imported from a library: the requestAction names the action under its library-qualified system name, so imported actions never collide with local ones.',
    docs: 'map-imports-and-assets',
  },
  'param-binding': {
    rule: 'A setOperationData before an operation whose argument reads a parameter or a runtime value ($operationdata, $globaldata, …): the value is copied into operationData so the operation can read it.',
    docs: 'map-dataflow',
  },
  target: {
    rule: 'Added by `target "<sel>"` on an event: a selectElement before the start operations and another before the end operations, so both blocks act on the selected element.',
    docs: 'map-dataflow',
  },
  with: {
    rule: 'Added by `with <sel> { … }`: a selectElement before the block; the selection stays for the operations after it.',
    docs: 'map-dataflow',
  },
  'erased-save': {
    rule: 'An operation erases or overwrites a property named like a parameter (selectElement erases selector) that is read again: a setOperationData saves the value under __eligian_param_<name> first.',
    docs: 'map-erased-parameters',
  },
  'erased-restore': {
    rule: 'Restores an erased parameter after the operation that erased it: a setOperationData copies __eligian_param_<name> back to <name>, so later operations still read it.',
    docs: 'map-erased-parameters',
  },
  'left-out': {
    rule: 'An operation leaves out an optional input that a parameter has the name of (createElement("span") in an action with a parameter text): a clearOperationData takes the parameter out of its way, also before the call of an action with such an operation.',
    docs: 'map-erased-parameters',
  },
  concat: {
    rule: 'A string built from parts (`a + b`, template text): setOperationData with the parts, concatenateStrings, and a removePropertiesFromOperationData that clears the temporary keys afterwards.',
    docs: 'map-control-flow-and-data',
  },
  evaluate: {
    rule: 'An expression with a runtime value (`n + 1`, `!visible`, `a > b`): `evaluate` works it out before the operation, into the input it is for or, inside an object or list, into a temporary key that a removePropertiesFromOperationData clears afterwards.',
    docs: 'map-control-flow-and-data',
  },
  'saved-result': {
    rule: "Keeps an earlier operation's result across a string concatenation: a setOperationData saves operationData.result before it and another puts it back after it.",
    docs: 'map-control-flow-and-data',
  },
  'loop-control': {
    rule: 'break / continue inside a for loop: compiled to breakForEach / continueForEach. A setVariable at the start of the loop keeps its item for a loop inside it that uses it.',
    docs: 'map-control-flow-and-data',
  },
  interaction: {
    rule: 'An `on <event> "<sel>" <verb>` or `on key` interaction: a DOMEventListenerController / KeyboardController on the element and a generated action that broadcasts the engine request (navigate, play, seek, …); `navigate to route` runs `navigateToRoute`, `send` runs `sendMessage`, `run` your own action.',
    docs: 'map-events-and-interactions',
  },
  lifecycle: {
    rule: 'In an on enter / on leave block: runs when the timeline is entered / left, not on timelineComplete or a loop restart; every controller added in on enter must be removed in on leave.',
    docs: 'map-timeline-and-providers',
  },
  sequence: {
    rule: 'A sequence item: each item becomes one timeline action that calls the item action (requestAction + startAction, endAction for an endable one), placed right after the previous item ends.',
    docs: 'map-timeline-and-providers',
  },
  stagger: {
    rule: 'A stagger: one timeline action per item, each calling the action (requestAction + startAction, endAction for an endable one) with its start offset by the stagger delay.',
    docs: 'map-timeline-and-providers',
  },
  'init-globaldata': {
    rule: 'Program-level variables: one setData in a generated init action named init-globaldata, which runs once when the engine starts and fills $globaldata.',
    docs: 'map-program-and-config',
  },
  'init-gsap': {
    rule: 'A timeline uses `tween` or `runChoreography`: one loadGsap in a generated init action named init-gsap, so GSAP is there before anything is shown, also on a deep link. A loadGsap in your own init block replaces it.',
    docs: 'map-gsap-animations',
  },
  init: {
    rule: "In the program's init block: the init action named init, after init-globaldata; its start list runs once in engine.init(), its end list once in destroy(), not on stop, loop, seek or a timeline switch.",
    docs: 'map-program-and-config',
  },
};

export const ROUTE_RULE: OriginRule = {
  rule: 'A `route "<name>" at <time>` in a timeline body: one entry of `routes`, in program order (the first is the home route), with the timeline uri and the position in seconds resolved at compile time; `label`, `label key` and `unlisted` become `label`, `translationKey` and `menu: false`.',
  docs: 'map-routes',
};
