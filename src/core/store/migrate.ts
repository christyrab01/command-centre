/**
 * Turns whatever was on disk into a valid document. Files can be old, edited
 * by hand or imported, so nothing is trusted: anything missing or of the
 * wrong kind falls back to the starter value.
 *
 * When the shape changes, raise `version` and convert older ones here first.
 */
import type { Slot } from "../layout";
import { BRIEFING_CATEGORIES, BRIEFING_QUOTES } from "../briefing";
import { performanceBoard, starterConfig, starterLibrary, systemBoard } from "./defaults";
import type { Appointment, AudioChannel, AudioProfile, AudioTrack, Board, Config, Library, Task } from "./types";

type Bag = Record<string, unknown>;
const isBag = (v: unknown): v is Bag => typeof v === "object" && v !== null && !Array.isArray(v);
const list = (v: unknown): unknown[] => (Array.isArray(v) ? v : []);
const text = (v: unknown): v is string => typeof v === "string";
const whole = (v: unknown): v is number => Number.isInteger(v) && (v as number) >= 0;

/** Milliseconds between live readings the person can choose from. */
export const RATES = [500, 1000, 2000, 5000, 10_000];

/** Keeps saved values whose type matches the starter's. */
function overlay<T extends object>(base: T, saved: unknown): T {
  if (!isBag(saved)) return base;
  const out = { ...base } as Bag;
  for (const [k, v] of Object.entries(base)) {
    const s = saved[k];
    if (isBag(v)) out[k] = overlay(v, s);
    else if (!Array.isArray(v) && typeof s === typeof v) out[k] = s;
  }
  return out as T;
}
const oneOf = <T,>(value: T, allowed: readonly T[], fallback: T) => (allowed.includes(value) ? value : fallback);
const clamp = (value: unknown, min: number, max: number, fallback: number) =>
  typeof value === "number" && Number.isFinite(value) ? Math.min(max, Math.max(min, value)) : fallback;

function readAudio(saved: unknown, base: Config["audio"]): Config["audio"] {
  const source = isBag(saved) ? saved : {};
  const validTracks: AudioTrack[] = list(source.tracks)
    .filter(isBag)
    .filter((track) => text(track.id) && /^[a-z0-9-]{1,80}$/i.test(track.id) && text(track.name) && text(track.extension) && ["mp3", "wav", "ogg"].includes(track.extension))
    .map((track) => ({ id: track.id as string, name: (track.name as string).slice(0, 240), extension: track.extension as AudioTrack["extension"] }));
  const tracks = validTracks.filter((track, index) => validTracks.findIndex((other) => other.id === track.id) === index);
  const trackIds = new Set(tracks.map((track) => track.id));
  const channel = (value: unknown, fallback: AudioChannel): AudioChannel => {
    const savedChannel = isBag(value) ? value : {};
    return {
      enabled: typeof savedChannel.enabled === "boolean" ? savedChannel.enabled : fallback.enabled,
      tracks: [...new Set(list(savedChannel.tracks).filter((id): id is string => text(id) && trackIds.has(id)))],
      volume: clamp(savedChannel.volume, 0, 100, fallback.volume),
      fadeIn: clamp(savedChannel.fadeIn, 0, 5000, fallback.fadeIn),
      fadeOut: clamp(savedChannel.fadeOut, 0, 5000, fallback.fadeOut),
      shuffle: typeof savedChannel.shuffle === "boolean" ? savedChannel.shuffle : fallback.shuffle,
    };
  };
  const profiles: AudioProfile[] = list(source.profiles)
    .filter(isBag)
    .filter((profile) => text(profile.id) && /^[a-z0-9-]{1,80}$/i.test(profile.id))
    .map((profile) => {
      const defaults = base.profiles[0];
      return {
        id: profile.id as string,
        name: ((text(profile.name) && profile.name.trim()) ? profile.name.trim() : defaults.name).slice(0, 40),
        startup: channel(profile.startup, defaults.startup),
        ambient: channel(profile.ambient, defaults.ambient),
        notifications: channel(profile.notifications, defaults.notifications),
        interfaceSounds: typeof profile.interfaceSounds === "boolean" ? profile.interfaceSounds : defaults.interfaceSounds,
        interfaceVolume: clamp(profile.interfaceVolume, 0, 100, defaults.interfaceVolume),
        muteWhenGameLaunched: typeof profile.muteWhenGameLaunched === "boolean" ? profile.muteWhenGameLaunched : defaults.muteWhenGameLaunched,
      };
    });
  const uniqueProfiles = profiles.filter((profile, index) => profiles.findIndex((other) => other.id === profile.id) === index);
  const validProfiles = uniqueProfiles.length ? uniqueProfiles : base.profiles;
  const activeProfile = text(source.activeProfile) && validProfiles.some((profile) => profile.id === source.activeProfile)
    ? source.activeProfile
    : validProfiles[0].id;
  return {
    enabled: typeof source.enabled === "boolean" ? source.enabled : base.enabled,
    activeProfile,
    tracks,
    profiles: validProfiles,
  };
}

function slots(v: unknown): Slot[] {
  return list(v).filter((s): s is Slot & Bag => isBag(s) && text(s.i) && [s.x, s.y, s.w, s.h].every(whole) && Number(s.w) > 0 && Number(s.h) > 0)
    .map(({ i, x, y, w, h }) => ({ i, x, y, w, h }));
}

function board(v: unknown): Board | null {
  if (!isBag(v) || !text(v.id) || !text(v.name)) return null;
  const layouts = isBag(v.layouts) ? v.layouts : {};
  return {
    id: v.id,
    name: v.name,
    icon: text(v.icon) ? v.icon : "grid",
    widgets: list(v.widgets).filter(isBag).filter((w) => text(w.id) && text(w.type)).map((w) => ({
      id: String(w.id),
      type: String(w.type),
      options: isBag(w.options) ? w.options : {},
      ...(text(w.title) && { title: w.title }),
      ...(w.hidden === true && { hidden: true }),
    })),
    layouts: {
      ...(layouts.wide ? { wide: slots(layouts.wide) } : {}),
      ...(layouts.medium ? { medium: slots(layouts.medium) } : {}),
      ...(layouts.narrow ? { narrow: slots(layouts.narrow) } : {}),
    },
  };
}

/** The System board as version 1 shipped it: type and place of each widget. */
const FIRST_SYSTEM = "graph 0 0 12 5,graph 12 0 12 5,graph 0 5 8 4,graph 8 5 8 4,graph 16 5 8 4,processes 0 9 12 7,cores 12 9 6 4,storage 12 13 6 3,about 18 9 6 7";

/** Version 2 added the Performance board. It goes in after Home. The old
 *  System board is only replaced if the person never changed it. */
function addPerformance(boards: Board[]): Board[] {
  if (boards.some((b) => b.id === "performance")) return boards;
  const untouched = (b: Board) =>
    b.id === "system" && !b.widgets.some((w) => w.hidden || w.title) &&
    b.widgets.map((w) => { const s = b.layouts.wide?.find((x) => x.i === w.id); return s ? `${w.type} ${s.x} ${s.y} ${s.w} ${s.h}` : ""; }).join() === FIRST_SYSTEM;
  const next = boards.map((b) => (untouched(b) ? { ...systemBoard(), name: b.name } : b));
  next.splice(1, 0, performanceBoard());
  return next;
}

function readBriefing(saved: unknown, base: Config["briefing"]): Config["briefing"] {
  const source = isBag(saved) ? saved : {};
  const sections = isBag(source.sections) ? source.sections : {};
  const allowedQuotes = new Set(BRIEFING_QUOTES.map((quote) => quote.id));
  const validDay = (value: unknown) => text(value) && /^\d{4}-\d\d-\d\d$/.test(value) ? value : "";
  const categories = [...new Set(list(source.categories).filter((value): value is Config["briefing"]["categories"][number] =>
    typeof value === "string" && BRIEFING_CATEGORIES.includes(value as Config["briefing"]["categories"][number]),
  ))];
  const priorities = (Array.isArray(source.priorities) ? source.priorities : base.priorities)
    .slice(0, 3).map((value) => text(value) ? value.slice(0, 160) : "");
  while (priorities.length < 3) priorities.push("");
  return {
    showOnStartup: typeof source.showOnStartup === "boolean" ? source.showOnStartup : base.showOnStartup,
    speakOnStartup: typeof source.speakOnStartup === "boolean" ? source.speakOnStartup : base.speakOnStartup,
    sections: {
      quote: typeof sections.quote === "boolean" ? sections.quote : base.sections.quote,
      weather: typeof sections.weather === "boolean" ? sections.weather : base.sections.weather,
      appointments: typeof sections.appointments === "boolean" ? sections.appointments : base.sections.appointments,
      tasks: typeof sections.tasks === "boolean" ? sections.tasks : base.sections.tasks,
      priorities: typeof sections.priorities === "boolean" ? sections.priorities : base.sections.priorities,
    },
    categories: categories.length ? categories : base.categories,
    priorities: priorities as [string, string, string],
    lastShownDay: validDay(source.lastShownDay),
    quoteDay: validDay(source.quoteDay),
    quoteId: text(source.quoteId) && allowedQuotes.has(source.quoteId) ? source.quoteId : "",
    quoteHistory: [...new Set(list(source.quoteHistory).filter((id): id is string => text(id) && allowedQuotes.has(id)))].slice(-60),
  };
}

export function readConfig(saved: unknown): Config {
  const base = starterConfig();
  const c = overlay(base, saved);
  c.audio = readAudio(isBag(saved) ? saved.audio : null, base.audio);
  const previousDefaultAccent =
    isBag(saved) && typeof saved.version === "number" && saved.version < 3 &&
    isBag(saved.appearance) && saved.appearance.accent === "#2f8cff";
  const boards = isBag(saved) ? list(saved.boards).map(board).filter((b) => b !== null) : [];
  const old = isBag(saved) && saved.version === 1;
  c.boards = !boards.length ? base.boards : old ? addPerformance(boards) : boards;
  c.active = c.boards.some((b) => b.id === c.active) ? c.active : c.boards[0].id;
  c.appearance.accent = /^#[0-9a-f]{6}$/i.test(c.appearance.accent) ? c.appearance.accent : base.appearance.accent;
  if (previousDefaultAccent) c.appearance.accent = base.appearance.accent;
  c.appearance.glass = oneOf(c.appearance.glass, ["mica", "acrylic", "solid"], "mica");
  c.appearance.scale = Math.min(1.4, Math.max(0.8, c.appearance.scale));
  c.startup.openAs = oneOf(c.startup.openAs, ["fullscreen", "maximised", "window", "tray"], "maximised");
  c.startup.atLogin = oneOf(c.startup.atLogin, ["unknown", "on", "off"], "unknown");
  c.startup.sequence.duration = oneOf(c.startup.sequence.duration, [5000, 6500, 8000], 6500);
  c.briefing = readBriefing(isBag(saved) ? saved.briefing : null, base.briefing);
  c.performance.interval = oneOf(c.performance.interval, RATES, 1000);
  c.performance.background = oneOf(c.performance.background, ["live", "slow", "pause"], "slow");
  const { warnings } = c.monitor;
  c.monitor.every = oneOf(c.monitor.every, [5, 10, 30, 60], 10);
  warnings.seconds = oneOf(warnings.seconds, [5, 10, 30, 60], 10);
  for (const part of ["cpu", "gpu", "drive"] as const) {
    const { limit } = warnings[part];
    warnings[part].limit = limit > 0 ? Math.min(115, Math.max(40, Math.round(limit))) : 0;
  }
  c.version = 6;
  return c;
}

export function readLibrary(saved: unknown): Library {
  const base = starterLibrary();
  if (!isBag(saved)) return base;
  const tasks = list(saved.tasks).filter(isBag).filter((t) => text(t.id) && text(t.text)).map((t): Task => ({
    id: String(t.id),
    text: String(t.text),
    list: text(t.list) ? t.list : "",
    done: t.done === true,
    created: typeof t.created === "number" ? t.created : 0,
    ...(text(t.due) && /^\d{4}-\d\d-\d\d$/.test(t.due) && { due: t.due }),
    ...(typeof t.doneAt === "number" && { doneAt: t.doneAt }),
  }));
  const appointments: Appointment[] = list(saved.appointments)
    .filter(isBag)
    .filter((appointment) => text(appointment.id) && /^[a-z0-9-]{1,80}$/i.test(appointment.id) &&
      text(appointment.title) && appointment.title.trim() && typeof appointment.startsAt === "number" && Number.isFinite(appointment.startsAt) && appointment.startsAt > 0)
    .map((appointment) => ({
      id: appointment.id as string,
      title: (appointment.title as string).trim().slice(0, 200),
      startsAt: appointment.startsAt as number,
      ...(text(appointment.location) && appointment.location.trim() && { location: appointment.location.trim().slice(0, 160) }),
    }));
  return {
    version: 2,
    lists: Array.isArray(saved.lists) ? saved.lists.filter(text) : base.lists,
    tasks,
    appointments,
    notes: isBag(saved.notes) ? Object.fromEntries(Object.entries(saved.notes).filter((e): e is [string, string] => text(e[1]))) : {},
  };
}
