import { MemoryStick } from "lucide-react";
import { bytes, percent } from "../../core/format";
import { memoryKit, useHardware } from "../../core/hardware";
import { useReading } from "../../core/readings";
import type { Reading } from "../../core/bridge";
import { define } from "../../core/widgets";
import { Meter } from "../../ui";
import "./memory.css";

function Bar({ name, detail, pick }: { name: string; detail?: string | null; pick: (r: Reading) => [used: number, total: number] | null }) {
  const text = useReading((r) => { const v = pick(r); return v && `${bytes(v[0], 3)} of ${bytes(v[1], 3)}`; });
  const share = useReading((r) => { const v = pick(r); return v && Math.round((v[0] / v[1]) * 100); });
  if (text === null || share === null) return null;
  return (
    <li>
      <p><b>{name}</b><span className="soft clip">{detail}</span><strong className={`figure${share > 90 ? " high" : ""}`}>{percent(share)}</strong></p>
      <Meter value={share} high={share > 90} />
      <p className="figure soft">{text}{share > 90 && ", nearly full"}</p>
    </li>
  );
}

function Memory() {
  const kit = memoryKit(useHardware());
  return (
    <ul className="memory">
      <Bar name="RAM" detail={kit} pick={(r) => (r.memTotal ? [r.memUsed, r.memTotal] : null)} />
      <Bar name="Video memory" pick={(r) => (r.gpu?.memUsed != null && r.gpu.memTotal ? [r.gpu.memUsed, r.gpu.memTotal] : null)} />
    </ul>
  );
}

export default define({
  type: "memory",
  name: "Memory",
  about: "RAM and video memory in use, and the kit you have.",
  group: "System",
  icon: MemoryStick,
  size: { w: 8, h: 4, minW: 4, minH: 3 },
  options: {},
  needs: ["readings"],
  Widget: Memory,
});
