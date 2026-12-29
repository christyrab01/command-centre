import { MonitorCog } from "lucide-react";
import { bytes, duration, hertz } from "../../core/format";
import { memoryKit, useHardware } from "../../core/hardware";
import { useReading } from "../../core/readings";
import { define } from "../../core/widgets";
import "./about.css";

function About() {
  const info = useHardware();
  const gpu = useReading((r) => r.gpu && [r.gpu.name, r.gpu.memTotal && `${bytes(r.gpu.memTotal, 3)}`, r.gpu.driver && `driver ${r.gpu.driver}`].filter(Boolean).join(", "));
  const clock = useReading((r) => (r.cpuClockTop ? hertz(Math.round(r.cpuClockTop / 100) * 100) : null));
  // Counting whole minutes keeps this from drawing every second.
  const minute = useReading((r) => Math.floor(r.at / 6e4));
  if (!info) return <p className="empty">Looking at your hardware.</p>;
  const sticks = info.board.memory;
  const maker = [...new Set(sticks.map((s) => `${s.maker} ${s.part}`.trim()).filter(Boolean))].join(", ");
  const rows: [string, string | null | false | undefined][] = [
    ["Processor", [info.cpu, info.chip.generation].filter(Boolean).join(", ")],
    ["Cores", `${info.cores} cores, ${info.threads} threads${clock ? `, up to ${clock} just now` : ""}`],
    ["Rated to", info.chip.limit !== null && `${info.chip.limit}°C`],
    ["Graphics", gpu],
    ["Memory", [memoryKit(info) ?? bytes(info.memory), maker].filter(Boolean).join(", ")],
    ["Motherboard", info.board.name && [info.board.name, info.board.bios && `BIOS ${info.board.bios}`].filter(Boolean).join(", ")],
    ["Drives", info.disks.map((d) => `${d.name}${d.size ? `, ${bytes(d.size)}` : ""}`).join("\n")],
    ["Windows", info.os],
    ["PC name", info.host],
    ["On since restart", duration((minute ? minute * 6e4 : Date.now()) - info.bootedAt)],
  ];
  return <dl className="about">{rows.map(([k, v]) => v && <div key={k}><dt className="soft">{k}</dt><dd>{v}</dd></div>)}</dl>;
}

export default define({
  type: "about",
  name: "Your hardware",
  about: "What's inside this PC, found automatically.",
  group: "System",
  icon: MonitorCog,
  size: { w: 8, h: 7, minW: 4, minH: 3 },
  options: {},
  needs: ["readings"],
  Widget: About,
});
