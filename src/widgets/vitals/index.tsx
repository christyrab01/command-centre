import { Gauge } from "lucide-react";
import { bytes, degrees, hertz, percent, speed } from "../../core/format";
import { useReading, type Series } from "../../core/readings";
import type { Reading } from "../../core/bridge";
import { define, type WidgetProps } from "../../core/widgets";
import { Trace } from "../../ui/Trace";
import "./vitals.css";

interface Options { cpu: boolean; memory: boolean; gpu: boolean; network: boolean; disk: boolean }

interface Row {
  key: keyof Options;
  name: string;
  detail: (r: Reading) => string;
  value: (r: Reading) => string;
  /** Marks the figure on the right, or for heat the line under the name. */
  high?: (r: Reading) => boolean;
  hot?: (r: Reading) => boolean;
  series: Series[];
  max?: number;
  floor?: number;
  format: (n: number) => string;
  names?: string[];
}
const share = (used: number, total: number) => (total ? (used / total) * 100 : 0);

const ROWS: Row[] = [
  { key: "cpu", name: "Processor", detail: (r) => [r.cpuTemp && degrees(r.cpuTemp), r.cpuClock && hertz(r.cpuClock)].filter(Boolean).join(", ") || `${r.cores.length} threads`, value: (r) => percent(r.cpu), hot: (r) => r.hot.includes("cpu"), series: ["cpu"], max: 100, format: percent },
  { key: "gpu", name: "Graphics", detail: (r) => (r.gpu ? [r.gpu.temperature && degrees(r.gpu.temperature), r.gpu.clock && hertz(r.gpu.clock)].filter(Boolean).join(", ") : "No card found"), value: (r) => (r.gpu?.usage == null ? "" : percent(r.gpu.usage)), hot: (r) => r.hot.includes("gpu"), series: ["gpu"], max: 100, format: percent },
  { key: "memory", name: "Memory", detail: (r) => `${bytes(r.memUsed)} of ${bytes(r.memTotal)}`, value: (r) => percent(share(r.memUsed, r.memTotal)), high: (r) => share(r.memUsed, r.memTotal) > 90, series: ["memory"], max: 100, format: percent },
  { key: "network", name: "Network", detail: (r) => `${speed(r.netUp)} up`, value: (r) => speed(r.netDown), series: ["down", "up"], floor: 125_000, format: speed, names: ["Down", "Up"] },
  { key: "disk", name: "Disk", detail: (r) => `${speed(r.diskWrite)} written`, value: (r) => speed(r.diskRead), series: ["read", "write"], floor: 1e6, format: speed, names: ["Read", "Written"] },
];

const never = () => false;

function Vital({ row }: { row: Row }) {
  const value = useReading(row.value);
  const detail = useReading(row.detail);
  const high = useReading(row.high ?? never);
  const hot = useReading(row.hot ?? never);
  return (
    <li>
      <div><b>{row.name}</b><span className={`clip ${hot ? "hot" : "soft"}`}>{detail}</span></div>
      <Trace series={row.series} max={row.max} floor={row.floor} format={row.format} names={row.names} />
      <strong className={`figure${high ? " high" : ""}`}>{value ?? ""}</strong>
    </li>
  );
}

const Vitals = ({ options }: WidgetProps<Options>) => (
  <ul className="vitals">{ROWS.filter((r) => options[r.key]).map((r) => <Vital key={r.key} row={r} />)}</ul>
);

export default define<Options>({
  type: "vitals",
  name: "This PC",
  about: "Processor, graphics, memory and network at a glance.",
  group: "System",
  icon: Gauge,
  size: { w: 8, h: 5, minW: 5, minH: 3 },
  options: { cpu: true, gpu: true, memory: true, network: true, disk: false },
  fields: ROWS.map((r) => ({ kind: "switch" as const, key: r.key, label: r.name })),
  needs: ["readings"],
  Widget: Vitals,
});
