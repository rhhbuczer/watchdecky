import { ButtonItem, ConfirmModal, DropdownItem, ModalRoot, Navigation, QuickAccessTab, TextField, ToggleField, showModal } from "@decky/ui";
import { type ReactNode, useEffect, useState } from "react";
import { BROWSERS, type Browser, type Engine, type Kind, type Service, type View, api, guard } from "./api";
import { removeCollection, removeFromLibrary } from "./steam";
import { removeService, run, useStore } from "./store";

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
        Where Stay on this site is off, gamepad control also runs on the pages you reach from there, except on the sign-in pages of
        Google, Apple, Microsoft and others.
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


export function RemoveModal({ browsers, services, closeModal }: { browsers: Browser[]; services: Service[]; closeModal?: () => void }) {
  const [chosen, setChosen] = useState<Engine[]>([]);
  return (
    <ConfirmModal strTitle="Remove WatchDecky?" strOKButtonText="Remove" bDestructiveWarning closeModal={closeModal} onCancel={closeModal}
      onOK={() => { closeModal?.(); showModal(<Removing chosen={chosen} services={services} />); }}>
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

type Step = { label: string; state: "waiting" | "now" | "done" | "failed"; optional?: boolean; run: () => Promise<unknown> };
const MARKS = { waiting: "○", now: "…", done: "✓", failed: "✕" };

/** Removes everything step by step and shows how far it is. */
function Removing({ chosen, services, closeModal }: { chosen: Engine[]; services: Service[]; closeModal?: () => void }) {
  const [steps, setSteps] = useState<Step[]>(() => [
    ...services.filter((s) => s.appid).map((s) => ({ label: `Shortcut: ${s.name}`, run: async () => { await removeFromLibrary(s.appid!); await api.setAppid(s.id, null); } })),
    { label: "WatchDecky collection", run: removeCollection },
    { label: "Sign-ins and browsing data", run: api.clearData },
    ...chosen.map((b) => ({ label: `${BROWSERS[b]} (may take a minute)`, optional: true, run: async () => { if (!(await api.removeBrowser(b))) throw new Error("Remove it in Desktop Mode."); } })),
    { label: "Covers and settings", run: api.removeFiles },
  ].map((s) => ({ ...s, state: "waiting" as const })));
  const [end, setEnd] = useState("");
  const done = steps.filter((s) => s.state === "done" || s.state === "failed").length;

  useEffect(() => void (async () => {
    const mark = (n: number, state: Step["state"], note = "") => setSteps((all) => all.map((s, i) => (i === n ? { ...s, state, label: s.label.replace(" (may take a minute)", state === "now" ? "$&" : "") + note } : s)));
    for (const [n, step] of steps.entries()) {
      mark(n, "now");
      try {
        await step.run();
        mark(n, "done");
      } catch (e) {
        mark(n, "failed", `. ${e instanceof Error ? e.message : e}`);
        // A browser may stay behind. Anything else has to be gone before the plugin that could remove it is.
        if (!step.optional) return setEnd("Stopped here. Solve this and choose Remove WatchDecky again. Press back to close.");
      }
    }
    const backend = (window as any).DeckyBackend;
    if (!backend) return setEnd("Everything is cleaned up. Now uninstall WatchDecky in the Decky settings.");
    setEnd("Removing the plugin and going back to Decky…");
    await new Promise((r) => setTimeout(r, 2500));
    // Leave the plugin's own pages first: they are about to disappear. Decky's list then opens without WatchDecky.
    closeModal?.();
    Navigation.Navigate("/library/home");
    await guard(() => backend.callable("utilities/uninstall_plugin")("WatchDecky"));
    setTimeout(() => Navigation.OpenQuickAccessMenu(QuickAccessTab.Decky), 1200);
  })(), []);

  return (
    <ModalRoot bDisableBackgroundDismiss bHideCloseIcon closeModal={end ? closeModal : () => undefined}>
      <div style={{ fontSize: 22, fontWeight: 700, marginBottom: 12 }}>Removing WatchDecky</div>
      <div style={{ height: 8, borderRadius: 4, background: "#fff2", overflow: "hidden" }}>
        <div style={{ height: "100%", width: `${(done / steps.length) * 100}%`, background: "#59bf40", transition: "width .4s" }} />
      </div>
      <div style={{ margin: "6px 0 14px", fontSize: 13, opacity: 0.7 }}>{done} of {steps.length}</div>
      {steps.map((s, i) => (
        <div key={i} style={{ display: "flex", gap: 10, padding: "3px 0", opacity: s.state === "waiting" ? 0.5 : 1, fontWeight: s.state === "now" ? 700 : 400 }}>
          <span style={{ width: 18, color: s.state === "failed" ? "#ff6b5e" : "#59bf40" }}>{MARKS[s.state]}</span>{s.label}
        </div>
      ))}
      {end && <p>{end}</p>}
    </ModalRoot>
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
  game: ["Add a game service", "The gamepad controls the menus, and belongs to the game while you play. Hold Select + Start to close."],
  web: ["Add a website", "WatchDecky controls this site with your gamepad. Touch works as well."],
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

const VIEWS: { data: View; label: string }[] = [
  { data: "computer", label: "Computer" }, { data: "tablet", label: "Tablet (experimental)" }, { data: "tv", label: "TV (experimental)" },
];

/** The settings of one service. Every switch takes effect the next time it is opened. */
export function SiteModal({ id, closeModal }: { id: string; closeModal?: () => void }) {
  const { st, busy } = useStore();
  const s = st?.services.find((x) => x.id === id);
  if (!st || !s) return null;
  return (
    <ConfirmModal strTitle={s.name} strOKButtonText="Done" bAlertDialog closeModal={closeModal} onOK={closeModal} onCancel={closeModal}>
      <ToggleField label="Use controls" description={s.kind === "game" ? "For the menus. If one press does two things, the site handles the gamepad itself: turn this off. Touch works either way." : "Without them, use the touchscreen, and hold Select + Start to close."}
        checked={s.controls} disabled={busy} onChange={(on) => run(() => api.setOption(id, "controls", on))} />
      <ToggleField label="Stay on this site" description="Blocks links and ads that lead to other sites. Sign-in and payment pages still open."
        checked={s.stay} disabled={busy} onChange={(on) => run(() => api.setOption(id, "stay", on))} />
      <DropdownItem label="Zoom" disabled={busy} selectedOption={s.zoom ?? 0}
        rgOptions={[{ data: 0, label: `Same as others (${st.scale})` }, ...[1, 1.25, 1.5, 1.75, 2, 2.25, 2.5, 2.75, 3].map((z) => ({ data: z, label: `${z}` }))]}
        onChange={(o) => run(() => api.setOption(id, "zoom", o.data || null))} />
      <DropdownItem label="Page version" description="Experimental. Not every site allows it or looks better. TV pages only know the d-pad, confirm, back and Start. If something breaks, go back to Computer." disabled={busy}
        selectedOption={s.view} rgOptions={VIEWS} onChange={(o) => run(() => api.setOption(id, "view", o.data))} />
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

