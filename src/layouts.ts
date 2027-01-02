// Steam gives every shortcut a gamepad layout of its own and guesses it from the name. For a browser the guess is
// often keyboard and mouse, and then no gamepad reaches the page. These are the calls Steam's own layout picker makes.
import { api } from "./api";
import { exists } from "./steam";

declare const SteamClient: any;
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

type Controller = { nControllerIndex: number; eControllerType: number };
const store = () => (window as any).ControllerStore;

/** The gamepads Steam knows right now, with the name Steam's own files use for that type. */
function controllers(): { index: number; type: string }[] {
  const list: Controller[] = [...(store()?.m_controllerList ?? [])].filter((c) => typeof c?.nControllerIndex === "number");
  return list.map((c) => ({ index: c.nControllerIndex, type: String(store().GetControllerTypeString?.(c.eControllerType) ?? "") }));
}

type Layout = { url: string; title: string };
async function current(appid: number, index: number): Promise<Layout> {
  const c = await SteamClient.Input.GetConfigForAppAndController(appid, index);
  return { url: String(c?.URL ?? ""), title: String(c?.Title ?? "") };
}

async function select(appid: number, index: number, url: string) {
  // false: not a preview, 1: chosen by the user. Without these two Steam selects nothing.
  await SteamClient.Input.SetSelectedConfigForApp(appid, index, url, false, 1);
  for (let i = 0; i < 8; i++) {
    if ((await current(appid, index)).url === url) return true;
    await sleep(250);
  }
  return false;
}

/** Gives a shortcut Steam's "Gamepad" layout on every connected gamepad. Returns false if Steam did not take it. */
export async function giveGamepad(appid: number): Promise<boolean> {
  const pads = controllers();
  let ok = pads.length > 0;
  for (const { index, type } of pads) {
    let set = false;
    for (const url of await api.layouts(type)) if ((set = await select(appid, index, url))) break;
    ok = ok && set;
  }
  return ok;
}

const isGamepad = ({ url }: Layout) => /_gamepad/.test(url);

/** For a new shortcut: Steam may still put its own guess in place a little later, so look again a few times. */
export async function keepGamepad(appid: number): Promise<boolean> {
  let ok = await giveGamepad(appid);
  for (const wait of [2000, 4000, 8000, 15000]) {
    await sleep(wait);
    if (!exists(appid)) return true; // removed again meanwhile
    const now = await Promise.all(controllers().map((c) => current(appid, c.index)));
    if (!now.length || !now.every(isGamepad)) ok = await giveGamepad(appid);
  }
  return ok;
}

/** What each shortcut uses, in words. */
export async function describe(appid: number): Promise<string> {
  const out = [];
  for (const { index, type } of controllers()) {
    const { url, title } = await current(appid, index);
    out.push(`${title.replace(/^#/, "") || "No name"} (${url.split("/").pop()?.replace(/^controller_|\.vdf$/g, "") || "none"}${url.includes("gamepad") ? "" : `, for ${type.replace("controller_", "")}`})`);
  }
  return out.join(", ") || "No gamepad found";
}
