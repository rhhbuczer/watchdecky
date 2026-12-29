import { ButtonItem, ConfirmModal, Field, TextField, ToggleField, showModal } from "@decky/ui";
import { type ReactNode, useState } from "react";
import { type Browser, type Engine, type Kind, type Service, api, guard, say } from "./api";
import { removeCollection, removeFromLibrary } from "./steam";
import { prepare, removeService, run, useStore } from "./store";

export function About({ repo }: { repo: string }) {
  const head = { fontWeight: 700, margin: "12px 0 4px" };
  return (
    <div style={{ fontSize: 13, lineHeight: 1.5 }}>
      <div>Made by buczer with extensive help from Claude AI. Free and open source, provided as is. Use it at your own risk.</div>
      <div style={head}>Your data</div>
      <div>
        WatchDecky has no tracking and never sends your data to its author. You sign in directly with each service. It connects to
        Flathub, Google, GitHub and SteamGridDB only for the browser, updates and covers, and to your services for their icons.
      </div>
      <div style={{ marginTop: 6 }}>
        On a site of your own that may leave its address, closing with Select + Start works on every page you reach from it. For that,
        WatchDecky watches those two buttons there, and your finger for scrolling on websites. It does not read the pages.
      </div>
      <div style={{ marginTop: 6 }}>
        Don't take our word for it: read the code, or have an independent AI tool of your own choice check it for you.
        <br />github.com/{repo}
      </div>
      <div style={head}>Safer sign-in</div>
      <div>• Use a QR code or a sign-in code instead of typing your password, where available.</div>
      <div>• Turn on two-factor authentication (2FA).</div>
      <div>• Use a separate account where you can, especially for Google.</div>
      <div>• Your sign-ins stay on this device. If you lose it, sign out of all devices in your account settings.</div>
    </div>
  );
}

export function AboutModal({ repo, closeModal }: { repo: string; closeModal?: () => void }) {
  const done = () => { void guard(api.aboutSeen); closeModal?.(); };
  return (
    <ConfirmModal strTitle="Welcome to WatchDecky" strOKButtonText="Got it" bAlertDialog closeModal={closeModal} onOK={done} onCancel={done}>
      <About repo={repo} />
    </ConfirmModal>
  );
}

export const BROWSERS: Record<Engine, string> = { chromium: "Chromium (ungoogled)", chrome: "Google Chrome" };

export function RemoveModal({ browsers, services, closeModal }: { browsers: Browser[]; services: Service[]; closeModal?: () => void }) {
  const [chosen, setChosen] = useState<Engine[]>([]);
  return (
    <ConfirmModal strTitle="Remove WatchDecky?" strOKButtonText="Remove" bDestructiveWarning closeModal={closeModal} onCancel={closeModal}
      onOK={() => guard(async () => {
        closeModal?.();
        for (const s of services) {
          if (!s.appid) continue;
          await removeFromLibrary(s.appid);
          await api.setAppid(s.id, null);
        }
        await removeCollection();
        const failed = await api.removeAll(chosen);
        say(failed.length ? `Could not uninstall ${failed.map((f) => BROWSERS[f]).join(" and ")}. Remove it in Desktop Mode.` : "WatchDecky was removed.");
        const backend = (window as any).DeckyBackend;
        if (!backend) throw new Error("Everything is cleaned up. Now uninstall WatchDecky in the Decky settings.");
        await backend.callable("utilities/uninstall_plugin")("WatchDecky");
      })}>
      <p>This deletes your shortcuts, the collection, sign-ins, covers and settings, and then the plugin itself. It cannot be undone.</p>
      {browsers.length > 0 && <p>Also uninstall:</p>}
      {browsers.map((b) => (
        <ToggleField key={b.id} label={BROWSERS[b.id]} checked={chosen.includes(b.id)}
          description={b.ours ? "Installed by WatchDecky." : "Keep it if you also use it for anything else."}
          onChange={(on) => setChosen((c) => (on ? [...c, b.id] : c.filter((x) => x !== b.id)))} />
      ))}
    </ConfirmModal>
  );
}

export function FormModal({ title, ok, children, valid, submit, closeModal }: {
  title: string; ok: string; children: ReactNode; valid: boolean; submit: () => Promise<unknown>; closeModal?: () => void;
}) {
  return (
    <ConfirmModal
      strTitle={title}
      strOKButtonText={ok}
      bOKDisabled={!valid}
      closeModal={closeModal}
      onCancel={closeModal}
      onOK={() => guard(async () => { await submit(); closeModal?.(); })}
    >
      {children}
    </ConfirmModal>
  );
}

const ADD: Record<Kind, [title: string, note: string]> = {
  video: ["Add a video service", "WatchDecky controls this site with your gamepad."],
  game: ["Add a game service", "Your gamepad goes straight to the site. Hold Select + Start to close it."],
  web: ["Add a website", "Use the touchscreen to get around. Hold Select + Start to close it."],
};

export function AddModal({ kind, closeModal, done }: { kind: Kind; closeModal?: () => void; done: (s: Service) => void }) {
  const [name, setName] = useState("");
  const [url, setUrl] = useState("https://");
  const [title, note] = ADD[kind];
  return (
    <FormModal title={title} ok="Add" valid={!!name.trim() && url.trim().length > 8} closeModal={closeModal}
      submit={async () => done(await api.addCustom(name, url, kind))}>
      <TextField label="Name" value={name} onChange={(e) => setName(e.target.value)} />
      <TextField label="Address" value={url} onChange={(e) => setUrl(e.target.value)} />
      <p>{note} Only add sites you trust.</p>
    </FormModal>
  );
}

/** The settings of one service. Every switch takes effect the next time it is opened. */
export function SiteModal({ id, closeModal }: { id: string; closeModal?: () => void }) {
  const { st, busy, job } = useStore();
  const s = st?.services.find((x) => x.id === id);
  if (!st || !s) return null;
  const chrome = st.engines.find((e) => e.id === "chrome");
  const inChrome = s.engine === "chrome";
  return (
    <ConfirmModal strTitle={s.name} strOKButtonText="Done" bAlertDialog closeModal={closeModal} onOK={closeModal} onCancel={closeModal}>
      {s.custom && s.kind !== "video" && (
        <ToggleField label="Use controls (video mode)" description="The gamepad moves between things on the page."
          checked={s.controls} disabled={busy} onChange={(on) => run(() => api.setCustom(id, "controls", on))} />
      )}
      {s.custom && (
        <ToggleField label="Stay on this site" description="Blocks links and ads that lead to other sites."
          checked={s.stay} disabled={busy} onChange={(on) => run(() => api.setCustom(id, "stay", on))} />
      )}
      <ToggleField label="Use Google Chrome" description="A separate browser: you sign in again there. Needs a one-time setup in Desktop Mode."
        checked={inChrome} disabled={busy || job?.running} onChange={(on) => run(() => api.setBrowser(id, on ? "chrome" : "chromium"))} />
      {inChrome && job?.running && <Field label={job.text} />}
      {inChrome && !job?.running && !chrome?.ready && (
        <ButtonItem layout="below" disabled={busy} onClick={() => prepare("chrome")}>Install Google Chrome</ButtonItem>
      )}
      {inChrome && chrome?.ready && !chrome.extension && (
        <Field label="Finish in Desktop Mode" description={'Open "WatchDecky Setup" from the application menu and follow the pictures.'} />
      )}
      {s.custom && (
        <ButtonItem label="Remove this site" description={s.url} disabled={busy} onClick={() => showModal(
          <ConfirmModal strTitle={`Remove ${s.name}?`} strOKButtonText="Remove" bDestructiveWarning
            strDescription="Deletes the site and its shortcut. To only hide it from your library, take away its tick instead."
            onOK={() => { closeModal?.(); void removeService(s); }} />)}>Remove</ButtonItem>
      )}
    </ConfirmModal>
  );
}

export function KeyModal({ closeModal, done }: { closeModal?: () => void; done: () => Promise<unknown> }) {
  const [key, setKey] = useState("");
  return (
    <FormModal title="SteamGridDB API key" ok="Save" valid={key.trim().length >= 16} closeModal={closeModal}
      submit={async () => { await api.setKey(key); void done(); }}>
      <p>Sign in at steamgriddb.com and copy your free key from Preferences → API. It stays on this device.</p>
      <TextField label="API key" bIsPassword value={key} onChange={(e) => setKey(e.target.value)} />
    </FormModal>
  );
}

