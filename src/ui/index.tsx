import { X } from "lucide-react";
import { useEffect, useLayoutEffect, useRef, useState, type ReactNode } from "react";
import { createPortal } from "react-dom";

export function Switch({ on, change, label }: { on: boolean; change: (on: boolean) => void; label: string }) {
  return <button type="button" role="switch" aria-checked={on} aria-label={label} className="switch" onClick={() => change(!on)} />;
}

export function Segments<T extends string | number>({ value, choices, change, label }: {
  value: T; choices: [T, string][]; change: (v: T) => void; label: string;
}) {
  return (
    <div className="segments" role="group" aria-label={label}>
      {choices.map(([v, name]) => (
        <button key={v} type="button" aria-pressed={v === value} onClick={() => change(v)}>{name}</button>
      ))}
    </div>
  );
}

export function IconButton({ label, pressed, children, ...rest }: {
  label: string; pressed?: boolean; children: ReactNode;
} & React.ButtonHTMLAttributes<HTMLButtonElement>) {
  return (
    <button type="button" className="icon-btn" aria-label={label} title={label} aria-pressed={pressed} {...rest}>
      {children}
    </button>
  );
}

export function Meter({ value, high = false }: { value: number; high?: boolean }) {
  const v = Math.min(100, Math.max(0, value));
  return <div className={`meter${high ? " high" : ""}`}><i style={{ transform: `scaleX(${v / 100})` }} /></div>;
}

const FOCUSABLE = "button:not(:disabled), input, select, textarea, a[href], [tabindex='0']";

export function Dialog({ title, close, children, footer }: { title: string; close: () => void; children: ReactNode; footer?: ReactNode }) {
  const box = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const before = document.activeElement as HTMLElement | null;
    const el = box.current!;
    if (!el.contains(document.activeElement)) (el.querySelector<HTMLElement>("[data-first]") ?? el).focus();
    return () => before?.focus?.();
  }, []);
  return createPortal(
    <div className="veil" onPointerDown={(e) => e.target === e.currentTarget && close()}>
      <div
        ref={box} className="dialog" role="dialog" aria-modal="true" aria-label={title} tabIndex={-1}
        onKeyDown={(e) => {
          e.stopPropagation();
          if (e.key === "Escape") close();
          if (e.key !== "Tab") return;
          const all = [...box.current!.querySelectorAll<HTMLElement>(FOCUSABLE)];
          const [first, last] = [all[0], all.at(-1)];
          if (e.shiftKey && document.activeElement === first) { e.preventDefault(); last?.focus(); }
          else if (!e.shiftKey && document.activeElement === last) { e.preventDefault(); first?.focus(); }
        }}
      >
        <header><h2>{title}</h2><IconButton label="Close" onClick={close}><X size={18} /></IconButton></header>
        <div className="body">{children}</div>
        {footer && <footer>{footer}</footer>}
      </div>
    </div>,
    document.body,
  );
}

export interface MenuItem { label: string; icon?: ReactNode; run: () => void; risk?: boolean; off?: boolean; line?: boolean }

/** A menu at a point. `open` takes the mouse event that asked for it. */
export function useMenu() {
  const [at, setAt] = useState<{ x: number; y: number; items: MenuItem[] } | null>(null);
  const open = (e: { clientX: number; clientY: number; preventDefault(): void; currentTarget: EventTarget }, items: MenuItem[]) => {
    e.preventDefault();
    const box = (e.currentTarget as HTMLElement).getBoundingClientRect();
    // Opened from the keyboard there is no pointer, so hang it off the button.
    setAt({ x: e.clientX || box.left, y: e.clientY || box.bottom + 4, items });
  };
  return { open, menu: at && <Menu {...at} close={() => setAt(null)} /> };
}

function Menu({ x, y, items, close }: { x: number; y: number; items: MenuItem[]; close: () => void }) {
  const box = useRef<HTMLDivElement>(null);
  const [pos, setPos] = useState({ left: x, top: y });
  useLayoutEffect(() => {
    const r = box.current!.getBoundingClientRect();
    setPos({ left: Math.min(x, innerWidth - r.width - 8), top: Math.min(y, innerHeight - r.height - 8) });
    box.current!.querySelector("button")?.focus({ preventScroll: true });
  }, [x, y]);
  useEffect(() => {
    const away = (e: Event) => !box.current?.contains(e.target as Node) && close();
    window.addEventListener("pointerdown", away, true);
    window.addEventListener("blur", close);
    return () => { window.removeEventListener("pointerdown", away, true); window.removeEventListener("blur", close); };
  });
  return createPortal(
    <div
      ref={box} className="menu" role="menu" style={pos}
      onKeyDown={(e) => {
        e.stopPropagation();
        if (e.key === "Escape") return close();
        if (e.key !== "ArrowDown" && e.key !== "ArrowUp") return;
        e.preventDefault();
        const all = [...box.current!.querySelectorAll<HTMLElement>("button:not(:disabled)")];
        const i = all.indexOf(document.activeElement as HTMLElement);
        all[(i + (e.key === "ArrowDown" ? 1 : -1) + all.length) % all.length]?.focus();
      }}
    >
      {items.map((m) => (
        <div key={m.label}>
          {m.line && <hr />}
          <button role="menuitem" className={m.risk ? "risk" : ""} disabled={m.off} onClick={() => { close(); m.run(); }}>{m.icon}{m.label}</button>
        </div>
      ))}
    </div>,
    document.body,
  );
}
