import { ChartNoAxesCombined } from "lucide-react";
import { degrees, hertz, percent, speed, watts } from "../../core/format";
import { LIVE } from "../../core/live";
import { usePast, useSummary } from "../../core/past";
import { useReading } from "../../core/readings";
import type { Past } from "../../core/bridge";
import { useConfig } from "../../core/store";
import { Tools } from "../../core/tools";
import { define, type WidgetProps } from "../../core/widgets";
import { Segments } from "../../ui";
import { PastChart, type Line } from "../../ui/PastChart";
import "./history.css";

/** Each part keeps its colour in every graph. Checked for contrast and for
 *  the common kinds of colour blindness on this background. */
const CPU = "#2f8cff";
const GPU = "#5b9e1f";
const RAM = "#d6568f";
const GREY = "#b9c4cf";

interface View { name: string; lines: Line[]; format: (v: number) => string; scale?: [number, number]; floor?: number }
const VIEWS: Record<string, View> = {
  load: { name: "Load", format: percent, scale: [0, 100], lines: [{ key: "cpu", name: "Processor", color: CPU }, { key: "gpu", name: "Graphics", color: GPU }, { key: "memory", name: "Memory", color: RAM }] },
  temperature: { name: "Temperature", format: degrees, scale: [20, 100], lines: [{ key: "cpuTemp", name: "Processor", color: CPU }, { key: "gpuTemp", name: "Graphics", color: GPU }] },
  clock: { name: "Clock speed", format: hertz, floor: 2000, lines: [{ key: "cpuClock", name: "Processor", color: CPU }, { key: "gpuClock", name: "Graphics", color: GPU }] },
  power: { name: "Power", format: watts, floor: 50, lines: [{ key: "cpuPower", name: "Processor", color: CPU }, { key: "gpuPower", name: "Graphics", color: GPU }] },
  memory: { name: "Memory", format: percent, scale: [0, 100], lines: [{ key: "memory", name: "RAM", color: RAM }, { key: "vram", name: "Video memory", color: GPU }] },
  network: { name: "Network", format: speed, floor: 125_000, lines: [{ key: "down", name: "Down", color: CPU }, { key: "up", name: "Up", color: GREY }] },
  disk: { name: "Disk", format: speed, floor: 1e6, lines: [{ key: "read", name: "Read", color: CPU }, { key: "write", name: "Written", color: GREY }] },
};
const RANGES: [number, string][] = [[300, "5 min"], [3600, "1 hour"], [86_400, "24 hours"], [604_800, "7 days"]];

interface Options { view: string; range: number }

function History({ options, change }: WidgetProps<Options>) {
  const view = VIEWS[options.view] ?? VIEWS.load;
  const range = RANGES.some(([r]) => r === options.range) ? options.range : 300;
  const past = usePast(range, view.lines.map((l) => l.key));
  const every = useConfig((s) => s.monitor.every);
  // At the slowest settings readings come this far apart without a gap.
  const gap = Math.max((past?.step ?? 1) * 2.5, every * 2.5, 25);
  return (
    <div className="history">
      <Tools>
        <select className="input" aria-label="Show" value={options.view in VIEWS ? options.view : "load"} onChange={(e) => change({ view: e.target.value })}>
          {Object.entries(VIEWS).map(([k, v]) => <option key={k} value={k}>{v.name}</option>)}
        </select>
        <Segments label="Time" value={range} choices={RANGES} change={(r) => change({ range: r })} />
      </Tools>
      <table>
        <thead><tr><th aria-label="Part" /><th>Now</th><th>Average</th><th>Peak</th></tr></thead>
        <tbody>{view.lines.map((l) => <Row key={l.key} line={l} past={past} format={view.format} />)}</tbody>
      </table>
      <PastChart past={past} range={range} lines={view.lines} format={view.format} scale={view.scale} floor={view.floor} gap={gap} />
    </div>
  );
}

function Row({ line, past, format }: { line: Line; past: Past | null; format: (v: number) => string }) {
  const s = useSummary(past, line.key);
  const text = (v: number | null) => (v === null ? "" : format(v));
  // The live figure, since the newest point of a long graph covers ten minutes.
  const now = useReading((r) => text(LIVE[line.key](r)));
  return (
    <tr>
      <th scope="row"><i style={{ background: line.color }} />{line.name}</th>
      {s.average === null ? <td colSpan={3} className="soft">{past && "No reading"}</td> : <><td className="figure now">{now}</td><td className="figure">{text(s.average)}</td><td className="figure">{text(s.peak)}</td></>}
    </tr>
  );
}

export default define<Options>({
  type: "history",
  name: "History",
  title: (o) => `${(VIEWS[o.view] ?? VIEWS.load).name} history`,
  about: "Load, temperatures, clocks and more, from five minutes to a week.",
  group: "System",
  icon: ChartNoAxesCombined,
  size: { w: 12, h: 6, minW: 7, minH: 5 },
  options: { view: "load", range: 300 },
  Widget: History,
});
