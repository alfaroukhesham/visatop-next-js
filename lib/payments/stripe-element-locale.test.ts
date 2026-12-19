import { describe, expect, it } from "vitest";
import { stripeElementLocale } from "./stripe-element-locale";

describe("stripeElementLocale", () => {
  it("uses Arabic on Arabic pages and English otherwise when Stripe has no match", () => {
    expect(stripeElementLocale("ar")).toBe("ar");
    expect(stripeElementLocale("AR")).toBe("ar");
    expect(stripeElementLocale("en")).toBe("en");
    expect(stripeElementLocale("ha")).toBe("en");
    expect(stripeElementLocale("hi")).toBe("en");
    expect(stripeElementLocale("")).toBe("en");
  });

  it("passes other page locales Stripe can render", () => {
    expect(stripeElementLocale("fr")).toBe("fr");
    expect(stripeElementLocale("tl")).toBe("fil");
  });
});
