import { Cpu } from "lucide-react";
import { useState } from "react";
import { degrees, hertz, percent, watts } from "../../core/format";
import { shortName, useHardware } from "../../core/hardware";
import { useReading } from "../../core/readings";
import { define } from "../../core/widgets";
import { Stat } from "../../ui/Stat";
import { Trace } from "../../ui/Trace";
import { SensorHelp } from "../temperatures/SensorHelp";
import "./part.css";

function Processor() {
  const info = useHardware();
  const top = useReading((r) => (r.cpuClockTop ? hertz(r.cpuClockTop) : null));
  const [help, setHelp] = useState(false);
  return (
    <div className="part">
      <div className="who">
        <b className="clip">{info ? shortName(info.cpu) : ""}</b>
        <span className="soft clip">{info && [info.chip.generation, `${info.cores} cores`, `${info.threads} threads`].filter(Boolean).join(", ")}</span>
      </div>
      <div className="stats">
        <Stat name="Load" pick={(r) => percent(r.cpu)} />
        <Stat name="Temperature" pick={(r) => (r.cpuTemp === null ? null : degrees(r.cpuTemp))} high={(r) => r.hot.includes("cpu")} instead={<button className="btn small" onClick={() => setHelp(true)}>Set up</button>} />
        <Stat name="Clock" pick={(r) => (r.cpuClock ? hertz(r.cpuClock) : null)} />
        <Stat name="Power" pick={(r) => (r.cpuPower ? watts(r.cpuPower) : null)} />
      </div>
      <p className="soft clip more">{top && `Fastest thread ${top}`}</p>
      <Trace series={["cpu"]} max={100} format={percent} />
      {help && <SensorHelp close={() => setHelp(false)} />}
    </div>
  );
}

export default define({
  type: "processor",
  name: "Processor",
  about: "Load, temperature, clock speed and power.",
  group: "System",
  icon: Cpu,
  size: { w: 8, h: 5, minW: 5, minH: 4 },
  options: {},
  needs: ["readings"],
  Widget: Processor,
});
