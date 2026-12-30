/**
 * Every widget the app knows. To add one: make a folder in src/widgets that
 * exports a definition, and list it here. The add panel, options panel,
 * saving, layout and data sampling all follow from the definition.
 */
import type { WidgetDefinition } from "./widgets";
import about from "../widgets/about";
import briefing from "../widgets/briefing";
import calendar from "../widgets/calendar";
import cores from "../widgets/cores";
import games from "../widgets/games";
import graphics from "../widgets/graphics";
import graph from "../widgets/graph";
import history from "../widgets/history";
import launcher from "../widgets/launcher";
import memory from "../widgets/memory";
import notes from "../widgets/notes";
import now from "../widgets/now";
import processes from "../widgets/processes";
import processor from "../widgets/processor";
import quick from "../widgets/quick";
import storage from "../widgets/storage";
import tasks from "../widgets/tasks";
import temperatures from "../widgets/temperatures";
import timer from "../widgets/timer";
import vitals from "../widgets/vitals";
import weather from "../widgets/weather";

export const WIDGETS: WidgetDefinition[] = [
  now, briefing, weather, calendar, tasks, notes, timer, launcher, games, quick,
  processor, graphics, memory, temperatures, history, vitals, graph, cores, processes, storage, about,
];

const byType = new Map(WIDGETS.map((w) => [w.type, w]));
export const definitionOf = (type: string) => byType.get(type);
