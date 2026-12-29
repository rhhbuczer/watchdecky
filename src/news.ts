/** Shown once in the panel after an update, until it is dismissed. */
export const NEWS = {
  version: "1.6.0",
  items: [
    "Services now has three groups: video streaming, game streaming and regular websites.",
    "In game streaming the gamepad goes straight to the game. Hold Select + Start to close it.",
    "Your own sites have switches for gamepad control and for staying on the site.",
  ],
};

const parts = (v: string) => v.split(".").map(Number);
export const isNews = (seen: string) => {
  const [a, b] = [parts(NEWS.version), parts(seen || "0.0.0")];
  const i = a.findIndex((n, k) => n !== b[k]);
  return i >= 0 && a[i] > b[i];
};
