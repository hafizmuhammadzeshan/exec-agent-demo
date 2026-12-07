import type { ChangeEventHandler } from "react";
import { Icon } from "./Icon";

export interface SearchFieldProps {
  placeholder?: string;
  label?: string;
  defaultValue?: string;
  /** Keyboard hint shown at the end of the field, e.g. "/". */
  shortcut?: string;
  onChange?: ChangeEventHandler<HTMLInputElement>;
  autoFocus?: boolean;
}

export function SearchField({
  placeholder = "Find anything",
  label,
  defaultValue,
  shortcut,
  onChange,
  autoFocus,
}: SearchFieldProps) {
  return (
    <label className="pd-search">
      <Icon name="search" size="sm" />
      <input
        type="search"
        placeholder={placeholder}
        aria-label={label || "Find"}
        defaultValue={defaultValue}
        onChange={onChange}
        autoFocus={autoFocus}
      />
      {shortcut ? <span className="pd-kbd">{shortcut}</span> : null}
    </label>
  );
}
