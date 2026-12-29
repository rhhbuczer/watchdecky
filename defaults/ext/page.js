// Runs in the page's own context: seeking has to go through Netflix's player API,
// because setting video.currentTime ends in an error.
(() => {
  const player = () => {
    try {
      const vp = window.netflix.appContext.state.playerApp.getAPI().videoPlayer;
      const ids = vp.getAllPlayerSessionIds();
      const id = ids.find((s) => s.startsWith('watch')) || ids[0];
      return id ? vp.getVideoPlayerBySessionId(id) : null;
    } catch { return null; }
  };
  window.addEventListener('message', (e) => {
    const d = e.data;
    if (e.source !== window || !d || !d.watchDeckyNetflix) return;
    const p = player();
    if (!p) return;
    if (d.watchDeckyNetflix === 'toggle') p.isPaused() ? p.play() : p.pause();
    if (d.watchDeckyNetflix === 'seek') {
      p.seek(Math.max(0, Math.min(p.getDuration(), p.getCurrentTime() + d.sec * 1000)));
    }
  });
})();
