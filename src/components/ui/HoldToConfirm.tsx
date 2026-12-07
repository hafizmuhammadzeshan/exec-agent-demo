"use client";

import { useEffect, useRef, useState, type CSSProperties, type ReactNode } from "react";
import { Icon } from "./Icon";

export interface HoldToConfirmProps {
  /** Hold time in ms. */
  duration?: number;
  onConfirm?: () => void;
  children?: ReactNode;
}

/** Destructive confirmation: the action fires only after the button is held for `duration`. */
export function HoldToConfirm({ duration = 1200, onConfirm, children }: HoldToConfirmProps) {
  const [holding, setHolding] = useState(false);
  const timer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);

  useEffect(() => () => clearTimeout(timer.current), []);

  function start() {
    clearTimeout(timer.current);
    setHolding(true);
    timer.current = setTimeout(() => {
      setHolding(false);
      onConfirm?.();
    }, duration);
  }
  function stop() {
    clearTimeout(timer.current);
    setHolding(false);
  }

  return (
    <button
      type="button"
      className="pd-btn pd-btn-danger pd-hold"
      data-holding={holding ? "true" : "false"}
      style={{ "--hold-ms": `${duration}ms` } as CSSProperties}
      onPointerDown={start}
      onPointerUp={stop}
      onPointerLeave={stop}
      onPointerCancel={stop}
      onKeyDown={(e) => {
        if ((e.key === " " || e.key === "Enter") && !e.repeat) start();
      }}
      onKeyUp={stop}
      onBlur={stop}
    >
      <span className="pd-hold-fill" aria-hidden="true" />
      <Icon name="lock" size="sm" />
      <span>{children || "Hold to lock"}</span>
    </button>
  );
}
