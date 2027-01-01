/**
 * What nothing uses (spec 069 phase 1).
 *
 * Each rule only reports what is certain: a name can also be used in a text (`"$globaldata.theme"`,
 * the action that a controller starts), in the code of a host module, or by an operation that reads
 * the operation data itself. Then the rule is silent. A mark is never reported: the speaker view
 * lists them as places to go to, which can be all that it is for.
 */
import { AstUtils } from 'langium';
import { getOperationSignature, isBuiltInOperation } from '../compiler/operations/index.js';
import {
  type ActionDefinition,
  isActionDefinition,
  isActionImport,
  isEventTimeReference,
  isExtensionsImport,
  isHostOperation,
  isHostSetup,
  isLabeledEvent,
  isLibrary,
  isLibraryImport,
  isMarkDeclaration,
  isNamedImport,
  isOperationCall,
  isParameterReference,
  isProgram,
  isPropertyChainReference,
  isVariableDeclaration,
  type Parameter,
} from '../generated/ast.js';
import { isHtmlImport, isShaderImport } from '../utils/program-helpers.js';
import { namesIn, type Project, type ProjectFile } from './project.js';
import { removalFromList, removalOf, spanOf } from './removal.js';
import type { Analyzed, Found, Rule } from './rule.js';

const fileOf = ({ document, project }: Analyzed): ProjectFile =>
  project.files.get(document.uri.toString())!;

/** Where the name of a declaration is, or the whole of it */
function nameSpan(text: string, node: Parameters<typeof spanOf>[0], name: string) {
  const { offset, end } = spanOf(node);
  const at = new RegExp(`\\b${name}\\b`).exec(text.slice(offset, end))?.index;
  return at === undefined
    ? { offset, end }
    : { offset: offset + at, end: offset + at + name.length };
}

const unusedImport: Rule = {
  code: 'unused-import',
  severity: 'warning',
  find(analyzed) {
    const text = analyzed.document.textDocument.getText();
    const { calls, values, texts } = fileOf(analyzed).names;
    return analyzed.nodes.flatMap((node): Found[] => {
      if (isNamedImport(node)) {
        // Only these two are used by their name: a stylesheet or a video is there to be loaded
        if (!isHtmlImport(node) && !isShaderImport(node)) return [];
        if (!node.name || values.has(node.name)) return [];
        return [
          {
            message: `'${node.name}' is imported but never used`,
            at: nameSpan(text, node, node.name),
            remove: removalOf(text, node),
          },
        ];
      }
      if (!isActionImport(node) || !isLibraryImport(node.$container)) return [];
      const name = node.alias ?? node.action?.$refText;
      if (calls.has(name) || texts.has(name) || !node.action.ref) return [];
      return [
        {
          message: `'${name}' is imported but never used`,
          at: spanOf(node),
          remove: removalFromList(text, node, node.$container.actions, node.$container),
        },
      ];
    });
  },
};

/** Whether the file itself names one of its actions, or host code does */
const isCalled = (analyzed: Analyzed, { name }: ActionDefinition): boolean => {
  const file = fileOf(analyzed);
  return (
    file.names.calls.has(name) ||
    file.names.texts.has(name) ||
    analyzed.project.inHostCode(file, name)
  );
};

const actionFound = (analyzed: Analyzed, action: ActionDefinition, message: string): Found => {
  const text = analyzed.document.textDocument.getText();
  return { message, at: nameSpan(text, action, action.name), remove: removalOf(text, action) };
};

const unusedAction: Rule = {
  code: 'unused-action',
  severity: 'warning',
  find: analyzed =>
    analyzed.nodes
      .filter(isActionDefinition)
      .filter(action => action.name && (isProgram(analyzed.root) || action.visibility))
      .filter(action => !isCalled(analyzed, action))
      .map(action => actionFound(analyzed, action, `Nothing uses the action '${action.name}'`)),
};

/** The names of what the files of the project import from a library; undefined: nobody imports it */
function importedFrom(project: Project, library: ProjectFile): ReadonlySet<string> | undefined {
  const imports = [...project.files.values()].flatMap(file =>
    file.imports.filter(node => project.libraryOf(file, node) === library)
  );
  return imports.length === 0
    ? undefined
    : new Set(imports.flatMap(({ actions }) => actions.map(({ action }) => action?.$refText)));
}

/** A library that nobody here imports is meant for others: no word about its actions. */
const unusedLibraryAction: Rule = {
  code: 'unused-action',
  severity: 'hint',
  needsProject: true,
  find(analyzed) {
    if (!isLibrary(analyzed.root)) return [];
    const imported = importedFrom(analyzed.project, fileOf(analyzed));
    if (!imported) return [];
    return analyzed.root.actions
      .filter(action => action.name && !action.visibility && !imported.has(action.name))
      .filter(action => !isCalled(analyzed, action))
      .map(action =>
        actionFound(
          analyzed,
          action,
          `No program in this folder uses the action '${action.name}' of this library`
        )
      );
  },
};

const unusedConstant: Rule = {
  code: 'unused-constant',
  severity: 'warning',
  find(analyzed) {
    const text = analyzed.document.textDocument.getText();
    const file = fileOf(analyzed);
    return analyzed.nodes.filter(isVariableDeclaration).flatMap(node => {
      const { name } = node;
      if (!name || file.names.values.has(name) || file.names.properties.has(name)) return [];
      if (analyzed.project.inHostCode(file, name)) return [];
      return [
        {
          message: `Nothing uses the constant '${name}'`,
          at: nameSpan(text, node, name),
          remove: removalOf(text, node),
        },
      ];
    });
  },
};

/**
 * Whether the operations of an action can read the parameter without naming it: they get all
 * operation data, so also the property that an argument which is left out would have set.
 */
function isReadByOperation(analyzed: Analyzed, action: ActionDefinition, name: string): boolean {
  return AstUtils.streamAllContents(action)
    .filter(isOperationCall)
    .some(call => {
      const called = call.operationName?.$refText;
      if (call.operationName.ref) return false;
      // A library can call an operation that only the program declares: that one has no signature here
      const signature = getOperationSignature(called, call);
      const reads = [
        ...(signature?.dependencies ?? []),
        ...(signature?.parameters.slice(call.args.length) ?? []),
      ];
      return (
        reads.some(read => read.name === name) ||
        (!isBuiltInOperation(called) && analyzed.project.inHostCode(fileOf(analyzed), name))
      );
    });
}

const unusedParameter: Rule = {
  code: 'unused-parameter',
  severity: 'warning',
  find(analyzed) {
    const text = analyzed.document.textDocument.getText();
    // Not of an event action: who sends the event or the message decides what it has
    return analyzed.nodes.filter(isActionDefinition).flatMap(action => {
      if (action.parameters.length === 0) return [];
      const inside = AstUtils.streamAllContents(action).toArray();
      const references = new Set(
        inside.filter(isParameterReference).map(({ parameter }) => parameter?.$refText)
      );
      const properties = namesIn(
        inside.filter(node => !isPropertyChainReference(node) || node.scope === 'operationdata')
      ).properties;
      return action.parameters
        .filter(({ name }: Parameter) => name && !references.has(name) && !properties.has(name))
        .filter(({ name }) => !isReadByOperation(analyzed, action, name))
        .map(parameter => ({
          message: `The action '${action.name}' never uses its parameter '${parameter.name}'`,
          at: nameSpan(text, parameter, parameter.name),
        }));
    });
  },
};

const unusedEventLabel: Rule = {
  code: 'unused-event-label',
  severity: 'warning',
  find(analyzed) {
    const text = analyzed.document.textDocument.getText();
    const used = new Set(
      analyzed.nodes.filter(isEventTimeReference).map(({ event }) => event?.ref)
    );
    return analyzed.nodes.filter(isLabeledEvent).flatMap(node => {
      if (!node.name || isMarkDeclaration(node) || used.has(node)) return [];
      const { offset, end } = spanOf(node);
      const match = new RegExp(`\\s+as\\s+${node.name}\\b`).exec(text.slice(offset, end));
      if (!match) return [];
      const until = offset + match.index + match[0].length;
      return [
        {
          message: `No time refers to the label '${node.name}'`,
          at: { offset: until - node.name.length, end: until },
          remove: { offset: offset + match.index, end: until },
        },
      ];
    });
  },
};

const unusedHostDeclaration: Rule = {
  code: 'unused-host-declaration',
  severity: 'warning',
  find(analyzed) {
    const text = analyzed.document.textDocument.getText();
    const names = analyzed.project.reached(fileOf(analyzed)).map(file => file.names);
    return analyzed.nodes
      .filter(isExtensionsImport)
      .flatMap(({ declarations }) => declarations)
      .filter(node => !isHostSetup(node) && node.name)
      .filter(node =>
        names.every(
          ({ calls, texts }) =>
            !texts.has(node.name) && !(isHostOperation(node) && calls.has(node.name))
        )
      )
      .map(node => ({
        message: `The program declares '${node.name}' of its host module, but never uses it`,
        at: nameSpan(text, node, node.name),
        remove: removalOf(text, node),
      }));
  },
};

export const UNUSED_RULES: readonly Rule[] = [
  unusedImport,
  unusedAction,
  unusedLibraryAction,
  unusedConstant,
  unusedParameter,
  unusedEventLabel,
  unusedHostDeclaration,
];
