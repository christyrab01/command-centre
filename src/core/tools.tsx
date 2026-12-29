import { createContext, use, type ReactNode } from "react";
import { createPortal } from "react-dom";

export const ToolsContext = createContext<HTMLElement | null>(null);

/** Puts a widget's own controls on the right of its title line. */
export function Tools({ children }: { children: ReactNode }) {
  const at = use(ToolsContext);
  return at && createPortal(children, at);
}
