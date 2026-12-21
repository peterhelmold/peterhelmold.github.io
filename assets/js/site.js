/* Page behaviour: header title and navigation pill, disclosures, citations,
   copying and the back-to-top button. Durations follow the tiers in site.css
   (120 / 300 / 450 ms, no overshoot); the glass controls move on the springs
   in glass.js instead.
   Every animation is skipped when the system asks for reduced motion. */
(() => {
  const root = document.documentElement;
  // Keep the address readable without JS and out of simple email scans.
  const email = document.getElementById('email');
  email.textContent = email.textContent.replace(' [at] ', '@');
  email.href = 'mailto:' + email.textContent;

  const reduced = window.matchMedia('(prefers-reduced-motion: reduce)');
  const EASE = 'cubic-bezier(.25,1,.35,1)';
  const composing = event => event.isComposing || event.keyCode === 229;
  const animates = el => !reduced.matches && typeof el.animate === 'function';

  /* ---------- Height animation shared by every collapsible block ---------- */
  // Measures before cancelling, so a reversal starts from the height on screen.
  const animateHeight = (body, opening, { prepare, done } = {}) => {
    const inner = body.firstElementChild;
    const from = body.getBoundingClientRect().height;
    body._animation?.cancel();
    body._animation = null;
    inner?.getAnimations().forEach(a => a.cancel());
    prepare?.();
    if (opening) body.hidden = false;
    const to = opening ? body.scrollHeight : 0;
    if (!animates(body)) { if (!opening) body.hidden = true; done?.(); return; }
    const duration = Math.max(300, Math.min(450, 200 + Math.abs(to - from) * 0.4));
    const animation = body.animate([{ height: `${from}px` }, { height: `${to}px` }], { duration, easing: EASE });
    body._animation = animation;
    inner?.animate(opening
      ? [{ opacity: 0, transform: 'translateY(-8px)' }, { opacity: 1, transform: 'none' }]
      : [{ opacity: 1, transform: 'none' }, { opacity: 0, transform: 'translateY(-6px)' }],
      { duration: opening ? duration : duration * 0.6, easing: EASE, fill: opening ? 'none' : 'forwards' });
    animation.onfinish = () => {
      body._animation = null;
      if (!opening) body.hidden = true;
      inner?.getAnimations().forEach(a => a.cancel());
      done?.();
    };
  };

  /* ---------- Disclosures: plus turns into minus; choices are remembered ---------- */
  const STATE_KEY = 'hengyi-site:disclosures';
  let remembered = {};
  try {
    const value = JSON.parse(localStorage.getItem(STATE_KEY) || '{}');
    if (value && typeof value === 'object' && !Array.isArray(value)) remembered = value;
  } catch { /* Defaults apply. */ }
  const remember = (id, open) => {
    remembered[id] = open;
    try { localStorage.setItem(STATE_KEY, JSON.stringify(remembered)); } catch { /* Not remembered. */ }
  };
  const firstVisit = Object.keys(remembered).length === 0;

  let searchSnapshot = null;
  const disclosures = [...document.querySelectorAll('details.disclosure')];
  disclosures.forEach(details => {
    const summary = details.querySelector('summary');
    const body = details.querySelector('.disclosure-body');
    if (typeof remembered[details.id] === 'boolean') details.open = remembered[details.id];
    let open = details.open;
    const sync = () => {
      details.classList.toggle('is-open', open);
      summary.setAttribute('aria-expanded', String(open));
    };
    // Set the initial state without animating the plus into a minus.
    details.classList.add('is-settling');
    sync();
    requestAnimationFrame(() => requestAnimationFrame(() => details.classList.remove('is-settling')));
    if (open && firstVisit && details.dataset.hint !== undefined) details.classList.add('is-hinting');

    const toggle = () => {
      details.classList.remove('is-hinting');
      open = !open;
      sync();
      if (!searchSnapshot?.has(details)) remember(details.id, open);
      animateHeight(body, open, {
        prepare: () => { if (open) details.open = true; },
        done: () => { if (!open) { details.open = false; body.hidden = false; } }
      });
    };
    if (details.classList.contains('course')) {
      details.addEventListener('keydown', event => {
        if (event.defaultPrevented || composing(event) || event.key !== 'Escape' || !open) return;
        event.preventDefault();
        summary.focus();
        toggle();
      });
    }
    details._toggle = toggle;
    details._isOpen = () => open;
    details._setOpen = value => {
      body._animation?.cancel();
      body._animation = null;
      body.firstElementChild?.getAnimations().forEach(a => a.cancel());
      open = details.open = value;
      body.hidden = false;
      sync();
    };
    summary.addEventListener('click', event => { event.preventDefault(); toggle(); });
  });

  // A long course list ends with a button that scrolls back to its heading, then closes it.
  document.querySelectorAll('.course').forEach(details => {
    const button = details.querySelector('.course-collapse');
    if (!button) return;
    button.hidden = false;
    button.addEventListener('click', () => {
      const summary = details.querySelector('summary');
      const bar = document.querySelector('.bar').getBoundingClientRect().height;
      const target = Math.max(0, window.scrollY + summary.getBoundingClientRect().top - bar - 16);
      const close = () => { if (details._isOpen()) details._toggle(); summary.focus({ preventScroll: true }); };
      if (!animates(button) || Math.abs(target - window.scrollY) < 2) { window.scrollTo({ top: target, behavior: 'instant' }); close(); return; }
      const start = window.scrollY;
      const began = performance.now();
      const duration = Math.min(900, 360 + Math.abs(target - start) * 0.25);
      let frame;
      const stop = () => { cancelAnimationFrame(frame); ['wheel', 'touchstart', 'keydown', 'pointerdown', 'pagehide'].forEach(t => window.removeEventListener(t, stop)); };
      ['wheel', 'touchstart', 'keydown', 'pointerdown', 'pagehide'].forEach(t => window.addEventListener(t, stop, { passive: true }));
      const step = now => {
        const p = Math.min(1, (now - began) / duration);
        window.scrollTo({ top: start + (target - start) * (1 - Math.pow(1 - p, 3)), behavior: 'instant' });
        if (p < 1) frame = requestAnimationFrame(step); else { stop(); close(); }
      };
      frame = requestAnimationFrame(step);
    });
  });

  /* Course search temporarily opens matching groups without changing saved choices. */
  const courses = document.getElementById('coursework');
  const search = courses.querySelector('.course-search');
  const searchButton = search.querySelector('button');
  const input = search.querySelector('input');
  const empty = courses.querySelector('.course-empty');
  const resultStatus = courses.querySelector('[role="status"]');
  const groups = [...courses.querySelectorAll('.course')];
  const searchLabel = searchButton.title;
  const normalize = text => text.normalize('NFKC').toLowerCase().trim();
  const searchText = new Map([...courses.querySelectorAll('.course-row')].map(row => [row, normalize(row.dataset.courseSearch)]));

  // Filtering moves the list the way a native list updates: rows that stay slide from where
  // they were to where they now are, rows that come back fade in, and rows the query drops
  // fade out where they stood (a copy does, as the row itself is already gone). Groups that
  // open or close for the search do so at once. Typing on mid-motion starts from the screen.
  const ghosts = new Set();
  const moveList = change => {
    if (!animates(courses)) { change(); return; }
    const items = [...courses.querySelectorAll('.course > summary, .year > h4, .course-row, .course-end')];
    const bodies = groups.map(group => group.querySelector('.disclosure-body'));
    const before = new Map();
    for (const el of items) if (el.getClientRects().length) before.set(el, el.getBoundingClientRect());
    const heights = new Map(bodies.map(body => [body, body.getBoundingClientRect().height]));
    [...items, ...bodies].forEach(el => el.getAnimations().forEach(a => a.cancel()));
    ghosts.forEach(ghost => ghost.remove());
    ghosts.clear();
    const openBefore = new Set(groups.filter(group => group._isOpen() && !group.hidden));
    change();
    // A group that stays open eases to its new height, so what follows moves with the list.
    for (const group of openBefore) {
      if (!group._isOpen() || group.hidden) continue;
      const body = group.querySelector('.disclosure-body');
      const to = body.getBoundingClientRect().height;
      if (Math.abs(to - heights.get(body)) > 0.5) body.animate([{ height: `${heights.get(body)}px` }, { height: `${to}px` }], { duration: 300, easing: EASE });
    }
    for (const el of items) {
      const was = before.get(el);
      if (el.getClientRects().length) {
        if (!was) { el.animate([{ opacity: 0 }, { opacity: 1 }], { duration: 300, delay: 60, easing: EASE, fill: 'backwards' }); continue; }
        const now = el.getBoundingClientRect();
        const dx = was.left - now.left;
        const dy = was.top - now.top;
        if (Math.abs(dx) + Math.abs(dy) > 0.5) el.animate([{ transform: `translate(${dx}px, ${dy}px)` }, { transform: 'none' }], { duration: 300, easing: EASE });
      } else if (was && el.classList.contains('course-row')) {
        // Only a row its open group drops; a group that closes takes its rows with it.
        const group = el.closest('.course');
        if (!openBefore.has(group) || !group._isOpen() || group.hidden) continue;
        const body = group.querySelector('.disclosure-body');
        const origin = body.getBoundingClientRect();
        const ghost = el.cloneNode(true);
        ghost.className = 'course-row course-ghost';
        ghost.removeAttribute('hidden');
        ghost.setAttribute('aria-hidden', 'true');
        ghost.inert = true;
        Object.assign(ghost.style, { left: `${was.left - origin.left}px`, top: `${was.top - origin.top}px`, width: `${was.width}px`, height: `${was.height}px` });
        body.append(ghost);
        ghosts.add(ghost);
        ghost.animate([{ opacity: 1 }, { opacity: 0, transform: 'scale(0.97)' }], { duration: 200, easing: 'ease-out', fill: 'forwards' })
          .onfinish = () => { ghost.remove(); ghosts.delete(ghost); };
      }
    }
  };

  const filterCourses = () => {
    const query = normalize(input.value);
    if (!query && !searchSnapshot) return;
    moveList(() => applyFilter(query));
  };
  const applyFilter = query => {
    if (!searchSnapshot) searchSnapshot = new Map(groups.map(group => [group, group._isOpen()]));
    const terms = query.split(/\s+/);
    let total = 0;
    for (const group of groups) {
      let matches = 0;
      for (const year of group.querySelectorAll('.year')) {
        let yearMatches = 0;
        for (const row of year.querySelectorAll('.course-row')) {
          row.hidden = !terms.every(term => searchText.get(row).includes(term));
          if (!row.hidden) yearMatches++;
        }
        year.hidden = yearMatches === 0;
        matches += yearMatches;
      }
      total += matches;
      group.hidden = !!query && matches === 0;
      const count = group.querySelector('.course-count');
      if (!count.dataset.total) count.dataset.total = count.textContent;
      count.textContent = query ? String(matches) : count.dataset.total;
      group._setOpen(query ? matches > 0 : searchSnapshot.get(group));
    }
    empty.hidden = !query || total > 0;
    resultStatus.textContent = query ? (total ? resultStatus.dataset.label + ' · ' + total : empty.textContent) : '';
    if (!query) searchSnapshot = null;
  };
  const showSearch = (open, focusControl = true) => {
    input.inert = !open;
    searchButton.setAttribute('aria-expanded', String(open));
    searchButton.title = open ? searchButton.dataset.close : searchLabel;
    searchButton.setAttribute('aria-label', searchButton.title);
    if (!open) { input.value = ''; filterCourses(); }
    if (focusControl) (open ? input : searchButton).focus({ preventScroll: true });
  };
  input.inert = true;
  input.hidden = false;
  search.hidden = false;
  searchButton.addEventListener('click', () => showSearch(input.inert));
  input.addEventListener('input', event => { if (!composing(event)) filterCourses(); });
  input.addEventListener('compositionend', filterCourses);

  // Keep the native link and PDF viewer. Only the departing history entry needs a bookmark.
  courses.addEventListener('click', event => {
    const link = event.target.closest('.course-row a[href]');
    if (!link || link.target || link.hasAttribute('download') || event.defaultPrevented ||
        event.button || event.ctrlKey || event.metaKey || event.shiftKey || event.altKey) return;
    const courseReturn = {
      href: link.href, group: link.closest('.course').id,
      offset: link.getBoundingClientRect().top, search: !input.inert, query: input.value,
      open: Object.fromEntries(disclosures.map(d => [d.id, searchSnapshot?.get(d) ?? d._isOpen()])),
    };
    history.replaceState({ ...history.state, courseReturn }, '');
  });
  let restoring = false;
  window.addEventListener('pageshow', event => {
    const place = history.state?.courseReturn;
    if (!place || (!event.persisted && performance.getEntriesByType('navigation')[0]?.type !== 'back_forward')) return;
    const { courseReturn, ...rest } = history.state;
    history.replaceState(rest, '');
    const group = groups.find(g => g.id === place.group);
    const link = group && [...group.querySelectorAll('.course-row a')].find(a => a.href === place.href);
    if (!link) return;
    restoring = true;
    searchSnapshot = null;
    for (const d of disclosures) if (typeof place.open[d.id] === 'boolean') d._setOpen(place.open[d.id]);
    input.value = place.query;
    showSearch(place.search, false);
    applyFilter(normalize(input.value));
    group._setOpen(true);
    const stop = new AbortController();
    const done = () => { restoring = false; stop.abort(); };
    for (const name of ['wheel', 'touchstart', 'pointerdown', 'keydown', 'pagehide'])
      window.addEventListener(name, done, { signal: stop.signal, passive: true });
    const align = () => {
      if (stop.signal.aborted || !link.getClientRects().length) return;
      window.scrollBy({ top: link.getBoundingClientRect().top - place.offset, behavior: 'instant' });
      link.focus({ preventScroll: true });
    };
    requestAnimationFrame(() => {
      align();
      Promise.resolve(document.fonts?.ready).then(() => requestAnimationFrame(() => { align(); done(); }));
    });
  });
  document.addEventListener('click', event => {
    if (!input.inert && !courses.contains(event.target)) showSearch(false, false);
  });
  // Keep the matches available while the reader scrolls through a filtered list.
  if ('IntersectionObserver' in window) {
    const observer = new IntersectionObserver(entries => {
      for (const entry of entries) {
        const region = searchSnapshot ? courses : search;
        if (!restoring && !input.inert && entry.target === region && !entry.isIntersecting) {
          showSearch(false, false);
        }
      }
    });
    observer.observe(search);
    observer.observe(courses);
  }
  // "/" opens the search from anywhere on the page, as on documentation sites; the page
  // brings Coursework up under the bar first when it is out of view.
  document.addEventListener('keydown', event => {
    if (event.defaultPrevented || event.key !== '/' || event.metaKey || event.ctrlKey || event.altKey || composing(event)) return;
    if (event.target.closest?.('input, textarea, select, [contenteditable]')) return;
    event.preventDefault();
    // Lands where the Coursework link in the bar does (scroll-padding-top in site.css).
    const top = courses.getBoundingClientRect().top;
    if (top < 0 || top > window.innerHeight / 2) courses.scrollIntoView({ block: 'start', behavior: reduced.matches ? 'instant' : 'smooth' });
    if (input.inert) showSearch(true); else input.focus({ preventScroll: true });
  });
  courses.addEventListener('keydown', event => {
    if (event.defaultPrevented || composing(event)) return;
    if (!input.inert && !event.altKey && !event.ctrlKey && !event.metaKey &&
        (event.key === 'ArrowDown' || event.key === 'ArrowUp')) {
      const row = event.target.closest('.course-row');
      if (event.target !== input && !row) return;
      const matches = [...courses.querySelectorAll('.course-row:not([hidden])')].filter(r => r.getClientRects().length);
      const index = row ? matches.indexOf(row) : -1;
      const next = index + (event.key === 'ArrowDown' ? 1 : -1);
      const destination = next === -1 ? input : matches[next]?.querySelector('.resource, a');
      if (destination) { event.preventDefault(); destination.focus(); }
    }
    if (event.key === 'Escape' && !input.inert) {
      event.preventDefault();
      event.stopPropagation();
      showSearch(false);
    }
  }, true);

  // Print everything, then restore.
  let printed = [];
  window.addEventListener('beforeprint', () => { printed = disclosures.filter(d => !d.open); printed.forEach(d => { d.open = true; }); });
  window.addEventListener('afterprint', () => { printed.forEach(d => { d.open = false; }); printed = []; });

  /* ---------- Citations: the card grows out of the Cite capsule ---------- */
  // Opening, the card starts as the capsule (its place, size and round ends) and grows
  // to full size while the page below makes room; the BibTeX rises in once there is
  // room for it. Closing is its own motion: the text fades first, the card folds back
  // into the capsule, and the capsule swells a little as it takes it. A press midway
  // turns round from the shape on screen.
  const foldCitation = (button, box, opening) => {
    const card = box.firstElementChild;
    const content = [...card.children];
    const running = [box, card, button, ...content].flatMap(el => el.getAnimations());
    const from = { height: box.getBoundingClientRect().height, transform: getComputedStyle(card).transform, clip: getComputedStyle(card).clipPath };
    running.forEach(a => a.cancel());
    if (opening) box.hidden = false;
    if (!animates(box)) { if (!opening) box.hidden = true; return; }
    box.style.overflow = 'visible';   // the card starts above the box, on the capsule
    const full = box.scrollHeight;
    const b = button.getBoundingClientRect();
    const c = card.getBoundingClientRect();
    const capsule = {
      transform: `translate(${b.left - c.left}px, ${b.top - c.top}px)`,
      clip: `inset(0px ${c.width - b.width}px ${c.height - b.height}px 0px round ${b.height / 2}px)`,
    };
    const whole = { transform: 'translate(0px, 0px)', clip: 'inset(0px 0px 0px 0px round 12px)' };
    const start = from.clip === 'none' ? (opening ? capsule : whole) : { transform: from.transform === 'none' ? whole.transform : from.transform, clip: from.clip };
    const end = opening ? whole : capsule;
    const duration = opening ? 450 : 360;
    const delay = opening ? 0 : 100;
    const timing = { duration, delay, easing: EASE, fill: 'both' };
    const height = box.animate([{ height: `${from.height}px` }, { height: `${opening ? full : 0}px` }], timing);
    card.animate([
      { transform: start.transform, clipPath: start.clip, opacity: opening && from.clip === 'none' ? 0.4 : 1 },
      { transform: end.transform, clipPath: end.clip, opacity: opening ? 1 : 0.4 },
    ], timing);
    content.forEach(el => el.animate(opening
      ? [{ opacity: 0, transform: 'translateY(6px)' }, { opacity: 1, transform: 'none' }]
      : [{ opacity: 1 }, { opacity: 0 }],
      opening ? { duration: 300, delay: 150, easing: EASE, fill: 'backwards' } : { duration: 120, easing: 'ease-in', fill: 'forwards' }));
    height.onfinish = () => {
      [box, card, ...content].forEach(el => el.getAnimations().forEach(a => a.cancel()));
      box.style.overflow = '';
      if (opening) return;
      box.hidden = true;
      button.animate([{ transform: 'scale(1)' }, { transform: 'scale(1.06)' }, { transform: 'scale(1)' }], { duration: 300, easing: EASE });
    };
  };
  document.querySelectorAll('.cite').forEach(button => {
    const box = document.getElementById(button.getAttribute('aria-controls'));
    button.hidden = false;
    const escape = event => {
      if (event.key !== 'Escape' || event.defaultPrevented || composing(event) || button.getAttribute('aria-expanded') !== 'true') return;
      event.preventDefault();
      button.click();
      button.focus({ preventScroll: true });
    };
    button.addEventListener('keydown', escape);
    box.addEventListener('keydown', escape);
    button.addEventListener('click', () => {
      const opening = button.getAttribute('aria-expanded') !== 'true';
      button.setAttribute('aria-expanded', String(opening));
      foldCitation(button, box, opening);
    });
  });

  /* ---------- Copying: the icon turns into a check mark; a status is spoken ---------- */
  const status = document.getElementById('status');
  let toastTimer;
  const announceCopy = (message, failed = false) => {
    status.classList.toggle('visually-hidden', !failed);
    status.classList.toggle('copy-toast', failed);
    clearTimeout(toastTimer);
    status.textContent = message;
    toastTimer = setTimeout(() => { status.textContent = ''; }, 3500);
  };
  // Messages in the page's language come from data-label-* on <html>.
  const words = document.documentElement.dataset;
  const copy = async (text, button) => {
    clearTimeout(button._timer);
    button.title = words.labelCopy;
    button.classList.remove('is-done', 'is-error');
    try {
      await navigator.clipboard.writeText(text);
      button.classList.add('is-done');
      button.title = words.labelCopied;
      announceCopy(words.labelCopied);
    } catch {
      button.classList.add('is-error');
      announceCopy(words.labelCopyFailed, true);
      if (animates(button)) button.animate([{ transform: 'translateX(0)' }, { transform: 'translateX(-3px)' }, { transform: 'translateX(3px)' }, { transform: 'translateX(0)' }], { duration: 300 });
    }
    button._timer = setTimeout(() => {
      button.title = words.labelCopy;
      button.classList.remove('is-done', 'is-error');
    }, 1800);
  };
  if (navigator.clipboard?.writeText) {
    document.querySelectorAll('[data-copy]').forEach(button => {
      button.hidden = false;
      button.addEventListener('click', () => {
        const source = document.querySelector(button.dataset.copy);
        if (source) copy(source.textContent.trim(), button);
      });
    });
  }

  /* ---------- Header: one section title at a time, and a sliding pill ---------- */
  const bar = document.querySelector('.bar');
  const label = bar.querySelector('.current');
  const nav = bar.querySelector('.nav');
  const links = [...nav.querySelectorAll('a')];
  const sections = [...document.querySelectorAll('[data-section]')];
  const overview = document.querySelector('.overview');
  const toTop = document.querySelector('.to-top');
  const pill = document.createElement('span');
  pill.className = 'nav-pill';
  pill.setAttribute('aria-hidden', 'true');
  nav.prepend(pill);
  // The selection travels as a lens (glass.js); boxes are centre and size within the nav.
  const glass = window.SiteGlass?.pill(pill, { rest: 1.5, full: 5 });
  const boxOf = (left, width, link) => ({ x: left + width / 2, y: link.offsetTop + link.offsetHeight / 2, w: width, h: link.offsetHeight });
  const placePill = (box, instant = false) => {
    if (glass) { glass.place(box, { instant }); return; }
    Object.assign(pill.style, { left: `${box.x - box.w / 2}px`, top: `${box.y - box.h / 2}px`, width: `${box.w}px`, height: `${box.h}px` });
  };

  // The bar's title follows the scroll, as a large title does on iOS: there is no
  // animation to play, only a position. It names the same section as the pill. While that
  // section's heading slides under the bar its name comes in with it (opacity and a few
  // pixels of rise track how much of the heading has gone under); in the last 40 px before
  // the next section takes over, it goes out the same way. Scrolling back plays it
  // backwards; stopping halfway stops it.
  const headings = sections.map(section => section.querySelector('h2'));
  const LEAD = 40;
  const clamp = x => Math.min(1, Math.max(0, x));
  let labelText = '';
  const setLabel = (text, amount = 0, rise = 0) => {
    if (text !== labelText) label.textContent = labelText = text;
    label.style.opacity = text ? String(amount) : '';
    label.style.transform = text && amount < 1 && !reduced.matches ? `translateY(${rise * (1 - amount)}px)` : '';
  };
  // current: the pill's section; takeover(i): how far section i is from becoming current.
  const updateLabel = (barBottom, current, takeover) => {
    const k = sections.indexOf(current);
    const heading = headings[k]?.getBoundingClientRect();
    if (!heading || heading.top >= barBottom) { setLabel(''); return; }
    const coming = clamp((barBottom - heading.top) / heading.height);
    const going = k + 1 < sections.length ? clamp(takeover(k + 1) / LEAD) : 1;
    setLabel(headings[k].textContent, Math.min(coming, going), going < coming ? -4 : 4);
  };

  let navGesture = null;
  let clicked = null;
  let settleTimer;
  const update = () => {
    const barBottom = bar.getBoundingClientRect().bottom;
    let current = null;
    for (const section of sections) if (section.getBoundingClientRect().top <= barBottom + 24) current = section;
    // The last section (Skills) is too short to reach the bar. At the bottom of the page it
    // takes over once the section above has scrolled its heading away; Skills has no link,
    // so the pill fades as it does at the top.
    const last = sections[sections.length - 1];
    const toEnd = document.documentElement.scrollHeight - window.innerHeight - window.scrollY - 2;
    if (toEnd <= 0 && current && current !== last && current.querySelector('h2').getBoundingClientRect().top < barBottom) current = last;
    updateLabel(barBottom, current, i => {
      const gap = sections[i].getBoundingClientRect().top - barBottom - 24;
      return sections[i] === last ? Math.min(gap, toEnd) : gap;
    });
    bar.classList.toggle('is-scrolled', window.scrollY > 8);

    const selected = clicked || current;
    let active = null;
    links.forEach(link => {
      if (selected && link.getAttribute('href') === `#${selected.id}`) { link.setAttribute('aria-current', 'location'); active = link; }
      else link.removeAttribute('aria-current');
    });
    if (active && !navGesture?.dragging) {
      const appearing = !pill.classList.contains('is-visible');
      placePill(boxOf(active.offsetLeft, active.offsetWidth, active), appearing);
    }
    pill.classList.toggle('is-visible', Boolean(active) || !!navGesture?.dragging);

    if (toTop) {
      const visible = overview.getBoundingClientRect().bottom <= barBottom;
      toTop.classList.toggle('is-visible', visible);
      toTop.tabIndex = visible ? 0 : -1;
      toTop.setAttribute('aria-hidden', String(!visible));
    }
  };

  // Keep the clicked tab selected through its smooth scroll; any user input takes over.
  const release = () => { clearTimeout(settleTimer); if (clicked) { clicked = null; update(); } };
  // Back to top: the scroll is driven frame by frame (not native smooth scrolling)
  // so any input from the reader stops it at once.
  let ride = null;
  const land = () => { if (ride) { cancelAnimationFrame(ride); ride = null; } };
  links.forEach(link => link.addEventListener('click', event => {
    if (event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
    clicked = sections.find(s => `#${s.id}` === link.getAttribute('href')) || null;
    clearTimeout(settleTimer);
    settleTimer = setTimeout(release, 250);
    update();
  }));
  ['wheel', 'touchstart'].forEach(type => window.addEventListener(type, () => { release(); land(); }, { passive: true }));
  window.addEventListener('pointerdown', event => { if (!toTop?.contains(event.target)) land(); }, { passive: true });
  window.addEventListener('keydown', event => {
    if (!composing(event) && ['ArrowUp', 'ArrowDown', 'PageUp', 'PageDown', 'Home', 'End', ' ', 'Tab', 'Escape'].includes(event.key)) { release(); land(); }
  });

  let queued = false;
  window.addEventListener('scroll', () => {
    if (clicked) { clearTimeout(settleTimer); settleTimer = setTimeout(release, 250); }
    if (queued) return;
    queued = true;
    requestAnimationFrame(() => { queued = false; update(); });
  }, { passive: true });
  // Keep taps native; horizontal movement takes over only after a short threshold.
  const linkCenter = link => link.offsetLeft + link.offsetWidth / 2;
  const previewNav = clientX => {
    const x = clientX - nav.getBoundingClientRect().left;
    // Phones hide the Education link (site.css), so only the links on show count.
    const shown = links.filter(link => link.offsetWidth);
    const right = shown.find(link => linkCenter(link) >= x) || shown[shown.length - 1];
    const left = shown[Math.max(0, shown.indexOf(right) - 1)];
    const span = linkCenter(right) - linkCenter(left);
    const t = span ? Math.max(0, Math.min(1, (x - linkCenter(left)) / span)) : 0;
    const nearest = t < 0.5 ? left : right;
    const ratio = reduced.matches ? Number(nearest === right) : t;
    const start = left.offsetLeft + ratio * (right.offsetLeft - left.offsetLeft);
    const width = left.offsetWidth + ratio * (right.offsetWidth - left.offsetWidth);
    placePill(boxOf(start, width, left));
    return nearest;
  };
  let suppressNavClick = false;
  const finishNav = (cancelled = true) => {
    if (!navGesture) return;
    const { id, link, dragging, hold } = navGesture;
    navGesture = null;
    clearTimeout(hold);
    if (link.hasPointerCapture(id)) link.releasePointerCapture(id);
    nav.classList.remove('is-tracking');
    glass?.press(false);
    suppressNavClick = cancelled || dragging;
    if (dragging) { glass?.drag(false); update(); }
  };
  // Dragging starts after a short horizontal move, or by holding a press on another section:
  // the lens then comes to the finger, and letting go jumps to the nearest section.
  const startDrag = (event = null) => {
    navGesture.dragging = true;
    clearTimeout(navGesture.hold);
    if (event) navGesture.link.setPointerCapture(event.pointerId);
    window.scrollTo({ top: window.scrollY, behavior: 'instant' });
    nav.classList.add('is-tracking');
    pill.classList.add('is-visible');
    glass?.drag(true);
  };
  nav.addEventListener('pointerdown', event => {
    if (!event.isPrimary || event.button !== 0 || navGesture) return;
    suppressNavClick = false;
    const link = event.target.closest('a');
    if (!link || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
    navGesture = { id: event.pointerId, link, x: event.clientX, y: event.clientY, dragging: false, hold: null };
    // The glass opens where the press lands: in place on the current section, and on another
    // one once the press has been held for a moment (a quick click just travels there).
    const rect = pill.getBoundingClientRect();
    if (link.hasAttribute('aria-current')) glass?.press(true, (event.clientX - rect.left) / rect.width);
    else if (glass && !reduced.matches) {
      const gesture = navGesture;
      gesture.hold = setTimeout(() => {
        if (navGesture !== gesture || gesture.dragging) return;
        startDrag();
        glass.press(true);
        previewNav(gesture.x);
      }, 100);
    }
  });
  nav.addEventListener('dragstart', event => { if (navGesture) event.preventDefault(); });
  window.addEventListener('pointermove', event => {
    if (event.pointerId !== navGesture?.id) return;
    if (!navGesture.dragging) {
      const dx = Math.abs(event.clientX - navGesture.x);
      const dy = Math.abs(event.clientY - navGesture.y);
      if (dy > dx && dy >= 6) { finishNav(); return; }
      if (dx < 6) return;
      startDrag(event);
    }
    previewNav(event.clientX);
  });
  window.addEventListener('pointerup', event => {
    if (event.pointerId !== navGesture?.id) return;
    const bounds = nav.getBoundingClientRect();
    const inside = event.clientX >= bounds.left && event.clientX <= bounds.right &&
      event.clientY >= bounds.top && event.clientY <= bounds.bottom;
    const destination = inside && navGesture.dragging ? previewNav(event.clientX) : null;
    finishNav(!inside);
    if (destination) destination.click();
  });
  nav.addEventListener('click', event => {
    if (suppressNavClick && event.detail > 0) {
      event.preventDefault();
      event.stopImmediatePropagation();
      suppressNavClick = false;
    }
  }, true);
  for (const type of ['pointercancel', 'lostpointercapture']) {
    nav.addEventListener(type, event => { if (event.pointerId === navGesture?.id) finishNav(); });
  }
  window.addEventListener('blur', () => { finishNav(); land(); });
  window.addEventListener('popstate', () => { release(); land(); });
  window.addEventListener('keydown', event => {
    if (event.key === 'Escape' && navGesture && !composing(event)) {
      event.preventDefault();
      finishNav();
    }
  }, true);
  window.addEventListener('pagehide', () => { finishNav(); release(); land(); });

  // Only layout changes from outside (window size, fonts arriving) snap the pill into place;
  // moving between sections always slides.
  const snap = () => {
    pill.classList.remove('is-visible');
    update();
  };
  window.addEventListener('resize', () => { finishNav(); snap(); });
  document.fonts?.ready.then(snap);
  update();

  // The button is glass: it swells under the pointer and follows a press a little way.
  if (toTop) window.SiteGlass?.button(toTop);
  toTop?.addEventListener('click', event => {
    event.preventDefault();
    release();
    land();
    document.getElementById('main')?.focus({ preventScroll: true });
    const start = window.scrollY;
    if (start < 2 || !animates(toTop)) { window.scrollTo({ top: 0, behavior: 'instant' }); return; }
    const began = performance.now();
    const duration = Math.min(1100, 350 + start * 0.25);
    // Stop a pending focus scroll. Layout changes (e.g. a closing citation)
    // can move the viewport too, so cancel on user input, not a pixel delta.
    window.scrollTo({ top: start, behavior: 'instant' });
    const step = now => {
      const p = Math.max(0, Math.min(1, (now - began) / duration));
      window.scrollTo({ top: Math.round(start * Math.pow(1 - p, 3)), behavior: 'instant' });
      ride = p < 1 ? requestAnimationFrame(step) : null;
    };
    ride = requestAnimationFrame(step);
  });

  /* ---------- Language switch: fade out, then go ---------- */
  // The next page fades in on its own (appearance.js). Plain links still work without this.
  document.querySelectorAll('a[hreflang]').forEach(link => link.addEventListener('click', event => {
    if (event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
    if (reduced.matches) return;
    event.preventDefault();
    try { sessionStorage.setItem('hengyi-site:language-switch', '1'); } catch { /* No fade-in then. */ }
    root.classList.add('lang-leaving');
    setTimeout(() => { window.location.href = link.href; }, 150);
  }));
  root.addEventListener('animationend', event => {
    if (event.animationName === 'lang-arrive') root.classList.remove('lang-arriving');
  });
  // Coming back with the Back button restores the page as it was left: faded out.
  window.addEventListener('pageshow', event => {
    if (event.persisted) root.classList.remove('lang-leaving', 'lang-arriving');
  });
})();
