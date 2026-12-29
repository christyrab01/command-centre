import type { PastSeries, Reading } from "./bridge/types";

const share = (used: number | null | undefined, total: number | null | undefined) => (used != null && total ? (used / total) * 100 : null);

/** The same figure the history keeps, taken from one live reading. Matches
 *  `Reading::sample` on the Windows side. */
export const LIVE: Record<PastSeries, (r: Reading) => number | null> = {
  cpu: (r) => r.cpu, cpuTemp: (r) => r.cpuTemp, cpuClock: (r) => r.cpuClock, cpuPower: (r) => r.cpuPower,
  gpu: (r) => r.gpu?.usage ?? null, gpuTemp: (r) => r.gpu?.temperature ?? null, gpuClock: (r) => r.gpu?.clock ?? null, gpuPower: (r) => r.gpu?.power ?? null,
  memory: (r) => share(r.memUsed, r.memTotal), vram: (r) => share(r.gpu?.memUsed, r.gpu?.memTotal),
  down: (r) => r.netDown, up: (r) => r.netUp, read: (r) => r.diskRead, write: (r) => r.diskWrite,
};
