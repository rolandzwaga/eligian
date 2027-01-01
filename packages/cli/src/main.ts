#!/usr/bin/env node

/**
 * Eligian CLI - Command-line compiler for Eligian DSL
 *
 * Compiles .eligian files to Eligius JSON configuration.
 */

import * as fs from 'node:fs/promises';
import * as path from 'node:path';
import {
  FINDING_KINDS,
  getCompilerVersion,
  parseSelectorNotInLayout,
  programFileIn,
  STARTERS,
} from '@eligian/language';
import { createMessageRelay } from '@eligian/shared-utils/message-relay';
import chalk from 'chalk';
import { Command } from 'commander';
import { Cause, Effect, Exit, Option } from 'effect';
import { AGENT_CLIENTS, parseAgentClients, printConfig, runAgentsSetup } from './agents.js';
import { BundleCompileError, BundleError, createBundle } from './bundler/index.js';
import { DEFAULT_INLINE_THRESHOLD } from './bundler/types.js';
import { parseCheckFormat, parseKinds, parseMaxWarnings, runCheck } from './check/check-command.js';
import { CHECK_FORMATS } from './check/reporters.js';
import {
  eligianMapPath,
  parseInlineThreshold,
  templatesPath,
  validateOptionCombination,
} from './cli-options.js';
import {
  AssetError,
  CompilationError,
  type CompileWarning,
  compileFile,
  IOError,
  ParseError,
} from './compile-file.js';
import { type DevServer, startDevServer } from './dev/dev-server.js';
import { exitWhenWritten } from './exit.js';
import { FMT_FORMATS, runFmt } from './fmt.js';
import { runInit } from './init.js';
import { deriveDefaultOutputPath, isSamePath } from './output-path.js';
import { PROJECT_FORMATS, runProject } from './project.js';
import { parseSmokeFormat, runSmoke, SMOKE_FORMATS } from './smoke/smoke-command.js';
import type { TraceFilter } from './trace/trace.js';

/** The package version, injected by the CLI build (esbuild `define`) */
const version = getCompilerVersion().compiler;

/**
 * Exit codes
 */
const EXIT_COMPILE_ERROR = 1;
const EXIT_IO_ERROR = 3;

/** A repeatable option's accumulator: no commander default, so an absent option is undefined */
const collect = (value: string, previous: string[] = []): string[] => [...previous, value];

/** `--client <client>` (spec 058 plan E3): repeatable, not variadic, so `[dir]` stays positional */
const CLIENT_FLAGS = '--client <client>';
const CLIENT_HELP = `agent client: ${AGENT_CLIENTS.join(', ')} (repeatable; default claude)`;

/**
 * `smoke --scenario <file>` (spec 058 FR-034): the parsed scenario. A file that cannot be read,
 * is not JSON or breaks the scenario rules is a usage error: a message on stderr, exit 2.
 */
async function readScenarioFile(file: string) {
  const { parseScenario } = await import('./smoke/scenario.js');
  const refuse = (reason: string): never => {
    console.error(`Error: --scenario ${file}: ${reason}`);
    process.exit(2);
  };
  let text: string;
  try {
    text = await fs.readFile(file, 'utf-8');
  } catch (error) {
    return refuse(`cannot read the file (${error instanceof Error ? error.message : error})`);
  }
  let json: unknown;
  try {
    json = JSON.parse(text);
  } catch (error) {
    return refuse(`not JSON (${error instanceof Error ? error.message : error})`);
  }
  const parsed = parseScenario(json);
  return parsed.ok ? parsed.scenario : refuse(parsed.message);
}

/**
 * Spec 059 FR-053 to FR-055: one stderr line per program an unapproved `BRIEF.md` governs or the
 * record of known programs does not list. `process.stderr` directly (never `console.*`), so stdout,
 * `--format json|github|ndjson` and the exit code stay as they are; it reads and never writes.
 */
async function printBriefWarnings(
  programs: { readonly patterns: readonly string[] } | { readonly input: string }
): Promise<void> {
  const { cliBriefWarnings, cliBriefWarningsFor } = await import('./mcp/brief/gate.js');
  const cwd = process.cwd();
  const lines =
    'input' in programs
      ? await cliBriefWarnings([path.resolve(programs.input)], cwd)
      : await cliBriefWarningsFor(programs.patterns, cwd);
  for (const line of lines) process.stderr.write(`${line}\n`);
}

/** The whole of `stream` as UTF-8 text (`brief gate` reads its hook input from stdin). */
async function readAll(stream: NodeJS.ReadableStream): Promise<string> {
  stream.setEncoding('utf8');
  let text = '';
  for await (const chunk of stream) text += chunk;
  return text;
}

/**
 * CLI-specific options (extends library options)
 */
interface CLIOptions {
  output?: string;
  check: boolean;
  minify: boolean;
  optimize: boolean;
  verbose: boolean;
  quiet: boolean;
  bundle: boolean;
  inlineThreshold: number;
  sourcemap: boolean;
  force: boolean;
  /** Idea #14: also write `<out>.eligian-map.json` */
  eligianMap: boolean;
  /** Spec 067: also write the speaker view of a bundle */
  speaker: boolean;
}

/**
 * Format and print a list of formatted compiler errors (parse or compilation)
 * to the console, under the given header.
 */
function printFormattedErrors(
  header: string,
  formatted: Array<{ message: string; codeSnippet?: string; hint?: string }>
): void {
  console.error(chalk.red(`\n${header}\n`));

  for (const err of formatted) {
    console.error(err.message);

    if (err.codeSnippet) {
      console.error(`\n${err.codeSnippet}`);
    }

    if (err.hint) {
      console.error(`\n${chalk.yellow(`💡 ${err.hint}`)}`);
    }

    console.error(); // blank line
  }
}

/**
 * Print non-fatal diagnostics (warnings / info / hints) to stderr. They never
 * change the exit code; stderr keeps `-o -` JSON output on stdout clean.
 */
function printWarnings(warnings: ReadonlyArray<CompileWarning>): void {
  for (const w of warnings) {
    const label = w.severity === 'warning' ? 'Warning' : w.severity === 'info' ? 'Info' : 'Hint';
    console.error(chalk.yellow(`${label}: ${w.message}`));
    console.error(chalk.gray(`  at ${w.file}:${w.line}:${w.column}`));
  }
}

/**
 * Format and print asset errors to console
 */
function printAssetErrors(error: AssetError): void {
  console.error(chalk.red('\nAsset validation failed:\n'));

  for (const err of error.errors) {
    console.error(chalk.red(`✗ ${err.message}`));
    console.error(chalk.gray(`  File: ${err.filePath}`));
    console.error(chalk.gray(`  Path: ${err.absolutePath}`));
    console.error(
      chalk.gray(
        `  Location: ${err.sourceLocation.file}:${err.sourceLocation.line}:${err.sourceLocation.column}`
      )
    );

    if (err.hint) {
      console.error(chalk.yellow(`  💡 ${err.hint}`));
    }

    if (err.details) {
      console.error(chalk.gray(`  Details: ${err.details}`));
    }

    console.error(); // blank line
  }
}

/**
 * Print a compile-step error with its full details (line, snippet, hint) and
 * exit with the matching code. Shared by the compile and bundle commands so
 * bundle mode does not flatten errors to a single message line.
 */
function reportCompileError(error: unknown): never {
  if (error instanceof ParseError) {
    printFormattedErrors('Parse failed:', error.formatted);
    process.exit(EXIT_COMPILE_ERROR);
  }

  if (error instanceof AssetError) {
    printAssetErrors(error);
    process.exit(EXIT_COMPILE_ERROR);
  }

  if (error instanceof CompilationError) {
    printFormattedErrors('Compilation failed:', error.formatted);
    process.exit(EXIT_COMPILE_ERROR);
  }

  if (error instanceof IOError) {
    console.error(chalk.red(`I/O Error: ${error.message}`));
    process.exit(EXIT_IO_ERROR);
  }

  // Unknown error
  console.error(chalk.red('Unexpected error:'), error);
  process.exit(EXIT_IO_ERROR);
}

/**
 * CLI wrapper for compileFile - handles console output and process.exit()
 */
async function compileFileCLI(inputPath: string, options: CLIOptions): Promise<void> {
  if (options.verbose) {
    // Progress goes to stderr: stdout carries the JSON payload when output is '-'
    console.error(chalk.blue(`Compiling ${inputPath}...`));
  }

  try {
    const result = await compileFile(inputPath, {
      minify: options.minify,
      optimize: options.optimize,
    });

    if (!options.quiet) {
      printWarnings(result.warnings);
    }

    if (options.verbose) {
      if (result.assetCount > 0) {
        console.error(chalk.green(`✓ Validated ${result.assetCount} asset(s)`));
      }
    }

    // Check-only mode: don't write output
    if (options.check) {
      if (!options.quiet) {
        console.log(chalk.green(`✓ ${inputPath} is valid`));
      }
      return;
    }

    // Determine output path
    const outputPath = options.output || deriveDefaultOutputPath(inputPath, '.json');

    // Never overwrite the source file
    if (isSamePath(inputPath, outputPath)) {
      console.error(
        chalk.red(
          `Output path '${outputPath}' is the same as the input file; refusing to overwrite.`
        )
      );
      process.exit(EXIT_IO_ERROR);
    }

    const written = [
      outputPath,
      ...(options.eligianMap ? [eligianMapPath(outputPath)] : []),
      ...(result.templates ? [templatesPath(outputPath)] : []),
    ];
    const own = outputPath === '-' ? undefined : programFileIn(inputPath, written);
    if (own) {
      console.error(
        chalk.red(
          `The output would replace '${own}', a file that the program uses; refusing to overwrite. Choose another file with -o.`
        )
      );
      process.exit(EXIT_IO_ERROR);
    }

    // Write output file (or stdout if output is -)
    if (outputPath === '-') {
      console.log(result.json);
      const templateCount = result.templates ? Object.keys(result.templates).length : 0;
      if (templateCount > 0 && !options.quiet) {
        console.error(
          chalk.yellow(
            `${templateCount} shader template(s) not written: '-o -' has no file to write them next to; use -o <file> or --bundle`
          )
        );
      }
    } else {
      await fs.writeFile(outputPath, result.json, 'utf-8');

      if (!options.quiet) {
        console.log(chalk.green(`✓ Compiled ${inputPath} → ${outputPath}`));
      }

      if (options.eligianMap) {
        const mapPath = eligianMapPath(outputPath);
        await fs.writeFile(mapPath, JSON.stringify(result.map, null, 2), 'utf-8');
        if (!options.quiet) {
          console.log(chalk.green(`✓ Eligian map → ${mapPath}`));
        }
      }

      // Spec 060 D4: the shader templates go next to the config, never inside it
      if (result.templates) {
        const sidecar = templatesPath(outputPath);
        const text = options.minify
          ? JSON.stringify(result.templates)
          : JSON.stringify(result.templates, null, 2);
        await fs.writeFile(sidecar, text, 'utf-8');
        if (!options.quiet) {
          console.error(
            chalk.green(
              `✓ Shader templates → ${sidecar} (register them as the importer's templates)`
            )
          );
        }
      }
    }
  } catch (error) {
    reportCompileError(error);
  }
}

/**
 * Create a standalone bundle from CLI
 */
async function bundleCLI(inputPath: string, options: CLIOptions): Promise<void> {
  if (options.verbose) {
    console.error(chalk.gray(`Bundling ${inputPath}...`));
  }

  // Use runPromiseExit so we can inspect the Cause directly and distinguish a
  // typed BundleError failure from a defect/interruption. Cause.findErrorOption
  // recovers the typed error (BundleError and its subclasses like OutputExistsError).
  const exit = await Effect.runPromiseExit(
    createBundle(inputPath, {
      outputDir: options.output,
      minify: options.minify,
      inlineThreshold: options.inlineThreshold,
      sourcemap: options.sourcemap,
      force: options.force,
      optimize: options.optimize,
      speaker: options.speaker,
    })
  );

  if (Exit.isSuccess(exit)) {
    const result = exit.value;
    if (!options.quiet) {
      console.log(chalk.green(`✓ Bundle created: ${result.outputDir}`));
      console.log(chalk.gray(`  Files: ${result.stats.fileCount}`));
      console.log(chalk.gray(`  Size: ${(result.stats.totalSize / 1024).toFixed(1)} KB`));
      console.log(chalk.gray(`  Time: ${result.stats.bundleTime}ms`));
      if (options.speaker) {
        const notes = result.speaker.notes.length;
        const whose = notes === 1 ? 'Your note is' : `Your ${notes} notes are`;
        console.log(`Speaker view: ${path.join(result.outputDir, 'speaker.html')}`);
        if (notes > 0) {
          console.log(
            chalk.yellow(
              `${whose} in that file: who has its address can read them. Upload it only if you want that.`
            )
          );
        }
      }
    }
    return;
  }

  const failure = Cause.findErrorOption(exit.cause);
  if (Option.isSome(failure) && failure.value instanceof BundleCompileError) {
    reportCompileError(failure.value.compileError);
  }

  if (Option.isSome(failure) && failure.value instanceof BundleError) {
    console.error(chalk.red(`\nBundle failed: ${failure.value.message}`));
    process.exit(EXIT_COMPILE_ERROR);
  }

  // Defect or interruption (not a typed BundleError failure)
  console.error(chalk.red('Unexpected error:'), Cause.pretty(exit.cause));
  process.exit(EXIT_IO_ERROR);
}

/**
 * Main CLI program
 */
export default function main(): void {
  const program = new Command();

  program
    .name('eligian')
    .description('Eligian DSL compiler - compile .eligian files to Eligius JSON')
    .version(version)
    .addHelpText(
      'after',
      "\n`eligian <input>` is short for `eligian compile <input>`.\nRun 'eligian <command> --help' (compile, check, project, fmt, smoke, dev, render, look, a11y, init, mcp) for its options."
    );

  // Check command: every diagnostic of every matched file
  program
    .command('check')
    .description('report all errors and warnings in .eligian files (no output is written)')
    .argument('<patterns...>', 'files, directories or globs (e.g. "examples/**/*.eligian")')
    .option('--format <format>', `output format: ${CHECK_FORMATS.join(', ')}`, 'pretty')
    .option('--max-warnings <n>', 'fail when there are more than <n> warnings')
    .option('--warnings-as-errors', 'fail on any warning (same as --max-warnings 0)', false)
    .option('--no-lint', "skip Eligius' configuration lint of the compiled programs (eligius/lint)")
    .option('--no-review', 'skip the review pass')
    .option('--no-css', 'skip the check of the stylesheets')
    .option('--no-a11y', 'skip the accessibility check')
    .option('--no-unused', 'skip the search for what nothing uses')
    .option('--no-duplicates', 'skip the search for operations that are written more than once')
    .option('--no-structure', 'skip the search for actions in the wrong place')
    .option('--no-complexity', 'skip the search for actions that are too big')
    .option(
      '--only <kinds>',
      `report only errors and findings of these kinds: ${FINDING_KINDS.join(', ')}`
    )
    .option(
      '--selector-not-in-layout <mode>',
      'in a program that imports a layout, warn about selector ids (ids) or ids and classes (all) that are in the CSS but not in the layout HTML: off, ids, all',
      'ids'
    )
    .action(async (patterns: string[], cmdOptions: Record<string, unknown>) => {
      const format = parseCheckFormat(String(cmdOptions.format));
      if (!format) {
        console.error(
          `Error: --format must be one of ${CHECK_FORMATS.join(', ')} (got "${cmdOptions.format}")`
        );
        process.exit(2);
      }
      let maxWarnings: number | undefined;
      if (cmdOptions.maxWarnings !== undefined) {
        maxWarnings = parseMaxWarnings(String(cmdOptions.maxWarnings));
        if (maxWarnings === undefined) {
          console.error(
            `Error: --max-warnings must be a non-negative whole number (got "${cmdOptions.maxWarnings}")`
          );
          process.exit(2);
        }
      }

      const selectorNotInLayout = parseSelectorNotInLayout(cmdOptions.selectorNotInLayout);
      if (!selectorNotInLayout) {
        console.error(
          `Error: --selector-not-in-layout must be one of off, ids, all (got "${cmdOptions.selectorNotInLayout}")`
        );
        process.exit(2);
      }
      const only = cmdOptions.only === undefined ? undefined : parseKinds(String(cmdOptions.only));
      if (only === null) {
        console.error(
          `Error: --only must be a list of ${FINDING_KINDS.join(', ')} (got "${cmdOptions.only}")`
        );
        process.exit(2);
      }
      await printBriefWarnings({ patterns });
      const outcome = await runCheck(patterns, {
        selectorNotInLayout,
        format,
        maxWarnings,
        warningsAsErrors: cmdOptions.warningsAsErrors === true,
        lint: cmdOptions.lint !== false,
        review: cmdOptions.review !== false,
        css: cmdOptions.css !== false,
        a11y: cmdOptions.a11y !== false,
        kinds: FINDING_KINDS.filter(kind => cmdOptions[kind] !== false),
        only,
        cwd: process.cwd(),
        version,
      });
      if (outcome.output) console.log(outcome.output);
      if (outcome.error) console.error(chalk.red(outcome.error));
      await exitWhenWritten(outcome.exitCode);
    });

  // Dev command (idea #23): the presentation in the browser, rebuilt on change
  program
    .command('dev')
    .description(
      'serve a presentation in the browser and rebuild it when its files change (keeps the playhead); /speaker has your notes and controls it'
    )
    .argument('<inputs...>', 'input .eligian file, or several that send each other messages')
    .option('-p, --port <port>', 'port (the next free one is used when it is taken)', '5180')
    .option('--open', 'open it in the default browser', false)
    .action(async (inputs: string[], cmdOptions: Record<string, unknown>) => {
      const port = Number(cmdOptions.port);
      if (!Number.isInteger(port) || port < 0 || port > 65535) {
        console.error(`Error: --port must be a port number (got "${cmdOptions.port}")`);
        process.exit(2);
      }
      const time = () => new Date().toTimeString().slice(0, 8);
      const relay = createMessageRelay();
      const servers: DevServer[] = [];
      for (const input of inputs) {
        await printBriefWarnings({ input });
        const of = inputs.length > 1 ? `${path.basename(input)}: ` : '';
        const server = await startDevServer(input, {
          port,
          open: cmdOptions.open === true,
          log: line => console.log(chalk.gray(`[${time()}] `) + of + line),
          relay,
        });
        servers.push(server);
        console.log(
          `${chalk.green('eligian dev')} ${input} → ${chalk.cyan(server.url)} (Ctrl+C to stop)`
        );
        if (server.hasNotes) console.log(`  your notes: ${chalk.cyan(`${server.url}speaker`)}`);
      }
      const stop = () =>
        void Promise.all(servers.map(server => server.close())).then(() => process.exit(0));
      process.on('SIGINT', stop);
      process.on('SIGTERM', stop);
    });

  // Present command (spec 067, phase 5): the bundles of a talk, for phones on the same network
  program
    .command('present')
    .description(
      'give a presentation from its bundle, and let phones on the same network join in with another one'
    )
    .argument('<bundle>', 'the bundle for the big screen, made with --bundle')
    .option(
      '--audience <bundle>',
      'the bundle for the phones in the room; they join with a QR code'
    )
    .option('--speaker', 'your notes and controls on your own phone (a bundle made with --speaker)')
    .option('-p, --port <port>', 'port (the next free one is used when it is taken)', '5190')
    .option('--host <address>', 'the address of this computer on the network')
    .action(async (input: string, cmdOptions: Record<string, unknown>) => {
      const { PresentError } = await import('./present/bundle.js');
      const { runPresent } = await import('./present/present-command.js');
      await runPresent(input, cmdOptions).catch(error => {
        if (!(error instanceof PresentError)) throw error;
        console.error(`Error: ${error.message}`);
        process.exit(1);
      });
    });

  // Render command (spec 063): the presentation as a video file
  program
    .command('render')
    .description('make a video (MP4) of a presentation, with the installed Chrome or Edge')
    .argument('<input>', 'input .eligian file')
    .option('-o, --output <file>', 'the video (default: <input>.mp4)')
    .option('--size <width>x<height>', 'size of the page and of the video, in pixels', '1920x1080')
    .option('--fps <n>', 'frames per second, 1 to 120', '30')
    .option('--from <seconds>', 'where in the timeline the video starts (default: 0)')
    .option('--to <seconds>', 'where in the timeline it ends (default: the end)')
    .option('--timeline <name>', 'the timeline to render (default: the first)')
    .option('--route <name>', 'start at this route, on its timeline')
    .option('--language <code>', 'one of the languages of the program, such as fr-FR or fr')
    .option('--no-sound', 'leave the sound out')
    .option('--hide <selector>', 'also hide these elements')
    .option('--keep-controls', 'leave the play button and the progress bar in the picture', false)
    .option(
      '--browser <path>',
      'the Chromium browser to use (default: the installed Chrome or Edge)'
    )
    .option('--force', 'replace an existing video', false)
    .option('-q, --quiet', 'no progress', false)
    .action(async (input: string, cmdOptions: Record<string, unknown>) => {
      const { runRender } = await import('./render/render-command.js');
      await printBriefWarnings({ input });
      await exitWhenWritten(await runRender(input, cmdOptions));
    });

  // Look command: pictures of the presentation at positions of a timeline
  program
    .command('look')
    .description('make pictures of a presentation at positions of a timeline, with Chrome or Edge')
    .argument('<input>', 'input .eligian file')
    .option('--at <seconds>', 'the positions, such as 0,2.5,8 (default: where its events start)')
    .option('-o, --output <directory>', 'where the pictures go', '.')
    .option('--size <width>x<height>', 'size of the page, in pixels', '1280x720')
    .option('--timeline <name>', 'the timeline to look at (default: the first)')
    .option('--route <name>', 'look at this route')
    .option('--language <code>', 'one of the languages of the program, such as fr-FR or fr')
    .option('--type <type>', 'png or jpeg', 'png')
    .option('--format <format>', 'pretty, or json for a script', 'pretty')
    .option(
      '--browser <path>',
      'the Chromium browser to use (default: the installed Chrome or Edge)'
    )
    .action(async (input: string, cmdOptions: Record<string, unknown>) => {
      const { runLook } = await import('./render/look-command.js');
      await printBriefWarnings({ input });
      await exitWhenWritten(await runLook(input, cmdOptions));
    });

  // A11y command: the accessibility of the page itself, at a position of every beat
  program
    .command('a11y')
    .description(
      'check the accessibility of presentations on the page, with Chrome or Edge: WCAG 2.2 AA (axe-core), the Tab key and reduced motion'
    )
    .argument('<patterns...>', 'files, directories or globs (e.g. "examples/**/*.eligian")')
    .option('--timeline <name>', 'check only this timeline (repeatable)', collect)
    .option('--size <width>x<height>', 'size of the page, in pixels', '1280x720')
    .option('--language <code>', 'one of the languages of the program, such as fr-FR or fr')
    .option('--format <format>', 'pretty, github, or json for a script', 'pretty')
    .option(
      '--browser <path>',
      'the Chromium browser to use (default: the installed Chrome or Edge)'
    )
    .action(async (patterns: string[], cmdOptions: Record<string, unknown>) => {
      const { runA11y } = await import('./render/a11y-command.js');
      await printBriefWarnings({ patterns });
      await exitWhenWritten(await runA11y(patterns, cmdOptions));
    });

  // Smoke command (idea #21): play every timeline headlessly
  program
    .command('smoke')
    .description(
      'play every timeline of .eligian programs headlessly (jsdom) and report runtime failures'
    )
    .argument('<patterns...>', 'files, directories or globs (e.g. "examples/**/*.eligian")')
    .option(
      '--format <format>',
      `output format: ${SMOKE_FORMATS.join(', ')} (ndjson: one JSON object per line, as the run goes)`,
      'pretty'
    )
    .option('--strict', 'also fail on selectElement selectors that match no element', false)
    // Repeatable, not variadic: `<name...>` would swallow the patterns after it
    .option('--timeline <name>', 'play only this timeline (repeatable)', collect)
    .option('--step-timeout-ms <n>', 'longest a single engine step may take (default 10000)')
    .option(
      '--scenario <file>',
      'after the walk, replay this scenario ({ "steps": [...], "assertions"?: [...] } JSON) on a fresh engine; one program file only'
    )
    .option(
      '--determinism',
      'also compare the DOM at every boundary reached by linear play, a straight seek and a seek back from the end, and at every route reached by a jump on a fresh page (position-nondeterministic)',
      false
    )
    .option(
      '--trace <filter>',
      'with --format ndjson: also record the operations of the scenario, or of the walk without one ({"failed": true}, {"element": "#title"}, {"timeline": "Hub", "from": 2, "to": 5} JSON; {} is all); one program file only'
    )
    .action(async (patterns: string[], cmdOptions: Record<string, unknown>) => {
      const format = parseSmokeFormat(String(cmdOptions.format));
      if (!format) {
        console.error(
          `Error: --format must be one of ${SMOKE_FORMATS.join(', ')} (got "${cmdOptions.format}")`
        );
        process.exit(2);
      }
      const scenario =
        cmdOptions.scenario === undefined
          ? undefined
          : await readScenarioFile(String(cmdOptions.scenario));
      let stepTimeoutMs: number | undefined;
      if (cmdOptions.stepTimeoutMs !== undefined) {
        stepTimeoutMs = Number(cmdOptions.stepTimeoutMs);
        if (!Number.isInteger(stepTimeoutMs) || stepTimeoutMs <= 0) {
          console.error(
            `Error: --step-timeout-ms must be a positive integer (got "${cmdOptions.stepTimeoutMs}")`
          );
          process.exit(2);
        }
      }
      let trace: TraceFilter | undefined;
      if (cmdOptions.trace !== undefined) {
        const { parseTraceFilter } = await import('./trace/trace.js');
        const parsed = parseTraceFilter(String(cmdOptions.trace));
        if ('message' in parsed) {
          console.error(`Error: --trace: ${parsed.message}`);
          process.exit(2);
        }
        trace = parsed;
      }
      await printBriefWarnings({ patterns });
      // ndjson (spec 058 P14): stdout carries only the lines; any other output goes to stderr
      const out =
        format === 'ndjson'
          ? (await import('./mcp/stdio.js')).redirectConsoleToStderr()
          : undefined;
      // A timer of a host module can still throw when its file is done: reported, or too late to be
      process.on('uncaughtException', () => {});
      const outcome = await runSmoke(patterns, {
        format,
        strict: cmdOptions.strict === true,
        cwd: process.cwd(),
        timelines: cmdOptions.timeline as string[] | undefined,
        stepTimeoutMs,
        scenario,
        determinism: cmdOptions.determinism === true,
        trace,
        ...(out ? { writeLine: (line: string) => void out.write(`${line}\n`) } : {}),
      });
      if (outcome.exitCode === 2) console.error(chalk.red(outcome.output));
      else if (!out) console.log(outcome.output);
      // The lines went to the real stdout, which console and process.stdout no longer reach
      await out?.flush();
      await exitWhenWritten(outcome.exitCode);
    });

  // Init command (idea #12): write a starter project
  program
    .command('init')
    .description('create a starter presentation project')
    .argument('[dir]', 'directory to create it in (created if missing)', '.')
    .option(
      '-t, --template <name>',
      `starter: ${STARTERS.map(s => `${s.name} (${s.description})`).join('; ')}`,
      'blank'
    )
    .option('--title <title>', 'presentation title (default: from the directory name)')
    .option('--force', 'overwrite existing files', false)
    .option(CLIENT_FLAGS, CLIENT_HELP, collect)
    .option('--no-agents', 'write no agent files (.mcp.json, AGENTS.md, ...)')
    .action(async (dir: string, cmdOptions: Record<string, unknown>) => {
      const parsed = parseAgentClients(cmdOptions.client as string[] | undefined);
      if ('error' in parsed) {
        console.error(chalk.red(parsed.error));
        process.exit(2);
      }
      const outcome = await runInit(dir, {
        template: String(cmdOptions.template),
        title: cmdOptions.title as string | undefined,
        force: cmdOptions.force === true,
        cwd: process.cwd(),
        agents: cmdOptions.agents === false ? [] : parsed.clients,
        // FR-060: the one record write of the CLI
        firstRecord: true,
      });
      if (outcome.exitCode === 0) console.log(outcome.output);
      else console.error(chalk.red(outcome.output));
      await exitWhenWritten(outcome.exitCode);
    });

  // Agents command (spec 058 FR-062): the MCP server entry and agent instructions of a project
  program
    .command('agents')
    .description('set up coding agents for an Eligian project')
    .command('setup')
    .description('write or merge the eligian MCP server entry and the AGENTS.md block per client')
    .argument('[dir]', 'project directory', '.')
    .option(CLIENT_FLAGS, CLIENT_HELP, collect)
    .action(async (dir: string, cmdOptions: Record<string, unknown>) => {
      const outcome = await runAgentsSetup(dir, cmdOptions.client as string[] | undefined, {
        cwd: process.cwd(),
      });
      if (outcome.exitCode === 2) console.error(chalk.red(outcome.output));
      else console.log(outcome.output);
      await exitWhenWritten(outcome.exitCode);
    });

  // Brief command (spec 059 FR-013): the plugin hook's check; nothing on stdout, exit 2 blocks
  program
    .command('brief')
    .description('the brief interview (spec 059)')
    .command('gate')
    .description(
      "the Claude Code plugin hook's check: reads the PreToolUse input on stdin; exit 2 blocks the write"
    )
    .action(async () => {
      const { runBriefGate } = await import('./mcp/brief/hook-gate.js');
      const stdin = await readAll(process.stdin);
      const { exitCode, stderr } = await runBriefGate(stdin);
      if (stderr === '') process.exit(exitCode);
      else process.stderr.write(stderr, () => process.exit(exitCode));
    });

  // Format command (idea #15): the editor's Format Document rules
  program
    .command('fmt')
    .description(
      'format .eligian files (whitespace only); --check lists unformatted files with a diff'
    )
    .argument('<patterns...>', 'files, directories or globs (e.g. "examples/**/*.eligian")')
    .option(
      '--check',
      'report files that are not formatted (the default); exit code 1 if any',
      false
    )
    .option('--write', 'rewrite the files that are not formatted', false)
    .option('--format <format>', `output format: ${FMT_FORMATS.join(', ')}`, 'text')
    .action(async (patterns: string[], cmdOptions: Record<string, unknown>) => {
      if (cmdOptions.check === true && cmdOptions.write === true) {
        console.error('Error: --check and --write cannot be combined');
        process.exit(2);
      }
      if (!(FMT_FORMATS as readonly string[]).includes(String(cmdOptions.format))) {
        console.error(
          `Error: --format must be one of ${FMT_FORMATS.join(', ')} (got "${cmdOptions.format}")`
        );
        process.exit(2);
      }
      await printBriefWarnings({ patterns });
      const outcome = await runFmt(patterns, {
        write: cmdOptions.write === true,
        cwd: process.cwd(),
        github: cmdOptions.format === 'github',
      });
      if (outcome.output) console.log(outcome.output);
      await exitWhenWritten(outcome.exitCode);
    });

  // Project command (spec 069): how the files hang together, and what a change touches
  program
    .command('project')
    .description(
      'show which program uses which library, action and file, and the biggest actions and timelines'
    )
    .argument('[folder]', 'the folder of the project', '.')
    .option(
      '--touches <name>',
      'show what a change of an action or a file reaches: programs, timelines and events'
    )
    .option('--format <format>', `output format: ${PROJECT_FORMATS.join(', ')}`, 'pretty')
    .action(async (folder: string, cmdOptions: Record<string, unknown>) => {
      const format = PROJECT_FORMATS.find(each => each === cmdOptions.format);
      if (!format) {
        console.error(
          `Error: --format must be one of ${PROJECT_FORMATS.join(', ')} (got "${cmdOptions.format}")`
        );
        process.exit(2);
      }
      const touches = cmdOptions.touches === undefined ? undefined : String(cmdOptions.touches);
      const outcome = await runProject(folder, { format, touches, cwd: process.cwd() });
      if (outcome.output) console.log(outcome.output);
      if (outcome.error) console.error(chalk.red(outcome.error));
      await exitWhenWritten(outcome.exitCode);
    });

  // MCP command: the Model Context Protocol server over stdio (effect/ai loads only here)
  program
    .command('mcp')
    .description('start the Model Context Protocol server for coding agents (stdio)')
    .option(
      '--print-config <client>',
      `print the server entry for ${AGENT_CLIENTS.join(', ')} and exit (starts no server)`
    )
    .action(async (cmdOptions: Record<string, unknown>) => {
      if (cmdOptions.printConfig !== undefined) {
        const parsed = parseAgentClients([String(cmdOptions.printConfig)]);
        if ('error' in parsed) {
          console.error(chalk.red(parsed.error));
          process.exit(2);
        }
        // stdout is the config alone (FR-063): return before the server module loads
        console.log(printConfig(parsed.clients[0], process.cwd()));
        return;
      }
      const { runServer } = await import('./mcp/server.js');
      await runServer({ cwd: process.cwd() });
    });

  // Compile command (the default: `eligian <input>` is `eligian compile <input>`)
  program
    .command('compile', { isDefault: true })
    .description('compile an .eligian file to Eligius JSON, or bundle it with --bundle')
    .argument('<input>', 'input .eligian file')
    .option('-o, --output <file>', 'output file (default: <input>.json, use "-" for stdout)')
    .option('--check', 'syntax check only (do not generate output)', false)
    .option(
      '--minify',
      'minify JSON output (no whitespace); with --bundle, minify the bundle JS and CSS',
      false
    )
    .option('--no-optimize', 'disable optimization passes')
    .option('-v, --verbose', 'verbose logging', false)
    .option('-q, --quiet', 'suppress success messages', false)
    .option('--bundle', 'create standalone bundle instead of JSON', false)
    .option(
      '--inline-threshold <bytes>',
      'image inlining threshold in bytes',
      String(DEFAULT_INLINE_THRESHOLD)
    )
    .option('--sourcemap', 'generate source maps in bundle', false)
    .option(
      '--eligian-map',
      'also write <output>.eligian-map.json: compiled actions and operations → .eligian source locations',
      false
    )
    .option(
      '--speaker',
      'with --bundle, also write speaker.html: your notes, the time and the controls of the presentation',
      false
    )
    .option('--force', 'overwrite existing output directory', false)
    .action(async (input: string, cmdOptions: Record<string, unknown>) => {
      const inlineThreshold = parseInlineThreshold(String(cmdOptions.inlineThreshold));
      if (inlineThreshold === undefined) {
        console.error(
          `Error: --inline-threshold must be a non-negative whole number of bytes (got "${cmdOptions.inlineThreshold}")`
        );
        process.exit(1);
      }

      const options: CLIOptions = {
        output: cmdOptions.output as string | undefined,
        check: cmdOptions.check as boolean,
        minify: cmdOptions.minify as boolean,
        optimize: cmdOptions.optimize !== false, // --no-optimize sets this to false
        verbose: cmdOptions.verbose as boolean,
        quiet: cmdOptions.quiet as boolean,
        bundle: cmdOptions.bundle as boolean,
        inlineThreshold,
        sourcemap: cmdOptions.sourcemap as boolean,
        force: cmdOptions.force as boolean,
        eligianMap: cmdOptions.eligianMap === true,
        speaker: cmdOptions.speaker === true,
      };

      const combinationError = validateOptionCombination(options);
      if (combinationError) {
        console.error(`Error: ${combinationError}`);
        process.exit(1);
      }

      await printBriefWarnings({ input });
      if (options.bundle) {
        await bundleCLI(input, options);
      } else {
        await compileFileCLI(input, options);
      }
    });

  // Parse arguments. The '<input>' argument is required, so Commander prints
  // its usage error and exits during parse() when no input is supplied — no
  // manual "show help if no arguments" fallback is needed (it was unreachable).
  program.parse(process.argv);
}
