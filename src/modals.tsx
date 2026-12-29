import { ConfirmModal, TextField, ToggleField } from "@decky/ui";
import { type ReactNode, useState } from "react";
import { type Browser, type Engine, type Service, api, guard, say } from "./api";
import { removeCollection, removeFromLibrary } from "./steam";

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

export function AddModal({ closeModal, done }: { closeModal?: () => void; done: (s: Service) => void }) {
  const [name, setName] = useState("");
  const [url, setUrl] = useState("https://");
  return (
    <FormModal title="Add a service" ok="Add" valid={!!name.trim() && url.trim().length > 8} closeModal={closeModal}
      submit={async () => done(await api.addCustom(name, url))}>
      <TextField label="Name" value={name} onChange={(e) => setName(e.target.value)} />
      <TextField label="Address" value={url} onChange={(e) => setUrl(e.target.value)} />
      <p>Only add sites you trust. Gamepad control will be allowed on this site.</p>
    </FormModal>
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

