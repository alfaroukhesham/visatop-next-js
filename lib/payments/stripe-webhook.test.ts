import crypto from "node:crypto";
import { describe, expect, it } from "vitest";
import {
  classifyStripeRefund,
  matchStripeChargeToPayment,
  parseStripeWebhook,
  planStripeWebhookEffect,
  verifyStripeWebhookSignature,
} from "./stripe-webhook";

const sign = (secret: string, timestamp: string, body: string): string => {
  const digest = crypto.createHmac("sha256", secret).update(`${timestamp}.${body}`, "utf8").digest("hex");
  return `t=${timestamp},v1=${digest}`;
};

const paidBody = JSON.stringify({
  id: "evt_1",
  type: "checkout.session.completed",
  data: {
    object: {
      id: "cs_test_1",
      object: "checkout.session",
      payment_status: "paid",
      payment_intent: "pi_1",
      amount_total: 250000,
      currency: "ngn",
      metadata: { applicationId: "app_1", paymentId: "pay_1", priceQuoteId: "q_1" },
    },
  },
});

describe("verifyStripeWebhookSignature", () => {
  const secret = "whsec_test_secret";
  const now = 1_700_000_000_000;

  it("accepts a v1 signature of the raw body and timestamp", () => {
    const header = sign(secret, "1700000000", paidBody);
    expect(verifyStripeWebhookSignature(paidBody, header, secret, now)).toBe(true);
  });

  it("accepts when one of several v1 signatures matches", () => {
    const header = `t=1700000000,v1=${"ab".repeat(32)},v1=${sign(secret, "1700000000", paidBody).split("v1=")[1]}`;
    expect(verifyStripeWebhookSignature(paidBody, header, secret, now)).toBe(true);
  });

  it("rejects a tampered body, the wrong secret, a missing header, and a stale timestamp", () => {
    const header = sign(secret, "1700000000", paidBody);
    expect(verifyStripeWebhookSignature(`${paidBody} `, header, secret, now)).toBe(false);
    expect(verifyStripeWebhookSignature(paidBody, header, "whsec_other", now)).toBe(false);
    expect(verifyStripeWebhookSignature(paidBody, null, secret, now)).toBe(false);
    expect(verifyStripeWebhookSignature(paidBody, sign(secret, "1699999000", paidBody), secret, now)).toBe(false);
  });
});

describe("parseStripeWebhook and charge match", () => {
  it("reads a paid Checkout Session in minor units and uppercase currency", () => {
    const parsed = parseStripeWebhook(paidBody);
    expect(parsed.kind).toBe("completed");
    if (parsed.kind === "ignored") return;
    expect(parsed.sessionId).toBe("cs_test_1");
    expect(parsed.paymentIntentId).toBe("pi_1");
    expect(parsed.amountMinor).toBe(250000);
    expect(parsed.currency).toBe("NGN");
    expect(parsed.event.metadata.applicationId).toBe("app_1");
    expect(parsed.event.provider).toBe("stripe");
  });

  it("ignores a completed session that is not paid yet", () => {
    const body = paidBody.replace('"payment_status":"paid"', '"payment_status":"unpaid"');
    expect(parseStripeWebhook(body)).toMatchObject({ kind: "ignored" });
  });

  it("matches only the server amount and currency", () => {
    expect(
      matchStripeChargeToPayment({
        expectedAmountMinor: BigInt(250000),
        expectedCurrency: "NGN",
        chargedAmountMinor: 250000,
        chargedCurrency: "ngn",
      }),
    ).toBe("match");
    expect(
      matchStripeChargeToPayment({
        expectedAmountMinor: BigInt(250000),
        expectedCurrency: "NGN",
        chargedAmountMinor: 240000,
        chargedCurrency: "NGN",
      }),
    ).toBe("amount_mismatch");
    expect(
      matchStripeChargeToPayment({
        expectedAmountMinor: BigInt(250000),
        expectedCurrency: "NGN",
        chargedAmountMinor: 250000,
        chargedCurrency: "USD",
      }),
    ).toBe("currency_mismatch");
  });
});

describe("planStripeWebhookEffect", () => {
  it("does not mark paid when the charge does not match", () => {
    expect(
      planStripeWebhookEffect({
        alreadyStored: false,
        parsedKind: "completed",
        hasPayment: true,
        chargeMatch: "currency_mismatch",
        paymentStatus: "checkout_created",
      }),
    ).toBe("mismatch");
  });

  it("treats a stored payload as a duplicate and does not apply it again", () => {
    expect(
      planStripeWebhookEffect({
        alreadyStored: true,
        parsedKind: "completed",
        hasPayment: true,
        chargeMatch: "match",
        paymentStatus: "checkout_created",
      }),
    ).toBe("duplicate");
  });

  it("marks paid once when the charge matches and the event is new", () => {
    expect(
      planStripeWebhookEffect({
        alreadyStored: false,
        parsedKind: "completed",
        hasPayment: true,
        chargeMatch: "match",
        paymentStatus: "checkout_created",
      }),
    ).toBe("mark_paid");
    expect(
      planStripeWebhookEffect({
        alreadyStored: false,
        parsedKind: "completed",
        hasPayment: true,
        chargeMatch: "match",
        paymentStatus: "paid",
      }),
    ).toBe("already_settled");
  });

  it("plans failure and refund without reopening a settled payment", () => {
    expect(
      planStripeWebhookEffect({
        alreadyStored: false,
        parsedKind: "failed",
        hasPayment: true,
        chargeMatch: "skipped",
        paymentStatus: "checkout_created",
      }),
    ).toBe("mark_failed");
    expect(
      planStripeWebhookEffect({
        alreadyStored: false,
        parsedKind: "failed",
        hasPayment: true,
        chargeMatch: "skipped",
        paymentStatus: "paid",
      }),
    ).toBe("already_settled");
    expect(
      planStripeWebhookEffect({
        alreadyStored: false,
        parsedKind: "refunded",
        hasPayment: true,
        chargeMatch: "skipped",
        paymentStatus: "paid",
      }),
    ).toBe("mark_refunded");
  });
});

describe("classifyStripeRefund", () => {
  it("treats a refund for the full charge as a full refund and a smaller amount as partial", () => {
    expect(
      classifyStripeRefund({
        expectedAmountMinor: 5000n,
        expectedCurrency: "USD",
        refundedAmountMinor: 5000,
        refundedCurrency: "usd",
      }),
    ).toBe("full");
    expect(
      classifyStripeRefund({
        expectedAmountMinor: 5000n,
        expectedCurrency: "USD",
        refundedAmountMinor: 1000,
        refundedCurrency: "USD",
      }),
    ).toBe("partial");
  });

  it("does not call a refund full when the currency is missing or different", () => {
    expect(
      classifyStripeRefund({
        expectedAmountMinor: 5000n,
        expectedCurrency: "USD",
        refundedAmountMinor: 5000,
        refundedCurrency: "AED",
      }),
    ).toBe("currency_mismatch");
    expect(
      classifyStripeRefund({
        expectedAmountMinor: 5000n,
        expectedCurrency: "USD",
        refundedAmountMinor: null,
        refundedCurrency: "USD",
      }),
    ).toBe("missing");
  });
});
