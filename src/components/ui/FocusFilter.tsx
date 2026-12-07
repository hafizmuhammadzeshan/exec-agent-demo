"use client";

import { Chip } from "./Chip";
import { IconButton } from "./IconButton";
import { useControllable } from "./useControllable";
import type { FocusOption } from "./types";

export const FOCUS_OPTIONS: FocusOption[] = [
  { id: "everything", label: "Everything" },
  { id: "personal", label: "Personal", dot: "personal" },
  { id: "family", label: "Family", dot: "family" },
  { id: "work", label: "Work", dot: "work" },
];

export interface FocusFilterProps {
  value?: string;
  defaultValue?: string;
  onChange?: (id: string) => void;
  options?: FocusOption[];
  /** Shows the Slicers icon button at the end of the row. */
  onSlicers?: () => void;
  label?: string;
}

/** Everything / Personal / Family / Work. `space-4` below the page header. */
export function FocusFilter({
  value,
  defaultValue,
  onChange,
  options = FOCUS_OPTIONS,
  onSlicers,
  label = "Focus",
}: FocusFilterProps) {
  const [current, set] = useControllable(value, defaultValue ?? options[0]?.id ?? "", onChange);
  return (
    <div className="pd-chips" role="group" aria-label={label}>
      {options.map((o) => (
        <Chip
          key={o.id}
          selected={current === o.id}
          dot={o.dot}
          count={o.count}
          onClick={() => set(o.id)}
        >
          {o.label}
        </Chip>
      ))}
      {onSlicers ? (
        <IconButton icon="sliders" label="Slicers" size="sm" variant="ghost" onClick={onSlicers} />
      ) : null}
    </div>
  );
}
