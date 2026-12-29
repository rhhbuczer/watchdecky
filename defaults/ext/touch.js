// Scrolling with a finger. Loaded with the gamepad control, and on its own on regular websites.
globalThis.watchDeckyTouch = ({ off, keep, start, end } = {}) => {
  // Game Mode turns touches into mouse clicks, so browsers select text instead of scrolling.
  // Real touch input scrolls on its own and is left alone.
  let drag = null, glide = 0, dropClick = 0;
  const KEEP = 'input,textarea,select,[contenteditable=true],[role=slider],[role=scrollbar],[draggable=true]' + (keep ? `,${keep}` : '');
  function scroller(el, dx, dy) {
    const flat = Math.abs(dx) > Math.abs(dy);
    for (let n = el; n; n = n.parentElement || n.getRootNode().host) {
      if (n === document.body || n === document.documentElement) break;
      const c = getComputedStyle(n);
      if (flat ? n.scrollWidth > n.clientWidth + 2 && /auto|scroll/.test(c.overflowX) : n.scrollHeight > n.clientHeight + 2 && /auto|scroll/.test(c.overflowY)) return n;
    }
    return document.scrollingElement;
  }
  addEventListener('pointerdown', (e) => {
    cancelAnimationFrame(glide);
    drag = null;
    const path = e.composedPath();
    start?.(e);
    if (e.pointerType !== 'mouse' || e.button !== 0 || !e.isTrusted || off?.()) return;
    if (path.some((n) => n.matches?.(KEEP))) return;
    drag = { x: e.clientX, y: e.clientY, x0: e.clientX, y0: e.clientY, t: e.timeStamp, vx: 0, vy: 0, el: path[0], on: null };
  }, true);
  addEventListener('pointermove', (e) => {
    if (!drag) return;
    if (!(e.buttons & 1)) { drag = null; return; }
    if (!drag.on) {
      const dx = e.clientX - drag.x0, dy = e.clientY - drag.y0;
      if (Math.hypot(dx, dy) < 12) return;
      drag.on = scroller(drag.el, dx, dy);
      getSelection()?.removeAllRanges();
    }
    const dx = drag.x - e.clientX, dy = drag.y - e.clientY, dt = Math.max(1, e.timeStamp - drag.t);
    drag.on.scrollBy({ left: dx, top: dy, behavior: 'instant' });
    Object.assign(drag, { x: e.clientX, y: e.clientY, t: e.timeStamp, vx: 0.6 * drag.vx + 0.4 * dx / dt, vy: 0.6 * drag.vy + 0.4 * dy / dt });
    e.stopPropagation();
  }, true);
  addEventListener('pointerup', (e) => {
    const d = drag;
    drag = null;
    if (!d?.on) return;
    dropClick = performance.now() + 80; // a swipe is not a tap
    if (end?.(d.el, d.x0 - e.clientX, d.y0 - e.clientY)) { dropClick = performance.now() + 80; return; }
    let { vx, vy } = d, last = performance.now();
    if (e.timeStamp - d.t > 80) return;
    const step = (now) => {
      const dt = Math.min(40, now - last); last = now;
      d.on.scrollBy({ left: vx * dt, top: vy * dt, behavior: 'instant' });
      const slow = Math.pow(0.996, dt); vx *= slow; vy *= slow;
      if (Math.hypot(vx, vy) > 0.03) glide = requestAnimationFrame(step);
    };
    glide = requestAnimationFrame(step);
  }, true);
  addEventListener('click', (e) => {
    if (e.isTrusted && performance.now() < dropClick) { e.preventDefault(); e.stopImmediatePropagation(); }
  }, true);
  for (const t of ['dragstart', 'selectstart']) addEventListener(t, (e) => { if (drag) e.preventDefault(); }, true);
};

// There are no tabs to switch between, so where a site may lead anywhere, its links open in the same window.
if (window === top && globalThis.watchDeckySite?.blockLinks === false) {
  addEventListener('click', (e) => {
    const link = e.composedPath().find((n) => n.localName === 'a' && n.href);
    if (!link?.target || /^_(self|top|parent)$/.test(link.target)) return;
    const { target } = link;
    link.target = '_self';
    setTimeout(() => { link.target = target; });
  }, true);
}
