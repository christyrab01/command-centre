/** What is open right now. None of this is saved. */
import type { ReactNode } from "react";
import { create } from "zustand";
import type { WindowState } from "./bridge";
import { requestAudio } from "./audio";

export interface Toast { id: number; text: string; tone: "info" | "problem"; action?: { label: string; run: () => void } }
export interface Question { title: string; body: ReactNode; yes: string; run: () => void }

interface UI {
  page: "board" | "settings";
  editing: boolean;
  adding: boolean;
  palette: boolean;
  options: string | null;
  toasts: Toast[];
  question: Question | null;
  window: WindowState;
}

export const useUI = create<UI>()(() => ({
  page: "board", editing: false, adding: false, palette: false, options: null, toasts: [], question: null,
  window: { focused: true, visible: true, fullscreen: false, maximised: false },
}));

let n = 0;
export function toast(text: string, more: Partial<Pick<Toast, "tone" | "action">> = {}) {
  requestAudio("notification");
  const id = ++n;
  useUI.setState((s) => ({ toasts: [...s.toasts.slice(-2), { id, text, tone: "info", ...more }] }));
  setTimeout(() => dismiss(id), more.action || more.tone === "problem" ? 7000 : 3500);
}
export const dismiss = (id: number) => useUI.setState((s) => ({ toasts: s.toasts.filter((t) => t.id !== id) }));

/** Native calls reject with a sentence written for the person. */
export const reason = (e: unknown) => (typeof e === "string" ? e : e instanceof Error ? e.message : "That didn't work. Try again.");
export const problem = (e: unknown) => toast(reason(e), { tone: "problem" });

export const ask = (question: Question) => useUI.setState({ question });
