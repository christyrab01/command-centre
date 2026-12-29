import { NotebookPen } from "lucide-react";
import { useLibrary } from "../../core/store";
import { define, type WidgetProps } from "../../core/widgets";
import "./notes.css";

interface Options { size: "normal" | "large" }

function Notes({ id, options }: WidgetProps<Options>) {
  const note = useLibrary((s) => s.notes[id] ?? "");
  const setNote = useLibrary((s) => s.setNote);
  return <textarea className={`notes ${options.size}`} aria-label="Notes" placeholder="Write anything. It saves as you type." value={note} spellCheck onChange={(e) => setNote(id, e.target.value)} />;
}

export default define<Options>({
  type: "notes",
  name: "Notes",
  about: "A page to jot on. Each Notes widget keeps its own.",
  group: "Plan",
  icon: NotebookPen,
  size: { w: 7, h: 5, minW: 3, minH: 2 },
  options: { size: "normal" },
  fields: [{ kind: "choice", key: "size", label: "Text size", choices: [["normal", "Normal"], ["large", "Large"]] }],
  Widget: Notes,
});
