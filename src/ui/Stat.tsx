import type { ReactNode } from "react";
import type { Reading } from "../core/bridge";
import { useReading } from "../core/readings";

/** One live figure with its name. Shows nothing if the PC doesn't report it. */
export function Stat({ name, pick, high, instead }: {
  name: string; pick: (r: Reading) => string | null; high?: (r: Reading) => boolean; instead?: ReactNode;
}) {
  const value = useReading(pick);
  const hot = useReading(high ?? (() => false));
  if (value === null && !instead) return null;
  return (
    <div className="stat">
      <span className="soft">{name}</span>
      {value === null ? instead : <strong className={`figure${hot ? " high" : ""}`}>{value}</strong>}
    </div>
  );
}
