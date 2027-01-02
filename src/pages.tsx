import { ButtonItem, ConfirmModal, DialogButton, DropdownItem, Field, Focusable, Navigation, PanelSection, PanelSectionRow, SidebarNavigation, SliderField, ToggleField, showModal } from "@decky/ui";
import { type ComponentType, type ReactNode, useEffect, useMemo, useState } from "react";
import { BROWSERS, type Kind, type Service, type Status, type Style, api, guard, say } from "./api";
import { WithIcon } from "./icon";
import { describe } from "./layouts";
import { About, AddModal, KeyModal, RemoveModal, SiteModal } from "./modals";
import { exists, launch } from "./steam";
import { checkUpdate, fixLayouts, inLibrary, installUpdate, prepare, refreshArt, run, toggleService, useFresh, useStore } from "./store";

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
  xbox: { name: "Xbox / Steam Deck", s: "A", e: "B", w: "X", n: "Y", L: "LB", R: "RB", ZL: "LT", ZR: "RT" },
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

const GROUPS: { kind: Kind; title: string; add: string; hint: string }[] = [
  { kind: "video", title: "Video streaming", add: "Add a video service", hint: "Any video site, for example a local streaming service." },
  { kind: "game", title: "Game streaming", add: "Add a game service", hint: "For cloud gaming in the browser. The gamepad belongs to the game while you play." },
  { kind: "web", title: "Regular websites", add: "Add a website", hint: "For example Reddit or a news site." },
];

const square = { width: 44, minWidth: 0, height: 40, padding: 0, display: "flex", alignItems: "center", justifyContent: "center" };
const Gear = () => (
  <svg viewBox="0 0 24 24" width="20" height="20" fill="currentColor" aria-label="Settings">
    <path d="M10 2h4l.5 2.9 1.7.7 2.4-1.7 2.8 2.8-1.7 2.4.7 1.7 2.9.5v4l-2.9.5-.7 1.7 1.7 2.4-2.8 2.8-2.4-1.7-1.7.7L14 24h-4l-.5-2.3-1.7-.7-2.4 1.7-2.8-2.8 1.7-2.4-.7-1.7L.7 15.300v-4l2.900-.5.7-1.700-1.700-2.400 2.800-2.800 2.400 1.700 1.700-.7zM12 9.300a3.700 3.700 0 1 0 0 7.400 3.700 3.700 0 0 0 0-7.400z" />
  </svg>
);

/** One service: its name, the gear for its settings, and the tick that puts it into the library. */
function ServiceRow({ s, busy }: { s: Service; busy: boolean }) {
  const on = exists(s.appid);
  return (
    <Row>
      <Field label={<WithIcon s={s} />} childrenContainerWidth="min">
        <Focusable flow-children="horizontal" style={{ display: "flex", gap: 10 }}>
          <DialogButton style={square} onClick={() => showModal(<SiteModal id={s.id} />)}><Gear /></DialogButton>
          <DialogButton style={{ ...square, fontSize: 22, fontWeight: 700, color: on ? "#59bf40" : undefined }} aria-label="In your library"
            onClick={() => { if (!busy) void toggleService(s, !on); }}>{on ? "✓" : ""}</DialogButton>
        </Focusable>
      </Field>
    </Row>
  );
}

function Services({ st, busy }: PageProps) {
  return (
    <>
      <PanelSection><Row><Field description="The tick puts a service into your Steam library. The gear opens its settings." focusable={false} /></Row></PanelSection>
      {GROUPS.map(({ kind, title, add, hint }) => (
        <PanelSection key={kind} title={title}>
          {st.services.filter((s) => s.kind === kind).map((s) => (
            <ServiceRow key={s.id} s={s} busy={busy} />
          ))}
          <Row><ButtonItem layout="below" disabled={busy} description={hint} onClick={() => showModal(<AddModal kind={kind} done={(s) => toggleService(s, true)} />)}>{add}</ButtonItem></Row>
        </PanelSection>
      ))}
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
    ["While you play a game", "The gamepad belongs to the game. Hold Select + Start to close."],
    [<>Steam + {left}</>, "Steam keyboard, for signing in and other text."],
  ];
}

const Pair = ({ button, does }: { button: ReactNode; does: string }) => (
  <div style={{ display: "flex", alignItems: "center", gap: 10, fontSize: 16 }}>
    <span style={{ minWidth: 56, fontWeight: 700 }}>{button}</span>{does}
  </div>
);

/** Which Steam Input layout each service has. Without a gamepad layout, Steam sends keys and mouse movements instead. */
function Layouts({ st, busy }: PageProps) {
  const [now, setNow] = useState<[string, string][]>([]);
  const mine = inLibrary(st);
  useEffect(() => {
    if (busy) return;
    void guard(async () => setNow(await Promise.all(mine.map(async (s): Promise<[string, string]> => [s.name, await describe(s.appid!).catch(() => "Unknown")]))));
  }, [busy, mine.length]);
  return (
    <PanelSection title="Gamepad layouts in Steam">
      <Row>
        <ButtonItem layout="below" disabled={busy || !mine.length} onClick={fixLayouts}
          description="Use this if the right stick moves a mouse or some buttons do nothing. Gives all services Steam's Gamepad layout and replaces the ones they have. New services get it by themselves.">
          Fix gamepad layouts
        </ButtonItem>
      </Row>
      {now.map(([name, layout]) => <Row key={name}><Field focusable label={name} description={layout} /></Row>)}
    </PanelSection>
  );
}

function Controls({ st, busy, working }: PageProps) {
  const [practice] = inLibrary(st).filter((s) => s.controls);
  const mapped = buttons(st);
  return (
    <>
      <PanelSection title="Buttons">
        <Row>
          <Field focusable label={<><Dots place="s" />How to read the dots</>}
            description="They are the four round buttons on the right side of your gamepad. The orange one is the button that is meant: here, the bottom one." />
        </Row>
        <Row>
          <DropdownItem label="Choose the layout you have on your buttons" description="What is printed on them. This changes the letters and symbols WatchDecky shows, not what the buttons do." disabled={busy} selectedOption={st.style}
            rgOptions={(Object.keys(STYLES) as Style[]).map((data) => ({ data, label: STYLES[data].name }))}
            onChange={(o) => run(() => api.setStyle(o.data))} />
        </Row>
        <Row>
          <DropdownItem label="Which button confirms?" disabled={busy} selectedOption={st.confirm}
            description={<>Confirm opens things and pauses films. Now {mapped.ok} confirms and {mapped.back} goes back.</>}
            rgOptions={[{ data: "bottom", label: withDots("s", "Bottom") }, { data: "right", label: withDots("e", "Right") }]}
            onChange={(o) => run(() => api.setConfirm(o.data))} />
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
      <Layouts st={st} busy={busy} working={working} />
      <PanelSection title="Closing">
        <Row>
          <DropdownItem label="Hold Start to close" description="Select + Start closes at once. In game streaming, hold both this long." disabled={busy} selectedOption={st.closeMs}
            rgOptions={[{ data: 700, label: "Short (0.7 s)" }, { data: 1500, label: "Normal (1.5 s)" }, { data: 3000, label: "Long (3 s)" }]}
            onChange={(o) => run(() => api.setCloseMs(o.data))} />
        </Row>
      </PanelSection>
      <PanelSection title="On the screen">
        <Row>
          <ToggleField label="Show button actions on screen" description="Every press shows the button and what it did, and a circle follows your finger on the touchscreen. Handy for checking your gamepad and for videos. Not shown while you type or play a game."
            checked={st.showButtons} disabled={busy} onChange={(on) => run(() => api.setShowButtons(on))} />
        </Row>
      </PanelSection>
      <PanelSection title="Practice">
        {practice && (
          <Row>
            <ButtonItem layout="below" description={`Opens ${practice.name} afterwards.`} onClick={() => guard(async () => {
              await api.replayGuide();
              launch(practice.appid!);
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
          <DropdownItem label="Browser" description="For all services. Try Google Chrome if a site does not work. It has its own sign-ins and needs a one-time setup in Desktop Mode." disabled={busy || working} selectedOption={st.engine}
            rgOptions={[{ data: "chromium", label: "Chromium (ungoogled)" }, { data: "chrome", label: "Google Chrome" }]}
            onChange={(o) => run(() => api.setEngine(o.data))} />
        </Row>
        <Row><ButtonItem layout="below" disabled={busy || working} onClick={prepare}>{st.ready ? "Update browser" : "Install browser"}</ButtonItem></Row>
      </PanelSection>
      <PanelSection title="Privacy">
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

function Updates({ st, busy, working }: PageProps) {
  const { update, browserUpdate } = useStore();
  return (
    <>
      <PanelSection title="WatchDecky">
        <Row><Field label="Version" focusable>{st.version}</Field></Row>
        {update && <Row><ButtonItem layout="below" description={update.notes} onClick={installUpdate}>Install {update.version}</ButtonItem></Row>}
        {!st.canUpdate && <Row><Field focusable label="No updates for this copy" description="It was not installed from a GitHub release." /></Row>}
      </PanelSection>
      <PanelSection title="Browser">
        {browserUpdate ? (
          <Row>
            {browserUpdate.system
              ? <Field focusable label={`${BROWSERS[browserUpdate.engine]} ${browserUpdate.version}`} description="Your system installs it with its own updates." />
              : <ButtonItem layout="below" disabled={busy || working} description={`${BROWSERS[browserUpdate.engine]} ${browserUpdate.version}. Your sign-ins stay.`} onClick={prepare}>Update browser</ButtonItem>}
          </Row>
        ) : <Row><Field focusable label={BROWSERS[st.engine]} description={st.ready ? "No newer version found." : "Not installed yet."} /></Row>}
      </PanelSection>
      <PanelSection title="Checking">
        <Row><ToggleField label="Check for updates" description="Every few hours, and tells you about a new version of WatchDecky or the browser." checked={st.updates} onChange={(v) => run(() => api.setUpdates(v))} /></Row>
        <Row><ButtonItem layout="below" disabled={busy || working} onClick={checkUpdate}>Check now</ButtonItem></Row>
      </PanelSection>
    </>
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
