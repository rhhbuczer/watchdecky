/** Shown once in the panel after an update, until it is dismissed. */
export const NEWS = {
  version: "1.6.2",
  items: [
    "Links opened with the gamepad work when Stay on this site is off, and the gamepad works on the pages they lead to.",
    "Amazon Luna is built in. The gamepad controls its menus, and belongs to the game while you play.",
    "Every service has the switches Use controls and Stay on this site. Press its gear.",
  ],
};

const parts = (v: string) => v.split(".").map(Number);
export const isNews = (seen: string) => {
  const [a, b] = [parts(NEWS.version), parts(seen || "0.0.0")];
  const i = a.findIndex((n, k) => n !== b[k]);
  return i >= 0 && a[i] > b[i];
};
