/** What this PC is made of. It doesn't change while the app runs, so it is
 *  asked for once and shared. */
import { useSyncExternalStore } from "react";
import { bridge, type SystemInfo } from "./bridge";
import { bytes } from "./format";

let info: SystemInfo | null = null;
let asked = false;
const listeners = new Set<() => void>();

export function useHardware(): SystemInfo | null {
  return useSyncExternalStore(
    (fn) => {
      listeners.add(fn);
      if (!asked) {
        asked = true;
        bridge.systemInfo().then((i) => { info = i; listeners.forEach((f) => f()); }, () => { asked = false; });
      }
      return () => void listeners.delete(fn);
    },
    () => info,
  );
}

/** "AMD Ryzen 7 7800X3D 8-Core Processor" says too much for a heading. */
export const shortName = (name: string) =>
  name.replace(/\((R|TM)\)/gi, "").replace(/\s+(\d+-Core\s+)?Processor.*$/i, "").replace(/\s+with .*$/i, "").replace(/\s+CPU\b.*$/i, "").replace(/\s+/g, " ").trim();

/** "2 × 16 GB DDR5 at 6000 MT/s", or null if the PC doesn't say. */
export function memoryKit(i: SystemInfo | null): string | null {
  const sticks = i?.board.memory ?? [];
  if (!sticks.length) return null;
  const same = sticks.every((s) => s.size === sticks[0].size);
  const amount = same ? `${sticks.length > 1 ? `${sticks.length} × ` : ""}${bytes(sticks[0].size)}` : sticks.map((s) => bytes(s.size)).join(" + ");
  return [amount, sticks[0].kind, sticks[0].speed && `at ${sticks[0].speed} MT/s`].filter(Boolean).join(" ");
}
