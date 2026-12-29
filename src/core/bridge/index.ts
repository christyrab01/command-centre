import { isTauri } from "@tauri-apps/api/core";
import type { Bridge } from "./types";

export * from "./types";

/** Loaded once in main.tsx, before anything renders. */
export let bridge: Bridge;

export async function connect() {
  bridge = isTauri() ? (await import("./desktop")).desktop : (await import("./preview")).preview;
}
