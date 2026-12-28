// Eligian Tour — host module (the extensions import in tour.eligian).
// Eligius resource registrations: the exported objects carry the names the
// extensions block declares (operation stampTime, function shout, controller
// PageText, renderer Orbit). esbuild bundles this file for --bundle, dev, smoke and the preview.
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
 * What the labels do not reach: the language, title and description of the page itself, and its
 * canonical address. The buttons are Eligius' LanguageController; the bundle remembers the choice.
 * It also gives the keys back to the chapter after a drag of the slider.
 */
class PageText {
  name = 'PageText';
  stop = null;

  init() {}

  attach(eventbus) {
    const show = () => {
      const code = eventbus.request('request-current-language');
      document.documentElement.lang = code;
      document.title = eventbus.request('request-translation', 'page.title') ?? document.title;
      const description = eventbus.request('request-translation', 'page.description');
      if (description) {
        document.querySelector('meta[name="description"]')?.setAttribute('content', description);
      }
      const canonical = document.querySelector('link[rel="canonical"]');
      if (canonical) {
        const query = code === 'en-US' ? '' : `?lang=${code.split('-')[0]}`;
        canonical.href = canonical.href.split('?')[0] + query;
      }
    };
    const stop = eventbus.on('language-change', show);
    show();
    // `on key` does not work while a slider has the focus: after a drag, space, r and Esc are the
    // chapter's again. (Its arrow keys send no `change`, so they keep the focus.)
    const slider = document.querySelector('#scrubber');
    const letGo = () => slider.blur();
    slider?.addEventListener('change', letGo);
    this.stop = () => {
      stop();
      slider?.removeEventListener('change', letGo);
    };
  }

  detach() {
    this.stop?.();
    this.stop = null;
  }
}

export const controllers = { PageText };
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
