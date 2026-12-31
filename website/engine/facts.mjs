// What the written texts of the page claim about the engine, each with the recording that shows it.
// The panels are recorded, but these sentences are not: when Eligius changes, a sentence can become
// wrong while every panel is right. record.mjs checks them, so the build of the website does too.
const clocksOf = ({ names }) => names.providers.filter(name => name.endsWith('Source'));
const near = (a, b) => Math.abs(a - b) < 1e-6;
const runs = entries => entries.filter(({ kind }) => kind === 'run');
const text = entries => entries.map(({ action, phase }) => `${action} ${phase}`).join(', ');
const goTick = ({ ticks }) => ticks.find(({ runs }) => text(runs).includes('#go start'));

/** The id of a text in layout.html, the words that claim something, and whether they are true */
const FACTS = [
  ['say-typo', 'nothing starts at all', ({ refused }) => refused.includes('Unknown operation')],
  ['say-typo', 'what you probably meant', ({ refused }) => refused.includes("Did you mean 'selectElement'")],
  ['say-open', 'It ends when the timeline is left', ({ destroyed }) => text(runs(destroyed)) === '#sun end'],
  ['say-clocks', 'There are four', recording => clocksOf(recording).length === 4],
  ['say-raf', 'ten times a second', ({ ticks }) => ticks.every(({ from, to }) => near(to - from, 0.1))],
  ['say-nap', 'almost four seconds', ({ nap }) => nap.to - nap.from > 3.5 && nap.to - nap.from < 4],
  ['say-nap', 'no pin is missed', ({ nap, actions }) => {
    const inside = at => at !== null && at > nap.from && at <= nap.to;
    return nap.runs.length === actions.flatMap(({ start, end }) => [start, end]).filter(inside).length;
  }],
  ['say-tick', 'from 2.9 to 3 seconds', recording => near(goTick(recording).from, 2.9) && near(goTick(recording).to, 3)],
  ['say-end', 'Ends go first', recording => text(goTick(recording).runs) === '#ready end, #go start'],
  ['say-loop-track', 'Two medals', ({ prizes }) => prizes.operations.filter(({ name }) => name === 'selectElement').length === 2],
  ['say-error', 'The tortoise rides on', ({ derailed }) => text(derailed.later) === '#tortoise start'],
  ['say-event', 'The timeline is complete', ({ end }) => end[0].name === 'timeline-complete' && end.some(({ action }) => action === 'prizes')],
  ['say-language', 'Every label asks for its own words again', ({ click, locales }) =>
    click.filter(({ name }) => name === 'request-translation').length === Object.keys(Object.values(locales)[0]).length],
  ['say-message', 'the answer comes back the same way', ({ windows }) =>
    windows.talk.map(({ who, name }) => `${who} ${name}`).join(', ') === 'here sendMessage, there message, there sendMessage, here message'],
  ['say-list', 'What isn’t on it doesn’t come in', ({ windows }) => windows.dropped.includes('not declared here')],
  ['say-list', 'still hears the last question', ({ windows }) => windows.late.args[0] === windows.talk[0].args[1]],
  ['say-reconcile', 'last one first. Then it starts what does', ({ jump }) =>
    text(runs(jump)) === '#tortoise end, #hare end, #go end, #ready start'],
];

/** Throws when a text of the page is not (or no longer) what the engine does */
export function checkFacts(recording, layout) {
  const wrong = FACTS.flatMap(([id, words, isTrue]) => {
    const said = new RegExp(`<div id="${id}">(.*?)</div>`, 's').exec(layout)?.[1].replace(/<[^>]+>/g, ' ') ?? '';
    if (!said.includes(words)) return [`#${id} no longer says "${words}": change its row in facts.mjs too`];
    return isTrue(recording) ? [] : [`#${id} says "${words}"`];
  });
  // Every clock has its place on the turntable, with its name
  for (const clock of clocksOf(recording)) {
    if (!new RegExp(`<div id="clock-\\w+" class="label"><code>${clock}</code>`).test(layout)) {
      wrong.push(`the turntable of chapter 2 has no ${clock}`);
    }
  }
  if (wrong.length) {
    throw new Error(`The texts of the engine page (layout.html) do not fit Eligius ${recording.eligius}:\n  ${wrong.join('\n  ')}`);
  }
}
