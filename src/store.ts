import { useEffect, useState } from "react";
import { BROWSERS, type BrowserUpdate, type Job, type Service, type Status, type Update, api, fail, guard, say } from "./api";
import { giveGamepad, keepGamepad } from "./layouts";
import { type Artwork, addToLibrary, exists, removeFromLibrary, setArtwork } from "./steam";

// One state shared by the quick access panel and the settings pages.
type State = { st: Status | null; job: Job | null; busy: boolean; update: Update | null; browserUpdate: BrowserUpdate | null };
let state: State = { st: null, job: null, busy: false, update: null, browserUpdate: null };
const listeners = new Set<(s: State) => void>();
const set = (change: Partial<State>) => {
  state = { ...state, ...change };
  listeners.forEach((l) => l(state));
};

export const refresh = () => guard(async () => {
  const st = await api.status();
  set({ st, job: st.job });
  if (st.job.running) watchJob();
});

let timer: ReturnType<typeof setInterval> | undefined;
function watchJob() {
  if (timer) return;
  timer = setInterval(() => guard(async () => {
    const job = await api.job();
    set({ job });
    if (job.running) return;
    clearInterval(timer);
    timer = undefined;
    await refresh();
    api.checkBrowser(false).then((browserUpdate) => set({ browserUpdate }), () => undefined);
  }), 1000);
}
export const stop = () => clearInterval(timer);

/** Current state. */
export function useStore() {
  const [s, setS] = useState(state);
  useEffect(() => {
    listeners.add(setS);
    setS(state);
    return () => void listeners.delete(setS);
  }, []);
  return s;
}

/** Reads everything afresh when the panel or the settings open. */
export const useFresh = () => useEffect(() => {
  void refresh();
  // Being offline is no reason to bother anyone with an error.
  api.checkUpdate(false).then((update) => set({ update }), () => undefined);
  api.checkBrowser(false).then((browserUpdate) => set({ browserUpdate }), () => undefined);
}, []);

const TOLD = "watchdecky-told";
/** Looks for new versions now and then, and tells about each of them once. */
export function watchUpdates() {
  const look = async () => {
    const [update, browserUpdate] = await Promise.all([api.checkUpdate(false).catch(() => null), api.checkBrowser(false).catch(() => null)]);
    set({ update, browserUpdate });
    const news = [update && `WatchDecky ${update.version}`, browserUpdate && `${BROWSERS[browserUpdate.engine]} ${browserUpdate.version}`].filter(Boolean).join(" and ");
    try {
      if (!news || localStorage.getItem(TOLD) === news) return;
      localStorage.setItem(TOLD, news);
    } catch { /* then it tells again next time */ }
    say(`New version: ${news}. Open WatchDecky to install it.`);
  };
  const first = setTimeout(look, 30_000), again = setInterval(look, 6 * 3600_000);
  return () => { clearTimeout(first); clearInterval(again); };
}

/** Runs an action with everything else disabled, then shows the new state. */
export const run = async (action: () => Promise<unknown>) => {
  set({ busy: true });
  await guard(action);
  await refresh();
  set({ busy: false });
};

export const prepare = () => guard(async () => {
  await api.prepare();
  set({ job: { running: true, text: "Starting…", error: "" } });
  watchJob();
});

export const checkUpdate = () => run(async () => {
  const [update, browserUpdate] = await Promise.all([state.st?.canUpdate ? api.checkUpdate(true) : null, api.checkBrowser(true)]);
  set({ update, browserUpdate });
  if (!update && !browserUpdate) say("Everything is up to date.");
});

export const installUpdate = () => guard(async () => {
  const { update } = state;
  const backend = (window as any).DeckyBackend;
  if (!backend) throw new Error("This Decky version cannot install updates. Download the release from GitHub.");
  // Decky asks for confirmation and verifies the SHA-256 hash itself. 2 = update.
  await backend.callable("utilities/install_plugin")(update!.url, "WatchDecky", update!.version, update!.hash, 2);
});

// ---------- services ----------
async function decorate(s: Service, appid: number) {
  let art: Artwork = {};
  try {
    art = await api.artwork(s.id);
    if (art.error) say(`SteamGridDB: ${art.error}. Using a simple cover.`);
  } catch (e) {
    fail(e);
  }
  await setArtwork(appid, s.name, art);
}
export const inLibrary = (st: Status) => st.services.filter((s) => exists(s.appid));
export const refreshArt = () => run(async () => {
  for (const s of inLibrary(state.st!)) await decorate(s, s.appid!);
});
export const toggleService = (s: Service, on: boolean) => run(async () => {
  const { script, dir } = state.st!;
  if (on) {
    const appid = await addToLibrary(s.id, s.name, script, dir, (id) => api.setAppid(s.id, id));
    await decorate(s, appid);
    // Goes on in the background, so the next service can be added meanwhile.
    void keepGamepad(appid).catch(() => false).then((ok) => ok || say(`Steam kept its own gamepad layout for ${s.name}. If the buttons act like a mouse, press Fix gamepad layouts under Settings, Controls.`));
  } else {
    if (s.appid) await removeFromLibrary(s.appid);
    await api.setAppid(s.id, null);
  }
});
export const removeService = (s: Service) => run(async () => {
  if (s.appid) await removeFromLibrary(s.appid);
  await api.removeCustom(s.id);
});
export const fixLayouts = () => run(async () => {
  const failed = [];
  for (const s of inLibrary(state.st!)) if (!(await giveGamepad(s.appid!).catch(() => false))) failed.push(s.name);
  say(failed.length ? `Steam kept its own layout for ${failed.join(", ")}.` : "All services use the Gamepad layout now.");
});
