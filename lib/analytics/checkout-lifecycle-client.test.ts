/** @vitest-environment jsdom */

import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { CHECKOUT_LIFECYCLE_EVENTS } from "@/lib/analytics/checkout-lifecycle-events";
import {
  CHECKOUT_HIDDEN_RETURNED_PAIR_CAP,
  checkoutLifecycleSnapshot,
  clearCheckoutPaymentSubmitted,
  markCheckoutFormCompleted,
  markCheckoutInputStarted,
  markCheckoutPaymentSubmitted,
  resetCheckoutLifecycleForTests,
  resumeCheckoutLifecycleAfterBfcache,
  sendCheckoutExit,
  sendCheckoutHiddenOrReturned,
  sendCheckoutLifecycleEvent,
  shouldEmitCheckoutExit,
} from "@/lib/analytics/checkout-lifecycle-client";

const beaconNames = (): string[] =>
  (fetch as ReturnType<typeof vi.fn>).mock.calls.map((call) => {
    const body = JSON.parse(String(call[1]?.body ?? "{}")) as { eventName?: string };
    return body.eventName ?? "";
  });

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

  it("resumes exit tracking after a failed submit so a later close is recorded", () => {
    markCheckoutPaymentSubmitted();
    expect(shouldEmitCheckoutExit()).toBe(false);
    clearCheckoutPaymentSubmitted();
    expect(shouldEmitCheckoutExit()).toBe(true);
    sendCheckoutExit("app-1", { persisted: false, reason: "pagehide" });
    expect(beaconNames()).toEqual(["checkout_closed"]);
  });

  it("caps repeated tab hide/return beacons per mount", () => {
    for (let i = 0; i < CHECKOUT_HIDDEN_RETURNED_PAIR_CAP + 3; i += 1) {
      sendCheckoutHiddenOrReturned("app-1", true);
      sendCheckoutHiddenOrReturned("app-1", false);
    }
    expect(beaconNames()).toHaveLength(CHECKOUT_HIDDEN_RETURNED_PAIR_CAP * 2);
    expect(beaconNames().filter((name) => name === "checkout_hidden")).toHaveLength(
      CHECKOUT_HIDDEN_RETURNED_PAIR_CAP,
    );
  });

  it("emits checkout_closed after a persisted pagehide once bfcache restore resets exit state", () => {
    sendCheckoutExit("app-1", { persisted: true, reason: "pagehide" });
    expect(beaconNames()).toEqual(["checkout_left"]);
    expect(shouldEmitCheckoutExit()).toBe(false);
    resumeCheckoutLifecycleAfterBfcache();
    expect(shouldEmitCheckoutExit()).toBe(true);
    sendCheckoutExit("app-1", { persisted: false, reason: "pagehide" });
    expect(beaconNames()).toEqual(["checkout_left", "checkout_closed"]);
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
