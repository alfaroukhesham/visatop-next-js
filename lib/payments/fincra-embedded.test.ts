import { describe, expect, it, vi } from "vitest";
import { fincraCheckoutUrlFromPayCode, isTrustedFincraCheckoutUrl } from "./fincra-embedded";

describe("isTrustedFincraCheckoutUrl", () => {
  it("accepts https checkout.fincra.com", () => {
    expect(isTrustedFincraCheckoutUrl("https://checkout.fincra.com/pay/fcr-p-abc")).toBe(true);
    expect(isTrustedFincraCheckoutUrl("https://sandbox-checkout.fincra.com/pay/x")).toBe(true);
  });

  it("rejects sibling hosts, http, and sandbox in production", () => {
    expect(isTrustedFincraCheckoutUrl("https://pay.checkout.fincra.com/x")).toBe(false);
    expect(isTrustedFincraCheckoutUrl("http://checkout.fincra.com/pay/x")).toBe(false);
    expect(isTrustedFincraCheckoutUrl("https://evil.example/checkout.fincra.com")).toBe(false);
    expect(isTrustedFincraCheckoutUrl("not-a-url")).toBe(false);
    vi.stubEnv("NODE_ENV", "production");
    expect(isTrustedFincraCheckoutUrl("https://sandbox-checkout.fincra.com/pay/x")).toBe(false);
    expect(isTrustedFincraCheckoutUrl("https://checkout.fincra.com/pay/x")).toBe(true);
    vi.unstubAllEnvs();
  });
});

describe("fincraCheckoutUrlFromPayCode", () => {
  it("builds the hosted pay URL", () => {
    expect(fincraCheckoutUrlFromPayCode("fcr-p-abc")).toBe("https://checkout.fincra.com/pay/fcr-p-abc");
  });
});
