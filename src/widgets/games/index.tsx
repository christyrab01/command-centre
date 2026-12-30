import { EyeOff, FolderSearch, Gamepad2, Play, RotateCw } from "lucide-react";
import { useCallback, useEffect, useState } from "react";
import { launch } from "../../app/commands";
import { bridge, type Game } from "../../core/bridge";
import { ago, bytes } from "../../core/format";
import { Tools } from "../../core/tools";
import { toast } from "../../core/ui";
import { define, type WidgetProps } from "../../core/widgets";
import { IconButton, useMenu } from "../../ui";
import "./games.css";

interface Options { sort: "recent" | "name" | "size"; hidden: string[] }

const covers = new Map<string, Promise<string | null>>();
function Cover({ game }: { game: Game }) {
  const [src, setSrc] = useState<string | null>(null);
  useEffect(() => {
    if (!covers.has(game.id)) covers.set(game.id, bridge.gameCover(game.id).catch(() => null));
    let here = true;
    covers.get(game.id)!.then((s) => here && setSrc(s));
    return () => { here = false; };
  }, [game.id]);
  return <span className="cover">{src ? <img src={src} alt="" draggable={false} /> : <b>{game.name}</b>}<i><Play size={26} fill="currentColor" /></i></span>;
}

const order: Record<Options["sort"], (a: Game, b: Game) => number> = {
  recent: (a, b) => (b.lastPlayed ?? 0) - (a.lastPlayed ?? 0),
  name: (a, b) => a.name.localeCompare(b.name),
  size: (a, b) => b.size - a.size,
};

function Games({ options, change }: WidgetProps<Options>) {
  const [games, setGames] = useState<Game[] | null>(null);
  const { open, menu } = useMenu();
  const read = useCallback(() => bridge.listGames().then(setGames, () => setGames([])), []);
  useEffect(() => { void read(); }, [read]);

  if (games === null) return <p className="empty">Looking for your games.</p>;
  const shown = games.filter((g) => !options.hidden.includes(g.id)).sort(order[options.sort] ?? order.recent);
  const hide = (g: Game) => {
    change({ hidden: [...options.hidden, g.id] });
    toast(`${g.name} hidden`, { action: { label: "Undo", run: () => change({ hidden: options.hidden }) } });
  };
  return (
    <>
      <Tools><IconButton label="Look for new games" onClick={() => void read().then(() => toast("Games list is up to date"))}><RotateCw size={16} /></IconButton></Tools>
      {shown.length ? (
        <ul className="games">
          {shown.map((g) => (
            <li key={g.id}>
              <button onClick={() => launch("link", g.link, g.name, true)} aria-label={`Play ${g.name}`} onContextMenu={(e) => open(e, [
                { label: "Play", icon: <Play size={16} />, run: () => launch("link", g.link, g.name, true) },
                { label: "Hide from this list", icon: <EyeOff size={16} />, run: () => hide(g) },
              ])}>
                <Cover game={g} />
                <span className="clip">{g.name}</span>
                <small className="soft clip">{options.sort === "size" && g.size ? bytes(g.size) : g.lastPlayed ? ago(g.lastPlayed) : g.launcher}</small>
              </button>
            </li>
          ))}
        </ul>
      ) : (
        <div className="empty">
          <p>{games.length ? "Every game is hidden. Bring them back in this widget's options." : "No Steam or Epic games found on this PC. Install one, then look again. Any other game can go in Shortcuts."}</p>
          <button className="btn" onClick={() => void read()}><FolderSearch size={17} />Look again</button>
        </div>
      )}
      {menu}
    </>
  );
}

const HiddenGames = ({ options, change }: WidgetProps<Options>) => options.hidden.length > 0 && (
  <div className="field line"><span>{options.hidden.length === 1 ? "1 hidden game" : `${options.hidden.length} hidden games`}</span><button className="btn" onClick={() => change({ hidden: [] })}>Show all</button></div>
);

export default define<Options>({
  type: "games",
  name: "Games",
  about: "Your installed Steam and Epic games, ready to play.",
  group: "Launch",
  icon: Gamepad2,
  size: { w: 10, h: 7, minW: 4, minH: 4 },
  options: { sort: "recent", hidden: [] },
  fields: [{ kind: "choice", key: "sort", label: "Order", choices: [["recent", "Last played"], ["name", "Name"], ["size", "Size on disk"]] }],
  Options: HiddenGames,
  Widget: Games,
});
