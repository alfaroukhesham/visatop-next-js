import { describe, expect, it } from "vitest";
import {
  keyboardOffsetPx,
  placeOrderFullyInView,
  showMobileStickyPlaceOrder,
} from "./mobile-checkout-submit";

describe("showMobileStickyPlaceOrder", () => {
  const visible = {
    mobile: true,
    paymentReached: true,
    placeOrderFullyVisible: false,
    method: "card" as const,
    confirming: false,
  };

  it("shows the bar for card and Ziina once the payment view is reached and Place order is off screen", () => {
    expect(showMobileStickyPlaceOrder(visible)).toBe(true);
    expect(showMobileStickyPlaceOrder({ ...visible, method: "ziina" })).toBe(true);
  });

  it("hides the bar for Apple Pay and Google Pay, before the payment view, and when Place order is fully visible", () => {
    expect(showMobileStickyPlaceOrder({ ...visible, method: "apple_pay" })).toBe(false);
    expect(showMobileStickyPlaceOrder({ ...visible, method: "google_pay" })).toBe(false);
    expect(showMobileStickyPlaceOrder({ ...visible, mobile: false })).toBe(false);
    expect(showMobileStickyPlaceOrder({ ...visible, paymentReached: false })).toBe(false);
    expect(showMobileStickyPlaceOrder({ ...visible, placeOrderFullyVisible: true })).toBe(false);
    expect(showMobileStickyPlaceOrder({ ...visible, confirming: true })).toBe(false);
  });
});

describe("placeOrderFullyInView", () => {
  it("treats Place order as visible only when it sits fully above the sticky bar", () => {
    expect(placeOrderFullyInView({ top: 400, bottom: 452, height: 52 }, 0, 800)).toBe(true);
    expect(placeOrderFullyInView({ top: 720, bottom: 772, height: 52 }, 0, 800)).toBe(false);
    expect(placeOrderFullyInView({ top: 10, bottom: 62, height: 52 }, 40, 400)).toBe(false);
  });
});

describe("keyboardOffsetPx", () => {
  it("sits the bar on top of the on-screen keyboard", () => {
    expect(keyboardOffsetPx({ height: 360, offsetTop: 0 }, 800)).toBe(440);
    expect(keyboardOffsetPx({ height: 800, offsetTop: 0 }, 800)).toBe(0);
    expect(keyboardOffsetPx(null, 800)).toBe(0);
  });
});
