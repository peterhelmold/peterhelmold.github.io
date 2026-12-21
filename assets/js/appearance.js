/* Appearance: System, Light or Dark.
   Loaded in <head> without defer so the palette is set before the first paint.
   Click toggles light and dark. Hover (650 ms), hold (500 ms) or Arrow Down
   pours a capsule of three icons out of the button; a glass pill (glass.js)
   travels behind the choice.
   Opened by pointer, the picker closes once the pointer has left for a moment;
   opened by keyboard, it stays until Escape, Tab or a click outside. */
(() => {
  const root = document.documentElement;
  root.classList.add('js');
  // Choose the face once, before the first frame paints text.
  if (document.fonts) {
    const inter = [...document.fonts].find(face => face.family === 'Inter');
    if (inter) {
      inter.load().catch(() => {});
      requestAnimationFrame(() => {
        if (inter.status === 'loaded') root.style.setProperty('--inter', '"Inter",');
      });
    }
  }
  const system = window.matchMedia('(prefers-color-scheme: dark)');
  const reduced = window.matchMedia('(prefers-reduced-motion: reduce)');
  const KEY = 'hengyi-site:appearance';
  // Arriving from a language switch (site.js sets the flag): fade this page in.
  try {
    if (sessionStorage.getItem('hengyi-site:language-switch')) {
      sessionStorage.removeItem('hengyi-site:language-switch');
      if (!reduced.matches) root.classList.add('lang-arriving');
    }
  } catch { /* Storage can be unavailable; just show the page. */ }
  // Labels in the page's language come from data-label-* on <html>.
  const words = root.dataset;
  const NAMES = {
    system: words.labelSystem || 'System',
    light: words.labelLight || 'Light',
    dark: words.labelDark || 'Dark',
  };
  const HINT = words.labelAppearanceHint
    || 'Appearance: {mode}. Click to switch between light and dark; hover, hold, or press Arrow Down for options';
  let preference = 'system';
  try {
    const saved = localStorage.getItem(KEY);
    if (saved in NAMES) preference = saved;
  } catch { /* Storage can be unavailable; follow the system. */ }

  const resolved = () => preference === 'system' ? (system.matches ? 'dark' : 'light') : preference;
  let paintControl = () => {};
  // The browser chrome around the page (on iPhone, either side of the Dynamic Island)
  // follows theme-color, which on its own only tracks the system setting.
  const CHROME = { light: '#ffffff', dark: '#000000' };
  const paint = () => {
    const theme = resolved();
    root.dataset.theme = theme;
    root.dataset.appearance = preference;
    document.querySelectorAll('meta[name="theme-color"]').forEach(meta => meta.setAttribute('content', CHROME[theme]));
    paintControl();
  };
  paint();
  system.addEventListener('change', () => { if (preference === 'system') paint(); });

  document.addEventListener('DOMContentLoaded', () => {
    const control = document.querySelector('.appearance');
    if (!control) return;
    const button = control.querySelector('.appearance-button');
    const picker = control.querySelector('.appearance-menu');
    const options = [...picker.querySelectorAll('[role="radio"]')];
    const icons = [...button.querySelectorAll('.appearance-icon')];
    const pill = picker.querySelector('.theme-pill');
    const current = () => options.find(option => option.dataset.value === preference);

    let pointer = null;
    const glass = window.SiteGlass;
    const lens = glass?.pill(pill, { rest: 1.5, full: 4 });
    // Boxes are the pill's centre and size within the capsule.
    const movePill = (left, option, instant = false) => {
      const box = { x: left + option.offsetWidth / 2, y: option.offsetTop + option.offsetHeight / 2, w: option.offsetWidth, h: option.offsetHeight };
      if (lens) lens.place(box, { instant });
      else pill.style.left = `${left}px`;
    };
    const placePill = (instant = false) => {
      const option = current();
      if (!option || picker.hidden || pointer !== null) return;
      movePill(option.offsetLeft, option, instant);
    };

    paintControl = () => {
      icons.forEach(icon => icon.classList.toggle('is-current', icon.dataset.mode === preference));
      options.forEach(option => {
        const on = option.dataset.value === preference;
        option.setAttribute('aria-checked', String(on));
        option.tabIndex = on ? 0 : -1;
      });
      button.setAttribute('aria-label', HINT.replace('{mode}', NAMES[preference]));
      placePill();
    };
    paintControl();
    control.hidden = false;

    const setPreference = next => {
      if (next === preference) return;
      preference = next;
      try { localStorage.setItem(KEY, preference); } catch { /* Keep it for this page only. */ }
      // The palette switches in a single frame. Fading every colour stuttered on iPhone
      // (hundreds of text repaints), and View Transitions blanked part of the screen there.
      // Feedback comes from the button's icon turning instead.
      root.classList.add('theme-changing');
      paint();
      root.getBoundingClientRect();
      requestAnimationFrame(() => root.classList.remove('theme-changing'));
    };

    let expanded = false;
    let openedBy = null;
    let animations = [];
    // The capsule pours out of the button: the button's circle drops to where the capsule
    // sits and spreads out sideways into it, overshooting a little like liquid; closing runs
    // the same way back into the button. Interrupted, it turns around from where it is.
    const show = (next, via = null) => {
      if (next && via === 'key') {
        clearTimeout(leaveTimer);
        openedBy = 'key';
      }
      if (expanded === next) {
        if (next && via === 'key') current()?.focus();
        return;
      }
      expanded = next;
      openedBy = next ? via : null;
      const fresh = picker.hidden;
      const now = fresh ? null : getComputedStyle(picker);
      const start = now && { opacity: now.opacity, transform: now.transform, clipPath: now.clipPath === 'none' ? undefined : now.clipPath };
      animations.forEach(animation => animation.cancel());
      animations = [];
      picker.hidden = false;
      picker.inert = !next;
      button.setAttribute('aria-expanded', String(next));
      if (next) { placePill(true); if (via === 'key') current()?.focus(); }
      if (reduced.matches || !picker.animate || !glass) { picker.hidden = !next; return; }

      const bx = button.offsetLeft, by = button.offsetTop, bw = button.offsetWidth, bh = button.offsetHeight;
      const mx = picker.offsetLeft, my = picker.offsetTop, mw = picker.offsetWidth, mh = picker.offsetHeight;
      const dropped = `translateY(${by + bh / 2 - (my + mh / 2)}px)`;
      const side = (mh - bh) / 2;
      const shut = `inset(${side}px ${mx + mw - bx - bw}px ${side}px ${bx - mx}px round ${bh / 2}px)`;
      // Wide enough to keep the capsule's shadow once it is open.
      const open = 'inset(-32px round 52px)';
      const run = (keyframes, options) => {
        const animation = picker.animate(keyframes, { fill: 'both', ...options });
        animations.push(animation);
        return animation;
      };
      let last;
      if (next) {
        const drop = glass.springCurve(glass.SPRINGS.slide);
        const spread = glass.springCurve(glass.SPRINGS.press);
        run([{ transform: start?.transform ?? dropped }, { transform: 'none' }], drop);
        last = run([{ clipPath: start?.clipPath ?? shut }, { clipPath: open }], { ...spread, delay: fresh ? 50 : 0 });
        run([{ opacity: start?.opacity ?? 0 }, { opacity: 1 }], { duration: 120, easing: 'ease-out' });
        if (fresh) options.forEach(option => animations.push(option.animate(
          [{ opacity: 0, transform: 'scale(.6)' }, { opacity: 1, transform: 'none' }],
          { duration: 300, delay: 90, easing: 'cubic-bezier(.25,1,.35,1)', fill: 'both' })));
      } else {
        last = run([
          { transform: start?.transform ?? 'none', clipPath: start?.clipPath ?? open, opacity: start?.opacity ?? 1 },
          { transform: start?.transform ?? 'none', clipPath: shut, opacity: start?.opacity ?? 1, offset: 0.5, easing: 'cubic-bezier(.4,0,.2,1)' },
          { transform: dropped, clipPath: shut, opacity: 0 },
        ], { duration: 280, easing: 'cubic-bezier(.4,0,.2,1)' });
      }
      const finish = last;
      Promise.all(animations.map(animation => animation.finished)).then(() => {
        if (!animations.includes(finish)) return;
        animations.forEach(animation => animation.cancel());
        animations = [];
        picker.hidden = !expanded;
      }, () => {});
    };

    let hoverTimer;
    let leaveTimer;
    let pressTimer;
    let pressPointer = null;
    let longPressClick = null;
    const cancelPress = () => {
      clearTimeout(pressTimer);
      pressPointer = null;
    };
    const close = (restoreFocus = false) => {
      clearTimeout(hoverTimer);
      clearTimeout(leaveTimer);
      cancelPress();
      releaseLens();
      const hadFocus = control.contains(document.activeElement);
      show(false);
      if (restoreFocus || hadFocus) button.focus({ preventScroll: true });
    };

    button.addEventListener('click', event => {
      if (longPressClick !== null && event.detail > 0 && (event.pointerId === undefined || event.pointerId === longPressClick)) {
        longPressClick = null;
        return;
      }
      clearTimeout(hoverTimer);
      setPreference(resolved() === 'dark' ? 'light' : 'dark');
    });
    button.addEventListener('keydown', event => {
      if (event.isComposing || event.keyCode === 229 || event.altKey || event.ctrlKey || event.metaKey) return;
      if (event.key === 'ArrowDown') { event.preventDefault(); show(true, 'key'); }
    });

    // Pointer: open after a pause, close shortly after leaving both button and picker.
    control.addEventListener('pointerenter', event => {
      if (event.pointerType !== 'mouse') return;
      clearTimeout(leaveTimer);
      if (!expanded) { clearTimeout(hoverTimer); hoverTimer = setTimeout(() => show(true, 'pointer'), 650); }
    });
    control.addEventListener('pointerleave', event => {
      if (event.pointerType !== 'mouse') return;
      clearTimeout(hoverTimer);
      if (expanded && openedBy === 'pointer' && pointer === null) { clearTimeout(leaveTimer); leaveTimer = setTimeout(() => close(), 400); }
    });
    button.addEventListener('pointerdown', event => {
      if (!event.isPrimary || event.button !== 0) return;
      cancelPress();
      longPressClick = null;
      pressPointer = event.pointerId;
      pressTimer = setTimeout(() => {
        longPressClick = pressPointer;
        clearTimeout(hoverTimer);
        show(true, 'pointer');
      }, 500);
    });
    const endPress = event => { if (event.pointerId === pressPointer) cancelPress(); };
    button.addEventListener('pointerleave', endPress);
    button.addEventListener('lostpointercapture', endPress);
    window.addEventListener('pointerup', endPress);
    window.addEventListener('pointercancel', endPress);
    button.addEventListener('contextmenu', event => { if (longPressClick !== null) event.preventDefault(); });

    // Capture on the track so releasing between icons commits exactly once.
    const moveLens = clientX => {
      const rect = picker.getBoundingClientRect();
      const x = (clientX - rect.left) * picker.offsetWidth / rect.width;
      const width = options[0].offsetWidth;
      const left = Math.max(options[0].offsetLeft, Math.min(options[options.length - 1].offsetLeft, x - width / 2));
      const nearest = options.reduce((a, b) => Math.abs(a.offsetLeft - left) <= Math.abs(b.offsetLeft - left) ? a : b);
      movePill(reduced.matches ? nearest.offsetLeft : left, nearest);
      return nearest;
    };
    function releaseLens() {
      if (pointer === null) return;
      const id = pointer;
      pointer = null;
      if (picker.hasPointerCapture(id)) picker.releasePointerCapture(id);
      picker.classList.remove('is-tracking');
      lens?.drag(false);
      lens?.press(false);
      placePill();
    }
    picker.addEventListener('pointerdown', event => {
      if (!expanded || !event.isPrimary || event.button !== 0 || pointer !== null) return;
      clearTimeout(leaveTimer);
      pointer = event.pointerId;
      picker.setPointerCapture(pointer);
      picker.classList.add('is-tracking');
      const rect = pill.getBoundingClientRect();
      lens?.press(true, (event.clientX - rect.left) / rect.width);
      lens?.drag(true);
      moveLens(event.clientX);
    });
    picker.addEventListener('pointermove', event => {
      if (event.pointerId === pointer) moveLens(event.clientX);
    });
    picker.addEventListener('pointerup', event => {
      if (event.pointerId !== pointer) return;
      const bounds = picker.getBoundingClientRect();
      if (event.clientX < bounds.left || event.clientX > bounds.right ||
          event.clientY < bounds.top || event.clientY > bounds.bottom) {
        releaseLens();
        return;
      }
      const next = moveLens(event.clientX);
      releaseLens();
      setPreference(next.dataset.value);
      next.focus({ preventScroll: true });
      if (event.pointerType === 'mouse' && openedBy === 'pointer' && !picker.matches(':hover')) {
        leaveTimer = setTimeout(() => close(), 400);
      }
    });
    for (const type of ['pointercancel', 'lostpointercapture']) {
      picker.addEventListener(type, event => { if (event.pointerId === pointer) releaseLens(); });
    }

    // Keyboard and assistive activation keep the same radio choices.
    options.forEach((option, index) => {
      option.addEventListener('click', () => setPreference(option.dataset.value));
      option.addEventListener('keydown', event => {
        if (event.isComposing || event.keyCode === 229 || event.altKey || event.ctrlKey || event.metaKey) return;
        const step = { ArrowRight: 1, ArrowDown: 1, ArrowLeft: -1, ArrowUp: -1 }[event.key];
        let next = null;
        if (step) next = options[(index + step + options.length) % options.length];
        else if (event.key === 'Home') next = options[0];
        else if (event.key === 'End') next = options[options.length - 1];
        if (!next) return;
        event.preventDefault();
        openedBy = 'key';
        clearTimeout(leaveTimer);
        next.focus();
        setPreference(next.dataset.value);
      });
    });

    document.addEventListener('pointerdown', event => { if (expanded && !control.contains(event.target)) close(); });
    document.addEventListener('keydown', event => {
      if (!expanded || event.defaultPrevented || event.isComposing || event.keyCode === 229 || event.key !== 'Escape') return;
      event.preventDefault();
      event.stopPropagation();
      close(true);
    }, true);
    control.addEventListener('focusout', event => {
      if (expanded && event.relatedTarget && !control.contains(event.relatedTarget)) close();
    });
    window.addEventListener('blur', () => {
      cancelPress();
      clearTimeout(hoverTimer);
      releaseLens();
    });
    reduced.addEventListener('change', () => {
      if (!reduced.matches) return;
      animations.forEach(animation => animation.cancel());
      animations = [];
      picker.hidden = !expanded;
    });
    window.addEventListener('resize', () => { releaseLens(); placePill(true); });
  });
})();
