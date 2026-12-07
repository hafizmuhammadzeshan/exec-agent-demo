import type { UsageRow } from "@/types/dash";

const COLUMNS = ["date", "agent", "model", "inputTokens", "outputTokens", "costUsd"] as const;

/** One cell: quoted when needed, and neutralised if a spreadsheet could read it as a formula. */
function cell(value: string | number): string {
  let text = String(value);
  if (/^[=+\-@\t\r]/.test(text) && typeof value === "string") text = `'${text}`;
  return /[",\n\r]/.test(text) ? `"${text.replace(/"/g, '""')}"` : text;
}

/** "Copy as CSV" for agents/usage rows. */
export function usageToCsv(rows: UsageRow[]): string {
  const lines = [COLUMNS.join(",")];
  for (const row of rows) lines.push(COLUMNS.map((c) => cell(row[c])).join(","));
  return lines.join("\n");
}
