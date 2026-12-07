"use client";

import { Card, EmptyState } from "@/components/ui";

export default function Error({
  error,
  reset,
}: {
  error: Error & { digest?: string };
  reset: () => void;
}) {
  return (
    <div className="pd-stack" style={{ maxWidth: 560 }}>
      <Card>
        <EmptyState
          icon="plug"
          title="Couldn't load this page"
          description={
            error.message.startsWith("n8n ")
              ? `${error.message}. Check N8N_BASE_URL and that the workflow is active.`
              : "Something went wrong on our side."
          }
          action="Try again"
          onAction={reset}
        />
      </Card>
    </div>
  );
}
