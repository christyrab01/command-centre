import { AppWindow, Gamepad2, Maximize2, Power, Settings, SlidersHorizontal, type LucideIcon } from "lucide-react";
import { useEffect, useMemo, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { bridge, type Game, type InstalledApp, type PowerAction } from "../core/bridge";
import { useConfig } from "../core/store";
import { useUI } from "../core/ui";
import { useIcon } from "../ui/AppIcon";
import { go, launch, openSettings, power, setEditing, toggleFullscreen, toggleSidebar } from "./commands";
import { boardIcon } from "./icons";

interface Hit { key: string; name: string; hint: string; icon: LucideIcon; app?: string; run: () => void }

const ACTIONS: [string, LucideIcon, () => void][] = [
  ["Edit layout", SlidersHorizontal, () => setEditing(true)],
  ["Toggle full screen", Maximize2, () => void toggleFullscreen()],
  ["Collapse or expand sidebar", SlidersHorizontal, toggleSidebar],
  ["Settings", Settings, openSettings],
];
const POWER: [string, PowerAction][] = [
  ["Lock", "lock"], ["Sleep", "sleep"], ["Restart", "restart"], ["Shut down", "shut-down"], ["Sign out", "sign-out"],
  ["Task Manager", "task-manager"], ["Take a screenshot", "screenshot"],
];

/** Start of the name beats start of a word, which beats anywhere. */
function score(name: string, q: string): number {
  const n = name.toLowerCase();
  if (n.startsWith(q)) return 3;
  if (n.split(/[\s\-_.]+/).some((w) => w.startsWith(q))) return 2;
  return n.includes(q) ? 1 : 0;
}

export default function Palette() {
  const boards = useConfig((s) => s.boards);
  const [query, setQuery] = useState("");
  const [at, setAt] = useState(0);
  const [apps, setApps] = useState<InstalledApp[]>([]);
  const [games, setGames] = useState<Game[]>([]);
  const listRef = useRef<HTMLUListElement>(null);
  const close = () => useUI.setState({ palette: false });

  useEffect(() => {
    bridge.listApps().then(setApps, () => {});
    bridge.listGames().then(setGames, () => {});
  }, []);

  const everything = useMemo<Hit[]>(() => [
    ...boards.map((b) => ({ key: `b${b.id}`, name: b.name, hint: "Board", icon: boardIcon(b.icon), run: () => go(b.id) })),
    ...games.map((g) => ({ key: g.id, name: g.name, hint: "Game", icon: Gamepad2, run: () => launch("link", g.link, g.name, true) })),
    ...apps.map((a) => ({ key: a.id, name: a.name, hint: "App", icon: AppWindow, app: a.id, run: () => launch("app", a.id, a.name) })),
    ...ACTIONS.map(([name, icon, run]) => ({ key: name, name, hint: "Action", icon, run })),
    ...POWER.map(([name, action]) => ({ key: name, name, hint: "Windows", icon: Power, run: () => power(action) })),
  ], [boards, games, apps]);

  const hits = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return everything.filter((h) => h.hint === "Board" || h.hint === "Action").slice(0, 10);
    return everything.map((h) => [score(h.name, q), h] as const).filter(([s]) => s).sort((a, b) => b[0] - a[0]).slice(0, 10).map(([, h]) => h);
  }, [everything, query]);

  useEffect(() => { listRef.current?.children[at]?.scrollIntoView({ block: "nearest" }); }, [at]);
  const run = (h?: Hit) => { if (h) { close(); h.run(); } };

  return createPortal(
    <div className="veil" onPointerDown={(e) => e.target === e.currentTarget && close()}>
      <div className="palette" role="dialog" aria-modal="true" aria-label="Search">
        <input
          autoFocus value={query} placeholder="Search apps, games and actions" role="combobox" aria-expanded="true" aria-controls="hits" aria-activedescendant={hits[at] && `hit-${at}`}
          onChange={(e) => { setQuery(e.target.value); setAt(0); }}
          onBlur={(e) => e.target.focus()}
          onKeyDown={(e) => {
            if (e.key === "Escape") { e.stopPropagation(); close(); }
            if (e.key === "Enter") run(hits[at]);
            if (e.key === "ArrowDown" || e.key === "ArrowUp") {
              e.preventDefault();
              if (hits.length) setAt((at + (e.key === "ArrowDown" ? 1 : -1) + hits.length) % hits.length);
            }
          }}
        />
        {hits.length ? (
          <ul id="hits" role="listbox" ref={listRef}>
            {hits.map((h, i) => (
              <li key={h.key} id={`hit-${i}`} role="option" aria-selected={i === at} onPointerMove={() => i !== at && setAt(i)} onClick={() => run(h)}>
                <HitIcon hit={h} /><span className="clip">{h.name}</span><small>{h.hint}</small>
              </li>
            ))}
          </ul>
        ) : <p>Nothing called “{query}”. Try fewer letters.</p>}
      </div>
    </div>,
    document.body,
  );
}

function HitIcon({ hit }: { hit: Hit }) {
  const src = useIcon("app", hit.app ?? null);
  return src ? <img src={src} alt="" /> : <hit.icon strokeWidth={1.7} />;
}
