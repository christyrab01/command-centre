const LOCALE = "en-IE";
const UNITS = ["B", "KB", "MB", "GB", "TB"];

export function bytes(n: number, floor = 0): string {
  let i = floor;
  let v = n / 1024 ** floor;
  while (v >= 1000 && i < UNITS.length - 1) {
    v /= 1024;
    i++;
  }
  return `${v >= 100 || i === 0 ? Math.round(v) : v.toFixed(v >= 10 ? 0 : 1)} ${UNITS[i]}`;
}
/** Network and disk speeds never flicker between bytes and kilobytes. */
export const speed = (n: number) => `${bytes(n, 1)}/s`;
export const degrees = (t: number) => `${Math.round(t)}°C`;
/** Clock speeds, from megahertz. */
export const hertz = (mhz: number) => (mhz >= 1000 ? `${(mhz / 1000).toFixed(2)} GHz` : `${Math.round(mhz)} MHz`);
export const watts = (w: number) => `${Math.round(w)} W`;
export const percent = (n: number) => `${Math.round(n)}%`;

const two = (n: number) => String(n).padStart(2, "0");
/** A calendar day in local time, as saved: 2026-12-29. */
export const dayKey = (d: Date) => `${d.getFullYear()}-${two(d.getMonth() + 1)}-${two(d.getDate())}`;
export const fromKey = (k: string) => new Date(`${k}T00:00:00`);
export const addDays = (d: Date, n: number) => new Date(d.getFullYear(), d.getMonth(), d.getDate() + n);

export const longDate = (d: Date) => d.toLocaleDateString(LOCALE, { weekday: "long", day: "numeric", month: "long" });
export const monthName = (d: Date) => d.toLocaleDateString(LOCALE, { month: "long", year: "numeric" });

export function relativeDay(key: string, today = new Date()): string {
  const days = Math.round((fromKey(key).getTime() - fromKey(dayKey(today)).getTime()) / 864e5);
  if (days === 0) return "Today";
  if (days === 1) return "Tomorrow";
  if (days === -1) return "Yesterday";
  const d = fromKey(key);
  if (days > 1 && days < 7) return d.toLocaleDateString(LOCALE, { weekday: "long" });
  return d.toLocaleDateString(LOCALE, { day: "numeric", month: "short", ...(d.getFullYear() !== today.getFullYear() && { year: "numeric" }) });
}

export function duration(ms: number): string {
  const m = Math.floor(ms / 6e4);
  if (m < 60) return `${m} min`;
  const h = Math.floor(m / 60);
  if (h < 24) return m % 60 ? `${h} h ${m % 60} min` : `${h} h`;
  const d = Math.floor(h / 24);
  return h % 24 ? `${d} d ${h % 24} h` : `${d} d`;
}
export function ago(ms: number): string {
  const days = Math.floor((Date.now() - ms) / 864e5);
  if (days < 1) return "Today";
  if (days < 2) return "Yesterday";
  if (days < 14) return `${days} days ago`;
  if (days < 60) return `${Math.round(days / 7)} weeks ago`;
  return new Date(ms).toLocaleDateString(LOCALE, { month: "short", year: "numeric" });
}
