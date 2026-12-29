import { Bell, Check, Thermometer } from "lucide-react";
import { useEffect, useState } from "react";
import { bridge, type Part, type Warning } from "../../core/bridge";
import { dayKey, degrees, duration, relativeDay } from "../../core/format";
import { useReading } from "../../core/readings";
import { useConfig } from "../../core/store";
import { Tools } from "../../core/tools";
import { define } from "../../core/widgets";
import { Dialog, IconButton } from "../../ui";
import { SensorHelp } from "./SensorHelp";
import { WarningSettings } from "./WarningSettings";
import "./temperatures.css";

const COLD = 20;

function Row({ part, name, detail, temperature, limit }: { part: Part; name: string; detail: string; temperature: number; limit: number }) {
  const on = useConfig((s) => s.monitor.warnings[part].on);
  const hot = temperature >= limit;
  // The bar ends a little past the limit, so the mark is inside it.
  const place = (t: number) => Math.min(100, Math.max(0, ((t - COLD) / (limit * 1.12 - COLD)) * 100));
  return (
    <li className={hot ? "hot" : ""}>
      <p><b>{name}</b><span className="soft clip">{detail}</span><strong className="figure">{degrees(temperature)}</strong></p>
      <div className="gauge"><i style={{ transform: `scaleX(${place(temperature) / 100})` }} />{on && <u style={{ left: `${place(limit)}%` }} />}</div>
      <p className="soft at">{on ? (hot ? `Over its ${degrees(limit)} limit` : `Warns at ${degrees(limit)}`) : "Warning is off"}</p>
    </li>
  );
}

const PARTS: Record<Part, string> = { cpu: "Processor", gpu: "Graphics card", drive: "Drive" };

function Temperatures() {
  const [help, setHelp] = useState(false);
  const [settings, setSettings] = useState(false);
  const [log, setLog] = useState<Warning[]>([]);
  const cpu = useReading((r) => (r.cpuTemp === null ? null : Math.round(r.cpuTemp)));
  const source = useReading((r) => r.cpuTempSource);
  const gpu = useReading((r) => (r.gpu?.temperature == null ? null : Math.round(r.gpu.temperature)));
  const gpuName = useReading((r) => r.gpu?.name ?? "");
  // The hottest drive stands for all of them.
  const drive = useReading((r) => { const t = r.disks.flatMap((d) => d.temperature ?? []); return t.length ? Math.round(Math.max(...t)) : null; });
  const driveName = useReading((r) => r.disks.find((d) => d.temperature !== null && Math.round(d.temperature) === drive)?.name ?? "");
  const limits = [useReading((r) => r.limits.cpu), useReading((r) => r.limits.gpu), useReading((r) => r.limits.drive)].map((l) => l ?? 90);
  const hot = useReading((r) => r.hot.join());
  const ready = useReading(() => true);
  useEffect(() => { bridge.warningsLog().then(setLog, () => {}); }, [hot]);
  const last = log[0];

  return (
    <div className="temperatures">
      <Tools><IconButton label="Warning settings" onClick={() => setSettings(true)}><Bell size={17} /></IconButton></Tools>
      {ready && (
        <ul>
          {cpu !== null ? <Row part="cpu" name="Processor" detail={source ? `from ${source}` : ""} temperature={cpu} limit={limits[0]} /> : (
            <li className="ask"><p><b>Processor</b></p><p className="soft">Windows doesn't share this temperature. A free sensor app can. <button className="link" onClick={() => setHelp(true)}>Show me how</button></p></li>
          )}
          {gpu !== null && <Row part="gpu" name="Graphics card" detail={(gpuName ?? "").replace(/^NVIDIA (GeForce )?/, "")} temperature={gpu} limit={limits[1]} />}
          {drive !== null && <Row part="drive" name="Drive" detail={driveName ?? ""} temperature={drive} limit={limits[2]} />}
        </ul>
      )}
      <p className="soft log">{last ? `Last warning: ${PARTS[last.part].toLowerCase()} reached ${degrees(last.peak)}, ${when(last.from)}${last.until && last.until > last.from ? `, for ${duration(Math.max(6e4, last.until - last.from))}` : ""}` : <><Check size={15} /> No temperature warnings so far</>}</p>
      {help && <SensorHelp close={() => setHelp(false)} />}
      {settings && <Dialog title="Temperature warnings" close={() => setSettings(false)} footer={<button className="btn main" onClick={() => setSettings(false)}>Done</button>}><WarningSettings /></Dialog>}
    </div>
  );
}

function when(ms: number) {
  const d = new Date(ms);
  const day = relativeDay(dayKey(d));
  return `${/^(Today|Yesterday)$/.test(day) ? day.toLowerCase() : day} at ${d.toLocaleTimeString("en-IE", { hour: "2-digit", minute: "2-digit", hour12: false })}`;
}

export default define({
  type: "temperatures",
  name: "Temperatures",
  about: "Processor, graphics card and drives against their limits, with warnings.",
  group: "System",
  icon: Thermometer,
  size: { w: 8, h: 5, minW: 5, minH: 4 },
  options: {},
  needs: ["readings"],
  Widget: Temperatures,
});
