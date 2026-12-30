import { lazy, Suspense, useCallback, useEffect, useState } from "react";
import { bridge } from "../core/bridge";
import { degrees } from "../core/format";
import { definitionOf } from "../core/registry";
import { useConfig } from "../core/store";
import { dismiss, problem, toast, useUI } from "../core/ui";
import { watchForUpdates } from "../core/updates";
import { Dialog } from "../ui";
import { Board } from "./Board";
import Palette from "./Palette";
import { go, learnStartUp, openSettings, setEditing, toggleFullscreen, toggleSidebar } from "./commands";
import { Sidebar } from "./Sidebar";
import { TopBar } from "./TopBar";
import { UpdateDialog } from "./UpdateDialog";
import { StartupSequence } from "./StartupSequence";
import { AudioRuntime } from "./AudioRuntime";
import { DailyBriefingGate } from "./DailyBriefingGate";

// Loaded the first time each is opened, to keep start-up light.
const Settings = lazy(() => import("./Settings"));
const AddPanel = lazy(() => import("./AddPanel"));

export function App() {
  const page = useUI((s) => s.page);
  const slim = useConfig((s) => s.sidebar.collapsed);
  const startup = useConfig((s) => s.startup.sequence);
  const hasStartupSequence = bridge.kind === "desktop" && startup.enabled;
  const [startupDone, setStartupDone] = useState(!hasStartupSequence);
  const name = useConfig((s) => s.name);
  const motion = useConfig((s) => s.appearance.motion);
  const board = useConfig((s) => s.boards.find((b) => b.id === s.active) ?? s.boards[0]);
  const palette = useUI((s) => s.palette);
  const adding = useUI((s) => s.adding);
  const startupComplete = useCallback(() => setStartupDone(true), []);
  useAppearance();
  useSampling();
  useKeys();
  useMonitoring();
  useEffect(watchForUpdates, []);
  useEffect(() => { if (!hasStartupSequence) setStartupDone(true); }, [hasStartupSequence]);
  useEffect(() => void learnStartUp().catch(() => {}), []);
  useEffect(() => {
    bridge.onWindow((window) => useUI.setState({ window }));
    const say = (e: Event) => toast((e as CustomEvent<string>).detail);
    window.addEventListener("preview-action", say);
    return () => window.removeEventListener("preview-action", say);
  }, []);

  return (
    <div className="shell" data-side={slim ? "slim" : "full"}>
      <Sidebar />
      <div className="page">
        <TopBar title={page === "settings" ? "Settings" : board.name} />
        {page === "settings" ? <Suspense><Settings /></Suspense> : <Board key={board.id} board={board} />}
      </div>
      <Suspense>
        {adding && page === "board" && <AddPanel board={board} />}
      </Suspense>
      {palette && <Palette />}
      <QuestionDialog />
      <UpdateDialog />
      <Toasts />
      {bridge.kind === "desktop" && <AudioRuntime startupEnabled={startup.enabled} />}
      {hasStartupSequence && (
        <StartupSequence
          name={name}
          duration={startup.duration}
          particles={startup.particles}
          spokenGreeting={startup.spokenGreeting}
          motion={motion}
          onComplete={startupComplete}
        />
      )}
      {startupDone && <DailyBriefingGate />}
    </div>
  );
}

function QuestionDialog() {
  const q = useUI((s) => s.question);
  if (!q) return null;
  const close = () => useUI.setState({ question: null });
  return (
    <Dialog
      title={q.title} close={close}
      footer={<>
        <button className="btn plain" data-first onClick={close}>Cancel</button>
        <button className="btn risk" onClick={() => { close(); q.run(); }}>{q.yes}</button>
      </>}
    >
      <p className="soft">{q.body}</p>
    </Dialog>
  );
}

function Toasts() {
  const toasts = useUI((s) => s.toasts);
  return (
    <div className="toasts" role="status" aria-live="polite">
      {toasts.map((t) => (
        <div key={t.id} className={`toast ${t.tone}`}>
          <span style={{ paddingRight: t.action ? 0 : 8 }}>{t.text}</span>
          {t.action && <button className="act" onClick={() => { dismiss(t.id); t.action!.run(); }}>{t.action.label}</button>}
        </div>
      ))}
    </div>
  );
}

function useAppearance() {
  const { accent, glass, motion, scale } = useConfig((s) => s.appearance);
  useEffect(() => {
    const root = document.documentElement;
    root.style.setProperty("--accent", accent);
    root.style.setProperty("--scale", String(scale));
    root.dataset.motion = motion ? "on" : "off";
  }, [accent, motion, scale]);
  useEffect(() => {
    // Only let the page go see-through if Windows really drew the material.
    bridge.setGlass(glass)
      .then((real) => { document.documentElement.dataset.glass = real && glass !== "solid" ? glass : "solid"; })
      .catch(() => { document.documentElement.dataset.glass = "solid"; });
  }, [glass]);
}

const HOT = { cpu: "Your processor", gpu: "Your graphics card", drive: "A drive" };

/** Recording and warnings run on the native side, also while this window is
 *  hidden. This keeps their settings current and shows what they find. */
function useMonitoring() {
  const monitor = useConfig((s) => s.monitor);
  useEffect(() => bridge.setMonitor(monitor), [monitor]);
  useEffect(() => {
    bridge.onWarning((w) => {
      const boards = useConfig.getState().boards;
      const show = boards.find((b) => b.widgets.some((x) => x.type === "temperatures" && !x.hidden));
      toast(`${HOT[w.part]} has reached ${degrees(w.peak)}, over its ${degrees(w.limit)} limit`, { tone: "problem", ...(show && { action: { label: "Show", run: () => go(show.id) } }) });
    });
  }, []);
}

/** Asks for readings only when a widget on screen needs them, and slows down
 *  or stops when the person is working in another window. */
function useSampling() {
  const { interval, background } = useConfig((s) => s.performance);
  const needs = useConfig((s) => {
    const b = s.boards.find((x) => x.id === s.active);
    const all = new Set(b?.widgets.filter((w) => !w.hidden).flatMap((w) => definitionOf(w.type)?.needs ?? []));
    return (all.size ? 1 : 0) + (all.has("processes") ? 1 : 0);
  });
  const page = useUI((s) => s.page);
  const { focused, visible } = useUI((s) => s.window);
  useEffect(() => {
    let every = interval;
    if (!focused && background === "slow") every = Math.max(interval, 5000);
    if (!visible || page !== "board" || !needs || (!focused && background === "pause")) every = 0;
    bridge.setSampling(every, needs === 2);
  }, [interval, background, needs, page, focused, visible]);
}

function useKeys() {
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const ui = useUI.getState();
      if (e.key === "F11") { e.preventDefault(); void toggleFullscreen(); return; }
      if (e.key === "Escape") {
        if (ui.adding) useUI.setState({ adding: false });
        else if (ui.editing) setEditing(false);
        return;
      }
      if (!e.ctrlKey || e.altKey || e.shiftKey || ui.question) return;
      const boards = useConfig.getState().boards;
      const run: Record<string, () => void> = {
        k: () => useUI.setState({ palette: !ui.palette }),
        e: () => setEditing(!ui.editing),
        b: toggleSidebar,
        ",": openSettings,
      };
      const action = run[e.key.toLowerCase()] ?? (boards[Number(e.key) - 1] ? () => go(boards[Number(e.key) - 1].id) : undefined);
      if (action) { e.preventDefault(); action(); }
    };
    window.addEventListener("keydown", onKey);
    // The page's own right-click menu (Reload, Print) has no place in an app,
    // but Cut, Copy and Paste in text boxes do.
    const onMenu = (e: MouseEvent) => {
      if (!(e.target as HTMLElement).closest("input, textarea")) e.preventDefault();
    };
    window.addEventListener("contextmenu", onMenu);
    window.addEventListener("unhandledrejection", (e) => problem(e.reason));
    return () => { window.removeEventListener("keydown", onKey); window.removeEventListener("contextmenu", onMenu); };
  }, []);
}
