import crypto from "node:crypto";
import { beforeEach, describe, expect, it, vi } from "vitest";

const harness = vi.hoisted(() => ({
  process: vi.fn(async () => ({ outcome: "applied", firstPaidApplicationId: null })),
}));

vi.mock("next/headers", () => ({
  headers: async () => new Headers({ "x-request-id": "stripe-wh" }),
}));

vi.mock("@/lib/db/actor-context", () => ({
  withSystemDbActor: vi.fn(async (fn: (tx: unknown) => Promise<unknown>) => fn({})),
}));

vi.mock("@/lib/payments/webhook-health", () => ({
  PLATFORM_KEY_LAST_WEBHOOK_STRIPE: "last_webhook_received_at_stripe",
  markWebhookReceivedNow: vi.fn(async () => undefined),
}));

vi.mock("@/lib/payments/process-stripe-payment", () => ({
  processStripePaymentInTransaction: harness.process,
}));

vi.mock("@/lib/payments/ziina-payment-side-effects", () => ({
  scheduleZiinaPaidSideEffects: vi.fn(),
}));

import { POST } from "./route";

const secret = "whsec_route_test";
const body = JSON.stringify({
  id: "evt_route",
  type: "checkout.session.completed",
  data: {
    object: {
      id: "cs_route",
      payment_status: "paid",
      payment_intent: "pi_route",
      amount_total: 1000,
      currency: "usd",
      metadata: { applicationId: "app", paymentId: "pay" },
    },
  },
});

const headerFor = (raw: string, signingSecret = secret): string => {
  const t = "1700000000";
  const digest = crypto.createHmac("sha256", signingSecret).update(`${t}.${raw}`, "utf8").digest("hex");
  return `t=${t},v1=${digest}`;
};

describe("POST /api/webhooks/stripe", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.useFakeTimers();
    vi.setSystemTime(new Date("2023-11-14T22:13:20.000Z"));
    process.env.STRIPE_SECRET_KEY = "sk_test_route";
    process.env.STRIPE_PUBLISHABLE_KEY = "pk_test_route";
    process.env.STRIPE_WEBHOOK_SECRET = secret;
  });

  it("rejects a missing or invalid signature before processing", async () => {
    const res = await POST(new Request("http://localhost/api/webhooks/stripe", { method: "POST", body }));
    expect(res.status).toBe(401);
    expect(harness.process).not.toHaveBeenCalled();
  });

  it("processes a verified event once per delivery", async () => {
    const res = await POST(
      new Request("http://localhost/api/webhooks/stripe", {
        method: "POST",
        headers: { "stripe-signature": headerFor(body) },
        body,
      }),
    );
    expect(res.status).toBe(200);
    expect(harness.process).toHaveBeenCalledTimes(1);
    const second = await POST(
      new Request("http://localhost/api/webhooks/stripe", {
        method: "POST",
        headers: { "stripe-signature": headerFor(body) },
        body,
      }),
    );
    expect(second.status).toBe(200);
    expect(harness.process).toHaveBeenCalledTimes(2);
  });
});
