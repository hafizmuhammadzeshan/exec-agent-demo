"use client";

import { useState, type ReactNode } from "react";
import { Icon } from "./Icon";
import { Meta } from "./Meta";
import { Tag } from "./Tag";
import { cx } from "./cx";
import type { Focus } from "./types";

export interface TaskRowProps {
  title: string;
  source?: string;
  due?: string;
  overdue?: boolean;
  focus?: Focus;
  done?: boolean;
  onToggle?: (done: boolean) => void;
  trailing?: ReactNode;
}

const capitalise = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);

export function TaskRow({
  title,
  source,
  due,
  overdue,
  focus,
  done,
  onToggle,
  trailing,
}: TaskRowProps) {
  const [inner, setInner] = useState(!!done);
  // Controlled only when both `done` and `onToggle` are given; otherwise `done` just seeds the state.
  const checked = done != null && onToggle ? done : inner;

  return (
    <div className="pd-taskrow" data-done={checked ? "true" : "false"}>
      <button
        type="button"
        role="checkbox"
        className="pd-check"
        aria-checked={checked ? "true" : "false"}
        aria-label={`Complete ${title}`}
        onClick={() => {
          setInner(!checked);
          onToggle?.(!checked);
        }}
      >
        {checked ? <Icon name="check" /> : null}
      </button>
      <div className="pd-rowtext">
        <div className="pd-rowtitle">{title}</div>
        <div className="pd-rowmeta">
          {focus ? (
            <Tag tone={focus} dot>
              {capitalise(focus)}
            </Tag>
          ) : null}
          <Meta
            parts={[
              source,
              due ? <span className={cx(overdue && "pd-overdue")}>{due}</span> : null,
            ]}
          />
        </div>
      </div>
      {trailing ?? null}
    </div>
  );
}
