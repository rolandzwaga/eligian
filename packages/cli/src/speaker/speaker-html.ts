/** The two pages of the speaker view: its own, and the stage with the agent that answers it. */
import { createHash } from 'node:crypto';
import * as fs from 'node:fs/promises';
import { escapeHtml } from '../bundler/html-generator.js';
import type { SpeakerData } from './speaker-data.js';

const scripts = new Map<string, Promise<string>>();

/** Beside the CLI's bundle, or from the sources when the tests run. */
function script(name: 'speaker-page.js' | 'speaker-stage.js'): Promise<string> {
  const bundled = import.meta.url.endsWith('/dist/cli.mjs');
  const file = new URL(bundled ? `./${name}` : `../../dist/${name}`, import.meta.url);
  const text = scripts.get(name) ?? fs.readFile(file, 'utf8').then(inScript);
  scripts.set(name, text);
  return text;
}

/** `</script` would end the element. */
const inScript = (text: string) => text.replace(/<\/(script)/gi, '<\\/$1');
const json = (value: unknown) => JSON.stringify(value).replace(/</g, '\\u003c');

/** Tells the speaker view that the stage has another build; says nothing about the notes. */
export const speakerVersion = (data: SpeakerData): string =>
  createHash('sha256').update(JSON.stringify(data)).digest('hex').slice(0, 16);

/** The page of the presentation, which then answers a speaker view of the same address. */
export async function withStageAgent(html: string, version: string): Promise<string> {
  const code = `window.__eligianSpeakerVersion = ${json(version)};${await script('speaker-stage.js')}`;
  return html.replace('</head>', () => `<script>${code}</script>\n</head>`);
}

const STYLE = `
:root { color-scheme: dark; --line: #3b4252; --quiet: #b4bccb; --accent: #8ecbff; }
* { box-sizing: border-box; }
[hidden] { display: none !important; }
body { margin: 0; min-height: 100vh; display: flex; flex-direction: column; background: #14171f; color: #f2f4f8; font: 1rem/1.45 system-ui, sans-serif; }
h1, h2, h3, p, ol, dl, dd { margin: 0; }
header { display: flex; flex-wrap: wrap; align-items: baseline; gap: .5rem 2rem; padding: .75rem 1.25rem; border-bottom: 1px solid var(--line); }
h1 { font-size: 1rem; }
h2 { font-size: .9rem; font-weight: 600; color: var(--quiet); }
h3 { font-size: .9rem; margin-top: 1rem; overflow-wrap: anywhere; }
#status { flex: 1 1 14rem; color: var(--quiet); }
#status.warning { padding: .25rem .6rem; border-radius: .3rem; background: #ffd479; color: #14171f; font-weight: 600; }
dl { display: flex; flex-wrap: wrap; gap: .25rem 1.5rem; }
dl div { display: flex; align-items: baseline; gap: .5rem; }
dt { color: var(--quiet); }
dd { font-size: 1.35rem; font-variant-numeric: tabular-nums; }
main { flex: 1; display: grid; grid-template-columns: minmax(0, 1fr) 18rem; }
#talk { display: flex; flex-direction: column; gap: 1.5rem; padding: 1.25rem; }
#current { font-size: 1.5rem; font-weight: 600; color: var(--accent); }
#note { margin-top: .75rem; font-size: clamp(1.5rem, 3.2vw, 2.5rem); line-height: 1.35; white-space: pre-line; overflow-wrap: anywhere; }
#note:empty { margin: 0; }
.quiet { color: var(--quiet); }
#coming { padding-top: 1rem; border-top: 1px solid var(--line); }
#next-stop { font-size: 1.15rem; font-weight: 600; }
#next-note { white-space: pre-line; }
#controls { position: sticky; bottom: 0; display: flex; flex-wrap: wrap; gap: .75rem; margin-top: auto; padding: 1rem 0; background: #14171f; }
nav { padding: 1.25rem; border-left: 1px solid var(--line); }
nav ol { margin-top: .5rem; padding: 0; list-style: none; }
nav button { width: 100%; display: flex; justify-content: space-between; gap: 1rem; margin-top: .25rem; padding: .5rem .75rem; text-align: left; border-color: transparent; background: none; }
nav button .time { color: var(--quiet); font-variant-numeric: tabular-nums; }
nav button[aria-current] { background: #24405a; border-color: var(--accent); font-weight: 600; }
button { min-height: 2.75rem; padding: .5rem 1.25rem; border: 1px solid #7d889c; border-radius: .4rem; background: #232936; color: inherit; font: inherit; cursor: pointer; }
button:hover { background: #303849; }
button:focus-visible { outline: 3px solid var(--accent); outline-offset: 2px; }
button[aria-disabled=true] { opacity: .55; cursor: default; }
#next { flex: 1 1 8rem; background: var(--accent); border-color: var(--accent); color: #14171f; font-weight: 600; }
#restart-clock { min-height: 2rem; padding: .1rem .6rem; font-size: .85rem; }
@media (max-width: 48rem) { main { grid-template-columns: minmax(0, 1fr); } nav { border-left: 0; border-top: 1px solid var(--line); } }
`;

/** `stage` is the address of the presentation, seen from this page. */
export async function speakerHtml(data: SpeakerData, stage: string): Promise<string> {
  const language = escapeHtml(data.language);
  return `<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="UTF-8">
<meta name="viewport" content="width=device-width, initial-scale=1.0">
<meta name="robots" content="noindex">
<title>Speaker view: ${escapeHtml(data.title)}</title>
<style>${STYLE}</style>
</head>
<body>
<header>
<h1>Speaker view: <span lang="${language}">${escapeHtml(data.title)}</span></h1>
<p id="status" role="status"></p>
<dl>
<div id="left-row"><dt>Left</dt><dd id="left"></dd></div>
<div><dt>Talking for</dt><dd id="elapsed"></dd><dd><button type="button" id="restart-clock">Restart clock</button></dd></div>
<div><dt>Now</dt><dd id="now"></dd></div>
</dl>
</header>
<main>
<div id="talk">
<section aria-labelledby="note-title">
<h2 id="note-title">Notes</h2>
<p id="current" lang="${language}"></p>
<p id="note" lang="${language}" aria-live="polite"></p>
<p id="no-note" class="quiet">No note yet.</p>
<p id="no-notes" class="quiet">This presentation has no notes. Write them in a timeline: note "Ask who has used it" at 5s</p>
</section>
<section id="coming" aria-labelledby="coming-title">
<h2 id="coming-title">Coming up</h2>
<p><span id="next-stop" lang="${language}"></span><span id="until" class="quiet"></span></p>
<p id="later" class="quiet">Next note: <span id="next-note" lang="${language}"></span></p>
</section>
<div id="controls" role="group" aria-label="Controls of the stage">
<button type="button" id="back">Back</button>
<button type="button" id="play">Play</button>
<button type="button" id="next">Next</button>
<button type="button" id="open-stage" data-stage="${escapeHtml(stage)}">Open the stage</button>
</div>
</div>
<nav aria-labelledby="stops-title">
<h2 id="stops-title">Stops</h2>
<p id="no-stops" class="quiet">This presentation has no routes or marks to jump to.</p>
<div id="stops"></div>
</nav>
</main>
<script type="application/json" id="speaker-data">${json({ data, version: speakerVersion(data) })}</script>
<script>${await script('speaker-page.js')}</script>
</body>
</html>
`;
}
