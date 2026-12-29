import { ChartSpline } from "lucide-react";
import type { Reading } from "../../core/bridge";
import { bytes, degrees, hertz, percent, speed } from "../../core/format";
import { useReading, type Series } from "../../core/readings";
import { define, type WidgetProps } from "../../core/widgets";
import { Trace } from "../../ui/Trace";
import "./graph.css";

type Metric = "cpu" | "gpu" | "memory" | "network" | "disk";
interface Options { metric: Metric }
interface Plot {
  name: string;
  series: Series[];
  max?: number;
  floor?: number;
  format: (n: number) => string;
  main: (r: Reading) => string;
  sub: (r: Reading) => string;
  /** For two lines: what each is and its value now. */
  keys?: [string, (r: Reading) => string][];
}

const PLOTS: Record<Metric, Plot> = {
  cpu: { name: "Processor", series: ["cpu"], max: 100, format: percent, main: (r) => percent(r.cpu), sub: (r) => [r.cpuTemp && degrees(r.cpuTemp), r.cpuClock && hertz(r.cpuClock), `busiest thread ${percent(Math.max(0, ...r.cores))}`].filter(Boolean).join(", ") },
  gpu: {
    name: "Graphics card", series: ["gpu"], max: 100, format: percent,
    main: (r) => (r.gpu?.usage == null ? "Not available" : percent(r.gpu.usage)),
    sub: (r) => [
      r.gpu?.temperature ? degrees(r.gpu.temperature) : "",
      r.gpu?.memUsed != null && r.gpu.memTotal ? `${bytes(r.gpu.memUsed)} of ${bytes(r.gpu.memTotal)} video memory` : "",
    ].filter(Boolean).join(", "),
  },
  memory: { name: "Memory", series: ["memory"], max: 100, format: percent, main: (r) => bytes(r.memUsed), sub: (r) => `of ${bytes(r.memTotal)}` },
  network: { name: "Network", series: ["down", "up"], floor: 125_000, format: speed, main: (r) => speed(r.netDown), sub: (r) => r.netName ?? "Not connected", keys: [["Down", (r) => speed(r.netDown)], ["Up", (r) => speed(r.netUp)]] },
  disk: { name: "Disk", series: ["read", "write"], floor: 1e6, format: speed, main: (r) => speed(r.diskRead), sub: () => "All drives", keys: [["Read", (r) => speed(r.diskRead)], ["Written", (r) => speed(r.diskWrite)]] },
};

const Live = ({ pick }: { pick: (r: Reading) => string }) => <>{useReading(pick) ?? ""}</>;

function Graph({ options }: WidgetProps<Options>) {
  const p = PLOTS[options.metric] ?? PLOTS.cpu;
  return (
    <div className="graph" key={options.metric}>
      <div className="head">
        {p.keys ? p.keys.map(([name, pick], i) => (
          <p key={name} className="key"><i className={i ? "second" : ""} /><span className="soft">{name}</span> <strong className="figure"><Live pick={pick} /></strong></p>
        )) : <strong className="figure"><Live pick={p.main} /></strong>}
        <span className="soft clip sub"><Live pick={p.sub} /></span>
      </div>
      <Trace grid series={p.series} max={p.max} floor={p.floor} format={p.format} names={p.keys?.map((k) => k[0])} />
    </div>
  );
}

export default define<Options>({
  type: "graph",
  name: "Graph",
  title: (o) => PLOTS[o.metric]?.name ?? "Graph",
  about: "One reading in detail: processor, graphics, memory, network or disk.",
  group: "System",
  icon: ChartSpline,
  size: { w: 8, h: 4, minW: 4, minH: 3 },
  options: { metric: "cpu" },
  fields: [{ kind: "choice", key: "metric", label: "Reading", choices: Object.entries(PLOTS).map(([k, p]) => [k, p.name]) }],
  needs: ["readings"],
  Widget: Graph,
});
