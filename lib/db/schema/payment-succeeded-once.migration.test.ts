import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { getTableConfig } from "drizzle-orm/pg-core";
import { analyticsFunnelEvent } from "./analytics-funnel-event";

const SQL_PATH = "drizzle/0043_payment_succeeded_once_per_application.sql";

describe("0043 payment_succeeded once per application", () => {
  it("declares a partial unique index on application_id", () => {
    const { indexes } = getTableConfig(analyticsFunnelEvent);
    const index = indexes.find(
      (entry) => entry.config.name === "analytics_funnel_event_payment_succeeded_app_uidx",
    );
    expect(index?.config.unique).toBe(true);
    expect(index?.config.where).toBeTruthy();
  });

  it("deletes later duplicate rows before creating the index", () => {
    const sql = readFileSync(SQL_PATH, "utf8");
    expect(sql).toMatch(/DELETE FROM "analytics_funnel_event"/);
    expect(sql).toMatch(/dup\."event_name" = 'payment_succeeded'/);
    expect(sql).toMatch(/dup\."application_id" IS NOT NULL/);
    expect(sql).toMatch(/ORDER BY keep\."occurred_at" ASC, keep\."id" ASC/);
    expect(sql).toMatch(
      /CREATE UNIQUE INDEX "analytics_funnel_event_payment_succeeded_app_uidx"/,
    );
    expect(sql).toMatch(
      /WHERE "event_name" = 'payment_succeeded' AND "application_id" IS NOT NULL/,
    );
    expect(sql).not.toMatch(/DROP COLUMN/i);
    expect(sql).not.toMatch(/\bDROP TABLE\b/i);

    const journal = JSON.parse(readFileSync("drizzle/meta/_journal.json", "utf8")) as {
      entries: Array<{ tag: string; when: number }>;
    };
    const previous = journal.entries.find((entry) => entry.tag === "0042_travel_date_optional");
    const next = journal.entries.find(
      (entry) => entry.tag === "0043_payment_succeeded_once_per_application",
    );
    expect(previous).toBeTruthy();
    expect(next).toBeTruthy();
    expect(next!.when).toBeGreaterThan(previous!.when);
  });
});
