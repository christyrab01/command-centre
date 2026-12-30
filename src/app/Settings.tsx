import { useEffect, useState, type ReactNode } from "react";
import { bridge, type Glass } from "../core/bridge";
import { useConfig, useLibrary, type Config } from "../core/store";
import { starterBoards } from "../core/store/defaults";
import { RATES, readConfig, readLibrary } from "../core/store/migrate";
import { ask, problem, toast } from "../core/ui";
import { WarningSettings, useMonitor } from "../widgets/temperatures/WarningSettings";
import { lookForUpdate, useUpdates } from "../core/updates";
import { setStartUp } from "./commands";
import { rateName } from "./TopBar";
import { Segments, Switch } from "../ui";
import { AudioSettings } from "./AudioSettings";

const ACCENTS: [string, string][] = [["#35d9f4", "Electric cyan"], ["#2f8cff", "Electric blue"], ["#22b8cf", "Cyan"], ["#8b7bff", "Violet"], ["#35c98a", "Green"], ["#ff9f43", "Amber"], ["#ff6f91", "Rose"]];

function Setting({ name, help, children }: { name: string; help?: string; children: ReactNode }) {
  return <div className="setting"><div>{name}{help && <p>{help}</p>}</div><div>{children}</div></div>;
}

function UpdateSettings() {
  const { ready, looking, lookedAt, found } = useUpdates();
  const { updates, patch } = useConfig();
  const at = lookedAt && new Date(lookedAt).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" });
  const state = ready === false ? "This copy can't update itself. Copies built on GitHub can: README.md in the source has the steps."
    : found ? `Version ${found.version} is ready to install.`
    : at ? `This is the newest version. Checked at ${at}.` : undefined;
  return (
    <section>
      <h2>Updates</h2>
      <Setting name={`Version ${__APP_VERSION__}`} help={state}>
        {ready && (found
          ? <button className="btn main" onClick={() => useUpdates.setState({ open: true })}>Update</button>
          : <button className="btn" disabled={looking} onClick={() => lookForUpdate(true)}>{looking ? "Checking" : "Check now"}</button>)}
      </Setting>
      {ready && <Setting name="Check for updates" help="Asks GitHub for the newest version number after each start and every six hours. Nothing is installed until you say so."><Switch label="Check for updates" on={updates.check} change={(check) => patch({ updates: { check } })} /></Setting>}
    </section>
  );
}

export default function Settings() {
  const c = useConfig();
  const { monitor, change: watch } = useMonitor();
  const [auto, setAuto] = useState<boolean | null>(null);
  useEffect(() => {
    bridge.autostart().then(setAuto, () => setAuto(false));
  }, []);

  const look = (p: Partial<Config["appearance"]>) => c.patch({ appearance: { ...c.appearance, ...p } });
  const speed = (p: Partial<Config["performance"]>) => c.patch({ performance: { ...c.performance, ...p } });
  const startUp = async (on: boolean) => {
    const now = await setStartUp(on);
    if (now !== null) setAuto(now);
  };
  const bringBack = () => bridge.importBackup().then((b) => {
    if (!b) return;
    ask({
      title: "Replace everything with this backup?", body: "Your current boards, settings, tasks and notes will be replaced.", yes: "Replace",
      run: () => { useConfig.setState(readConfig(b.config)); useLibrary.setState(readLibrary(b.library)); toast("Backup restored"); },
    });
  }, problem);

  return (
    <main className="settings" aria-label="Settings">
      <div className="cols">
        <section>
          <h2>Starting up</h2>
          <Setting name="Start with Windows" help="Opens Command Centre when you sign in to this PC."><Switch label="Start with Windows" on={auto === true} change={startUp} /></Setting>
          <Setting name="Open as" help="Used every time the app starts. In the tray applies only when it starts with Windows.">
            <select className="input" aria-label="Open as" value={c.startup.openAs} onChange={(e) => c.patch({ startup: { ...c.startup, openAs: e.target.value as Config["startup"]["openAs"] } })}>
              <option value="fullscreen">Full screen</option><option value="maximised">Maximised window</option><option value="window">Window</option><option value="tray">In the tray</option>
            </select>
          </Setting>
          <Setting name="Startup sequence" help="Show a local systems check when Command Centre opens. Press Escape or Skip to continue immediately.">
            <Switch label="Startup sequence" on={c.startup.sequence.enabled} change={(enabled) => c.patch({ startup: { ...c.startup, sequence: { ...c.startup.sequence, enabled } } })} />
          </Setting>
          {c.startup.sequence.enabled && <>
            <Setting name="Sequence length">
              <select className="input" aria-label="Sequence length" value={c.startup.sequence.duration} onChange={(e) => c.patch({ startup: { ...c.startup, sequence: { ...c.startup.sequence, duration: Number(e.target.value) as Config["startup"]["sequence"]["duration"] } } })}>
                <option value={5000}>5 seconds</option><option value={6500}>6.5 seconds</option><option value={8000}>8 seconds</option>
              </select>
            </Setting>
            <Setting name="Particles" help="Small, subtle background particles.">
              <Switch label="Particles" on={c.startup.sequence.particles} change={(particles) => c.patch({ startup: { ...c.startup, sequence: { ...c.startup.sequence, particles } } })} />
            </Setting>
            <Setting name="Spoken greeting" help="Uses an installed local English voice only; otherwise the visual greeting remains.">
              <Switch label="Spoken greeting" on={c.startup.sequence.spokenGreeting} change={(spokenGreeting) => c.patch({ startup: { ...c.startup, sequence: { ...c.startup.sequence, spokenGreeting } } })} />
            </Setting>
          </>}
          <Setting name="Closing keeps it running" help="The close button tucks it into the tray by the clock instead of quitting."><Switch label="Closing keeps it running" on={c.window.closeToTray} change={(closeToTray) => { c.patch({ window: { closeToTray } }); bridge.setCloseToTray(closeToTray); }} /></Setting>
        </section>
        <AudioSettings />
        <section>
          <h2>Appearance</h2>
          <Setting name="Accent colour">
            <div className="swatches">{ACCENTS.map(([v, name]) => <button key={v} style={{ "--c": v } as React.CSSProperties} aria-label={name} title={name} aria-pressed={v === c.appearance.accent} onClick={() => look({ accent: v })} />)}</div>
          </Setting>
          <Setting name="Glass" help="Mica picks up a hint of your wallpaper. Acrylic shows what is behind the window. Solid uses the least power.">
            <Segments<Glass> label="Glass" value={c.appearance.glass} choices={[["mica", "Mica"], ["acrylic", "Acrylic"], ["solid", "Solid"]]} change={(glass) => look({ glass })} />
          </Setting>
          <Setting name="Text and icon size"><Segments label="Text and icon size" value={c.appearance.scale} choices={[[0.9, "Small"], [1, "Normal"], [1.15, "Large"]]} change={(scale) => look({ scale })} /></Setting>
          <Setting name="Animations"><Switch label="Animations" on={c.appearance.motion} change={(motion) => look({ motion })} /></Setting>
          <Setting name="Your name" help="Used in the greeting. Leave it empty for none."><input className="input" aria-label="Your name" value={c.name} maxLength={30} onChange={(e) => c.patch({ name: e.target.value })} /></Setting>
        </section>
        <section>
          <h2>Performance</h2>
          <Setting name="Update readings">
            <select className="input" aria-label="Update readings" value={c.performance.interval} onChange={(e) => speed({ interval: Number(e.target.value) })}>
              {RATES.map((ms) => <option key={ms} value={ms}>{rateName(ms)}</option>)}
            </select>
          </Setting>
          <Setting name="While you use another window" help="Applies to the live figures. History and warnings have their own pace, below.">
            <select className="input" aria-label="While you use another window" value={c.performance.background} onChange={(e) => speed({ background: e.target.value as Config["performance"]["background"] })}>
              <option value="live">Keep updating</option><option value="slow">Slow to 5 seconds</option><option value="pause">Pause</option>
            </select>
          </Setting>
          <Setting name="Keep recording history" help="Also while minimised or in the tray, so the graphs have no holes. Up to seven days are kept."><Switch label="Keep recording history" on={monitor.record} change={(record) => watch({ record })} /></Setting>
          <Setting name="Background pace" help="How often history and warnings take a reading while you aren't looking.">
            <select className="input" aria-label="Background pace" value={monitor.every} onChange={(e) => watch({ every: Number(e.target.value) })}>
              {[5, 10, 30, 60].map((s) => <option key={s} value={s}>{s === 60 ? "Every minute" : `Every ${s} seconds`}</option>)}
            </select>
          </Setting>
        </section>
        <section>
          <h2>Temperature warnings</h2>
          <WarningSettings />
        </section>
        <UpdateSettings />
        <section>
          <h2>Your data</h2>
          <Setting name="Backup" help="Boards, settings, tasks and notes in one file. Everything is kept on this PC and nothing is uploaded.">
            <button className="btn" onClick={() => bridge.exportBackup().then((ok) => ok && toast("Backup saved"), problem)}>Save a backup</button><button className="btn" onClick={bringBack}>Restore</button>
          </Setting>
          <Setting name="Data folder"><button className="btn" onClick={() => bridge.openDataFolder().catch(problem)}>Open folder</button></Setting>
          <Setting name="Reset all boards" help="Puts every board and widget back to how it started. Tasks and settings stay.">
            <button className="btn" onClick={() => ask({ title: "Reset all boards?", body: "Boards you made, and shortcuts you added, will be removed.", yes: "Reset boards", run: () => { c.patch({ boards: starterBoards(), active: "home" }); toast("Boards are back to how they started"); } })}>Reset</button>
          </Setting>
        </section>
        <section>
          <h2>Keyboard</h2>
          {[["Search apps, games and actions", "Ctrl K"], ["Go to a board", "Ctrl 1 to 9"], ["Edit layout", "Ctrl E"], ["Collapse the sidebar", "Ctrl B"], ["Settings", "Ctrl ,"], ["Full screen", "F11"]].map(([what, key]) => <Setting key={what} name={what}><kbd>{key}</kbd></Setting>)}
        </section>
        <section>
          <h2>About</h2>
          <Setting name="Close the app completely" help="Recording and warnings stop until you open it again."><button className="btn" onClick={bridge.quit}>Quit</button></Setting>
          <Setting name="Weather" help="Forecasts come from Open-Meteo. Only the town you choose is sent, and only if you use the Weather widget."><span /></Setting>
        </section>
      </div>
    </main>
  );
}
