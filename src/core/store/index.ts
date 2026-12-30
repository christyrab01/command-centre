import { create } from "zustand";
import { bridge, type DocumentName } from "../bridge";
import { COLUMNS, place, type Size, type Slot } from "../layout";
import { definitionOf } from "../registry";
import { starterBoards } from "./defaults";
import { readConfig, readLibrary } from "./migrate";
import type { Board, Config, Library, Task } from "./types";

export type * from "./types";

const newId = () => crypto.randomUUID().slice(0, 8);

/* ---------- how the app looks and behaves ---------- */

interface ConfigActions {
  patch(p: Partial<Config>): void;
  editBoard(id: string, f: (b: Board) => Board): void;
  addBoard(name: string): void;
  removeBoard(id: string): void;
  moveBoard(id: string, by: -1 | 1): void;
  resetBoard(id: string): void;
  addWidget(board: string, type: string): string;
  editWidget(board: string, id: string, p: { title?: string; hidden?: boolean; options?: Record<string, unknown> }): void;
  removeWidget(board: string, id: string): void;
  saveLayout(board: string, size: Size, slots: Slot[]): void;
}

export const useConfig = create<Config & ConfigActions>()((set, get) => ({
  ...readConfig(null),
  patch: (p) => set(p),
  editBoard: (id, f) => set((s) => ({ boards: s.boards.map((b) => (b.id === id ? f(b) : b)) })),
  addBoard(name) {
    const id = newId();
    set((s) => ({ boards: [...s.boards, { id, name, icon: "grid", widgets: [], layouts: { wide: [] } }], active: id }));
  },
  removeBoard: (id) =>
    set((s) => {
      if (s.boards.length < 2) return s;
      const boards = s.boards.filter((b) => b.id !== id);
      return { boards, active: s.active === id ? boards[0].id : s.active };
    }),
  moveBoard: (id, by) =>
    set((s) => {
      const from = s.boards.findIndex((b) => b.id === id);
      const to = from + by;
      if (from < 0 || to < 0 || to >= s.boards.length) return s;
      const boards = [...s.boards];
      [boards[from], boards[to]] = [boards[to], boards[from]];
      return { boards };
    }),
  resetBoard(id) {
    const starter = starterBoards().find((b) => b.id === id);
    get().editBoard(id, (b) => (starter ? { ...starter, name: b.name, icon: b.icon } : { ...b, layouts: { wide: b.layouts.wide } }));
  },
  addWidget(board, type) {
    const id = `${type}-${newId()}`;
    const size = definitionOf(type)!.size;
    get().editBoard(board, (b) => ({
      ...b,
      widgets: [...b.widgets, { id, type, options: {} }],
      layouts: { ...b.layouts, wide: [...(b.layouts.wide ?? []), place(b.layouts.wide ?? [], { i: id, x: 0, y: 0, w: size.w, h: size.h }, COLUMNS.wide)] },
    }));
    return id;
  },
  editWidget: (board, id, p) =>
    get().editBoard(board, (b) => ({
      ...b,
      widgets: b.widgets.map((w) => (w.id === id ? { ...w, ...p, options: { ...w.options, ...p.options } } : w)),
    })),
  removeWidget: (board, id) =>
    get().editBoard(board, (b) => ({
      ...b,
      widgets: b.widgets.filter((w) => w.id !== id),
      layouts: Object.fromEntries(Object.entries(b.layouts).map(([k, v]) => [k, v.filter((s) => s.i !== id)])),
    })),
  saveLayout: (board, size, slots) =>
    get().editBoard(board, (b) => {
      // Hidden widgets keep the place they had, ready for when they return.
      const kept = (b.layouts[size] ?? []).filter((s) => !slots.some((x) => x.i === s.i));
      return { ...b, layouts: { ...b.layouts, [size]: [...slots, ...kept] } };
    }),
}));

export const configOnly = (s: Config): Config => {
  const { version, name, audio, appearance, startup, briefing, updates, performance, monitor, window, sidebar, boards, active } = s;
  return { version, name, audio, appearance, startup, briefing, updates, performance, monitor, window, sidebar, boards, active };
};

/* ---------- what the person puts in ---------- */

interface LibraryActions {
  addTask(text: string, list: string, due?: string): void;
  editTask(id: string, p: Partial<Task>): void;
  restoreTasks(t: Task[]): void;
  removeTasks(ids: string[]): void;
  addAppointment(title: string, startsAt: number, location?: string): void;
  editAppointment(id: string, patch: Partial<Pick<Library["appointments"][number], "title" | "startsAt" | "location">>): void;
  removeAppointment(id: string): void;
  setLists(lists: string[]): void;
  setNote(id: string, text: string): void;
}

export const useLibrary = create<Library & LibraryActions>()((set) => ({
  ...readLibrary(null),
  addTask: (text, list, due) =>
    set((s) => ({ tasks: [...s.tasks, { id: newId(), text, list, done: false, created: Date.now(), ...(due && { due }) }] })),
  editTask: (id, p) => set((s) => ({ tasks: s.tasks.map((t) => (t.id === id ? { ...t, ...p } : t)) })),
  restoreTasks: (t) => set((s) => ({ tasks: [...s.tasks, ...t] })),
  removeTasks: (ids) => set((s) => ({ tasks: s.tasks.filter((t) => !ids.includes(t.id)) })),
  addAppointment: (title, startsAt, location) =>
    set((s) => ({ appointments: [...s.appointments, { id: newId(), title, startsAt, ...(location && { location }) }] })),
  editAppointment: (id, patch) =>
    set((s) => ({ appointments: s.appointments.map((appointment) => (appointment.id === id ? { ...appointment, ...patch } : appointment)) })),
  removeAppointment: (id) => set((s) => ({ appointments: s.appointments.filter((appointment) => appointment.id !== id) })),
  setLists: (lists) => set({ lists }),
  setNote: (id, text) => set((s) => ({ notes: { ...s.notes, [id]: text } })),
}));

/* ---------- saving ---------- */

const savers: (() => Promise<void>)[] = [];
/** Writes anything still waiting, for when the app is about to close. */
export const saveNow = () => Promise.all(savers.map((save) => save()));

/** Saves a moment after the last change, and at once when the window goes. */
function autosave<T>(name: DocumentName, watch: (f: (s: T) => void) => void, pick: (s: T) => unknown, failed: (e: unknown) => void) {
  let timer = 0;
  let waiting: T | null = null;
  const save = async () => {
    clearTimeout(timer);
    if (waiting === null) return;
    const value = pick(waiting);
    waiting = null;
    await bridge.save(name, value).catch(failed);
  };
  savers.push(save);
  watch((s) => {
    waiting = s;
    clearTimeout(timer);
    timer = window.setTimeout(save, 350);
  });
  window.addEventListener("blur", save);
  window.addEventListener("pagehide", save);
}

export async function openStores(failed: (e: unknown) => void) {
  const [config, library] = await Promise.all([bridge.load("config"), bridge.load("library")]);
  useConfig.setState(readConfig(config));
  useLibrary.setState(readLibrary(library));
  autosave<Config>("config", (f) => useConfig.subscribe(f), configOnly, failed);
  autosave<Library>("library", (f) => useLibrary.subscribe(f), ({ version, lists, tasks, appointments, notes }) => ({ version, lists, tasks, appointments, notes }), failed);
  // The first run writes a file straight away, so the next start knows.
  if (!config) await bridge.save("config", configOnly(useConfig.getState())).catch(failed);
}
