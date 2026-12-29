import { HardDrive } from "lucide-react";
import { launch } from "../../app/commands";
import { bytes } from "../../core/format";
import { useDrives } from "../../core/readings";
import { define, type WidgetProps } from "../../core/widgets";
import { Meter } from "../../ui";
import "./storage.css";

interface Options { removable: boolean }

function Storage({ options }: WidgetProps<Options>) {
  const drives = useDrives().filter((d) => options.removable || !d.removable);
  if (!drives.length) return <p className="empty">Reading your drives.</p>;
  return (
    <ul className="storage">
      {drives.map((d) => {
        const used = (1 - d.free / d.total) * 100;
        return (
          <li key={d.mount}>
            <button onClick={() => launch("file", /^[a-z]:$/i.test(d.mount) ? `${d.mount}\\` : d.mount, d.mount)} title={`Open ${d.mount}`}>
              <span className="clip"><b>{d.mount}</b> <span className="soft">{d.name}</span></span>
              <span className="figure">{bytes(d.free)} free <span className="soft">of {bytes(d.total)}{used > 90 ? ", nearly full" : ""}</span></span>
              <Meter value={used} high={used > 90} />
            </button>
          </li>
        );
      })}
    </ul>
  );
}

export default define<Options>({
  type: "storage",
  name: "Storage",
  about: "Space left on each drive. Click one to open it.",
  group: "System",
  icon: HardDrive,
  size: { w: 6, h: 3, minW: 4, minH: 2 },
  options: { removable: true },
  fields: [{ kind: "switch", key: "removable", label: "Show USB and other removable drives" }],
  needs: ["readings"],
  Widget: Storage,
});
