import { describe, expect, it } from "vitest";
import { COLUMNS, derive, place, resolve, rowHeight, ROWS, GAP, type Slot } from "./layout";
import { starterBoards } from "./store/defaults";

const overlap = (l: Slot[]) => l.some((a, i) => l.some((b, j) => i < j && a.x < b.x + b.w && b.x < a.x + a.w && a.y < b.y + b.h && b.y < a.y + a.h));

describe("starter boards", () => {
  for (const b of starterBoards()) {
    const wide = b.layouts.wide!;
    it(`${b.name} fills one screen exactly, with no gaps or overlaps`, () => {
      expect(overlap(wide)).toBe(false);
      expect(wide.every((s) => s.x + s.w <= COLUMNS.wide && s.y + s.h <= ROWS)).toBe(true);
      expect(wide.reduce((n, s) => n + s.w * s.h, 0)).toBe(COLUMNS.wide * ROWS);
    });
    it(`${b.name} still fits a small window`, () => {
      for (const size of ["medium", "narrow"] as const) {
        const l = derive(wide, size);
        expect(l).toHaveLength(wide.length);
        expect(overlap(l)).toBe(false);
        expect(l.every((s) => s.x + s.w <= COLUMNS[size])).toBe(true);
      }
    });
  }
});

describe("placing widgets", () => {
  it("uses the first gap that fits", () => {
    const l = [{ i: "a", x: 0, y: 0, w: 10, h: 4 }, { i: "b", x: 14, y: 0, w: 10, h: 4 }];
    expect(place(l, { i: "c", x: 0, y: 0, w: 4, h: 2 }, 24)).toMatchObject({ x: 10, y: 0 });
    expect(place(l, { i: "c", x: 0, y: 0, w: 6, h: 2 }, 24)).toMatchObject({ x: 0, y: 4 });
  });
  it("shows exactly the widgets on the board", () => {
    const shown = [{ id: "a", w: 6, h: 3 }, { id: "new", w: 6, h: 3 }];
    const l = resolve({ wide: [{ i: "a", x: 2, y: 1, w: 9, h: 4 }, { i: "gone", x: 12, y: 0, w: 5, h: 5 }] }, "wide", shown);
    expect(l.map((s) => s.i)).toEqual(["a", "new"]);
    expect(l[0]).toMatchObject({ x: 2, w: 9 });
  });
  it("fits 16 rows on a full-screen 1440p display", () => {
    const h = 1440 - 52;
    expect(rowHeight(h, "wide") * ROWS + GAP * (ROWS + 1)).toBeLessThanOrEqual(h + 0.2);
  });
  it("fits the Home grid beneath its console header on a scaled 1440p window", () => {
    const h = 1152 - 52 - 222;
    expect(rowHeight(h, "wide", 36) * ROWS + GAP * (ROWS + 1)).toBeLessThanOrEqual(h + 0.2);
  });
});
