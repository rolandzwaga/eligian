/** What a rule of the analysis (spec 069) gets and gives. */
import type { AstNode, LangiumDocument } from 'langium';
import type { CheckSeverity } from '../compiler/pipeline/check.js';
import type { Library, Program } from '../generated/ast.js';
import type { AnalysisCode } from './codes.js';
import type { Project } from './project.js';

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
