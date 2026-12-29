/** Past readings on a time axis. Draws once per update; see Trace for live. */
import { useEffect, useRef, useState } from "react";
import type { Past, PastSeries } from "../core/bridge";

export interface Line { key: PastSeries; name: string; color: string }
interface Props {
  past: Past | null;
  range: number;
  lines: Line[];
  format: (v: number) => string;
  /** Fixed scale. Without it the top follows the highest peak. */
  scale?: [number, number];
  floor?: number;
  /** Seconds without a reading that count as a gap and not as slow updates. */
  gap: number;
}

const LEFT = 62;
const BOTTOM = 26;
const TOP = 8;
const two = (n: number) => String(n).padStart(2, "0");
const clock = (d: Date) => `${two(d.getHours())}:${two(d.getMinutes())}`;

/** Round numbers from zero to just above the top. */
export function niceTicks(top: number, count = 4): number[] {
  const raw = top / count;
  const unit = 10 ** Math.floor(Math.log10(raw));
  const step = [1, 2, 2.5, 5, 10].find((m) => m * unit >= raw)! * unit;
  return Array.from({ length: Math.ceil(top / step - 1e-9) + 1 }, (_, i) => i * step);
}

/** Times worth labelling: round minutes, hours, or the start of each day. */
export function timeTicks(from: number, to: number): [number, string][] {
  const range = to - from;
  const out: [number, string][] = [];
  if (range > 2 * 86_400) {
    const d = new Date(from * 1000);
    d.setHours(24, 0, 0, 0);
    for (; d.getTime() / 1000 <= to; d.setDate(d.getDate() + 1)) out.push([d.getTime() / 1000, d.toLocaleDateString("en-IE", { weekday: "short" })]);
    return out;
  }
  const step = [60, 300, 600, 900, 3600, 7200, 14_400].find((s) => range / s <= 7) ?? 14_400;
  const offset = new Date(from * 1000).getTimezoneOffset() * 60;
  for (let t = Math.ceil((from - offset) / step) * step + offset; t <= to; t += step) out.push([t, clock(new Date(t * 1000))]);
  return out;
}

export function PastChart({ past, range, lines, format, scale, floor = 1, gap }: Props) {
  const box = useRef<HTMLDivElement>(null);
  const canvas = useRef<HTMLCanvasElement>(null);
  const size = useRef({ w: 0, h: 0 });
  const [hover, setHover] = useState<number | null>(null);
  const [tip, setTip] = useState<{ x: number; right: boolean; i: number } | null>(null);
  const draw = useRef(() => {});

  draw.current = () => {
    const { w, h } = size.current;
    const ctx = canvas.current?.getContext("2d");
    if (!ctx || w < 80 || h < 60) return;
    const css = getComputedStyle(box.current!);
    const soft = css.getPropertyValue("--soft").trim();
    const to = Date.now() / 1000;
    const from = to - range;
    const at = past?.at ?? [];
    const peaks = lines.flatMap((l) => past?.peak[l.key] ?? []).filter((v) => v !== null);
    const high = Math.max(floor, ...peaks);
    const ticks = scale ? niceTicks(scale[1] - scale[0]).map((t) => t + scale[0]).filter((t) => t <= scale[1]) : niceTicks(high);
    const [lo, hi] = scale ? [scale[0], Math.max(scale[1], high)] : [0, ticks.at(-1)!];
    const x = (t: number) => LEFT + ((t - from) / range) * (w - LEFT);
    const y = (v: number) => TOP + (1 - (Math.max(lo, v) - lo) / (hi - lo)) * (h - BOTTOM - TOP);

    ctx.setTransform(devicePixelRatio, 0, 0, devicePixelRatio, 0, 0);
    ctx.clearRect(0, 0, w, h);
    ctx.font = `${css.fontSize ? parseFloat(css.fontSize) * 0.875 : 14}px ${css.getPropertyValue("--figures")}`;
    ctx.lineWidth = 1;
    ctx.textBaseline = "middle";
    ctx.textAlign = "right";
    for (const t of ticks) {
      const ty = Math.round(y(t)) + 0.5;
      ctx.strokeStyle = "rgb(255 255 255 / 0.07)";
      ctx.beginPath();
      ctx.moveTo(LEFT, ty);
      ctx.lineTo(w, ty);
      ctx.stroke();
      ctx.fillStyle = soft;
      ctx.fillText(format(t), LEFT - 10, ty);
    }
    ctx.textAlign = "center";
    for (const [t, label] of timeTicks(from, to)) {
      const tx = x(t);
      const half = ctx.measureText(label).width / 2;
      if (tx - half > LEFT - 8 && tx + half < w) ctx.fillText(label, tx, h - 9);
    }

    // Runs of readings with no gap between them.
    const runs: [number, number][] = [];
    at.forEach((t, i) => (i && t - at[i - 1] <= gap ? (runs.at(-1)![1] = i) : runs.push([i, i])));
    ctx.save();
    ctx.beginPath();
    ctx.rect(LEFT, 0, w - LEFT, h - BOTTOM + 1);
    ctx.clip();
    for (const l of [...lines].reverse()) {
      const avg = past?.average[l.key] ?? [];
      const peak = past?.peak[l.key] ?? [];
      for (const [a, b] of runs) {
        const points: number[] = [];
        for (let i = a; i <= b; i++) if (avg[i] != null) points.push(i);
        if (!points.length) continue;
        // Longer steps hide spikes, so shade up to the peak of each one.
        if (past!.step > 1 && points.length > 1) {
          ctx.beginPath();
          points.forEach((i, n) => ctx[n ? "lineTo" : "moveTo"](x(at[i]), y(peak[i] ?? avg[i]!)));
          for (let n = points.length - 1; n >= 0; n--) ctx.lineTo(x(at[points[n]]), y(avg[points[n]]!));
          ctx.fillStyle = `${l.color}38`;
          ctx.fill();
        }
        ctx.beginPath();
        points.forEach((i, n) => ctx[n ? "lineTo" : "moveTo"](x(at[i]), y(avg[i]!)));
        if (points.length === 1) ctx.lineTo(x(at[points[0]]) + 2, y(avg[points[0]]!));
        ctx.strokeStyle = l.color;
        ctx.lineWidth = 2;
        ctx.lineJoin = "round";
        ctx.stroke();
      }
    }
    ctx.restore();

    if (hover === null || !at.length) return void (tip && setTip(null));
    const want = from + ((hover - LEFT) / (w - LEFT)) * range;
    let i = 0;
    for (let n = 1; n < at.length; n++) if (Math.abs(at[n] - want) < Math.abs(at[i] - want)) i = n;
    if (Math.abs(at[i] - want) > Math.max(gap, range / 40)) return void (tip && setTip(null));
    const px = x(at[i]);
    ctx.strokeStyle = "rgb(255 255 255 / 0.28)";
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.moveTo(px, TOP);
    ctx.lineTo(px, h - BOTTOM);
    ctx.stroke();
    for (const l of lines) {
      const v = past!.average[l.key]?.[i];
      if (v == null) continue;
      ctx.beginPath();
      ctx.arc(px, y(v), 4, 0, 7);
      ctx.fillStyle = l.color;
      ctx.fill();
      ctx.strokeStyle = "#202327";
      ctx.lineWidth = 2;
      ctx.stroke();
    }
    if (tip?.i !== i || Math.abs(tip.x - px) > 0.5) setTip({ x: px, right: px > w * 0.6, i });
  };

  useEffect(() => draw.current());
  useEffect(() => {
    const o = new ResizeObserver(([e]) => {
      size.current = { w: e.contentRect.width, h: e.contentRect.height };
      const c = canvas.current!;
      c.width = Math.round(e.contentRect.width * devicePixelRatio);
      c.height = Math.round(e.contentRect.height * devicePixelRatio);
      draw.current();
    });
    o.observe(box.current!);
    void document.fonts?.ready.then(() => draw.current());
    return () => o.disconnect();
  }, []);

  const when = tip && past?.at[tip.i] ? new Date(past.at[tip.i] * 1000) : null;
  return (
    <div ref={box} className="past-chart">
      <canvas ref={canvas} aria-hidden="true" onPointerMove={(e) => setHover(e.nativeEvent.offsetX)} onPointerLeave={() => setHover(null)} />
      {past && !past.at.length && <p className="none">Nothing recorded yet. This fills in as your PC runs.</p>}
      {tip && when && (
        <div className="past-tip" style={tip.right ? { right: size.current.w - tip.x + 12 } : { left: tip.x + 12 }}>
          <p className="soft">{range > 2 * 86_400 && `${when.toLocaleDateString("en-IE", { weekday: "short" })} `}{clock(when)}{past!.step < 60 && `:${two(when.getSeconds())}`}</p>
          {lines.map((l) => {
            const v = past!.average[l.key]?.[tip.i];
            const p = past!.peak[l.key]?.[tip.i];
            return v != null && (
              <p key={l.key}><i style={{ background: l.color }} />{l.name} <b className="figure">{format(v)}</b>{past!.step > 1 && p != null && format(p) !== format(v) && <span className="soft"> peak {format(p)}</span>}</p>
            );
          })}
        </div>
      )}
    </div>
  );
}
