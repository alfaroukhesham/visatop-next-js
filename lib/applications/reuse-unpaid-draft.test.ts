import { describe, expect, it } from "vitest";
import { generateResumeToken } from "./resume-token";
import {
  DRAFT_REUSE_WINDOW_MS,
  callerMayReuseDraft,
  checkoutBlocksReuse,
  createInProcessDraftLock,
  draftReuseLockKey,
  firstReusableDraftForCaller,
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
  userId: null,
  resumeTokenHash: "hash-1",
  previousResumeTokenHash: null,
  previousResumeTokenExpiresAt: null,
  checkoutBlocked: false,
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
    expect(pickReusableDraft([row({ paymentStatus: "checkout_created" })], query)).toBeNull();
    expect(pickReusableDraft([row({ checkoutBlocked: true })], query)).toBeNull();
    expect(pickReusableDraft([row({ guestEmail: "other@example.com" })], query)).toBeNull();
  });
});

describe("firstReusableDraftForCaller", () => {
  it("skips a newer guest draft and reuses the signed-in owner's older draft", () => {
    const guest = row({
      partyId: "guest-new",
      userId: null,
      createdAt: new Date(now.getTime() - 60 * 1000),
    });
    const owner = row({
      partyId: "owner-old",
      userId: "user-1",
      createdAt: new Date(now.getTime() - 5 * 60 * 1000),
    });
    const mayReuse = (candidate: TReusableDraftRow) =>
      callerMayReuseDraft({
        row: candidate,
        isGuest: false,
        userId: "user-1",
        resumeCookiePlains: [],
        now,
      });
    expect(firstReusableDraftForCaller([guest, owner], query, mayReuse)?.partyId).toBe("owner-old");
    expect(firstReusableDraftForCaller([guest], query, mayReuse)).toBeNull();
  });
});

describe("checkoutBlocksReuse", () => {
  it("blocks a pending checkout or an in-flight payment, not a failed one", () => {
    expect(checkoutBlocksReuse({ checkoutState: "pending", paymentStillOpen: false })).toBe(true);
    expect(checkoutBlocksReuse({ checkoutState: "none", paymentStillOpen: true })).toBe(true);
    expect(checkoutBlocksReuse({ checkoutState: "none", paymentStillOpen: false })).toBe(false);
    expect(checkoutBlocksReuse({ checkoutState: null, paymentStillOpen: false })).toBe(false);
  });
});

describe("callerMayReuseDraft", () => {
  it("refuses a guest who does not hold this draft's resume cookie", () => {
    const { plainToken } = generateResumeToken();
    const draft = row();
    expect(
      callerMayReuseDraft({
        row: draft,
        isGuest: true,
        userId: null,
        resumeCookiePlains: [],
        now,
      }),
    ).toBe(false);
    expect(
      callerMayReuseDraft({
        row: { ...draft, resumeTokenHash: generateResumeToken().hash },
        isGuest: true,
        userId: null,
        resumeCookiePlains: [plainToken],
        now,
      }),
    ).toBe(false);
  });

  it("allows the guest cookie that matches, or the signed-in owner", () => {
    const { plainToken, hash } = generateResumeToken();
    const draft = row({ resumeTokenHash: hash, userId: "user-1" });
    expect(
      callerMayReuseDraft({
        row: draft,
        isGuest: true,
        userId: null,
        resumeCookiePlains: [plainToken],
        now,
      }),
    ).toBe(true);
    expect(
      callerMayReuseDraft({
        row: draft,
        isGuest: false,
        userId: "user-1",
        resumeCookiePlains: [],
        now,
      }),
    ).toBe(true);
    expect(
      callerMayReuseDraft({
        row: draft,
        isGuest: false,
        userId: "someone-else",
        resumeCookiePlains: [],
        now,
      }),
    ).toBe(false);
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
