// The pages under /examples/ for build.mjs: an index, and for every example a page with the running
// program (its bundle, in a frame), its timeline beside it with the lines that are playing marked,
// and all its files in the editor window that the landing page has too. The programs are those of
// the examples folder of the repository; this file has the words around them.
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { mainNav } from './header.mjs';
import { classFrom, escapeHtml, highlight, rulesOf } from './highlight.mjs';

const RACE = ['race.eligian', 'host.ts', 'race.css', 'scene.html'];

/**
 * The examples in their rows. `file` is the program, below examples/; `files` are the others that
 * the editor window shows; `keys` hands the page's arrow keys to the program.
 */
export const GROUPS = [
  {
    title: 'One race, five clocks',
    text: 'The same story every time. Only what moves it along is different.',
    examples: [
      {
        id: 'play', name: 'Play', file: 'race/play.eligian', files: ['play.html', 'story.html', ...RACE],
        card: 'A play button and a progress bar.',
        tip: 'Press play, then click anywhere in the bar. The race is right wherever you land.',
        shows: 'The browser’s own clock, playing, pausing and seeking, and a progress bar that follows it.',
      },
      {
        id: 'film', name: 'Film', file: 'race/film.eligian', files: ['film.html', 'film.locales.json', 'host.ts', 'race.css'],
        card: 'A video with subtitles in four languages.',
        tip: 'Switch the language, then pause the film and drag it back. The subtitles, the tags and the lit lines go back with it.',
        shows: 'A video as the clock, and subtitles and labels that switch language while it plays.',
      },
      {
        id: 'aloud', name: 'Read aloud', file: 'race/aloud.eligian', files: ['aloud.html', ...RACE],
        by: ' <small>by <a href="https://elevenlabs.io">elevenlabs.io</a></small>',
        card: 'A voice by elevenlabs.io, and words that light up.',
        tip: 'Click a peak in the sound wave to hear that line again.',
        shows: 'A sound file as the clock, with every phrase timed to the voice.',
      },
      {
        id: 'scroll', name: 'Scroll', file: 'race/scroll.eligian', files: ['scroll.html', 'story.html', ...RACE],
        card: 'The page moves the story, both ways.',
        tip: 'Scroll over the race. Then scroll back up, and the hare runs backwards.',
        shows: 'The scroll position as the clock. Nothing plays by itself.',
      },
      {
        id: 'keys', name: 'Keys', file: 'race/keys.eligian', files: ['keys.html', 'story.html', ...RACE], keys: true,
        card: 'One step for each press of an arrow.',
        tip: 'Press the right and left arrow keys. Home and End jump to the start and the finish.',
        shows: 'The arrow keys as the clock, two seconds a step, as in a slide deck.',
      },
    ],
  },
];

export const EXAMPLES = GROUPS.flatMap(({ examples }) => examples);

// ---- Code -------------------------------------------------------------------

const rules = (...patterns) => rulesOf({ patterns: patterns.map(([name, match]) => ({ name, match })) });
const COMMENT = ['comment', '/\\*[\\s\\S]*?\\*/|//.*$'];
const STRING = ['string', '"(?:[^"\\\\\\n]|\\\\.)*"|\'(?:[^\'\\\\\\n]|\\\\.)*\'|`(?:[^`\\\\]|\\\\.)*`'];
const NUMBER = ['constant', '(?<![\\w#-])-?(?:\\d+\\.?\\d*|\\.\\d+)(?:[a-z]+\\b|%)?'];

/** How VS Code colours the other files of an example, by their extension */
const OTHERS = {
  '.html': rules(
    ['comment', '<!--[\\s\\S]*?-->'],
    ['tag', '</?[\\w-]+|/?>'],
    ['string', '"[^"]*"'],
    ['property', '(?<![\\w-])[\\w-]+(?==")']
  ),
  '.css': rules(
    ['comment', '/\\*[\\s\\S]*?\\*/'],
    STRING,
    ['control', '@[\\w-]+'],
    ['constant', '#[0-9a-fA-F]{3,8}\\b(?=[^{}]*[;}])'],
    ['property', '(?<![\\w-])--?[\\w-]+|(?<![\\w-])[a-z][\\w-]*(?=\\s*:[^{}]*[;}])'],
    NUMBER,
    ['function', '(?<![\\w-])[a-z-]+(?=\\()'],
    ['selector', '[.#:]{0,2}[a-zA-Z][\\w-]*(?=[^{};]*\\{)']
  ),
  '.ts': rules(
    COMMENT,
    STRING,
    ['control', '\\b(?:import|export|from|return|if|else|for|of|while|break|continue|await|throw|try|catch|finally|as)\\b'],
    ['tag', '\\b(?:const|let|var|function|class|interface|type|extends|implements|abstract|private|protected|public|readonly|static|new|this|super|async|void|null|undefined|true|false|typeof|in)\\b|=>'],
    ['type', '\\b[A-Z][\\w]*\\b|(?<=: )(?:string|number|boolean|unknown|never)\\b'],
    NUMBER,
    ['function', '(?<![\\w$])[a-z_$][\\w$]*(?=\\()'],
    ['property', '(?<![\\w$])[a-zA-Z_$][\\w$]*']
  ),
  '.json': rules(['property', '"[^"\\n]*"(?=\\s*:)'], STRING, NUMBER, ['tag', '\\b(?:true|false|null)\\b']),
  '.frag': rules(
    COMMENT,
    ['control', '^#.*$|\\b(?:return|if|else|for|discard)\\b'],
    ['tag', '\\b(?:void|float|int|bool|vec[234]|mat[234]|sampler2D|uniform|varying|attribute|const|precision|highp|mediump|in|out)\\b'],
    NUMBER,
    ['function', '(?<!\\w)[a-z]\\w*(?=\\()'],
    ['property', '(?<!\\w)[a-zA-Z_]\\w*']
  ),
};
const otherColour = classFrom([
  ['comment', 'c'], ['string', 's'], ['constant', 'n'], ['control', 't'], ['tag', 'k'],
  ['type', 'y'], ['function', 'f'], ['selector', 'l'], ['property', 'v'],
]);

const LANGUAGES = { '.eligian': 'Eligian', '.html': 'HTML', '.css': 'CSS', '.ts': 'TypeScript', '.json': 'JSON', '.frag': 'GLSL' };

/**
 * When every line of a program runs, from the map that `--eligian-map` writes: for each line the
 * [timeline, from, to] of the events it belongs to, without `to` for one that stays.
 */
function timesOf(code, map) {
  const times = new Map();
  for (const { kind, name, location, timelineUri, duration } of Object.values(map.actions)) {
    if (kind !== 'timeline' || name === 'timeline-lifecycle') continue;
    const start = code.split('\n').slice(0, location.line - 1).join('\n').length + 1 + location.column - 1;
    const lines = code.slice(start, start + location.length).trimEnd().split('\n').length;
    for (let line = location.line; line < location.line + lines; line++) {
      const all = times.get(line) ?? times.set(line, new Set()).get(line);
      all.add(JSON.stringify([timelineUri, duration.start, duration.end ?? null]));
    }
  }
  return line => {
    const all = times.get(line);
    return all ? ` data-runs="${escapeHtml(`[${[...all].join(',')}]`)}"` : '';
  };
}

const LANES = [[/hare|asleep|naps|runs|sprints/i, 'hare'], [/tortoise|walks|wins/i, 'tortoise']];

// ---- The pages ---------------------------------------------------------------

/** The race as a picture on a card: the scene at one moment, which moves under the mouse */
const raceThumb = (scene, { hare, tortoise, asleep }, badge) =>
  `<div class="thumb race${asleep ? ' asleep' : ''}" style="--hare-at:${hare};--tortoise-at:${tortoise}">${scene}${badge}</div>`;

const PLAY = '<svg viewBox="0 0 20 20"><path d="M4 2.5v15l13-7.5z"/></svg>';
const RACE_CARDS = {
  play: [{ hare: 116, tortoise: 62 }, `<span class="badge b-play">${PLAY}</span>`],
  film: [{ hare: 232, tortoise: 310, asleep: true }, '<span class="badge b-film">The tortoise kept walking.</span>'],
  aloud: [{ hare: 232, tortoise: 268, asleep: true }, '<span class="badge b-aloud"><b>The tortoise</b> kept walking.</span>'],
  scroll: [{ hare: 232, tortoise: 186, asleep: true }, '<span class="badge b-scroll"></span>'],
  keys: [{ hare: 309, tortoise: 444 }, `<span class="badge b-keys"><i>${PLAY}</i><i>${PLAY}</i></span>`],
};

/**
 * @param examples the folder with the examples
 * @param mapOf gives the Eligian map of a program
 * @param grammar the TextMate grammar of the VS Code extension
 * @param inEditor gives the class of a scope in the editor window
 * @param repository the address of the examples folder on GitHub
 */
export function examplePages({ examples, mapOf, grammar, inEditor, repository }) {
  const read = file => readFileSync(path.join(examples, file), 'utf8').replaceAll('\r\n', '\n').trimEnd();
  const eligian = rulesOf(grammar);
  const scene = read('race/scene.html')
    .replace(/<!--[\s\S]*?-->\s*/, '')
    .replace(/ role="img" aria-label="[^"]*"/, ' aria-hidden="true"')
    .replace('id="hare"', 'class="hare"')
    .replace('id="tortoise"', 'class="tortoise"');
  const race = read('race/race.css')
    .match(/\/\* The animals\.[\s\S]*?(?=\n\/\* Play)/)[0]
    .replaceAll('#hare', '.hare')
    .replaceAll('#tortoise', '.tortoise')
    .replaceAll('.asleep ', '&.asleep ')
    // On the site these are the names of colours
    .replace(/--(hare|tortoise)\b/g, '--$1-at');
  const keyframes = race.match(/@keyframes[^\n]*\n/g).join('');

  const colour = (code, extension) =>
    extension === '.eligian' ? highlight(code, eligian, inEditor) : highlight(code, OTHERS[extension], otherColour);

  const card = example => {
    const thumb = RACE_CARDS[example.id] ? raceThumb(scene, ...RACE_CARDS[example.id]) : `<div class="thumb">${example.art}</div>`;
    return `<a class="card" href="${example.id}/">${thumb}<div><h3>${example.name}</h3><p>${example.card}</p></div></a>`;
  };

  const index = `<a class="skip" href="#text">Skip to the examples</a>
<header>
  ${mainNav('../', 'examples')}
</header>
<main id="text" class="index" tabindex="-1">
  <h1 class="bars"><span>Small programs,</span> <span>one idea</span> <span>each.</span></h1>
  <p class="lead">Play one, read the lines that light up, and take the source with you.</p>
${GROUPS.map(
  ({ title, text, examples: list }, i) => `  <section class="lane lane-${i}">
    <h2>${title}</h2>
    <p>${text}</p>
    <div class="cards of-${list.length}">
      ${list.map(card).join('\n      ')}
    </div>
  </section>`
).join('\n')}
</main>`;

  const page = (example, group) => {
    const folder = path.posix.dirname(example.file);
    const name = path.posix.basename(example.file);
    const code = read(example.file);
    const runs = timesOf(code, mapOf(example));
    const lines = code.split('\n');

    // Beside the program: its timelines, without their indentation. Long lines wrap under their start.
    const first = lines.findIndex(line => /^timeline /.test(line));
    const beside = lines
      .slice(first)
      .map((line, i) => {
        const lane = LANES.find(([what]) => what.test(line.replace(/target "[^"]*"/, '')))?.[1];
        const classes = [lane, /^timeline .* using /.test(line) && 'using'].filter(Boolean).join(' ');
        const deep = line.match(/^ */)[0].length;
        const text = escapeHtml(line.trim()).replace(/^(at \S+)/, '<b>$1</b>');
        return `<li${classes ? ` class="${classes}"` : ''} style="--in:${deep}"${runs(first + i + 1)}>${text}</li>`;
      })
      .join('\n');

    const files = [name, ...example.files].map((file, i) => {
      const extension = path.extname(file);
      const text = read(`${folder}/${file}`);
      const html = colour(text, extension)
        .split('\n')
        .map((line, n) => `<li${i === 0 ? runs(n + 1) : ''}>${line}</li>`)
        .join('\n');
      return { file, extension, html };
    });

    return `<a class="skip" href="#text">Skip to the example</a>
<header>
  ${mainNav('../../', 'examples')}
</header>
<main id="text" tabindex="-1">
  <div class="head"><h1 class="bars"><span>${example.name}${example.by ?? ''}</span></h1><a href="../">All examples</a></div>
  <nav class="tabs" aria-label="${group.title}">
    ${group.examples.map(({ id, name: tab }) => `<a href="../${id}/"${id === example.id ? ' aria-current="page"' : ''}>${tab}</a>`).join('\n    ')}
  </nav>
  <div class="pane">
    <iframe id="run" class="tile" src="run/" title="${example.name}, running" allow="autoplay; fullscreen"${example.keys ? ' data-keys' : ''}${/ using (raf|video|audio)/.test(code) ? ' data-plays' : ''}></iframe>
    <section class="code" aria-label="The timeline">
      <h2>${name} <button type="button" data-source>Source</button></h2>
      <ol tabindex="0">
${beside}
      </ol>
    </section>
  </div>
  <div class="about">
    <section><h2>Try this</h2><p>${example.tip}</p></section>
    <section><h2>What it shows</h2><p>${example.shows}</p></section>
  </div>
</main>
<dialog id="source" aria-label="The source of ${example.name}">
  <div class="tab"><div role="tablist" aria-label="Files">${files
    .map(
      ({ file, extension }, i) =>
        `<button type="button" role="tab" id="tab-${i}" aria-controls="file-${i}" aria-selected="${i === 0}"${i ? ' tabindex="-1"' : ''} data-language="${LANGUAGES[extension]}" data-file="${file}">${extension === '.eligian' ? '<img src="../../icon.svg" alt="" width="16" height="16">' : ''}${file}</button>`
    )
    .join('')}</div><button type="button" data-close aria-label="Close"><svg viewBox="0 0 16 16" aria-hidden="true"><path d="m3 3 10 10M13 3 3 13"/></svg></button></div>
  <p class="path">examples <i>›</i> ${folder} <i>›</i> <span>${name}</span></p>
${files
  .map(({ html }, i) => `  <ol id="file-${i}" role="tabpanel" aria-labelledby="tab-${i}" tabindex="0"${i ? ' hidden' : ''}>${html}</ol>`)
  .join('\n')}
  <div class="status"><span></span><a href="${repository}/${folder}">GitHub</a><b>Eligian</b></div>
</dialog>`;
  };

  return {
    index,
    raceCss: `${keyframes}.race {\n${race.replace(/@keyframes[^\n]*\n/g, '')}\n}`,
    pages: GROUPS.flatMap(group => group.examples.map(example => ({ ...example, body: page(example, group) }))),
  };
}
