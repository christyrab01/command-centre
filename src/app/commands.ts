/** Things the person can do from more than one place: buttons, keys and search. */
import { bridge, type Kind, type PowerAction } from "../core/bridge";
import { requestAudio } from "../core/audio";
import { useConfig } from "../core/store";
import { ask, problem, toast, useUI } from "../core/ui";

export const go = (board: string) => {
  useConfig.getState().patch({ active: board });
  useUI.setState({ page: "board" });
};
export const openSettings = () => useUI.setState({ page: "settings", editing: false, adding: false });
export const toggleSidebar = () => useConfig.getState().patch({ sidebar: { collapsed: !useConfig.getState().sidebar.collapsed } });
export const setEditing = (editing: boolean) => useUI.setState({ page: "board", editing, adding: false });
export const toggleFullscreen = () => bridge.setFullscreen(!useUI.getState().window.fullscreen).catch(problem);

export function launch(kind: Kind, target: string, name: string, isGame = false) {
  bridge.launch(kind, target).then(() => {
    if (bridge.kind === "desktop" && isGame) requestAudio("game-launch");
    if (bridge.kind === "desktop") toast(`Opening ${name}`);
  }, problem);
}

/** Turns the Windows start-up entry on or off and remembers the choice. */
export async function setStartUp(on: boolean) {
  const keep = (now: boolean) => useConfig.getState().patch({ startup: { ...useConfig.getState().startup, atLogin: now ? "on" : "off" } });
  try {
    await bridge.setAutostart(on);
    const now = await bridge.autostart();
    keep(now);
    return now;
  } catch (e) {
    problem(e);
    return null;
  }
}

/** Versions before 0.3.0 didn't remember the choice, and upgrading from one
 *  by hand can have removed the entry. So the first time, say if it's off. */
export async function learnStartUp() {
  const { startup, patch } = useConfig.getState();
  if (startup.atLogin !== "unknown") return;
  const on = await bridge.autostart();
  patch({ startup: { ...startup, atLogin: on ? "on" : "off" } });
  if (!on) toast("Command Centre doesn't start with Windows", { action: { label: "Turn on", run: () => void setStartUp(true) } });
}

const CAREFUL: Partial<Record<PowerAction, [title: string, yes: string]>> = {
  "sign-out": ["Sign out of Windows?", "Sign out"],
  restart: ["Restart this PC?", "Restart"],
  "shut-down": ["Shut down this PC?", "Shut down"],
};
export function power(action: PowerAction) {
  const run = () => void bridge.power(action).catch(problem);
  const careful = CAREFUL[action];
  if (!careful) return run();
  ask({ title: careful[0], body: "Open programs will close. Save anything you're working on first.", yes: careful[1], run });
}
