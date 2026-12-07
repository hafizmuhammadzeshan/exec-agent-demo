import { cx } from "./cx";

export interface PortalTileProps {
  name: string;
  /** Two-letter mark; defaults to the first two letters of the name. */
  mark?: string;
  detail?: string;
  connected?: boolean;
  onClick?: () => void;
}

export function PortalTile({ name, mark, detail, connected, onClick }: PortalTileProps) {
  return (
    <button type="button" className="pd-portal" onClick={onClick}>
      <span className="pd-portal-mark" aria-hidden="true">
        {mark || name.slice(0, 2)}
      </span>
      <span>
        <span className="pd-portal-name" style={{ display: "block" }}>
          {name}
        </span>
        <span className="pd-portal-sub">
          <span className={cx("pd-portal-status", connected && "on")} />
          {connected ? detail || "Connected" : "Not connected"}
        </span>
      </span>
    </button>
  );
}
