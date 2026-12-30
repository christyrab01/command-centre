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

export interface AudioTrack {
  id: string;
  name: string;
  extension: "mp3" | "wav" | "ogg";
}

export interface AudioChannel {
  enabled: boolean;
  tracks: string[];
  volume: number;
  fadeIn: number;
  fadeOut: number;
  shuffle: boolean;
}

export interface AudioProfile {
  id: string;
  name: string;
  startup: AudioChannel;
  ambient: AudioChannel;
  notifications: AudioChannel;
  interfaceSounds: boolean;
  interfaceVolume: number;
  muteWhenGameLaunched: boolean;
}

export type BriefingCategory = "golf" | "business" | "fitness" | "discipline" | "personal-development";
export type BriefingSection = "quote" | "weather" | "appointments" | "tasks" | "priorities";

export interface DailyBriefingSettings {
  showOnStartup: boolean;
  speakOnStartup: boolean;
  sections: Record<BriefingSection, boolean>;
  categories: BriefingCategory[];
  priorities: [string, string, string];
  lastShownDay: string;
  quoteDay: string;
  quoteId: string;
  quoteHistory: string[];
}

/** How the app looks and behaves: config.json */
export interface Config {
  version: 6;
  name: string;
  audio: {
    enabled: boolean;
    activeProfile: string;
    tracks: AudioTrack[];
    profiles: AudioProfile[];
  };
  appearance: { accent: string; glass: Glass; motion: boolean; scale: number };
  /** `atLogin` repeats the Windows start-up entry, because upgrading by hand
   *  removes it. The app puts it back at its next start if this says "on". */
  startup: {
    openAs: "fullscreen" | "maximised" | "window" | "tray";
    atLogin: "unknown" | "on" | "off";
    sequence: { enabled: boolean; duration: 5000 | 6500 | 8000; particles: boolean; spokenGreeting: boolean };
  };
  briefing: DailyBriefingSettings;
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

export interface Appointment {
  id: string;
  title: string;
  startsAt: number;
  location?: string;
}

/** What the person puts in: library.json */
export interface Library {
  version: 2;
  lists: string[];
  tasks: Task[];
  appointments: Appointment[];
  notes: Record<string, string>;
}
