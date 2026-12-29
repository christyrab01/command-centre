import { Folder, Globe } from "lucide-react";
import { useEffect, useState } from "react";
import { bridge, type Kind } from "../core/bridge";

const known = new Map<string, Promise<string | null>>();

/** The icon Windows shows for this, or null while loading or if there is none. */
export function useIcon(kind: Kind, target: string | null) {
  const [src, setSrc] = useState<string | null>(null);
  useEffect(() => {
    setSrc(null);
    if (!target || kind === "link") return;
    const key = `${kind}:${target}`;
    if (!known.has(key)) known.set(key, bridge.icon(kind, target).catch(() => null));
    let here = true;
    known.get(key)!.then((s) => here && setSrc(s));
    return () => { here = false; };
  }, [kind, target]);
  return src;
}

export function AppIcon({ kind, target, name }: { kind: Kind; target: string; name: string }) {
  const src = useIcon(kind, target);
  if (src) return <img className="app-icon" src={src} alt="" draggable={false} />;
  return (
    <span className="app-icon letter" aria-hidden="true">
      {kind === "link" ? <Globe strokeWidth={1.6} /> : kind === "file" && !/\.\w{2,4}$/.test(target) ? <Folder strokeWidth={1.6} /> : (name.match(/[\p{L}\d]/u)?.[0] ?? "?").toUpperCase()}
    </span>
  );
}
