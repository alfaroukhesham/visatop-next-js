import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

const SRC = readFileSync("lib/analytics/admin-analytics-query.ts", "utf8");

describe("admin analytics paid SQL", () => {
  it("does not treat application.updatedAt as a paid timestamp", () => {
    expect(SRC).not.toContain("application.updatedAt");
  });

  it("uses the earliest payment_succeeded per application", () => {
    expect(SRC).toContain("select min(${analyticsFunnelEvent.occurredAt})");
    expect(SRC).toContain("select min(earliest.occurred_at)");
    expect(SRC).not.toContain("select max(${analyticsFunnelEvent.occurredAt})");
  });

  it("counts paid payment rows and ignores non-paid payment status", () => {
    expect(SRC).toContain("where ${payment.status} = 'paid'");
    expect(SRC).toContain('eq(payment.status, "paid")');
  });
});
