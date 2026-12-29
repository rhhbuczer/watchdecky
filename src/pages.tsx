import { ButtonItem, ConfirmModal, DropdownItem, Field, Navigation, PanelSection, PanelSectionRow, SidebarNavigation, SliderField, ToggleField, showModal } from "@decky/ui";
import { type ComponentType, type ReactNode, useMemo } from "react";
import { type Status, type Style, api, guard, say } from "./api";
import { About, AddModal, KeyModal, RemoveModal } from "./modals";
import { exists, launch } from "./steam";
import { checkUpdate, inLibrary, installUpdate, prepare, refreshArt, removeService, run, toggleService, useFresh, useStore } from "./store";

export const ROUTE = "/watchdecky";
type Place = "n" | "w" | "e" | "s";

/** Four dots with one filled: shows a button by its place, whatever is printed on it. */
const Dots = ({ place }: { place: Place }) => (
  <svg viewBox="0 0 16 16" width="1.4em" height="1.4em" style={{ verticalAlign: "-0.35em", marginRight: "0.5em" }}>
    {([["n", 8, 3], ["w", 3, 8], ["e", 13, 8], ["s", 8, 13]] as const).map(([p, x, y]) => (
      <circle key={p} cx={x} cy={y} r={p === place ? 2.9 : 1.9} fill={p === place ? "#ffb02e" : "#7d8da0"} />
    ))}
  </svg>
);
const withDots = (place: Place, label: string): ReactNode => <span style={{ whiteSpace: "nowrap" }}><Dots place={place} />{label}</span>;

const STYLES: Record<Style, { name: string; L: string; R: string; ZL: string; ZR: string } & Record<Place, string>> = {
  retro: { name: "Retro handheld", s: "B", e: "A", w: "Y", n: "X", L: "L1", R: "R1", ZL: "L2", ZR: "R2" },
  xbox: { name: "Xbox", s: "A", e: "B", w: "X", n: "Y", L: "LB", R: "RB", ZL: "LT", ZR: "RT" },
  playstation: { name: "PlayStation", s: "✕", e: "○", w: "□", n: "△", L: "L1", R: "R1", ZL: "L2", ZR: "R2" },
};
/** The buttons as they are on this person's gamepad. */
function buttons(st: Status) {
  const symbols = STYLES[st.style];
  const show = (place: Place) => withDots(place, symbols[place]);
  const [ok, back]: Place[] = st.confirm === "bottom" ? ["s", "e"] : ["e", "s"];
  return { symbols, ok: show(ok), back: show(back), left: show("w"), top: show("n") };
}

type PageProps = { st: Status; busy: boolean; working: boolean };
const Row = ({ children }: { children: ReactNode }) => <PanelSectionRow>{children}</PanelSectionRow>;

function Services({ st, busy }: PageProps) {
  const custom = st.services.filter((s) => s.custom);
  return (
    <>
      <PanelSection title="In your library">
        {st.services.map((s) => (
          <Row key={s.id}><ToggleField label={s.name} checked={exists(s.appid)} disabled={busy} onChange={(v) => toggleService(s, v)} /></Row>
        ))}
      </PanelSection>
      <PanelSection title="Your own services">
        <Row>
          <ButtonItem layout="below" disabled={busy} description="Any website works, for example a local streaming service."
            onClick={() => showModal(<AddModal done={(s) => toggleService(s, true)} />)}>Add a service</ButtonItem>
        </Row>
        {custom.map((s) => (
          <Row key={s.id}><ButtonItem label={s.name} description={s.url} disabled={busy} onClick={() => removeService(s)}>Remove</ButtonItem></Row>
        ))}
      </PanelSection>
    </>
  );
}

function shortcuts(st: Status): [ReactNode, string, string?][] {
  const { symbols: s, ok, back, left, top } = buttons(st);
  return [
    ["D-pad or left stick", "move", "sides skip 10 seconds, up or down shows the player controls"],
    [ok, "open", "pause and play, hold for double speed"],
    [back, "go back", "go back"],
    [left, "make a video fullscreen", "player controls"],
    [top, "search", "skip intro, ad or go to the next episode"],
    [`${s.L} / ${s.R}`, "page through a Netflix row", "skip 10 seconds"],
    [`${s.ZL} / ${s.ZR}`, "scroll the page", "skip 1 minute"],
    ["Right stick", "push to scroll, press (R3) for a pointer", "press (R3) for a pointer"],
    ["Select", "start page of the service", "start page of the service"],
    ["Start", "pause and play, hold to close", "pause and play, hold to close"],
    ["Select + Start", "Close at once."],
    [<>Steam + {left}</>, "Steam keyboard, for signing in and other text."],
  ];
}

const Pair = ({ button, does }: { button: ReactNode; does: string }) => (
  <div style={{ display: "flex", alignItems: "center", gap: 10, fontSize: 16 }}>
    <span style={{ minWidth: 56, fontWeight: 700 }}>{button}</span>{does}
  </div>
);

function Controls({ st, busy }: PageProps) {
  const mine = inLibrary(st);
  const mapped = buttons(st);
  return (
    <>
      <PanelSection title="Buttons">
        <Row>
          <DropdownItem label="Confirm button" description="The other one of the two goes back." disabled={busy} selectedOption={st.confirm}
            rgOptions={[{ data: "bottom", label: withDots("s", "Bottom") }, { data: "right", label: withDots("e", "Right") }]}
            onChange={(o) => run(() => api.setConfirm(o.data))} />
        </Row>
        <Row>
          <DropdownItem label="Symbols on your buttons" description="What WatchDecky shows on the screen." disabled={busy} selectedOption={st.style}
            rgOptions={(Object.keys(STYLES) as Style[]).map((data) => ({ data, label: STYLES[data].name }))}
            onChange={(o) => run(() => api.setStyle(o.data))} />
        </Row>
        <Row>
          <Field focusable label={`You are using: ${mapped.symbols.name}`} childrenLayout="below" childrenContainerWidth="max">
            <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: "10px 24px", padding: "6px 0" }}>
              <Pair button={mapped.ok} does="Confirm" /><Pair button={mapped.left} does="Delete, on the keyboard" />
              <Pair button={mapped.back} does="Back" /><Pair button={mapped.top} does="Space, on the keyboard" />
            </div>
          </Field>
        </Row>
      </PanelSection>
      <PanelSection title="Closing">
        <Row>
          <DropdownItem label="Hold Start to close" description="Select + Start together always closes at once." disabled={busy} selectedOption={st.closeMs}
            rgOptions={[{ data: 700, label: "Short (0.7 s)" }, { data: 1500, label: "Normal (1.5 s)" }, { data: 3000, label: "Long (3 s)" }]}
            onChange={(o) => run(() => api.setCloseMs(o.data))} />
        </Row>
      </PanelSection>
      <PanelSection title="Practice">
        {mine.length > 0 && (
          <Row>
            <ButtonItem layout="below" description={`Opens ${mine[0].name} afterwards.`} onClick={() => guard(async () => {
              await api.replayGuide();
              launch(mine[0].appid!);
            })}>Practice the controls</ButtonItem>
          </Row>
        )}
        <Row>
          <ButtonItem layout="below" disabled={busy} description="Restores the defaults on this page and learns your buttons again." onClick={() => showModal(
            <ConfirmModal strTitle="Reset buttons?" strOKButtonText="Reset"
              strDescription="The guide opens with the next service and asks for your buttons again."
              onOK={() => run(async () => { await api.resetButtons(); say("Buttons reset."); })} />)}>Reset buttons</ButtonItem>
        </Row>
      </PanelSection>
      <PanelSection title="All shortcuts">
        {shortcuts(st).map(([key, browsing, playing], i) => (
          <Row key={i}><Field focusable label={key} description={playing ? <><div>Browsing: {browsing}</div><div>Watching: {playing}</div></> : browsing} /></Row>
        ))}
      </PanelSection>
    </>
  );
}

const hasSteamGridDB = () => !!(window as any).DeckyPluginLoader?.hasPlugin?.("SteamGridDB");

function Appearance({ st, busy }: PageProps) {
  const mine = inLibrary(st);
  const plugin = hasSteamGridDB();
  return (
    <>
      <PanelSection title="Page">
        <Row><SliderField label="Page zoom" description="Applies the next time you open a service." min={1} max={3} step={0.25} showValue value={st.scale} onChange={(v) => run(() => api.setScale(v))} /></Row>
      </PanelSection>
      <PanelSection title="Covers">
        <Row>
          <ButtonItem layout="below" disabled={busy || !mine.length} onClick={refreshArt}
            description={`${st.artKey ? "Uses SteamGridDB, or the icon of the site if it has no cover." : "Uses the icon of each site."} Replaces covers you picked by hand.`}>Refresh covers</ButtonItem>
        </Row>
      </PanelSection>
      <PanelSection title="Pick covers by hand">
        <Row>
          <DropdownItem label="Choose a service" disabled={!plugin || !mine.length} selectedOption={null} strDefaultLabel={plugin ? "Service" : "Plugin not found"}
            description={plugin ? "Opens the SteamGridDB plugin. No account or key needed."
              : "SteamGridDB plugin not found. Open Decky → Decky Plugin Store, find SteamGridDB on the list and install it. No account or key needed."}
            rgOptions={mine.map((s) => ({ data: s.appid, label: s.name }))} onChange={(o) => Navigation.Navigate(`/steamgriddb/${o.data}`)} />
        </Row>
      </PanelSection>
      {st.artKey !== "built-in" && (
        <PanelSection title="Automatic covers">
          <Row>
            <ButtonItem layout="below" disabled={busy} description={st.artKey ? "Your key is saved. Covers are set automatically." : "Optional. Needs a free API key from your own SteamGridDB account. The SteamGridDB plugin is not needed."}
              onClick={() => (st.artKey ? run(() => api.setKey("")) : showModal(<KeyModal done={refreshArt} />))}>
              {st.artKey ? "Remove my API key" : "Add my API key"}
            </ButtonItem>
          </Row>
        </PanelSection>
      )}
    </>
  );
}

function BrowserPage({ st, busy, working }: PageProps) {
  return (
    <>
      <PanelSection title="Browser">
        <Row>
          <DropdownItem label="Browser" description="Google Chrome needs a one-time setup in Desktop Mode." disabled={busy || working} selectedOption={st.engine}
            rgOptions={[{ data: "chromium", label: "Chromium (ungoogled)" }, { data: "chrome", label: "Google Chrome" }]}
            onChange={(o) => run(() => api.setEngine(o.data))} />
        </Row>
        <Row><ButtonItem layout="below" disabled={busy || working} onClick={prepare}>{st.browser && st.drm ? "Update browser" : "Install browser"}</ButtonItem></Row>
      </PanelSection>
      <PanelSection title="Privacy">
        <Row>
          <ToggleField label="Block ads that open other pages" description="Sign-in and payment pages still open." checked={st.blockLinks} onChange={(v) => run(() => api.setBlockLinks(v))} />
        </Row>
        <Row>
          <ButtonItem layout="below" disabled={busy} description="Deletes cookies and all other browsing data of WatchDecky." onClick={() => showModal(
            <ConfirmModal strTitle="Sign out everywhere?" strOKButtonText="Delete data"
              strDescription={`You will have to sign in to every service again.${st.engine === "chrome" ? " Chrome also needs its setup in Desktop Mode again." : ""}`}
              onOK={() => run(async () => { await api.clearData(); say("All browsing data deleted."); })} />)}>Sign out and delete data</ButtonItem>
        </Row>
      </PanelSection>
    </>
  );
}

function Updates({ st, busy }: PageProps) {
  const { update } = useStore();
  return (
    <PanelSection title="Updates">
      <Row><Field label="Version" focusable>{st.version}</Field></Row>
      {update && <Row><ButtonItem layout="below" description={update.notes} onClick={installUpdate}>Install {update.version}</ButtonItem></Row>}
      {st.canUpdate ? (
        <>
          <Row><ToggleField label="Check for updates" checked={st.updates} onChange={(v) => run(() => api.setUpdates(v))} /></Row>
          <Row><ButtonItem layout="below" disabled={busy} onClick={checkUpdate}>Check now</ButtonItem></Row>
        </>
      ) : <Row><Field label="Updates are off" description="This copy was not installed from a GitHub release." /></Row>}
    </PanelSection>
  );
}

function Uninstall({ st, busy, working }: PageProps) {
  return (
    <PanelSection title="Uninstall">
      <Row>
        <ButtonItem layout="below" disabled={busy || working} description="Deletes shortcuts, sign-ins and settings, asks about the browsers, and then removes the plugin itself." onClick={() => run(async () => {
          const browsers = await api.browsers();
          showModal(<RemoveModal browsers={browsers} services={st.services} />);
        })}>Remove WatchDecky</ButtonItem>
      </Row>
    </PanelSection>
  );
}

const AboutPage = ({ st }: PageProps) => (
  <PanelSection title="About">
    <Row><About repo={st.repo} /></Row>
    <Row><ButtonItem layout="below" onClick={() => Navigation.NavigateToExternalWeb(`https://github.com/${st.repo}`)}>View the code</ButtonItem></Row>
  </PanelSection>
);

function View({ page: Page }: { page: ComponentType<PageProps> }) {
  const { st, busy, job } = useStore();
  return st && <Page st={st} busy={busy} working={!!job?.running} />;
}

// Built once: the sidebar loses its place when its pages change while it is being used.
const PAGES = ([
  ["services", "Services", Services], ["controls", "Controls", Controls], ["appearance", "Appearance", Appearance], ["browser", "Browser & privacy", BrowserPage],
  ["updates", "Updates", Updates], ["uninstall", "Uninstall", Uninstall], ["about", "About", AboutPage],
] as const).map(([id, title, page]) => ({ title, route: `${ROUTE}/${id}`, content: <View page={page} /> }));

export function Settings() {
  useFresh();
  const ready = !!useStore().st;
  return useMemo(() => ready ? <SidebarNavigation title="WatchDecky" showTitle pages={PAGES} /> : null, [ready]);
}
