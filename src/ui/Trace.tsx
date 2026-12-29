/**
 * A live line drawn on a canvas straight from the readings history. It draws
 * once per reading and then stops: no animation loop, no React render.
 */
import { useEffect, useRef, useState } from "react";
import { HISTORY, seriesOf, subscribe, times, type Series } from "../core/readings";

interface Props {
  series: Series[];
  /** Fixed top of the scale. Without it the scale follows the busiest moment. */
  max?: number;
  floor?: number;
  format: (v: number) => string;
  names?: string[];
  grid?: boolean;
  quiet?: boolean;
  className?: string;
}

export function Trace({ series, max, floor = 1, format, names, grid, quiet, className = "" }: Props) {
  const box = useRef<HTMLDivElement>(null);
  const canvas = useRef<HTMLCanvasElement>(null);
  const pointer = useRef<number | null>(null);
  const [tip, setTip] = useState<{ x: number; text: string } | null>(null);
  const key = series.join();

  useEffect(() => {
    const el = canvas.current!;
    const ctx = el.getContext("2d")!;
    const css = getComputedStyle(document.documentElement);
    let w = 0, h = 0;

    const draw = () => {
      if (!w || !h) return;
      const lines = series.map(seriesOf);
      const accent = css.getPropertyValue("--accent").trim();
      const second = css.getPropertyValue("--second").trim();
      const top = max ?? Math.max(floor, ...lines.flat()) * 1.15;
      const step = w / (HISTORY - 1);
      const y = (v: number) => h - 1.5 - (Math.min(v, top) / top) * (h - 5);
      ctx.setTransform(devicePixelRatio, 0, 0, devicePixelRatio, 0, 0);
      ctx.clearRect(0, 0, w, h);

      if (grid) {
        ctx.strokeStyle = "rgb(255 255 255 / 0.06)";
        ctx.lineWidth = 1;
        ctx.beginPath();
        for (const f of [0.25, 0.5, 0.75]) {
          const gy = Math.round(h * f) + 0.5;
          ctx.moveTo(0, gy);
          ctx.lineTo(w, gy);
        }
        ctx.stroke();
      }

      // Drawn last to first so the main line stays on top.
      for (let s = lines.length - 1; s >= 0; s--) {
        const data = lines[s];
        if (data.length < 2 || data.every(Number.isNaN)) continue;
        const x0 = w - (data.length - 1) * step;
        ctx.beginPath();
        data.forEach((v, i) => (i ? ctx.lineTo(x0 + i * step, y(v)) : ctx.moveTo(x0, y(v))));
        ctx.lineWidth = s ? 1.5 : 2;
        ctx.lineJoin = "round";
        ctx.strokeStyle = s ? second : accent;
        ctx.stroke();
        if (s === 0) {
          ctx.lineTo(w, h);
          ctx.lineTo(x0, h);
          ctx.closePath();
          const fill = ctx.createLinearGradient(0, 0, 0, h);
          fill.addColorStop(0, `${accent}42`);
          fill.addColorStop(1, `${accent}00`);
          ctx.fillStyle = fill;
          ctx.fill();
        }
      }

      const n = lines[0].length;
      if (pointer.current === null || lines[0].every(Number.isNaN)) return setTip(null);
      const i = Math.max(0, Math.min(n - 1, Math.round(n - 1 - (w - pointer.current) / step)));
      const px = w - (n - 1 - i) * step;
      ctx.strokeStyle = "rgb(255 255 255 / 0.28)";
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.moveTo(px, 0);
      ctx.lineTo(px, h);
      ctx.stroke();
      lines.forEach((data, s) => {
        ctx.fillStyle = s ? second : accent;
        ctx.beginPath();
        ctx.arc(px, y(data[i] || 0), 3.5, 0, 7);
        ctx.fill();
      });
      const back = Math.round(((times.at(-1) ?? 0) - (times[i] ?? 0)) / 1000);
      const values = lines.map((d, s) => (names?.[s] ? `${names[s]} ` : "") + format(d[i] || 0)).join(", ");
      setTip({ x: Math.min(w - 70, Math.max(70, px)), text: `${values}${back > 0 ? `, ${back < 60 ? `${back} s` : `${Math.round(back / 60)} min`} ago` : ""}` });
    };

    const size = new ResizeObserver(([e]) => {
      w = e.contentRect.width;
      h = e.contentRect.height;
      el.width = Math.round(w * devicePixelRatio);
      el.height = Math.round(h * devicePixelRatio);
      draw();
    });
    size.observe(box.current!);
    const stop = subscribe(draw);

    const move = (e: PointerEvent) => { pointer.current = e.offsetX; draw(); };
    const leave = () => { pointer.current = null; draw(); };
    if (!quiet) {
      el.addEventListener("pointermove", move);
      el.addEventListener("pointerleave", leave);
    }
    return () => {
      stop();
      size.disconnect();
      el.removeEventListener("pointermove", move);
      el.removeEventListener("pointerleave", leave);
    };
    // Formatting functions are module constants, so they never change.
  }, [key, max, floor, grid, quiet]);

  return (
    <div ref={box} className={`trace ${className}`}>
      <canvas ref={canvas} aria-hidden="true" />
      {tip && <output className="figure" style={{ left: tip.x }}>{tip.text}</output>}
    </div>
  );
}
