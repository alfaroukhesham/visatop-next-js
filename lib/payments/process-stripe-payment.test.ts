import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("@/lib/payments/apply-payment-webhook-event", () => ({
  applyPaymentWebhookEvent: vi.fn(async () => ({ didFirstPaidTransition: false })),
  resolvePaymentRowForWebhook: vi.fn(),
}));

vi.mock("@/lib/payments/payment-webhook-db-guard", () => ({
  requirePaymentEventPayloadHashDedupeIndex: vi.fn(async () => undefined),
}));

import { processStripePaymentInTransaction } from "@/lib/payments/process-stripe-payment";
import type { TStripeParsedWebhook } from "@/lib/payments/stripe-webhook";

const payRow = {
  id: "pay_1",
  provider: "stripe",
  applicationId: "app_1",
  amount: 5000n,
  currency: "USD",
  status: "paid",
  providerCheckoutId: "cs_1",
  providerTransactionId: "pi_1",
};

const appRow = {
  id: "app_1",
  partyId: "party_1",
  paymentStatus: "paid",
  travelerIndex: 0,
};

const companion = {
  id: "app_2",
  partyId: "party_1",
  paymentStatus: "paid",
  travelerIndex: 1,
};

const refund = (amountMinor: number | null, currency: string | null): TStripeParsedWebhook => ({
  kind: "refunded",
  eventId: `evt_${amountMinor ?? "none"}`,
  sessionId: "cs_1",
  paymentIntentId: "pi_1",
  amountMinor,
  currency,
  event: {
    provider: "stripe",
    kind: "payment_failed",
    providerPaymentId: "pi_1",
    amountMinor: amountMinor ?? 0,
    currency: currency ?? "",
    metadata: { paymentId: "pay_1" },
    rawEventType: "charge.refunded",
    providerEventId: `evt_${amountMinor ?? "none"}`,
  },
});

const makeTx = (members: Array<Record<string, unknown>> = [appRow, companion]) => {
  const updates: Array<{ set: Record<string, unknown> }> = [];
  const inserts: Array<Record<string, unknown> | Array<Record<string, unknown>>> = [];
  let limits = 0;
  const tx = {
    select: () => ({
      from: () => ({
        where: () => ({
          limit: async () => {
            limits += 1;
            return limits === 1 ? [payRow] : [members[0]];
          },
          orderBy: async () => members,
        }),
      }),
    }),
    update: () => ({
      set: (set: Record<string, unknown>) => ({
        where: async () => {
          updates.push({ set });
          return [];
        },
      }),
    }),
    insert: () => ({
      values: (row: Record<string, unknown> | Array<Record<string, unknown>>) => {
        inserts.push(row);
        return {
          onConflictDoNothing: () => ({
            returning: async () => [{ id: "evt_row" }],
          }),
        };
      },
    }),
  };
  return { tx: tx as never, updates, inserts };
};

const auditRows = (inserts: Array<Record<string, unknown> | Array<Record<string, unknown>>>) =>
  inserts
    .flatMap((row) => (Array.isArray(row) ? row : [row]))
    .filter((row) => row.action === "payment_partial_refund_recorded");

describe("processStripePaymentInTransaction refunds", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("shows a partial refund on every traveller, then a later full refund marks the party refunded", async () => {
    const partial = makeTx();
    const partialResult = await processStripePaymentInTransaction(partial.tx, {
      parsed: refund(1000, "USD"),
      payloadHash: "hash-partial",
    });
    expect(partialResult.outcome).toBe("applied");
    expect(
      partial.updates.some((update) => update.set.status === "refunded" || update.set.paymentStatus === "refunded"),
    ).toBe(false);
    const audits = auditRows(partial.inserts);
    expect(audits.map((row) => row.entityId).sort()).toEqual(["app_1", "app_2"]);
    expect(audits.every((row) => row.entityType === "application")).toBe(true);
    expect(audits.every((row) => row.entityId !== "pay_1")).toBe(true);
    expect(
      partial.updates.filter(
        (update) => update.set.adminAttentionRequired === true && update.set.adminAttentionReason === "stripe_partial_refund",
      ),
    ).toHaveLength(2);

    const full = makeTx([
      { ...appRow, adminAttentionRequired: true, adminAttentionReason: "stripe_partial_refund" },
      { ...companion, adminAttentionRequired: true, adminAttentionReason: "stripe_partial_refund" },
    ]);
    const fullResult = await processStripePaymentInTransaction(full.tx, {
      parsed: refund(5000, "USD"),
      payloadHash: "hash-full-after-partial",
    });
    expect(fullResult.outcome).toBe("applied");
    expect(full.updates.filter((update) => update.set.status === "refunded")).toHaveLength(1);
    expect(full.updates.filter((update) => update.set.paymentStatus === "refunded").length).toBeGreaterThanOrEqual(3);
    expect(
      full.updates.filter(
        (update) => update.set.adminAttentionRequired === false && update.set.adminAttentionReason === null,
      ),
    ).toHaveLength(2);
  });

  it("keeps a Fincra attention reason through a partial refund and a later full refund", async () => {
    const members = [
      { ...appRow, adminAttentionRequired: true, adminAttentionReason: "fincra_amount_mismatch" },
      { ...companion, adminAttentionRequired: true, adminAttentionReason: "fincra_variance_underpayment" },
    ];
    const partial = makeTx(members);
    const partialResult = await processStripePaymentInTransaction(partial.tx, {
      parsed: refund(1000, "USD"),
      payloadHash: "hash-partial-fincra",
    });
    expect(partialResult.outcome).toBe("applied");
    expect(auditRows(partial.inserts).map((row) => row.entityId).sort()).toEqual(["app_1", "app_2"]);
    expect(partial.updates.some((update) => update.set.status === "refunded" || update.set.paymentStatus === "refunded")).toBe(
      false,
    );
    expect(partial.updates.some((update) => update.set.adminAttentionReason === "stripe_partial_refund")).toBe(false);
    expect(partial.updates.some((update) => update.set.adminAttentionRequired === false)).toBe(false);

    const full = makeTx(members);
    const fullResult = await processStripePaymentInTransaction(full.tx, {
      parsed: refund(5000, "USD"),
      payloadHash: "hash-full-fincra",
    });
    expect(fullResult.outcome).toBe("applied");
    expect(full.updates.filter((update) => update.set.paymentStatus === "refunded").length).toBeGreaterThanOrEqual(2);
    expect(full.updates.some((update) => update.set.adminAttentionRequired === false)).toBe(false);
    expect(full.updates.some((update) => update.set.adminAttentionReason === null)).toBe(false);
  });

  it("keeps a document-retention attention flag with no reason through a partial and a full refund", async () => {
    const members = [
      { ...appRow, adminAttentionRequired: true, adminAttentionReason: null },
      { ...companion, adminAttentionRequired: true, adminAttentionReason: null },
    ];
    const partial = makeTx(members);
    await processStripePaymentInTransaction(partial.tx, {
      parsed: refund(1000, "USD"),
      payloadHash: "hash-partial-docs",
    });
    expect(auditRows(partial.inserts)).toHaveLength(2);
    expect(partial.updates.some((update) => update.set.adminAttentionReason === "stripe_partial_refund")).toBe(false);

    const full = makeTx(members);
    const fullResult = await processStripePaymentInTransaction(full.tx, {
      parsed: refund(5000, "USD"),
      payloadHash: "hash-full-docs",
    });
    expect(fullResult.outcome).toBe("applied");
    expect(full.updates.filter((update) => update.set.paymentStatus === "refunded").length).toBeGreaterThanOrEqual(2);
    expect(full.updates.some((update) => update.set.adminAttentionRequired === false)).toBe(false);
    expect(full.updates.some((update) => "adminAttentionReason" in update.set)).toBe(false);
  });

  it("marks the payment and every traveller on that party payment refunded for a full refund", async () => {
    const { tx, updates } = makeTx();
    const result = await processStripePaymentInTransaction(tx, {
      parsed: refund(5000, "USD"),
      payloadHash: "hash-full",
    });
    expect(result.outcome).toBe("applied");
    expect(updates.filter((update) => update.set.status === "refunded")).toHaveLength(1);
    expect(updates.filter((update) => update.set.paymentStatus === "refunded").length).toBeGreaterThanOrEqual(3);
  });
});
