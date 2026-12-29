/**
 * Live readings, kept outside React. A new reading once a second must not
 * re-render the page: numbers subscribe to the one value they show, and
 * traces draw straight from the history below.
 */
import { useSyncExternalStore } from "react";
import { bridge, type Drive, type ProcessGroup, type Reading } from "./bridge";

export const HISTORY = 120;
export type Series = "cpu" | "memory" | "gpu" | "down" | "up" | "read" | "write";

const history: Record<Series, number[]> = { cpu: [], memory: [], gpu: [], down: [], up: [], read: [], write: [] };
export const times: number[] = [];
export const seriesOf = (s: Series): readonly number[] => history[s];

let reading: Reading | null = null;
let drives: Drive[] = [];
let processes: ProcessGroup[] | null = null;
const listeners = new Set<() => void>();
const tell = () => listeners.forEach((f) => f());

export function subscribe(fn: () => void) {
  listeners.add(fn);
  return () => void listeners.delete(fn);
}

function push(list: number[], value: number) {
  list.push(value);
  if (list.length > HISTORY) list.shift();
}

export function startReadings() {
  bridge.onReading((r) => {
    reading = r;
    if (r.drives) drives = r.drives;
    push(times, r.at);
    push(history.cpu, r.cpu);
    push(history.memory, r.memTotal ? (r.memUsed / r.memTotal) * 100 : 0);
    push(history.gpu, r.gpu?.usage ?? NaN); // a gap, not a false zero
    push(history.down, r.netDown);
    push(history.up, r.netUp);
    push(history.read, r.diskRead);
    push(history.write, r.diskWrite);
    tell();
  });
  bridge.onProcesses((p) => {
    processes = p;
    tell();
  });
}

/** Re-renders only when the picked value changes, so pick something small
 *  and rounded: `useReading((r) => Math.round(r.cpu))`. */
export function useReading<T extends string | number | boolean | null>(pick: (r: Reading) => T): T | null {
  return useSyncExternalStore(subscribe, () => (reading ? pick(reading) : null));
}
export const useDrives = () => useSyncExternalStore(subscribe, () => drives);
export const useProcesses = () => useSyncExternalStore(subscribe, () => processes);
export const latest = () => reading;
