import { afterEach, describe, expect, it, vi } from "vitest";
import {
  buildFincraInlineCheckoutData,
  FINCRA_INLINE_PAYMENT_METHODS,
  FINCRA_INLINE_SCRIPT_SRC,
  initializeFincraInlineCheckout,
  resetFincraInlineWidgetLockForTests,
  toFincraInitializeOptions,
} from "./fincra-inline";

describe("Fincra inline checkout payload", () => {
  it("loads the self-hosted checkout@2.2.0 script from this origin", () => {
    expect(FINCRA_INLINE_SCRIPT_SRC).toBe("/visa-processing/vendor/fincra-checkout-2.2.0/inline.min.js");
  });

  it("builds public inline fields from the stored kobo amount and never includes a secret key", () => {
    const data = buildFincraInlineCheckoutData({
      publicKey: "pk_test_public",
      amountMinor: BigInt(18_500_000),
      currency: "NGN",
      paymentMethods: FINCRA_INLINE_PAYMENT_METHODS,
      customer: { name: "Ada Lovelace", email: "ada@example.com", phoneNumber: "+2348012345678" },
      reference: "pay_1",
      feeBearer: "business",
      metadata: { applicationId: "app_1", paymentId: "pay_1" },
    });

    expect(data).toEqual({
      provider: "fincra",
      mode: "inline",
      key: "pk_test_public",
      amount: 185000,
      currency: "NGN",
      paymentMethods: ["card", "bank_transfer"],
      customer: { name: "Ada Lovelace", email: "ada@example.com", phoneNumber: "+2348012345678" },
      reference: "pay_1",
      feeBearer: "business",
      metadata: { applicationId: "app_1", paymentId: "pay_1" },
    });
    expect(JSON.stringify(data)).not.toMatch(/secret|sk_/i);
  });

  it("passes checkout data paymentMethods through to Fincra.initialize", () => {
    const data = buildFincraInlineCheckoutData({
      publicKey: "pk_live",
      amountMinor: BigInt(10000),
      currency: "ZAR",
      paymentMethods: ["card"],
      customer: { name: "A", email: "a@b.c" },
      reference: "pay_9",
      feeBearer: "customer",
      metadata: { paymentId: "pay_9" },
    });
    const options = toFincraInitializeOptions(data, {
      onSuccess: () => undefined,
      onClose: () => undefined,
    });
    expect(options.key).toBe(data.key);
    expect(options.amount).toBe(data.amount);
    expect(options.currency).toBe("ZAR");
    expect(options.reference).toBe("pay_9");
    expect(options.feeBearer).toBe("customer");
    expect(options.metadata).toEqual({ paymentId: "pay_9" });
    expect(options.customer).toEqual({ name: "A", email: "a@b.c" });
    expect(options.paymentMethods).toEqual(["card"]);
  });

  it("does not call Fincra.initialize again while a widget is already open", async () => {
    const data = buildFincraInlineCheckoutData({
      publicKey: "pk_live",
      amountMinor: BigInt(10000),
      currency: "NGN",
      paymentMethods: FINCRA_INLINE_PAYMENT_METHODS,
      customer: { name: "A", email: "ada@mail.com" },
      reference: "pay_9-a1",
      feeBearer: "customer",
      metadata: { paymentId: "pay_9" },
    });
    const initialize = vi.fn(async (_options: { onClose: () => void }) => undefined);
    const first = await initializeFincraInlineCheckout({ initialize }, data, {
      onSuccess: () => undefined,
      onClose: () => undefined,
    });
    const second = await initializeFincraInlineCheckout({ initialize }, data, {
      onSuccess: () => undefined,
      onClose: () => undefined,
    });
    expect(first).toEqual({ ok: true });
    expect(second).toEqual({ ok: false, failure: "already_open" });
    expect(initialize).toHaveBeenCalledTimes(1);
    const opened = initialize.mock.calls[0]?.[0];
    if (!opened) throw new Error("expected Fincra.initialize options");
    opened.onClose();
    const third = await initializeFincraInlineCheckout({ initialize }, data, {
      onSuccess: () => undefined,
      onClose: () => undefined,
    });
    expect(third).toEqual({ ok: true });
    expect(initialize).toHaveBeenCalledTimes(2);
  });
});

afterEach(() => {
  resetFincraInlineWidgetLockForTests();
});