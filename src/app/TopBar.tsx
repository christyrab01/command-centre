import { ArrowDownToLine, Check, Gauge, LayoutDashboard, Maximize2, Minimize2, Minus, Plus, Search, Square, X } from "lucide-react";
import { useUpdates } from "../core/updates";
import { bridge } from "../core/bridge";
import { definitionOf } from "../core/registry";
import { useConfig } from "../core/store";
import { RATES } from "../core/store/migrate";
import { useUI } from "../core/ui";
import { IconButton, useMenu } from "../ui";
import { setEditing, toggleFullscreen } from "./commands";

export const rateName = (ms: number) => (ms < 1000 ? "Twice a second" : ms === 1000 ? "Every second" : `Every ${ms / 1000} seconds`);

/** How often the live figures change, where it can be seen to change. */
function Rate() {
  const { performance, patch } = useConfig();
  const live = useConfig((s) => s.boards.find((b) => b.id === s.active)?.widgets.some((w) => !w.hidden && definitionOf(w.type)?.needs));
  const { open, menu } = useMenu();
  if (!live) return null;
  const { interval } = performance;
  return (
    <>
      <button className="btn plain rate" title="How often readings update" onClick={(e) => open(e, RATES.map((ms) => ({
        label: rateName(ms), icon: <Check size={16} style={{ opacity: ms === interval ? 1 : 0 }} />, run: () => patch({ performance: { ...performance, interval: ms } }),
      })))}><Gauge size={17} strokeWidth={1.8} />{interval / 1000} s</button>
      {menu}
    </>
  );
}

export function TopBar({ title }: { title: string }) {
  const { editing, page } = useUI();
  const found = useUpdates((s) => s.found);
  const { fullscreen, maximised } = useUI((s) => s.window);
  return (
    <header className="top" data-tauri-drag-region>
      <div className="left">
        <h1 className="clip">{title}</h1>
        {bridge.kind === "preview" && <span className="sample clip">Preview with sample data</span>}
      </div>
      <button className="find" aria-label="Search apps, games and actions" title="Search (Ctrl K)" onClick={() => useUI.setState({ palette: true })}>
        <Search size={16} /><span className="clip">Search apps, games and actions</span><kbd>Ctrl K</kbd>
      </button>
      <div className="right">
        {found && !editing && (
          <button className="btn main new" aria-label="Update available" title={`Version ${found.version} is ready`} onClick={() => useUpdates.setState({ open: true })}>
            <ArrowDownToLine size={16} /><span>Update available</span>
          </button>
        )}
        {page === "board" && (editing ? (
          <>
            <button className="btn" onClick={() => useUI.setState((s) => ({ adding: !s.adding }))}><Plus size={17} />Add widget</button>
            <button className="btn main" onClick={() => setEditing(false)}><Check size={17} />Done</button>
          </>
        ) : (
          <>
          <Rate />
          <IconButton label="Edit layout (Ctrl E)" onClick={() => setEditing(true)}><LayoutDashboard size={18} strokeWidth={1.8} /></IconButton>
          </>
        ))}
        <IconButton label={fullscreen ? "Leave full screen (F11)" : "Full screen (F11)"} onClick={toggleFullscreen}>
          {fullscreen ? <Minimize2 size={17} strokeWidth={1.8} /> : <Maximize2 size={17} strokeWidth={1.8} />}
        </IconButton>
        <span className="gap" />
        <button className="caption" aria-label="Minimise" title="Minimise" onClick={bridge.minimise}><Minus size={16} strokeWidth={1.5} /></button>
        {!fullscreen && (
          <button className="caption" aria-label={maximised ? "Restore" : "Maximise"} title={maximised ? "Restore" : "Maximise"} onClick={bridge.toggleMaximise}>
            {maximised ? (
              <svg width="12" height="12" viewBox="0 0 12 12" fill="none" stroke="currentColor"><rect x=".5" y="2.5" width="8" height="8" rx="1.4" /><path d="M3 .9h6.2A1.9 1.9 0 0 1 11.1 2.8V9" /></svg>
            ) : <Square size={12} strokeWidth={1.7} />}
          </button>
        )}
        <button className="caption close" aria-label="Close" title="Close" onClick={bridge.close}><X size={17} strokeWidth={1.5} /></button>
      </div>
    </header>
  );
}
