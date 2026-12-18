import { describe, expect, it } from "vitest";
import {
  decideCheckoutProviderFromContext,
  resolveCheckoutProviderDecision,
} from "./resolve-checkout-provider";
import { isFincraEnabled, parseFincraFeeBearer } from "./resolve-payment-provider";
import { parseQuoteCurrency } from "@/lib/pricing/catalog-currency";

describe("resolveCheckoutProviderDecision", () => {
  it("routes Nigerian applications with stored NGN prices to Stripe when NGN is selected", () => {
    const d = resolveCheckoutProviderDecision({
      nationalityCode: "NG",
      hasStoredLocalPriceForEveryMember: true,
      displayCurrency: "USD",
      selectedCurrency: "NGN",
      defaultProvider: "ziina",
      fincraEnabled: true,
    });
    expect(d).toEqual({
      provider: "stripe",
      quoteCurrency: "NGN",
      fincraSkippedMissingLocalPrice: false,
    });
  });

  it("routes South African applications with stored ZAR prices to Stripe when ZAR is selected", () => {
    const d = resolveCheckoutProviderDecision({
      nationalityCode: "ZA",
      hasStoredLocalPriceForEveryMember: true,
      displayCurrency: "USD",
      selectedCurrency: "ZAR",
      defaultProvider: "ziina",
      fincraEnabled: true,
    });
    expect(d).toEqual({
      provider: "stripe",
      quoteCurrency: "ZAR",
      fincraSkippedMissingLocalPrice: false,
    });
  });

  it("keeps Stripe in the display currency when local prices are missing", () => {
    const d = resolveCheckoutProviderDecision({
      nationalityCode: "ng",
      hasStoredLocalPriceForEveryMember: false,
      displayCurrency: "AED",
      selectedCurrency: "NGN",
      defaultProvider: "paddle",
      fincraEnabled: true,
    });
    expect(d).toEqual({
      provider: "stripe",
      quoteCurrency: "AED",
      fincraSkippedMissingLocalPrice: true,
    });
  });

  it("uses Stripe for a nationality without a local checkout currency", () => {
    const d = resolveCheckoutProviderDecision({
      nationalityCode: "IN",
      hasStoredLocalPriceForEveryMember: true,
      displayCurrency: "USD",
      selectedCurrency: "NGN",
      defaultProvider: "ziina",
      fincraEnabled: true,
    });
    expect(d.provider).toBe("stripe");
    expect(d.quoteCurrency).toBe("USD");
    expect(d.fincraSkippedMissingLocalPrice).toBe(false);
  });

  it("does not offer Fincra for a new Nigerian checkout even when the flag is on", () => {
    const d = resolveCheckoutProviderDecision({
      nationalityCode: "NG",
      hasStoredLocalPriceForEveryMember: true,
      displayCurrency: "USD",
      selectedCurrency: "NGN",
      defaultProvider: "ziina",
      fincraEnabled: true,
    });
    expect(d.provider).toBe("stripe");
    expect(d.quoteCurrency).toBe("NGN");
  });

  it("uses Stripe when a configured applicant selected a global currency", () => {
    const d = resolveCheckoutProviderDecision({
      nationalityCode: "NG",
      hasStoredLocalPriceForEveryMember: true,
      displayCurrency: "USD",
      selectedCurrency: "USD",
      defaultProvider: "paddle",
      fincraEnabled: true,
    });
    expect(d).toEqual({
      provider: "stripe",
      quoteCurrency: "USD",
      fincraSkippedMissingLocalPrice: false,
    });
  });

  it("uses Stripe when ZA selects USD", () => {
    const d = resolveCheckoutProviderDecision({
      nationalityCode: "ZA",
      hasStoredLocalPriceForEveryMember: true,
      displayCurrency: "USD",
      selectedCurrency: "USD",
      defaultProvider: "ziina",
      fincraEnabled: true,
    });
    expect(d.provider).toBe("stripe");
    expect(d.quoteCurrency).toBe("USD");
  });
});

describe("decideCheckoutProviderFromContext", () => {
  const ngVisible = [
    { code: "USD", kind: "global" as const },
    { code: "AED", kind: "global" as const },
    { code: "NGN", kind: "local" as const },
  ];

  const zaVisible = [
    { code: "USD", kind: "global" as const },
    { code: "AED", kind: "global" as const },
    { code: "ZAR", kind: "local" as const },
  ];

  it("selects Stripe when NGN is allowed and stored", () => {
    const r = decideCheckoutProviderFromContext({
      nationalityCode: "NG",
      selectedCurrency: "NGN",
      visible: ngVisible,
      hasStoredPriceForSelected: true,
      defaultProvider: "paddle",
      fincraEnabled: true,
    });
    expect(r).toEqual({
      ok: true,
      decision: { provider: "stripe", quoteCurrency: "NGN", fincraSkippedMissingLocalPrice: false },
    });
  });

  it("selects Stripe when ZAR is allowed and stored", () => {
    const r = decideCheckoutProviderFromContext({
      nationalityCode: "ZA",
      selectedCurrency: "ZAR",
      visible: zaVisible,
      hasStoredPriceForSelected: true,
      defaultProvider: "paddle",
      fincraEnabled: true,
    });
    expect(r).toEqual({
      ok: true,
      decision: { provider: "stripe", quoteCurrency: "ZAR", fincraSkippedMissingLocalPrice: false },
    });
  });

  it("rejects NGN for a nationality that cannot see it", () => {
    const r = decideCheckoutProviderFromContext({
      nationalityCode: "US",
      selectedCurrency: "NGN",
      visible: [
        { code: "USD", kind: "global" },
        { code: "AED", kind: "global" },
      ],
      hasStoredPriceForSelected: true,
      defaultProvider: "paddle",
      fincraEnabled: true,
    });
    expect(r).toEqual({ ok: false, reason: "not_visible" });
  });

  it("rejects a local currency without a stored price", () => {
    const r = decideCheckoutProviderFromContext({
      nationalityCode: "NG",
      selectedCurrency: "NGN",
      visible: ngVisible,
      hasStoredPriceForSelected: false,
      defaultProvider: "paddle",
      fincraEnabled: true,
    });
    expect(r).toEqual({ ok: false, reason: "missing_stored_price" });
  });
});

describe("parseQuoteCurrency", () => {
  it("passes configured local currencies through", () => {
    expect(parseQuoteCurrency("ZAR")).toBe("ZAR");
    expect(parseQuoteCurrency("ngn")).toBe("NGN");
  });
});

describe("Fincra env helpers", () => {
  it("defaults FINCRA_ENABLED to off", () => {
    const prev = process.env.FINCRA_ENABLED;
    delete process.env.FINCRA_ENABLED;
    expect(isFincraEnabled()).toBe(false);
    process.env.FINCRA_ENABLED = "true";
    expect(isFincraEnabled()).toBe(true);
    process.env.FINCRA_ENABLED = "false";
    expect(isFincraEnabled()).toBe(false);
    if (prev === undefined) delete process.env.FINCRA_ENABLED;
    else process.env.FINCRA_ENABLED = prev;
  });

  it("defaults fee bearer to business (VisaTop)", () => {
    expect(parseFincraFeeBearer(undefined)).toBe("business");
    expect(parseFincraFeeBearer("customer")).toBe("customer");
  });
});