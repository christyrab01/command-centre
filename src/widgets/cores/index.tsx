import { Cpu } from "lucide-react";
import { useEffect, useRef } from "react";
import { percent } from "../../core/format";
import { latest, subscribe, useReading } from "../../core/readings";
import { define } from "../../core/widgets";
import "./cores.css";

/** Moves the bars directly. With 16 or 32 threads that is far lighter than
 *  rendering them again every second. */
function Cores() {
  const count = useReading((r) => r.cores.length) ?? 0;
  const list = useRef<HTMLUListElement>(null);
  useEffect(() => {
    const draw = () => {
      const cores = latest()?.cores ?? [];
      [...(list.current?.children ?? [])].forEach((el, i) => {
        const v = cores[i] ?? 0;
        (el.firstElementChild as HTMLElement).style.transform = `scaleY(${Math.max(0.02, v / 100)})`;
        el.classList.toggle("high", v > 90);
        (el as HTMLElement).title = `Thread ${i + 1}: ${percent(v)}`;
      });
    };
    draw();
    return subscribe(draw);
  }, [count]);
  return <ul className="cores" ref={list} aria-label={`Load on each of ${count} threads`}>{Array.from({ length: count }, (_, i) => <li key={i}><i /></li>)}</ul>;
}

export default define({
  type: "cores",
  name: "Processor threads",
  about: "How hard each thread is working.",
  group: "System",
  icon: Cpu,
  size: { w: 6, h: 4, minW: 3, minH: 2 },
  options: {},
  needs: ["readings"],
  Widget: Cores,
});
