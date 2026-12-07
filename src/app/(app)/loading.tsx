import { LoadingVeil } from "@/components/ui";

/** Skeleton rows in panel-2 at the real row height, blurred behind the loading word. */
function SkeletonCard({ rows }: { rows: number }) {
  return (
    <div className="pd-section">
      <span className="pd-skel pd-skel-label" />
      <div className="pd-card pd-list pd-loading" aria-hidden="true">
        {Array.from({ length: rows }, (_, i) => (
          <div key={i} style={{ padding: "var(--space-1) 0" }}>
            <span className="pd-skel pd-skel-row" />
          </div>
        ))}
        <LoadingVeil />
      </div>
    </div>
  );
}

export default function Loading() {
  return (
    <div role="status" aria-label="Loading" style={{ display: "contents" }}>
      <div className="pd-stack" style={{ gap: 16 }}>
        <span className="pd-skel pd-skel-title" />
        <div className="pd-row">
          {Array.from({ length: 4 }, (_, i) => (
            <span key={i} className="pd-skel pd-skel-chip" />
          ))}
        </div>
      </div>
      <div className="pd-grid3">
        {[2, 3, 3].map((rows, col) => (
          <div key={col} className="pd-col">
            <SkeletonCard rows={rows} />
            <SkeletonCard rows={rows} />
          </div>
        ))}
      </div>
    </div>
  );
}
