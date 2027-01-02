import type { ValidationChecks } from 'langium';
import type { EligianServices } from './eligian-module.js';
import type { EligianAstType } from './generated/ast.js';
import { ActionValidator } from './validators/action-validator.js';
import { BroadcastValidator } from './validators/broadcast-validator.js';
import { ConstantValidator } from './validators/constant-validator.js';
import { ControlFlowValidator } from './validators/control-flow-validator.js';
import { CssValidator } from './validators/css-validator.js';
import { DataflowValidator } from './validators/dataflow-validator.js';
import { ElementValidator } from './validators/element-validator.js';
import { EventActionValidator } from './validators/event-action-validator.js';
import { ExpressionValidator } from './validators/expression-validator.js';
import { ExtensionsValidator } from './validators/extensions-validator.js';
import { HostTypesValidator } from './validators/host-types-validator.js';
import { ImportValidator } from './validators/import-validator.js';
import { LanguagesValidator } from './validators/languages-validator.js';
import { MessageValidator } from './validators/message-validator.js';
import { NavigateValidator } from './validators/navigate-validator.js';
import { LabelParameterValidator } from './validators/operation-call/label-parameter-validator.js';
import { OperationCallValidator } from './validators/operation-call-validator.js';
import { OperationSequenceValidator } from './validators/operation-sequence-validator.js';
import { ProgramValidator } from './validators/program-validator.js';
import { RouteValidator } from './validators/route-validator.js';
import { SharedDataValidator } from './validators/shared-data-validator.js';
import { TimelineValidator } from './validators/timeline-validator.js';

/**
 * Implementation of custom validations for Eligian DSL.
 *
 * Composition root: holds the focused validator instances grouped by
 * AST-node concern (program, imports, timeline, operation calls, actions,
 * languages, event actions, navigate, routes, expressions). Each sub-validator extends `BaseValidator` and is
 * registered separately by {@link registerValidationChecks}. This keeps the DI
 * entry `services.validation.EligianValidator` resolvable while distributing the
 * `check*` rules across focused classes.
 */
export class EligianValidator {
  readonly program: ProgramValidator;
  readonly imports: ImportValidator;
  readonly timeline: TimelineValidator;
  readonly operationCall: OperationCallValidator;
  readonly css: CssValidator;
  readonly action: ActionValidator;
  readonly languages: LanguagesValidator;
  readonly eventAction: EventActionValidator;
  readonly navigate: NavigateValidator;
  readonly message: MessageValidator;
  readonly route: RouteValidator;
  readonly extensions: ExtensionsValidator;
  readonly hostTypes: HostTypesValidator;
  readonly expression: ExpressionValidator;
  readonly constant: ConstantValidator;
  readonly controlFlow: ControlFlowValidator;
  readonly operationSequence: OperationSequenceValidator;
  readonly dataflow: DataflowValidator;
  readonly element: ElementValidator;
  readonly sharedData: SharedDataValidator;
  readonly broadcast: BroadcastValidator;

  constructor(services: EligianServices) {
    this.program = new ProgramValidator(services);
    this.imports = new ImportValidator(services);
    this.timeline = new TimelineValidator(services);
    // One label validator: its lazy locales registration is shared by operation calls and routes
    const labels = new LabelParameterValidator(services);
    this.operationCall = new OperationCallValidator(services, labels);
    this.css = new CssValidator(services);
    this.action = new ActionValidator(services);
    this.languages = new LanguagesValidator(services);
    this.eventAction = new EventActionValidator(services);
    this.navigate = new NavigateValidator(services);
    this.message = new MessageValidator(services);
    this.route = new RouteValidator(services, labels);
    this.extensions = new ExtensionsValidator(services);
    this.hostTypes = new HostTypesValidator(services);
    this.expression = new ExpressionValidator(services);
    this.constant = new ConstantValidator(services);
    this.controlFlow = new ControlFlowValidator(services);
    this.operationSequence = new OperationSequenceValidator(services);
    this.dataflow = new DataflowValidator(services);
    this.element = new ElementValidator(services);
    this.sharedData = new SharedDataValidator(services);
    this.broadcast = new BroadcastValidator(services);
  }
}

/**
 * Register custom validation checks.
 *
 * Issues one `registry.register(map, instance)` call per focused validator
 * group. Each AST node type belongs to exactly one group, so the node-type →
 * check-method arrays mirror the original single `checks` map, just split by the
 * owning instance.
 */
export function registerValidationChecks(services: EligianServices) {
  const registry = services.validation.ValidationRegistry;
  const v = services.validation.EligianValidator;

  const programChecks: ValidationChecks<EligianAstType> = {
    Program: [
      v.program.checkTimelineRequired,
      v.program.checkDuplicateActions, // T042: US2 - Duplicate action detection
      v.program.checkDuplicateConstants, // Duplicate constant detection
      v.program.checkDuplicateEventActions, // T033: Duplicate event/topic combinations
      v.program.checkDuplicateTimelines, // Duplicate timeline names (navigate targets)
      v.program.checkEventActionNames, // Duplicate event action names / action + built-in clashes
      v.program.checkSingleInitBlock, // spec 060 FR-003
      v.program.checkDuplicateDefaultImports, // One `layout`, `styles`, … each
      v.program.checkNamedImportNames, // T048-T051: US2 - Named import name validation
      v.program.checkAssetLoading, // Feature 010: Asset loading and validation
      v.program.checkCSSImports, // Feature 013 T016: Extract and register CSS imports
      v.program.checkLocalesImports, // Feature 045: Extract and register locales imports
      v.program.checkImportNameCollisions, // T043: US2 - Validate no name conflicts (program-wide, runs once)
    ],
  };
  registry.register(programChecks, v.program);

  const importChecks: ValidationChecks<EligianAstType> = {
    Library: [
      v.imports.checkLibraryContent, // T021-T024: US1 - Validate library content constraints
      v.imports.checkLibraryDuplicateActions, // T025: US1 - Duplicate action detection
      v.imports.checkLibraryImportNameCollisions, // Imports vs own actions / each other
    ],
    LibraryImport: [
      v.imports.checkImportFileExists, // T041: US2 - Validate library file exists
      v.imports.checkCircularLibraryImport, // No import cycles between libraries
      v.imports.checkImportedActionsExist, // T042 + T042a: US2 - Validate imported actions exist
      v.imports.checkImportedActionsPublic, // T055: US3 - Validate imported actions are public
      v.imports.checkImportAliasCollision, // T073: US5 - Validate aliases don't conflict with built-ins
      v.imports.checkLibraryRenderers, // spec 060 FR-027
      v.imports.checkLibraryChoreographies, // Eligius 4.7
      v.imports.checkLibraryControllers, // Host controllers used by library actions
      v.imports.checkLibraryOperations, // Host operations called by library actions
    ],
    DefaultImport: [
      v.imports.checkImportPath, // T017: US5 - Path validation for default imports
      v.imports.checkShaderAsHtml, // spec 060 FR-009
    ],
    NamedImport: [
      v.imports.checkImportPath, // T017: US5 - Path validation for named imports
      v.imports.checkAssetType, // US4: Validates unknown/ambiguous extensions
      v.imports.checkAssetTypeConflict, // `as html` on a file that is something else
      v.imports.checkShaderAsHtml, // spec 060 FR-009
    ],
  };
  registry.register(importChecks, v.imports);

  const timelineChecks: ValidationChecks<EligianAstType> = {
    Timeline: [
      v.timeline.checkNotEmpty,
      v.timeline.checkValidProvider,
      v.timeline.checkSourceRequired,
      v.timeline.checkTimelineOptions, // Feature 049: scroll / loop / duration header options
      v.timeline.checkEventTimes, // no event that never plays: times and lengths above 0
      v.timeline.checkStepsWithinEvents, // spec 071: no step that goes on after its event
      v.timeline.checkTimelineLifecycle, // Audit idea #6: one `on enter` / `on leave` each
      v.timeline.checkCaptions, // spec 065: caption files of a video or audio timeline
      v.timeline.checkEventLabels, // Audit idea #10: unique `at … as <label>`
      v.timeline.checkNotes, // `note "<text>" at <time>`: the same
      v.timeline.checkMarks, // `mark <name> at <time>`: a known time within the timeline
      v.timeline.checkScrollContainer, // Feature 049: scroll container can scroll
      v.timeline.checkTimelineContainerSelector, // Feature 013: a container selector that is empty
    ],
    // A property chain used as a time compiles to nothing (the compiler rejects it)
    PropertyChainReference: v.timeline.checkPropertyChainInTime,
    // Idea #10: time constants and event labels
    TimeValue: v.timeline.checkTimeValuePlacement,
    VariableReference: [
      v.timeline.checkTimeConstantReference,
      v.timeline.checkShaderReference, // spec 060 FR-007
    ],
    EventTimeReference: v.timeline.checkEventTimeReference,
    BinaryTimeExpression: v.timeline.checkTimeDivision,
  };
  registry.register(timelineChecks, v.timeline);

  const operationCallChecks: ValidationChecks<EligianAstType> = {
    OperationCall: [
      v.operationCall.checkTimelineOperationCall, // T020: Check timeline context for unified syntax
      v.operationCall.checkControllerCall, // Feature 035: Validate addController calls
      v.operationCall.checkListenerActionNames, // Spec 058 FR-055: listener action names
      v.operationCall.checkOperationExists,
      v.operationCall.checkParameterCount,
      v.operationCall.checkParameterTypes,
      v.operationCall.checkLabelIDParameter, // Feature 034: Validate label ID parameters
      v.operationCall.checkSetDataTargets, // setData keys must be $operationdata./$globaldata./$scope. targets
      v.operationCall.checkParameterTarget, // spec 060 FR-015
      v.operationCall.checkProjectionTarget, // spec 060 phase 3 FR-029
      v.operationCall.checkAnimateParameterPlacement, // spec 060 FR-010
      v.operationCall.checkPinnedLabelAnchor, // spec 060 FR-007
      v.operationCall.checkCanvasControllerPlacement, // spec 060 FR-024
      v.operationCall.checkCanvasRenderer, // spec 060 phase 3 FR-005
      v.operationCall.checkChoreographyName, // Eligius 4.7
      v.operationCall.checkRequestedAction,
      v.operationCall.checkStartedAction,
    ],
    TimedEvent: v.operationCall.checkEndableCallsEnd, // `at … if (…) { endable() }` never ends it
  };
  registry.register(operationCallChecks, v.operationCall);

  const actionChecks: ValidationChecks<EligianAstType> = {
    BreakStatement: v.action.checkBreakInsideLoop,
    ContinueStatement: v.action.checkContinueInsideLoop,
    RegularActionDefinition: [
      v.action.checkActionNameCollision, // T039: US2 - Name collision detection
      v.action.checkRecursiveActionCalls, // Detect infinite recursion
      v.action.checkActionParameters, // Duplicate / reserved parameter names
      v.action.checkParameterUnits, // spec 071: no time that is both ms and seconds
      v.action.checkControlFlowPairing,
      v.action.checkPrivateOnlyInLibraries, // T056: US3 - Validate 'private' only in libraries
    ],
    EndableActionDefinition: [
      v.action.checkActionNameCollision, // T039: US2 - Name collision detection
      v.action.checkRecursiveActionCalls, // Detect infinite recursion
      v.action.checkActionParameters, // Duplicate / reserved parameter names
      v.action.checkParameterUnits, // spec 071: no time that is both ms and seconds
      v.action.checkControlFlowPairingInStartOps,
      v.action.checkControlFlowPairingInEndOps,
      v.action.checkPrivateOnlyInLibraries, // T056: US3 - Validate 'private' only in libraries
    ],
    InlineEndableAction: [
      v.action.checkControlFlowPairingInInlineStart,
      v.action.checkControlFlowPairingInInlineEnd,
    ],
    TimelineLifecycle: v.action.checkControlFlowPairingInLifecycle, // Audit idea #6
    InitBlock: v.action.checkControlFlowPairingInInit, // spec 060 FR-005
    SequenceBlock: v.action.checkControlFlowPairingInSequence, // Audit idea #11
    SequenceItem: v.action.checkControlFlowPairingInSequenceItem, // Audit idea #11
  };
  registry.register(actionChecks, v.action);

  const languagesChecks: ValidationChecks<EligianAstType> = {
    LanguagesBlock: [
      v.languages.checkDefaultMarker, // Feature 037 T023-T024: US2 - Default marker validation
      v.languages.checkLanguageCodeFormat, // Feature 037 T040: US4 - Language code format validation
      v.languages.checkDuplicateLanguageCodes, // Feature 037 T041: US4 - Duplicate code validation
      v.languages.checkNonEmptyLanguagesBlock, // Feature 037 T043: US4 - Non-empty block validation
    ],
  };
  registry.register(languagesChecks, v.languages);

  const eventActionChecks: ValidationChecks<EligianAstType> = {
    EventActionDefinition: [
      v.eventAction.checkEventActionDefinition, // T031: Event name and empty body validation
      v.eventAction.checkEventActionParameters, // T032: Reserved keywords and duplicate parameters
      v.eventAction.checkEventNameExists, // T034: Event name validation with suggestions (US1)
      v.eventAction.checkEventArgumentCount, // US2: Argument count validation
      v.eventAction.checkEventTypeCompatibility, // US3: Type compatibility validation (T038-T055)
    ],
  };
  registry.register(eventActionChecks, v.eventAction);

  // Control-flow pairing and operationData dependency checks for operation
  // lists outside action definitions (event action bodies, inline stagger
  // blocks). A separate group, so EventActionDefinition has checks in two groups.
  const operationSequenceChecks: ValidationChecks<EligianAstType> = {
    EventActionDefinition: [v.operationSequence.checkControlFlowPairingInEventAction],
    StaggerBlock: [v.operationSequence.checkControlFlowPairingInStagger],
  };
  registry.register(operationSequenceChecks, v.operationSequence);

  // Spec 047: operation-data dependencies with inferred action contracts, one
  // pass per document (replaces the per-action erased-property checks)
  const dataflowChecks: ValidationChecks<EligianAstType> = {
    Program: v.dataflow.checkOperationData,
    Library: v.dataflow.checkOperationData,
  };
  registry.register(dataflowChecks, v.dataflow);

  // Spec 071: an element that an operation or controller cannot work with
  registry.register<EligianAstType>({ Program: v.element.checkElements }, v.element);

  // Spec 072: global data, variables and storage keys that nothing sets
  registry.register<EligianAstType>(
    { Program: [v.sharedData.checkSharedData, v.sharedData.checkStorageKeys] },
    v.sharedData
  );

  // Spec 072: what broadcasts an event, and what listens to it
  registry.register<EligianAstType>({ Program: v.broadcast.checkEvents }, v.broadcast);

  // Idea #24: the extensions import (host operations, controllers, functions)
  const extensionsChecks: ValidationChecks<EligianAstType> = {
    Program: v.extensions.checkSingleExtensionsImport,
    ExtensionsImport: v.extensions.checkExtensionsImport,
    OperationCall: v.extensions.checkCustomFunctionName,
    LibraryImport: v.extensions.checkLibraryFunctions,
  };
  registry.register(extensionsChecks, v.extensions);
  registry.register<EligianAstType>({ ExtensionsImport: v.hostTypes.checkHostTypes }, v.hostTypes);

  const navigateChecks: ValidationChecks<EligianAstType> = {
    InteractionStatement: [
      v.navigate.checkNavigateTarget, // navigate target must name an existing timeline
      v.navigate.checkPosition, // seek / navigate … at lies in the timeline
      v.navigate.checkInteractionEvent, // idea #19: a DOM event name
      v.navigate.checkInteractionsTogether,
      v.navigate.checkInteractionKeys, // on key: keys the KeyboardController can match
      v.navigate.checkRunCall, // idea #19: run starts an action with compile-time arguments
    ],
    // The timelines that library actions navigate to, against each program that reaches them
    LibraryImport: v.navigate.checkLibraryNavigateTargets,
  };
  registry.register(navigateChecks, v.navigate);

  // The class names and selectors in every place that has them (css/css-strings.ts)
  const cssChecks: ValidationChecks<EligianAstType> = {
    OperationCall: v.css.checkCssStrings,
    InteractionStatement: v.css.checkCssStrings,
    TimedEvent: v.css.checkCssStrings,
    WithStatement: v.css.checkCssStrings,
    Timeline: v.css.checkCssStrings,
    LibraryImport: v.css.checkLibraryCssStrings,
  };
  registry.register(cssChecks, v.css);
  registry.register<EligianAstType>({ Program: v.css.checkComputedNames }, v.css);

  // Spec 061: routes (names, locale keys; times, duplicates, positions and the home route per program)
  // Spec 067: messages between presentations
  const messageChecks: ValidationChecks<EligianAstType> = {
    Program: [v.message.checkChannel, v.message.checkMessageNames, v.message.checkUnusedMessages],
    Library: v.message.checkMessageNames,
    LibraryImport: v.message.checkLibraryMessages,
    MessageDeclaration: v.message.checkMessageParameters,
    MessageCall: v.message.checkMessageCall,
    OperationCall: v.message.checkSendMessage,
    SendStatement: v.message.checkHasChannel,
    InteractionStatement: [v.message.checkSendInteraction, v.message.checkHasChannel],
    EventActionDefinition: [
      v.message.checkHasChannel,
      v.message.checkMessageHandler,
      v.message.checkMessageTopic,
      v.message.checkMessageAsHtml,
    ],
  };
  registry.register(messageChecks, v.message);

  const routeChecks: ValidationChecks<EligianAstType> = {
    RouteDeclaration: [v.route.checkRouteName, v.route.checkRouteLabelKey],
    // Phase 2: a navigateToRoute the engine runs again on every seek and deep link
    Program: [v.route.checkProgramRoutes, v.route.checkAutomaticNavigations],
    // Phase 2: the navigations in library actions, against every program that reaches them
    Library: v.route.checkLibraryRoutes,
    // Phase 2: the route of `navigate to route "<name>"` / `navigateToRoute(…)` exists
    // Phase 4: the verb does not leave the chapter stopped
    InteractionStatement: [v.route.checkRouteReference, v.route.checkStoppedNavigation],
    // Phase 2: a NavigationController has routes to list; phase 4: its menu starts them
    OperationCall: [v.route.checkRouteReference, v.route.checkNavigationController],
  };
  registry.register(routeChecks, v.route);

  const expressionChecks: ValidationChecks<EligianAstType> = {
    // Operators the compiler cannot emit: `!`/comparisons/logic on runtime values outside an if
    // condition, arithmetic on runtime values, invalid constants (`10 % 0`, `"abc" - 1`)
    UnaryExpression: v.expression.checkOperatorExpression,
    BinaryExpression: v.expression.checkOperatorExpression,
    // An end block referencing a runtime const of its start block
    VariableReference: v.expression.checkEndBlockConstReference,
    // `@@name` that is no loop item and nothing the engine has
    SystemPropertyReference: [
      v.expression.checkScopeName,
      v.expression.checkField,
      v.expression.checkForbiddenProperty,
    ],
    PropertyChainReference: [
      v.expression.checkField,
      v.expression.checkScopeField,
      v.expression.checkForbiddenProperty,
    ],
    StringLiteral: [v.expression.checkForbiddenProperty, v.expression.checkTemplateName],
  };
  registry.register(expressionChecks, v.expression);

  registry.register<EligianAstType>(
    { VariableDeclaration: [v.constant.checkReservedName, v.constant.checkCycle] },
    v.constant
  );
  registry.register<EligianAstType>(
    {
      IfStatement: [
        v.controlFlow.checkCondition,
        v.controlFlow.checkThenBranch,
        v.controlFlow.checkFixedCondition,
      ],
      ForStatement: [
        v.controlFlow.checkCollection,
        v.controlFlow.checkBody,
        v.controlFlow.checkEmptyList,
      ],
      StaggerBlock: v.controlFlow.checkEmptyList,
      BinaryExpression: v.controlFlow.checkComparison,
      BreakStatement: v.controlFlow.checkAfterJump,
      ContinueStatement: v.controlFlow.checkAfterJump,
      OperationCall: [v.controlFlow.checkConditionText, v.controlFlow.checkComparedArguments],
    },
    v.controlFlow
  );
}
