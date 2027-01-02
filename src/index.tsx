import { definePlugin, routerHook } from "@decky/api";
import { ButtonItem, DialogButton, Field, Focusable, Navigation, PanelSection, PanelSectionRow, showModal, staticClasses } from "@decky/ui";
import { useEffect, useState } from "react";
import { BROWSERS, api, guard } from "./api";
import { WithIcon } from "./icon";
import { AboutModal } from "./modals";
import { NEWS, isNews } from "./news";
import { ROUTE, Settings } from "./pages";
import { launch } from "./steam";
import { checkUpdate, inLibrary, installUpdate, prepare, refresh, run, stop, useFresh, useStore, watchUpdates } from "./store";

const open = (page: string) => {
  Navigation.CloseSideMenus();
  Navigation.Navigate(`${ROUTE}/${page}`);
};

const LIST = "watchdecky-list";
const remembered = (key: string) => {
  try { return localStorage.getItem(key); } catch { return null; }
};

/** The quick access panel: settings, updates, whatever needs attention right now, and a folded list to watch. */
function Panel() {
  useFresh();
  const { st, job, update, browserUpdate, busy } = useStore();
  const [listOpen, setListOpen] = useState(() => remembered(LIST) === "open");
  useEffect(() => void guard(async () => {
    const s = await api.status();
    if (!s.aboutSeen) showModal(<AboutModal repo={s.repo} />);
  }), []);
  if (!st) return <PanelSection title="Loading…" />;
  const toggleList = () => {
    setListOpen(!listOpen);
    try { localStorage.setItem(LIST, listOpen ? "" : "open"); } catch { /* it just opens folded next time */ }
  };
  const mine = inLibrary(st);

  return (
    <>
      {isNews(st.newsSeen) && (
        <PanelSection title={`New in ${NEWS.version}`}>
          {NEWS.items.map((text) => <PanelSectionRow key={text}><div style={{ fontSize: 13, lineHeight: 1.4, padding: "4px 0" }}>{text}</div></PanelSectionRow>)}
          <PanelSectionRow><ButtonItem layout="below" onClick={() => run(api.newsSeen)}>Got it</ButtonItem></PanelSectionRow>
        </PanelSection>
      )}
      {job?.running ? (
        <PanelSection title="Please wait"><PanelSectionRow><Field label={job.text} /></PanelSectionRow></PanelSection>
      ) : !st.ready ? (
        <PanelSection title="Get started">
          <PanelSectionRow>
            <ButtonItem layout="below" onClick={prepare} description={st.engine === "chromium"
              ? "Installs ungoogled-chromium from Flathub, and Google's proprietary Widevine module from Google, which paid services need to play video."
              : "Installs Google Chrome from Flathub."}>Install browser</ButtonItem>
          </PanelSectionRow>
        </PanelSection>
      ) : !st.extension ? (
        <PanelSection title="One more step">
          <PanelSectionRow><Field label="Finish in Desktop Mode" description={'Open "WatchDecky Setup" from the application menu and follow the pictures.'} /></PanelSectionRow>
          <PanelSectionRow><ButtonItem layout="below" onClick={refresh}>Check again</ButtonItem></PanelSectionRow>
        </PanelSection>
      ) : null}
      <PanelSection>
        <PanelSectionRow>
          <Focusable flow-children="horizontal" style={{ display: "flex", gap: 8, padding: "4px 0" }}>
            {([["services", "Services"], ["controls", "Settings"]] as const).map(([page, label]) => (
              <DialogButton key={page} style={{ minWidth: 0, flex: 1, padding: "8px 4px", fontSize: 14 }} onClick={() => open(page)}>{label}</DialogButton>
            ))}
          </Focusable>
        </PanelSectionRow>
        {update ? (
          <PanelSectionRow><ButtonItem layout="below" description={update.notes} onClick={installUpdate}>Install {update.version}</ButtonItem></PanelSectionRow>
        ) : st.canUpdate && (
          <PanelSectionRow><ButtonItem layout="below" disabled={busy} description={`Version ${st.version}`} onClick={checkUpdate}>Check for updates</ButtonItem></PanelSectionRow>
        )}
        {browserUpdate && !job?.running && (
          <PanelSectionRow>
            {browserUpdate.system
              ? <Field label="Browser update" description={`${BROWSERS[browserUpdate.engine]} ${browserUpdate.version} is out. Your system installs it with its own updates.`} />
              : <ButtonItem layout="below" disabled={busy} description={`${BROWSERS[browserUpdate.engine]} ${browserUpdate.version}. Your sign-ins stay.`} onClick={prepare}>Update browser</ButtonItem>}
          </PanelSectionRow>
        )}
      </PanelSection>

      {job?.error && <PanelSection><PanelSectionRow><Field label="Something went wrong" description={job.error} /></PanelSectionRow></PanelSection>}

      {st.ready && (
        <PanelSection>
          <PanelSectionRow><ButtonItem layout="below" onClick={toggleList}>{listOpen ? "▾" : "▸"} Watch ({mine.length})</ButtonItem></PanelSectionRow>
          {listOpen && mine.map((s) => (
            <PanelSectionRow key={s.id}>
              <ButtonItem layout="below" onClick={() => { Navigation.CloseSideMenus(); launch(s.appid!); }}><WithIcon s={s} /></ButtonItem>
            </PanelSectionRow>
          ))}
          {listOpen && !mine.length && <PanelSectionRow><Field label="Nothing here yet" description="Choose your services to get started." /></PanelSectionRow>}
        </PanelSection>
      )}
    </>
  );
}

const Icon = () => (
  <svg viewBox="0 0 24 24" width="1em" height="1em" fill="currentColor">
    <path d="M3 4h18a2 2 0 0 1 2 2v10a2 2 0 0 1-2 2H3a2 2 0 0 1-2-2V6a2 2 0 0 1 2-2zm7 3.5v7l6-3.5zM7 20h10v1.5H7z" />
  </svg>
);

export default definePlugin(() => {
  const stopWatching = watchUpdates();
  routerHook.addRoute(ROUTE, () => <Settings />);
  return {
    name: "WatchDecky",
    titleView: <div className={staticClasses.Title}>WatchDecky</div>,
    content: <Panel />,
    icon: <Icon />,
    onDismount() {
      routerHook.removeRoute(ROUTE);
      stop();
      stopWatching();
    },
  };
});
