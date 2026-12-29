// WatchDecky: on-screen keyboard for search boxes, operated with the gamepad.
// Only ever used for search. Sign-in and other fields are left to the Steam keyboard.
globalThis.watchDeckyKeyboard = (() => {
  'use strict';
  const WORD = /search|szukaj|such|recherch|buscar|busca|cerca|zoek|sök/i;
  const PRIVATE = /mail|user|login|phone|pass|name="?card|code|otp/i;
  const PAGES = [
    ['1234567890', 'qwertyuiop', "asdfghjkl'", 'zxcvbnm,.-'],
    ['ąćęłńóśźż&', 'äöüßåøæñç!', 'áàâãéèêëí?', 'îïôõúùûýž:'],
  ];
  const CSS = `
    :host { all:initial; position:fixed; left:0; right:0; bottom:0; z-index:2147483646; }
    * { box-sizing:border-box; font-family:system-ui,"Noto Sans",sans-serif; }
    .kb { background:#10151cf5; border-top:2px solid #3b495b; padding:1.4vh 2vw 1.6vh; color:#f1f4f8; }
    .field { display:flex; align-items:center; gap:12px; margin-bottom:1vh; font-size:clamp(15px,3.3vh,26px); min-height:1.5em; }
    .field b { font-weight:600; white-space:pre; overflow:hidden; text-overflow:ellipsis; }
    .field b::after { content:""; display:inline-block; width:2px; height:1.05em; background:#ffb02e; vertical-align:-.15em; margin-left:2px; }
    .field small { margin-left:auto; color:#aab7c6; font-size:.62em; white-space:nowrap; }
    .field small { display:flex; gap:1.2em; }
    .row { display:flex; gap:.7vw; margin-top:.8vh; }
    .hints { overflow:hidden; height:clamp(32px,6.6vh,52px); }
    .key { flex:1 1 0; min-width:0; height:clamp(32px,6.6vh,52px); display:flex; align-items:center; justify-content:center; background:#2a3645; border:3px solid transparent; border-radius:8px; font-size:clamp(14px,3vh,24px); overflow:hidden; white-space:nowrap; cursor:pointer; }
    .hints .key { flex:0 0 auto; max-width:32vw; padding:0 1vw; display:block; line-height:calc(clamp(32px,6.6vh,52px) - 6px); text-overflow:ellipsis; background:#1b232e; border-color:#3b495b; font-size:clamp(13px,2.6vh,20px); }
    .wide { flex-grow:4; } .mid { flex-grow:2; }
    .go { background:#ffb02e; color:#1c1300; font-weight:700; }
    .key.on { border-color:#fff; background:#48596e; } .go.on { background:#ffc861; }
    i { font-style:normal; font-size:.72em; opacity:.75; margin-left:.4em; }`;

  let show = (action) => action.toUpperCase(); // x is the left button and y the top one
  let host = null, root, input = null, cb = null, rows = [], at = null, page = 0, timer = 0, gone = 0, hints = [];
  const visible = (el) => { const r = el.getBoundingClientRect(); return r.width > 4 && r.height > 4 && el.checkVisibility({ opacityProperty: true, visibilityProperty: true }); };
  const firstLine = (el) => (el.innerText || '').trim().split('\n')[0].trim();

  function isSearch(el) {
    if (el?.tagName !== 'INPUT' || !/^(text|search|)$/.test(el.getAttribute('type') || '')) return false;
    const about = ['name', 'id', 'placeholder', 'aria-label', 'data-uia', 'title', 'class'].map((a) => el.getAttribute(a) || '').join(' ');
    if (el.type !== 'search' && PRIVATE.test(about)) return false;
    return el.type === 'search' || el.name === 'q' || el.getAttribute('role') === 'searchbox' || WORD.test(about) || !!el.closest('[role=search]');
  }

  function build() {
    host = document.createElement('div');
    host.id = 'watchdecky-keyboard';
    root = host.attachShadow({ mode: 'open' });
    root.innerHTML = `<style>${CSS}</style><div class="kb"><div class="field"><b></b><small></small></div><div class="row hints"></div><div class="keys"></div></div>`;
    // Keep the search box focused, or the page hides its suggestions.
    host.addEventListener('mousedown', (e) => e.preventDefault());
    root.addEventListener('pointerdown', (e) => {
      e.preventDefault();
      const k = e.target.closest?.('.key');
      if (k) { select(k); press(k); }
    });
  }

  function key(label, action, cls = '') {
    const k = document.createElement('div');
    k.className = `key ${cls}`;
    k.innerHTML = label;
    k.action = action;
    return k;
  }
  function layout() {
    const box = root.querySelector('.keys');
    box.textContent = '';
    rows = PAGES[page].map((r) => [...r].map((c) => key(c === '&' ? '&amp;' : c, () => type(c))));
    rows.push([
      key(page ? 'abc' : 'áñü', () => { page = 1 - page; layout(); select(rows.at(-1)[0]); }, 'mid'),
      key(`Space<i>${show('y')}</i>`, () => type(' '), 'wide'), key(`Delete<i>${show('x')}</i>`, erase, 'mid'),
      key('Clear', clear, 'mid'), key(`Search<i>${show('rt')}</i>`, submit, 'mid go'),
    ]);
    for (const r of rows) { const d = document.createElement('div'); d.className = 'row'; d.append(...r); box.append(d); }
  }
  function legend() {
    root.querySelector('small').innerHTML = `<span>${show('lb')} / ${show('rb')} suggestions</span><span>${show('a')} type</span><span>${show('x')} delete</span><span>${show('y')} space</span><span>${show('back')} close</span><span>${show('rt')} search</span>`;
  }
  function select(k) {
    at?.classList.remove('on'); at = k; k?.classList.add('on');
    if (k?.parentElement?.classList.contains('hints')) k.scrollIntoView({ block: 'nearest', inline: 'nearest' });
  }
  const press = (k) => k?.action?.();

  // ---------- text ----------
  const keep = () => { if (document.activeElement !== input && input.getRootNode().activeElement !== input) input.focus({ preventScroll: true }); };
  function setText(v) {
    keep();
    Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set.call(input, v);
    input.dispatchEvent(new InputEvent('input', { bubbles: true, composed: true, inputType: 'insertReplacementText', data: v }));
    refresh();
  }
  function edit(command, value, fallback) { // like real typing, so the page reacts the way it always does
    keep();
    const before = input.value;
    document.execCommand(command, false, value);
    if (input.value === before && fallback !== before) setText(fallback);
    refresh();
  }
  const type = (c) => edit('insertText', c, input.value + c);
  const erase = () => input.value && edit('delete', undefined, input.value.slice(0, -1));
  const clear = () => setText('');

  function submit() {
    const field = input, text = field.value.trim(), done = cb;
    if (!text) return;
    keep();
    close(false);
    done.submit(field, text);
  }

  // ---------- suggestions ----------
  // First what is marked up as a list of suggestions, then whatever visibly drops down below the box.
  function suggestions() {
    const id = input.getAttribute('aria-controls') || input.getAttribute('aria-owns');
    const list = id && input.getRootNode().getElementById?.(id.split(' ')[0]);
    const SEL = '[role=option],[role=listbox] li,[class*="uggest"] li,[class*="uggest"] a,[class*="utocomplete"] li,[class*="utocomplete"] a';
    const near = input.getBoundingClientRect(), found = [];
    for (const el of (list || document).querySelectorAll(list ? `${SEL},li,a` : SEL)) {
      if (host.contains(el) || !visible(el)) continue;
      const r = el.getBoundingClientRect();
      if (!list && (r.top < near.top || r.top > near.bottom + 700 || r.right < near.left - 40 || r.left > near.right + 40)) continue;
      found.push({ el, text: firstLine(el) });
    }
    const seen = new Set();
    return (found.some((h) => h.text) ? found : dropdown(near)).filter(({ text }) => {
      const ok = text && text.length <= 90 && !seen.has(text.toLowerCase());
      seen.add(text.toLowerCase());
      return ok;
    }).slice(0, 10);
  }
  function under(x, y) { // the page element at a point, looking through our keyboard and into shadow DOM
    let el = document.elementsFromPoint(x, y).find((e) => e !== host);
    for (let i; el?.shadowRoot && (i = el.shadowRoot.elementFromPoint(x, y)) && i !== el;) el = i;
    return el;
  }
  const up = (n) => n.parentElement || n.getRootNode().host || null;
  function dropdown(near) {
    const words = input.value.toLowerCase().split(/\s+/).filter(Boolean);
    if (!words.length) return [];
    const above = new Set();
    for (let n = input; n; n = up(n)) above.add(n);
    const rows = new Map();
    for (let y = near.bottom + 6; y < Math.min(innerHeight, near.bottom + 560); y += 10) {
      for (const x of [near.left + Math.min(70, near.width / 3), near.left + near.width / 2]) {
        const leaf = under(x, y);
        // Climb to the whole row, and make sure it belongs to something that floats above the page.
        let row = null, floats = false;
        for (let n = leaf; n && !above.has(n); n = up(n)) {
          const r = n.getBoundingClientRect();
          if (r.height <= 72 && r.width >= near.width * 0.4) row = n;
          if (/absolute|fixed/.test(getComputedStyle(n).position) && r.height > 72 || n.matches('[popover],dialog')) floats = true;
          if (/absolute|fixed/.test(getComputedStyle(n).position) && above.has(up(n))) floats = true;
        }
        if (row && floats && !rows.has(row)) rows.set(row, leaf);
      }
    }
    return [...rows].map(([row, leaf]) => ({ el: leaf, text: firstLine(row) }))
      .filter((h) => words.some((w) => h.text.toLowerCase().includes(w)));
  }
  function refresh() {
    if (!input) return;
    if (!input.isConnected) return close(false);
    gone = visible(input) ? 0 : gone + 1; // the page moved on without the search box
    if (gone > 2) return close(true);
    root.querySelector('b').textContent = input.value;
    const now = suggestions();
    if (now.length === hints.length && now.every((h, i) => h.text === hints[i].text)) { now.forEach((h, i) => (hints[i].el = h.el)); return; }
    const was = hints.findIndex((h) => h.key === at);
    hints = now;
    const box = root.querySelector('.hints');
    box.textContent = '';
    for (const h of hints) {
      h.key = key('', () => choose(h), '');
      h.key.textContent = h.text;
      box.append(h.key);
    }
    if (was >= 0) select(hints[Math.min(was, hints.length - 1)]?.key || rows[0][0]);
  }
  function choose(h) {
    if (cb.direct) { setText(h.text); return submit(); }
    const field = input, done = cb, url = location.href;
    if (h.el.isConnected) done.click(h.el);
    setTimeout(() => {
      if (location.href !== url) return input === field && close(false);
      if (input !== field) return;
      setText(h.text); // the page ignored the click: search for the suggestion instead
      submit();
    }, 700);
  }

  // ---------- control ----------
  function move(dir) {
    const shown = hints.filter((h) => h.key.offsetWidth).map((h) => h.key);
    const grid = shown.length ? [shown, ...rows] : rows;
    const y = grid.findIndex((r) => r.includes(at));
    if (y < 0) return select(rows[1][0]);
    const x = grid[y].indexOf(at);
    if (dir === 'left' || dir === 'right') return select(grid[y][(x + (dir === 'right' ? 1 : -1) + grid[y].length) % grid[y].length]);
    const row = grid[(y + (dir === 'down' ? 1 : -1) + grid.length) % grid.length];
    const mid = (k) => { const r = k.getBoundingClientRect(); return r.left + r.width / 2; };
    const from = mid(at);
    select(row.reduce((a, b) => (Math.abs(mid(b) - from) < Math.abs(mid(a) - from) ? b : a)));
  }
  function nextHint(step) {
    const shown = hints.filter((h) => h.key.offsetWidth).map((h) => h.key);
    if (!shown.length) return;
    const i = shown.indexOf(at);
    select(shown[i < 0 ? (step > 0 ? 0 : shown.length - 1) : (i + step + shown.length) % shown.length]);
  }
  function act(a) {
    if (a === 'x') return erase();
    if (a === 'y') return type(' ');
    if (a === 'lb' || a === 'rb') return nextHint(a === 'rb' ? 1 : -1);
    if (/^(up|down|left|right)$/.test(a)) return move(a);
    ({ a: () => press(at), back: () => close(true), rt: submit, start: submit })[a]?.();
  }
  function open(field, callbacks) {
    if (input === field) return;
    if (!host) build();
    input = field; cb = callbacks; page = 0; gone = 0; hints = [];
    root.querySelector('.hints').textContent = '';
    legend();
    layout();
    select(rows[1][0]);
    document.documentElement.append(host);
    keep();
    refresh();
    clearInterval(timer);
    timer = setInterval(refresh, 250);
  }
  function close(byUser) {
    if (!input) return;
    const field = input, done = cb;
    input = cb = null;
    clearInterval(timer);
    host.remove();
    if (byUser) { field.blur(); done.closed(field); }
  }
  // Touching anything else puts the keyboard away. No blur here, so a tap on the page still counts.
  addEventListener('pointerdown', (e) => {
    if (!input || !e.isTrusted || e.composedPath().some((n) => n === host || n === input)) return;
    const field = input, done = cb;
    close(false);
    done.closed(field);
  }, true);
  return { open, close, act, setup(showButton) {
    show = showButton;
    if (!input) return;
    const spot = rows.findIndex((r) => r.includes(at)), x = spot < 0 ? 0 : rows[spot].indexOf(at);
    legend(); layout(); // open right now: show the new letters without losing the selected key
    if (spot >= 0) select(rows[spot][x]);
  }, isSearch, get active() { return !!input; } };
})();
