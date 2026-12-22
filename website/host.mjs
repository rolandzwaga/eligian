// The website's host module: one controller that hands the engine's position to CSS.
//
// Everything that moves on the page is a function of `--t` (the position of the page, seconds)
// or `--race` (the race's own time, which later acts rewind and play again), so it runs
// backwards as well as forwards. The controller also makes the timeline strip draggable and plays the story
// in real time by scrolling it; any scroll, touch or key of the visitor takes over.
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

    let now = 0;
    const show = position => {
      now = position;
      const race = raceAt(position);
      page.style.setProperty('--t', position.toFixed(3));
      page.style.setProperty('--race', race.toFixed(3));
      seekbar.value = String(race);
      seekbar.setAttribute('aria-valuetext', `${Math.round(race)} seconds`);
      clock.textContent = `${race.toFixed(1)}s`;
    };
    this.cleanups.push(eventbus.on('timeline-time', show));

    let frame = 0;
    const setPlaying = playing => {
      page.classList.toggle('playing', playing);
      for (const toggle of toggles) {
        toggle.setAttribute('aria-label', playing ? 'Pause the story' : 'Play the story');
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

    for (const toggle of toggles) listen(toggle, 'click', () => (frame ? pause() : play()));
    listen(seekbar, 'input', () => {
      pause();
      goTo(pageAt(Number(seekbar.value)));
    });
    for (const act of page.querySelectorAll('.acts button')) listen(act, 'click', pause);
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

export const controllers = { Playhead };
