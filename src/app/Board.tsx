import { Plus } from "lucide-react";
import { useLayoutEffect, useMemo, useRef, useState } from "react";
import GridLayout, { verticalCompactor, type Layout } from "react-grid-layout";
import { COLUMNS, GAP, resolve, rowHeight, sizeFor, type Slot } from "../core/layout";
import { definitionOf } from "../core/registry";
import { useConfig, type Board as BoardType } from "../core/store";
import { useUI } from "../core/ui";
import { WidgetFrame } from "./WidgetFrame";

const plain = (l: Layout): Slot[] => l.map(({ i, x, y, w, h }) => ({ i, x, y, w, h }));

export function Board({ board }: { board: BoardType }) {
  const editing = useUI((s) => s.editing);
  const { focused, visible } = useUI((s) => s.window);
  const saveLayout = useConfig((s) => s.saveLayout);
  const background = useConfig((s) => s.performance.background);
  const box = useRef<HTMLDivElement>(null);
  const [room, setRoom] = useState({ w: 0, h: 0, hero: 0 });

  useLayoutEffect(() => {
    const el = box.current!;
    const hero = el.querySelector<HTMLElement>(".home-hero");
    const measure = () => {
      const style = hero && getComputedStyle(hero);
      const margins = style ? parseFloat(style.marginTop) + parseFloat(style.marginBottom) : 0;
      setRoom({ w: el.clientWidth - 12, h: el.clientHeight, hero: hero ? hero.getBoundingClientRect().height + margins : 0 });
    };
    const o = new ResizeObserver(measure);
    o.observe(el);
    if (hero) o.observe(hero);
    measure();
    return () => o.disconnect();
  }, []);

  const size = sizeFor(room.w);
  const shown = useMemo(() => board.widgets.filter((w) => !w.hidden && definitionOf(w.type)), [board.widgets]);
  const liveWidgets = shown.filter((w) => (definitionOf(w.type)?.needs?.length ?? 0) > 0).length;
  const sampling = liveWidgets > 0 && visible && (focused || background !== "pause");
  const monitoring = liveWidgets === 0 ? "STANDBY" : sampling ? "SAMPLING" : "PAUSED";
  const layout = useMemo(
    () => resolve(board.layouts, size, shown.map((w) => ({ id: w.id, ...definitionOf(w.type)!.size }))).map((s) => {
      const { minW, minH } = definitionOf(shown.find((w) => w.id === s.i)!.type)!.size;
      return { ...s, minW: Math.min(minW, s.w), minH: Math.min(minH, s.h) };
    }),
    [board.layouts, shown, size],
  );
  // Only what the person moves is saved. A layout worked out for a small
  // window stays worked out until they change it themselves.
  const save = (l: Layout) => saveLayout(board.id, size, plain(l));

  return (
    <main ref={box} className={`board${editing ? " editing" : ""}`} aria-label={board.name}>
      {board.id === "home" && (
        <section className="home-hero" aria-label="Command Centre overview">
          <div className="home-hero-copy">
            <p className="home-hero-kicker"><span />PERSONAL SYSTEMS CONSOLE</p>
            <h2>Everything in sync.</h2>
            <p className="home-hero-description">Your PC and day, in one focused command centre.</p>
            <div className="home-hero-tags" aria-hidden="true">
              <span>PERFORMANCE</span>
              <span>DAILY OPERATIONS</span>
            </div>
          </div>
          <div className="home-hero-art" aria-hidden="true">
            <span className="home-hero-coordinate">CC / CORE</span>
            <div className="home-hero-orbit">
              <i className="orbit orbit-one" />
              <i className="orbit orbit-two" />
              <i className="orbit orbit-three" />
              <i className="orbit-core" />
              <i className="orbit-sweep" />
            </div>
            <span className="home-hero-caption">VISUAL INTERFACE</span>
          </div>
          <div className="home-status" aria-label="System status">
            <div className="home-status-head">
              <span>CONSOLE STATUS</span>
              <strong className={`home-status-state ${monitoring.toLowerCase()}`}><i />{monitoring}</strong>
            </div>
            <div className="home-status-grid">
              <div><span>ACTIVE BOARD</span><strong>{board.name}</strong></div>
              <div><span>VISIBLE WIDGETS</span><strong>{String(shown.length).padStart(2, "0")}</strong></div>
              <div><span>LIVE WIDGETS</span><strong>{String(liveWidgets).padStart(2, "0")}</strong></div>
            </div>
            <div className="home-status-foot">
              <span>WINDOW SESSION</span>
              <strong>{visible ? focused ? "IN FOCUS" : "BACKGROUND" : "HIDDEN"}</strong>
            </div>
          </div>
        </section>
      )}
      {room.w > 0 && (shown.length ? (
        <div className="grid">
          <GridLayout
            width={room.w} layout={layout} compactor={verticalCompactor}
            gridConfig={{ cols: COLUMNS[size], rowHeight: rowHeight(room.h - room.hero, size, board.id === "home" ? 36 : 50), margin: [GAP, GAP], containerPadding: [GAP - 6, 2] }}
            dragConfig={{ enabled: editing, cancel: ".handles", threshold: 4 }}
            resizeConfig={{ enabled: editing, handles: ["se"] }}
            onDragStop={save} onResizeStop={save}
          >
            {shown.map((w) => <div key={w.id}><WidgetFrame board={board.id} widget={w} editing={editing} /></div>)}
          </GridLayout>
        </div>
      ) : (
        <div className="nothing">
          <p>This board is empty. Add the first widget to it.</p>
          <button className="btn main" onClick={() => useUI.setState({ editing: true, adding: true })}><Plus size={17} />Add widget</button>
        </div>
      ))}
    </main>
  );
}
