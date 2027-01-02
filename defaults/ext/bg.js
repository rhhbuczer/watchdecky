// Service worker: closes windows, remembers the button layout and keeps ads from taking over the screen.
// A kiosk window has no back button or tab strip, so a page outside the service would be a dead end.

// "*" is among them while a site is open that may lead anywhere ("Stay on this site" is off).
// The pages where signin.js runs alone belong to other companies, so they do not count as the service.
const patterns = chrome.runtime.getManifest().content_scripts.filter((c) => c.js.at(-1) !== 'signin.js').flatMap((c) => c.matches).map((m) => m.split('/')[2]);
const AD = /(^|\.)(doubleclick\.net|googleadservices\.com|googlesyndication\.com|adservice\.google\.[a-z.]+)$/;
// Sign-in, consent and payment pages may live on other sites and stay reachable.
const ACCOUNT_HOST = /(^|\.)(accounts\.google\.com|appleid\.apple\.com|facebook\.com|paypal\.com|disney\.com|go\.com|bamgrid\.com)$/;
const ACCOUNT_WORD = /(^id\.|(^|[./_-])(log-?in|sign-?in|sign-?up|register|auth|authorize|oauth2?|sso|saml|accounts?|identity|consent|captcha|payments?|checkout|billing)([./_-]|$))/i;

function kind(address) {
  let u;
  try { u = new URL(address); } catch { return 'other'; }
  if (!/^https?:$/.test(u.protocol)) return 'other';
  const h = u.hostname;
  if (patterns.some((p) => p === '*' || (p.startsWith('*.') ? h === p.slice(2) || h.endsWith(p.slice(1)) : h === p))) return 'service';
  if (AD.test(h)) return 'external';
  return ACCOUNT_HOST.test(h) || ACCOUNT_WORD.test(h + u.pathname) ? 'account' : 'external';
}

// Read again now and then, so changes in the panel reach a service that is already open.
let configAt = 0, configNow = null;
function config() {
  if (!configNow || Date.now() - configAt > 1500) {
    configAt = Date.now();
    const read = (file) => fetch(chrome.runtime.getURL(file), { cache: 'no-store' }).then((r) => r.json()).catch(() => ({}));
    configNow = Promise.all(['config.json', 'site.json'].map(read)).then(([all, site]) => ({ ...all, ...site }));
  }
  return configNow;
}
const blocking = async () => (await config()).blockLinks !== false;
chrome.runtime.onMessage.addListener((m, _, reply) => {
  if (m === 'config') config().then(reply);
  else if (m === 'hint') { // true once per start
    chrome.storage.session.get('hinted').then(({ hinted }) => { chrome.storage.session.set({ hinted: true }); reply(!hinted); });
  } else return false;
  return true;
});
// Per tab: what it shows, and which tab opened it. Kept in memory only, until the browser closes.
const get = async (tab) => (await chrome.storage.session.get(`t${tab}`))[`t${tab}`] || {};
const set = (tab, value) => chrome.storage.session.set({ [`t${tab}`]: value });
const tell = (tab, url) => chrome.tabs.sendMessage(tab, { blocked: new URL(url).hostname }).catch(() => {});

async function closePopup(tab, opener, url) {
  await chrome.tabs.remove(tab).catch(() => {});
  if (opener) tell(opener, url);
}

// Events are handled strictly in order, because each one depends on the state left by the last.
let queue = Promise.resolve();
const inOrder = (fn) => (d) => { queue = queue.then(() => fn(d)).catch((e) => console.warn(e)); };

chrome.webNavigation.onCreatedNavigationTarget.addListener(inOrder(async (d) => {
  if (!(await blocking()) || (await get(d.sourceTabId)).kind !== 'service') return;
  if (kind(d.url) === 'external') return closePopup(d.tabId, d.sourceTabId, d.url);
  await set(d.tabId, { kind: 'service', opener: d.sourceTabId });
}));

chrome.webNavigation.onBeforeNavigate.addListener(inOrder(async (d) => {
  if (d.frameId !== 0) return;
  const found = /[#&]watchdecky-buttons=([sewn]{4}|none)-(bottom|right)-(retro|xbox|playstation)$/.exec(d.url);
  if (!found) return;
  const { epoch, rev } = await config(), { buttons: old } = await chrome.storage.local.get('buttons');
  const map = found[1] !== 'none' ? found[1] : old?.epoch === epoch ? old.map : undefined;
  await chrome.storage.local.set({ buttons: { map, confirm: found[2], style: found[3], epoch, rev } });
}));

chrome.webNavigation.onCommitted.addListener(inOrder(async (d) => {
  if (d.frameId !== 0) return;
  const now = kind(d.url), before = await get(d.tabId);
  if (now === 'other') return;
  if (now === 'external' && before.kind === 'service' && (await blocking())) {
    if (before.opener) return closePopup(d.tabId, before.opener, d.url);
    await chrome.tabs.goBack(d.tabId).catch(() => {});
    setTimeout(() => tell(d.tabId, d.url), 1500);
    return;
  }
  await set(d.tabId, { ...before, kind: now });
}));

// The first page can win the race against the extension at startup. Then it has no gamepad control
// and its navigation went unnoticed, so catch up: note what the tab shows and reload it if needed.
async function catchUp() {
  for (const tab of await chrome.tabs.query({})) {
    let url = '';
    for (let i = 0; i < 40; i++) {
      url = (await chrome.webNavigation.getFrame({ tabId: tab.id, frameId: 0 }).catch(() => null))?.url || '';
      if (/^https?:/.test(url) && (await chrome.tabs.get(tab.id)).status === 'complete') break;
      await new Promise((r) => setTimeout(r, 250));
    }
    if (kind(url) !== 'service') continue;
    if (!(await get(tab.id)).kind) await set(tab.id, { kind: 'service' });
    await new Promise((r) => setTimeout(r, 300));
    const alive = await chrome.tabs.sendMessage(tab.id, 'ping', { frameId: 0 }).catch(() => false);
    if (!alive) await chrome.tabs.reload(tab.id);
  }
}
chrome.storage.session.get('started').then(async ({ started }) => {
  if (started) return;
  await chrome.storage.session.set({ started: true });
  catchUp().catch((e) => console.warn(e));
});
chrome.runtime.onStartup.addListener(() => {}); // makes sure this worker runs at every start

chrome.tabs.onRemoved.addListener((tab) => chrome.storage.session.remove(`t${tab}`));

async function windows(m, tab) {
  if (m === 'quit') for (const w of await chrome.windows.getAll()) chrome.windows.remove(w.id);
  // "Back" in a tab opened by a link closes it, unless it is the last one.
  if (m === 'closeTab' && tab && (await chrome.tabs.query({})).length > 1) chrome.tabs.remove(tab.id);
}
// Not an async listener: its promise would count as an answer to every message.
chrome.runtime.onMessage.addListener((m, sender) => { windows(m, sender.tab); });

// YouTube ignores clicks made by a script on its "Skip" button. When the person presses the button for it, click there
// the way the browser itself does. Only the manifest for YouTube holds the permission, and it is used for this moment only.
async function realClick({ x, y }, tab) {
  const target = { tabId: tab.id };
  await chrome.debugger.attach(target, '1.3');
  try {
    const at = { x, y, button: 'left', clickCount: 1, pointerType: 'mouse' };
    await chrome.debugger.sendCommand(target, 'Input.dispatchMouseEvent', { ...at, type: 'mouseMoved', button: 'none', clickCount: 0 });
    await chrome.debugger.sendCommand(target, 'Input.dispatchMouseEvent', { ...at, type: 'mousePressed' });
    await chrome.debugger.sendCommand(target, 'Input.dispatchMouseEvent', { ...at, type: 'mouseReleased' });
  } finally {
    await chrome.debugger.detach(target).catch(() => {});
  }
}
chrome.runtime.onMessage.addListener((m, sender, reply) => {
  if (!m?.realClick) return false;
  if (!chrome.debugger || sender.frameId !== 0 || !/^https:\/\/([a-z]+\.)?youtube\.com\//.test(sender.url || '')) { reply(false); return false; }
  realClick(m.realClick, sender.tab).then(() => reply(true), (e) => { console.warn(e); reply(false); });
  return true;
});
