import { CalendarDays, Check, ListTodo, Plus, Trash2, X } from "lucide-react";
import { useState, type FormEvent } from "react";
import { dayKey, relativeDay } from "../../core/format";
import { useLibrary, type Task } from "../../core/store";
import { toast } from "../../core/ui";
import { define, type WidgetProps } from "../../core/widgets";
import { Dialog, IconButton, useMenu } from "../../ui";
import "./tasks.css";

interface Options { list: string }

function Tasks({ options, change }: WidgetProps<Options>) {
  const { tasks, lists, addTask, removeTasks, restoreTasks } = useLibrary();
  const [text, setText] = useState("");
  const [due, setDue] = useState("");
  const [showDone, setShowDone] = useState(false);
  const [managing, setManaging] = useState(false);
  const list = options.list === "" || lists.includes(options.list) ? options.list : "";
  const [into, setInto] = useState(list || (lists[0] ?? ""));
  const target = list || (lists.includes(into) ? into : "");

  const mine = tasks.filter((t) => !list || t.list === list);
  const today = dayKey(new Date());
  // Dated tasks first, soonest at the top, then the rest in the order added.
  const open = mine.filter((t) => !t.done).sort((a, b) => (a.due ?? "9").localeCompare(b.due ?? "9") || a.created - b.created);
  const done = mine.filter((t) => t.done).sort((a, b) => (b.doneAt ?? 0) - (a.doneAt ?? 0));

  const add = (e: FormEvent) => {
    e.preventDefault();
    if (!text.trim()) return;
    addTask(text.trim(), target, due || undefined);
    setText("");
    setDue("");
  };
  const clear = () => {
    removeTasks(done.map((t) => t.id));
    toast(`${done.length} cleared`, { action: { label: "Undo", run: () => restoreTasks(done) } });
  };

  return (
    <div className="tasks">
      <form onSubmit={add}>
        <input className="input" placeholder={target ? `Add to ${target}` : "Add a task"} aria-label="New task" value={text} maxLength={300} onChange={(e) => setText(e.target.value)} />
        <DueButton due={due} set={setDue} today={today} />
        <button className="btn main" aria-label="Add task" disabled={!text.trim()}><Plus size={18} /></button>
      </form>
      <div className="chips" role="group" aria-label="Show list">
        <button className="chip" aria-pressed={!list} onClick={() => change({ list: "" })}>All</button>
        {lists.map((l) => <button key={l} className="chip" aria-pressed={list === l} onClick={() => { change({ list: l }); setInto(l); }}>{l}</button>)}
        <button className="chip" onClick={() => setManaging(true)}>Edit lists</button>
      </div>
      <div className="scroll">
        {open.length ? <ul>{open.map((t) => <Row key={t.id} task={t} showList={!list} today={today} />)}</ul>
          : <p className="empty">{done.length ? "All done here." : "Nothing to do yet. Type a task above and press Enter."}</p>}
        {done.length > 0 && (
          <div className="done">
            <div><button className="btn plain" aria-expanded={showDone} onClick={() => setShowDone(!showDone)}>{showDone ? "Hide done" : `Show ${done.length} done`}</button>
              {showDone && <button className="btn plain" onClick={clear}>Clear done</button>}</div>
            {showDone && <ul>{done.slice(0, 50).map((t) => <Row key={t.id} task={t} showList={!list} today={today} />)}</ul>}
          </div>
        )}
      </div>
      {managing && <Lists close={() => setManaging(false)} />}
    </div>
  );
}

function DueButton({ due, set, today }: { due: string; set: (d: string) => void; today: string }) {
  const label = due ? relativeDay(due) : "Set a date";
  return (
    <span className={`due-pick btn${due ? " set" : ""}${due && due < today ? " late" : ""}`} title={label}>
      <CalendarDays size={17} />{due && <span>{relativeDay(due)}</span>}
      <input type="date" aria-label={label} value={due} onChange={(e) => set(e.target.value)} onClick={(e) => { try { e.currentTarget.showPicker(); } catch { /* typing still works */ } }} />
    </span>
  );
}

function Row({ task: t, showList, today }: { task: Task; showList: boolean; today: string }) {
  const { editTask, removeTasks, restoreTasks, lists } = useLibrary();
  const [editing, setEditing] = useState(false);
  const { open, menu } = useMenu();
  const remove = () => { removeTasks([t.id]); toast("Task deleted", { action: { label: "Undo", run: () => restoreTasks([t]) } }); };
  const items = [
    ...lists.filter((l) => l !== t.list).map((l) => ({ label: `Move to ${l}`, run: () => editTask(t.id, { list: l }) })),
    ...(t.due ? [{ label: "Remove the date", line: true, run: () => editTask(t.id, { due: undefined }) }] : []),
    { label: "Delete", icon: <Trash2 size={16} />, risk: true, line: true, run: remove },
  ];
  return (
    <li className={t.done ? "is-done" : ""} onContextMenu={(e) => open(e, items)}>
      <button className="tick" role="checkbox" aria-checked={t.done} aria-label={t.text} onClick={() => editTask(t.id, { done: !t.done, doneAt: t.done ? undefined : Date.now() })}><i><Check size={14} strokeWidth={3} /></i></button>
      {editing ? (
        <input
          className="input" autoFocus aria-label="Edit task" defaultValue={t.text} maxLength={300}
          onBlur={(e) => { const v = e.target.value.trim(); if (v) editTask(t.id, { text: v }); setEditing(false); }}
          onKeyDown={(e) => { if (e.key === "Enter") e.currentTarget.blur(); if (e.key === "Escape") { e.stopPropagation(); e.currentTarget.value = t.text; e.currentTarget.blur(); } }}
        />
      ) : (
        <button className="what" title="Edit" onClick={() => setEditing(true)}><span>{t.text}</span>{showList && t.list && <small className="soft">{t.list}</small>}</button>
      )}
      <DueButton due={t.due ?? ""} set={(d) => editTask(t.id, { due: d || undefined })} today={today} />
      <IconButton label="Delete task" onClick={remove}><X size={16} /></IconButton>
      {menu}
    </li>
  );
}

function Lists({ close }: { close: () => void }) {
  const { lists, setLists, tasks, editTask } = useLibrary();
  const [name, setName] = useState("");
  const add = (e: FormEvent) => {
    e.preventDefault();
    const n = name.trim();
    if (n && !lists.includes(n)) setLists([...lists, n]);
    setName("");
  };
  const rename = (from: string, to: string) => {
    const n = to.trim();
    if (!n || n === from || lists.includes(n)) return;
    setLists(lists.map((l) => (l === from ? n : l)));
    tasks.filter((t) => t.list === from).forEach((t) => editTask(t.id, { list: n }));
  };
  return (
    <Dialog title="Your lists" close={close} footer={<button className="btn main" onClick={close}>Done</button>}>
      <ul className="lists">
        {lists.map((l) => (
          <li key={l}>
            <input className="input" aria-label={`Rename ${l}`} defaultValue={l} maxLength={40} onBlur={(e) => rename(l, e.target.value)} onKeyDown={(e) => e.key === "Enter" && e.currentTarget.blur()} />
            <IconButton label={`Delete ${l}`} onClick={() => { const n = tasks.filter((t) => t.list === l && !t.done).length; const before = lists; setLists(lists.filter((x) => x !== l)); toast(n ? `${l} deleted. Its ${n} open ${n === 1 ? "task is" : "tasks are"} still under All.` : `${l} deleted`, { action: { label: "Undo", run: () => setLists(before) } }); }}><Trash2 size={16} /></IconButton>
          </li>
        ))}
      </ul>
      <form className="new-list" onSubmit={add}><input className="input" data-first placeholder="New list" aria-label="New list" value={name} maxLength={40} onChange={(e) => setName(e.target.value)} /><button className="btn" disabled={!name.trim()}>Add</button></form>
    </Dialog>
  );
}

export default define<Options>({
  type: "tasks",
  name: "Tasks",
  about: "A to-do list for each of your projects, with dates.",
  group: "Plan",
  icon: ListTodo,
  size: { w: 8, h: 7, minW: 4, minH: 4 },
  options: { list: "" },
  Widget: Tasks,
});
