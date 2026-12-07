import { Meta } from "./Meta";
import { cx } from "./cx";
import type { Focus } from "./types";

export interface EventRowProps {
  /** 24-hour "HH:MM", or null for an all-day event. */
  time: string | null;
  title: string;
  meta?: string | string[];
  focus?: Focus;
}

export function EventRow({ time, title, meta, focus }: EventRowProps) {
  return (
    <div className="pd-eventrow">
      <span className="pd-eventtime">{time || "all day"}</span>
      <span className={cx("pd-eventbar", focus && `pd-cat-${focus}`)} />
      <div className="pd-rowtext">
        <div className="pd-rowtitle">{title}</div>
        {meta ? (
          <div className="pd-rowmeta">
            <Meta parts={([] as string[]).concat(meta)} />
          </div>
        ) : null}
      </div>
    </div>
  );
}
