import type { FC } from "react";
import type { TApplicationTimelineItem } from "@/lib/admin/assemble-application-timeline";

interface IAdminApplicationTimelineProps {
  items: TApplicationTimelineItem[];
}

export const AdminApplicationTimeline: FC<IAdminApplicationTimelineProps> = ({ items }) => {
  return (
    <div className="border border-border bg-card p-5 space-y-4">
      <h2 className="font-heading text-base font-semibold tracking-tight border-b-2 border-primary pb-0.5">
        Timeline
      </h2>
      {items.length === 0 ? (
        <p className="text-muted-foreground text-sm italic">No timeline events.</p>
      ) : (
        <ol className="space-y-3">
          {items.map((item) => (
            <li key={item.id} className="grid gap-1 sm:grid-cols-[minmax(11rem,14rem)_1fr] sm:gap-4">
              <time
                className="text-xs text-muted-foreground tabular-nums"
                dateTime={item.at.toISOString()}
              >
                {item.at.toLocaleString()}
              </time>
              <div className="min-w-0">
                <p className="text-sm text-foreground">
                  {item.travellerLabel ? (
                    <span className="mr-2 text-[10px] font-semibold uppercase tracking-wider text-muted-foreground">
                      {item.travellerLabel}
                    </span>
                  ) : null}
                  {item.title}
                </p>
                {item.detail ? (
                  <p className="text-[11px] text-muted-foreground">{item.detail}</p>
                ) : null}
              </div>
            </li>
          ))}
        </ol>
      )}
    </div>
  );
};
