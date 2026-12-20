export type TJourneyChargeProvider = "stripe" | "ziina";

export type TJourneyChargeCurrency = {
  currency: string;
  /** True when the charge is USD because this provider cannot charge the journey currency. */
  fellBackToUsd: boolean;
};

const norm = (value: string | null | undefined): string => (value ?? "").trim().toUpperCase();

/**
 * Currency a provider charges when the customer does not pick one.
 * The journey currency is the catalog currency chosen at the start.
 * Ziina charges USD unless that currency is AED.
 * Any other provider charges the journey currency when it can, and USD when it cannot.
 */
export const resolveJourneyChargeCurrency = (input: {
  provider: TJourneyChargeProvider;
  catalogCurrency: string | null | undefined;
  chargeableCurrencies: readonly string[];
}): TJourneyChargeCurrency => {
  const catalog = norm(input.catalogCurrency) || "USD";
  const chargeable = input.chargeableCurrencies.map((code) => norm(code)).filter(Boolean);
  const desired = input.provider === "ziina" ? (catalog === "AED" ? "AED" : "USD") : catalog;
  if (chargeable.includes(desired)) {
    return { currency: desired, fellBackToUsd: desired === "USD" && catalog !== "USD" };
  }
  if (chargeable.includes("USD")) {
    return { currency: "USD", fellBackToUsd: catalog !== "USD" };
  }
  const fallback = chargeable[0] ?? "USD";
  return { currency: fallback, fellBackToUsd: fallback === "USD" && catalog !== "USD" };
};
