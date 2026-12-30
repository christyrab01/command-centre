import { Channel, convertFileSrc, invoke } from "@tauri-apps/api/core";
import { listen } from "@tauri-apps/api/event";
import { getCurrentWindow } from "@tauri-apps/api/window";
import { disable, enable, isEnabled } from "@tauri-apps/plugin-autostart";
import { open, save } from "@tauri-apps/plugin-dialog";
import { isPermissionGranted, requestPermission, sendNotification } from "@tauri-apps/plugin-notification";
import { requestAudio } from "../audio";
import type { Bridge, WindowState } from "./types";
import type { AudioTrack } from "../store/types";

const win = getCurrentWindow();
const quietly = (p: Promise<unknown>) => void p.catch((e) => console.error(e));

export const desktop: Bridge = {
  kind: "desktop",

  load: (name) => invoke("load_document", { name }),
  save: (name, value) => invoke("save_document", { name, value }),
  async exportBackup() {
    const day = new Date().toLocaleDateString("en-CA");
    const path = await save({
      defaultPath: `Command Centre backup ${day}.json`,
      filters: [{ name: "Backup", extensions: ["json"] }],
    });
    if (!path) return false;
    await invoke("export_backup", { path });
    return true;
  },
  async importBackup() {
    const path = await open({ multiple: false, filters: [{ name: "Backup", extensions: ["json"] }] });
    return path ? invoke("import_backup", { path }) : null;
  },
  openDataFolder: () => invoke("open_data_folder"),
  async importAudio() {
    const selected = await open({
      multiple: true,
      filters: [{ name: "Audio", extensions: ["mp3", "wav", "ogg"] }],
    });
    const paths = selected ? (Array.isArray(selected) ? selected : [selected]) : [];
    const imported: AudioTrack[] = [];
    try {
      for (const source of paths) imported.push(await invoke<AudioTrack>("import_audio", { source }));
      return imported;
    } catch (error) {
      const cleanupErrors: unknown[] = [];
      for (const track of imported) {
        try {
          await invoke("remove_audio", { id: track.id, extension: track.extension });
        } catch (cleanupError) {
          cleanupErrors.push(cleanupError);
        }
      }
      if (cleanupErrors.length) {
        throw new Error(`Audio import failed (${String(error)}), and ${cleanupErrors.length} copied file(s) could not be removed.`);
      }
      throw error;
    }
  },
  async audioSource(track) {
    const path = await invoke<string>("audio_path", { id: track.id, extension: track.extension });
    return convertFileSrc(path);
  },
  removeAudio: (track) => invoke("remove_audio", { id: track.id, extension: track.extension }),

  onReading: (fn) => quietly(listen("metrics", (e) => fn(e.payload as never))),
  onProcesses: (fn) => quietly(listen("processes", (e) => fn(e.payload as never))),
  setSampling: (interval, processes) => quietly(invoke("set_sampling", { interval, processes })),
  setMonitor: (monitor) => quietly(invoke("set_monitor", { monitor })),
  history: (range, since, series) => invoke("history", { range, since, series }),
  warningsLog: () => invoke("warnings_log"),
  onWarning: (fn) => quietly(listen("warning", (e) => fn(e.payload as never))),
  systemInfo: () => invoke("system_info"),
  systemServices: () => invoke("system_services"),
  endProcess: (name, pids) => invoke("end_process", { name, pids }),

  listApps: (refresh = false) => invoke("list_apps", { refresh }),
  icon: (kind, target) => invoke("icon", { kind, target }),
  launch: (kind, target) => invoke("launch", { kind, target }),
  pickFile: (folder) => open({ directory: folder, multiple: false }),
  listGames: () => invoke("list_games"),
  gameCover: (id) => invoke("game_cover", { id }),
  power: (action) => invoke("power", { action }),
  async notify(title, body) {
    if ((await isPermissionGranted()) || (await requestPermission()) === "granted") {
      requestAudio("notification");
      sendNotification({ title, body });
    }
  },

  updates: {
    ready: () => invoke("updates_ready"),
    check: () => invoke("check_update"),
    install: (progress) => invoke("install_update", { progress: new Channel(progress) }),
  },

  autostart: () => isEnabled(),
  setAutostart: (on) => (on ? enable() : disable()),

  onWindow(fn) {
    const state: WindowState = { focused: true, visible: true, fullscreen: false, maximised: false };
    const refresh = async () => {
      const [fullscreen, maximised, minimised, shown] = await Promise.all([
        win.isFullscreen(), win.isMaximized(), win.isMinimized(), win.isVisible(),
      ]);
      Object.assign(state, { fullscreen, maximised, visible: shown && !minimised });
      fn({ ...state });
    };
    // Dragging a window edge fires many resize events; look once it settles.
    let timer = 0;
    const settle = () => {
      clearTimeout(timer);
      timer = window.setTimeout(() => quietly(refresh()), 120);
    };
    quietly(win.onResized(settle));
    quietly(win.onFocusChanged((e) => {
      state.focused = e.payload;
      settle();
    }));
    quietly(refresh());
  },
  ready: () => quietly(invoke("ready")),
  minimise: () => quietly(win.minimize()),
  toggleMaximise: () => quietly(win.toggleMaximize()),
  setFullscreen: (on) => win.setFullscreen(on),
  setGlass: (mode) => invoke("set_glass", { mode }),
  setCloseToTray: (on) => quietly(invoke("set_close_to_tray", { on })),
  close: () => quietly(win.close()),
  quit: () => quietly(invoke("quit")),
};
