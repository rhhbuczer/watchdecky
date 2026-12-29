import { definePlugin, routerHook } from "@decky/api";
import { ButtonItem, DialogButton, Field, Focusable, Navigation, PanelSection, PanelSectionRow, showModal, staticClasses } from "@decky/ui";
import { useEffect } from "react";
import { api, guard, say } from "./api";
import { AboutModal, BROWSERS } from "./modals";
import { NEWS, isNews } from "./news";
import { ROUTE, Settings } from "./pages";
import { adoptShortcuts, launch } from "./steam";
import { inLibrary, installUpdate, prepare, refresh, run, stop, useFresh, useStore } from "./store";

/** Finishes the move from a former name of this plugin. */
async function adopt() {
  const s = await api.status();
  if (!s.adopt) return;
  await adoptShortcuts(s.services.flatMap((x) => (x.appid ? [x.appid] : [])), s.script, s.dir);
  await api.adopted();
  say("Your services moved to WatchDecky.");
}

const open = (page: string) => {
  Navigation.CloseSideMenus();
  Navigation.Navigate(`${ROUTE}/${page}`);
};

/** The quick access panel: things to watch, and whatever needs attention right now. */
function Panel() {
  useFresh();
  const { st, job, update } = useStore();
  useEffect(() => void guard(async () => {
    const s = await api.status();
    if (!s.aboutSeen) showModal(<AboutModal repo={s.repo} />);
  }), []);
  if (!st) return <PanelSection title="Loading…" />;
  const missing = st.engines.find((e) => !e.ready)?.id;
  const installed = st.engines.some((e) => e.ready);
  const mine = inLibrary(st);

  return (
    <>
      {update && (
        <PanelSection title="Update available">
          <PanelSectionRow><ButtonItem layout="below" description={update.notes} onClick={installUpdate}>Install {update.version}</ButtonItem></PanelSectionRow>
        </PanelSection>
      )}
      {isNews(st.newsSeen) && (
        <PanelSection title={`New in ${NEWS.version}`}>
          {NEWS.items.map((text) => <PanelSectionRow key={text}><div style={{ fontSize: 13, lineHeight: 1.4, padding: "4px 0" }}>{text}</div></PanelSectionRow>)}
          <PanelSectionRow><ButtonItem layout="below" onClick={() => run(api.newsSeen)}>Got it</ButtonItem></PanelSectionRow>
        </PanelSection>
      )}
      {job?.running ? (
        <PanelSection title="Please wait"><PanelSectionRow><Field label={job.text} /></PanelSectionRow></PanelSection>
      ) : missing ? (
        <PanelSection title={installed ? "One browser is missing" : "Get started"}>
          <PanelSectionRow>
            <ButtonItem layout="below" onClick={() => prepare(missing)} description={missing === "chrome"
              ? "Installs Google Chrome from Flathub."
              : "Installs ungoogled-chromium from Flathub, and Google's proprietary Widevine module from Google, which paid services need to play video."}>
              {installed ? `Install ${BROWSERS[missing]}` : "Install browser"}
            </ButtonItem>
          </PanelSectionRow>
        </PanelSection>
      ) : st.engines.some((e) => !e.extension) ? (
        <PanelSection title="One more step">
          <PanelSectionRow><Field label="Finish in Desktop Mode" description={'Open "WatchDecky Setup" from the application menu and follow the pictures. Google Chrome needs this once.'} /></PanelSectionRow>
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
      </PanelSection>

      {job?.error && <PanelSection><PanelSectionRow><Field label="Something went wrong" description={job.error} /></PanelSectionRow></PanelSection>}

      {installed && (
        <PanelSection title="Watch">
          {mine.map((s) => (
            <PanelSectionRow key={s.id}>
              <ButtonItem layout="below" onClick={() => { Navigation.CloseSideMenus(); launch(s.appid!); }}>{s.name}</ButtonItem>
            </PanelSectionRow>
          ))}
          {!mine.length && <PanelSectionRow><Field label="Nothing here yet" description="Choose your services to get started." /></PanelSectionRow>}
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
  void guard(adopt);
  routerHook.addRoute(ROUTE, () => <Settings />);
  return {
    name: "WatchDecky",
    titleView: <div className={staticClasses.Title}>WatchDecky</div>,
    content: <Panel />,
    icon: <Icon />,
    onDismount() {
      routerHook.removeRoute(ROUTE);
      stop();
    },
  };
});
