'use strict';
/**
 * How the evals start `claude` for a model that only answers (the judges, the simulated user): one
 * place for `run.ts` and for `elicitation-hook.cjs`, which runs as a plain script. Only `node:`
 * builtins.
 */
const fs = require('node:fs');
const path = require('node:path');

/** The prompt goes in on stdin; no MCP server and `--tools ""` (every built-in tool off). */
const noToolsArgs = ({ model, mcpConfig, isolation }) => [
  ...isolation.args,
  '-p',
  '--output-format',
  'json',
  '--model',
  model,
  '--strict-mcp-config',
  '--mcp-config',
  mcpConfig,
  '--tools',
  '',
];

/** The value of `name` in `env`, matching the key case-insensitively (`Path` on Windows). */
function envValue(env, name) {
  const key = Object.keys(env).find(k => k.toUpperCase() === name);
  return key === undefined ? undefined : env[key];
}

/** On win32: the first `<dir>\claude<ext>` over PATH × PATHEXT. */
function findOnPath(name, env) {
  const dirs = (envValue(env, 'PATH') ?? '')
    .split(';')
    .map(dir => dir.replace(/^"(.*)"$/, '$1'))
    .filter(dir => dir !== '');
  const exts = (envValue(env, 'PATHEXT') ?? '.COM;.EXE;.BAT;.CMD').split(';').filter(e => e !== '');
  for (const dir of dirs) {
    for (const ext of exts) {
      const candidate = path.win32.join(dir, name + ext);
      if (fs.existsSync(candidate)) return candidate;
    }
  }
  return undefined;
}

/** One argument quoted for `cmd.exe` and the C runtime's argv parser. */
const winQuote = arg => `"${arg.replace(/(\\*)"/g, '$1$1\\"').replace(/(\\+)$/, '$1$1')}"`;

/**
 * How to start `claude` with `args`: directly, except a `.cmd` / `.bat` shim on Windows, which only
 * starts through `cmd.exe` and so takes one quoted command line. A command line has no line breaks,
 * so there the prompt after `-p` is the `input`, for stdin.
 */
function claudeInvocation(args, env) {
  if (process.platform !== 'win32') return { command: 'claude', args, shell: false };
  const found = findOnPath('claude', env);
  if (found === undefined) return { command: 'claude', args, shell: false };
  if (!/\.(cmd|bat)$/i.test(found)) return { command: found, args, shell: false };
  const at = args.indexOf('-p') + 1;
  const hasPrompt = at > 0 && at < args.length && !args[at].startsWith('-');
  const rest = hasPrompt ? args.filter((_, i) => i !== at) : args;
  return {
    command: [winQuote(found), ...rest.map(winQuote)].join(' '),
    args: [],
    shell: true,
    ...(hasPrompt ? { input: args[at] } : {}),
  };
}

module.exports = { claudeInvocation, noToolsArgs };
