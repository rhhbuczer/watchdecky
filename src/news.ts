/** Shown once in the panel after an update, until it is dismissed. */
export const NEWS = {
  version: "1.6.1",
  items: [
    "Games no longer load forever in Chromium.",
    "Services is a simple list now. Press the gear for the settings of a service.",
    "Any service can use Google Chrome while the others stay in Chromium.",
  ],
};

const parts = (v: string) => v.split(".").map(Number);
export const isNews = (seen: string) => {
  const [a, b] = [parts(NEWS.version), parts(seen || "0.0.0")];
  const i = a.findIndex((n, k) => n !== b[k]);
  return i >= 0 && a[i] > b[i];
};
