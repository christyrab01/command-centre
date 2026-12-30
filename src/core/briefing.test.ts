import { describe, expect, it } from "vitest";
import { chooseDailyQuote, dailyGreeting } from "./briefing";
import { starterConfig } from "./store/defaults";
import type { DailyBriefingSettings } from "./store/types";

describe("daily briefing", () => {
  it("uses a time-sensitive greeting and a saved name", () => {
    expect(dailyGreeting(new Date(2026, 3, 5, 8), "Chris")).toBe("Good morning, Chris.");
    expect(dailyGreeting(new Date(2026, 3, 5, 14), "")).toBe("Good afternoon, Christopher.");
    expect(dailyGreeting(new Date(2026, 3, 5, 21), "Chris")).toBe("Good evening, Chris.");
  });

  it("keeps the day's quote stable and avoids earlier quotes until the pool cycles", () => {
    const prefs = starterConfig().briefing;
    const first = chooseDailyQuote(prefs, "2026-04-05", () => 0);
    const sameDay = chooseDailyQuote({ ...prefs, ...first }, "2026-04-05", () => 0.9);
    expect(sameDay.quote.id).toBe(first.quote.id);

    const next = chooseDailyQuote({ ...prefs, ...first }, "2026-04-06", () => 0);
    expect(next.quote.id).not.toBe(first.quote.id);
  });

  it("limits the quote pool to the selected categories", () => {
    const prefs: DailyBriefingSettings = { ...starterConfig().briefing, categories: ["fitness"] };
    const result = chooseDailyQuote(prefs, "2026-04-05", () => 0.5);
    expect(result.quote.categories).toContain("fitness");
  });

  it("uses every eligible quote once before starting a new cycle", () => {
    let settings = starterConfig().briefing;
    const seen = new Set<string>();
    for (let day = 1; day <= 13; day++) {
      const result = chooseDailyQuote(settings, `2026-04-${String(day).padStart(2, "0")}`, () => 0);
      expect(seen.has(result.quote.id)).toBe(false);
      seen.add(result.quote.id);
      settings = { ...settings, ...result };
    }
    expect(seen.size).toBe(13);
    expect(chooseDailyQuote(settings, "2026-04-14", () => 0).quote.id).toBe([...seen][0]);
  });
});
