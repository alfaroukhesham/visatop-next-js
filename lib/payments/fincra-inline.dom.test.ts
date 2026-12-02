/** @vitest-environment jsdom */

import { afterEach, describe, expect, it, vi } from "vitest";
import {
  buildFincraInlineCheckoutData,
  FINCRA_INLINE_PAYMENT_METHODS,
  initializeFincraInlineCheckout,
  resetFincraInlineWidgetLockForTests,
} from "./fincra-inline";

const checkout = buildFincraInlineCheckoutData({
  publicKey: "pk_test_public",
  amountMinor: BigInt(10000),
  currency: "NGN",
  paymentMethods: FINCRA_INLINE_PAYMENT_METHODS,
  customer: { name: "Ada", email: "ada@mail.com" },
  reference: "pay_dom-a1",
  feeBearer: "business",
  metadata: { paymentId: "pay_dom" },
});

const hooks = { onSuccess: () => undefined, onClose: () => undefined };

afterEach(() => {
  document.body.innerHTML = "";
  resetFincraInlineWidgetLockForTests();
  vi.restoreAllMocks();
});

describe("Fincra inline launch DOM", () => {
  it("removes a leftover modal before initialize and treats null as failure", async () => {
    const leftover = document.createElement("div");
    leftover.className = "fc--modal-content";
    document.body.appendChild(leftover);
    const initialize = vi.fn(async () => {
      expect(document.querySelector(".fc--modal-content")).toBeNull();
      return null;
    });

    const result = await initializeFincraInlineCheckout({ initialize }, checkout, hooks);

    expect(result).toEqual({ ok: false, failure: "null_widget" });
    expect(document.querySelector(".fc--modal-content")).toBeNull();
  });

  it("classifies a 409 payments response as a duplicate reference and removes its message listener", async () => {
    const heard: string[] = [];
    vi.spyOn(window, "fetch").mockResolvedValue(new Response("{}", { status: 409 }));
    const initialize = vi.fn(async (options: { onFailed?: () => void }) => {
      await window.fetch("https://checkout.fincra.com/api/payments", { method: "POST" });
      window.addEventListener("message", () => {
        heard.push("stale");
      });
      window.setTimeout(() => heard.push("late-close"), 2000);
      options.onFailed?.();
    });

    const result = await initializeFincraInlineCheckout({ initialize }, checkout, hooks);

    expect(result).toEqual({ ok: false, failure: "duplicate_reference" });
    window.dispatchEvent(new MessageEvent("message"));
    expect(heard).toEqual([]);
  });

  it("does not keep the previous message listener on the next launch", async () => {
    const heard: string[] = [];
    let generation = 0;
    const initialize = vi.fn(async (_options: { onClose: () => void }) => {
      generation += 1;
      const label = generation === 1 ? "first" : "second";
      window.addEventListener("message", () => {
        heard.push(label);
      });
    });

    const first = await initializeFincraInlineCheckout({ initialize }, checkout, hooks);
    expect(first.ok).toBe(true);
    const opened = initialize.mock.calls[0]?.[0];
    if (!opened) throw new Error("expected Fincra.initialize options");
    opened.onClose();

    const second = await initializeFincraInlineCheckout({ initialize }, checkout, hooks);
    expect(second.ok).toBe(true);
    window.dispatchEvent(new MessageEvent("message"));
    expect(heard).toEqual(["second"]);
  });
});
