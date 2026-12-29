import { describe, expect, it } from "vitest";
import { niceTicks, timeTicks } from "../ui/PastChart";
import type { Past, Reading } from "./bridge";
import { bytes, hertz } from "./format";
import { memoryKit, shortName } from "./hardware";
import { LIVE } from "./live";
import { EMPTY, merge } from "./past";

const past = (at: number[], v: (number | null)[]): Past => ({ step: 1, at, average: { cpu: v }, peak: { cpu: v } });

describe("joining new history to old", () => {
  it("replaces the point that was still filling up", () => {
    const m = merge(past([10, 11, 12], [1, 2, 3]), past([12, 13], [9, 4]), 0);
    expect(m.at).toEqual([10, 11, 12, 13]);
    expect(m.average.cpu).toEqual([1, 2, 9, 4]);
  });
  it("lets old points go", () => expect(merge(past([10, 11, 12], [1, 2, 3]), past([13], [4]), 12).average.cpu).toEqual([3, 4]));
  it("copes with nothing new, nothing old, or everything old", () => {
    expect(merge(past([10, 11], [1, 2]), past([], []), 11).at).toEqual([11]);
    expect(merge(EMPTY, past([5], [1]), 0).at).toEqual([5]);
    expect(merge(past([10, 11], [1, 2]), past([90], [3]), 80)).toEqual(past([90], [3]));
  });
});

describe("the live figure beside a graph", () => {
  const r = { cpu: 12, cpuTemp: null, memUsed: 8, memTotal: 32, netDown: 5, gpu: { usage: 40, memUsed: 3, memTotal: 12, temperature: null } } as unknown as Reading;
  it("matches what the history keeps", () => {
    expect([LIVE.cpu(r), LIVE.memory(r), LIVE.gpu(r), LIVE.vram(r), LIVE.down(r)]).toEqual([12, 25, 40, 25, 5]);
  });
  it("is empty, never zero, when a sensor is missing", () => {
    expect([LIVE.cpuTemp(r), LIVE.gpuTemp(r), LIVE.gpu({ ...r, gpu: null }), LIVE.vram({ ...r, gpu: null }), LIVE.memory({ ...r, memTotal: 0 })]).toEqual([null, null, null, null, null]);
  });
});

describe("axis labels", () => {
  it("uses round numbers that cover the top", () => {
    expect(niceTicks(100)).toEqual([0, 25, 50, 75, 100]);
    expect(niceTicks(5200)).toEqual([0, 2000, 4000, 6000]);
    for (const top of [0.3, 1, 7, 93, 125000, 4.1e7]) expect(niceTicks(top).at(-1)).toBeGreaterThanOrEqual(top);
  });
  it("puts times on round minutes and days", () => {
    const end = new Date(2026, 11, 29, 20, 47, 13).getTime() / 1000;
    expect(timeTicks(end - 300, end).map((t) => t[1])).toEqual(["20:43", "20:44", "20:45", "20:46", "20:47"]);
    expect(timeTicks(end - 3600, end)[0][1]).toBe("19:50");
    expect(timeTicks(end - 86_400, end).map((t) => t[1])).toEqual(["00:00", "04:00", "08:00", "12:00", "16:00", "20:00"]);
    expect(timeTicks(end - 604_800, end)).toHaveLength(7);
  });
});

describe("hardware names", () => {
  it("shortens them", () => {
    expect(shortName("AMD Ryzen 7 7800X3D 8-Core Processor            ")).toBe("AMD Ryzen 7 7800X3D");
    expect(shortName("AMD Ryzen 7 5700G with Radeon Graphics")).toBe("AMD Ryzen 7 5700G");
    expect(shortName("Intel(R) Core(TM) i7-12700K CPU @ 3.60GHz")).toBe("Intel Core i7-12700K");
  });
  it("describes the memory kit", () => {
    const stick = (size: number) => ({ size: size * 1024 ** 3, kind: "DDR5", speed: 6000, maker: "", part: "" });
    const pc = (memory: object[]) => ({ board: { memory } }) as never;
    expect(memoryKit(pc([stick(16), stick(16)]))).toBe("2 × 16 GB DDR5 at 6000 MT/s");
    expect(memoryKit(pc([stick(32), stick(8)]))).toBe("32 GB + 8.0 GB DDR5 at 6000 MT/s");
    expect(memoryKit(pc([]))).toBeNull();
  });
  it("writes clock speeds", () => expect([hertz(4823), hertz(210), bytes(12 * 1024 ** 3, 3)]).toEqual(["4.82 GHz", "210 MHz", "12 GB"]));
});
