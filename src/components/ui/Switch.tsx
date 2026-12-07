"use client";

import { useControllable } from "./useControllable";

export interface SwitchProps {
  /** Accessible name — the visible text lives in the SettingRow. */
  label: string;
  checked?: boolean;
  defaultChecked?: boolean;
  onChange?: (on: boolean) => void;
}

export function Switch({ label, checked, defaultChecked, onChange }: SwitchProps) {
  const [on, set] = useControllable(checked, !!defaultChecked, onChange);
  return (
    <button
      type="button"
      role="switch"
      className="pd-switch"
      aria-checked={on ? "true" : "false"}
      aria-label={label}
      onClick={() => set(!on)}
    />
  );
}
