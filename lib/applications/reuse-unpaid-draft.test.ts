import { describe, expect, it } from "vitest";
import {
  DRAFT_REUSE_WINDOW_MS,
  createInProcessDraftLock,
  draftReuseLockKey,
  pickReusableDraft,
  reuseOrCreateDraft,
  type TReusableDraftRow,
} from "./reuse-unpaid-draft";

const now = new Date("2026-06-01T12:00:00.000Z");

const row = (overrides: Partial<TReusableDraftRow> = {}): TReusableDraftRow => ({
  partyId: "party-1",
  createdAt: new Date(now.getTime() - 5 * 60 * 1000),
  paymentStatus: "unpaid",
  nationalityCode: "US",
  guestEmail: "guest@example.com",
  draftExpiresAt: new Date("2026-06-03T12:00:00.000Z"),
  serviceId: "visa-30",
  ...overrides,
});

const query = {
  email: "Guest@Example.com",
  nationalityCode: "us",
  serviceId: "visa-30",
  now,
};

describe("pickReusableDraft", () => {
  it("reuses the same email, visa, and nationality inside 30 minutes", () => {
    expect(pickReusableDraft([row()], query)?.partyId).toBe("party-1");
    expect(
      pickReusableDraft([row({ createdAt: new Date(now.getTime() - DRAFT_REUSE_WINDOW_MS) })], query)?.partyId,
    ).toBe("party-1");
  });

  it("creates a new draft for a different visa, nationality, or an older draft", () => {
    expect(pickReusableDraft([row({ serviceId: "visa-14" })], query)).toBeNull();
    expect(pickReusableDraft([row({ nationalityCode: "IN" })], query)).toBeNull();
    expect(
      pickReusableDraft(
        [row({ createdAt: new Date(now.getTime() - DRAFT_REUSE_WINDOW_MS - 1) })],
        query,
      ),
    ).toBeNull();
    expect(pickReusableDraft([row({ paymentStatus: "paid" })], query)).toBeNull();
    expect(pickReusableDraft([row({ guestEmail: "other@example.com" })], query)).toBeNull();
  });
});

describe("reuseOrCreateDraft", () => {
  it("concurrent requests produce one draft", async () => {
    const rows: TReusableDraftRow[] = [];
    const lock = createInProcessDraftLock();
    const key = draftReuseLockKey(query.email, query.nationalityCode, query.serviceId);
    let inserts = 0;
    const claim = () =>
      reuseOrCreateDraft({
        lockKey: key,
        runLocked: lock,
        find: async () => pickReusableDraft(rows, query)?.partyId ?? null,
        create: async () => {
          await new Promise((resolve) => setTimeout(resolve, 15));
          inserts += 1;
          const created = row({ partyId: `party-${inserts}` });
          rows.push(created);
          return created.partyId;
        },
      });

    const [first, second] = await Promise.all([claim(), claim()]);
    expect(inserts).toBe(1);
    expect(new Set([first.value, second.value]).size).toBe(1);
    expect([first.reused, second.reused].filter(Boolean)).toHaveLength(1);
    expect(rows).toHaveLength(1);
  });
});
