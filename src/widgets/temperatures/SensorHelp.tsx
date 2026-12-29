import { launch } from "../../app/commands";
import { degrees } from "../../core/format";
import { useReading } from "../../core/readings";
import { Dialog } from "../../ui";
import "./temperatures.css";

export function SensorHelp({ close }: { close: () => void }) {
  const found = useReading((r) => (r.cpuTemp === null ? null : `${r.cpuTempSource} is working. Your processor is at ${degrees(r.cpuTemp)}.`));
  return (
    <Dialog title="Processor temperature" close={close} footer={<button className="btn main" onClick={close}>Done</button>}>
      <p className="soft">Reading a processor's own sensor takes a small driver, and Windows doesn't include one. LibreHardwareMonitor is free and open source, and brings a signed one with it.</p>
      <ol className="steps">
        <li><button className="link" onClick={() => launch("link", "https://github.com/LibreHardwareMonitor/LibreHardwareMonitor/releases", "LibreHardwareMonitor")}>Download LibreHardwareMonitor</button>, unzip it and run it. Say yes when it offers to install PawnIO. That is the driver.</li>
        <li>In its <b>Options</b> menu, choose <b>Remote Web Server</b>, then <b>Run</b>. If Windows Firewall asks, you can cancel: Command Centre only reads it on this PC.</li>
        <li>In the same menu, turn on <b>Start Minimized</b> and <b>Run On Windows Startup</b>, so it's always there.</li>
      </ol>
      <p className="found" role="status">{found ?? "Not found yet. This checks again every 20 seconds."}</p>
      <p className="soft" style={{ marginTop: 14 }}>Already use <button className="link" onClick={() => launch("link", "https://www.alcpu.com/CoreTemp/", "Core Temp")}>Core Temp</button>? Leave it running and it's picked up too.</p>
    </Dialog>
  );
}
