import { describe, expect, it } from "vitest";
import {
  currencyForJourneyCheckout,
  listApplicantPaymentChoices,
  selectApplicantPaymentChoice,
} from "./applicant-payment-choices";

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

const globalOnly = [
  { code: "USD", kind: "global" as const },
  { code: "AED", kind: "global" as const },
];

describe("listApplicantPaymentChoices", () => {
  it("charges Stripe in the journey currency and Ziina in USD when Nigeria started in naira", () => {
    expect(
      listApplicantPaymentChoices({
        nationalityCode: "NG",
        visibleCurrencies: ngVisible,
        hasStoredLocalPrice: true,
        preferredCurrency: "NGN",
      }),
    ).toEqual([
      { provider: "stripe", currencies: ["NGN"], defaultCurrency: "NGN", isDefault: true },
      { provider: "ziina", currencies: ["USD"], defaultCurrency: "USD", isDefault: false },
    ]);
  });

  it("does not force naira or rand when the journey started in US dollars", () => {
    expect(
      listApplicantPaymentChoices({
        nationalityCode: "NG",
        visibleCurrencies: ngVisible,
        hasStoredLocalPrice: true,
        preferredCurrency: "USD",
      }),
    ).toEqual([
      { provider: "stripe", currencies: ["USD"], defaultCurrency: "USD", isDefault: true },
      { provider: "ziina", currencies: ["USD"], defaultCurrency: "USD", isDefault: false },
    ]);
    const southAfrica = listApplicantPaymentChoices({
      nationalityCode: "za",
      visibleCurrencies: zaVisible,
      hasStoredLocalPrice: true,
      preferredCurrency: "USD",
    });
    expect(southAfrica[0]).toEqual({
      provider: "stripe",
      currencies: ["USD"],
      defaultCurrency: "USD",
      isDefault: true,
    });
    expect(southAfrica[1]?.currencies).toEqual(["USD"]);
  });

  it("charges rand on Stripe and USD on Ziina when South Africa started in rand", () => {
    const choices = listApplicantPaymentChoices({
      nationalityCode: "za",
      visibleCurrencies: zaVisible,
      hasStoredLocalPrice: true,
      preferredCurrency: "ZAR",
    });
    expect(choices[0]).toEqual({
      provider: "stripe",
      currencies: ["ZAR"],
      defaultCurrency: "ZAR",
      isDefault: true,
    });
    expect(choices[1]).toEqual({
      provider: "ziina",
      currencies: ["USD"],
      defaultCurrency: "USD",
      isDefault: false,
    });
  });

  it("charges both providers in AED when the journey started in AED", () => {
    expect(
      listApplicantPaymentChoices({
        nationalityCode: "NG",
        visibleCurrencies: ngVisible,
        hasStoredLocalPrice: true,
        preferredCurrency: "AED",
      }),
    ).toEqual([
      { provider: "stripe", currencies: ["AED"], defaultCurrency: "AED", isDefault: true },
      { provider: "ziina", currencies: ["AED"], defaultCurrency: "AED", isDefault: false },
    ]);
  });

  it("falls Stripe back to USD when the stored local price is missing", () => {
    const choices = listApplicantPaymentChoices({
      nationalityCode: "NG",
      visibleCurrencies: ngVisible,
      hasStoredLocalPrice: false,
      preferredCurrency: "NGN",
    });
    expect(choices.map((c) => c.provider)).toEqual(["stripe", "ziina"]);
    expect(choices[0]?.currencies).toEqual(["USD"]);
    expect(choices[1]?.currencies).toEqual(["USD"]);
    expect(choices.some((c) => c.currencies.includes("NGN"))).toBe(false);
  });

  it("offers one currency on Stripe and Ziina for other countries", () => {
    const choices = listApplicantPaymentChoices({
      nationalityCode: "IN",
      visibleCurrencies: globalOnly,
      hasStoredLocalPrice: false,
      preferredCurrency: "AED",
    });
    expect(choices).toEqual([
      { provider: "stripe", currencies: ["AED"], defaultCurrency: "AED", isDefault: true },
      { provider: "ziina", currencies: ["AED"], defaultCurrency: "AED", isDefault: false },
    ]);
  });

  it("never offers Fincra", () => {
    const choices = listApplicantPaymentChoices({
      nationalityCode: "NG",
      visibleCurrencies: ngVisible,
      hasStoredLocalPrice: true,
      preferredCurrency: "NGN",
    });
    expect(choices.every((c) => c.provider === "stripe" || c.provider === "ziina")).toBe(true);
  });
});

describe("selectApplicantPaymentChoice", () => {
  const choices = listApplicantPaymentChoices({
    nationalityCode: "NG",
    visibleCurrencies: ngVisible,
    hasStoredLocalPrice: true,
    preferredCurrency: "NGN",
  });

  it("defaults a naira journey to Stripe in NGN when the client omits a choice", () => {
    expect(selectApplicantPaymentChoice(choices, {})).toEqual({
      ok: true,
      provider: "stripe",
      currency: "NGN",
      isDefault: true,
    });
  });

  it("accepts Ziina in the journey currency and rejects naira on Ziina", () => {
    expect(selectApplicantPaymentChoice(choices, { provider: "ziina", currency: "USD" })).toEqual({
      ok: true,
      provider: "ziina",
      currency: "USD",
      isDefault: false,
    });
    expect(selectApplicantPaymentChoice(choices, { provider: "ziina", currency: "NGN" })).toEqual({
      ok: false,
      reason: "currency_not_allowed",
    });
    expect(selectApplicantPaymentChoice(choices, { provider: "ziina", currency: "AED" })).toEqual({
      ok: false,
      reason: "currency_not_allowed",
    });
  });

  it("rejects Fincra and a Stripe charge in USD for a naira journey", () => {
    expect(selectApplicantPaymentChoice(choices, { provider: "fincra", currency: "NGN" })).toEqual({
      ok: false,
      reason: "provider_not_allowed",
    });
    expect(selectApplicantPaymentChoice(choices, { provider: "stripe", currency: "USD" })).toEqual({
      ok: false,
      reason: "currency_not_allowed",
    });
  });

  it("uses the chosen provider's journey currency when currency is omitted", () => {
    expect(selectApplicantPaymentChoice(choices, { provider: "Ziina" })).toMatchObject({
      ok: true,
      provider: "ziina",
      currency: "USD",
    });
  });
});

describe("currencyForJourneyCheckout", () => {
  const choices = listApplicantPaymentChoices({
    nationalityCode: "NG",
    visibleCurrencies: ngVisible,
    hasStoredLocalPrice: true,
    preferredCurrency: "USD",
  });

  it("charges the journey currency and ignores a client-sent currency", () => {
    expect(currencyForJourneyCheckout(choices, "stripe")).toBe("USD");
    expect(currencyForJourneyCheckout(choices, "ziina")).toBe("USD");
    expect(currencyForJourneyCheckout(choices, null)).toBe("USD");
  });

  it("does not choose a currency for Fincra", () => {
    expect(currencyForJourneyCheckout(choices, "fincra")).toBeNull();
  });

  it("charges Ziina in AED only when the journey started in AED", () => {
    const aed = listApplicantPaymentChoices({
      nationalityCode: "IN",
      visibleCurrencies: globalOnly,
      hasStoredLocalPrice: false,
      preferredCurrency: "AED",
    });
    expect(currencyForJourneyCheckout(aed, "ziina")).toBe("AED");
    expect(currencyForJourneyCheckout(aed, "stripe")).toBe("AED");
  });
});
