/* Glass motion shared by the header pills, the appearance menu and the back-to-top button:
   damped springs, a frame loop that stops once nothing moves, spring curves for the Web
   Animations API, and lens filters sized to their glass.
   The springs and their numbers follow Liquid Glass UI (https://liquidglass.onemorethink.dev/,
   MIT); the code here is our own. Loaded with defer before site.js; appearance.js uses it
   from DOMContentLoaded. With reduced motion every caller jumps straight to rest. */
(() => {
  const reduced = window.matchMedia('(prefers-reduced-motion: reduce)');
  const clamp = (v, lo = 0, hi = 1) => Math.max(lo, Math.min(hi, v));
  const lerp = (a, b, t) => a + (b - a) * t;

  // omega: speed (rad/s); zeta: damping ratio, 1 = no overshoot.
  const SPRINGS = {
    press: { omega: 16, zeta: 0.6 },     // glass swelling under a press
    hoverX: { omega: 17, zeta: 0.42 },   // hover swell: width and height out of phase,
    hoverY: { omega: 12, zeta: 0.34 },   //   so the glass wobbles like a drop
    slide: { omega: 14, zeta: 0.75 },    // a lens travelling to a new selection
    drag: { omega: 40, zeta: 1 },        // a lens following the finger
    follow: { omega: 30, zeta: 1 },      // a pulled button following the pointer
    release: { omega: 12.6, zeta: 0.58 },// let go: back to rest like gel
    rise: { omega: 26, zeta: 0.8 },      // light coming up under a press
    fade: { omega: 15, zeta: 1 },        // light going out
  };

  const spring = (x = 0) => ({ x, v: 0 });
  // Steps one spring towards target; returns whether it is still moving.
  const step = (s, target, { omega, zeta }, dt) => {
    const d = s.x - target;
    if (zeta >= 0.9995) {
      const b = s.v + omega * d;
      const e = Math.exp(-omega * dt);
      s.x = target + (d + b * dt) * e;
      s.v = (s.v - omega * b * dt) * e;
    } else {
      const wd = omega * Math.sqrt(1 - zeta * zeta);
      const b = (s.v + zeta * omega * d) / wd;
      const e = Math.exp(-zeta * omega * dt);
      const cos = Math.cos(wd * dt);
      const sin = Math.sin(wd * dt);
      const x = (d * cos + b * sin) * e;
      s.x = target + x;
      s.v = e * wd * (b * cos - d * sin) - zeta * omega * x;
    }
    if (Math.abs(s.x - target) < 5e-4 * Math.max(1, Math.abs(target)) && Math.abs(s.v) < 0.005) {
      s.x = target;
      s.v = 0;
      return false;
    }
    return true;
  };
  const jump = (s, target) => { s.x = target; s.v = 0; };

  // Runs tick(dt) every frame while it returns true, then sleeps until start() again.
  const loop = tick => {
    let frame = null;
    let last = 0;
    const run = now => {
      const dt = Math.min(0.032, Math.max(0, (now - last) / 1000));
      last = now;
      frame = tick(dt) ? requestAnimationFrame(run) : null;
    };
    return {
      start() { if (frame === null) { last = performance.now(); frame = requestAnimationFrame(run); } },
      stop() { if (frame !== null) { cancelAnimationFrame(frame); frame = null; } },
    };
  };

  // A spring as a CSS easing, for element.animate(): linear() samples of the spring's
  // path from 0 to 1, and the time it takes to settle. Older browsers get a plain curve.
  const curves = new Map();
  const springCurve = config => {
    const key = `${config.omega}/${config.zeta}`;
    if (curves.has(key)) return curves.get(key);
    let result;
    if (window.CSS?.supports?.('animation-timing-function', 'linear(0, 1)')) {
      const s = spring(0);
      const dt = 1 / 240;
      const path = [0];
      let moving = true;
      while (moving && path.length < 2400) { moving = step(s, 1, config, dt); path.push(s.x); }
      const count = Math.min(48, path.length - 1);
      const points = [];
      for (let i = 0; i <= count; i++) points.push(path[Math.round(i * (path.length - 1) / count)].toFixed(4));
      result = { easing: `linear(${points.join(', ')})`, duration: Math.round((path.length - 1) * dt * 1000) };
    } else {
      result = { easing: 'cubic-bezier(.25,1,.35,1)', duration: 450 };
    }
    curves.set(key, result);
    return result;
  };

  /* ---------- Lens filters ---------- */
  // A pill-shaped lens of any size, as an SVG filter for backdrop-filter. Its displacement
  // map is put together from a round cap at each end and a strip stretched between them,
  // so the lens can change size every frame without redrawing anything.
  // Red and green hold the offset; near the rim the page is drawn from further inside.
  const SIZE = 64;
  const BEVEL = SIZE * 0.25;
  const profile = d => d >= BEVEL ? 0 : (1 - d / BEVEL) ** 2 * (0.55 + 0.45 * Math.min(1, d / (BEVEL * 0.15)));
  let maps = null;
  const drawMaps = () => {
    const canvas = document.createElement('canvas');
    const ctx = canvas.getContext('2d');
    const paint = (w, h, offset) => {
      canvas.width = w; canvas.height = h;
      const image = ctx.createImageData(w, h);
      for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
        const [dx, dy] = offset(x + 0.5, y + 0.5);
        const i = (y * w + x) * 4;
        image.data[i] = Math.round(128 + 127 * clamp(dx, -1, 1));
        image.data[i + 1] = Math.round(128 + 127 * clamp(dy, -1, 1));
        image.data[i + 2] = 128;
        image.data[i + 3] = 255;
      }
      ctx.putImageData(image, 0, 0);
      return canvas.toDataURL();
    };
    const r = SIZE / 2;
    const capOffset = (x, y) => {
      const dx = x - r, dy = y - r, len = Math.hypot(dx, dy);
      if (len >= r || len === 0) return [0, 0];
      const m = profile(r - len);
      return [-m * dx / len, -m * dy / len];
    };
    const left = paint(r, SIZE, capOffset);
    const right = paint(r, SIZE, (x, y) => capOffset(x + r, y));
    const strip = paint(1, SIZE, (x, y) => {
      const top = y < r;
      return [0, top ? profile(y) : -profile(SIZE - y)];
    });
    return { left, right, strip };
  };

  const SVG = 'http://www.w3.org/2000/svg';
  let defs = null;
  let lensCount = 0;
  const lens = () => {
    if (!defs) {
      const svg = document.createElementNS(SVG, 'svg');
      svg.setAttribute('width', '0'); svg.setAttribute('height', '0');
      svg.setAttribute('aria-hidden', 'true'); svg.setAttribute('focusable', 'false');
      svg.style.position = 'absolute';
      defs = document.createElementNS(SVG, 'defs');
      svg.append(defs);
      document.body.append(svg);
    }
    maps ||= drawMaps();
    const id = `glass-lens-${++lensCount}`;
    const filter = document.createElementNS(SVG, 'filter');
    filter.id = id;
    filter.setAttribute('filterUnits', 'userSpaceOnUse');
    filter.setAttribute('primitiveUnits', 'userSpaceOnUse');
    filter.setAttribute('color-interpolation-filters', 'sRGB');
    filter.setAttribute('x', '0'); filter.setAttribute('y', '0');
    const image = (href, name) => {
      const el = document.createElementNS(SVG, 'feImage');
      el.setAttribute('href', href);
      el.setAttribute('preserveAspectRatio', 'none');
      el.setAttribute('result', name);
      filter.append(el);
      return el;
    };
    const left = image(maps.left, 'left');
    const right = image(maps.right, 'right');
    const middle = image(maps.strip, 'middle');
    const merge = document.createElementNS(SVG, 'feMerge');
    merge.setAttribute('result', 'offsets');
    for (const name of ['left', 'right', 'middle']) {
      const node = document.createElementNS(SVG, 'feMergeNode');
      node.setAttribute('in', name);
      merge.append(node);
    }
    const shift = document.createElementNS(SVG, 'feDisplacementMap');
    shift.setAttribute('in', 'SourceGraphic');
    shift.setAttribute('in2', 'offsets');
    shift.setAttribute('xChannelSelector', 'R');
    shift.setAttribute('yChannelSelector', 'G');
    filter.append(merge, shift);
    defs.append(filter);
    const set = (el, attrs) => {
      for (const [key, number] of Object.entries(attrs)) {
        const value = number.toFixed(2);
        if (el.getAttribute(key) !== value) el.setAttribute(key, value);
      }
    };
    return {
      url: `url(#${id})`,
      // Fits the lens to a w × h pill; strength is the largest offset in px.
      size(w, h, strength) {
        set(filter, { width: w, height: h });
        const capWidth = Math.min(w, h) / 2;
        set(left, { x: 0, y: 0, width: capWidth, height: h });
        set(right, { x: w - capWidth, y: 0, width: capWidth, height: h });
        set(middle, { x: capWidth, y: 0, width: w - 2 * capWidth, height: h });
        set(shift, { scale: strength * 2 });
      },
    };
  };
  // Chromium draws SVG filters in backdrop-filter; elsewhere the glass stays clear without bending.
  const bends = !!window.CSS?.supports?.('backdrop-filter', 'url(#a)') && /\b(?:HeadlessChrome|Chrome|Chromium)\/\d+/.test(navigator.userAgent);
  document.documentElement.classList.toggle('svg-backdrop', bends);

  /* ---------- A selection pill that travels as a lens ---------- */
  // The pill rests as frosted glass behind the selected option. When the selection changes it
  // swells into clear glass (width +12 %, height +35 %), travels, and settles flat again with a
  // brief light where it lands. A press opens the lens in place; dragging moves it with the finger.
  // Boxes are { x, y, w, h }: the centre and the size, in the offset parent's pixels.
  const TRAVEL_W = 0.12;
  const TRAVEL_H = 0.35;
  const pill = (el, { rest = 1.5, full = 6 } = {}) => {
    const x = spring(), y = spring(), w = spring(), h = spring();
    const press = spring(), light = spring();
    let goal = null;
    let placed = false;
    let dragging = false;
    let pressed = false;
    let traveled = false;
    let pulse = 0;
    let glass = null;
    let lightX = 0.5;

    const render = () => {
      const p = clamp(press.x, -0.12, 1.15);
      const clear = clamp(press.x);
      const width = w.x * (1 + TRAVEL_W * p);
      const height = h.x * (1 + TRAVEL_H * p);
      el.style.left = `${x.x - width / 2}px`;
      el.style.top = `${y.x - height / 2}px`;
      el.style.width = `${width}px`;
      el.style.height = `${height}px`;
      el.style.setProperty('--clear', clear.toFixed(3));
      el.style.setProperty('--light', clamp(light.x).toFixed(3));
      el.style.setProperty('--light-x', `${(lightX * 100).toFixed(1)}%`);
      const open = clear > 0.01;
      el.classList.toggle('is-lens', open);
      if (open && bends) {
        glass ||= lens();
        glass.size(width, height, lerp(rest, full, clear));
        el.style.setProperty('--lens', glass.url);
      }
    };

    const motion = loop(dt => {
      if (!goal) return false;
      const config = dragging ? SPRINGS.drag : SPRINGS.slide;
      let moving = step(x, goal.x, config, dt);
      moving = step(y, goal.y, config, dt) || moving;
      moving = step(w, goal.w, config, dt) || moving;
      moving = step(h, goal.h, config, dt) || moving;
      const traveling = !dragging && Math.abs(x.x - goal.x) > goal.w * 0.06;
      if (traveled && !traveling && !pressed) { pulse = 0.24; lightX = 0.5; }
      traveled = traveling;
      moving = step(press, pressed || dragging || traveling ? 1 : 0, SPRINGS.press, dt) || moving;
      if (pulse > 0) pulse -= dt;
      const lit = pressed ? 1 : pulse > 0 ? 0.6 : 0;
      moving = step(light, lit, lit > light.x ? SPRINGS.rise : SPRINGS.fade, dt) || moving || pulse > 0;
      render();
      return moving;
    });

    const api = {
      // Moves the pill to a box; instant (or reduced motion) puts it there at once.
      place(box, { instant = false } = {}) {
        goal = box;
        if (instant || !placed || reduced.matches) {
          placed = true;
          jump(x, box.x); jump(y, box.y); jump(w, box.w); jump(h, box.h);
          if (instant || reduced.matches) { jump(press, 0); jump(light, 0); traveled = false; pulse = 0; }
          render();
        }
        if (!reduced.matches) motion.start();
      },
      // While dragging the pill follows its box closely and stays open.
      drag(on) {
        if (reduced.matches) return;
        dragging = on;
        if (!on) traveled = true;
        motion.start();
      },
      // A press opens the lens where it is and lights it under the pointer (0–1 across the pill).
      press(on, at = 0.5) {
        if (reduced.matches) return;
        pressed = on;
        if (on) lightX = clamp(at);
        motion.start();
      },
      get settled() { return !dragging && !pressed && press.x < 0.01; },
    };
    reduced.addEventListener('change', () => {
      if (!reduced.matches) return;
      motion.stop();
      pressed = dragging = false;
      if (goal) api.place(goal, { instant: true });
    });
    return api;
  };

  /* ---------- Buttons that swell and follow a press ---------- */
  // Hover swells the glass with a small wobble; a press swells it further. Held and dragged,
  // it follows a little way through a rubber band, stretching along the pull and thinning across
  // it, and swings back when let go. Uses the translate and scale properties, so the element's
  // own transform (for showing and hiding) is left alone.
  const button = (el, { hover = 1.06, pressed: pressedScale = 1.12 } = {}) => {
    const sx = spring(1), sy = spring(1), tx = spring(), ty = spring();
    let hovering = false;
    let hold = null;
    let pull = { x: 0, y: 0, speed: 0 };
    const size = () => Math.max(el.offsetWidth, el.offsetHeight);
    const band = (d, reach) => Math.sign(d) * reach * (1 - 1 / (Math.abs(d) * 0.55 / reach + 1));
    const motion = loop(dt => {
      const base = hold ? pressedScale : hovering ? hover : 1;
      const longer = size();
      const sizeX = el.offsetWidth || 1, sizeY = el.offsetHeight || 1;
      const max = longer <= 72 ? 0.2 : 0.12;
      const stretchX = clamp(0.5 * Math.abs(pull.x) / sizeX + 7e-5 * pull.speed, 0, max);
      const stretchY = clamp(0.5 * Math.abs(pull.y) / sizeY + 7e-5 * pull.speed, 0, max);
      const targetX = base * (1 + stretchX) / Math.sqrt(1 + stretchY);
      const targetY = base * (1 + stretchY) / Math.sqrt(1 + stretchX);
      const config = hold ? SPRINGS.follow : SPRINGS.release;
      let moving = step(sx, targetX, hold ? SPRINGS.press : SPRINGS.hoverX, dt);
      moving = step(sy, targetY, hold ? SPRINGS.press : SPRINGS.hoverY, dt) || moving;
      moving = step(tx, hold ? pull.x : 0, config, dt) || moving;
      moving = step(ty, hold ? pull.y : 0, config, dt) || moving;
      pull.speed *= Math.exp(-10 * dt);
      el.style.scale = `${sx.x.toFixed(4)} ${sy.x.toFixed(4)}`;
      el.style.translate = `${tx.x.toFixed(2)}px ${ty.x.toFixed(2)}px`;
      if (!moving && !hold && !hovering && sx.x === 1 && sy.x === 1) { el.style.scale = ''; el.style.translate = ''; }
      return moving || pull.speed > 1;
    });
    const end = () => { if (!hold) return; hold = null; pull = { x: 0, y: 0, speed: 0 }; motion.start(); };
    el.addEventListener('pointerenter', event => {
      if (event.pointerType !== 'mouse' || reduced.matches) return;
      hovering = true; motion.start();
    });
    el.addEventListener('pointerleave', event => {
      if (event.pointerType !== 'mouse') return;
      hovering = false; motion.start();
    });
    el.addEventListener('pointerdown', event => {
      if (!event.isPrimary || event.button !== 0 || reduced.matches) return;
      hold = { id: event.pointerId, x: event.clientX, y: event.clientY, t: performance.now() };
      motion.start();
    });
    window.addEventListener('pointermove', event => {
      if (event.pointerId !== hold?.id) return;
      const reach = 4 + 0.15 * size();
      const nx = band(event.clientX - hold.x, reach);
      const ny = band(event.clientY - hold.y, reach);
      const now = performance.now();
      const dt = Math.max(1, now - hold.t) / 1000;
      pull.speed = Math.min(4000, Math.hypot(nx - pull.x, ny - pull.y) / dt);
      pull.x = nx; pull.y = ny; hold.t = now;
      motion.start();
    });
    // A link would start a native drag (and cancel the pointer) once pulled.
    el.addEventListener('dragstart', event => { if (hold) event.preventDefault(); });
    for (const type of ['pointerup', 'pointercancel']) window.addEventListener(type, event => { if (event.pointerId === hold?.id) end(); });
    window.addEventListener('blur', end);
    reduced.addEventListener('change', () => {
      if (!reduced.matches) return;
      motion.stop();
      hovering = false; hold = null; pull = { x: 0, y: 0, speed: 0 };
      jump(sx, 1); jump(sy, 1); jump(tx, 0); jump(ty, 0);
      el.style.scale = ''; el.style.translate = '';
    });
  };

  window.SiteGlass = { SPRINGS, spring, step, jump, loop, springCurve, clamp, lerp, pill, button, bends, reduced };
})();
