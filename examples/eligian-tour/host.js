// Eligian Tour — host module (the extensions import in tour.eligian).
// Eligius resource registrations: the exported objects carry the names the
// extensions block declares (operation stampTime, function shout, controller
// Languages, renderer Orbit). esbuild bundles this file for --bundle, dev, smoke and the preview.
//
// Orbit is a canvas 2D renderer: a circle and a moon dot at the `angle`
// parameter (degrees, animated by the timeline). It projects one named
// pinned-label anchor, "moon", the dot's position on the canvas.
export const operations = {
  stampTime(operationData) {
    const el = document.querySelector(operationData.selector);
    if (el) el.textContent = new Date().toLocaleTimeString();
    return operationData;
  },
};

/**
 * The language buttons of the hub (#languages). The labels follow the engine's
 * language-change event by themselves; this keeps the document in step (its
 * language, title and address), marks the current button and remembers the
 * choice. The website's landing page uses the same storage key and `?lang=`.
 */
class Languages {
  name = 'Languages';
  buttons = [];
  stop = null;

  init(operationData) {
    this.buttons = [...operationData.selectedElement[0].querySelectorAll('button')];
  }

  attach(eventbus) {
    const show = (code) => {
      const current = this.buttons.find((button) => button.value === code);
      if (!current) return;
      for (const button of this.buttons) {
        if (button === current) button.setAttribute('aria-current', 'true');
        else button.removeAttribute('aria-current');
      }
      const { lang } = current;
      document.documentElement.lang = lang;
      document.title = eventbus.request('request-translation', 'page.title') ?? document.title;
      const description = eventbus.request('request-translation', 'page.description');
      if (description) {
        document.querySelector('meta[name="description"]')?.setAttribute('content', description);
      }
      const query = new URLSearchParams(location.search);
      if (current === this.buttons[0]) query.delete('lang');
      else query.set('lang', lang);
      const canonical = document.querySelector('link[rel="canonical"]');
      if (canonical) {
        canonical.href = canonical.href.split('?')[0] + (query.has('lang') ? `?lang=${lang}` : '');
      }
      try {
        const search = String(query) && `?${query}`;
        if (search !== location.search) {
          history.replaceState(history.state, '', location.pathname + search + location.hash);
        }
        if (query.has('lang') || localStorage.getItem('language')) {
          localStorage.setItem('language', lang);
        }
      } catch {
        // No storage: the choice lasts as long as the page
      }
    };
    this.stop = eventbus.on('language-change', show);

    // The language of the address, or else of the last visit
    let wanted = new URLSearchParams(location.search).get('lang');
    try {
      wanted ??= localStorage.getItem('language');
    } catch {}
    const first = this.buttons.find((button) => button.lang === wanted) ?? this.buttons[0];
    if (first === this.buttons[0]) show(first.value);
    else eventbus.broadcast('language-change', [first.value]);
  }

  detach() {
    this.stop?.();
    this.stop = null;
  }
}

/**
 * The handle of the chapter's progress bar: drag it, or press the arrow keys on it, and the chapter
 * follows. The engine's ProgressbarController fills the bar (the handle sits at the end of the fill);
 * this one turns a pointer or a key into timeline-seek-request. A drag pauses the chapter and plays
 * on afterwards, unless it was paused before. Attached once in init, for every chapter.
 */
class Scrubber {
  name = 'Scrubber';
  element = null;
  cleanups = [];

  init(operationData) {
    this.element = operationData.selectedElement[0];
  }

  attach(eventbus) {
    const { element } = this;
    let duration = 0;
    let position = 0;
    let playing = false;
    let ended = false;

    const show = (seconds) => {
      position = seconds;
      const total = Math.round(duration);
      element.setAttribute('aria-valuemax', String(total));
      element.setAttribute('aria-valuenow', String(Math.min(Math.round(seconds), total)));
      const text = eventbus.request('request-translation', 'scrubber.time', {
        seconds: Math.round(seconds),
        total,
      });
      if (text) element.setAttribute('aria-valuetext', text);
    };

    // One seek at a time: while the engine works on one, only the newest position waits
    let seeking = false;
    let wanted = null;
    let target = 0;
    /** Where the chapter is, or is on its way to */
    const heading = () => wanted ?? (seeking ? target : position);
    const seek = (seconds) => {
      wanted = Math.round(Math.min(Math.max(seconds, 0), duration) * 10) / 10;
      if (!seeking) next();
    };
    const next = () => {
      if (wanted === null) return;
      target = wanted;
      wanted = null;
      seeking = true;
      ended = false;
      eventbus.broadcast('timeline-seek-request', [target]);
    };

    const on = (event, handler) => this.cleanups.push(eventbus.on(event, handler));
    on('timeline-duration', (read) => {
      duration = read?.() ?? duration;
      show(position);
    });
    on('timeline-current-timeline-change', () => {
      seeking = false;
      wanted = null;
      playing = false;
      ended = false;
    });
    on('timeline-time', show);
    on('language-change', () => show(position));
    on('timeline-play', () => {
      playing = true;
      ended = false;
    });
    on('timeline-pause', () => {
      playing = false;
    });
    on('timeline-complete', () => {
      ended = true;
    });
    on('timeline-seeked', () => {
      seeking = false;
      next();
    });
    duration = eventbus.request('timeline-duration-request') ?? 0;

    const listen = (type, handler) => {
      element.addEventListener(type, handler);
      this.cleanups.push(() => element.removeEventListener(type, handler));
    };
    let drag = null;
    const at = (x) => {
      const { left, width } = element.getBoundingClientRect();
      return ((x - left) / width) * duration;
    };
    const release = () => {
      if (!drag) return;
      const { resume } = drag;
      drag = null;
      delete element.dataset.dragging;
      if (resume && heading() < duration - 0.1) {
        eventbus.broadcast('timeline-play-request', []);
      }
    };
    listen('pointerdown', (event) => {
      if (event.button !== 0 || !(duration > 0)) return;
      event.preventDefault();
      const { left, width } = element.getBoundingClientRect();
      const handle = left + (position / duration) * width;
      // Grabbed at its edge, the handle stays where it is; elsewhere on the bar it jumps
      const grabbed = Math.abs(event.clientX - handle) <= 14;
      drag = { offset: grabbed ? event.clientX - handle : 0, resume: playing || ended };
      element.setPointerCapture(event.pointerId);
      element.dataset.dragging = '';
      eventbus.broadcast('timeline-pause-request', []);
      if (!grabbed) seek(at(event.clientX));
    });
    listen('pointermove', (event) => {
      if (drag) seek(at(event.clientX - drag.offset));
    });
    listen('pointerup', release);
    listen('pointercancel', release);
    listen('keydown', (event) => {
      const steps = { ArrowLeft: -2, ArrowDown: -2, ArrowRight: 2, ArrowUp: 2, PageDown: -10, PageUp: 10 };
      const from = heading();
      if (event.key in steps) seek(from + steps[event.key]);
      else if (event.key === 'Home') seek(0);
      else if (event.key === 'End') seek(duration);
      else return;
      event.preventDefault();
    });
  }

  detach() {
    for (const cleanup of this.cleanups.splice(0)) cleanup();
  }
}

/**
 * The play / pause button at the end of every chapter's header. It shows what the engine does, so it
 * also follows the space key, the handle and the end of the chapter. Attached once in init, to the
 * buttons of all chapters together.
 */
class PlayToggle {
  name = 'PlayToggle';
  buttons = [];
  cleanups = [];

  init(operationData) {
    this.buttons = [...operationData.selectedElement];
  }

  attach(eventbus) {
    let state = 'paused';
    const show = (next) => {
      state = next;
      const key = { playing: 'playback.pause', paused: 'playback.play', ended: 'playback.again' }[state];
      const label = eventbus.request('request-translation', key);
      for (const button of this.buttons) {
        button.dataset.state = state;
        if (!label) continue;
        button.setAttribute('aria-label', label);
        button.title = label;
      }
    };
    const on = (event, handler) => this.cleanups.push(eventbus.on(event, handler));
    on('timeline-play', () => show('playing'));
    on('timeline-pause', () => show('paused'));
    on('timeline-stop', () => show('paused'));
    // Another chapter: when it plays, timeline-play follows
    on('timeline-current-timeline-change', () => show('paused'));
    on('timeline-complete', () => show('ended'));
    // Dragged back from the end, the chapter is only paused
    on('timeline-seeked', () => state === 'ended' && show('paused'));
    on('language-change', () => show(state));
    show(state);

    const listen = (button, type, handler) => {
      button.addEventListener(type, handler);
      this.cleanups.push(() => button.removeEventListener(type, handler));
    };
    for (const button of this.buttons) {
      listen(button, 'click', () => eventbus.broadcast('timeline-play-toggle-request', []));
      // The chapter's own space key has toggled already: no click on top of it (Firefox)
      listen(button, 'keyup', (event) => {
        if (event.key === ' ') event.preventDefault();
      });
    }
  }

  detach() {
    for (const cleanup of this.cleanups.splice(0)) cleanup();
  }
}

export const controllers = { Languages, Scrubber, PlayToggle };
export const functions = { shout: (s) => String(s).toUpperCase() };

const DEGREES = Math.PI / 180;

/** A canvas 2D orbit with one parameter, `angle`, and the named anchor "moon". */
class Orbit {
  contextType = '2d';
  parameterNames = ['angle'];

  context = null;
  canvas = null;
  angle = 0;

  setup(context) {
    this.context = context.context;
    this.canvas = context.canvas;
  }

  render(_frame) {
    const ctx = this.context;
    const canvas = this.canvas;
    // Under jsdom the context is a stand-in: draw only when the 2D drawing API is there
    if (!ctx || !canvas || typeof ctx.arc !== 'function') return;
    const { cx, cy, radius } = this.circle(canvas.width, canvas.height);
    const moon = this.moon(cx, cy, radius);
    ctx.clearRect(0, 0, canvas.width, canvas.height);
    ctx.strokeStyle = '#9fc5f8';
    ctx.beginPath();
    ctx.arc(cx, cy, radius, 0, Math.PI * 2);
    ctx.stroke();
    ctx.fillStyle = '#f4d35e';
    ctx.beginPath();
    ctx.arc(moon.x, moon.y, Math.max(radius * 0.08, 2), 0, Math.PI * 2);
    ctx.fill();
  }

  dispose() {
    this.context = null;
    this.canvas = null;
  }

  setParameter(name, value) {
    if (name === 'angle' && typeof value === 'number') this.angle = value;
  }

  project(anchor, out) {
    if (anchor !== 'moon') return false;
    const canvas = this.canvas;
    // clientWidth / clientHeight are 0 under jsdom, so the projection stays constant there
    const width = canvas ? canvas.clientWidth : 0;
    const height = canvas ? canvas.clientHeight : 0;
    const { cx, cy, radius } = this.circle(width, height);
    const moon = this.moon(cx, cy, radius);
    out.x = moon.x;
    out.y = moon.y;
    out.visible = true;
    return true;
  }

  circle(width, height) {
    return { cx: width / 2, cy: height / 2, radius: Math.min(width, height) * 0.4 };
  }

  moon(cx, cy, radius) {
    const a = this.angle * DEGREES;
    return { x: cx + Math.cos(a) * radius, y: cy + Math.sin(a) * radius };
  }
}

export const renderers = { Orbit };
