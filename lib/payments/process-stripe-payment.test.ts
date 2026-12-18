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

const makeTx = () => {
  const updates: Array<{ set: Record<string, unknown> }> = [];
  let limits = 0;
  const tx = {
    select: () => ({
      from: () => ({
        where: () => ({
          limit: async () => {
            limits += 1;
            return limits === 1 ? [payRow] : [appRow];
          },
          orderBy: async () => [appRow, companion],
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
      values: () => ({
        onConflictDoNothing: () => ({
          returning: async () => [{ id: "evt_row" }],
        }),
      }),
    }),
  };
  return { tx: tx as never, updates };
};

describe("processStripePaymentInTransaction refunds", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("does not record a partial refund as a full refund", async () => {
    const { tx, updates } = makeTx();
    const result = await processStripePaymentInTransaction(tx, {
      parsed: refund(1000, "USD"),
      payloadHash: "hash-partial",
    });
    expect(result.outcome).toBe("applied");
    expect(updates.some((update) => update.set.status === "refunded" || update.set.paymentStatus === "refunded")).toBe(
      false,
    );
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
