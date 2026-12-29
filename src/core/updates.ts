/** Looking for newer versions of the app, and installing one. */
import { create } from "zustand";
import { bridge, type NewVersion } from "./bridge";
import { saveNow, useConfig } from "./store";
import { problem, reason, toast } from "./ui";

interface Updates {
  /** False in a copy that wasn't built on GitHub and so has nowhere to look. */
  ready: boolean | null;
  looking: boolean;
  lookedAt: number | null;
  found: NewVersion | null;
  open: boolean;
  /** From 0 to 1 while downloading, then 1 until the app closes. */
  progress: number | null;
  /** Why the last try to install didn't work. */
  failed: string | null;
}
export const useUpdates = create<Updates>()(() => ({ ready: null, looking: false, lookedAt: null, found: null, open: false, progress: null, failed: null }));
const set = useUpdates.setState;

/** `byHand` says what happened. The automatic look stays quiet unless there
 *  is something new: being offline is not a problem worth mentioning. */
export async function lookForUpdate(byHand: boolean) {
  if (useUpdates.getState().looking || useUpdates.getState().progress !== null) return;
  set({ looking: true });
  try {
    const found = await bridge.updates.check(byHand);
    set({ found, lookedAt: Date.now() });
    if (byHand && !found) toast("You have the newest version");
    if (byHand && found) set({ open: true });
  } catch (e) {
    if (byHand) problem(e);
  } finally {
    set({ looking: false });
  }
}

export async function installUpdate() {
  if (useUpdates.getState().progress !== null) return;
  set({ progress: 0, failed: null });
  try {
    // The app closes the moment the installer starts.
    await saveNow();
    await bridge.updates.install((progress) => set({ progress }));
    // Only the preview gets here: the real app has closed by now.
    set({ progress: null, open: false });
  } catch (e) {
    set({ progress: null, failed: reason(e) });
  }
}

const SOON = 15_000;
const OFTEN = 6 * 3_600_000;

/** Looks shortly after the start, once the PC has settled, then every six hours. */
export function watchForUpdates() {
  void bridge.updates.ready().then((ready) => set({ ready }), () => set({ ready: false }));
  const look = () => {
    const { ready } = useUpdates.getState();
    if (ready && useConfig.getState().updates.check) void lookForUpdate(false);
  };
  const first = setTimeout(look, SOON);
  const timer = setInterval(look, OFTEN);
  return () => { clearTimeout(first); clearInterval(timer); };
}
