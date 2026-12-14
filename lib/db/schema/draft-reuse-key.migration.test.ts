import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { getTableConfig } from "drizzle-orm/pg-core";
import { applicationParty } from "./application-party";

const SQL_PATH = "drizzle/0044_unpaid_draft_reuse_key.sql";

describe("0044 unpaid draft reuse key", () => {
  it("adds a nullable hashed key and a partial unique index", () => {
    const { columns, indexes } = getTableConfig(applicationParty);
    expect(columns.some((column) => column.name === "draft_reuse_key")).toBe(true);
    const index = indexes.find((entry) => entry.config.name === "application_party_draft_reuse_key_uidx");
    expect(index?.config.unique).toBe(true);
    expect(index?.config.where).toBeTruthy();

    const sql = readFileSync(SQL_PATH, "utf8");
    expect(sql).toMatch(/ADD COLUMN "draft_reuse_key" text/);
    expect(sql).toMatch(/CREATE UNIQUE INDEX "application_party_draft_reuse_key_uidx"/);
    expect(sql).toMatch(/WHERE "draft_reuse_key" IS NOT NULL/);
    expect(sql).not.toMatch(/DROP COLUMN/i);

    const journal = JSON.parse(readFileSync("drizzle/meta/_journal.json", "utf8")) as {
      entries: Array<{ tag: string; when: number }>;
    };
    const previous = journal.entries.find(
      (entry) => entry.tag === "0043_payment_succeeded_once_per_application",
    );
    const next = journal.entries.find((entry) => entry.tag === "0044_unpaid_draft_reuse_key");
    expect(previous).toBeTruthy();
    expect(next).toBeTruthy();
    expect(next!.when).toBeGreaterThan(previous!.when);
  });
});
