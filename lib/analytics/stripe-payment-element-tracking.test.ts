import { describe, expect, it } from "vitest";
import { stripePaymentElementTrackingDecision } from "@/lib/analytics/stripe-payment-element-tracking";

describe("stripePaymentElementTrackingDecision", () => {
  it("logs ready once per mount", () => {
    const first = stripePaymentElementTrackingDecision(
      { ready: false, inputStarted: false, completed: false },
      { type: "ready" },
    );
    expect(first.eventName).toBe("payment_form_ready");
    const second = stripePaymentElementTrackingDecision(first.next, { type: "ready" });
    expect(second.eventName).toBeNull();
  });

  it("logs input started on first non-empty change and never reads card fields", () => {
    const started = stripePaymentElementTrackingDecision(
      { ready: true, inputStarted: false, completed: false },
      { type: "change", empty: false, complete: false, paymentMethodType: "card" },
    );
    expect(started.eventName).toBe("payment_input_started");
    expect(started.paymentMethodType).toBe("card");
    const again = stripePaymentElementTrackingDecision(started.next, {
      type: "change",
      empty: false,
      complete: false,
      paymentMethodType: "card",
    });
    expect(again.eventName).toBeNull();
  });

  it("logs form completed once when Stripe reports complete", () => {
    const completed = stripePaymentElementTrackingDecision(
      { ready: true, inputStarted: true, completed: false },
      { type: "change", empty: false, complete: true, paymentMethodType: "link" },
    );
    expect(completed.eventName).toBe("payment_form_completed");
    const again = stripePaymentElementTrackingDecision(completed.next, {
      type: "change",
      empty: false,
      complete: true,
      paymentMethodType: "link",
    });
    expect(again.eventName).toBeNull();
  });
});
