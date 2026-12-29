import { Activity, Folder, Lock, LogOut, Moon, Power, RotateCw, Scissors, Settings, Zap, type LucideIcon } from "lucide-react";
import { power } from "../../app/commands";
import type { PowerAction } from "../../core/bridge";
import { define, type WidgetProps } from "../../core/widgets";
import "./quick.css";

const ACTIONS: [PowerAction, string, LucideIcon][] = [
  ["lock", "Lock", Lock], ["sleep", "Sleep", Moon], ["restart", "Restart", RotateCw], ["shut-down", "Shut down", Power],
  ["screenshot", "Screenshot", Scissors], ["files", "Files", Folder], ["task-manager", "Task Manager", Activity], ["settings", "Windows settings", Settings],
  ["sign-out", "Sign out", LogOut],
];
type Options = Record<PowerAction, boolean>;

const Quick = ({ options }: WidgetProps<Options>) => (
  <ul className="quick">
    {ACTIONS.filter(([a]) => options[a]).map(([a, name, Icon]) => <li key={a}><button onClick={() => power(a)}><Icon size={20} strokeWidth={1.8} /><span>{name}</span></button></li>)}
  </ul>
);

export default define<Options>({
  type: "quick",
  name: "Quick actions",
  about: "Lock, sleep, restart, shut down, screenshot and more.",
  group: "Launch",
  icon: Zap,
  size: { w: 6, h: 3, minW: 3, minH: 2 },
  options: { lock: true, sleep: true, restart: true, "shut-down": true, screenshot: true, files: true, "task-manager": true, settings: true, "sign-out": false },
  fields: ACTIONS.map(([key, label]) => ({ kind: "switch" as const, key, label })),
  Widget: Quick,
});
