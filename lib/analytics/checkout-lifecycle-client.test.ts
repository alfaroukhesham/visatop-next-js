/** @vitest-environment jsdom */

import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { CHECKOUT_LIFECYCLE_EVENTS } from "@/lib/analytics/checkout-lifecycle-events";
import {
  checkoutLifecycleSnapshot,
  markCheckoutFormCompleted,
  markCheckoutInputStarted,
  markCheckoutPaymentSubmitted,
  resetCheckoutLifecycleForTests,
  sendCheckoutLifecycleEvent,
  shouldEmitCheckoutExit,
} from "@/lib/analytics/checkout-lifecycle-client";

describe("checkout lifecycle client", () => {
  beforeEach(() => {
    resetCheckoutLifecycleForTests();
    vi.stubGlobal(
      "fetch",
      vi.fn(async () => new Response(JSON.stringify({ ok: true }), { status: 200 })),
    );
  });

  afterEach(() => {
    vi.unstubAllGlobals();
    resetCheckoutLifecycleForTests();
  });

  it("tracks input and completion flags without payment data", () => {
    markCheckoutInputStarted("card");
    markCheckoutFormCompleted();
    expect(checkoutLifecycleSnapshot()).toMatchObject({
      inputStarted: true,
      formCompleted: true,
      paymentMethodType: "card",
      submitted: false,
    });
  });

  it("stops exit tracking after payment submit", () => {
    expect(shouldEmitCheckoutExit()).toBe(true);
    markCheckoutPaymentSubmitted();
    expect(shouldEmitCheckoutExit()).toBe(false);
  });

  it("sends a first-party beacon with only non-PII lifecycle fields", () => {
    markCheckoutInputStarted("link");
    sendCheckoutLifecycleEvent(CHECKOUT_LIFECYCLE_EVENTS.checkoutClosed, {
      applicationId: "app-1",
      durationSeconds: 12,
      persisted: false,
      reason: "pagehide",
    });
    expect(fetch).toHaveBeenCalled();
    const body = JSON.parse(String((fetch as ReturnType<typeof vi.fn>).mock.calls[0]?.[1]?.body));
    expect(body.eventName).toBe("checkout_closed");
    expect(body.applicationId).toBe("app-1");
    expect(body.durationSeconds).toBe(12);
    expect(body.inputStarted).toBe(true);
    expect(body.formCompleted).toBe(false);
    expect(body.persisted).toBe(false);
    expect(body.reason).toBe("pagehide");
    expect(JSON.stringify(body)).not.toMatch(/cardNumber|cvc|passport|email/i);
  });
});
