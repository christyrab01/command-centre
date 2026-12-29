import { EyeOff, SlidersHorizontal, TriangleAlert } from "lucide-react";
import { Component, memo, useCallback, useState, type ReactNode } from "react";
import { createPortal } from "react-dom";
import { definitionOf } from "../core/registry";
import { useConfig } from "../core/store";
import { toast, useUI } from "../core/ui";
import { ToolsContext } from "../core/tools";
import type { WidgetInstance } from "../core/widgets";
import { IconButton } from "../ui";
import { WidgetOptions } from "./WidgetOptions";

export const WidgetFrame = memo(function WidgetFrame({ board, widget, editing }: { board: string; widget: WidgetInstance; editing: boolean }) {
  const def = definitionOf(widget.type)!;
  const editWidget = useConfig((s) => s.editWidget);
  const choosing = useUI((s) => s.options === widget.id);
  const [tools, setTools] = useState<HTMLElement | null>(null);
  const change = useCallback((options: object) => editWidget(board, widget.id, { options: options as Record<string, unknown> }), [board, widget.id, editWidget]);
  const options = { ...def.options, ...widget.options };
  const name = widget.title || (typeof def.title === "function" ? def.title(options) : def.name);

  const hide = () => {
    editWidget(board, widget.id, { hidden: true });
    toast(`${name} hidden`, { action: { label: "Undo", run: () => editWidget(board, widget.id, { hidden: false }) } });
  };

  return (
    <section className={`widget w-${def.type}${def.bare ? " bare" : ""}`} aria-label={name}>
      {!def.bare && <header><h2 className="clip">{name}</h2><div className="tools" ref={setTools} /></header>}
      <div className="in" inert={editing}>
        <ToolsContext value={tools}>
          <Guard name={name}><def.Widget id={widget.id} options={options} change={change} /></Guard>
        </ToolsContext>
      </div>
      {editing && (
        <div className="handles">
          <IconButton label={`Customise ${name}`} onClick={() => useUI.setState({ options: widget.id })}><SlidersHorizontal size={16} /></IconButton>
          <IconButton label={`Hide ${name}`} onClick={hide}><EyeOff size={16} /></IconButton>
        </div>
      )}
      {choosing && createPortal(<WidgetOptions board={board} widget={widget} def={def} name={name} change={change} />, document.body)}
    </section>
  );
});

/** One broken widget must not take the board down with it. */
class Guard extends Component<{ name: string; children: ReactNode }, { failed: boolean }> {
  state = { failed: false };
  static getDerivedStateFromError() { return { failed: true }; }
  componentDidCatch(e: unknown) { console.error(this.props.name, e); }
  render() {
    if (!this.state.failed) return this.props.children;
    return (
      <div className="empty">
        <p><TriangleAlert size={16} /> {this.props.name} stopped working.</p>
        <button className="btn" onClick={() => this.setState({ failed: false })}>Start it again</button>
      </div>
    );
  }
}
