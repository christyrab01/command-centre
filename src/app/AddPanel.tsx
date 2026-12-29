import { Eye, Trash2, X } from "lucide-react";
import { definitionOf, WIDGETS } from "../core/registry";
import { useConfig, type Board } from "../core/store";
import { ask, toast, useUI } from "../core/ui";
import { IconButton } from "../ui";

const GROUPS = ["Everyday", "Plan", "Launch", "System"] as const;

export default function AddPanel({ board }: { board: Board }) {
  const { addWidget, editWidget, removeWidget } = useConfig();
  const close = () => useUI.setState({ adding: false });
  const hidden = board.widgets.filter((w) => w.hidden && definitionOf(w.type));
  const add = (type: string, name: string) => {
    const id = addWidget(board.id, type);
    toast(`${name} added`, { action: { label: "Undo", run: () => removeWidget(board.id, id) } });
    // It lands in the first gap, which may be off screen.
    setTimeout(() => document.querySelector(".board .react-grid-item:last-of-type")?.scrollIntoView({ block: "nearest", behavior: "smooth" }), 250);
  };
  return (
    <aside className="drawer" aria-label="Add widget">
      <header><h2>Add widget</h2><IconButton label="Close" onClick={close}><X size={18} /></IconButton></header>
      <div>
        {hidden.length > 0 && <h3>Hidden on this board</h3>}
        {hidden.map((w) => {
          const d = definitionOf(w.type)!;
          const name = w.title || (typeof d.title === "function" ? d.title({ ...d.options, ...w.options }) : d.name);
          return (
            <div className="offer" key={w.id}>
              <d.icon strokeWidth={1.7} />
              <b>{name}</b>
              <span className="do">
                <IconButton label={`Show ${name}`} onClick={() => editWidget(board.id, w.id, { hidden: false })}><Eye size={18} /></IconButton>
                <IconButton label={`Delete ${name}`} onClick={() => ask({ title: `Delete ${name}?`, body: "Its options go with it. To keep them, leave it hidden.", yes: "Delete widget", run: () => removeWidget(board.id, w.id) })}><Trash2 size={17} /></IconButton>
              </span>
            </div>
          );
        })}
        {GROUPS.map((g) => (
          <div key={g}>
            <h3>{g}</h3>
            {WIDGETS.filter((d) => d.group === g).map((d) => (
              <button className="offer" key={d.type} onClick={() => add(d.type, d.name)}>
                <d.icon strokeWidth={1.7} /><span><b>{d.name}</b><small>{d.about}</small></span>
              </button>
            ))}
          </div>
        ))}
      </div>
    </aside>
  );
}
