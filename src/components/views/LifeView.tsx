"use client";

import { PageFrame } from "@/components/shell/PageFrame";
import { Card, EmptyState, Section, StatGrid } from "@/components/ui";
import { useGlance, useLifeOverview, useSettingsQuery } from "@/lib/dash/hooks";
import { WidgetState } from "./WidgetState";

/** Life isn't wired to a data source yet: life/overview answers NOT_CONNECTED. */
export function LifeView() {
  const overview = useLifeOverview();
  const settings = useSettingsQuery();
  const glance = useGlance(settings.data?.data.hideSensitive, !settings.isPending);

  return (
    <PageFrame title="Life">
      <div className="pd-grid3">
        <div className="pd-col">
          <Section title="At a glance">
            <WidgetState q={glance} meta={glance.data?.meta}>
              <Card>
                <StatGrid
                  items={(glance.data?.data.items ?? []).map((g) => ({
                    label: g.label,
                    value: g.value,
                    note: g.note ?? undefined,
                  }))}
                />
              </Card>
            </WidgetState>
          </Section>
        </div>
        <div className="pd-col">
          <Section title="Overview">
            <WidgetState q={overview} meta={overview.data?.meta}>
              <EmptyState
                dashed
                icon="life"
                title="Nothing to show yet"
                description="Habits, people and goals will appear here once Life has data."
              />
            </WidgetState>
          </Section>
        </div>
      </div>
    </PageFrame>
  );
}
