import type { LucideIcon } from "lucide-react";
import type { ComponentType } from "react";

/** One widget on one board, as saved. */
export interface WidgetInstance {
  id: string;
  type: string;
  title?: string;
  hidden?: boolean;
  options: Record<string, unknown>;
}

export interface WidgetProps<O> {
  id: string;
  options: O;
  /** Saves changed options for this widget only. */
  change: (patch: Partial<O>) => void;
}

/** A plain option, drawn by the shared options panel. */
export type Field<O> =
  | { kind: "choice"; key: keyof O & string; label: string; choices: [value: string, label: string][] }
  | { kind: "switch"; key: keyof O & string; label: string }
  | { kind: "text"; key: keyof O & string; label: string; placeholder?: string };

export interface WidgetDefinition<O = any> {
  type: string;
  name: string;
  /** What its title line says, when that depends on its options. */
  title?: (options: O) => string;
  about: string;
  group: "System" | "Launch" | "Plan" | "Everyday";
  icon: LucideIcon;
  /** In columns and rows of the wide board. */
  size: { w: number; h: number; minW: number; minH: number };
  options: O;
  fields?: Field<O>[];
  /** For options a plain field can't express. */
  Options?: ComponentType<WidgetProps<O>>;
  /** Live data it needs while on screen. Nothing is read otherwise. */
  needs?: ("readings" | "processes")[];
  /** Draws its own top line, so the frame leaves it out. */
  bare?: boolean;
  Widget: ComponentType<WidgetProps<O>>;
}

export const define = <O extends object>(d: WidgetDefinition<O>) => d as WidgetDefinition;
