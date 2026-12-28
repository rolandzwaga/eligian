// The website's host module: one controller that hands the engine's position to CSS.
//
// Everything that moves on the page is a function of `--t` (the position of the page, seconds)
// or `--race` (the race's own time, which later acts rewind and play again), so it runs
// backwards as well as forwards. The controller also makes the timeline strip draggable and plays the story
// in real time by scrolling it; any scroll, touch or key of the visitor takes over.
// A second controller, at the end, keeps what the labels do not reach in the page's language.

// The build puts a script in the head that picks the animated or the still version before the
// first paint (build.mjs). The preview of the VS Code extension and `eligian dev` run the program
// without that head, so there it is picked here, and the link to the animated version switches in
// place. website/index.eligian itself, before the build filled in the cues, stays the plain page.
function pickVersion() {
  const root = document.documentElement;
  if (root.matches('.motion, .still') || !document.querySelector('#script li')) return;
  const still = globalThis.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
  root.classList.add(still ? 'still' : 'motion');
  document.addEventListener(
    'click',
    event => {
      if (!event.target.closest('#animate')) return;
      event.preventDefault();
      event.stopPropagation();
      root.classList.replace('still', 'motion');
    },
    { capture: true }
  );
}

class Playhead {
  name = 'Playhead';
  duration = 0;
  keys = [];
  scroller = null;
  cleanups = [];

  init(operationData) {
    this.duration = operationData.duration;
    // "0:0 36:36 39:8": at page time 36 the race is at 36, at 39 back at 8, …
    this.keys = operationData.race.split(' ').map(key => key.split(':').map(Number));
    this.scroller = operationData.selectedElement[0];
  }

  attach(eventbus) {
    const scroller = this.scroller;
    const page = scroller.closest('#page');
    const find = selector => page.querySelector(selector);
    const seekbar = find('#seekbar');
    const clock = find('#clock');
    const toggles = [...page.querySelectorAll('[data-play]')];
    const length = () => scroller.scrollHeight - scroller.clientHeight;
    const goTo = seconds => {
      scroller.scrollTop = (seconds / this.duration) * length();
    };
    const listen = (target, type, handler, options) => {
      target.addEventListener(type, handler, options);
      this.cleanups.push(() => target.removeEventListener(type, handler, options));
    };

    const pieces = this.keys.slice(1).map((to, i) => ({ from: this.keys[i], to }));
    const raceAt = position => {
      const piece = pieces.find(({ to }) => position <= to[0]);
      if (!piece) return this.keys[this.keys.length - 1][1];
      const { from, to } = piece;
      return from[1] + ((position - from[0]) / (to[0] - from[0])) * (to[1] - from[1]);
    };
    // The strip shows the race. A race time belongs to the nearest part of the page that plays it
    // at normal speed: this act if it does, else the first one.
    const pageAt = race => {
      const places = pieces
        .filter(({ from, to }) => to[0] - from[0] === to[1] - from[1])
        .filter(({ from, to }) => race >= from[1] && race <= to[1])
        .map(({ from }) => from[0] + race - from[1]);
      return places.sort((a, b) => Math.abs(a - now) - Math.abs(b - now))[0] ?? now;
    };

    const text = (key, values) => eventbus.request('request-translation', key, values);
    let now = 0;
    const show = position => {
      now = position;
      const race = raceAt(position);
      page.style.setProperty('--t', position.toFixed(3));
      page.style.setProperty('--race', race.toFixed(3));
      seekbar.value = String(race);
      seekbar.setAttribute('aria-valuetext', text('strip.seconds', { seconds: Math.round(race) }));
      clock.textContent = `${race.toFixed(1)}s`;
    };
    this.cleanups.push(eventbus.on('timeline-time', show));

    let frame = 0;
    const setPlaying = playing => {
      page.classList.toggle('playing', playing);
      for (const toggle of toggles) {
        toggle.setAttribute('aria-label', text(playing ? 'strip.pause' : 'strip.play'));
      }
    };
    const pause = () => {
      cancelAnimationFrame(frame);
      frame = 0;
      setPlaying(false);
    };
    const play = () => {
      let position = now >= this.duration - 0.05 ? 0 : now;
      let last = performance.now();
      const step = time => {
        position += Math.max(0, time - last) / 1000;
        last = time;
        goTo(Math.min(position, this.duration));
        if (position >= this.duration) pause();
        else frame = requestAnimationFrame(step);
      };
      setPlaying(true);
      frame = requestAnimationFrame(step);
    };
    this.cleanups.push(pause);
    this.cleanups.push(
      eventbus.on('language-change', () => {
        setPlaying(frame !== 0);
        show(now);
      })
    );

    for (const toggle of toggles) listen(toggle, 'click', () => (frame ? pause() : play()));
    listen(seekbar, 'input', () => {
      pause();
      goTo(pageAt(Number(seekbar.value)));
    });
    for (const act of page.querySelectorAll('.acts button')) listen(act, 'click', pause);

    // The source of this page, in an editor window. The story waits, and goes on when it closes.
    // The lines that are playing are marked, as the preview of the VS Code extension does.
    const source = find('#source');
    const code = source.querySelector('ol');
    const moving = () => document.documentElement.classList.contains('motion');
    let goesOn = false;
    const open = () => {
      goesOn = frame !== 0;
      pause();
      let running = null;
      for (const line of code.querySelectorAll('[data-from]')) {
        const { from, to } = line.dataset;
        const on = moving() && now >= Number(from) && now < Number(to);
        line.classList.toggle('running', on);
        if (on) running = line;
      }
      source.querySelector('.status span').textContent = moving()
        ? text('source.running', { seconds: now.toFixed(1) })
        : '';
      source.showModal();
      if (running) code.scrollTop = running.offsetTop - code.offsetTop - code.clientHeight / 2;
    };
    for (const button of page.querySelectorAll('[data-source]')) listen(button, 'click', open);
    listen(source, 'click', ({ target }) => {
      // Outside the window is the dialog's backdrop
      if (target === source || target.closest('[data-close]')) source.close();
    });
    listen(source, 'close', () => {
      if (goesOn) play();
      goesOn = false;
    });
    for (const type of ['wheel', 'touchmove']) listen(scroller, type, pause, { passive: true });
    listen(page, 'keydown', event => {
      if (!event.target.closest('button, a')) pause();
    });
    // The page itself does not scroll, so the scroller needs the focus for the arrow keys
    scroller.focus({ preventScroll: true });
  }

  detach() {
    for (const cleanup of this.cleanups.splice(0)) cleanup();
  }
}

// What the labels do not reach when the language changes: the page's own language, title,
// description and canonical address (every language can be linked to and found, `?lang=fr`). It
// also opens and closes the menu of the languages; the buttons in it are Eligius'
// LanguageController, and the bundle keeps the choice in the address and for the next visit.
class PageLanguage {
  name = 'PageLanguage';
  menu = null;
  cleanups = [];

  init(operationData) {
    this.menu = operationData.selectedElement[0];
    pickVersion();
  }

  attach(eventbus) {
    const { menu } = this;
    const root = document.documentElement;
    const first = menu.querySelector('button').value;
    const show = () => {
      const code = eventbus.request('request-current-language');
      root.lang = code;
      document.title = eventbus.request('request-translation', 'page.title');
      document
        .querySelector('meta[name="description"]')
        ?.setAttribute('content', eventbus.request('request-translation', 'page.description'));
      const canonical = document.querySelector('link[rel="canonical"]');
      if (canonical) {
        const query = code === first ? '' : `?lang=${code.split('-')[0]}`;
        canonical.href = canonical.href.split('?')[0] + query;
      }
      root.classList.remove('translating');
    };
    this.cleanups.push(eventbus.on('language-change', show));
    show();

    const button = document.querySelector('#language');
    const place = () => {
      const { bottom, right } = button.getBoundingClientRect();
      menu.style.top = `${bottom + 4}px`;
      menu.style.right = `${root.clientWidth - right}px`;
    };
    const close = () => menu.hidePopover?.();
    menu.addEventListener('beforetoggle', place);
    menu.addEventListener('click', close);
    window.addEventListener('resize', close);
    this.cleanups.push(() => {
      menu.removeEventListener('beforetoggle', place);
      menu.removeEventListener('click', close);
      window.removeEventListener('resize', close);
    });
  }

  detach() {
    for (const cleanup of this.cleanups.splice(0)) cleanup();
  }
}

export const controllers = { Playhead, PageLanguage };
