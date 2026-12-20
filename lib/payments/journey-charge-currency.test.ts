import { describe, expect, it } from "vitest";
import { resolveJourneyChargeCurrency } from "./journey-charge-currency";

const globals = ["USD", "AED"];
const stripeWithNaira = ["USD", "AED", "NGN"];

describe("resolveJourneyChargeCurrency", () => {
  it("charges the journey currency on Stripe, including naira and rand when those are chargeable", () => {
    expect(
      resolveJourneyChargeCurrency({
        provider: "stripe",
        catalogCurrency: "NGN",
        chargeableCurrencies: stripeWithNaira,
      }),
    ).toEqual({ currency: "NGN", fellBackToUsd: false });
    expect(
      resolveJourneyChargeCurrency({
        provider: "stripe",
        catalogCurrency: "zar",
        chargeableCurrencies: ["USD", "AED", "ZAR"],
      }),
    ).toEqual({ currency: "ZAR", fellBackToUsd: false });
    expect(
      resolveJourneyChargeCurrency({
        provider: "stripe",
        catalogCurrency: "AED",
        chargeableCurrencies: globals,
      }),
    ).toEqual({ currency: "AED", fellBackToUsd: false });
  });

  it("does not force naira when the journey started in US dollars", () => {
    expect(
      resolveJourneyChargeCurrency({
        provider: "stripe",
        catalogCurrency: "USD",
        chargeableCurrencies: stripeWithNaira,
      }),
    ).toEqual({ currency: "USD", fellBackToUsd: false });
  });

  it("charges Ziina in USD unless the journey started in AED", () => {
    expect(
      resolveJourneyChargeCurrency({
        provider: "ziina",
        catalogCurrency: "NGN",
        chargeableCurrencies: globals,
      }),
    ).toEqual({ currency: "USD", fellBackToUsd: true });
    expect(
      resolveJourneyChargeCurrency({
        provider: "ziina",
        catalogCurrency: "USD",
        chargeableCurrencies: globals,
      }),
    ).toEqual({ currency: "USD", fellBackToUsd: false });
    expect(
      resolveJourneyChargeCurrency({
        provider: "ziina",
        catalogCurrency: "AED",
        chargeableCurrencies: globals,
      }),
    ).toEqual({ currency: "AED", fellBackToUsd: false });
  });

  it("falls back to USD when the provider cannot charge the journey currency", () => {
    expect(
      resolveJourneyChargeCurrency({
        provider: "stripe",
        catalogCurrency: "NGN",
        chargeableCurrencies: globals,
      }),
    ).toEqual({ currency: "USD", fellBackToUsd: true });
    expect(
      resolveJourneyChargeCurrency({
        provider: "stripe",
        catalogCurrency: "EUR",
        chargeableCurrencies: globals,
      }),
    ).toEqual({ currency: "USD", fellBackToUsd: true });
  });
});
