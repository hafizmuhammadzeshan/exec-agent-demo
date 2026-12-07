import { cx } from "./cx";
import type { StatItem } from "./types";

export interface StatGridProps {
  items: StatItem[];
}

/** At-a-glance figures in two columns. A missing value renders as "—". */
export function StatGrid({ items }: StatGridProps) {
  return (
    <div className="pd-stats">
      {items.map((s, i) => {
        const empty = s.value == null || s.value === "";
        return (
          <div key={`${s.label}-${i}`} className="pd-stat">
            <span className="pd-stat-label">{s.label}</span>
            <span className={cx("pd-stat-value", empty && "empty")}>{empty ? "—" : s.value}</span>
            {s.note ? <span className="pd-stat-delta">{s.note}</span> : null}
          </div>
        );
      })}
    </div>
  );
}
