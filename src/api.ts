import { callable, toaster } from "@decky/api";
import type { Artwork } from "./steam";

/** What a site is for, and so what the gamepad does there. */
export type Kind = "video" | "game" | "web";
/** What kind of device the service takes the browser for. */
export type View = "computer" | "tablet" | "tv";
export type Service = { id: string; name: string; url: string; custom: boolean; kind: Kind; controls: boolean; stay: boolean; zoom: number | null; view: View; appid?: number | null };
export const BROWSERS: Record<Engine, string> = { chromium: "Chromium (ungoogled)", chrome: "Google Chrome" };
/** system: installed for all users, so the system updates it. */
export type BrowserUpdate = { engine: Engine; version: string; system: boolean };
export type Job = { running: boolean; text: string; error: string };
export type Engine = "chromium" | "chrome";
export type Confirm = "bottom" | "right";
export type Style = "retro" | "xbox" | "playstation";
export type Status = {
  /** Whether the browser is installed, and whether it has the extension. */
  ready: boolean; extension: boolean;
  job: Job; engine: Engine; scale: number; confirm: Confirm; style: Style;
  closeMs: number; showButtons: boolean; aboutSeen: boolean; newsSeen: string; repo: string;
  artKey: "own" | "built-in" | "";
  updates: boolean; canUpdate: boolean; version: string; script: string; dir: string; services: Service[];
};
export type Browser = { id: Engine; ours: boolean };
export type Update = { version: string; url: string; hash: string; notes: string };

export const api = {
  status: callable<[], Status>("status"),
  job: callable<[], Job>("job_status"),
  prepare: callable<[], void>("prepare"),
  setEngine: callable<[Engine], void>("set_engine"),
  setScale: callable<[number], void>("set_scale"),
  setConfirm: callable<[Confirm], void>("set_confirm"),
  setStyle: callable<[Style], void>("set_style"),
  browsers: callable<[], Browser[]>("browsers"),
  removeBrowser: callable<[Engine], boolean>("remove_browser"),
  removeFiles: callable<[], void>("remove_files"),
  checkBrowser: callable<[boolean], BrowserUpdate | null>("check_browser"),
  setCloseMs: callable<[number], void>("set_close_ms"),
  setShowButtons: callable<[boolean], void>("set_show_buttons"),
  resetButtons: callable<[], void>("reset_buttons"),
  aboutSeen: callable<[], void>("about_seen"),
  setUpdates: callable<[boolean], void>("set_updates"),
  newsSeen: callable<[], void>("news_seen"),
  addCustom: callable<[string, string, Kind], Service>("add_custom"),
  /** Steam's "Gamepad" templates for a type of gamepad, best first. */
  layouts: callable<[string], string[]>("layouts"),
  icon: callable<[string], { data: string; type: string } | null>("icon"),
  setOption: callable<[string, "controls" | "stay" | "zoom" | "view", boolean | number | string | null], void>("set_option"),
  removeCustom: callable<[string], void>("remove_custom"),
  setAppid: callable<[string, number | null], void>("set_appid"),
  replayGuide: callable<[], void>("replay_guide"),
  clearData: callable<[], void>("clear_data"),
  setKey: callable<[string], void>("set_sgdb_key"),
  artwork: callable<[string], Artwork>("artwork"),
  checkUpdate: callable<[boolean], Update | null>("check_update"),
};

export const say = (body: string) => toaster.toast({ title: "WatchDecky", body });
export const fail = (e: unknown) => say(e instanceof Error ? e.message : String(e));
/** Runs an action and reports any error as a toast. */
export const guard = async (action: () => Promise<unknown>) => {
  try {
    await action();
  } catch (e) {
    fail(e);
  }
};

