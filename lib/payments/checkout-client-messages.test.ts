import { describe, expect, it } from "vitest";
import { createCustomerT } from "@/lib/i18n/load-customer-catalog";
import { checkoutErrorToUserMessage } from "./checkout-client-messages";

describe("checkoutErrorToUserMessage", () => {
  it("maps checkout_in_progress to the visible Cancel & Reset control", () => {
    const msg = checkoutErrorToUserMessage({
      code: "CONFLICT",
      details: { reason: "checkout_in_progress" },
    });
    expect(msg).toMatch(/already have a payment session/i);
    expect(msg).toMatch(/Cancel & Reset/);
    expect(msg).not.toMatch(/form below/i);
  });

  it("maps checkout_in_progress in Arabic to the visible reset control", () => {
    const msg = checkoutErrorToUserMessage(
      {
        code: "CONFLICT",
        details: { reason: "checkout_in_progress" },
      },
      createCustomerT("ar"),
    );
    expect(msg).toContain("إلغاء وإعادة التعيين");
    expect(msg).not.toContain("أكمل الدفع");
  });

  it("maps not_ready_for_payment", () => {
    const msg = checkoutErrorToUserMessage({
      code: "CONFLICT",
      details: { reason: "not_ready_for_payment" },
    });
    expect(msg).toMatch(/isn't ready for payment/i);
  });

  it("maps payments_origin_blocked", () => {
    const msg = checkoutErrorToUserMessage({
      code: "PAYMENT_PROVIDER_ERROR",
      details: { reason: "payments_origin_blocked" },
    });
    expect(msg).toMatch(/localhost|https/i);
  });

  it("maps terms_not_accepted", () => {
    const msg = checkoutErrorToUserMessage({
      code: "TERMS_NOT_ACCEPTED",
      details: { reason: "terms_not_accepted" },
    });
    expect(msg).toMatch(/terms of use/i);
  });

  it("maps missing_passport", () => {
    const msg = checkoutErrorToUserMessage({
      code: "VALIDATION_ERROR",
      details: { reason: "missing_passport" },
    });
    expect(msg).toMatch(/passport copy/i);
  });

  it("maps below_minimum to the Ziina minimum copy", () => {
    const msg = checkoutErrorToUserMessage({
      code: "ZIINA_CLIENT_ERROR",
      details: { reason: "below_minimum" },
    });
    expect(msg).toMatch(/2 AED minimum/i);
  });

  it("maps FINCRA_UNAVAILABLE to the generic provider copy", () => {
    const msg = checkoutErrorToUserMessage({
      code: "FINCRA_UNAVAILABLE",
      message: "Fincra checkout failed (HTTP 502)",
    });
    expect(msg).toMatch(/payment partner is temporarily unavailable/i);
  });

  it("maps fincra_pending_open instead of the English server sentence", () => {
    const msg = checkoutErrorToUserMessage({
      code: "CONFLICT",
      message: "An open Fincra payment is still pending. Complete or wait for the existing transfer.",
      details: { reason: "fincra_pending_open" },
    });
    expect(msg).toMatch(/still open/i);
    expect(msg).not.toMatch(/An open Fincra payment/);
  });

  it("ignores generic conflict server message", () => {
    const msg = checkoutErrorToUserMessage({
      code: "CONFLICT",
      message: "Application locked, not ready, or checkout already in progress",
      details: { reason: "checkout_in_progress" },
    });
    expect(msg).not.toMatch(/Application locked/);
  });
});
