import { describe, expect, it } from "vitest";
import type { UsageRow } from "@/types/dash";
import { usageByModel } from "./usage";

const row = (over: Partial<UsageRow>): UsageRow => ({
  date: "2026-10-01",
  agent: "Librarian",
  model: "sonnet",
  inputTokens: 100,
  outputTokens: 10,
  costUsd: 0.1,
  ...over,
});

describe("usageByModel", () => {
  it("sums days and agents per model, costliest first", () => {
    const out = usageByModel([
      row({ model: "haiku", costUsd: 0.05 }),
      row({ model: "sonnet", date: "2026-10-01" }),
      row({ model: "sonnet", date: "2026-10-02", agent: "Scheduler", inputTokens: 50 }),
    ]);
    expect(out.map((m) => m.model)).toEqual(["sonnet", "haiku"]);
    expect(out[0]).toMatchObject({ inputTokens: 150, outputTokens: 20 });
    expect(out[0]!.costUsd).toBeCloseTo(0.2);
  });

  it("is empty for no rows and names a blank model", () => {
    expect(usageByModel([])).toEqual([]);
    expect(usageByModel([row({ model: "" })])[0]!.model).toBe("unknown");
  });
});
