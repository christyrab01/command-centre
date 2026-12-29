import { CalendarDays, Check, ChevronLeft, ChevronRight, Plus } from "lucide-react";
import { useState } from "react";
import { addDays, dayKey, fromKey, monthName, relativeDay } from "../../core/format";
import { useLibrary } from "../../core/store";
import { Tools } from "../../core/tools";
import { define, type WidgetProps } from "../../core/widgets";
import { IconButton } from "../../ui";
import "./calendar.css";

interface Options { start: "1" | "0" }
const DAYS = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];

function Calendar({ options }: WidgetProps<Options>) {
  const today = dayKey(new Date());
  const [picked, setPicked] = useState(today);
  const [month, setMonth] = useState(() => new Date(new Date().getFullYear(), new Date().getMonth(), 1));
  const [text, setText] = useState("");
  const { tasks, addTask, editTask } = useLibrary();
  const first = Number(options.start);
  const lead = (month.getDay() - first + 7) % 7;
  const length = new Date(month.getFullYear(), month.getMonth() + 1, 0).getDate();
  const cells = Array.from({ length: Math.ceil((lead + length) / 7) * 7 }, (_, i) => addDays(month, i - lead));
  const busy = new Set(tasks.filter((t) => t.due && !t.done).map((t) => t.due));
  const due = tasks.filter((t) => t.due === picked);
  const turn = (by: number) => setMonth(new Date(month.getFullYear(), month.getMonth() + by, 1));
  const pick = (d: Date) => { setPicked(dayKey(d)); if (d.getMonth() !== month.getMonth()) setMonth(new Date(d.getFullYear(), d.getMonth(), 1)); };

  return (
    <div className="calendar">
      <Tools>
        {dayKey(month).slice(0, 7) !== today.slice(0, 7) && <button className="btn plain" onClick={() => pick(new Date())}>Today</button>}
        <IconButton label="Previous month" onClick={() => turn(-1)}><ChevronLeft size={18} /></IconButton>
        <IconButton label="Next month" onClick={() => turn(1)}><ChevronRight size={18} /></IconButton>
      </Tools>
      <div className="month">
        <p>{monthName(month)}</p>
        <div className="days" role="grid" aria-label={monthName(month)} onKeyDown={(e) => {
          const by = { ArrowLeft: -1, ArrowRight: 1, ArrowUp: -7, ArrowDown: 7 }[e.key];
          if (!by) return;
          e.preventDefault();
          const next = addDays(fromKey(picked), by);
          pick(next);
          const box = e.currentTarget;
          requestAnimationFrame(() => box.querySelector<HTMLElement>(`[data-day="${dayKey(next)}"]`)?.focus());
        }}>
          {Array.from({ length: 7 }, (_, i) => <span key={i} className="soft">{DAYS[(i + first) % 7]}</span>)}
          {cells.map((d) => {
            const k = dayKey(d);
            return (
              <button key={k} data-day={k} tabIndex={k === picked ? 0 : -1} aria-label={`${d.toDateString()}${busy.has(k) ? ", has tasks" : ""}`} aria-pressed={k === picked}
                className={`${d.getMonth() !== month.getMonth() ? "out " : ""}${k === today ? "today " : ""}${busy.has(k) ? "busy" : ""}`} onClick={() => pick(d)}>{d.getDate()}</button>
            );
          })}
        </div>
      </div>
      <div className="agenda">
        <p className="soft">{relativeDay(picked)}</p>
        <ul>
          {due.map((t) => (
            <li key={t.id}><button role="checkbox" aria-checked={t.done} onClick={() => editTask(t.id, { done: !t.done, doneAt: t.done ? undefined : Date.now() })}><i>{t.done && <Check size={12} strokeWidth={3} />}</i><span className="clip">{t.text}</span></button></li>
          ))}
        </ul>
        <form onSubmit={(e) => { e.preventDefault(); if (text.trim()) { addTask(text.trim(), "", picked); setText(""); } }}>
          <input className="input" aria-label={`Add for ${relativeDay(picked)}`} placeholder={`Add for ${relativeDay(picked).replace(/^(Today|Tomorrow|Yesterday)$/, (d) => d.toLowerCase())}`} value={text} maxLength={300} onChange={(e) => setText(e.target.value)} />
          <button className="icon-btn" aria-label="Add" disabled={!text.trim()}><Plus size={18} /></button>
        </form>
      </div>
    </div>
  );
}

export default define<Options>({
  type: "calendar",
  name: "Calendar",
  about: "The month, with your dated tasks on it.",
  group: "Plan",
  icon: CalendarDays,
  size: { w: 6, h: 6, minW: 4, minH: 5 },
  options: { start: "1" },
  fields: [{ kind: "choice", key: "start", label: "Week starts on", choices: [["1", "Monday"], ["0", "Sunday"]] }],
  Widget: Calendar,
});
