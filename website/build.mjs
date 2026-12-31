// Builds the website into website/dist/site: the landing page (website/index.eligian) and the
// tour (examples/eligian-tour) under /tour/. Both are bundled by the Eligian CLI; this script
// writes the cues into the landing page and adds what the bundler does not: the head for
// search engines and link previews, the sitemap and the redirect of the tour's old deep links.
// The page under /specs/ is LANGUAGE_SPEC.md (specs.mjs), the one under /devtools/ is the README of
// packages/devtools (devtools.mjs), and the pages under /examples/ run the
// programs of the examples folder (examples.mjs). The playground under /play/ is packages/playground,
// which can open the examples too (play.mjs).
//
//   pnpm -C packages/cli build      (once: the CLI must be built)
//   pnpm -C packages/playground build      (once as well)
//   node website/build.mjs [--serve [--lan]]   (--lan: also for a phone on your network)
//   node website/build.mjs --no-video          (faster: the player on the page of Play stays empty)
//
// For the preview of the VS Code extension, open website/dist/src/index.eligian after a build:
// website/index.eligian is the source, without the cues in the page.
import { execFile, execFileSync, spawn, spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { appendFileSync, cpSync, mkdirSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { createServer } from 'node:http';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { promisify } from 'node:util';
import { devtoolsCss, devtoolsPage } from './devtools.mjs';
import { EXAMPLES, examplePages, VIDEO } from './examples.mjs';
import { classFrom, escapeHtml, highlight, rulesOf } from './highlight.mjs';
import { mainNav } from './header.mjs';
import { playgroundProjects } from './play.mjs';
import { specsPage } from './specs.mjs';

const here = path.dirname(fileURLToPath(import.meta.url));
const root = path.dirname(here);
const source = path.join(here, 'dist', 'src');
const site = path.join(here, 'dist', 'site');
const read = (...parts) => readFileSync(path.join(...parts), 'utf8').replaceAll('\r\n', '\n');

const URL_BASE = 'https://eligian.dev/';

// ---- The languages ----------------------------------------------------------

// All languages are one page: the engine switches the labels (index.eligian). The page itself is
// written in the first language, for search engines and for visitors without scripts.
const locales = JSON.parse(read(here, 'locales.json'));
const languages = Object.keys(locales).map(code => ({ code, lang: code.slice(0, 2) }));
const english = locales[languages[0].code];
const TITLE = english.page.title;
const DESCRIPTION = english.page.description;
const keysOf = (texts, path = '') =>
  Object.entries(texts).flatMap(([key, text]) =>
    typeof text === 'string' ? [path + key] : keysOf(text, `${path}${key}.`)
  );
const textOf = key => key.split('.').reduce((texts, part) => texts?.[part], english);
const usedKeys = new Set();
/** Puts the English text in the place of every {{key}} */
const fill = html =>
  html.replace(/\{\{([\w.]+)\}\}/g, (_, key) => {
    if (typeof textOf(key) !== 'string') throw new Error(`locales.json has no "${key}"`);
    usedKeys.add(key);
    return escapeHtml(textOf(key));
  });
const addressOf = ({ lang }, page = URL_BASE) => (lang === languages[0].lang ? page : `${page}?lang=${lang}`);

/** Replaces exactly one occurrence, so a changed template fails the build */
function replaceOnce(text, find, replacement) {
  if (text.split(find).length !== 2) throw new Error(`Expected "${find}" exactly once`);
  return text.replace(find, () => replacement);
}

// ---- The cues of index.eligian ---------------------------------------------

const program = read(here, 'index.eligian');
for (const { code } of languages) {
  const [own, all] = [keysOf(locales[code]), keysOf(english)];
  const odd = [...own.filter(key => !all.includes(key)), ...all.filter(key => !own.includes(key))];
  if (odd.length) throw new Error(`${code} differs from ${languages[0].code}: ${odd.join(', ')}`);
}
const region = name => {
  const match = program.match(new RegExp(`// @${name}\\n([\\s\\S]*?)\\n\\s*// @end`));
  if (!match) throw new Error(`index.eligian has no @${name} region`);
  return match[1];
};
const duration = Number(program.match(/duration (\d+)s \{/)?.[1]);
const cuesOf = name =>
  region(name)
    .split('\n')
    .map(line => {
      const match = line.match(/^\s*(at ([\d.]+?)s\.\.([\d.]+)s (\w+)\("(\w+)"\))$/);
      if (!match) throw new Error(`Not a cue: ${line}`);
      const [, code, from, to, who, what] = match;
      return { code, from: Number(from), to: Number(to), who, what, id: `${who}-${what}` };
    });
const cues = cuesOf('script');
const acts = cuesOf('acts');
const vscode = cuesOf('vscode');
const agent = cuesOf('agent');
const shell = cuesOf('shell');

// Act three's change to the script: the nap lasts until the end and the sprint is gone
const nap = cues.find(cue => cue.id === 'hare-naps');
const sprint = cues.find(cue => cue.id === 'hare-sprints');

// The race's own time (see index.eligian), and the check of the cues that the later acts repeat
const keys = program
  .match(/"Playhead", \d+, "([^"]+)"/)[1]
  .split(' ')
  .map(key => key.split(':').map(Number));
const raceLength = Math.max(...keys.map(([, race]) => race));
const raceAt = position => {
  const i = keys.findIndex(([page]) => page >= position);
  const [[p0, r0], [p1, r1]] = [keys[i - 1], keys[i]];
  return Number((r0 + ((position - p0) / (p1 - p0)) * (r1 - r0)).toFixed(3));
};
if (acts[acts.length - 1].to !== duration) throw new Error('The last act ends before the page');
const longNap = { ...nap, to: raceLength, code: nap.code.replace(`${nap.to}s`, `${raceLength}s`) };
const overslept = cues.filter(cue => cue !== sprint).map(cue => (cue === nap ? longNap : cue));
/** A repeated cue starts and ends where the script has it, or is cut off by its act */
function checkRepeats(repeats, script, actName) {
  const act = acts.find(cue => cue.what === actName);
  for (const cue of repeats.filter(({ who }) => lanes.includes(who))) {
    const original = script.find(({ id }) => id === cue.id);
    const [from, to] = [raceAt(cue.from), raceAt(cue.to)];
    const starts = from === original?.from || (cue.from === act.from && from > original?.from);
    const ends = to === original?.to || (cue.to === act.to && to < original?.to);
    if (!starts || !ends) throw new Error(`"${cue.code}" is not where the race has ${original?.code}`);
  }
}
const lanes = ['narrator', 'hare', 'tortoise'];
checkRepeats(vscode, cues, 'vscode');
checkRepeats(agent, overslept, 'agent');
checkRepeats(shell, overslept, 'shell');
const changedProgram = replaceOnce(
  replaceOnce(program, `  ${sprint.code}\n`, ''),
  nap.code,
  longNap.code
);

// Act two's typo, and what the tools really say about it: `eligian check` runs on a copy
const typo = { right: 'hare', half: 'ha', wrong: 'haer' };
const slipped = cues.find(cue => cue.who === typo.right);
const lineOf = cue => program.slice(0, program.indexOf(cue.code)).split('\n').length;
const complaint = () => {
  const file = path.join(source, 'typo.eligian');
  writeFileSync(file, replaceOnce(program, slipped.code, slipped.code.replace(typo.right, typo.wrong)));
  const { stdout } = spawnSync(
    process.execPath,
    [path.join(root, 'packages/cli/bin/cli.js'), 'check', '--format', 'json', file],
    { encoding: 'utf8' }
  );
  rmSync(file);
  const found = JSON.parse(stdout).files[0].diagnostics[0];
  if (found?.line !== lineOf(slipped)) throw new Error(`The typo is not reported: ${stdout}`);
  return found;
};

// Act three: the agent's change, made to a copy, and what the MCP server answers about it. The
// question of the smoke run (is the hare asleep just before the end?) has to fail on the script
// as it was, or the answer would mean nothing.
const lateNap = { at: raceLength - 1, selector: '#hare-asleep', hasClass: 'on' };
async function askMcpServer() {
  const changed = path.join(source, 'overslept.eligian');
  const before = path.join(source, 'before.eligian');
  writeFileSync(before, program);
  writeFileSync(changed, changedProgram);
  const server = spawn(process.execPath, [path.join(root, 'packages/cli/bin/cli.js'), 'mcp'], {
    cwd: source,
    stdio: ['pipe', 'pipe', 'ignore'],
  });
  const waiting = new Map();
  let rest = '';
  server.stdout.setEncoding('utf8').on('data', data => {
    const lines = (rest + data).split('\n');
    rest = lines.pop();
    for (const line of lines.filter(Boolean)) {
      const { id, result, error } = JSON.parse(line);
      if (error) throw new Error(`eligian mcp: ${error.message}`);
      waiting.get(id)?.(result);
    }
  });
  const send = message => server.stdin.write(`${JSON.stringify({ jsonrpc: '2.0', ...message })}\n`);
  const request = (method, params) =>
    new Promise(resolve => {
      const id = waiting.size + 1;
      waiting.set(id, resolve);
      send({ id, method, params });
    });
  const call = async (name, args) =>
    (await request('tools/call', { name, arguments: args })).structuredContent;
  const smoke = file =>
    call('eligian_smoke', {
      paths: [path.basename(file)],
      scenario: [{ seek: lateNap.at }],
      assertions: [{ after: 0, selector: lateNap.selector, hasClass: lateNap.hasClass }],
    });
  const clientInfo = { name: 'website-build', version: '1.0.0' };
  await request('initialize', { protocolVersion: '2025-06-18', capabilities: {}, clientInfo });
  send({ method: 'notifications/initialized' });
  const [check, played, playedBefore] = await Promise.all([
    call('eligian_check', { paths: [path.basename(changed)] }),
    smoke(changed),
    smoke(before),
  ]);
  server.kill();
  rmSync(changed);
  rmSync(before);
  if (!check?.ok || !played?.ok) {
    const problems = [...(check?.diagnostics ?? []), ...(played?.problems ?? [])];
    throw new Error(`The change fails: ${JSON.stringify(problems.map(({ message }) => message))}`);
  };
  if (playedBefore.problems[0]?.code !== 'scenario-assertion-failed') {
    throw new Error(`The hare already oversleeps: ${JSON.stringify(playedBefore.problems)}`);
  }
  return { check: check.summary.match(/\d+ errors, \d+ warnings/)[0], smoke: `ok, ${played.problems.length} problems` };
}

// Act four: the changed script in a folder of its own, and what the command line prints there
async function runCommands() {
  const folder = path.join(here, 'dist', 'changed');
  cpSync(source, folder, { recursive: true });
  writeFileSync(path.join(folder, 'index.eligian'), changedProgram);
  const commands = {
    checks: ['check', 'index.eligian'],
    rehearses: ['smoke', 'index.eligian'],
    bundles: ['index.eligian', '--bundle', '-o', 'site'],
  };
  const run = promisify(execFile);
  const runs = Object.entries(commands).map(async ([what, args]) => {
    const cli = path.join(root, 'packages/cli/bin/cli.js');
    // A command that fails rejects, and stops the build
    const { stdout } = await run(process.execPath, [cli, ...args], { cwd: folder });
    const lines = stdout.split('\n').map(line => line.trim()).filter(Boolean);
    return { what, command: `npx eligian ${args.join(' ')}`, lines };
  });
  const [checks, rehearses, bundles] = await Promise.all(runs);
  rmSync(folder, { recursive: true });
  // Of the rehearsal the line of the timeline, of the bundle all but the time it took
  rehearses.lines = rehearses.lines.filter(line => line.startsWith('timeline '));
  bundles.lines = bundles.lines.filter(line => !line.startsWith('Time:'));
  for (const { command, lines } of [checks, rehearses, bundles]) {
    if (!lines.length) throw new Error(`"${command}" printed nothing to show`);
  }
  return [checks, rehearses, bundles];
}
const laneClass = who => (who === 'narrator' ? who : `${who}-lane`);
const span = cue => `--a:${cue.from};--b:${cue.to}`;

const scriptHtml = [
  '<ol>',
  ...cues.map(
    cue =>
      `<li class="${laneClass(cue.who)}" data-cue="${cue.id}">${escapeHtml(cue.code).replace(cue.who, `<b>${cue.who}</b>`)}</li>`
  ),
  '</ol>',
  `<pre><code>${escapeHtml(region('actions'))}</code></pre>`,
].join('\n');

const lanesHtml = lanes
  .map((who, i) => {
    const clips = cues
      .filter(cue => cue.who === who)
      .map(
        cue =>
          `<i class="clip${cue === sprint ? ' cut' : ''}" data-cue="${cue.id}" style="${span(cue)}${cue === nap ? `;--more:${longNap.to - nap.to}` : ''}"><span>${cue.what}</span></i>`
      );
    return `<div class="lane ${laneClass(who)}" style="--i:${i}" aria-hidden="true"><b>${who}</b><div>${clips.join('')}</div></div>`;
  })
  .join('\n');

rmSync(path.join(here, 'dist'), { recursive: true, force: true });
mkdirSync(source, { recursive: true });
cpSync(path.join(here, 'static'), source, { recursive: true });
for (const name of ['fonts', 'host.mjs', 'locales.json']) {
  cpSync(path.join(here, name), path.join(source, name), { recursive: true });
}
writeFileSync(path.join(source, 'layout.html'), fill(read(here, 'layout.html')));
writeFileSync(path.join(source, 'styles.css'), read(here, 'styles.css'));

const error = complaint();
const editorLine = cue => {
  const [, at, from, to, who, what] = cue.code.match(/^(at) (\d+s)\.\.(\d+s) (\w+)\((".*")\)$/);
  const name =
    cue === slipped
      ? `<span class="typo"><s>${typo.right}</s><s>${typo.half}</s><s>${typo.wrong}</s></span>`
      : who;
  const label = `<em>  ▶ ${from}..${to}</em>`;
  return `<li data-cue="${cue.id}" value="${lineOf(cue)}"${cue === slipped ? ' class="slipped"' : ''}><u>${at}</u> <b>${from}</b>..<b>${to}</b> <q>${name}</q>(<i>${escapeHtml(what)}</i>)${label}</li>`;
};
const place = `[Ln ${error.line}, Col ${error.column}]`;
const editorHtml = `<ol>
${cues.map(editorLine).join('\n')}
</ol>
<div class="problems"><b>Problems</b><p class="none">No problems have been detected in the workspace.</p><p class="problem" data-cue="editor-breaks">${escapeHtml(error.message)} <small>${error.code} ${place}</small></p></div>`;
const failureHtml = `<div class="failure" data-cue="editor-breaks" aria-hidden="true"><b>Compilation Errors in index.eligian</b><div><strong>❌ Error</strong><p>${escapeHtml(error.message)}</p><small>Line ${error.line}, Column ${error.column}</small></div></div>`;

const chatHtml = `<p class="ask">{{agent.ask}}</p>
<div class="diff"><b>index.eligian</b><del>${escapeHtml(nap.code)}</del><ins>${escapeHtml(longNap.code)}</ins><del>${escapeHtml(sprint.code)}</del></div>
<p class="call"><b>eligian_check</b> <span><!-- build:check --></span></p>
<p class="call"><b>eligian_smoke</b> <span><!-- build:smoke --></span> <small>seek ${lateNap.at}s, ${lateNap.selector} hasClass "${lateNap.hasClass}"</small></p>
<p class="answer">{{agent.answer}}</p>`;
for (const { code } of languages) {
  if (!locales[code].agent.answer.includes(`${lateNap.at}s`)) {
    throw new Error(`${code}: the agent's answer is not about ${lateNap.at}s`);
  }
}

// The source of the page as VS Code shows it: the colours of its Dark Modern theme, brackets by how
// deep they are, and with every event the time it runs (host.mjs marks the ones that are playing)
const grammar = JSON.parse(read(root, 'packages/language/syntaxes/eligian.tmLanguage.json'));
const themeOf = classFrom([
  ['comment', 'c'],
  ['string', 's'],
  ['constant.numeric', 'n'],
  ['keyword.other.unit', 'n'],
  ['constant.language', 'k'],
  ['storage', 'k'],
  ['variable.language', 'k'],
  ['keyword.control', 't'],
  ['entity.name.function', 'f'],
  ['variable.other.constant', 'o'],
  ['variable', 'v'],
]);
let depth = 0;
const inEditor = (scope, text) => {
  if (!scope.startsWith('punctuation.bracket')) return themeOf(scope);
  return `pair-${('([{'.includes(text) ? depth++ : --depth) % 3}`;
};
const sourceHtml = highlight(program.trimEnd(), rulesOf(grammar), inEditor)
  .split('\n')
  .map((line, i) => {
    const time = program.split('\n')[i].match(/^ +at ([\d.]+)s\.\.(?:([\d.]+)s)?/);
    const runs = time ? ` data-from="${time[1]}" data-to="${time[2] ?? duration + 1}"` : '';
    return `<li${runs}>${line}</li>`;
  })
  .join('\n');
if (depth !== 0) throw new Error('The brackets of index.eligian do not match');

let layout = fill(read(here, 'layout.html'));
layout = replaceOnce(layout, '<!-- build:chat -->', fill(chatHtml));
layout = replaceOnce(layout, '<!-- build:editor -->', editorHtml);
layout = replaceOnce(layout, '<!-- build:failure -->', failureHtml);
layout = replaceOnce(layout, '<!-- build:script -->', scriptHtml);
layout = replaceOnce(layout, '<!-- build:lanes -->', lanesHtml);
layout = replaceOnce(layout, '<!-- build:source -->', sourceHtml);
layout = replaceOnce(layout, 'max="36"', `max="${raceLength}"`);
for (const who of lanes) {
  const first = cues.find(cue => cue.who === who);
  layout = replaceOnce(layout, `data-first="${who}"`, `style="${span(first)}"`);
}
const ramp = (cue, clock) =>
  `  --${cue.id}: clamp(0, (var(--${clock}) - ${cue.from}) / ${cue.to - cue.from}, 1);`;
const progress = [
  `  --duration: ${duration};`,
  `  --race-length: ${raceLength};`,
  ...cues.map(cue => ramp(cue, 'race')),
  ...[...agent, ...shell].filter(({ who }) => !lanes.includes(who)).map(cue => ramp(cue, 't')),
  ...acts.map(cue => `${ramp(cue, 't')}\n  --${cue.id}-from: ${cue.from};`),
].join('\n');

writeFileSync(path.join(source, 'index.eligian'), program);
writeFileSync(path.join(source, 'layout.html'), layout);
writeFileSync(
  path.join(source, 'styles.css'),
  `${read(here, 'styles.css')}\n/* One progress variable per cue (build.mjs) */\n#page {\n${progress}\n}\n`
);

// The page is complete but for what the tools say about it, so they can play it now
const [answers, commands] = await Promise.all([askMcpServer(), runCommands()]);
const termHtml = commands
  .map(
    ({ what, command, lines }) =>
      `<div class="run ${what}"><kbd>${escapeHtml(command).replace(/--\w+|-o \w+/g, '<span>$&</span>')}</kbd><samp>${lines.map(line => `<span>${escapeHtml(line)}</span>`).join('\n')}</samp></div>`
  )
  .join('\n');

layout = replaceOnce(layout, '<!-- build:check -->', escapeHtml(answers.check));
layout = replaceOnce(layout, '<!-- build:smoke -->', escapeHtml(answers.smoke));
layout = replaceOnce(layout, '<!-- build:term -->', termHtml);
layout = replaceOnce(layout, '<!-- build:address -->', URL_BASE.replace(/^https:\/\/|\/$/g, ''));
writeFileSync(path.join(source, 'layout.html'), layout);

// Every text has a place: in the page, in the head, or in host.mjs
const elsewhere = read(here, 'host.mjs');
const unused = keysOf(english).filter(key => !usedKeys.has(key) && !elsewhere.includes(`'${key}'`));
const unlabelled = [...usedKeys].filter(key => !program.includes(`"${key}"`) && !elsewhere.includes(`'${key}'`));
if (unused.length) throw new Error(`Texts that nothing shows: ${unused.join(', ')}`);
if (unlabelled.length) throw new Error(`Texts that stay English: ${unlabelled.join(', ')}`);

// ---- The two bundles --------------------------------------------------------

const eligian = (...args) =>
  execFileSync(process.execPath, [path.join(root, 'packages/cli/bin/cli.js'), ...args], {
    stdio: 'inherit',
  });
eligian('check', path.join(source, 'index.eligian'));
eligian(path.join(source, 'index.eligian'), '--bundle', '--minify', '--inline-threshold', '0', '-o', site);
eligian(
  path.join(root, 'examples/eligian-tour/tour.eligian'),
  ...['--bundle', '--minify', '-o', path.join(site, 'tour')]
);
// How the engine works, drawn as a music box (website/engine)
execFileSync(process.execPath, [path.join(here, 'engine/record.mjs'), '--check'], { stdio: 'inherit' });
eligian('check', path.join(here, 'engine/index.eligian'));
eligian(
  path.join(here, 'engine/index.eligian'),
  ...['--bundle', '--minify', '--inline-threshold', '0', '-o', path.join(site, 'engine')]
);
cpSync(path.join(here, 'static'), site, { recursive: true });

// ---- The head: search engines and link previews ------------------------------

const LOGO = {
  file: 'og.png',
  alt: 'The Eligian logo, three timeline bars and a playhead. The bars read: Write what happens, and when.',
};
/** Every page with a head is in the sitemap. The other ones (the frames of the examples) say noindex */
const sitemap = [];
/**
 * @param translated the page speaks every language: its canonical address depends on the language, so a script writes it
 * @param updated when the page changed last, for the sitemap
 */
function head({ title, description, url, up, jsonLd, translated = false, updated, image = LOGO, extra = '' }) {
  sitemap.push({ url, translated, updated });
  return `<title>${escapeHtml(title)}</title>
  <meta name="description" content="${escapeHtml(description)}">
${translated ? '' : `  <link rel="canonical" href="${url}">\n`}  <meta name="robots" content="index, follow, max-image-preview:large">
  <meta name="theme-color" content="#1e1b4b">
  <link rel="icon" href="${up}icon.svg" type="image/svg+xml">
  <link rel="apple-touch-icon" href="${up}icon.png">
  <meta property="og:type" content="website">
  <meta property="og:site_name" content="Eligian">
  <meta property="og:title" content="${escapeHtml(title)}">
  <meta property="og:description" content="${escapeHtml(description)}">
  <meta property="og:url" content="${url}">
  <meta property="og:image" content="${URL_BASE}${image.file}">
  <meta property="og:image:width" content="1200">
  <meta property="og:image:height" content="630">
  <meta property="og:image:alt" content="${escapeHtml(image.alt)}">
  <meta name="twitter:card" content="summary_large_image">
  <script type="application/ld+json">${JSON.stringify(jsonLd).replaceAll('<', '\\u003c')}</script>${translated ? languageLinks(url) : ''}${extra}`;
}

const cliVersion = JSON.parse(read(root, 'packages/cli/package.json')).version;
const landingLd = {
  '@context': 'https://schema.org',
  '@graph': [
    {
      '@type': 'WebSite',
      '@id': `${URL_BASE}#site`,
      name: 'Eligian',
      url: URL_BASE,
      inLanguage: languages.map(({ lang }) => lang),
    },
    {
      '@type': 'SoftwareApplication',
      name: 'Eligian',
      description: DESCRIPTION,
      url: URL_BASE,
      image: `${URL_BASE}og.png`,
      applicationCategory: 'DeveloperApplication',
      operatingSystem: 'Windows, macOS, Linux',
      softwareVersion: cliVersion,
      license: 'https://opensource.org/licenses/MIT',
      isAccessibleForFree: true,
      offers: { '@type': 'Offer', price: 0, priceCurrency: 'USD' },
      author: { '@type': 'Person', name: 'Roland Zwaga', url: 'https://github.com/rolandzwaga' },
      sameAs: [
        'https://github.com/rolandzwaga/eligian',
        'https://www.npmjs.com/package/eligian',
        'https://marketplace.visualstudio.com/items?itemName=rolandzwaga.eligian',
      ],
    },
  ],
};

const tourPage = Object.values(JSON.parse(read(root, 'examples/eligian-tour/locales.json')))[0].page;
const [tourTitle, tourDescription] = [tourPage.title, tourPage.description];

/** Rewrites the <title> the bundler wrote into the whole head */
function writeHead(file, options) {
  const html = read(file);
  if (!/<title>[^<]*<\/title>/.test(html)) throw new Error(`${file} has no <title>`);
  writeFileSync(file, html.replace(/<title>[^<]*<\/title>/, () => head(options)));
}

// Both pages speak every language, switched by the engine at runtime. Each language of a page is an
// address of its own (?lang=fr) for search engines and links.
const tourUrl = `${URL_BASE}tour/`;
const alternatesOf = page => [
  ...languages.map(language => ({ hreflang: language.lang, href: addressOf(language, page) })),
  { hreflang: 'x-default', href: page },
];
const ogLocale = ({ code }) => code.replace('-', '_');
const languageLinks = page => `
  ${alternatesOf(page).map(({ hreflang, href }) => `<link rel="alternate" hreflang="${hreflang}" href="${href}">`).join('\n  ')}
  <meta property="og:locale" content="${ogLocale(languages[0])}">
  ${languages.slice(1).map(language => `<meta property="og:locale:alternate" content="${ogLocale(language)}">`).join('\n  ')}`;
// The language of the address, or else of the last visit, is applied by the engine of each program
// (its option languagePreference). The canonical address depends on it, so it is written here and not in the HTML.
const languageScript = (page, translated = '') => `let language = new URLSearchParams(location.search).get('lang');
    try {
      language ??= localStorage.getItem('language');
    } catch {}
    const canonical = document.createElement('link');
    canonical.rel = 'canonical';
    canonical.href = '${page}';
    if (${JSON.stringify(languages.slice(1).map(({ lang }) => lang)).replaceAll('"', "'")}.includes(language)) {${translated}
      canonical.href += '?lang=' + language;
    }
    document.head.append(canonical);`;

// Before the first paint: old tour links (/#/logic) move to /tour/, and the pinned stage is
// for visitors who have scripts and do not ask for reduced motion. The texts wait for their language.
const landingScript = `
  <link rel="preload" href="assets/sansita-latin-800-normal.woff2" as="font" type="font/woff2" crossorigin>
  <link rel="preload" href="assets/sansita-latin-400-normal.woff2" as="font" type="font/woff2" crossorigin>
  <script>
    if (location.hash.startsWith('#/')) location.replace('tour/' + location.hash);
    let motion = new URLSearchParams(location.search).has('motion');
    try {
      // Asked for once, the animated version stays for the visit (also when coming back from the tour)
      if (motion) sessionStorage.setItem('motion', '1');
      motion ||= sessionStorage.getItem('motion') === '1';
    } catch {}
    ${languageScript(URL_BASE, `
      document.documentElement.classList.add('translating');`)}
    document.documentElement.classList.add(motion || !matchMedia('(prefers-reduced-motion: reduce)').matches ? 'motion' : 'still');
  </script>`;

writeHead(path.join(site, 'index.html'), {
  title: TITLE,
  description: DESCRIPTION,
  url: URL_BASE,
  up: './',
  jsonLd: landingLd,
  translated: true,
  extra: landingScript,
});
writeHead(path.join(site, 'tour', 'index.html'), {
  title: tourTitle,
  description: tourDescription,
  url: tourUrl,
  up: '../',
  translated: true,
  extra: `
  <script>
    ${languageScript(tourUrl)}
  </script>`,
  jsonLd: {
    '@context': 'https://schema.org',
    '@type': 'LearningResource',
    name: tourTitle,
    description: tourDescription,
    url: tourUrl,
    inLanguage: languages.map(({ lang }) => lang),
    isPartOf: { '@id': `${URL_BASE}#site` },
  },
});

// In English only
const engineUrl = `${URL_BASE}engine/`;
const engineTitle = 'How the Eligius engine works, drawn as a music box';
const engineDescription =
  'Five minutes inside the engine that plays Eligian: timelines, ticks, actions, operations, events, routes and frames, in 3D, with what the real engine recorded.';
const engineImage = { file: 'engine.png', alt: 'A music box with a drum full of pins, rails with small carts, and a web page in its lid.' };
writeHead(path.join(site, 'engine', 'index.html'), {
  title: engineTitle,
  description: engineDescription,
  url: engineUrl,
  up: '../',
  image: engineImage,
  jsonLd: {
    '@context': 'https://schema.org',
    '@type': 'LearningResource',
    name: engineTitle,
    description: engineDescription,
    url: engineUrl,
    image: `${URL_BASE}${engineImage.file}`,
    inLanguage: 'en',
    author: { '@type': 'Person', name: 'Roland Zwaga', url: 'https://github.com/rolandzwaga' },
    isPartOf: { '@id': `${URL_BASE}#site` },
  },
});

// The turning drum that is there until the machine is (engine/loader.html)
const enginePage = path.join(site, 'engine', 'index.html');
writeFileSync(enginePage, replaceOnce(read(enginePage), '</body>', `${read(here, 'engine', 'loader.html')}</body>`));

// The tour's way back to the landing page. It is added here, not in the tour's layout: the tour
// also runs on its own (`eligian dev`), where there is no landing page. It sits outside the
// engine's container, on every view; the chapters' header makes room for it.
const homeButton = `
  <style>
    #site-home { position: fixed; z-index: 10; top: 22px; left: 1.5rem; box-sizing: border-box; width: 94px; height: 36px; display: flex; align-items: center; justify-content: center; gap: 8px; border: 1px solid #30363d; border-radius: 8px; background: #0e1116; color: #e6edf3; font: .85rem ui-sans-serif, system-ui, sans-serif; text-decoration: none; }
    #site-home::after { content: ""; position: absolute; inset: -5px; }
    #site-home:hover { border-color: #58a6ff; }
    #site-home:focus-visible { outline: 2px solid #58a6ff; outline-offset: 2px; }
    #site-home b { font-weight: 400; }
    #site-home span, #site-home :lang(en) { display: none; }
    html:not(:lang(fr), :lang(de), :lang(nl)) #site-home :lang(en), html:lang(fr) #site-home :lang(fr), html:lang(de) #site-home :lang(de), html:lang(nl) #site-home :lang(nl) { display: inline; }
    .chrome { padding-left: 106px; }
    @media (max-height: 520px) and (min-width: 761px) { #site-home { top: 10px; left: 1rem; } }
    @media (max-width: 760px) {
      #site-home { top: 9px; left: .75rem; }
      .chrome { padding-left: 46px; }
      #hub { padding-top: 56px; }
      .chrome > .pulse-dot { flex: none; }
      body:not(:has(#hub.is-active)) #site-home { width: 36px; border-color: transparent; }
      body:not(:has(#hub.is-active)) #site-home b { width: 1px; overflow: hidden; position: absolute; clip-path: inset(50%); }
    }
  </style>
  <a id="site-home" href="../"><img src="../icon.svg" alt="" width="22" height="22"><b><span lang="en">Home</span><span lang="fr">Accueil</span><span lang="de">Start</span><span lang="nl">Home</span></b></a>`;
const tourFile = path.join(site, 'tour', 'index.html');
writeFileSync(tourFile, replaceOnce(read(tourFile), '<body>', `<body>${homeButton}`));

// ---- The examples --------------------------------------------------------------

// Each program is bundled into the frame of its page, and compiled once more for the map that says
// which lines run when. A few at a time: every run is a process of its own.
const examplesFolder = path.join(root, 'examples');
const mapFile = ({ id }) => path.join(here, 'dist', 'maps', `${id}.eligian-map.json`);
mkdirSync(path.join(here, 'dist', 'maps'), { recursive: true });
const runCli = (...args) =>
  promisify(execFile)(process.execPath, [path.join(root, 'packages/cli/bin/cli.js'), ...args]);
/** The fonts of the site for a program; `assets` is the address of the folder with them */
const siteFonts = assets =>
  [
    ['Sansita', 'sansita-latin-400', 400],
    ['Sansita', 'sansita-latin-800', 800],
    ['"Courier Prime"', 'courier-prime-latin-700', 700],
  ]
    .map(
      ([family, file, weight]) =>
        `@font-face { font-family: ${family}; src: url("${assets}/${file}-normal.woff2") format("woff2"); font-weight: ${weight}; font-display: swap; }`
    )
    .join('\n    ');

// The video on the page of an example, by `eligian render`: it needs an installed Chrome or Edge.
// Of a copy, whose stylesheets get the fonts of the site: a build server has no others that fit.
const videos = path.join(here, 'dist', 'videos');
const renderExample = async ({ id, file }) => {
  const folder = path.dirname(file);
  for (const part of [folder, 'controls']) {
    cpSync(path.join(examplesFolder, part), path.join(videos, part), { recursive: true });
  }
  cpSync(path.join(site, 'assets'), path.join(videos, folder, 'fonts'), { recursive: true });
  for (const name of readdirSync(path.join(videos, folder)).filter(name => name.endsWith('.css'))) {
    appendFileSync(path.join(videos, folder, name), `\n${siteFonts('./fonts')}\n`);
  }
  const output = path.join(site, 'examples', id, `${id}.mp4`);
  const size = `${VIDEO.width}x${VIDEO.height}`;
  await runCli('render', path.join(videos, file), '-o', output, '--size', size, '--quiet');
};

/** Everything that runs in a frame: the program of every example, and the phone next to one */
const framed = EXAMPLES.flatMap(({ id, name, file, phone, speaker }) => [
  { name, file, folder: path.join(site, 'examples', id, 'run'), speaker },
  ...(phone ? [{ name: `${name}, a phone`, file: phone, folder: path.join(site, 'examples', id, 'phone') }] : []),
]);
const waitingExamples = framed.map(({ name, file, folder, speaker }) => async () => {
  await runCli(path.join(examplesFolder, file), '--bundle', '--minify', '--inline-threshold', '0', ...(speaker ? ['--speaker'] : []), '-o', folder);
  // The fonts of the site, and no page of its own for search engines
  const page = path.join(folder, 'index.html');
  const extra = `<title>${escapeHtml(name)}</title>
  <meta name="robots" content="noindex">
  <style>
    ${siteFonts('../../../assets')}
  </style>`;
  writeFileSync(page, read(page).replace(/<title>[^<]*<\/title>/, () => extra));
});
waitingExamples.push(
  ...EXAMPLES.map(example => () =>
    runCli(path.join(examplesFolder, example.file), '--eligian-map', '-o', mapFile(example).replace('.eligian-map', ''))
  )
);
// First, as it takes the longest
if (!process.argv.includes('--no-video')) {
  waitingExamples.unshift(...EXAMPLES.filter(({ video }) => video).map(example => () => renderExample(example)));
}
await Promise.all(
  [1, 2, 3, 4].map(async () => {
    while (waitingExamples.length) await waitingExamples.shift()();
  })
);

// GitHub Pages lets a browser use a file for ten minutes without asking for a newer one. A refresh
// asks for the page only, so a new page could run with the old script. With its contents in its
// address, the script of a new deploy is a new file to the browser. (Of every deploy: the compiler
// writes new ids each time, so the contents differ even when no source changed.)
const runs = framed.map(({ folder }) => folder);
for (const directory of [site, path.join(site, 'tour'), path.join(site, 'engine'), ...runs]) {
  const page = path.join(directory, 'index.html');
  const version = createHash('sha256').update(read(directory, 'bundle.js')).digest('hex').slice(0, 10);
  writeFileSync(page, replaceOnce(read(page), 'src="bundle.js"', `src="bundle.js?v=${version}"`));
}

// ---- The specification --------------------------------------------------------

// In English only, so it has one address
const specsUrl = `${URL_BASE}specs/`;
const specs = specsPage({
  markdown: read(root, 'LANGUAGE_SPEC.md'),
  grammar,
  sourceUrl: 'https://github.com/rolandzwaga/eligian/blob/main/LANGUAGE_SPEC.md',
});
const specsTitle = 'Eligian language specification: syntax, types and grammar';
const specsDescription =
  'The complete reference of the Eligian language: imports, actions, timelines, time expressions, routes, types, scoping and the grammar, with examples.';
const specsHead = head({
  title: specsTitle,
  description: specsDescription,
  url: specsUrl,
  up: '../',
  updated: specs.updated,
  jsonLd: {
    '@context': 'https://schema.org',
    '@type': 'TechArticle',
    headline: specsTitle,
    description: specsDescription,
    url: specsUrl,
    image: `${URL_BASE}og.png`,
    inLanguage: 'en',
    version: specs.version,
    dateModified: specs.updated,
    author: { '@type': 'Person', name: 'Roland Zwaga', url: 'https://github.com/rolandzwaga' },
    isPartOf: { '@id': `${URL_BASE}#site` },
  },
  extra: `
  <link rel="preload" href="../assets/sansita-latin-400-normal.woff2" as="font" type="font/woff2" crossorigin>
  <link rel="preload" href="../assets/sansita-latin-800-normal.woff2" as="font" type="font/woff2" crossorigin>
  <style>
${read(here, 'specs.css')}  </style>`,
});
mkdirSync(path.join(site, 'specs'));
writeFileSync(
  path.join(site, 'specs', 'index.html'),
  `<!doctype html>
<html lang="en">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1">
  ${specsHead}
</head>
<body>
${specs.body}
</body>
</html>
`
);

// ---- Eligius DevTools ---------------------------------------------------------

// In English only. The browser stores link to this address and to #privacy
const devtoolsUrl = `${URL_BASE}devtools/`;
const devtoolsFolder = path.join(root, 'packages', 'devtools');
const devtoolsPictures = [
  {
    file: 'panel.png',
    from: 'screenshot-1-panel.png',
    alt: 'The Eligius panel under a presentation: the timeline with its running actions and the playhead, the list of operations, and one operation with its data before and after.',
  },
  {
    file: 'elements.png',
    from: 'screenshot-2-elements.png',
    alt: 'The Eligius tab in the Elements panel: the operations that worked on the chosen element, newest first, each with what it changed and a link to its line in the source.',
  },
  {
    file: 'seek-check.png',
    from: 'screenshot-3-seek-check.png',
    alt: 'The Seek check tab: a class and a text that are different after playing and after a jump, each with the operation that made it so and a link to its line in the source.',
  },
];
const devtoolsTitle = 'Eligius DevTools: inspect a presentation in the browser';
const devtoolsDescription =
  'A browser extension for Chrome, Edge and Firefox that shows the timelines, operations and events of an Eligius presentation, and which operation changed an element.';
const devtoolsHead = head({
  title: devtoolsTitle,
  description: devtoolsDescription,
  url: devtoolsUrl,
  up: '../',
  jsonLd: {
    '@context': 'https://schema.org',
    '@type': 'SoftwareApplication',
    name: 'Eligius DevTools',
    description: devtoolsDescription,
    url: devtoolsUrl,
    image: `${devtoolsUrl}${devtoolsPictures[0].file}`,
    applicationCategory: 'DeveloperApplication',
    operatingSystem: 'Windows, macOS, Linux',
    softwareVersion: JSON.parse(read(devtoolsFolder, 'package.json')).version,
    license: 'https://opensource.org/licenses/MIT',
    isAccessibleForFree: true,
    offers: { '@type': 'Offer', price: 0, priceCurrency: 'USD' },
    author: { '@type': 'Person', name: 'Roland Zwaga', url: 'https://github.com/rolandzwaga' },
    isPartOf: { '@id': `${URL_BASE}#site` },
  },
  extra: `
  <link rel="preload" href="../assets/sansita-latin-400-normal.woff2" as="font" type="font/woff2" crossorigin>
  <link rel="preload" href="../assets/sansita-latin-800-normal.woff2" as="font" type="font/woff2" crossorigin>
  <style>
${read(here, 'specs.css')}${devtoolsCss}  </style>`,
});
mkdirSync(path.join(site, 'devtools'));
for (const { file, from } of devtoolsPictures) {
  cpSync(path.join(devtoolsFolder, 'store', from), path.join(site, 'devtools', file));
}
writeFileSync(
  path.join(site, 'devtools', 'index.html'),
  `<!doctype html>
<html lang="en">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1">
  ${devtoolsHead}
</head>
<body>
${devtoolsPage({
  readme: read(devtoolsFolder, 'README.md'),
  privacy: read(devtoolsFolder, 'PRIVACY.md'),
  pictures: devtoolsPictures,
  sourceUrl: 'https://github.com/rolandzwaga/eligian/tree/main/packages/devtools',
})}
</body>
</html>
`
);

// ---- The pages of the examples ------------------------------------------------

const projects = playgroundProjects(EXAMPLES, examplesFolder);
// In English only, like the specification
const examplesUrl = `${URL_BASE}examples/`;
const { index, raceCss, pages } = examplePages({
  examples: examplesFolder,
  mapOf: example => JSON.parse(read(mapFile(example))),
  grammar,
  inEditor,
  repository: 'https://github.com/rolandzwaga/eligian/tree/main/examples',
  inPlayground: new Set(projects.map(({ id }) => id)),
});
const editorCss = read(here, 'styles.css').match(/\/\* @editor[^\n]*\n([\s\S]*?)\/\* @end \*\//)[1];
const examplesCss = `${read(here, 'examples.css')}\n${raceCss}\n${editorCss}`;
const clientScript = read(here, 'examples.client.mjs');
const hashOf = text => createHash('sha256').update(text).digest('hex').slice(0, 10);
writeFileSync(path.join(site, 'examples', 'examples.css'), examplesCss);
writeFileSync(path.join(site, 'examples', 'examples.js'), clientScript);
function writeExamplesPage({ folder, up, title, description, type, body, script }) {
  const url = `${examplesUrl}${folder}`;
  const own = up.slice(3);
  const pageHead = head({
    title,
    description,
    url,
    up,
    jsonLd: {
      '@context': 'https://schema.org',
      ...type,
      name: title,
      description,
      url,
      image: `${URL_BASE}og.png`,
      inLanguage: 'en',
      author: { '@type': 'Person', name: 'Roland Zwaga', url: 'https://github.com/rolandzwaga' },
      isPartOf: { '@id': `${URL_BASE}#site` },
    },
    extra: `
  <link rel="preload" href="${up}assets/sansita-latin-400-normal.woff2" as="font" type="font/woff2" crossorigin>
  <link rel="preload" href="${up}assets/sansita-latin-800-normal.woff2" as="font" type="font/woff2" crossorigin>
  <link rel="stylesheet" href="${own}examples.css?v=${hashOf(examplesCss)}">${script ? `\n  <script type="module" src="${own}examples.js?v=${hashOf(clientScript)}"></script>` : ''}`,
  });
  writeFileSync(
    path.join(site, 'examples', folder, 'index.html'),
    `<!doctype html>
<html lang="en">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1">
  ${pageHead}
</head>
<body>
${body}
</body>
</html>
`
  );
}
writeExamplesPage({
  folder: '',
  up: '../',
  title: 'Eligian examples: small programs that run on the page',
  description:
    'Small Eligian programs you can play on the page, with their source: one race on five clocks, from a video to the arrow keys, and what else a timeline can move.',
  type: { '@type': 'CollectionPage' },
  body: index,
});
for (const { id, name, shows, body } of pages) {
  writeExamplesPage({
    folder: `${id}/`,
    up: '../../',
    title: `${name}: an Eligian example`,
    description: shows,
    type: { '@type': 'LearningResource' },
    body,
    script: true,
  });
}

// ---- The playground ------------------------------------------------------------

const playground = path.join(root, 'packages/playground/dist');
const scripts = ['page.js', 'frame.js', 'worker.js'];
// They belong together, so a new version has a folder of its own
const version = hashOf([...scripts.map(file => read(playground, file)), JSON.stringify(projects)].join());
const versionFolder = path.join(site, 'play', version);
mkdirSync(path.join(versionFolder, 'examples'), { recursive: true });
for (const file of scripts) cpSync(path.join(playground, file), path.join(versionFolder, file));
for (const { id, ...project } of projects) {
  writeFileSync(path.join(versionFolder, 'examples', `${id}.json`), JSON.stringify(project));
}
for (const file of new Set(projects.flatMap(({ media }) => media))) {
  cpSync(path.join(examplesFolder, file), path.join(site, 'play', 'media', file));
}
writeFileSync(path.join(versionFolder, 'fonts.css'), siteFonts('../../assets'));
const playUrl = `${URL_BASE}play/`;
const playTitle = 'Eligian playground: write a presentation in your browser';
const playDescription =
  'Change a small Eligian program and see it play while you type, with errors and suggestions as in VS Code. Nothing to install, also on a phone.';
const playHead = head({
  title: playTitle,
  description: playDescription,
  url: playUrl,
  up: '../',
  jsonLd: {
    '@context': 'https://schema.org',
    '@type': 'WebApplication',
    name: 'Eligian playground',
    description: playDescription,
    url: playUrl,
    image: `${URL_BASE}og.png`,
    applicationCategory: 'DeveloperApplication',
    operatingSystem: 'Any',
    isAccessibleForFree: true,
    offers: { '@type': 'Offer', price: 0, priceCurrency: 'USD' },
    author: { '@type': 'Person', name: 'Roland Zwaga', url: 'https://github.com/rolandzwaga' },
    isPartOf: { '@id': `${URL_BASE}#site` },
  },
});
writeFileSync(
  path.join(site, 'play', 'index.html'),
  `<!doctype html>
<html lang="en">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1, interactive-widget=resizes-content">
  ${playHead}
  <style>
${read(here, 'examples.css')}${read(here, 'play.css')}  </style>
</head>
<body>
${replaceOnce(replaceOnce(read(here, 'play.html'), '{{nav}}', mainNav('../')), '{{scripts}}', version)}</body>
</html>
`
);

writeFileSync(
  path.join(site, 'sitemap.xml'),
  `<?xml version="1.0" encoding="UTF-8"?>
<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9" xmlns:xhtml="http://www.w3.org/1999/xhtml">
${sitemap
  .flatMap(({ url, translated, updated }) => {
    const links = translated
      ? alternatesOf(url).map(({ hreflang, href }) => `<xhtml:link rel="alternate" hreflang="${hreflang}" href="${href}"/>`)
      : [];
    const lastmod = updated ? `<lastmod>${updated}</lastmod>` : '';
    return (translated ? languages.map(language => addressOf(language, url)) : [url]).map(
      address => `  <url><loc>${address}</loc>${lastmod}${links.join('')}</url>`
    );
  })
  .join('\n')}
</urlset>
`
);
console.log(`Website: ${site}`);

if (process.argv.includes('--serve')) {
  const types = { '.html': 'text/html', '.js': 'text/javascript', '.svg': 'image/svg+xml', '.png': 'image/png', '.woff2': 'font/woff2', '.xml': 'application/xml', '.css': 'text/css', '.json': 'application/json', '.mp3': 'audio/mpeg', '.mp4': 'video/mp4' };
  createServer((request, response) => {
    // Under /eligian/, as on GitHub Pages
    const name = decodeURIComponent(new URL(request.url, 'http://x').pathname);
    if (name === '/' || name === '/eligian') {
      response.writeHead(302, { location: '/eligian/' }).end();
      return;
    }
    const file = path.join(site, name.slice(9), name.endsWith('/') ? 'index.html' : '');
    try {
      if (!name.startsWith('/eligian/')) throw new Error('outside the site');
      if (!file.startsWith(site)) throw new Error('outside the site');
      const body = readFileSync(file);
      const headers = { 'content-type': types[path.extname(file)] ?? 'application/octet-stream', 'accept-ranges': 'bytes' };
      // A browser asks for a part of a recording to go to a place in it
      const range = /^bytes=(\d+)-(\d*)$/.exec(request.headers.range ?? '');
      if (!range) {
        response.writeHead(200, headers).end(body);
        return;
      }
      const [from, to] = [Number(range[1]), range[2] ? Number(range[2]) : body.length - 1];
      response.writeHead(206, { ...headers, 'content-range': `bytes ${from}-${to}/${body.length}` });
      response.end(body.subarray(from, to + 1));
    } catch {
      response.writeHead(404).end('Not found');
    }
  }).listen(4321, process.argv.includes('--lan') ? '0.0.0.0' : 'localhost', () => console.log('http://localhost:4321/eligian/'));
}
