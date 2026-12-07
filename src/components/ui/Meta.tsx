import { Fragment, type ReactNode } from "react";

/** Row meta parts separated by a "·" (drawn by .pd-rowmeta-sep). Falsy parts are skipped. */
export function Meta({ parts }: { parts: ReactNode[] }) {
  const shown = parts.filter(Boolean);
  return (
    <>
      {shown.map((part, i) => (
        <Fragment key={i}>
          {i > 0 ? <span className="pd-rowmeta-sep" aria-hidden="true" /> : null}
          <span>{part}</span>
        </Fragment>
      ))}
    </>
  );
}
