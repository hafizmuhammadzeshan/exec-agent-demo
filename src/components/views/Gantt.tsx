import { Card, cx } from "@/components/ui";
import { daysBetween, toDateString } from "@/lib/dash/format";
import type { GanttItem } from "@/types/dash";

interface GanttProps {
  items: GanttItem[];
  /** Days shown before / after today. */
  from?: number;
  to?: number;
}

/** Compact timeline: one bar per task from its start to its end date. Colour = life area. */
export function Gantt({ items, from = -7, to = 30 }: GanttProps) {
  const today = toDateString(new Date());
  const span = to - from;
  const pct = (day: number) => ((Math.min(Math.max(day, from), to) - from) / span) * 100;

  return (
    <Card list>
      {items.map((t) => {
        const start = daysBetween(today, t.start.slice(0, 10));
        const end = daysBetween(today, t.end.slice(0, 10));
        const left = pct(start);
        const width = Math.max(pct(Math.max(end, start)) - left, 2);
        return (
          <div key={t.id} className="pd-gantt-row">
            <div className="pd-gantt-title" title={t.title}>
              {t.title}
            </div>
            <div
              className="pd-gantt-track"
              role="img"
              aria-label={`${t.title}, ${t.start.slice(0, 10)} to ${t.end.slice(0, 10)}`}
            >
              <span
                className={cx(
                  "pd-gantt-bar",
                  t.focus && `pd-cat-${t.focus}`,
                  t.status === "done" && "pd-gantt-done",
                  end < 0 && t.status !== "done" && "pd-overdue-bar",
                )}
                style={{ left: `${left}%`, width: `${width}%` }}
              />
            </div>
          </div>
        );
      })}
    </Card>
  );
}
