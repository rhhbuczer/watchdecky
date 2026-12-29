// Shortcuts, artwork and the collection in the Steam library.
declare const SteamClient: any;
declare const collectionStore: any;
declare const appStore: any;

const COLLECTION = "WatchDecky";
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

async function overview(appid: number): Promise<any> {
  for (let i = 0; i < 25; i++) {
    const app = appStore.GetAppOverviewByAppID(appid);
    if (app) return app;
    await sleep(200);
  }
  return null;
}

export const exists = (appid?: number | null) => !!appid && !!appStore.GetAppOverviewByAppID(appid);

const findCollection = (name = COLLECTION) => collectionStore.userCollections.find((c: any) => c.displayName === name);

async function addToCollection(appid: number) {
  const app = await overview(appid);
  if (!app) throw new Error("Steam has not registered the shortcut yet");
  let c = findCollection();
  if (!c) c = collectionStore.NewUnsavedCollection(COLLECTION, undefined, [app]);
  else if (!c.apps.has(appid)) c.AddApps([app]);
  await c.Save();
}

const TYPES: Record<string, string> = { png: "image/png", jpg: "image/jpeg", webp: "image/webp", ico: "image/x-icon", svg: "image/svg+xml" };

type SiteIcon = { image: HTMLImageElement; w: number; h: number; color: [number, number, number]; full: boolean };

/** Loads the site's icon and finds a background that suits it. */
async function readIcon(icon?: { data: string; type: string }): Promise<SiteIcon | null> {
  if (!icon) return null;
  const image = new Image();
  image.src = `data:${TYPES[icon.type]};base64,${icon.data}`;
  try {
    await image.decode();
  } catch {
    return null;
  }
  const w = image.naturalWidth || 256, h = image.naturalHeight || 256;
  if (Math.min(w, h) < 48 && icon.type !== "svg") return null; // would only be a blur
  const n = 24, cv = document.createElement("canvas");
  cv.width = cv.height = n;
  const g = cv.getContext("2d")!;
  g.drawImage(image, 0, 0, n, n);
  const px = g.getImageData(0, 0, n, n).data;
  const at = (x: number, y: number) => px.slice((y * n + x) * 4, (y * n + x) * 4 + 4);
  // An icon that fills its square continues into the background with the colour of its edge.
  const edge = [at(n / 2, 1), at(1, n / 2), at(n - 2, n / 2), at(n / 2, n - 2)];
  const full = edge.every((p) => p[3] > 250 && p.slice(0, 3).every((v, i) => Math.abs(v - edge[0][i]) < 24));
  if (full) return { image, w, h, full, color: [edge[0][0], edge[0][1], edge[0][2]] };
  // Otherwise the average of its colours, vivid ones counting more.
  const sum = [0, 0, 0, 0];
  for (let i = 0; i < px.length; i += 4) {
    const weight = (px[i + 3] / 255) * (8 + Math.max(px[i], px[i + 1], px[i + 2]) - Math.min(px[i], px[i + 1], px[i + 2]));
    for (let c = 0; c < 3; c++) sum[c] += px[i + c] * weight;
    sum[3] += weight;
  }
  if (!sum[3]) return null;
  return { image, w, h, full, color: [0, 1, 2].map((c) => (sum[c] / sum[3]) * 0.35) as [number, number, number] };
}

/** A cover without SteamGridDB: the site's icon if it has a usable one, and the name of the service. */
function cover(name: string, icon: SiteIcon | null, w: number, h: number, plain = false): string {
  const cv = document.createElement("canvas");
  cv.width = w;
  cv.height = h;
  const g = cv.getContext("2d")!;
  const bg = g.createLinearGradient(0, 0, w, h);
  let dark = true;
  if (icon) {
    const rgb = (k: number) => `rgb(${icon.color.map((v) => Math.round(v * k)).join(" ")})`;
    dark = icon.color[0] * 0.3 + icon.color[1] * 0.59 + icon.color[2] * 0.11 < 150;
    bg.addColorStop(0, rgb(1));
    bg.addColorStop(1, icon.full ? rgb(1) : rgb(0.45));
  } else {
    let hash = 0;
    for (const ch of name) hash = (hash * 31 + ch.charCodeAt(0)) >>> 0;
    const hue = hash % 360;
    bg.addColorStop(0, `hsl(${hue} 65% 38%)`);
    bg.addColorStop(1, `hsl(${(hue + 40) % 360} 70% 12%)`);
  }
  g.fillStyle = bg;
  g.fillRect(0, 0, w, h);
  if (plain) return cv.toDataURL("image/png").split(",")[1];

  const side = Math.min(w, h);
  if (icon) {
    const box = side * (icon.full ? 0.62 : 0.5), k = Math.min(box / icon.w, box / icon.h);
    g.imageSmoothingQuality = "high";
    g.drawImage(icon.image, (w - icon.w * k) / 2, h * 0.43 - (icon.h * k) / 2, icon.w * k, icon.h * k);
  }
  let size = side * (icon ? 0.12 : 0.24);
  const font = () => (g.font = `800 ${size}px "Motiva Sans", sans-serif`);
  font();
  while (g.measureText(name).width > w * 0.84 && size > 18) { size *= 0.94; font(); }
  g.fillStyle = dark ? "#fff" : "#111";
  g.textAlign = "center";
  g.textBaseline = "middle";
  g.fillText(name, w / 2, icon ? h * 0.43 + side * 0.31 + size * 1.1 : h / 2);
  if (!icon) g.fillRect(w / 2 - w * 0.09, h / 2 + size * 0.85, w * 0.18, Math.max(4, h * 0.008));
  return cv.toDataURL("image/png").split(",")[1];
}

export type Artwork = Partial<Record<"grid" | "wide" | "hero" | "logo", { data: string; type: "png" | "jpg" }>> & {
  icon?: { path: string };
  site?: { data: string; type: string };
  error?: string;
};

/** Uses SteamGridDB images where available and covers made here for the rest. */
export async function setArtwork(appid: number, name: string, art: Artwork) {
  const set = (kind: "grid" | "wide" | "hero" | "logo", slot: number, fallback?: () => string) => {
    const image = art[kind] ?? (fallback && { data: fallback(), type: "png" as const });
    return image && SteamClient.Apps.SetCustomArtworkForApp(appid, image.data, image.type, slot);
  };
  const icon = await readIcon(art.site);
  await set("grid", 0, () => cover(name, icon, 600, 900));
  await set("hero", 1, () => cover(name, icon, 1920, 620, true));
  await set("logo", 2);
  await set("wide", 3, () => cover(name, icon, 920, 430));
  if (art.icon) SteamClient.Apps.SetShortcutIcon?.(appid, art.icon.path);
}

/** onCreated stores the appid right away, so a later error cannot leave an orphaned shortcut. */
export async function addToLibrary(id: string, name: string, script: string, dir: string, onCreated: (appid: number) => Promise<unknown>): Promise<number> {
  const appid = Number(await SteamClient.Apps.AddShortcut(name, script, dir, id));
  if (!appid) throw new Error("Steam did not create the shortcut");
  await onCreated(appid);
  // New shortcuts are named after the file, so set the name and options separately.
  SteamClient.Apps.SetShortcutName(appid, name);
  SteamClient.Apps.SetShortcutLaunchOptions?.(appid, id);
  await addToCollection(appid);
  return appid;
}

export async function removeFromLibrary(appid: number) {
  const app = appStore.GetAppOverviewByAppID(appid);
  const c = findCollection();
  if (app && c?.apps.has(appid)) {
    c.RemoveApps([app]);
    await c.Save();
  }
  if (app) SteamClient.Apps.RemoveShortcut(appid);
}

/** Points shortcuts made under a former name of this plugin at it and moves them to the new collection. */
export async function adoptShortcuts(appids: number[], script: string, dir: string) {
  const former = ["VOD", "Streaming"].map((name) => findCollection(name)).filter(Boolean);
  for (const appid of appids) {
    const app = await overview(appid);
    if (!app) continue;
    SteamClient.Apps.SetShortcutExe(appid, script);
    SteamClient.Apps.SetShortcutStartDir(appid, dir);
    await addToCollection(appid);
    for (const c of former) if (c.apps.has(appid)) c.RemoveApps([app]);
  }
  // Keep a collection that also holds something of the user's own.
  for (const c of former) await (c.apps.size ? c.Save() : c.Delete());
}

/** Deletes the collection, unless it also holds something of the user's own. */
export async function removeCollection() {
  try {
    const c = findCollection();
    if (c && !c.apps.size) await c.Delete();
  } catch (e) {
    console.warn("[WatchDecky] collection", e); // an empty collection left behind must not stop the cleanup
  }
}

export function launch(appid: number) {
  const gameid = ((BigInt(appid >>> 0) << 32n) | 0x02000000n).toString();
  SteamClient.Apps.RunGame(gameid, "", -1, 100);
}
