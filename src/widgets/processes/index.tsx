import { ListTree } from "lucide-react";
import { bridge, type ProcessGroup } from "../../core/bridge";
import { bytes } from "../../core/format";
import { useProcesses } from "../../core/readings";
import { Tools } from "../../core/tools";
import { ask, problem, toast } from "../../core/ui";
import { define, type WidgetProps } from "../../core/widgets";
import { Segments } from "../../ui";
import "./processes.css";

interface Options { sort: "cpu" | "memory" }
const label = (name: string) => name.replace(/\.exe$/i, "");

function end(p: ProcessGroup) {
  ask({
    title: `End ${label(p.name)}?`,
    body: `${p.pids.length > 1 ? `All ${p.pids.length} of its processes` : "It"} will close at once, and anything unsaved in it will be lost.`,
    yes: "End it",
    run: () => void bridge.endProcess(p.name, p.pids).then(() => toast(`${label(p.name)} ended`), problem),
  });
}

function Processes({ options, change }: WidgetProps<Options>) {
  const list = useProcesses();
  const rows = [...(list ?? [])].sort((a, b) => b[options.sort] - a[options.sort]).slice(0, 25);
  const top = Math.max(1, ...rows.map((r) => r.memory));
  return (
    <div className="processes">
      <Tools><Segments label="Sort by" value={options.sort} choices={[["cpu", "Processor"], ["memory", "Memory"]]} change={(sort) => change({ sort })} /></Tools>
      {list === null ? <p className="empty">Reading running programs.</p> : (
        <table>
          <thead><tr><th>Program</th><th>Processor</th><th>Memory</th><th aria-label="End" /></tr></thead>
          <tbody>
            {rows.map((p) => (
              <tr key={p.name}>
                <td className="clip">{label(p.name)}{p.pids.length > 1 && <span className="soft"> ({p.pids.length})</span>}</td>
                <td className="figure">{p.cpu.toFixed(1)}%</td>
                <td className="figure"><i style={{ width: `${(p.memory / top) * 52}px` }} />{bytes(p.memory, 2)}</td>
                <td>{/^command-centre/i.test(p.name) ? <span className="soft">This app</span> : p.protected ? <span className="soft" title="Part of Windows">Windows</span> : <button className="btn plain" onClick={() => end(p)}>End</button>}</td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
    </div>
  );
}

export default define<Options>({
  type: "processes",
  name: "Running programs",
  about: "What is using the processor and memory, with a way to end it.",
  group: "System",
  icon: ListTree,
  size: { w: 10, h: 7, minW: 6, minH: 3 },
  options: { sort: "cpu" },
  fields: [{ kind: "choice", key: "sort", label: "Sort by", choices: [["cpu", "Processor"], ["memory", "Memory"]] }],
  needs: ["readings", "processes"],
  Widget: Processes,
});
