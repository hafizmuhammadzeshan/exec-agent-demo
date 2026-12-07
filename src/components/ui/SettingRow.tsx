import type { ReactNode } from "react";

export interface SettingRowProps {
  title: string;
  description?: string;
  /** Switch, SegmentedControl (size="sm") or input.pd-number. */
  control: ReactNode;
}

export function SettingRow({ title, description, control }: SettingRowProps) {
  return (
    <div className="pd-setting">
      <div className="pd-setting-text">
        <div className="pd-rowtitle">{title}</div>
        {description ? <div className="pd-setting-desc">{description}</div> : null}
      </div>
      {control}
    </div>
  );
}
