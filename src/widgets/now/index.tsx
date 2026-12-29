import { Clock } from "lucide-react";
import { useEffect, useState } from "react";
import { bridge } from "../../core/bridge";
import { dayKey, longDate, percent, relativeDay } from "../../core/format";
import type { Series } from "../../core/readings";
import { useConfig, useLibrary } from "../../core/store";
import { define, type WidgetProps } from "../../core/widgets";
import { Trace } from "../../ui/Trace";
import "./now.css";

interface Options { seconds: boolean; hours: "24" | "12"; pulse: Series | "none" }

/** Ticks on the second or the minute, whichever is shown, and no oftener. */
function useNow(seconds: boolean) {
  const [now, setNow] = useState(() => new Date());
  useEffect(() => {
    let t = 0;
    const tick = () => {
      setNow(new Date());
      const step = seconds ? 1000 : 60_000;
      t = window.setTimeout(tick, step - (Date.now() % step) + 5);
    };
    tick();
    const wake = () => { clearTimeout(t); tick(); };
    window.addEventListener("focus", wake);
    return () => { clearTimeout(t); window.removeEventListener("focus", wake); };
  }, [seconds]);
  return now;
}

const greeting = (h: number) => (h < 5 ? "Still up" : h < 12 ? "Good morning" : h < 18 ? "Good afternoon" : "Good evening");

function Now({ options }: WidgetProps<Options>) {
  const now = useNow(options.seconds);
  const name = useConfig((s) => s.name);
  const next = useLibrary((s) => s.tasks.filter((t) => !t.done && t.due).sort((a, b) => a.due!.localeCompare(b.due!))[0]);
  const h = now.getHours();
  const shown = options.hours === "12" ? h % 12 || 12 : String(h).padStart(2, "0");
  const two = (n: number) => String(n).padStart(2, "0");
  const late = next && next.due! < dayKey(now);
  return (
    <div className="now">
      {options.pulse !== "none" && <Trace className="pulse" series={[options.pulse]} max={100} format={percent} />}
      <p className="hello">{greeting(h)}{name && `, ${name}`}</p>
      <time className="figure" dateTime={now.toISOString()}>
        {shown}:{two(now.getMinutes())}{options.seconds && <small>{two(now.getSeconds())}</small>}{options.hours === "12" && <small>{h < 12 ? "am" : "pm"}</small>}
      </time>
      <p className="date">{longDate(now)}</p>
      {next && <p className="next clip"><b className={late ? "late" : ""}>{relativeDay(next.due!, now)}</b> {next.text}</p>}
      {options.pulse !== "none" && <PulseName series={options.pulse} />}
    </div>
  );
}

const NAMES: Partial<Record<Series, string>> = { cpu: "Processor", memory: "Memory", gpu: "Graphics" };
const PulseName = ({ series }: { series: Series }) => <span className="pulse-name">{NAMES[series]}{bridge.kind === "preview" ? " (sample)" : ""}</span>;

export default define<Options>({
  type: "now",
  name: "Clock",
  about: "The time and date, over a live pulse of your PC.",
  group: "Everyday",
  icon: Clock,
  size: { w: 10, h: 5, minW: 5, minH: 3 },
  options: { seconds: false, hours: "24", pulse: "cpu" },
  fields: [
    { kind: "choice", key: "hours", label: "Clock", choices: [["24", "24 hour"], ["12", "12 hour"]] },
    { kind: "switch", key: "seconds", label: "Show seconds" },
    { kind: "choice", key: "pulse", label: "Line under the clock", choices: [["cpu", "Processor load"], ["gpu", "Graphics load"], ["memory", "Memory in use"], ["none", "None"]] },
  ],
  needs: ["readings"],
  bare: true,
  Widget: Now,
});
