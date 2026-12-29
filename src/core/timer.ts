/** The focus timer lives here and not in its widget, so it keeps going when
 *  the person changes board, and survives a restart. */
import { create } from "zustand";
import { bridge } from "./bridge";
import { toast } from "./ui";

interface Timer { minutes: number; endsAt: number | null; left: number | null }
const KEY = "cc.timer";

function restore(): Timer {
  try {
    const t = JSON.parse(localStorage.getItem(KEY) ?? "") as Timer;
    if (Number.isFinite(t.minutes) && t.minutes > 0) return { minutes: t.minutes, endsAt: t.endsAt ?? null, left: t.left ?? null };
  } catch { /* first run */ }
  return { minutes: 25, endsAt: null, left: null };
}

export const useTimer = create<Timer>()(restore);
let alarm = 0;

function change(t: Partial<Timer>) {
  useTimer.setState(t);
  try { localStorage.setItem(KEY, JSON.stringify(useTimer.getState())); } catch { /* still works until closed */ }
  arm();
}

function arm() {
  clearTimeout(alarm);
  const { endsAt, minutes } = useTimer.getState();
  if (endsAt === null) return;
  alarm = window.setTimeout(() => {
    change({ endsAt: null, left: null });
    chime();
    toast(`${minutes} minutes are up`);
    bridge.notify("Time's up", `Your ${minutes} minutes are done.`).catch(() => {});
  }, Math.max(0, endsAt - Date.now()));
}

function chime() {
  try {
    const audio = new AudioContext();
    [660, 880].forEach((hz, i) => {
      const o = audio.createOscillator();
      const g = audio.createGain();
      const at = audio.currentTime + i * 0.22;
      o.frequency.value = hz;
      g.gain.setValueAtTime(0.0001, at);
      g.gain.exponentialRampToValueAtTime(0.16, at + 0.02);
      g.gain.exponentialRampToValueAtTime(0.0001, at + 0.6);
      o.connect(g).connect(audio.destination);
      o.start(at);
      o.stop(at + 0.65);
    });
    setTimeout(() => void audio.close(), 1500);
  } catch { /* the notification still shows */ }
}

export const timer = {
  arm,
  set: (minutes: number) => change({ minutes, endsAt: null, left: null }),
  start: () => {
    const { left, minutes } = useTimer.getState();
    change({ endsAt: Date.now() + (left ?? minutes * 6e4), left: null });
  },
  pause: () => {
    const { endsAt } = useTimer.getState();
    if (endsAt) change({ left: Math.max(0, endsAt - Date.now()), endsAt: null });
  },
  reset: () => change({ endsAt: null, left: null }),
};
