import { useConfig } from "../core/store";
import { useUI } from "../core/ui";
import type { WidgetDefinition, WidgetInstance } from "../core/widgets";
import { Dialog, Switch } from "../ui";

export function WidgetOptions({ board, widget, def, name, change }: {
  board: string; widget: WidgetInstance; def: WidgetDefinition; name: string; change: (o: object) => void;
}) {
  const editWidget = useConfig((s) => s.editWidget);
  const close = () => useUI.setState({ options: null });
  const options = { ...def.options, ...widget.options };
  return (
    <Dialog title={`Customise ${name}`} close={close} footer={<button className="btn main" onClick={close}>Done</button>}>
      <div className="fields">
        {!def.bare && (
          <label className="field"><span>Title</span>
            <input className="input" value={widget.title ?? ""} placeholder={name} maxLength={40} onChange={(e) => editWidget(board, widget.id, { title: e.target.value })} />
          </label>
        )}
        {def.fields?.map((f) => {
          const value = options[f.key];
          if (f.kind === "switch") {
            return <div key={f.key} className="field line"><span>{f.label}</span><Switch label={f.label} on={Boolean(value)} change={(on) => change({ [f.key]: on })} /></div>;
          }
          if (f.kind === "choice") {
            return (
              <label key={f.key} className="field"><span>{f.label}</span>
                <select className="input" value={String(value)} onChange={(e) => change({ [f.key]: e.target.value })}>
                  {f.choices.map(([v, label]) => <option key={v} value={v}>{label}</option>)}
                </select>
              </label>
            );
          }
          return (
            <label key={f.key} className="field"><span>{f.label}</span>
              <input className="input" value={String(value ?? "")} placeholder={f.placeholder} onChange={(e) => change({ [f.key]: e.target.value })} />
            </label>
          );
        })}
        {def.Options && <def.Options id={widget.id} options={options} change={change} />}
      </div>
    </Dialog>
  );
}
