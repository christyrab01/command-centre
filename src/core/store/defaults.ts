import type { Slot } from "../layout";
import type { WidgetInstance } from "../widgets";
import type { Board, Config, Library } from "./types";

type Spot = [type: string, x: number, y: number, w: number, h: number, options?: Record<string, unknown>, title?: string];

function board(id: string, name: string, icon: string, spots: Spot[]): Board {
  const widgets: WidgetInstance[] = [];
  const wide: Slot[] = [];
  spots.forEach(([type, x, y, w, h, options = {}, title], n) => {
    const i = `${id}-${type}-${n}`;
    widgets.push({ id: i, type, options, ...(title && { title }) });
    wide.push({ i, x, y, w, h });
  });
  return { id, name, icon, widgets, layouts: { wide } };
}

export const performanceBoard = (): Board =>
  board("performance", "Performance", "activity", [
    ["processor", 0, 0, 8, 5],
    ["graphics", 8, 0, 8, 5],
    ["temperatures", 16, 0, 8, 5],
    ["history", 0, 5, 12, 7, { view: "load", range: 300 }],
    ["history", 12, 5, 12, 7, { view: "temperature", range: 3600 }],
    ["memory", 0, 12, 8, 4],
    ["graph", 8, 12, 8, 4, { metric: "network" }],
    ["storage", 16, 12, 8, 4],
  ]);

/** Programs and hardware. The live graphs are on Performance. */
export const systemBoard = (): Board =>
  board("system", "System", "computer", [
    ["processes", 0, 0, 12, 16],
    ["cores", 12, 0, 12, 4],
    ["graph", 12, 4, 12, 4, { metric: "disk" }],
    ["about", 12, 8, 12, 8],
  ]);

/** The boards the app ships with. "Reset this board" returns to these. */
export const starterBoards = (): Board[] => [
  board("home", "Home", "home", [
    ["now", 0, 0, 10, 5],
    ["launcher", 0, 5, 10, 4],
    ["games", 0, 9, 10, 7],
    ["vitals", 10, 0, 8, 5],
    ["tasks", 10, 5, 8, 7],
    ["notes", 10, 12, 8, 4],
    ["weather", 18, 0, 6, 4],
    ["calendar", 18, 4, 6, 6],
    ["storage", 18, 10, 6, 3],
    ["quick", 18, 13, 6, 3],
  ]),
  performanceBoard(),
  systemBoard(),
  board("games", "Games", "gamepad", [
    ["games", 0, 0, 16, 16],
    ["graph", 16, 0, 8, 5, { metric: "gpu" }],
    ["vitals", 16, 5, 8, 5],
    ["launcher", 16, 10, 8, 6],
  ]),
  board("plan", "Plan", "list", [
    ["tasks", 0, 0, 9, 16],
    ["calendar", 9, 0, 8, 9],
    ["timer", 9, 9, 8, 7],
    ["notes", 17, 0, 7, 16],
  ]),
];

// This code is public, so nothing personal belongs in the starter settings.
export const starterConfig = (): Config => ({
  version: 6,
  name: "",
  audio: {
    enabled: true,
    activeProfile: "cinematic",
    tracks: [],
    profiles: [{
      id: "cinematic",
      name: "Cinematic",
      startup: { enabled: true, tracks: [], volume: 45, fadeIn: 1000, fadeOut: 900, shuffle: false },
      ambient: { enabled: false, tracks: [], volume: 25, fadeIn: 1800, fadeOut: 1200, shuffle: true },
      notifications: { enabled: false, tracks: [], volume: 40, fadeIn: 100, fadeOut: 250, shuffle: true },
      interfaceSounds: false,
      interfaceVolume: 12,
      muteWhenGameLaunched: true,
    }],
  },
  appearance: { accent: "#35d9f4", glass: "mica", motion: true, scale: 1 },
  startup: {
    openAs: "maximised",
    atLogin: "unknown",
    sequence: { enabled: true, duration: 6500, particles: true, spokenGreeting: false },
  },
  briefing: {
    showOnStartup: true,
    speakOnStartup: false,
    sections: { quote: true, weather: true, appointments: true, tasks: true, priorities: true },
    categories: ["golf", "business", "fitness", "discipline", "personal-development"],
    priorities: ["", "", ""],
    lastShownDay: "",
    quoteDay: "",
    quoteId: "",
    quoteHistory: [],
  },
  updates: { check: true },
  performance: { interval: 1000, background: "slow" },
  monitor: {
    record: true,
    every: 10,
    warnings: { notify: true, seconds: 10, cpu: { on: true, limit: 0 }, gpu: { on: true, limit: 0 }, drive: { on: true, limit: 0 } },
  },
  window: { closeToTray: false },
  sidebar: { collapsed: false },
  boards: starterBoards(),
  active: "home",
});

export const starterLibrary = (): Library => ({
  version: 2,
  lists: ["Work", "Personal", "Ideas"],
  tasks: [],
  appointments: [],
  notes: {},
});
