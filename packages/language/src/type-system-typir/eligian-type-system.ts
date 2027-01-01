import type { AstNode } from 'langium';
import {
  type BottomType,
  type CustomKind,
  InferenceRuleNotApplicable,
  isType,
  type PrimitiveType,
  type TopType,
  type Type,
} from 'typir';
import type { LangiumTypeSystemDefinition, TypirLangiumServices } from 'typir-langium';
import type {
  ArrayLiteral,
  BinaryExpression,
  BooleanLiteral,
  Expression,
  NullLiteral,
  NumberLiteral,
  ObjectLiteral,
  Parameter,
  ParameterReference,
  PropertyChainReference,
  StringLiteral,
  SystemPropertyReference,
  TimeValue,
  UnaryExpression,
  VariableDeclaration,
  VariableReference,
} from '../generated/ast.js';
import { isEventActionDefinition } from '../generated/ast.js';
import { handlerArguments } from '../utils/message-scope.js';
import type { EligianSpecifics } from './eligian-specifics.js';
import { registerImportInference } from './inference/import-inference.js';
import { createImportTypeFactory, type ImportTypeProperties } from './types/import-type.js';
import { findConstCycle } from './utils/const-cycles.js';
import { registerConstantValidation } from './validation/constant-validation.js';
import { registerControlFlowValidation } from './validation/control-flow-validation.js';
import { registerImportValidation } from './validation/import-validation.js';
import { registerTimelineValidation } from './validation/timeline-validation.js';

/**
 * Type system definition for the Eligian DSL.
 *
 * This class implements the Typir type system for Eligian, providing:
 * - Primitive types (string, number, boolean, object, array, unknown)
 * - Type inference rules for literals, type annotations, and operation calls
 * - Validation rules for type checking
 * - Integration with the Eligius operation registry
 *
 * The type system is implemented using Typir, which integrates with Langium's
 * document lifecycle and validation infrastructure.
 */
export class EligianTypeSystem implements LangiumTypeSystemDefinition<EligianSpecifics> {
  private _typirServices!: TypirLangiumServices<EligianSpecifics>;

  private stringType!: PrimitiveType;
  private numberType!: PrimitiveType;
  private booleanType!: PrimitiveType;
  private objectType!: PrimitiveType;
  private arrayType!: PrimitiveType;
  private unknownType!: TopType;
  /**
   * Type of values that are only known at runtime (`null`, `$globaldata.x`, `@@currentItem`,
   * expressions whose result type cannot be determined statically). Modelled as Typir's
   * Bottom type, which is a sub-type of (and therefore assignable to) every other type, so
   * such arguments never produce a type mismatch: the type system opts out for them.
   */
  private dynamicType!: BottomType;
  // Custom type factories
  private _importFactory!: CustomKind<ImportTypeProperties, EligianSpecifics>; // Initialized in onInitialize() for US1

  /**
   * Public getters for factories and services (used by inference/validation modules)
   */
  get typirServices(): TypirLangiumServices<EligianSpecifics> {
    if (this._typirServices === undefined) {
      throw new Error(
        'EligianTypeSystem.typirServices accessed before onInitialize() ran — Typir services are not yet available.'
      );
    }
    return this._typirServices;
  }

  get importFactory(): CustomKind<ImportTypeProperties, EligianSpecifics> {
    return this._importFactory;
  }

  /**
   * Initialize constant types (primitives, operation function types).
   *
   * This method is called once during Langium service initialization.
   * All types created here are shared across all documents and never invalidated.
   *
   * @param typir Typir services for type creation and registration
   */
  onInitialize(typir: TypirLangiumServices<EligianSpecifics>): void {
    // Store reference for later use
    this._typirServices = typir;
    // ═══════════════════════════════════════════════════════════════════
    // STEP 1: Create Primitive Types (T013-T018)
    // ═══════════════════════════════════════════════════════════════════

    this.stringType = typir.factory.Primitives.create({ primitiveName: 'string' })
      .inferenceRule({
        languageKey: 'StringLiteral',
        matching: (node: AstNode): node is StringLiteral => node.$type === 'StringLiteral',
      })
      .finish();

    this.numberType = typir.factory.Primitives.create({ primitiveName: 'number' })
      .inferenceRule({
        languageKey: 'NumberLiteral',
        matching: (node: AstNode): node is NumberLiteral => node.$type === 'NumberLiteral',
      })
      // Idea #10: a time with a unit (`7s`) is a number of seconds. Misplaced
      // ones (outside a const value) get one clear error from the timeline
      // validator, not a type error on top.
      .inferenceRule({
        languageKey: 'TimeValue',
        matching: (node: AstNode): node is TimeValue => node.$type === 'TimeValue',
      })
      .finish();

    this.booleanType = typir.factory.Primitives.create({ primitiveName: 'boolean' })
      .inferenceRule({
        languageKey: 'BooleanLiteral',
        matching: (node: AstNode): node is BooleanLiteral => node.$type === 'BooleanLiteral',
      })
      .finish();

    this.objectType = typir.factory.Primitives.create({ primitiveName: 'object' })
      .inferenceRule({
        languageKey: 'ObjectLiteral',
        matching: (node: AstNode): node is ObjectLiteral => node.$type === 'ObjectLiteral',
      })
      .finish();

    this.arrayType = typir.factory.Primitives.create({ primitiveName: 'array' })
      .inferenceRule({
        languageKey: 'ArrayLiteral',
        matching: (node: AstNode): node is ArrayLiteral => node.$type === 'ArrayLiteral',
      })
      .finish();

    // Unknown type (top type - compatible with everything)
    this.unknownType = typir.factory.Top.create({}).finish();

    // Runtime-only values (bottom type - assignable to everything, see `dynamicType`)
    this.dynamicType = typir.factory.Bottom.create({}).finish();

    // ═══════════════════════════════════════════════════════════════════
    // STEP 1.5: User Story 1 - Import Type Checking (T020)
    // ═══════════════════════════════════════════════════════════════════

    // Create ImportType factory
    this._importFactory = createImportTypeFactory(typir);

    // Register import inference rules (DefaultImport, NamedImport)
    registerImportInference(typir, this._importFactory);

    // Register import validation rules (duplicate detection, type mismatch warnings)
    registerImportValidation(typir);

    // Register constant validation rules (reserved keyword detection)
    registerConstantValidation(typir);

    // Register control flow validation rules (if/for statement type checking) - US4
    registerControlFlowValidation(typir);

    // Register timeline validation rules (provider-source consistency, empty timeline).
    // Container selector syntax is validated by the Langium timeline validator's real parser.
    registerTimelineValidation(typir);

    // Built-in operations deliberately get NO Typir function types. Their arguments
    // (including optional parameters and multi-type parameters) are validated by the Langium
    // operation-call validator against OPERATION_REGISTRY. Per-operation function types with
    // `validateArgumentsOfFunctionCalls: false` never produced a diagnostic, yet Typir's call
    // validation still inferred every argument of every matching built-in call and scanned
    // all of them for every OperationCall (audit 2026-10-22, low finding #21).

    // ═══════════════════════════════════════════════════════════════════
    // STEP 2: Register Global Inference Rules (Parameters, Variables)
    // ═══════════════════════════════════════════════════════════════════

    typir.Inference.addInferenceRulesForAstNodes({
      // Parameters: explicit annotation or inferred from usage
      Parameter: (param: Parameter) => {
        if (param.type) {
          // Map type annotation to Typir type
          return this.resolveTypirPrimitiveType(param.type) ?? this.unknownType;
        }
        // The handler of a message knows the types from its declaration (spec 067)
        const handler = param.$container;
        if (isEventActionDefinition(handler)) {
          const message = handler.message?.ref;
          const type = message && handlerArguments(message)[param.$containerIndex ?? 0]?.type;
          if (type) return this.resolveTypirPrimitiveType(type) ?? this.unknownType;
        }
        // No annotation - let Typir infer from usage
        return InferenceRuleNotApplicable;
      },

      // Variable declarations: infer from initial value or unknown
      VariableDeclaration: (varDecl: VariableDeclaration) => {
        if (!varDecl.value) {
          return this.unknownType;
        }
        // A const whose value refers back to itself (`const a = @a`, `const a = @b` +
        // `const b = @a`) has no type. Delegating to its value would make Typir recurse into
        // this node while it is still pending, which throws instead of reporting a problem.
        // The cycle itself is reported by the constant validation.
        if (findConstCycle(varDecl)) {
          return InferenceRuleNotApplicable;
        }
        return varDecl.value; // Recursive inference
      },

      // Variable references: lookup variable declaration. An unresolved reference already has
      // a linking error; it has no type (not Top), so no follow-on type diagnostic is added.
      VariableReference: (varRef: VariableReference) =>
        varRef.variable?.ref ?? InferenceRuleNotApplicable,

      // Parameter references: lookup parameter declaration (unresolved: see VariableReference)
      ParameterReference: (paramRef: ParameterReference) =>
        paramRef.parameter?.ref ?? InferenceRuleNotApplicable,

      // Values only known at runtime: never a static type mismatch
      NullLiteral: (_node: NullLiteral) => this.dynamicType,
      PropertyChainReference: (_node: PropertyChainReference) => this.dynamicType,
      SystemPropertyReference: (_node: SystemPropertyReference) => this.dynamicType,

      // Unary: `-x` is numeric negation, `!x` is logical negation
      UnaryExpression: (node: UnaryExpression) =>
        node.op === '!' ? this.booleanType : this.numberType,

      // Binary: result type follows JavaScript semantics where it is statically known
      BinaryExpression: (node: BinaryExpression) => this.inferBinaryExpressionType(node),
    });

    // Note: Variables don't have type annotations in Eligian grammar. The arguments of
    // calls are checked by the Langium operation-call validator, which infers their types here.
  }

  /**
   * Infer the result type of a binary expression.
   *
   * - Comparison/equality operators always yield `boolean`.
   * - `-`, `*`, `/`, `%`, `**` always yield `number`.
   * - `+` yields `string` when either operand is a string (concatenation), `number` when both
   *   operands are numbers, and the dynamic type otherwise (e.g. `$globaldata.x + 1`).
   * - `&&` / `||` return one of their operands in JavaScript, so they yield `boolean` only
   *   when both operands are booleans, and the dynamic type otherwise
   *   (e.g. `$globaldata.name || "default"`).
   */
  private inferBinaryExpressionType(node: BinaryExpression): Type {
    switch (node.op) {
      case '==':
      case '!=':
      case '<':
      case '<=':
      case '>':
      case '>=':
        return this.booleanType;

      case '-':
      case '*':
      case '/':
      case '%':
      case '**':
        return this.numberType;

      case '+': {
        const left = this.inferExpressionType(node.left);
        const right = this.inferExpressionType(node.right);
        if (left === this.stringType || right === this.stringType) {
          return this.stringType;
        }
        if (left === this.numberType && right === this.numberType) {
          return this.numberType;
        }
        return this.dynamicType;
      }

      case '&&':
      case '||': {
        const left = this.inferExpressionType(node.left);
        const right = this.inferExpressionType(node.right);
        return left === this.booleanType && right === this.booleanType
          ? this.booleanType
          : this.dynamicType;
      }

      default:
        return this.dynamicType;
    }
  }

  /** Infer an operand's type, or `undefined` when Typir cannot infer it. */
  private inferExpressionType(expression: Expression | undefined): Type | undefined {
    // While somebody types, the right operand is not there yet
    if (!expression) return undefined;
    const result = this.typirServices.Inference.inferType(expression);
    return isType(result) ? result : undefined;
  }

  /**
   * Map a parameter type annotation to its stored Typir primitive type.
   *
   * Single source of truth for the annotation→Typir-type mapping (D15). Covers the
   * grammar's TypeAnnotation values ('string' | 'number' | 'boolean' | 'object' | 'array').
   * Returns `undefined` for unmapped names so each call site can apply its own fallback.
   *
   * @param typeName Type annotation text
   * @returns The matching primitive type, or `undefined` if unmapped
   */
  private resolveTypirPrimitiveType(typeName: string): PrimitiveType | undefined {
    switch (typeName) {
      case 'string':
        return this.stringType;

      case 'number':
        return this.numberType;

      case 'boolean':
        return this.booleanType;

      case 'object':
        return this.objectType;

      case 'array':
        return this.arrayType;

      default:
        return undefined;
    }
  }

  /**
   * No types of a document: a type per action would outlive the document that it is from when
   * another one has an action of the same name and types. The calls of actions are checked by
   * `validators/operation-call/parameter-validator.ts`.
   */
  onNewAstNode(): void {}
}
