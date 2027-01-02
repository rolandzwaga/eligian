import { isPropertyChain } from 'eligius/metadata';
import { type AstNode, AstUtils, type DiagnosticInfo, type ValidationAcceptor } from 'langium';
import { formatSeconds } from '../compiler/transformers/time-schedule.js';
import type { EligianServices } from '../eligian-module.js';
import type { EligianScopeProvider } from '../eligian-scope-provider.js';
import {
  isActionDefinition,
  isObjectLiteral,
  isOperationCall,
  isPropertyChainReference,
  isStringLiteral,
  isVariableDeclaration,
  type Program,
} from '../generated/ast.js';
import { itemsOf, sharedRead } from '../typing/expression-types.js';
import { isBefore, type Moment, type PlayedStep, playedSteps } from '../typing/play-order.js';
import {
  namesSet,
  readSharedData,
  type Setter,
  type Store,
  settersIn,
  sharedName,
} from '../typing/shared-data.js';
import { isForbiddenProperty } from '../utils/forbidden-properties.js';
import { forgetHostTexts, hostMentions } from '../utils/host-texts.js';
import { mentionOf } from '../utils/mentions.js';
import { getOperationCallName } from '../utils/operation-call-utils.js';
import { findSimilar } from '../utils/similar-names.js';
import { writtenTexts } from '../utils/written-texts.js';
import { BaseValidator } from './base-validator.js';
import { diagnosticCode } from './codes.js';
import { constantString } from './route-references.js';

const scopeProviderOf = (services: EligianServices) =>
  services.references.ScopeProvider as EligianScopeProvider;

/** Before `program` is validated, and before the editor asks for a type in it */
export function indexSharedData(services: EligianServices, program: Program): void {
  forgetHostTexts(program);
  const reached = scopeProviderOf(services).getLibraryActions(program);
  readSharedData(
    program,
    reached.map(({ action }) => action)
  );
}

interface Read {
  readonly store: Store;
  readonly name: string;
  readonly node: AstNode;
  readonly place: Partial<DiagnosticInfo<AstNode>>;
}

/** The names of global data and variables that are read at `node` itself */
function readsAt(node: AstNode): readonly Read[] {
  if (isPropertyChainReference(node)) {
    const read = sharedRead(node);
    const index = read && node.properties.indexOf(read.name);
    return read ? [{ ...read, node, place: { property: 'properties' as never, index } }] : [];
  }
  if (isStringLiteral(node)) {
    // `log("$globaldata.score")`: the engine reads the text. Those of `when` come below
    const call = AstUtils.getContainerOfType(node, isOperationCall);
    if (!call || ['when', 'evaluate'].includes(getOperationCallName(call))) return [];
    const read = isPropertyChain(node.value) ? sharedName(node.value) : undefined;
    return read ? [{ ...read, node, place: {} }] : [];
  }
  if (!isOperationCall(node) || isActionDefinition(node.operationName?.ref)) return [];
  const name = getOperationCallName(node);
  if (name === 'addGlobalsToOperation') {
    return itemsOf(node.args[0] ?? node).flatMap(({ value, node: at }) =>
      isStringLiteral(value)
        ? [{ store: 'globaldata' as const, name: value.value, node: at, place: {} }]
        : []
    );
  }
  if (name === 'setData' && isObjectLiteral(node.args[0])) {
    // A field of something that has to be there
    return node.args[0].properties.flatMap(property => {
      const target = sharedName(String(property.key));
      return target?.isPart
        ? [{ ...target, node: property, place: { property: 'key' as never } }]
        : [];
    });
  }
  return writtenTexts(node).flatMap(({ expression, chains }) =>
    chains.flatMap(({ chain }) => {
      const read = sharedName(chain);
      return read ? [{ ...read, node: expression as AstNode, place: {} }] : [];
    })
  );
}

const CODES = {
  globaldata: { code: diagnosticCode('global-data-not-set'), prefix: '$globaldata' },
  variables: { code: diagnosticCode('variable-not-set'), prefix: '$scope.variables' },
} as const;

const keyOf = ({ store, name }: Pick<Read, 'store' | 'name'>) => `${store}.${name}`;

/** What is set in one place and read in another: global data, variables and the storage (spec 072) */
export class SharedDataValidator extends BaseValidator {
  checkSharedData(program: Program, accept: ValidationAcceptor): void {
    for (const node of AstUtils.streamAst(program)) {
      for (const read of readsAt(node)) {
        if (this.isSet(read, program)) continue;
        const suggestions = this.similar(read, program);
        accept('error', this.neverSet(read, suggestions), {
          node: read.node,
          ...read.place,
          code: CODES[read.store].code,
          ...(suggestions.length > 0 && { data: { code: CODES[read.store].code, suggestions } }),
        });
      }
    }
    this.checkLibraryReads(program, accept);
    if (this.services.validation.Settings.types) this.checkLate(program, accept);
  }

  private isSet({ store, name }: Read, program: Program): boolean {
    if (isForbiddenProperty(name)) return true; // `forbidden-property` has it
    const setters = settersIn(program, store, name);
    return setters === undefined || setters.some(({ isPart }) => !isPart);
  }

  private similar({ store, name }: Read, program: Program): string[] {
    return findSimilar(
      name,
      namesSet(program, store).filter(each => each !== name)
    );
  }

  private neverSet(
    { store, name, node }: Read,
    suggestions: readonly string[],
    where = ''
  ): string {
    const isConstant = AstUtils.streamAst(AstUtils.findRootNode(node)).some(
      each => isVariableDeclaration(each) && each.name === name
    );
    const hint = isConstant
      ? `. '${name}' is a constant: write @${name}`
      : suggestions.length > 0
        ? `. Did you mean: ${suggestions.join(', ')}?`
        : store === 'globaldata'
          ? `. Set it with setData({ "$globaldata.${name}": … })`
          : `. Set it with setVariable("${name}", …)`;
    return `Nothing in this program sets '${CODES[store].prefix}.${name}'${where}${hint}`;
  }

  /** What the library actions read that the program reaches: at the import of the action */
  private checkLibraryReads(program: Program, accept: ValidationAcceptor): void {
    const reported = new Set<string>();
    for (const { entry, action, libraryPath } of scopeProviderOf(this.services).getLibraryActions(
      program
    )) {
      for (const read of AstUtils.streamAst(action).flatMap(readsAt)) {
        const key = `${entry.$containerIndex}:${keyOf(read)}`;
        if (reported.has(key) || this.isSet(read, program)) continue;
        reported.add(key);
        const where = `, which action '${action.name}' (${libraryPath}) reads`;
        accept('error', this.neverSet(read, this.similar(read, program), where), {
          node: entry,
          code: CODES[read.store].code,
        });
      }
    }
  }

  /** Global data that is read in an event, and that only later events set */
  private checkLate(program: Program, accept: ValidationAcceptor): void {
    const sets = new Map<string, readonly (Moment | undefined)[]>();
    const reads: { readonly read: Read; readonly played: PlayedStep }[] = [];
    const steps = playedSteps(program);
    const momentsOf = new Map<AstNode, (Moment | undefined)[]>();
    for (const played of steps) {
      const { step, moment } = played;
      momentsOf.set(step, [...(momentsOf.get(step) ?? []), moment]);
      if (played.isConditional || !moment) continue;
      const parts = isOperationCall(step)
        ? AstUtils.streamAst(step).flatMap(readsAt)
        : 'selector' in step && typeof step.selector === 'object'
          ? AstUtils.streamAst(step.selector).flatMap(readsAt)
          : [];
      for (const read of parts) if (read.store === 'globaldata') reads.push({ read, played });
    }
    const momentsOfSetter = ({ node }: Setter) => momentsOf.get(node) ?? [undefined];

    const reported = new Set<AstNode>();
    for (const { read, played } of reads) {
      const node = played.call ?? read.node;
      const { moment } = played;
      if (!moment || reported.has(node)) continue;
      const key = keyOf(read);
      const setters = settersIn(program, read.store, read.name);
      if (!setters || setters.length === 0) continue;
      const moments = sets.get(key) ?? setters.flatMap(momentsOfSetter);
      sets.set(key, moments);
      if (!moments.every(each => each && isBefore(moment, each))) continue;
      reported.add(node);
      const first = Math.min(...moments.map(each => each?.seconds ?? 0));
      const when =
        first === moment.seconds ? 'further on in the same block' : `at ${formatSeconds(first)}`;
      const by = played.call ? `, which this action reads` : '';
      accept(
        'warning',
        `'$globaldata.${read.name}'${by} has no value yet at ${formatSeconds(moment.seconds)}: it is only set ${when}`,
        {
          node,
          ...(!played.call && read.place),
          code: CODES.globaldata.code,
        }
      );
    }
  }

  /** `loadFromStorage("score")` when only `"scoer"` is saved. Another page can have saved it. */
  checkStorageKeys(program: Program, accept: ValidationAcceptor): void {
    if (!this.services.validation.Settings.types) return;
    const libraryCalls = scopeProviderOf(this.services)
      .getLibraryCalls(program)
      .map(({ call }) => call);
    const calls = [...AstUtils.streamAst(program).filter(isOperationCall), ...libraryCalls];
    const keysOf = (operation: string) =>
      calls
        .filter(call => getOperationCallName(call) === operation)
        .map(call => ({ call, key: constantString(call.args[0]) }));
    const saved = keysOf('saveToStorage').map(({ key }) => key);
    const loaded = keysOf('loadFromStorage');
    if (saved.includes(undefined)) return;
    const unread = saved.filter(
      (key): key is string => key !== undefined && !loaded.some(each => each.key === key)
    );
    for (const { call, key } of loaded) {
      if (key === undefined || saved.includes(key)) continue;
      if (AstUtils.findRootNode(call) !== program || hostMentions(program, mentionOf(key)))
        continue;
      const suggestions = findSimilar(key, unread);
      if (suggestions.length === 0) continue;
      const code = diagnosticCode('storage-key-not-saved');
      accept(
        'warning',
        `The program loads '${key}', and never saves it. Did you mean: ${suggestions.join(', ')}?`,
        { node: call, property: 'args', index: 0, code, data: { code, suggestions } }
      );
    }
  }
}
