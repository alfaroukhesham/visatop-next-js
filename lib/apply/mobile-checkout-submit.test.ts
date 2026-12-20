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
  it("keeps the sticky bar hidden while any part of Place order is on screen", () => {
    expect(placeOrderFullyInView({ top: 400, bottom: 452, height: 52 }, 0, 800)).toBe(true);
    expect(placeOrderFullyInView({ top: 670, bottom: 722, height: 52 }, 0, 740)).toBe(true);
    expect(placeOrderFullyInView({ top: 742, bottom: 794, height: 52 }, 0, 812)).toBe(true);
    expect(placeOrderFullyInView({ top: 10, bottom: 62, height: 52 }, 40, 400)).toBe(true);
    expect(placeOrderFullyInView({ top: 801, bottom: 853, height: 52 }, 0, 800)).toBe(false);
    expect(placeOrderFullyInView({ top: -80, bottom: -28, height: 52 }, 0, 800)).toBe(false);
    expect(placeOrderFullyInView({ top: 0, bottom: 0, height: 0 }, 0, 800)).toBe(false);
  });
});

describe("keyboardOffsetPx", () => {
  it("sits the bar on top of the on-screen keyboard", () => {
    expect(keyboardOffsetPx({ height: 360, offsetTop: 0 }, 800)).toBe(440);
    expect(keyboardOffsetPx({ height: 800, offsetTop: 0 }, 800)).toBe(0);
    expect(keyboardOffsetPx(null, 800)).toBe(0);
  });
});
