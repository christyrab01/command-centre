import type { Glass, Monitor } from "../bridge";
import type { Layouts } from "../layout";
import type { WidgetInstance } from "../widgets";

export interface Board {
  id: string;
  name: string;
  icon: string;
  widgets: WidgetInstance[];
  layouts: Layouts;
}

/** How the app looks and behaves: config.json */
export interface Config {
  version: 3;
  name: string;
  appearance: { accent: string; glass: Glass; motion: boolean; scale: number };
  /** `atLogin` repeats the Windows start-up entry, because upgrading by hand
   *  removes it. The app puts it back at its next start if this says "on". */
  startup: { openAs: "fullscreen" | "maximised" | "window" | "tray"; atLogin: "unknown" | "on" | "off" };
  updates: { check: boolean };
  performance: { interval: number; background: "live" | "slow" | "pause" };
  monitor: Monitor;
  window: { closeToTray: boolean };
  sidebar: { collapsed: boolean };
  boards: Board[];
  active: string;
}

export interface Task {
  id: string;
  text: string;
  list: string;
  due?: string;
  done: boolean;
  created: number;
  doneAt?: number;
}

/** What the person puts in: library.json */
export interface Library {
  version: 1;
  lists: string[];
  tasks: Task[];
  notes: Record<string, string>;
}
