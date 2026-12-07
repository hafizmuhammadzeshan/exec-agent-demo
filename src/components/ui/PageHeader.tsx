import type { ReactNode } from "react";
import { IconButton } from "./IconButton";
import { cx } from "./cx";
import type { IconName } from "./types";

export interface PageHeaderProps {
  title: ReactNode;
  meta?: ReactNode;
  /** Small line above the title, e.g. the greeting. */
  eyebrow?: ReactNode;
  /** `display-hero` size, for Today's day name. */
  hero?: boolean;
  /** Replace the default utility buttons. `null` hides them. */
  actions?: ReactNode | null;
  onToggleTheme?: () => void;
  /** Icon for the theme button; defaults to the moon. */
  themeIcon?: IconName;
  onWidgets?: () => void;
  onHelp?: () => void;
}

export function PageHeader({
  title,
  meta,
  eyebrow,
  hero,
  actions,
  onToggleTheme,
  themeIcon = "moon",
  onWidgets,
  onHelp,
}: PageHeaderProps) {
  return (
    <header className="pd-pagehead">
      <div className="pd-pagehead-titles">
        {eyebrow ? <span className="pd-pagehead-eyebrow">{eyebrow}</span> : null}
        <h1 className={cx("pd-pagehead-title", hero && "hero")}>
          {title}
          {meta ? <span className="pd-pagehead-meta">{meta}</span> : null}
        </h1>
      </div>
      <div className="pd-pagehead-actions">
        {actions !== undefined ? (
          actions
        ) : (
          <>
            <IconButton icon="apps" label="Widgets" variant="secondary" onClick={onWidgets} />
            <IconButton icon="help" label="Help" variant="secondary" onClick={onHelp} />
            <IconButton
              icon={themeIcon}
              label="Theme"
              variant="secondary"
              onClick={onToggleTheme}
            />
          </>
        )}
      </div>
    </header>
  );
}
