export type CapKey = "daily" | "surge" | "monthly";
export type Caps = Record<CapKey, number | null>;

const MAX_CAP = 100_000;

/** Text from a cap field → an amount with at most two decimals, or a message to show. */
export function parseCap(text: string): { value: number } | { error: string } {
  const t = text.trim();
  if (!/^\d+(\.\d{1,2})?$/.test(t)) return { error: "Enter an amount like 5 or 5.50." };
  const value = Number(t);
  if (value > MAX_CAP) return { error: `Enter an amount up to ${MAX_CAP.toLocaleString()}.` };
  return { value };
}

/** Why `value` can't be saved next to the other caps, or null when it can. */
export function capConflict(key: CapKey, value: number, caps: Caps): string | null {
  if (key === "daily" && caps.monthly != null && value > caps.monthly) {
    return "The daily cap can't be higher than the monthly cap.";
  }
  if (key === "monthly" && caps.daily != null && value < caps.daily) {
    return "The monthly cap can't be lower than the daily cap.";
  }
  return null;
}
