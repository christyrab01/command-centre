import {
  Activity, Briefcase, Calendar, CodeXml, Computer, Flag, Gamepad2, House, LayoutGrid, ListChecks, Music, Palette, Star, type LucideIcon,
} from "lucide-react";

export const BOARD_ICONS: Record<string, LucideIcon> = {
  grid: LayoutGrid, home: House, activity: Activity, computer: Computer, gamepad: Gamepad2, list: ListChecks, briefcase: Briefcase,
  flag: Flag, star: Star, calendar: Calendar, music: Music, code: CodeXml, palette: Palette,
};
export const boardIcon = (name: string) => BOARD_ICONS[name] ?? LayoutGrid;
