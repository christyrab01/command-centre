import type { SystemService } from "../core/bridge";

export type StartupCheckOutcome = "complete" | "running" | "limited";

export function startupCheckOutcome(
  services: SystemService[] | null,
  serviceError: string | null,
  cpu: number | null,
  memory: number | null,
): StartupCheckOutcome {
  if (serviceError !== null) return "limited";
  if (services === null || cpu === null || memory === null) return "running";
  const statusesKnown = services?.length === 5
    && services.every((service) => service.state !== "Unavailable" && service.state !== "Unknown");
  return statusesKnown ? "complete" : "limited";
}

export function startupGreeting(name: string, outcome: StartupCheckOutcome) {
  const person = name.trim() || "Christopher";
  const welcome = `Welcome back, ${person}.`;
  const status = outcome === "complete"
    ? "System check complete."
    : outcome === "limited"
      ? "Some system checks are unavailable."
      : "System checks are still running.";
  return { welcome, status, spoken: `${welcome} ${status}` };
}
