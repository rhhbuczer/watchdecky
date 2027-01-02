/** Shown once in the panel after an update, until it is dismissed. */
export const NEWS = {
  version: "1.9.0",
  items: [
    "New services get Steam's Gamepad layout by themselves. For the ones you have, press Fix gamepad layouts under Settings, Controls.",
    "Skip works on YouTube ads, and Netflix no longer loses presses while a row slides.",
    "Services show the icons of their sites, and WatchDecky tells you when the browser has an update.",
  ],
};

const parts = (v: string) => v.split(".").map(Number);
export const isNews = (seen: string) => {
  const [a, b] = [parts(NEWS.version), parts(seen || "0.0.0")];
  const i = a.findIndex((n, k) => n !== b[k]);
  return i >= 0 && a[i] > b[i];
};
