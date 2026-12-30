import type { AudioTrack } from "../store/types";

/**
 * The only door between the interface and Windows. Widgets import `bridge`
 * and never a Tauri package, so the whole interface also runs in a browser
 * with sample data (see preview.ts).
 */
export type Kind = "app" | "file" | "link";

export interface GpuReading {
  name: string;
  usage: number | null;
  memUsed: number | null;
  memTotal: number | null;
  temperature: number | null;
  /** Megahertz. */
  clock: number | null;
  memClock: number | null;
  /** Watts. */
  power: number | null;
  powerLimit: number | null;
  /** Percent of full speed. */
  fan: number | null;
  limit: number | null;
  heldBack: "heat" | "power" | null;
  driver: string | null;
}
export interface Disk {
  name: string;
  size: number;
  temperature: number | null;
  limit: number | null;
}
export type Part = "cpu" | "gpu" | "drive";
export interface Drive {
  name: string;
  mount: string;
  total: number;
  free: number;
  removable: boolean;
}
export interface Reading {
  at: number;
  cpu: number;
  cores: number[];
  cpuClock: number | null;
  cpuClockTop: number | null;
  cpuTemp: number | null;
  cpuPower: number | null;
  /** The sensor app it came from. */
  cpuTempSource: string | null;
  memUsed: number;
  memTotal: number;
  netName: string | null;
  netDown: number;
  netUp: number;
  diskRead: number;
  diskWrite: number;
  gpu: GpuReading | null;
  drives: Drive[] | null;
  disks: Disk[];
  /** Where each part's warning is set. */
  limits: Record<Part, number>;
  /** Parts over their limit right now. */
  hot: Part[];
}
export interface ProcessGroup {
  name: string;
  pids: number[];
  cpu: number;
  memory: number;
  protected: boolean;
}
export interface SystemInfo {
  os: string;
  host: string;
  cpu: string;
  chip: { maker: string; generation: string | null; limit: number | null };
  cores: number;
  threads: number;
  memory: number;
  board: {
    name: string | null;
    bios: string | null;
    memory: { size: number; kind: string | null; speed: number | null; maker: string; part: string }[];
  };
  disks: Disk[];
  bootedAt: number;
  version: string;
}
export interface SystemService {
  name: string;
  serviceName: string;
  state: string;
  detail: string | null;
}
export type PastSeries =
  | "cpu" | "cpuTemp" | "cpuClock" | "cpuPower" | "gpu" | "gpuTemp" | "gpuClock" | "gpuPower"
  | "memory" | "vram" | "down" | "up" | "read" | "write";
/** Past readings: one value per time in `at` (seconds since 1970). */
export interface Past {
  step: number;
  at: number[];
  average: Partial<Record<PastSeries, (number | null)[]>>;
  peak: Partial<Record<PastSeries, (number | null)[]>>;
}
export interface Rule {
  on: boolean;
  /** Degrees Celsius; 0 follows the part's own limit. */
  limit: number;
}
export interface Monitor {
  record: boolean;
  every: number;
  warnings: { notify: boolean; seconds: number } & Record<Part, Rule>;
}
export interface Warning {
  part: Part;
  name: string;
  from: number;
  until: number | null;
  peak: number;
  limit: number;
}
export interface InstalledApp {
  id: string;
  name: string;
}
export interface Game {
  id: string;
  name: string;
  launcher: string;
  link: string;
  size: number;
  lastPlayed: number | null;
}
export type PowerAction =
  | "lock" | "sleep" | "sign-out" | "restart" | "shut-down"
  | "task-manager" | "settings" | "screenshot" | "files";
export type DocumentName = "config" | "library";
export type Glass = "mica" | "acrylic" | "solid";
export interface WindowState {
  focused: boolean;
  visible: boolean;
  fullscreen: boolean;
  maximised: boolean;
}

export interface NewVersion {
  version: string;
  /** One change per line. */
  notes: string;
}

export interface Bridge {
  kind: "desktop" | "preview";

  load(name: DocumentName): Promise<unknown>;
  save(name: DocumentName, value: unknown): Promise<void>;
  exportBackup(): Promise<boolean>;
  importBackup(): Promise<{ config: unknown; library: unknown } | null>;
  openDataFolder(): Promise<void>;
  importAudio(): Promise<AudioTrack[]>;
  audioSource(track: AudioTrack): Promise<string | null>;
  removeAudio(track: AudioTrack): Promise<void>;

  onReading(fn: (r: Reading) => void): void;
  onProcesses(fn: (p: ProcessGroup[]) => void): void;
  setSampling(interval: number, processes: boolean): void;
  /** Recording and warnings, which carry on while the window is hidden. */
  setMonitor(monitor: Monitor): void;
  history(range: number, since: number, series: PastSeries[]): Promise<Past>;
  warningsLog(): Promise<Warning[]>;
  onWarning(fn: (w: Warning) => void): void;
  systemInfo(): Promise<SystemInfo>;
  systemServices(): Promise<SystemService[]>;
  endProcess(name: string, pids: number[]): Promise<number>;

  listApps(refresh?: boolean): Promise<InstalledApp[]>;
  icon(kind: Kind, target: string): Promise<string | null>;
  launch(kind: Kind, target: string): Promise<void>;
  pickFile(folder: boolean): Promise<string | null>;
  listGames(): Promise<Game[]>;
  gameCover(id: string): Promise<string | null>;
  power(action: PowerAction): Promise<void>;
  notify(title: string, body: string): Promise<void>;

  updates: {
    /** False if this copy has nowhere to look for new versions. */
    ready(): Promise<boolean>;
    check(byHand: boolean): Promise<NewVersion | null>;
    /** Ends the app when it works. `progress` goes from 0 to 1. */
    install(progress: (part: number) => void): Promise<void>;
  };

  autostart(): Promise<boolean>;
  setAutostart(on: boolean): Promise<void>;
  onWindow(fn: (s: WindowState) => void): void;
  ready(): void;
  minimise(): void;
  toggleMaximise(): void;
  setFullscreen(on: boolean): Promise<void>;
  setGlass(mode: Glass): Promise<boolean>;
  setCloseToTray(on: boolean): void;
  close(): void;
  quit(): void;
}
