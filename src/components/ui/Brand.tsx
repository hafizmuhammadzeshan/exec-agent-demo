"use client";

import { useBrand } from "./BrandProvider";

export interface BrandProps {
  /** Line under the name. `false` hides it. */
  subtitle?: string | false;
  collapsed?: boolean;
}

/** Initials monogram on `accent` plus the owner's name in the display face. */
export function Brand({ subtitle, collapsed }: BrandProps) {
  const { ownerName, initials } = useBrand();
  return (
    <div className="pd-brand">
      <span className="pd-monogram" aria-hidden="true">
        {initials}
      </span>
      {collapsed ? null : (
        <span className="pd-brand-text">
          <span className="pd-brand-name">{ownerName}</span>
          {subtitle === false ? null : (
            <span className="pd-brand-sub">{subtitle || "Personal dashboard"}</span>
          )}
        </span>
      )}
    </div>
  );
}
