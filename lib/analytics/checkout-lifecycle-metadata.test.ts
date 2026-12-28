import { describe, expect, it } from "vitest";
import {
  checkoutLifecycleMetadataFromFields,
  sanitizeCheckoutDurationSeconds,
  sanitizeCheckoutPaymentMethodType,
} from "@/lib/analytics/checkout-lifecycle-metadata";

describe("checkout lifecycle metadata", () => {
  it("keeps non-PII checkout fields and drops card-like values", () => {
    expect(
      checkoutLifecycleMetadataFromFields({
        durationSeconds: 42,
        inputStarted: true,
        formCompleted: false,
        persisted: false,
        exitReason: "pagehide",
        paymentMethodType: "card",
      }),
    ).toEqual({
      duration_seconds: 42,
      input_started: true,
      form_completed: false,
      persisted: false,
      exit_reason: "pagehide",
      payment_method_type: "card",
    });
    expect(sanitizeCheckoutPaymentMethodType("4242424242424242")).toBeUndefined();
    expect(sanitizeCheckoutDurationSeconds(-1)).toBeUndefined();
    expect(sanitizeCheckoutDurationSeconds(90_000)).toBeUndefined();
  });
});
