/** Shown once in the panel after an update, until it is dismissed. */
export const NEWS = {
  version: "1.8.0",
  items: [
    "New under Settings, Controls: show button actions on screen. Every press shows the button and what it did.",
  ],
};

const parts = (v: string) => v.split(".").map(Number);
export const isNews = (seen: string) => {
  const [a, b] = [parts(NEWS.version), parts(seen || "0.0.0")];
  const i = a.findIndex((n, k) => n !== b[k]);
  return i >= 0 && a[i] > b[i];
};
