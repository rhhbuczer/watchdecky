// For games, and wherever gamepad control is off: this script only waits for Select + Start to be held,
// which closes the browser. It reads nothing from the page.
(() => {
  'use strict';
  globalThis.watchDeckyTouch?.({ off: () => !!document.fullscreenElement }); // on websites only, see touch.js

  const toast = document.createElement('div');
  toast.id = 'watchdecky-toast';
  toast.popover = 'manual'; // shows above fullscreen games as well
  toast.style.cssText = 'position:fixed;inset:12% auto auto 50%;transform:translateX(-50%);margin:0;border:0;pointer-events:none;' +
    'background:#000c;color:#fff;font:600 26px sans-serif;padding:12px 24px;border-radius:12px;';
  const bar = document.createElement('div');
  const text = document.createElement('div');
  toast.append(text, bar);
  let hideAt = 0;
  function say(words, part, ms = 400) {
    if (!toast.isConnected) document.documentElement.append(toast);
    text.textContent = words;
    bar.style.cssText = part === undefined ? '' : `height:6px;margin-top:10px;border-radius:3px;background:linear-gradient(90deg,#ffb02e ${part * 100}%,#fff4 0)`;
    if (!toast.matches(':popover-open')) toast.showPopover();
    hideAt = performance.now() + ms;
  }

  const hold = globalThis.watchDeckyConfig?.closeMs || 1500;
  let since = 0, quitting = false;
  setInterval(() => {
    const now = performance.now();
    const both = document.hasFocus() && navigator.getGamepads().some((p) => p?.buttons[8]?.pressed && p.buttons[9]?.pressed);
    if (!both) since = 0;
    else if (!quitting) {
      since ||= now;
      const part = (now - since) / hold;
      if (part >= 1) { quitting = true; say('Closing…', 1, 5000); chrome.runtime.sendMessage('quit'); } else say(globalThis.watchDeckyConfig?.showButtons ? 'Select + Start (hold)  Close' : 'Hold to close', part);
    }
    if (hideAt && now > hideAt) { hideAt = 0; if (toast.isConnected) toast.hidePopover(); }
  }, 50);

  chrome.runtime.onMessage.addListener((m, _, reply) => {
    if (m === 'ping') return void reply(true);
    if (m.blocked) say(`Blocked a link to ${m.blocked}`, undefined, 1500);
  });
  chrome.runtime.sendMessage('hint').then((first) => first && say('Hold Select + Start to close', undefined, 4000)).catch(() => {});
})();
