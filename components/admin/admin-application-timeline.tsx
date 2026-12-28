import type { FC } from "react";
import type { TApplicationTimelineItem } from "@/lib/admin/assemble-application-timeline";
import { cn } from "@/lib/utils";

interface IAdminApplicationTimelineProps {
  items: TApplicationTimelineItem[];
}

export const AdminApplicationTimeline: FC<IAdminApplicationTimelineProps> = ({ items }) => {
  const eventCountLabel = items.length === 1 ? "1 event" : `${items.length} events`;

  return (
    <div className="border border-border bg-card p-5 space-y-4">
      <div className="flex flex-wrap items-baseline justify-between gap-2 border-b-2 border-primary pb-0.5">
        <h2 className="font-heading text-base font-semibold tracking-tight">Timeline</h2>
        <p className="text-xs text-muted-foreground tabular-nums">{eventCountLabel}</p>
      </div>
      {items.length === 0 ? (
        <p className="text-muted-foreground text-sm italic">No timeline events.</p>
      ) : (
        <ol className="max-h-[28rem] space-y-4 overflow-y-auto sm:space-y-3">
          {items.map((item) => {
            const alert = item.tone === "alert";
            return (
              <li
                key={item.id}
                className="grid gap-0.5 border-b border-border/40 pb-4 last:border-b-0 last:pb-0 sm:grid-cols-[minmax(11rem,14rem)_1fr] sm:gap-4 sm:border-b-0 sm:pb-0"
              >
                <time
                  className="text-xs text-muted-foreground tabular-nums"
                  dateTime={item.at.toISOString()}
                >
                  {item.at.toLocaleString()}
                </time>
                <div className="min-w-0">
                  <p
                    className={cn(
                      "break-words text-sm",
                      alert ? "font-medium text-destructive" : "text-foreground",
                    )}
                  >
                    {alert ? (
                      <span
                        className="mr-1.5 inline-block h-1.5 w-1.5 rounded-full bg-destructive align-middle"
                        aria-hidden="true"
                      />
                    ) : null}
                    {item.travellerLabel ? (
                      <span className="mr-2 text-[10px] font-semibold uppercase tracking-wider text-muted-foreground">
                        {item.travellerLabel}
                      </span>
                    ) : null}
                    {item.title}
                  </p>
                  {item.detail ? (
                    <p
                      className={cn(
                        "break-words text-xs sm:text-[11px]",
                        alert ? "text-destructive" : "text-muted-foreground",
                      )}
                    >
                      {item.detail}
                    </p>
                  ) : null}
                </div>
              </li>
            );
          })}
        </ol>
      )}
    </div>
  );
};
