import { useEffect, useState } from "react";
import { type Service, api } from "./api";
import { TYPES, exists } from "./steam";

const known = new Map<string, string | null>();

/** The icon of a site, or its first letter until there is one. Only asks sites that are in use. */
export function SiteIcon({ s }: { s: Service }) {
  const [src, setSrc] = useState(known.get(s.id));
  const wanted = s.custom || exists(s.appid);
  useEffect(() => {
    if (!wanted || known.has(s.id)) return setSrc(known.get(s.id));
    let here = true;
    api.icon(s.id).then((i) => i && `data:${TYPES[i.type]};base64,${i.data}`, () => null).then((found) => {
      known.set(s.id, found);
      if (here) setSrc(found);
    });
    return () => void (here = false);
  }, [s.id, wanted]);
  const box = { width: 24, height: 24, borderRadius: 6, flex: "none" };
  if (src) return <img src={src} alt="" style={{ ...box, objectFit: "contain" }} onError={() => { known.set(s.id, null); setSrc(null); }} />;
  let hash = 0;
  for (const ch of s.name) hash = (hash * 31 + ch.charCodeAt(0)) >>> 0;
  return (
    <span style={{ ...box, display: "inline-flex", alignItems: "center", justifyContent: "center", fontSize: 14, fontWeight: 700, color: "#fff", background: `hsl(${hash % 360} 55% 38%)` }}>
      {[...s.name][0]?.toUpperCase()}
    </span>
  );
}

export const WithIcon = ({ s }: { s: Service }) => (
  <span style={{ display: "inline-flex", alignItems: "center", gap: 10 }}><SiteIcon s={s} />{s.name}</span>
);
