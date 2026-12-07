import type { CSSProperties } from "react";
import { cx } from "./cx";
import type { CalendarEvent } from "./types";

export interface CalendarDayProps {
  events?: CalendarEvent[];
  startHour?: number;
  endHour?: number;
  /** "HH:MM" — draws the accent now-line. */
  now?: string;
  legend?: boolean;
}

const HOUR_PX = 48;
const pad = (n: number) => (n < 10 ? `0${n}` : String(n));
const minutes = (t: string) => {
  const [hh = "0", mm = "0"] = t.split(":");
  return Number(hh) * 60 + (Number(mm) || 0);
};

/**
 * Side-by-side columns for events that overlap, like Google Calendar: each group of events that
 * overlap one another (directly or through a chain) shares the width, every event takes the first
 * column free at its start, and an event that overlaps nothing keeps the full width. Returns, per
 * event in the given order, its column and how many columns its group has.
 */
export function layoutColumns(
  events: { start: string; end: string }[],
): { col: number; cols: number }[] {
  const order = events
    // at least 30 minutes: a short event is drawn 22px tall (~28 min), so it reaches the next one
    .map((e, i) => ({ i, s: minutes(e.start), e: Math.max(minutes(e.end), minutes(e.start) + 30) }))
    .sort((a, b) => a.s - b.s || b.e - a.e);
  const out: { col: number; cols: number }[] = events.map(() => ({ col: 0, cols: 1 }));
  let group: typeof order = [];
  let groupEnd = -1;
  let colEnds: number[] = [];
  const close = () => {
    for (const g of group) out[g.i]!.cols = colEnds.length;
    group = [];
    colEnds = [];
  };
  for (const ev of order) {
    if (ev.s >= groupEnd && group.length) close();
    let col = colEnds.findIndex((end) => end <= ev.s);
    if (col === -1) col = colEnds.push(ev.e) - 1;
    else colEnds[col] = ev.e;
    out[ev.i]!.col = col;
    group.push(ev);
    groupEnd = Math.max(groupEnd, ev.e);
  }
  if (group.length) close();
  return out;
}

export function CalendarDay({
  events = [],
  startHour = 6,
  endHour = 20,
  now,
  legend = true,
}: CalendarDayProps) {
  const hours: number[] = [];
  for (let i = startHour; i < endHour; i++) hours.push(i);

  const columns = layoutColumns(events);
  const y = (t: string) => {
    const [hh = "0", mm = "0"] = t.split(":");
    return (Number(hh) - startHour + (Number(mm) || 0) / 60) * HOUR_PX;
  };

  return (
    <div className="pd-stack">
      <div className="pd-cal" style={{ height: (endHour - startHour) * HOUR_PX }}>
        <div className="pd-cal-hours">
          {hours.map((hr) => (
            <div key={hr} className="pd-cal-hour">
              {pad(hr)}:00
            </div>
          ))}
        </div>
        <div className="pd-cal-grid">
          {events.map((e, i) => {
            const top = y(e.start);
            const height = Math.max(y(e.end) - top - 2, 22);
            const { col, cols } = columns[i]!;
            // overlapping events share the width instead of covering each other
            const style: CSSProperties =
              cols > 1
                ? {
                    top: top + 1,
                    height,
                    left: `calc(6px + (100% - 12px) * ${col} / ${cols})`,
                    width: `calc((100% - 12px) / ${cols} - 3px)`,
                    right: "auto",
                  }
                : { top: top + 1, height };
            return (
              <div
                key={`${e.start}-${i}`}
                className={cx(
                  "pd-cal-event",
                  e.focus ?? "personal",
                  e.protected && "protected",
                  height < 28 && "compact",
                )}
                style={style}
              >
                {e.title}
                {height >= 42 ? <small>{`${e.start}–${e.end}`}</small> : null}
              </div>
            );
          })}
          {now ? (
            <div className="pd-cal-now" style={{ top: y(now) }} aria-label={`Now ${now}`} />
          ) : null}
        </div>
      </div>
      {legend === false ? null : (
        <div className="pd-legend">
          <span>
            <i className="pd-cat-personal" />
            Personal
          </span>
          <span>
            <i className="pd-cat-work" />
            Work
          </span>
          <span>
            <i className="pd-cat-family" />
            Family · shared
          </span>
          <span>
            <i style={{ border: "1px dashed var(--ink-3)" }} />
            EA protects
          </span>
          <span>
            <i style={{ background: "var(--accent)", height: 2 }} />
            Now
          </span>
        </div>
      )}
    </div>
  );
}
