/**
 * CompilationService.ts - Wrapper for Eligian compiler
 *
 * Purpose: Provides a simplified interface for compiling .eligian files
 * within the VS Code extension context. Handles file reading, compilation,
 * and error conversion to VS Code-friendly format.
 *
 * Constitution Principle I: Simplicity & Documentation
 * Constitution Principle VI: Functional Programming (pure compilation wrapper)
 */

import {
  type CompileDiagnostic,
  type CompilerError,
  compileDiagnostic,
  compileWithMap,
  type EligianMap,
  type HostModule,
  type IEngineConfiguration,
} from '@eligian/language';
import { Effect } from 'effect';
import * as vscode from 'vscode';

/**
 * Represents a single compilation error.
 */
export interface CompilationError
  extends Partial<Omit<CompileDiagnostic, 'message' | 'hint' | 'code'>> {
  /** The text and the hint. The place is apart: an error can be in an imported library. */
  message: string;
  code?: string;
  severity: 'error' | 'warning';
}

/**
 * Result of compiling an .eligian file.
 */
interface CompilationResult {
  success: boolean;
  config: IEngineConfiguration | null;
  /** Idea #14: compiled JSON → source locations (runtime errors, live playhead) */
  map?: EligianMap;
  /** Idea #24: the extensions module (path as written) and its declared names */
  host?: HostModule;
  /** Spec 060 FR-014: the shader templates of the compile */
  templates?: Readonly<Record<string, string>>;
  errors: CompilationError[];
  timestamp: number;
}

/**
 * Service for compiling .eligian files.
 *
 * Responsibilities:
 * - Read file content from disk
 * - Invoke Eligian compiler
 * - Convert compiler errors to VS Code-friendly format
 * - Provide timeout protection for long compilations
 *
 * @example
 * const service = new CompilationService();
 * const result = await service.compile(documentUri);
 * if (result.success) {
 *   console.log('Config:', result.config);
 * } else {
 *   console.error('Errors:', result.errors);
 * }
 */
export class CompilationService {
  /**
   * Compile an .eligian file.
   *
   * @param documentUri - URI of the .eligian file to compile
   * @param timeout - Compilation timeout in milliseconds (default: 5000)
   * @returns Compilation result with config or errors
   */
  public async compile(documentUri: vscode.Uri, timeout = 5000): Promise<CompilationResult> {
    const timestamp = Date.now();

    try {
      // Read file content
      const fileContent = await this.readFile(documentUri);

      // Compile with timeout protection (pass URI for asset resolution)
      const compilationPromise = this.compileSource(fileContent, documentUri);
      const timer = this.createTimeout(timeout);

      const result = await Promise.race([compilationPromise, timer.promise]).finally(timer.cancel);

      if ('timeout' in result) {
        return {
          success: false,
          config: null,
          errors: [
            {
              message: `Compilation timed out after ${timeout}ms`,
              severity: 'error',
              code: 'TIMEOUT',
            },
          ],
          timestamp,
        };
      }

      return {
        ...result,
        timestamp,
      };
    } catch (error) {
      // Handle unexpected errors
      return {
        success: false,
        config: null,
        errors: [
          {
            message: error instanceof Error ? error.message : String(error),
            severity: 'error',
            code: 'UNEXPECTED_ERROR',
          },
        ],
        timestamp,
      };
    }
  }

  /**
   * Read file content from disk.
   */
  private async readFile(uri: vscode.Uri): Promise<string> {
    const bytes = await vscode.workspace.fs.readFile(uri);
    return new TextDecoder('utf-8').decode(bytes);
  }

  /**
   * Compile source text to Eligius configuration.
   */
  private async compileSource(
    source: string,
    documentUri: vscode.Uri
  ): Promise<Omit<CompilationResult, 'timestamp'>> {
    try {
      // Use the Eligian compiler with sourceUri for asset resolution (Feature 010)
      const { config, map, host, templates } = await Effect.runPromise(
        compileWithMap(source, {
          sourceUri: documentUri.fsPath,
        })
      );

      return {
        success: true,
        config,
        map,
        ...(host ? { host } : {}),
        ...(templates ? { templates } : {}),
        errors: [],
      };
    } catch (error) {
      // Convert compiler errors to our format
      const errors = this.convertCompilerError(error, documentUri.fsPath);

      return {
        success: false,
        config: null,
        errors,
      };
    }
  }

  /**
   * Convert compiler error to CompilationError format.
   */
  private convertCompilerError(error: unknown, program: string): CompilationError[] {
    // Handle Effect-style errors (from compiler)
    if (error && typeof error === 'object' && '_tag' in error) {
      const { hint, message, ...place } = compileDiagnostic(error as CompilerError, program);
      return [
        {
          ...place,
          message: hint === undefined ? message : `${message}\nHint: ${hint}`,
          severity: 'error',
        },
      ];
    }

    // Handle generic errors
    return [
      {
        message: error instanceof Error ? error.message : String(error),
        severity: 'error',
        code: 'UNKNOWN_ERROR',
      },
    ];
  }

  /**
   * Create a cancellable timeout promise (cancel once the race settled, so a
   * finished compile does not leave its timer pending).
   */
  private createTimeout(ms: number): { promise: Promise<{ timeout: true }>; cancel: () => void } {
    let handle: ReturnType<typeof setTimeout> | undefined;
    const promise = new Promise<{ timeout: true }>(resolve => {
      handle = setTimeout(() => resolve({ timeout: true }), ms);
    });
    return { promise, cancel: () => clearTimeout(handle) };
  }
}
