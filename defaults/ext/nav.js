// WatchDecky: gamepad navigation for streaming sites (content script).
// It never reads form values (keyboard.js reads the search box only) and makes no network requests.
(() => {
  'use strict';

  // ---------- shared ----------
  const area = (e) => { const b = e.getBoundingClientRect(); return b.width * b.height; };
  let rootsCache = [document], rootsAt = -1e9;
  // The page plus open shadow roots (some players are built that way).
  function deep(sel) {
    if (performance.now() - rootsAt > 1000) {
      rootsCache = [document];
      for (let i = 0; i < rootsCache.length; i++) {
        for (const e of rootsCache[i].querySelectorAll('*')) if (e.shadowRoot) rootsCache.push(e.shadowRoot);
      }
      rootsAt = performance.now();
    }
    return rootsCache.flatMap((r) => [...r.querySelectorAll(sel)]);
  }
  const media = () => deep('video').filter((v) => v.getBoundingClientRect().width > 80).sort((a, b) => area(b) - area(a))[0];

  let fast = null; // the video being played at double speed, and its normal rate
  function control(cmd, sec) {
    if (cmd === 'normal') {
      if (fast) fast.v.playbackRate = fast.rate;
      fast = null;
      return true;
    }
    const v = media();
    if (!v) return false;
    if (cmd === 'fast' && !fast) { fast = { v, rate: v.playbackRate }; v.playbackRate = 2; }
    if (cmd === 'toggle') v.paused ? v.play().catch(() => {}) : v.pause();
    if (cmd === 'seek') {
      const k = v.seekable;
      const start = k.length ? k.start(0) : 0;
      const end = k.length ? k.end(k.length - 1) : v.duration;
      if (Number.isFinite(end)) v.currentTime = Math.max(start, Math.min(end - 0.5, v.currentTime + sec));
    }
    return true;
  }

  // ---------- games ----------
  // While a game is streamed, the gamepad belongs to it, and only holding Select + Start closes.
  const SITE = globalThis.watchDeckySite || {};
  const GAME = SITE.kind === 'game';
  const streaming = () => !!document.fullscreenElement || !!document.pointerLockElement || deep('video').some((v) =>
    v.srcObject instanceof MediaStream && v.readyState > 0 && !v.ended && area(v) > innerWidth * innerHeight * 0.4);

  // Inside iframes only carry out commands from the parent page.
  if (window !== top) {
    if (GAME) setInterval(() => streaming() && innerWidth * innerHeight > 100000 && top.postMessage({ watchDeckyGame: true }, '*'), 500);
    addEventListener('message', (e) => {
      if (e.source !== parent || !e.data?.watchDecky) return;
      if (control(e.data.watchDecky, Number(e.data.sec) || 0)) return;
      for (const f of document.querySelectorAll('iframe')) f.contentWindow.postMessage(e.data, '*');
    });
    return;
  }

  const NETFLIX = /(^|\.)netflix\.com$/.test(location.hostname);
  const YOUTUBE = /(^|\.)youtube\.com$/.test(location.hostname);
  const HOME = NETFLIX ? '/browse' : '/';
  // Pages for televisions move a selection of their own with the arrow keys. YouTube has one only at this address.
  const TV = SITE.view === 'tv' && (!YOUTUBE || location.pathname.startsWith('/tv'));
  // Outside the service, "home" is the way back to it.
  const host = (h) => h.replace(/^www\./, '');
  const away = !!SITE.url && SITE.blockLinks === false && !`.${location.hostname}`.endsWith(`.${host(new URL(SITE.url).hostname)}`);
  const goHome = () => location.assign(away || TV ? SITE.url : HOME);
  let gameUntil = 0;
  if (GAME) addEventListener('message', (e) => { if (e.data?.watchDeckyGame) gameUntil = performance.now() + 1500; });
  const SEL = 'a[href],button,input:not([type=hidden]),select,textarea,[role=button],[role=link],' +
    '[role=menuitem],[role=menuitemradio],[role=option],[role=tab],[tabindex="0"],' +
    '[data-uia^="subtitle-item"],[data-uia^="audio-item"],[data-uia="titleCard--container"]';
  const NAVBAR = 'nav,header,[role=banner],[data-uia="navigation"],#masthead-container';
  const SCROLLER = '[data-uia="carousel-scroller"]';
  const ARROWS = '[data-uia="carousel-hawkins-left-button"],[data-uia="carousel-hawkins-right-button"]';
  const SKIP = '[data-uia^="player-skip"],[data-uia^="next-episode-seamless-button"]';
  const CONT = '[data-uia*="interrupt-autoplay-continue"]';

  // Advertising is never a target for the d-pad.
  const ADS = 'ytd-ad-slot-renderer,ytd-promoted-sparkles-web-renderer,#player-ads,.ytp-ad-player-overlay-layout,[href*="googleadservices.com"],[href*="doubleclick.net"]';
  const SKIP_AD = '.ytp-skip-ad-button,.ytp-skip-ad button,.ytp-ad-skip-button-modern,.ytp-ad-skip-button';

  let cur = null, curRect = null, busy = false, controlsUntil = 0;

  // ---------- appearance ----------
  const TOP = 'position:fixed;z-index:2147483647;pointer-events:none;display:none;box-sizing:border-box;';
  const box = (css) => { const d = document.createElement('div'); d.style.cssText = TOP + css; return d; };
  const ring = box('border:4px solid #fff;border-radius:8px;box-shadow:0 0 0 3px #e50914,0 0 18px #000;');
  ring.id = 'watchdecky-ring';
  const toast = box('top:12%;left:50%;transform:translateX(-50%);background:#000c;color:#fff;font:600 26px sans-serif;padding:12px 24px;border-radius:12px;');
  const pointer = box('width:26px;height:26px;margin:-13px 0 0 -13px;border-radius:50%;background:#e50914aa;border:3px solid #fff;box-shadow:0 0 8px #000;');
  document.documentElement.append(ring, toast, pointer);
  let toastT;
  // Text, optionally with the button for an action before or after it.
  const say = (t, before, after, ms = 1100) => {
    toast.textContent = t;
    if (before) toast.insertAdjacentHTML('afterbegin', `${buttonFor(before)} &nbsp;`);
    if (after) toast.insertAdjacentHTML('beforeend', ` ${buttonFor(after)}`);
    toast.style.display = 'block';
    clearTimeout(toastT); toastT = setTimeout(() => (toast.style.display = 'none'), ms);
  };

  // ---------- button actions on the screen (off by default) ----------
  // Each action reports what it really did, so the label always fits the moment. Nothing is shown while typing or in a game.
  const badge = document.createElement('div');
  badge.id = 'watchdecky-badge';
  badge.popover = 'manual'; // stays visible above fullscreen players
  badge.style.cssText = 'position:fixed;inset:auto auto 7% 50%;transform:translateX(-50%);margin:0;border:0;pointer-events:none;' +
    'background:#000d;color:#fff;font:600 24px sans-serif;padding:10px 22px;border-radius:12px;white-space:nowrap;';
  const LAST = 'watchdecky-did';
  let badgeT;
  function raise() {
    if (!badge.isConnected) document.documentElement.append(badge);
    if (badge.matches(':popover-open')) badge.hidePopover();
    badge.showPopover();
  }
  /** Shows what a button did. Returns false if the option is off. */
  function did(action, text, hold = false) {
    if (!config.showButtons) return false;
    badge.innerHTML = `${buttonFor(action)}${hold ? ' <small>(hold)</small>' : ''} &nbsp;<span style="color:#ffb02e"></span>`;
    badge.lastChild.textContent = text;
    raise();
    clearTimeout(badgeT);
    badgeT = setTimeout(() => badge.hidePopover(), 1600);
    return true;
  }
  const leaving = (action, text) => { // the page is about to change: show it on the next one as well
    if (did(action, text)) try { sessionStorage.setItem(LAST, JSON.stringify([action, text, Date.now()])); } catch {}
  };
  addEventListener('fullscreenchange', () => badge.matches(':popover-open') && raise());
  function resume() {
    try {
      const [action, text, at] = JSON.parse(sessionStorage.getItem(LAST)) || [];
      sessionStorage.removeItem(LAST);
      if (Date.now() - at < 6000) did(action, text);
    } catch {}
  }

  addEventListener('pageshow', (e) => e.persisted && resume()); // "back" may bring a page back as it was

  // ---------- helpers ----------
  function shown(el) {
    const r = el.getBoundingClientRect();
    return r.width > 4 && r.height > 4 && el.checkVisibility({ opacityProperty: true, visibilityProperty: true });
  }
  const find = (s) => [...document.querySelectorAll(s)].find(shown);
  const label = (e) => `${e.getAttribute('aria-label') || ''} ${e.title || ''} ${e.textContent || ''}`.trim().slice(0, 120);
  const button = (re, root) => (root ? [...root.querySelectorAll('button,[role=button]')] : deep('button,[role=button]'))
    .find((e) => shown(e) && [e.getAttribute('aria-label'), e.title, e.textContent].some((t) => t && re.test(t.trim().slice(0, 120))));
  const frame = () => [...document.querySelectorAll('iframe')].filter(shown).sort((a, b) => area(b) - area(a))[0];
  const textField = (e) => e && (/^(textarea)$/i.test(e.tagName) || e.isContentEditable ||
    (e.tagName === 'INPUT' && !/^(checkbox|radio|button|submit|range)$/.test(e.type)));
  const typing = () => textField(document.activeElement);
  const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
  const mid = (r) => [r.left + r.width / 2, r.top + r.height / 2];
  const cached = (fn, ms) => { let v, t = -1e9; return (now = performance.now()) => (now - t > ms ? ((t = now), (v = fn())) : v); };

  function fsElement() { // also inside shadow DOM
    let f = document.fullscreenElement;
    while (f?.shadowRoot?.fullscreenElement) f = f.shadowRoot.fullscreenElement;
    return f;
  }
  const inside = (e, root) => { for (let n = e; n; n = n.parentNode || n.host) if (n === root) return true; return false; };

  // The element of a player that fills the screen, or null.
  const watching = cached(() => {
    if (NETFLIX) return location.pathname.startsWith('/watch') ? document.querySelector('[data-uia="player"]') : null;
    if (document.fullscreenElement) return fsElement();
    const v = media(); // a muted background video on a landing page is not a player
    return v && !v.muted && v.readyState > 0 && area(v) > innerWidth * innerHeight * 0.8 ? document.body : null;
  }, 100);

  const scope = cached(() => {
    const w = watching();
    if (w) return w;
    const d = deep('[role=dialog],[aria-modal=true],dialog[open]').filter((e) => shown(e) && [...e.querySelectorAll(SEL)].some(shown));
    return d.at(-1) || document;
  }, 100);

  function send(cmd, sec) {
    if (NETFLIX && !/^(fast|normal)$/.test(cmd)) return window.postMessage({ watchDeckyNetflix: cmd, sec }, location.origin);
    if (document.fullscreenElement?.localName !== 'iframe' && control(cmd, sec)) return;
    frame()?.contentWindow.postMessage({ watchDecky: cmd, sec }, '*');
  }

  // ---------- d-pad navigation ----------
  function candidates() {
    const sc = scope();
    let els = sc === document ? deep(SEL) : watching() ? deep(SEL).filter((e) => inside(e, sc)) : [...sc.querySelectorAll(SEL)];
    els = els.filter((e) => {
      if (e.disabled || e.matches(ARROWS) || (e.closest(ADS) && !e.matches(SKIP_AD)) || !shown(e)) return false;
      const s = e.closest(SCROLLER);
      const [x] = mid(e.getBoundingClientRect());
      const c = s ? s.getBoundingClientRect() : { left: 0, right: innerWidth };
      return x > Math.max(0, c.left) && x < Math.min(innerWidth, c.right);
    });
    // Keep one of nested elements: a link or button wins over its container.
    const set = new Set(els), drop = new Set();
    for (const e of els) for (let p = e.parentElement; p; p = p.parentElement) {
      if (set.has(p)) drop.add(p.matches('a,button') ? e : p);
    }
    return els.filter((e) => !drop.has(e));
  }

  function best(from, dir, list) {
    const horiz = dir === 'left' || dir === 'right';
    const [fx, fy] = mid(from);
    let win = null, winScore = Infinity;
    for (const e of list) {
      if (e === cur) continue;
      const r = e.getBoundingClientRect();
      const [x, y] = mid(r);
      const ahead = { left: fx - x, right: x - fx, up: fy - y, down: y - fy }[dir];
      const gap = { left: from.left - r.right, right: r.left - from.right, up: from.top - r.bottom, down: r.top - from.bottom }[dir];
      if (ahead <= 2 || gap < -Math.min(horiz ? r.width : r.height, horiz ? from.width : from.height) / 2) continue;
      const side = horiz ? Math.max(0, r.top - from.bottom, from.top - r.bottom) : Math.max(0, r.left - from.right, from.left - r.right);
      if (horiz && side > 0) continue; // sideways only within the same row
      const score = Math.max(0, gap) + side * 0.5 + Math.abs(horiz ? y - fy : x - fx) * 0.15;
      if (score < winScore) { winScore = score; win = e; }
    }
    return win;
  }

  function focus(el) {
    if (!el) return;
    cur = el;
    if (!watching()) el.scrollIntoView({ block: 'center', inline: 'nearest', behavior: 'instant' });
    curRect = el.getBoundingClientRect();
    if (typing()) document.activeElement.blur();
  }

  function first() {
    const list = candidates().filter((e) => { const [, y] = mid(e.getBoundingClientRect()); return y > 0 && y < innerHeight; });
    const good = list.filter((e) => !e.closest(NAVBAR));
    const play = scope() !== document && good.find((e) => e.matches('a[href^="/watch"],[data-uia="play-button"]'));
    return play || good[0] || list[0] || null;
  }

  const alive = () => cur && cur.isConnected && shown(cur) && (scope() === document || inside(cur, scope()));

  async function pageRow(scroller, dir) { // Netflix carousel
    const btn = scroller.querySelector(`[data-uia="carousel-hawkins-${dir}-button"]`);
    if (!btn || btn.disabled) return;
    const slotOf = (e) => Number(e.closest('[data-virtual-slot]')?.dataset.virtualSlot);
    const slot = slotOf(cur), href = cur.getAttribute('href');
    btn.click();
    let last = null;
    for (let i = 0; i < 15; i++) { // wait until the row stops sliding
      await sleep(80);
      const x = (scroller.querySelector('[data-virtual-slot]') || scroller).getBoundingClientRect().left;
      if (i > 2 && x === last) break;
      last = x;
    }
    const cards = candidates().filter((e) => scroller.contains(e));
    const other = cards.filter((e) => e.getAttribute('href') !== href);
    focus(cards.find((e) => slotOf(e) === slot + (dir === 'right' ? 1 : -1)) || (dir === 'right' ? other[0] : other.at(-1)));
  }

  // Ordinary carousel: an element of the same row that is off screen.
  function offscreen(dir) {
    const from = cur.getBoundingClientRect();
    const row = deep(SEL).filter((e) => {
      const r = e.getBoundingClientRect(), [x, y] = mid(r);
      return !e.disabled && shown(e) && (x <= 0 || x >= innerWidth) && Math.abs(y - mid(from)[1]) < from.height / 2 && Math.abs(x) < innerWidth * 2;
    });
    const el = best(from, dir, row);
    if (!el) return false;
    cur = el;
    el.scrollIntoView({ block: 'nearest', inline: 'center', behavior: 'instant' });
    return true;
  }

  async function move(dir) {
    if (!alive()) {
      const near = cur && curRect && scope() === document && best(curRect, dir, candidates());
      return focus(near || first());
    }
    const from = cur.getBoundingClientRect();
    const list = candidates();
    const horiz = dir === 'left' || dir === 'right';
    const scroller = cur.closest(SCROLLER);
    if (scroller && horiz) {
      const next = best(from, dir, list.filter((e) => scroller.contains(e)));
      return next ? focus(next) : pageRow(scroller, dir);
    }
    if (dir === 'up') { // the sticky menu only when nothing else is above
      const up = best(from, dir, list.filter((e) => !e.closest(NAVBAR)));
      if (up) return focus(up);
    }
    const next = best(from, dir, list);
    if (next) return focus(next);
    if (watching()) return;
    if (horiz) return void offscreen(dir);
    scrollBy(0, (dir === 'down' ? 1 : -1) * innerHeight * 0.6); // load more rows
    await sleep(350);
    if (alive()) focus(best(cur.getBoundingClientRect(), dir, candidates()));
  }

  function press() {
    if (!alive()) { did('a', 'Select'); return focus(first()); }
    if (keyboard.isSearch(cur)) { did('a', 'Search'); return openKeyboard(cur); }
    if (textField(cur)) { did('a', 'Type'); cur.focus(); cur.click(); return say('Keyboard: Steam +', '', 'x'); }
    watching() ? did('a', 'Choose') : leaving('a', cur.closest('a[href]') ? 'Open' : 'Choose');
    hit(cur);
  }

  // ---------- player ----------
  function wake() { // services hide the controls without mouse movement
    const p = NETFLIX ? watching() : media();
    if (!p) return;
    const r = p.getBoundingClientRect();
    const o = { bubbles: true, composed: true, clientX: r.left + r.width / 2 + Math.random() * 6, clientY: r.top + r.height / 2 };
    p.dispatchEvent(new PointerEvent('pointermove', o));
    p.dispatchEvent(new MouseEvent('mousemove', o));
  }
  const controls = () => watching() && Date.now() < controlsUntil;

  function seek(sec, a) {
    send('seek', sec); wake();
    const text = (sec > 0 ? '+' : '−') + (Math.abs(sec) >= 60 ? Math.abs(sec) / 60 + ' min' : Math.abs(sec) + ' s');
    if (!did(a, text)) say(text);
  }
  function toggle(a) {
    const v = media();
    if (!v && !frame()) return did(a, 'Nothing here');
    did(a, v ? (v.paused ? 'Play' : 'Pause') : 'Play or pause'); // a player in a frame does not tell
    send('toggle');
  }

  function fullscreen() {
    const v = media(), f = frame();
    const b = document.querySelector('.ytp-fullscreen-button') || button(/full ?screen|pełny ekran|pełnoekran|cały ekran|vollbild|plein écran|pantalla completa|tela cheia|schermo intero/i);
    if (v && b) { did('x', 'Fullscreen'); return b.click(); }
    const el = v && area(v) > (f ? area(f) : 0) ? v.parentElement || v : f;
    if (!el) return did('x', 'No video found here') || say('No video found here');
    did('x', 'Fullscreen');
    el.requestFullscreen().catch(() => say('Tap the screen and try again'));
  }

  const skip = () => (NETFLIX ? find(SKIP) : find(SKIP_AD) || button(/^skip$|skip (intro|recap|ad|credits|opening)|next episode|pomiń|następny odcinek|überspringen|nächste folge|passer|épisode suivant|saltar|omitir|siguiente episodio|pular|próximo episódio/i));

  /** Presses a button. YouTube's "Skip" only takes a real click, which the service worker makes. */
  async function hit(el) {
    if (!YOUTUBE || !el.matches(SKIP_AD)) return el.click();
    const r = el.getBoundingClientRect();
    const real = await chrome.runtime.sendMessage({ realClick: { x: r.left + r.width / 2, y: r.top + r.height / 2 } }).catch(() => false);
    if (!real) el.click();
  }

  // ---------- search ----------
  const keyboard = globalThis.watchDeckyKeyboard;
  const PENDING = 'watchdecky-search'; // set while a click on "search" may load a new page
  const searchField = () => deep('input').find((e) => shown(e) && keyboard.isSearch(e));

  function setPointer(on) { mouse = on; pointer.style.display = on ? 'block' : 'none'; }
  function openKeyboard(field) {
    cur = field;
    const pointing = mouse; // the pointer steps aside while typing and returns afterwards
    setPointer(false);
    keyboard.open(field, {
      click: clickAt,
      direct: YOUTUBE, // its suggestions are plain search terms
      closed: (f) => { cur = f; setPointer(pointing); },
      submit(f, text) {
        cur = null;
        setPointer(pointing);
        if (YOUTUBE) return location.assign('/results?search_query=' + encodeURIComponent(text));
        if (!NETFLIX) { // Netflix shows results while typing
          const o = { key: 'Enter', code: 'Enter', keyCode: 13, which: 13, bubbles: true, cancelable: true, composed: true };
          const handled = !f.dispatchEvent(new KeyboardEvent('keydown', o));
          f.dispatchEvent(new KeyboardEvent('keyup', o));
          if (!handled && f.form) f.form.requestSubmit();
        }
        f.blur();
        setTimeout(() => { if (!cur) focus(firstBelow(f)); }, 600);
      },
    });
  }
  function firstBelow(f) {
    const y = f.isConnected ? f.getBoundingClientRect().bottom : 0;
    return candidates().find((e) => e.getBoundingClientRect().top > y && !e.closest(NAVBAR)) || first();
  }
  async function search() {
    let field = searchField();
    if (!field) {
      const b = find('[data-uia="search-box-launcher"]') || button(/^(search|szukaj|suche|recherche|buscar|cerca)/i) ||
        deep('a[href]').find((e) => shown(e) && (/search|szukaj|suche|recherche|buscar|cerca/i.test(label(e)) || /\/(search|szukaj)\b/.test(e.pathname)));
      if (!b && !NETFLIX) return did('y', 'No search found here') || say('No search found here');
      leaving('y', 'Search');
      try { sessionStorage.setItem(PENDING, Date.now()); } catch {}
      b ? b.click() : location.assign('/search');
      field = await waitForField();
    }
    if (field) { did('y', 'Search'); openKeyboard(field); }
  }
  async function waitForField() {
    for (let i = 0; i < 30; i++) {
      await sleep(100);
      const f = searchField();
      if (f) { try { sessionStorage.removeItem(PENDING); } catch {} return f; }
    }
    return null;
  }
  try { // the click on "search" loaded this page
    if (Date.now() - Number(sessionStorage.getItem(PENDING)) < 15000) waitForField().then((f) => f && openKeyboard(f));
    else sessionStorage.removeItem(PENDING);
  } catch {}
  // However a search box gets the focus, by touch or by the page itself, the keyboard follows.
  addEventListener('focusin', (e) => {
    const f = e.composedPath()[0];
    if (!TV && !keyboard.active && keyboard.isSearch(f) && !watching() && performance.now() - userAt < 2500) openKeyboard(f);
  }, true);
  let userAt = -1e9;
  addEventListener('pointerdown', () => (userAt = performance.now()), true);

  async function back() {
    if (typing()) { did('back', 'Leave the text field'); return document.activeElement.blur(); }
    if (controls()) { did('back', 'Hide player controls'); controlsUntil = 0; cur = null; return; }
    if (watching()) {
      if (document.fullscreenElement) { did('back', 'Exit fullscreen'); return void document.exitFullscreen(); }
      leaving('back', 'Back');
      if (!NETFLIX) return history.back();
      wake(); await sleep(150);
      const b = document.querySelector('[data-uia="control-nav-back"] button,button[data-uia="control-nav-back"]');
      return b ? b.click() : location.assign(HOME);
    }
    const d = scope();
    if (d !== document) {
      did('back', 'Close');
      const x = d.querySelector('[data-uia="previewModal-closebtn"]') || button(/^(x|×|✕|close|zamknij|schließen|fermer|cerrar|fechar|chiudi)(\s|$)/i, d);
      return x ? x.click() : (document.activeElement || document.body).dispatchEvent(
        new KeyboardEvent('keydown', { key: 'Escape', code: 'Escape', keyCode: 27, bubbles: true }));
    }
    if (history.length <= 1) { did('back', 'Close this page'); chrome.runtime.sendMessage('closeTab'); }
    else if (away || location.pathname !== HOME) { leaving('back', 'Back'); history.back(); }
    else did('back', 'Nothing here');
  }

  // ---------- pointer (R3): for pages the d-pad cannot handle ----------
  let mouse = false, mx = innerWidth / 2, my = innerHeight / 2;
  function clickAt(el) {
    const r = el.getBoundingClientRect();
    events(el, r.left + r.width / 2, r.top + r.height / 2);
  }
  function click() {
    let el = document.elementFromPoint(mx, my);
    for (let i; el?.shadowRoot && (i = el.shadowRoot.elementFromPoint(mx, my)) && i !== el;) el = i;
    if (!el) return;
    events(el, mx, my);
    el.closest('input,textarea,select')?.focus();
  }
  function events(el, x, y) {
    const o = { bubbles: true, cancelable: true, composed: true, clientX: x, clientY: y, button: 0 };
    for (const [E, t] of [[PointerEvent, 'pointerdown'], [MouseEvent, 'mousedown'], [PointerEvent, 'pointerup'], [MouseEvent, 'mouseup'], [MouseEvent, 'click']]) {
      el.dispatchEvent(new E(t, o));
    }
  }

  // ---------- scrolling with a finger (touch.js) ----------
  globalThis.watchDeckyTouch({
    off: () => watching() || gaming(),
    keep: '.ytp-progress-bar-container,.ytp-volume-panel,#watchdecky-keyboard',
    start(e) { if (mouse) { mx = e.clientX; my = e.clientY; } },
    end(el, wide, high) { // Netflix rows move by button
      const row = el.closest?.(SCROLLER);
      if (!row || Math.abs(wide) <= 60 || Math.abs(wide) <= Math.abs(high)) return false;
      row.querySelector(`[data-uia="carousel-hawkins-${wide > 0 ? 'right' : 'left'}-button"]`)?.click();
      return true;
    },
  });

  // ---------- pages for televisions ----------
  const REMOTE = {
    up: ['ArrowUp', 38], down: ['ArrowDown', 40], left: ['ArrowLeft', 37], right: ['ArrowRight', 39], a: ['Enter', 13, 'OK'], back: ['Escape', 27, 'Back'],
    start: ['MediaPlayPause', 179, 'Play or pause'], lb: ['MediaRewind', 227, 'Rewind'], rb: ['MediaFastForward', 228, 'Fast forward'],
  };
  // YouTube's TV page also knows the shoulder buttons of a gamepad, by the codes consoles use for them.
  if (YOUTUBE) Object.assign(REMOTE, {
    lb: ['', 0x8004, 'Previous'], rb: ['', 0x8005, 'Next'], lt: ['', 0x8006, 'Rewind'], rt: ['', 0x8007, 'Fast forward'], y: ['s', 83, 'Search'],
  });
  function remote(a) { // presses a key of a television remote
    if (a === 'home') { leaving(a, 'Start page'); return goHome(); }
    if (!REMOTE[a]) return did(a, 'Nothing here');
    const [key, keyCode, text = 'Move'] = REMOTE[a];
    did(a, text);
    const target = document.activeElement || document.body;
    for (const type of ['keydown', 'keyup']) {
      target.dispatchEvent(new KeyboardEvent(type, { key, code: key, keyCode, which: keyCode, bubbles: true, cancelable: true, composed: true }));
    }
  }

  // ---------- actions ----------
  const waiting = [];
  async function act(a, repeat = false) {
    if (TV && a !== 'r3' && !(mouse && a === 'a')) return remote(a);
    if (busy) { // a row is still sliding: keep what was pressed for the moment it stops
      if (!repeat && waiting.length < 3) waiting.push([a, performance.now()]);
      return;
    }
    busy = true;
    try {
      if (keyboard.active && a === 'r3') { // away with the keyboard, on with the pointer
        keyboard.close(true);
        setPointer(true);
        did(a, 'Pointer on');
        return say('Pointer on: move it with the left stick, click with', '', 'a');
      }
      if (keyboard.active && a !== 'home') return keyboard.act(a);
      if (a === 'r3') {
        setPointer(!mouse);
        const shown = did(a, mouse ? 'Pointer on' : 'Pointer off');
        return mouse ? say('Pointer on: move it with the left stick, click with', '', 'a') : shown || say('Pointer off');
      }
      if (mouse && a === 'a') { did(a, 'Click'); return click(); }
      if (a === 'home') { // games use Select themselves
        if (GAME) return did(a, 'Nothing here');
        leaving(a, 'Start page');
        return goHome();
      }
      if (a === 'back') return await back();
      if (watching()) {
        if (a === 'y') { const s = skip(); did(a, s ? 'Skip' : 'Nothing to skip') || s || say('Nothing to skip'); return s && hit(s); }
        if (a === 'lb') return seek(-10, a);
        if (a === 'rb') return seek(10, a);
        if (a === 'lt') return seek(-60, a);
        if (a === 'rt') return seek(60, a);
        if (a === 'start') return toggle(a);
        if (controls()) {
          controlsUntil = Date.now() + 6000; wake();
          if (a === 'a') press(); else if (a !== 'x') { did(a, 'Move'); await move(a); } else did(a, 'Nothing here');
          return;
        }
        if (a === 'a') {
          const c = NETFLIX ? find(CONT) : find(SKIP_AD);
          if (c) { did(a, NETFLIX ? 'Continue watching' : 'Skip ad'); await hit(c); } else { toggle(a); wake(); }
          return;
        }
        if (a === 'left') return seek(-10, a);
        if (a === 'right') return seek(10, a);
        did(a, 'Player controls');
        controlsUntil = Date.now() + 6000; wake(); await sleep(250); // up/down/X: player controls
        return focus((NETFLIX && find('button[data-uia^="control-play-pause"]')) || first());
      }
      if (a === 'a') return press();
      if (a === 'x') return NETFLIX ? did(a, 'Nothing here') : fullscreen(); // it would enlarge a trailer
      if (a === 'y') return await search();
      if (a === 'start') return toggle(a);
      if (/^(up|down|left|right)$/.test(a)) { did(a, 'Move'); return await move(a); }
      const sc = alive() && cur.closest(SCROLLER);
      if (sc && a === 'lb') { did(a, 'Row to the left'); return await pageRow(sc, 'left'); }
      if (sc && a === 'rb') { did(a, 'Row to the right'); return await pageRow(sc, 'right'); }
      if (a === 'lb' || a === 'rb') did(a, 'Nothing here');
      if (a === 'lt' || a === 'rt') did(a, a === 'rt' ? 'Scroll down' : 'Scroll up');
      if (a === 'lt' || a === 'rt') scrollBy({ top: (a === 'rt' ? 1 : -1) * innerHeight * 0.8, behavior: 'smooth' });
    } finally {
      busy = false;
      const [next, at] = waiting.shift() || [];
      if (next && performance.now() - at < 2500) act(next); else waiting.length = 0;
    }
  }

  // ---------- gamepad ----------
  const BTN = { 0: 'a', 1: 'back', 2: 'x', 3: 'y', 4: 'lb', 5: 'rb', 6: 'lt', 7: 'rt', 8: 'home', 11: 'r3', 12: 'up', 13: 'down', 14: 'left', 15: 'right' };
  // ---------- which button does what ----------
  // Places (bottom, right, left, top) come from the guide and never depend on what is printed on a button.
  // "confirm" says which place confirms; the style only decides which symbols are shown.
  const STYLES = {
    retro: { s: 'B', e: 'A', w: 'Y', n: 'X', lb: 'L1', rb: 'R1', lt: 'L2', rt: 'R2' },
    xbox: { s: 'A', e: 'B', w: 'X', n: 'Y', lb: 'LB', rb: 'RB', lt: 'LT', rt: 'RT' },
    playstation: { s: '✕', e: '○', w: '□', n: '△', lb: 'L1', rb: 'R1', lt: 'L2', rt: 'R2' },
  };
  const ACTIONS = { bottom: { s: 'a', e: 'back', w: 'x', n: 'y' }, right: { e: 'a', s: 'back', w: 'x', n: 'y' } };
  const pick = (table, ...names) => names.find((n) => n in table);
  let config = globalThis.watchDeckyConfig || {}, confirm = 'bottom', style = 'xbox';
  // Four dots with the right one filled: findable without reading any symbol.
  const DOTS = { n: [8, 3], w: [3, 8], e: [13, 8], s: [8, 13] };
  const NAMES = { up: '↑', down: '↓', left: '←', right: '→', start: 'Start', home: 'Select', r3: 'R3', both: 'Select + Start', stick: 'Right stick' };
  function buttonFor(action) { // safe markup for a button, by what it does
    const place = Object.keys(ACTIONS[confirm]).find((p) => ACTIONS[confirm][p] === action);
    if (!place) return STYLES[style][action] || NAMES[action] || '';
    return `<svg viewBox="0 0 16 16" style="width:1.25em;height:1.25em;vertical-align:-.25em;margin-right:.25em" fill="#7d8da0">${Object.entries(DOTS).map(([p, [x, y]]) =>
      `<circle cx="${x}" cy="${y}" r="${p === place ? 2.9 : 1.9}"${p === place ? ' fill="#ffb02e"' : ''}/>`).join('')}</svg>${STYLES[style][place]}`;
  }
  function applyButtons(saved) {
    const own = saved && saved.epoch === config.epoch ? saved : {}; // a reset in the settings raises the epoch
    // The guide's choice counts until the plugin has taken it over or the settings changed; both raise rev.
    const chosen = own.rev === config.rev ? own : {};
    confirm = pick(ACTIONS, chosen.confirm, config.confirm, 'bottom');
    style = pick(STYLES, chosen.style, config.style, 'xbox');
    [...(own.map || 'sewn')].forEach((p, i) => (BTN[i] = ACTIONS[confirm][p]));
    keyboard.setup(buttonFor);
  }
  const loadButtons = () => chrome.storage.local.get('buttons').then(({ buttons }) => applyButtons(buttons));
  const fromGuide = /watchdecky-buttons=([sewn]{4}|none)-(bottom|right)-(retro|xbox|playstation)$/.exec(location.hash);
  if (fromGuide) { // the service worker saves it as well, in case a redirect drops the end of the address
    chrome.storage.local.get('buttons').then(({ buttons: old }) => chrome.storage.local.set({ buttons: {
      map: fromGuide[1] !== 'none' ? fromGuide[1] : old?.epoch === config.epoch ? old.map : undefined,
      confirm: fromGuide[2], style: fromGuide[3], epoch: config.epoch, rev: config.rev } })).then(loadButtons);
  }
  applyButtons();
  loadButtons().then(resume);
  // Pick up changes made in the panel while this page stays open.
  let configAt = performance.now();
  function refreshConfig() {
    if (performance.now() - configAt < 2000) return;
    configAt = performance.now();
    chrome.runtime.sendMessage('config').then((c) => { if (c?.epoch) { globalThis.watchDeckyConfig = config = c; return loadButtons(); } }).catch(() => {});
  }
  addEventListener('focus', refreshConfig);

  const REPEAT = new Set(['up', 'down', 'left', 'right', 'lb', 'rb']);
  const held = {}, lastPad = {};
  let startAt = 0, quitting = false, wakeAt = 0, autoAt = 0, adHint = false;
  const fire = (a, repeat = false) => { if (performance.now() - userAt > 1500) refreshConfig(); userAt = performance.now(); lastPad[a] = performance.now(); act(a, repeat); };

  const gaming = cached(() => GAME && (performance.now() < gameUntil || streaming()), 250);
  let gameOn = false;
  const playing = () => !TV && watching() && !controls() && !keyboard.active && !mouse && media()?.paused === false && !find(SKIP_AD);
  function progress(part) { // how long Start still has to be held
    say('Hold to close', config.showButtons ? 'start' : '');
    const bar = document.createElement('div');
    bar.style.cssText = `height:6px;margin-top:10px;border-radius:3px;background:linear-gradient(90deg,#ffb02e ${part * 100}%,#fff4 0)`;
    toast.append(bar);
  }
  let speedAt = 0, speeding = false, scrolling = false;
  function poll(now) {
    requestAnimationFrame(poll);
    const on = new Set();
    let start = false, sy = 0;
    if (document.hasFocus()) for (const p of navigator.getGamepads()) {
      if (!p) continue;
      for (const i in BTN) if (p.buttons[i]?.pressed) on.add(BTN[i]);
      if (p.buttons[9]?.pressed) start = true;
      const [x = 0, y = 0] = p.axes;
      if (mouse) {
        const q = (n) => (Math.abs(n) > 0.15 ? n * Math.abs(n) * 16 : 0);
        mx = Math.max(0, Math.min(innerWidth - 1, mx + q(x))); my = Math.max(0, Math.min(innerHeight - 1, my + q(y)));
      } else if (Math.max(Math.abs(x), Math.abs(y)) > 0.6) {
        on.add(Math.abs(x) > Math.abs(y) ? (x < 0 ? 'left' : 'right') : (y < 0 ? 'up' : 'down'));
      }
      if (Math.abs(p.axes[3] || 0) > 0.2) sy = p.axes[3];
    }
    if (GAME) { // close.js does the closing here, because Start alone is the game's
      start = false;
      if (gameOn !== gaming(now)) {
        gameOn = globalThis.watchDeckyQuiet = !gameOn; // no touch marks in a game
        keyboard.close(true); setPointer(false); ring.style.display = 'none';
        if (badge.isConnected) badge.hidePopover();
        if (gameOn) say('The gamepad is with the game. Hold Select + Start to close', '', '', 4000);
      }
      if (gameOn) {
        for (const a in held) delete held[a];
        for (const a of on) held[a] = Infinity; // nothing pressed in the game counts afterwards
        const top = fsElement();
        const layer = top && !/^(video|iframe)$/.test(top.localName) ? top : document.documentElement;
        if (toast.parentNode !== layer) layer.append(ring, toast, pointer);
        return;
      }
    }
    if (sy && !TV && !watching()) { if (!scrolling) did('stick', 'Scroll'); scrollBy(0, sy * 22); }
    scrolling = !!sy;
    for (const a of on) {
      if (a === 'home') { held[a] = now; continue; } // on release, because Select + Start closes
      // While a film plays, a short press of confirm pauses and holding it plays at double speed.
      if (a === 'a' && !(a in held) && playing()) { held[a] = Infinity; speedAt = now + 450; continue; }
      if (!(a in held)) { held[a] = now + 420; fire(a); }
      else if ((REPEAT.has(a) || (a === 'x' && keyboard.active)) && now > held[a]) { held[a] = now + 160; fire(a, true); }
    }
    if (speedAt && now > speedAt) {
      if (!speeding) { speeding = true; send('fast'); }
      speedAt = now + 700; did('a', '2× speed', true) || say('2× speed'); // keeps the message up
    }
    for (const a in held) if (!on.has(a)) {
      delete held[a];
      if (a === 'home' && !quitting) fire('home');
      if (a === 'a' && speedAt) {
        speedAt = 0;
        if (speeding) { speeding = false; send('normal'); toast.style.display = 'none'; } else fire('a');
      }
    }

    if (start && !startAt) startAt = now;
    if (start && !quitting) {
      const part = on.has('home') ? 1 : (now - startAt) / (config.closeMs || 1500);
      if (part >= 1) { quitting = true; say('Closing…', config.showButtons ? (on.has('home') ? 'both' : 'start') : ''); chrome.runtime.sendMessage('quit'); } else if (now - startAt > 250) progress(part);
    }
    if (!start && startAt) {
      if (!quitting) { if (now - startAt > 250) toast.style.display = 'none'; fire('start'); }
      startAt = 0;
    }
    if (!start && !on.has('home')) quitting = false;

    if (now > autoAt) { // new dialog: select its main button right away
      autoAt = now + 300;
      const ad = !NETFLIX && !!find(SKIP_AD);
      if (ad && !adHint) watching() ? say('Skip ad', 'a') : say('You can skip the ad now');
      adHint = ad;
      if (!TV && !busy && !mouse && !typing() && !watching() && scope() !== document && !alive()) focus(first());
    }
    if (now > wakeAt && controls()) { wakeAt = now + 900; wake(); }

    // In fullscreen only its descendants are visible.
    const fs = fsElement();
    const host = fs && !/^(video|iframe)$/.test(fs.localName) ? fs : document.documentElement;
    if (ring.parentNode !== host) host.append(ring, toast, pointer);
    pointer.style.left = mx + 'px'; pointer.style.top = my + 'px';
    const vis = !TV && !mouse && !keyboard.active && (!watching() || controls()) && alive();
    ring.style.display = vis ? 'block' : 'none';
    if (vis) {
      const r = (curRect = cur.getBoundingClientRect());
      Object.assign(ring.style, { left: r.left - 6 + 'px', top: r.top - 6 + 'px', width: r.width + 12 + 'px', height: r.height + 12 + 'px' });
    }
  }
  requestAnimationFrame(poll);

  // ---------- blocked links ----------
  chrome.runtime.onMessage.addListener((m, _, reply) => {
    if (m === 'ping') return void reply(true);
    if (GAME) return; // close.js tells
    if (!m.blocked) return;
    say(`Blocked a link to ${m.blocked}`);
    const v = media(); // clicking an ad pauses the video
    if (v?.paused) setTimeout(() => v.play().catch(() => {}), 300);
  });

  // ---------- keyboard (when the Steam Input layout sends keys) ----------
  const TOLD = 'watchdecky-layout';
  let keys = 0;
  const KEY = { ArrowUp: 'up', ArrowDown: 'down', ArrowLeft: 'left', ArrowRight: 'right', Enter: 'a', Escape: 'back' };
  addEventListener('keydown', (e) => {
    const a = KEY[e.key];
    if (!a || !e.isTrusted || TV || gaming() || e.ctrlKey || e.altKey || e.metaKey || (typing() && a !== 'back' && !keyboard.active)) return;
    e.preventDefault(); e.stopImmediatePropagation();
    if (performance.now() - (lastPad[a] || -1e9) < 80) return;
    // Keys but never a gamepad button: Steam uses a keyboard and mouse layout for this shortcut.
    if (!Object.keys(lastPad).length && !e.repeat && ++keys === 4) {
      let told = false;
      try { told = sessionStorage.getItem(TOLD); sessionStorage.setItem(TOLD, 1); } catch {}
      if (!told) say('Steam sends keys instead of your gamepad. Go to WatchDecky, Settings, Controls and press “Fix gamepad layouts”', '', '', 9000);
    }
    act(a, e.repeat);
  }, true);
})();
