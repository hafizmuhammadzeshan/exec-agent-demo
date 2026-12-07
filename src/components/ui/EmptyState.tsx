import { Button } from "./Button";
import { Icon } from "./Icon";
import { cx } from "./cx";
import type { IconName } from "./types";

export interface EmptyStateProps {
  title?: string;
  /** Say why it's empty and what happens next. */
  description?: string;
  icon?: IconName;
  action?: string;
  onAction?: () => void;
  dashed?: boolean;
}

export function EmptyState({
  title = "Not connected yet",
  description,
  icon = "plug",
  action,
  onAction,
  dashed,
}: EmptyStateProps) {
  return (
    <div className={cx("pd-empty", dashed && "pd-empty-dashed")}>
      <Icon name={icon} />
      <div>
        <div className="pd-empty-title">{title}</div>
        {description ? <div>{description}</div> : null}
      </div>
      {action ? (
        <Button size="sm" variant="secondary" onClick={onAction}>
          {action}
        </Button>
      ) : null}
    </div>
  );
}
