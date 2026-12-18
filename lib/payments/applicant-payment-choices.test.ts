import { describe, expect, it } from "vitest";
import { listApplicantPaymentChoices, selectApplicantPaymentChoice } from "./applicant-payment-choices";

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
  it("offers Stripe in naira as the default and Ziina in USD/AED for Nigeria", () => {
    expect(
      listApplicantPaymentChoices({
        nationalityCode: "NG",
        visibleCurrencies: ngVisible,
        hasStoredLocalPrice: true,
        preferredCurrency: "USD",
      }),
    ).toEqual([
      { provider: "stripe", currencies: ["NGN"], defaultCurrency: "NGN", isDefault: true },
      { provider: "ziina", currencies: ["USD", "AED"], defaultCurrency: "USD", isDefault: false },
    ]);
  });

  it("offers Stripe in rand as the default and Ziina in USD/AED for South Africa", () => {
    const choices = listApplicantPaymentChoices({
      nationalityCode: "za",
      visibleCurrencies: zaVisible,
      hasStoredLocalPrice: true,
    });
    expect(choices[0]).toEqual({
      provider: "stripe",
      currencies: ["ZAR"],
      defaultCurrency: "ZAR",
      isDefault: true,
    });
    expect(choices[1]?.provider).toBe("ziina");
    expect(choices[1]?.currencies).toEqual(["USD", "AED"]);
  });

  it("does not offer a local Stripe currency when the stored price is missing", () => {
    const choices = listApplicantPaymentChoices({
      nationalityCode: "NG",
      visibleCurrencies: ngVisible,
      hasStoredLocalPrice: false,
      preferredCurrency: "AED",
    });
    expect(choices.map((c) => c.provider)).toEqual(["stripe", "ziina"]);
    expect(choices[0]?.currencies).toEqual(["USD", "AED"]);
    expect(choices[0]?.defaultCurrency).toBe("AED");
    expect(choices.some((c) => c.currencies.includes("NGN"))).toBe(false);
  });

  it("offers Stripe as the default and Ziina as secondary for other countries", () => {
    const choices = listApplicantPaymentChoices({
      nationalityCode: "IN",
      visibleCurrencies: globalOnly,
      hasStoredLocalPrice: false,
      preferredCurrency: "AED",
    });
    expect(choices).toEqual([
      { provider: "stripe", currencies: ["USD", "AED"], defaultCurrency: "AED", isDefault: true },
      { provider: "ziina", currencies: ["USD", "AED"], defaultCurrency: "AED", isDefault: false },
    ]);
  });

  it("never offers Fincra", () => {
    const choices = listApplicantPaymentChoices({
      nationalityCode: "NG",
      visibleCurrencies: ngVisible,
      hasStoredLocalPrice: true,
    });
    expect(choices.every((c) => c.provider === "stripe" || c.provider === "ziina")).toBe(true);
  });
});

describe("selectApplicantPaymentChoice", () => {
  const choices = listApplicantPaymentChoices({
    nationalityCode: "NG",
    visibleCurrencies: ngVisible,
    hasStoredLocalPrice: true,
  });

  it("defaults Nigeria to Stripe in NGN when the client omits a choice", () => {
    expect(selectApplicantPaymentChoice(choices, {})).toEqual({
      ok: true,
      provider: "stripe",
      currency: "NGN",
      isDefault: true,
    });
  });

  it("accepts Ziina in USD or AED and rejects naira on Ziina", () => {
    expect(selectApplicantPaymentChoice(choices, { provider: "ziina", currency: "AED" })).toEqual({
      ok: true,
      provider: "ziina",
      currency: "AED",
      isDefault: false,
    });
    expect(selectApplicantPaymentChoice(choices, { provider: "ziina", currency: "NGN" })).toEqual({
      ok: false,
      reason: "currency_not_allowed",
    });
  });

  it("rejects Fincra and a Stripe charge in USD for a Nigerian local checkout", () => {
    expect(selectApplicantPaymentChoice(choices, { provider: "fincra", currency: "NGN" })).toEqual({
      ok: false,
      reason: "provider_not_allowed",
    });
    expect(selectApplicantPaymentChoice(choices, { provider: "stripe", currency: "USD" })).toEqual({
      ok: false,
      reason: "currency_not_allowed",
    });
  });

  it("uses the chosen provider's default currency when currency is omitted", () => {
    expect(selectApplicantPaymentChoice(choices, { provider: "Ziina" })).toMatchObject({
      ok: true,
      provider: "ziina",
      currency: "USD",
    });
  });
});
