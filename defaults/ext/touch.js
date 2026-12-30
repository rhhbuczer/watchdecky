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

// With "Show button actions on screen", a circle marks where the screen is touched and follows the finger.
// Never on the search keyboard, so a recording does not give away what is typed.
{
  const marks = new Map();
  const place = (mark, e) => { mark.style.left = `${e.clientX}px`; mark.style.top = `${e.clientY}px`; };
  const lift = (e) => {
    const mark = marks.get(e.pointerId);
    if (!mark) return;
    marks.delete(e.pointerId);
    mark.style.opacity = 0;
    mark.style.scale = 1.6;
    setTimeout(() => mark.remove(), 350);
  };
  addEventListener('pointerdown', (e) => {
    if (!globalThis.watchDeckyConfig?.showButtons || globalThis.watchDeckyQuiet || !e.isTrusted || e.button !== 0) return;
    if (e.composedPath().some((n) => n.id === 'watchdecky-keyboard')) return;
    lift(e);
    const mark = document.createElement('div');
    mark.className = 'watchdecky-touch';
    mark.popover = 'manual'; // above fullscreen players
    mark.style.cssText = 'position:fixed;inset:auto;width:56px;height:56px;margin:-28px 0 0 -28px;padding:0;border:3px solid #fffc;border-radius:50%;' +
      'box-sizing:border-box;pointer-events:none;background:radial-gradient(#ffb02ecc,#ffb02e55);box-shadow:0 0 18px 4px #ffb02e99;transition:opacity .35s,scale .35s;';
    place(mark, e);
    document.documentElement.append(mark);
    mark.showPopover();
    marks.set(e.pointerId, mark);
  }, true);
  addEventListener('pointermove', (e) => {
    const mark = marks.get(e.pointerId);
    if (mark) e.buttons & 1 ? place(mark, e) : lift(e);
  }, true);
  for (const type of ['pointerup', 'pointercancel']) addEventListener(type, lift, true);
}
