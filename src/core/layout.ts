/**
 * Where widgets sit. The board is designed once for a wide window (24
 * columns, 16 rows: exactly one 1440p screen). Narrower windows get a layout
 * worked out from it, until the person rearranges that size too.
 */
export type Size = "wide" | "medium" | "narrow";
export interface Slot { i: string; x: number; y: number; w: number; h: number }
export type Layouts = Partial<Record<Size, Slot[]>>;

export const COLUMNS: Record<Size, number> = { wide: 24, medium: 12, narrow: 6 };
export const ROWS = 16;
export const GAP = 14;

export const sizeFor = (width: number): Size => (width >= 1420 ? "wide" : width >= 820 ? "medium" : "narrow");

const reading = (a: Slot, b: Slot) => a.y - b.y || a.x - b.x;
const hits = (a: Slot, b: Slot) => a.x < b.x + b.w && b.x < a.x + a.w && a.y < b.y + b.h && b.y < a.y + a.h;

/** Puts a slot in the first gap it fits, reading left to right, top down. */
export function place(slots: Slot[], item: Slot, columns: number): Slot {
  const w = Math.min(item.w, columns);
  for (let y = 0; ; y++) {
    for (let x = 0; x + w <= columns; x++) {
      const at = { ...item, w, x, y };
      if (!slots.some((s) => hits(s, at))) return at;
    }
  }
}

/** Half or full width reads better in a small window than odd fractions. */
function narrowed(w: number, columns: number) {
  if (columns === COLUMNS.narrow) return columns;
  return w >= 11 ? columns : columns / 2;
}

export function derive(wide: Slot[], size: Size): Slot[] {
  if (size === "wide") return wide;
  const columns = COLUMNS[size];
  return [...wide].sort(reading).reduce<Slot[]>((done, s) => {
    done.push(place(done, { ...s, w: narrowed(s.w, columns) }, columns));
    return done;
  }, []);
}

/** The layout to show: saved if there is one, otherwise derived, holding
 *  exactly the widgets that are on the board. */
export function resolve(layouts: Layouts, size: Size, shown: { id: string; w: number; h: number }[]): Slot[] {
  const base = layouts[size] ?? derive(layouts.wide ?? [], size);
  const ids = new Set(shown.map((s) => s.id));
  const slots = base.filter((s) => ids.has(s.i));
  for (const s of shown) {
    if (!slots.some((x) => x.i === s.id)) {
      const w = size === "wide" ? s.w : narrowed(s.w, COLUMNS[size]);
      slots.push(place(slots, { i: s.id, x: 0, y: 0, w, h: s.h }, COLUMNS[size]));
    }
  }
  return slots;
}

/** Row height that makes a full board fill the window, within reason. */
export function rowHeight(height: number, size: Size, wideMinimum = 50): number {
  const fit = (height - GAP * (ROWS + 1)) / ROWS;
  return size === "wide" ? Math.round(Math.min(100, Math.max(wideMinimum, fit)) * 100) / 100 : 56;
}
