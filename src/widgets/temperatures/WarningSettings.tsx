import { useState } from "react";
import { bridge, type Monitor, type Part } from "../../core/bridge";
import { degrees } from "../../core/format";
import { useReading } from "../../core/readings";
import { useConfig } from "../../core/store";
import { problem, toast } from "../../core/ui";
import { Segments, Switch } from "../../ui";
import "./temperatures.css";

const PARTS: [Part, string, string][] = [
  ["cpu", "Processor", "Automatic is the maximum its maker gives, or 90°C if that isn't known."],
  ["gpu", "Graphics card", "Automatic is just below the point where the card slows itself down."],
  ["drive", "Drives", "Automatic is the drive's own warning temperature, or 70°C."],
];

/** Changes the monitor settings. App.tsx passes them on to the native side. */
export function useMonitor() {
  const monitor = useConfig((s) => s.monitor);
  const patch = useConfig((s) => s.patch);
  return { monitor, change: (p: Partial<Monitor>) => patch({ monitor: { ...monitor, ...p } }) };
}

export function WarningSettings() {
  const { monitor, change } = useMonitor();
  const w = monitor.warnings;
  const set = (p: Partial<Monitor["warnings"]>) => change({ warnings: { ...w, ...p } });
  return (
    <div>
      {PARTS.map(([part, name, help]) => <PartRule key={part} part={part} name={name} help={help} rule={w[part]} change={(r) => set({ [part]: { ...w[part], ...r } })} />)}
      <div className="warn-more">
        <div className="field line"><span>How long it must stay hot</span><Segments label="How long it must stay hot" value={w.seconds} choices={[[5, "5 s"], [10, "10 s"], [30, "30 s"], [60, "1 min"]]} change={(seconds) => set({ seconds })} /></div>
        <div className="field line"><span>Show a Windows notification</span><Switch label="Show a Windows notification" on={w.notify} change={(notify) => set({ notify })} /></div>
        <div className="field line"><span>See what one looks like</span><button className="btn" onClick={() => bridge.notify("Graphics card is at 91°C", "This is a test from Command Centre.").then(() => bridge.kind === "desktop" && toast("Test sent. If nothing appeared, check notifications in Windows settings."), problem)}>Send a test</button></div>
      </div>
    </div>
  );
}

function PartRule({ part, name, help, rule, change }: { part: Part; name: string; help: string; rule: { on: boolean; limit: number }; change: (r: { on?: boolean; limit?: number }) => void }) {
  const now = useReading((r) => r.limits[part]);
  const [typed, setTyped] = useState<string | null>(null);
  const auto = rule.limit === 0;
  const save = () => {
    const v = Math.round(Number(typed));
    if (typed && v >= 40 && v <= 115) change({ limit: v });
    setTyped(null);
  };
  return (
    <div className="warn-part">
      <div>{name}<p className="soft">{help}</p></div>
      <div className="limit">
        {auto ? <span className="soft">{now ? degrees(now) : ""}</span> : (
          <label><input className="input" type="number" min={40} max={115} aria-label={`${name} limit in degrees Celsius`} value={typed ?? rule.limit} onChange={(e) => setTyped(e.target.value)} onBlur={save} onKeyDown={(e) => e.key === "Enter" && save()} /> °C</label>
        )}
        <button className="btn" onClick={() => change({ limit: auto ? Math.round(now || 85) : 0 })}>{auto ? "Change" : "Automatic"}</button>
      </div>
      <Switch label={`Warn about ${name.toLowerCase()}`} on={rule.on} change={(on) => change({ on })} />
    </div>
  );
}
