/** What a rule of the analysis (spec 069) gets and gives. */
import type { AstNode, LangiumDocument } from 'langium';
import type { CheckSeverity } from '../compiler/pipeline/check.js';
import type { Library, Program } from '../generated/ast.js';
import type { AnalysisCode } from './codes.js';
import type { Project, ProjectFile } from './project.js';

/** A part of a text, from its start */
export interface Span {
  readonly offset: number;
  readonly end: number;
}

export interface Found {
  readonly message: string;
  /** In the file that is analyzed, or in `file` with its text */
  readonly at: Span;
  readonly file?: { readonly path: string; readonly text: string };
  /** What to take out to solve it; absent when that needs more than one edit */
  readonly remove?: Span;
  /** What has to be there instead */
  readonly replace?: string;
}

/** One file that is analyzed, and the project it is in */
export interface Analyzed {
  readonly document: LangiumDocument;
  readonly root: Program | Library;
  readonly nodes: readonly AstNode[];
  readonly project: Project;
}

export interface Rule {
  readonly code: AnalysisCode;
  readonly severity: CheckSeverity;
  /** Only certain when the whole project is known, and not one file of it */
  readonly needsProject?: boolean;
  readonly find: (analyzed: Analyzed) => readonly Found[];
}

/** What a rule for the whole project gets */
export interface AnalyzedProject {
  readonly project: Project;
  /** The files to report about, in the order of their paths, and then the others */
  readonly files: readonly ProjectFile[];
  /** Directories of which every file belongs to the project */
  readonly folders: readonly string[];
}

/** One that compares files with each other. Of a file with an error nothing is in `files`. */
export interface ProjectRule {
  readonly code: AnalysisCode;
  readonly severity: CheckSeverity;
  readonly needsProject?: boolean;
  /** Each in a document, or in a `file` that is not Eligian */
  readonly findIn: (
    analyzed: AnalyzedProject
  ) => readonly (Found & { readonly document?: LangiumDocument })[];
}
