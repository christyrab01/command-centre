import { ArrowLeft, ArrowRight, AppWindow, Pencil, Plus, RotateCw, Trash2 } from "lucide-react";
import { useEffect, useMemo, useState } from "react";
import { launch } from "../../app/commands";
import { bridge, type InstalledApp, type Kind } from "../../core/bridge";
import { Tools } from "../../core/tools";
import { problem, toast } from "../../core/ui";
import { define, type WidgetProps } from "../../core/widgets";
import { Dialog, IconButton, Segments, useMenu } from "../../ui";
import { AppIcon } from "../../ui/AppIcon";
import "./launcher.css";

interface Shortcut { kind: Kind; target: string; name: string }
interface Options { items: Shortcut[] | null; size: "large" | "small" }

/** Shown until the person makes the bar their own: the ones they have. */
const LIKELY = ["File Explorer", "Google Chrome", "Microsoft Edge", "Firefox", "Claude", "Outlook", "Steam", "Discord", "Spotify", "Godot Engine", "Visual Studio Code", "Settings"];
const suggest = (apps: InstalledApp[]): Shortcut[] =>
  LIKELY.flatMap((name) => apps.find((a) => a.name.toLowerCase() === name.toLowerCase()) ?? []).slice(0, 10).map((a) => ({ kind: "app", target: a.id, name: a.name }));

function Launcher({ options, change }: WidgetProps<Options>) {
  const [suggested, setSuggested] = useState<Shortcut[]>([]);
  const [adding, setAdding] = useState(false);
  const [renaming, setRenaming] = useState<number | null>(null);
  const [drag, setDrag] = useState<number | null>(null);
  const { open, menu } = useMenu();
  const fresh = options.items === null;
  useEffect(() => { if (fresh) bridge.listApps().then((a) => setSuggested(suggest(a)), () => {}); }, [fresh]);

  const items = options.items ?? suggested;
  const save = (next: Shortcut[]) => change({ items: next });
  const move = (from: number, to: number) => {
    if (to < 0 || to >= items.length || from === to) return;
    const next = [...items];
    next.splice(to, 0, ...next.splice(from, 1));
    save(next);
  };
  const remove = (i: number) => {
    const before = items;
    save(items.filter((_, n) => n !== i));
    toast(`${items[i].name} removed`, { action: { label: "Undo", run: () => save(before) } });
  };

  return (
    <>
      <Tools><IconButton label="Add a shortcut" onClick={() => setAdding(true)}><Plus size={18} /></IconButton></Tools>
      {items.length ? (
        <ul className={`launcher ${options.size}`}>
          {items.map((s, i) => (
            <li
              key={`${s.kind}${s.target}`} draggable className={drag === i ? "moving" : ""}
              onDragStart={(e) => { setDrag(i); e.dataTransfer.effectAllowed = "move"; }}
              onDragEnd={() => setDrag(null)}
              onDragOver={(e) => { if (drag !== null) e.preventDefault(); }}
              onDragEnter={() => { if (drag !== null && drag !== i) { move(drag, i); setDrag(i); } }}
            >
              <button
                onClick={() => launch(s.kind, s.target, s.name)} title={s.kind === "app" ? s.name : s.target}
                onContextMenu={(e) => open(e, [
                  { label: "Rename", icon: <Pencil size={16} />, run: () => setRenaming(i) },
                  { label: "Move left", icon: <ArrowLeft size={16} />, off: i === 0, run: () => move(i, i - 1) },
                  { label: "Move right", icon: <ArrowRight size={16} />, off: i === items.length - 1, run: () => move(i, i + 1) },
                  { label: "Remove", icon: <Trash2 size={16} />, risk: true, line: true, run: () => remove(i) },
                ])}
              >
                <AppIcon {...s} /><span>{s.name}</span>
              </button>
            </li>
          ))}
        </ul>
      ) : (
        <div className="empty"><p>Put the apps, folders and websites you open most here.</p><button className="btn" onClick={() => setAdding(true)}><Plus size={17} />Add a shortcut</button></div>
      )}
      {menu}
      {adding && <AddShortcut close={() => setAdding(false)} has={(t) => items.some((s) => s.target === t)} add={(s) => { save([...items, s]); toast(`${s.name} added`); }} />}
      {renaming !== null && items[renaming] && (
        <Rename name={items[renaming].name} close={() => setRenaming(null)} save={(name) => save(items.map((s, n) => (n === renaming ? { ...s, name } : s)))} />
      )}
    </>
  );
}

function Rename({ name, close, save }: { name: string; close: () => void; save: (name: string) => void }) {
  const [value, setValue] = useState(name);
  const done = () => { if (value.trim()) save(value.trim()); close(); };
  return (
    <Dialog title="Rename shortcut" close={close} footer={<button className="btn main" onClick={done}>Save</button>}>
      <form onSubmit={(e) => { e.preventDefault(); done(); }}><input className="input" aria-label="Name" data-first value={value} maxLength={40} onChange={(e) => setValue(e.target.value)} /></form>
    </Dialog>
  );
}

/** "example.com/page" becomes a full address; anything unusable becomes null. */
export function webAddress(typed: string): string | null {
  const t = typed.trim();
  try {
    const u = new URL(/^[a-z][a-z\d+.-]*:/i.test(t) && !/^[\w.-]+:\d/.test(t) ? t : `https://${t}`);
    return /^https?:$/.test(u.protocol) && (u.hostname.includes(".") || u.hostname === "localhost") ? u.href : null;
  } catch {
    return null;
  }
}

function AddShortcut({ close, add, has }: { close: () => void; add: (s: Shortcut) => void; has: (target: string) => boolean }) {
  const [tab, setTab] = useState<Kind>("app");
  const [apps, setApps] = useState<InstalledApp[] | null>(null);
  const [failed, setFailed] = useState("");
  const [query, setQuery] = useState("");
  const [address, setAddress] = useState("");
  const [name, setName] = useState("");
  const [wrong, setWrong] = useState(false);

  const read = (refresh: boolean) => {
    setApps(null);
    setFailed("");
    bridge.listApps(refresh).then(setApps, (e) => { setApps([]); setFailed(String(e)); });
  };
  useEffect(() => read(false), []);
  const found = useMemo(() => (apps ?? []).filter((a) => a.name.toLowerCase().includes(query.trim().toLowerCase())), [apps, query]);

  const pick = (folder: boolean) => bridge.pickFile(folder).then((path) => {
    if (!path) return;
    const last = path.split(/[\\/]/).filter(Boolean).at(-1) ?? path;
    add({ kind: "file", target: path, name: folder ? last : last.replace(/\.[^.]+$/, "") });
    close();
  }, problem);
  const site = () => {
    const link = webAddress(address);
    if (!link) return setWrong(true);
    add({ kind: "link", target: link, name: name.trim() || new URL(link).hostname.replace(/^www\./, "") });
    close();
  };

  return (
    <Dialog title="Add a shortcut" close={close}>
      <div className="add-shortcut">
        <Segments label="Kind" value={tab} choices={[["app", "App"], ["file", "File or folder"], ["link", "Website"]]} change={setTab} />
        {tab === "app" && (
          <>
            <div className="find-app">
              <input className="input" data-first autoFocus placeholder="Search your apps" aria-label="Search your apps" value={query} onChange={(e) => setQuery(e.target.value)} />
              <IconButton label="Look for new apps" onClick={() => read(true)}><RotateCw size={17} /></IconButton>
            </div>
            {apps === null ? <p className="soft">Reading your apps.</p> : failed ? <p className="soft">{failed}</p> : found.length ? (
              <ul>
                {found.map((a) => (
                  <li key={a.id}><button disabled={has(a.id)} onClick={() => add({ kind: "app", target: a.id, name: a.name })}>
                    <AppIcon kind="app" target={a.id} name={a.name} /><span className="clip">{a.name}</span>{has(a.id) && <small className="soft">Added</small>}
                  </button></li>
                ))}
              </ul>
            ) : <p className="soft">No app by that name.</p>}
          </>
        )}
        {tab === "file" && <div className="choose"><button className="btn" onClick={() => pick(false)}>Choose a file</button><button className="btn" onClick={() => pick(true)}>Choose a folder</button></div>}
        {tab === "link" && (
          <form className="fields" onSubmit={(e) => { e.preventDefault(); site(); }}>
            <label className="field"><span>Address</span><input className="input" autoFocus placeholder="example.com" value={address} aria-invalid={wrong} onChange={(e) => { setAddress(e.target.value); setWrong(false); }} /></label>
            {wrong && <p style={{ color: "var(--bad)" }}>Enter a web address, such as example.com.</p>}
            <label className="field"><span>Name (optional)</span><input className="input" value={name} maxLength={40} onChange={(e) => setName(e.target.value)} /></label>
            <button className="btn main">Add website</button>
          </form>
        )}
      </div>
    </Dialog>
  );
}

export default define<Options>({
  type: "launcher",
  name: "Shortcuts",
  about: "Open apps, folders and websites. Drag to rearrange, right-click for more.",
  group: "Launch",
  icon: AppWindow,
  size: { w: 10, h: 4, minW: 3, minH: 2 },
  options: { items: null, size: "large" },
  fields: [{ kind: "choice", key: "size", label: "Icons", choices: [["large", "Large"], ["small", "Small, with the name beside them"]] }],
  Widget: Launcher,
});
