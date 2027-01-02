// Tells how to type on sign-in pages: gamepad control does not reach the Steam keyboard, and stays away from other
// companies' sign-in pages altogether. On those, this script also lets Select go back to the service and Start close.
// It only looks whether there is a field to sign in. It never reads what is in a field and sends nothing.
(() => {
  'use strict';
  if (window !== top) return;
  const SITE = globalThis.watchDeckySite || {}, config = globalThis.watchDeckyConfig || {};
  const alone = !globalThis.watchDeckyKeyboard; // without nav.js on this page
  const LEFT = { retro: 'Y', xbox: 'X', playstation: '□' };
  const FIELD = 'input[type=password],input[type=email],input[autocomplete*=username],input[autocomplete*=email],input[type=tel],input[type=text],input:not([type])';
  const PAGE = /log-?in|sign-?in|sign-?up|auth|account|password|identifier/i;

  let style = config.style;
  chrome.storage.local.get('buttons').then(({ buttons: b }) => { if (b?.style && b.epoch === config.epoch && b.rev === config.rev) style = b.style; }).catch(() => {});

  const shown = (e) => { const r = e.getBoundingClientRect(); return r.width > 30 && r.height > 10 && getComputedStyle(e).visibility !== 'hidden'; };
  const signingIn = () => {
    const fields = [...document.querySelectorAll(FIELD)].filter(shown);
    return fields.some((e) => e.type === 'password') || (fields.length > 0 && (alone || PAGE.test(location.hostname + location.pathname)));
  };

  const hint = document.createElement('div');
  hint.id = 'watchdecky-signin';
  hint.popover = 'manual';
  // At the top, because the Steam keyboard covers the bottom.
  hint.style.cssText = 'position:fixed;inset:12px auto auto 50%;transform:translateX(-50%);margin:0;border:0;pointer-events:none;width:max-content;max-width:92vw;' +
    'background:#000d;color:#fff;font:600 17px/1.45 sans-serif;padding:9px 18px;border-radius:12px;text-align:center;';
  const key = (text) => { const b = document.createElement('b'); b.style.color = '#ffb02e'; b.textContent = text; return b; };
  let until = 0, seen = false;
  function show(ms) {
    hint.replaceChildren('Tap a field, then press ', key(`Steam + ${LEFT[style] || 'X'}`), ' for the keyboard', document.createElement('br'), key('Select'), ' goes back to the start page');
    if (!hint.isConnected) document.documentElement.append(hint);
    if (!hint.matches(':popover-open')) hint.showPopover();
    until = Math.max(until, performance.now() + ms);
  }
  setInterval(() => {
    const now = signingIn();
    if (now && !seen) show(15000);
    seen = now;
    if (hint.matches(':popover-open') && (!now || performance.now() > until)) { hint.hidePopover(); until = 0; }
  }, 700);
  addEventListener('focusin', () => seen && show(6000), true);

  if (!alone) return;
  let select = false, both = false, since = 0, quitting = false;
  const note = (text) => { hint.textContent = text; if (!hint.isConnected) document.documentElement.append(hint); if (!hint.matches(':popover-open')) hint.showPopover(); until = performance.now() + 1500; seen = true; };
  setInterval(() => {
    const pads = document.hasFocus() ? navigator.getGamepads() : [];
    const home = pads.some((p) => p?.buttons[8]?.pressed), start = pads.some((p) => p?.buttons[9]?.pressed);
    if (home && start) both = true;
    if (select && !home && !both && SITE.url) location.assign(SITE.url);
    select = home;
    if (!home && !start) both = quitting = false;
    if (SITE.kind === 'game' || SITE.controls === false) return; // close.js does the closing there
    if (!start) since = 0;
    else if (!quitting) {
      since ||= performance.now();
      if (both || performance.now() - since > (config.closeMs || 1500)) { quitting = true; note('Closing…'); chrome.runtime.sendMessage('quit'); }
      else if (performance.now() - since > 250) note('Hold to close');
    }
  }, 50);
})();
