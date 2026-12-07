import type { UsageRow } from "@/types/dash";

export interface ModelUsage {
  model: string;
  inputTokens: number;
  outputTokens: number;
  costUsd: number;
}

/** agents/usage rows (one per day, agent and model) summed per model, costliest first. */
export function usageByModel(rows: UsageRow[]): ModelUsage[] {
  const byModel = new Map<string, ModelUsage>();
  for (const r of rows) {
    const key = r.model || "unknown";
    const m = byModel.get(key) ?? { model: key, inputTokens: 0, outputTokens: 0, costUsd: 0 };
    m.inputTokens += r.inputTokens;
    m.outputTokens += r.outputTokens;
    m.costUsd += r.costUsd;
    byModel.set(key, m);
  }
  return [...byModel.values()].sort(
    (a, b) => b.costUsd - a.costUsd || a.model.localeCompare(b.model),
  );
}
