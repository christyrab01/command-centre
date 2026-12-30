import { describe, expect, it } from "vitest";
import { starterConfig, starterLibrary } from "./defaults";
import { readConfig, readLibrary } from "./migrate";

describe("reading saved settings", () => {
  it("round-trips a good file", () => {
    const c = starterConfig();
    c.appearance.accent = "#22b8cf";
    c.boards[0].widgets[0].hidden = true;
    expect(readConfig(JSON.parse(JSON.stringify(c)))).toEqual(c);
  });
  it.each([[null], ["text"], [[]], [{ boards: "no" }], [{ boards: [null, { id: 4 }] }]])("survives %j", (bad) => {
    expect(readConfig(bad).boards.length).toBeGreaterThan(0);
  });
  it("replaces only the values that are wrong", () => {
    const c = readConfig({ name: "Sam", active: "nowhere", appearance: { accent: "red;}", glass: "fog", motion: false }, performance: { interval: 1 } });
    expect(c.name).toBe("Sam");
    expect(c.active).toBe("home");
    expect(c.appearance).toMatchObject({ accent: "#35d9f4", glass: "mica", motion: false });
    expect(c.performance.interval).toBe(1000);
  });
});

describe("settings added since", () => {
  it("adds a local audio profile to existing settings", () => {
    const config = readConfig({ version: 4, name: "Sam" });
    expect(config.version).toBe(6);
    expect(config.audio).toEqual(starterConfig().audio);
  });
  it("adds briefing defaults while retaining the person's settings", () => {
    const config = readConfig({ version: 5, briefing: { showOnStartup: false, quoteHistory: ["epictetus-1", "unknown"] } });
    expect(config.version).toBe(6);
    expect(config.briefing).toMatchObject({ showOnStartup: false, speakOnStartup: false, quoteHistory: ["epictetus-1"] });
    expect(config.briefing.sections).toEqual(starterConfig().briefing.sections);
  });
  it("keeps valid audio tracks and clamps unsafe profile settings", () => {
    const saved = starterConfig();
    saved.audio.tracks = [
      { id: "local-track", name: "Theme.ogg", extension: "ogg" },
      { id: "../outside", name: "Nope.mp3", extension: "mp3" },
    ];
    saved.audio.profiles[0].startup.tracks = ["local-track", "../outside", "missing"];
    saved.audio.profiles[0].startup.volume = 140;
    saved.audio.profiles[0].startup.fadeIn = -1;
    const config = readConfig(JSON.parse(JSON.stringify(saved)));
    expect(config.audio.tracks).toEqual([{ id: "local-track", name: "Theme.ogg", extension: "ogg" }]);
    expect(config.audio.profiles[0].startup).toMatchObject({ tracks: ["local-track"], volume: 100, fadeIn: 0 });
  });
  it("fills them in without touching the rest", () => {
    const { updates, ...old } = starterConfig();
    const c = readConfig({ ...old, startup: { openAs: "tray" } });
    expect(c.startup).toMatchObject({ openAs: "tray", atLogin: "unknown" });
    expect(c.updates).toEqual({ check: true });
  });
  it("remembers starting with Windows, and nothing odd", () => {
    expect(readConfig({ startup: { atLogin: "on" }, updates: { check: false } })).toMatchObject({ startup: { openAs: "maximised", atLogin: "on" }, updates: { check: false } });
    expect(readConfig({ startup: { atLogin: "maybe" } }).startup.atLogin).toBe("unknown");
  });
  it("adds safe startup-sequence defaults and validates saved choices", () => {
    expect(readConfig({ startup: { openAs: "tray" } }).startup.sequence).toEqual({
      enabled: true, duration: 6500, particles: true, spokenGreeting: false,
    });
    expect(readConfig({ startup: { sequence: { enabled: false, duration: 7000, particles: false, spokenGreeting: true } } }).startup.sequence)
      .toEqual({ enabled: false, duration: 6500, particles: false, spokenGreeting: true });
  });
  it("moves the old default accent to cyan without changing a chosen color", () => {
    const starter = starterConfig();
    const old = { ...starter, version: 2, appearance: { ...starter.appearance, accent: "#2f8cff" } };
    expect(readConfig(old).appearance.accent).toBe("#35d9f4");
    const chosen = { ...old, appearance: { ...old.appearance, accent: "#22b8cf" } };
    expect(readConfig(chosen).appearance.accent).toBe("#22b8cf");
  });
});

describe("moving up from version 1", () => {
  // The System board exactly as version 0.1.0 saved it.
  const first = () => {
    const spots = "graph 0 0 12 5,graph 12 0 12 5,graph 0 5 8 4,graph 8 5 8 4,graph 16 5 8 4,processes 0 9 12 7,cores 12 9 6 4,storage 12 13 6 3,about 18 9 6 7".split(",").map((s) => s.split(" "));
    const id = (n: number) => `system-${spots[n][0]}-${n}`;
    const system = {
      id: "system", name: "System", icon: "activity", widgets: spots.map(([type], n) => ({ id: id(n), type, options: {} })),
      layouts: { wide: spots.map(([, x, y, w, h], n) => ({ i: id(n), x: +x, y: +y, w: +w, h: +h })) },
    };
    const { monitor, ...rest } = starterConfig();
    return { ...rest, version: 1, boards: [{ ...rest.boards[0], name: "My home" }, system, { id: "mine", name: "Mine", icon: "star", widgets: [], layouts: {} }] };
  };
  it("adds Performance and keeps the person's own boards", () => {
    const c = readConfig(first());
    expect(c.version).toBe(6);
    expect(c.boards.map((b) => b.name)).toEqual(["My home", "Performance", "System", "Mine"]);
    expect(c.boards[2].widgets.map((w) => w.type)).toEqual(["processes", "cores", "graph", "about"]);
    expect(c.monitor.warnings.gpu).toEqual({ on: true, limit: 0 });
    expect(readConfig(JSON.parse(JSON.stringify(c)))).toEqual(c);
  });
  it("leaves a System board the person has changed", () => {
    const old = first();
    old.boards[1].layouts.wide![0].w = 9;
    expect(readConfig(old).boards[2].widgets).toHaveLength(9);
  });
  it("doesn't bring Performance back once it was deleted", () => {
    const c = readConfig(first());
    c.boards.splice(1, 1);
    expect(readConfig(c).boards.map((b) => b.id)).not.toContain("performance");
  });
  it("keeps warning limits sensible", () => {
    const w = readConfig({ version: 2, monitor: { every: 3, warnings: { seconds: 7, cpu: { on: false, limit: 300 }, gpu: { limit: 2 }, drive: { limit: "hot" } } } }).monitor;
    expect(w).toMatchObject({ every: 10, warnings: { seconds: 10, cpu: { on: false, limit: 115 }, gpu: { on: true, limit: 40 }, drive: { limit: 0 } } });
  });
});

describe("reading saved tasks and notes", () => {
  it("keeps good tasks and drops broken ones", () => {
    const l = readLibrary({ tasks: [{ id: "a", text: "Call", due: "2027-01-04" }, { id: "b", text: "Bad date", due: "soon" }, { text: "no id" }, 7], notes: { n: "hi", x: 3 } });
    expect(l.tasks.map((t) => t.text)).toEqual(["Call", "Bad date"]);
    expect(l.tasks[0].due).toBe("2027-01-04");
    expect(l.tasks[1].due).toBeUndefined();
    expect(l.notes).toEqual({ n: "hi" });
    expect(l.lists).toEqual(starterLibrary().lists);
  });
  it("respects an emptied list of lists", () => expect(readLibrary({ lists: [] }).lists).toEqual([]));
  it("keeps valid appointments and drops malformed ones", () => {
    const library = readLibrary({
      appointments: [
        { id: "golf-lesson", title: "Golf lesson", startsAt: 1_800_000_000_000, location: "Club" },
        { id: "../bad", title: "Outside", startsAt: 1_800_000_000_000 },
        { id: "no-time", title: "Missing time" },
      ],
    });
    expect(library.version).toBe(2);
    expect(library.appointments).toEqual([{ id: "golf-lesson", title: "Golf lesson", startsAt: 1_800_000_000_000, location: "Club" }]);
  });
});
