import { describe, expect, it } from "vitest";
import { startupCheckOutcome, startupGreeting } from "./startup";

describe("startup greeting", () => {
  const serviceResults = () => Array.from({ length: 5 }, (_, index) => ({
    name: `Service ${index}`,
    serviceName: `Service${index}`,
    state: "Running",
    detail: null,
  }));

  it("considers known stopped states complete, without claiming overall health", () => {
    const services = serviceResults();
    services[0].state = "Stopped";
    expect(startupCheckOutcome(services, null, 12, 54)).toBe("complete");
  });

  it("keeps missing and inaccessible diagnostics explicit", () => {
    expect(startupCheckOutcome(null, null, null, null)).toBe("running");
    expect(startupCheckOutcome(serviceResults(), "Access is denied.", 12, 54)).toBe("limited");
    expect(startupCheckOutcome(serviceResults().slice(0, 4), null, 12, 54)).toBe("limited");
  });

  it("uses a complete-check fallback without claiming overall health", () => {
    expect(startupGreeting("Christopher", "complete").spoken)
      .toBe("Welcome back, Christopher. System check complete.");
  });

  it("makes incomplete and unavailable checks explicit", () => {
    expect(startupGreeting("Sam", "running").spoken)
      .toBe("Welcome back, Sam. System checks are still running.");
    expect(startupGreeting("Sam", "limited").spoken)
      .toBe("Welcome back, Sam. Some system checks are unavailable.");
  });

  it("falls back to the requested name when no name is saved", () => {
    expect(startupGreeting("  ", "complete").welcome).toBe("Welcome back, Christopher.");
  });
});
