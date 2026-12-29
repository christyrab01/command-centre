import { ArrowDown, ArrowUp, PanelLeftClose, PanelLeftOpen, Pencil, Plus, RotateCcw, Settings, Trash2 } from "lucide-react";
import { useState } from "react";
import { useConfig, type Board } from "../core/store";
import { ask, toast, useUI } from "../core/ui";
import { Dialog, useMenu } from "../ui";
import { go, openSettings, toggleSidebar } from "./commands";
import { BOARD_ICONS, boardIcon } from "./icons";

export function Sidebar() {
  const { boards, active, sidebar, addBoard, removeBoard, moveBoard, resetBoard } = useConfig();
  const page = useUI((s) => s.page);
  const { open, menu } = useMenu();
  const [renaming, setRenaming] = useState<Board | null>(null);
  const slim = sidebar.collapsed;

  const items = (b: Board, i: number) => [
    { label: "Rename and change icon", icon: <Pencil size={16} />, run: () => setRenaming(b) },
    { label: "Move up", icon: <ArrowUp size={16} />, off: i === 0, run: () => moveBoard(b.id, -1) },
    { label: "Move down", icon: <ArrowDown size={16} />, off: i === boards.length - 1, run: () => moveBoard(b.id, 1) },
    {
      label: "Reset this board", icon: <RotateCcw size={16} />, line: true, run: () => {
        const before = b;
        resetBoard(b.id);
        toast(`${b.name} is back to how it started`, { action: { label: "Undo", run: () => useConfig.getState().editBoard(b.id, () => before) } });
      },
    },
    {
      label: "Delete board", icon: <Trash2 size={16} />, risk: true, off: boards.length < 2,
      run: () => ask({ title: `Delete ${b.name}?`, body: "Its widgets and their notes go with it. Your tasks stay.", yes: "Delete board", run: () => removeBoard(b.id) }),
    },
  ];

  return (
    <aside className="side">
      <div className="brand" data-tauri-drag-region>
        <svg width="30" height="30" viewBox="0 0 30 30" aria-hidden="true">
          <path d="M3 17h5.5l2.6-7.2 4 12.4 2.8-7.6 1.5 2.4H27" fill="none" stroke="var(--accent)" strokeWidth="2.6" strokeLinecap="round" strokeLinejoin="round" />
        </svg>
        <span>Command Centre</span>
      </div>
      <nav aria-label="Boards">
        {boards.map((b, i) => {
          const Icon = boardIcon(b.icon);
          return (
            <button
              key={b.id} className="go" title={slim ? b.name : undefined} aria-label={b.name}
              aria-current={page === "board" && b.id === active ? "page" : undefined}
              onClick={() => go(b.id)} onContextMenu={(e) => open(e, items(b, i))}
              onKeyDown={(e) => { if (e.key === "F2") setRenaming(b); }}
            >
              <Icon size={20} strokeWidth={1.8} /><span>{b.name}</span>
            </button>
          );
        })}
        <button className="go" title="New board" aria-label="New board" onClick={() => { addBoard("New board"); useUI.setState({ page: "board", editing: true, adding: true }); }}>
          <Plus size={20} strokeWidth={1.8} /><span>New board</span>
        </button>
      </nav>
      <div className="foot">
        <button className="go" title={slim ? "Settings" : undefined} aria-label="Settings" aria-current={page === "settings" ? "page" : undefined} onClick={openSettings}>
          <Settings size={20} strokeWidth={1.8} /><span>Settings</span>
        </button>
        <button className="go" aria-label={slim ? "Expand sidebar" : "Collapse sidebar"} title={slim ? "Expand sidebar" : undefined} aria-expanded={!slim} onClick={toggleSidebar}>
          {slim ? <PanelLeftOpen size={20} strokeWidth={1.8} /> : <PanelLeftClose size={20} strokeWidth={1.8} />}<span>Collapse</span>
        </button>
      </div>
      {menu}
      {renaming && <RenameBoard board={renaming} close={() => setRenaming(null)} />}
    </aside>
  );
}

function RenameBoard({ board, close }: { board: Board; close: () => void }) {
  const [name, setName] = useState(board.name);
  const [icon, setIcon] = useState(board.icon);
  const save = () => {
    useConfig.getState().editBoard(board.id, (b) => ({ ...b, name: name.trim() || b.name, icon }));
    close();
  };
  return (
    <Dialog title="Rename board" close={close} footer={<button className="btn main" onClick={save}>Save</button>}>
      <form className="fields" onSubmit={(e) => { e.preventDefault(); save(); }}>
        <label className="field"><span>Name</span><input className="input" data-first value={name} maxLength={28} onChange={(e) => setName(e.target.value)} /></label>
        <div className="field">
          <span>Icon</span>
          <div className="chips">
            {Object.entries(BOARD_ICONS).map(([key, Icon]) => (
              <button key={key} type="button" className="icon-btn" aria-label={key} aria-pressed={key === icon} onClick={() => setIcon(key)}><Icon size={19} /></button>
            ))}
          </div>
        </div>
      </form>
    </Dialog>
  );
}
