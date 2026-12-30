/**
 * Runs the interface in a browser with made-up readings, for design work and
 * tests. The top bar always says so. None of this is used in the Windows app.
 */
import { LIVE } from "../live";
import type { Bridge, Disk, Drive, Game, Monitor, Past, PastSeries, ProcessGroup, Reading } from "./types";
import type { AudioTrack } from "../store/types";

const GB = 1024 ** 3;
const say = (text: string) => void window.dispatchEvent(new CustomEvent("preview-action", { detail: text }));
const drift = (value: number, to: number, noise: number) =>
  Math.max(0, value + (to - value) * 0.18 + (Math.random() - 0.5) * noise);

const drives: Drive[] = [
  { name: "Windows", mount: "C:", total: 931 * GB, free: 212 * GB, removable: false },
  { name: "Games", mount: "D:", total: 1863 * GB, free: 734 * GB, removable: false },
];
const disks: Disk[] = [
  { name: "Sample NVMe drive", size: 931 * GB, temperature: 44, limit: 82 },
  { name: "Sample second drive", size: 1863 * GB, temperature: 39, limit: 82 },
];
const apps = [
  "Calculator", "Claude", "Discord", "File Explorer", "Godot Engine", "Google Chrome", "Microsoft Edge",
  "Notepad", "Outlook", "Paint", "Settings", "Spotify", "Steam", "Terminal", "Visual Studio Code",
].map((name) => ({ id: `sample.${name.replace(/ /g, "")}`, name }));
const day = 864e5;
const games: Game[] = [
  ["Sample survival game", 0.2, 6], ["Sample city builder", 3, 14], ["Sample strategy game", 9, 31],
  ["Sample golf game", 12, 48], ["Sample racing game", 40, 92], ["Sample roguelike", 63, 2], ["Sample shooter", 90, 71],
].map(([name, ago, size], i) => ({
  id: `sample:${i}`, name: String(name), launcher: i === 4 ? "Epic" : "Steam", link: "steam://sample",
  size: Number(size) * GB, lastPlayed: Date.now() - Number(ago) * day,
}));
const running: ProcessGroup[] = ([
  ["chrome.exe", 22, 3.1, 2.4], ["Code.exe", 14, 1.7, 1.3], ["claude.exe", 7, 0.8, 0.62], ["steam.exe", 9, 0.4, 0.51],
  ["explorer.exe", 1, 0.3, 0.21], ["Discord.exe", 6, 0.6, 0.44], ["dwm.exe", 1, 1.2, 0.13], ["Spotify.exe", 5, 0.5, 0.3],
  ["svchost.exe", 71, 0.7, 0.9], ["command-centre.exe", 1, 0.2, 0.04], ["msedgewebview2.exe", 6, 0.3, 0.16],
  ["OneDrive.exe", 1, 0.1, 0.09], ["SearchHost.exe", 1, 0, 0.12], ["Godot.exe", 1, 2.2, 0.71],
] as const).map(([name, n, cpu, mem], i) => ({
  name, pids: Array.from({ length: n }, (_, k) => i * 100 + k + 4), cpu, memory: mem * GB,
  protected: ["dwm.exe", "svchost.exe", "command-centre.exe"].includes(name),
}));

const listeners: { reading?: (r: Reading) => void; processes?: (p: ProcessGroup[]) => void } = {};
let timer = 0;
let ticks = 0;
let autostart = true;
let monitor: Monitor | null = null;
const now = { heat: 48, gpuHeat: 44, cpu: 14, gpu: 9, mem: 41, down: 6e5, up: 9e4, read: 2e6, write: 8e5, cores: Array<number>(16).fill(14) };
const goal = { cpu: 14, gpu: 9, down: 6e5 };

function step(when = Date.now()): Reading {
  if (Math.random() < 0.09) goal.cpu = 6 + Math.random() ** 2 * 62;
  if (Math.random() < 0.06) goal.gpu = 3 + Math.random() ** 2 * 70;
  if (Math.random() < 0.08) goal.down = Math.random() ** 3 * 4e7;
  now.cpu = Math.min(100, drift(now.cpu, goal.cpu, 7));
  now.gpu = Math.min(100, drift(now.gpu, goal.gpu, 6));
  now.mem = drift(now.mem, 41, 0.6);
  now.down = drift(now.down, goal.down, goal.down * 0.3);
  now.up = drift(now.up, now.down * 0.08 + 4e4, 5e4);
  now.read = drift(now.read, Math.random() < 0.1 ? 9e7 : 1e6, 2e6);
  now.write = drift(now.write, 1.5e6, 2e6);
  now.cores = now.cores.map((c) => Math.min(100, drift(c, now.cpu, 26)));
  now.heat += (41 + now.cpu * 0.42 - now.heat) * 0.12;
  now.gpuHeat += (38 + now.gpu * 0.46 - now.gpuHeat) * 0.06;
  const limits = { cpu: monitor?.warnings.cpu.limit || 89, gpu: monitor?.warnings.gpu.limit || 85, drive: monitor?.warnings.drive.limit || 82 };
  const r: Reading = {
    cpuClock: 3900 + now.cpu * 9 + Math.random() * 60, cpuClockTop: 4950 + Math.random() * 90, cpuTemp: now.heat, cpuPower: 28 + now.cpu * 0.9, cpuTempSource: "Sample sensor app",
    disks, limits, hot: [],
    at: when, cpu: now.cpu, cores: now.cores, memUsed: (now.mem / 100) * 32 * GB, memTotal: 32 * GB,
    netName: "Ethernet", netDown: now.down, netUp: now.up, diskRead: now.read, diskWrite: now.write,
    gpu: { name: "Sample graphics card", usage: now.gpu, memUsed: (2.1 + now.gpu / 30) * GB, memTotal: 12 * GB, temperature: Math.round(now.gpuHeat),
      clock: 420 + Math.min(1, now.gpu / 40) * 2100 + Math.random() * 30, memClock: now.gpu > 15 ? 10501 : 810, power: 22 + now.gpu * 1.9, powerLimit: 220,
      fan: now.gpuHeat > 52 ? Math.round(now.gpuHeat - 18) : 0, limit: 90, heldBack: null, driver: "000.00" },
    drives: ticks++ % 20 === 0 ? drives : null,
  };
  seen.push({ t: Math.floor(when / 1000), r });
  if (seen.length > 7200) seen.shift();
  return r;
}

/** Sample readings so far, so the graphs agree with the live figures. */
const seen: { t: number; r: Reading }[] = [];

/** Made-up past: smooth random hills at several speeds, the same each time. */
function hills(t: number, period: number, seed: number) {
  const at = (n: number) => { const v = Math.sin(n * 127.1 + seed * 311.7) * 43758.5453; return v - Math.floor(v); };
  const n = Math.floor(t / period);
  const f = t / period - n;
  return at(n) + (at(n + 1) - at(n)) * f * f * (3 - 2 * f);
}
function wave(series: PastSeries, t: number): number {
  const seed = series.startsWith("gpu") || series === "vram" ? 7 : 1;
  const s = (period: number, shift: number) => hills(t, period, seed + shift) * 2 - 1;
  const heat = series.endsWith("Temp");
  const busy = Math.max(0, 0.2 + 0.42 * s(15_000, 1) + 0.26 * s(2700, 2) + 0.16 * s(240, 3) + (heat ? 0 : 0.09 * s(24, 4) + 0.05 * s(5, 5))) ** 1.3;
  const load = Math.min(98, 4 + busy * 92);
  const of: Record<PastSeries, number> = {
    cpu: load, gpu: load, cpuTemp: 41 + load * 0.4, gpuTemp: 38 + load * 0.44, cpuClock: 3900 + load * 9, gpuClock: 420 + Math.min(1, load / 40) * 2100,
    cpuPower: 28 + load * 0.9, gpuPower: 22 + load * 1.9, memory: 34 + 14 * busy + 4 * s(30_000, 2), vram: 16 + 40 * busy,
    down: busy ** 4 * 4e7, up: busy ** 4 * 3e6, read: busy ** 5 * 2e8, write: busy ** 5 * 6e7,
  };
  return of[series];
}
function past(range: number, since: number, series: PastSeries[]): Past {
  const step = range <= 600 ? 1 : range <= 7200 ? 10 : range <= 86_400 ? 60 : 600;
  const end = Math.floor(Date.now() / 1000);
  const at: number[] = [];
  for (let t = Math.max(end - range, since) + step - 1; t <= end; t += step) at.push(t - (t % step));
  const average: Past["average"] = {};
  const peak: Past["peak"] = {};
  for (const s of series) {
    const first = seen[0];
    const off = first ? LIVE[s](first.r)! - wave(s, first.t) : 0;
    // The made-up past eases into the first sample reading.
    const before = (t: number) => Math.max(0, wave(s, t) + off * Math.exp((t - (first?.t ?? t)) / 45));
    const made = at.map((t) => {
      const live = seen.filter((x) => x.t >= t && x.t < t + step).map((x) => LIVE[s](x.r)!);
      if (live.length) return live;
      return first && t >= first.t ? null : [0, 0.2, 0.4, 0.6, 0.8].map((f) => before(t + step * f));
    });
    average[s] = made.map((v) => v && v.reduce((a, b) => a + b, 0) / v.length);
    peak[s] = made.map((v) => v && Math.max(...v));
  }
  return { step, at, average, peak };
}

const memory = new Map<string, string>();
const box = {
  get(k: string) { try { return localStorage.getItem(k); } catch { return memory.get(k) ?? null; } },
  set(k: string, v: string) { try { localStorage.setItem(k, v); } catch { memory.set(k, v); } },
};

export const preview: Bridge = {
  kind: "preview",
  load: async (name) => JSON.parse(box.get(`cc.${name}`) ?? "null"),
  save: async (name, value) => box.set(`cc.${name}`, JSON.stringify(value)),
  exportBackup: async () => { say("In the Windows app this saves a backup file"); return false; },
  importBackup: async () => { say("In the Windows app this opens a backup file"); return null; },
  openDataFolder: async () => say("In the Windows app this opens the data folder"),
  importAudio: async () => { say("Local audio import is available in the Windows app"); return []; },
  audioSource: async (_track: AudioTrack) => null,
  removeAudio: async () => say("In the Windows app this removes the local audio file"),

  onReading(fn) {
    listeners.reading = fn;
    for (let i = 119; i > 0; i--) fn(step(Date.now() - i * 1000));
  },
  onProcesses: (fn) => { listeners.processes = fn; },
  setSampling(interval, processes) {
    clearInterval(timer);
    if (!interval) return;
    const tick = () => {
      if (document.hidden) return;
      listeners.reading?.(step());
      if (processes) listeners.processes?.(running.map((p) => ({ ...p, cpu: Math.max(0, p.cpu + Math.random() - 0.5) })));
    };
    tick();
    timer = window.setInterval(tick, interval);
  },
  setMonitor: (m) => { monitor = m; },
  history: async (range, since, series) => past(range, since, series),
  warningsLog: async () => [{ part: "gpu", name: "Sample graphics card", from: Date.now() - 9.2e7, until: Date.now() - 9.18e7, peak: 88, limit: 85 }],
  onWarning() {},
  systemInfo: async () => ({
    chip: { maker: "AMD", generation: "Zen 4", limit: 89 }, disks,
    board: { name: "Sample motherboard", bios: "1.0", memory: [0, 1].map(() => ({ size: 16 * GB, kind: "DDR5", speed: 6000, maker: "Sample", part: "" })) },
    os: "Windows 11 (sample)", host: "SAMPLE-PC", cpu: "Sample AMD chip", cores: 8, threads: 16,
    memory: 32 * GB, bootedAt: Date.now() - 5.4e6, version: __APP_VERSION__,
  }),
  systemServices: async () => [],
  async endProcess(name) {
    const i = running.findIndex((p) => p.name === name);
    return i < 0 ? 0 : running.splice(i, 1)[0].pids.length;
  },

  listApps: async () => apps,
  icon: async () => null,
  launch: async (_, target) => say(`In the Windows app this opens ${apps.find((a) => a.id === target)?.name ?? target}`),
  pickFile: async (folder) => (folder ? "C:\\Users\\Sample\\Documents" : "C:\\Users\\Sample\\Documents\\Sample.docx"),
  listGames: async () => games,
  gameCover: async () => null,
  power: async (action) => say(`In the Windows app this would run: ${action.replace("-", " ")}`),
  notify: async (title) => say(`In the Windows app this shows a notification: ${title}`),

  updates: {
    ready: async () => true,
    // Only when asked, so the preview doesn't open with a made-up update.
    check: async (byHand) => (byHand ? { version: "9.9.9", notes: "- This is a sample update, to show how one looks\n- The real list says what changed in each version" } : null),
    async install(progress) {
      for (let p = 0; p <= 10; p++) {
        progress(p / 10);
        await new Promise((done) => setTimeout(done, 160));
      }
      await new Promise((done) => setTimeout(done, 900));
      say("In the Windows app this installs the new version and opens it");
    },
  },

  autostart: async () => autostart,
  setAutostart: async (on) => { autostart = on; },
  onWindow(fn) {
    const send = () => fn({ focused: true, visible: !document.hidden, fullscreen: !!document.fullscreenElement, maximised: true });
    document.addEventListener("fullscreenchange", send);
    document.addEventListener("visibilitychange", send);
    send();
  },
  ready() {},
  minimise: () => say("In the Windows app this minimises the window"),
  toggleMaximise: () => say("In the Windows app this resizes the window"),
  async setFullscreen(on) {
    if (on) await document.documentElement.requestFullscreen();
    else if (document.fullscreenElement) await document.exitFullscreen();
  },
  setGlass: async () => false,
  setCloseToTray() {},
  close: () => say("In the Windows app this closes the window"),
  quit: () => say("In the Windows app this quits"),
};
