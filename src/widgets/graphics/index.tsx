import { CircuitBoard } from "lucide-react";
import { bytes, degrees, hertz, percent, watts } from "../../core/format";
import { useReading } from "../../core/readings";
import { define } from "../../core/widgets";
import { Meter } from "../../ui";
import { Stat } from "../../ui/Stat";
import { Trace } from "../../ui/Trace";
import "../processor/part.css";

const HELD = { heat: "Slowing down to stay cool", power: "At its power limit" };

function Graphics() {
  const name = useReading((r) => r.gpu?.name ?? "");
  const driver = useReading((r) => r.gpu?.driver ?? null);
  const held = useReading((r) => r.gpu?.heldBack ?? null);
  const more = useReading((r) => r.gpu && [
    r.gpu.memClock && `Memory at ${hertz(r.gpu.memClock)}`,
    r.gpu.fan !== null && (r.gpu.fan ? `fan at ${percent(r.gpu.fan)}` : "fans off"),
  ].filter(Boolean).join(", "));
  const vram = useReading((r) => (r.gpu?.memUsed != null && r.gpu.memTotal ? `${bytes(r.gpu.memUsed, 3)} of ${bytes(r.gpu.memTotal, 3)}` : null));
  const share = useReading((r) => (r.gpu?.memUsed != null && r.gpu.memTotal ? Math.round((r.gpu.memUsed / r.gpu.memTotal) * 100) : null));
  if (name === null) return <p className="empty">Reading your graphics card.</p>;
  if (!name) return <p className="empty">No graphics card found yet. If you have one, its driver may still be starting.</p>;
  return (
    <div className="part">
      <div className="who"><b className="clip">{name.replace(/^NVIDIA\s+/, "")}</b><span className="soft clip">{driver && `Driver ${driver.replace(/^Driver /, "")}`}</span></div>
      <div className="stats">
        <Stat name="Load" pick={(r) => (r.gpu?.usage == null ? null : percent(r.gpu.usage))} />
        <Stat name="Temperature" pick={(r) => (r.gpu?.temperature == null ? null : degrees(r.gpu.temperature))} high={(r) => r.hot.includes("gpu")} />
        <Stat name="Clock" pick={(r) => (r.gpu?.clock ? hertz(r.gpu.clock) : null)} />
        <Stat name="Power" pick={(r) => (r.gpu?.power == null ? null : watts(r.gpu.power))} />
      </div>
      <p className="soft clip more">{held === "heat" ? <b>{HELD.heat}</b> : held === "power" ? `${HELD.power}, ${more}` : more}</p>
      {vram && <div className="vram"><p><span className="soft">Video memory</span><span className="figure">{vram}</span></p><Meter value={share ?? 0} high={(share ?? 0) > 95} /></div>}
      <Trace series={["gpu"]} max={100} format={percent} />
    </div>
  );
}

export default define({
  type: "graphics",
  name: "Graphics card",
  about: "Load, temperature, clocks, power, fan and video memory.",
  group: "System",
  icon: CircuitBoard,
  size: { w: 8, h: 5, minW: 5, minH: 4 },
  options: {},
  needs: ["readings"],
  Widget: Graphics,
});
