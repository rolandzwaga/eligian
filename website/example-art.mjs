// The pictures on the cards of /examples/ for the examples that are not the race: the cast of
// examples/cast, put in a scene. Every one is 800 by 520.
import { readFileSync } from 'node:fs';
import path from 'node:path';

/** @param cast the folder with the drawings of the animals */
export function cardArt(cast) {
  const animal = name => readFileSync(path.join(cast, `${name}.svg`), 'utf8').replace(/<\/?svg[^>]*>/g, '').replace(/\s+/g, ' ').trim();
  const [hare, nap, tortoise] = ['hare', 'nap', 'tortoise'].map(animal);
  const put = (art, x, y, scale = 1, more = '') => `<g transform="translate(${x} ${y}) scale(${scale}) ${more}">${art}</g>`;
  const text = (x, y, size, fill, words, more = '') => `<text x="${x}" y="${y}" font-size="${size}" fill="${fill}" font-family="Sansita, sans-serif" font-weight="800" ${more}>${words}</text>`;
  const middle = 'text-anchor="middle"';
  const bar = (x, height, fill) => `<rect x="${x}" y="${430 - height}" width="46" height="${height}" rx="6" fill="${fill}"/>`;
  const flag = (x, colours) => colours.map((colour, i) => `<rect x="${x}" y="${366 + i * 17}" width="76" height="17" fill="${colour}"/>`).join('');

  const scenes = {
    globe: `<circle cx="400" cy="270" r="196" fill="#4640b8"/><path fill="#a5b4fc" d="M262 150C300 110 372 92 398 108 420 130 372 158 380 190 350 214 300 200 286 236 258 242 232 220 236 192ZM430 200C476 160 552 178 572 222 598 288 562 340 520 372 486 384 480 338 456 318 420 300 408 232 430 200ZM300 320C340 300 380 326 372 366 366 408 340 440 318 432 288 404 276 344 300 320Z"/><path fill="none" stroke="#fbbf24" stroke-width="7" stroke-dasharray="4 16" stroke-linecap="round" d="M290 196Q430 60 512 300"/><circle cx="290" cy="196" r="13" fill="#f9a8d4"/><circle cx="512" cy="300" r="13" fill="#67e8f9"/>${put(hare, 205, 160, 0.8)}${put(tortoise, 620, 290)}`,
    cards: `<g transform="rotate(-9 230 270)"><rect x="130" y="130" width="200" height="280" rx="26" fill="#fff"/>${put(hare, 226, 324)}</g><g transform="rotate(9 570 270)"><rect x="470" y="130" width="200" height="280" rx="26" fill="#a5b4fc"/>${put(nap, 562, 310, 0.85)}</g><rect x="284" y="84" width="232" height="324" rx="28" fill="#fbbf24"/>${put(tortoise, 396, 290, 1.25)}`,
    lottie: `${[0.18, 0.35, 0.6, 1].map((opacity, i) => `<g opacity="${opacity}">${put(tortoise, 150 + i * 160, 320 - Math.round(Math.sin(i * 1.05) * 90), 1.15, `rotate(${[-14, -8, 8, 14][i]})`)}</g>`).join('')}<rect x="90" y="428" width="620" height="12" rx="6" fill="#ffffff33"/><rect x="90" y="428" width="540" height="12" rx="6" fill="#fbbf24"/><circle cx="630" cy="434" r="19" fill="#fbbf24"/>`,
    deck: `<rect x="230" y="84" width="490" height="352" rx="24" fill="#fff"/>${text(272, 168, 52, '#1e1b4b', 'Take a nap')}<rect x="272" y="196" width="230" height="14" rx="7" fill="#a5b4fc"/><rect x="272" y="226" width="170" height="14" rx="7" fill="#a5b4fc"/>${put(nap, 480, 402, 1.3)}${['Start', 'The lead', 'The nap', 'The finish'].map((name, i) => `<rect x="56" y="${100 + i * 84}" width="150" height="62" rx="31" fill="${i === 2 ? '#fbbf24' : '#4640b8'}"/>${text(131, 140 + i * 84, 28, i === 2 ? '#1e1b4b' : '#fff', name, middle)}`).join('')}`,
    quiz: `${text(400, 122, 66, '#fff', 'Who wins?', middle)}<rect x="90" y="176" width="296" height="250" rx="30" fill="#4640b8"/>${put(hare, 226, 384, 1.25)}<rect x="414" y="176" width="296" height="250" rx="30" fill="#fff" stroke="#fbbf24" stroke-width="12"/>${put(tortoise, 552, 372, 1.6)}<circle cx="694" cy="190" r="34" fill="#fbbf24"/><path fill="none" stroke="#1e1b4b" stroke-width="9" stroke-linecap="round" stroke-linejoin="round" d="M679 191l11 12 20-25"/>`,
    live: `<rect x="70" y="70" width="450" height="330" rx="24" fill="#4640b8"/><rect x="110" y="150" width="150" height="62" rx="10" fill="#f9a8d4"/><rect x="110" y="258" width="330" height="62" rx="10" fill="#fbbf24"/>${text(284, 198, 48, '#fff', '3')}${text(462, 306, 48, '#fff', '8')}<rect x="560" y="130" width="180" height="320" rx="30" fill="#fff" stroke="#1e1b4b" stroke-width="12"/><rect x="584" y="170" width="132" height="110" rx="18" fill="#fce7f3"/>${put(hare, 655, 262, 0.55)}<rect x="584" y="300" width="132" height="110" rx="18" fill="#cffafe" stroke="#fbbf24" stroke-width="8"/>${put(tortoise, 650, 385, 0.6)}`,
    chart: `${[330, 220, 0, 0, 200].map((height, i) => (height ? bar(112 + i * 120, height, '#f9a8d4') : '')).join('')}${[0, 1, 2, 3, 4].map(i => bar(162 + i * 120, 110, '#22b8cf')).join('')}<rect x="90" y="430" width="620" height="8" rx="4" fill="#a5b4fc"/>`,
    languages: `<path fill="#fff" d="M120 76h560a34 34 0 0 1 34 34v126a34 34 0 0 1-34 34H480l-40 52-8-52H120a34 34 0 0 1-34-34V110a34 34 0 0 1 34-34Z"/>${text(400, 156, 46, '#1e1b4b', 'Ik ben misschien traag,', middle)}${text(400, 214, 46, '#1e1b4b', 'maar ik stop nooit.', middle)}${put(tortoise, 370, 452, 1.5)}${flag(590, ['#ae1c28', '#fff', '#21468b'])}${flag(680, ['#111', '#d00', '#ffce00'])}<rect x="586" y="362" width="84" height="59" rx="6" fill="none" stroke="#fbbf24" stroke-width="8"/>`,
  };
  return name => `<svg viewBox="0 0 800 520" preserveAspectRatio="xMidYMid slice" aria-hidden="true">${scenes[name]}</svg>`;
}
