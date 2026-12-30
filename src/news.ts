/** Shown once in the panel after an update, until it is dismissed. */
export const NEWS = {
  version: "1.7.0",
  items: [
    "Every service can have its own zoom. Press its gear.",
    "Try the tablet or TV version of a page, also behind the gear. This is experimental.",
    "Check for updates right here. The Watch list is folded now, press it to open.",
  ],
};

const parts = (v: string) => v.split(".").map(Number);
export const isNews = (seen: string) => {
  const [a, b] = [parts(NEWS.version), parts(seen || "0.0.0")];
  const i = a.findIndex((n, k) => n !== b[k]);
  return i >= 0 && a[i] > b[i];
};
