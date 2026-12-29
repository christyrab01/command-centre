import { Pause, Play, RotateCcw, Timer as TimerIcon } from "lucide-react";
import { useEffect, useState } from "react";
import { timer, useTimer } from "../../core/timer";
import { define } from "../../core/widgets";
import { IconButton, Meter } from "../../ui";
import "./timer.css";

const PRESETS = [5, 15, 25, 50];

function Timer() {
  const { minutes, endsAt, left } = useTimer();
  const [, tick] = useState(0);
  useEffect(() => {
    if (endsAt === null) return;
    const t = setInterval(() => tick((n) => n + 1), 1000);
    return () => clearInterval(t);
  }, [endsAt]);
  const whole = minutes * 6e4;
  const remaining = Math.max(0, endsAt !== null ? endsAt - Date.now() : left ?? whole);
  const secs = Math.ceil(remaining / 1000);
  const idle = endsAt === null && left === null;
  return (
    <div className="timer">
      <strong className="figure" role="timer">{Math.floor(secs / 60)}:{String(secs % 60).padStart(2, "0")}</strong>
      <Meter value={100 - (remaining / whole) * 100} />
      <div className="run">
        {endsAt !== null ? <button className="btn" onClick={timer.pause}><Pause size={17} />Pause</button> : <button className="btn main" onClick={timer.start}><Play size={17} />{idle ? "Start" : "Carry on"}</button>}
        {!idle && <IconButton label="Reset" onClick={timer.reset}><RotateCcw size={17} /></IconButton>}
        <span className="chips">
          {PRESETS.map((m) => <button key={m} className="chip" aria-pressed={m === minutes} aria-label={`${m} minutes`} onClick={() => timer.set(m)}>{m}</button>)}
          <label className="own"><input className="input" type="number" min={1} max={600} aria-label="Minutes" value={minutes} onChange={(e) => { const m = Math.round(Number(e.target.value)); if (m >= 1 && m <= 600) timer.set(m); }} /> min</label>
        </span>
      </div>
    </div>
  );
}

export default define({
  type: "timer",
  name: "Focus timer",
  about: "Counts down, then tells you with a Windows notification.",
  group: "Plan",
  icon: TimerIcon,
  size: { w: 6, h: 4, minW: 4, minH: 3 },
  options: {},
  Widget: Timer,
});
